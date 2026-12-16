import test from 'node:test'
import assert from 'node:assert/strict'
import {filterOrderRows,orderFilterOptions} from '../src/order-list-model.mjs'

const rows=[
 {id:11,plate:'PO 12Ą34',vin:'WVWZZZ123',make:'Škoda',model:'Octavia',customer:'Łukasz Żak',phone:'500 600 700',title:'Diagnostyka DPF',status:'DIAGNOZA',priority:'PILNY'},
 {id:12,plate:'WZ 9988',vin:'TMB456',make:'Toyota',model:'Corolla',customer:'Anna Nowak',title:'Serwis olejowy',status:'PRZYJETE',priority:'NORMALNY'}
]

test('wyszukuje zlecenia bez polskich znaków i odstępów rejestracji',()=>{
 assert.deepEqual(filterOrderRows(rows,{query:'lukasz dpf'}).map(row=>row.id),[11])
 assert.deepEqual(filterOrderRows(rows,{query:'PO12A34'}).map(row=>row.id),[11])
 assert.deepEqual(filterOrderRows(rows,{query:'500600700'}).map(row=>row.id),[11])
})

test('łączy filtr etapu, priorytetu i tekstu',()=>{
 assert.deepEqual(filterOrderRows(rows,{query:'toyota',status:'PRZYJETE',priority:'NORMALNY'}).map(row=>row.id),[12])
 assert.deepEqual(filterOrderRows(rows,{status:'DIAGNOZA',priority:'NORMALNY'}),[])
})

test('buduje opcje filtrów tylko z dostępnych zleceń',()=>{
 assert.deepEqual(orderFilterOptions(rows,'status'),['DIAGNOZA','PRZYJETE'])
 assert.deepEqual(orderFilterOptions(rows,'priority'),['PILNY','NORMALNY'])
})

test('Pulpit: wybór zlecenia na stanowisko - słowa w dowolnej kolejności i rejestracja bez spacji',()=>{
 const hala=[{id:31,plate:'WA 12345',make:'Volkswagen',model:'Golf',customer:'Jan Kowalski',title:'Hamulce'},{id:32,plate:'WA 12346',make:'Opel',model:'Astra',customer:'Ewa Golf',title:'Olej'}]
 assert.deepEqual(filterOrderRows(hala,{query:'kowalski golf'}).map(row=>row.id),[31])
 assert.deepEqual(filterOrderRows(hala,{query:'WA12345'}).map(row=>row.id),[31])
 assert.deepEqual(filterOrderRows(hala,{query:'wa 1234'}).map(row=>row.id),[31,32])
 assert.deepEqual(filterOrderRows(hala,{query:'32'}).map(row=>row.id),[32])
})
