const test=require('node:test')
const assert=require('node:assert/strict')
const {DatabaseSync}=require('node:sqlite')
const {_testing:{buildPayload,applyPayload,applyRemoteDeletion,reconcileOrderTotals,queueState,fetchSyncPages,pullCursor,bindAccount,timestampMs,timestampIso,remoteWins,remoteHeadsRoute,sqliteBindValue,isMissingApprovalTable,syncResultSnapshot,approvalDeploymentMessage,backgroundMode,isInvalidRefreshToken,cloudConnectionError,EXPIRED_SESSION_MESSAGE}}=require('../electron/cloud-sync.cjs')

test('expired Cloud sessions are recognized without treating network failures as invalid tokens',()=>{
 assert.equal(isInvalidRefreshToken(new Error('Auth 400: {"error_code":"refresh_token_not_found","msg":"Invalid Refresh Token: Refresh Token Not Found"}')),true)
 assert.equal(isInvalidRefreshToken(new Error('Nie można połączyć się z Supabase. ERR_NAME_NOT_RESOLVED')),false)
 assert.match(EXPIRED_SESSION_MESSAGE,/Zaloguj się ponownie/)
})

test('paused Supabase projects receive an actionable connection message',()=>{
 const message=cloudConnectionError('https://example.supabase.co/auth/v1/settings',{cause:{code:'ERR_NAME_NOT_RESOLVED'}})
 assert.match(message,/wstrzymany/)
 assert.match(message,/Resume project/)
 assert.match(cloudConnectionError('https://example.test',{message:'socket closed'}),/socket closed/)
})

test('PC compares SQLite UTC timestamps with Cloud ISO timestamps without a local timezone shift',()=>{
 assert.equal(timestampMs('2026-09-20 10:15:30'),Date.parse('2026-09-20T10:15:30.000Z'))
 assert.equal(timestampIso('2026-09-20 10:15:30'),'2026-09-20T10:15:30.000Z')
 assert.equal(remoteWins({updated_at:'2026-09-20T10:15:31.000Z'},'2026-09-20 10:15:30'),true)
 assert.equal(remoteWins({updated_at:'2026-09-20T10:15:29.000Z'},'2026-09-20 10:15:30'),false)
})

test('PC batches conflict checks for exact entity and cloud identifiers',()=>{
 const query=new URL(remoteHeadsRoute('workshop-1','orders',['order-1','order-2']),'https://example.test').searchParams
 assert.equal(query.get('workshop_id'),'eq.workshop-1')
 assert.equal(query.get('entity_type'),'eq.orders')
 assert.equal(query.get('cloud_id'),'in.(order-1,order-2)')
 assert.equal(query.get('limit'),'2')
})

test('PC converts Cloud booleans and structured JSON into SQLite bind values',()=>{
 assert.equal(sqliteBindValue(true),1)
 assert.equal(sqliteBindValue(false),0)
 assert.equal(sqliteBindValue('tekst'),'tekst')
 assert.equal(sqliteBindValue(12),12)
 assert.equal(sqliteBindValue([{key:'value'}]),'[{"key":"value"}]')
 const db=new DatabaseSync(':memory:')
 db.exec(`CREATE TABLE orders(id INTEGER PRIMARY KEY,cloud_id TEXT); CREATE TABLE order_qc(id INTEGER PRIMARY KEY,order_id INTEGER,check_key TEXT,checked INTEGER,cloud_id TEXT,updated_at TEXT); INSERT INTO orders VALUES(3,'order-cloud');`)
 applyPayload(db,'order_qc','qc-cloud',{order_cloud_id:'order-cloud',check_key:'road',checked:true},'2026-09-26T12:00:00.000Z')
 assert.deepEqual({...db.prepare("SELECT order_id,check_key,checked FROM order_qc WHERE cloud_id='qc-cloud'").get()},{order_id:3,check_key:'road',checked:1})
 db.close()
})

test('PC accepts the Android QC key field used by older mobile records',()=>{
 const db=new DatabaseSync(':memory:')
 db.exec(`CREATE TABLE orders(id INTEGER PRIMARY KEY,cloud_id TEXT); CREATE TABLE order_qc(id INTEGER PRIMARY KEY,order_id INTEGER NOT NULL,check_key TEXT NOT NULL,label TEXT NOT NULL,checked INTEGER NOT NULL DEFAULT 0,cloud_id TEXT,updated_at TEXT); INSERT INTO orders VALUES(3,'order-cloud');`)
 applyPayload(db,'order_qc','android-qc',{order_cloud_id:'order-cloud',key:'documents',label:'Dokumentacja kompletna',checked:true},'2026-09-27T12:00:00.000Z')
 assert.deepEqual({...db.prepare("SELECT order_id,check_key,label,checked FROM order_qc WHERE cloud_id='android-qc'").get()},{order_id:3,check_key:'documents',label:'Dokumentacja kompletna',checked:1})
 db.close()
})

