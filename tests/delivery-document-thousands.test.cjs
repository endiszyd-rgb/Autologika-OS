const test=require('node:test')
const assert=require('node:assert/strict')
const {parseDeliveryDocument,polishNumber}=require('../shared/delivery-document-parser.cjs')

const documentWith=(rows,total)=>`
XENO-ŚWIST Danuta Świst
Wydanie zewnętrzne nr: 3/WZ/2025/16970
Data dostawy/wykonania usługi 10/12/2025
Lp. Kod towaru Nazwa towaru/usługi Ilość J.M Cena jedn Netto Wartość Netto VAT Kwota Wartość Brutto
${rows.join('\n')}
Razem: x
Wartość dokumentu:${total}
`
const summary=parsed=>parsed.items.map(row=>[row.part_no,row.qty,row.unit_cost,row.net_total,row.vat_rate,row.vat_amount,row.gross_total,row.confidence])
const filter='2 KTMANHU726/2X FILTR OLEJU 1.00 SZT 16.27 16.27 23 3.74 20.01'

for(const [label,net,vat,gross,total] of [
 ['spacja + kropka','1 234.56','283.95','1 518.51','1 538.52'],
 ['spacja + przecinek','1 234,56','283,95','1 518,51','1 538,52'],
 ['kropka tysięcy + przecinek','1.234,56','283,95','1.518,51','1.538,52']
]){
 test(`kwota ≥ 1000 zł z separatorem tysięcy (${label}) nie jest obcinana`,()=>{
  const parsed=parseDeliveryDocument(documentWith([`1 KTSACHS3000951 ZESTAW SPRZĘGŁA VW 1.00 SZT ${net} ${net} 23 ${vat} ${gross}`,filter],total))
  assert.deepEqual(summary(parsed),[
   ['KTSACHS3000951',1,1234.56,1234.56,23,283.95,1518.51,'GOOD'],
   ['KTMANHU726/2X',1,16.27,16.27,23,3.74,20.01,'GOOD']
  ])
  assert.equal(parsed.gross_total,1538.52)
  assert.deepEqual(parsed.warnings,[])
 })
}

test('kolumna stawki VAT przed kwotą VAT ≥ 100 zł nie jest sklejana jako tysiące',()=>{
 const parsed=parseDeliveryDocument(documentWith(['1 KTLUK6240 SPRZĘGŁO KOMPLET 1.00 SZT 900.00 900.00 23 207.00 1 107.00'],'1 107.00'))
 assert.deepEqual(summary(parsed),[['KTLUK6240',1,900,900,23,207,1107,'GOOD']])
 assert.deepEqual(parsed.warnings,[])
})

test('kilka sztuk: cena jednostkowa < 1000, wartość ≥ 1000',()=>{
 const parsed=parseDeliveryDocument(documentWith(['1 KTBOSCH0986 TARCZA HAMULCOWA 10 SZT 100.00 1 000.00 23 230.00 1 230.00'],'1 230,00'))
 assert.deepEqual(summary(parsed),[['KTBOSCH0986',10,100,1000,23,230,1230,'GOOD']])
 assert.deepEqual(parsed.warnings,[])
})

test('brak separatora tysięcy – bez zmian',()=>{
 const parsed=parseDeliveryDocument(documentWith(['1 KTSACHS3000951 ZESTAW SPRZĘGŁA VW 1.00 SZT 1234.56 1234.56 23 283.95 1518.51',filter],'1538.52'))
 assert.deepEqual(summary(parsed).map(row=>row[2]),[1234.56,16.27])
 assert.equal(parsed.gross_total,1538.52)
})

test('obcięta suma dokumentu nie maskuje pominiętego wiersza',()=>{
 const parsed=parseDeliveryDocument(documentWith([filter],'1 538,52'))
 assert.equal(parsed.gross_total,1538.52)
 assert.match(parsed.warnings.join(' '),/pominął wiersza/)
})

test('polishNumber rozumie separatory tysięcy',()=>{
 assert.equal(polishNumber('1.234,56'),1234.56)
 assert.equal(polishNumber('1 234,56'),1234.56)
 assert.equal(polishNumber('12.345.678,90'),12345678.9)
 assert.equal(polishNumber('12.50'),12.5)
 assert.equal(polishNumber('17,89'),17.89)
 assert.equal(polishNumber('17:89'),17.89)
})
