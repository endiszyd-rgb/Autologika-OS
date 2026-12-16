import parser from '../shared/delivery-document-parser.cjs'

const {textKey,roundMoney}=parser

// Same number parsing as shared/delivery-review.cjs (accepts "12,50").
export const deliveryNumber=value=>typeof value==='number'?value:typeof value==='string'&&value.trim()!==''?Number(value.trim().replace(',','.')):NaN

export const MAX_DELIVERY_ITEMS=200

export function pluralPl(count,one,few,many){
 const n=Math.abs(Math.trunc(Number(count)||0)),last=n%10,lastTwo=n%100
 if(n===1)return one
 if(last>=2&&last<=4&&!(lastTwo>=12&&lastTwo<=14))return few
 return many
}
// Not named countPl: PR #32 imports countPl(value,forms[]) from format.mjs into the same screen (BUG-06).
export const countWithForms=(count,one,few,many)=>`${Number(count||0).toLocaleString('pl-PL')} ${pluralPl(count,one,few,many)}`

// Mirrors validateDelivery() in shared/delivery-review.cjs, but reports every problem of one
// table row (with the field it belongs to) instead of throwing on the first one.
export function deliveryRowProblems(item){
 if(!item||item.enabled===false)return []
 const problems=[],qty=deliveryNumber(item.qty),cost=deliveryNumber(item.unit_cost),vat=deliveryNumber(item.vat_rate??23)
 if(!textKey(item.part_no))problems.push({field:'part_no',message:'brak numeru katalogowego'})
 if(!String(item.name||'').trim())problems.push({field:'name',message:'brak nazwy części'})
 if(!Number.isInteger(qty)||qty<=0)problems.push({field:'qty',message:'ilość musi być pełną liczbą sztuk (1, 2, 3…)'})
 else if(qty>100000)problems.push({field:'qty',message:'ilość większa niż 100 000 szt.'})
 if(!Number.isFinite(cost)||cost<0||cost>100000000)problems.push({field:'unit_cost',message:'niepoprawna cena zakupu netto'})
 if(!Number.isFinite(vat)||vat<0||vat>100)problems.push({field:'vat_rate',message:'stawka VAT poza zakresem 0–100%'})
 if(!problems.some(problem=>['qty','unit_cost','vat_rate'].includes(problem.field))&&item.gross_total!=null){
  const gross=deliveryNumber(item.gross_total),net=roundMoney(qty*cost),expected=roundMoney(net+roundMoney(net*vat/100))
  if(!Number.isFinite(gross)||gross<0)problems.push({field:'gross_total',message:'niepoprawna wartość brutto'})
  else if(Math.abs(gross-expected)>qty*.005*(1+vat/100)+.02)problems.push({field:'gross_total',message:'netto i brutto są niespójne'})
 }
 return problems
}

// Problems keyed by row key; row numbers are positions in the whole table (disabled rows included),
// so "Wiersz 4" always points at the 4th row the user sees.
export function deliveryReview(items=[]){
 const rows=new Map(),blockers=[]
 let selected=0
 items.forEach((item,index)=>{
  if(item.enabled===false)return
  selected++
  const problems=deliveryRowProblems(item)
  if(problems.length){rows.set(item.key,new Set(problems.map(problem=>problem.field)));blockers.push(`Wiersz ${index+1}: ${problems.map(problem=>problem.message).join(', ')}`)}
 })
 if(!selected)blockers.unshift('Zaznacz co najmniej jedną pozycję do przyjęcia.')
 if(selected>MAX_DELIVERY_ITEMS)blockers.unshift(`Jedna dostawa może zawierać maksymalnie ${MAX_DELIVERY_ITEMS} pozycji (zaznaczono ${selected}).`)
 return {rows,blockers,selected}
}

// Difference between the document total read by OCR and the sum of selected rows (same 0.10 zł
// tolerance as confirmDelivery). null when the document total is unknown.
export function deliveryTotalDifference(documentGross,items=[]){
 const documentTotal=deliveryNumber(documentGross)
 if(!(documentTotal>0))return null
 const selectedGross=roundMoney(items.filter(item=>item.enabled!==false).reduce((sum,item)=>{const value=deliveryNumber(item.gross_total);return sum+(Number.isFinite(value)?value:0)},0))
 const difference=roundMoney(selectedGross-documentTotal)
 return {documentTotal,selectedGross,difference,mismatch:Math.abs(difference)>.1}
}

export function doneSummary(result){
 const created=Number(result?.created||0),updated=Number(result?.updated||0)
 const createdText=`${countWithForms(created,'nową kartę części','nowe karty części','nowych kart części')}`,updatedText=`${countWithForms(updated,'istniejącej karty','istniejących kart','istniejących kart')}`
 const detail=created&&updated?`Utworzono ${createdText} i zwiększono stan ${updatedText}.`:created?`Utworzono ${createdText}.`:updated?`Zwiększono stan ${updatedText}.`:'Stany magazynowe nie zmieniły się.'
 return {headline:`${countWithForms(result?.item_count,'pozycja trafiła','pozycje trafiły','pozycji trafiło')} do magazynu`,detail}
}
