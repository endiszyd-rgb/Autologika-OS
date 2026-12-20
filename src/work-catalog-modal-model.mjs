// Logika okna „Dodaj pracę z katalogu” (WorkCatalogModalV2).
// Ceny pracy zależą od stawek i nadpisań warsztatu (settings.catalogOverrides / catalogPrices).
// Gdy się nie wczytają, kalkulator po cichu użyłby domyślnych stawek – praca trafiłaby
// do zlecenia po złej cenie. Dlatego błąd cennika blokuje dodanie i zapis domyślnych.

export const ipcErrorText=(error,fallback='Operacja nie powiodła się.')=>{
 const text=String(error?.message||error||'').replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/,'').trim()
 return text||fallback
}

const settle=async fn=>{
 try{return {ok:true,value:await fn()}}catch(error){return {ok:false,error}}
}

// Wczytuje dane okna niezależnie od siebie: awaria jednej listy nie kasuje pozostałych.
export async function loadCatalogModalData(api,orderId){
 const [overrides,legacy,technical,templates]=await Promise.all([
  settle(()=>api.settings.catalogOverrides()),
  settle(()=>api.settings.catalogPrices()),
  settle(()=>api.technicalData.forOrder(orderId)),
  settle(()=>api.workTemplates?.list?api.workTemplates.list():[])
 ])
 const pricingError=!overrides.ok?overrides.error:!legacy.ok?legacy.error:null
 const warnings=[]
 if(!technical.ok)warnings.push(`Dane techniczne pojazdu: ${ipcErrorText(technical.error)}`)
 if(!templates.ok)warnings.push(`Moje szablony: ${ipcErrorText(templates.error)}`)
 return {
  pricingReady:!pricingError,
  pricingError:pricingError?`Nie udało się wczytać stawek i cen warsztatu: ${ipcErrorText(pricingError)}`:'',
  overrides:overrides.ok&&overrides.value&&typeof overrides.value==='object'?overrides.value:{},
  legacyPrices:legacy.ok&&legacy.value&&typeof legacy.value==='object'?legacy.value:{},
  technical:technical.ok&&Array.isArray(technical.value)?technical.value:[],
  templates:templates.ok&&Array.isArray(templates.value)?templates.value:[],
  warnings
 }
}

// Powody, dla których „Dodaj naprawę do zlecenia” jest zablokowane (pierwszy = najważniejszy).
export function catalogAddBlockers({loading=false,pricingReady=true,calculation,job,variant,description='',hours,price}={}){
 const reasons=[]
 if(loading)reasons.push('Wczytywanie stawek warsztatu…')
 else if(!pricingReady)reasons.push('Brak stawek warsztatu – ponów wczytywanie, aby nie dodać pracy po cenie domyślnej.')
 if(!job||!variant)reasons.push('Wybierz pracę i wariant.')
 if(!calculation)reasons.push('Uzupełnij kalkulację ceny.')
 if(!String(description||'').trim())reasons.push('Wpisz opis dla klienta.')
 if(!(Number(hours)>0))reasons.push('Czas pracy musi być większy od zera.')
 if(price===''||price==null||!Number.isFinite(Number(price))||Number(price)<0)reasons.push('Cena musi być liczbą nie mniejszą od zera.')
 return reasons
}

// Dane do „Zapisz opis, czas i cenę jako domyślne” albo komunikat, dlaczego nie można zapisać.
export function catalogDefaultPayload({description='',technicalDescription='',hours,price}){
 const h=Number(hours),p=Number(price)
 if(!String(description).trim())return {error:'Opis dla klienta nie może być pusty.'}
 if(!(h>0))return {error:'Czas pracy musi być większy od zera.'}
 if(price===''||price==null||!Number.isFinite(p)||p<0)return {error:'Cena musi być liczbą nie mniejszą od zera.'}
 return {value:{customer_description:String(description).trim(),technical_description:String(technicalDescription).trim(),hours:h,price:p}}
}
