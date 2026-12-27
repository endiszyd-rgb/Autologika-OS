import {createPricedItems} from './pwa-priced-items.mjs'
import {importMobileDelivery} from './pwa-delivery.mjs'
import {saveDocumentFile} from './pwa-document-files.mjs'
import {pwaCloud} from './pwa-client.js'
import {createPwaRepairs,hydrateProcedure} from './pwa-repairs.mjs'
import {orderMoney,financeData,reminderState,orderReadiness,round,localDay,sameId} from './pwa-data.mjs'
import {createPwaSchedule} from './pwa-schedule.mjs'
import {buildVehicleHealth} from './vehicle-health.mjs'
import {workLogMinutes} from '../workshop-metrics.mjs'
import {archiveCheck} from '../order-archive-model.mjs'
import {createPwaClaims} from './pwa-claims.mjs'
import Mail from '../../shared/claims/mail.cjs'
import halaSettings from '../../shared/hala-settings.cjs'
import newsFeed from '../../shared/news-feed.cjs'
import historyReport from '../../shared/vehicle-history-report.cjs'
import workshopSettings from '../../electron/workshop-settings.cjs'

const NEWS_CACHE_KEY='autologika.newsFeed.v1'
// RSS portali nie wysyła nagłówków CORS, więc w przeglądarce działa tylko API NBP; wiadomości pobiera aplikacja Windows.
// Wiadomości: portale RSS pobiera serwer (funkcja news w Supabase), bo przeglądarka nie może czytać ich kanałów (CORS).
// Gdy serwer jest niedostępny — same kursy NBP prosto z api.nbp.pl (to API pozwala na zapytania z przeglądarki).
const pwaNewsJson=async url=>{const response=await fetch(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout?.(10000)});if(!response.ok)throw new Error(`HTTP ${response.status}`);return response.json()}
const pwaNewsFeed=(options={})=>{
 let viaServer=false,serverStale=false
 return newsFeed.getNewsFeed({
  force:Boolean(options?.force),
  fetchAll:async({now})=>{
   try{
    const feed=newsFeed.sanitizeCache(await pwaCloud.request(`/functions/v1/news${options?.force?'?force=1':''}`,{method:'GET'}))
    if(feed&&(feed.items.length||feed.rates.length)){viaServer=true;serverStale=feed.stale===true;return{...feed,errors:Array.isArray(feed.errors)?feed.errors:[]}}
    throw new Error('Serwer nie zwrócił wiadomości')
   }catch(error){
    const fallback=await newsFeed.fetchNewsFeed({fetchJson:pwaNewsJson,now})
    return{...fallback,errors:[{source:'AutoLogika Cloud',message:String(error?.message||error)},...fallback.errors]}
   }
  },
  readCache:()=>{try{return JSON.parse(localStorage.getItem(NEWS_CACHE_KEY)||'null')}catch{return null}},
  writeCache:value=>{try{localStorage.setItem(NEWS_CACHE_KEY,JSON.stringify(value))}catch{}}
 }).then(result=>({...result,stale:Boolean(result.stale||(serverStale&&!result.cached)),rssUnavailable:!viaServer&&!result.items?.length}))
}

const now=()=>new Date().toISOString()
const text=value=>String(value??'').trim()
const byNewest=(a,b)=>String(b.updated_at||b.created_at||'').localeCompare(String(a.updated_at||a.created_at||''))
const relation=(row,key,value)=>String(row?.[key]||'')===String(value||'')
const unavailable=feature=>async()=>{throw new Error(`${feature} wymaga aplikacji AutoLogika na Windows.`)}
const noop=async()=>true
const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]))
const allowedOrderStatuses=new Set(['PRZYJETE','DIAGNOZA','WYCENA','AKCEPTACJA','NAPRAWA','QC_NAPRAWY','QC_WYDANIA','PLATNOSC','GOTOWE','WYDANE'])

function finitePositive(value,label){const number=Number(value);if(!Number.isFinite(number)||number<=0)throw new Error(`${label} musi być liczbą większą od zera.`);return number}
function wholeQuantity(value,label='Ilość'){const number=Number(value);if(!Number.isInteger(number)||number<0)throw new Error(`${label} musi być pełną liczbą sztuk.`);return number}
function normalizeItem(data){
 const item={...data},number=(v,label)=>{const n=Number(v??0);if(!Number.isFinite(n)||n<0)throw new Error(`${label} musi być liczbą nieujemną.`);return n}
 if(item.kind==='ROBOCIZNA'){item.qty=number(item.labor_hours??item.qty,'Czas pracy');item.unit_price=number(item.labor_rate??item.unit_price,'Stawka');item.labor_hours=item.qty;item.labor_rate=item.unit_price}
 else {item.qty=item.kind==='CZESC'?wholeQuantity(item.qty??1):number(item.qty??1,'Ilość');item.unit_price=number(item.unit_price,'Cena')}
 item.unit_cost=number(item.unit_cost,'Koszt');if(!text(item.name)||item.qty<=0)throw new Error('Wpisz nazwę pozycji i dodatnią ilość.');return item
}

function validateAppointment(data){const start=new Date(data.start_at||data.starts_at),end=new Date(data.end_at||data.ends_at);if(!Number.isFinite(start.getTime())||!Number.isFinite(end.getTime())||end<=start)throw new Error('Termin wizyty musi mieć prawidłowy początek i późniejszy koniec.');return data}
const protectedRemove=entity=>unavailable(`Bezpieczne usuwanie ${entity} wraz z powiązaniami`)

