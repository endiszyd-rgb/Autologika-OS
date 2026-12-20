// Autologika Care — czysta logika widoku przypomnień (bez React i bez API).
// Pilnowane reguły formularza: jawny wybór pojazdu (bez domyślnego „pierwszego z listy”),
// termin datą lub przebiegiem (inaczej przypomnienie nigdy nie stanie się pilne)
// oraz czytelne etykiety „za 5 dni” / „2 dni po terminie”.

export const searchKey=value=>String(value??'').trim().toLocaleLowerCase('pl-PL').normalize('NFD').replace(/[̀-ͯ]/g,'').replaceAll('ł','l').replaceAll('ø','o')
const compact=value=>searchKey(value).replace(/[^a-z0-9]/g,'')

const dayWord=n=>Math.abs(n)===1?'dzień':'dni'

// Względny opis terminu z days_remaining wyliczonego w electron/service-reminders.cjs.
export function careDayHint(daysRemaining){
 if(daysRemaining===null||daysRemaining===undefined||daysRemaining==='')return ''
 const days=Number(daysRemaining)
 if(!Number.isFinite(days))return ''
 if(days===0)return 'dziś'
 if(days===1)return 'jutro'
 if(days===-1)return 'wczoraj'
 return days>0?`za ${days} ${dayWord(days)}`:`${-days} ${dayWord(days)} po terminie`
}

export function careVehicleLabel(vehicle){
 if(!vehicle)return ''
 const name=[vehicle.make,vehicle.model].filter(Boolean).join(' ')||'Pojazd bez nazwy'
 return [vehicle.plate||'bez rej.',name].join(' — ')
}

// Wyszukiwanie pojazdu: wszystkie słowa w dowolnej kolejności; rejestracja/VIN także bez spacji.
export function filterCareVehicles(vehicles,query,limit=8){
 const list=Array.isArray(vehicles)?vehicles:[]
 const words=searchKey(query).split(/\s+/).filter(Boolean)
 if(!words.length)return list.slice(0,limit)
 const matches=list.filter(vehicle=>{
  const text=searchKey([vehicle.plate,vehicle.make,vehicle.model,vehicle.customer,vehicle.vin].filter(Boolean).join(' '))
  const ids=compact([vehicle.plate,vehicle.vin].filter(Boolean).join(' '))
  return words.every(word=>text.includes(word)||(compact(word)&&ids.includes(compact(word))))
 })
 const whole=compact(query)
 const exact=matches.filter(vehicle=>whole&&compact(vehicle.plate)===whole)
 return [...exact,...matches.filter(vehicle=>!exact.includes(vehicle))].slice(0,limit)
}

const pad=n=>String(n).padStart(2,'0')
const localKey=date=>`${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}`

// Data za N miesięcy (koniec miesiąca przycinany: 31.08 + 6 mies. = 28/29.02).
export function addMonthsKey(months,from=new Date()){
 const base=new Date(from.getFullYear(),from.getMonth(),from.getDate(),12)
 const target=new Date(base.getFullYear(),base.getMonth()+Number(months),1,12)
 const lastDay=new Date(target.getFullYear(),target.getMonth()+1,0).getDate()
 target.setDate(Math.min(base.getDate(),lastDay))
 return localKey(target)
}

export function mileagePreset(vehicle,distance=15000){
 const current=Number(vehicle?.mileage)
 if(!Number.isFinite(current)||current<=0)return null
 return Math.round((current+Number(distance))/1000)*1000
}

// Walidacja przed zapisem; komunikat w języku warsztatu, null = można zapisać.
export function careDraftProblem(draft,vehicle,today=new Date()){
 if(!draft?.vehicle_id||!vehicle)return 'Wybierz pojazd, którego dotyczy przypomnienie.'
 if(!String(draft.title||'').trim())return 'Podaj, co przypomnieć (np. serwis olejowy).'
 const hasDate=Boolean(String(draft.due_date||'').trim())
 const hasMileage=String(draft.due_mileage??'').trim()!==''
 if(!hasDate&&!hasMileage)return 'Podaj datę lub przebieg — bez nich przypomnienie nigdy nie stanie się pilne.'
 if(hasMileage){
  const mileage=Number(draft.due_mileage)
  if(!Number.isFinite(mileage)||mileage<=0)return 'Przebieg musi być dodatnią liczbą kilometrów.'
  const current=Number(vehicle.mileage)
  if(Number.isFinite(current)&&current>0&&mileage<=current)return `Przebieg musi być wyższy niż aktualny stan licznika (${current.toLocaleString('pl-PL')} km).`
 }
 if(hasDate&&String(draft.due_date).slice(0,10)<localKey(today))return 'Data przypomnienia jest już w przeszłości.'
 return null
}

// Enter w wyszukiwarce pojazdu: wybiera jedyny wynik albo dokładnie pasującą rejestrację.
export function careVehicleEnterPick(results,query){
 if(!Array.isArray(results)||!results.length)return null
 if(results.length===1)return results[0]
 const whole=compact(query)
 return whole&&compact(results[0].plate)===whole?results[0]:null
}

// Komunikat błędu z IPC bez technicznego prefiksu Electron.
export const careErrorText=error=>String(error?.message||error||'Nieznany błąd').replace(/^Error invoking remote method '[^']+': Error:\s*/,'')
