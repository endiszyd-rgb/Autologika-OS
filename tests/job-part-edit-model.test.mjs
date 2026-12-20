import test from 'node:test'
import assert from 'node:assert/strict'
import {cleanIpcError,findDuplicateSupplier,jobPartBlockers,jobPartFormState,jobPartUpdatePayload,supplierBlockers,supplierKey,supplierPayload} from '../src/job-part-edit-model.mjs'

const part={id:7,order_id:3,name:'Filtr oleju',qty:1,unit_cost:20,unit_price:26,supplier_id:2,supplier_name:'Inter Cars',supplier:'Inter Cars',expected_at:'2026-12-16T10:30',status:'ZAMOWIONE'}
const suppliers=[{id:2,name:'Inter Cars'},{id:5,name:'Auto Partner sp. z o.o.',phone:'123456789'}]

test('clearing the supplier clears the stored supplier name (stale name used to survive)',()=>{
 const payload=jobPartUpdatePayload(part,{...jobPartFormState(part),supplier_id:''},suppliers)
 assert.equal(payload.supplier_id,'')
 assert.equal(payload.supplier_name,'')
})

test('changing the supplier sends the new supplier name',()=>{
 const payload=jobPartUpdatePayload(part,{...jobPartFormState(part),supplier_id:'5'},suppliers)
 assert.equal(payload.supplier_id,5)
 assert.equal(payload.supplier_name,'Auto Partner sp. z o.o.')
})

test('unchanged supplier keeps its name, also for a name-only supplier from PWA',()=>{
 assert.equal(jobPartUpdatePayload(part,jobPartFormState(part),suppliers).supplier_name,'Inter Cars')
 const nameOnly={...part,supplier_id:null,supplier_name:'Hurtownia lokalna'}
 assert.equal(jobPartUpdatePayload(nameOnly,jobPartFormState(nameOnly),suppliers).supplier_name,'Hurtownia lokalna')
})

test('form state keeps ETA minutes and stringifies supplier id',()=>{
 const state=jobPartFormState({...part,expected_at:'2026-12-16T10:30:00'})
 assert.equal(state.expected_at,'2026-12-16T10:30')
 assert.equal(state.supplier_id,'2')
 assert.equal(jobPartFormState({...part,expected_at:null}).expected_at,'')
})

test('payload trims text and parses comma amounts',()=>{
 const payload=jobPartUpdatePayload(part,{...jobPartFormState(part),name:'  Filtr  ',unit_cost:'12,50',unit_price:'',qty:'2'},suppliers)
 assert.equal(payload.name,'Filtr')
 assert.equal(payload.unit_cost,12.5)
 assert.equal(payload.unit_price,0)
 assert.equal(payload.qty,2)
})

test('job part blockers explain why save is disabled',()=>{
 assert.deepEqual(jobPartBlockers(jobPartFormState(part)),[])
 assert.match(jobPartBlockers({...part,name:'  '}).join(' '),/nazwę/)
 assert.match(jobPartBlockers({...part,qty:'1.5'}).join(' '),/całkowitą/)
 assert.match(jobPartBlockers({...part,qty:0}).join(' '),/całkowitą/)
 assert.match(jobPartBlockers({...part,unit_cost:-1}).join(' '),/zakupu/)
 assert.match(jobPartBlockers({...part,unit_price:'abc'}).join(' '),/sprzedaży/)
 assert.match(jobPartBlockers({...part,expected_at:'zła data'}).join(' '),/ETA/)
 assert.deepEqual(jobPartBlockers({...part,unit_price:'',expected_at:''}),[])
})

test('duplicate supplier detection ignores case, Polish letters and company form',()=>{
 assert.equal(findDuplicateSupplier(suppliers,'inter cars')?.id,2)
 assert.equal(findDuplicateSupplier(suppliers,'AUTO PARTNER')?.id,5)
 assert.equal(findDuplicateSupplier(suppliers,'Auto-Partner Sp. z o. o.')?.id,5)
 assert.equal(findDuplicateSupplier([{id:1,name:'Części Łódź'}],'czesci lodz')?.id,1)
 assert.equal(findDuplicateSupplier(suppliers,'Inter'),null)
 assert.equal(findDuplicateSupplier(suppliers,'   '),null)
 assert.equal(supplierKey(''),'')
})

test('supplier blockers and payload',()=>{
 assert.match(supplierBlockers({name:' '}).join(' '),/nazwę/)
 assert.match(supplierBlockers({name:'X',email:'zly@'}).join(' '),/e-mail/)
 assert.match(supplierBlockers({name:'X',phone:'12'}).join(' '),/telefonu/)
 assert.deepEqual(supplierBlockers({name:'X',email:'biuro@x.pl',phone:'+48 600 100 200'}),[])
 assert.deepEqual(supplierPayload({name:'  Hurtownia   Nowa ',phone:' 600 ',email:' a@b.pl ',notes:' n '}),{name:'Hurtownia Nowa',phone:'600',email:'a@b.pl',notes:'n'})
})

test('IPC error prefix is removed',()=>{
 assert.equal(cleanIpcError(new Error("Error invoking remote method 'jobParts:update': Error: Zlecenie jest zamknięte")),'Zlecenie jest zamknięte')
 assert.equal(cleanIpcError('Brak sieci'),'Brak sieci')
 assert.equal(cleanIpcError(null),'Nieznany błąd')
})
