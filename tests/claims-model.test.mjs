import test from 'node:test'
import assert from 'node:assert/strict'
import M from '../shared/claims/model.cjs'
import A from '../shared/claims/assistant.cjs'
import X from '../shared/claims/extract.cjs'
import D from '../shared/claims/documents.cjs'
const money=v=>v.replace(/[\u00a0\u202f]/g,' ')

test('termin OC: 30 dni, 14 dni od wyjaśnienia, najwyżej 90; koniec w dzień wolny przechodzi na roboczy',()=>{
 const oc=(x={})=>M.payoutDeadline({kind:'OC',reported_at:'2026-09-01',...x}).date
 assert.equal(oc(),'2026-10-01');assert.equal(oc({reported_at:'2026-11-24'}),'2026-12-28');assert.equal(oc({deadline_basis:'CLARIFICATION'}),'2026-11-30')
 assert.equal(oc({deadline_basis:'CLARIFICATION',clarified_at:'2026-10-10'}),'2026-10-26');assert.equal(oc({deadline_basis:'CLARIFICATION',clarified_at:'2026-09-02'}),'2026-10-01');assert.equal(oc({deadline_basis:'CLARIFICATION',clarified_at:'2026-11-29'}),'2026-11-30');assert.equal(oc({deadline_basis:'PROCEEDINGS'}),null);assert.equal(oc({reported_at:''}),null)
})
test('termin AC: bez limitu 90 dni, krótszy termin z OWU',()=>{const ac=x=>M.payoutDeadline({kind:'AC',reported_at:'2026-09-01',...x});assert.equal(ac({deadline_basis:'CLARIFICATION'}).date,null);assert.equal(ac({owu_days:14}).date,'2026-09-15');assert.equal(ac({owu_days:60}).date,'2026-10-01');assert.match(ac({}).legal,/817/)})
test('święta ruchome',()=>{for(const d of ['2026-04-06','2026-06-04','2027-03-29','2027-05-27','2026-12-24'])assert.ok(M.isDayOff(d),d);assert.ok(!M.isDayOff('2024-12-24'));assert.ok(!M.isDayOff('2026-12-23'))})
test('VAT: podział zależny od poszkodowanego i warsztatu',()=>{const t=M.estimateTotals({vat_rate:23},[{category:'CZESC',qty:1,unit_price:1000}]);assert.deepEqual(M.vatSplit(t,'FULL'),{insurer:1230,client:0});assert.deepEqual(M.vatSplit(t,'HALF'),{insurer:1115,client:115});assert.deepEqual(M.vatSplit(t,'NONE'),{insurer:1000,client:230});assert.deepEqual(M.vatSplit(M.estimateTotals({vat_rate:0},[{category:'CZESC',qty:1,unit_price:1000}]),'NONE'),{insurer:1000,client:0})})
test('VAT należny nie zwiększa zysku',()=>{const m=M.claimMoney({claim:{injured_vat:'FULL'},estimates:[{id:1,source:'WORKSHOP',revision:1,vat_rate:23}],items:[{estimate_id:1,category:'CZESC',qty:1,unit_price:1000,unit_cost:800}]});assert.equal(m.claimed,1230);assert.equal(m.profit,200);assert.equal(m.margin,20)})
test('kwoty po polsku',()=>{assert.equal(M.parseAmount('1 234,56 zł'),1234.56);assert.equal(M.parseAmount('1.234,56'),1234.56);assert.equal(M.parseAmount('1,234.56'),1234.56);assert.equal(M.parseAmount(''),null);assert.ok(Number.isNaN(M.parseAmount('12a')))})
test('stawki RBG nie są wymyślane',()=>{const s=M.normalizeSettings({rates:{BLACHARSTWO:'180'}});assert.equal(M.rateFor(s,'BLACHARSTWO'),180);assert.equal(M.rateFor(s,'LAKIERNICTWO'),null);assert.equal(M.rateFor(s,'LAKIERNICTWO',220),220);assert.equal(s.vatMode,'EXEMPT');assert.equal(s.markup,0)})
test('porównanie: numer części ma pierwszeństwo, linie nie łączą się podwójnie',()=>{
 const i=(id,name,part_no,qty,unit_price,category='CZESC')=>({id,name,part_no,qty,unit_price,category}),r=M.compareEstimates([i(1,'Zderzak przedni','5K0 807 221',1,1200),i(2,'Reflektor lewy','X1234567',1,900),i(3,'Lakierowanie zderzaka','',5,200,'LAKIERNICTWO')],[i(9,'Pokrywa','5K0807221',1,1000),i(8,'Lakierowanie zderzak','',4,120,'LAKIERNICTWO'),i(7,'Potrącenie','',1,50)])
 assert.deepEqual(r.rows.map(x=>[x.kind,x.match,x.diff]),[['BOTH','EXACT',200],['ONLY_BASE',null,900],['BOTH','SIMILAR',520],['ONLY_OTHER',null,-50]]);assert.equal(r.diff,1570)
})
test('różnice liczone w kwotach należnych: warsztat bez VAT kontra kosztorys netto ubezpieczyciela',()=>{
 const items=[{id:1,estimate_id:1,category:'CZESC',name:'Zderzak',part_no:'5K0807221',qty:1,unit_price:1230},{id:2,estimate_id:2,category:'CZESC',name:'Zderzak',part_no:'5K0807221',qty:1,unit_price:1000}],ws={id:1,vat_rate:0},tu={id:2,vat_rate:23},diff=vat=>M.compareEstimates(M.payableItems(items,ws,vat),M.payableItems(items,tu,vat)).diff
 assert.equal(diff('FULL'),0);assert.equal(diff('HALF'),115);assert.equal(diff('NONE'),230)
})
test('asystent: każde ustalenie ma regułę, a podpowiedzi nie udają faktów',()=>{
 const detail={claim:{id:1,kind:'OC',status:'AKCEPTACJA',vin:'WVWZZZ1KZBW000001',finding_decisions:{'omit-2':{status:'CONFIRMED'}}},damages:[{id:1,zone:'SZYBA_P',confirmed:1},{id:2,zone:'DACH',confirmed:0}],files:[{id:3,name:'k.pdf',ocr_vin:'WVWZZZ1KZBW999999',stage:'DOKUMENT'}],estimates:[{id:1,source:'WORKSHOP',revision:1,vat_rate:0},{id:2,source:'INSURER',revision:1,vat_rate:23,declared_net:5000}],items:[{id:1,estimate_id:1,category:'BLACHARSTWO',name:'Montaż',qty:5,unit_price:200},{id:2,estimate_id:1,category:'CZESC',name:'Szyba',qty:1,unit_price:900},{id:4,estimate_id:2,category:'BLACHARSTWO',name:'Montaż',qty:5,unit_price:110}]}
 const f=A.analyzeClaim(detail,{today:'2026-12-22'}),ids=f.map(x=>x.id);for(const id of ['missing','rate','omit-2','diff-1','hint-adas','unconfirmed','no-photo','vin-3','sum-2'])assert.ok(ids.includes(id),id);assert.ok(f.every(x=>x.kind&&x.title));assert.match(f.find(x=>x.id==='hint-adas').detail,/dokumentacji producenta/);assert.match(A.justification(f),/^1\. Brak u ubezpieczyciela: Szyba/);assert.doesNotMatch(JSON.stringify(f),/wyrok|uchwał/i)
 const inner=A.analyzeClaim({...detail,claim:{...detail.claim,finding_decisions:{'hint-adas':{status:'CONFIRMED'}}}});assert.equal(A.justification(inner),'','podpowiedzi wewnętrzne nie trafiają do pism')
})
test('szkic AI: wymyślone przepisy, kwoty i numery są oznaczone',()=>{const flags=A.unverifiedClaims('Zgodnie z art. 363 § 1 k.c. oraz wyrokiem SN żądamy 1 200,00 zł i 999 zł za część 5K0807221X.','Kwota: 1200,00 zł');assert.deepEqual([...new Set(flags.map(f=>f.type))].sort(),['KWOTA','NUMER','PODSTAWA PRAWNA']);assert.deepEqual(flags.filter(f=>f.type==='KWOTA').map(f=>f.value),['999 zł'])})
test('odczyt dokumentu ze źródłem każdej wartości',()=>{
 const r=X.extractDocument('TUiR WARTA S.A.\nNumer szkody: PL2026112400123\nVIN: WVWZZZ1KZBW0OOOO1\nData zdarzenia: 24.11.2026\n1 5K0807221 Zderzak przedni 1 1 234,56 1 234,56\n2 5K0941005 Reflektor lewy 2 500,00 1 000,00\nRobocizna blacharska 12,5 rbg 130,00 1 625,00\nRazem netto 3 859,56 zł',{insurers:[{id:7,name:'Warta'}]})
 assert.equal(r.fields.claim_no.value,'PL2026112400123');assert.equal(r.fields.vin.value,'WVWZZZ1KZBW000001');assert.equal(r.fields.vin.check,true);assert.equal(r.fields.event_date.value,'2026-11-24');assert.equal(r.fields.insurer.id,7);assert.deepEqual(r.items.map(i=>[i.category,i.qty,i.unit_price]),[['CZESC',1,1234.56],['CZESC',2,500],['BLACHARSTWO',12.5,130]]);assert.equal(r.warnings.length,0);assert.ok(r.items.every(i=>i.source));assert.deepEqual(X.extractDocument('').items,[])
})
test('szablony: puste pola widoczne, brak przepisów w treści',()=>{for(const [type,def] of Object.entries(D.DOCUMENTS)){const f=D.fillTemplate(def.body,D.documentContext({claim:{kind:'OC',injured_vat:'FULL'},estimates:[],items:[],payments:[],invoices:[]},M.normalizeSettings({})));assert.ok(!f.body.includes('{{'),type);assert.ok(!f.missing.some(m=>/_/.test(m)),`${type}: ${f.missing}`);assert.doesNotMatch(def.body,/art\.\s*\d|§/,type)}assert.equal(Object.values(D.DOCUMENTS).length,14)})
test('CSV: przecinek dziesiętny i ochrona przed formułą',()=>{const s=M.csv(['a','b'],[[1234.5,'=HYPERLINK("x")']]);assert.ok(s.startsWith('\ufeff'));assert.ok(s.includes('1234,5;"\'=HYPERLINK(""x"")"'))})
test('plik rozpoznawany po zawartości',()=>{assert.equal(M.sniffFile(Uint8Array.from([255,216,255,0])),'image/jpeg');assert.equal(M.sniffFile(new TextEncoder().encode('%PDF-1.7 aaaa')),'application/pdf');assert.equal(M.sniffFile(new TextEncoder().encode('<script>alert(1)')),null)})

