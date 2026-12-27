const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {spawnSync}=require('node:child_process')
const electron=require('electron'),root=path.resolve(__dirname,'..')

// Exercise the actual better-sqlite3 build and getDb, without a display or any
// operator data. Electron's Node ABI matches the native dependency in CI.
function nativeFixture(fn){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'al-db-safety-'))
 const prefix=`const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
 const dir=${JSON.stringify(dir)},file=path.join(dir,'autologika.db'),root=${JSON.stringify(root)};
 const load=Module._load;Module._load=function(id,...args){if(id==='electron')return{app:{getPath:()=>dir,getVersion:()=> 'test'}};return load.call(this,id,...args)};
 const Database=require('better-sqlite3'),dbModule=path.join(root,'electron/db.cjs');
 const freshModule=()=>{delete require.cache[dbModule];return require(dbModule)};
 const legacy=()=>{const d=new Database(file);d.exec("CREATE TABLE legacy_marker(id INTEGER PRIMARY KEY,value TEXT); INSERT INTO legacy_marker VALUES(1,'synthetic');");d.close()};
 const inspect=()=>{const d=new Database(file);assert.equal(d.prepare('SELECT value FROM legacy_marker WHERE id=1').get().value,'synthetic');return d};
 `
 const run=(source,{exit=0}={})=>{
  const result=spawnSync(electron,['-e',prefix+source],{cwd:root,env:{...process.env,ELECTRON_RUN_AS_NODE:'1'},encoding:'utf8',timeout:30000})
  assert.ifError(result.error);assert.equal(result.status,exit,result.stderr||result.stdout)
  return result.stdout
 }
 try{fn(run)}finally{fs.rmSync(dir,{recursive:true,force:true})}
}

test('migration snapshot includes committed WAL data even with an older reader pinning the WAL',()=>nativeFixture(run=>run(`
 legacy();const writer=new Database(file);writer.pragma('journal_mode=WAL');writer.pragma('wal_autocheckpoint=0');writer.pragma('wal_checkpoint(TRUNCATE)');
 const reader=new Database(file);reader.exec('BEGIN');reader.prepare('SELECT * FROM legacy_marker').all();writer.exec("INSERT INTO legacy_marker VALUES(2,'committed WAL')");
 const mod=freshModule(),db=mod.getDb();assert.equal(db.prepare('SELECT COUNT(*) n FROM legacy_marker').get().n,2);
 const name=fs.readdirSync(mod.backupDirectory()).find(n=>n.endsWith('.db')),copy=new Database(path.join(mod.backupDirectory(),name),{readonly:true});
 assert.equal(copy.prepare('SELECT COUNT(*) n FROM legacy_marker').get().n,2);assert.equal(copy.pragma('user_version',{simple:true}),0);copy.close();
 const manifest=JSON.parse(fs.readFileSync(path.join(mod.backupDirectory(),name.replace(/\.db$/,'.json')),'utf8'));
 assert.equal(manifest.verification.quickCheck,'ok');assert.equal(manifest.verification.foreignKeyErrors,0);assert.match(manifest.verification.sha256,/^[a-f0-9]{64}$/);
 reader.exec('ROLLBACK');reader.close();writer.close();db.close();
 `)))

for(const phase of ['migration','seed'])test('failure during '+phase+' rolls back the full upgrade and permits a clean retry',()=>nativeFixture(run=>run(`
 legacy();const mod=freshModule(),method=${JSON.stringify(phase==='migration'?'pragma':'prepare')},original=Database.prototype[method];
 Database.prototype[method]=function(sql,...args){if(${phase==='migration'?"String(sql)==='user_version = 20'":"String(sql).includes('SELECT COUNT(*) c FROM technical_manual_pages')"})throw new Error('injected failure');return original.call(this,sql,...args)};
 let error;try{mod.getDb()}catch(e){error=e}finally{Database.prototype[method]=original}
 assert.match(error?.message||'',/injected failure/);assert.ok(error.backupPath);assert.ok(fs.existsSync(error.backupPath));
 const before=inspect();assert.equal(before.pragma('user_version',{simple:true}),0);assert.equal(before.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type='table'").get().n,1);before.close();
 const retry=mod.getDb();assert.equal(retry.pragma('user_version',{simple:true}),mod.SCHEMA_VERSION);assert.equal(retry.pragma('foreign_keys',{simple:true}),1);retry.close();
 `)))

