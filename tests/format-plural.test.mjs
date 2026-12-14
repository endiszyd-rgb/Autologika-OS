import test from 'node:test'
import assert from 'node:assert/strict'
import {countPl,pluralPl} from '../src/format.mjs'

const Z=['zlecenie','zlecenia','zleceń']
const plain=value=>value.replace(/[  ]/g,' ')

test('pluralPl wybiera polską formę po liczebniku',()=>{
 const cases={0:'zleceń',1:'zlecenie',2:'zlecenia',4:'zlecenia',5:'zleceń',11:'zleceń',12:'zleceń',14:'zleceń',21:'zleceń',22:'zlecenia',101:'zleceń',112:'zleceń',122:'zlecenia',1004:'zlecenia'}
 for(const [n,form] of Object.entries(cases))assert.equal(pluralPl(Number(n),Z),form,`n=${n}`)
})

test('pluralPl toleruje brak danych i liczby ujemne',()=>{
 assert.equal(pluralPl(undefined,Z),'zleceń')
 assert.equal(pluralPl(null,Z),'zleceń')
 assert.equal(pluralPl('3',Z),'zlecenia')
 assert.equal(pluralPl(-1,Z),'zlecenie')
 assert.equal(pluralPl(-23,Z),'zlecenia')
})

test('countPl łączy liczbę z separatorem tysięcy i odmianą',()=>{
 assert.equal(countPl(1,['pozycja','pozycje','pozycji']),'1 pozycja')
 assert.equal(countPl(3,['pozycja','pozycje','pozycji']),'3 pozycje')
 assert.equal(countPl(0,['dokument','dokumenty','dokumentów']),'0 dokumentów')
 assert.equal(plain(countPl(1002,Z)),'1 002 zlecenia')
 assert.equal(countPl(undefined,Z),'0 zleceń')
})
