// Operacje modułu szkód. Jeden kod dla PC i PWA: różni się tylko magazyn danych (store).
// store: list(entity,{claim_id}) · get(entity,id) · commit([{entity,id?,cloudId?,data,remove?}]) — całość albo nic ·
// order(id) · orderItems(id) · vehicle(id) · customer(id) · setting(key) · setSetting(key,value) · hourlyRate()
const M=require('./model.cjs')
const {analyzeClaim}=require('./assistant.cjs')
const D=require('./documents.cjs')
const {formatMoney}=require('../money-format.cjs')
const SETTINGS_KEY='claims_settings_v1'
const CLAIM_ENTITIES=['insurers','insurance_claims','claim_damages','claim_estimates','claim_estimate_items','claim_files','claim_messages','claim_documents','claim_payments','claim_invoices','claim_events']
const CHILDREN=CLAIM_ENTITIES.slice(2)
const TEXT_FIELDS={claim_no:'numer szkody',policy_no:'numer polisy',injured_name:'poszkodowany',injured_phone:'telefon poszkodowanego',injured_email:'e-mail poszkodowanego',injured_address:'adres poszkodowanego',perpetrator_name:'sprawca',perpetrator_policy:'polisa sprawcy',perpetrator_plate:'auto sprawcy',event_place:'miejsce zdarzenia',event_description:'okoliczności',adjuster_name:'likwidator',adjuster_phone:'telefon likwidatora',adjuster_email:'e-mail likwidatora',appraiser_name:'rzeczoznawca',appraiser_phone:'telefon rzeczoznawcy',appraiser_email:'e-mail rzeczoznawcy',next_action:'następny krok',vin:'VIN',plate:'nr rejestracyjny',vehicle_label:'pojazd'}
const DATE_FIELDS={event_date:'data zdarzenia',reported_at:'data zgłoszenia',report_due_at:'termin zgłoszenia',clarified_at:'data wyjaśnienia okoliczności',accepted_at:'data akceptacji',next_action_at:'termin następnego kroku'}
const NUMBER_FIELDS={accepted_amount:'kwota zaakceptowana',financing_cost:'koszt finansowania',mileage:'przebieg',owu_days:'termin z OWU'}
const choice=(value,map,label)=>{if(!Object.hasOwn(map,value))throw new Error(`${label}: nieprawidłowa wartość.`);return value}
const own=(o,k)=>Object.hasOwn(o,k)

