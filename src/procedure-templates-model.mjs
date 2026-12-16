// Logika strony „Szablony prac” (ProcedureTemplates) – bez Reacta, testowana w node:test.

const ELECTRON_PREFIX=/^Error invoking remote method '[^']+': (?:Error: )?/

export function templateErrorText(error,fallback='Operacja nie powiodła się.'){
 const text=String(error?.message||error||'').replace(ELECTRON_PREFIX,'').trim()
 return text||fallback
}

// "1,5" i "1.5" -> 1.5; puste lub nieliczbowe -> null.
export function parseDecimal(value){
 if(value==null)return null
 if(typeof value==='number')return Number.isFinite(value)?value:null
 const text=String(value).replace(/\s+/g,'').replace(',','.')
 if(!text||!/^-?\d*\.?\d+$|^-?\d+\.$/.test(text))return null
 const number=Number(text)
 return Number.isFinite(number)?number:null
}

const fold=value=>String(value||'').toLocaleLowerCase('pl').normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/ł/g,'l')
export const searchTokens=query=>fold(query).split(/\s+/).filter(Boolean)

// Każde słowo zapytania musi wystąpić w tekście – w dowolnej kolejności, bez polskich znaków.
export function matchesTokens(text,tokens){
 if(!tokens.length)return true
 const haystack=fold(text)
 return tokens.every(token=>haystack.includes(token))
}

export const catalogEntryText=entry=>[entry?.group,entry?.job?.name,entry?.variant?.name,entry?.variant?.customer_description,entry?.job?.scope].filter(Boolean).join(' ')
export const customTemplateText=row=>[row?.group_name,row?.name,row?.variant,row?.scope].filter(Boolean).join(' ')

export function filterCatalog(catalog,{query='',group='WSZYSTKIE'}={}){
 const tokens=searchTokens(query)
 return catalog.filter(entry=>(group==='WSZYSTKIE'||entry.group===group)&&matchesTokens(catalogEntryText(entry),tokens))
}

export function filterCustom(rows,query=''){
 const tokens=searchTokens(query)
 return rows.filter(row=>matchesTokens(customTemplateText(row),tokens))
}

// Powody, dla których „Zapisz szablon” jest zablokowany – pokazywane użytkownikowi.
export function templateSaveBlockers(edit){
 const reasons=[]
 if(!String(edit?.name||'').trim())reasons.push('Podaj nazwę szablonu.')
 const hours=parseDecimal(edit?.hours)
 if(hours==null)reasons.push('Podaj czas pracy w godzinach (np. 1,5).')
 else if(hours<=0)reasons.push('Czas pracy musi być większy od zera.')
 const rate=parseDecimal(edit?.rate)
 if(String(edit?.rate??'').trim()==='')reasons.push('Podaj stawkę za godzinę (0 zł/h, jeśli bez ceny).')
 else if(rate==null)reasons.push('Stawka musi być liczbą (np. 220 lub 220,50).')
 else if(rate<0)reasons.push('Stawka nie może być ujemna.')
 return reasons
}

const sameText=(a,b)=>fold(a).trim()===fold(b).trim()

// Istniejąca własna kopia tego samego wariantu katalogu (ta sama grupa, nazwa i wariant).
export function findExistingCopy(rows,draft){
 return (rows||[]).find(row=>sameText(row.name,draft?.name)&&sameText(row.group_name,draft?.group_name)&&sameText(row.variant||'standard',draft?.variant||'standard'))||null
}

// Szkic własnego szablonu z wariantu katalogu; rate=null oznacza brak stawki warsztatu (trzeba uzupełnić w formularzu).
export function catalogCopyDraft(entry,variant,configuredRate){
 const hours=Number(variant?.hours)
 const price=variant?.price
 const rate=price!=null&&hours>0?price/hours:(configuredRate??null)
 const p=entry.procedure||{}
 return {
  draft:{name:entry.job.name,group_name:entry.group,variant:entry.variant.name,scope:p.customerScope||entry.variant.customer_description||entry.job.scope||'',hours:Number.isFinite(hours)&&hours>0?hours:1,rate:rate??'',pre:p.pre||[],steps:p.steps||[],qc:p.qc||[],parts:p.parts||[],materials:p.materials||[],recommendations:p.recommendations||[],safety:p.safety||[]},
  needsRate:rate==null||!Number.isFinite(Number(rate))
 }
}

// Liczby z formularza (także z przecinkiem) zamieniane na wartości liczbowe przed zapisem.
export function normalizeTemplateNumbers(payload){
 const hours=parseDecimal(payload.hours),rate=parseDecimal(payload.rate)
 return {...payload,name:String(payload.name||'').trim(),hours:hours??payload.hours,rate:rate??payload.rate}
}

// Wynik zapisu: wyjątek lub odpowiedź {ok:false} (PWA) traktujemy jako błąd.
export function saveOutcome(result){
 if(result&&typeof result==='object'&&result.ok===false)return {ok:false,error:templateErrorText(result.error,'Nie udało się zapisać szablonu.')}
 return {ok:true}
}

export async function loadTemplates(api){
 try{
  const rows=await api.workTemplates.list()
  if(!Array.isArray(rows))return {rows:null,error:'Nie udało się wczytać własnych szablonów (nieprawidłowa odpowiedź).'}
  return {rows,error:''}
 }catch(error){
  return {rows:null,error:'Nie udało się wczytać własnych szablonów: '+templateErrorText(error)}
 }
}

// Odrzuca odpowiedzi starszych wywołań (np. odświeżenie po zapisie wyprzedzone przez ręczne ponowienie).
export function latestOnly(){
 let current=0
 return {next(){current+=1;const id=current;return ()=>id===current}}
}
