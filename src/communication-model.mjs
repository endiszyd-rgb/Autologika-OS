// Logika zakładki „Kontakt” w Centrum zlecenia (Windows i PWA) – bez Reacta, testowana w tests/communication-model.test.mjs
export const CHANNELS=['TELEFON','SMS','EMAIL','OSOBISCIE']
export const CHANNEL_LABELS={TELEFON:'Telefon',SMS:'SMS',EMAIL:'E-mail',OSOBISCIE:'Osobiście'}

// Ten sam filtr co electron/main.cjs system:openPhone/openSms – pusty wynik = przycisk nie ma czego otworzyć
export function phoneDigits(phone){return String(phone??'').replace(/[^\d+]/g,'')}
export function hasPhone(phone){return phoneDigits(phone).replace(/\D/g,'').length>=6}

export function cleanApiError(reason){
 return String(reason?.message||reason||'nieznany błąd').replace(/^Error invoking remote method '[^']+':\s*/,'').replace(/^Error:\s*/,'').trim()||'nieznany błąd'
}

const pad=value=>String(value).padStart(2,'0')
const validDate=date=>date instanceof Date&&!Number.isNaN(date.getTime())?date:null
// Date normalizuje 10:60 do 11:00 – zakres sprawdzamy przed utworzeniem daty
const validClock=(h,mi,s)=>+h<=23&&+mi<=59&&+s<=59

// SQLite CURRENT_TIMESTAMP („2026-12-15 17:05:00”) jest w UTC; ISO ze strefą (PWA) bez zmian;
// „2026-12-15T18:30” z pola datetime-local (termin odpowiedzi) oraz sama data – czas lokalny.
// Domyślnie nieistniejąca godzina lokalna (luka zmiany czasu, np. 29.03 02:30 w Polsce) = null – walidacja nowego wpisu.
// {strictLocal:false} – odczyt już zapisanych rekordów: taka godzina przesuwa się jak w Date (02:30 -> 03:30), zamiast znikać.
export function parseContactTime(value,{strictLocal=true}={}){
 if(value instanceof Date)return validDate(new Date(value.getTime()))
 const text=String(value??'').trim()
 if(!text)return null
 let match=text.match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/)
 if(match){
  const[,y,mo,d,h,mi,s='0']=match
  if(!validClock(h,mi,s))return null
  const date=new Date(Date.UTC(+y,+mo-1,+d,+h,+mi,+s))
  return date.getUTCFullYear()===+y&&date.getUTCMonth()===+mo-1&&date.getUTCDate()===+d?date:null
 }
 match=text.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?$/)
 if(match){
  const[,y,mo,d,h='0',mi='0',s='0']=match
  if(!validClock(h,mi,s))return null
  const date=new Date(+y,+mo-1,+d,+h,+mi,+s)
  if(date.getFullYear()!==+y||date.getMonth()!==+mo-1||date.getDate()!==+d)return null
  return !strictLocal||(date.getHours()===+h&&date.getMinutes()===+mi&&date.getSeconds()===+s)?date:null
 }
 match=text.match(/^\d{4}-\d{2}-\d{2}T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/i)
 if(match){
  const [y,mo,d]=text.slice(0,10).split('-').map(Number)
  const calendar=new Date(0)
  calendar.setUTCFullYear(y,mo-1,d)
  if(calendar.getUTCFullYear()!==y||calendar.getUTCMonth()!==mo-1||calendar.getUTCDate()!==d)return null
  return validClock(match[1],match[2],match[3]||'0')?validDate(new Date(text)):null
 }
 return null
}

