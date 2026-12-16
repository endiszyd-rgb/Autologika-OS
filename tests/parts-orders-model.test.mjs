import test from 'node:test'
import assert from 'node:assert/strict'
import {partOrderMatches,filterPartOrders,isPartLate,partOrderStats,batchTargets,positionsLabel,validateOrderedDraft,friendlyError,partStatusLabel} from '../src/parts-orders-model.mjs'

const row={id:1,order_id:123,name:'Klocki hamulcowe przód',brand:'Bosch',part_no:'0 986 494 123',oe_number:'1K0-698-151',barcode:'4047024123456',plate:'WX 12345',make:'Škoda',model:'Octavia',supplier:'Inter Cars Łódź',external_order_no:'IC/2026/77',status:'DO_ZAMOWIENIA',qty:2,unit_cost:100}

test('wyszukiwanie: słowa w dowolnej kolejności, bez polskich znaków', ()=>{
 assert.equal(partOrderMatches(row,'przod klocki'),true)
 assert.equal(partOrderMatches(row,'skoda octavia bosch'),true)
 assert.equal(partOrderMatches(row,'lodz'),true)
 assert.equal(partOrderMatches(row,'klocki tyl'),false)
 assert.equal(partOrderMatches(row,''),true)
 assert.equal(partOrderMatches(row,'   '),true)
})

test('wyszukiwanie: numery i rejestracja bez spacji i kresek', ()=>{
 assert.equal(partOrderMatches(row,'0986494123'),true)
 assert.equal(partOrderMatches(row,'0986 494123'),true)
 assert.equal(partOrderMatches(row,'1K0698151'),true)
 assert.equal(partOrderMatches(row,'wx12345'),true)
 assert.equal(partOrderMatches(row,'WX 12345 klocki'),true)
 assert.equal(partOrderMatches(row,'4047024123456'),true)
 assert.equal(partOrderMatches(row,'ic/2026/77'),true)
 assert.equal(partOrderMatches(row,'WX99999'),false)
})

test('wyszukiwanie: numer zlecenia', ()=>{
 assert.equal(partOrderMatches(row,'#123'),true)
 assert.equal(partOrderMatches(row,'123'),true)
 assert.equal(partOrderMatches(row,'#12'),false)
 assert.equal(partOrderMatches(row,'#'),false)
 assert.equal(partOrderMatches(row,'#123 klocki'),true)
 assert.equal(partOrderMatches(row,'#124 klocki'),false)
})

test('filterPartOrders odporny na brak danych', ()=>{
 assert.deepEqual(filterPartOrders(null,'x'),[])
 assert.deepEqual(filterPartOrders([row,{id:2,order_id:5,name:'Filtr oleju'}],'filtr').map(x=>x.id),[2])
 assert.equal(partOrderMatches({},'abc'),false)
})

test('po ETA: tylko przeszła ETA i status przed odbiorem', ()=>{
 const now=new Date('2026-12-15T12:00:00')
 assert.equal(isPartLate({expected_at:'2026-12-15T11:00',status:'ZAMOWIONE'},now),true)
 assert.equal(isPartLate({expected_at:'2026-12-15T13:00',status:'ZAMOWIONE'},now),false)
 for(const status of ['ODEBRANE','ZAMONTOWANE','ZWROT_ZAKONCZONY','ANULOWANE'])assert.equal(isPartLate({expected_at:'2026-12-01T10:00',status},now),false)
 assert.equal(isPartLate({expected_at:'zła data',status:'ZAMOWIONE'},now),false)
 assert.equal(isPartLate({status:'ZAMOWIONE'},now),false)
})

test('statystyki kolejki', ()=>{
 const now=new Date('2026-12-15T12:00:00')
 const stats=partOrderStats([row,{status:'ZAMOWIONE',expected_at:'2026-12-14T10:00',qty:'1',unit_cost:'50.5'},{status:'ANULOWANE',qty:null,unit_cost:'x'}],now)
 assert.deepEqual(stats,{toOrder:1,late:1,value:250.5})
 assert.deepEqual(partOrderStats(undefined),{toOrder:0,late:0,value:0})
})

test('akcje zbiorcze obejmują tylko dozwolone statusy', ()=>{
 const list=[{id:1,status:'DO_ZAMOWIENIA'},{id:2,status:'ZAMOWIONE'},{id:3,status:'W_DRODZE'},{id:4,status:'ODEBRANE'},{id:5,status:'ANULOWANE'}]
 assert.deepEqual(batchTargets(list,'ZAMOWIONE'),[1])
 assert.deepEqual(batchTargets(list,'ODEBRANE'),[2,3])
 assert.deepEqual(batchTargets(list,'ZAMONTOWANE'),[4])
 assert.deepEqual(batchTargets(list,'ANULOWANE'),[])
})

test('odmiana pozycji', ()=>{
 assert.deepEqual([0,1,2,4,5,11,12,14,21,22,25,102,112].map(positionsLabel),['0 pozycji','1 pozycja','2 pozycje','4 pozycje','5 pozycji','11 pozycji','12 pozycji','14 pozycji','21 pozycji','22 pozycje','25 pozycji','102 pozycje','112 pozycji'])
})

test('formularz „Oznacz zamówione”', ()=>{
 const now=new Date('2026-12-15T12:00:00')
 assert.deepEqual(validateOrderedDraft({orderNo:'  IC-1 ',eta:''},now),{ok:true,errors:[],orderNo:'IC-1',expectedAt:null})
 assert.equal(validateOrderedDraft({orderNo:'',eta:'2026-12-16T09:00'},now).expectedAt,'2026-12-16T09:00')
 assert.equal(validateOrderedDraft({eta:'2026-12-15T08:00'},now).ok,true)
 assert.equal(validateOrderedDraft({eta:'2026-12-10T08:00'},now).ok,false)
 assert.equal(validateOrderedDraft({eta:'2026-13-45T99:99'},now).ok,false)
 assert.equal(validateOrderedDraft({eta:'jutro'},now).ok,false)
 assert.equal(validateOrderedDraft({orderNo:'x'.repeat(81)},now).ok,false)
 assert.equal(validateOrderedDraft(undefined,now).ok,true)
})

test('komunikaty błędów i etykiety statusów', ()=>{
 assert.equal(friendlyError(new Error("Error invoking remote method 'jobParts:status': Error: Zlecenie jest zamknięte")),'Zlecenie jest zamknięte')
 assert.equal(friendlyError(''),'Nieznany błąd. Spróbuj ponownie.')
 assert.equal(partStatusLabel('DO_ZAMOWIENIA'),'Do zamówienia')
 assert.equal(partStatusLabel('NOWY_STATUS'),'NOWY STATUS')
})
