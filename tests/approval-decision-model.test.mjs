import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createSingleFlight,decideThenReload,decisionErrorText,decisionPrompt} from '../src/approval-decision-model.mjs'

test('decision errors drop the Electron IPC prefix and keep backend text',()=>{
  const ipc=new Error("Error invoking remote method 'approvals:decide': Error: Kwota akceptacji (350.00 zł) nie odpowiada wycenie #4 (410.00 zł).")
  assert.equal(decisionErrorText(ipc),'Kwota akceptacji (350.00 zł) nie odpowiada wycenie #4 (410.00 zł).')
  assert.equal(decisionErrorText("Error invoking remote method 'approvals:decide': TypeError: x is null"),'x is null')
  assert.equal(decisionErrorText(new Error('Decyzja została już zapisana.')),'Decyzja została już zapisana.')
  assert.equal(decisionErrorText(null),'Nie udało się zapisać decyzji klienta.')
  assert.equal(decisionErrorText({message:''},'Inny komunikat'),'Inny komunikat')
})

test('approval prompt names the quote, exact amount and consequences',()=>{
  const row={id:4,document_no:'KOS/2026/12/004',scope:'Wycena #4 · Rozrząd',amount:1234.5,channel:'TELEFON'}
  const prompt=decisionPrompt(row,'APPROVED')
  assert.equal(prompt.title,'Zapisać akceptację klienta?')
  assert.match(prompt.message,/^KOS\/2026\/12\/004 · 1\s?234,50 zł$/)
  assert.equal(prompt.tone,'primary')
  assert.ok(prompt.details.some(line=>line.includes('trafią do realizacji')))
  assert.ok(prompt.details.includes('Kanał zapytania: TELEFON.'))
  const declined=decisionPrompt({scope:'Wycena #5 · Hamulce',amount:0},'DECLINED')
  assert.equal(declined.title,'Zapisać odrzucenie kosztorysu?')
  assert.equal(declined.message,'Wycena #5 · Hamulce · 0,00 zł')
  assert.equal(declined.tone,'danger')
  assert.ok(declined.details.every(Boolean),'brak pustych wierszy bez kanału')
  assert.equal(decisionPrompt({scope:'X',amount:'abc'},'APPROVED').message,'X · —')
  assert.equal(decisionPrompt({amount:10},'APPROVED',{formatMoney:v=>v+' PLN'}).message,'Kosztorys · 10 PLN')
  assert.throws(()=>decisionPrompt(row,'PENDING'),/Nieznana decyzja/)
})

test('single flight runs one task per key until it settles, also after errors',async()=>{
  const flight=createSingleFlight()
  let calls=0,release
  const gate=new Promise(resolve=>{release=resolve})
  const first=flight.run('decide-1',async()=>{calls++;await gate;return 'ok'})
  const second=await flight.run('decide-1',async()=>{calls++})
  assert.deepEqual(second,{skipped:true})
  const other=await flight.run('decide-2',async()=>{calls++;return 2})
  assert.deepEqual(other,{skipped:false,value:2})
  assert.equal(flight.has('decide-1'),true)
  release()
  assert.deepEqual(await first,{skipped:false,value:'ok'})
  assert.equal(calls,2)
  await assert.rejects(flight.run('decide-1',async()=>{throw new Error('boom')}),/boom/)
  assert.equal(flight.has('decide-1'),false,'błąd zwalnia blokadę')
  assert.equal(flight.size(),0)
})

test('decideThenReload separates a failed decision from a failed refresh',async()=>{
  let reloads=0
  assert.deepEqual(await decideThenReload(async()=>{},async()=>{reloads++}),{saved:true,message:''})
  assert.equal(reloads,1)
  const failed=await decideThenReload(async()=>{throw new Error("Error invoking remote method 'approvals:decide': Error: Zlecenie jest zamknięte.")},async()=>{reloads++})
  assert.deepEqual(failed,{saved:false,message:'Zlecenie jest zamknięte.'})
  assert.equal(reloads,1,'bez odświeżania po nieudanej decyzji')
  const refresh=await decideThenReload(async()=>{},async()=>{throw new Error('offline')})
  assert.equal(refresh.saved,true)
  assert.match(refresh.message,/^Decyzja zapisana, ale nie odświeżono listy: offline/)
  assert.deepEqual(await decideThenReload(async()=>{},undefined),{saved:true,message:''})
})

test('approval panels in main.jsx use the guarded decision flow',async()=>{
  const source=await readFile(new URL('../src/main.jsx',import.meta.url),'utf8')
  const customer=source.slice(source.indexOf('function CustomerApprovalModal'),source.indexOf('function RemoteApprovalControls'))
  assert.match(customer,/decideThenReload\(\(\)=>api\.approvals\.decide\(ap\.id,status,note\)/)
  assert.match(customer,/decisionGuard\.current/)
  assert.match(customer,/customerDecisionError/)
  assert.doesNotMatch(customer,/await api\.approvals\.decide\(ap\.id,status,note\);setBusy\(false\)/,'stary kod bez obsługi błędu')
  const panel=source.slice(source.indexOf('function ApprovalPanel'),source.indexOf('function Timeline'))
  assert.match(panel,/confirmAction\(\{\.\.\.decisionPrompt\(row,status\)/)
  assert.match(panel,/flight\.current\.run\('decide-'\+row\.id/)
  assert.doesNotMatch(panel,/onClick=\{\(\)=>api\.system\.copyText/,'kopiowanie hasha przez obsługę błędów')
  assert.doesNotMatch(panel,/onClick=\{\(\)=>api\.approvals\.openFolder/,'otwieranie folderu przez obsługę błędów')
})
