// Ustawienia > Organizacja warsztatu: wersja robocza formularza stanowisk i godzin pracy.
// Zapisany format (app_settings workshop_layout_v1, electron/workshop-settings.cjs) się nie zmienia –
// model pilnuje tylko, żeby zapis nie gubił po cichu nazw stanowisk i ostrzegał przed „osieroceniem” wizyt.

export const MAX_BAYS=20
export const MAX_BAY_NAME=40
export const MIN_APPOINTMENT_MINUTES=15
export const MAX_APPOINTMENT_MINUTES=480

const clean=value=>String(value??'').replace(/\s+/g,' ').trim()
const key=value=>clean(value).toLocaleLowerCase('pl-PL')
const hour=value=>`${String(value).padStart(2,'0')}:00`

export const openingHourOptions=()=>Array.from({length:23},(_,h)=>({value:h,label:hour(h)}))
export const closingHourOptions=()=>Array.from({length:24},(_,i)=>({value:i+1,label:hour(i+1)}))

// Wersja robocza: każde stanowisko pamięta nazwę z zapisanej konfiguracji (from), żeby wykryć zmianę nazwy.
export function layoutToDraft(layout={}){
 const bays=(Array.isArray(layout.bays)?layout.bays:[]).map(name=>({name:String(name??''),from:String(name??'')}))
 return{
  bays:bays.length?bays:[{name:'Stanowisko 1',from:null}],
  spare:[],
  openingHour:Number.isFinite(Number(layout.openingHour))?Number(layout.openingHour):8,
  closingHour:Number.isFinite(Number(layout.closingHour))?Number(layout.closingHour):18,
  defaultAppointmentMinutes:String(layout.defaultAppointmentMinutes??60)
 }
}

export function draftToLayout(draft){
 return{
  bays:draft.bays.map(bay=>clean(bay.name)),
  openingHour:Number(draft.openingHour),
  closingHour:Number(draft.closingHour),
  defaultAppointmentMinutes:Number(draft.defaultAppointmentMinutes)
 }
}

const freshName=(bays,index)=>{
 const used=new Set(bays.map(bay=>key(bay.name)))
 for(let n=index+1;;n++){const name=`Stanowisko ${n}`;if(!used.has(key(name)))return name}
}

// Zmiana liczby stanowisk: zmniejszenie odkłada nazwy na bok, zwiększenie najpierw je przywraca
// (wcześniej wyczyszczenie pola liczby ustawiało 1 stanowisko i kasowało nazwy pozostałych).
export function setBayCount(draft,value){
 const count=Math.round(Number(value))
 if(String(value).trim()===''||!Number.isFinite(count)||count<1||count>MAX_BAYS)return draft
 let bays=[...draft.bays],spare=[...draft.spare]
 while(bays.length>count)spare.push(bays.pop())
 while(bays.length<count)bays.push(spare.length?spare.pop():{name:freshName(bays,bays.length),from:null})
 return{...draft,bays,spare}
}

export const addBay=draft=>draft.bays.length>=MAX_BAYS?draft:setBayCount(draft,draft.bays.length+1)

export function removeBay(draft,index){
 if(draft.bays.length<=1||index<0||index>=draft.bays.length)return draft
 return{...draft,bays:draft.bays.filter((_,i)=>i!==index)}
}

export function moveBay(draft,index,delta){
 const target=index+delta
 if(index<0||index>=draft.bays.length||target<0||target>=draft.bays.length)return draft
 const bays=[...draft.bays];[bays[index],bays[target]]=[bays[target],bays[index]]
 return{...draft,bays}
}

export const renameBay=(draft,index,name)=>({...draft,bays:draft.bays.map((bay,i)=>i===index?{...bay,name:String(name).slice(0,MAX_BAY_NAME)}:bay)})

// Powody blokady zapisu – electron normalizeWorkshopLayout po cichu usunąłby puste/powtórzone nazwy
// i poprawił godziny, więc pokazujemy je przed zapisem.
export function workshopLayoutIssues(draft){
 const issues=[],seen=new Map()
 draft.bays.forEach((bay,index)=>{
  const name=clean(bay.name)
  if(!name){issues.push(`Stanowisko ${index+1}: podaj nazwę.`);return}
  const k=key(name)
  if(seen.has(k))issues.push(`Nazwa „${name}” powtarza się (stanowiska ${seen.get(k)+1} i ${index+1}).`)
  else seen.set(k,index)
 })
 const open=Number(draft.openingHour),close=Number(draft.closingHour)
 if(!(close>open))issues.push(`Zamknięcie (${hour(close)}) musi być później niż otwarcie (${hour(open)}).`)
 const raw=String(draft.defaultAppointmentMinutes).trim(),minutes=Number(raw)
 if(!raw||!Number.isInteger(minutes)||minutes<MIN_APPOINTMENT_MINUTES||minutes>MAX_APPOINTMENT_MINUTES)
  issues.push(`Domyślna długość wizyty: podaj pełne minuty od ${MIN_APPOINTMENT_MINUTES} do ${MAX_APPOINTMENT_MINUTES}.`)
 return issues
}

export function isLayoutDirty(draft,saved){
 const a=draftToLayout(draft),b=draftToLayout(layoutToDraft(saved))
 return JSON.stringify(a)!==JSON.stringify(b)
}

// Nazwy z zapisanej konfiguracji, których nie będzie po zapisie (usunięte lub przemianowane).
// Wizyty (appointments.bay) i przypisania Hali są powiązane z nazwą tekstem, więc zostaną pod starą nazwą.
export function orphanedBays(saved,draft,{appointments=[],halaAssignments={},now=new Date()}={}){
 const next=new Set(draft.bays.map(bay=>clean(bay.name)))
 const renamed=new Map(draft.bays.filter(bay=>bay.from!=null&&clean(bay.from)!==clean(bay.name)).map(bay=>[clean(bay.from),clean(bay.name)]))
 const nowMs=now instanceof Date?now.getTime():Date.parse(now)
 const halaNames=new Set(Object.keys(halaAssignments||{}).map(clean))
 return(Array.isArray(saved?.bays)?saved.bays:[]).map(clean).filter(name=>name&&!next.has(name)).map(name=>({
  name,
  renamedTo:renamed.get(name)||'',
  appointments:appointments.filter(row=>clean(row.bay)===name&&row.status!=='ANULOWANY'&&Date.parse(row.end_at||row.start_at)>=nowMs).length,
  halaOrder:halaNames.has(name)
 }))
}

export function orphanWarning(item){
 const parts=[]
 if(item.appointments)parts.push(`${item.appointments} ${item.appointments===1?'zaplanowana wizyta':item.appointments%10>=2&&item.appointments%10<=4&&(item.appointments%100<12||item.appointments%100>14)?'zaplanowane wizyty':'zaplanowanych wizyt'}`)
 if(item.halaOrder)parts.push('przypisane zlecenie w Hali')
 if(!parts.length)return ''
 const what=item.renamedTo?`„${item.name}” → „${item.renamedTo}”`:`„${item.name}” (usuwane)`
 return `${what}: ${parts.join(', ')}. Po zapisie zostaną przy starej nazwie – przenieś je w Terminarzu lub Hali.`
}
