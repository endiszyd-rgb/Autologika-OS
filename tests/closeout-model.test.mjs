import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {releaseErrorText,runRelease} from '../src/closeout-model.mjs'

test('release error text drops the Electron IPC prefix',()=>{
  assert.equal(releaseErrorText(new Error("Error invoking remote method 'closeout:complete': Error: Zlecenie jest już zamknięte lub nie istnieje.")),'Zlecenie jest już zamknięte lub nie istnieje.')
  assert.equal(releaseErrorText(undefined),'Nie udało się zamknąć zlecenia.')
  assert.equal(releaseErrorText('  '),'Nie udało się zamknąć zlecenia.')
})

test('successful release calls onClosed and never reload',async()=>{
  const calls=[]
  const outcome=await runRelease({complete:async()=>({ok:true,status:'WYDANE'}),reload:async()=>calls.push('reload'),onClosed:async()=>calls.push('closed')})
  assert.deepEqual(outcome,{released:true,message:''})
  assert.deepEqual(calls,['closed'])
})

test('refused release shows backend reason and refreshes the panel',async()=>{
  const calls=[]
  const outcome=await runRelease({complete:async()=>({ok:false,error:'Zlecenie zostało usunięte lub zarchiwizowane.'}),reload:async()=>calls.push('reload'),onClosed:async()=>calls.push('closed')})
  assert.deepEqual(outcome,{released:false,message:'Zlecenie zostało usunięte lub zarchiwizowane.'})
  assert.deepEqual(calls,['reload'])
  const failingReload=await runRelease({complete:async()=>null,reload:async()=>{throw new Error('offline')}})
  assert.deepEqual(failingReload,{released:false,message:'Nie udało się zamknąć zlecenia.'},'błąd odświeżenia nie zasłania powodu odmowy')
})

test('exceptions never leave the release button stuck',async()=>{
  const thrown=await runRelease({complete:async()=>{throw new Error('Brak połączenia z chmurą.')},reload:async()=>{throw new Error('nie wołać')}})
  assert.deepEqual(thrown,{released:false,message:'Brak połączenia z chmurą.'})
  const closedFails=await runRelease({complete:async()=>({ok:true}),onClosed:async()=>{throw new Error('offline')}})
  assert.equal(closedFails.released,true)
  assert.match(closedFails.message,/^Pojazd wydany, ale nie odświeżono widoku: offline/)
})

test('CloseoutPanel guards double clicks and uses runRelease',async()=>{
  const source=await readFile(new URL('../src/main.jsx',import.meta.url),'utf8')
  const panel=source.slice(source.indexOf('function CloseoutPanel'),source.indexOf('function Debtors'))
  assert.match(panel,/if\(closingRef\.current\)return/)
  assert.match(panel,/runRelease\(\{complete:\(\)=>api\.closeout\.complete\(order\.id\),reload,onClosed\}\)/)
  assert.match(panel,/closingRef\.current=outcome\.released/)
  assert.doesNotMatch(panel,/const result=await api\.closeout\.complete/)
})
