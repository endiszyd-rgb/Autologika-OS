const clean=value=>String(value||'').replace(/ł/g,'l').replace(/Ł/g,'L').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim()

export function vehicleLabel(vehicle={}){
  const identity=[vehicle.make,vehicle.model,vehicle.generation,vehicle.year].filter(Boolean).join(' ')
  const engine=[vehicle.engine,vehicle.engine_code].filter(Boolean).join(' · ')
  return `${vehicle.plate||'bez rejestracji'} · ${identity||'pojazd bez opisu'}${engine?` · ${engine}`:''}`
}

export function oeNumbers(value){
  return [...new Set(String(value||'').split(/[\n,;|]+/).map(x=>x.trim()).filter(x=>/^[A-Z0-9][A-Z0-9 .\/-]{3,30}$/i.test(x)))]
}

export function vehiclePartScore(part={},vehicle={}){
  const fitment=clean(part.vehicle_fitment)
  if(!fitment)return 0
  const make=clean(vehicle.make),model=clean(vehicle.model),generation=clean(vehicle.generation),engine=clean(vehicle.engine),code=clean(vehicle.engine_code)
  if(!make||!fitment.includes(make))return 0
  let score=10
  if(model&&fitment.includes(model))score+=30
  if(generation&&fitment.includes(generation))score+=15
  if(engine&&fitment.includes(engine))score+=10
  if(code&&fitment.includes(code))score+=20
  return score
}

const words=value=>clean(value).split(' ').filter(Boolean)

// Każde słowo zapytania musi wystąpić w danych części (dowolna kolejność, bez polskich znaków).
// Numery porównujemy też bez spacji/kresek: "W 712 95" = "W712/95", "5Q0411315A" = "5Q0 411 315 A".
export function partMatchesQuery(part={},query=''){
  const needle=words(query)
  if(!needle.length)return true
  const text=clean(`${part.name||''} ${part.part_no||''} ${part.brand||''} ${part.cross_numbers||''} ${part.barcode||''}`)
  const compactText=text.replace(/ /g,'')
  const compactNeedle=needle.join('')
  if(compactNeedle.length>=3&&compactText.includes(compactNeedle))return true
  return needle.every(word=>text.includes(word)||(word.length>=3&&compactText.includes(word)))
}

// Bez zapytania: tylko części dopasowane do pojazdu. Z zapytaniem dodatkowo części uniwersalne
// (bez opisu dopasowania, np. oleje, żarówki) – po dopasowanych. Części opisane dla innego auta pozostają ukryte.
export function matchingVehicleParts(parts,vehicle,query=''){
  const hasQuery=words(query).length>0
  return (Array.isArray(parts)?parts:[]).map(part=>({part,score:vehiclePartScore(part,vehicle||{}),universal:!clean(part?.vehicle_fitment)}))
    .filter(x=>(x.score>0||(hasQuery&&x.universal))&&partMatchesQuery(x.part,query))
    .sort((a,b)=>b.score-a.score||String(a.part.name).localeCompare(String(b.part.name),'pl'))
    .map(x=>x.part)
}
