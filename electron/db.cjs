const Database = require('better-sqlite3')
const path = require('path')
const fs = require('fs')
const { app } = require('electron')
const {randomUUID}=require('node:crypto')
const {assertDatabaseHealthy,finalizeBackup,writeBackupManifest}=require('./database-safety.cjs')
const { seedTechnicalReference } = require('./technical-seed.cjs')
const { migrateLegacyServiceReminders } = require('./service-reminders.cjs')
const { migrateSchemaV19,migrateSchemaV20 } = require('./claims-schema.cjs')

let db
const SCHEMA_VERSION = 20
const databasePath = () => path.join(app.getPath('userData'), 'autologika.db')
const backupDirectory = () => path.join(app.getPath('userData'), 'backups')
const safeTimestamp = () => new Date().toISOString().replace(/[:.]/g,'-')

function createMigrationBackup(database,dbPath,fromVersion,toVersion){
  const dir=backupDirectory();fs.mkdirSync(dir,{recursive:true})
  const stamp=safeTimestamp(),file=path.join(dir,`autologika-before-schema-${fromVersion}-to-${toVersion}-${stamp}-${randomUUID()}.db`),partial=file+'.partial'
  // The writer holds BEGIN IMMEDIATE without changes. A separate read connection
  // captures the committed database including WAL; no ignored checkpoint/cp race.
  const reader=new Database(dbPath,{readonly:true,fileMustExist:true})
  try{
    reader.prepare('VACUUM INTO ?').run(partial)
    reader.close()
    const verification=finalizeBackup(partial,file,{Database,expectedSchemaVersion:fromVersion})
    const manifest={kind:'BEFORE_MIGRATION',createdAt:new Date().toISOString(),applicationVersion:app.getVersion(),schemaFrom:fromVersion,schemaTo:toVersion,databasePath:dbPath,backupPath:file,verification}
    const manifestPath=writeBackupManifest(file,manifest)
    return{file,manifestPath,manifest}
  }finally{if(reader.open)reader.close();try{fs.unlinkSync(partial)}catch{}}
}

async function createVersionBackup({currentVersion=app.getVersion(),targetVersion='',kind='BEFORE_UPDATE'}={}){
  const database=getDb(),dbPath=databasePath(),dir=backupDirectory();fs.mkdirSync(dir,{recursive:true})
  const checked=assertDatabaseHealthy(database)
  const safe=value=>String(value).replace(/[^a-zA-Z0-9._-]/g,'-').slice(0,100)
  const file=path.join(dir,`autologika-${safe(kind).toLowerCase().replace(/_/g,'-')}-${safe(currentVersion)}-to-${safe(targetVersion||'unknown')}-${safeTimestamp()}-${randomUUID()}.db`),partial=file+'.partial'
  try{
    await database.backup(partial)
    const verification=finalizeBackup(partial,file,{Database,expectedSchemaVersion:checked.schemaVersion})
    const manifest={kind,createdAt:new Date().toISOString(),currentVersion,targetVersion,databasePath:dbPath,backupPath:file,schemaVersion:checked.schemaVersion,verification}
    const manifestPath=writeBackupManifest(file,manifest)
    return{file,manifestPath,manifest}
  }finally{try{fs.unlinkSync(partial)}catch{}}
}

function getDb() {
  if(db)return db
  const dbPath=databasePath(),existed=fs.existsSync(dbPath)
  if(existed&&fs.statSync(dbPath).size===0)throw new Error('Istniejący plik bazy jest pusty. Nie utworzono nowej bazy w jego miejscu; sprawdź kopie zapasowe.')
  fs.mkdirSync(path.dirname(dbPath),{recursive:true})
  let database,safetyBackup=null
  try{
    database=new Database(dbPath)
    const currentVersion=Number(database.pragma('user_version',{simple:true})||0)
    if(currentVersion>SCHEMA_VERSION)throw new Error(`Baza danych ma nowszy schemat (${currentVersion}) niż ta wersja programu (${SCHEMA_VERSION}). Automatyczny downgrade jest zablokowany.`)
    assertDatabaseHealthy(database)
    database.pragma('journal_mode = WAL')
    database.pragma('synchronous = FULL')
    // v2 rebuilds vehicles. SQLite foreign_keys cannot be toggled inside a transaction.
    database.pragma(currentVersion<2?'foreign_keys = OFF':'foreign_keys = ON')
    database.transaction(()=>{
      if(Number(database.pragma('user_version',{simple:true}))!==currentVersion)throw new Error('Schemat bazy zmienił się w innym procesie. Zamknij inne okno programu i spróbuj ponownie.')
      if(existed&&currentVersion<SCHEMA_VERSION)safetyBackup=createMigrationBackup(database,dbPath,currentVersion,SCHEMA_VERSION)
      migrate(database,currentVersion)
      seed(database)
      const templateCount=database.prepare("SELECT COUNT(*) c FROM message_templates").get().c
      if(!templateCount){
        const ins=database.prepare("INSERT INTO message_templates(name,body,kind) VALUES (?,?,?)")
        const defaults=[
          ['Diagnoza gotowa','Dzień dobry, mamy już wynik diagnostyki {auto} ({rej}). Proszę o kontakt w sprawie dalszych działań. AUTOLOGIKA','DIAGNOZA'],
          ['Wycena do akceptacji','Dzień dobry, wycena naprawy {auto} ({rej}) wynosi {kwota}. Proszę o potwierdzenie, czy realizujemy naprawę. AUTOLOGIKA','WYCENA'],
          ['Czekamy na część','Dzień dobry, do {auto} ({rej}) czekamy na zamówioną część. Damy znać od razu po jej dostawie. AUTOLOGIKA','CZESCI'],
          ['Auto gotowe','Dzień dobry, {auto} ({rej}) jest gotowe do odbioru. Kwota do zapłaty: {kwota}. AUTOLOGIKA','GOTOWE'],
          ['Przypomnienie o decyzji','Dzień dobry, wracam do wyceny dotyczącej {auto} ({rej}). Czekamy na decyzję, czy mamy kontynuować naprawę. AUTOLOGIKA','PRZYPOMNIENIE']
        ]
        const tx=database.transaction(()=>defaults.forEach(x=>ins.run(...x))); tx()
      }
      assertDatabaseHealthy(database,{expectedSchemaVersion:SCHEMA_VERSION})
    }).immediate()
    database.pragma('foreign_keys = ON')
    db=database
    return db
  }catch(error){
    try{database?.close()}catch{}
    error.backupPath=error.backupPath||safetyBackup?.file||''
    throw error
  }
}

function migrate(db,currentVersion=0) {
  if(currentVersion>=SCHEMA_VERSION)return
  if(currentVersion<1){
    db.transaction(()=>{migrateSchemaV1(db);db.pragma('user_version = 1')})()
    currentVersion=1
  }
  if(currentVersion<2){
    // SQLite nie pozwala usunąć NOT NULL przez ALTER TABLE. Odtwarzamy wyłącznie
    // tabelę pojazdów, zachowując wszystkie kolumny, indeksy, triggery i dane.
    db.pragma('foreign_keys = OFF')
    try{
      db.transaction(()=>{migrateSchemaV2(db);db.pragma('user_version = 2')})()
    }finally{
      db.pragma('foreign_keys = ON')
    }
    const foreignKeyErrors=db.pragma('foreign_key_check')
    if(foreignKeyErrors.length)throw new Error('Migracja pojazdów naruszyła spójność bazy danych.')
    currentVersion=2
  }
  if(currentVersion<3){
    db.transaction(()=>{migrateSchemaV3(db);db.pragma('user_version = 3')})()
    currentVersion=3
  }
  if(currentVersion<4){
    db.transaction(()=>{migrateSchemaV4(db);db.pragma('user_version = 4')})()
    currentVersion=4
  }
  if(currentVersion<5){
    db.transaction(()=>{migrateSchemaV5(db);db.pragma('user_version = 5')})()
    currentVersion=5
  }
  if(currentVersion<6){
    db.transaction(()=>{migrateSchemaV6(db);db.pragma('user_version = 6')})()
    currentVersion=6
  }
  if(currentVersion<7){
    db.transaction(()=>{migrateSchemaV7(db);db.pragma('user_version = 7')})()
    currentVersion=7
  }
  if(currentVersion<8){
    db.transaction(()=>{migrateSchemaV8(db);db.pragma('user_version = 8')})()
    currentVersion=8
  }
  if(currentVersion<9){
    db.transaction(()=>{migrateSchemaV9(db);db.pragma('user_version = 9')})()
    currentVersion=9
  }
  if(currentVersion<10){
    db.transaction(()=>{migrateSchemaV10(db);db.pragma('user_version = 10')})()
    currentVersion=10
  }
  if(currentVersion<11){
    db.transaction(()=>{migrateSchemaV11(db);db.pragma('user_version = 11')})()
    currentVersion=11
  }
  if(currentVersion<12){
    db.transaction(()=>{migrateSchemaV12(db);db.pragma('user_version = 12')})()
    currentVersion=12
  }
  if(currentVersion<13){
    db.transaction(()=>{migrateSchemaV13(db);db.pragma('user_version = 13')})()
    currentVersion=13
  }
  if(currentVersion<14){
    db.transaction(()=>{migrateSchemaV14(db);db.pragma('user_version = 14')})()
    currentVersion=14
  }
  if(currentVersion<15){
    db.transaction(()=>{migrateSchemaV15(db);db.pragma('user_version = 15')})()
    currentVersion=15
  }
  if(currentVersion<16){
    db.transaction(()=>{migrateSchemaV16(db);db.pragma('user_version = 16')})()
    currentVersion=16
  }
  if(currentVersion<17){
    db.transaction(()=>{migrateSchemaV17(db);db.pragma('user_version = 17')})()
    currentVersion=17
  }
  if(currentVersion<18){
    db.transaction(()=>{migrateSchemaV18(db);db.pragma('user_version = 18')})()
    currentVersion=18
  }
  if(currentVersion<19){
    db.transaction(()=>{migrateSchemaV19(db);db.pragma('user_version = 19')})()
    currentVersion=19
  }
  if(currentVersion<20){
    db.transaction(()=>{migrateSchemaV20(db);db.pragma('user_version = 20')})()
  }
}