test('typ nadwozia: zapis ma pierwszeństwo, inaczej podpowiedź z nazwy pojazdu',()=>{
 const t=vehicle_label=>M.bodyType({vehicle_label});assert.deepEqual(['Volkswagen Touran 2011','Audi A4 Avant','Skoda Octavia Kombi','Volkswagen Tiguan','Volkswagen Golf 2012','Mercedes Sprinter','BMW 320d F30','Coś nieznanego',''].map(t),['VAN','KOMBI','KOMBI','SUV','HATCHBACK','BUS','SEDAN','SEDAN','SEDAN'])
 assert.equal(M.bodyType({vehicle_label:'Volkswagen Touran',body_type:'SUV'}),'SUV')
})

test('model 3D: każde nadwozie ma słupki i wszystkie elementy zewnętrzne, a nazwy istnieją w słowniku',async()=>{
 const {buildBody,BODY_KEYS,hasRearQuarterGlass}=await import('../src/claims/car-body.mjs');assert.deepEqual([...BODY_KEYS].sort(),Object.keys(M.BODY_TYPES).sort())
 const separate=/^(KOLO|NADKOLE|LUSTERKO)/ // osobne bryły w car-scene.mjs
 for(const type of BODY_KEYS){const {parts}=buildBody(type),zones=new Set(parts.map(p=>p.zone).filter(Boolean));for(const z of zones)assert.ok(M.ZONES[z],z)
  for(const [z,info] of Object.entries(M.ZONES))if(!info.hidden&&!separate.test(z)&&(hasRearQuarterGlass(type)||!/^(SLUPEK_D|SZYBA_BT)/.test(z)))assert.ok(zones.has(z),`${type}: ${z}`)
  assert.ok(parts.every(p=>p.index.length&&p.position.every(Number.isFinite)),type)
  for(const p of parts.filter(p=>/^(DRZWI|SLUPEK)/.test(p.zone||'')))assert.equal(Math.sign(p.position[2]),/L$/.test(p.zone)?1:-1,p.zone)}
})