async function rows(entity,predicate=()=>true){return (await pwaCloud.list(entity)).filter(predicate).sort(byNewest)}
async function patch(entity,id,data){return pwaCloud.upsert(entity,data,String(id))}
// Zmiana statusu części jak w Electron (jobParts:status / jobParts:batchStatus): nr zamówienia i ETA
// nadpisujemy tylko podanymi wartościami, ordered_at tylko przy pierwszym zamówieniu (BUG-08).
const JOB_PART_STAMPS={ZAMOWIONE:'ordered_at',ODEBRANE:'received_at',ZAMONTOWANE:'installed_at',ZWROT_ZAKONCZONY:'returned_at'}
function jobPartStatusPatch(part,status,{external_order_no='',expected_at=null}={}){
 const data={status},stamp=JOB_PART_STAMPS[status],orderNo=String(external_order_no??'').trim()
 if(orderNo)data.external_order_no=orderNo
 if(expected_at)data.expected_at=expected_at
 if(stamp&&!(status==='ZAMOWIONE'&&part?.ordered_at))data[stamp]=now()
 return data
}
async function linkedOrder(order,items=null,payments=null){
  if(!order)return null
  const vehicle=await pwaCloud.get('vehicles',order.vehicle_id)
  const customer=vehicle?.customer_id?await pwaCloud.get('customers',vehicle.customer_id):null
  const money=orderMoney(order,items||await rows('order_items'),payments||await rows('payments'))
  return {...money,vehicle_id:vehicle?.id||order.vehicle_id,customer_id:customer?.id||vehicle?.customer_id||null,plate:vehicle?.plate||'',vin:vehicle?.vin||'',make:vehicle?.make||'',model:vehicle?.model||'',generation:vehicle?.generation||'',power_hp:vehicle?.power_hp||'',year:vehicle?.year||'',engine:vehicle?.engine||'',engine_code:vehicle?.engine_code||'',mileage:vehicle?.mileage||0,customer:customer?.name||'',customer_name:customer?.name||'',phone:customer?.phone||''}
}
async function orderList(status=''){
  const archive=['ARCHIVE','ARCHIWUM'].includes(status)
  const list=await rows('orders',row=>archive?Boolean(row.archived_at):status?!row.archived_at&&(status==='ACTIVE'?row.status!=='WYDANE':row.status===status):!row.archived_at)
  const [items,payments]=await Promise.all([rows('order_items'),rows('payments')])
  return Promise.all(list.map(order=>linkedOrder(order,items,payments)))
}
async function orderGet(id){return linkedOrder(await pwaCloud.get('orders',String(id)))}
async function createEvent(orderId,title,details='',eventType='PWA'){return pwaCloud.upsert('order_events',{order_cloud_id:String(orderId),event_type:eventType,title,details,created_at:now()})}
// Zamknięcie zlecenia (wydanie albo archiwum) kończy jego włączone liczniki czasu, tak samo jak na PC (order-lifecycle.cjs).
// Jeden zapis zbiorczy: albo zmienia się wszystko, albo nic.
async function closeOrder(id,data,{type,title,details}){
 const at=now(),timers=(await listFor('work_logs','order_id',id)).filter(log=>!log.ended_at),minutes=log=>Math.max(1,Math.round(workLogMinutes(log,Date.parse(at))))
 const note=timers.length?` · zakończono aktywne timery: ${timers.length} (${timers.reduce((sum,log)=>sum+minutes(log),0)} min)`:''
 const [order]=await pwaCloud.upsertMany([
  {entity:'orders',cloudId:String(id),payload:data},
  ...timers.map(log=>({entity:'work_logs',cloudId:String(log.id),payload:{ended_at:at,duration_minutes:minutes(log)}})),
  {entity:'order_events',payload:{order_cloud_id:String(id),event_type:type,title,details:details+note,created_at:at}}
 ])
 return{order,stopped:timers.length}
}
async function listFor(entity,foreignKey,id){return rows(entity,row=>relation(row,foreignKey,id))}
async function chooseFile({accept='image/*,application/pdf',capture=false,multiple=false}={}){
  return new Promise(resolve=>{const input=document.createElement('input');input.type='file';input.accept=accept;input.multiple=multiple;if(capture)input.setAttribute('capture','environment');input.style.cssText='position:fixed;left:0;top:0;width:1px;height:1px;opacity:0';document.body.appendChild(input);input.onchange=()=>{const files=[...(input.files||[])];input.remove();resolve(files)};input.oncancel=()=>{input.remove();resolve([])};input.click()})
}
async function openStoredFile(record){
  if(!record?.storage_path)throw new Error('Plik nie został jeszcze zsynchronizowany z chmurą.')
  const blob=await pwaCloud.download(record.storage_bucket||'order-files',record.storage_path)
  return shareFile(new File([blob],record.original_name||record.file_name||record.name||'dokument',{type:record.mime_type||record.mime||blob.type}))
}
async function shareFile(file){
  if(navigator.share&&navigator.canShare?.({files:[file]}))try{await navigator.share({files:[file],title:file.name});return true}catch(error){if(error.name==='AbortError')return false}
  const url=URL.createObjectURL(file),anchor=document.createElement('a');anchor.href=url;anchor.download=file.name;anchor.target='_blank';document.body.appendChild(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);return true
}
async function addAttachment(orderId,category='PRZYJECIE'){
  const files=await chooseFile({multiple:true});const saved=[]
  for(const file of files){const id=crypto.randomUUID(),safe=file.name.replace(/[^a-z0-9._-]+/gi,'-'),path=`${pwaCloud.user.id}/orders/${orderId}/${id}-${safe}`;await pwaCloud.upload('order-files',path,file);saved.push(await pwaCloud.upsert('attachments',{order_cloud_id:String(orderId),category,name:file.name,original_name:file.name,file_name:file.name,mime:file.type||'application/octet-stream',mime_type:file.type||'application/octet-stream',size_bytes:file.size,size:file.size,storage_bucket:'order-files',storage_path:path,created_at:now()},id))}
  return saved.length===1?saved[0]:saved
}

async function printOrderDocument(orderId,type='order'){
  const printWindow=window.open('','_blank')
  if(!printWindow)throw new Error('Safari zablokowało podgląd. Zezwól na otwieranie okien dla AutoLogika.')
  printWindow.document.write('<!doctype html><html><body style="font-family:system-ui;padding:32px">Przygotowuję dokument…</body></html>')
  try{
    const order=await orderGet(orderId),documentItems=await listFor('order_items','order_id',orderId),diagnosis=(await listFor('diagnostics','order_id',orderId))[0]||{},notes=(await listFor('order_notes','order_id',orderId))[0]||{}
    const total=order.total
    const title=type==='release'?'Protokół wydania':type==='quote'?'Wycena':'Zlecenie serwisowe'
    const itemRows=documentItems.map((item,index)=>`<tr><td>${index+1}</td><td><b>${escapeHtml(item.name||item.work_name)}</b><small>${escapeHtml(item.description||item.customer_description||'')}</small></td><td>${escapeHtml(item.qty||item.labor_hours||1)}</td><td>${Number(item.unit_price||item.labor_rate||0).toFixed(2)} zł</td></tr>`).join('')
    printWindow.document.open();printWindow.document.write(`<!doctype html><html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(title)} #${escapeHtml(orderId)}</title><style>@page{size:A4;margin:12mm}*{box-sizing:border-box}body{margin:0;color:#15191c;font:12px/1.45 Arial,sans-serif}.brand{padding:18px 22px;background:#090c0b;color:#fff;border-bottom:5px solid #d71932}.brand b{font-size:25px;font-style:italic}.brand b i{color:#e5263e}.brand span{float:right;letter-spacing:1px}.lead,.grid{display:grid;gap:12px}.lead{grid-template-columns:1fr auto;align-items:end;padding:24px 0 15px;border-bottom:1px solid #ccd1ce}.lead h1{margin:2px 0;font-size:26px}.grid{grid-template-columns:repeat(3,1fr);margin:14px 0}.card{border:1px solid #d5dad7;border-radius:8px;padding:12px}.card small,section>small{display:block;color:#b10f27;font-weight:bold;letter-spacing:1px}.card b{display:block;font-size:15px;margin-top:5px}section{margin:20px 0}h2{font-size:15px;border-bottom:1px solid #d5dad7;padding-bottom:7px}table{width:100%;border-collapse:collapse}th{background:#151a18;color:#fff}th,td{padding:9px;border-bottom:1px solid #dfe3e0;text-align:left}td small{display:block;color:#727a75}.total{text-align:right;font-size:20px;font-weight:bold;margin-top:14px}.note{white-space:pre-wrap;background:#f4f6f5;border-left:4px solid #d71932;padding:12px}.sign{display:grid;grid-template-columns:1fr 1fr;gap:50px;margin-top:55px}.sign div{border-top:1px solid #555;text-align:center;padding-top:5px;color:#666}@media print{button{display:none}}</style></head><body><div class="brand"><b>Auto<i>Logika</i></b><span>MECHANIKA · DIAGNOSTYKA · ROZWÓJ</span></div><div class="lead"><div><small>DOKUMENT WARSZTATOWY</small><h1>${escapeHtml(title)}</h1><span>Zlecenie #${escapeHtml(orderId)}</span></div><b>${new Date().toLocaleDateString('pl-PL')}</b></div><div class="grid"><div class="card"><small>POJAZD</small><b>${escapeHtml([order?.make,order?.model].filter(Boolean).join(' ')||'—')}</b><span>${escapeHtml(order?.plate||'bez rejestracji')}</span></div><div class="card"><small>KLIENT</small><b>${escapeHtml(order?.customer||'—')}</b><span>${escapeHtml(order?.phone||'')}</span></div><div class="card"><small>STATUS</small><b>${escapeHtml(order?.status||'—')}</b><span>VIN ${escapeHtml(order?.vin||'—')}</span></div></div><section><small>ZGŁOSZENIE / DIAGNOZA</small><h2>${escapeHtml(order?.title||'Zakres zlecenia')}</h2><div class="note">${escapeHtml(diagnosis?.conclusion||diagnosis?.notes||order?.complaint||notes?.intake_notes||'Brak opisu.')}</div></section><section><small>ZAKRES I ROZLICZENIE</small><h2>Pozycje zlecenia</h2><table><thead><tr><th>Lp.</th><th>Pozycja</th><th>Ilość</th><th>Cena</th></tr></thead><tbody>${itemRows||'<tr><td colspan="4">Brak zapisanych pozycji</td></tr>'}</tbody></table><div class="total">Razem: ${total.toLocaleString('pl-PL',{minimumFractionDigits:2,maximumFractionDigits:2})} zł</div></section><div class="sign"><div>Podpis klienta</div><div>Pracownik AutoLogika</div></div><script>addEventListener('load',()=>setTimeout(()=>print(),250))<\/script></body></html>`);printWindow.document.close();return true
  }catch(error){printWindow.close();throw error}
}