function migrateSchemaV18(db){
  const addColumn=(table,name,type)=>{
    const columns=db.prepare(`PRAGMA table_info(${table})`).all().map(row=>row.name)
    if(!columns.includes(name))db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`)
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS order_repair_operations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      idempotency_key TEXT NOT NULL,
      order_item_id INTEGER,
      procedure_run_id INTEGER,
      catalog_work_id TEXT,
      catalog_variant_id TEXT,
      title TEXT NOT NULL,
      variant TEXT,
      customer_description TEXT,
      technical_description TEXT,
      status TEXT NOT NULL DEFAULT 'PLANNED',
      planned_hours REAL NOT NULL DEFAULT 0,
      labor_rate REAL NOT NULL DEFAULT 0,
      labor_cost_rate REAL NOT NULL DEFAULT 0,
      discount_percent REAL NOT NULL DEFAULT 0,
      vat_rate REAL NOT NULL DEFAULT 23,
      other_cost REAL NOT NULL DEFAULT 0,
      other_price REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(order_id,idempotency_key),
      FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE,
      FOREIGN KEY(order_item_id) REFERENCES order_items(id) ON DELETE SET NULL,
      FOREIGN KEY(procedure_run_id) REFERENCES work_procedure_runs(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_repair_operations_order ON order_repair_operations(order_id,id);

    CREATE TABLE IF NOT EXISTS repair_parts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      repair_operation_id INTEGER NOT NULL,
      order_id INTEGER NOT NULL,
      inventory_part_id INTEGER,
      job_part_order_id INTEGER,
      order_item_id INTEGER,
      name TEXT NOT NULL,
      part_no TEXT,
      oe_number TEXT,
      source TEXT NOT NULL DEFAULT 'SUGGESTED',
      qty INTEGER NOT NULL DEFAULT 1 CHECK(qty>0),
      reserved_qty INTEGER NOT NULL DEFAULT 0 CHECK(reserved_qty>=0),
      issued_qty INTEGER NOT NULL DEFAULT 0 CHECK(issued_qty>=0),
      returned_qty INTEGER NOT NULL DEFAULT 0 CHECK(returned_qty>=0),
      installed_qty INTEGER NOT NULL DEFAULT 0 CHECK(installed_qty>=0),
      unit_cost REAL NOT NULL DEFAULT 0,
      unit_price REAL NOT NULL DEFAULT 0,
      vat_rate REAL NOT NULL DEFAULT 23,
      status TEXT NOT NULL DEFAULT 'SUGGESTED',
      fitment_status TEXT NOT NULL DEFAULT 'UNVERIFIED',
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(repair_operation_id) REFERENCES order_repair_operations(id) ON DELETE CASCADE,
      FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE,
      FOREIGN KEY(inventory_part_id) REFERENCES inventory_parts(id) ON DELETE SET NULL,
      FOREIGN KEY(job_part_order_id) REFERENCES job_part_orders(id) ON DELETE SET NULL,
      FOREIGN KEY(order_item_id) REFERENCES order_items(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_repair_parts_operation ON repair_parts(repair_operation_id,id);
    CREATE INDEX IF NOT EXISTS idx_repair_parts_inventory ON repair_parts(inventory_part_id,status);

    CREATE TABLE IF NOT EXISTS repair_part_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      repair_part_id INTEGER NOT NULL,
      event_key TEXT NOT NULL UNIQUE,
      event_type TEXT NOT NULL,
      qty INTEGER NOT NULL CHECK(qty>0),
      note TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(repair_part_id) REFERENCES repair_parts(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS repair_estimate_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      quote_id INTEGER,
      version INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'DRAFT',
      totals_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(order_id,version),
      FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE,
      FOREIGN KEY(quote_id) REFERENCES quotes(id) ON DELETE SET NULL
    );
    CREATE TABLE IF NOT EXISTS repair_estimate_snapshot_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      snapshot_id INTEGER NOT NULL,
      repair_operation_id INTEGER,
      snapshot_json TEXT NOT NULL,
      FOREIGN KEY(snapshot_id) REFERENCES repair_estimate_snapshots(id) ON DELETE CASCADE,
      FOREIGN KEY(repair_operation_id) REFERENCES order_repair_operations(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS dvi_inspections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      vehicle_id INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'DRAFT',
      author TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      completed_at TEXT,
      FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE,
      FOREIGN KEY(vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS dvi_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      inspection_id INTEGER NOT NULL,
      repair_operation_id INTEGER,
      area TEXT NOT NULL,
      description TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('OK','OBSERVATION','REPAIR')),
      author TEXT,
      proposed_catalog_work_id TEXT,
      proposed_catalog_variant_id TEXT,
      proposed_amount REAL NOT NULL DEFAULT 0,
      decision TEXT NOT NULL DEFAULT 'PENDING',
      decision_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(inspection_id) REFERENCES dvi_inspections(id) ON DELETE CASCADE,
      FOREIGN KEY(repair_operation_id) REFERENCES order_repair_operations(id) ON DELETE SET NULL
    );
    CREATE TABLE IF NOT EXISTS dvi_media (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dvi_item_id INTEGER NOT NULL,
      attachment_id INTEGER NOT NULL,
      media_type TEXT NOT NULL CHECK(media_type IN ('IMAGE','VIDEO')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(dvi_item_id,attachment_id),
      FOREIGN KEY(dvi_item_id) REFERENCES dvi_items(id) ON DELETE CASCADE,
      FOREIGN KEY(attachment_id) REFERENCES attachments(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS dvi_access_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      inspection_id INTEGER NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(inspection_id) REFERENCES dvi_inspections(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS dvi_decisions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dvi_item_id INTEGER NOT NULL,
      decision TEXT NOT NULL CHECK(decision IN ('APPROVED','DECLINED')),
      amount_snapshot REAL NOT NULL DEFAULT 0,
      version INTEGER NOT NULL DEFAULT 1,
      decided_by TEXT,
      decided_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(dvi_item_id,version),
      FOREIGN KEY(dvi_item_id) REFERENCES dvi_items(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS work_resources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      resource_type TEXT NOT NULL CHECK(resource_type IN ('BAY','LIFT','MECHANIC')),
      name TEXT NOT NULL,
      capacity INTEGER NOT NULL DEFAULT 1 CHECK(capacity>0),
      active INTEGER NOT NULL DEFAULT 1,
      work_calendar_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(resource_type,name)
    );
    CREATE TABLE IF NOT EXISTS resource_unavailability (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      resource_id INTEGER NOT NULL,
      start_at TEXT NOT NULL,
      end_at TEXT NOT NULL,
      reason TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(resource_id) REFERENCES work_resources(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS appointment_resources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      appointment_id INTEGER NOT NULL,
      resource_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(appointment_id,resource_id),
      FOREIGN KEY(appointment_id) REFERENCES appointments(id) ON DELETE CASCADE,
      FOREIGN KEY(resource_id) REFERENCES work_resources(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS schedule_conflict_overrides (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      appointment_id INTEGER NOT NULL,
      resource_id INTEGER NOT NULL,
      reason TEXT NOT NULL,
      actor TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(appointment_id) REFERENCES appointments(id) ON DELETE CASCADE,
      FOREIGN KEY(resource_id) REFERENCES work_resources(id) ON DELETE CASCADE
    );
  `)
  addColumn('order_items','repair_operation_id','INTEGER')
  addColumn('work_procedure_runs','repair_operation_id','INTEGER')
  addColumn('job_part_orders','repair_operation_id','INTEGER')
  addColumn('quote_items','repair_operation_id','INTEGER')
  addColumn('order_qc','repair_operation_id','INTEGER')
  addColumn('attachments','dvi_item_id','INTEGER')
  addColumn('appointments','planned_minutes','INTEGER')
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_order_items_repair ON order_items(repair_operation_id);
    CREATE INDEX IF NOT EXISTS idx_job_parts_repair ON job_part_orders(repair_operation_id);
    CREATE INDEX IF NOT EXISTS idx_qc_repair ON order_qc(repair_operation_id);
    INSERT OR IGNORE INTO work_resources(resource_type,name)
      SELECT 'BAY',bay FROM appointments WHERE TRIM(COALESCE(bay,''))!='';
    INSERT OR IGNORE INTO work_resources(resource_type,name) VALUES ('BAY','Stanowisko 1');
    INSERT OR IGNORE INTO appointment_resources(appointment_id,resource_id)
      SELECT a.id,r.id FROM appointments a JOIN work_resources r ON r.resource_type='BAY' AND r.name=a.bay;
  `)
  const syncTables=['order_repair_operations','repair_parts','repair_part_events','dvi_inspections','dvi_items','dvi_media','dvi_decisions','work_resources','resource_unavailability','appointment_resources','schedule_conflict_overrides']
  db.exec(`CREATE TABLE IF NOT EXISTS sync_meta(key TEXT PRIMARY KEY,value TEXT);CREATE TABLE IF NOT EXISTS sync_queue(id INTEGER PRIMARY KEY AUTOINCREMENT,entity_type TEXT NOT NULL,row_id INTEGER,cloud_id TEXT,operation TEXT NOT NULL DEFAULT 'UPSERT',queued_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,attempts INTEGER NOT NULL DEFAULT 0,last_error TEXT);`)
  for(const table of syncTables){
    addColumn(table,'cloud_id','TEXT');addColumn(table,'updated_at','TEXT');addColumn(table,'deleted_at','TEXT');addColumn(table,'version','INTEGER NOT NULL DEFAULT 1')
    db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_${table}_cloud_id ON ${table}(cloud_id) WHERE cloud_id IS NOT NULL`)
    db.prepare(`UPDATE ${table} SET cloud_id=lower(hex(randomblob(16))),updated_at=COALESCE(updated_at,created_at,CURRENT_TIMESTAMP) WHERE cloud_id IS NULL`).run()
    db.exec(`
      CREATE TRIGGER IF NOT EXISTS sync_${table}_assign_cloud AFTER INSERT ON ${table} WHEN NEW.cloud_id IS NULL BEGIN UPDATE ${table} SET cloud_id=lower(hex(randomblob(16))),updated_at=CURRENT_TIMESTAMP WHERE id=NEW.id; END;
      CREATE TRIGGER IF NOT EXISTS sync_${table}_insert AFTER INSERT ON ${table} WHEN NEW.cloud_id IS NOT NULL AND COALESCE((SELECT value FROM sync_meta WHERE key='applying_remote'),'0')!='1' BEGIN INSERT INTO sync_queue(entity_type,row_id,cloud_id,operation) VALUES ('${table}',NEW.id,NEW.cloud_id,'UPSERT'); END;
      CREATE TRIGGER IF NOT EXISTS sync_${table}_update AFTER UPDATE ON ${table} WHEN COALESCE((SELECT value FROM sync_meta WHERE key='applying_remote'),'0')!='1' BEGIN UPDATE ${table} SET updated_at=CURRENT_TIMESTAMP,version=COALESCE(OLD.version,1)+1 WHERE id=NEW.id AND NEW.updated_at IS OLD.updated_at; DELETE FROM sync_queue WHERE entity_type='${table}' AND row_id=NEW.id; INSERT INTO sync_queue(entity_type,row_id,cloud_id,operation) VALUES ('${table}',NEW.id,COALESCE(NEW.cloud_id,OLD.cloud_id),'UPSERT'); END;
      CREATE TRIGGER IF NOT EXISTS sync_${table}_delete AFTER DELETE ON ${table} WHEN COALESCE((SELECT value FROM sync_meta WHERE key='applying_remote'),'0')!='1' BEGIN DELETE FROM sync_queue WHERE entity_type='${table}' AND cloud_id=OLD.cloud_id; INSERT INTO sync_queue(entity_type,row_id,cloud_id,operation) VALUES ('${table}',NULL,OLD.cloud_id,'DELETE'); END;
    `)
  }
}

