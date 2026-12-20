import test from 'node:test'
import assert from 'node:assert/strict'
import {catalogRows} from '../src/work-catalog.js'
import {filterPriceBook,priceBookCounts,effectiveRate,variantDraftBlockers,hasWorkshopPrice,matchesPriceBookQuery,readableError} from '../src/catalog-price-book-model.mjs'

const row=(group,job,variant,extra={})=>({group,job:{name:job},variant:{id:`v_${job}_${variant}`,name:variant,customer_description:'',price:null,hours:1,...extra}})
const rows=[
 row('HAMULCE','Wymiana klocków hamulcowych','oś przednia',{price:250}),
 row('HAMULCE','Wymiana tarcz hamulcowych','oś tylna'),
 row('ZAWIESZENIE','Wymiana łącznika stabilizatora','strona lewa',{price:0}),
 row('SILNIK','Wymiana paska rozrządu','z pompą wody',{customer_description:'Kontrola napinacza'})
]

test('search matches words in any order, without diacritics and with light stemming',()=>{
 assert.deepEqual(filterPriceBook(rows,{query:'przednia klocki'}).map(r=>r.variant.name),['oś przednia'])
 assert.equal(filterPriceBook(rows,{query:'lacznik'}).length,1)
 assert.equal(filterPriceBook(rows,{query:'TARCZE tylna'}).length,1)
 assert.equal(filterPriceBook(rows,{query:'napinacz'}).length,1,'searches customer description')
 assert.equal(filterPriceBook(rows,{query:'  '}).length,rows.length)
 assert.equal(filterPriceBook(rows,{query:'klocki tylna'}).length,0)
 assert.equal(matchesPriceBookQuery(rows[3],'rozrzadu pompa'),true)
})

test('group and price filters combine with search',()=>{
 assert.equal(filterPriceBook(rows,{group:'HAMULCE'}).length,2)
 assert.deepEqual(filterPriceBook(rows,{price:'missing'}).map(r=>r.group),['HAMULCE','ZAWIESZENIE','SILNIK'])
 assert.equal(filterPriceBook(rows,{group:'HAMULCE',price:'missing'}).length,1)
 const overrides={[rows[0].variant.id]:{price:250}}
 assert.deepEqual(filterPriceBook(rows,{price:'custom',overrides}).map(r=>r.variant.id),[rows[0].variant.id])
 assert.deepEqual(priceBookCounts(rows,{group:'HAMULCE',overrides}),{all:2,missing:1,custom:1})
 assert.deepEqual(priceBookCounts(rows,{query:'wymiana',overrides:{}}),{all:4,missing:3,custom:0})
})

test('price presence and effective rate are safe for empty or zero values',()=>{
 assert.equal(hasWorkshopPrice({price:null}),false)
 assert.equal(hasWorkshopPrice({price:0}),false)
 assert.equal(hasWorkshopPrice({price:'120'}),true)
 assert.equal(effectiveRate(300,2),150)
 assert.equal(effectiveRate(300,0),null)
 assert.equal(effectiveRate('',2),null)
 assert.equal(effectiveRate(null,2),null)
 assert.equal(effectiveRate('abc',2),null)
})

test('draft blockers explain why the variant cannot be saved',()=>{
 assert.deepEqual(variantDraftBlockers({hours:1.5,price:200,customer_description:'Opis'}),[])
 assert.deepEqual(variantDraftBlockers({hours:0,price:'',customer_description:' '}),['Podaj czas pracy większy od 0 h.','Ustal cenę warsztatu.','Uzupełnij opis dla klienta.'])
 assert.deepEqual(variantDraftBlockers({hours:'2',price:'0',customer_description:'x'}),['Cena musi być większa od 0 zł.'])
 assert.deepEqual(variantDraftBlockers({hours:2000,price:10,customer_description:'x'}),['Czas pracy nie może przekraczać 1000 h.'])
})

test('readable IPC errors drop the Electron prefix',()=>{
 assert.equal(readableError(new Error("Error invoking remote method 'settings:setCatalogOverride': Error: Brak uprawnień")),'Brak uprawnień')
 assert.equal(readableError(null,'Zapis nieudany'),'Zapis nieudany')
})

test('real catalog: default view lists every variant and every variant starts without workshop price',()=>{
 const all=catalogRows()
 assert.equal(filterPriceBook(all).length,all.length)
 assert.equal(priceBookCounts(all).missing,all.length)
 assert.ok(filterPriceBook(all,{query:'przednia klocki'}).length>0,'Polish words without diacritics find brake pads')
})
