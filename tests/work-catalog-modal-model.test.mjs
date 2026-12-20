import test from 'node:test'
import assert from 'node:assert/strict'
import {loadCatalogModalData,catalogAddBlockers,catalogDefaultPayload,ipcErrorText} from '../src/work-catalog-modal-model.mjs'

const api=(overrides={})=>({
 settings:{catalogOverrides:async()=>({pricing:{hourlyRate:250}}),catalogPrices:async()=>({a:1}),...overrides.settings},
 technicalData:{forOrder:async()=>[{key:'oil'}],...overrides.technicalData},
 workTemplates:'workTemplates' in overrides?overrides.workTemplates:{list:async()=>[{id:1}]}
})
const ipc=message=>new Error(`Error invoking remote method 'settings:catalogOverrides': Error: ${message}`)

test('wszystko wczytane – cennik gotowy, bez ostrzeżeń',async()=>{
 const r=await loadCatalogModalData(api(),5)
 assert.equal(r.pricingReady,true);assert.equal(r.pricingError,'');assert.deepEqual(r.warnings,[])
 assert.deepEqual(r.overrides,{pricing:{hourlyRate:250}});assert.equal(r.technical.length,1);assert.equal(r.templates.length,1)
})

test('błąd stawek warsztatu blokuje cennik i nie kasuje danych technicznych',async()=>{
 const r=await loadCatalogModalData(api({settings:{catalogOverrides:async()=>{throw ipc('SQLITE_BUSY')}}}),5)
 assert.equal(r.pricingReady,false)
 assert.match(r.pricingError,/stawek i cen warsztatu: SQLITE_BUSY$/)
 assert.doesNotMatch(r.pricingError,/invoking remote/)
 assert.deepEqual(r.overrides,{});assert.equal(r.technical.length,1)
})

test('błąd starych cen też blokuje cennik; synchroniczny wyjątek nie ucieka',async()=>{
 const r=await loadCatalogModalData(api({settings:{catalogPrices:()=>{throw new Error('brak')}}}),5)
 assert.equal(r.pricingReady,false);assert.match(r.pricingError,/brak/)
})

test('błąd danych technicznych i szablonów = ostrzeżenia, cennik gotowy',async()=>{
 const r=await loadCatalogModalData(api({technicalData:{forOrder:async()=>{throw new Error('dysk')}},workTemplates:{list:async()=>{throw new Error('x')}}}),5)
 assert.equal(r.pricingReady,true);assert.equal(r.warnings.length,2)
 assert.match(r.warnings[0],/Dane techniczne pojazdu: dysk/);assert.deepEqual(r.technical,[]);assert.deepEqual(r.templates,[])
})

test('brak API szablonów (PWA) to nie błąd',async()=>{
 const r=await loadCatalogModalData(api({workTemplates:undefined}),5)
 assert.deepEqual(r.warnings,[]);assert.deepEqual(r.templates,[])
})

const ok={loading:false,pricingReady:true,calculation:{total:100},job:{},variant:{},description:'Wymiana',hours:1,price:100}
test('blokady dodania pracy',()=>{
 assert.deepEqual(catalogAddBlockers(ok),[])
 assert.match(catalogAddBlockers({...ok,loading:true})[0],/Wczytywanie/)
 assert.match(catalogAddBlockers({...ok,pricingReady:false})[0],/cenie domyślnej/)
 assert.match(catalogAddBlockers({...ok,description:'  '})[0],/opis/)
 assert.match(catalogAddBlockers({...ok,hours:0})[0],/Czas/)
 assert.match(catalogAddBlockers({...ok,price:''})[0],/Cena/)
 assert.deepEqual(catalogAddBlockers({...ok,price:0}),[])
 assert.match(catalogAddBlockers({...ok,calculation:null})[0],/kalkulację/)
})

test('wartości domyślne – walidacja i normalizacja',()=>{
 assert.deepEqual(catalogDefaultPayload({description:' Opis ',technicalDescription:' t ',hours:'1.5',price:'200'}).value,{customer_description:'Opis',technical_description:'t',hours:1.5,price:200})
 assert.match(catalogDefaultPayload({description:'x',hours:1,price:''}).error,/Cena/)
 assert.match(catalogDefaultPayload({description:'',hours:1,price:1}).error,/Opis/)
 assert.match(catalogDefaultPayload({description:'x',hours:0,price:1}).error,/Czas/)
})

test('ipcErrorText usuwa prefiks IPC',()=>{
 assert.equal(ipcErrorText(ipc('Zlecenie zamknięte.')),'Zlecenie zamknięte.')
 assert.equal(ipcErrorText(null,'zapas'),'zapas')
})