test('uszkodzony słupek przypomina o pomiarze nadwozia',()=>{
 const base={claim:{id:1,kind:'OC',status:'KOSZTORYS',finding_decisions:{}},files:[],payments:[],invoices:[],messages:[],documents:[],estimates:[{id:1,source:'WORKSHOP',revision:1,vat_rate:0}],items:[{id:1,estimate_id:1,category:'BLACHARSTWO',name:'Naprawa',qty:1,unit_price:100}]}
 const has=confirmed=>A.analyzeClaim({...base,damages:[{id:1,zone:'SLUPEK_BL',confirmed}]},{}).some(f=>f.id==='hint-structure');assert.equal(has(1),true);assert.equal(has(0),false)
})


test('rentowność: faktura pełnego zakresu bez kosztorysu, VAT nie zwiększa zysku',()=>{
 for(const injured_vat of ['FULL','HALF','NONE']){
  const m=M.claimMoney({claim:{injured_vat},invoices:[{payer:'INSURER',net:1000,vat:230,gross:1230,vat_rate:23}],order:{total:1230,cost:800},vatMode:'ACTIVE'})
  assert.equal(m.netRevenue,1000);assert.equal(m.netRevenueSource,'INVOICES');assert.equal(m.profit,200);assert.equal(m.margin,20)
 }
})
test('rentowność: faktury częściowe lub niepełne dane VAT nie uzasadniają szacowania netto',()=>{
 const invoices=[{payer:'INSURER',net:1000,vat:230,gross:1230,vat_rate:23}],claim={injured_vat:'FULL'}
 const m=M.claimMoney({claim,invoices,order:{total:2000,cost:800},vatMode:'ACTIVE'})
 assert.equal(m.revenue,2000);assert.equal(m.netRevenue,null);assert.equal(m.profit,null)
 assert.equal(M.claimMoney({claim,invoices,order:{total:2000,cost:800},vatMode:'EXEMPT'}).profit,null,'VAT w zarejestrowanej fakturze wyklucza założenie o pełnym zwolnieniu')
 const free=M.claimMoney({claim,order:{total:2000,cost:800},vatMode:'EXEMPT'})
 assert.equal(free.netRevenue,2000);assert.equal(free.profit,1200)
 const mixed=M.claimMoney({claim,invoices:[...invoices,{payer:'CLIENT',net:500,vat:0,gross:500,vat_rate:0}],order:{total:1730,cost:800},vatMode:'ACTIVE'})
 assert.equal(mixed.netRevenue,1500);assert.equal(mixed.profit,700)
})

