// Zlecenie › Diagnoza: stan zapisu diagnozy i dodawania przypadku do bazy wiedzy (bez Reacta, testowalne).
export const DIAGNOSIS_FIELDS=['symptom_confirmed','dtcs','measurements','hypothesis','conclusion','recommendation','time_hours']

const hours=value=>{const number=Number(String(value??'').trim().replace(',','.'));return Number.isFinite(number)?String(number):String(value??'').trim()}
const field=(key,value)=>key==='time_hours'?hours(value===''||value==null?0:value):String(value??'').trim()

// Porównywalny zapis pól, które trafiają do bazy (diagnostics:save) – bez id/updated_at.
export function diagnosisSnapshot(diag){return JSON.stringify(DIAGNOSIS_FIELDS.map(key=>field(key,diag?.[key])))}

export function diagnosisDirty(baseline,diag){return baseline!=null&&baseline!==diagnosisSnapshot(diag)}

export function cleanDiagnosisError(error){
 const text=String(error?.message??error??'').replace(/^(Error:\s*)?Error invoking remote method '[^']+':\s*(Error:\s*)?/,'').trim()
 return text||'nieznany błąd'
}

export function diagnosisStatusText({basic,dirty,busy}){
 if(busy)return 'Zapisywanie diagnozy…'
 if(!basic)return 'Wpisz opis usterki, aby zakończyć etap diagnozy.'
 return dirty?'● Niezapisane zmiany – zapisz diagnozę':'✓ Podstawowa diagnoza zapisana'
}

// knowledge:fromOrder zwraca {ok:true,id} albo {ok:false,error}; PWA rzuca wyjątek (obsługa w wywołującym).
export function knowledgeCaseOutcome(result){
 if(result?.ok)return {ok:true,id:result.id??null,message:result.id!=null?`Przypadek #${result.id} w bazie wiedzy`:'Przypadek zapisany w bazie wiedzy'}
 return {ok:false,id:null,message:cleanDiagnosisError(result?.error||'Nie udało się zapisać przypadku w bazie wiedzy.')}
}

// Baza wiedzy kopiuje diagnozę ZAPISANĄ w zleceniu, więc niezapisane zmiany blokują przycisk.
export function knowledgeCaseState({locked=false,dirty=false,busy=false,saving=false,createdFor=null,snapshot=''}){
 if(busy)return {disabled:true,label:'Zapisywanie w bazie wiedzy…',reason:''}
 if(locked)return {disabled:true,label:'→ Zapisz diagnozę jako przypadek w bazie wiedzy',reason:'Zamknięte zlecenie jest tylko do odczytu'}
 if(createdFor!=null&&createdFor===snapshot)return {disabled:true,label:'✓ Przypadek zapisany w bazie wiedzy',reason:'Ta diagnoza jest już w bazie wiedzy. Zmień i zapisz diagnozę, aby dodać nowy przypadek.'}
 if(dirty||saving)return {disabled:true,label:'→ Zapisz diagnozę jako przypadek w bazie wiedzy',reason:'Najpierw zapisz diagnozę – do bazy wiedzy trafia zapisana wersja.'}
 return {disabled:false,label:'→ Zapisz diagnozę jako przypadek w bazie wiedzy',reason:''}
}
