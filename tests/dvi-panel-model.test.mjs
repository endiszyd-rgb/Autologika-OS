import test from 'node:test'
import assert from 'node:assert/strict'
import {formatDviAmount,parseDviAmount,dviFormBlockers,dviPayload,dviErrorText,dviEditWarning,dviDecisionPrompt,dviSaveMessage,mediaCountLabel,emptyDviForm} from '../src/dvi-panel-model.mjs'

test('kwota DVI akceptuje przecinek, spacje i zł; puste = 0',()=>{
 assert.deepEqual(parseDviAmount(''),{ok:true,value:0})
 assert.deepEqual(parseDviAmount('120,50'),{ok:true,value:120.5})
 assert.deepEqual(parseDviAmount('1 200'),{ok:true,value:1200})
 assert.deepEqual(parseDviAmount('1 200,5 zł'),{ok:true,value:1200.5})
 assert.deepEqual(parseDviAmount('99.99'),{ok:true,value:99.99})
 for(const bad of ['-5','12,345','abc','1,2,3','1e3'])assert.equal(parseDviAmount(bad).ok,false,bad)
})

test('powody blokady zapisu DVI',()=>{
 assert.deepEqual(dviFormBlockers(emptyDviForm()),['Wpisz obszar (np. Hamulce przód).','Wpisz opis obserwacji.'])
 assert.deepEqual(dviFormBlockers({area:'Hamulce',description:'Tarcze',status:'REPAIR',amount:'350,00'}),[])
 assert.match(dviFormBlockers({area:'Hamulce',description:'Tarcze',status:'REPAIR',amount:'-1'}).join(' '),/Kwota/)
 assert.match(dviFormBlockers({area:'A',description:'B',status:'X',amount:''}).join(' '),/status/)
 assert.deepEqual(dviFormBlockers({area:'   ',description:'B',status:'OK',amount:''}),['Wpisz obszar (np. Hamulce przód).'])
})

test('payload DVI przycina tekst i zamienia kwotę z przecinkiem',()=>{
 assert.deepEqual(dviPayload({area:' Hamulce przód ',description:' Tarcze 22 mm ',status:'REPAIR',amount:'1 250,5',remindNext:true}),{area:'Hamulce przód',description:'Tarcze 22 mm',status:'REPAIR',amount:1250.5})
 assert.throws(()=>dviPayload({area:'A',description:'B',status:'OK',amount:'x'}),/Kwota/)
})

test('komunikat błędu bez prefiksu IPC',()=>{
 assert.equal(dviErrorText(new Error("Error invoking remote method 'dvi:addItem': Error: Zlecenie jest zamknięte.")),'Zlecenie jest zamknięte.')
 assert.equal(dviErrorText('Brak sieci'),'Brak sieci')
 assert.equal(dviErrorText(null),'Nieznany błąd')
})

test('ostrzeżenie przy edycji pozycji z decyzją klienta (dvi:updateItem przywraca PENDING)',()=>{
 const approved={status:'REPAIR',decision:'APPROVED',area:'Hamulce'}
 assert.match(dviEditWarning(approved,{status:'REPAIR'}),/Zaakceptowane.*Oczekuje na decyzję/)
 assert.match(dviEditWarning({...approved,decision:'DECLINED'},{status:'REPAIR'}),/Odrzucone/)
 assert.equal(dviEditWarning(approved,{status:'OK'}),'')
 assert.equal(dviEditWarning({...approved,decision:'PENDING'},{status:'REPAIR'}),'')
 assert.equal(dviEditWarning({status:'OBSERVATION',decision:'APPROVED'},{status:'REPAIR'}),'')
 assert.equal(dviEditWarning(null,{status:'REPAIR'}),'')
})

test('potwierdzenie decyzji klienta pokazuje pozycję i kwotę',()=>{
 const prompt=dviDecisionPrompt({area:'Hamulce',description:'Tarcze',proposed_amount:350},'APPROVED',value=>`${value} zł`)
 assert.equal(prompt.title,'Zapisać akceptację klienta?')
 assert.equal(prompt.message,'Hamulce — Tarcze')
 assert.equal(prompt.details[0],'Kwota: 350 zł')
 assert.equal(prompt.confirmLabel,'Zapisz akceptację')
 const declined=dviDecisionPrompt({area:'A',description:'B',proposed_amount:1250.5},'DECLINED')
 assert.equal(declined.confirmLabel,'Zapisz odmowę')
 assert.equal(declined.details[0],'Kwota: '+formatDviAmount(1250.5))
 assert.match(formatDviAmount(1250.5),/^1\s?250,50 zł$/)
 assert.equal(formatDviAmount(null),'0,00 zł')
})

test('komunikat po zapisie: przypomnienie nieudane nie wygląda jak błąd zapisu obserwacji',()=>{
 assert.deepEqual(dviSaveMessage({editing:true}),{tone:'ok',text:'Zaktualizowano obserwację.'})
 assert.equal(dviSaveMessage({editing:false,remindNext:true}).text,'Zapisano DVI i przypomnienie na kolejną wizytę.')
 assert.equal(dviSaveMessage({editing:false,remindNext:false}).text,'Dodano obserwację.')
 const warn=dviSaveMessage({editing:false,remindNext:true,reminderError:'brak pojazdu'})
 assert.equal(warn.tone,'warn')
 assert.match(warn.text,/Obserwacja zapisana, ale nie utworzono przypomnienia.*brak pojazdu/)
})

test('odmiana liczby plików',()=>{
 assert.deepEqual([0,1,2,4,5,12,14,22,25,112].map(mediaCountLabel),['0 plików','1 plik','2 pliki','4 pliki','5 plików','12 plików','14 plików','22 pliki','25 plików','112 plików'])
 assert.equal(mediaCountLabel(undefined),'0 plików')
})
