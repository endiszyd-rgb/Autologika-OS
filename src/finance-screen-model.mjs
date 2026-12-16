// Logika wczytywania ekranu Firma › Finanse / KPI (Finance w company-screens.jsx).
// Wcześniej Promise.all bez catch: błąd dowolnego wywołania zostawiał ekran na zawsze
// w „Wczytywanie…” i dawał Uncaught (in promise). Teraz każde źródło jest wczytywane
// niezależnie: brak wyniku lub analityki = komunikat z ponowieniem, brak celu = cel domyślny.

export const DEFAULT_MONTH_TARGET=50000

export const ipcErrorText=(error,fallback='Operacja nie powiodła się.')=>{
 const text=String(error?.message||error||'').replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/,'').trim()
 return text||fallback
}

const settle=async fn=>{
 try{return {ok:true,value:await fn()}}catch(error){return {ok:false,error}}
}

export const monthTargetValue=value=>{
 const number=Number(value)
 return Number.isFinite(number)&&number>0?number:DEFAULT_MONTH_TARGET
}

const validDashboard=data=>!!data&&typeof data==='object'&&!!data.month&&typeof data.month==='object'
const validAnalytics=data=>!!data&&typeof data==='object'&&!!data.current&&Array.isArray(data.daily)&&Array.isArray(data.mix)

export async function loadFinanceData(api){
 const [dashboard,analytics,target]=await Promise.all([
  settle(()=>api.dashboard()),
  settle(()=>api.finance.analytics()),
  settle(()=>api.settings?.monthlyTarget?api.settings.monthlyTarget():DEFAULT_MONTH_TARGET)
 ])
 const problems=[]
 if(!dashboard.ok)problems.push(`wynik miesiąca: ${ipcErrorText(dashboard.error)}`)
 else if(!validDashboard(dashboard.value))problems.push('wynik miesiąca: niepełne dane')
 if(!analytics.ok)problems.push(`analityka: ${ipcErrorText(analytics.error)}`)
 else if(!validAnalytics(analytics.value))problems.push('analityka: niepełne dane')
 return {
  ready:problems.length===0,
  error:problems.length?`Nie udało się wczytać danych finansowych (${problems.join('; ')}).`:'',
  dashboard:problems.length?null:dashboard.value,
  analytics:problems.length?null:analytics.value,
  monthTarget:target.ok?monthTargetValue(target.value):DEFAULT_MONTH_TARGET,
  warning:target.ok?'':`Nie wczytano celu miesięcznego (${ipcErrorText(target.error)}) – pokazano cel domyślny ${DEFAULT_MONTH_TARGET.toLocaleString('pl-PL')} zł.`
 }
}

// Zwraca funkcję, która uruchamia load i przekazuje wynik tylko z ostatniego wywołania
// (szybkie odświeżenia nie nadpisują nowszych danych starszą odpowiedzią).
export function latestOnly(){
 let seq=0
 return async(load,apply)=>{
  const mine=++seq
  const result=await load()
  if(mine===seq)apply(result)
  return mine===seq
 }
}
