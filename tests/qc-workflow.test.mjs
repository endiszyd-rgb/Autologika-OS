import test from 'node:test'
import assert from 'node:assert/strict'
import {QC_PHASES,parseQcDecision,qcDecisionComplete,serializeQcDecision,summarizeQc} from '../src/qc-workflow.mjs'

test('QC separates repair verification from release preparation',()=>{
 assert.equal(QC_PHASES.length,2)
 assert.deepEqual(QC_PHASES.map(phase=>phase.checks.length),[4,4])
 assert.deepEqual(QC_PHASES.flatMap(phase=>phase.checks.map(([key])=>key)),['symptom','dtc','leaks','torque','road','warning','clean','recommend'])
})

test('QC decisions preserve result and workshop note',()=>{
 assert.deepEqual(parseQcDecision({checked:0,note:'@qc:ISSUE\nNieszczelność przy opasce'}),{result:'ISSUE',detail:'Nieszczelność przy opasce'})
 assert.equal(serializeQcDecision('NA','brak jazdy próbnej'),'@qc:NA\nbrak jazdy próbnej')
 assert.equal(qcDecisionComplete('PASS'),true)
 assert.equal(qcDecisionComplete('NA'),true)
 assert.equal(qcDecisionComplete('ISSUE'),false)
})

test('legacy checked rows remain completed after the QC redesign',()=>{
 const rows=QC_PHASES.flatMap(phase=>phase.checks.map(([check_key,label])=>({check_key,label,checked:1,note:''})))
 assert.deepEqual(summarizeQc(rows),{total:8,complete:8,issues:0,pending:0,map:Object.fromEntries(rows.map(row=>[row.check_key,{result:'PASS',detail:''}]))})
})

import {phaseBulkPass,bulkSaveError} from '../src/qc-workflow.mjs'

const repair=QC_PHASES[0]
const row=(check_key,note,checked=0)=>({check_key,checked,note})

test('zbiorcze OK zapisuje tylko niesprawdzone punkty i nie rusza N/D',()=>{
 const plan=phaseBulkPass(repair,{dtc:row('dtc','@qc:NA\nbrak testera',1),leaks:row('leaks','@qc:PASS',1)})
 assert.deepEqual(plan.pending.map(([key])=>key),['symptom','torque'])
 assert.equal(plan.enabled,true)
 assert.equal(plan.label,'✓ Pozostałe OK (2)')
})

test('zbiorcze OK zablokowane, gdy etap ma punkt do poprawy',()=>{
 const plan=phaseBulkPass(repair,{leaks:row('leaks','@qc:ISSUE\nwyciek przy opasce')})
 assert.equal(plan.enabled,false)
 assert.equal(plan.issues,1)
 assert.equal(plan.disabledReason,'Najpierw usuń zaznaczone problemy.')
 assert.ok(!plan.pending.some(([key])=>key==='leaks'))
})

test('pusty etap = „Wszystko OK”, zakończony etap = wyłączony',()=>{
 assert.equal(phaseBulkPass(repair,{}).label,'✓ Wszystko OK')
 assert.equal(phaseBulkPass(repair,{}).pending.length,4)
 const done=Object.fromEntries(repair.checks.map(([key])=>[key,row(key,'',1)]))
 const plan=phaseBulkPass(repair,done)
 assert.equal(plan.enabled,false)
 assert.equal(plan.disabledReason,'Etap udokumentowany.')
})

test('komunikat częściowego błędu zapisu',()=>{
 assert.equal(bulkSaveError([{status:'fulfilled'},{status:'fulfilled'}]),'')
 assert.equal(bulkSaveError([{status:'fulfilled'},{status:'rejected',reason:new Error('Zlecenie zamknięte')}]),'Nie zapisano 1 z 2 punktów kontroli: Zlecenie zamknięte')
 assert.equal(bulkSaveError([{status:'rejected',reason:'offline'}]),'Nie zapisano 1 z 1 punktu kontroli: offline')
})
