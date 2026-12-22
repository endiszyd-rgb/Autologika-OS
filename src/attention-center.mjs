const META={
 WAIT:{group:'WAITING',label:'Oczekiwanie',tone:'warning',rank:3},
 REPLY:{group:'CONTACT',label:'Kontakt',tone:'warning',rank:2},
 PART_LATE:{group:'PARTS',label:'Spóźniona część',tone:'critical',rank:0},
 APPROVAL:{group:'DECISIONS',label:'Decyzja klienta',tone:'decision',rank:2},
 VEHICLE_FINDING:{group:'VEHICLE',label:'Stan pojazdu',tone:'warning',rank:1},
 CLAIM:{group:'CLAIMS',label:'Szkoda OC/AC',tone:'warning',rank:2}
}

export function attentionMeta(row={}){
 const base=META[row.kind]||{group:'OTHER',label:'Inne',tone:'neutral',rank:4}
 if(row.kind==='VEHICLE_FINDING'&&row.severity==='CRITICAL')return {...base,tone:'critical',rank:0}
 if(row.kind==='CLAIM'&&row.severity==='HIGH')return {...base,tone:'critical',rank:0}
 if(row.kind==='APPROVAL'&&row.text==='DECLINED')return {...base,tone:'critical',rank:1}
 if(row.kind==='APPROVAL'&&row.text==='APPROVED')return {...base,tone:'positive',rank:2}
 return base
}

const normalize=value=>String(value??'').toLocaleLowerCase('pl-PL').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ł/g,'l')
const compact=value=>normalize(value).replace(/[^a-z0-9]/g,'')

const WAIT_NAMES={KLIENT:'Czekamy na klienta',CZESCI:'Czekamy na części',DECYZJA:'Czekamy na decyzję'}
const SEVERITY={CRITICAL:'KRYTYCZNE',HIGH:'WAŻNE'}

// Human readable message of an attention row (same wording as the list).
export function attentionText(row={},money=value=>String(value??0)){
 const note=row.note?' · '+row.note:''
 if(row.kind==='WAIT')return WAIT_NAMES[row.text]||String(row.text||'')
 if(row.kind==='CLAIM')return String(row.text||'')
 if(row.kind==='REPLY')return 'Oczekujemy odpowiedzi: '+String(row.text||'')
 if(row.kind==='APPROVAL')return (row.text==='APPROVED'?'✓ Klient zaakceptował ':'× Klient odrzucił ')+money(row.amount||0)+note
 if(row.kind==='VEHICLE_FINDING')return (SEVERITY[row.severity]||'DO KONTROLI')+' · '+String(row.text||'')+note
 return 'Spóźniona część: '+String(row.text||'')
}

// SQLite CURRENT_TIMESTAMP ('YYYY-MM-DD HH:MM:SS') is UTC; values with an explicit zone are kept;
// datetime-local values without zone ('YYYY-MM-DDTHH:MM', e.g. part ETA) and plain dates are local.
export function attentionTime(value){
 if(value instanceof Date)return Number.isFinite(value.getTime())?value.getTime():NaN
 const text=String(value??'').trim();if(!text)return NaN
 let m=text.match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/)
 if(m){const t=Date.UTC(+m[1],m[2]-1,+m[3],+m[4],+m[5],+(m[6]||0),+String(m[7]||0).padEnd(3,'0'));return new Date(t).getUTCDate()===+m[3]?t:NaN}
 m=text.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?$/)
 if(m){const d=new Date(+m[1],m[2]-1,+m[3],+(m[4]||0),+(m[5]||0),+(m[6]||0));return d.getDate()===+m[3]?d.getTime():NaN}
 if(!/[zZ]$|[+-]\d{2}:?\d{2}$/.test(text))return NaN
 return Date.parse(text)
}

function searchHaystack(row,money){
 const words=[row.plate,row.title,row.text,row.note,row.severity,row.customer,row.make,row.model,attentionText(row,money),attentionMeta(row).label]
 return {text:normalize(words.join(' ')),compact:compact(words.join(' ')),order:row.order_id!=null?String(row.order_id):''}
}

// Every word must match (any order, no Polish diacritics); plates/phones match without spaces; '#12' = order number.
export function attentionMatches(row,query,money){
 const words=normalize(query).split(/\s+/).filter(Boolean);if(!words.length)return true
 const hay=searchHaystack(row,money)
 return words.every(word=>{
  if(/^#\d+$/.test(word))return hay.order===word.slice(1)
  if(hay.text.includes(word))return true
  const c=compact(word);return c.length>=2&&hay.compact.includes(c)
 })
}

export function filterAttention(rows,{group='ALL',query='',money}={}){
 const time=row=>{const t=attentionTime(row.created_at);return Number.isFinite(t)?t:Infinity}
 return [...(rows||[])].filter(row=>group==='ALL'||attentionMeta(row).group===group).filter(row=>attentionMatches(row,query,money)).sort((a,b)=>attentionMeta(a).rank-attentionMeta(b).rank||time(a)-time(b))
}

export function pluralPl(count,one,few,many){
 const n=Math.abs(Math.trunc(Number(count)||0)),last=n%10,lastTwo=n%100
 if(n===1)return one
 return last>=2&&last<=4&&(lastTwo<12||lastTwo>14)?few:many
}

export function visibleLabel(visible,total){
 const v=Number(visible||0),t=Number(total||0)
 if(v===t)return `${v} ${pluralPl(v,'sprawa','sprawy','spraw')}`
 return `${v} z ${t} ${pluralPl(t,'sprawy','spraw','spraw')}`
}

export function attentionStats(rows=[]){
 return rows.reduce((stats,row)=>{const meta=attentionMeta(row);stats.total++;stats[meta.group]=(stats[meta.group]||0)+1;if(meta.tone==='critical')stats.critical++;return stats},{total:0,critical:0,WAITING:0,CONTACT:0,PARTS:0,DECISIONS:0,VEHICLE:0})
}

export function ageLabel(value,now=Date.now()){
 const time=attentionTime(value);if(!Number.isFinite(time))return 'bez daty'
 const minutes=Math.max(0,Math.floor((now-time)/60000))
 if(minutes<1)return 'przed chwilą'
 if(minutes<60)return `${minutes} min temu`
 const hours=Math.floor(minutes/60);if(hours<24)return `${hours} godz. temu`
 const days=Math.floor(hours/24);return `${days} ${pluralPl(days,'dzień','dni','dni')} temu`
}

export function attentionHeadline(value){
 const count=Number(value||0),last=count%10,lastTwo=count%100
 if(count===0)return 'Warsztat jest pod kontrolą'
 if(count===1)return '1 sprawa wymaga reakcji'
 if(last>=2&&last<=4&&(lastTwo<12||lastTwo>14))return `${count} sprawy wymagają reakcji`
 return `${count} spraw wymaga reakcji`
}