test('PC normalizes legacy Android labor names before saving an order item',()=>{
 const db=new DatabaseSync(':memory:')
 db.exec(`CREATE TABLE orders(id INTEGER PRIMARY KEY,cloud_id TEXT); CREATE TABLE inventory_parts(id INTEGER PRIMARY KEY,cloud_id TEXT); CREATE TABLE order_items(id INTEGER PRIMARY KEY,order_id INTEGER,inventory_part_id INTEGER,kind TEXT,name TEXT,qty REAL,cloud_id TEXT,updated_at TEXT); INSERT INTO orders VALUES(3,'order-cloud');`)
 applyPayload(db,'order_items','android-labor',{order_cloud_id:'order-cloud',kind:'LABOR',name:'Diagnostyka',qty:1},'2026-10-03T12:00:00.000Z')
 assert.deepEqual({...db.prepare("SELECT order_id,kind,name,qty FROM order_items WHERE cloud_id='android-labor'").get()},{order_id:3,kind:'ROBOCIZNA',name:'Diagnostyka',qty:1})
 db.close()
})

test('missing optional approval table is distinguished from other Cloud failures',()=>{
 assert.equal(isMissingApprovalTable(new Error(`Cloud 404: {"code":"PGRST205","message":"Could not find the table 'public.customer_approval_links' in the schema cache"}`)),true)
 assert.equal(isMissingApprovalTable(new Error('Cloud 500: połączenie przerwane')),false)
 assert.equal(isMissingApprovalTable(new Error(`Cloud 404: {"code":"PGRST205","message":"Could not find public.sync_records in schema cache"}`)),false)
})

test('saved sync result retains the optional approval module warning',()=>{
 const snapshot=syncResultSnapshot({ok:true,pushed:2,pulled:3,pending:0,approvalModuleUnavailable:true,at:'2026-09-28T08:00:00.000Z'})
 assert.deepEqual(snapshot,{ok:true,error:'',pushed:2,pulled:3,conflicts:0,pending:0,approvalModuleUnavailable:true,at:'2026-09-28T08:00:00.000Z'})
})

test('remote approvals remain active when full automatic synchronization is disabled',()=>{
 const base={url:'https://example.supabase.co',key:'sb_publishable_test_key_long_enough',accessToken:'token'}
 assert.equal(backgroundMode({...base,enabled:true}),'SYNC')
 assert.equal(backgroundMode({...base,enabled:false}),'APPROVALS')
 assert.equal(backgroundMode({...base,accessToken:'',enabled:false}),'OFF')
})

test('approval deployment diagnostics identify the missing Cloud component',()=>{
 assert.equal(approvalDeploymentMessage(true,true),'Moduł zdalnych akceptacji jest gotowy.')
 assert.match(approvalDeploymentMessage(false,true),/migrację SQL/)
 assert.match(approvalDeploymentMessage(true,false,404),/Edge Function approval/)
 assert.match(approvalDeploymentMessage(true,false,401),/verify_jwt=false/)
 assert.match(approvalDeploymentMessage(true,false,500),/błędem HTTP 500/)
 assert.match(approvalDeploymentMessage(false,false),/tabeli akceptacji i Edge Function/)
})

test('PC binds the workshop to its Cloud account and protects a previously synchronized database',()=>{
 assert.equal(bindAccount({workshopId:'manual-id',lastSync:'',syncOwnerId:''},'account-1').workshopId,'account-1')
 assert.equal(bindAccount({workshopId:'account-1',lastSync:'2026-09-15T10:00:00.000Z',syncOwnerId:'account-1'},'account-1').lastSync,'2026-09-15T10:00:00.000Z')
 assert.throws(()=>bindAccount({workshopId:'account-1',lastSync:'2026-09-15T10:00:00.000Z',syncOwnerId:''},'account-2'),/innym kontem Cloud/)
 assert.throws(()=>bindAccount({workshopId:'account-1',lastSync:'',syncOwnerId:'account-1'},'account-2'),/innym kontem Cloud/)
})

test('PC downloads every page including records sharing a timestamp at the page boundary',async()=>{
 const stamp='2026-09-15T10:00:00.000Z'
 const remote=Array.from({length:2201},(_,index)=>({entity_type:index%2?'vehicles':'customers',cloud_id:index<2?'shared-id':`record-${String(index).padStart(4,'0')}`,updated_at:stamp,payload:{name:'Próba',plate:`PO ${index}`,customer_cloud_id:null}})).sort((a,b)=>a.entity_type.localeCompare(b.entity_type)||a.cloud_id.localeCompare(b.cloud_id))
 const offsets=[]
 const rows=await fetchSyncPages('workshop-1',stamp,async route=>{
  const query=new URL(route,'https://example.test').searchParams
  assert.equal(query.get('updated_at'),`gte.${stamp}`)
  assert.equal(query.get('order'),'updated_at.asc,entity_type.asc,cloud_id.asc')
  const offset=Number(query.get('offset'))
  offsets.push(offset)
  return remote.slice(offset,offset+Number(query.get('limit')))
 })
 assert.deepEqual(offsets,[0,1000,2000])
 assert.equal(rows.length,2201)
 assert.deepEqual(new Set(rows.map(row=>`${row.entity_type}:${row.cloud_id}`)).size,2201)
 const db=new DatabaseSync(':memory:')
 db.exec('CREATE TABLE customers(id INTEGER PRIMARY KEY,cloud_id TEXT,name TEXT,updated_at TEXT); CREATE TABLE vehicles(id INTEGER PRIMARY KEY,cloud_id TEXT,customer_id INTEGER,plate TEXT,updated_at TEXT);')
 for(const type of ['customers','vehicles'])for(const row of rows.filter(x=>x.entity_type===type))applyPayload(db,type,row.cloud_id,row.payload,row.updated_at)
 assert.equal(db.prepare('SELECT COUNT(*) c FROM customers').get().c,1101)
 assert.equal(db.prepare('SELECT COUNT(*) c FROM vehicles').get().c,1100)
 assert.ok(db.prepare("SELECT id FROM customers WHERE cloud_id='shared-id'").get())
 assert.ok(db.prepare("SELECT id FROM vehicles WHERE cloud_id='shared-id'").get())
})

