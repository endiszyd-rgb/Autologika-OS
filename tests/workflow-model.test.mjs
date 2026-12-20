import test from 'node:test'
import assert from 'node:assert/strict'
import {adjacentStage,stageMove} from '../src/workflow-model.mjs'

const stages=['PRZYJETE','DIAGNOZA','WYCENA','GOTOWE']
const rows=[{id:7,status:'DIAGNOZA'},{id:8,status:'GOTOWE'}]

test('wyznacza poprzedni i następny etap',()=>{
 assert.equal(adjacentStage(stages,'DIAGNOZA',1),'WYCENA')
 assert.equal(adjacentStage(stages,'DIAGNOZA',-1),'PRZYJETE')
 assert.equal(adjacentStage(stages,'PRZYJETE',-1),null)
 assert.equal(adjacentStage(stages,'GOTOWE',1),null)
 assert.equal(adjacentStage(stages,'WYDANE',1),null)
})

test('pomija upuszczenie w tym samym etapie i nieprawidłowe dane',()=>{
 assert.deepEqual(stageMove(rows,'7','WYCENA',stages),{id:7,status:'WYCENA'})
 assert.equal(stageMove(rows,'7','DIAGNOZA',stages),null)
 assert.equal(stageMove(rows,'tekst z innej aplikacji','WYCENA',stages),null)
 assert.equal(stageMove(rows,'','WYCENA',stages),null)
 assert.equal(stageMove(rows,'99','WYCENA',stages),null)
 assert.equal(stageMove(rows,'8','WYDANE',stages),null)
})
