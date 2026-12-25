// Asystent regułowy: wskazuje rozbieżności i braki. Każde ustalenie ma dowód (dane, z których wynika)
// i nazwaną regułę. Nie tworzy podstaw prawnych, norm czasowych ani technologii napraw.
const {ZONES,CLOSED,round,text,same,isLabor,itemTotal,estimateTotals,latestEstimate,itemsOf,payableItems,compareEstimates,payoutDeadline,localDay,dayDiff,nameKey,partKey,claimMoney}=require('./model.cjs')
const {formatMoney,formatQuantity}=require('../money-format.cjs')
const ev=(label,value,source)=>({label,value:String(value),source})

// Tylko te ustalenia nadają się do pisma. Pozostałe to wewnętrzna lista kontrolna warsztatu.
const EXTERNAL=/^(rate|omit-|diff-|quality-|sum-|underpaid)/
function missingData(claim){
 const need=[['claim_no','numer szkody'],['insurer_id','ubezpieczyciel'],['policy_no','numer polisy'],['vin','VIN'],['event_date','data zdarzenia'],['reported_at','data zgłoszenia szkody'],['injured_name','poszkodowany']]
 if(claim.kind!=='AC')need.push(['perpetrator_name','sprawca'])
 if(claim.settlement_method==='BEZGOTOWKOWA')need.push(['order_id','powiązane zlecenie'])
 return need.filter(([key])=>!text(claim[key])).map(([key,label])=>({key,label}))
}
function analyzeClaim(detail,{today=localDay()}={}){
 const {claim,damages=[],files=[],estimates=[],items=[],order=null,orderItems=[]}=detail,out=[]
 const add=(id,severity,kind,title,explanation,evidence=[],tab='')=>out.push({id,severity,kind,title,detail:explanation,evidence,tab,external:EXTERNAL.test(id)})
 const missing=missingData(claim)
 if(missing.length)add('missing','info','BRAK DANYCH',`Brakuje: ${missing.map(m=>m.label).join(', ')}`,'Bez tych danych dokumenty będą miały puste pola.',missing.map(m=>ev(m.label,'puste','Karta szkody')),'overview')
 const deadline=payoutDeadline(claim),money=claimMoney(detail)
 const unposted=claim.order_id?(detail.payments||[]).filter(p=>p.payee==='WORKSHOP'&&!p.payment_id):[]
 if(unposted.length)add('unposted-payment','high','WPŁATA','Wpłata nie jest zaksięgowana w zleceniu','Dodano ją na innym urządzeniu w chwili łączenia szkody ze zleceniem. W zakładce Rozliczenie wybierz „Zaksięguj w zleceniu”.',unposted.map(p=>ev(p.paid_at,formatMoney(p.amount),'Wpłaty')),'settlement')
 if(!CLOSED.has(claim.status)&&deadline.date&&!(money.balance!=null&&money.balance<=.01)){const left=dayDiff(today,deadline.date);if(left<0||left<=5)add('deadline',left<0?'high':'medium','TERMIN',left<0?`Termin wypłaty minął ${-left} dni temu`:`Do terminu wypłaty zostało ${left} dni`,deadline.note,[ev('Zgłoszenie',claim.reported_at,'Karta szkody'),ev('Termin',deadline.date,deadline.legal)],'settlement')}
 const ws=latestEstimate(estimates,'WORKSHOP'),ins=latestEstimate(estimates,'INSURER'),wsItems=itemsOf(items,ws),insItems=itemsOf(items,ins)
 if(ins){
  const totals=estimateTotals(ins,insItems)
  if(Math.abs(totals.declaredGap)>1)add(`sum-${ins.id}`,'medium','KONTROLA SUMY','Pozycje ubezpieczyciela nie sumują się do kwoty dokumentu','Sprawdź, czy odczyt nie pominął wiersza albo czy dokument nie zawiera potrąceń.',[ev('Suma pozycji',formatMoney(totals.net),`Kosztorys TU v${ins.revision}`),ev('Kwota z dokumentu',formatMoney(ins.declared_net),`Kosztorys TU v${ins.revision}`)],'estimate')
 }
 if(wsItems.length&&insItems.length){
  const vat=claim.injured_vat,wsPay=payableItems(items,ws,vat),insPay=payableItems(items,ins,vat),a=estimateTotals({},wsPay),b=estimateTotals({},insPay),basis=Number(ins.vat_rate)?`Kwoty należne od ubezpieczyciela, z VAT, którego poszkodowany nie odlicza.`:'Oba kosztorysy bez VAT.'
  if(a.avgRate&&b.avgRate&&a.avgRate-b.avgRate>.01)add('rate','high','STAWKA RBG',`Ubezpieczyciel liczy średnio ${formatMoney(b.avgRate)} za godzinę, warsztat ${formatMoney(a.avgRate)}`,`Porównanie średnich ważonych z pozycji robocizny. ${basis}`,[ev('Warsztat',`${formatQuantity(a.hours)} h × ${formatMoney(a.avgRate)}`,`Kosztorys warsztatu v${ws.revision}`),ev('Ubezpieczyciel',`${formatQuantity(b.hours)} h × ${formatMoney(b.avgRate)}`,`Kosztorys TU v${ins.revision}`)],'estimate')
  for(const row of compareEstimates(wsPay,insPay).rows){
   if(row.kind==='ONLY_BASE')add(`omit-${row.base.id}`,itemTotal(row.base)>=500?'high':'medium','POMINIĘTA POZYCJA',`Brak u ubezpieczyciela: ${row.base.name}`,'Nie znaleziono odpowiednika po numerze części ani nazwie. Pozycja może być ujęta w innej linii.',[ev('Kosztorys warsztatu',formatMoney(itemTotal(row.base)),`v${ws.revision}`)],'estimate')
   else if(row.kind==='BOTH'&&row.diff>1){const labor=isLabor(row.base);add(`diff-${row.base.id}`,row.diff>=300?'high':'medium',labor?'RÓŻNICA ROBOCIZNY':'RÓŻNICA CENY',`${row.base.name}: różnica ${formatMoney(row.diff)}`,row.match==='SIMILAR'?'Pozycje dopasowano po podobnej nazwie. Potwierdź, że dotyczą tego samego.':`${labor?'Porównaj czas i stawkę.':'Porównaj numer części, jakość i ilość.'} ${basis}`,[ev('Warsztat',`${formatQuantity(row.base.qty)} × ${formatMoney(row.base.unit_price)}`,`v${ws.revision}`),ev('Ubezpieczyciel',`${formatQuantity(row.other.qty)} × ${formatMoney(row.other.unit_price)}`,`v${ins.revision}`)],'estimate')}
   if(row.kind==='BOTH'&&row.base.part_quality&&row.other.part_quality&&row.base.part_quality!==row.other.part_quality)add(`quality-${row.base.id}`,'medium','JAKOŚĆ CZĘŚCI',`${row.base.name}: ${row.base.part_quality} u nas, ${row.other.part_quality} u ubezpieczyciela`,'Różna jakość części w obu kosztorysach.',[ev('Warsztat',row.base.part_no||'bez numeru',`v${ws.revision}`),ev('Ubezpieczyciel',row.other.part_no||'bez numeru',`v${ins.revision}`)],'estimate')
  }
 }
 // Podpowiedzi z zależności między uszkodzeniami a pozycjami. To pytania kontrolne, nie ustalenia technologiczne.
 if(wsItems.length){
  const cats=new Set(wsItems.map(i=>i.category)),zone=pick=>damages.filter(d=>d.confirmed&&pick(ZONES[d.zone]||{})),names=rows=>rows.map(d=>ev('Uszkodzenie',ZONES[d.zone]?.label||d.zone,'Schemat auta'))
  const outer=zone(z=>z.outer),adas=zone(z=>z.adas),wheel=zone(z=>z.wheel),structure=zone(z=>z.structure)
  if(outer.length&&!cats.has('LAKIERNICTWO'))add('hint-paint','medium','DO SPRAWDZENIA','Uszkodzone elementy zewnętrzne, a w kosztorysie nie ma lakiernictwa','Sprawdź, czy naprawa wymaga lakierowania.',names(outer),'estimate')
  if(cats.has('LAKIERNICTWO')&&!cats.has('MATERIAL_LAKIER'))add('hint-material','medium','DO SPRAWDZENIA','Jest robocizna lakiernicza, brak materiału lakierniczego','Uzupełnij materiał albo zaznacz, że jest w cenie robocizny.',[],'estimate')
  if(adas.length&&!cats.has('ADAS'))add('hint-adas','medium','DO SPRAWDZENIA','Uszkodzenie w strefie, gdzie bywają czujniki lub kamera, brak kalibracji ADAS','Potwierdź wyposażenie auta i wymagania w dokumentacji producenta.',names(adas),'estimate')
  if(structure.length)add('hint-structure','medium','DO SPRAWDZENIA','Uszkodzony element konstrukcyjny nadwozia','Sprawdź, czy kosztorys obejmuje pomiar nadwozia i naprawę według dokumentacji producenta.',names(structure),'estimate')
  if(wheel.length&&!cats.has('GEOMETRIA'))add('hint-geometry','medium','DO SPRAWDZENIA','Uszkodzone koło lub podwozie, brak geometrii','Potwierdź pomiarem, czy geometria wymaga korekty.',names(wheel),'estimate')
 }
 const unconfirmed=damages.filter(d=>!d.confirmed);if(unconfirmed.length)add('unconfirmed','info','DO POTWIERDZENIA',`${unconfirmed.length} uszkodzeń bez potwierdzenia związku ze zdarzeniem`,'Potwierdza to człowiek po oględzinach. Niepotwierdzone nie trafiają do dokumentów.',unconfirmed.map(d=>ev(ZONES[d.zone]?.label||d.zone,d.note||'bez opisu','Schemat auta')),'photos')
 const bare=damages.filter(d=>d.confirmed&&!files.some(f=>same(f.damage_id,d.id)));if(bare.length)add('no-photo','medium','DOKUMENTACJA','Uszkodzenia bez przypisanego zdjęcia','Zdjęcie jest dowodem zakresu naprawy.',bare.map(d=>ev(ZONES[d.zone]?.label||d.zone,'0 zdjęć','Dokumentacja zdjęciowa')),'photos')
 if(['WYPLATA','NIEDOPLATA','ODWOLANIE','ROZLICZONA'].includes(claim.status)&&!files.some(f=>f.stage==='PO'))add('no-after','medium','DOKUMENTACJA','Brak zdjęć po naprawie','Dodaj zdjęcia przed wydaniem auta.',[],'photos')
 if(order&&wsItems.length&&orderItems.length){
  const used=i=>orderItems.some(o=>partKey(i.part_no).length>=4&&partKey(o.part_no)===partKey(i.part_no)||nameKey(o.name)===nameKey(i.name)),notDone=wsItems.filter(i=>i.category==='CZESC'&&!used(i)),extra=orderItems.filter(o=>o.kind==='CZESC'&&!wsItems.some(i=>partKey(i.part_no).length>=4&&partKey(o.part_no)===partKey(i.part_no)||nameKey(o.name)===nameKey(i.name)))
  if(notDone.length&&['WYPLATA','NIEDOPLATA','ODWOLANIE','ROZLICZONA'].includes(claim.status))add('not-used','high','KOSZTORYS A NAPRAWA','W kosztorysie są części, których nie ma w zleceniu','Rozlicz tylko to, co faktycznie zamontowano.',notDone.map(i=>ev(i.name,i.part_no||'bez numeru',`Kosztorys v${ws.revision}`)),'estimate')
  if(extra.length)add('extra','medium','KOSZTORYS A NAPRAWA','W zleceniu są części spoza kosztorysu','Jeśli wynikają ze szkody, zgłoś dodatkowe uszkodzenia przed rozliczeniem.',extra.map(o=>ev(o.name,o.part_no||'bez numeru',`Zlecenie #${order.id}`)),'estimate')
 }
 for(const f of files)if(f.ocr_vin&&text(claim.vin)&&partKey(f.ocr_vin)!==partKey(claim.vin))add(`vin-${f.id}`,'high','NIEZGODNY VIN',`VIN w dokumencie „${f.name}” różni się od VIN pojazdu`,'Sprawdź, czy dokument dotyczy tego auta i czy odczyt jest poprawny.',[ev('Dokument',f.ocr_vin,f.name),ev('Karta szkody',claim.vin,'Pojazd')],'photos')
 if(money.underpaid&&money.paid)add('underpaid','high','NIEDOPŁATA',`Do pełnej kwoty brakuje ${formatMoney(money.underpaid)}`,'Różnica między kwotą dochodzoną a wypłaconą.',[ev('Dochodzona',formatMoney(money.claimed),money.claimedSource==='INVOICES'?'Faktury':'Kosztorys warsztatu'),ev('Wypłacona',formatMoney(money.paid),'Wpłaty ubezpieczyciela')],'settlement')
 const decisions=claim.finding_decisions||{},rank={high:0,medium:1,info:2}
 return out.map(f=>({...f,decision:decisions[f.id]?.status||null})).sort((a,b)=>Number(a.decision==='REJECTED')-Number(b.decision==='REJECTED')||rank[a.severity]-rank[b.severity])
}
// Uzasadnienie techniczne składane wyłącznie z ustaleń potwierdzonych przez użytkownika.
function justification(findings){const picked=findings.filter(f=>f.decision==='CONFIRMED'&&f.external);return picked.map((f,i)=>`${i+1}. ${f.title}.${f.evidence.length?` (${f.evidence.map(e=>`${e.label}: ${e.value}`).join('; ')})`:''}`).join('\n')}
// Kontrola tekstu z modelu językowego: przepisy, orzeczenia, kwoty i numery spoza danych wejściowych.
function unverifiedClaims(draft,context){
 const source=String(context||''),flat=source.replace(/[\s\u00a0\u202f]/g,''),flags=[],push=(type,value)=>{if(!flags.some(f=>f.value===value))flags.push({type,value})}
 for(const m of String(draft).matchAll(/(?:art\.|§)\s*\d+[a-z]?(?:\s*(?:ust\.|§|pkt)\s*\d+)*|Dz\.?\s*U\.?[^\n.;]{0,40}|\b[IVX]+\s+C[A-Z]{1,3}\s+\d+\/\d+|wyrok\w*[^\n.;]{0,60}|uchwa[łl]\w*[^\n.;]{0,60}/gi))push('PODSTAWA PRAWNA',m[0].trim())
 for(const m of String(draft).matchAll(/\d[\d \u00a0\u202f.]*(?:,\d{1,2})?\s*(?:zł|PLN)/gi)){const n=m[0].replace(/[\s\u00a0\u202f]|zł|PLN/gi,'').replace(/\.(?=\d{3})/g,''),short=n.replace(/,00$/,'');if(!flat.includes(n)&&!flat.includes(`${short},00`)&&!flat.includes(`${short}zł`))push('KWOTA',m[0].trim())}
 for(const m of String(draft).matchAll(/\b(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{7,17}\b/g))if(!flat.toUpperCase().includes(m[0]))push('NUMER',m[0])
 return flags
}
module.exports={missingData,analyzeClaim,justification,unverifiedClaims}