test('a failed later page aborts the pull instead of advancing the cursor',async()=>{
 await assert.rejects(fetchSyncPages('workshop-1','2026-09-15T10:00:00.000Z',async route=>{
  if(route.includes('offset=1000'))throw new Error('Cloud 503')
  return Array.from({length:1000},()=>({updated_at:'2026-09-15T10:00:00.000Z'}))
 }),/Cloud 503/)
})

test('existing PC installations replay old cloud rows once after their queue drains',()=>{
 const config={lastSync:'2026-09-15T10:00:00.000Z',syncCursorVersion:0}
 assert.equal(pullCursor(config,1).recover,false)
 assert.equal(pullCursor(config,1).since,config.lastSync)
 assert.equal(pullCursor(config,0).since,'1970-01-01T00:00:00.000Z')
 assert.equal(pullCursor({...config,syncCursorVersion:2,lastFullSyncAt:'2026-09-15T10:00:00.000Z'},0,Date.parse('2026-09-15T10:00:00.000Z')).since,config.lastSync)
})

test('PC periodically replays older cloud rows after queued changes are sent',()=>{
 const now=Date.parse('2026-09-15T10:00:00.000Z')
 const config={lastSync:'2026-09-15T09:00:00.000Z',syncCursorVersion:2,lastFullSyncAt:new Date(now-24*60*60*1000).toISOString()}
 assert.equal(pullCursor(config,1,now).recover,false)
 assert.equal(pullCursor(config,0,now).recover,true)
 assert.equal(pullCursor({...config,lastFullSyncAt:new Date(now-60*60*1000).toISOString()},0,now).recover,false)
})

test('historical remote deletion cannot remove a newer local record during replay',()=>{
 const db=new DatabaseSync(':memory:')
 db.exec("CREATE TABLE customers(id INTEGER PRIMARY KEY,cloud_id TEXT,name TEXT,updated_at TEXT); INSERT INTO customers VALUES(1,'customer-1','Nowsza wersja','2026-09-15T12:00:00.000Z');")
 assert.equal(applyRemoteDeletion(db,'customers',{cloud_id:'customer-1',updated_at:'2026-09-14T12:00:00.000Z'}),false)
 assert.equal(db.prepare('SELECT name FROM customers WHERE id=1').get().name,'Nowsza wersja')
 assert.equal(applyRemoteDeletion(db,'customers',{cloud_id:'customer-1',updated_at:'2026-09-16T12:00:00.000Z'}),true)
 assert.equal(db.prepare('SELECT COUNT(*) c FROM customers').get().c,0)
})

test('standalone vehicle keeps a null customer through cloud synchronization',()=>{
 const db=new DatabaseSync(':memory:')
 db.exec(`CREATE TABLE customers(id INTEGER PRIMARY KEY,cloud_id TEXT); CREATE TABLE vehicles(id INTEGER PRIMARY KEY,customer_id INTEGER,plate TEXT,make TEXT,cloud_id TEXT,updated_at TEXT);`)
 applyPayload(db,'vehicles','vehicle-solo',{customer_cloud_id:null,plate:'PO SOLO1',make:'Toyota'},'2026-09-10T12:00:00.000Z')
 const row=db.prepare("SELECT * FROM vehicles WHERE cloud_id='vehicle-solo'").get()
 assert.equal(row.customer_id,null)
 assert.equal(buildPayload(db,'vehicles',row).customer_cloud_id,null)
})

test('inventory part preserves barcode and supplier through cloud synchronization',()=>{
 const db=new DatabaseSync(':memory:')
 db.exec(`CREATE TABLE suppliers(id INTEGER PRIMARY KEY,cloud_id TEXT); CREATE TABLE inventory_parts(id INTEGER PRIMARY KEY,barcode TEXT,name TEXT,vehicle_fitment TEXT,cross_numbers TEXT,supplier_id INTEGER,cloud_id TEXT,updated_at TEXT); INSERT INTO suppliers VALUES(1,'supplier-cloud'); INSERT INTO inventory_parts VALUES(1,'4006381333931','Filtr oleju','BMW Seria 3 E90','11427508969',1,'part-cloud','2026-09-10T12:00:00.000Z');`)
 const payload=buildPayload(db,'inventory_parts',db.prepare('SELECT * FROM inventory_parts WHERE id=1').get())
 assert.equal(payload.barcode,'4006381333931')
 assert.equal(payload.vehicle_fitment,'BMW Seria 3 E90')
 assert.equal(payload.cross_numbers,'11427508969')
 assert.equal(payload.supplier_cloud_id,'supplier-cloud')
 applyPayload(db,'inventory_parts','remote-part',{barcode:'0049000006346',name:'Filtr kabinowy',vehicle_fitment:'Audi A4 B8',cross_numbers:'8K0819439',supplier_cloud_id:'supplier-cloud'},'2026-09-10T13:00:00.000Z')
 const remote=db.prepare("SELECT * FROM inventory_parts WHERE cloud_id='remote-part'").get()
 assert.equal(remote.barcode,'0049000006346')
 assert.equal(remote.vehicle_fitment,'Audi A4 B8')
 assert.equal(remote.cross_numbers,'8K0819439')
 assert.equal(remote.supplier_id,1)
})

