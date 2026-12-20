export function addDays(date, count) { const result=new Date(date); result.setDate(result.getDate()+count); return result }
export function startOfWeek(date) { const result=new Date(date); result.setHours(0,0,0,0); return addDays(result,-((result.getDay()+6)%7)) }
export function dayKey(date) { const d=new Date(date); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}` }
export function localInput(date) { const d=new Date(date); return `${dayKey(d)}T${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}` }
export function onDay(row,date) { const start=new Date(date); start.setHours(0,0,0,0); return new Date(row.start_at)<addDays(start,1)&&new Date(row.end_at)>start }
export function segmentOnDay(row,date) {
 const dayStart=new Date(date);dayStart.setHours(0,0,0,0)
 const dayEnd=addDays(dayStart,1),start=new Date(row.start_at),end=new Date(row.end_at)
 const clippedStart=new Date(Math.max(start.getTime(),dayStart.getTime())),clippedEnd=new Date(Math.min(end.getTime(),dayEnd.getTime()))
 return {start:clippedStart,end:clippedEnd,continuesBefore:start<dayStart,continuesAfter:end>dayEnd,endsAtDayBoundary:clippedEnd.getTime()===dayEnd.getTime(),minutes:Math.max(0,Math.round((clippedEnd-clippedStart)/60000))}
}
export function moveToDay(row,day) { const start=new Date(row.start_at),target=new Date(day); target.setHours(start.getHours(),start.getMinutes(),0,0); return {...row,start_at:target.toISOString(),end_at:new Date(target.getTime()+new Date(row.end_at).getTime()-start.getTime()).toISOString()} }
export function overlappingAppointments(rows,candidate) {
 if(!candidate||['ANULOWANY','ZAKONCZONY'].includes(candidate.status))return []
 const start=new Date(candidate.start_at),end=new Date(candidate.end_at)
 if(!candidate.bay||!Number.isFinite(start.getTime())||!Number.isFinite(end.getTime())||end<=start)return []
 return rows.filter(row=>
  row.id!==candidate.id&&
  !['ANULOWANY','ZAKONCZONY'].includes(row.status)&&
  row.bay===candidate.bay&&
  start<new Date(row.end_at)&&new Date(row.start_at)<end
 )
}
export function conflicts(rows) {
 const result=new Set()
 for(const row of rows)for(const overlap of overlappingAppointments(rows,row)){result.add(row.id);result.add(overlap.id)}
 return result
}
export function dayLoad(rows,date,{bays=[],openingHour=8,closingHour=18}={}) {
 const dayStart=new Date(date);dayStart.setHours(0,0,0,0)
 const open=Number(openingHour),close=Number(closingHour)
 const from=new Date(dayStart),to=new Date(dayStart)
 from.setHours(Number.isFinite(open)?open:8,0,0,0);to.setHours(Number.isFinite(close)?close:18,0,0,0)
 const bayCount=Math.max(0,Array.isArray(bays)?new Set(bays.filter(Boolean)).size:Number(bays)||0)
 const capacityMinutes=to>from?Math.round((to-from)/60000)*bayCount:0
 const minutes=(rows||[]).reduce((sum,row)=>{
  if(row?.status==='ANULOWANY')return sum
  const start=Math.max(new Date(row.start_at).getTime(),from.getTime()),end=Math.min(new Date(row.end_at).getTime(),to.getTime())
  return Number.isFinite(start)&&Number.isFinite(end)&&end>start?sum+Math.round((end-start)/60000):sum
 },0)
 const ratio=capacityMinutes?minutes/capacityMinutes:0
 return {minutes,capacityMinutes,ratio,level:!capacityMinutes?'none':ratio>=1?'full':ratio>=.75?'busy':'free'}
}
const searchText=value=>String(value??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLocaleLowerCase('pl-PL').replaceAll('ł','l')
export function matchesScheduleSearch(row,query) {
 const words=searchText(query).split(/\s+/).filter(Boolean)
 if(!words.length)return true
 const text=searchText([row?.title,row?.plate,row?.vin,row?.make,row?.model,row?.customer,row?.phone,row?.order_title,row?.work_summary,row?.bay,row?.order_id?`#${row.order_id}`:''].filter(x=>x!=null).join(' '))
 const compact=text.replace(/[^a-z0-9]/g,'')
 return words.every(word=>{const bare=word.replace(/[^a-z0-9]/g,'');return text.includes(word)||(bare&&compact.includes(bare))})
}
export function visitCountLabel(count) {
 const n=Math.abs(Math.trunc(Number(count)||0)),last=n%10,lastTwo=n%100
 return `${n} ${n===1?'wizyta':last>=2&&last<=4&&(lastTwo<12||lastTwo>14)?'wizyty':'wizyt'}`
}
export function shiftByDays(row,count) {
 const start=new Date(row.start_at)
 if(!Number.isFinite(start.getTime())||!Number.isFinite(new Date(row.end_at).getTime()))return null
 return moveToDay(row,addDays(start,count))
}
