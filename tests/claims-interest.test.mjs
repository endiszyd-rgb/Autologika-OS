import test from 'node:test'
import assert from 'node:assert/strict'
import M from '../shared/claims/model.cjs'
import I from '../shared/claims/interest.cjs'
import D from '../shared/claims/documents.cjs'
// Zgłoszenie 1.09.2026, termin 1.10.2026, odsetki od 2.10.2026.
const detail=(over={})=>({claim:{kind:'OC',reported_at:'2026-09-01',injured_vat:'FULL',...over.claim},estimates:[],items:[],payments:over.payments||[],invoices:over.invoices||[{number:'F/1',gross:10000,net:10000,vat:0}],order:null})
const pay=(paid_at,amount,payer='INSURER')=>({paid_at,amount,payer})

test('odsetki od dnia po terminie do dziś włącznie',()=>{
 const r=I.lateInterest(detail(),{until:'2026-10-31'})
 assert.deepEqual(r.periods,[{from:'2026-10-02',to:'2026-10-31',days:30,rate:9.25,principal:10000,interest:76.03}]) // 10000 × 9,25% × 30 / 365
 assert.equal(r.total,76.03)
 assert.equal(I.lateInterest(detail(),{until:'2026-10-01'}).total,0,'w dniu terminu odsetek nie ma')
 assert.equal(I.lateInterest(detail(),{until:'2026-10-02'}).days,1)
})

test('wpłata zmniejsza kwotę od następnego dnia, a odsetki do dnia pełnej zapłaty zostają',()=>{
 const r=I.lateInterest(detail({payments:[pay('2026-09-20',4000),pay('2026-10-11',5000),pay('2026-10-12',300,'CLIENT')]}),{until:'2026-10-31'})
 assert.deepEqual(r.periods.map(p=>[p.from,p.to,p.days,p.principal,p.interest]),[['2026-10-02','2026-10-11',10,6000,15.21],['2026-10-12','2026-10-31',20,1000,5.07]])
 assert.equal(r.total,20.28)
 const late=I.lateInterest(detail({payments:[pay('2026-10-11',12000)]}),{until:'2026-12-31'})
 assert.equal(late.days,10);assert.equal(late.total,25.34);assert.equal(I.lateInterest(detail({payments:[pay('2026-10-01',10000)]}),{until:'2026-12-31'}).total,0,'zapłata w terminie')
})

test('zmiana stawki w trakcie dzieli okres; własna stawka z ustawień ma pierwszeństwo',()=>{
 const d=detail({claim:{reported_at:'2026-01-15'}}),r=I.lateInterest(d,{until:'2026-03-10'}) // termin 14.02 to sobota, więc 16.02
 assert.deepEqual(r.periods.map(p=>[p.from,p.to,p.days,p.rate]),[['2026-02-17','2026-03-04',16,9.5],['2026-03-05','2026-03-10',6,9.25]])
 const own=I.lateInterest(detail(),{until:'2026-10-31',rates:[{from:'2026-10-12',rate:9}]})
 assert.deepEqual(own.periods.map(p=>[p.days,p.rate]),[[10,9.25],[20,9]]);assert.equal(own.latest.from,'2026-10-12')
 assert.equal(I.interestRates([{from:'2026-03-05',rate:1}]).at(-1).rate,1)
})

test('bez pewnych danych nie ma kwoty',()=>{
 for(const [d,reason] of [[detail({claim:{reported_at:null}}),/datę zgłoszenia/],[detail({invoices:[]}),/kosztorys/],[detail({payments:[pay('',100)]}),/datę wpłaty/],[detail({claim:{reported_at:'2020-01-01'}}),/Brak stawek/],[detail({claim:{deadline_basis:'PROCEEDINGS'}}),/postępowania/]]){
  const r=I.lateInterest(d,{until:'2026-10-31'});assert.equal(r.total,null);assert.match(r.reason,reason)}
})

test('tabela stawek jest rosnąca, a ostatnia zgadza się z M.P. 2026 poz. 367',()=>{
 const days=I.INTEREST_RATES.map(r=>r.from);assert.deepEqual(days,[...days].sort());assert.ok(days.every(M.isDay));assert.deepEqual(I.INTEREST_RATES.at(-1),{from:'2026-03-05',rate:9.25})
})

test('ustawienia przyjmują stawkę po polsku i odrzucają błędne wpisy',()=>{
 const s=M.normalizeSettings({interestRates:[{from:'2027-01-10',rate:'9,00'},{from:'zły',rate:5},{from:'2027-02-01',rate:''},{from:'2027-01-10',rate:'8,75'}]})
 assert.deepEqual(s.interestRates,[{from:'2027-01-10',rate:8.75}]);assert.deepEqual(M.normalizeSettings('{}').interestRates,[])
})

test('wezwanie do zapłaty podaje odsetki na dzień pisma',()=>{
 const settings=M.normalizeSettings({}),now=new Date(2026,9,31,12),draft=D.createDraft('WEZWANIE',{...detail(),damages:[],files:[],documents:[]},settings,{now})
 assert.match(draft.body.replace(/[\u00a0\u202f]/g,' '),/na dzień 31\.10\.2026: 76,03 zł/);assert.ok(!draft.missing.includes('odsetki za opóźnienie'))
 assert.ok(D.createDraft('WEZWANIE',{...detail({invoices:[]}),damages:[],files:[],documents:[]},settings,{now}).missing.includes('odsetki za opóźnienie'))
})