test('delivery document keeps its recognized rows while device file paths stay local',()=>{
 const db=new DatabaseSync(':memory:')
 db.exec(`CREATE TABLE delivery_document_imports(id INTEGER PRIMARY KEY,supplier_name TEXT,document_no TEXT,item_count INTEGER,items_json TEXT,file_path TEXT,storage_path TEXT,cloud_id TEXT,updated_at TEXT); INSERT INTO delivery_document_imports VALUES(1,'XENO-ŚWIST','3/WZ/2026/124',2,'[{"part_no":"M2H-254","qty":2}]','C:/local/scan.jpg','workshop/delivery/scan.jpg','delivery-1','2026-10-03T10:00:00.000Z');`)
 const payload=buildPayload(db,'delivery_document_imports',db.prepare('SELECT * FROM delivery_document_imports WHERE id=1').get())
 assert.equal(payload.file_path,undefined)
 assert.deepEqual(payload.items,[{part_no:'M2H-254',qty:2}])
 applyPayload(db,'delivery_document_imports','delivery-2',{supplier_name:'Inter Cars',document_no:'FV/12',item_count:1,items:[{part_no:'W712/95',name:'Filtr oleju',qty:1}],storage_path:'workshop/delivery/remote.jpg'},'2026-10-03T11:00:00.000Z')
 const remote=db.prepare("SELECT * FROM delivery_document_imports WHERE cloud_id='delivery-2'").get()
 assert.equal(remote.file_path,null)
 assert.equal(JSON.parse(remote.items_json)[0].part_no,'W712/95')
 db.close()
})

test('order item preserves its inventory source through cloud synchronization',()=>{
 const db=new DatabaseSync(':memory:')
 db.exec(`CREATE TABLE inventory_parts(id INTEGER PRIMARY KEY,cloud_id TEXT); CREATE TABLE orders(id INTEGER PRIMARY KEY,cloud_id TEXT); CREATE TABLE order_items(id INTEGER PRIMARY KEY,order_id INTEGER,inventory_part_id INTEGER,name TEXT,cloud_id TEXT,updated_at TEXT); INSERT INTO inventory_parts VALUES(7,'inventory-cloud'); INSERT INTO orders VALUES(3,'order-cloud'); INSERT INTO order_items VALUES(11,3,7,'Filtr oleju','item-cloud','2026-09-11T10:00:00.000Z');`)
 const payload=buildPayload(db,'order_items',db.prepare('SELECT * FROM order_items WHERE id=11').get())
 assert.equal(payload.order_cloud_id,'order-cloud')
 assert.equal(payload.inventory_part_cloud_id,'inventory-cloud')
 assert.equal(payload.inventory_part_id,undefined)
 applyPayload(db,'order_items','remote-item',{order_cloud_id:'order-cloud',inventory_part_cloud_id:'inventory-cloud',name:'Filtr kabinowy'},'2026-09-11T11:00:00.000Z')
 const remote=db.prepare("SELECT * FROM order_items WHERE cloud_id='remote-item'").get()
 assert.equal(remote.order_id,3)
 assert.equal(remote.inventory_part_id,7)
})

test('ordered part maps its inventory source and OE data between devices',()=>{
 const db=new DatabaseSync(':memory:')
 db.exec(`CREATE TABLE suppliers(id INTEGER PRIMARY KEY,cloud_id TEXT); CREATE TABLE inventory_parts(id INTEGER PRIMARY KEY,cloud_id TEXT); CREATE TABLE orders(id INTEGER PRIMARY KEY,cloud_id TEXT); CREATE TABLE job_part_orders(id INTEGER PRIMARY KEY,order_id INTEGER,supplier_id INTEGER,inventory_part_id INTEGER,name TEXT,oe_number TEXT,barcode TEXT,brand TEXT,vehicle_fitment TEXT,cross_numbers TEXT,lookup_source TEXT,lookup_url TEXT,vehicle_snapshot TEXT,cloud_id TEXT,updated_at TEXT); INSERT INTO suppliers VALUES(2,'supplier-cloud'); INSERT INTO inventory_parts VALUES(7,'inventory-cloud'); INSERT INTO orders VALUES(3,'order-cloud'); INSERT INTO job_part_orders VALUES(12,3,2,7,'Filtr oleju','11428507683','4006381333931','MANN-FILTER','BMW 320d','11428507683','Katalog producenta','https://example.test/filter','{"make":"BMW"}','job-part-cloud','2026-09-12T10:00:00.000Z');`)
 const payload=buildPayload(db,'job_part_orders',db.prepare('SELECT * FROM job_part_orders WHERE id=12').get())
 assert.equal(payload.order_cloud_id,'order-cloud')
 assert.equal(payload.supplier_cloud_id,'supplier-cloud')
 assert.equal(payload.inventory_part_cloud_id,'inventory-cloud')
 assert.equal(payload.inventory_part_id,undefined)
 assert.equal(payload.oe_number,'11428507683')
 assert.equal(payload.barcode,'4006381333931')
 assert.equal(payload.brand,'MANN-FILTER')
 assert.equal(payload.vehicle_fitment,'BMW 320d')
 applyPayload(db,'job_part_orders','remote-job-part',{order_cloud_id:'order-cloud',supplier_cloud_id:'supplier-cloud',inventory_part_cloud_id:'inventory-cloud',name:'Filtr kabinowy',oe_number:'64319313519',barcode:'5901234123457',brand:'MAHLE',vehicle_fitment:'BMW Seria 3',cross_numbers:'64319313519',lookup_source:'Katalog części',lookup_url:'https://example.test/cabin',vehicle_snapshot:'{"make":"BMW"}'},'2026-09-12T11:00:00.000Z')
 const remote=db.prepare("SELECT * FROM job_part_orders WHERE cloud_id='remote-job-part'").get()
 assert.equal(remote.order_id,3)
 assert.equal(remote.supplier_id,2)
 assert.equal(remote.inventory_part_id,7)
 assert.equal(remote.oe_number,'64319313519')
 assert.equal(remote.barcode,'5901234123457')
 assert.equal(remote.brand,'MAHLE')
 assert.equal(remote.cross_numbers,'64319313519')
})

