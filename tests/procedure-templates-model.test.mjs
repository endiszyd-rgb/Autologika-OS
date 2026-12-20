import test from 'node:test'
import assert from 'node:assert/strict'
import {catalogCopyDraft,filterCatalog,filterCustom,findExistingCopy,latestOnly,loadTemplates,normalizeTemplateNumbers,parseDecimal,saveOutcome,templateErrorText,templateSaveBlockers} from '../src/procedure-templates-model.mjs'

const entry=(group,job,variant,extra={})=>({group,job:{name:job,scope:extra.scope||''},variant:{name:variant,customer_description:extra.desc||'',hours:extra.hours,price:extra.price},procedure:{pre:['a'],steps:['b'],qc:['c'],parts:[],materials:[],recommendations:[],safety:[],customerScope:extra.customerScope}})

test('parseDecimal accepts comma and dot, rejects garbage',()=>{
 assert.equal(parseDecimal('1,5'),1.5)
 assert.equal(parseDecimal(' 220.50 '),220.5)
 assert.equal(parseDecimal('1 200'),1200)
 assert.equal(parseDecimal(2),2)
 assert.equal(parseDecimal(''),null)
 assert.equal(parseDecimal('abc'),null)
 assert.equal(parseDecimal('1,2,3'),null)
 assert.equal(parseDecimal(null),null)
})

test('catalog search matches words in any order, without Polish diacritics, within group',()=>{
 const catalog=[entry('Hamulce','Wymiana tarcz i klocków','Oś przednia'),entry('Hamulce','Wymiana klocków','Oś tylna'),entry('Silnik','Wymiana rozrządu','Pasek')]
 assert.deepEqual(filterCatalog(catalog,{query:'przednia tarcz'}).map(x=>x.variant.name),['Oś przednia'])
 assert.equal(filterCatalog(catalog,{query:'klockow'}).length,2)
 assert.equal(filterCatalog(catalog,{query:'WYMIANA',group:'Silnik'}).length,1)
 assert.equal(filterCatalog(catalog,{query:'  '}).length,3)
 assert.equal(filterCatalog(catalog,{query:'tarcz silnik'}).length,0)
})

test('custom template search uses name, group, variant and scope',()=>{
 const rows=[{name:'Olej + filtr',group_name:'Serwis',variant:'5W30',scope:'Wymiana oleju silnikowego'},{name:'Geometria',group_name:'Zawieszenie',variant:'standard',scope:''}]
 assert.deepEqual(filterCustom(rows,'silnikowego olej').map(x=>x.name),['Olej + filtr'])
 assert.equal(filterCustom(rows,'').length,2)
})

test('save blockers explain why saving is disabled',()=>{
 assert.deepEqual(templateSaveBlockers({name:'Test',hours:'1,5',rate:'220'}),[])
 assert.deepEqual(templateSaveBlockers({name:'Test',hours:1,rate:0}),[])
 const reasons=templateSaveBlockers({name:'  ',hours:'0',rate:''})
 assert.equal(reasons.length,3)
 assert.match(reasons[0],/nazwę/)
 assert.match(reasons[1],/większy od zera/)
 assert.match(reasons[2],/stawkę/)
 assert.match(templateSaveBlockers({name:'x',hours:'x',rate:'-5'}).join(' '),/czas pracy.*ujemna/i)
 assert.match(templateSaveBlockers({name:'x',hours:1,rate:'abc'})[0],/liczbą/)
})

test('normalizeTemplateNumbers converts comma decimals before saving',()=>{
 assert.deepEqual(normalizeTemplateNumbers({name:' Szablon ',hours:'1,5',rate:'220,50',steps:['a']}),{name:'Szablon',hours:1.5,rate:220.5,steps:['a']})
})

test('existing copy detection ignores case and diacritics, treats empty variant as standard',()=>{
 const rows=[{id:7,name:'Wymiana klocków',group_name:'Hamulce',variant:'Oś przednia'},{id:8,name:'Geometria',group_name:'Zawieszenie',variant:''}]
 assert.equal(findExistingCopy(rows,{name:'wymiana KLOCKOW',group_name:'hamulce',variant:'os przednia'}).id,7)
 assert.equal(findExistingCopy(rows,{name:'Wymiana klocków',group_name:'Hamulce',variant:'Oś tylna'}),null)
 assert.equal(findExistingCopy(rows,{name:'Geometria',group_name:'Zawieszenie',variant:'standard'}).id,8)
 assert.equal(findExistingCopy(null,{name:'x'}),null)
})

test('catalog copy draft: price per hour, configured rate fallback, missing rate needs form',()=>{
 const x=entry('Hamulce','Klocki','Przód',{customerScope:'Zakres dla klienta'})
 let result=catalogCopyDraft(x,{hours:2,price:300},180)
 assert.equal(result.draft.rate,150);assert.equal(result.needsRate,false);assert.equal(result.draft.scope,'Zakres dla klienta')
 result=catalogCopyDraft(x,{hours:1.5,price:null},220)
 assert.equal(result.draft.rate,220);assert.equal(result.needsRate,false)
 result=catalogCopyDraft(x,{hours:1,price:null},undefined)
 assert.equal(result.draft.rate,'');assert.equal(result.needsRate,true)
 result=catalogCopyDraft(x,{hours:0,price:100},200)
 assert.equal(result.draft.hours,1);assert.equal(result.draft.rate,200)
})

test('saveOutcome treats {ok:false} as error and anything else as success',()=>{
 assert.deepEqual(saveOutcome({id:3}),{ok:true})
 assert.deepEqual(saveOutcome(true),{ok:true})
 assert.deepEqual(saveOutcome(undefined),{ok:true})
 assert.deepEqual(saveOutcome({ok:false,error:'Brak połączenia'}),{ok:false,error:'Brak połączenia'})
 assert.equal(saveOutcome({ok:false}).ok,false)
})

test('templateErrorText strips Electron IPC prefix',()=>{
 assert.equal(templateErrorText(new Error("Error invoking remote method 'workTemplates:create': Error: SQLITE_BUSY")),'SQLITE_BUSY')
 assert.equal(templateErrorText(null,'fallback'),'fallback')
})

test('loadTemplates returns rows or a readable error without throwing',async()=>{
 assert.deepEqual(await loadTemplates({workTemplates:{list:async()=>[{id:1}]}}),{rows:[{id:1}],error:''})
 const failed=await loadTemplates({workTemplates:{list:async()=>{throw new Error('disk I/O error')}}})
 assert.equal(failed.rows,null);assert.match(failed.error,/disk I\/O error/)
 assert.match((await loadTemplates({workTemplates:{list:async()=>({ok:false})}})).error,/nieprawidłowa/)
})

test('latestOnly marks only the newest request as current',()=>{
 const guard=latestOnly(),first=guard.next(),second=guard.next()
 assert.equal(first(),false);assert.equal(second(),true)
})
