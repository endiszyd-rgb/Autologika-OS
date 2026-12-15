import test from 'node:test'
import assert from 'node:assert/strict'
import {moneyExact,duplicateSalesRef,overpaymentFor,parseMoneyInput,parseStoredTime,paymentIssues,paymentMethodLabel,paymentPayload,paymentState,salesDocumentLabel,storedTimeText} from '../src/payment-panel-model.mjs'

test('parseMoneyInput accepts Polish decimal comma and spaces',()=>{
 assert.equal(parseMoneyInput('150,50'),150.5)
 assert.equal(parseMoneyInput(' 1 200,5 '),1200.5)
 assert.equal(parseMoneyInput('99.90 zł'),99.9)
 assert.equal(parseMoneyInput(42),42)
 assert.equal(parseMoneyInput(''),null)
 assert.equal(parseMoneyInput('   '),null)
 assert.ok(Number.isNaN(parseMoneyInput('12a')))
 assert.ok(Number.isNaN(parseMoneyInput('1.200,50')))
})

test('paymentState shows overpayment instead of hiding it as 0 zł',()=>{
 assert.deepEqual(paymentState(600,[{amount:5000}]),{total:600,paid:5000,balance:0,overpaid:4400,coverage:100,settled:true})
 const partial=paymentState(2450,[{amount:1000},{amount:'450.5'}])
 assert.equal(partial.paid,1450.5);assert.equal(partial.balance,999.5);assert.equal(partial.overpaid,0);assert.equal(partial.coverage,59);assert.equal(partial.settled,false)
 const exact=paymentState(0.3,[{amount:0.1},{amount:0.2}])
 assert.equal(exact.balance,0);assert.equal(exact.overpaid,0)
 assert.equal(paymentState(0,[]).coverage,100)
 assert.equal(paymentState(null,null).balance,0)
})

test('paymentIssues explains why a payment cannot be saved',()=>{
 assert.deepEqual(paymentIssues({amount:'150,50'}),[])
 assert.deepEqual(paymentIssues({amount:''}),['Wpisz kwotę wpłaty.'])
 assert.deepEqual(paymentIssues({amount:'abc'}),['Kwota musi być liczbą, np. 150,50.'])
 assert.deepEqual(paymentIssues({amount:'0'}),['Kwota musi być większa od zera.'])
 assert.deepEqual(paymentIssues({amount:'-5'}),['Kwota musi być większa od zera.'])
 assert.deepEqual(paymentIssues({amount:'10,005'}),['Kwota może mieć najwyżej 2 miejsca po przecinku.'])
 assert.deepEqual(paymentIssues({amount:'200000000'}),['Kwota nie może przekraczać 100 000 000 zł.'])
 assert.deepEqual(paymentIssues({amount:'0.29'}),[])
})

test('overpaymentFor warns only above the remaining balance',()=>{
 const state=paymentState(600,[{amount:100}])
 assert.equal(overpaymentFor(state,'500'),0)
 assert.equal(overpaymentFor(state,'500,01'),0.01)
 assert.equal(overpaymentFor(state,'5000'),4500)
 assert.equal(overpaymentFor(paymentState(600,[{amount:600}]),'50'),50)
 assert.equal(overpaymentFor(state,''),0)
 assert.equal(overpaymentFor(state,'x'),0)
})

test('paymentPayload normalizes amount and trims text',()=>{
 assert.deepEqual(paymentPayload({amount:'150,555',method:'BLIK',reference:' T-1 ',note:'  '}),{amount:150.56,method:'BLIK',reference:'T-1',note:''})
 assert.equal(paymentPayload({amount:'10'}).method,'GOTOWKA')
})

test('labels for methods and document types',()=>{
 assert.equal(paymentMethodLabel('GOTOWKA'),'Gotówka')
 assert.equal(paymentMethodLabel('karta'),'Karta')
 assert.equal(paymentMethodLabel('XYZ'),'XYZ')
 assert.equal(paymentMethodLabel(''),'—')
 assert.equal(salesDocumentLabel('FAKTURA'),'Faktura')
})

test('duplicateSalesRef matches same type and number ignoring spaces/case/separators',()=>{
 const refs=[{id:1,document_type:'FAKTURA',document_no:'FV 12/2026'},{id:2,document_type:'PARAGON',document_no:''}]
 assert.equal(duplicateSalesRef(refs,{document_type:'FAKTURA',document_no:'fv12-2026'})?.id,1)
 assert.equal(duplicateSalesRef(refs,{document_type:'PARAGON',document_no:'FV 12/2026'}),null)
 assert.equal(duplicateSalesRef(refs,{document_type:'PARAGON',document_no:''}),null)
 assert.equal(duplicateSalesRef(null,{document_type:'FAKTURA',document_no:'1'}),null)
})

test('stored SQLite timestamps are UTC, ISO strings keep their offset',()=>{
 assert.equal(parseStoredTime('2026-12-15 10:00:00').toISOString(),'2026-12-15T10:00:00.000Z')
 assert.equal(parseStoredTime('2026-12-15T10:00').toISOString(),'2026-12-15T10:00:00.000Z')
 assert.equal(parseStoredTime('2026-12-15T10:00:00+01:00').toISOString(),'2026-12-15T09:00:00.000Z')
 assert.equal(parseStoredTime('2026-12-15T10:00:00.123Z').toISOString(),'2026-12-15T10:00:00.123Z')
 assert.equal(parseStoredTime(''),null)
 assert.equal(parseStoredTime('nonsense'),null)
 assert.equal(storedTimeText(null),'—')
 assert.match(storedTimeText('2026-12-15 10:00:00'),/2026/)
})

test('moneyExact keeps grosze for payments',()=>{
 assert.equal(moneyExact(100.5),'100,50 zł')
 assert.equal(moneyExact(2450),'2 450 zł')
 assert.equal(moneyExact('1234.567'),'1 234,57 zł')
 assert.equal(moneyExact(null),'0 zł')
})