function claimPatch(input){
 const out={}
 for(const key of Object.keys(TEXT_FIELDS))if(own(input,key))out[key]=M.text(input[key]).slice(0,key==='event_description'?8000:300)
 for(const [key,label] of Object.entries(DATE_FIELDS))if(own(input,key))out[key]=M.day(input[key],label)
 for(const [key,label] of Object.entries(NUMBER_FIELDS))if(own(input,key))out[key]=M.amount(input[key],label,{max:key==='owu_days'?365:key==='mileage'?9999999:100000000})
 if(own(input,'vin'))out.vin=out.vin.toUpperCase().replace(/\s/g,'')
 if(out.vin&&!/^[A-Z0-9]{5,17}$/.test(out.vin))throw new Error('VIN: dozwolone są litery i cyfry, do 17 znaków.')
 if(own(input,'kind'))out.kind=choice(input.kind,{OC:1,AC:1},'Rodzaj ubezpieczenia')
 if(own(input,'settlement_method'))out.settlement_method=choice(input.settlement_method,M.SETTLEMENTS,'Sposób rozliczenia')
 if(own(input,'injured_vat'))out.injured_vat=choice(input.injured_vat,M.VAT_STATUS,'Status VAT poszkodowanego')
 if(own(input,'body_type'))out.body_type=input.body_type?choice(input.body_type,M.BODY_TYPES,'Typ nadwozia'):null
 if(own(input,'deadline_basis'))out.deadline_basis=choice(input.deadline_basis,M.DEADLINE_BASIS,'Podstawa terminu')
 for(const key of ['insurer_id','order_id','vehicle_id','customer_id'])if(own(input,key))out[key]=input[key]||null
 return out
}
function checkDates(claim,today=M.localDay()){
 if(claim.event_date&&claim.event_date>today)throw new Error('Data zdarzenia nie może być w przyszłości.')
 if(claim.event_date&&claim.reported_at&&claim.reported_at<claim.event_date)throw new Error('Data zgłoszenia nie może być wcześniejsza niż data zdarzenia.')
 if(claim.reported_at&&claim.clarified_at&&claim.clarified_at<claim.reported_at)throw new Error('Data wyjaśnienia okoliczności nie może być wcześniejsza niż zgłoszenie.')
}
function itemEntry(input){
 const name=M.text(input.name).slice(0,300);if(!name)throw new Error('Pozycja: wpisz nazwę.')
 const category=choice(input.category,M.CATEGORIES,'Rodzaj pozycji'),qty=M.amount(input.qty,'Ilość',{min:0,max:100000,required:true});if(!(qty>0))throw new Error('Ilość musi być większa od zera.')
 if(category==='CZESC'&&!Number.isInteger(qty))throw new Error('Części liczymy w pełnych sztukach.')
 return{name,category,qty,unit:M.text(input.unit).slice(0,20),unit_price:M.amount(input.unit_price,'Cena',{required:true}),unit_cost:M.amount(input.unit_cost,'Koszt')||0,part_no:M.text(input.part_no).slice(0,80),part_quality:category==='CZESC'&&input.part_quality?choice(input.part_quality,M.PART_QUALITY,'Jakość części'):null,catalog_work_id:input.catalog_work_id||null,catalog_variant_id:input.catalog_variant_id||null,source_note:M.text(input.source_note).slice(0,300)}
}
async function sha256(value){const bytes=typeof value==='string'?new TextEncoder().encode(value):value;return [...new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('')}

function createClaimsService(store,{now=()=>new Date().toISOString()}={}){
 const S={}
 // Serializujemy operacje dokumentu w obrębie jednej usługi. Dwa kliknięcia
 // podpisu nie mogą bazować na tej samej starej liście podpisów.
 const documentLocks=new Map()
 const withDocumentLock=(id,fn)=>{
  if(id==null)return fn()
  const key=String(id),previous=documentLocks.get(key)||Promise.resolve()
  const task=previous.catch(()=>{}).then(fn)
  documentLocks.set(key,task)
  return task.finally(()=>{if(documentLocks.get(key)===task)documentLocks.delete(key)})
 }
 const hasSignature=doc=>!!(doc?.content_hash||doc?.signatures?.length)
 // Powiązanie i dopisanie wpłaty w ramach tego samego klienta nie mogą się
 // przeplatać. Między urządzeniami identyczny cloud_id lustrzanej wpłaty
 // zapewnia ten sam klucz ON CONFLICT, niezależnie od kolejności synchronizacji.
 const financeLocks=new Map()
 const withFinanceLock=(id,fn)=>{
  const key=String(id),previous=financeLocks.get(key)||Promise.resolve()
  const task=previous.catch(()=>{}).then(fn)
  financeLocks.set(key,task)
  return task.finally(()=>{if(financeLocks.get(key)===task)financeLocks.delete(key)})
 }

 const event=(claimId,event_type,title,details='')=>({entity:'claim_events',data:{claim_id:claimId,event_type,title,details:M.text(details).slice(0,2000),created_at:now()}})
 const need=async(entity,id,label)=>{const row=await store.get(entity,id);if(!row)throw new Error(`${label} już nie istnieje. Odśwież widok.`);return row}
 const claimOf=id=>need('insurance_claims',id,'Szkoda')
 const openClaim=async id=>{const c=await claimOf(id);if(c.status==='ZAMKNIETA')throw new Error('Szkoda jest zamknięta. Zmień status, aby ją edytować.');return c}
 const one=async op=>(await store.commit(op))[0]
 S.settings=async()=>({...M.normalizeSettings(await store.setting(SETTINGS_KEY)),hourlyRate:Number(await store.hourlyRate())||null})
 S.saveSettings=async({value})=>{
  for(const [k,v] of Object.entries(value?.rates||{}))M.amount(v,`Stawka ${M.LABOR_CATEGORIES[k]||k}`,{max:10000});M.amount(value?.vatRate,'Stawka VAT',{max:100});M.amount(value?.markup,'Narzut',{max:500});M.amount(value?.paymentDays,'Termin płatności',{max:365})
  for(const r of value?.interestRates||[]){if(!M.day(r?.from,'Stawka odsetek'))throw new Error('Stawka odsetek: podaj datę.');M.amount(r.rate,'Stawka odsetek',{max:100,required:true})}
  await store.setSetting(SETTINGS_KEY,JSON.stringify(M.normalizeSettings(value)));return S.settings()
 }
 S.insurers=async()=>{
  let rows=await store.list('insurers')
  if(!rows.length&&!await store.hadInsurers?.()){await store.commit(M.SEED_INSURERS.map(i=>({entity:'insurers',cloudId:i.cloud_id,data:{name:i.name,created_at:M.SEED_UPDATED_AT}})));rows=await store.list('insurers')}
  return rows.sort((a,b)=>String(a.name).localeCompare(String(b.name),'pl'))
 }
 S.saveInsurer=async({id=null,data})=>{
  const name=M.text(data.name).slice(0,120);if(!name)throw new Error('Wpisz nazwę ubezpieczyciela.')
  if((await store.list('insurers')).some(i=>!M.same(i.id,id)&&M.nameKey(i.name)===M.nameKey(name)))throw new Error('Taki ubezpieczyciel już jest na liście.')
  const portal=M.text(data.portal_url).slice(0,500);if(portal){let url;try{url=new URL(portal)}catch{};if(url?.protocol!=='https:')throw new Error('Adres portalu musi zaczynać się od https://')}
  const row={name,portal_url:portal};for(const key of ['phone','email','address','notes'])row[key]=M.text(data[key]).slice(0,key==='notes'?2000:300)
  if(!id)row.created_at=now();return one([{entity:'insurers',id,data:row}])
 }
 S.removeInsurer=async({id})=>{if((await store.list('insurance_claims')).some(c=>M.same(c.insurer_id,id)))throw new Error('Ten ubezpieczyciel ma przypisane szkody, więc nie można go usunąć.');await store.commit([{entity:'insurers',id,remove:true}]);return true}

 async function snapshotFor(input){
  const out={},order=input.order_id?await store.order(input.order_id):null
  if(input.order_id&&!order)throw new Error('Wybrane zlecenie już nie istnieje.')
  const vehicle=order||input.vehicle_id?await store.vehicle(order?.vehicle_id||input.vehicle_id):null
  if(vehicle){Object.assign(out,{vehicle_id:vehicle.id,customer_id:vehicle.customer_id||null,vin:M.text(vehicle.vin).toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,17),plate:vehicle.plate||'',vehicle_label:[vehicle.make,vehicle.model,vehicle.year].filter(Boolean).join(' '),mileage:vehicle.mileage||null});const customer=vehicle.customer_id?await store.customer(vehicle.customer_id):null;if(customer)Object.assign(out,{injured_name:customer.name||'',injured_phone:customer.phone||'',injured_email:customer.email||''})}
  return out
 }
 async function assertUniqueNo(no,id=null){if(!no)return;const twin=(await store.list('insurance_claims')).find(c=>!M.same(c.id,id)&&M.partKey(c.claim_no)===M.partKey(no));if(twin)throw new Error(`Szkoda ${no} już istnieje (${twin.plate||twin.vehicle_label||'bez pojazdu'}).`)}
 S.create=async({data})=>{
  const patch=claimPatch(data),snap=await snapshotFor(patch)
  if(!snap.vehicle_id)throw new Error('Wybierz pojazd albo zlecenie.')
  for(const [k,v] of Object.entries(patch))if(v===''&&snap[k])delete patch[k]
  const row={kind:'OC',settlement_method:'BEZGOTOWKOWA',injured_vat:'FULL',deadline_basis:'STANDARD',...snap,...patch,status:'PRZYJETA',created_at:now()};checkDates(row);await assertUniqueNo(row.claim_no)
  if(row.order_id&&(await store.list('insurance_claims')).some(c=>M.same(c.order_id,row.order_id)))throw new Error('To zlecenie ma już przypisaną szkodę.')
  return one([{entity:'insurance_claims',data:row},event({ref:0},'CREATED','Przyjęto szkodę',row.claim_no||'Numer do uzupełnienia')])
 }
 const shown=v=>v==null||v===''?'puste':typeof v==='number'?String(v):String(v).slice(0,80)
 S.update=async({id,data})=>withFinanceLock(id,async()=>{
  const before=await openClaim(id),patch=claimPatch(data);if(patch.claim_no)await assertUniqueNo(patch.claim_no,id)
  const linking=own(patch,'order_id')&&!M.same(patch.order_id,before.order_id)&&(patch.order_id||before.order_id)
  if(linking){
   if((await payments(id)).some(p=>p.payment_id)&&before.order_id)throw new Error('Wpłaty są już zaksięgowane w tym zleceniu. Usuń je przed zmianą powiązania.')
   if(patch.order_id){const order=await store.order(patch.order_id);if(!order)throw new Error('Wybrane zlecenie już nie istnieje.');if(before.vehicle_id&&!M.same(order.vehicle_id,before.vehicle_id))throw new Error('Zlecenie dotyczy innego pojazdu niż szkoda.');if((await store.list('insurance_claims')).some(c=>!M.same(c.id,id)&&M.same(c.order_id,patch.order_id)))throw new Error('To zlecenie ma już przypisaną szkodę.')}
  }
  const changed=Object.entries(patch).filter(([k,v])=>(v??'')!==(before[k]??'')&&!M.same(v,before[k]));if(!changed.length){
   // To samo zlecenie: doksięgowanie wpłat dodanych na innym urządzeniu w chwili łączenia.
   const ops=[];if(patch.order_id)await postPayments(ops,patch.order_id,before);if(!ops.length)return before
   await store.commit([...ops,event(id,'PAYMENT','Zaksięgowano wpłaty w zleceniu')]);return claimOf(id)
  }
  checkDates({...before,...patch})
  const labels={...TEXT_FIELDS,...DATE_FIELDS,...NUMBER_FIELDS,kind:'rodzaj',settlement_method:'rozliczenie',injured_vat:'VAT poszkodowanego',deadline_basis:'podstawa terminu',body_type:'typ nadwozia',insurer_id:'ubezpieczyciel',order_id:'zlecenie',vehicle_id:'pojazd',customer_id:'klient'}
  const ops=[{entity:'insurance_claims',id,data:Object.fromEntries(changed)},event(id,'UPDATED','Zmieniono dane',changed.map(([k,v])=>`${labels[k]||k}: ${shown(before[k])} → ${shown(v)}`).join('; '))]
  if(own(patch,'order_id')&&patch.order_id)await postPayments(ops,patch.order_id,before)
  return one(ops)
 })
 S.setStatus=async({id,status,note=''})=>{
  const c=await claimOf(id);choice(status,M.STATUS_LABEL,'Status');if(c.status===status)return c
  const money=M.claimMoney(await S.get({id}));if(M.CLOSED.has(status)&&!M.CLOSED.has(c.status)&&money.underpaid&&!M.text(note))throw new Error(`Do rozliczenia brakuje ${formatMoney(money.underpaid)}. Podaj powód zamknięcia mimo niedopłaty.`)
  return one([{entity:'insurance_claims',id,data:{status,closed_at:M.CLOSED.has(status)?c.closed_at||now():null}},event(id,'STATUS',`${M.STATUS_LABEL[c.status]} → ${M.STATUS_LABEL[status]}`,note)])
 }
 // Rekord finansów mógł już powstać na innym urządzeniu: wtedy tylko go podpinamy, bez drugiej kwoty.
 async function postPayments(ops,orderId,claim){
  const missing=(await payments(claim.id)).filter(p=>p.payee==='WORKSHOP'&&!p.payment_id);if(!missing.length)return
  const booked=await store.list('payments')
  for(const p of missing){
   const twin=booked.find(b=>b.cloud_id==='claim-payment-'+p.cloud_id);if(twin&&!M.same(twin.order_id,orderId))throw new Error('Wpłata jest już zaksięgowana w innym zleceniu. Usuń ją tam przed zmianą powiązania.')
   const at=ops.length;if(!twin)ops.push(mirror(orderId,p,claim));ops.push({entity:'claim_payments',id:p.id,data:{payment_id:twin?twin.id:{ref:at}}})
  }
 }
 // Płatność usunięta w zleceniu znika też ze szkody (PC: kaskada, PWA: ten filtr).
 async function payments(claimId){const rows=await store.list('claim_payments',{claim_id:claimId});if(!rows.some(r=>r.payment_id))return rows;const live=new Set((await store.list('payments')).map(p=>String(p.id)));return rows.filter(r=>!r.payment_id||live.has(String(r.payment_id)))}
 S.get=async({id})=>{
  const claim=await claimOf(id),q={claim_id:id}
  const [damages,estimates,items,files,messages,documents,pays,invoices,events]=await Promise.all([...['claim_damages','claim_estimates','claim_estimate_items','claim_files','claim_messages','claim_documents'].map(e=>store.list(e,q)),payments(id),store.list('claim_invoices',q),store.list('claim_events',q)])
  const order=claim.order_id?await store.order(claim.order_id):null,insurer=claim.insurer_id?await store.get('insurers',claim.insurer_id):null,stamp=(a,b)=>String(b.happened_at||b.created_at).localeCompare(String(a.happened_at||a.created_at))
  return{claim,insurer,order,vatMode:(await S.settings()).vatMode,orderItems:order?await store.orderItems(order.id):[],damages,estimates:estimates.sort((a,b)=>b.revision-a.revision),items:items.sort((a,b)=>String(a.created_at).localeCompare(String(b.created_at))||Number(a.id)-Number(b.id)),files:files.map(({ocr_text,...f})=>({...f,has_text:!!ocr_text})).sort(stamp),messages:messages.sort(stamp),documents:documents.sort(stamp),payments:pays.sort((a,b)=>String(b.paid_at).localeCompare(String(a.paid_at))),invoices,events:events.sort(stamp)}
 }
 // Pulpit: lista z kwotami, należności i statystyki ubezpieczycieli liczone z zapisanych spraw.
 S.overview=async()=>{
  const [claims,insurers,...rest]=await Promise.all(['insurance_claims','insurers','claim_estimates','claim_estimate_items','claim_payments','claim_invoices','claim_messages','claim_files','claim_damages'].map(e=>store.list(e)))
  const [ests,items,pays,invoices,messages,files,damages]=rest,vatMode=(await S.settings()).vatMode,live=pays.some(p=>p.payment_id)?new Set((await store.list('payments')).map(p=>String(p.id))):null,by=(rows,id)=>rows.filter(r=>M.same(r.claim_id,id)),today=M.localDay(new Date(now())),rows=[]
  for(const claim of claims){
   const order=claim.order_id?await store.order(claim.order_id):null,p=by(pays,claim.id).filter(x=>!x.payment_id||live.has(String(x.payment_id))),inv=by(invoices,claim.id),e=by(ests,claim.id),it=by(items,claim.id),deadline=M.payoutDeadline(claim),money=M.claimMoney({claim,estimates:e,items:it,payments:p,invoices:inv,order,orderItems:order?await store.orderItems(order.id):[],vatMode})
   rows.push({...claim,insurer:insurers.find(i=>M.same(i.id,claim.insurer_id))?.name||'',order_title:order?.title||'',money,deadline,days_left:deadline.date&&!M.CLOSED.has(claim.status)?M.dayDiff(today,deadline.date):null,damages:by(damages,claim.id).map(({zone,confirmed})=>({zone,confirmed})),photos:by(files,claim.id).filter(f=>f.stage!=='DOKUMENT').length,reply_due:by(messages,claim.id).filter(m=>m.needs_reply&&!m.resolved).map(m=>m.reply_due_at).filter(Boolean).sort()[0]||null,invoices:inv,payments:p,insurer_rate:money.insurer?.avgRate??null})
  }
  const stats=insurers.map(insurer=>{const own=rows.filter(r=>M.same(r.insurer_id,insurer.id)),settled=own.filter(r=>r.money.paid>0&&r.reported_at),times=settled.map(r=>{const d=r.payments.filter(p=>p.payer!=='CLIENT').map(p=>String(p.paid_at).slice(0,10)).sort()[0];return d?M.dayDiff(r.reported_at,d):null}).filter(d=>d!=null&&d>=0),rates=own.filter(r=>r.insurer_rate&&r.accepted_amount!=null).map(r=>r.insurer_rate),closed=own.filter(r=>M.CLOSED.has(r.status)&&r.money.margin!=null),margins=closed.filter(r=>!r.money.missingCost).map(r=>r.money.margin),avg=a=>a.length?M.round(a.reduce((s,x)=>s+x,0)/a.length):null;const judged=own.filter(r=>r.money.paid>0&&r.money.claimed!=null);return{insurer_id:insurer.id,name:insurer.name,claims:own.length,avgDays:avg(times),paidCount:judged.length,underpaidCount:judged.filter(r=>r.money.underpaid>0).length,rateMin:rates.length?Math.min(...rates):null,rateMax:rates.length?Math.max(...rates):null,rateAvg:avg(rates),margin:avg(margins),marginSkipped:closed.length-margins.length}}).filter(s=>s.claims)
  const open=rows.filter(r=>!M.CLOSED.has(r.status))
  return{rows:rows.sort((a,b)=>Number(M.CLOSED.has(a.status))-Number(M.CLOSED.has(b.status))||(a.days_left??9999)-(b.days_left??9999)||String(b.created_at).localeCompare(String(a.created_at))),stats,totals:{open:open.length,receivable:M.sum(rows.filter(r=>r.settlement_method==='BEZGOTOWKOWA'&&r.status!=='ZAMKNIETA'),r=>r.money.underpaid),overdue:open.filter(r=>r.days_left!=null&&r.days_left<0).length,underpaid:open.filter(r=>r.status==='NIEDOPLATA'||r.status==='ODWOLANIE').length,profit:M.sum(rows.filter(r=>M.CLOSED.has(r.status)&&!r.money.missingCost),r=>r.money.profit||0),profitSkipped:rows.filter(r=>M.CLOSED.has(r.status)&&r.money.profit!=null&&r.money.missingCost).length}}
 }
 S.attention=async()=>{
  const {rows}=await S.overview(),today=M.localDay(new Date(now())),out=[],soon=M.addDays(today,5)
  for(const c of rows){
   if(c.status==='ZAMKNIETA')continue
   const base={kind:'CLAIM',claim_id:c.id,order_id:c.order_id||null,plate:c.plate,make:c.vehicle_label,model:'',customer:c.injured_name,title:`Szkoda ${c.claim_no||'bez numeru'}${c.insurer?` · ${c.insurer}`:''}`},add=(text,at,severity)=>out.push({...base,text,severity,created_at:at})
   if(c.days_left!=null&&c.days_left<=5&&!(c.money.balance!=null&&c.money.balance<=.01))add(c.days_left<0?`Termin wypłaty minął ${M.dayDiff(c.deadline.date,today)} dni temu`:`Termin wypłaty: ${D.plDay(c.deadline.date)}`,c.deadline.date,c.days_left<0?'HIGH':'')
   if(!c.reported_at&&c.report_due_at&&c.report_due_at<=soon)add(`Zgłoś szkodę do ${D.plDay(c.report_due_at)}`,c.report_due_at,c.report_due_at<today?'HIGH':'')
   const unposted=c.order_id?M.sum(c.payments.filter(p=>p.payee==='WORKSHOP'&&!p.payment_id),p=>p.amount):0;if(unposted)add(`Wpłata ${formatMoney(unposted)} nie jest zaksięgowana w zleceniu`,today,'HIGH')
   if(c.next_action_at&&c.next_action_at<=today)add(c.next_action||'Zaplanowany krok w szkodzie',c.next_action_at,'')
   if(c.reply_due&&c.reply_due<=today)add('Czekamy na odpowiedź ubezpieczyciela',c.reply_due,'')
   const late=c.money.underpaid>0?c.invoices.filter(i=>i.payer!=='CLIENT'&&i.due_at&&i.due_at<today):[];if(late.length)add(`Faktury po terminie: ${late.map(i=>i.number).join(', ')} · brakuje ${formatMoney(c.money.underpaid)}`,late[0].due_at,'HIGH')
  }
  return out
 }
 S.forOrder=async({orderId})=>{const c=(await store.list('insurance_claims')).find(c=>M.same(c.order_id,orderId));if(!c)return null;const insurer=c.insurer_id?await store.get('insurers',c.insurer_id):null;return{id:c.id,claim_no:c.claim_no,status:c.status,kind:c.kind,insurer:insurer?.name||''}}
 S.remove=async({id})=>{
  const d=await S.get({id});if(d.payments.length||d.invoices.length||d.documents.some(x=>x.signatures?.length))throw new Error('Szkoda ma wpłaty, faktury lub podpisane dokumenty. Zamknij ją zamiast usuwać.')
  const ops=[];for(const entity of CHILDREN)for(const row of await store.list(entity,{claim_id:id}))ops.push({entity,id:row.id,remove:true});ops.push({entity:'insurance_claims',id,remove:true});await store.commit(ops);return true
 }

 S.saveDamage=async({claimId,id=null,data})=>{
  await openClaim(claimId);const row={zone:choice(data.zone,M.ZONES,'Element'),damage_type:choice(data.damage_type||'INNE',M.DAMAGE_TYPES,'Rodzaj uszkodzenia'),note:M.text(data.note).slice(0,500),confirmed:data.confirmed?1:0},label=M.ZONES[row.zone].label
  if(!id)Object.assign(row,{claim_id:claimId,created_at:now()})
  return one([{entity:'claim_damages',id,data:row},event(claimId,'DAMAGE',id?'Zmieniono uszkodzenie':'Dodano uszkodzenie',`${label}: ${M.DAMAGE_TYPES[row.damage_type]}${row.confirmed?' · potwierdzony związek ze zdarzeniem':' · do potwierdzenia'}`)])
 }
 S.removeDamage=async({id})=>{const row=await need('claim_damages',id,'Uszkodzenie');await openClaim(row.claim_id);const linked=(await store.list('claim_files',{claim_id:row.claim_id})).filter(f=>M.same(f.damage_id,id));await store.commit([...linked.map(f=>({entity:'claim_files',id:f.id,data:{damage_id:null}})),{entity:'claim_damages',id,remove:true},event(row.claim_id,'DAMAGE','Usunięto uszkodzenie',M.ZONES[row.zone]?.label||row.zone)]);return true}
 S.registerFile=async({claimId,file})=>{ // plik zapisuje platforma, tu trafiają metadane
  await openClaim(claimId);return one([{entity:'claim_files',cloudId:file.cloud_id,data:{claim_id:claimId,stage:choice(file.stage,M.FILE_STAGES,'Etap'),damage_id:file.damage_id||null,estimate_id:null,estimate_item_id:null,name:M.text(file.name).slice(0,200)||'plik',mime:file.mime,file_path:file.file_path||'',storage_bucket:'claim-files',storage_path:file.storage_path||null,size_bytes:file.size_bytes,sha256:file.sha256,note:'',created_at:now()}},event(claimId,'FILE',`Dodano plik: ${M.FILE_STAGES[file.stage]}`,file.name)])
 }
 S.updateFile=async({id,data})=>{const row=await need('claim_files',id,'Plik');await openClaim(row.claim_id);const patch={};if(own(data,'stage'))patch.stage=choice(data.stage,M.FILE_STAGES,'Etap');for(const k of ['damage_id','estimate_item_id','estimate_id'])if(own(data,k))patch[k]=data[k]||null;if(own(data,'note'))patch.note=M.text(data.note).slice(0,500);if(own(data,'ocr_text')){patch.ocr_text=M.text(data.ocr_text).slice(0,200000);patch.ocr_vin=M.text(data.ocr_vin).slice(0,17)}return one([{entity:'claim_files',id,data:patch}])}
 S.fileText=async({id})=>(await need('claim_files',id,'Plik')).ocr_text||''
 // Podpisany raport przechowuje migawkę metadanych, lecz druk pobiera obraz z żywego pliku.
 // Nie wolno usunąć zdjęcia z takiej migawki, również przy częściowym podpisie.
 S.removeFile=async({id})=>{
  const row=await need('claim_files',id,'Plik');await openClaim(row.claim_id)
  for(const doc of await store.list('claim_documents',{claim_id:row.claim_id})){
   if(!(doc.content_hash||doc.signatures?.length))continue
   let snapshot;try{snapshot=typeof doc.snapshot_json==='string'?JSON.parse(doc.snapshot_json):doc.snapshot_json}catch{throw new Error('Nie można sprawdzić migawki podpisanego dokumentu. Plik pozostaje w aktach.')}
   if(!Array.isArray(snapshot?.files))throw new Error('Nie można sprawdzić migawki podpisanego dokumentu. Plik pozostaje w aktach.')
   // Ten sam zakres co wyzwalacz w chmurze: każdy plik zapisany w migawce.
   const referenced=snapshot.files.some(f=>f.cloud_id?M.same(f.cloud_id,row.cloud_id):M.same(f.id,row.id))
   if(referenced)throw new Error('Zdjęcie należy do podpisanego dokumentu i musi pozostać w aktach szkody.')
  }
  await store.commit([{entity:'claim_files',id,remove:true},event(row.claim_id,'FILE','Usunięto plik',`${row.name} · SHA-256 ${row.sha256||'—'}`)]);return true
 }

 S.createEstimate=async({claimId,source,items=[],copyFrom=null,declared_net=null,document_date=null,fileId=null,vat_rate})=>{
  await openClaim(claimId);choice(source,{WORKSHOP:1,INSURER:1},'Źródło kosztorysu');const all=(await store.list('claim_estimates',{claim_id:claimId})).filter(e=>e.source===source),revision=Math.max(0,...all.map(e=>Number(e.revision)))+1,settings=await S.settings()
  const from=copyFrom?await need('claim_estimates',copyFrom,'Kosztorys'):null,rows=(from?(await store.list('claim_estimate_items',{claim_id:claimId})).filter(i=>M.same(i.estimate_id,from.id)):items).map(itemEntry)
  const vat=source==='WORKSHOP'?M.workshopVatRate(settings):M.amount(vat_rate??from?.vat_rate??23,'Stawka VAT',{max:100})
  const ops=[{entity:'claim_estimates',data:{claim_id:claimId,source,revision,vat_rate:vat,declared_net:from?null:M.amount(declared_net,'Kwota netto z dokumentu'),document_date:M.day(document_date,'Data dokumentu'),note:'',created_at:now()}},...rows.map(r=>({entity:'claim_estimate_items',data:{claim_id:claimId,estimate_id:{ref:0},...r,created_at:now()}}))]
  if(fileId)ops.push({entity:'claim_files',id:fileId,data:{estimate_id:{ref:0}}});ops.push(event(claimId,'ESTIMATE',`${source==='WORKSHOP'?'Kosztorys warsztatu':'Kosztorys ubezpieczyciela'}: wersja ${revision}`,`${rows.length} pozycji`));return one(ops)
 }
 // Edytowalna jest tylko najnowsza wersja; starsze zostają jako historia do porównania.
 async function editableEstimate(id){const e=await need('claim_estimates',id,'Kosztorys');await openClaim(e.claim_id);if((await store.list('claim_estimates',{claim_id:e.claim_id})).some(x=>x.source===e.source&&Number(x.revision)>Number(e.revision)))throw new Error('To starsza wersja kosztorysu. Edytuj najnowszą.');return e}
 S.updateEstimate=async({id,data})=>{const e=await editableEstimate(id),patch={};if(own(data,'vat_rate')&&e.source==='INSURER')patch.vat_rate=M.amount(data.vat_rate,'Stawka VAT',{max:100,required:true});if(own(data,'declared_net'))patch.declared_net=M.amount(data.declared_net,'Kwota netto z dokumentu');if(own(data,'document_date'))patch.document_date=M.day(data.document_date,'Data dokumentu');if(own(data,'note'))patch.note=M.text(data.note).slice(0,1000);return one([{entity:'claim_estimates',id,data:patch}])}
 S.removeEstimate=async({id})=>{const e=await editableEstimate(id),items=(await store.list('claim_estimate_items',{claim_id:e.claim_id})).filter(i=>M.same(i.estimate_id,id));if(items.some(i=>i.order_item_id||i.job_part_order_id))throw new Error('Pozycje tej wersji są już w zleceniu. Usuń je najpierw ze zlecenia.');const files=(await store.list('claim_files',{claim_id:e.claim_id})).filter(f=>M.same(f.estimate_id,id)||items.some(i=>M.same(i.id,f.estimate_item_id)));await store.commit([...files.map(f=>({entity:'claim_files',id:f.id,data:{estimate_id:null,estimate_item_id:null}})),...items.map(i=>({entity:'claim_estimate_items',id:i.id,remove:true})),{entity:'claim_estimates',id,remove:true},event(e.claim_id,'ESTIMATE','Usunięto wersję kosztorysu',`${e.source==='WORKSHOP'?'Warsztat':'Ubezpieczyciel'} v${e.revision}`)]);return true}
 S.saveItem=async({estimateId,id=null,data})=>{const e=await editableEstimate(estimateId),row=itemEntry(data);if(id){const before=await need('claim_estimate_items',id,'Pozycja');if(before.order_item_id||before.job_part_order_id)throw new Error('Pozycja jest już w zleceniu. Zmień ją w zleceniu albo utwórz nową wersję kosztorysu.')}else Object.assign(row,{claim_id:e.claim_id,estimate_id:estimateId,created_at:now()});return one([{entity:'claim_estimate_items',id,data:row}])}
 S.addItems=async({estimateId,items})=>{const e=await editableEstimate(estimateId),rows=items.map(itemEntry);if(!rows.length)throw new Error('Wybierz co najmniej jedną pozycję.');await store.commit(rows.map(r=>({entity:'claim_estimate_items',data:{claim_id:e.claim_id,estimate_id:estimateId,...r,created_at:now()}})));return rows.length}
 S.removeItem=async({id})=>{const i=await need('claim_estimate_items',id,'Pozycja');await editableEstimate(i.estimate_id);const files=(await store.list('claim_files',{claim_id:i.claim_id})).filter(f=>M.same(f.estimate_item_id,id));await store.commit([...files.map(f=>({entity:'claim_files',id:f.id,data:{estimate_item_id:null}})),{entity:'claim_estimate_items',id,remove:true}]);return true}
 // Robocizna i usługi → pozycje zlecenia; części → lista „do zamówienia” (naliczają się po montażu, jak dotąd).
 S.pendingTransfer=async({claimId})=>{const d=await S.get({id:claimId}),e=M.latestEstimate(d.estimates,'WORKSHOP');if(!d.order)throw new Error('Najpierw powiąż szkodę ze zleceniem.');if(!e)throw new Error('Najpierw utwórz kosztorys warsztatu.');
  // Ta sama praca przeniesiona z wcześniejszej wersji nie trafia do zlecenia drugi raz.
  const sent=d.items.filter(i=>i.order_item_id||i.job_part_order_id),key=i=>`${i.category}|${M.partKey(i.part_no)}|${M.nameKey(i.name)}`,done=new Set(sent.map(key)),gross=1+Number(e.vat_rate||0)/100
  return{orderId:d.order.id,items:M.itemsOf(d.items,e).filter(i=>!i.order_item_id&&!i.job_part_order_id&&!done.has(key(i))).map(i=>({...i,part:i.category==='CZESC',order_kind:M.isLabor(i)?'ROBOCIZNA':['MATERIAL','MATERIAL_LAKIER'].includes(i.category)?'MATERIAL':'USLUGA_ZEW',order_price:M.round(Number(i.unit_price)*gross)}))}}
 S.markTransferred=async({id,orderItemId=null,jobPartId=null})=>one([{entity:'claim_estimate_items',id,data:orderItemId?{order_item_id:orderItemId}:{job_part_order_id:jobPartId}}])

 S.saveMessage=async({claimId,id=null,data})=>{
  await claimOf(claimId);const body=M.text(data.body).slice(0,20000);if(!body)throw new Error('Wpisz treść wiadomości.')
  const row={direction:choice(data.direction||'OUT',{IN:1,OUT:1},'Kierunek'),channel:choice(data.channel||'EMAIL',{EMAIL:1,TELEFON:1,PORTAL:1,PISMO:1,SMS:1},'Kanał'),subject:M.text(data.subject).slice(0,300),body,contact:M.text(data.contact).slice(0,200),status:choice(data.status||'SAVED',{DRAFT:1,SAVED:1},'Stan'),needs_reply:data.needs_reply?1:0,reply_due_at:data.needs_reply?M.day(data.reply_due_at,'Termin odpowiedzi'):null,ai_model:M.text(data.ai_model).slice(0,100)}
  if(!id)Object.assign(row,{claim_id:claimId,resolved:0,created_at:now()});row.happened_at=data.happened_at||now();return one([{entity:'claim_messages',id,data:row},event(claimId,'MESSAGE',row.status==='DRAFT'?'Zapisano szkic wiadomości':row.direction==='IN'?'Wiadomość od ubezpieczyciela':'Wiadomość do ubezpieczyciela',row.subject||body.slice(0,120))])
 }
 S.resolveMessage=async({id})=>one([{entity:'claim_messages',id,data:{resolved:1}}])
 S.removeMessage=async({id})=>{const m=await need('claim_messages',id,'Wiadomość');if(m.status!=='DRAFT')throw new Error('Zapisana korespondencja zostaje w historii. Usunąć można tylko szkic.');await store.commit([{entity:'claim_messages',id,remove:true}]);return true}

 const mirror=(orderId,p,claim)=>{
  if(!p.cloud_id)throw new Error('Wpłata szkody nie ma identyfikatora synchronizacji. Odśwież dane.')
  return {entity:'payments',cloudId:'claim-payment-'+p.cloud_id,data:{order_id:orderId,amount:p.amount,method:'PRZELEW',reference:p.reference||'',note:`Szkoda ${claim.claim_no||'bez numeru'} · ${p.payer==='CLIENT'?'dopłata klienta':'ubezpieczyciel'}`,paid_at:p.paid_at}}
 }
 S.addPayment=async({claimId,data})=>withFinanceLock(claimId,async()=>{
  const claim=await openClaim(claimId),row={claim_id:claimId,amount:M.amount(data.amount,'Kwota wpłaty',{min:.01,required:true}),paid_at:M.day(data.paid_at||M.localDay(),'Data wpłaty'),payer:choice(data.payer||'INSURER',{INSURER:1,CLIENT:1},'Płatnik'),payee:choice(data.payee||(claim.settlement_method==='BEZGOTOWKOWA'||data.payer==='CLIENT'?'WORKSHOP':'INJURED'),{WORKSHOP:1,INJURED:1},'Odbiorca'),reference:M.text(data.reference).slice(0,200),note:M.text(data.note).slice(0,500),created_at:now()}
  if(row.paid_at>M.localDay())throw new Error('Data wpłaty nie może być w przyszłości.');row.amount=M.round(row.amount)
  const cloudId=globalThis.crypto.randomUUID(),link=claim.order_id&&row.payee==='WORKSHOP',ops=link?[mirror(claim.order_id,{...row,cloud_id:cloudId},claim),{entity:'claim_payments',cloudId,data:{...row,payment_id:{ref:0}}}]:[{entity:'claim_payments',cloudId,data:row}]
  ops.push(event(claimId,'PAYMENT','Wpłata',`${formatMoney(row.amount)} · ${row.payer==='CLIENT'?'poszkodowany':'ubezpieczyciel'} → ${row.payee==='WORKSHOP'?'warsztat':'poszkodowany'}`));await store.commit(ops);return S.get({id:claimId})
 })
 S.removePayment=async({id})=>{const p=await need('claim_payments',id,'Wpłata');await openClaim(p.claim_id);const booked=p.payment_id?await store.get('payments',p.payment_id):(await store.list('payments')).find(b=>b.cloud_id==='claim-payment-'+p.cloud_id);await store.commit([{entity:'claim_payments',id,remove:true},...(booked?[{entity:'payments',id:booked.id,remove:true}]:[]),event(p.claim_id,'PAYMENT','Usunięto wpłatę',formatMoney(p.amount))]);return true}
 S.addInvoice=async({claimId,data})=>{
  await openClaim(claimId);const number=M.text(data.number).slice(0,80);if(!number)throw new Error('Wpisz numer faktury.');if((await store.list('claim_invoices')).some(i=>M.partKey(i.number)===M.partKey(number)))throw new Error(`Faktura ${number} jest już zapisana.`)
  const settings=await S.settings(),gross=M.round(M.amount(data.gross,'Kwota brutto',{min:.01,required:true})),vat_rate=M.amount(data.vat_rate??M.workshopVatRate(settings),'Stawka VAT',{max:100})||0,net=M.round(gross/(1+vat_rate/100)),issued=M.day(data.issued_at||M.localDay(),'Data wystawienia'),due=M.day(data.due_at,'Termin płatności')||M.addDays(issued,settings.paymentDays);if(due<issued)throw new Error('Termin płatności nie może być wcześniejszy niż data wystawienia.')
  return one([{entity:'claim_invoices',data:{claim_id:claimId,number,issued_at:issued,due_at:due,gross,net,vat:M.round(gross-net),vat_rate,payer:choice(data.payer||'INSURER',{INSURER:1,CLIENT:1},'Płatnik'),created_at:now()}},event(claimId,'INVOICE','Dodano fakturę',`${number} · ${formatMoney(gross)}`)])
 }
 S.removeInvoice=async({id})=>{const i=await need('claim_invoices',id,'Faktura');await openClaim(i.claim_id);await store.commit([{entity:'claim_invoices',id,remove:true},event(i.claim_id,'INVOICE','Usunięto fakturę z rejestru',`${i.number} · ${formatMoney(i.gross)}`)]);return true}
 S.exportCsv=async({type})=>{
  const {rows}=await S.overview(),d=D.plDay
  if(type==='INVOICES')return M.csv(['Numer faktury','Data wystawienia','Termin płatności','Płatnik','Netto','VAT','Brutto','Stawka VAT','Nr szkody','Nr rejestracyjny','Poszkodowany'],rows.flatMap(r=>r.invoices.map(i=>[i.number,d(i.issued_at),d(i.due_at),i.payer==='CLIENT'?r.injured_name:r.insurer,i.net,i.vat,i.gross,Number(i.vat_rate)?`${i.vat_rate}%`:'zw.',r.claim_no,r.plate,r.injured_name])))
  if(type==='PAYMENTS')return M.csv(['Data wpłaty','Kwota','Płatnik','Odbiorca','Tytuł','Nr szkody','Nr rejestracyjny'],rows.flatMap(r=>r.payments.map(p=>[d(p.paid_at),p.amount,p.payer==='CLIENT'?r.injured_name:r.insurer,p.payee==='WORKSHOP'?'Warsztat':'Poszkodowany',p.reference,r.claim_no,r.plate])))
  return M.csv(['Nr szkody','Status','Ubezpieczyciel','Rodzaj','Nr rejestracyjny','Dochodzona','Zaakceptowana','Wypłacona','Niedopłata','Koszt','Zysk','Termin wypłaty','Uwagi do zysku'],rows.map(r=>[r.claim_no,M.STATUS_LABEL[r.status],r.insurer,r.kind,r.plate,r.money.claimed??'',r.money.accepted??'',r.money.paid,r.money.underpaid,r.money.cost??'',r.money.missingCost?'':r.money.profit??'',d(r.deadline.date),r.money.missingCost&&r.money.profit!=null?`Niepełny koszt: ${r.money.missingCost} poz. bez kosztu zakupu. Zysk najwyżej ${formatMoney(r.money.profit)}`:'']))
 }

 S.findings=async({id})=>analyzeClaim(await S.get({id}),{today:M.localDay(new Date(now()))})
 S.decideFinding=async({id,findingId,status})=>{const c=await openClaim(id),map={...(c.finding_decisions||{})};if(status)map[findingId]={status:choice(status,{CONFIRMED:1,REJECTED:1},'Decyzja'),at:now()};else delete map[findingId];await store.commit([{entity:'insurance_claims',id,data:{finding_decisions_json:JSON.stringify(map)}}]);return S.findings({id})}
 S.draftDocument=async({claimId,type})=>{const detail=await S.get({id:claimId}),settings=await S.settings();return D.createDraft(type,detail,settings,{now:new Date(now()),findings:analyzeClaim(detail)})}
 S.saveDocument=async({claimId,id=null,data})=>withDocumentLock(id,async()=>{
  await openClaim(claimId);if(!D.DOCUMENTS[data.type])throw new Error('Nieznany rodzaj dokumentu.');const body=M.text(data.body).slice(0,60000),title=M.text(data.title).slice(0,200)||D.DOCUMENTS[data.type].title;if(!body)throw new Error('Dokument jest pusty.')
  if(id&&hasSignature(await need('claim_documents',id,'Dokument')))throw new Error('Podpisanego dokumentu nie można zmienić. Utwórz nowy.')
  return one([{entity:'claim_documents',id,data:id?{title,body}:{claim_id:claimId,type:data.type,title,body,status:'DRAFT',signatures_json:'[]',created_at:now()}},...(id?[]:[event(claimId,'DOCUMENT','Utworzono dokument',title)])])
 })
 S.signDocument=async({id,role,name,strokes})=>withDocumentLock(id,async()=>{
  const doc=await need('claim_documents',id,'Dokument'),def=D.DOCUMENTS[doc.type];await openClaim(doc.claim_id);if(!def?.signers.includes(role))throw new Error('Ten dokument nie przewiduje takiego podpisu.')
  if(doc.superseded_at)throw new Error('Tę wersję zastąpiono innym podpisanym dokumentem.')
  const who=M.text(name).slice(0,120);if(!who)throw new Error('Wpisz imię i nazwisko podpisującego.')
  const clean=(Array.isArray(strokes)?strokes:[]).slice(0,200).map(s=>(Array.isArray(s)?s:[]).slice(0,2000).map(p=>[M.round(p?.[0]),M.round(p?.[1])]).filter(([x,y])=>x>=0&&x<=620&&y>=0&&y<=170)).filter(s=>s.length>1);if(clean.reduce((n,s)=>n+s.length,0)<8)throw new Error('Podpis jest zbyt krótki. Podpisz się w polu.')
  const snapshot=doc.snapshot_json||D.documentSnapshot(doc,await S.get({id:doc.claim_id}),await S.settings()),hash=await sha256(D.signedPayload(doc,snapshot));if(doc.content_hash&&doc.content_hash!==hash)throw new Error('Treść dokumentu nie zgadza się z pierwszym podpisem.')
  const existing=(doc.signatures||[]).find(s=>s.role===role)
  if(existing){if(existing.name===who&&JSON.stringify(existing.strokes)===JSON.stringify(clean))return doc;throw new Error('Ten podpis jest już złożony.')}
  if(doc.content_hash&&!doc.signatures?.length)throw new Error('Brakuje wcześniejszego podpisu. Nie zmieniam podpisanego dokumentu.')
  const signatures=[...(doc.signatures||[]),{role,name:who,at:now(),strokes:clean}]
  return one([{entity:'claim_documents',id,data:{signatures_json:JSON.stringify(signatures),snapshot_json:snapshot,content_hash:hash,status:def.signers.every(r=>signatures.some(s=>s.role===r))?'SIGNED':'PARTIAL'}},event(doc.claim_id,'SIGNATURE',`Podpisano: ${doc.title}`,`${who} (${role}) · SHA-256 ${hash.slice(0,16)}…`)])
 })
 S.removeDocument=async({id})=>withDocumentLock(id,async()=>{const doc=await need('claim_documents',id,'Dokument');await openClaim(doc.claim_id);if(hasSignature(doc))throw new Error('Podpisany dokument zostaje w aktach szkody.');await store.commit([{entity:'claim_documents',id,remove:true},event(doc.claim_id,'DOCUMENT','Usunięto szkic dokumentu',doc.title)]);return true})
 // imageFor(plik) zwraca data URI albo adres podpisany; brak obrazu jest widoczny w raporcie.
 S.renderDocument=async({id,imageFor,logo=''})=>{
  const doc=await need('claim_documents',id,'Dokument'),signed=!!doc.content_hash
  if(signed&&await sha256(D.signedPayload(doc,doc.snapshot_json))!==doc.content_hash)throw new Error('Suma kontrolna podpisanego dokumentu jest niezgodna. Nie generuję PDF.')
  const detail=await S.get({id:doc.claim_id}),src=D.printSource(doc,detail,await S.settings()),images={},photoMode=D.DOCUMENTS[doc.type]?.photos
  if(photoMode)for(const f of src.detail.files){
   if(!/^image\//.test(f.mime||'')||f.stage==='DOKUMENT'||(photoMode!=='ALL'&&f.stage!==photoMode))continue
   const liveId=f.live_id===undefined?f.id:f.live_id
   if(signed){
    const live=detail.files.find(row=>f.cloud_id?M.same(row.cloud_id,f.cloud_id):M.same(row.id,liveId))
    if(!live||!f.sha256||f.sha256!==live.sha256||f.mime!==live.mime)throw new Error('Zdjęcie w podpisanym dokumencie nie zgadza się z migawką. Nie generuję PDF.')
    try{images[f.id]=await imageFor(liveId,f.sha256)}catch{throw new Error('Nie można potwierdzić sumy kontrolnej zdjęcia w podpisanym dokumencie. Nie generuję PDF.')}
    if(!images[f.id])throw new Error('Brakuje zdjęcia z podpisanego dokumentu. Nie generuję PDF.')
   }else try{images[f.id]=await imageFor(liveId)}catch{}
  }
  return{html:D.documentHtml({doc,...src,images,logo}),title:doc.title,claimNo:src.detail.claim.claim_no||'bez-numeru'}
 }

 return S
}

// Pliki usuniętych zdjęć zostają w chmurze 30 dni, bo podpis z urządzenia offline może jeszcze do nich wrócić.
// Starsze sprząta dowolne urządzenie; zasady dostępu w bazie i tak nie pozwolą ruszyć podpisanych.
const FILE_GRACE_DAYS=30
async function purgeDeletedFiles({request,workshopId,bucket='claim-files',now=Date.now()}){
 const base=`/rest/v1/sync_records?workshop_id=eq.${encodeURIComponent(workshopId)}&entity_type=eq.claim_files`,before=encodeURIComponent(new Date(now-FILE_GRACE_DAYS*86400000).toISOString())
 const rows=await request(`${base}&deleted_at=lt.${before}&payload-%3E%3Estorage_path=not.is.null&select=cloud_id,payload&limit=100`,{method:'GET'})||[],due=rows.filter(r=>r.payload?.storage_path);if(!due.length)return 0
 await request(`/storage/v1/object/${bucket}`,{method:'DELETE',body:JSON.stringify({prefixes:due.map(r=>r.payload.storage_path)})})
 for(const row of due)await request(`${base}&cloud_id=eq.${encodeURIComponent(row.cloud_id)}&deleted_at=lt.${before}`,{method:'PATCH',body:JSON.stringify({payload:{...row.payload,storage_path:null}})})
 return due.length
}
module.exports={createClaimsService,CLAIM_ENTITIES,SETTINGS_KEY,FILE_GRACE_DAYS,purgeDeletedFiles,sha256}

