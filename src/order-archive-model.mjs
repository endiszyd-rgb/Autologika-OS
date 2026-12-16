// Lista i archiwum zleceń: czysta logika wyników archiwizacji i wczytania list (bez Reacta i IPC).

const IPC_PREFIX=/^Error invoking remote method '[^']+': (?:Error:\s*)?/

export function orderListError(reason,fallback='Nie udało się wykonać operacji.'){
 const text=String(reason?.message||reason||'').replace(IPC_PREFIX,'').trim()
 return text||fallback
}

// Electron zwraca {ok:true}|{ok:false,error}; starsze PWA zwracało zapisany rekord bez pola ok.
// Za niepowodzenie uznajemy wyłącznie jawne ok:false albo brak odpowiedzi.
export function archiveOutcome(result){
 if(result==null)return {ok:false,error:'Brak odpowiedzi – odśwież listę i sprawdź, czy zlecenie trafiło do archiwum.'}
 if(result.ok===false)return {ok:false,error:orderListError(result.error,'Nie udało się zarchiwizować zlecenia.')}
 return {ok:true,error:''}
}

// Ta sama reguła co electron/order-lifecycle.cjs archiveOrder.
export const ARCHIVABLE_STATUSES=['GOTOWE','WYDANE']
export function archiveCheck(order){
 if(!order)return {ok:false,error:'Zlecenie nie istnieje.'}
 if(order.archived_at)return {ok:true,already:true}
 if(!ARCHIVABLE_STATUSES.includes(order.status))return {ok:false,error:'Do archiwum można przenieść zlecenie gotowe lub wydane.'}
 return {ok:true,already:false}
}

export async function loadOrderLists(api){
 const [active,archive]=await Promise.all([api.orders.list('ACTIVE'),api.orders.list('ARCHIVE')])
 return {active:Array.isArray(active)?active:[],archive:Array.isArray(archive)?archive:[]}
}

export function keepSelection(current,lists){
 if(current==null)return null
 return [...lists.active,...lists.archive].some(item=>item.id===current)?current:null
}
