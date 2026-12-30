// Odczyty Bridge v1: klienci, pojazdy, stanowiska i wolny termin. Sama logika na bazie, bez HTTP i bez zapisu.
// Nie woła listResources ani resourcesForAppointment, bo te zakładają tabele i brakujące stanowiska.
const {plateKey,normalizedPlate,normalizedVin}=require('../record-editing.cjs')
const {slotProblems}=require('../appointments.cjs')

const MAX_MATCHES=20,MAX_RESOURCES=100,MAX_CONFLICTS=30
class BridgeError extends Error{constructor(code,message,{retryable=false,details={}}={}){super(message);this.code=code;this.retryable=retryable;this.details=details}}
const invalid=message=>new BridgeError('INVALID_INPUT',message)

const text=value=>String(value??'').normalize('NFC').replace(/\s+/g,' ').trim()
const cut=(value,limit)=>Array.from(text(value)).slice(0,limit).join('').trim()
const fold=value=>text(value).toLowerCase().replace(/ł/g,'l').normalize('NFD').replace(/\p{M}/gu,'')
const version=row=>Math.max(1,Math.trunc(Number(row.version))||1)

// Odnośnik to rodzaj i identyfikator chmurowy, nigdy numer wiersza SQLite.
const CLOUD_ID=/^[A-Za-z0-9-]{8,100}$/
function ref(kind,cloudId){if(!CLOUD_ID.test(String(cloudId||'')))throw new BridgeError('UNAVAILABLE','Rekord nie ma jeszcze identyfikatora. Uruchom ponownie AutoLogikę.');return `${kind}_${cloudId}`}
function cloudIdOf(kind,value){const id=String(value).startsWith(kind+'_')?String(value).slice(kind.length+1):'';return CLOUD_ID.test(id)?id:null}

// „600 100 200, +48 601…” to dwa numery. Prefiks kraju nie zmienia numeru.
function phones(value){return String(value||'').split(/[,;/|]|\blub\b/i).map(part=>part.replace(/\D/g,'').replace(/^(?:00)?48(?=\d{9}$)/,'')).filter(Boolean)}

function customerCandidate(row){
 const name=text(row.name),company=text(row.company),digits=phones(row.phone)[0]||''
 return {ref:ref('customer',row.cloud_id),version:version(row),name:cut(company&&fold(company)!==fold(name)?`${name} (${company})`:name,160)||'bez nazwy',...(digits.length>=6?{phone_hint:'***'+digits.slice(-3)}:{})}
}
function searchCustomers(db,{field,query}){
 const wanted=field==='phone'?phones(query):fold(query).split(' ').filter(Boolean)
 if(field==='phone'&&(wanted.length!==1||wanted[0].length<6))throw invalid('Podaj co najmniej 6 cyfr jednego numeru telefonu.')
 if(field==='name'&&wanted.join('').length<2)throw invalid('Podaj co najmniej 2 znaki nazwy.')
 const found=[]
 for(const row of db.prepare('SELECT id,cloud_id,version,name,company,phone FROM customers WHERE deleted_at IS NULL ORDER BY id').all()){
  if(field==='phone'){
   const own=phones(row.phone),exact=own.includes(wanted[0])
   if(exact||own.some(number=>number.endsWith(wanted[0])))found.push([exact?0:1,row])
  }else{
   const name=fold(row.name),all=name+' '+fold(row.company)
   if(wanted.every(word=>all.includes(word)))found.push([name===wanted.join(' ')?0:1,row])
  }
 }
 return page(found,customerCandidate)
}
// Dokładne trafienia pierwsze. Serwer niczego nie wybiera za właściciela, a niepełną listę oznacza.
function page(found,candidate){
 found.sort((a,b)=>a[0]-b[0]||a[1].id-b[1].id)
 return {matches:found.slice(0,MAX_MATCHES).map(([,row])=>candidate(row)),truncated:found.length>MAX_MATCHES}
}

