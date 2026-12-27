import {formatDbDateTime,parseDbTime} from './db-time.mjs'

const DATE_ONLY=/^\d{4}-\d{2}-\d{2}$/
// Czas z bazy (UTC bez strefy, ISO z telefonu albo sama data) w czasie lokalnym warsztatu.
export const dbDateTime=(value,options={})=>{const text=formatDbDateTime(value,{relative:false,...options});return typeof value==='string'&&DATE_ONLY.test(value.trim())?text.slice(0,10):text}
export const dbDate=(value,options={})=>parseDbTime(value)?formatDbDateTime(value,{...options,relative:false}).slice(0,10):value==null?'':String(value)

// Najnowsze na górze według chwili zdarzenia. Porównanie tekstów mieszało 'RRRR-MM-DD GG:MM' z 'RRRR-MM-DDTGG:MMZ'.
export function sortTimeline(events=[]){
 return events.map((event,index)=>({event,index,at:parseDbTime(event.created_at)?.getTime()??-Infinity})).sort((a,b)=>a.at===b.at?a.index-b.index:b.at-a.at).map(x=>x.event)
}
