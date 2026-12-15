// Logika panelu „Płatność” w rozliczeniu zlecenia (bez Reacta – testowana w node --test).

const round2=value=>Math.round((Number(value)||0)*100)/100

export const PAYMENT_METHOD_OPTIONS=[
 {value:'KARTA',label:'Karta'},
 {value:'GOTOWKA',label:'Gotówka'},
 {value:'PRZELEW',label:'Przelew'},
 {value:'BLIK',label:'BLIK'},
 {value:'INNA',label:'Inna'}
]
export const SALES_DOCUMENT_TYPES=[
 {value:'PARAGON',label:'Paragon'},
 {value:'FAKTURA',label:'Faktura'},
 {value:'INNY',label:'Inny'}
]
const labelFrom=(options,value)=>options.find(option=>option.value===String(value||'').toUpperCase())?.label||String(value||'—')
export const paymentMethodLabel=value=>labelFrom(PAYMENT_METHOD_OPTIONS,value)
export const salesDocumentLabel=value=>labelFrom(SALES_DOCUMENT_TYPES,value)

// "150,50", "1 200,5", " 99.9 " -> liczba; puste -> null; niepoprawne -> NaN
export function parseMoneyInput(value){
 if(typeof value==='number')return Number.isFinite(value)?value:Number.NaN
 const text=String(value??'').replace(/[\s ]/g,'').replace(/zł$/i,'').replace(',','.')
 if(!text)return null
 if(!/^-?\d*(\.\d*)?$/.test(text)||text==='.'||text==='-')return Number.NaN
 return Number(text)
}

export function paymentState(total,rows=[]){
 const sum=round2(Number(total)||0)
 const paid=round2((rows||[]).reduce((acc,row)=>acc+(Number(row?.amount)||0),0))
 const difference=round2(sum-paid)
 const balance=difference>0.004?difference:0
 const overpaid=difference<-0.004?-difference:0
 const coverage=sum>0?Math.min(100,Math.round(paid/sum*100)):100
 return {total:sum,paid,balance,overpaid,coverage,settled:balance===0}
}

// Powody blokady zapisu wpłaty (puste = można zapisać)
export function paymentIssues(draft={}){
 const amount=parseMoneyInput(draft.amount)
 if(amount===null)return ['Wpisz kwotę wpłaty.']
 if(Number.isNaN(amount))return ['Kwota musi być liczbą, np. 150,50.']
 if(amount<=0)return ['Kwota musi być większa od zera.']
 if(amount>100000000)return ['Kwota nie może przekraczać 100 000 000 zł.']
 if(Math.abs(amount*100-Math.round(amount*100))>1e-6)return ['Kwota może mieć najwyżej 2 miejsca po przecinku.']
 return []
}

// Nadwyżka ponad pozostałą należność, gdyby zapisać tę kwotę (0 = brak nadpłaty)
export function overpaymentFor(state,amount){
 const value=parseMoneyInput(amount)
 if(value===null||!Number.isFinite(value)||value<=0)return 0
 const excess=round2(value-(state?.balance||0))
 return excess>0.004?excess:0
}

export function paymentPayload(draft={}){
 return {amount:round2(parseMoneyInput(draft.amount)),method:draft.method||'GOTOWKA',reference:String(draft.reference||'').trim(),note:String(draft.note||'').trim()}
}

const normalizeDocNo=value=>String(value||'').toUpperCase().replace(/[\s\-/.]/g,'')
// Ten sam typ i numer dokumentu już zapisany przy zleceniu
export function duplicateSalesRef(refs=[],doc={}){
 const number=normalizeDocNo(doc.document_no)
 if(!number)return null
 const type=String(doc.document_type||'PARAGON').toUpperCase()
 return (refs||[]).find(ref=>String(ref?.document_type||'PARAGON').toUpperCase()===type&&normalizeDocNo(ref?.document_no)===number)||null
}

// SQLite CURRENT_TIMESTAMP ("2026-12-15 10:00:00") jest w UTC; ISO z Z/offsetem bez zmian
export function parseStoredTime(value){
 if(!value)return null
 if(value instanceof Date)return Number.isNaN(value.getTime())?null:value
 const text=String(value).trim()
 const plain=/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)$/.exec(text)
 const date=plain?new Date(`${plain[1]}T${plain[2]}Z`):new Date(text)
 return Number.isNaN(date.getTime())?null:date
}

export function storedTimeText(value){
 const date=parseStoredTime(value)
 return date?date.toLocaleString('pl-PL',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}):'—'
}

// Kwoty wpłat z groszami (money() w aplikacji zaokrągla do pełnych złotych: 100,50 -> „101 zł”)
export function moneyExact(value){
 const amount=round2(value)
 const whole=Number.isInteger(amount)
 return `${amount.toLocaleString('pl-PL',{minimumFractionDigits:whole?0:2,maximumFractionDigits:2,useGrouping:'always'})} zł`.replace(/ | /g,' ')
}
