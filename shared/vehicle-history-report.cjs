// Jedno źródło układu historii i wydruku dla Electron oraz PWA.
const rows=value=>Array.isArray(value)?value:[]
const str=value=>String(value??'').trim()
const STATUS={WYDANE:'Wydane',GOTOWE:'Gotowe do wydania',NAPRAWA:'W naprawie',DIAGNOSTYKA:'Diagnostyka',DIAGNOZA:'Diagnoza',WYCENA:'Wycena',AKCEPTACJA:'Akceptacja',QC_NAPRAWY:'Kontrola naprawy',QC_WYDANIA:'Kontrola przed wydaniem',PLATNOSC:'Płatność',PRZYJETE:'Przyjęte',OCZEKUJE:'Oczekuje',ANULOWANE:'Anulowane'}
const KIND={ROBOCIZNA:'Robocizna',CZESC:'Część',MATERIAL:'Materiał',USLUGA_ZEW:'Usługa zewnętrzna',DIAGNOSTYKA:'Diagnostyka'}
// Baza nie zapisuje jednostki. Materiał bywa w litrach lub metrach, więc przy nim podajemy samą liczbę.
const UNIT={ROBOCIZNA:' h',CZESC:' szt.'}
function statusLabel(status){return STATUS[status]||str(status).replaceAll('_',' ')||'Status nieznany'}
function dayLabel(value){
 const raw=str(value)
 if(!raw)return 'Data nieznana'
 if(/^\d{4}-\d{2}-\d{2}$/.test(raw)){const [y,m,d]=raw.split('-');return d+'.'+m+'.'+y}
 const date=new Date(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(raw)?raw.replace(' ','T')+'Z':raw)
 return Number.isNaN(date.getTime())?'Data nieznana':new Intl.DateTimeFormat('pl-PL',{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'Europe/Warsaw'}).format(date)
}
function visitGroups(profile){
 const groups=new Map()
 for(const order of rows(profile?.orders)){
  if(order?.id==null)continue
  const key=String(order.id)
  groups.set(key,{key,orderId:order.id,title:str(order.title)||'Zlecenie serwisowe',openedAt:order.opened_at||order.created_at,closedAt:order.closed_at||order.released_at,status:order.status,total:order.total,archived:!!order.archived_at,items:[]})
 }
 for(const item of rows(profile?.works)){
  if(item?.order_id==null)continue
  const key=String(item.order_id)
  if(!groups.has(key))groups.set(key,{key,orderId:item.order_id,title:str(item.order_title)||'Zlecenie serwisowe',openedAt:item.opened_at,status:item.order_status,items:[]})
  groups.get(key).items.push(item)
 }
 return [...groups.values()].sort((a,b)=>String(b.openedAt||'').localeCompare(String(a.openedAt||''))||b.key.localeCompare(a.key,'pl',{numeric:true}))
}
function itemQuantity(item){
 if(item.qty==null||str(item.qty)===''||!Number.isFinite(Number(item.qty)))return '—'
 return Number(item.qty).toLocaleString('pl-PL',{maximumFractionDigits:3})+(UNIT[item.kind]||'')
}
const kindLabel=kind=>KIND[kind]||str(kind).replaceAll('_',' ')||'Pozycja'
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])
const safeFilename=vehicle=>('Autologika_Historia_'+(str(vehicle?.plate)||str(vehicle?.make)+'_'+str(vehicle?.model)||'pojazd')).replace(/[^\p{L}\p{N}_.-]+/gu,'_').slice(0,100)+'.pdf'
function renderVehicleHistory(profile,{now=new Date(),printButton=false}={}){
 const v=profile?.vehicle||{},groups=visitGroups(profile)
 const section=(g)=>`<section class="visit"><h2>${esc(dayLabel(g.openedAt))} · Zlecenie #${esc(g.orderId)}</h2><p class="meta"><b>${esc(g.title)}</b> · ${esc(statusLabel(g.status))}${g.archived?' · Archiwum':''}${g.closedAt?' · Zakończenie: '+esc(dayLabel(g.closedAt)):''}</p>${g.status!=='WYDANE'&&g.status!=='GOTOWE'?'<p class="notice">Zapisany zakres zlecenia – nie stanowi potwierdzenia wykonania.</p>':''}<table><thead><tr><th>Praca / część</th><th>Rodzaj</th><th>Ilość</th></tr></thead><tbody>${g.items.map(i=>`<tr><td>${esc(str(i.name)||'Pozycja bez nazwy')}${i.part_no?`<small>Nr części: ${esc(i.part_no)}</small>`:''}</td><td>${esc(kindLabel(i.kind))}</td><td>${esc(itemQuantity(i))}</td></tr>`).join('')||'<tr><td colspan="3">Brak zapisanych pozycji.</td></tr>'}</tbody></table></section>`
 return `<!doctype html><html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Historia serwisowa – ${esc(v.plate||v.model||'pojazd')}</title><style>@page{size:A4;margin:13mm}*{box-sizing:border-box}body{margin:0;color:#242126;font:12px/1.45 Arial,sans-serif;overflow-wrap:anywhere}header{border-bottom:3px solid #962b49;display:flex;justify-content:space-between;align-items:center;gap:12px;padding:8px 0 12px}.brand{font-size:23px;font-weight:bold;color:#501428}h1{font-size:24px;margin:18px 0 8px}h2{font-size:15px;margin:18px 0 4px;break-after:avoid}.vehicle{border:1px solid #d6ccd0;border-radius:6px;padding:12px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px 16px}.vehicle b{color:#501428}.meta{margin:0 0 5px;break-after:avoid}.notice{font-size:10px;color:#684c55;margin:0 0 6px;break-after:avoid}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{text-align:left;padding:7px;border-bottom:1px solid #ded5d9;vertical-align:top}th{background:#f2e9ed;color:#501428}th:first-child{width:66%}th:nth-child(2){width:21%}th:last-child{width:13%}thead{display:table-header-group}tr{break-inside:avoid}td small{display:block;color:#645b60}footer{margin-top:20px;border-top:1px solid #d6ccd0;padding-top:8px;color:#645b60;font-size:10px}.print{padding:10px 16px;border:0;border-radius:5px;background:#962b49;color:white;font:inherit;cursor:pointer}@media screen{body{max-width:900px;margin:20px auto;padding:0 18px}}@media print{.print{display:none!important}}</style></head><body><header><span class="brand">AutoLogika</span><span>Data wydruku: ${esc(dayLabel(now.toISOString()))}</span>${printButton?'<button class="print" type="button" id="print-history">Drukuj / zapisz PDF</button>':''}</header><h1>Historia serwisowa pojazdu</h1><div class="vehicle"><span><b>Pojazd:</b> ${esc([v.make,v.model,v.generation,v.year].filter(Boolean).join(' ')||'—')}</span><span><b>Rejestracja:</b> ${esc(v.plate||'—')}</span><span><b>VIN:</b> ${esc(v.vin||'—')}</span><span><b>Silnik:</b> ${esc([v.engine,v.engine_code].filter(Boolean).join(' ')||'—')}</span><span><b>Wizyty:</b> ${groups.length}</span><span><b>Zapisane pozycje:</b> ${groups.reduce((n,g)=>n+g.items.length,0)}</span></div>${groups.map(section).join('')||'<p>Brak historii serwisowej pojazdu.</p>'}<footer>Raport na podstawie zapisów AutoLogika. Daty odnoszą się do wizyt; nie są datami wykonania poszczególnych czynności. Nie zawiera cen, kosztów ani danych kontaktowych klienta.</footer></body></html>`
}
module.exports={visitGroups,dayLabel,statusLabel,kindLabel,itemQuantity,safeFilename,renderVehicleHistory}
