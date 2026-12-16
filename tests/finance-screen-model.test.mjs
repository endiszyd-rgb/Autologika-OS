import test from 'node:test'
import assert from 'node:assert/strict'
import {loadFinanceData,monthTargetValue,latestOnly,ipcErrorText,DEFAULT_MONTH_TARGET} from '../src/finance-screen-model.mjs'

const dashboard={month:{revenue:1000,variableCost:200}}
const analytics={current:{orders:2},daily:[],mix:[]}
const api=(over={})=>({dashboard:async()=>dashboard,finance:{analytics:async()=>analytics},settings:{monthlyTarget:async()=>80000},...over})

test('wszystko wczytane – gotowe dane i cel z ustawień',async()=>{
 const r=await loadFinanceData(api())
 assert.equal(r.ready,true);assert.equal(r.error,'');assert.equal(r.warning,'')
 assert.equal(r.dashboard,dashboard);assert.equal(r.analytics,analytics);assert.equal(r.monthTarget,80000)
})

test('błąd analityki – brak danych, komunikat bez prefiksu IPC, bez wyjątku',async()=>{
 const r=await loadFinanceData(api({finance:{analytics:async()=>{throw new Error("Error invoking remote method 'finance:analytics': Error: SQLITE_BUSY")}}}))
 assert.equal(r.ready,false);assert.equal(r.dashboard,null);assert.equal(r.analytics,null)
 assert.match(r.error,/analityka: SQLITE_BUSY/);assert.doesNotMatch(r.error,/invoking/)
})

test('błąd wyniku i analityki – oba w komunikacie',async()=>{
 const r=await loadFinanceData(api({dashboard:async()=>{throw new Error('A')},finance:{analytics:async()=>{throw 'B'}}}))
 assert.match(r.error,/wynik miesiąca: A; analityka: B/)
})

test('niepełna odpowiedź (null / brak tablic) traktowana jak błąd zamiast awarii renderu',async()=>{
 const r=await loadFinanceData(api({dashboard:async()=>null,finance:{analytics:async()=>({current:{}})}}))
 assert.equal(r.ready,false);assert.match(r.error,/wynik miesiąca: niepełne dane; analityka: niepełne dane/)
})

test('błąd celu miesięcznego nie blokuje ekranu – cel domyślny z ostrzeżeniem',async()=>{
 const r=await loadFinanceData(api({settings:{monthlyTarget:async()=>{throw new Error('brak tabeli')}}}))
 assert.equal(r.ready,true);assert.equal(r.monthTarget,DEFAULT_MONTH_TARGET);assert.match(r.warning,/brak tabeli/)
})

test('brak settings.monthlyTarget (starsze API) – cel domyślny bez ostrzeżenia',async()=>{
 const r=await loadFinanceData(api({settings:undefined}))
 assert.equal(r.ready,true);assert.equal(r.monthTarget,DEFAULT_MONTH_TARGET);assert.equal(r.warning,'')
})

test('monthTargetValue: 0, ujemne, tekst i NaN = domyślny (bez dzielenia przez 0)',()=>{
 assert.equal(monthTargetValue('75000'),75000)
 for(const v of [0,-5,'abc',null,undefined,NaN,Infinity])assert.equal(monthTargetValue(v),DEFAULT_MONTH_TARGET)
})

test('latestOnly: starsza odpowiedź nie nadpisuje nowszej',async()=>{
 const run=latestOnly(),applied=[];let release
 const slow=run(()=>new Promise(r=>{release=()=>r('stare')}),v=>applied.push(v))
 const fast=run(async()=>'nowe',v=>applied.push(v))
 assert.equal(await fast,true);release();assert.equal(await slow,false)
 assert.deepEqual(applied,['nowe'])
})

test('ipcErrorText: pusty błąd = tekst zastępczy',()=>{
 assert.equal(ipcErrorText(undefined),'Operacja nie powiodła się.')
})