function vehicleCandidate(row){
 // Kontrakt wymaga właściciela. Pominięcie auta wyglądałoby jak „nie ma go w bazie” i skończyło się duplikatem.
 if(!row.owner_cloud_id)throw new BridgeError('IDENTITY_CONFLICT','To auto jest w kartotece bez właściciela. Przypisz klienta w AutoLogice.')
 const model=cut(row.model,80),plate=cut(normalizedPlate(row.plate),20),vin=normalizedVin(row.vin)
 return {ref:ref('vehicle',row.cloud_id),version:version(row),make:cut(row.make,80)||'nieznana marka',...(model?{model}:{}),...(plate?{plate}:{}),...(vin?{vin_hint:vin.slice(-6)}:{}),customer_ref:ref('customer',row.owner_cloud_id)}
}
function searchVehicles(db,{field,query}){
 let matches
 if(field==='plate'){const key=plateKey(query);if(key.length<3)throw invalid('Podaj co najmniej 3 znaki rejestracji.');matches=row=>plateKey(row.plate)===key}
 else if(field==='vin'){const vin=normalizedVin(query);if(!/^[A-HJ-NPR-Z0-9]{6,17}$/.test(vin))throw invalid('Podaj cały VIN albo co najmniej 6 ostatnich znaków.');matches=row=>normalizedVin(row.vin).endsWith(vin)}
 else{const id=cloudIdOf('customer',query);if(!id)throw invalid('Nieprawidłowe oznaczenie klienta.');matches=row=>row.owner_cloud_id===id}
 return page(db.prepare(`SELECT v.id,v.cloud_id,v.version,v.make,v.model,v.plate,v.vin,c.cloud_id owner_cloud_id
  FROM vehicles v LEFT JOIN customers c ON c.id=v.customer_id AND c.deleted_at IS NULL WHERE v.deleted_at IS NULL ORDER BY v.id`).all().filter(matches).map(row=>[0,row]),vehicleCandidate)
}

function activeResources(db){return db.prepare(`SELECT id,cloud_id,resource_type,name,capacity,work_calendar_json FROM work_resources WHERE active=1 AND deleted_at IS NULL ORDER BY resource_type,name,id`).all()}
const resourceRef=row=>ref(row.resource_type.toLowerCase(),row.cloud_id)
function calendarResources(db){
 const rows=activeResources(db)
 if(rows.length>MAX_RESOURCES)throw new BridgeError('UNAVAILABLE','Za dużo stanowisk do odczytania naraz.')
 return {resources:rows.map(row=>({ref:resourceRef(row),label:cut(row.name,100)||'bez nazwy',type:row.resource_type}))}
}

const MOMENT=/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/
const WARSAW=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Warsaw',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
// Godzina z przesunięciem innym niż polskie w tym dniu to prawie zawsze pomyłka o godzinę, więc odmowa zamiast domysłu.
function instant(value){
 const parts=MOMENT.exec(String(value)),date=parts?new Date(value):null
 if(!parts||!Number.isFinite(date.getTime()))throw invalid('Podaj prawidłową datę i godzinę z przesunięciem czasu.')
 const local=parts[4]==='Z'?date.toISOString().slice(0,16):WARSAW.format(date).replace(', ','T')
 if(local!==`${parts[1]}T${parts[2]}`)throw invalid('Data nie istnieje albo przesunięcie nie zgadza się z czasem polskim w tym dniu.')
 return date.toISOString()
}
function checkSlot(db,slot){
 const start_at=instant(slot.start_at),end_at=instant(slot.end_at)
 if(end_at<=start_at)throw invalid('Koniec musi być późniejszy niż początek.')
 const byRef=new Map(activeResources(db).filter(row=>CLOUD_ID.test(String(row.cloud_id||''))).map(row=>[resourceRef(row),row])),bay=byRef.get(slot.bay_ref)
 if(bay?.resource_type!=='BAY')throw invalid('Nie ma takiego czynnego stanowiska. Odczytaj listę ponownie.')
 const conflicts=[]
 for(const name of new Set([slot.bay_ref,...(slot.resource_refs||[])])){
  const resource=byRef.get(name);if(!resource)throw invalid('Nie ma takiego czynnego zasobu. Odczytaj listę ponownie.')
  const problems=slotProblems(db,{start_at,end_at,resource}),codes=new Set([...(problems.capacityExceeded?['OCCUPIED']:[]),...problems.availability.map(issue=>issue.kind)])
  for(const code of codes)conflicts.push({code,resource_ref:name})
 }
 return {available:!conflicts.length,conflicts:conflicts.slice(0,MAX_CONFLICTS)}
}

module.exports={BridgeError,customerCandidate,vehicleCandidate,activeResources,resourceRef,text,cut,searchCustomers,searchVehicles,calendarResources,checkSlot,instant,ref,cloudIdOf,phones,fold}
