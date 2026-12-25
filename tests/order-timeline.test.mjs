import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {dbDate,dbDateTime,sortTimeline} from '../src/order-timeline.mjs'
const timeZone='Europe/Warsaw'

test('czas z bazy pokazuje godzinę i dzień w warsztacie',()=>{
 assert.equal(dbDateTime('2026-07-10 08:15:00',{timeZone}),'10.07.2026 10:15')
 assert.equal(dbDateTime('2026-12-10T08:15:00.000Z',{timeZone}),'10.12.2026 09:15')
 assert.equal(dbDate('2026-07-10 22:30:00',{timeZone}),'11.07.2026','przyjęcie po północy nie cofa się na poprzedni dzień')
 assert.equal(dbDateTime('2026-12-01'),'01.12.2026','sama data nie dostaje zmyślonej godziny')
 assert.equal(dbDate('2026-12-01'),'01.12.2026');assert.equal(dbDate(null),'');assert.equal(dbDateTime(undefined),'')
 assert.equal(dbDateTime('nieznany zapis'),'nieznany zapis')
})

test('oś czasu układa zdarzenia według chwili, nie według zapisu daty',()=>{
 const rows=[{id:1,created_at:'2026-12-10T08:00:00.000Z'},{id:2,created_at:'2026-12-10 09:00:00'},{id:3,created_at:'zły'},{id:4,created_at:'2026-12-10 07:00:00'},{id:5,created_at:'2026-12-10 09:00:00'}]
 assert.deepEqual(sortTimeline(rows).map(x=>x.id),[2,5,1,4,3]);assert.equal(rows[0].id,1,'lista wejściowa bez zmian');assert.deepEqual(sortTimeline(),[])
})

test('ekrany zlecenia nie czytają dat z bazy bezpośrednio przez new Date',()=>{
 const main=fs.readFileSync(new URL('../src/main.jsx',import.meta.url),'utf8')
 assert.deepEqual(main.match(/new Date\([^()]*_at[^()]*\)\.toLocale\w*/g)||[],[])
})
