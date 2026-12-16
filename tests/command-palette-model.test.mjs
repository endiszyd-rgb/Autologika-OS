import test from 'node:test'
import assert from 'node:assert/strict'
import {buildPaletteResults,exactRank,failedSources,matchesTokens,moveActive,paletteTokens,pluralPl} from '../src/command-palette-model.mjs'

const orders=[
 {id:7,plate:'PO 3WN90',vin:'WVWZZZ1KZ8W000001',make:'Volkswagen',model:'Golf',customer:'Jan Kowalski',phone:'600 123 456',title:'Hamulce',status:'NAPRAWA'},
 {id:12,plate:'WA 12345',vin:'TMBJJ7NE0L0000002',make:'Škoda',model:'Octavia',customer:'Łukasz Żółć',phone:'+48 501-222-333',title:'Rozrząd',status:'WYDANE'},
 {id:70,plate:'PO 3WN901',make:'Volkswagen',model:'Passat',customer:'Anna Nowak',title:'Olej',status:'PRZYJETE'}
]
const pages=[['schedule','Terminarz 2.0','Warsztat'],['finance','Finanse / KPI','Firma'],['customers','Klienci / auta','Obsługa']]

test('tokens: lower-case words without Polish diacritics', ()=>{
 assert.deepEqual(paletteTokens('  Łukasz   ŻÓŁĆ '),['lukasz','zolc'])
 assert.deepEqual(paletteTokens(''),[])
})

test('matchesTokens: words in any order, compact plate/phone/VIN', ()=>{
 const fields=[orders[0].plate,orders[0].make,orders[0].model,orders[0].customer,orders[0].phone]
 assert.equal(matchesTokens(fields,paletteTokens('golf kowalski')),true)
 assert.equal(matchesTokens(fields,paletteTokens('kowalski golf')),true)
 assert.equal(matchesTokens(fields,paletteTokens('PO3WN90')),true)
 assert.equal(matchesTokens(fields,paletteTokens('600123456')),true)
 assert.equal(matchesTokens(fields,paletteTokens('600 123 456')),true)
 assert.equal(matchesTokens(fields,paletteTokens('golf nowak')),false)
 assert.equal(matchesTokens(['Łukasz Żółć'],paletteTokens('lukasz zolc')),true)
 assert.equal(matchesTokens([null,undefined,''],paletteTokens('x')),false)
})

test('exactRank: id, plate, VIN, phone exact before prefix before other', ()=>{
 assert.equal(exactRank([7,'PO 3WN90'],'#7'),0)
 assert.equal(exactRank([7,'PO 3WN90'],'po3wn90'),0)
 assert.equal(exactRank([70,'PO 3WN901'],'PO 3WN90'),1)
 assert.equal(exactRank([70,'PO 3WN901'],'golf'),2)
 assert.equal(exactRank([12,'+48 501-222-333'],'+48501222333'),0)
})

test('orders: exact plate first, archived (archived_at or WYDANE) after active, dedupe active+archive lists', ()=>{
 const found=buildPaletteResults({query:'po 3wn90',orders:[orders[2],orders[0],orders[0]]})
 assert.deepEqual(found.orders.items.map(o=>o.id),[7,70])
 assert.equal(found.orders.total,2)
 const vw=buildPaletteResults({query:'volkswagen',orders:[{...orders[0],status:'WYDANE'},orders[2]]})
 assert.deepEqual(vw.orders.items.map(o=>o.id),[70,7])
})

test('#id finds only that order, no other sections', ()=>{
 const found=buildPaletteResults({query:'#12',orders,vehicles:[{id:12,plate:'#12'}],customers:[{id:1,name:'12'}],pages})
 assert.deepEqual(found.orders.items.map(o=>o.id),[12])
 assert.equal(found.vehicles.total+found.customers.total+found.pages.total,0)
 assert.equal(buildPaletteResults({query:'#99',orders}).orders.total,0)
})

test('plain number matches order id exactly first, then other fields', ()=>{
 const found=buildPaletteResults({query:'7',orders})
 assert.equal(found.orders.items[0].id,7)
})

test('modules: navigate by name without diacritics, also hidden modules', ()=>{
 assert.deepEqual(buildPaletteResults({query:'terminarz',pages}).pages.items.map(p=>p[0]),['schedule'])
 assert.deepEqual(buildPaletteResults({query:'finanse',pages}).pages.items.map(p=>p[0]),['finance'])
 assert.deepEqual(buildPaletteResults({query:'klient demo',pages}).pages.items,[])
})

test('limits keep totals for the hidden-count hint', ()=>{
 const many=Array.from({length:20},(_,i)=>({id:i+1,make:'Audi',model:'A4',plate:`KR ${1000+i}`}))
 const found=buildPaletteResults({query:'audi',orders:many})
 assert.equal(found.orders.items.length,8)
 assert.equal(found.orders.total,20)
})

test('vehicles, customers and knowledge use the same token matching', ()=>{
 const found=buildPaletteResults({query:'skoda zolc',vehicles:[{id:1,make:'Škoda',model:'Octavia',customer:'Łukasz Żółć',plate:'WA 12345'}],customers:[{id:2,name:'Łukasz Żółć',phone:'501222333'}],knowledge:[{id:3,vehicle:'Skoda Octavia',symptom:'Szarpie',cause:'Żółć'}]})
 assert.equal(found.vehicles.total,1)
 assert.equal(found.customers.total,0)
 assert.equal(found.knowledge.total,1)
 assert.equal(buildPaletteResults({query:'501 222',customers:[{id:2,name:'X',phone:'501222333'}]}).customers.total,1)
})

test('empty query returns empty sections', ()=>{
 const found=buildPaletteResults({query:'   ',orders,pages})
 assert.equal(found.tokens.length,0)
 assert.equal(found.orders.total+found.pages.total,0)
})

test('moveActive clamps and handles empty list', ()=>{
 assert.equal(moveActive(0,'ArrowDown',0),-1)
 assert.equal(moveActive(-1,'ArrowDown',3),1)
 assert.equal(moveActive(2,'ArrowDown',3),2)
 assert.equal(moveActive(0,'ArrowUp',3),0)
 assert.equal(moveActive(1,'End',10),9)
 assert.equal(moveActive(8,'PageDown',10),9)
 assert.equal(moveActive(3,'PageUp',10),0)
})

test('failedSources and Polish plural', ()=>{
 assert.deepEqual(failedSources([{status:'fulfilled',value:[]},{status:'rejected',reason:new Error('x')}],['zlecenia','archiwum']),['archiwum'])
 assert.deepEqual([1,2,5,12,22,25].map(n=>pluralPl(n,'wynik','wyniki','wyników')),['wynik','wyniki','wyników','wyników','wyniki','wyników'])
})
