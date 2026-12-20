import test from 'node:test'
import assert from 'node:assert/strict'
import {parseFindingMileage,findingBlockers,findingWarnings,findingPayload,emptyFindingForm,emptyTechForm,techBlockers,techPayload,assertTechCreated,saveErrorText,localDateKey} from '../src/vehicle-findings-model.mjs'

test('przebieg kontroli: spacje, km, kropki tysięcy; puste = null',()=>{
 assert.deepEqual(parseFindingMileage(''),{ok:true,value:null})
 assert.deepEqual(parseFindingMileage('120 000'),{ok:true,value:120000})
 assert.deepEqual(parseFindingMileage('120000 km'),{ok:true,value:120000})
 assert.deepEqual(parseFindingMileage('120.000'),{ok:true,value:120000})
 assert.deepEqual(parseFindingMileage(95000),{ok:true,value:95000})
 for(const bad of ['-5','12,5','abc','1e5','120.5','3000000'])assert.equal(parseFindingMileage(bad).ok,false,bad)
})

test('powody blokady obserwacji',()=>{
 assert.deepEqual(findingBlockers(emptyFindingForm()),['Wpisz temat obserwacji.'])
 assert.deepEqual(findingBlockers({...emptyFindingForm(),title:'  Tarcze  '}),[])
 assert.deepEqual(findingBlockers({...emptyFindingForm(),title:'X',due_mileage:'-1'}),['Przebieg kontroli: wpisz liczbę całkowitą km, np. 120 000.'])
 assert.deepEqual(findingBlockers({...emptyFindingForm(),title:'X',due_date:'2026-02-30'}),['Termin kontroli: nieprawidłowa data.'])
})

test('ostrzeżenia: duplikat otwartego tematu (bez wielkości liter/spacji) i termin w przeszłości',()=>{
 const findings=[{title:'Tarcze przód  blisko minimum',status:'OPEN'},{title:'Wycieki',status:'RESOLVED'}]
 const form={...emptyFindingForm(),title:'tarcze PRZÓD blisko minimum'}
 assert.equal(findingWarnings(form,findings,'2026-12-15').length,1)
 assert.deepEqual(findingWarnings({...emptyFindingForm(),title:'wycieki'},findings,'2026-12-15'),[])
 assert.deepEqual(findingWarnings({...emptyFindingForm(),title:'Nowy',due_date:'2026-12-14'},findings,'2026-12-15'),['Termin kontroli jest w przeszłości.'])
 assert.deepEqual(findingWarnings({...emptyFindingForm(),title:'Nowy',due_date:'2026-12-15'},findings,'2026-12-15'),[])
})

test('payload obserwacji: przycięty tekst i przebieg liczbowy; błąd przy blokadzie',()=>{
 const payload=findingPayload({...emptyFindingForm(),title:' Tarcze ',details:' cienkie ',due_mileage:'150 000 km'})
 assert.equal(payload.title,'Tarcze');assert.equal(payload.details,'cienkie');assert.equal(payload.due_mileage,150000);assert.equal(payload.severity,'MEDIUM')
 assert.equal(findingPayload({...emptyFindingForm(),title:'A'}).due_mileage,null)
 assert.throws(()=>findingPayload(emptyFindingForm()),/temat/)
})

test('dane techniczne: blokady, payload, odpowiedź {ok:false}',()=>{
 assert.deepEqual(techBlockers(emptyTechForm()),['Wpisz nazwę parametru.','Wpisz wartość parametru.'])
 assert.deepEqual(techBlockers({...emptyTechForm(),parameter:'Śruby',value:'90 Nm',source_date:'2026-13-01'}),['Data źródła: nieprawidłowa data.'])
 const payload=techPayload({...emptyTechForm(),parameter:' Śruby jarzma ',value:' 90 + 90° ',verified:1})
 assert.equal(payload.parameter,'Śruby jarzma');assert.equal(payload.value,'90 + 90°');assert.equal(payload.verified,true)
 assert.throws(()=>assertTechCreated({ok:false}),/zlecenie/)
 assert.deepEqual(assertTechCreated({id:5}),{id:5})
})

test('tekst błędu IPC bez prefiksu Electron; data lokalna',()=>{
 assert.equal(saveErrorText(new Error("Error invoking remote method 'vehicleFindings:create': Error: NOT NULL constraint failed")),'NOT NULL constraint failed')
 assert.equal(saveErrorText(''),'Nieznany błąd zapisu.')
 assert.equal(localDateKey(new Date(2026,0,5)),'2026-01-05')
})
