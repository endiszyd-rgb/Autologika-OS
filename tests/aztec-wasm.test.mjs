import test from 'node:test'
import assert from 'node:assert/strict'
import {asAztecResult,aztecRegions} from '../src/aztec-wasm.mjs'

test('WASM AZTEC results keep original document bytes',()=>{
 const bytes=Uint8Array.from([0,31,255,42])
 const result=asAztecResult([{format:'Aztec',valid:true,text:'sample',bytes}])
 assert.equal(result.raw,'sample')
 assert.deepEqual(result.bytes,bytes)
 assert.equal(asAztecResult([{format:'QRCode',valid:true,text:'other'}]),null)
 assert.equal(asAztecResult([]),null)
})
test('AZTEC photo search covers the lower half of a portrait image',()=>{
 const regions=aztecRegions(1000,1600,true)
 assert.deepEqual(regions[0],[0,0,1000,1600])
 assert.ok(regions.some(([x,y,w,h])=>y>400&&w===h&&w>=600))
 assert.ok(regions.length>5)
})
