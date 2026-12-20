const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {execFileSync}=require('node:child_process')
const {localDueReachedSql}=require('../electron/local-due.cjs')

// SQLite uses the native C clock. Windows CRT does not share Node/ICU's IANA
// timezone setting. Start a fresh process with a portable fixed-offset CRT TZ;
// obtain local fixture timestamps from that clock and verify its actual offset.
// UTC ISO fixtures still come from JavaScript, independently of SQLite.
const probe=`
const {DatabaseSync}=require('node:sqlite')
const {localDueReachedSql}=require(${JSON.stringify(path.join(__dirname,'..','electron','local-due.cjs'))})
const db=new DatabaseSync(':memory:')
db.exec('CREATE TABLE t(id INTEGER PRIMARY KEY,due TEXT)')
const localInput=minutes=>db.prepare("SELECT strftime('%Y-%m-%dT%H:%M','now','localtime',?) stamp").get(minutes+' minutes').stamp
const shift=minutes=>new Date(Date.now()+minutes*60000)
function dueRows(values,op){
  db.exec('DELETE FROM t')
  const insert=db.prepare('INSERT INTO t(id,due) VALUES (?,?)')
  values.forEach((v,i)=>insert.run(i+1,v))
  return db.prepare('SELECT id FROM t WHERE '+localDueReachedSql('t.due',op)+' ORDER BY id').all().map(r=>r.id)
}
      const values=[
        localInput(-10),                    // 1: lokalnie 10 min temu – minął
        localInput(+10),                    // 2: lokalnie za 10 min – nie
        shift(-10).toISOString(),           // 3: UTC 'Z' 10 min temu – minął
        shift(+10).toISOString(),           // 4: UTC 'Z' za 10 min – nie
        null,                               // 5: brak terminu
        'jutro',                            // 6: nieczytelne – nie
        localInput(-90).replace('T',' ')+':00', // 7: lokalnie z sekundami i spacją, 1,5 h temu
        localInput(+90),                    // 8: lokalnie za 1,5 h – nie
      ]
const reached=dueRows(values,'<='),strict=dueRows(values,'<')
const old=db.prepare("SELECT COUNT(*) c FROM t WHERE id=1 AND datetime(due)<=datetime('now')").get().c
const fixed=db.prepare('SELECT COUNT(*) c FROM t WHERE id=1 AND '+localDueReachedSql('due')).get().c
const offset=db.prepare("SELECT round((julianday('now','localtime')-julianday('now'))*1440) minutes").get().minutes
process.stdout.write(JSON.stringify({reached,strict,old,fixed,offset}))
`

function inZone(tz){
 return JSON.parse(execFileSync(process.execPath,['-e',probe],{env:{...process.env,TZ:tz},encoding:'utf8'}))
}

for(const [tz,offset] of [['UTC0',0],['CET-1',60],['EST5',-300],['JST-9',540]]){
 test(`termin lokalny i ze strefą (natywny TZ=${tz})`,()=>{
  const result=inZone(tz)
  assert.equal(result.offset,offset,'SQLite must actually use the requested offset')
  assert.deepEqual(result.reached,[1,3,7])
  assert.deepEqual(result.strict,[1,3,7])
 })
}

for(const [season,tz,offset] of [['zima','CET-1',60],['lato','EET-2',120]]){
 test(`Warszawa ${season}: dawne porównanie z UTC przegapiało miniony termin lokalny`,()=>{
  const result=inZone(tz)
  assert.equal(result.offset,offset)
  assert.equal(result.old,0)
  assert.equal(result.fixed,1)
 })
}

test('odrzuca nazwę kolumny i operator spoza listy',()=>{
  assert.throws(()=>localDueReachedSql("due) OR 1=1 --"),/kolumny/)
  assert.throws(()=>localDueReachedSql('due','>='),/operator/)
})

test('main.cjs: Do uwagi i licznik pulpitu używają terminu lokalnego',()=>{
  const src=fs.readFileSync(path.join(__dirname,'..','electron','main.cjs'),'utf8')
  assert.doesNotMatch(src,/datetime\((?:m\.)?reply_due_at\)\s*<=?\s*datetime\('now'\)/)
  assert.doesNotMatch(src,/datetime\((?:j\.)?expected_at\)\s*<\s*datetime\('now'\)/)
  assert.match(src,/localDueReachedSql\('m\.reply_due_at'\)/)
  assert.match(src,/localDueReachedSql\('j\.expected_at','<'\)/)
  assert.match(src,/localDueReachedSql\('expected_at','<'\)/)
  assert.match(src,/localDueReachedSql\('reply_due_at'\)/)
})
