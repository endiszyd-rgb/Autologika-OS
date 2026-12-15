// Centrum części › Zamówienia: czysta logika kolejki części pod zlecenia (bez Reacta i API).

export const CLOSED_PART_STATUSES=['ZAMONTOWANE','ZWROT_ZAKONCZONY','ANULOWANE']
const NOT_LATE_STATUSES=['ODEBRANE',...CLOSED_PART_STATUSES]

// Statusy, z których akcja zbiorcza może przenieść część do danego statusu (zgodnie z przyciskami w grupie).
export const BATCH_SOURCES={ZAMOWIONE:['DO_ZAMOWIENIA'],ODEBRANE:['ZAMOWIONE','W_DRODZE'],ZAMONTOWANE:['ODEBRANE']}

const fold=value=>String(value??'').replace(/ł/g,'l').replace(/Ł/g,'L').normalize('NFD').replace(/[̀-ͯ]/g,'').toUpperCase()
const words=value=>fold(value).split(/[^A-Z0-9#]+/).filter(Boolean)
const compact=value=>fold(value).replace(/[^A-Z0-9]+/g,'')

function haystack(row={}){
 const text=[row.name,row.brand,row.part_no,row.oe_number,row.barcode,row.plate,row.make,row.model,row.supplier,row.external_order_no,row.notes].map(fold).join(' ')
 const codes=[row.part_no,row.oe_number,row.barcode,row.plate,row.external_order_no].map(compact).filter(Boolean)
 return {text,codes}
}

// Każde słowo zapytania musi pasować (dowolna kolejność, bez polskich znaków).
// "#123" lub "123" pasuje do numeru zlecenia; numery części / rejestracja także bez spacji i kresek.
export function partOrderMatches(row={},query=''){
 const needle=words(query)
 if(!needle.length)return true
 const {text,codes}=haystack(row),orderId=String(row.order_id??'')
 const joined=needle.join('').replace(/#/g,'')
 if(joined.length>=3&&codes.some(code=>code.includes(joined)))return true
 return needle.every(word=>{
  if(word.startsWith('#'))return word.length>1&&orderId===word.slice(1)
  if(/^\d+$/.test(word)&&orderId===word)return true
  return text.includes(word)||(word.length>=3&&codes.some(code=>code.includes(word)))
 })
}

export const filterPartOrders=(rows,query='')=>(Array.isArray(rows)?rows:[]).filter(row=>partOrderMatches(row,query))

export function isPartLate(row={},now=new Date()){
 if(!row.expected_at||NOT_LATE_STATUSES.includes(row.status))return false
 const eta=new Date(row.expected_at)
 return !Number.isNaN(eta.getTime())&&eta.getTime()<now.getTime()
}

export function partOrderStats(rows=[],now=new Date()){
 const list=Array.isArray(rows)?rows:[]
 return {
  toOrder:list.filter(x=>x.status==='DO_ZAMOWIENIA').length,
  late:list.filter(x=>isPartLate(x,now)).length,
  value:list.reduce((sum,x)=>sum+(Number(x.qty)||0)*(Number(x.unit_cost)||0),0)
 }
}

export function batchTargets(list=[],status){
 const allowed=BATCH_SOURCES[status]||[]
 return (Array.isArray(list)?list:[]).filter(x=>allowed.includes(x.status)).map(x=>x.id)
}

export function pluralPl(count,one,few,many){
 const n=Math.abs(Math.trunc(Number(count)||0)),last=n%10,lastTwo=n%100
 if(n===1)return one
 if(last>=2&&last<=4&&(lastTwo<12||lastTwo>14))return few
 return many
}
export const positionsLabel=count=>`${count} ${pluralPl(count,'pozycja','pozycje','pozycji')}`

// Formularz „Oznacz zamówione”: numer zamówienia hurtowni i ETA są opcjonalne.
export function validateOrderedDraft(draft={},now=new Date()){
 const orderNo=String(draft.orderNo??'').trim(),eta=String(draft.eta??'').trim(),errors=[]
 if(orderNo.length>80)errors.push('Numer zamówienia może mieć najwyżej 80 znaków.')
 let expectedAt=null
 if(eta){
  const date=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(eta)?new Date(eta):null
  if(!date||Number.isNaN(date.getTime()))errors.push('Podaj poprawną datę i godzinę dostawy.')
  else if(date.getTime()<now.getTime()-24*3600*1000)errors.push('Data dostawy nie może być w przeszłości.')
  else expectedAt=eta
 }
 return {ok:!errors.length,errors,orderNo,expectedAt}
}

export function friendlyError(reason){
 const text=String(reason?.message||reason||'').replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/,'').trim()
 return text||'Nieznany błąd. Spróbuj ponownie.'
}

export const PART_STATUS_LABELS={DO_ZAMOWIENIA:'Do zamówienia',ZAMOWIONE:'Zamówione',W_DRODZE:'W drodze',ODEBRANE:'Odebrane',ZAMONTOWANE:'Zamontowane',DO_ZWROTU:'Do zwrotu',ZWROT_ZAKONCZONY:'Zwrot zakończony',ANULOWANE:'Anulowane'}
export const partStatusLabel=status=>PART_STATUS_LABELS[status]||String(status||'').replaceAll('_',' ')
