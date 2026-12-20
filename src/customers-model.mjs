// Klienci / auta: wyszukiwanie po stronie interfejsu (słowa w dowolnej kolejności,
// bez polskich znaków, rejestracja / VIN / telefon bez spacji).
const normalize=value=>String(value??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLocaleLowerCase('pl-PL').replaceAll('ł','l').replaceAll('ø','o').trim()
const compact=value=>value.replace(/[^a-z0-9]/g,'')

export function searchWords(query){return normalize(query).split(/\s+/).filter(Boolean)}

function matches(words,parts){
 if(!words.length)return true
 const text=normalize(parts.filter(value=>value!==null&&value!==undefined&&value!=='').join(' '))
 const packed=compact(text)
 return words.every(word=>{const key=compact(word);return text.includes(word)||(key.length>0&&packed.includes(key))})
}

export function vehiclesByCustomer(vehicles){
 const map=new Map()
 for(const vehicle of vehicles||[]){if(vehicle?.customer_id==null)continue;const key=String(vehicle.customer_id);if(!map.has(key))map.set(key,[]);map.get(key).push(vehicle)}
 return map
}

export function customerSearchText(customer,ownVehicles=[]){
 return [customer?.name,customer?.company,customer?.phone,customer?.email,customer?.nip,...ownVehicles.flatMap(vehicle=>[vehicle?.plate,vehicle?.vin,vehicle?.make,vehicle?.model])]
}

export function filterCustomers(customers,vehicles,query){
 const words=searchWords(query),list=customers||[]
 if(!words.length)return list
 const owned=vehiclesByCustomer(vehicles)
 return list.filter(customer=>matches(words,customerSearchText(customer,owned.get(String(customer?.id))||[])))
}

export function filterVehicles(vehicles,query){
 const words=searchWords(query),list=vehicles||[]
 if(!words.length)return list
 return list.filter(vehicle=>matches(words,[vehicle?.plate,vehicle?.vin,vehicle?.make,vehicle?.model,vehicle?.generation,vehicle?.engine,vehicle?.engine_code,vehicle?.customer]))
}

// Enter w polu wyszukiwania: otwiera rekord tylko gdy wynik jest jednoznaczny
// (jeden wynik albo dokładna rejestracja / VIN pojazdu bez spacji).
export function recordForEnter(rows,query,{exact=()=>[]}={}){
 const list=rows||[]
 if(!searchWords(query).length)return null
 if(list.length===1)return list[0]
 const key=compact(normalize(query))
 if(!key)return null
 const hits=list.filter(row=>exact(row).some(value=>value&&compact(normalize(value))===key))
 return hits.length===1?hits[0]:null
}

export function vehicleExactKeys(vehicle){return [vehicle?.plate,vehicle?.vin]}

export function countTitle(label,visible,total,searching){return searching?`${label} (${visible} z ${total})`:`${label} (${total})`}

export function loadErrorText(error){
 const text=String(error?.message||error||'').replace(/^Error invoking remote method '[^']+': (Error: )?/,'').trim()
 return text||'Nieznany błąd'
}
