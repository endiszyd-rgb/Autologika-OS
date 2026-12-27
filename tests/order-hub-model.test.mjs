import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {settlementNote,ORDER_FLOW,ORDER_MILESTONES,PL_FORMS,balanceSummary,countLabel,financeBadge,documentationLabel,pluralForm,docCategory,documentationStats,isImageFile,itemCategory,newestFirst,orderFinance,orderProgress,orderSections,partStats,percentShares,vehicleSpecs,vehicleTitle} from '../src/order-hub-model.mjs'

test('progress maps every workflow status to a milestone and marks earlier ones done',()=>{
  for(const status of ORDER_FLOW)assert.ok(ORDER_MILESTONES.some(step=>step.statuses.includes(status)),`status ${status} bez etapu`)
  const repair=orderProgress('NAPRAWA','CZESCI')
  assert.deepEqual(repair.steps.map(step=>step.state),['done','done','done','current','todo','todo','todo'])
  assert.equal(repair.waiting,true)
  assert.equal(repair.waitLabel,'Czeka na części')
  assert.equal(orderProgress('AKCEPTACJA').steps[2].state,'current','akceptacja należy do etapu wyceny')
  const released=orderProgress('WYDANE')
  assert.equal(released.percent,100)
  assert.ok(released.steps.every(step=>step.state==='done'))
  assert.equal(orderProgress('PRZYJETE').percent,0)
  assert.equal(orderProgress('nieznany').steps[0].state,'current','nieznany status nie wysypuje widoku')
  assert.equal(orderProgress('DIAGNOZA','BRAK').waiting,false)
})

test('finance falls back to splitting items by kind for rows without order components',()=>{
  const finance=orderFinance({
    order:{total:1000},
    items:[{kind:'ROBOCIZNA',qty:2,unit_price:150},{kind:'CZESC',qty:1,unit_price:420.5},{kind:'MATERIAL',qty:2,unit_price:10},{kind:'USLUGA_ZEW',qty:1,unit_price:99.5}],
    payments:[{amount:300},{amount:'200.25'}]
  })
  assert.equal(finance.total,1000)
  assert.equal(finance.paid,500.25)
  assert.equal(finance.balance,499.75)
  assert.equal(finance.settled,false)
  assert.equal(finance.paidPercent,50)
  assert.deepEqual(finance.split,{labor:300,parts:440.5,other:99.5})
  assert.equal(finance.itemized,840)
  assert.equal(finance.exact,false)
  assert.equal(finance.adjustments,160,'różnica względem pozycji jest jawna, a nie ukryta')
  assert.equal(finance.shares.labor+finance.shares.parts+finance.shares.other,100)
})

test('finance on a desktop-shaped row: labor items live in other_sale and are shown as labor',()=>{
  // syncOrderItemTotals: parts_sale = CZESC, other_sale = wszystko poza CZESC; labor_hours zostaje 0.
  const items=[{kind:'ROBOCIZNA',qty:2,unit_price:250},{kind:'CZESC',qty:1,unit_price:400},{kind:'USLUGA_ZEW',qty:1,unit_price:120}]
  const order={labor_hours:0,labor_rate:220,parts_sale:400,other_sale:620,diagnosis_fee:150,discount:20,final_price:null,total:400+620+150-20}
  const finance=orderFinance({order,items})
  assert.equal(finance.exact,true)
  assert.deepEqual(finance.split,{labor:500,parts:400,other:120},'robocizna z pozycji nie ląduje w „innych”')
  assert.equal(finance.diagnosis,150)
  assert.equal(finance.discount,20)
  assert.equal(finance.calculated,finance.total,'odtwarza ORDER_BASE_SQL')
  assert.equal(finance.adjustments,0)
  const manual=orderFinance({order:{...order,final_price:1000,total:1000},items})
  assert.equal(manual.finalPriceSet,true)
  assert.equal(manual.adjustments,1000-1150)
})

