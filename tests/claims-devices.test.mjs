import test from 'node:test'
import assert from 'node:assert/strict'
import {trial} from './fixtures/claims-devices.mjs'

// Ziarna, które na 966dd91 kończyły się wpłatą w złym albo drugim zleceniu, zniknięciem jednej strony wpłaty
// lub starą kopią w telefonie. Niezmienniki: jedna wpłata = jeden zapis w zleceniu szkody, każdy podpis zachowany.
for(const [seed,sameRole] of [[106],[110],[139],[187],[116],[232,true],[254,true],[268,true]])test(`szkody na trzech urządzeniach offline, przebieg ${seed}`,async()=>{
 const result=await trial(seed,{sameRole:!!sameRole});assert.deepEqual(result.bad,[],result.trace.join('\n'))
})
