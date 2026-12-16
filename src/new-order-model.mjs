// Logika okna „Nowe zlecenie” (NewOrderV2 w src/main.jsx) – bez Reacta, testowana w tests/new-order-model.test.mjs.

export const VEHICLE_LIST_LIMIT=60

const normalize=value=>String(value??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLocaleLowerCase('pl-PL').replaceAll('ł','l').trim()
const compact=value=>normalize(value).replace(/[^a-z0-9]/g,'')

export function searchWords(query){return normalize(query).split(/\s+/).filter(Boolean)}

function vehicleText(vehicle,owner){
 return normalize([vehicle?.plate,vehicle?.vin,vehicle?.make,vehicle?.model,vehicle?.generation,vehicle?.engine,vehicle?.engine_code,vehicle?.year,vehicle?.customer,owner?.name,owner?.company,owner?.phone,owner?.email].filter(value=>value!=null&&value!=='').join(' '))
}

// Słowa w dowolnej kolejności, bez polskich znaków; rejestracja, VIN i telefon także bez spacji/myślników.
export function filterVehicles(vehicles,query,customers=[]){
 const rows=Array.isArray(vehicles)?vehicles:[],words=searchWords(query)
 if(!words.length)return rows
 const owners=new Map((customers||[]).map(customer=>[String(customer.id),customer]))
 return rows.filter(vehicle=>{
  const text=vehicleText(vehicle,owners.get(String(vehicle?.customer_id))),flat=text.replace(/[^a-z0-9]/g,'')
  return words.every(word=>{const bare=word.replace(/[^a-z0-9]/g,'');return text.includes(word)||(bare&&flat.includes(bare))})
 })
}

// Enter w polu wyszukiwania: jedyny wynik albo dokładnie pasująca rejestracja/VIN; w innym wypadku nic.
export function vehicleForEnter(rows,query){
 const list=Array.isArray(rows)?rows:[]
 if(list.length===1)return list[0]
 const wanted=compact(query)
 if(!wanted)return null
 const exact=list.filter(vehicle=>compact(vehicle?.plate)===wanted||compact(vehicle?.vin)===wanted)
 return exact.length===1?exact[0]:null
}

export function pluralPolish(count,one,few,many){
 const n=Math.abs(Math.trunc(Number(count)||0))
 if(n===1)return one
 const last=n%10,lastTwo=n%100
 return last>=2&&last<=4&&(lastTwo<12||lastTwo>14)?few:many
}

export function vehicleCountLabel(count){const n=Math.max(0,Math.trunc(Number(count)||0));return `${n} ${pluralPolish(n,'pojazd','pojazdy','pojazdów')}`}

const blank=value=>!String(value??'').trim()
const negative=value=>!blank(value)&&!(Number(String(value).replace(',','.'))>=0)

// Powody, dla których „Utwórz zlecenie” jest wyłączone – pokazywane użytkownikowi zamiast samego szarego przycisku.
export function newOrderBlockers({mode='existing',ownerMode='existing',order={},vehicle={},customer={},activeOrder=null,allowDuplicate=false}={}){
 const blockers=[]
 if(mode==='existing'){
  if(blank(order.vehicle_id))blockers.push('Wybierz pojazd z listy')
 }else{
  if(ownerMode==='existing'){if(blank(vehicle.customer_id))blockers.push('Wybierz właściciela pojazdu')}
  else if(blank(customer.name))blockers.push('Podaj imię lub firmę nowego klienta')
  if(blank(vehicle.make))blockers.push('Wybierz markę pojazdu')
  if(blank(vehicle.plate)&&blank(vehicle.vin))blockers.push('Podaj numer rejestracyjny lub VIN')
 }
 if(blank(order.title))blockers.push('Podaj tytuł zlecenia')
 if(negative(order.diagnosis_limit))blockers.push('Limit diagnostyki nie może być ujemny')
 if(negative(order.labor_rate))blockers.push('Stawka zł/h nie może być ujemna')
 if(mode==='existing'&&activeOrder&&!allowDuplicate)blockers.push(`Auto ma aktywne zlecenie #${activeOrder.id} – otwórz je albo potwierdź drugie zlecenie`)
 return blockers
}
