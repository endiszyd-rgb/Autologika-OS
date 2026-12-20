// Pure helpers for the "Cennik Autologiki" price book (CatalogPricingV2).
const searchKey=value=>String(value??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLocaleLowerCase('pl-PL').replaceAll('ł','l').replace(/[^a-z0-9]+/g,' ').trim()
// Light Polish stemming: "klocki" also finds "klocków"/"klocka" via shortened token.
const tokenHit=(text,compact,token)=>text.includes(token)||(token.length>=4&&text.includes(token.slice(0,-1)))||(token.length>=3&&compact.includes(token))

export const PRICE_FILTERS=Object.freeze([
 {id:'all',label:'Wszystkie'},
 {id:'missing',label:'Bez ceny'},
 {id:'custom',label:'Zmienione'}
])

export const hasWorkshopPrice=variant=>variant?.price!=null&&Number.isFinite(Number(variant.price))&&Number(variant.price)>0
const isCustom=(row,overrides)=>Boolean(overrides&&Object.hasOwn(overrides,row.variant?.id))

export function matchesPriceBookQuery(row,query){
 const tokens=searchKey(query).split(' ').filter(Boolean)
 if(!tokens.length)return true
 const text=searchKey([row.group,row.job?.name,row.variant?.name,row.variant?.customer_description,row.variant?.technical_description].join(' '))
 const compact=text.replace(/ /g,'')
 return tokens.every(token=>tokenHit(text,compact,token))
}

export function filterPriceBook(rows,{query='',group='WSZYSTKIE',price='all',overrides={}}={}){
 return (rows||[]).filter(row=>{
  if(group&&group!=='WSZYSTKIE'&&row.group!==group)return false
  if(price==='missing'&&hasWorkshopPrice(row.variant))return false
  if(price==='custom'&&!isCustom(row,overrides))return false
  return matchesPriceBookQuery(row,query)
 })
}

/** Counts for filter chips, within the current group and search. */
export function priceBookCounts(rows,{query='',group='WSZYSTKIE',overrides={}}={}){
 const scoped=filterPriceBook(rows,{query,group,price:'all',overrides})
 return {all:scoped.length,missing:scoped.filter(row=>!hasWorkshopPrice(row.variant)).length,custom:scoped.filter(row=>isCustom(row,overrides)).length}
}

/** Effective labour rate (zł/h) or null when it cannot be computed. */
export function effectiveRate(price,hours){
 const p=Number(price),h=Number(hours)
 if(price==null||price===''||!Number.isFinite(p)||!Number.isFinite(h)||h<=0||p<=0)return null
 return p/h
}

/** Reasons why the variant draft cannot be saved yet (empty = can save). */
export function variantDraftBlockers(draft){
 const blockers=[]
 const hours=Number(draft?.hours),price=draft?.price
 if(!Number.isFinite(hours)||hours<=0)blockers.push('Podaj czas pracy większy od 0 h.')
 else if(hours>1000)blockers.push('Czas pracy nie może przekraczać 1000 h.')
 if(price==null||String(price).trim()==='')blockers.push('Ustal cenę warsztatu.')
 else if(!Number.isFinite(Number(price))||Number(price)<=0)blockers.push('Cena musi być większa od 0 zł.')
 if(!String(draft?.customer_description||'').trim())blockers.push('Uzupełnij opis dla klienta.')
 return blockers
}

export const readableError=(reason,fallback='Nie udało się zapisać zmian.')=>String(reason?.message||reason||fallback).replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/,'')||fallback