test('recalculates order profitability after remote item changes',()=>{
 const db=new DatabaseSync(':memory:')
 db.exec(`CREATE TABLE orders(id INTEGER PRIMARY KEY,parts_cost REAL,parts_sale REAL,other_cost REAL,other_sale REAL); CREATE TABLE order_items(id INTEGER PRIMARY KEY,order_id INTEGER,kind TEXT,qty REAL,unit_cost REAL,unit_price REAL); INSERT INTO orders VALUES(3,999,999,999,999); INSERT INTO order_items VALUES(1,3,'CZESC',2,40,85); INSERT INTO order_items VALUES(2,3,'USLUGA_ZEW',1,60,100);`)
 reconcileOrderTotals(db)
 assert.deepEqual({...db.prepare('SELECT parts_cost,parts_sale,other_cost,other_sale FROM orders WHERE id=3').get()},{parts_cost:80,parts_sale:170,other_cost:60,other_sale:100})
})

test('sync queue status groups pending changes and exposes failed records',()=>{
 const db=new DatabaseSync(':memory:')
 db.exec(`CREATE TABLE sync_queue(id INTEGER PRIMARY KEY,entity_type TEXT,row_id INTEGER,operation TEXT,queued_at TEXT,attempts INTEGER,last_error TEXT); INSERT INTO sync_queue VALUES(1,'orders',8,'UPSERT','2026-09-12T10:00:00Z',0,NULL),(2,'job_part_orders',12,'UPSERT','2026-09-12T10:01:00Z',2,'Cloud 400: invalid payload'),(3,'orders',9,'DELETE','2026-09-12T10:02:00Z',0,NULL);`)
 const state=queueState(db)
 assert.equal(state.pending,3)
 assert.equal(state.failed,1)
 assert.equal(state.oldestPending,'2026-09-12T10:00:00Z')
 assert.deepEqual(state.groups.map(row=>[row.entity_type,row.total,row.failed]),[['orders',2,0],['job_part_orders',1,1]])
 assert.equal(state.queue[0].id,2)
})

test('claim records keep their local file and drop stale or orphaned remote data',()=>{
 const {migrateSchemaV19}=require('../electron/claims-schema.cjs'),db=new DatabaseSync(':memory:')
 db.exec('CREATE TABLE orders(id INTEGER PRIMARY KEY,cloud_id TEXT);CREATE TABLE vehicles(id INTEGER PRIMARY KEY,cloud_id TEXT);CREATE TABLE customers(id INTEGER PRIMARY KEY,cloud_id TEXT);CREATE TABLE order_items(id INTEGER PRIMARY KEY);CREATE TABLE job_part_orders(id INTEGER PRIMARY KEY);CREATE TABLE payments(id INTEGER PRIMARY KEY,cloud_id TEXT);INSERT INTO orders VALUES(7,\'o7\')')
 migrateSchemaV19(db)
 applyPayload(db,'insurance_claims','c1',{kind:'OC',status:'ZGLOSZONA',order_cloud_id:'o7',claim_no:'A/1'},'2026-12-01T10:00:00.000Z')
 const claim=db.prepare('SELECT * FROM insurance_claims').get();assert.equal(claim.order_id,7)
 applyPayload(db,'claim_files','f1',{claim_cloud_id:'c1',stage:'PRZED',name:'a.jpg',storage_path:'w/c1/a.jpg'},'2026-12-01T10:00:00.000Z')
 db.exec("UPDATE sync_meta SET value='1';INSERT OR IGNORE INTO sync_meta VALUES('applying_remote','1');UPDATE claim_files SET file_path='/local/a.jpg'")
 applyPayload(db,'claim_files','f1',{claim_cloud_id:'c1',stage:'PO',name:'a.jpg',storage_path:'w/c1/a.jpg'},'2026-12-01T11:00:00.000Z')
 const file=db.prepare('SELECT * FROM claim_files').get();assert.equal(file.stage,'PO');assert.equal(file.file_path,'/local/a.jpg')
 assert.ok(!('file_path' in buildPayload(db,'claim_files',file)));assert.equal(buildPayload(db,'claim_files',file).claim_cloud_id,'c1')
 applyPayload(db,'claim_files','f2',{claim_cloud_id:'missing',stage:'PO',name:'b.jpg'},'2026-12-01T11:00:00.000Z');assert.equal(db.prepare('SELECT COUNT(*) n FROM claim_files').get().n,1)
 applyPayload(db,'insurance_claims','c1',{kind:'OC',status:'PRZYJETA',order_cloud_id:'o7'},'2026-11-01T10:00:00.000Z');assert.equal(db.prepare('SELECT status FROM insurance_claims').get().status,'ZGLOSZONA')
 db.close()
})

