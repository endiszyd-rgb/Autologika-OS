import test from 'node:test'
import assert from 'node:assert/strict'
import {countWithForms,employeeDraft,isActiveEmployee,parseHourlyCost,rosterSummary,sortEmployees,updatePayload,validateEmployee} from '../src/employees-model.mjs'

test('polish plurals for employee counters',()=>{
 assert.equal(countWithForms(1,'zlecenie','zlecenia','zleceń'),'1 zlecenie')
 assert.equal(countWithForms(3,'zlecenie','zlecenia','zleceń'),'3 zlecenia')
 assert.equal(countWithForms(12,'zlecenie','zlecenia','zleceń'),'12 zleceń')
 assert.equal(countWithForms(22,'termin','terminy','terminów'),'22 terminy')
 assert.equal(countWithForms(0,'termin','terminy','terminów'),'0 terminów')
 assert.equal(countWithForms(undefined,'termin','terminy','terminów'),'0 terminów')
})

test('hourly cost accepts comma decimals and rejects negative or text',()=>{
 assert.equal(parseHourlyCost(''),0)
 assert.equal(parseHourlyCost(' 45 '),45)
 assert.equal(parseHourlyCost('45,5'),45.5)
 assert.equal(parseHourlyCost(60),60)
 assert.equal(parseHourlyCost('-5'),null)
 assert.equal(parseHourlyCost('abc'),null)
 assert.equal(parseHourlyCost('1e3'),null)
})

test('validation trims names, blocks blanks and case-insensitive duplicates',()=>{
 const existing=[{id:1,name:'Paweł Kowalczyk'},{id:2,name:'Właściciel'}]
 assert.equal(validateEmployee({name:'   ',role:'Mechanik',hourly_cost:''}).errors.name,'Podaj imię i nazwisko lub nazwę.')
 assert.match(validateEmployee({name:' paweł  kowalczyk ',hourly_cost:''},existing).errors.name,/już istnieje/)
 assert.equal(validateEmployee({name:'Paweł Kowalczyk',role:'Diagnosta',hourly_cost:'50'},existing,1).ok,true,'own name allowed when editing')
 const ok=validateEmployee({name:'  Jan   Nowak ',role:' ',hourly_cost:'42,50'},existing)
 assert.deepEqual(ok.data,{name:'Jan Nowak',role:'Mechanik',hourly_cost:42.5})
 assert.ok(validateEmployee({name:'Jan',hourly_cost:'-1'}).errors.hourly_cost)
})

test('update payload keeps untouched fields and active flag',()=>{
 const row={id:3,name:'Jan',role:'Mechanik',hourly_cost:40,active:1}
 assert.deepEqual(updatePayload(row,{active:false}),{name:'Jan',role:'Mechanik',hourly_cost:40,active:false})
 assert.deepEqual(updatePayload({...row,active:0},{name:'Jan K.',hourly_cost:0}),{name:'Jan K.',role:'Mechanik',hourly_cost:0,active:false})
 assert.equal(updatePayload({...row,active:0},{active:true}).active,true)
})

test('roster sorting and summary treat 0/false/"0" as inactive',()=>{
 const rows=[{id:1,name:'Zenon',active:1},{id:2,name:'Adam',active:0},{id:3,name:'Łukasz',active:true},{id:4,name:'Bartek',active:'0'}]
 assert.deepEqual(sortEmployees(rows).map(r=>r.id),[3,1,2,4])
 assert.deepEqual(rosterSummary(rows),{active:2,inactive:2,total:4})
 assert.equal(isActiveEmployee({}),true)
 assert.deepEqual(employeeDraft({name:'A',role:null,hourly_cost:0}),{name:'A',role:'',hourly_cost:'0'})
})
