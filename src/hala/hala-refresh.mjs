// Bramka odświeżania Pulpitu (Hala).
// Cykl w tle co 15 s nie może unieważniać wczytania, które jeszcze trwa – na wolnym
// łączu (PWA, duże archiwum) każdy wynik byłby odrzucany i ekran nigdy by się nie
// zaktualizował, a zapytania by się mnożyły. Ręczne odświeżenie i odświeżenie po
// zapisie (force) zawsze wygrywają z trwającym wczytaniem. Zawieszone żądanie
// (brak odpowiedzi dłużej niż staleMs) nie blokuje kolejnych cykli na zawsze.

export const STALE_LOAD_MS=60_000
export const CLOSED_EVERY=20

export function createRefreshGate({staleMs=STALE_LOAD_MS,clock=()=>Date.now()}={}){
 let sequence=0
 let inFlight=null
 return{
  // 0 = pomiń ten cykl; inaczej identyfikator wczytania
  begin(force=false){
   const time=clock()
   if(!force&&inFlight&&time-inFlight.started<staleMs)return 0
   inFlight={id:++sequence,started:time}
   return sequence
  },
  isCurrent(id){return id>0&&id===sequence},
  finish(id){if(inFlight?.id===id)inFlight=null},
  // odmontowanie / zmiana źródła: trwające wyniki są odrzucane, nic nie blokuje nowego startu
  cancel(){sequence++;inFlight=null},
  busy(){return Boolean(inFlight)&&clock()-inFlight.started<staleMs}
 }
}

export function localDayKey(date=new Date()){
 const value=date instanceof Date?date:new Date(date)
 if(Number.isNaN(value.getTime()))return''
 return`${value.getFullYear()}-${String(value.getMonth()+1).padStart(2,'0')}-${String(value.getDate()).padStart(2,'0')}`
}

// „Wydane dziś” (lista archiwum bywa duża) liczymy rzadziej – ale zawsze przy ręcznym
// odświeżeniu, przy pierwszym wczytaniu i po zmianie dnia (inaczej po północy
// licznik pokazywałby wczorajsze wydania).
export function needsClosed({manual=false,cycle=0,closedDay=null,today='',every=CLOSED_EVERY}={}){
 if(manual||closedDay===null||closedDay!==today)return true
 return cycle%Math.max(1,every)===0
}