function migrateSchemaV17(db){
  db.exec(`
    CREATE TABLE IF NOT EXISTS delivery_document_imports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      supplier_name TEXT, document_no TEXT, document_date TEXT,
      gross_total REAL NOT NULL DEFAULT 0, items_gross_total REAL NOT NULL DEFAULT 0,
      item_count INTEGER NOT NULL DEFAULT 0, quantity INTEGER NOT NULL DEFAULT 0,
      items_json TEXT NOT NULL DEFAULT '[]', file_path TEXT NOT NULL DEFAULT '', storage_path TEXT,
      mime TEXT, size_bytes INTEGER, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      cloud_id TEXT, updated_at TEXT, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1
    );
    CREATE INDEX IF NOT EXISTS idx_delivery_document_date ON delivery_document_imports(document_date,created_at);
    CREATE INDEX IF NOT EXISTS idx_delivery_document_number ON delivery_document_imports(document_no);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_document_imports_cloud_id ON delivery_document_imports(cloud_id) WHERE cloud_id IS NOT NULL;
    CREATE TRIGGER IF NOT EXISTS sync_delivery_document_imports_assign_cloud AFTER INSERT ON delivery_document_imports
    WHEN NEW.cloud_id IS NULL BEGIN UPDATE delivery_document_imports SET cloud_id=lower(hex(randomblob(16))),updated_at=CURRENT_TIMESTAMP WHERE id=NEW.id; END;
    CREATE TRIGGER IF NOT EXISTS sync_delivery_document_imports_insert AFTER INSERT ON delivery_document_imports
    WHEN NEW.cloud_id IS NOT NULL AND COALESCE((SELECT value FROM sync_meta WHERE key='applying_remote'),'0')!='1'
    BEGIN INSERT INTO sync_queue(entity_type,row_id,cloud_id,operation) VALUES ('delivery_document_imports',NEW.id,NEW.cloud_id,'UPSERT'); END;
    CREATE TRIGGER IF NOT EXISTS sync_delivery_document_imports_update AFTER UPDATE ON delivery_document_imports
    WHEN COALESCE((SELECT value FROM sync_meta WHERE key='applying_remote'),'0')!='1'
    BEGIN UPDATE delivery_document_imports SET updated_at=CURRENT_TIMESTAMP,version=COALESCE(OLD.version,1)+1 WHERE id=NEW.id AND NEW.updated_at IS OLD.updated_at; DELETE FROM sync_queue WHERE entity_type='delivery_document_imports' AND row_id=NEW.id; INSERT INTO sync_queue(entity_type,row_id,cloud_id,operation) VALUES ('delivery_document_imports',NEW.id,COALESCE(NEW.cloud_id,OLD.cloud_id),'UPSERT'); END;
    CREATE TRIGGER IF NOT EXISTS sync_delivery_document_imports_delete AFTER DELETE ON delivery_document_imports
    WHEN COALESCE((SELECT value FROM sync_meta WHERE key='applying_remote'),'0')!='1'
    BEGIN DELETE FROM sync_queue WHERE entity_type='delivery_document_imports' AND cloud_id=OLD.cloud_id; INSERT INTO sync_queue(entity_type,row_id,cloud_id,operation) VALUES ('delivery_document_imports',NULL,OLD.cloud_id,'DELETE'); END;
  `)
  const legacyDeliveries=db.prepare(`SELECT po.*,s.name supplier FROM purchase_orders po LEFT JOIN suppliers s ON s.id=po.supplier_id WHERE COALESCE(po.source_hash,'')!=''`).all()
  const insertHistory=db.prepare(`INSERT OR IGNORE INTO delivery_document_imports(supplier_name,document_no,document_date,gross_total,items_gross_total,item_count,quantity,items_json,file_path,mime,size_bytes,cloud_id,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)`)
  for(const order of legacyDeliveries){
    if(db.prepare('SELECT id FROM delivery_document_imports WHERE cloud_id=?').get(order.source_hash))continue
    const items=db.prepare('SELECT part_no,name,qty,unit_cost,ROUND(qty*unit_cost,2) gross_total FROM purchase_order_items WHERE purchase_order_id=? ORDER BY id').all(order.id)
    const file=String(order.source_file||''),ext=path.extname(file).toLowerCase(),mime=ext==='.png'?'image/png':ext==='.webp'?'image/webp':'image/jpeg'
    insertHistory.run(order.supplier||'',order.external_document_no||'',order.document_date||order.ordered_at||null,Number(order.gross_total||0),items.reduce((sum,item)=>sum+Number(item.gross_total||0),0),items.length,items.reduce((sum,item)=>sum+Number(item.qty||0),0),JSON.stringify(items),file,mime,file&&fs.existsSync(file)?fs.statSync(file).size:null,order.source_hash)
  }
}

