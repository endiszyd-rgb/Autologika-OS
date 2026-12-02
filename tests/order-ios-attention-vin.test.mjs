import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'

const read=path=>readFile(new URL(path,import.meta.url),'utf8')

test('manual attention appears on overview and is persisted in both PWA and Windows',async()=>{
 const [main,pwa,desktop,preload]=await Promise.all([
  read('../src/main.jsx'),read('../src/platform/pwa-api.js'),read('../electron/main.cjs'),read('../electron/preload.cjs')
 ])
 assert.match(main,/title="Wymaga uwagi" action=/)
 assert.match(main,/\+ Dodaj uwagę/)
 assert.match(main,/timeline\.addAttention\(id,value\)/)
 assert.match(main,/event\.type==='MANUAL_ATTENTION'/)
 assert.match(pwa,/addAttention:async\(id,details\)/)
 assert.match(preload,/addAttention:\(orderId,details\)/)
 assert.match(desktop,/timeline:addAttention/)
 assert.match(desktop,/MANUAL_ATTENTION/)
})

test('repair time is calculated from repair operations, timer is only in advanced diagnosis',async()=>{
 const main=await read('../src/main.jsx')
 assert.match(main,/const repairHours=repairs\.reduce/)
 assert.match(main,/Łączny czas napraw/)
 assert.match(main,/Ręczny pomiar czasu diagnostyki/)
 assert.match(main,/diagnosticTimer=\{\{/)
 assert.doesNotMatch(main,/title="Rejestracja czasu"/)
})

test('VIN icon and PWA viewport protections are included',async()=>{
 const [vin,html,css]=await Promise.all([read('../src/vin-copy.jsx'),read('../index.html'),read('../src/platform/pwa.css')])
 assert.match(vin,/aria-label=\{'Kopiuj VIN '/)
 assert.match(vin,/<Icon name="copy"/)
 assert.match(html,/maximum-scale=1, user-scalable=no/)
 assert.match(css,/font-size:16px!important/)
})
