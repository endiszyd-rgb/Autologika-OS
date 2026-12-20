import test from 'node:test'
import assert from 'node:assert/strict'
import {casesLabel,createLatestGuard,diagnosisOrderLabel,diagnosisOrderOptions,isSubmitShortcut,pickDiagnosisOrder,readableError} from '../src/diagnostic-screens-model.mjs'

const orders=[
 {id:1,status:'PRZYJETE',make:'Volkswagen',model:'Golf',plate:'WA 12345',customer:'Jan Kowalski'},
 {id:2,status:'DIAGNOZA',make:'Škoda',model:'Octavia',plate:'KR 9876A',customer:'Anna Łęcka',vin:'TMBJG7NE0F0123456'},
 {id:3,status:'NAPRAWA',make:'Ford',model:'Focus',plate:'',customer:''}
]

test('pickDiagnosisOrder keeps current, otherwise prefers DIAGNOZA, otherwise first',()=>{
 assert.equal(pickDiagnosisOrder(orders,'3'),'3')
 assert.equal(pickDiagnosisOrder(orders,3),'3')
 assert.equal(pickDiagnosisOrder(orders,'99'),'2')
 assert.equal(pickDiagnosisOrder(orders,''),'2')
 assert.equal(pickDiagnosisOrder(orders.filter(o=>o.status!=='DIAGNOZA'),''),'1')
 assert.equal(pickDiagnosisOrder([],'1'),'')
 assert.equal(pickDiagnosisOrder(null),'')
})

test('diagnosisOrderOptions searches words in any order, compact plate and diacritics',()=>{
 assert.deepEqual(diagnosisOrderOptions(orders,'').map(o=>o.id),[1,2,3])
 assert.deepEqual(diagnosisOrderOptions(orders,'wa12345').map(o=>o.id),[1])
 assert.deepEqual(diagnosisOrderOptions(orders,'kowalski golf').map(o=>o.id),[1])
 assert.deepEqual(diagnosisOrderOptions(orders,'lecka skoda').map(o=>o.id),[2])
 assert.deepEqual(diagnosisOrderOptions(orders,'0F0123456').map(o=>o.id),[2])
 assert.deepEqual(diagnosisOrderOptions(orders,'brak-takiego').map(o=>o.id),[])
})

test('diagnosisOrderOptions keeps the selected order visible when filtered out',()=>{
 assert.deepEqual(diagnosisOrderOptions(orders,'ford','2').map(o=>o.id),[2,3])
 assert.deepEqual(diagnosisOrderOptions(orders,'ford','3').map(o=>o.id),[3])
 assert.deepEqual(diagnosisOrderOptions(orders,'ford','77').map(o=>o.id),[3])
})

test('diagnosisOrderLabel falls back for missing data',()=>{
 assert.equal(diagnosisOrderLabel(orders[0]),'Volkswagen Golf · WA 12345 · Jan Kowalski · #1')
 assert.equal(diagnosisOrderLabel({id:5}),'Pojazd bez opisu · bez rejestracji · bez właściciela · #5')
})

test('casesLabel uses Polish plural forms',()=>{
 for(const [n,text] of [[0,'0 przypadków'],[1,'1 przypadek'],[2,'2 przypadki'],[4,'4 przypadki'],[5,'5 przypadków'],[12,'12 przypadków'],[14,'14 przypadków'],[22,'22 przypadki'],[25,'25 przypadków'],[101,'101 przypadków'],[112,'112 przypadków'],[124,'124 przypadki']])assert.equal(casesLabel(n),text)
 assert.equal(casesLabel(undefined),'0 przypadków')
})

test('readableError strips Electron IPC prefix',()=>{
 assert.equal(readableError(new Error("Error invoking remote method 'diagnostics:save': Error: Zlecenie jest zamknięte.")),'Zlecenie jest zamknięte.')
 assert.equal(readableError(new Error("Error invoking remote method 'x:y': TypeError: boom")),'boom')
 assert.equal(readableError('tekst'),'tekst')
 assert.equal(readableError(null),'Nieznany błąd')
})

test('isSubmitShortcut accepts Ctrl/Cmd+Enter only',()=>{
 assert.equal(isSubmitShortcut({key:'Enter',ctrlKey:true}),true)
 assert.equal(isSubmitShortcut({key:'Enter',metaKey:true}),true)
 assert.equal(isSubmitShortcut({key:'Enter'}),false)
 assert.equal(isSubmitShortcut({key:'a',ctrlKey:true}),false)
 assert.equal(isSubmitShortcut(null),false)
})

test('createLatestGuard lets only the newest request win',()=>{
 const guard=createLatestGuard(),first=guard.next(),second=guard.next()
 assert.equal(first(),false)
 assert.equal(second(),true)
})
