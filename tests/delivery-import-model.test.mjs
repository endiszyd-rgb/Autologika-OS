import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {pluralPl,countWithForms,deliveryRowProblems,deliveryReview,deliveryTotalDifference,doneSummary,MAX_DELIVERY_ITEMS} from '../src/delivery-import-model.mjs'

const require=createRequire(import.meta.url)
const review=require('../shared/delivery-review.cjs')

const row=(over={})=>({key:over.key||Math.random().toString(36),enabled:true,part_no:'0 986 494 524',name:'Klocki hamulcowe',qty:2,unit_cost:100,vat_rate:23,gross_total:246,...over})

test('pluralPl handles Polish forms including 12-14 and 22-24',()=>{
 assert.equal(pluralPl(1,'pozycja','pozycje','pozycji'),'pozycja')
 assert.equal(pluralPl(2,'pozycja','pozycje','pozycji'),'pozycje')
 assert.equal(pluralPl(5,'pozycja','pozycje','pozycji'),'pozycji')
 assert.equal(pluralPl(12,'pozycja','pozycje','pozycji'),'pozycji')
 assert.equal(pluralPl(22,'pozycja','pozycje','pozycji'),'pozycje')
 assert.equal(pluralPl(0,'pozycja','pozycje','pozycji'),'pozycji')
 assert.equal(countWithForms(12345,'szt.','szt.','szt.').replace(/\s/g,' '),'12 345 szt.')
})

test('valid row has no problems; disabled rows are ignored',()=>{
 assert.deepEqual(deliveryRowProblems(row()),[])
 assert.deepEqual(deliveryRowProblems(row({enabled:false,part_no:'',qty:0})),[])
 assert.deepEqual(deliveryRowProblems(row({unit_cost:'100,00',gross_total:'246'})),[])
})

test('row problems name the field',()=>{
 const fields=item=>deliveryRowProblems(item).map(problem=>problem.field)
 assert.deepEqual(fields(row({part_no:'  -- '})),['part_no'])
 assert.deepEqual(fields(row({name:'  '})),['name'])
 assert.deepEqual(fields(row({qty:'1.5'})),['qty'])
 assert.deepEqual(fields(row({qty:''})),['qty'])
 assert.deepEqual(fields(row({qty:0})),['qty'])
 assert.deepEqual(fields(row({qty:100001,gross_total:null})),['qty'])
 assert.deepEqual(fields(row({unit_cost:-1})),['unit_cost'])
 assert.deepEqual(fields(row({vat_rate:150})),['vat_rate'])
 assert.deepEqual(fields(row({gross_total:300})),['gross_total'])
 assert.deepEqual(fields(row({gross_total:-5})),['gross_total'])
})

test('per-row check agrees with shared validateDelivery',()=>{
 const cases=[row(),row({part_no:''}),row({name:''}),row({qty:'2,5'}),row({qty:3}),row({unit_cost:'abc'}),row({vat_rate:'8',gross_total:216}),row({vat_rate:-1}),row({gross_total:246.03}),row({gross_total:247}),row({gross_total:null}),row({qty:'7',unit_cost:'0'})]
 for(const item of cases){
  let ok=true
  try{review.validateDelivery({items:[item]})}catch{ok=false}
  assert.equal(deliveryRowProblems(item).length===0,ok,JSON.stringify(item))
 }
})

test('blockers use table row numbers, counting disabled rows',()=>{
 const items=[row({key:'a'}),row({key:'b',enabled:false,part_no:''}),row({key:'c',name:''}),row({key:'d',qty:0,part_no:''})]
 const result=deliveryReview(items)
 assert.equal(result.selected,3)
 assert.deepEqual(result.blockers,['Wiersz 3: brak nazwy części','Wiersz 4: brak numeru katalogowego, ilość musi być pełną liczbą sztuk (1, 2, 3…)'])
 assert.deepEqual([...result.rows.get('d')],['part_no','qty'])
 assert.equal(result.rows.has('b'),false)
})

test('nothing selected and too many rows block import',()=>{
 assert.deepEqual(deliveryReview([row({enabled:false})]).blockers,['Zaznacz co najmniej jedną pozycję do przyjęcia.'])
 assert.deepEqual(deliveryReview([]).blockers,['Zaznacz co najmniej jedną pozycję do przyjęcia.'])
 const many=Array.from({length:MAX_DELIVERY_ITEMS+1},(_,index)=>row({key:String(index)}))
 assert.match(deliveryReview(many).blockers[0],/maksymalnie 200 pozycji \(zaznaczono 201\)/)
})

test('document total difference only counts selected rows',()=>{
 assert.equal(deliveryTotalDifference(0,[row()]),null)
 assert.equal(deliveryTotalDifference('',[row()]),null)
 assert.deepEqual(deliveryTotalDifference(492,[row(),row()]),{documentTotal:492,selectedGross:492,difference:0,mismatch:false})
 assert.deepEqual(deliveryTotalDifference('492,00',[row(),row({enabled:false})]),{documentTotal:492,selectedGross:246,difference:-246,mismatch:true})
 assert.equal(deliveryTotalDifference(246.08,[row()]).mismatch,false)
 assert.equal(deliveryTotalDifference(246,[row(),row({gross_total:'x'})]).mismatch,false)
})

test('done summary uses correct Polish forms',()=>{
 assert.deepEqual(doneSummary({item_count:1,created:1,updated:0}),{headline:'1 pozycja trafiła do magazynu',detail:'Utworzono 1 nową kartę części.'})
 assert.deepEqual(doneSummary({item_count:3,created:2,updated:1}),{headline:'3 pozycje trafiły do magazynu',detail:'Utworzono 2 nowe karty części i zwiększono stan 1 istniejącej karty.'})
 assert.deepEqual(doneSummary({item_count:5,created:0,updated:5}),{headline:'5 pozycji trafiło do magazynu',detail:'Zwiększono stan 5 istniejących kart.'})
})
