import test from 'node:test'
import assert from 'node:assert/strict'
import {cleanIpcError,loadNewPartLists,settleNewPartLists} from '../src/center-new-part-model.mjs'

test('obie listy wczytane – brak komunikatu',async()=>{
 const result=await loadNewPartLists({suppliers:{list:async()=>[{id:1}]},inventory:{list:async()=>[{id:2}]}})
 assert.deepEqual(result,{suppliers:[{id:1}],inventory:[{id:2}],error:''})
})

test('błąd dostawców nie kasuje magazynu i jest zgłoszony',async()=>{
 const result=await loadNewPartLists({suppliers:{list:async()=>{throw new Error('IPC niedostępne')}},inventory:{list:async()=>[{id:2}]}})
 assert.deepEqual(result.suppliers,[])
 assert.deepEqual(result.inventory,[{id:2}])
 assert.match(result.error,/dostawców/)
 assert.match(result.error,/IPC niedostępne/)
 assert.doesNotMatch(result.error,/magazynu/)
})

test('synchroniczny wyjątek i nie-tablica traktowane jako błąd obu list',async()=>{
 const result=await loadNewPartLists({suppliers:{list:()=>{throw new Error('x')}},inventory:{list:async()=>null}})
 assert.deepEqual([result.suppliers,result.inventory],[[],[]])
 assert.match(result.error,/dostawców ani magazynu/)
})

test('brak wyników wejściowych nie rzuca',()=>{
 assert.match(settleNewPartLists().error,/dostawców ani magazynu/)
})

test('komunikat bez technicznego prefiksu Electron',async()=>{
 assert.equal(cleanIpcError("Error invoking remote method 'suppliers:list': Error: Baza zablokowana"),'Baza zablokowana')
 const result=await loadNewPartLists({suppliers:{list:async()=>{throw new Error("Error invoking remote method 'suppliers:list': Error: Baza zablokowana")}},inventory:{list:async()=>[]}})
 assert.equal(result.error,'Nie wczytano listy dostawców. Baza zablokowana. Część możesz wpisać ręcznie.')
})
