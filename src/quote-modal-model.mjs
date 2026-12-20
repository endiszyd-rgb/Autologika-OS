// Zlecenie › Wycena (QuoteModal): wyniki akcji i komunikaty błędów.
// Czysta logika bez Reacta – testowana w tests/quote-modal-model.test.mjs.

const IPC_PREFIX=/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/

export function cleanQuoteError(reason){
 const text=String(reason?.message??reason??'').replace(IPC_PREFIX,'').trim()
 return text||'nieznany błąd'
}

export function quoteLoadError(reason){
 return `Nie udało się wczytać wyceny: ${cleanQuoteError(reason)}`
}

const ACTION_LABELS={
 import:'Nie udało się zaimportować zakresu ze zlecenia',
 request:'Nie udało się przekazać wyceny do akceptacji',
 accept:'Nie udało się zapisać decyzji w zleceniu',
 copy:'Nie udało się skopiować linku'
}

export function quoteActionError(action,reason){
 return `${ACTION_LABELS[action]||'Nie udało się wykonać operacji'}: ${cleanQuoteError(reason)}`
}

// quotes:requestApproval zwraca {ok:true,approvalId,total[,already]} albo {ok:false[,reason]}
export function requestApprovalOutcome(result){
 if(result?.ok)return{ok:true,message:result.already?'Ta wersja wyceny była już przekazana do akceptacji – pokazuję aktualny stan.':'Wycena została zamrożona i przekazana do akceptacji klienta.'}
 if(result?.reason==='EMPTY_QUOTE')return{ok:false,message:'Wycena nie ma pozycji. Dodaj prace lub części w zleceniu i zaimportuj zakres ponownie.'}
 if(result&&typeof result==='object'&&'ok' in result&&!result.reason)return{ok:false,message:'Nie znaleziono tej wersji wyceny. Odśwież wycenę i spróbuj ponownie.'}
 return{ok:false,message:'Nie udało się przekazać wyceny do akceptacji. Odśwież wycenę i spróbuj ponownie.'}
}

// quotes:accept zwraca wynik materializeApprovedQuote ({ok:true,...}), {ok:true,already:true} albo {ok:false[,reason]}
export function acceptOutcome(result){
 if(result?.ok)return{ok:true,message:result.already?'Decyzja klienta była już zapisana w zleceniu.':'Akceptacja została powiązana z aktualnym zakresem zlecenia.'}
 if(result?.reason==='APPROVAL_REQUIRED')return{ok:false,message:'Brak zaakceptowanej decyzji klienta dla tej wersji wyceny. Sprawdź decyzję i spróbuj ponownie.'}
 return{ok:false,message:'Nie udało się potwierdzić akceptacji. Odśwież wycenę i spróbuj ponownie.'}
}