test('finance keeps legacy order-level labor and honours the PWA legacy_labor rule',()=>{
  const legacy=orderFinance({order:{labor_hours:1.5,labor_rate:200,parts_sale:0,other_sale:0,diagnosis_fee:0,discount:0,total:300}})
  assert.equal(legacy.split.labor,300)
  assert.equal(legacy.adjustments,0)
  // PWA (pwa-data.mjs orderMoney): legacy_labor = 0, gdy istnieją pozycje robocizny.
  const pwa=orderFinance({order:{labor_hours:3,labor_rate:200,legacy_labor:0,parts_sale:0,other_sale:250,diagnosis_fee:0,discount:0,total:250},items:[{kind:'ROBOCIZNA',qty:1,unit_price:250}]})
  assert.equal(pwa.split.labor,250)
  assert.equal(pwa.adjustments,0,'brak fantomowej korekty w PWA')
})

test('free orders are settled and shares always sum to 100',()=>{
  const free=orderFinance({order:{total:0,final_price:0,labor_hours:0,parts_sale:0,other_sale:0,diagnosis_fee:0,discount:0}})
  assert.equal(free.settled,true)
  assert.equal(free.paidPercent,100)
  assert.deepEqual(percentShares([50.5,49.5,0]),{labor:51,parts:49,other:0})
  assert.deepEqual(percentShares([1,1,1]),{labor:34,parts:33,other:33})
  assert.deepEqual(percentShares([0,0,0]),{labor:0,parts:0,other:0})
  for(const values of [[10,20,30],[333,333,334],[0.01,99.99,0]]){const shares=percentShares(values);assert.equal(shares.labor+shares.parts+shares.other,100)}
})

test('one item classifier and newest-first documentation helpers',()=>{
  assert.deepEqual(['ROBOCIZNA','CZESC','MATERIAL','USLUGA_ZEW','',undefined].map(kind=>itemCategory({kind})),['labor','parts','parts','other','other','other'])
  assert.equal(docCategory({category:'naprawa'}),'NAPRAWA')
  assert.equal(docCategory({category:'NIEZNANA'}),'PRZYJECIE')
  assert.deepEqual(newestFirst([{id:1,created_at:'2026-11-01 10:00:00'},{id:2,created_at:'2026-11-03 09:00:00'},{id:3}]).map(file=>file.id),[2,1,3])
})

test('finance handles settled, overpaid, empty and manual final-price orders',()=>{
  const settled=orderFinance({order:{total:500},payments:[{amount:500}]})
  assert.equal(orderFinance({order:{total:500}}).settled,false)
  assert.equal(settled.settled,true)
  assert.equal(settled.balance,0)
  const overpaid=orderFinance({order:{total:100},payments:[{amount:130}]})
  assert.equal(overpaid.overpaid,30)
  assert.equal(overpaid.balance,0)
  assert.equal(overpaid.paidPercent,100)
  const empty=orderFinance()
  assert.deepEqual([empty.total,empty.paid,empty.balance,empty.settled,empty.itemized],[0,0,0,true,0],'brak należności = rozliczone, jak w nagłówku zlecenia')
  assert.deepEqual(empty.shares,{labor:0,parts:0,other:0})
  assert.equal(orderFinance({order:{total:900,final_price:900}}).finalPriceSet,true)
  assert.equal(orderFinance({order:{total:900,final_price:null}}).finalPriceSet,false)
})

test('part stats separate pending orders, mounted parts and closed rows',()=>{
  assert.deepEqual(partStats([{status:'DO_ZAMOWIENIA'},{status:'ZAMOWIONE'},{status:'W_DRODZE'},{status:'ODEBRANE'},{status:'ZAMONTOWANE'},{status:'ANULOWANE'},{status:'ZWROT_ZAKONCZONY'}]),{total:7,open:4,pending:3,mounted:1})
})

