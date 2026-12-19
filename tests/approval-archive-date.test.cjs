const test=require('node:test')
const assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const path=require('node:path')

// Nazwa pliku dowodu akceptacji ma datę lokalnego dnia decyzji, niezależnie od strefy procesu testów.
function fileNameIn(timeZone,decidedAt){
  const script=`const {approvalFileName}=require(${JSON.stringify(path.join(__dirname,'..','electron','approval-archive.cjs'))});process.stdout.write(approvalFileName({documentNo:'AL-00481',approvalSequence:1},${JSON.stringify(decidedAt)}))`
  return execFileSync(process.execPath,['-e',script],{env:{...process.env,TZ:timeZone},encoding:'utf8'})
}

test('remote decision after local midnight in Poland is filed under the new local day',()=>{
  assert.equal(fileNameIn('Europe/Warsaw','2026-12-19T23:30:00Z'),'2026-12-20_AL-00481_Akceptacja-01.pdf')
  assert.equal(fileNameIn('Europe/Warsaw','2026-06-19T22:15:00+00:00'),'2026-06-20_AL-00481_Akceptacja-01.pdf')
})

test('decision late in the local evening keeps the same day',()=>{
  assert.equal(fileNameIn('Europe/Warsaw','2026-12-19T22:59:00Z'),'2026-12-19_AL-00481_Akceptacja-01.pdf')
  assert.equal(fileNameIn('Europe/Warsaw','2026-06-19T21:59:00Z'),'2026-06-19_AL-00481_Akceptacja-01.pdf')
})

test('SQLite CURRENT_TIMESTAMP without zone is treated as UTC',()=>{
  assert.equal(fileNameIn('Europe/Warsaw','2026-12-19 23:30:00'),'2026-12-20_AL-00481_Akceptacja-01.pdf')
  assert.equal(fileNameIn('UTC','2026-12-19 23:30:00'),'2026-12-19_AL-00481_Akceptacja-01.pdf')
})

test('invalid or missing decision time falls back to today instead of throwing',()=>{
  const name=fileNameIn('Europe/Warsaw','abc')
  assert.match(name,/^\d{4}-\d{2}-\d{2}_AL-00481_Akceptacja-01\.pdf$/)
})