function migrateSchemaV16(db){
  const exists=table=>Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table))
  if(exists('inventory_parts'))db.exec(`UPDATE inventory_parts SET stock=MAX(0,ROUND(COALESCE(stock,0))),min_stock=MAX(0,ROUND(COALESCE(min_stock,0))) WHERE stock<0 OR min_stock<0 OR ABS(stock-ROUND(stock))>0.000001 OR ABS(min_stock-ROUND(min_stock))>0.000001`)
  if(exists('job_part_orders'))db.exec(`UPDATE job_part_orders SET qty=MAX(1,ROUND(COALESCE(qty,1))) WHERE qty<=0 OR ABS(qty-ROUND(qty))>0.000001`)
  if(exists('purchase_order_items'))db.exec(`UPDATE purchase_order_items SET qty=MAX(1,ROUND(COALESCE(qty,1))),received_qty=MAX(0,ROUND(COALESCE(received_qty,0))) WHERE qty<=0 OR received_qty<0 OR ABS(qty-ROUND(qty))>0.000001 OR ABS(received_qty-ROUND(received_qty))>0.000001`)
  if(exists('order_items')){
    const columns=new Set(db.prepare('PRAGMA table_info(order_items)').all().map(row=>row.name))
    const price=columns.has('price_snapshot')?',price_snapshot=ROUND(MAX(1,ROUND(COALESCE(qty,1)))*COALESCE(unit_price,0),2)':''
    db.exec(`UPDATE order_items SET qty=MAX(1,ROUND(COALESCE(qty,1)))${price} WHERE kind='CZESC' AND (qty<=0 OR ABS(qty-ROUND(qty))>0.000001)`)
  }
  if(exists('quote_items')){
    const columns=new Set(db.prepare('PRAGMA table_info(quote_items)').all().map(row=>row.name))
    const price=columns.has('price_snapshot')?',price_snapshot=ROUND(MAX(1,ROUND(COALESCE(qty,1)))*COALESCE(unit_price,0),2)':''
    db.exec(`UPDATE quote_items SET qty=MAX(1,ROUND(COALESCE(qty,1)))${price} WHERE kind='CZESC' AND (qty<=0 OR ABS(qty-ROUND(qty))>0.000001)`)
  }
  if(exists('orders')&&exists('order_items'))db.exec(`UPDATE orders SET
    parts_cost=COALESCE((SELECT SUM(qty*unit_cost) FROM order_items WHERE order_id=orders.id AND kind='CZESC'),0),
    parts_sale=COALESCE((SELECT SUM(qty*unit_price) FROM order_items WHERE order_id=orders.id AND kind='CZESC'),0),
    other_cost=COALESCE((SELECT SUM(qty*unit_cost) FROM order_items WHERE order_id=orders.id AND kind!='CZESC'),0),
    other_sale=COALESCE((SELECT SUM(qty*unit_price) FROM order_items WHERE order_id=orders.id AND kind!='CZESC'),0)`)
}

function migrateSchemaV15(db){
  const columns=db.prepare('PRAGMA table_info(purchase_orders)').all().map(row=>row.name)
  for(const [name,type] of [
    ['external_document_no','TEXT'],['document_date','TEXT'],['source_file','TEXT'],['source_hash','TEXT'],['gross_total','REAL NOT NULL DEFAULT 0']
  ])if(!columns.includes(name))db.exec(`ALTER TABLE purchase_orders ADD COLUMN ${name} ${type}`)
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_purchase_orders_source_hash ON purchase_orders(source_hash) WHERE source_hash IS NOT NULL AND source_hash!=''")
}

function migrateSchemaV14(db){
  const quoteColumns=db.prepare('PRAGMA table_info(quotes)').all().map(row=>row.name)
  const itemColumns=db.prepare('PRAGMA table_info(quote_items)').all().map(row=>row.name)
  for(const [name,type] of [
    ['source_type',"TEXT NOT NULL DEFAULT 'LEGACY'"],
    ['source_imported_at','TEXT']
  ])if(!quoteColumns.includes(name))db.exec(`ALTER TABLE quotes ADD COLUMN ${name} ${type}`)
  for(const [name,type] of [
    ['source_order_item_id','INTEGER'],
    ['source_job_part_id','INTEGER']
  ])if(!itemColumns.includes(name))db.exec(`ALTER TABLE quote_items ADD COLUMN ${name} ${type}`)
  db.exec('CREATE INDEX IF NOT EXISTS idx_quote_items_order_source ON quote_items(source_order_item_id)')
  db.exec('CREATE INDEX IF NOT EXISTS idx_quote_items_part_source ON quote_items(source_job_part_id)')
}

function migrateSchemaV13(db){
  const columns=db.prepare('PRAGMA table_info(quote_items)').all().map(row=>row.name)
  const additions=[
    ['part_no','TEXT'],['oe_number','TEXT'],['inventory_part_id','INTEGER'],['supplier_name','TEXT'],
    ['barcode','TEXT'],['brand','TEXT'],['vehicle_fitment','TEXT'],['cross_numbers','TEXT'],
    ['lookup_source','TEXT'],['lookup_url','TEXT']
  ]
  for(const [name,type] of additions)if(!columns.includes(name))db.exec(`ALTER TABLE quote_items ADD COLUMN ${name} ${type}`)
}

function migrateSchemaV12(db){
  const columns=db.prepare('PRAGMA table_info(approvals)').all().map(row=>row.name)
  const additions=[
    ['remote_id','TEXT'],['snapshot_json','TEXT'],['snapshot_hash','TEXT'],['hash_algorithm',"TEXT NOT NULL DEFAULT 'SHA-256'"],
    ['terms_version','TEXT'],['terms_text','TEXT'],['signature_storage_path','TEXT'],['signature_hash','TEXT'],
    ['pdf_storage_path','TEXT'],['pdf_hash','TEXT'],['local_pdf_path','TEXT'],['archive_vehicle_key','TEXT'],
    ['remote_expires_at','TEXT'],['remote_synced_at','TEXT'],['client_user_agent','TEXT'],['document_no','TEXT'],
    ['approval_sequence','INTEGER'],['previously_approved_total','REAL NOT NULL DEFAULT 0']
  ]
  for(const [name,type] of additions)if(!columns.includes(name))db.exec(`ALTER TABLE approvals ADD COLUMN ${name} ${type}`)
  db.exec(`
    CREATE TABLE IF NOT EXISTS approval_archive_vehicles (
      vehicle_id INTEGER PRIMARY KEY,
      vin TEXT,
      folder_name TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_approvals_remote_id ON approvals(remote_id);
    CREATE INDEX IF NOT EXISTS idx_approvals_snapshot_hash ON approvals(snapshot_hash);
  `)
}

function migrateSchemaV11(db){
  db.exec(`
    CREATE TABLE IF NOT EXISTS technical_manual_sources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      make TEXT NOT NULL, model TEXT NOT NULL, year INTEGER NOT NULL,
      engine TEXT, engine_code TEXT, title TEXT NOT NULL, url TEXT NOT NULL,
      snippet TEXT, domain TEXT, source_kind TEXT NOT NULL DEFAULT 'WEB', provider TEXT,
      relevance INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'DISCOVERED',
      discovered_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      last_checked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(make,model,year,engine_code,url)
    );
    CREATE INDEX IF NOT EXISTS idx_manual_sources_vehicle ON technical_manual_sources(make,model,year,engine_code,relevance);
  `)
}

function migrateSchemaV10(db){
  const existing=db.prepare('PRAGMA table_info(orders)').all().map(row=>row.name)
  if(!existing.includes('final_price'))db.exec('ALTER TABLE orders ADD COLUMN final_price REAL')
  if(!existing.includes('final_price_note'))db.exec('ALTER TABLE orders ADD COLUMN final_price_note TEXT')
  if(!existing.includes('final_price_updated_at'))db.exec('ALTER TABLE orders ADD COLUMN final_price_updated_at TEXT')
}

function migrateSchemaV9(db){
  const existing=db.prepare('PRAGMA table_info(job_part_orders)').all().map(row=>row.name)
  for(const [name,type] of [['barcode','TEXT'],['brand','TEXT'],['vehicle_fitment','TEXT'],['cross_numbers','TEXT'],['lookup_source','TEXT'],['lookup_url','TEXT']]){
    if(!existing.includes(name))db.exec(`ALTER TABLE job_part_orders ADD COLUMN ${name} ${type}`)
  }
}