test('documentation stats count photos per stage and list missing stages',()=>{
  assert.equal(isImageFile({mime:'image/jpeg',name:'x'}),true)
  assert.equal(isImageFile({name:'IMG_2041.HEIC'}),true)
  assert.equal(isImageFile({name:'faktura.pdf',mime:'application/pdf'}),false)
  const stats=documentationStats([{name:'a.jpg',category:'PRZYJECIE',storage_path:'x'},{name:'b.png',category:'NAPRAWA'},{name:'c.pdf',category:'NAPRAWA'},{name:'d.jpg'}])
  assert.equal(stats.total,4)
  assert.equal(stats.photos,3)
  assert.equal(stats.documents,1)
  assert.equal(stats.cloud,1)
  assert.deepEqual(stats.byCategory.PRZYJECIE,{photos:2,files:0},'brak kategorii = przyjęcie, jak w zakładce Dokumentacja')
  assert.deepEqual(stats.byCategory.NAPRAWA,{photos:1,files:1})
  assert.deepEqual(stats.missing,['DIAGNOZA','WYDANIE'])
})

test('vehicle card data stays readable with partial records',()=>{
  assert.equal(vehicleTitle({make:'Škoda',model:'Octavia'}),'Škoda Octavia')
  assert.equal(vehicleTitle({}),'Pojazd bez opisu')
  assert.deepEqual(vehicleSpecs({generation:'III',year:2016,engine:'2.0 TDI',power_hp:150,engine_code:'CRMB',mileage:201500}).map(([label])=>label),['Generacja','Rocznik','Silnik','Kod silnika','Przebieg'])
  assert.equal(vehicleSpecs({engine:'1.6',power_hp:0}).find(([label])=>label==='Silnik')[1],'1.6')
  assert.deepEqual(vehicleSpecs({mileage:0}),[])
})

test('section tiles route to existing Order Center tabs',()=>{
  const sections=orderSections({repairs:[{id:1}],items:[{kind:'ROBOCIZNA'}],parts:[{status:'ZAMOWIONE'}],files:[],finance:orderFinance({order:{total:200},payments:[{amount:200}]}),procedures:{remaining:2}})
  assert.deepEqual(sections.map(section=>[section.key,section.tab]),[['works','works'],['parts','parts'],['costs','settlement'],['docs','docs']])
  assert.equal(sections[0].tone,'warning','niedokończona procedura jest sygnalizowana')
  assert.equal(sections[1].value,1)
  assert.equal(sections[2].tone,'success')
  assert.equal(sections[3].tone,'warning','brak zdjęć z przyjęcia jest sygnalizowany')
})

test('Order Center keeps smoke-test hooks and wires the new presentational blocks',async()=>{
  const main=await readFile(new URL('../src/main.jsx',import.meta.url),'utf8')
  const center=main.slice(main.indexOf('function OrderCenter('),main.indexOf('function RepairWorkspaceIntro('))
  assert.match(center,/<div className="centerHero orderHero">/)
  assert.match(center,/<h2><span className="orderHeroVehicle">\{o\.make\} \{o\.model\}<\/span> <PlateBadge plate=\{o\.plate\}\/><\/h2>/,'nagłówek nadal zawiera numer rejestracyjny')
  assert.match(center,/<div className="orderTitleRow">/)
  assert.match(center,/<OrderProgress status=\{o\.status\}/)
  assert.match(center,/<OrderSectionTiles sections=\{sections\} activeTab=\{tab\} setTab=\{setTab\}\/>/)
  assert.match(center,/<OrderPhotoDocs files=\{files\} addFiles=\{addOrderFiles\}/,'zdjęcia dodawane istniejącą ścieżką (PC i PWA)')
  assert.match(center,/exportPdf=\{kind=>api\.orders\.exportPdf\(o\.id,kind\)\}/)
  assert.doesNotMatch(center, /title="Szybkie akcje"/, 'uproszczony przegląd nie zawiera zbędnych szybkich akcji')
  assert.match(center, /orderOverviewComplaint/, 'zgłoszenie klienta ma wydzieloną sekcję')
  assert.match(center, /title="Wymaga uwagi"/, 'blokady zastąpiono listą działań')
})