test('signed claim photos survive a deletion from another device and return to the cloud',()=>{
 const {migrateSchemaV19}=require('../electron/claims-schema.cjs'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),db=new DatabaseSync(':memory:'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'claim-signed-'))
 try{
 db.exec("CREATE TABLE orders(id INTEGER PRIMARY KEY,cloud_id TEXT);CREATE TABLE vehicles(id INTEGER PRIMARY KEY,cloud_id TEXT);CREATE TABLE customers(id INTEGER PRIMARY KEY,cloud_id TEXT);CREATE TABLE order_items(id INTEGER PRIMARY KEY);CREATE TABLE job_part_orders(id INTEGER PRIMARY KEY);CREATE TABLE payments(id INTEGER PRIMARY KEY,cloud_id TEXT)")
 migrateSchemaV19(db);db.exec("DELETE FROM sync_queue;INSERT OR REPLACE INTO sync_meta VALUES('applying_remote','1')")
 const at='2026-12-01T10:00:00.000Z',gone='2026-12-02T10:00:00.000Z';applyPayload(db,'insurance_claims','c1',{kind:'OC',status:'NAPRAWA'},at)
 for(const id of ['f1','f2']){applyPayload(db,'claim_files',id,{claim_cloud_id:'c1',stage:'PRZED',name:id+'.jpg',storage_path:`w/c1/${id}-a.jpg`},at);fs.writeFileSync(path.join(dir,id),id);db.prepare('UPDATE claim_files SET file_path=? WHERE cloud_id=?').run(path.join(dir,id),id)}
 applyPayload(db,'claim_documents','d1',{claim_cloud_id:'c1',type:'RAPORT',title:'R',body:'B',content_hash:'h',snapshot_json:JSON.stringify({files:[{cloud_id:'f1'}]})},at)
 for(const [table,id] of [['insurance_claims','c1'],['claim_files','f1'],['claim_documents','d1']])assert.equal(applyRemoteDeletion(db,table,{cloud_id:id,updated_at:gone,deleted_at:gone}),false,id)
 assert.equal(applyRemoteDeletion(db,'claim_files',{cloud_id:'f2',updated_at:gone,deleted_at:gone}),true)
 assert.ok(fs.existsSync(path.join(dir,'f1')));assert.ok(!fs.existsSync(path.join(dir,'f2')))
 assert.deepEqual(db.prepare('SELECT cloud_id,operation FROM sync_queue ORDER BY id').all().map(r=>[r.cloud_id,r.operation]),[['c1','UPSERT'],['f1','UPSERT'],['d1','UPSERT']]);assert.ok(remoteWins({updated_at:db.prepare("SELECT updated_at FROM claim_files WHERE cloud_id='f1'").get().updated_at},gone))
 // Urządzenie, które samo usunęło zdjęcie, dostaje je z chmury z powrotem; plik pobierze się przy otwarciu.
 db.exec(`UPDATE claim_files SET deleted_at='${gone}',file_path='',updated_at='${gone}' WHERE cloud_id='f1'`);applyPayload(db,'claim_files','f1',{claim_cloud_id:'c1',stage:'PRZED',name:'f1.jpg',storage_path:'w/c1/f1-a.jpg'},'2026-12-03T10:00:00.000Z');assert.equal(db.prepare("SELECT deleted_at FROM claim_files WHERE cloud_id='f1'").get().deleted_at,null)
 }finally{db.close();fs.rmSync(dir,{recursive:true,force:true})}
})