test('no free space for snapshot blocks migration and leaves the original logical data intact',()=>nativeFixture(run=>run(`
 legacy();const original=Database.prototype.prepare;Database.prototype.prepare=function(sql,...args){if(String(sql).includes('VACUUM INTO'))throw Object.assign(new Error('SQLITE_FULL'),{code:'SQLITE_FULL'});return original.call(this,sql,...args)};
 assert.throws(()=>freshModule().getDb(),/SQLITE_FULL/);Database.prototype.prepare=original;
 const d=inspect();assert.equal(d.pragma('user_version',{simple:true}),0);d.close();assert.deepEqual(fs.readdirSync(path.join(dir,'backups')),[]);
 `)))

test('corrupt and empty existing database files are not silently replaced by an empty workshop',()=>{
 for(const content of ['not sqlite',''])nativeFixture(run=>run(`
 fs.writeFileSync(file,${JSON.stringify(content)});const before=fs.readFileSync(file);assert.throws(()=>freshModule().getDb());assert.deepEqual(fs.readFileSync(file),before);
 `))
})

test('newer schema is rejected without modifying the database',()=>nativeFixture(run=>run(`
 legacy();const d=new Database(file);d.pragma('user_version=999');d.close();const before=fs.readFileSync(file);
 assert.throws(()=>freshModule().getDb(),/nowszy schemat/);assert.deepEqual(fs.readFileSync(file),before);
 `)))

test('existing orphan records block update, but are never deleted automatically',()=>nativeFixture(run=>run(`
 legacy();const d=new Database(file);d.pragma('foreign_keys=OFF');d.exec('CREATE TABLE parent(id INTEGER PRIMARY KEY);CREATE TABLE child(id INTEGER PRIMARY KEY,parent_id REFERENCES parent(id));INSERT INTO child VALUES(1,99)');d.close();
 assert.throws(()=>freshModule().getDb(),/niespójne/);const check=inspect();assert.equal(check.prepare('SELECT parent_id FROM child').get().parent_id,99);assert.equal(check.pragma('user_version',{simple:true}),0);check.close();
 `)))

test('an abrupt process exit halfway through migration recovers to the original schema on reopening',()=>nativeFixture(run=>{
 run(`legacy();const original=Database.prototype.pragma;Database.prototype.pragma=function(sql,...args){if(String(sql)==='user_version = 20')process.exit(79);return original.call(this,sql,...args)};freshModule().getDb();`,{exit:79})
 run(`const d=inspect();assert.equal(d.pragma('user_version',{simple:true}),0);assert.equal(d.pragma('integrity_check',{simple:true}),'ok');d.close();const m=freshModule(),db=m.getDb();assert.equal(db.pragma('user_version',{simple:true}),m.SCHEMA_VERSION);db.close();`)
}))

test('failure before snapshot publication leaves only an ignored partial file, never a confirmed backup',()=>nativeFixture(run=>{
 run(`legacy();const original=Database.prototype.prepare;Database.prototype.prepare=function(sql,...args){if(String(sql).includes('VACUUM INTO'))return{run:p=>{fs.writeFileSync(p,'incomplete');process.exit(79)}};return original.call(this,sql,...args)};freshModule().getDb();`,{exit:79})
 run(`const d=inspect();assert.equal(d.pragma('user_version',{simple:true}),0);d.close();assert.ok(fs.readdirSync(path.join(dir,'backups')).every(f=>f.endsWith('.partial')));const m=freshModule(),db=m.getDb();assert.equal(db.pragma('user_version',{simple:true}),m.SCHEMA_VERSION);db.close();`)
}))