test('quick intake renders a single vehicle card instead of the duplicated preview',async()=>{
  const intake=await readFile(new URL('../src/quick-intake-screen.jsx',import.meta.url),'utf8')
  assert.equal((intake.match(/IntakeVehicleCard vehicle=/g)||[]).length,1)
  assert.doesNotMatch(intake,/intakeVehiclePhotoPreview/)
})

test('Polish plural forms for order counters (1 / 2-4 / 5+, 12-14, 22-24)',()=>{
  const forms=PL_FORMS.photo
  assert.deepEqual([0,1,2,4,5,11,12,14,21,22,24,25,101,102,112].map(n=>pluralForm(n,forms)),
    ['zdjęć','zdjęcie','zdjęcia','zdjęcia','zdjęć','zdjęć','zdjęć','zdjęć','zdjęć','zdjęcia','zdjęcia','zdjęć','zdjęć','zdjęcia','zdjęć'])
  assert.equal(countLabel(1,PL_FORMS.file),'1 plik')
  assert.equal(countLabel(3,PL_FORMS.laborItem),'3 pozycje robocizny')
  assert.equal(countLabel(undefined,PL_FORMS.repair),'0 napraw')
  assert.equal(documentationLabel({photos:1,documents:2,cloud:1},{cloud:true}),'1 zdjęcie · 2 dokumenty · 1 w chmurze')
  assert.equal(documentationLabel({photos:5,documents:1}),'5 zdjęć · 1 dokument')
})

test('order sections use correct plural forms and skip empty labor count',()=>{
  const sections=orderSections({
    repairs:[{id:1}],items:[{kind:'ROBOCIZNA'},{kind:'ROBOCIZNA'}],
    parts:[{status:'ZAMONTOWANE'},{status:'ZAMOWIONE'}],files:[{name:'a.jpg',category:'PRZYJECIE'},{name:'b.pdf'}],finance:orderFinance({order:{total:100},payments:[]})
  })
  assert.equal(sections[0].detail,'1 naprawa · 2 pozycje robocizny')
  assert.equal(sections[1].detail,'1 w zamówieniu · 1 zamontowana')
  assert.equal(sections[3].detail,'1 zdjęcie · 1 dokument')
  assert.equal(orderSections({repairs:[{id:1},{id:2}],items:[]})[0].detail,'2 naprawy')
})

test('balance summary shows overpayment instead of hiding it as zero due',()=>{
  const over=balanceSummary(orderFinance({order:{total:100},payments:[{amount:150}]}))
  assert.deepEqual(over,{label:'Nadpłata',amount:50,due:false,overpaid:true})
  const due=balanceSummary(orderFinance({order:{total:100},payments:[{amount:40}]}))
  assert.deepEqual(due,{label:'Do zapłaty',amount:60,due:true,overpaid:false})
  assert.deepEqual(balanceSummary(orderFinance({order:{total:100},payments:[{amount:100}]})),{label:'Do zapłaty',amount:0,due:false,overpaid:false})
  const costs=orderSections({finance:orderFinance({order:{total:100},payments:[{amount:150}]})})[2]
  assert.equal(costs.detail,'Nadpłata – sprawdź rozliczenie')
  assert.equal(costs.tone,'warning')
  assert.equal(orderSections({finance:orderFinance({order:{total:100},payments:[{amount:100}]})})[2].detail,'Rozliczone')
})