test('two roles signed offline on two computers end up as one complete document everywhere',async()=>{
 const {migrateSchemaV19}=require('../electron/claims-schema.cjs'),{pushQueue}=require('../electron/cloud-sync.cjs')._testing,original=globalThis.fetch
 const sign=(role,name=role)=>({role,name,at:'2026-12-01T10:00:00Z',strokes:[[[1,1],[2,2]]]}),doc=signs=>({claim_cloud_id:'c1',type:'CESJA',title:'C',body:'B',content_hash:'h',snapshot_json:'{"files":[]}',status:'PARTIAL',signatures_json:JSON.stringify(signs)})
 const computer=(signs,at)=>{const db=new DatabaseSync(':memory:');db.exec("CREATE TABLE orders(id INTEGER PRIMARY KEY,cloud_id TEXT);CREATE TABLE vehicles(id INTEGER PRIMARY KEY,cloud_id TEXT);CREATE TABLE customers(id INTEGER PRIMARY KEY,cloud_id TEXT);CREATE TABLE order_items(id INTEGER PRIMARY KEY);CREATE TABLE job_part_orders(id INTEGER PRIMARY KEY);CREATE TABLE payments(id INTEGER PRIMARY KEY,cloud_id TEXT)");migrateSchemaV19(db);db.exec("INSERT OR REPLACE INTO sync_meta VALUES('applying_remote','1')");applyPayload(db,'insurance_claims','c1',{kind:'OC',status:'NAPRAWA'},'2026-12-01T09:00:00Z');applyPayload(db,'claim_documents','d1',doc(signs),at);db.exec("DELETE FROM sync_queue;INSERT INTO sync_queue(entity_type,row_id,cloud_id,operation) SELECT 'claim_documents',id,cloud_id,'UPSERT' FROM claim_documents;UPDATE sync_meta SET value='0'");return db}
 const roles=row=>JSON.parse(row.signatures_json).map(s=>s.role).sort(),local=db=>db.prepare('SELECT * FROM claim_documents').get(),queue=db=>db.prepare("SELECT last_error FROM sync_queue WHERE entity_type='claim_documents'").all()
 const config={url:'https://x.supabase.co',key:'k',accessToken:'t',workshopId:'w',deviceId:'d'};let server=null
 globalThis.fetch=async(url,{method='GET',body}={})=>{
  if(method==='GET')return new Response(JSON.stringify(server?[{...server,entity_type:'claim_documents',cloud_id:'d1'}]:[]))
  const next=JSON.parse(body),had=server?JSON.parse(server.payload.signatures_json):[],now=JSON.parse(next.payload.signatures_json);if(had.some(o=>!now.some(n=>JSON.stringify(n)===JSON.stringify(o))))return new Response('Nie mozna usunac ani zmienic istniejacego podpisu',{status:400})
  server=next;return new Response(null,{status:204})
 }
 try{
  for(const [first,second] of [['2026-12-01T10:00:00.000Z','2026-12-01T10:05:00.000Z'],['2026-12-01T10:05:00.000Z','2026-12-01T10:00:00.000Z']]){
   server=null;const A=computer([sign('Cedent')],first),B=computer([sign('Cesjonariusz')],second)
   await pushQueue(config,A);await pushQueue(config,B);assert.deepEqual(roles(server.payload),['Cedent','Cesjonariusz']);assert.equal(server.payload.status,'SIGNED');assert.deepEqual(roles(local(B)),['Cedent','Cesjonariusz']);assert.equal(queue(B).length,0)
   A.exec("UPDATE sync_meta SET value='1'");applyPayload(A,'claim_documents','d1',server.payload,server.updated_at);assert.equal(local(A).status,'SIGNED');assert.deepEqual(roles(local(A)),['Cedent','Cesjonariusz']);A.close();B.close()
  }
  // Ta sama rola podpisana przez dwie osoby to prawdziwy konflikt: nic nie ginie, reszta kolejki idzie dalej.
  server=null;const A=computer([sign('Cedent','Jan')],'2026-12-01T10:00:00.000Z'),B=computer([sign('Cedent','Anna')],'2026-12-01T10:05:00.000Z');await pushQueue(config,A);const result=await pushQueue(config,B)
  assert.equal(JSON.parse(server.payload.signatures_json)[0].name,'Jan');assert.equal(JSON.parse(local(B).signatures_json)[0].name,'Anna');assert.match(queue(B)[0].last_error,/Konflikt podpisów/);assert.equal(result.conflicts,0,'bez pełnego pobierania bazy co synchronizację');A.close();B.close()
 }finally{globalThis.fetch=original}
})

test('claim photos are uploaded without overwrite; a retry accepts only the identical file',async()=>{
 const {storageUpload,prepareClaimFileForPush}=require('../electron/cloud-sync.cjs')._testing,fs=require('node:fs'),os=require('node:os'),path=require('node:path'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'claim-upload-')),original=globalThis.fetch,config={url:'https://x.supabase.co',key:'k',accessToken:'t',workshopId:'w'},file=path.join(dir,'a.jpg'),store=new Map(),headers=[];fs.writeFileSync(file,'zdjęcie')
 const db=new DatabaseSync(':memory:');db.exec("CREATE TABLE sync_meta(key TEXT PRIMARY KEY,value TEXT);CREATE TABLE insurance_claims(id INTEGER PRIMARY KEY,cloud_id TEXT);CREATE TABLE claim_files(id INTEGER PRIMARY KEY,claim_id INTEGER,cloud_id TEXT,name TEXT,mime TEXT,file_path TEXT,storage_path TEXT);INSERT INTO insurance_claims VALUES(1,'c1')");db.prepare("INSERT INTO claim_files VALUES(1,1,'f1','a.jpg','image/jpeg',?,NULL)").run(file)
 // Zachowanie Storage API bez polityki UPDATE: upsert odrzucony zawsze, drugi zapis tej samej ścieżki to konflikt.
 globalThis.fetch=async(url,{method='GET',headers:h={},body}={})=>{const name=decodeURIComponent(String(url).split('/claim-files/')[1]||'')
  if(method==='GET')return store.has(name)?new Response(store.get(name)):new Response('not found',{status:404})
  headers.push([String(url).includes('/claim-files/')?'claim-files':'order-files',h['x-upsert']]);if(!name)return new Response('{}');if(h['x-upsert']==='true')return new Response('new row violates row-level security policy',{status:403});if(store.has(name))return new Response('Duplicate',{status:409});store.set(name,Buffer.from(body));return new Response('{}')}
 const row=()=>db.prepare('SELECT * FROM claim_files').get()
 try{
  assert.equal((await prepareClaimFileForPush(config,db,row())).storage_path,'w/c1/f1-a.jpg')
  db.exec('UPDATE claim_files SET storage_path=NULL');assert.equal((await prepareClaimFileForPush(config,db,row())).storage_path,'w/c1/f1-a.jpg','ponowienie po zerwanym połączeniu')
  db.exec('UPDATE claim_files SET storage_path=NULL');fs.writeFileSync(file,'inna treść');await assert.rejects(prepareClaimFileForPush(config,db,row()),/409/);assert.equal(row().storage_path,null);assert.equal(store.get('w/c1/f1-a.jpg').toString(),'zdjęcie')
  await storageUpload(config,'w/orders/x.jpg',file,'image/jpeg');assert.deepEqual(headers.at(-1),['order-files','true'],'pliki zleceń bez zmian');assert.ok(headers.filter(([b])=>b==='claim-files').every(([,u])=>u==='false'))
 }finally{globalThis.fetch=original;db.close();fs.rmSync(dir,{recursive:true,force:true})}
})

