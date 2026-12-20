// Logika zakładki „Przypomnienia” w zleceniu – czysta, testowana w tests/service-reminder-model.test.mjs
export const DEFAULT_REMINDER_TITLE='Następna obsługa'
export const MILEAGE_STEP_DEFAULT=15000
export const DATE_PRESETS=[['6 mies.',6],['1 rok',12],['2 lata',24]]
export const MILEAGE_PRESETS=[10000,15000,30000]

const pad=value=>String(value).padStart(2,'0')
export function localDateKey(date=new Date()){return `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}`}
const validDateKey=value=>{const key=String(value||'').slice(0,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(key))return '';const [y,m,d]=key.split('-').map(Number),date=new Date(y,m-1,d);return date.getFullYear()===y&&date.getMonth()===m-1&&date.getDate()===d?key:''}

// dodaje miesiące do daty; 31.01 + 1 mies. -> 28/29.02 (ostatni dzień miesiąca zamiast przeskoku na marzec)
export function addMonthsKey(months,today=new Date()){
 const base=new Date(today.getFullYear(),today.getMonth(),today.getDate()),day=base.getDate()
 base.setDate(1);base.setMonth(base.getMonth()+months)
 const last=new Date(base.getFullYear(),base.getMonth()+1,0).getDate()
 base.setDate(Math.min(day,last))
 return localDateKey(base)
}

// „120 500”, „120500 km”, „120.500” -> 120500; puste -> null; śmieci -> NaN
export function parseMileage(value){
 if(value===null||value===undefined)return null
 const raw=String(value).trim().replace(/\s*km$/i,'')
 if(!raw)return null
 const compact=raw.replace(/[\s .]/g,'')
 return /^\d+$/.test(compact)?Number(compact):NaN
}

export const formatKm=value=>`${Math.round(Number(value)||0).toLocaleString('pl-PL')} km`
export function formatDateKey(value){const key=validDateKey(value);if(!key)return '';const [y,m,d]=key.split('-');return `${d}.${m}.${y}`}

export function pluralPl(count,one,few,many){const n=Math.abs(Number(count)||0),last=n%10,lastTwo=n%100;if(n===1)return one;if(last>=2&&last<=4&&(lastTwo<12||lastTwo>14))return few;return many}
export const remindersCountLabel=count=>`${count} ${pluralPl(count,'przypomnienie','przypomnienia','przypomnień')}`

export function emptyReminderDraft(currentMileage){
 const mileage=Number(currentMileage)||0
 return {title:DEFAULT_REMINDER_TITLE,due_date:'',due_mileage:mileage>0?String(mileage+MILEAGE_STEP_DEFAULT):'',note:''}
}

// Walidacja przed zapisem: errors blokują, warnings wymagają świadomego potwierdzenia
export function validateReminderDraft(draft,{currentMileage=0,today=new Date()}={}){
 const errors=[],warnings=[]
 const title=String(draft?.title||'').trim(),note=String(draft?.note||'').trim()
 const rawDate=String(draft?.due_date||'').trim(),dueDate=validDateKey(rawDate)
 const dueMileage=parseMileage(draft?.due_mileage)
 if(!title)errors.push('Wpisz, co przypomnieć (np. wymiana oleju).')
 if(rawDate&&!dueDate)errors.push('Data przypomnienia jest nieprawidłowa.')
 if(Number.isNaN(dueMileage))errors.push('Przebieg wpisz jako liczbę kilometrów, np. 150000.')
 if(!rawDate&&dueMileage===null)errors.push('Podaj datę lub przebieg – bez terminu przypomnienie nigdy się nie pojawi.')
 const current=Number(currentMileage)||0,todayKey=localDateKey(today)
 if(dueDate&&dueDate<todayKey)warnings.push(`Data ${formatDateKey(dueDate)} już minęła – przypomnienie od razu będzie po terminie.`)
 if(dueMileage!==null&&!Number.isNaN(dueMileage)&&current>0&&dueMileage<=current)warnings.push(`Przebieg ${formatKm(dueMileage)} nie jest większy niż obecny (${formatKm(current)}).`)
 return {ok:!errors.length,errors,warnings,data:{title,due_date:dueDate||null,due_mileage:Number.isNaN(dueMileage)?null:dueMileage,note}}
}

// Pilność liczona po stronie klienta, gdy backend (PWA) nie zwraca pola urgency – progi jak electron/service-reminders.cjs
export function reminderUrgency(row,{currentMileage=0,today=new Date()}={}){
 if(row?.status==='DONE')return 'DONE'
 if(['OVERDUE','SOON','PLANNED'].includes(row?.urgency))return row.urgency
 const todayKey=localDateKey(today),dueDate=validDateKey(row?.due_date),dueMileage=Number(row?.due_mileage||0),current=Number(row?.current_mileage||currentMileage||0)
 const days=dueDate?Math.round((new Date(`${dueDate}T12:00:00`)-new Date(`${todayKey}T12:00:00`))/86400000):null
 const kmLeft=dueMileage?dueMileage-current:null
 if((days!==null&&days<0)||(kmLeft!==null&&current>0&&kmLeft<=0))return 'OVERDUE'
 if((days!==null&&days<=30)||(kmLeft!==null&&current>0&&kmLeft<=1500))return 'SOON'
 return 'PLANNED'
}

export const URGENCY_LABELS={OVERDUE:'Po terminie',SOON:'Wkrótce',PLANNED:'Zaplanowane',DONE:'Wykonane'}

export function reminderDueText(row){
 const parts=[]
 const date=formatDateKey(row?.due_date)
 if(date)parts.push(date)
 if(Number(row?.due_mileage))parts.push(formatKm(row.due_mileage))
 return parts.length?parts.join(' lub '):'bez terminu'
}

export function sortReminders(rows,options={}){
 const rank={OVERDUE:0,SOON:1,PLANNED:2,DONE:3}
 return (rows||[]).map(row=>({...row,urgency:reminderUrgency(row,options)})).sort((a,b)=>rank[a.urgency]-rank[b.urgency]||String(validDateKey(a.due_date)||'9999-12-31').localeCompare(String(validDateKey(b.due_date)||'9999-12-31'))||(Number(a.due_mileage)||Infinity)-(Number(b.due_mileage)||Infinity)||String(b.id).localeCompare(String(a.id),undefined,{numeric:true}))
}

export const cleanApiError=error=>String(error?.message||error||'Nieznany błąd').replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'')
