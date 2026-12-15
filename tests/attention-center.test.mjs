import test from 'node:test'
import assert from 'node:assert/strict'
import {ageLabel,attentionHeadline,attentionMeta,attentionStats,attentionText,attentionTime,filterAttention,visibleLabel} from '../src/attention-center.mjs'

const rows=[
 {kind:'WAIT',plate:'PO 1',text:'KLIENT',created_at:'2026-09-12T10:00:00Z'},
 {kind:'PART_LATE',plate:'PO 2',text:'Filtr',created_at:'2026-09-12T11:00:00Z'},
 {kind:'VEHICLE_FINDING',plate:'PO 3',text:'Wyciek',severity:'CRITICAL',created_at:'2026-09-12T12:00:00Z'},
 {kind:'APPROVAL',plate:'PO 4',text:'APPROVED',created_at:'2026-09-12T13:00:00Z'}
]

test('attention center ranks critical records before routine waiting items',()=>{
 const result=filterAttention(rows)
 assert.deepEqual(result.slice(0,2).map(row=>row.plate),['PO 2','PO 3'])
 assert.equal(attentionMeta(result[0]).tone,'critical')
})

test('attention center filters groups and searches without Polish diacritics',()=>{
 assert.deepEqual(filterAttention(rows,{group:'PARTS'}).map(row=>row.plate),['PO 2'])
 assert.deepEqual(filterAttention(rows,{query:'wyciek'}).map(row=>row.plate),['PO 3'])
})

test('attention center reports operational counters and readable age',()=>{
 assert.deepEqual(attentionStats(rows),{total:4,critical:2,WAITING:1,CONTACT:0,PARTS:1,DECISIONS:1,VEHICLE:1})
 assert.equal(ageLabel('2026-09-12T10:00:00Z',Date.parse('2026-09-12T12:00:00Z')),'2 godz. temu')
})

test('attention headline uses Polish plural forms',()=>{
 assert.equal(attentionHeadline(0),'Warsztat jest pod kontrolą')
 assert.equal(attentionHeadline(1),'1 sprawa wymaga reakcji')
 assert.equal(attentionHeadline(2),'2 sprawy wymagają reakcji')
 assert.equal(attentionHeadline(12),'12 spraw wymaga reakcji')
 assert.equal(attentionHeadline(24),'24 sprawy wymagają reakcji')
})

test('attention search covers customer, vehicle, displayed text and order number, words in any order',()=>{
 const list=[
  {kind:'WAIT',order_id:12,plate:'WA 12345',make:'Volkswagen',model:'Golf',customer:'Jan Łukasik',title:'Hamulce',text:'KLIENT',created_at:'2026-12-14 08:00:00'},
  {kind:'REPLY',order_id:7,plate:'PO 777',make:'Škoda',model:'Octavia',customer:'Anna Nowak',title:'Rozrząd',text:'Oddzwonić w sprawie ceny',communication_id:3,created_at:'2026-12-14 09:00:00'}
 ]
 const plates=query=>filterAttention(list,{query}).map(row=>row.plate)
 assert.deepEqual(plates('lukasik'),['WA 12345'])
 assert.deepEqual(plates('golf jan'),['WA 12345'])
 assert.deepEqual(plates('WA12345'),['WA 12345'])
 assert.deepEqual(plates('czekamy na klienta'),['WA 12345'])
 assert.deepEqual(plates('skoda'),['PO 777'])
 assert.deepEqual(plates('#7'),['PO 777'])
 assert.deepEqual(plates('#1'),[])
 assert.deepEqual(plates('golf nowak'),[])
 assert.deepEqual(plates('  '),['PO 777','WA 12345'])
})

test('attention time treats SQLite timestamps as UTC and zone-less ISO (part ETA) as local',()=>{
 assert.equal(attentionTime('2026-12-14 20:33:23'),Date.UTC(2026,11,14,20,33,23))
 assert.equal(attentionTime('2026-12-14T20:33:23Z'),Date.UTC(2026,11,14,20,33,23))
 assert.equal(attentionTime('2026-12-14T21:33:23+01:00'),Date.UTC(2026,11,14,20,33,23))
 assert.equal(attentionTime('2026-12-14T10:00'),new Date(2026,11,14,10,0).getTime())
 assert.equal(attentionTime('2026-12-14'),new Date(2026,11,14).getTime())
 assert.ok(Number.isNaN(attentionTime('2026-02-31 10:00:00')))
 assert.ok(Number.isNaN(attentionTime('')))
 assert.ok(Number.isNaN(attentionTime('jutro')))
 assert.equal(ageLabel('2026-12-14 20:33:23',Date.UTC(2026,11,14,21,0,0)),'26 min temu')
})

test('attention age and counters use Polish plural forms',()=>{
 const now=Date.UTC(2026,11,15,12,0,0),hoursAgo=h=>new Date(now-h*3600000).toISOString()
 assert.equal(ageLabel(new Date(now-20000).toISOString(),now),'przed chwilą')
 assert.equal(ageLabel(hoursAgo(1.9),now),'1 godz. temu')
 assert.equal(ageLabel(hoursAgo(30),now),'1 dzień temu')
 assert.equal(ageLabel(hoursAgo(72),now),'3 dni temu')
 assert.equal(ageLabel(new Date(now+3600000).toISOString(),now),'przed chwilą')
 assert.equal(ageLabel('bez sensu',now),'bez daty')
 assert.equal(visibleLabel(1,1),'1 sprawa')
 assert.equal(visibleLabel(3,3),'3 sprawy')
 assert.equal(visibleLabel(12,12),'12 spraw')
 assert.equal(visibleLabel(0,22),'0 z 22 spraw')
 assert.equal(visibleLabel(1,1)&&visibleLabel(0,1),'0 z 1 sprawy')
})

test('attention text matches list wording and sorting uses parsed time',()=>{
 assert.equal(attentionText({kind:'WAIT',text:'CZESCI'}),'Czekamy na części')
 assert.equal(attentionText({kind:'APPROVAL',text:'DECLINED',amount:500,note:'za drogo'},v=>v+' zł'),'× Klient odrzucił 500 zł · za drogo')
 assert.equal(attentionText({kind:'VEHICLE_FINDING',severity:'HIGH',text:'Klocki'}),'WAŻNE · Klocki')
 assert.equal(attentionText({kind:'PART_LATE',text:'Filtr'}),'Spóźniona część: Filtr')
 const mixed=[
  {kind:'WAIT',plate:'B',created_at:'2026-12-14 10:00:00'},
  {kind:'WAIT',plate:'A',created_at:'2026-12-14T10:30:00.000Z'},
  {kind:'WAIT',plate:'C',created_at:'2026-12-14T09:59:00.000Z'},
  {kind:'WAIT',plate:'X'}
 ]
 assert.deepEqual(filterAttention(mixed).map(row=>row.plate),['C','B','A','X'])
})
