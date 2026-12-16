// Należności: czyste funkcje (wyszukiwanie, wiek należności, filtry, sumy) — wspólne dla Windows i PWA.
const DAY=86400000
export const DEBTOR_OVERDUE_DAYS=30

const normalize=value=>String(value??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLocaleLowerCase('pl-PL').replaceAll('ł','l').trim()
const toNumber=value=>{const number=Number(value);return Number.isFinite(number)?number:0}
const round2=value=>Math.round(value*100)/100

// SQLite CURRENT_TIMESTAMP ('YYYY-MM-DD HH:MM:SS') jest w UTC; ISO ze strefą bez zmian; sama data = dzień lokalny.
export function parseDebtorTime(value){
 if(value===null||value===undefined||value==='')return null
 if(value instanceof Date)return Number.isFinite(value.getTime())?value:null
 const text=String(value).trim()
 let date=null
 if(/^\d{4}-\d{2}-\d{2}$/.test(text)){const [y,m,d]=text.split('-').map(Number);date=new Date(y,m-1,d)}
 else if(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(text))date=new Date(text.replace(' ','T')+'Z')
 else date=new Date(text)
 return Number.isFinite(date?.getTime())?date:null
}

// Liczba dni kalendarzowych (czas lokalny) od daty do teraz; przyszłość = 0.
export function daysSince(value,now=new Date()){
 const date=parseDebtorTime(value)
 if(!date)return null
 const start=new Date(date.getFullYear(),date.getMonth(),date.getDate()),today=new Date(now.getFullYear(),now.getMonth(),now.getDate())
 return Math.max(0,Math.round((today-start)/DAY))
}

export function dayCountLabel(days){
 if(days===null||days===undefined)return 'brak daty'
 if(days===0)return 'dziś'
 if(days===1)return '1 dzień'
 return `${days} dni`
}

const plural=(count,[one,few,many])=>{const n=Math.abs(Math.trunc(count)),tens=n%100,last=n%10;if(n===1)return one;if(last>=2&&last<=4&&(tens<12||tens>14))return few;return many}
export const ordersLabel=count=>`${count} ${plural(count,['zlecenie','zlecenia','zleceń'])}`

export function debtorRow(row,now=new Date()){
 const total=toNumber(row?.total),paid=toNumber(row?.paid)
 const balance=row?.balance!==undefined&&row?.balance!==null&&row?.balance!==''?toNumber(row.balance):Math.max(0,round2(total-paid))
 const released=row?.status==='WYDANE'||Boolean(row?.closed_at)
 const basis=released&&row?.closed_at?'release':'intake'
 const ageDays=daysSince(basis==='release'?row.closed_at:row?.opened_at,now)
 return {...row,total,paid,balance,released,ageBasis:basis,ageDays,overdue:basis==='release'&&ageDays!==null&&ageDays>DEBTOR_OVERDUE_DAYS}
}

export function prepareDebtors(rows,now=new Date()){return (rows||[]).filter(Boolean).map(row=>debtorRow(row,now)).filter(row=>row.balance>0.01)}

export function matchesDebtor(row,query){
 const words=normalize(query).split(/\s+/).filter(Boolean)
 if(!words.length)return true
 const text=normalize([row.id,row.customer,row.customer_name,row.phone,row.email,row.company,row.plate,row.vin,row.make,row.model,row.title].join(' '))
 const compact=text.replace(/[^a-z0-9]/g,'')
 return words.every(word=>{if(/^#\d+$/.test(word))return String(row.id)===word.slice(1);const bare=word.replace(/[^a-z0-9]/g,'');return text.includes(word)||Boolean(bare)&&compact.includes(bare)})
}

export const DEBTOR_FILTERS=[
 ['all','Wszystkie',()=>true],
 ['released','Auto wydane',row=>row.released],
 ['ready','Auto w warsztacie',row=>!row.released],
 ['overdue',`Wydane ponad ${DEBTOR_OVERDUE_DAYS} dni`,row=>row.overdue]
]

export function summarizeDebtors(rows){
 const sum=list=>round2(list.reduce((total,row)=>total+row.balance,0))
 const list=rows||[]
 return Object.fromEntries(DEBTOR_FILTERS.map(([id,,test])=>{const part=list.filter(test);return [id,{count:part.length,sum:sum(part)}]}))
}

export const DEBTOR_SORTS=[['balance','Najwyższe saldo'],['age','Najstarsze']]

export function filterDebtors(rows,{query='',filter='all',sort='balance'}={}){
 const test=(DEBTOR_FILTERS.find(([id])=>id===filter)||DEBTOR_FILTERS[0])[2]
 const age=row=>row.ageDays??-1
 const compare=sort==='age'?(a,b)=>age(b)-age(a)||b.balance-a.balance||a.id-b.id:(a,b)=>b.balance-a.balance||age(b)-age(a)||a.id-b.id
 return (rows||[]).filter(row=>test(row)&&matchesDebtor(row,query)).sort(compare)
}

export function debtorAgeText(row){
 if(row.ageDays===null)return row.released?'wydane, brak daty':'w warsztacie'
 if(row.ageBasis==='release')return row.ageDays===0?'wydane dziś':`wydane ${dayCountLabel(row.ageDays)} temu`
 const intake=row.ageDays===0?'przyjęte dziś':`przyjęte ${dayCountLabel(row.ageDays)} temu`
 return row.released?`${intake} (brak daty wydania)`:intake
}
