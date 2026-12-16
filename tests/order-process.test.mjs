import test from 'node:test'
import assert from 'node:assert/strict'
import {deriveOrderAdvice,procedureProgress,summarizeProcedures} from '../src/order-process.mjs'

const base={order:{status:'NAPRAWA',total:1000},diagnosis:{conclusion:'Potwierdzona usterka'},items:[{id:1}],parts:[],approvals:[{status:'APPROVED'}],payments:[],qcRows:[],logs:[],procedures:[]}

test('diagnoza wymaga zakresu wyceny przed przejściem do akceptacji',()=>{
 const advice=deriveOrderAdvice({...base,order:{status:'DIAGNOZA',total:0},items:[],procedures:[],approvals:[]})
 assert.equal(advice.tab,'works')
 assert.equal(advice.status,undefined)
 assert.match(advice.title,/zakres wyceny/i)
})

test('zapisany zakres pozwala przejść z diagnozy do wyceny',()=>{
 const advice=deriveOrderAdvice({...base,order:{status:'DIAGNOZA',total:300},approvals:[]})
 assert.equal(advice.status,'WYCENA')
 assert.equal(advice.tab,'quote')
})

test('gotowa wycena prowadzi do akceptacji klienta',()=>{
 const advice=deriveOrderAdvice({...base,order:{status:'WYCENA',total:300},approvals:[]})
 assert.equal(advice.status,'AKCEPTACJA')
 assert.equal(advice.wait,'DECYZJA')
})

test('akceptacja bez zakresu wraca do przygotowania wyceny',()=>{
 const advice=deriveOrderAdvice({...base,order:{status:'AKCEPTACJA',total:0},items:[],procedures:[],approvals:[]})
 assert.equal(advice.tab,'works')
 assert.equal(advice.wait,undefined)
 assert.match(advice.detail,/brakuje prac/i)
})

test('naprawa kieruje najpierw do zapisania zakresu prac',()=>{
 const advice=deriveOrderAdvice({...base,items:[]})
 assert.equal(advice.tab,'works')
 assert.match(advice.title,/zakres/i)
})

test('naprawa wymaga czasu pracy przed kontrolą jakości',()=>{
 const advice=deriveOrderAdvice(base)
 assert.equal(advice.tab,'time')
 assert.match(advice.title,/czas pracy/i)
})

test('po wykonaniu pracy zlecenie przechodzi do QC naprawy',()=>{
 const advice=deriveOrderAdvice({...base,logs:[{ended_at:'2026-09-22 10:00:00',duration_minutes:45}]})
 assert.equal(advice.status,'QC_NAPRAWY')
 assert.equal(advice.tab,'release')
 assert.match(advice.title,/QC/i)
})

test('po QC naprawy zlecenie przechodzi do QC przed wydaniem',()=>{
 const qcRows=Array.from({length:8},(_,index)=>({check_key:String(index),checked:1}))
 const advice=deriveOrderAdvice({...base,order:{status:'QC_NAPRAWY',total:1000},logs:[{ended_at:'2026-09-22 10:00:00'}],qcRows})
 assert.equal(advice.status,'QC_WYDANIA')
 assert.equal(advice.tab,'release')
})

test('rozliczona płatność pozwala oznaczyć auto jako gotowe',()=>{
 const advice=deriveOrderAdvice({...base,order:{status:'PLATNOSC',total:1000},payments:[{amount:1000}]})
 assert.equal(advice.status,'GOTOWE')
 assert.equal(advice.tab,'release')
})

test('najnowsza decyzja klienta zastępuje wcześniejszą akceptację',()=>{
 const advice=deriveOrderAdvice({...base,order:{status:'AKCEPTACJA',total:1000},approvals:[{id:1,status:'APPROVED'},{id:2,status:'DECLINED'}]})
 assert.equal(advice.tab,'quote')
 assert.equal(advice.status,undefined)
 assert.match(advice.title,/akceptację/i)
})

test('zaakceptowane zlecenie czekające na dostawę kieruje do części',()=>{
 const advice=deriveOrderAdvice({...base,parts:[{status:'ODEBRANE'},{status:'W_DRODZE'}]})
 assert.equal(advice.tab,'parts')
 assert.equal(advice.wait,'CZESCI')
 assert.match(advice.detail,/1 pozycji/)
})

test('odebrane części nie blokują rozpoczęcia pracy',()=>{
 const advice=deriveOrderAdvice({...base,parts:[{status:'ODEBRANE'}]})
 assert.equal(advice.tab,'time')
})

test('postęp procedury obejmuje wyłącznie istniejące punkty checklisty',()=>{
 const progress=procedureProgress({pre:['A'],steps:['B','C'],qc:['D'],progress:{'pre:0':true,'steps:0':true,'qc:0':true,'stary:0':true}})
 assert.deepEqual(progress,{completed:3,total:4,remaining:1,percent:75,complete:false})
})

test('starsza niedokończona checklista procedury nie blokuje kolejnego kroku (brak checklisty w UI)',()=>{
 const procedures=[{pre:['Sprawdź pojazd'],steps:['Wykonaj naprawę'],qc:['Zweryfikuj efekt'],progress:{'pre:0':true}}]
 const advice=deriveOrderAdvice({...base,procedures})
 assert.doesNotMatch(advice.title,/procedur/i)
 assert.equal(advice.title,'Zarejestruj czas pracy')
 assert.equal(advice.tab,'time')
 const logged=deriveOrderAdvice({...base,procedures,logs:[{ended_at:'2026-09-22 10:00:00',duration_minutes:45}]})
 assert.equal(logged.status,'QC_NAPRAWY')
})

test('pakiet procedury bez pozycji robocizny nadal liczy się jako zakres prac',()=>{
 const advice=deriveOrderAdvice({...base,items:[],procedures:[{pre:['A'],steps:[],qc:[],progress:{}}]})
 assert.notEqual(advice.title,'Dodaj zakres wykonanych prac')
})

test('podsumowanie procedur łączy postęp kilku pakietów naprawy',()=>{
 const summary=summarizeProcedures([
  {pre:['A'],steps:['B'],qc:[],progress:{'pre:0':true,'steps:0':true}},
  {pre:[],steps:['C','D'],qc:['E'],progress:{'steps:0':true}}
 ])
 assert.deepEqual(summary,{runs:2,completedRuns:1,completed:3,total:5,remaining:2,percent:60,complete:false})
})

test('synchronized decision with lower local id still wins by timestamp',()=>{
 const approvals=[
  {id:20,status:'DECLINED',created_at:'2026-09-26T11:00:00Z'},
  {id:3,status:'APPROVED',decided_at:'2026-09-26 12:00:00'}
 ]
 const advice=deriveOrderAdvice({...base,order:{status:'AKCEPTACJA',total:1000},approvals})
 assert.equal(advice.status,'NAPRAWA')
 assert.equal(advice.tab,'works')
})