test('data z bazy (UTC) to dzień w warsztacie, a sama data się nie przesuwa',async()=>{
 const {claimDay}=await import('../src/claims/claim-day.mjs'),{parseDbTime}=await import('../src/db-time.mjs'),before=process.env.TZ
 try{process.env.TZ='Europe/Warsaw';assert.equal(claimDay('2026-12-24T23:29:00.000Z',parseDbTime),'25.12.2026');assert.equal(claimDay('2026-12-24 23:29:00',parseDbTime),'25.12.2026');assert.equal(claimDay('2026-12-24',parseDbTime),'24.12.2026');assert.equal(claimDay('',parseDbTime),'')}finally{if(before===undefined)delete process.env.TZ;else process.env.TZ=before}
})

test('cena bez kosztu zakupu jest oznaczona, bo zawyża zysk; robocizna nie',()=>{
 const est=[{id:1,source:'WORKSHOP',revision:1,vat_rate:0}],item=(category,unit_price,unit_cost)=>({estimate_id:1,category,name:'x',qty:1,unit_price,unit_cost}),of=x=>M.claimMoney({claim:{injured_vat:'FULL'},estimates:est,...x})
 assert.equal(of({items:[item('CZESC',3000,0),item('MATERIAL',50,null),item('CZESC',0,0),item('BLACHARSTWO',900,0),item('CZESC',500,400)]}).missingCost,2)
 assert.equal(of({items:[item('BLACHARSTWO',900,0),item('CZESC',500,400)]}).missingCost,0)
 // Gdy jest zlecenie, koszt pochodzi z niego, więc liczą się jego pozycje, a nie kosztorys.
 assert.equal(of({items:[item('CZESC',3000,0)],order:{total:3000,cost:2000},orderItems:[{kind:'CZESC',qty:1,unit_price:3000,unit_cost:2000},{kind:'ROBOCIZNA',qty:1,unit_price:200,unit_cost:0}]}).missingCost,0)
 assert.equal(of({order:{total:3000,cost:0},orderItems:[{kind:'CZESC',qty:1,unit_price:3000,unit_cost:0}]}).missingCost,1)
})
