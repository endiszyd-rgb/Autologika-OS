// Czas z bazy danych -> czytelna data dla użytkownika.
//
// SQLite CURRENT_TIMESTAMP / datetime('now') zapisuje czas UTC jako tekst
// 'YYYY-MM-DD HH:MM:SS' bez strefy. Chromium traktuje taki tekst jako czas
// lokalny, więc wyświetlany czas był o 1 h (zima) / 2 h (lato) za wcześnie,
// a wypisany surowo wyglądał jak '2026-12-14 19:30:00'. PWA zapisuje ISO z 'Z'.
//
// Zasady parsowania (bez zgadywania formatu przez new Date(dowolny tekst)):
//  - 'YYYY-MM-DD HH:MM[:SS[.fff]]' (spacja, bez strefy)  -> UTC (format SQLite)
//  - ISO ze strefą ('...Z', '+01:00')                     -> jak zapisano
//  - 'YYYY-MM-DDTHH:MM[:SS]' bez strefy (datetime-local)  -> czas lokalny
//  - 'YYYY-MM-DD'                                         -> północ czasu lokalnego
//  - liczba (ms) lub Date                                 -> bez zmian
// Każdy inny tekst -> null (formatowanie zwraca wtedy tekst bez zmian).

const SQLITE_UTC=/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3})\d*)?)?$/
const ISO_ZONED=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/i
const LOCAL_DATETIME=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3})\d*)?)?$/
const LOCAL_DATE=/^(\d{4})-(\d{2})-(\d{2})$/

const valid=date=>Number.isNaN(date.getTime())?null:date
const inRange=([,y,mo,d,h=0,mi=0,s=0])=>{
 const month=+mo,day=+d,days=new Date(Date.UTC(+y,month,0)).getUTCDate()
 return month>=1&&month<=12&&day>=1&&day<=days&&+h<=23&&+mi<=59&&+(s||0)<=59
}
const ms=fraction=>fraction?Number(fraction.padEnd(3,'0')):0

export function parseDbTime(value){
 if(value==null||value==='')return null
 if(value instanceof Date)return valid(new Date(value.getTime()))
 if(typeof value==='number')return Number.isFinite(value)?valid(new Date(value)):null
 const text=String(value).trim()
 const m=SQLITE_UTC.exec(text)||LOCAL_DATETIME.exec(text)||LOCAL_DATE.exec(text)
 if(m&&!inRange(m))return null // '2026-13-45 99:99' nie przechodzi na inny dzień
 if(m&&SQLITE_UTC.test(text))return valid(new Date(Date.UTC(+m[1],+m[2]-1,+m[3],+m[4],+m[5],+(m[6]||0),ms(m[7]))))
 if(ISO_ZONED.test(text)){const [y,mo,d,h,mi,s]=text.match(/\d+/g).map(Number);return inRange([,y,mo,d,h,mi,s])?valid(new Date(text)):null}
 if(m&&LOCAL_DATETIME.test(text))return valid(new Date(+m[1],+m[2]-1,+m[3],+m[4],+m[5],+(m[6]||0),ms(m[7])))
 if(m)return valid(new Date(+m[1],+m[2]-1,+m[3]))
 return null
}

const formatters=new Map()
const formatter=timeZone=>{
 const key=timeZone||''
 if(!formatters.has(key))formatters.set(key,new Intl.DateTimeFormat('pl-PL',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',...(timeZone?{timeZone}:{})}))
 return formatters.get(key)
}
const parts=(date,timeZone)=>Object.fromEntries(formatter(timeZone).formatToParts(date).filter(p=>p.type!=='literal').map(p=>[p.type,p.value]))
const dayKey=p=>`${p.year}-${p.month}-${p.day}`

// '14.12.2026 20:30' albo 'dziś 20:30' / 'wczoraj 08:05' (względem now, w strefie timeZone
// lub lokalnej). Tekst, którego nie da się bezpiecznie odczytać, wraca bez zmian.
export function formatDbDateTime(value,{now=new Date(),timeZone,relative=true}={}){
 const date=parseDbTime(value)
 if(!date)return value==null?'':String(value)
 const p=parts(date,timeZone),time=`${p.hour}:${p.minute}`
 if(relative){
  const today=parseDbTime(now)
  if(today){
   const t=parts(today,timeZone)
   if(dayKey(t)===dayKey(p))return `dziś ${time}`
   // kalendarzowo (nie -24 h), żeby zmiana czasu letni/zimowy nie gubiła 'wczoraj'
   const y=new Date(Date.UTC(+t.year,+t.month-1,+t.day-1)),pad=n=>String(n).padStart(2,'0')
   if(`${y.getUTCFullYear()}-${pad(y.getUTCMonth()+1)}-${pad(y.getUTCDate())}`===dayKey(p))return `wczoraj ${time}`
  }
 }
 return `${p.day}.${p.month}.${p.year} ${time}`
}

// Wartość atrybutu dateTime elementu <time> (ISO UTC) lub '' gdy brak daty.
export const dbTimeIso=value=>parseDbTime(value)?.toISOString()||''
