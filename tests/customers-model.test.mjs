import test from 'node:test'
import assert from 'node:assert/strict'
import {countTitle,filterCustomers,filterVehicles,loadErrorText,recordForEnter,searchWords,vehicleExactKeys} from '../src/customers-model.mjs'

const customers=[
 {id:1,name:'Łukasz Żółkiewski',phone:'600 100 200',company:'Transport Łódź',email:'lukasz@example.test'},
 {id:2,name:'Anna Kowalska',phone:'+48 501-222-333',company:'',email:''},
 {id:3,name:'Jan Nowak',phone:null,company:'Auto Serwis'}
]
const vehicles=[
 {id:10,customer_id:2,customer:'Anna Kowalska',plate:'WA 12345',vin:'WVWZZZ1KZAW000001',make:'Volkswagen',model:'Golf',engine:'1.6 TDI'},
 {id:11,customer_id:'1',customer:'Łukasz Żółkiewski',plate:'EL 9X876',vin:'',make:'Ford',model:'Focus'},
 {id:12,customer_id:null,customer:null,plate:'PO SOLO1',vin:'',make:'Toyota',model:'Corolla'}
]

test('searchWords normalizes Polish characters and splits words',()=>{
 assert.deepEqual(searchWords('  Łukasz  ŻÓŁKIEWSKI '),['lukasz','zolkiewski'])
 assert.deepEqual(searchWords(''),[])
})

test('filterCustomers: diacritics, word order, phone without spaces',()=>{
 assert.deepEqual(filterCustomers(customers,vehicles,'lukasz').map(x=>x.id),[1])
 assert.deepEqual(filterCustomers(customers,vehicles,'zolkiewski lukasz').map(x=>x.id),[1])
 assert.deepEqual(filterCustomers(customers,vehicles,'lodz').map(x=>x.id),[1])
 assert.deepEqual(filterCustomers(customers,vehicles,'600100200').map(x=>x.id),[1])
 assert.deepEqual(filterCustomers(customers,vehicles,'501 222 333').map(x=>x.id),[2])
 assert.deepEqual(filterCustomers(customers,vehicles,'serwis').map(x=>x.id),[3])
 assert.equal(filterCustomers(customers,vehicles,'').length,3)
 assert.equal(filterCustomers(customers,vehicles,'kowalska nowak').length,0)
})

test('filterCustomers finds owner by vehicle plate, VIN or model (string/number ids)',()=>{
 assert.deepEqual(filterCustomers(customers,vehicles,'WA12345').map(x=>x.id),[2])
 assert.deepEqual(filterCustomers(customers,vehicles,'wa 12345').map(x=>x.id),[2])
 assert.deepEqual(filterCustomers(customers,vehicles,'focus').map(x=>x.id),[1])
 assert.deepEqual(filterCustomers(customers,vehicles,'kowalska golf').map(x=>x.id),[2])
 assert.deepEqual(filterCustomers(customers,vehicles,'zaw000001').map(x=>x.id),[2])
 assert.deepEqual(filterCustomers(customers,vehicles,'corolla').map(x=>x.id),[])
})

test('filterVehicles: words any order, compact plate, owner, no diacritics',()=>{
 assert.deepEqual(filterVehicles(vehicles,'golf kowalska').map(x=>x.id),[10])
 assert.deepEqual(filterVehicles(vehicles,'WA12345').map(x=>x.id),[10])
 assert.deepEqual(filterVehicles(vehicles,'el9x876').map(x=>x.id),[11])
 assert.deepEqual(filterVehicles(vehicles,'zolkiewski').map(x=>x.id),[11])
 assert.deepEqual(filterVehicles(vehicles,'po delete').map(x=>x.id),[])
 assert.deepEqual(filterVehicles(vehicles,'ford').map(x=>x.id),[11])
 assert.deepEqual(filterVehicles(vehicles,'tdi').map(x=>x.id),[10])
 assert.equal(filterVehicles(vehicles,'   ').length,3)
 assert.equal(filterVehicles(null,'x').length,0)
})

test('recordForEnter opens only an unambiguous result',()=>{
 assert.equal(recordForEnter([vehicles[0]],'golf')?.id,10)
 assert.equal(recordForEnter(vehicles,'')?.id,undefined)
 assert.equal(recordForEnter(vehicles.slice(0,2),'x'),null)
 const similar=[{id:1,plate:'WA 1234'},{id:2,plate:'WA 12345'}]
 assert.equal(recordForEnter(similar,'wa1234',{exact:vehicleExactKeys})?.id,1)
 assert.equal(recordForEnter(similar,'wa',{exact:vehicleExactKeys}),null)
 assert.equal(recordForEnter([],'wa'),null)
})

test('countTitle and loadErrorText',()=>{
 assert.equal(countTitle('Klienci',2,5,true),'Klienci (2 z 5)')
 assert.equal(countTitle('Klienci',5,5,false),'Klienci (5)')
 assert.equal(loadErrorText(new Error("Error invoking remote method 'customers:list': Error: SQLITE_BUSY")),'SQLITE_BUSY')
 assert.equal(loadErrorText(null),'Nieznany błąd')
})