const dayKey=date=>`${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
const storedTime=value=>parseContactTime(value,{strictLocal:false})
export function formatContactTime(value,now=new Date()){
 const date=storedTime(value)
 if(!date)return ''
 const time=`${pad(date.getHours())}:${pad(date.getMinutes())}`
 const today=new Date(now.getFullYear(),now.getMonth(),now.getDate())
 const yesterday=new Date(today.getFullYear(),today.getMonth(),today.getDate()-1)
 const tomorrow=new Date(today.getFullYear(),today.getMonth(),today.getDate()+1)
 if(dayKey(date)===dayKey(today))return `dziś ${time}`
 if(dayKey(date)===dayKey(yesterday))return `wczoraj ${time}`
 if(dayKey(date)===dayKey(tomorrow))return `jutro ${time}`
 return `${pad(date.getDate())}.${pad(date.getMonth()+1)}.${date.getFullYear()} ${time}`
}

export function contactTimeIso(value){const date=parseContactTime(value);return date?date.toISOString():undefined}

// Termin odpowiedzi do pola datetime-local: lokalne „RRRR-MM-DDTHH:MM”
export function localInputValue(date){return `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`}
export function replyPreset(kind,now=new Date()){
 if(kind==='2h')return localInputValue(new Date(now.getTime()+2*3600000))
 const days=kind==='tomorrow'?1:kind==='2days'?2:0
 return localInputValue(new Date(now.getFullYear(),now.getMonth(),now.getDate()+days,9,0))
}
export const REPLY_PRESETS=[['2h','za 2 godz.'],['tomorrow','jutro 9:00'],['2days','pojutrze 9:00']]

export function fillTemplate(body,order={},formatMoney=value=>String(value??'')){
 const car=`${order.make||''} ${order.model||''}`.trim()
 const firstName=String(order.customer||'').trim().split(/\s+/)[0]||''
 return String(body||'')
  .replaceAll('{auto}',car)
  .replaceAll('{rej}',order.plate||'')
  .replaceAll('{kwota}',formatMoney(order.total))
  .replaceAll('{imie}',firstName)
}

export function emptyContactDraft(order={}){
 return {direction:'OUT',channel:'SMS',message:'',contact_name:order.customer||'',needs_reply:false,reply_due_at:''}
}

export function validateContactDraft(draft={},{now=new Date()}={}){
 const errors=[],warnings=[]
 const message=String(draft.message||'').trim()
 const needsReply=Boolean(draft.needs_reply)
 const due=needsReply?String(draft.reply_due_at||'').trim():''
 if(!message)errors.push('Wpisz treść kontaktu – co ustalono, wysłano lub odebrano.')
 if(!CHANNELS.includes(draft.channel))errors.push('Wybierz kanał kontaktu.')
 if(due){
  const date=parseContactTime(due)
  if(!date)errors.push('Termin odpowiedzi ma nieprawidłową datę.')
  else if(date.getTime()<now.getTime())warnings.push(`Termin odpowiedzi (${formatContactTime(due,now)}) już minął – kontakt od razu trafi do „Do uwagi”.`)
 }
 return {
  ok:!errors.length,errors,warnings,
  data:{direction:draft.direction==='IN'?'IN':'OUT',channel:draft.channel,message,contact_name:String(draft.contact_name||'').trim(),needs_reply:needsReply,reply_due_at:due}
 }
}

export function replyState(row={},now=new Date()){
 if(!row.needs_reply)return {pending:false,overdue:false,label:''}
 if(row.resolved)return {pending:false,overdue:false,label:'zamknięte'}
 const due=storedTime(row.reply_due_at)
 if(!due)return {pending:true,overdue:false,label:'oczekujemy odpowiedzi'}
 const overdue=due.getTime()<now.getTime()
 return {pending:true,overdue,label:`${overdue?'termin minął':'odpowiedź do'} ${formatContactTime(row.reply_due_at,now)}`}
}

export function sortContacts(rows=[]){
 return [...(rows||[])].sort((a,b)=>(storedTime(b.created_at)?.getTime()||0)-(storedTime(a.created_at)?.getTime()||0)||Number(b.id||0)-Number(a.id||0))
}

export function pendingRepliesLabel(count){
 const n=Number(count)||0,lastTwo=n%100,last=n%10
 if(n===1)return '1 kontakt czeka na odpowiedź'
 if(last>=2&&last<=4&&!(lastTwo>=12&&lastTwo<=14))return `${n} kontakty czekają na odpowiedź`
 return `${n} kontaktów czeka na odpowiedź`
}

// Zapis i odświeżenie listy to dwa kroki: błąd odświeżenia po udanym zapisie nie może wyglądać jak niezapisany kontakt
export async function saveThenReload(save,reload){
 const result=await save()
 try{await reload();return {saved:true,result,refreshError:null}}
 catch(reason){return {saved:true,result,refreshError:cleanApiError(reason)}}
}
