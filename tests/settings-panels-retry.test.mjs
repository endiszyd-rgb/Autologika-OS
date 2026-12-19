import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'

const read=path=>readFile(new URL(path,import.meta.url),'utf8')

test('graphics settings load error offers a retry instead of a dead text line',async()=>{
 const source=await read('../src/graphics-settings-panel.jsx')
 assert.match(source,/\[api,available,attempt\]\)/)
 assert.match(source,/Nie udało się sprawdzić trybu grafiki/)
 assert.match(source,/role="alert">\{error\} <button type="button" onClick=\{\(\)=>setAttempt\(value=>value\+1\)\}>Spróbuj ponownie<\/button>/)
})

test('hala settings load error offers a retry and the saved confirmation clears after further edits',async()=>{
 const source=await read('../src/hala/hala-settings-panel.jsx')
 assert.match(source,/\[api,attempt\]\)/)
 assert.match(source,/\{!value&&<> <button type="button" onClick=\{\(\)=>setAttempt\(next=>next\+1\)\}>Spróbuj ponownie<\/button><\/>\}/)
 assert.match(source,/const edit=patch=>\{setValue\(current=>\(\{\.\.\.current,\.\.\.patch\}\)\);setMessage\(''\)\}/)
 assert.equal((source.match(/onChange=\{event=>edit\(/g)||[]).length,2)
 assert.match(source,/onClick=\{\(\)=>edit\(\{accent:color\}\)\}/)
 // zapis nadal łączy z aktualnymi ustawieniami (przypisania stanowisk z Pulpitu nie giną)
 assert.match(source,/const current=await api\.settings\.hala\(\)/)
})
