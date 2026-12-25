// Odsetki ustawowe za opóźnienie (art. 481 § 2 k.c.: stopa referencyjna NBP + 5,5 p.p.) od niewypłaconej części szkody.
// Kwota jest wyliczeniem pomocniczym. Podstawę i datę początkową do pisma potwierdza prawnik.
const {round,isDay,addDays,dayDiff,localDay,claimMoney,payoutDeadline}=require('./model.cjs')
// Wysokość ogłasza Minister Sprawiedliwości w Monitorze Polskim. Ostatnia pozycja: M.P. 2026 poz. 367.
// Nowszą stawkę dopisuje się w „Stawki i wzory”, bez aktualizacji programu.
const INTEREST_RATES=[['2022-01-05',7.75],['2022-02-09',8.25],['2022-03-09',9],['2022-04-07',10],['2022-05-06',10.75],['2022-06-09',11.5],['2022-07-08',12],['2022-09-08',12.25],['2023-09-07',11.5],['2023-10-05',11.25],['2025-05-08',10.75],['2025-07-03',10.5],['2025-09-04',10.25],['2025-10-09',10],['2025-11-06',9.75],['2025-12-04',9.5],['2026-03-05',9.25]].map(([from,rate])=>({from,rate}))
function interestRates(own=[]){
 const map=new Map(INTEREST_RATES.map(r=>[r.from,r]))
 for(const r of own)map.set(r.from,{...r,own:true})
 return[...map.values()].sort((a,b)=>a.from<b.from?-1:1)
}
// Odsetki należą się za każdy dzień po terminie, razem z dniem zapłaty. Rok liczymy jako 365 dni.
// Wpłaty zmniejszają należność główną; nie zaliczamy ich najpierw na odsetki.
function lateInterest(detail,{until=localDay(),rates=[]}={}){
 const deadline=payoutDeadline(detail.claim),{claimed}=claimMoney(detail),empty=reason=>({total:null,days:0,periods:[],reason})
 if(!deadline.date)return empty(deadline.note)
 if(claimed==null)return empty('Dodaj kosztorys warsztatu albo fakturę.')
 const start=addDays(deadline.date,1),table=interestRates(rates)
 const paid=(detail.payments||[]).filter(p=>p.payer!=='CLIENT').map(p=>({day:String(p.paid_at||'').slice(0,10),amount:Number(p.amount)||0}))
 if(paid.some(p=>!isDay(p.day)))return empty('Uzupełnij datę wpłaty.')
 if(start>until)return{total:0,days:0,periods:[],start,until,reason:''}
 if(start<table[0].from)return empty(`Brak stawek odsetek sprzed ${table[0].from.split('-').reverse().join('.')}.`)
 // Każda zmiana stawki i dzień po każdej wpłacie zaczyna nowy okres.
 const cuts=[...new Set([start,...table.map(r=>r.from),...paid.map(p=>addDays(p.day,1))])].filter(d=>d>=start&&d<=until).sort(),periods=[]
 cuts.forEach((from,i)=>{
  const to=i+1<cuts.length?addDays(cuts[i+1],-1):until,principal=round(claimed-paid.filter(p=>p.day<from).reduce((s,p)=>s+p.amount,0))
  if(principal<=0)return
  const {rate}=table.filter(r=>r.from<=from).at(-1),days=dayDiff(from,to)+1
  periods.push({from,to,days,rate,principal,interest:round(principal*rate/100*days/365)})
 })
 return{total:round(periods.reduce((s,p)=>s+p.interest,0)),days:periods.reduce((s,p)=>s+p.days,0),periods,start,until,latest:table.filter(r=>r.from<=until).at(-1),reason:''}
}
module.exports={INTEREST_RATES,interestRates,lateInterest}
