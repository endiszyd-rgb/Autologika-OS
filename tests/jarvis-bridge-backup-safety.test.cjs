const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const os=require('node:os')
const path=require('node:path')
const {DatabaseSync}=require('node:sqlite')
const {finalizeBackup,writeBackupManifest,sha256File}=require('../electron/database-safety.cjs')

// Adapter only for the better-sqlite3 pragma API; SQLite storage and queries
// are real. No Electron profile, credentials, or network is accessed.
class SQLiteFixture{
 constructor(file,options={}){this.db=new DatabaseSync(file,{readOnly:!!options.readonly,enableForeignKeyConstraints:true})}
 pragma(sql,{simple=false}={}){const rows=this.db.prepare('PRAGMA '+sql).all();return simple?Object.values(rows[0]||{})[0]:rows}
 close(){this.db.close()}
}
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jarvis-restore-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 return {dir,live:path.join(dir,'live.db'),partial:path.join(dir,'snapshot.partial'),backup:path.join(dir,'snapshot.db')}
}
function open(file){return new DatabaseSync(file)}
function setup(db){
 db.exec(`PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0; PRAGMA user_version=20;
 CREATE TABLE customers(id INTEGER PRIMARY KEY,cloud_id TEXT UNIQUE);
 CREATE TABLE orders(id INTEGER PRIMARY KEY,customer_id REFERENCES customers(id),cloud_id TEXT UNIQUE);
 CREATE TABLE appointments(id INTEGER PRIMARY KEY,order_id REFERENCES orders(id));
 CREATE TABLE sync_queue(id INTEGER PRIMARY KEY,cloud_id TEXT);
 INSERT INTO customers VALUES(1,'synthetic-customer');`)
}
function intake(db){
 db.exec(`BEGIN; INSERT INTO orders VALUES(1,1,'synthetic-order'); INSERT INTO appointments VALUES(1,1);
 INSERT INTO sync_queue VALUES(1,'synthetic-order'); COMMIT;`)
}
test('isolated restore contains the committed intake, appointment and pending queue despite pinned WAL',t=>{
 const {dir,live,partial,backup}=fixture(t),writer=open(live)
 try{
  setup(writer);writer.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  const reader=open(live)
  try{
   reader.exec('BEGIN');reader.prepare('SELECT * FROM orders').all()
   intake(writer)
   const source=open(live)
   try{source.prepare('VACUUM INTO ?').run(partial)}finally{source.close()}
   const verification=finalizeBackup(partial,backup,{Database:SQLiteFixture,expectedSchemaVersion:20})
   const manifestPath=writeBackupManifest(backup,{kind:'TEST_ONLY',verification})
   const manifest=JSON.parse(fs.readFileSync(manifestPath,'utf8'))
   assert.equal(manifest.verification.sha256,sha256File(backup))
   assert.equal(manifest.verification.bytes,fs.statSync(backup).size)
   assert.equal(manifest.verification.schemaVersion,20)
   assert.equal(fs.existsSync(partial),false)
   const restored=path.join(dir,'restored.db');fs.copyFileSync(backup,restored)
   const copy=open(restored)
   try{
    assert.equal(copy.prepare('SELECT cloud_id FROM orders').get().cloud_id,'synthetic-order')
    assert.equal(copy.prepare('SELECT order_id FROM appointments').get().order_id,1)
    assert.equal(copy.prepare('SELECT cloud_id FROM sync_queue').get().cloud_id,'synthetic-order')
    assert.equal(copy.prepare('PRAGMA integrity_check').get().integrity_check,'ok')
    assert.equal(copy.prepare('PRAGMA foreign_key_check').all().length,0)
    copy.exec("INSERT INTO customers VALUES(2,'restore-write')")
    assert.equal(writer.prepare('SELECT COUNT(*) n FROM customers').get().n,1)
   }finally{copy.close()}
   reader.exec('ROLLBACK')
  }finally{reader.close()}
 }finally{writer.close()}
})
test('snapshot rejects wrong schema and foreign-key orphans, without publishing a final file',t=>{
 const {partial,backup}=fixture(t)
 const db=new DatabaseSync(partial,{enableForeignKeyConstraints:false})
 try{db.exec('PRAGMA user_version=19; CREATE TABLE parent(id INTEGER PRIMARY KEY); CREATE TABLE child(parent_id REFERENCES parent(id));')}finally{db.close()}
 assert.throws(()=>finalizeBackup(partial,backup,{Database:SQLiteFixture,expectedSchemaVersion:20}),/schematu/)
 assert.equal(fs.existsSync(backup),false)
 const bad=new DatabaseSync(partial,{enableForeignKeyConstraints:false})
 try{bad.exec('INSERT INTO child VALUES(999)')}finally{bad.close()}
 assert.throws(()=>finalizeBackup(partial,backup,{Database:SQLiteFixture,expectedSchemaVersion:19}),/niespójne/)
 assert.equal(fs.existsSync(backup),false)
})
test('manifest hash detects byte corruption and does not attest later modifications',t=>{
 const {partial,backup}=fixture(t),db=open(partial)
 try{db.exec('PRAGMA user_version=20; CREATE TABLE x(id INTEGER PRIMARY KEY); INSERT INTO x VALUES(1)')}finally{db.close()}
 const verification=finalizeBackup(partial,backup,{Database:SQLiteFixture,expectedSchemaVersion:20})
 const manifestPath=writeBackupManifest(backup,{verification})
 fs.appendFileSync(backup,Buffer.from([0x42]))
 const manifest=JSON.parse(fs.readFileSync(manifestPath,'utf8'))
 assert.notEqual(sha256File(backup),manifest.verification.sha256)
})

test('explicit full pull can recover an older local backup even with a pending queue',async t=>{
 const T=require('../electron/cloud-sync.cjs')._testing
 const db=open(':memory:');t.after(()=>db.close())
 db.exec('CREATE TABLE sync_queue(id INTEGER PRIMARY KEY); INSERT INTO sync_queue VALUES(1)')
 const original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;T.resetReceiveCursor()})
 const conf={url:'https://synthetic.invalid',key:'synthetic',accessToken:'synthetic',workshopId:'synthetic-workshop',
  receiveCursor:700,syncCursorVersion:2,lastSync:'2026-01-02T00:00:00Z',lastFullSyncAt:new Date().toISOString()}
 const remote=[{id:1,cloud_id:'missing-after-local-restore',received_xid:500,updated_at:'2026-01-01T00:00:00Z'}]
 globalThis.fetch=async input=>{
  const u=new URL(input);assert.equal(u.origin,conf.url)
  if(u.pathname.endsWith('/rpc/sync_cursor'))return new Response('705')
  const min=Number(u.searchParams.get('received_xid')?.slice(4)||0)
  return new Response(JSON.stringify(remote.filter(r=>r.received_xid>=min)))
 }
 T.resetReceiveCursor()
 // Explicit recovery is necessary: with an intact server cursor the normal pull
 // cannot distinguish an old local DB paired with a newer cloud-sync.json.
 const ordinary=await T.pullRows(conf,db)
 assert.equal(ordinary.rows.length,0)
 const recovery=await T.pullRows(conf,db,true)
 assert.deepEqual(recovery.rows.map(r=>r.cloud_id),['missing-after-local-restore'])
 assert.equal(recovery.cursor.receiveCursor,705)
 assert.equal(db.prepare('SELECT COUNT(*) n FROM sync_queue').get().n,1)
})