for(const version of [18,19])test('full schema '+version+' upgrade preserves customers and signed claim evidence',()=>nativeFixture(run=>run(`
 const mod=freshModule(),d=mod.getDb();d.exec("CREATE TABLE legacy_marker(id INTEGER PRIMARY KEY,value TEXT);INSERT INTO legacy_marker VALUES(1,'synthetic');INSERT INTO customers(id,name) VALUES(99,'Synthetic upgrade');");
 const {CLAIM_TABLES}=require('./electron/claims-schema.cjs');d.pragma('foreign_keys=OFF');
 if(${version}===18){for(const table of [...CLAIM_TABLES].reverse())d.exec('DROP TABLE '+table)}else{d.exec("ALTER TABLE claim_documents DROP COLUMN superseded_at;ALTER TABLE insurance_claims DROP COLUMN body_type;INSERT INTO insurance_claims(id,claim_no) VALUES(1,'SYNTHETIC');INSERT INTO claim_documents(claim_id,type,title,body,status,signatures_json,content_hash) VALUES(1,'CESJA','Test','evidence','SIGNED','[]','unchanged')")}
 d.pragma('user_version=${version}');d.close();const next=freshModule(),db=next.getDb();assert.equal(db.pragma('user_version',{simple:true}),20);assert.equal(db.prepare('SELECT name FROM customers WHERE id=99').get().name,'Synthetic upgrade');
 if(${version}===19){const row=db.prepare('SELECT * FROM claim_documents').get();assert.equal(row.content_hash,'unchanged');assert.equal(row.status,'SIGNED');assert.equal(row.superseded_at,null)}
 assert.equal(db.pragma('integrity_check',{simple:true}),'ok');assert.deepEqual(db.pragma('foreign_key_check'),[]);db.close();
 `)))

test('update backup is reopened, checked, hashed and published with a verification manifest',()=>nativeFixture(run=>run(`
 (async()=>{const m=freshModule(),d=m.getDb();d.exec("INSERT INTO customers(id,name) VALUES(99,'Synthetic backup')");const b=await m.createVersionBackup({targetVersion:'test'});
 const check=new Database(b.file,{readonly:true});assert.equal(check.prepare('SELECT name FROM customers WHERE id=99').get().name,'Synthetic backup');check.close();const manifest=JSON.parse(fs.readFileSync(b.manifestPath,'utf8'));
 assert.deepEqual(manifest,b.manifest);assert.equal(manifest.verification.schemaVersion,20);assert.equal(manifest.verification.sha256,require('./electron/database-safety.cjs').sha256File(b.file));assert.ok(!fs.existsSync(b.file+'.partial'));d.close();})().catch(e=>{console.error(e);process.exit(1)})
 `)))

test('nonempty corrupt backup and an fsync error cannot be promoted as successful backups',()=>nativeFixture(run=>run(`
 const safety=require('./electron/database-safety.cjs'),partial=path.join(dir,'bad.partial'),target=path.join(dir,'ready.db');fs.writeFileSync(partial,'not sqlite');assert.throws(()=>safety.finalizeBackup(partial,target,{Database,expectedSchemaVersion:0}));assert.ok(!fs.existsSync(target));fs.unlinkSync(partial);
 const d=new Database(partial);d.exec('CREATE TABLE marker(id INTEGER PRIMARY KEY)');d.close();const original=fs.fsyncSync;fs.fsyncSync=()=>{throw new Error('injected disk error')};try{assert.throws(()=>safety.finalizeBackup(partial,target,{Database,expectedSchemaVersion:0}),/disk error/)}finally{fs.fsyncSync=original}assert.ok(!fs.existsSync(target));
 `)))
