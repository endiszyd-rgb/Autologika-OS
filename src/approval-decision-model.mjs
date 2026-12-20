// Decyzje klienta o kosztorysie (Historia decyzji do wycen i tryb klienta).
//
// Na main „✓ akceptuj” / „× odrzuć” wywoływały api.approvals.decide bez
// potwierdzenia i bez obsługi błędu: odrzucenie z backendu (np. „Kwota
// akceptacji nie odpowiada wycenie”, zamknięte zlecenie, decyzja już zapisana)
// kończyło się nieobsłużonym wyjątkiem bez komunikatu, a w trybie klienta
// przyciski zostawały na zawsze wyłączone. Logika czysta – bez Reacta – żeby
// dało się ją przetestować w node.

const REMOTE_PREFIX=/^Error invoking remote method '[^']+':\s*(?:[A-Za-z]*Error:\s*)?/

// Komunikat błędu z IPC/PWA bez technicznego prefiksu Electrona.
export function decisionErrorText(error,fallback='Nie udało się zapisać decyzji klienta.'){
 const raw=error&&typeof error==='object'&&'message' in error?error.message:error
 const text=String(raw??'').replace(REMOTE_PREFIX,'').trim()
 return text||fallback
}

const plainMoney=value=>{
 const amount=Number(value)
 if(!Number.isFinite(amount))return '—'
 return amount.toLocaleString('pl-PL',{minimumFractionDigits:2,maximumFractionDigits:2})+' zł'
}

// Treść okna potwierdzenia decyzji zapisywanej przez pracownika warsztatu.
// Decyzja jest ostateczna (backend przyjmuje tylko PENDING), a akceptacja
// przenosi pozycje kosztorysu do realizacji zlecenia – stąd potwierdzenie.
export function decisionPrompt(row={},status,{formatMoney=plainMoney}={}){
 const approved=status==='APPROVED'
 if(!approved&&status!=='DECLINED')throw new Error('Nieznana decyzja: '+status)
 const label=[row.document_no||row.scope||'Kosztorys',formatMoney(row.amount)].filter(Boolean).join(' · ')
 const channel=row.channel?`Kanał zapytania: ${row.channel}.`:''
 return approved?{
  title:'Zapisać akceptację klienta?',
  message:label,
  details:['Kosztorys zostanie oznaczony jako zaakceptowany, a jego prace i części trafią do realizacji zlecenia.','Zapisz tylko po rzeczywistej zgodzie klienta (telefonicznie, osobiście lub w wiadomości).',channel,'Decyzji nie można później zmienić w tym miejscu.'].filter(Boolean),
  confirmLabel:'✓ Zapisz akceptację',
  tone:'primary'
 }:{
  title:'Zapisać odrzucenie kosztorysu?',
  message:label,
  details:['Kosztorys zostanie oznaczony jako odrzucony przez klienta – nic nie trafi do realizacji.',channel,'Decyzji nie można później zmienić w tym miejscu. Nową propozycję wyślij jako kolejną wersję wyceny.'].filter(Boolean),
  confirmLabel:'× Zapisz odrzucenie',
  tone:'danger'
 }
}

// Blokada jednoczesnych operacji na tym samym kluczu (np. dwa kliknięcia w tej
// samej klatce – stan React „busy” jeszcze się nie zaktualizował).
export function createSingleFlight(){
 const running=new Set()
 return {
  has:key=>running.has(key),
  size:()=>running.size,
  async run(key,task){
   if(running.has(key))return {skipped:true}
   running.add(key)
   try{return {skipped:false,value:await task()}}
   finally{running.delete(key)}
  }
 }
}

// Zapis decyzji, a potem odświeżenie listy. Błąd odświeżenia po udanym zapisie
// nie może wyglądać jak „decyzja niezapisana” – ponowne kliknięcie skończyłoby
// się błędem „decyzja już zapisana”.
export async function decideThenReload(decide,reload){
 try{await decide()}catch(error){return {saved:false,message:decisionErrorText(error)}}
 try{await reload?.()}catch(error){return {saved:true,message:'Decyzja zapisana, ale nie odświeżono listy: '+decisionErrorText(error,'błąd odświeżania')+'. Otwórz zlecenie ponownie.'}}
 return {saved:true,message:''}
}
