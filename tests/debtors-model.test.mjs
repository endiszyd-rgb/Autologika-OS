import test from 'node:test'
import assert from 'node:assert/strict'
import {parseDebtorTime,daysSince,dayCountLabel,ordersLabel,debtorRow,prepareDebtors,matchesDebtor,filterDebtors,summarizeDebtors,debtorAgeText} from '../src/debtors-model.mjs'

const now=new Date(2026,11,15,10,0,0)
const iso=(days,hour=12)=>{const date=new Date(now);date.setDate(date.getDate()-days);date.setHours(hour,0,0,0);return date.toISOString().slice(0,19).replace('T',' ')}

const rows=[
 {id:7,status:'WYDANE',closed_at:iso(45),opened_at:iso(50),total:1200,paid:200,balance:1000,customer:'Łukasz Żak',phone:'500600700',plate:'PO 12Ą34',make:'Škoda',model:'Octavia',title:'Rozrząd'},
 {id:8,status:'GOTOWE',closed_at:null,opened_at:iso(1),total:800,paid:0,balance:800,customer:'Anna Nowak',phone:'',plate:'WZ 9988',make:'Toyota',model:'Corolla',title:'Serwis olejowy'},
 {id:9,status:'WYDANE',closed_at:iso(2),opened_at:iso(4),total:300,paid:100,balance:200,customer:'',plate:'',make:'Fiat',model:'Panda',title:'Hamulce'},
 {id:10,status:'WYDANE',closed_at:iso(1),opened_at:iso(2),total:100,paid:100,balance:0,customer:'Paid',title:'Opłacone'}
]

test('czas SQLite jest UTC, ISO ze strefą bez zmian, sama data lokalnie',()=>{
 assert.equal(parseDebtorTime('2026-12-14 20:33:23').toISOString(),'2026-12-14T20:33:23.000Z')
 assert.equal(parseDebtorTime('2026-12-14T20:33:23+01:00').toISOString(),'2026-12-14T19:33:23.000Z')
 const local=parseDebtorTime('2026-12-14');assert.equal(local.getDate(),14);assert.equal(local.getHours(),0)
 assert.equal(parseDebtorTime(''),null);assert.equal(parseDebtorTime('nie data'),null);assert.equal(parseDebtorTime(null),null)
})

test('dni kalendarzowe i etykiety',()=>{
 assert.equal(daysSince(iso(0,1),now),0)
 assert.equal(daysSince(iso(1,23),now),1)
 assert.equal(daysSince(iso(31),now),31)
 assert.equal(daysSince('2027-01-10',now),0)
 assert.equal(daysSince(null,now),null)
 assert.deepEqual([0,1,2,5,22].map(dayCountLabel),['dziś','1 dzień','2 dni','5 dni','22 dni'])
 assert.deepEqual([0,1,2,5,12,22,25,112].map(ordersLabel),['0 zleceń','1 zlecenie','2 zlecenia','5 zleceń','12 zleceń','22 zlecenia','25 zleceń','112 zleceń'])
})

test('wiersz: saldo z backendu lub wyliczone, wiek od wydania albo przyjęcia, przeterminowane > 30 dni po wydaniu',()=>{
 const released=debtorRow(rows[0],now)
 assert.equal(released.ageBasis,'release');assert.equal(released.ageDays,45);assert.equal(released.overdue,true);assert.equal(debtorAgeText(released),'wydane 45 dni temu')
 const ready=debtorRow(rows[1],now)
 assert.equal(ready.released,false);assert.equal(ready.ageBasis,'intake');assert.equal(ready.overdue,false);assert.equal(debtorAgeText(ready),'przyjęte 1 dzień temu')
 const pwa=debtorRow({id:1,status:'GOTOWE',total:'500',paid:'120.5',opened_at:new Date(now).toISOString()},now)
 assert.equal(pwa.balance,379.5);assert.equal(debtorAgeText(pwa),'przyjęte dziś')
 const noDate=debtorRow({id:2,status:'WYDANE',total:10,paid:0},now)
 assert.equal(noDate.released,true);assert.equal(noDate.overdue,false);assert.equal(debtorAgeText(noDate),'wydane, brak daty')
 const oldIntakeNotReleasedDate=debtorRow({id:3,status:'WYDANE',opened_at:iso(90),total:10,paid:0},now)
 assert.equal(oldIntakeNotReleasedDate.overdue,false,'bez closed_at nie zgadujemy daty wydania')
 assert.equal(debtorAgeText(oldIntakeNotReleasedDate),'przyjęte 90 dni temu (brak daty wydania)')
})

test('prepareDebtors pomija opłacone i puste wiersze',()=>{
 assert.deepEqual(prepareDebtors([...rows,null],now).map(row=>row.id),[7,8,9])
 assert.deepEqual(prepareDebtors(undefined,now),[])
})

test('wyszukiwanie: słowa w dowolnej kolejności, bez polskich znaków, rejestracja bez spacji, numer zlecenia, telefon',()=>{
 const list=prepareDebtors(rows,now)
 const ids=query=>filterDebtors(list,{query}).map(row=>row.id)
 assert.deepEqual(ids('zak lukasz'),[7])
 assert.deepEqual(ids('PO12A34'),[7])
 assert.deepEqual(ids('wz9988'),[8])
 assert.deepEqual(ids('#9'),[9])
 assert.deepEqual(ids('#99'),[])
 assert.deepEqual(ids('500 600'),[7])
 assert.deepEqual(ids('olejowy toyota'),[8])
 assert.deepEqual(ids('---'),[])
 assert.equal(matchesDebtor(list[0],'  '),true)
})

test('filtry, sortowanie i sumy',()=>{
 const list=prepareDebtors(rows,now)
 assert.deepEqual(filterDebtors(list).map(row=>row.id),[7,8,9])
 assert.deepEqual(filterDebtors(list,{sort:'age'}).map(row=>row.id),[7,9,8])
 assert.deepEqual(filterDebtors(list,{filter:'released'}).map(row=>row.id),[7,9])
 assert.deepEqual(filterDebtors(list,{filter:'ready'}).map(row=>row.id),[8])
 assert.deepEqual(filterDebtors(list,{filter:'overdue'}).map(row=>row.id),[7])
 assert.deepEqual(filterDebtors(list,{filter:'nieznany'}).map(row=>row.id),[7,8,9])
 const summary=summarizeDebtors(list)
 assert.deepEqual(summary.all,{count:3,sum:2000})
 assert.deepEqual(summary.released,{count:2,sum:1200})
 assert.deepEqual(summary.ready,{count:1,sum:800})
 assert.deepEqual(summary.overdue,{count:1,sum:1000})
 assert.deepEqual(summarizeDebtors([]).all,{count:0,sum:0})
})
