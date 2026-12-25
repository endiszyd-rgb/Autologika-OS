// Schemat 19: szkody komunikacyjne. Tylko nowe tabele; istniejące dane pozostają bez zmian.
const {SEED_INSURERS,SEED_UPDATED_AT}=require('../shared/claims/model.cjs')
const CLAIM_TABLES=['insurers','insurance_claims','claim_damages','claim_estimates','claim_estimate_items','claim_files','claim_messages','claim_documents','claim_payments','claim_invoices','claim_events']
const SYNC_COLUMNS='created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,cloud_id TEXT,updated_at TEXT,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1'
const CLAIM_FK='claim_id INTEGER NOT NULL REFERENCES insurance_claims(id) ON DELETE CASCADE'

// Te same wyzwalacze kolejki co w pozostałych tabelach synchronizowanych.
function syncTriggers(table){
 const local="COALESCE((SELECT value FROM sync_meta WHERE key='applying_remote'),'0')!='1'"
 return `CREATE UNIQUE INDEX IF NOT EXISTS idx_${table}_cloud_id ON ${table}(cloud_id) WHERE cloud_id IS NOT NULL;
 CREATE TRIGGER IF NOT EXISTS sync_${table}_assign_cloud AFTER INSERT ON ${table} WHEN NEW.cloud_id IS NULL BEGIN UPDATE ${table} SET cloud_id=lower(hex(randomblob(16))),updated_at=CURRENT_TIMESTAMP WHERE id=NEW.id; END;
 CREATE TRIGGER IF NOT EXISTS sync_${table}_insert AFTER INSERT ON ${table} WHEN NEW.cloud_id IS NOT NULL AND ${local} BEGIN INSERT INTO sync_queue(entity_type,row_id,cloud_id,operation) VALUES ('${table}',NEW.id,NEW.cloud_id,'UPSERT'); END;
 CREATE TRIGGER IF NOT EXISTS sync_${table}_update AFTER UPDATE ON ${table} WHEN ${local} BEGIN UPDATE ${table} SET updated_at=CURRENT_TIMESTAMP,version=COALESCE(OLD.version,1)+1 WHERE id=NEW.id AND NEW.updated_at IS OLD.updated_at; DELETE FROM sync_queue WHERE entity_type='${table}' AND row_id=NEW.id; INSERT INTO sync_queue(entity_type,row_id,cloud_id,operation) VALUES ('${table}',NEW.id,COALESCE(NEW.cloud_id,OLD.cloud_id),'UPSERT'); END;
 CREATE TRIGGER IF NOT EXISTS sync_${table}_delete AFTER DELETE ON ${table} WHEN ${local} BEGIN DELETE FROM sync_queue WHERE entity_type='${table}' AND cloud_id=OLD.cloud_id; INSERT INTO sync_queue(entity_type,row_id,cloud_id,operation) VALUES ('${table}',NULL,OLD.cloud_id,'DELETE'); END;`
}
function migrateSchemaV19(db){
 db.exec(`
 CREATE TABLE IF NOT EXISTS sync_meta(key TEXT PRIMARY KEY,value TEXT);
 CREATE TABLE IF NOT EXISTS sync_queue(id INTEGER PRIMARY KEY AUTOINCREMENT,entity_type TEXT NOT NULL,row_id INTEGER,cloud_id TEXT,operation TEXT NOT NULL DEFAULT 'UPSERT',queued_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,attempts INTEGER NOT NULL DEFAULT 0,last_error TEXT);
 CREATE TABLE IF NOT EXISTS insurers(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,phone TEXT,email TEXT,portal_url TEXT,address TEXT,notes TEXT,${SYNC_COLUMNS});
 CREATE TABLE IF NOT EXISTS insurance_claims(id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,vehicle_id INTEGER REFERENCES vehicles(id) ON DELETE SET NULL,customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,insurer_id INTEGER REFERENCES insurers(id) ON DELETE SET NULL,
  kind TEXT NOT NULL DEFAULT 'OC' CHECK(kind IN ('OC','AC')),status TEXT NOT NULL DEFAULT 'PRZYJETA',settlement_method TEXT NOT NULL DEFAULT 'BEZGOTOWKOWA',
  claim_no TEXT,policy_no TEXT,vin TEXT,plate TEXT,vehicle_label TEXT,body_type TEXT,mileage INTEGER,
  injured_name TEXT,injured_phone TEXT,injured_email TEXT,injured_address TEXT,injured_vat TEXT NOT NULL DEFAULT 'FULL',
  perpetrator_name TEXT,perpetrator_policy TEXT,perpetrator_plate TEXT,event_date TEXT,event_place TEXT,event_description TEXT,
  reported_at TEXT,report_due_at TEXT,deadline_basis TEXT NOT NULL DEFAULT 'STANDARD',clarified_at TEXT,owu_days INTEGER,
  adjuster_name TEXT,adjuster_phone TEXT,adjuster_email TEXT,appraiser_name TEXT,appraiser_phone TEXT,appraiser_email TEXT,
  accepted_amount REAL,accepted_at TEXT,financing_cost REAL,next_action TEXT,next_action_at TEXT,finding_decisions_json TEXT NOT NULL DEFAULT '{}',closed_at TEXT,${SYNC_COLUMNS});
 CREATE INDEX IF NOT EXISTS idx_claims_order ON insurance_claims(order_id);
 CREATE INDEX IF NOT EXISTS idx_claims_vehicle ON insurance_claims(vehicle_id);
 CREATE TABLE IF NOT EXISTS claim_damages(id INTEGER PRIMARY KEY AUTOINCREMENT,${CLAIM_FK},zone TEXT NOT NULL,damage_type TEXT NOT NULL,note TEXT,confirmed INTEGER NOT NULL DEFAULT 0,${SYNC_COLUMNS});
 CREATE TABLE IF NOT EXISTS claim_estimates(id INTEGER PRIMARY KEY AUTOINCREMENT,${CLAIM_FK},source TEXT NOT NULL CHECK(source IN ('WORKSHOP','INSURER')),revision INTEGER NOT NULL DEFAULT 1,vat_rate REAL NOT NULL DEFAULT 0,declared_net REAL,document_date TEXT,note TEXT,${SYNC_COLUMNS});
 CREATE TABLE IF NOT EXISTS claim_estimate_items(id INTEGER PRIMARY KEY AUTOINCREMENT,${CLAIM_FK},estimate_id INTEGER NOT NULL REFERENCES claim_estimates(id) ON DELETE CASCADE,category TEXT NOT NULL,name TEXT NOT NULL,qty REAL NOT NULL,unit TEXT,unit_price REAL NOT NULL DEFAULT 0,unit_cost REAL NOT NULL DEFAULT 0,part_no TEXT,part_quality TEXT,catalog_work_id TEXT,catalog_variant_id TEXT,source_note TEXT,order_item_id INTEGER REFERENCES order_items(id) ON DELETE SET NULL,job_part_order_id INTEGER REFERENCES job_part_orders(id) ON DELETE SET NULL,${SYNC_COLUMNS});
 CREATE INDEX IF NOT EXISTS idx_claim_items_estimate ON claim_estimate_items(estimate_id);
 CREATE TABLE IF NOT EXISTS claim_files(id INTEGER PRIMARY KEY AUTOINCREMENT,${CLAIM_FK},damage_id INTEGER REFERENCES claim_damages(id) ON DELETE SET NULL,estimate_id INTEGER REFERENCES claim_estimates(id) ON DELETE SET NULL,estimate_item_id INTEGER REFERENCES claim_estimate_items(id) ON DELETE SET NULL,stage TEXT NOT NULL,name TEXT NOT NULL,mime TEXT,file_path TEXT NOT NULL DEFAULT '',storage_bucket TEXT NOT NULL DEFAULT 'claim-files',storage_path TEXT,size_bytes INTEGER,sha256 TEXT,note TEXT,ocr_text TEXT,ocr_vin TEXT,${SYNC_COLUMNS});
 CREATE TABLE IF NOT EXISTS claim_messages(id INTEGER PRIMARY KEY AUTOINCREMENT,${CLAIM_FK},direction TEXT NOT NULL,channel TEXT NOT NULL,subject TEXT,body TEXT NOT NULL,contact TEXT,status TEXT NOT NULL DEFAULT 'SAVED',needs_reply INTEGER NOT NULL DEFAULT 0,reply_due_at TEXT,resolved INTEGER NOT NULL DEFAULT 0,ai_model TEXT,happened_at TEXT,${SYNC_COLUMNS});
 CREATE TABLE IF NOT EXISTS claim_documents(id INTEGER PRIMARY KEY AUTOINCREMENT,${CLAIM_FK},type TEXT NOT NULL,title TEXT NOT NULL,body TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'DRAFT',signatures_json TEXT NOT NULL DEFAULT '[]',snapshot_json TEXT,content_hash TEXT,superseded_at TEXT,${SYNC_COLUMNS});
 CREATE TABLE IF NOT EXISTS claim_payments(id INTEGER PRIMARY KEY AUTOINCREMENT,${CLAIM_FK},payment_id INTEGER REFERENCES payments(id) ON DELETE CASCADE,amount REAL NOT NULL CHECK(amount>0),paid_at TEXT NOT NULL,payer TEXT NOT NULL,payee TEXT NOT NULL,reference TEXT,note TEXT,${SYNC_COLUMNS});
 CREATE TABLE IF NOT EXISTS claim_invoices(id INTEGER PRIMARY KEY AUTOINCREMENT,${CLAIM_FK},number TEXT NOT NULL,issued_at TEXT NOT NULL,due_at TEXT NOT NULL,net REAL NOT NULL,vat REAL NOT NULL DEFAULT 0,gross REAL NOT NULL CHECK(gross>0),vat_rate REAL NOT NULL DEFAULT 0,payer TEXT NOT NULL,${SYNC_COLUMNS});
 CREATE TABLE IF NOT EXISTS claim_events(id INTEGER PRIMARY KEY AUTOINCREMENT,${CLAIM_FK},event_type TEXT NOT NULL,title TEXT NOT NULL,details TEXT,${SYNC_COLUMNS});
 `)
 if(!db.prepare('PRAGMA table_info(insurance_claims)').all().some(c=>c.name==='body_type'))db.exec('ALTER TABLE insurance_claims ADD COLUMN body_type TEXT')
 if(!db.prepare('PRAGMA table_info(claim_documents)').all().some(c=>c.name==='superseded_at'))db.exec('ALTER TABLE claim_documents ADD COLUMN superseded_at TEXT')
 for(const table of CLAIM_TABLES){db.exec(syncTriggers(table));if(!['insurers','insurance_claims'].includes(table))db.exec(`CREATE INDEX IF NOT EXISTS idx_${table}_claim ON ${table}(claim_id)`)}
 const seed=db.prepare('INSERT OR IGNORE INTO insurers(name,cloud_id,created_at,updated_at) VALUES (?,?,?,?)')
 for(const insurer of SEED_INSURERS)seed.run(insurer.name,insurer.cloud_id,SEED_UPDATED_AT,SEED_UPDATED_AT)
}
// Schemat 20: bazy, które dostały wersję 19 z instalatora testowego sprzed superseded_at, uzupełniają brakujące kolumny.
// Całość schematu 19 jest powtarzalna, więc zadziała też na bazie, w której numer 19 zajęła inna gałąź.
function migrateSchemaV20(db){migrateSchemaV19(db)}
module.exports={CLAIM_TABLES,migrateSchemaV19,migrateSchemaV20}