function migrateSchemaV8(db){
  const ensureColumns=(table,columns)=>{
    const existing=db.prepare(`PRAGMA table_info(${table})`).all().map(row=>row.name)
    for(const [name,type] of columns)if(!existing.includes(name))db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`)
  }
  ensureColumns('order_items',[['oe_number','TEXT']])
  ensureColumns('job_part_orders',[['oe_number','TEXT'],['inventory_part_id','INTEGER'],['vehicle_snapshot','TEXT'],['supplier_name','TEXT']])

  const legacyParts=db.prepare(`SELECT j.id,j.vehicle_snapshot,j.supplier_name,s.name supplier,
    v.id vehicle_id,v.plate,v.vin,v.make,v.model,v.generation,v.year,v.engine,v.engine_code
    FROM job_part_orders j
    JOIN orders o ON o.id=j.order_id
    JOIN vehicles v ON v.id=o.vehicle_id
    LEFT JOIN suppliers s ON s.id=j.supplier_id`).all()
  const update=db.prepare('UPDATE job_part_orders SET supplier_name=?,vehicle_snapshot=? WHERE id=?')
  for(const row of legacyParts){
    const snapshot=row.vehicle_snapshot||JSON.stringify({vehicle_id:row.vehicle_id,plate:row.plate||'',vin:row.vin||'',make:row.make||'',model:row.model||'',generation:row.generation||'',year:row.year||'',engine:row.engine||'',engine_code:row.engine_code||''})
    update.run(row.supplier_name||row.supplier||'',snapshot,row.id)
  }
}

function migrateSchemaV7(db){
  migrateLegacyServiceReminders(db)
}

function migrateSchemaV6(db){
  const existing=db.prepare('PRAGMA table_info(inventory_parts)').all().map(x=>x.name)
  if(!existing.includes('vehicle_fitment'))db.exec('ALTER TABLE inventory_parts ADD COLUMN vehicle_fitment TEXT')
  if(!existing.includes('cross_numbers'))db.exec('ALTER TABLE inventory_parts ADD COLUMN cross_numbers TEXT')
}

function migrateSchemaV5(db){
  db.exec(`
    CREATE TABLE IF NOT EXISTS barcode_lookup_cache (
      barcode TEXT PRIMARY KEY,
      status TEXT NOT NULL CHECK(status IN ('FOUND','MISS')),
      source TEXT,
      lookup_url TEXT,
      payload_json TEXT,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_barcode_lookup_cache_expires ON barcode_lookup_cache(expires_at);
  `)
}

function migrateSchemaV4(db){
  const existing=db.prepare('PRAGMA table_info(order_items)').all().map(x=>x.name)
  if(!existing.includes('inventory_part_id'))db.exec('ALTER TABLE order_items ADD COLUMN inventory_part_id INTEGER')
  db.exec('CREATE INDEX IF NOT EXISTS idx_order_items_inventory_part ON order_items(inventory_part_id)')
}

function migrateSchemaV3(db){
  const columns=[['barcode','TEXT'],['brand','TEXT'],['category','TEXT'],['description','TEXT'],['image_url','TEXT'],['lookup_source','TEXT'],['lookup_url','TEXT'],['cloud_id','TEXT'],['deleted_at','TEXT'],['version','INTEGER NOT NULL DEFAULT 1']]
  const existing=db.prepare('PRAGMA table_info(inventory_parts)').all().map(x=>x.name)
  for(const [name,type] of columns)if(!existing.includes(name))db.exec(`ALTER TABLE inventory_parts ADD COLUMN ${name} ${type}`)
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_inventory_parts_barcode ON inventory_parts(barcode) WHERE barcode IS NOT NULL AND barcode!=''")
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_inventory_parts_cloud_id ON inventory_parts(cloud_id) WHERE cloud_id IS NOT NULL')
  db.prepare('UPDATE inventory_parts SET cloud_id=lower(hex(randomblob(16))) WHERE cloud_id IS NULL').run()
  db.prepare('UPDATE inventory_parts SET updated_at=COALESCE(updated_at,CURRENT_TIMESTAMP)').run()
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS sync_inventory_parts_assign_cloud AFTER INSERT ON inventory_parts
    WHEN NEW.cloud_id IS NULL BEGIN UPDATE inventory_parts SET cloud_id=lower(hex(randomblob(16))),updated_at=CURRENT_TIMESTAMP WHERE id=NEW.id; END;
    CREATE TRIGGER IF NOT EXISTS sync_inventory_parts_insert AFTER INSERT ON inventory_parts
    WHEN NEW.cloud_id IS NOT NULL AND COALESCE((SELECT value FROM sync_meta WHERE key='applying_remote'),'0')!='1'
    BEGIN INSERT INTO sync_queue(entity_type,row_id,cloud_id,operation) VALUES ('inventory_parts',NEW.id,NEW.cloud_id,'UPSERT'); END;
    CREATE TRIGGER IF NOT EXISTS sync_inventory_parts_update AFTER UPDATE ON inventory_parts
    WHEN COALESCE((SELECT value FROM sync_meta WHERE key='applying_remote'),'0')!='1'
    BEGIN
      UPDATE inventory_parts SET updated_at=CURRENT_TIMESTAMP,version=COALESCE(OLD.version,1)+1 WHERE id=NEW.id AND NEW.updated_at IS OLD.updated_at;
      DELETE FROM sync_queue WHERE entity_type='inventory_parts' AND row_id=NEW.id;
      INSERT INTO sync_queue(entity_type,row_id,cloud_id,operation) VALUES ('inventory_parts',NEW.id,COALESCE(NEW.cloud_id,OLD.cloud_id),'UPSERT');
    END;
    CREATE TRIGGER IF NOT EXISTS sync_inventory_parts_delete AFTER DELETE ON inventory_parts
    WHEN COALESCE((SELECT value FROM sync_meta WHERE key='applying_remote'),'0')!='1'
    BEGIN
      DELETE FROM sync_queue WHERE entity_type='inventory_parts' AND cloud_id=OLD.cloud_id;
      INSERT INTO sync_queue(entity_type,row_id,cloud_id,operation) VALUES ('inventory_parts',NULL,OLD.cloud_id,'DELETE');
    END;
  `)
  db.exec(`INSERT INTO sync_queue(entity_type,row_id,cloud_id,operation)
    SELECT 'inventory_parts',p.id,p.cloud_id,'UPSERT' FROM inventory_parts p
    WHERE NOT EXISTS (SELECT 1 FROM sync_queue q WHERE q.entity_type='inventory_parts' AND q.row_id=p.id)`)
}

function migrateSchemaV2(db){
  const table=db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='vehicles'").get()
  if(!table?.sql)throw new Error('Nie znaleziono tabeli pojazdów podczas migracji.')
  const customerColumn=db.prepare("PRAGMA table_info(vehicles)").all().find(column=>column.name==='customer_id')
  if(!customerColumn?.notnull)return
  const dependentSchema=db.prepare("SELECT sql FROM sqlite_master WHERE tbl_name='vehicles' AND type IN ('index','trigger') AND sql IS NOT NULL").all().map(row=>row.sql)
  const columns=db.prepare('PRAGMA table_info(vehicles)').all().map(column=>`"${column.name.replace(/"/g,'""')}"`).join(',')
  const createSql=table.sql
    .replace(/^CREATE TABLE\s+(?:IF NOT EXISTS\s+)?["`\[]?vehicles["`\]]?/i,'CREATE TABLE vehicles_v2')
    .replace(/customer_id\s+INTEGER\s+NOT NULL/i,'customer_id INTEGER')
  db.exec(createSql)
  db.exec(`INSERT INTO vehicles_v2 (${columns}) SELECT ${columns} FROM vehicles`)
  db.exec('DROP TABLE vehicles')
  db.exec('ALTER TABLE vehicles_v2 RENAME TO vehicles')
  for(const sql of dependentSchema)db.exec(sql)
}

function migrateSchemaV1(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL, phone TEXT, email TEXT, company TEXT, notes TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS vehicles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL, plate TEXT, vin TEXT, make TEXT, model TEXT,
      year INTEGER, engine TEXT, mileage INTEGER, notes TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(customer_id) REFERENCES customers(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vehicle_id INTEGER NOT NULL, title TEXT NOT NULL, complaint TEXT,
      status TEXT NOT NULL DEFAULT 'PRZYJETE', priority TEXT NOT NULL DEFAULT 'NORMALNY',
      diagnosis_limit REAL DEFAULT 0, labor_hours REAL DEFAULT 0, labor_rate REAL DEFAULT 220,
      parts_cost REAL DEFAULT 0, parts_sale REAL DEFAULT 0, other_cost REAL DEFAULT 0,
      other_sale REAL DEFAULT 0, discount REAL DEFAULT 0, diagnosis_fee REAL DEFAULT 0,
      source TEXT DEFAULT 'nieznane', opened_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      due_at TEXT, closed_at TEXT, archived_at TEXT,
      FOREIGN KEY(vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS diagnostics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL, symptom_confirmed TEXT, dtcs TEXT, measurements TEXT,
      hypothesis TEXT, conclusion TEXT, recommendation TEXT, time_hours REAL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS reminders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vehicle_id INTEGER NOT NULL, title TEXT NOT NULL, due_date TEXT, due_mileage INTEGER,
      done INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY(vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL, kind TEXT NOT NULL DEFAULT 'CZESC', name TEXT NOT NULL,
      qty REAL NOT NULL DEFAULT 1, unit_cost REAL NOT NULL DEFAULT 0, unit_price REAL NOT NULL DEFAULT 0,
      part_no TEXT, supplier TEXT, notes TEXT,
      catalog_work_id TEXT, catalog_variant_id TEXT, work_name TEXT, variant_name TEXT,
      customer_description TEXT, technical_description TEXT, hours_snapshot REAL, price_snapshot REAL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS work_procedure_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL, order_item_id INTEGER, template_key TEXT, title TEXT NOT NULL, variant TEXT,
      pre_json TEXT NOT NULL DEFAULT '[]', steps_json TEXT NOT NULL DEFAULT '[]', qc_json TEXT NOT NULL DEFAULT '[]',
      recommendations_json TEXT NOT NULL DEFAULT '[]', safety_json TEXT NOT NULL DEFAULT '[]',
      parts_json TEXT NOT NULL DEFAULT '[]', materials_json TEXT NOT NULL DEFAULT '[]',
      progress_json TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE,
      FOREIGN KEY(order_item_id) REFERENCES order_items(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_work_procedure_runs_order ON work_procedure_runs(order_id);

    CREATE TABLE IF NOT EXISTS technical_data_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      scope TEXT NOT NULL DEFAULT 'VEHICLE', vehicle_id INTEGER, make TEXT, model TEXT, generation TEXT,
      year_from INTEGER, year_to INTEGER, engine TEXT, engine_code TEXT,
      category TEXT NOT NULL DEFAULT 'NOTE', parameter TEXT NOT NULL, value TEXT, unit TEXT, notes TEXT, work_tags TEXT,
      source_type TEXT NOT NULL DEFAULT 'WORKSHOP', source_name TEXT, source_ref TEXT, source_date TEXT,
      verified INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_technical_vehicle ON technical_data_entries(vehicle_id);
    CREATE INDEX IF NOT EXISTS idx_technical_engine ON technical_data_entries(make,engine_code);

    CREATE TABLE IF NOT EXISTS appointments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER, vehicle_id INTEGER, title TEXT NOT NULL,
      start_at TEXT NOT NULL, end_at TEXT NOT NULL, bay TEXT NOT NULL DEFAULT 'Stanowisko 1',
      status TEXT NOT NULL DEFAULT 'PLAN', notes TEXT,
      FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE SET NULL,
      FOREIGN KEY(vehicle_id) REFERENCES vehicles(id) ON DELETE SET NULL
    );
    CREATE TABLE IF NOT EXISTS knowledge_cases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vehicle TEXT, engine TEXT, symptom TEXT NOT NULL, dtcs TEXT,
      measurements TEXT, cause TEXT, solution TEXT, tags TEXT,
      source_order_id INTEGER, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(source_order_id) REFERENCES orders(id) ON DELETE SET NULL
    );
    CREATE TABLE IF NOT EXISTS work_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL, worker TEXT NOT NULL DEFAULT 'Właściciel', note TEXT,
      started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, ended_at TEXT, duration_minutes INTEGER,
      FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS quotes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'ROBOCZA', notes TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, accepted_at TEXT,
      source_type TEXT NOT NULL DEFAULT 'LEGACY', source_imported_at TEXT,
      FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS quote_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      quote_id INTEGER NOT NULL, kind TEXT NOT NULL DEFAULT 'CZESC', name TEXT NOT NULL,
      qty REAL NOT NULL DEFAULT 1, unit_cost REAL NOT NULL DEFAULT 0, unit_price REAL NOT NULL DEFAULT 0,
      labor_hours REAL NOT NULL DEFAULT 0, labor_rate REAL NOT NULL DEFAULT 0, notes TEXT,
      catalog_work_id TEXT, catalog_variant_id TEXT, work_name TEXT, variant_name TEXT,
      customer_description TEXT, technical_description TEXT, hours_snapshot REAL, price_snapshot REAL,
      part_no TEXT, oe_number TEXT, inventory_part_id INTEGER, supplier_name TEXT,
      barcode TEXT, brand TEXT, vehicle_fitment TEXT, cross_numbers TEXT, lookup_source TEXT, lookup_url TEXT,
      source_order_item_id INTEGER, source_job_part_id INTEGER,
      FOREIGN KEY(quote_id) REFERENCES quotes(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS attachments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL, name TEXT NOT NULL, file_path TEXT NOT NULL DEFAULT '', mime TEXT,
      storage_path TEXT, size_bytes INTEGER, sha256 TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS signatures (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL, signed_by TEXT NOT NULL DEFAULT 'Klient', points_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS order_notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL UNIQUE, intake_notes TEXT, release_notes TEXT, qc_notes TEXT,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_orders_vehicle ON orders(vehicle_id);
    CREATE INDEX IF NOT EXISTS idx_items_order ON order_items(order_id);
    CREATE INDEX IF NOT EXISTS idx_appointments_start ON appointments(start_at);
    CREATE INDEX IF NOT EXISTS idx_knowledge_symptom ON knowledge_cases(symptom);
    CREATE INDEX IF NOT EXISTS idx_work_logs_order ON work_logs(order_id);
    CREATE INDEX IF NOT EXISTS idx_quotes_order ON quotes(order_id);
    CREATE TABLE IF NOT EXISTS employees (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL, role TEXT DEFAULT 'Mechanik', hourly_cost REAL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS suppliers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL, phone TEXT, email TEXT, account_no TEXT, notes TEXT
    );
    CREATE TABLE IF NOT EXISTS inventory_parts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      part_no TEXT, name TEXT NOT NULL, stock REAL NOT NULL DEFAULT 0, min_stock REAL NOT NULL DEFAULT 0,
      unit_cost REAL NOT NULL DEFAULT 0, sell_price REAL NOT NULL DEFAULT 0, supplier_id INTEGER, location TEXT, notes TEXT,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL
    );
    CREATE TABLE IF NOT EXISTS purchase_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT, supplier_id INTEGER, status TEXT NOT NULL DEFAULT 'ROBOCZE',
      ordered_at TEXT, expected_at TEXT, notes TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL
    );
    CREATE TABLE IF NOT EXISTS purchase_order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT, purchase_order_id INTEGER NOT NULL, inventory_part_id INTEGER,
      part_no TEXT, name TEXT NOT NULL, qty REAL NOT NULL DEFAULT 1, unit_cost REAL NOT NULL DEFAULT 0, received_qty REAL NOT NULL DEFAULT 0,
      FOREIGN KEY(purchase_order_id) REFERENCES purchase_orders(id) ON DELETE CASCADE,
      FOREIGN KEY(inventory_part_id) REFERENCES inventory_parts(id) ON DELETE SET NULL
    );
    CREATE TABLE IF NOT EXISTS job_part_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL, supplier_id INTEGER,
      part_no TEXT, name TEXT NOT NULL, qty REAL NOT NULL DEFAULT 1, unit_cost REAL NOT NULL DEFAULT 0, unit_price REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'DO_ZAMOWIENIA', external_order_no TEXT, expected_at TEXT, ordered_at TEXT, received_at TEXT, installed_at TEXT, returned_at TEXT,
      notes TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE, FOREIGN KEY(supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_job_parts_order ON job_part_orders(order_id);
    CREATE INDEX IF NOT EXISTS idx_job_parts_status ON job_part_orders(status);
    CREATE INDEX IF NOT EXISTS idx_inventory_part_no ON inventory_parts(part_no);
    CREATE INDEX IF NOT EXISTS idx_purchase_status ON purchase_orders(status);
    CREATE INDEX IF NOT EXISTS idx_attachments_order ON attachments(order_id);

    CREATE TABLE IF NOT EXISTS communications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      direction TEXT NOT NULL DEFAULT 'OUT',
      channel TEXT NOT NULL DEFAULT 'TELEFON',
      message TEXT NOT NULL,
      contact_name TEXT,
      needs_reply INTEGER NOT NULL DEFAULT 0,
      resolved INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_communications_order ON communications(order_id);
    CREATE INDEX IF NOT EXISTS idx_communications_reply ON communications(needs_reply,resolved);

    CREATE TABLE IF NOT EXISTS approvals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      amount REAL NOT NULL DEFAULT 0,
      scope TEXT NOT NULL DEFAULT '',
      channel TEXT NOT NULL DEFAULT 'TELEFON',
      note TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      decided_at TEXT,
      FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_approvals_order ON approvals(order_id);

    CREATE TABLE IF NOT EXISTS order_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      event_type TEXT NOT NULL,
      title TEXT NOT NULL,
      details TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_order_events_order ON order_events(order_id);


    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      method TEXT NOT NULL DEFAULT 'GOTOWKA',
      reference TEXT,
      note TEXT,
      paid_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_payments_order ON payments(order_id);

    CREATE TABLE IF NOT EXISTS closeout_checks (
      order_id INTEGER PRIMARY KEY,
      customer_approved INTEGER NOT NULL DEFAULT 0,
      diagnosis_documented INTEGER NOT NULL DEFAULT 0,
      parts_documented INTEGER NOT NULL DEFAULT 0,
      work_logged INTEGER NOT NULL DEFAULT 0,
      qc_done INTEGER NOT NULL DEFAULT 0,
      payment_checked INTEGER NOT NULL DEFAULT 0,
      release_notes_done INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS sales_refs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      document_type TEXT NOT NULL DEFAULT 'PARAGON',
      document_no TEXT,
      issued_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      note TEXT,
      FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_sales_refs_order ON sales_refs(order_id);

    CREATE TABLE IF NOT EXISTS service_reminders_v2 (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vehicle_id INTEGER NOT NULL,
      order_id INTEGER,
      title TEXT NOT NULL,
      due_date TEXT,
      due_mileage INTEGER,
      note TEXT,
      status TEXT NOT NULL DEFAULT 'OPEN',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE,
      FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_service_reminders_v2_vehicle ON service_reminders_v2(vehicle_id);

    CREATE TABLE IF NOT EXISTS message_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      body TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'OTHER',
      active INTEGER NOT NULL DEFAULT 1
    );



    CREATE TABLE IF NOT EXISTS vehicle_findings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vehicle_id INTEGER NOT NULL, source_order_id INTEGER, category TEXT NOT NULL DEFAULT 'USTERKA',
      title TEXT NOT NULL, details TEXT, severity TEXT NOT NULL DEFAULT 'INFO', status TEXT NOT NULL DEFAULT 'OPEN',
      due_date TEXT, due_mileage INTEGER, resolved_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE,
      FOREIGN KEY(source_order_id) REFERENCES orders(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_vehicle_findings_vehicle ON vehicle_findings(vehicle_id,status);

    CREATE TABLE IF NOT EXISTS order_qc (
      id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL, check_key TEXT NOT NULL, label TEXT NOT NULL,
      checked INTEGER NOT NULL DEFAULT 0, note TEXT, checked_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(order_id,check_key), FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_order_qc_order ON order_qc(order_id);

    CREATE TABLE IF NOT EXISTS work_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, group_name TEXT NOT NULL DEFAULT 'Własne', variant TEXT,
      scope TEXT, hours REAL NOT NULL DEFAULT 1, rate REAL NOT NULL DEFAULT 220,
      pre_json TEXT NOT NULL DEFAULT '[]', steps_json TEXT NOT NULL DEFAULT '[]', qc_json TEXT NOT NULL DEFAULT '[]',
      parts_json TEXT NOT NULL DEFAULT '[]', materials_json TEXT NOT NULL DEFAULT '[]', recommendations_json TEXT NOT NULL DEFAULT '[]',
      safety_json TEXT NOT NULL DEFAULT '[]', active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_work_templates_group ON work_templates(group_name,active);

    CREATE TABLE IF NOT EXISTS technical_manual_pages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL, section TEXT NOT NULL DEFAULT 'Ogólne', subsection TEXT,
      make TEXT, model TEXT, generation TEXT, year_from INTEGER, year_to INTEGER, engine TEXT, engine_code TEXT, gearbox_code TEXT,
      work_tags TEXT, page_type TEXT NOT NULL DEFAULT 'IMAGE', file_path TEXT, mime TEXT,
      source_type TEXT NOT NULL DEFAULT 'WORKSHOP', source_name TEXT, source_ref TEXT, source_date TEXT,
      verification_level TEXT NOT NULL DEFAULT 'WORKSHOP', notes TEXT, sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_manual_vehicle ON technical_manual_pages(make,model,engine_code,section);

    CREATE TABLE IF NOT EXISTS technical_manual_hotspots (
      id INTEGER PRIMARY KEY AUTOINCREMENT, manual_page_id INTEGER NOT NULL,
      x REAL NOT NULL DEFAULT 0.5, y REAL NOT NULL DEFAULT 0.5, w REAL NOT NULL DEFAULT 0.03, h REAL NOT NULL DEFAULT 0.03,
      label TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'TORQUE', value TEXT, unit TEXT, angle TEXT, note TEXT,
      source_type TEXT NOT NULL DEFAULT 'WORKSHOP', source_name TEXT, source_ref TEXT,
      verification_level TEXT NOT NULL DEFAULT 'WORKSHOP', technical_data_id INTEGER, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(manual_page_id) REFERENCES technical_manual_pages(id) ON DELETE CASCADE,
      FOREIGN KEY(technical_data_id) REFERENCES technical_data_entries(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_manual_hotspots_page ON technical_manual_hotspots(manual_page_id);

    CREATE TABLE IF NOT EXISTS technical_manual_steps (
      id INTEGER PRIMARY KEY AUTOINCREMENT, manual_page_id INTEGER NOT NULL, step_no INTEGER NOT NULL DEFAULT 1,
      title TEXT NOT NULL, instruction TEXT, warning TEXT, tool TEXT, technical_data_id INTEGER,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(manual_page_id) REFERENCES technical_manual_pages(id) ON DELETE CASCADE,
      FOREIGN KEY(technical_data_id) REFERENCES technical_data_entries(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_manual_steps_page ON technical_manual_steps(manual_page_id,step_no);

    CREATE TABLE IF NOT EXISTS app_settings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      setting_key TEXT NOT NULL UNIQUE,
      value TEXT NOT NULL DEFAULT '',
      cloud_id TEXT,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      deleted_at TEXT,
      version INTEGER NOT NULL DEFAULT 1
    );
    INSERT OR IGNORE INTO app_settings(setting_key,value,cloud_id,updated_at,version)
      VALUES ('monthly_target','50000','monthly-target',CURRENT_TIMESTAMP,1);

    CREATE TABLE IF NOT EXISTS sync_meta (
      key TEXT PRIMARY KEY,
      value TEXT
    );
    CREATE TABLE IF NOT EXISTS sync_queue (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entity_type TEXT NOT NULL,
      row_id INTEGER,
      cloud_id TEXT,
      operation TEXT NOT NULL DEFAULT 'UPSERT',
      queued_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_sync_queue_entity ON sync_queue(entity_type,row_id);

  `)


  const manualHotspotCols=db.prepare("PRAGMA table_info(technical_manual_hotspots)").all().map(x=>x.name)
  if(!manualHotspotCols.includes('part_hint')) db.exec("ALTER TABLE technical_manual_hotspots ADD COLUMN part_hint TEXT")
  if(!manualHotspotCols.includes('tool_hint')) db.exec("ALTER TABLE technical_manual_hotspots ADD COLUMN tool_hint TEXT")
  if(!manualHotspotCols.includes('sequence_ref')) db.exec("ALTER TABLE technical_manual_hotspots ADD COLUMN sequence_ref TEXT")

  // Snapshot katalogu: pozycja historyczna nie może zmienić się po edycji katalogu.
  const ensureColumns=(table,columns)=>{
    const existing=db.prepare(`PRAGMA table_info(${table})`).all().map(x=>x.name)
    for(const [name,type] of columns) if(!existing.includes(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`)
  }
  const catalogSnapshotColumns=[
    ['catalog_work_id','TEXT'],['catalog_variant_id','TEXT'],['work_name','TEXT'],['variant_name','TEXT'],
    ['customer_description','TEXT'],['technical_description','TEXT'],['hours_snapshot','REAL'],['price_snapshot','REAL']
  ]
  ensureColumns('order_items',catalogSnapshotColumns)
  ensureColumns('order_items',[['oe_number','TEXT']])
  ensureColumns('quote_items',catalogSnapshotColumns)
  ensureColumns('work_procedure_runs',[['catalog_work_id','TEXT'],['catalog_variant_id','TEXT'],['technical_description','TEXT'],['technical_data_key','TEXT']])
  ensureColumns('inventory_parts',[['barcode','TEXT'],['brand','TEXT'],['category','TEXT'],['description','TEXT'],['image_url','TEXT'],['lookup_source','TEXT'],['lookup_url','TEXT']])
  ensureColumns('job_part_orders',[['oe_number','TEXT'],['inventory_part_id','INTEGER'],['vehicle_snapshot','TEXT'],['supplier_name','TEXT'],['barcode','TEXT'],['brand','TEXT'],['vehicle_fitment','TEXT'],['cross_numbers','TEXT'],['lookup_source','TEXT'],['lookup_url','TEXT']])
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_inventory_parts_barcode ON inventory_parts(barcode) WHERE barcode IS NOT NULL AND barcode!=''")

  db.exec(`
    CREATE TABLE IF NOT EXISTS delivery_document_imports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      supplier_name TEXT,
      document_no TEXT,
      document_date TEXT,
      gross_total REAL NOT NULL DEFAULT 0,
      items_gross_total REAL NOT NULL DEFAULT 0,
      item_count INTEGER NOT NULL DEFAULT 0,
      quantity INTEGER NOT NULL DEFAULT 0,
      items_json TEXT NOT NULL DEFAULT '[]',
      file_path TEXT NOT NULL DEFAULT '',
      storage_path TEXT,
      mime TEXT,
      size_bytes INTEGER,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_delivery_document_date ON delivery_document_imports(document_date,created_at);
    CREATE INDEX IF NOT EXISTS idx_delivery_document_number ON delivery_document_imports(document_no);
  `)

  const syncTables=['app_settings','customers','vehicles','orders','diagnostics','order_notes','job_part_orders','payments','appointments','suppliers','inventory_parts','order_items','work_logs','communications','approvals','order_events','sales_refs','service_reminders_v2','attachments','delivery_document_imports','signatures','work_procedure_runs','technical_data_entries','vehicle_findings','order_qc','work_templates','technical_manual_pages','technical_manual_hotspots','technical_manual_steps']
  for(const table of syncTables){
    const names=db.prepare(`PRAGMA table_info(${table})`).all().map(x=>x.name)
    if(!names.includes('cloud_id')) db.exec(`ALTER TABLE ${table} ADD COLUMN cloud_id TEXT`)
    if(!names.includes('updated_at')) db.exec(`ALTER TABLE ${table} ADD COLUMN updated_at TEXT`)
    if(!names.includes('deleted_at')) db.exec(`ALTER TABLE ${table} ADD COLUMN deleted_at TEXT`)
    if(!names.includes('version')) db.exec(`ALTER TABLE ${table} ADD COLUMN version INTEGER NOT NULL DEFAULT 1`)
    db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_${table}_cloud_id ON ${table}(cloud_id) WHERE cloud_id IS NOT NULL`)
    db.prepare(`UPDATE ${table} SET cloud_id=lower(hex(randomblob(16))) WHERE cloud_id IS NULL`).run()
    if(names.includes('created_at')) db.prepare(`UPDATE ${table} SET updated_at=COALESCE(updated_at,created_at,CURRENT_TIMESTAMP)`).run()
    else db.prepare(`UPDATE ${table} SET updated_at=COALESCE(updated_at,CURRENT_TIMESTAMP)`).run()
    db.exec(`
      CREATE TRIGGER IF NOT EXISTS sync_${table}_assign_cloud AFTER INSERT ON ${table}
      WHEN NEW.cloud_id IS NULL
      BEGIN
        UPDATE ${table} SET cloud_id=lower(hex(randomblob(16))),updated_at=CURRENT_TIMESTAMP WHERE id=NEW.id;
      END;
      CREATE TRIGGER IF NOT EXISTS sync_${table}_insert AFTER INSERT ON ${table}
      WHEN NEW.cloud_id IS NOT NULL AND COALESCE((SELECT value FROM sync_meta WHERE key='applying_remote'),'0')!='1'
      BEGIN
        INSERT INTO sync_queue(entity_type,row_id,cloud_id,operation) VALUES ('${table}',NEW.id,NEW.cloud_id,'UPSERT');
      END;
      CREATE TRIGGER IF NOT EXISTS sync_${table}_update AFTER UPDATE ON ${table}
      WHEN COALESCE((SELECT value FROM sync_meta WHERE key='applying_remote'),'0')!='1'
      BEGIN
        UPDATE ${table} SET updated_at=CURRENT_TIMESTAMP,version=COALESCE(OLD.version,1)+1 WHERE id=NEW.id AND NEW.updated_at IS OLD.updated_at;
        DELETE FROM sync_queue WHERE entity_type='${table}' AND row_id=NEW.id;
        INSERT INTO sync_queue(entity_type,row_id,cloud_id,operation) VALUES ('${table}',NEW.id,COALESCE(NEW.cloud_id,OLD.cloud_id),'UPSERT');
      END;
      CREATE TRIGGER IF NOT EXISTS sync_${table}_delete AFTER DELETE ON ${table}
      WHEN COALESCE((SELECT value FROM sync_meta WHERE key='applying_remote'),'0')!='1'
      BEGIN
        DELETE FROM sync_queue WHERE entity_type='${table}' AND cloud_id=OLD.cloud_id;
        INSERT INTO sync_queue(entity_type,row_id,cloud_id,operation) VALUES ('${table}',NULL,OLD.cloud_id,'DELETE');
      END;
    `)
  }

  const attachmentCols=db.prepare("PRAGMA table_info(attachments)").all().map(x=>x.name)
  if(!attachmentCols.includes('storage_path')) db.exec('ALTER TABLE attachments ADD COLUMN storage_path TEXT')
  if(!attachmentCols.includes('size_bytes')) db.exec('ALTER TABLE attachments ADD COLUMN size_bytes INTEGER')
  if(!attachmentCols.includes('sha256')) db.exec('ALTER TABLE attachments ADD COLUMN sha256 TEXT')
  if(!attachmentCols.includes('category')) db.exec("ALTER TABLE attachments ADD COLUMN category TEXT NOT NULL DEFAULT 'PRZYJECIE'")
  // Załączniki i podpisy weszły do synchronizacji w 0.19. Istniejące rekordy też muszą trafić do kolejki.
  db.prepare(`INSERT INTO sync_queue(entity_type,row_id,cloud_id,operation)
    SELECT 'attachments',a.id,a.cloud_id,'UPSERT' FROM attachments a
    WHERE a.cloud_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM sync_queue q WHERE q.entity_type='attachments' AND q.row_id=a.id)`).run()
  db.prepare(`INSERT INTO sync_queue(entity_type,row_id,cloud_id,operation)
    SELECT 'signatures',a.id,a.cloud_id,'UPSERT' FROM signatures a
    WHERE a.cloud_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM sync_queue q WHERE q.entity_type='signatures' AND q.row_id=a.id)`).run()

  const procedureCols=db.prepare("PRAGMA table_info(work_procedure_runs)").all().map(x=>x.name)
  if(!procedureCols.includes('technical_json')) db.exec("ALTER TABLE work_procedure_runs ADD COLUMN technical_json TEXT NOT NULL DEFAULT '[]'")
  const vehicleCols=db.prepare("PRAGMA table_info(vehicles)").all().map(x=>x.name)
  if(!vehicleCols.includes('generation')) db.exec('ALTER TABLE vehicles ADD COLUMN generation TEXT')
  if(!vehicleCols.includes('power_hp')) db.exec('ALTER TABLE vehicles ADD COLUMN power_hp INTEGER')
  if(!vehicleCols.includes('engine_code')) db.exec('ALTER TABLE vehicles ADD COLUMN engine_code TEXT')
  const cols=db.prepare("PRAGMA table_info(work_logs)").all().map(x=>x.name)
  if(!cols.includes('employee_id')) db.exec('ALTER TABLE work_logs ADD COLUMN employee_id INTEGER')
  const orderCols=db.prepare("PRAGMA table_info(orders)").all().map(x=>x.name)
  if(!orderCols.includes('wait_state')) db.exec("ALTER TABLE orders ADD COLUMN wait_state TEXT NOT NULL DEFAULT 'BRAK'")
  if(!orderCols.includes('archived_at')) db.exec('ALTER TABLE orders ADD COLUMN archived_at TEXT')
  const commCols=db.prepare("PRAGMA table_info(communications)").all().map(x=>x.name)
  if(!commCols.includes('reply_due_at')) db.exec("ALTER TABLE communications ADD COLUMN reply_due_at TEXT")

}

function seed(db) {
  seedTechnicalReference(db)
  const manualCount=db.prepare('SELECT COUNT(*) c FROM technical_manual_pages').get().c
  if(!manualCount){
    const m=db.prepare(`INSERT INTO technical_manual_pages(title,section,subsection,page_type,source_type,source_name,verification_level,notes) VALUES (?,?,?,?,?,?,?,?)`).run('Szablon interaktywnego rysunku','Silnik','Szablon','DIAGRAM','WORKSHOP','Autologika','WORKSHOP','Poglądowy własny diagram do testowania hotspotów i procedur. Nie zawiera danych OEM.')
    db.prepare(`INSERT INTO technical_manual_hotspots(manual_page_id,x,y,label,kind,note,verification_level) VALUES (?,?,?,?,?,?,?)`).run(m.lastInsertRowid,.31,.35,'Wałek / koło — punkt demonstracyjny','NOTE','Dodaj zweryfikowaną wartość dopiero po przypisaniu właściwego pojazdu i źródła.','WORKSHOP')
    db.prepare(`INSERT INTO technical_manual_steps(manual_page_id,step_no,title,instruction) VALUES (?,?,?,?)`).run(m.lastInsertRowid,1,'Przypisz pojazd i źródło','Uzupełnij markę, model, kod silnika oraz źródło przed dodawaniem danych technicznych.')
  }
  const empCount=db.prepare('SELECT COUNT(*) c FROM employees').get().c
  if(!empCount) db.prepare('INSERT INTO employees(name,role,hourly_cost) VALUES (?,?,?)').run('Właściciel','Diagnosta / właściciel',0)
  const count = db.prepare('SELECT COUNT(*) c FROM customers').get().c
  if (count) return
  const c = db.prepare('INSERT INTO customers(name,phone,email,company,notes) VALUES (?,?,?,?,?)')
    .run('Klient demo','500 600 700','demo@autologika.pl','','Dane demonstracyjne')
  const v = db.prepare('INSERT INTO vehicles(customer_id,plate,vin,make,model,year,engine,mileage) VALUES (?,?,?,?,?,?,?,?)')
    .run(c.lastInsertRowid,'ZPL 12345','WVWZZZ1KZBW000001','Volkswagen','Touran',2011,'2.0 TDI',224500)
  const o = db.prepare(`INSERT INTO orders(vehicle_id,title,complaint,status,priority,diagnosis_limit,labor_hours,labor_rate,diagnosis_fee,source,due_at)
              VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
    .run(v.lastInsertRowid,'Diagnostyka braku mocy','Auto traci moc po rozgrzaniu','DIAGNOZA','NORMALNY',350,1.2,250,300,'polecenie',new Date(Date.now()+86400000).toISOString())
  db.prepare('INSERT INTO reminders(vehicle_id,title,due_date,due_mileage) VALUES (?,?,?,?)')
    .run(v.lastInsertRowid,'Serwis olejowy',new Date(Date.now()+45*86400000).toISOString().slice(0,10),234500)
  db.prepare('INSERT INTO order_items(order_id,kind,name,qty,unit_cost,unit_price,part_no,supplier) VALUES (?,?,?,?,?,?,?,?)')
    .run(o.lastInsertRowid,'CZESC','Filtr paliwa',1,75,105,'DEMO-001','Hurtownia demo')
  const start = new Date(Date.now()+2*3600000); const end = new Date(start.getTime()+90*60000)
  db.prepare('INSERT INTO appointments(order_id,vehicle_id,title,start_at,end_at,bay,status) VALUES (?,?,?,?,?,?,?)')
    .run(o.lastInsertRowid,v.lastInsertRowid,'Diagnostyka braku mocy',start.toISOString(),end.toISOString(),'Stanowisko 1','PLAN')
}

module.exports = { getDb, createVersionBackup, databasePath, backupDirectory, SCHEMA_VERSION, migrateSchemaV8, migrateSchemaV9, migrateSchemaV10, migrateSchemaV12, migrateSchemaV13, migrateSchemaV14, migrateSchemaV15, migrateSchemaV16, migrateSchemaV17, migrateSchemaV18, migrateSchemaV19 }
