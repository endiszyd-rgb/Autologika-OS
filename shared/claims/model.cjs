// Szkody komunikacyjne OC/AC — wspólne reguły dla PC (SQLite) i PWA (Supabase).
// Plik nie dotyka bazy ani DOM: same słowniki, obliczenia i walidacja.
const CLAIM_STATUSES=[
 ['PRZYJETA','Przyjęta','info'],['ZGLOSZONA','Zgłoszona','info'],['OGLEDZINY','Oczekiwanie na oględziny','warning'],
 ['KOSZTORYS','Przygotowanie kosztorysu','warning'],['AKCEPTACJA','Oczekiwanie na akceptację','violet'],
 ['ZAAKCEPTOWANY_CZESCIOWO','Kosztorys zaakceptowany częściowo','warning'],['ZAAKCEPTOWANY','Kosztorys zaakceptowany','success'],
 ['NAPRAWA','Naprawa w toku','active'],['DODATKOWE_OGLEDZINY','Dodatkowe oględziny','warning'],
 ['WYPLATA','Oczekiwanie na wypłatę','violet'],['NIEDOPLATA','Niedopłata','danger'],['ODWOLANIE','Odwołanie','danger'],
 ['ROZLICZONA','Rozliczona','success'],['ZAMKNIETA','Zamknięta','neutral']
]
const STATUS_LABEL=Object.fromEntries(CLAIM_STATUSES.map(([id,label])=>[id,label]))
const STATUS_TONE=Object.fromEntries(CLAIM_STATUSES.map(([id,,tone])=>[id,tone]))
// Najczęstsze następne kroki. To podpowiedź: każdy inny status nadal można wybrać ręcznie.
const NEXT_STATUSES={
 PRZYJETA:['ZGLOSZONA'],ZGLOSZONA:['OGLEDZINY','KOSZTORYS'],OGLEDZINY:['KOSZTORYS'],KOSZTORYS:['AKCEPTACJA'],
 AKCEPTACJA:['ZAAKCEPTOWANY','ZAAKCEPTOWANY_CZESCIOWO'],ZAAKCEPTOWANY_CZESCIOWO:['NAPRAWA','ODWOLANIE'],ZAAKCEPTOWANY:['NAPRAWA'],
 NAPRAWA:['WYPLATA','DODATKOWE_OGLEDZINY'],DODATKOWE_OGLEDZINY:['NAPRAWA','AKCEPTACJA'],WYPLATA:['ROZLICZONA','NIEDOPLATA'],
 NIEDOPLATA:['ODWOLANIE','ROZLICZONA'],ODWOLANIE:['WYPLATA','ROZLICZONA'],ROZLICZONA:['ZAMKNIETA'],ZAMKNIETA:[]
}
const CLOSED=new Set(['ROZLICZONA','ZAMKNIETA'])
const SETTLEMENTS={BEZGOTOWKOWA:'Bezgotówkowa (cesja)',KOSZTORYSOWA:'Kosztorysowa (wypłata poszkodowanemu)',FAKTURA:'Na podstawie faktury (zwrot poszkodowanemu)'}
const VAT_STATUS={FULL:'Nie odlicza VAT',HALF:'Odlicza 50% VAT',NONE:'Odlicza 100% VAT'}
const VAT_DEDUCTION={FULL:0,HALF:.5,NONE:1}
const DEADLINE_BASIS={STANDARD:'Termin podstawowy — 30 dni',CLARIFICATION:'Dłuższe wyjaśnianie okoliczności',PROCEEDINGS:'Zależy od postępowania karnego lub cywilnego'}
const FILE_STAGES={PRZED:'Przed naprawą',DEMONTAZ:'Demontaż',PO:'Po naprawie',DOKUMENT:'Dokumenty'}
const LABOR_CATEGORIES={MECHANIKA:'Mechanika',BLACHARSTWO:'Blacharstwo',LAKIERNICTWO:'Lakiernictwo',DIAGNOSTYKA:'Diagnostyka',ELEKTRONIKA:'Elektronika',HV:'Hybrydy i elektryczne',ADAS:'Kalibracja ADAS',GEOMETRIA:'Geometria zawieszenia'}
const OTHER_CATEGORIES={CZESC:'Część',MATERIAL_LAKIER:'Materiał lakierniczy',MATERIAL:'Materiał eksploatacyjny',USLUGA:'Usługa zewnętrzna',HOLOWANIE:'Holowanie',PARKOWANIE:'Parkowanie'}
const CATEGORIES={...LABOR_CATEGORIES,...OTHER_CATEGORIES}
const PART_QUALITY={OE:'OE (producent pojazdu)',OEM:'OEM (producent części)',ZAMIENNIK:'Zamiennik'}
const DAMAGE_TYPES={ZARYSOWANIE:'Zarysowanie',WGNIECENIE:'Wgniecenie',PEKNIECIE:'Pęknięcie',DEFORMACJA:'Deformacja',BRAK:'Brak elementu',INNE:'Inne'}
// Strefy schematu auta. outer: element zewnętrzny lakierowany; adas: w tej okolicy bywają czujniki lub kamera.
const ZONES={
 ZDERZAK_P:{label:'Zderzak przedni',outer:true,adas:true},MASKA:{label:'Maska',outer:true},SZYBA_P:{label:'Szyba czołowa',adas:true},DACH:{label:'Dach',outer:true},
 SZYBA_T:{label:'Szyba tylna'},KLAPA:{label:'Klapa bagażnika',outer:true,adas:true},ZDERZAK_T:{label:'Zderzak tylny',outer:true,adas:true},
 REFLEKTOR_L:{label:'Reflektor lewy'},REFLEKTOR_R:{label:'Reflektor prawy'},LAMPA_L:{label:'Lampa tylna lewa'},LAMPA_R:{label:'Lampa tylna prawa'},
 BLOTNIK_PL:{label:'Błotnik przedni lewy',outer:true},DRZWI_PL:{label:'Drzwi przednie lewe',outer:true},DRZWI_TL:{label:'Drzwi tylne lewe',outer:true},BLOTNIK_TL:{label:'Błotnik tylny lewy',outer:true},PROG_L:{label:'Próg lewy',outer:true},LUSTERKO_L:{label:'Lusterko lewe',outer:true,adas:true},
 BLOTNIK_PR:{label:'Błotnik przedni prawy',outer:true},DRZWI_PR:{label:'Drzwi przednie prawe',outer:true},DRZWI_TR:{label:'Drzwi tylne prawe',outer:true},BLOTNIK_TR:{label:'Błotnik tylny prawy',outer:true},PROG_R:{label:'Próg prawy',outer:true},LUSTERKO_R:{label:'Lusterko prawe',outer:true,adas:true},
 KOLO_PL:{label:'Koło przednie lewe',wheel:true},KOLO_PR:{label:'Koło przednie prawe',wheel:true},KOLO_TL:{label:'Koło tylne lewe',wheel:true},KOLO_TR:{label:'Koło tylne prawe',wheel:true},
 PODWOZIE:{label:'Podwozie i zawieszenie',wheel:true},WNETRZE:{label:'Wnętrze i poduszki'},MECHANIKA:{label:'Mechanika i osprzęt'}
}
// Elementy z obu stron: szyby boczne, słupki, rama dachu, nadkola i podłużnice.
// structure: element konstrukcyjny nadwozia; hidden: widoczny dopiero po zdjęciu poszycia.
for(const [s,side] of [['L','lew'],['R','praw']]){
 for(const p of ['A','B','C','D'])ZONES[`SLUPEK_${p}${s}`]={label:`Słupek ${p} ${side}y`,outer:true,structure:true}
 Object.assign(ZONES,{[`BELKA_${s}`]:{label:`Rama dachu ${side}a`,outer:true,structure:true},[`SZYBA_DP${s}`]:{label:`Szyba drzwi przednich ${side}a`},[`SZYBA_DT${s}`]:{label:`Szyba drzwi tylnych ${side}a`},[`SZYBA_BT${s}`]:{label:`Szyba boczna tylna ${side}a`},
  [`NADKOLE_P${s}`]:{label:`Nadkole przednie ${side}e`},[`NADKOLE_T${s}`]:{label:`Nadkole tylne ${side}e`},[`HALOGEN_${s}`]:{label:`Halogen ${side}y`},[`PODLUZNICA_P${s}`]:{label:`Podłużnica przednia ${side}a`,structure:true,hidden:true},[`PODLUZNICA_T${s}`]:{label:`Podłużnica tylna ${side}a`,structure:true,hidden:true}})
 ZONES[`PROG_${s}`].structure=true
}
Object.assign(ZONES,{GRILL:{label:'Osłona chłodnicy (grill)',adas:true},WZMOCNIENIE_P:{label:'Belka zderzaka przedniego',hidden:true},WZMOCNIENIE_T:{label:'Belka zderzaka tylnego',hidden:true},PAS_P:{label:'Pas przedni i chłodnice',hidden:true},PAS_T:{label:'Pas tylny',structure:true,hidden:true},PODLOGA_T:{label:'Podłoga bagażnika',structure:true,hidden:true}})
for(const z of ['PODWOZIE','WNETRZE','MECHANIKA'])ZONES[z].hidden=true
const BODY_TYPES={SEDAN:'Sedan',HATCHBACK:'Hatchback',KOMBI:'Kombi',SUV:'SUV',VAN:'Minivan',BUS:'Bus'}
// Podpowiedź z nazwy pojazdu. Wybór użytkownika zapisany w szkodzie ma pierwszeństwo.
const BODY_HINTS=[
 ['BUS',/\b(transporter|multivan|caravelle|crafter|sprinter|vito|viano|transit|tourneo|ducato|boxer|jumper|jumpy|master|trafic|movano|vivaro|expert|talento|scudo|daily)\b/],
 ['VAN',/\b(touran|sharan|caddy|zafira|meriva|scenic|espace|galaxy|s-?max|c-?max|b-?max|alhambra|altea|verso|picasso|berlingo|partner|rifter|kangoo|doblo|combo|carens|carnival|5008|roomster|mpv|active tourer|gran tourer)\b/],
 ['SUV',/\b(tiguan|touareg|t-?roc|t-?cross|kodiaq|karoq|kamiq|yeti|ateca|arona|q[2-8]|x[1-7]|gl[abces]|kuga|puma|ecosport|qashqai|juke|x-?trail|rav ?4|c-?hr|cr-?v|hr-?v|cx-?\d+|tucson|santa fe|kona|sportage|sorento|stonic|duster|captur|kadjar|koleos|mokka|crossland|grandland|antara|2008|3008|xc\d+|outlander|asx|forester|vitara|jimny|compass|renegade|cherokee|macan|cayenne|discovery|evoque|suv)\b/],
 ['KOMBI',/\b(kombi|combi|variant|avant|touring|estate|allroad|alltrack|sportswagon|sports tourer|grandtour|sw|wagon|v[4579]0)\b/],
 ['SEDAN',/\b(sedan|limousine|limuzyna|saloon|jetta|passat|vento|a[4568]|superb|toledo|mondeo|insignia|vectra|laguna|talisman|508|407|avensis|accord|mazda ?6|[357]\d\d[a-z]*|[cse]-?klasa|s60|s80|s90)\b/],
 ['HATCHBACK',/\b(golf|polo|up|lupo|fabia|octavia|citigo|scala|rapid|ibiza|leon|a[123]|focus|fiesta|ka|astra|corsa|clio|megane|twingo|20[678]|30[678]|c[1345]|yaris|auris|corolla|civic|jazz|mazda ?[23]|i[123]0|ceed|rio|picanto|punto|bravo|tipo|panda|500|micra|note|leaf|swift|sandero|mini|v40)\b/]
]
function bodyType(claim={}){
 if(Object.hasOwn(BODY_TYPES,claim.body_type||''))return claim.body_type
 const name=text(claim.vehicle_label).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');return BODY_HINTS.find(([,rule])=>rule.test(name))?.[0]||'SEDAN'
}
// Same nazwy. Danych kontaktowych i adresów portali nie zgadujemy: uzupełnia je warsztat.
const SEED_INSURERS=[['pzu','PZU'],['warta','Warta'],['allianz','Allianz'],['ergo-hestia','ERGO Hestia'],['uniqa','UNIQA'],['generali','Generali'],['compensa','Compensa'],['link4','LINK4'],['interrisk','InterRisk'],['wiener','Wiener (marka Compensa)'],['tuz','TUZ Ubezpieczenia'],['tuw','TUW „TUW”'],['agro','AGRO Ubezpieczenia'],['pko','PKO Ubezpieczenia'],['balcia','Balcia'],['trasti','Trasti'],['euroins','Euroins'],['ominimo','Ominimo'],['ufg','UFG — Fundusz Gwarancyjny'],['pbuk','PBUK — Biuro Ubezpieczycieli']].map(([id,name])=>({cloud_id:`insurer-${id}`,name}))
const SEED_UPDATED_AT='2000-01-01T00:00:00.000Z' // starsze od każdej ręcznej edycji, więc synchronizacja jej nie nadpisze

