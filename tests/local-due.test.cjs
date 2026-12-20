const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {DatabaseSync}=require('node:sqlite')
const {localDueReachedSql}=require('../electron/local-due.cjs')

const pad=n=>String(n).padStart(2,'0')
// Format pola <input type="datetime-local"> – czas lokalny bez strefy.
const localInput=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
const shift=minutes=>new Date(Date.now()+minutes*60000)

function dueRows(db,values,op){
  db.exec('DELETE FROM t')
  const insert=db.prepare('INSERT INTO t(id,due) VALUES (?,?)')
  values.forEach((v,i)=>insert.run(i+1,v))
  return db.prepare(`SELECT id FROM t WHERE ${localDueReachedSql('t.due',op)} ORDER BY id`).all().map(r=>r.id)
}

for(const tz of ['UTC','Europe/Warsaw','America/New_York','Asia/Tokyo']){
  test(`termin lokalny i ze strefą (TZ=${tz})`,()=>{
    const previous=process.env.TZ
    process.env.TZ=tz
    try{
      const db=new DatabaseSync(':memory:')
      db.exec('CREATE TABLE t(id INTEGER PRIMARY KEY,due TEXT)')
      const values=[
        localInput(shift(-10)),             // 1: lokalnie 10 min temu – minął
        localInput(shift(+10)),             // 2: lokalnie za 10 min – nie
        shift(-10).toISOString(),           // 3: UTC 'Z' 10 min temu – minął
        shift(+10).toISOString(),           // 4: UTC 'Z' za 10 min – nie
        null,                               // 5: brak terminu
        'jutro',                            // 6: nieczytelne – nie
        localInput(shift(-90)).replace('T',' ')+':00', // 7: lokalnie z sekundami i spacją, 1,5 h temu
        localInput(shift(+90)),             // 8: lokalnie za 1,5 h – nie
      ]
      assert.deepEqual(dueRows(db,values,'<='),[1,3,7])
      assert.deepEqual(dueRows(db,values,'<'),[1,3,7])
    }finally{
      if(previous===undefined)delete process.env.TZ;else process.env.TZ=previous
    }
  })
}

test('Warszawa: dawne porównanie z UTC przegapiało miniony termin lokalny',()=>{
  const previous=process.env.TZ
  process.env.TZ='Europe/Warsaw'
  try{
    const db=new DatabaseSync(':memory:')
    db.exec('CREATE TABLE t(id INTEGER PRIMARY KEY,due TEXT)')
    db.prepare('INSERT INTO t VALUES (1,?)').run(localInput(shift(-10)))
    const old=db.prepare(`SELECT COUNT(*) c FROM t WHERE datetime(due)<=datetime('now')`).get().c
    const fixed=db.prepare(`SELECT COUNT(*) c FROM t WHERE ${localDueReachedSql('due')}`).get().c
    assert.equal(old,0)
    assert.equal(fixed,1)
  }finally{
    if(previous===undefined)delete process.env.TZ;else process.env.TZ=previous
  }
})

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