test('a draft edited offline adopts the version signed on another device and keeps the edit as a separate draft',async()=>{
 const {migrateSchemaV19}=require('../electron/claims-schema.cjs'),{pushQueue}=require('../electron/cloud-sync.cjs')._testing,original=globalThis.fetch,config={url:'https://x.supabase.co',key:'k',accessToken:'t',workshopId:'w',deviceId:'d'}
 const draft={claim_cloud_id:'c1',type:'CESJA',title:'Cesja',body:'B',content_hash:null,snapshot_json:null,status:'DRAFT',signatures_json:'[]'},signed={...draft,content_hash:'h',snapshot_json:'{"files":[]}',status:'PARTIAL',signatures_json:JSON.stringify([{role:'Cedent',name:'Jan',at:'2026-12-01T10:00:00Z',strokes:[[[1,1]]]}])}
 const make=()=>{const db=new DatabaseSync(':memory:');db.exec("CREATE TABLE orders(id INTEGER PRIMARY KEY,cloud_id TEXT);CREATE TABLE vehicles(id INTEGER PRIMARY KEY,cloud_id TEXT);CREATE TABLE customers(id INTEGER PRIMARY KEY,cloud_id TEXT);CREATE TABLE order_items(id INTEGER PRIMARY KEY);CREATE TABLE job_part_orders(id INTEGER PRIMARY KEY);CREATE TABLE payments(id INTEGER PRIMARY KEY,cloud_id TEXT)");migrateSchemaV19(db);db.exec("INSERT OR REPLACE INTO sync_meta VALUES('applying_remote','1')");applyPayload(db,'insurance_claims','c1',{kind:'OC',status:'NAPRAWA'},'2026-12-01T09:00:00Z');applyPayload(db,'claim_documents','d1',draft,'2026-12-01T09:30:00Z');db.exec("DELETE FROM sync_queue;UPDATE sync_meta SET value='0'");return db}
 const edit=(db,at)=>db.exec(`UPDATE sync_meta SET value='1';UPDATE claim_documents SET body='poprawka',updated_at='${at}';INSERT INTO sync_queue(entity_type,row_id,cloud_id,operation) SELECT 'claim_documents',id,cloud_id,'UPSERT' FROM claim_documents;UPDATE sync_meta SET value='0'`),docs=db=>db.prepare('SELECT title,body,content_hash,status FROM claim_documents ORDER BY id').all().map(d=>({...d})),remoteAt='2026-12-01T10:00:00Z',sent=[]
 globalThis.fetch=async(url,{method='GET',body}={})=>{if(method==='GET')return new Response(JSON.stringify([{entity_type:'claim_documents',cloud_id:'d1',payload:signed,updated_at:remoteAt,deleted_at:null}]));sent.push(JSON.parse(body));return new Response(null,{status:204})}
 try{
  for(const at of ['2026-12-01T10:05:00.000Z','2026-12-01T09:45:00.000Z'])for(const way of ['push','pull']){
   const db=make();edit(db,at);sent.length=0
   if(way==='push')await pushQueue(config,db);else{db.exec("UPDATE sync_meta SET value='1'");applyPayload(db,'claim_documents','d1',signed,remoteAt);db.exec("UPDATE sync_meta SET value='0'")}
   const [main,copy,...more]=docs(db);assert.equal(main.content_hash,'h',way+at);assert.equal(main.body,'B');assert.equal(copy.body,'poprawka');assert.equal(copy.status,'DRAFT');assert.match(copy.title,/szkic sprzed podpisu/);assert.equal(more.length,0);assert.ok(!sent.some(r=>r.cloud_id==='d1'))
   assert.equal(db.prepare("SELECT count(*) n FROM sync_queue WHERE cloud_id='d1'").get().n,0);assert.deepEqual(db.prepare('SELECT entity_type FROM sync_queue ORDER BY id').all().map(r=>r.entity_type),['claim_documents','claim_events'])
   db.exec("UPDATE sync_meta SET value='1'");applyPayload(db,'claim_documents','d1',signed,remoteAt);assert.equal(docs(db).length,2,'ponowne pobranie nie tworzy kolejnych kopii');db.close()
  }
  const plain=make();plain.exec("UPDATE sync_meta SET value='1'");applyPayload(plain,'claim_documents','d1',{...signed,body:'treść z podpisem'},remoteAt);assert.deepEqual(docs(plain).map(d=>d.body),['treść z podpisem'],'bez lokalnych zmian nie ma kopii');plain.close()
 }finally{globalThis.fetch=original}
})
