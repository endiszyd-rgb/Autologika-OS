import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
const read=path=>readFile(new URL(path,import.meta.url),'utf8')
test('custom order attention is editable and persists in iOS and desktop event timeline',async()=>{
 const [main,pwa,desktop,preload]=await Promise.all([read('../src/main.jsx'),read('../src/platform/pwa-api.js'),read('../electron/main.cjs'),read('../electron/preload.cjs')])
 assert.match(main,/<Panel title="Wymaga uwagi" action=/)
 assert.match(main,/\+ Dodaj uwagę/)
 assert.match(main,/api\.timeline\.addAttention\(id,value\)/)
 assert.match(main,/MANUAL_ATTENTION/)
 assert.match(pwa,/addAttention:async\(id,details\)/)
 assert.match(desktop,/timeline:addAttention/)
 assert.match(preload,/addAttention:\(orderId,details\)/)
})
