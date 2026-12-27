import test from 'node:test'
import assert from 'node:assert/strict'
import {deletionImpactLines} from '../src/deletion-impact.mjs'

test('okno usuwania pokazuje zwrot części i znikające płatności',()=>{
 const lines=deletionImpactLines({counts:{vehicles:1,orders:3,attachments:2},stock:{returnedQty:4.5,returnedItems:2,keptQty:1,keptItems:1},payments:{count:2,total:1250.5}})
 assert.deepEqual(lines,['Pojazdy: 1','Zlecenia i ich dane: 3','Załączniki: 2','Terminy odłączone od rekordu: 0','Części wrócą na magazyn: 4,5','Części z zamkniętych zleceń, które nie wrócą na magazyn: 1','Uwaga: znikną zapisane płatności: 2, razem 1250.50 zł'])
})
test('bez części i płatności zostają dotychczasowe cztery linie',()=>{
 for(const preview of [undefined,{},{counts:{},stock:{returnedQty:0,keptQty:0},payments:{count:0,total:0}}])assert.equal(deletionImpactLines(preview).length,4)
})
