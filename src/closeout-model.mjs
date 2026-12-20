// Wydanie pojazdu (CloseoutPanel): jedno kliknięcie zamyka zlecenie.
// Na main wyjątek z closeout.complete / onClosed / reload zostawiał przycisk
// w stanie „WYDAWANIE…” na zawsze, a dwa kliknięcia w tej samej klatce
// wysyłały dwa wydania (drugie: „Zlecenie jest już zamknięte” jako błąd po
// udanym wydaniu). Logika bez Reacta – testowana w node.

const REMOTE_PREFIX=/^Error invoking remote method '[^']+':\s*(?:[A-Za-z]*Error:\s*)?/

export function releaseErrorText(error,fallback='Nie udało się zamknąć zlecenia.'){
 const raw=error&&typeof error==='object'&&'message' in error?error.message:error
 return String(raw??'').replace(REMOTE_PREFIX,'').trim()||fallback
}

// complete() -> {ok,error}; reload() odświeża panel po odmowie; onClosed() po wydaniu.
// Wynik: {released, message} – released=true oznacza, że zlecenie zostało zamknięte.
export async function runRelease({complete,reload,onClosed}){
 let result
 try{result=await complete()}catch(error){return {released:false,message:releaseErrorText(error)}}
 if(!result?.ok){
  const message=releaseErrorText(result?.error)
  try{await reload?.()}catch{}
  return {released:false,message}
 }
 try{await onClosed?.()}catch(error){return {released:true,message:'Pojazd wydany, ale nie odświeżono widoku: '+releaseErrorText(error,'błąd odświeżania')+'. Otwórz zlecenie ponownie.'}}
 return {released:true,message:''}
}
