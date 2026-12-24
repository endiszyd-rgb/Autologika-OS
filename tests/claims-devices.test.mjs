import test from 'node:test'
import assert from 'node:assert/strict'
import {trial} from './fixtures/claims-devices.mjs'

// Ziarna, które na 966dd91 kończyły się wpłatą w złym albo drugim zleceniu, zniknięciem jednej strony wpłaty
// lub starą kopią w telefonie. Niezmienniki: jedna wpłata = jeden zapis w zleceniu szkody, każdy podpis zachowany.
for(const [seed,sameRole,photos] of [[106],[110],[139],[187],[116],[232,true],[254,true],[268,true],[3,false,true],[8,false,true],[21,false,true]])test(`szkody na trzech urządzeniach offline, przebieg ${seed}${photos?' ze zdjęciami':''}`,async()=>{
 const result=await trial(seed,{sameRole:!!sameRole,photos:!!photos});assert.deepEqual(result.bad,[],result.trace.join('\n'))
})
