import test from 'node:test'
import assert from 'node:assert/strict'
import {cleanQuoteError,quoteLoadError,quoteActionError,requestApprovalOutcome,acceptOutcome} from '../src/quote-modal-model.mjs'

test('cleanQuoteError usuwa prefiks IPC Electron i obsługuje puste błędy',()=>{
 assert.equal(cleanQuoteError(new Error("Error invoking remote method 'quotes:get': Error: Zlecenie jest zamknięte")),'Zlecenie jest zamknięte')
 assert.equal(cleanQuoteError("Error invoking remote method 'quotes:accept': Kwota się zmieniła"),'Kwota się zmieniła')
 assert.equal(cleanQuoteError(new Error('')),'nieznany błąd')
 assert.equal(cleanQuoteError(undefined),'nieznany błąd')
})

test('quoteLoadError i quoteActionError opisują, co się nie udało',()=>{
 assert.equal(quoteLoadError(new Error('SQLITE_BUSY')),'Nie udało się wczytać wyceny: SQLITE_BUSY')
 assert.match(quoteActionError('request',new Error('Wysyłka wersjonowanego kosztorysu do akceptacji wymaga aplikacji AutoLogika na Windows.')),/^Nie udało się przekazać wyceny do akceptacji: .*Windows\.$/)
 assert.match(quoteActionError('accept','x'),/^Nie udało się zapisać decyzji w zleceniu: x$/)
 assert.match(quoteActionError('import','x'),/^Nie udało się zaimportować zakresu/)
 assert.match(quoteActionError('copy','x'),/^Nie udało się skopiować linku/)
 assert.match(quoteActionError('other','x'),/^Nie udało się wykonać operacji: x$/)
})

test('requestApprovalOutcome nie zgłasza sukcesu przy odmowie backendu',()=>{
 assert.deepEqual(requestApprovalOutcome({ok:true,approvalId:5,total:100}),{ok:true,message:'Wycena została zamrożona i przekazana do akceptacji klienta.'})
 assert.equal(requestApprovalOutcome({ok:true,already:true}).ok,true)
 assert.match(requestApprovalOutcome({ok:true,already:true}).message,/już przekazana/)
 const empty=requestApprovalOutcome({ok:false,reason:'EMPTY_QUOTE'})
 assert.equal(empty.ok,false);assert.match(empty.message,/nie ma pozycji/)
 assert.match(requestApprovalOutcome({ok:false}).message,/Nie znaleziono tej wersji/)
 assert.equal(requestApprovalOutcome(undefined).ok,false)
 assert.equal(requestApprovalOutcome(null).ok,false)
})

test('acceptOutcome rozróżnia brak akceptacji klienta i inne odmowy',()=>{
 assert.deepEqual(acceptOutcome({ok:true,prepared:true}),{ok:true,message:'Akceptacja została powiązana z aktualnym zakresem zlecenia.'})
 assert.match(acceptOutcome({ok:true,already:true}).message,/już zapisana/)
 const missing=acceptOutcome({ok:false,reason:'APPROVAL_REQUIRED'})
 assert.equal(missing.ok,false);assert.match(missing.message,/Brak zaakceptowanej decyzji/)
 assert.equal(acceptOutcome({prepared:false,reason:'QUOTE_NOT_LINKED'}).ok,false)
 assert.equal(acceptOutcome(undefined).ok,false)
})