test('order preview and photo card use balanceSummary and plural helpers',async()=>{
  const hub=await readFile(new URL('../src/order-hub.jsx',import.meta.url),'utf8')
  assert.doesNotMatch(hub,/zdjęć · |plików`|<span>Do zapłaty<\/span>/)
  assert.equal((hub.match(/balanceSummary\(finance\)/g)||[]).length,2)
})

test('finance badge puts overpayment before settled (BUG-07)',()=>{
  const fin=(total,amounts)=>orderFinance({order:{total},payments:amounts.map(amount=>({amount}))})
  const over=fin(100,[150])
  assert.equal(over.settled,true,'settled pozostaje true przy nadpłacie')
  assert.deepEqual(financeBadge(over),{label:'Nadpłata',tone:'warning'})
  assert.deepEqual(financeBadge(fin(100,[100])),{label:'Rozliczone',tone:'success'})
  assert.deepEqual(financeBadge(fin(100,[40])),{label:'Wpłacono 40%',tone:'info'})
  assert.deepEqual(financeBadge(fin(100,[])),{label:'Brak wpłat',tone:'warning'})
  assert.deepEqual(financeBadge(fin(0,[])),{label:'Brak należności',tone:'success'})
  assert.deepEqual(financeBadge(fin(100,[100.005])),{label:'Rozliczone',tone:'success'},'grosz zaokrąglenia to nie nadpłata')
  assert.deepEqual(financeBadge(fin(0,[20])),{label:'Nadpłata',tone:'warning'})
})

test('OrderFinanceSummary badge comes from financeBadge',async()=>{
  const hub=await readFile(new URL('../src/order-hub.jsx',import.meta.url),'utf8')
  assert.match(hub,/financeBadge\(finance\)/)
  assert.doesNotMatch(hub,/settled\?\(total>0\?'Rozliczone'/)
})

test('split payments preserve the same overpayment warning across finance surfaces',()=>{
  const finance=orderFinance({order:{total:100},payments:[{amount:'75.25'},{amount:'74.75'}]})
  assert.equal(finance.paid,150)
  assert.deepEqual(balanceSummary(finance),{label:'Nadpłata',amount:50,due:false,overpaid:true})
  assert.deepEqual(financeBadge(finance),{label:'Nadpłata',tone:'warning'})
  const costs=orderSections({finance})[2]
  assert.equal(costs.tone,'warning')
  assert.equal(costs.detail,'Nadpłata – sprawdź rozliczenie')
})

test('finance surfaces agree at the one-cent tolerance boundary',()=>{
  for(const [amount,warning] of [[100.01,false],[100.02,true]]){
    const finance=orderFinance({order:{total:100},payments:[{amount:String(amount)}]})
    assert.equal(finance.overpaid,Number((amount-100).toFixed(2)))
    assert.equal(balanceSummary(finance).overpaid,warning)
    assert.equal(financeBadge(finance).tone,warning?'warning':'success')
    const costs=orderSections({finance})[2]
    assert.equal(costs.tone,warning?'warning':'success')
    assert.equal(costs.detail,warning?'Nadpłata – sprawdź rozliczenie':'Rozliczone')
  }
})

test('finance surfaces agree at the one-cent outstanding balance boundary',()=>{
  for(const [amount,due] of [[99.99,false],[99.98,true]]){
    const finance=orderFinance({order:{total:100},payments:[{amount:String(amount)}]})
    assert.equal(finance.balance,Number((100-amount).toFixed(2)))
    assert.equal(finance.settled,!due)
    assert.equal(balanceSummary(finance).due,due)
    assert.equal(balanceSummary(finance).overpaid,false)
    assert.equal(financeBadge(finance).tone,due?'info':'success')
    const costs=orderSections({finance})[2]
    assert.equal(costs.tone,due?'info':'success')
    assert.equal(costs.detail,due?'Wpłacono 100%':'Rozliczone')
  }
})

test('nadpłata w nagłówku i podglądzie zlecenia nie jest pokazana jako rozliczona',()=>{
 const money=value=>`${value} zł`,note=(total,...paid)=>settlementNote(orderFinance({order:{total},payments:paid.map(amount=>({amount}))}),money)
 assert.equal(note(600,5000),'nadpłata 4400 zł');assert.equal(note(600,200),'do zapłaty 400 zł')
 assert.equal(note(600,600),'rozliczone');assert.equal(note(0),'rozliczone');assert.equal(note(0.3,0.1,0.2),'rozliczone')
})
