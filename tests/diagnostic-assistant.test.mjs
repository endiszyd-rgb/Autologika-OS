import test from 'node:test'
import assert from 'node:assert/strict'
import {analyzeDiagnostic,diagnosticTokens} from '../src/diagnostic-assistant.mjs'

const catalog=[
 {group:'EGR, DPF/GPF i emisje spalin',job:{id:'dpf-test',name:'Diagnostyka czujnika różnicy ciśnień',scope:'Pomiary czujnika i przewodów'},variant:{id:'standard',name:'standard',customer_description:'Diagnostyka DPF'}},
 {group:'Układ hamulcowy',job:{id:'pads',name:'Wymiana klocków hamulcowych',scope:'Wymiana'},variant:{id:'front',name:'przód',customer_description:'Wymiana klocków'}}
]

test('normalizuje polskie objawy do tokenów',()=>{
 assert.deepEqual(diagnosticTokens('Różnica ciśnień i błędy doładowania'),['roznica','cisnien','doladowania'])
})

test('łączy DTC i objaw DPF z właściwą procedurą',()=>{
 const result=analyzeDiagnostic({order:{complaint:'Brak mocy i częste wypalanie DPF'},diagnostic:{dtcs:'P2453',measurements:'35 mbar na biegu jałowym'},catalog,knowledge:{results:[{id:7,title:'DPF'}],hints:[]}})
 assert.equal(result.confidence,'ŚREDNIA')
 assert.equal(result.hypotheses[0].id,'dpf')
 assert.equal(result.suggestions[0].workId,'dpf-test')
 assert.ok(result.checklist.some(item=>item.includes('różnicę ciśnień')))
 assert.deepEqual(result.codes,['P2453'])
})

test('bez danych nie zgaduje przyczyny',()=>{
 const result=analyzeDiagnostic({catalog})
 assert.equal(result.confidence,'NISKA')
 assert.equal(result.hypotheses[0].id,'general')
 assert.equal(result.suggestions.length,0)
})

import {copilotApplyPlan,copilotErrorText,copilotPlan} from '../src/diagnostic-assistant.mjs'

const ruleResult={hypotheses:[{title:'Doładowanie',text:'Nieszczelność dolotu',evidence:['P0299']}],checklist:['Test dymny dolotu','Pomiar ciśnienia doładowania']}

test('copilotPlan: hipotezy regułowe i plan testów, AI ma pierwszeństwo',()=>{
 const plan=copilotPlan({result:ruleResult})
 assert.equal(plan.hypothesis,'1. Doładowanie: Nieszczelność dolotu [przesłanki: P0299]')
 assert.equal(plan.recommendation,'Plan weryfikacji:\n1. Test dymny dolotu\n2. Pomiar ciśnienia doładowania')
 const ai=copilotPlan({result:ruleResult,aiResult:{hypotheses:[{title:'Turbo',reason:'Luz wirnika',confidence:'średnia'}],next_tests:['Oględziny turbiny']}})
 assert.equal(ai.hypothesis,'1. Turbo: Luz wirnika [pewność: średnia]')
 assert.equal(ai.recommendation,'Plan weryfikacji:\n1. Oględziny turbiny')
 assert.deepEqual(copilotPlan({result:{hypotheses:[],checklist:[]}}),{hypothesis:'',recommendation:''})
 const aiOnlyTests=copilotPlan({result:ruleResult,aiResult:{hypotheses:[],next_tests:['A']}})
 assert.match(aiOnlyTests.hypothesis,/^1\. Doładowanie/)
})

test('copilotApplyPlan: puste pola są wypełniane bez potwierdzenia',()=>{
 const plan=copilotApplyPlan({id:5,symptom_confirmed:'',hypothesis:'',recommendation:''},copilotPlan({result:ruleResult}),'brak mocy')
 assert.equal(plan.needsConfirm,false)
 assert.equal(plan.changed,true)
 assert.equal(plan.next.id,5)
 assert.equal(plan.next.symptom_confirmed,'brak mocy')
 assert.match(plan.next.hypothesis,/Doładowanie/)
 assert.match(plan.next.recommendation,/^Plan weryfikacji:/)
})

test('copilotApplyPlan: tekst mechanika zostaje, wynik dopisany pod nim po potwierdzeniu',()=>{
 const diag={symptom_confirmed:'Szarpie przy 2000 obr.',hypothesis:'Moja hipoteza: zawór N75',recommendation:'Wymienić przewód podciśnienia'}
 const plan=copilotApplyPlan(diag,copilotPlan({result:ruleResult}),'inny opis')
 assert.equal(plan.needsConfirm,true)
 assert.deepEqual(plan.appendedLabels,['Hipotezy i plan testów','Zalecenie'])
 assert.ok(plan.next.hypothesis.startsWith('Moja hipoteza: zawór N75\n\n— Copilot diagnostyczny —\n1. Doładowanie'))
 assert.ok(plan.next.recommendation.startsWith('Wymienić przewód podciśnienia\n\n'))
 assert.equal(plan.next.symptom_confirmed,'Szarpie przy 2000 obr.')
 assert.equal(diag.hypothesis,'Moja hipoteza: zawór N75')
})

test('copilotApplyPlan: ponowne przeniesienie nie dubluje wyniku',()=>{
 const first=copilotApplyPlan({hypothesis:'Ręczna',recommendation:''},copilotPlan({result:ruleResult}),'')
 const second=copilotApplyPlan(first.next,copilotPlan({result:ruleResult}),'')
 assert.equal(second.changed,false)
 assert.equal(second.needsConfirm,false)
 assert.equal(second.next.hypothesis,first.next.hypothesis)
 const filled=copilotApplyPlan({},copilotPlan({result:ruleResult}),'')
 assert.equal(copilotApplyPlan(filled.next,copilotPlan({result:ruleResult}),'').changed,false)
})

test('copilotApplyPlan: tylko jedno pole zajęte pyta tylko o nie; diag null; pusty wynik',()=>{
 const plan=copilotApplyPlan({hypothesis:'',recommendation:'Zalecenie warsztatu'},copilotPlan({result:ruleResult}),'')
 assert.deepEqual(plan.appendedLabels,['Zalecenie'])
 assert.equal(copilotApplyPlan(null,copilotPlan({result:ruleResult}),'x').next.symptom_confirmed,'x')
 assert.equal(copilotApplyPlan({},{hypothesis:'',recommendation:''},'').empty,true)
})

test('copilotErrorText usuwa prefiks IPC',()=>{
 assert.equal(copilotErrorText(new Error("Error invoking remote method 'assistant:search': Error: Baza zablokowana")),'Baza zablokowana')
 assert.equal(copilotErrorText('Brak sieci'),'Brak sieci')
 assert.equal(copilotErrorText(null),'Nieznany błąd')
})
