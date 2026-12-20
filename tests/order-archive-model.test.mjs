import test from 'node:test'
import assert from 'node:assert/strict'
import {archiveCheck,archiveOutcome,keepSelection,loadOrderLists,orderListError} from '../src/order-archive-model.mjs'

test('archiveOutcome: Electron {ok} i rekord z PWA bez pola ok', () => {
 assert.deepEqual(archiveOutcome({ok:true}),{ok:true,error:''})
 assert.deepEqual(archiveOutcome({id:7,archived_at:'2026-12-16T02:00:00Z'}),{ok:true,error:''})
 assert.deepEqual(archiveOutcome({ok:false,error:'Do archiwum można przenieść zlecenie gotowe lub wydane.'}),{ok:false,error:'Do archiwum można przenieść zlecenie gotowe lub wydane.'})
 assert.equal(archiveOutcome({ok:false}).error,'Nie udało się zarchiwizować zlecenia.')
 assert.equal(archiveOutcome(undefined).ok,false)
})

test('orderListError usuwa prefiks IPC i ma tekst zastępczy', () => {
 assert.equal(orderListError(new Error("Error invoking remote method 'orders:archive': Error: Zlecenie nie istnieje.")),'Zlecenie nie istnieje.')
 assert.equal(orderListError(null,'X'),'X')
 assert.equal(orderListError('Brak sieci'),'Brak sieci')
})

test('archiveCheck odpowiada regule electron/order-lifecycle.cjs', () => {
 assert.equal(archiveCheck({status:'GOTOWE'}).ok,true)
 assert.equal(archiveCheck({status:'WYDANE'}).ok,true)
 assert.deepEqual(archiveCheck({status:'W_NAPRAWIE',archived_at:'2026-01-01'}),{ok:true,already:true})
 assert.equal(archiveCheck({status:'W_NAPRAWIE'}).ok,false)
 assert.equal(archiveCheck(null).error,'Zlecenie nie istnieje.')
})

test('loadOrderLists: obie listy, wartości niebędące tablicą jako puste, błąd przekazany dalej', async () => {
 const api={orders:{list:async status=>status==='ACTIVE'?[{id:1}]:null}}
 assert.deepEqual(await loadOrderLists(api),{active:[{id:1}],archive:[]})
 const failing={orders:{list:async status=>{if(status==='ARCHIVE')throw new Error('db locked');return []}}}
 await assert.rejects(loadOrderLists(failing),/db locked/)
})

test('keepSelection zachowuje tylko istniejące zlecenie', () => {
 const lists={active:[{id:1}],archive:[{id:2}]}
 assert.equal(keepSelection(2,lists),2)
 assert.equal(keepSelection(3,lists),null)
 assert.equal(keepSelection(null,lists),null)
})