function entityApi(entity,{foreignKey='order_id'}={}){
  return {list:id=>id==null?rows(entity):listFor(entity,foreignKey,id),create:(id,data)=>pwaCloud.upsert(entity,{...data,[foreignKey.replace('_id','_cloud_id')]:String(id),created_at:now()}),update:(id,data)=>patch(entity,id,data),remove:id=>pwaCloud.remove(entity,String(id))}
}

export function createPwaApi(){
  const syncListeners=new Set(),remoteListeners=new Set()
  pwaCloud.subscribe(event=>{if(event.type==='write-activity')return;if(typeof window!=='undefined'&&window.autologikaPwaDirty&&(event.type==='sync'||event.type==='change'))return;for(const cb of syncListeners)try{cb(event)}catch{}})
  const jobParts=entityApi('job_part_orders'),communications=entityApi('communications'),payments=entityApi('payments'),salesRefs=entityApi('sales_refs'),findings=entityApi('vehicle_findings',{foreignKey:'vehicle_id'}),technical=entityApi('technical_data_entries',{foreignKey:'order_id'})
  const repairs=createPwaRepairs(pwaCloud),schedule=createPwaSchedule(pwaCloud)
  const claims=createPwaClaims(pwaCloud,{getOrder:orderGet,shareFile})
  const items=createPricedItems(pwaCloud,{normalize:normalizeItem,repairs})
  const catalogSetting=async key=>{const row=(await rows('app_settings')).find(row=>row.setting_key===key);try{const value=JSON.parse(row?.value||'{}');return value&&typeof value==='object'&&!Array.isArray(value)?value:{}}catch{return {}}}
  const changeCatalogSetting=async(key,cloudId,change)=>{const row=(await rows('app_settings')).find(row=>row.setting_key===key),map=await catalogSetting(key);change(map);await pwaCloud.upsert('app_settings',{setting_key:key,value:JSON.stringify(map)},row?.cloud_id||cloudId);return map}

  const api={
    claims:claims.api,
    platform:{kind:'pwa',isPwa:true,isElectron:false},
    diagnosticsLog:{write:async()=>true,path:async()=>null},
    dashboard:async()=>{
      const orders=await orderList(),active=orders.filter(x=>x.status!=='WYDANE'),today=localDay(),appointments=await api.appointments.list(),analytics=financeData(orders,await rows('payments'),await rows('work_logs'))
      return {open:active.length,today:orders.filter(x=>localDay(x.opened_at||x.created_at)===today).length,month:{revenue:analytics.current.revenue,variableCost:round(analytics.details.reduce((sum,o)=>sum+o.cost,0)),actualHours:analytics.current.actual_hours,productiveRevenue:analytics.current.labor_services_revenue},status:Object.entries(active.reduce((map,o)=>{map[o.status]=(map[o.status]||0)+1;return map},{})).map(([status,c])=>({status,c})),sources:[],active:await api.worklog.active(),notificationCount:(await api.notifications.list()).length,recent:orders.slice(0,12),next:appointments.filter(x=>new Date(x.start_at)>=new Date()).sort((a,b)=>new Date(a.start_at)-new Date(b.start_at)).slice(0,8)}
    },
    customers:{
      list:async(q='')=>{const needle=text(q).toLocaleLowerCase('pl');const customers=await rows('customers',x=>!needle||[x.name,x.phone,x.company,x.email].some(v=>String(v||'').toLocaleLowerCase('pl').includes(needle)));const vehicles=await rows('vehicles'),orders=await rows('orders');return customers.map(x=>({...x,vehicles:vehicles.filter(v=>relation(v,'customer_id',x.id)).length,orders:orders.filter(o=>vehicles.some(v=>v.id===o.vehicle_id&&v.customer_id===x.id)).length}))},
      profile:async id=>{const customer=await pwaCloud.get('customers',String(id)),vehicles=await listFor('vehicles','customer_id',id);const orders=(await orderList()).filter(o=>vehicles.some(v=>String(v.id)===String(o.vehicle_id)));const payments=(await rows('payments')).filter(p=>orders.some(o=>sameId(o.id,p.order_id))),totals=orders.reduce((sum,o)=>{for(const key of ['revenue','paid','balance','contribution'])sum[key]=round(sum[key]+Number(key==='revenue'?o.total:o[key]||0));if(o.status!=='WYDANE'&&!o.archived_at)sum.active++;return sum},{revenue:0,paid:0,balance:0,contribution:0,active:0});return{customer,vehicles,orders,payments,totals}},
      create:data=>pwaCloud.upsert('customers',{...data,created_at:now()}),update:(id,data)=>patch('customers',id,data),deletePreview:async id=>({customer:await pwaCloud.get('customers',String(id)),canDelete:false,blockers:['Usuwanie z pełną kontrolą powiązań wykonaj w aplikacji Windows.']}),remove:protectedRemove('klienta')
    },
    vehicles:{
      list:async customerId=>{const list=await rows('vehicles',x=>customerId==null||relation(x,'customer_id',customerId)),customers=await rows('customers');return list.map(x=>({...x,customer:customers.find(c=>String(c.id)===String(x.customer_id))?.name||''}))},
      profile:async id=>{
        const vehicle=await pwaCloud.get('vehicles',String(id)),orders=(await orderList()).filter(o=>sameId(o.vehicle_id,id)),belongs=row=>orders.some(o=>sameId(o.id,row.order_id)),findings=await listFor('vehicle_findings','vehicle_id',id),reminders=await listFor('service_reminders_v2','vehicle_id',id),diagnostics=(await rows('diagnostics')).filter(belongs),technical=orders.length?await api.technicalData.forOrder(orders[0].id):await rows('technical_data_entries',r=>sameId(r.vehicle_id,id)||r.scope==='GLOBAL'),enrich=row=>({...row,order_title:orders.find(o=>sameId(o.id,row.order_id))?.title,opened_at:orders.find(o=>sameId(o.id,row.order_id))?.opened_at})
        return {vehicle,orders,findings,reminders,diagnostics:diagnostics.map(enrich),health:buildVehicleHealth({vehicle,orders,findings,reminders,diagnostics}),totals:{revenue:round(orders.reduce((sum,o)=>sum+o.total,0)),contribution:round(orders.reduce((sum,o)=>sum+o.contribution,0))},tech:{total:technical.length,verified:technical.filter(r=>r.verified).length},works:(await rows('order_items')).filter(belongs).map(enrich),documents:(await rows('attachments')).filter(belongs).map(enrich),approvals:(await rows('approvals')).filter(belongs).map(enrich)}
      },exportHistory:async id=>{
        const target=window.open('','_blank')
        if(!target)throw new Error('Przeglądarka zablokowała podgląd. Zezwól na otwieranie okien dla AutoLogika.')
        try{
          target.document.write('<!doctype html><p>Przygotowuję historię pojazdu…</p>')
          const profile=await api.vehicles.profile(id)
          if(!profile?.vehicle)throw new Error('Nie znaleziono pojazdu.')
          target.document.open();target.document.write(historyReport.renderVehicleHistory(profile,{printButton:true}));target.document.close();target.document.getElementById('print-history')?.addEventListener('click',()=>target.print())
          return{canceled:false}
        }catch(error){target.close();throw error}
      },history:async id=>(await orderList()).filter(x=>relation(x,'vehicle_id',id)),findByVin:async vin=>(await rows('vehicles')).find(x=>text(x.vin).toUpperCase()===text(vin).toUpperCase())||null,
      create:data=>pwaCloud.upsert('vehicles',{...data,customer_cloud_id:data.customer_id||null,created_at:now()}),update:(id,data)=>patch('vehicles',id,{...data,customer_cloud_id:data.customer_id??data.customer_cloud_id}),deletePreview:async id=>({vehicle:await pwaCloud.get('vehicles',String(id)),canDelete:false,blockers:['Usuwanie z pełną kontrolą powiązań wykonaj w aplikacji Windows.']}),remove:protectedRemove('pojazdu')
    },
    orders:{
      list:orderList,get:orderGet,create:async data=>pwaCloud.upsert('orders',{...data,vehicle_cloud_id:String(data.vehicle_id),status:data.status||'PRZYJETE',opened_at:data.opened_at||now(),created_at:now()}),
      createComplete:async payload=>{
        payload.idempotency_key||=crypto.randomUUID()
        const root=`pwa-intake:${payload.idempotency_key}`,orderId=`${root}:order`,previous=await pwaCloud.get('orders',orderId)
        if(previous)return {order_id:previous.id,vehicle_id:previous.vehicle_id,customer_id:payload.vehicle?.customer_id||null}
        const entries=[],created_at=now();let customerId=payload.vehicle?.customer_id||null,vehicleId=payload.order?.vehicle_id||null
        if(payload.mode==='new'){
          if(payload.owner_mode==='new'){customerId=`${root}:customer`;entries.push({entity:'customers',cloudId:customerId,payload:{...payload.customer,created_at}})}
          else if(!customerId||!await pwaCloud.get('customers',customerId))throw new Error('Wybierz klienta z kartoteki.')
          vehicleId=`${root}:vehicle`;entries.push({entity:'vehicles',cloudId:vehicleId,payload:{...payload.vehicle,customer_cloud_id:customerId,created_at}})
        }else if(!vehicleId||!await pwaCloud.get('vehicles',vehicleId))throw new Error('Wybierz pojazd z kartoteki.')
        entries.push({entity:'orders',cloudId:orderId,payload:{...payload.order,vehicle_cloud_id:vehicleId,status:'PRZYJETE',opened_at:created_at,created_at}},{entity:'order_notes',cloudId:`${root}:notes`,payload:{order_cloud_id:orderId,intake_notes:payload.order?.intake_notes||'',release_notes:'',qc_notes:'',created_at}},{entity:'order_events',cloudId:`${root}:event`,payload:{order_cloud_id:orderId,event_type:'INTAKE',title:'Utworzono zlecenie',details:payload.order?.complaint||'',created_at}})
        await pwaCloud.upsertMany(entries)
        const order=await pwaCloud.get('orders',orderId);return {order_id:order.id,vehicle_id:order.vehicle_id,customer_id:customerId?pwaCloud.indexLocalId('customers',pwaCloud.resolveCloudId('customers',customerId)):null}
      },
      updateDetails:(id,data)=>patch('orders',id,data),updateStatus:async(id,status)=>{if(!allowedOrderStatuses.has(status))throw new Error('Nieprawidłowy status zlecenia.');if(status==='WYDANE'){const current=await orderGet(id);if(!current)throw new Error('Zlecenie nie istnieje.');if(current.status==='WYDANE')return current;return(await closeOrder(id,{status,wait_state:'BRAK',closed_at:current.closed_at||now()},{type:'ORDER_RELEASED',title:'Pojazd wydany',details:'Zlecenie zamknięte ręcznie'})).order}const result=await patch('orders',id,{status});await createEvent(id,'Zmieniono status',status,'STATUS');return result},updateWait:(id,wait_state)=>patch('orders',id,{wait_state}),updateFinancials:(id,data)=>patch('orders',id,data),updateFinalPrice:(id,final_price,note)=>{const value=final_price==null||String(final_price).trim()===''?null:Number(final_price);if(value!==null&&(!Number.isFinite(value)||value<0||value>100000000))throw new Error('Nieprawidłowa cena końcowa.');if(value!==null&&!text(note))throw new Error('Podaj powód zmiany ceny końcowej.');return patch('orders',id,{final_price:value,final_price_note:note})},archive:async id=>{const order=await orderGet(id),check=archiveCheck(order);if(!check.ok||check.already)return{ok:check.ok,error:check.error};const {stopped}=await closeOrder(id,{archived_at:now()},{type:'ORDER_ARCHIVED',title:'Zlecenie przeniesiono do archiwum',details:`Status: ${order.status}`});return{ok:true,stopped_timers:stopped}},restore:id=>patch('orders',id,{archived_at:null}),deletePreview:async id=>({order:await orderGet(id),canDelete:false,blockers:['Usuwanie z pełną kontrolą powiązań wykonaj w aplikacji Windows.']}),remove:protectedRemove('zlecenia'),exportPdf:printOrderDocument,notesGet:async id=>(await listFor('order_notes','order_id',id))[0]||{intake_notes:'',release_notes:'',qc_notes:''},notesSave:async(id,data)=>{const current=(await listFor('order_notes','order_id',id))[0];return pwaCloud.upsert('order_notes',{...data,order_cloud_id:String(id)},current?.id)}
    },
    intake:{create:async data=>{
      if(data.idempotency_key){const previous=await pwaCloud.get('orders',`pwa-intake:${data.idempotency_key}:order`);if(previous)return {order_id:previous.id,vehicle_id:previous.vehicle_id,customer_id:data.customer_id||null}}
      if(!text(data.customer_name)||!text(data.title)||(!text(data.plate)&&!text(data.vin)))throw new Error('Uzupełnij klienta, pojazd i tytuł zlecenia.')
      if(data.vehicle_id){
        const vehicle=await pwaCloud.get('vehicles',data.vehicle_id)
        if(!vehicle)throw new Error('Wybrany pojazd nie istnieje.')
        if(Number(data.mileage)>0&&Number(data.mileage)<Number(vehicle.mileage||0))throw new Error('Przebieg nie może być mniejszy od zapisanego.')
        const active=(await orderList()).find(order=>relation(order,'vehicle_id',data.vehicle_id)&&order.status!=='WYDANE')
        if(active&&!data.allow_duplicate)throw new Error('Ten pojazd ma już aktywne zlecenie.')
        if(Number(data.mileage)>Number(vehicle.mileage||0))await api.vehicles.update(vehicle.id,{mileage:Number(data.mileage)})
      }
      const customer={name:data.customer_name,phone:data.customer_phone||'',email:data.customer_email||'',company:data.company||''}
      const vehicle=Object.fromEntries(['plate','vin','make','model','generation','year','engine','power_hp','engine_code','mileage','customer_id'].map(key=>[key,data[key]??'']))
      const order=Object.fromEntries(['title','complaint','diagnosis_limit','labor_rate','diagnosis_fee','priority','source','due_at','intake_notes','vehicle_id'].map(key=>[key,data[key]??'']))
      data.idempotency_key||=crypto.randomUUID()
      return api.orders.createComplete({idempotency_key:data.idempotency_key,mode:data.vehicle_id?'existing':'new',owner_mode:data.customer_id?'existing':'new',customer,vehicle,order})
    }},
    communications:{list:communications.list,add:(orderId,data)=>communications.create(orderId,data),resolve:id=>patch('communications',id,{resolved:true,resolved_at:now()})},
    payments:{list:payments.list,add:(orderId,data)=>payments.create(orderId,{...data,amount:finitePositive(data.amount,'Kwota płatności'),paid_at:data.paid_at||now(),method:data.method||'GOTOWKA'}),remove:payments.remove},
    salesRefs:{list:salesRefs.list,add:(orderId,data)=>salesRefs.create(orderId,data)},
    items:{list:items.list,create:(orderId,data)=>items.create(orderId,normalizeItem(data)),update:async(id,data)=>{const current=await pwaCloud.get('order_items',id);const merged={...current,...data};if(data.qty!==undefined&&data.labor_hours===undefined)merged.labor_hours=data.qty;if(data.unit_price!==undefined&&data.labor_rate===undefined)merged.labor_rate=data.unit_price;return items.update(id,normalizeItem(merged))},updateDescription:(id,description)=>items.update(id,{description}),remove:items.remove},
    jobParts:{list:async(filter='OTWARTE')=>{let list=await rows('job_part_orders');if(filter==='OTWARTE')list=list.filter(x=>!['ZAMONTOWANE','ZWROT_ZAKONCZONY','ANULOWANE'].includes(x.status));else if(filter!=='WSZYSTKIE')list=list.filter(x=>x.status===filter);return list},forOrder:jobParts.list,create:data=>pwaCloud.upsert('job_part_orders',{...data,qty:wholeQuantity(data.qty??1),order_cloud_id:String(data.order_id),created_at:now()}),update:(id,data)=>jobParts.update(id,data.qty==null?data:{...data,qty:wholeQuantity(data.qty)}),remove:jobParts.remove,status:async(id,status)=>patch('job_part_orders',id,jobPartStatusPatch(await pwaCloud.get('job_part_orders',id),status)),batchStatus:async(ids,status,external_order_no='',expected_at=null)=>{const clean=[...new Set((ids||[]).map(String).filter(Boolean))],found=(await Promise.all(clean.map(async id=>[id,await pwaCloud.get('job_part_orders',id)]))).filter(([,part])=>part);if(!found.length)return{ok:false,count:0};await pwaCloud.upsertMany(found.map(([id,part])=>({entity:'job_part_orders',payload:jobPartStatusPatch(part,status,{external_order_no,expected_at}),cloudId:id})));return{ok:true,count:found.length}}},
    diagnostics:{get:async id=>(await listFor('diagnostics','order_id',id))[0]||{},save:async(id,data)=>{const current=(await listFor('diagnostics','order_id',id))[0];return pwaCloud.upsert('diagnostics',{...data,order_cloud_id:String(id)},current?.id)}},
    vehicleFindings:{list:findings.list,create:(vehicleId,orderId,data)=>pwaCloud.upsert('vehicle_findings',{...data,vehicle_cloud_id:String(vehicleId),order_cloud_id:orderId?String(orderId):null,created_at:now()}),setStatus:(id,status)=>patch('vehicle_findings',id,{status})},
    vehicleHealth:{get:async vehicleId=>buildVehicleHealth({vehicle:await pwaCloud.get('vehicles',String(vehicleId)),orders:(await orderList()).filter(o=>sameId(o.vehicle_id,vehicleId)),findings:await findings.list(vehicleId),reminders:await api.serviceReminders.listForVehicle(vehicleId),diagnostics:await rows('diagnostics')})},
    approvals:{list:id=>listFor('approvals','order_id',id),add:(id,data)=>pwaCloud.upsert('approvals',{...data,order_cloud_id:String(id),created_at:now()}),decide:async(id,status,note='')=>{const current=await pwaCloud.get('approvals',id);if(!current||current.status!=='PENDING')throw new Error('Ta akceptacja została już rozstrzygnięta.');if(!['APPROVED','DECLINED'].includes(status))throw new Error('Nieprawidłowa decyzja.');if(/^Wycena #/.test(current.scope||''))throw new Error('Akceptację wersjonowanej wyceny wykonaj w Windows.');return patch('approvals',id,{status,note,decided_at:now()})},openPdf:unavailable('Lokalny PDF akceptacji'),openFolder:unavailable('Folder archiwum'),redownload:unavailable('Pobieranie archiwum akceptacji'),openSignature:unavailable('Lokalny podpis'),archiveStatus:async()=>({available:false}),verifyEvidence:async()=>({ok:false,reason:'Weryfikacja lokalnego pliku jest dostępna na Windows.'}),syncArchive:async()=>({ok:true})},
    timeline:{list:async id=>(await listFor('order_events','order_id',id)).map(row=>({...row,type:row.event_type})),addAttention:async(id,details)=>{const value=String(details||'').trim();if(!value||value.length>1500)throw new Error('Uwaga musi zawierać od 1 do 1500 znaków.');return createEvent(id,'Uwaga warsztatu',value,'MANUAL_ATTENTION')}} ,
    notifications:{list:async()=>{
      const orders=await orderList(),list=[],lookup=id=>orders.find(o=>sameId(o.id,id)),add=(kind,o,row)=>{if(o)list.push({kind,order_id:o.id,plate:o.plate,make:o.make,model:o.model,customer:o.customer,title:o.title,...row})}
      for(const o of orders)if(o.status!=='WYDANE'&&o.wait_state&&o.wait_state!=='BRAK')add('WAIT',o,{text:o.wait_state,created_at:o.opened_at})
      for(const row of await rows('communications'))if(row.needs_reply&&!row.resolved&&(!row.reply_due_at||new Date(row.reply_due_at)<=new Date()))add('REPLY',lookup(row.order_id),{text:row.message,communication_id:row.id,created_at:row.reply_due_at||row.created_at})
      for(const row of await rows('job_part_orders'))if(row.expected_at&&new Date(row.expected_at)<new Date()&&!['ODEBRANE','ZAMONTOWANE','ZWROT_ZAKONCZONY','ANULOWANE'].includes(row.status))add('PART_LATE',lookup(row.order_id),{text:row.name,created_at:row.expected_at})
      for(const row of await rows('approvals'))if(['APPROVED','DECLINED'].includes(row.status)&&lookup(row.order_id)?.status==='AKCEPTACJA')add('APPROVAL',lookup(row.order_id),{text:row.status,amount:row.amount,note:row.note,created_at:row.decided_at||row.created_at})
      for(const row of await rows('vehicle_findings'))if(row.status!=='RESOLVED'&&(['CRITICAL','HIGH'].includes(row.severity)||row.due_date&&new Date(row.due_date)<=new Date(Date.now()+14*86400000)))add('VEHICLE_FINDING',orders.find(o=>sameId(o.vehicle_id,row.vehicle_id)),{text:row.title,note:row.details,severity:row.severity,created_at:row.created_at})
      list.push(...await claims.attention().catch(()=>[]))
      return list.sort((a,b)=>String(a.created_at||'').localeCompare(String(b.created_at||'')))
    }},debtors:{list:async()=>(await orderList()).filter(o=>['GOTOWE','WYDANE'].includes(o.status)&&o.balance>.01)},templates:{list:async()=>[]},
    attachments:{list:id=>listFor('attachments','order_id',id),thumbnail:async(id,{maxSize=320}={})=>{const record=await pwaCloud.get('attachments',String(id));if(!record||!String(record.mime_type||record.mime||'').toLowerCase().startsWith('image/')||!record.storage_path)return null;const size=Math.max(64,Math.min(800,Math.round(Number(maxSize)||320)));try{const src=await pwaCloud.createSignedUrl(record.storage_bucket||'order-files',record.storage_path,600,{width:size,height:size,resize:'contain'});return{id:record.id,src,width:size,height:size,expiresAt:new Date(Date.now()+600000).toISOString()}}catch(error){if(/transform|image resizing|image transformation/i.test(String(error?.message||'')))return null;throw error}},pick:addAttachment,remove:id=>pwaCloud.remove('attachments',String(id)),open:async id=>openStoredFile(await pwaCloud.get('attachments',String(id)))},
    serviceReminders:{listForVehicle:id=>listFor('service_reminders_v2','vehicle_id',id),add:async(vehicleId,orderId,data)=>{if(!text(data.title)||!await pwaCloud.get('vehicles',vehicleId))throw new Error('Wybierz pojazd i wpisz tytuł przypomnienia.');if(orderId&&!sameId((await orderGet(orderId))?.vehicle_id,vehicleId))throw new Error('Zlecenie nie należy do tego pojazdu.');return pwaCloud.upsert('service_reminders_v2',{...data,status:'OPEN',vehicle_cloud_id:String(vehicleId),order_cloud_id:orderId?String(orderId):null,created_at:now()})},close:id=>patch('service_reminders_v2',id,{status:'DONE'})},
    technicalData:{search:async query=>rows('technical_data_entries',x=>JSON.stringify(x).toLocaleLowerCase('pl').includes(text(query).toLocaleLowerCase('pl'))),forOrder:async id=>{const o=await orderGet(id);if(!o)return [];const eq=(a,b)=>text(a).toLocaleLowerCase('pl')===text(b).toLocaleLowerCase('pl');return rows('technical_data_entries',r=>r.scope==='GLOBAL'||r.scope==='VEHICLE'&&sameId(r.vehicle_id,o.vehicle_id)||r.scope==='ENGINE'&&eq(r.make,o.make)&&eq(r.engine_code,o.engine_code)||r.scope==='MODEL'&&eq(r.make,o.make)&&eq(r.model,o.model)&&(!r.generation||eq(r.generation,o.generation))&&(!r.year_from||Number(r.year_from)<=Number(o.year))&&(!r.year_to||Number(r.year_to)>=Number(o.year)))},create:async(orderId,data)=>{const o=await orderGet(orderId);if(!o)throw new Error('Zlecenie nie istnieje.');return pwaCloud.upsert('technical_data_entries',{...data,scope:data.scope||'VEHICLE',vehicle_cloud_id:(!data.scope||data.scope==='VEHICLE')?o.vehicle_id:null,make:o.make,model:o.model,generation:o.generation,engine_code:o.engine_code,created_at:now()})},update:technical.update,remove:technical.remove},
    technicalManual:{list:async(filter={})=>rows('technical_manual_pages',row=>!filter.query||JSON.stringify(row).toLowerCase().includes(String(filter.query).toLowerCase())),get:id=>pwaCloud.get('technical_manual_pages',String(id)),create:data=>pwaCloud.upsert('technical_manual_pages',{...data,created_at:now()}),update:(id,data)=>patch('technical_manual_pages',id,data),remove:id=>pwaCloud.remove('technical_manual_pages',String(id)),pickAsset:unavailable('Import lokalnego pliku instrukcji'),captureClipboard:unavailable('Przechwytywanie schowka'),openAsset:unavailable('Lokalny plik instrukcji'),openSource:async id=>{const row=await pwaCloud.get('technical_manual_pages',String(id));if(row?.source_url)return api.system.openExternal(row.source_url);throw new Error('Brak odnośnika źródłowego.')},searchOnline:unavailable('Automatyczne wyszukiwanie instrukcji'),onlineSources:async()=>[],openOnlineSource:unavailable('Źródło internetowe instrukcji'),importOnlineSource:unavailable('Import internetowej instrukcji'),addHotspot:(pageId,data)=>pwaCloud.upsert('technical_manual_hotspots',{...data,manual_page_cloud_id:String(pageId)}),updateHotspot:(id,data)=>patch('technical_manual_hotspots',id,data),removeHotspot:id=>pwaCloud.remove('technical_manual_hotspots',String(id)),addStep:(pageId,data)=>pwaCloud.upsert('technical_manual_steps',{...data,manual_page_cloud_id:String(pageId)}),updateStep:(id,data)=>patch('technical_manual_steps',id,data),removeStep:id=>pwaCloud.remove('technical_manual_steps',String(id))},
    qc:{list:id=>listFor('order_qc','order_id',id),set:async(orderId,key,label,checked,note='')=>{const current=(await listFor('order_qc','order_id',orderId)).find(x=>x.check_key===key);return pwaCloud.upsert('order_qc',{order_cloud_id:String(orderId),check_key:key,label,checked:checked?1:0,note,checked_at:checked?now():null},current?.cloud_id||`pwa-qc:${pwaCloud.resolveCloudId('orders',orderId)}:${key}`)}},
    suppliers:{list:()=>rows('suppliers'),create:data=>pwaCloud.upsert('suppliers',{...data,created_at:now()})},
    inventory:{list:async(q='')=>{const needle=text(q).toLowerCase();return rows('inventory_parts',x=>!needle||JSON.stringify(x).toLowerCase().includes(needle))},findBarcode:async code=>(await rows('inventory_parts')).find(x=>String(x.barcode)===String(code))||null,lookupBarcode:unavailable('Internetowe wyszukiwanie kodu produktu'),lookupPartNumber:unavailable('Internetowe wyszukiwanie numeru części'),create:data=>pwaCloud.upsert('inventory_parts',{...data,stock:wholeQuantity(data.stock??0,'Stan magazynowy'),min_stock:wholeQuantity(data.min_stock??0,'Stan minimalny'),created_at:now()}),update:async(id,data)=>{const current=await pwaCloud.get('inventory_parts',id);if(data.stock!=null&&Number(data.stock)!==Number(current?.stock))throw new Error('Zmianę stanu magazynowego wykonaj w aplikacji Windows.');const patchData={...data};delete patchData.stock;return patch('inventory_parts',id,{...patchData,...(data.min_stock==null?{}:{min_stock:wholeQuantity(data.min_stock,'Stan minimalny')})})},remove:unavailable('Bezpieczne usuwanie części magazynowej'),adjust:unavailable('Transakcyjna zmiana stanu magazynowego'),issue:unavailable('Transakcyjne wydanie części'),low:async()=>rows('inventory_parts',x=>Number(x.stock||0)<=Number(x.min_stock||0)),scanDeliveryDocument:unavailable('OCR dokumentów dostawy'),importDeliveryDocument:payload=>importMobileDelivery(pwaCloud,payload),onDeliveryDocumentProgress:()=>()=>{}},
    deliveryDocuments:{list:()=>rows('delivery_document_imports'),open:async id=>openStoredFile(await pwaCloud.get('delivery_document_imports',String(id)))},
    appointments:schedule,
    employees:{list:async()=>[{id:0,name:'Właściciel',role:'Właściciel',active:1,hourly_cost:0}],create:unavailable('Lokalna kartoteka pracowników'),update:unavailable('Lokalna kartoteka pracowników'),bays:async()=>[]},
    worklog:{list:id=>listFor('work_logs','order_id',id),active:async()=>{const orders=await orderList();return (await rows('work_logs',x=>!x.ended_at)).map(row=>({...orders.find(o=>sameId(o.id,row.order_id)),...row}))},
      start:async(id,note='')=>{const o=await orderGet(id);if(!o||o.status==='WYDANE'||o.archived_at)return{ok:false,error:'Zamknięte zlecenie jest tylko do odczytu.'};if((await rows('work_logs')).some(l=>!l.ended_at&&(l.worker||'Właściciel')==='Właściciel'))return{ok:false,error:'Najpierw zatrzymaj aktywny licznik czasu.'};const row=await pwaCloud.upsert('work_logs',{order_cloud_id:String(id),worker:'Właściciel',note,started_at:now(),ended_at:null});return{ok:true,id:row.id}},
      startAs:(id,employee_id,note='')=>{if(Number(employee_id))throw new Error('Timer pracownika wymaga synchronizowanej kartoteki Windows. W iOS wybierz Właściciel.');return api.worklog.start(id,note)},
      stop:async id=>{const row=await pwaCloud.get('work_logs',id);if(!row)throw new Error('Timer nie istnieje.');if(row.ended_at)return{ok:true};await patch('work_logs',id,{ended_at:now(),duration_minutes:Math.round(workLogMinutes(row))});return{ok:true}},productivity:async()=>[]},
    closeout:{get:async id=>orderReadiness({order:await orderGet(id),diagnosis:await api.diagnostics.get(id),approvals:await api.approvals.list(id),parts:await api.jobParts.forOrder(id),logs:await api.worklog.list(id),qc:await api.qc.list(id),notes:await api.orders.notesGet(id),procedures:await api.procedures.list(id)}),save:unavailable('Ręczna zmiana checklisty wydania'),complete:async id=>{try{await api.orders.updateStatus(id,'WYDANE');return{ok:true}}catch(error){return{ok:false,error:error.message||String(error)}}}},
    quotes:{
      get:async orderId=>{const order=await orderGet(orderId),quoteId=order?.active_quote_id||`pwa-${orderId}`,quoteItems=await items.list(orderId),approvals=await listFor('approvals','order_id',orderId),approval=null;const total=quoteItems.reduce((sum,item)=>sum+(item.kind==='ROBOCIZNA'?Number(item.qty??item.labor_hours??0)*Number(item.unit_price??item.labor_rate??0):Number(item.qty||0)*Number(item.unit_price||0)),0),cost=quoteItems.reduce((sum,item)=>sum+Number(item.qty||0)*Number(item.unit_cost||0),0);return{id:quoteId,order_id:orderId,status:order?.quote_status||'ROBOCZA',items:quoteItems,total,cost,margin:total-cost,approval,source_imported_at:order?.quote_imported_at||null}},
      importOrder:async orderId=>{const timestamp=now();await patch('orders',orderId,{active_quote_id:`pwa-${orderId}`,quote_imported_at:timestamp});return{ok:true,source_imported_at:timestamp}},
      newVersion:unavailable('Nowa wersja kosztorysu'),addItem:items.create,updateItem:items.update,removeItem:items.remove,
      requestApproval:unavailable('Wysyłka wersjonowanego kosztorysu do akceptacji'),
      accept:unavailable('Zatwierdzanie wersjonowanego kosztorysu')
    },
    procedures:{list:async id=>(await listFor('work_procedure_runs','order_id',id)).map(hydrateProcedure),createBundle:repairs.createBundle,toggle:async(id,key,checked)=>{const row=await pwaCloud.get('work_procedure_runs',String(id)),progress={...hydrateProcedure(row).progress,[key]:checked};return patch('work_procedure_runs',id,{progress_json:JSON.stringify(progress)})},setProgress:(id,progress)=>patch('work_procedure_runs',id,{progress_json:JSON.stringify(progress)}),remove:id=>pwaCloud.remove('work_procedure_runs',String(id))},
    repairs:{list:repairs.list,update:repairs.update,estimate:repairs.estimate,reserveInventory:unavailable('Transakcyjna rezerwacja magazynowa'),issuePart:unavailable('Transakcyjne wydanie części'),returnPart:unavailable('Transakcyjny zwrot części'),cancelReservation:unavailable('Transakcyjna rezerwacja magazynowa'),installPart:unavailable('Transakcyjne wydanie części'),snapshotEstimate:async()=>({ok:false})},
    dvi:{list:async id=>{const [inspections,items,media,decisions]=await Promise.all([listFor('dvi_inspections','order_id',id),rows('dvi_items'),rows('dvi_media'),rows('dvi_decisions')]);return inspections.map(i=>({...i,items:items.filter(item=>sameId(item.inspection_id,i.id)).map(item=>{const decision=decisions.filter(d=>sameId(d.dvi_item_id,item.id)).sort((a,b)=>Number(b.version||0)-Number(a.version||0)||byNewest(a,b))[0];return {...item,decision:decision?.decision||item.decision||(item.status==='REPAIR'?'PENDING':null),media_count:media.filter(m=>sameId(m.dvi_item_id,item.id)).length}})}))},create:async(id,author='')=>{const order=await orderGet(id);return pwaCloud.upsert('dvi_inspections',{order_cloud_id:String(id),vehicle_cloud_id:String(order.vehicle_id),author,status:'DRAFT',created_at:now()})},addItem:(inspectionId,data)=>pwaCloud.upsert('dvi_items',{...data,proposed_amount:Number(data.amount??data.proposed_amount??0),decision:data.status==='REPAIR'?'PENDING':null,inspection_cloud_id:String(inspectionId)}),updateItem:(id,data)=>patch('dvi_items',id,{area:data.area,description:data.description,status:data.status,proposed_amount:Number(data.amount??0)}),removeItem:id=>pwaCloud.remove('dvi_items',String(id)),decide:(id,decision,decided_by='')=>pwaCloud.upsert('dvi_decisions',{dvi_item_cloud_id:String(id),decision,decided_by,decided_at:now()}),convertToRepair:unavailable('Konwersja DVI do naprawy'),createToken:unavailable('Publiczny link DVI'),resolveToken:unavailable('Publiczny link DVI'),decideWithToken:unavailable('Publiczny link DVI'),pickMedia:async(orderId)=>addAttachment(orderId,'DVI')},
    workTemplates:{list:async()=>(await rows('work_templates')).filter(row=>row.active!==0),create:data=>pwaCloud.upsert('work_templates',{...data,created_at:now()}),update:(id,data)=>patch('work_templates',id,data),remove:id=>pwaCloud.remove('work_templates',String(id))},
    knowledge:{list:async()=>[],create:unavailable('Lokalna baza wiedzy'),fromOrder:unavailable('Lokalna baza wiedzy')},assistant:{search:async query=>({query,results:[],hints:[],mode:'pwa-unavailable'})},finance:{analytics:async()=>financeData(await orderList(),await rows('payments'),await rows('work_logs'))},reminders:{
      list:async()=>{const vehicles=await api.vehicles.list(),orders=await orderList();return (await rows('service_reminders_v2',r=>r.status!=='DONE')).map(row=>{const vehicle=vehicles.find(v=>sameId(v.id,row.vehicle_id))||{},order=orders.find(o=>sameId(o.id,row.order_id));return reminderState({...row,plate:vehicle.plate,make:vehicle.make,model:vehicle.model,customer:vehicle.customer,current_mileage:vehicle.mileage,order_title:order?.title})})},
      create:data=>api.serviceReminders.add(data.vehicle_id,data.order_id||null,data),done:id=>api.serviceReminders.close(id),reopen:id=>patch('service_reminders_v2',id,{status:'OPEN'})}
,
    cloudSync:{config:async()=>({...pwaCloud.configStatus(),enabled:true}),status:async()=>({enabled:true,authenticated:pwaCloud.authenticated,user:pwaCloud.user,lastSync:pwaCloud.lastSync,lastError:pwaCloud.syncError,platform:'pwa'}),saveConfig:async()=>({ok:false,reason:'Konfiguracja PWA jest ustawiana podczas wdrożenia.'}),test:async()=>{await pwaCloud.sync(true);return{ok:true}},now:async()=>{const records=await pwaCloud.sync(true);return{ok:true,pulled:records.length}},retry:async()=>{await pwaCloud.sync(true);return{ok:true}},login:(email,password)=>pwaCloud.login(email,password),signup:(email,password)=>pwaCloud.signup(email,password),logout:async()=>pwaCloud.logout(),account:async()=>pwaCloud.user,createRemoteApproval:unavailable('Generowanie zdalnej akceptacji'),pullRemoteApproval:unavailable('Pobieranie zdalnej akceptacji'),approvalDeployment:async()=>({ready:false}),onRemoteApproval:cb=>{remoteListeners.add(cb);return()=>remoteListeners.delete(cb)},onRemoteApprovalOpen:()=>()=>{}},
    updater:{getStatus:async()=>({currentVersion:import.meta.env.VITE_APP_VERSION||'PWA',state:'idle',platform:'pwa'}),check:async()=>{const registration=await navigator.serviceWorker?.getRegistration();if(!registration)throw new Error('Aplikacja nie jest jeszcze gotowa do aktualizacji. Otwórz ją ponownie.');await registration.update();return{ok:true}},download:noop,install:async()=>{window.dispatchEvent(new Event('autologika:pwa-apply-update'));return true},setChannel:noop,logPath:async()=>null,onStatus:()=>()=>{}},
    sync:{onChanged:cb=>{syncListeners.add(cb);return()=>syncListeners.delete(cb)}},
    zebra:{
      environment:async()=>({supported:true,ready:true,camera:true,platform:'pwa',ios:/iPad|iPhone|iPod/.test(navigator.userAgent),secureContext:window.isSecureContext,reason:window.isSecureContext?'Skaner AZTEC korzysta z aparatu urządzenia.':'Dostęp do aparatu wymaga HTTPS.'}),
      recordCapture:async()=>({path:'',localOnly:true}),
      capturePath:async()=>null,
      decodeRegistration:payload=>import('../registration-decoder-browser.js').then(module=>module.decodeRegistrationPayloadBrowser(payload))
    },
    localAI:{config:async()=>({enabled:false}),status:async()=>({available:false,message:'Lokalna Ollama działa wyłącznie na komputerze warsztatowym.'}),saveConfig:unavailable('Lokalna Ollama'),setup:unavailable('Lokalna Ollama'),pullModel:unavailable('Lokalna Ollama'),analyzeRepair:unavailable('Lokalna Ollama'),coachOrder:unavailable('Lokalna Ollama'),analyzeInterface:unavailable('Lokalna Ollama'),feedbackPath:async()=>null,openFeedback:unavailable('Lokalny plik feedbacku'),onProgress:()=>()=>{}},
    mobileServer:{start:unavailable('Serwer mobilny'),stop:noop,status:async()=>({running:false}),config:async()=>({}),saveConfig:unavailable('Konfiguracja serwera mobilnego')},
    news:{feed:pwaNewsFeed},
    system:{dbPath:async()=>null,backup:unavailable('Kopia lokalnej bazy SQLite'),autoBackup:noop,autoBackupStatus:async()=>({available:false}),health:async()=>({ok:true,platform:'pwa',online:navigator.onLine}),openBackupFolder:unavailable('Folder kopii zapasowej'),copyText:async value=>navigator.clipboard.writeText(String(value||'')),openMail:async message=>{const {url,paste}=Mail.mailDraft(message);if(paste)await navigator.clipboard.writeText(String(message.body||''));location.href=url;return{paste}},copyCloudSchema:unavailable('Schemat chmury'),openExternal:async url=>{window.open(url,'_blank','noopener,noreferrer');return true},openPhone:async phone=>{location.href=`tel:${phone}`;return true},openSms:async(phone,body='')=>{location.href=`sms:${phone}?body=${encodeURIComponent(body)}`;return true}},
    settings:{monthlyTarget:async()=>{const row=(await rows('app_settings')).find(r=>r.setting_key==='monthly_target');return Number(row?.value)||50000},setMonthlyTarget:async value=>{if(!Number.isFinite(Number(value))||Number(value)<0)throw new Error('Nieprawidłowy cel.');const row=(await rows('app_settings')).find(r=>r.setting_key==='monthly_target');return pwaCloud.upsert('app_settings',{setting_key:'monthly_target',value:String(value)},row?.cloud_id||'monthly-target')},workshopLayout:async()=>({}),halaLayout:async()=>{const row=(await rows('app_settings')).find(r=>r.setting_key===workshopSettings.WORKSHOP_LAYOUT_KEY);return workshopSettings.parseWorkshopLayout(row?.value)},hala:async()=>{const row=(await rows('app_settings')).find(r=>r.setting_key===halaSettings.HALA_SETTINGS_KEY);return halaSettings.parseHalaSettings(row?.value)},setHala:async value=>{const next=halaSettings.normalizeHalaSettings(value),row=(await rows('app_settings')).find(r=>r.setting_key===halaSettings.HALA_SETTINGS_KEY);await pwaCloud.upsert('app_settings',{setting_key:halaSettings.HALA_SETTINGS_KEY,value:JSON.stringify(next)},row?.cloud_id||halaSettings.HALA_SETTINGS_CLOUD_ID);return next},setWorkshopLayout:unavailable('Układ stanowisk Windows'),approvalArchive:async()=>({}),openApprovalArchive:unavailable('Lokalne archiwum'),chooseApprovalArchive:unavailable('Lokalne archiwum'),catalogPrices:()=>catalogSetting('work_catalog_prices_v1'),setCatalogPrice:unavailable('Edycja starszego cennika'),resetCatalogPrice:key=>changeCatalogSetting('work_catalog_prices_v1','work-catalog-prices-v1',map=>{delete map[key]}),setCatalogPricesBulk:unavailable('Edycja zbiorcza cennika'),resetCatalogPricesBulk:unavailable('Reset zbiorczy cennika'),catalogOverrides:()=>catalogSetting('work_catalog_overrides_v2'),setCatalogOverride:(id,data)=>changeCatalogSetting('work_catalog_overrides_v2','work-catalog-overrides-v2',map=>{map[id]={...(map[id]||{}),...data}}),resetCatalogOverride:id=>changeCatalogSetting('work_catalog_overrides_v2','work-catalog-overrides-v2',map=>{delete map[id]})},
    resources:{list:async()=>(await rows('work_resources',r=>r.active!==0)).map(r=>({...r,calendar:r.calendar||r.work_calendar||{}})),create:data=>{if(!text(data.name))throw new Error('Wpisz nazwę zasobu.');return pwaCloud.upsert('work_resources',{...data,resource_type:data.resource_type||'BAY',active:1,capacity:Math.max(1,Number(data.capacity)||1),work_calendar_json:JSON.stringify(data.calendar||{})})},update:(id,data)=>patch('work_resources',id,{...data,...(data.calendar?{work_calendar_json:JSON.stringify(data.calendar)}:{})}),unavailabilityList:id=>listFor('resource_unavailability','resource_id',id),unavailabilityCreate:data=>pwaCloud.upsert('resource_unavailability',{...data,resource_cloud_id:String(data.resource_id)}),unavailabilityRemove:id=>pwaCloud.remove('resource_unavailability',String(id))},
    documents:{saveFile:payload=>saveDocumentFile(pwaCloud,payload),list:async()=>[...(await rows('attachments')).map(row=>({...row,document_key:`attachments:${row.id}`})),...(await rows('delivery_document_imports')).map(row=>({...row,document_key:`delivery_document_imports:${row.id}`}))].map(row=>({...row,title:row.source==='PWA_SCAN'?row.document_no||row.original_name:row.original_name||row.name||row.file_name||'Dokument',file:row.original_name||row.name||row.file_name||'',description:'Plik zsynchronizowany z chmurą',category:'Dokumenty w chmurze',exists:Boolean(row.storage_path)})),open:async id=>{const [entity,recordId]=String(id).split(':');const record=['attachments','delivery_document_imports'].includes(entity)&&recordId?await pwaCloud.get(entity,recordId):await pwaCloud.get('attachments',String(id))||await pwaCloud.get('delivery_document_imports',String(id));return openStoredFile(record)},reveal:unavailable('Folder dokumentów')}
  }
  return api
}
