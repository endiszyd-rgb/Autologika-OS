// Prawdziwa aktualizacja: baza utworzona schematem 19 z podanego pliku claims-schema.cjs (np. z kandydata 1.1.27),
// potem otwarcie jej bieżącym programem. Użycie: run-electron-smoke.cjs claims-upgrade-smoke.cjs <stary claims-schema.cjs>
const {app}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict')
app.setPath('userData',fs.mkdtempSync(path.join(os.tmpdir(),'al-upgrade-')))
app.whenReady().then(()=>{try{
 const old=require(path.resolve(process.argv.at(-1))),Database=require('better-sqlite3'),{getDb,databasePath,backupDirectory,SCHEMA_VERSION}=require('../electron/db.cjs')
 const cols=(d,t)=>d.prepare(`PRAGMA table_info(${t})`).all().map(c=>c.name)
 // Pełna baza programu, a w niej tabele szkód zastąpione starą wersją.
 getDb().close();const db=new Database(databasePath());db.pragma('foreign_keys=OFF')
 for(const table of [...old.CLAIM_TABLES].reverse())db.exec(`DROP TABLE IF EXISTS ${table}`)
 old.migrateSchemaV19(db);assert.ok(!cols(db,'claim_documents').includes('superseded_at'),'to nie jest stary schemat')
 db.exec(`INSERT INTO insurance_claims(id,claim_no) VALUES(1,'STARA/1');INSERT INTO claim_documents(claim_id,type,title,body,status,signatures_json,content_hash) VALUES(1,'CESJA','Cesja','treść','SIGNED','[{"role":"Warsztat"}]','abc')`)
 const doc=db.prepare('SELECT * FROM claim_documents').get();db.pragma('user_version=19');db.close()
 const file=require.resolve('../electron/db.cjs');delete require.cache[file];const now=require('../electron/db.cjs').getDb()
 assert.equal(now.pragma('user_version',{simple:true}),SCHEMA_VERSION);assert.deepEqual(now.prepare('SELECT * FROM claim_documents').get(),{...doc,superseded_at:null})
 now.prepare('UPDATE claim_documents SET superseded_at=? WHERE id=1').run('2026-12-25');assert.equal(now.pragma('integrity_check',{simple:true}),'ok');assert.deepEqual(now.pragma('foreign_key_check'),[])
 const backup=fs.readdirSync(backupDirectory()).find(f=>/before-schema-19-to-\d+.*\.db$/.test(f));assert.ok(backup,'kopia przed migracją');const copy=new Database(path.join(backupDirectory(),backup),{readonly:true});assert.equal(copy.prepare('SELECT claim_no FROM insurance_claims').get().claim_no,'STARA/1');copy.close()
 console.log(`CLAIMS UPGRADE OK 19 -> ${SCHEMA_VERSION}, ${backup}`);app.exit(0)
}catch(e){console.error('CLAIMS UPGRADE FAILED',e);app.exit(1)}})
