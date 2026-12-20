import test from 'node:test'
import assert from 'node:assert/strict'
import {diagnosisSnapshot,diagnosisDirty,cleanDiagnosisError,diagnosisStatusText,knowledgeCaseOutcome,knowledgeCaseState} from '../src/order-diagnosis-model.mjs'

test('diagnosisSnapshot pomija id/updated_at i normalizuje czas diagnostyki',()=>{
 const saved={id:4,updated_at:'2026-12-16 05:00:00',symptom_confirmed:'Stuki',dtcs:'',measurements:null,hypothesis:'',conclusion:'',recommendation:'',time_hours:0.5}
 assert.equal(diagnosisSnapshot(saved),diagnosisSnapshot({...saved,id:5,updated_at:'x',time_hours:'0,5'}))
 assert.equal(diagnosisSnapshot({time_hours:''}),diagnosisSnapshot({time_hours:0}))
 assert.equal(diagnosisSnapshot(null),diagnosisSnapshot({}))
 assert.notEqual(diagnosisSnapshot(saved),diagnosisSnapshot({...saved,symptom_confirmed:'Stuki z przodu'}))
})

test('diagnosisDirty wykrywa niezapisane zmiany dopiero po ustaleniu wersji bazowej',()=>{
 const diag={symptom_confirmed:'Stuki'},base=diagnosisSnapshot(diag)
 assert.equal(diagnosisDirty(null,diag),false)
 assert.equal(diagnosisDirty(base,diag),false)
 assert.equal(diagnosisDirty(base,{...diag,symptom_confirmed:'Stuki '}),false)
 assert.equal(diagnosisDirty(base,{...diag,conclusion:'Łącznik stabilizatora'}),true)
})

test('cleanDiagnosisError usuwa prefiks IPC i obsługuje puste błędy',()=>{
 assert.equal(cleanDiagnosisError(new Error("Error invoking remote method 'diagnostics:save': Error: Zlecenie jest zamknięte")),'Zlecenie jest zamknięte')
 assert.equal(cleanDiagnosisError(new Error('Lokalna baza wiedzy wymaga aplikacji AutoLogika na Windows.')),'Lokalna baza wiedzy wymaga aplikacji AutoLogika na Windows.')
 assert.equal(cleanDiagnosisError(new Error('')),'nieznany błąd')
 assert.equal(cleanDiagnosisError(undefined),'nieznany błąd')
})

test('diagnosisStatusText rozróżnia brak opisu, niezapisane zmiany i zapis',()=>{
 assert.match(diagnosisStatusText({basic:false}),/Wpisz opis usterki/)
 assert.match(diagnosisStatusText({basic:true,dirty:true}),/Niezapisane zmiany/)
 assert.match(diagnosisStatusText({basic:true,dirty:false}),/zapisana/)
 assert.match(diagnosisStatusText({basic:true,dirty:true,busy:true}),/Zapisywanie/)
})

test('knowledgeCaseOutcome nie traktuje {ok:false} jako sukcesu',()=>{
 assert.deepEqual(knowledgeCaseOutcome({ok:true,id:12}),{ok:true,id:12,message:'Przypadek #12 w bazie wiedzy'})
 assert.equal(knowledgeCaseOutcome({ok:false,error:'Brak zlecenia lub diagnostyki'}).message,'Brak zlecenia lub diagnostyki')
 assert.equal(knowledgeCaseOutcome(undefined).ok,false)
 assert.match(knowledgeCaseOutcome(undefined).message,/Nie udało się/)
})

test('knowledgeCaseState blokuje niezapisane zmiany, zamknięte zlecenie i duplikat',()=>{
 const snapshot=diagnosisSnapshot({symptom_confirmed:'Stuki'})
 assert.equal(knowledgeCaseState({snapshot}).disabled,false)
 assert.match(knowledgeCaseState({snapshot,dirty:true}).reason,/Najpierw zapisz/)
 assert.match(knowledgeCaseState({snapshot,saving:true}).reason,/Najpierw zapisz/)
 assert.match(knowledgeCaseState({snapshot,locked:true}).reason,/tylko do odczytu/)
 const created=knowledgeCaseState({snapshot,createdFor:snapshot})
 assert.equal(created.disabled,true)
 assert.match(created.label,/zapisany/)
 assert.equal(knowledgeCaseState({snapshot:diagnosisSnapshot({symptom_confirmed:'Inne'}),createdFor:snapshot}).disabled,false)
 assert.equal(knowledgeCaseState({snapshot,busy:true}).disabled,true)
})
