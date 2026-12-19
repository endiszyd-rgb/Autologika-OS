import test from 'node:test'
import assert from 'node:assert/strict'
import {errorText,inventoryList,inventoryNotice,otherPartsSentence,phraseMatches} from '../src/quote-part-lookup-model.mjs'

test('błąd wczytania magazynu jest widoczny z ponowieniem, także bez wpisanej frazy', () => {
 const notice=inventoryNotice({status:'error',error:new Error("Error invoking remote method 'inventory:list': Error: SQLITE_BUSY")},'',0)
 assert.equal(notice.tone,'error')
 assert.equal(notice.retry,true)
 assert.match(notice.detail,/^SQLITE_BUSY\./)
 assert.match(notice.detail,/EAN i numerze katalogowym nadal działa/)
})

test('bez frazy i bez błędu nie ma komunikatu', () => {
 assert.equal(inventoryNotice({status:'loading'},'',0),null)
 assert.equal(inventoryNotice({status:'ready'},'   ',0),null)
})

test('wczytywanie z wpisaną frazą nie udaje braku wyników', () => {
 const notice=inventoryNotice({status:'loading'},'filtr oleju',0)
 assert.equal(notice.tone,'loading')
 assert.equal(notice.retry,false)
})

test('brak dopasowań po wczytaniu pokazuje frazę i podpowiedź', () => {
 const notice=inventoryNotice({status:'ready'},'  filtr kabiny  ',0)
 assert.equal(notice.tone,'missing')
 assert.equal(notice.title,'Brak w magazynie: „filtr kabiny”')
 assert.match(notice.detail,/ręcznie/)
 assert.equal(inventoryNotice({status:'ready'},'filtr',2),null)
 assert.match(inventoryNotice({status:'ready'},'x'.repeat(60),0).title,/x{40}…”$/)
})

test('lista magazynu i tekst błędu są odporne na nietypowe odpowiedzi', () => {
 assert.deepEqual(inventoryList(null),[])
 assert.deepEqual(inventoryList({items:[{id:1}]}),[{id:1}])
 assert.deepEqual(inventoryList([{id:2}]),[{id:2}])
 assert.equal(errorText(undefined),'Nieznany błąd')
 assert.equal(errorText('Brak połączenia'),'Brak połączenia')
})

test('części nieprzypisane do auta są zgłaszane z liczbą i możliwością pokazania', () => {
 const parts=[{name:'Filtr oleju',brand:'MANN',part_no:'W 712/95'},{name:'Filtr kabiny',brand:'Bosch',part_no:'1987'},{name:'Klocki',brand:'TRW',part_no:'GDB'}]
 assert.deepEqual(phraseMatches(parts,'filtr').map(p=>p.name),['Filtr kabiny','Filtr oleju'])
 assert.deepEqual(phraseMatches(parts,'w 712').map(p=>p.name),['Filtr oleju'])
 assert.deepEqual(phraseMatches(parts,'  '),[])
 const notice=inventoryNotice({status:'ready'},'filtr',0,2)
 assert.equal(notice.title,'Brak części przypisanych do tego auta: „filtr”')
 assert.equal(notice.showAll,2)
 assert.match(notice.detail,/^W magazynie są 2 części pasujące do frazy/)
 assert.equal(otherPartsSentence(1),'W magazynie jest 1 część pasująca do frazy, bez przypisania do tego pojazdu.')
 assert.match(otherPartsSentence(5),/jest 5 części pasujących/)
 assert.match(otherPartsSentence(12),/jest 12 części pasujących/)
 assert.match(otherPartsSentence(23),/są 23 części pasujące/)
 assert.equal(inventoryNotice({status:'ready'},'filtr',1,2),null)
})