const round=value=>{const n=Number(value);return Number.isFinite(n)?Math.sign(n)*Math.round((Math.abs(n)+1e-9)*100)/100:0}
const text=value=>String(value??'').trim()
const sum=(rows,pick)=>round(rows.reduce((total,row)=>total+(Number(pick(row))||0),0))
const same=(a,b)=>a!=null&&b!=null&&String(a)===String(b)
// „1 234,56”, „1.234,56”, „1234.5” → liczba; puste → null; tekst → NaN
function parseAmount(value){
 if(typeof value==='number')return value
 let raw=text(value).replace(/[\s\u00a0\u202f]/g,'').replace(/zł$/i,'')
 if(!raw)return null
 if(raw.includes(',')&&raw.includes('.'))raw=raw.lastIndexOf(',')>raw.lastIndexOf('.')?raw.replace(/\./g,'').replace(',','.'):raw.replace(/,/g,'')
 else raw=raw.replace(',','.')
 return /^-?\d+(\.\d+)?$/.test(raw)?Number(raw):NaN
}
function amount(value,label,{min=0,max=100000000,required=false}={}){
 const n=parseAmount(value)
 if(n===null){if(required)throw new Error(`${label}: wpisz wartość.`);return null}
 if(!Number.isFinite(n)||n<min||n>max)throw new Error(`${label}: wpisz liczbę od ${min} do ${max.toLocaleString('pl-PL')}.`)
 return Math.round(n*10000)/10000
}
const isDay=value=>/^\d{4}-\d{2}-\d{2}$/.test(String(value||''))&&!Number.isNaN(Date.parse(`${value}T00:00:00Z`))&&new Date(`${value}T00:00:00Z`).toISOString().slice(0,10)===value
function day(value,label){const v=text(value).slice(0,10);if(!v)return null;if(!isDay(v))throw new Error(`${label}: nieprawidłowa data.`);return v}
const localDay=(date=new Date())=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`
const addDays=(value,days)=>{const d=new Date(`${value}T00:00:00Z`);d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10)}
const dayDiff=(from,to)=>Math.round((Date.parse(`${to}T00:00:00Z`)-Date.parse(`${from}T00:00:00Z`))/86400000)
function isDayOff(value){
 const d=new Date(`${value}T00:00:00Z`),y=d.getUTCFullYear(),md=value.slice(5)
 if([0,6].includes(d.getUTCDay()))return true
 if(['01-01','01-06','05-01','05-03','08-15','11-01','11-11','12-25','12-26'].includes(md)||md==='12-24'&&y>=2025)return true
 const a=y%19,b=Math.floor(y/100),c=y%100,h=(19*a+b-Math.floor(b/4)-Math.floor((b-Math.floor((b+8)/25)+1)/3)+15)%30,l=(32+2*(b%4)+2*Math.floor(c/4)-h-c%4)%7,m=Math.floor((a+11*h+22*l)/451)
 const month=Math.floor((h+l-7*m+114)/31),easter=`${y}-${String(month).padStart(2,'0')}-${String((h+l-7*m+114)%31+1).padStart(2,'0')}`
 return value===addDays(easter,1)||value===addDays(easter,60)
}
const nextWorkday=value=>{let v=value;while(isDayOff(v))v=addDays(v,1);return v} // art. 115 k.c.

// OC: art. 14 ustawy o ubezpieczeniach obowiązkowych. AC: art. 817 k.c. i ewentualnie krótszy termin z OWU.
function payoutDeadline(claim={}){
 const from=text(claim.reported_at).slice(0,10)
 if(!isDay(from))return{date:null,undisputed:null,legal:'',note:'Uzupełnij datę zgłoszenia szkody.'}
 const oc=claim.kind!=='AC',owu=!oc&&Number(claim.owu_days)>0&&Number(claim.owu_days)<30?Number(claim.owu_days):null
 const legal=oc?'art. 14 ustawy z 22.05.2003 o ubezpieczeniach obowiązkowych':'art. 817 Kodeksu cywilnego i OWU'
 const standard=addDays(from,owu||30),undisputed=nextWorkday(standard),basis=claim.deadline_basis||'STANDARD',clarified=isDay(claim.clarified_at)?claim.clarified_at:null
 const max=(a,b)=>a>b?a:b,min=(a,b)=>a<b?a:b
 if(basis==='CLARIFICATION'){
  if(oc)return{date:nextWorkday(clarified?max(standard,min(addDays(clarified,14),addDays(from,90))):addDays(from,90)),undisputed,legal,note:clarified?'14 dni od wyjaśnienia okoliczności, nie później niż 90 dni od zgłoszenia.':'Najpóźniej 90 dni od zgłoszenia. Wpisz datę wyjaśnienia okoliczności, aby policzyć 14 dni.'}
  return{date:clarified?nextWorkday(max(standard,addDays(clarified,14))):null,undisputed,legal,note:clarified?'14 dni od wyjaśnienia okoliczności.':'Wpisz datę wyjaśnienia okoliczności. Kodeks nie podaje tu limitu 90 dni.'}
 }
 if(basis==='PROCEEDINGS')return{date:clarified?nextWorkday(max(standard,addDays(clarified,14))):null,undisputed,legal,note:clarified?'14 dni od daty wyjaśnienia okoliczności.':'Brak stałej daty: ustalenie odpowiedzialności zależy od postępowania. Pilnuj części bezspornej.'}
 return{date:undisputed,undisputed,legal,note:owu?`${owu} dni według OWU.`:'30 dni od zgłoszenia.'}
}

const isLabor=item=>Object.hasOwn(LABOR_CATEGORIES,item.category)
const itemTotal=item=>round(Number(item.qty||0)*Number(item.unit_price||0))
const itemCost=item=>round(Number(item.qty||0)*Number(item.unit_cost||0))
function estimateTotals(estimate={},items=[]){
 const rate=Number(estimate.vat_rate||0)/100,labor=items.filter(isLabor),parts=items.filter(i=>i.category==='CZESC'),other=items.filter(i=>!isLabor(i)&&i.category!=='CZESC')
 const itemsNet=sum(items,itemTotal),declared=estimate.declared_net!=null&&estimate.declared_net!==''
 const net=!items.length&&declared?round(estimate.declared_net):itemsNet,vat=round(net*rate),hours=round(labor.reduce((s,i)=>s+Number(i.qty||0),0)),laborNet=sum(labor,itemTotal)
 return{net,vat,gross:round(net+vat),laborNet,partsNet:sum(parts,itemTotal),otherNet:sum(other,itemTotal),hours,avgRate:hours?round(laborNet/hours):null,cost:sum(items,itemCost),count:items.length,declaredGap:declared&&items.length?round(Number(estimate.declared_net)-itemsNet):0}
}
// Ile z kwoty kosztorysu powinien pokryć ubezpieczyciel, a ile VAT dopłaca poszkodowany, który go odlicza.
function vatSplit(totals,vatStatus='FULL'){const share=VAT_DEDUCTION[vatStatus]??0,client=round(totals.vat*share);return{insurer:round(totals.gross-client),client}}
// Warsztat zwolniony z VAT podaje ceny końcowe, a ubezpieczyciel zwykle netto. Porównujemy więc to, co
// ubezpieczyciel powinien zapłacić: cenę z VAT pomniejszonym o część, którą odlicza poszkodowany.
const payableFactor=(estimate,vatStatus='FULL')=>1+Number(estimate?.vat_rate||0)/100*(1-(VAT_DEDUCTION[vatStatus]??0))
const payableItems=(items,estimate,vatStatus)=>{const factor=payableFactor(estimate,vatStatus);return items.filter(i=>same(i.estimate_id,estimate.id)).map(i=>({...i,list_price:i.unit_price,unit_price:Number(i.unit_price||0)*factor}))}
const latestEstimate=(estimates,source)=>estimates.filter(e=>e.source===source).sort((a,b)=>Number(b.revision)-Number(a.revision))[0]||null
const itemsOf=(items,estimate)=>estimate?items.filter(i=>same(i.estimate_id,estimate.id)):[]

function claimMoney({claim,estimates=[],items=[],payments=[],invoices=[],order=null,orderItems=[],vatMode=null}){
 const ws=latestEstimate(estimates,'WORKSHOP'),ins=latestEstimate(estimates,'INSURER')
 const workshop=ws?estimateTotals(ws,itemsOf(items,ws)):null,insurer=ins?estimateTotals(ins,itemsOf(items,ins)):null
 const split=workshop?vatSplit(workshop,claim.injured_vat):null,insurerInvoices=invoices.filter(i=>i.payer!=='CLIENT')
 const claimed=insurerInvoices.length?sum(insurerInvoices,i=>i.gross):split?split.insurer:null
 const accepted=claim.accepted_amount==null||claim.accepted_amount===''?null:round(claim.accepted_amount)
 const paid=sum(payments.filter(p=>p.payer!=='CLIENT'),p=>p.amount),paidClient=sum(payments.filter(p=>p.payer==='CLIENT'),p=>p.amount)
 const financing=round(claim.financing_cost),cost=order?round(Number(order.cost||0)+financing):workshop?round(workshop.cost+financing):null
 const revenue=order&&Number(order.total)>0?round(order.total):invoices.length?sum(invoices,i=>i.gross):workshop?workshop.gross:null
 // VAT należny nie jest przychodem warsztatu. Nie uśredniamy stawki
 // z kosztorysu dla innej kwoty zlecenia. Faktury pełnego zakresu są
 // dokładniejszym źródłem netto; dla niepełnych danych nie zgadujemy.
 const validInvoice=i=>[i.net,i.vat,i.gross].every(v=>v!=null&&v!==''&&Number.isFinite(Number(v))&&Number(v)>=0)&&Math.abs(round(Number(i.net)+Number(i.vat))-round(i.gross))<=.01
 const invGross=invoices.length?sum(invoices,i=>i.gross):null,invNet=invoices.length&&invoices.every(validInvoice)?sum(invoices,i=>i.net):null
 const matches=(a,b)=>a!=null&&b!=null&&Math.abs(round(a-b))<=.01
 const invoiceVat=invoices.some(i=>Number(i.vat)>0||Number(i.vat_rate)>0),estimateVat=Number(ws?.vat_rate||0)>0
 let netRevenue=null,netRevenueSource=null
 if(revenue!=null){
  if(invNet!=null&&matches(revenue,invGross)){netRevenue=invNet;netRevenueSource='INVOICES'}
  else if(workshop&&matches(revenue,workshop.gross)){netRevenue=workshop.net;netRevenueSource='ESTIMATE'}
  else if(vatMode==='EXEMPT'&&!invoiceVat&&!estimateVat){netRevenue=revenue;netRevenueSource='EXEMPT'}
 }
 // Cena bez kosztu zakupu zawyża zysk. Własnej robocizny to nie dotyczy, bo jej kosztu nie odejmujemy.
 const costRows=order?orderItems.filter(i=>i.kind!=='ROBOCIZNA'):workshop?itemsOf(items,ws).filter(i=>!isLabor(i)):[],missingCost=costRows.filter(i=>itemTotal(i)>0&&!(Number(i.unit_cost)>0)).length
 const profit=netRevenue==null||cost==null?null:round(netRevenue-cost),balance=claimed==null?null:round(claimed-paid)
 return{workshop,insurer,clientVat:split?.client||0,claimed,claimedSource:insurerInvoices.length?'INVOICES':split?'ESTIMATE':null,accepted,paid,paidClient,cost,missingCost,costSource:order?'ORDER':workshop?'ESTIMATE':null,revenue,netRevenue,netRevenueSource,profit,margin:profit!=null&&netRevenue?Math.round(profit/netRevenue*1000)/10:null,balance,underpaid:balance!=null&&balance>.01?balance:0,overpaid:balance!=null&&balance<-.01?round(-balance):0,acceptedUnpaid:accepted==null?0:round(Math.max(0,accepted-paid)),disputed:claimed!=null&&accepted!=null?round(Math.max(0,claimed-accepted)):0,financing}
}

const nameKey=value=>text(value).toLocaleLowerCase('pl').replace(/ł/g,'l').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim()
const partKey=value=>text(value).toUpperCase().replace(/[^A-Z0-9]/g,'')
function similarity(a,b){const x=new Set(nameKey(a).split(' ').filter(w=>w.length>2)),y=new Set(nameKey(b).split(' ').filter(w=>w.length>2));if(!x.size||!y.size)return 0;let hit=0;for(const w of x)if([...y].some(v=>v===w||w.length>4&&v.length>4&&v.slice(0,5)===w.slice(0,5)))hit++;return hit/Math.max(x.size,y.size)}
// Zestawia dwa kosztorysy linia po linii: numer części, potem identyczna nazwa, potem podobna nazwa w tej samej kategorii.
function compareEstimates(baseItems=[],otherItems=[]){
 const left=[...otherItems],rows=[],pairs=new Map(),take=predicate=>{const i=left.findIndex(predicate);return i<0?null:left.splice(i,1)[0]}
 for(const match of [(a,b)=>partKey(a.part_no).length>=4&&partKey(a.part_no)===partKey(b.part_no),(a,b)=>a.category===b.category&&nameKey(a.name)===nameKey(b.name)])for(const item of baseItems)if(!pairs.has(item)){const found=take(o=>match(item,o));if(found)pairs.set(item,[found,'EXACT'])}
 for(const item of baseItems)if(!pairs.has(item)){let best=null,score=.59;for(const o of left)if(o.category===item.category){const s=similarity(item.name,o.name);if(s>score){best=o;score=s}}if(best){left.splice(left.indexOf(best),1);pairs.set(item,[best,'SIMILAR'])}}
 for(const item of baseItems){const [other,match]=pairs.get(item)||[null,null];rows.push({base:item,other,match,kind:other?'BOTH':'ONLY_BASE',diff:round(itemTotal(item)-(other?itemTotal(other):0)),qtyDiff:other?round(Number(item.qty)-Number(other.qty)):null,priceDiff:other?round(Number(item.unit_price)-Number(other.unit_price)):null})}
 for(const other of left)rows.push({base:null,other,match:null,kind:'ONLY_OTHER',diff:round(-itemTotal(other)),qtyDiff:null,priceDiff:null})
 return{rows,diff:sum(rows,r=>r.diff),changed:rows.filter(r=>Math.abs(r.diff)>.01||r.kind!=='BOTH')}
}

const DEFAULT_SETTINGS={vatMode:'EXEMPT',vatRate:23,markup:0,rates:{},paymentDays:14,interestRates:[],company:{name:'AutoLogika',address:'',nip:'',phone:'',email:'',account:'',place:''},templates:{},reviewed:{}}
function normalizeSettings(value){
 let raw=value;if(typeof raw==='string')try{raw=JSON.parse(raw)}catch{raw={}}
 raw=raw&&typeof raw==='object'?raw:{}
 const rates={};for(const key of Object.keys(LABOR_CATEGORIES)){const n=parseAmount(raw.rates?.[key]);if(n>0&&n<=10000)rates[key]=round(n)}
 const vatRate=parseAmount(raw.vatRate),markup=parseAmount(raw.markup),days=parseAmount(raw.paymentDays),company={};for(const key of Object.keys(DEFAULT_SETTINGS.company))company[key]=text(raw.company?.[key]??DEFAULT_SETTINGS.company[key]).slice(0,300)
 const interestRates=[...new Map((Array.isArray(raw.interestRates)?raw.interestRates:[]).map(r=>[r?.from,{from:r?.from,rate:parseAmount(r?.rate)}]).filter(([from,r])=>isDay(from)&&r.rate>=0&&r.rate<=100&&r.rate!==null)).values()].sort((a,b)=>a.from<b.from?-1:1)
 return{interestRates,vatMode:raw.vatMode==='ACTIVE'?'ACTIVE':'EXEMPT',vatRate:vatRate!==null&&vatRate>=0&&vatRate<=100?vatRate:23,markup:markup!==null&&markup>=0&&markup<=500?markup:0,rates,paymentDays:Number.isInteger(days)&&days>=0&&days<=365?days:14,company,templates:raw.templates&&typeof raw.templates==='object'?raw.templates:{},reviewed:raw.reviewed&&typeof raw.reviewed==='object'?raw.reviewed:{}}
}
const workshopVatRate=settings=>settings.vatMode==='ACTIVE'?settings.vatRate:0
// Stawka RBG: kategoria → ogólna stawka z Cennika. Bez stawki zwraca null, nigdy wartości „typowej”.
const rateFor=(settings,category,fallback=null)=>settings.rates[category]??(Number(fallback)>0?round(fallback):null)

const MAX_FILE=25*1024*1024
// Rodzaj pliku z nagłówka, nie z nazwy podanej przez urządzenie.
function sniffFile(bytes){const h=Array.from(bytes.slice(0,12)),ascii=String.fromCharCode(...h);if(h[0]===0xff&&h[1]===0xd8)return'image/jpeg';if(ascii.startsWith('\x89PNG'))return'image/png';if(ascii.startsWith('RIFF')&&ascii.slice(8)==='WEBP')return'image/webp';if(ascii.startsWith('%PDF'))return'application/pdf';if(ascii.slice(4,8)==='ftyp'&&/hei|mif1|msf1/.test(ascii.slice(8)))return'image/heic';return null}

const EXPORT_BOM='\ufeff'
function csv(headers,rows){const cell=v=>{let s=typeof v==='number'?String(round(v)).replace('.',','):String(v??'').replace(/\r?\n/g,' ');if(typeof v!=='number'&&/^[=+\-@\t]/.test(s))s=`'${s}`;return /[;"]/.test(s)?`"${s.replace(/"/g,'""')}"`:s};return EXPORT_BOM+[headers,...rows].map(r=>r.map(cell).join(';')).join('\r\n')+'\r\n'}

module.exports={CLAIM_STATUSES,STATUS_LABEL,STATUS_TONE,NEXT_STATUSES,CLOSED,SETTLEMENTS,VAT_STATUS,DEADLINE_BASIS,FILE_STAGES,LABOR_CATEGORIES,OTHER_CATEGORIES,CATEGORIES,PART_QUALITY,DAMAGE_TYPES,ZONES,BODY_TYPES,bodyType,SEED_INSURERS,SEED_UPDATED_AT,DEFAULT_SETTINGS,round,text,sum,same,parseAmount,amount,day,isDay,localDay,addDays,dayDiff,isDayOff,nextWorkday,payoutDeadline,isLabor,itemTotal,itemCost,estimateTotals,vatSplit,latestEstimate,itemsOf,payableFactor,payableItems,claimMoney,compareEstimates,nameKey,partKey,normalizeSettings,workshopVatRate,rateFor,sniffFile,MAX_FILE,csv}

