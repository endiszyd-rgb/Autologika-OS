// Pure logic of the global command palette (Ctrl+K). No React, no API — tested in tests/command-palette-model.test.mjs.

export const searchKey=value=>String(value??'').trim().toLocaleLowerCase('pl-PL').normalize('NFD').replace(/[̀-ͯ]/g,'').replaceAll('ł','l').replaceAll('ø','o')
const compact=value=>searchKey(value).replace(/[\s\-./_]+/g,'')

export const PALETTE_LIMITS={pages:4,orders:8,vehicles:5,customers:4,knowledge:4}

/** Query -> lower-case words without diacritics. '#12' stays a token (exact order id). */
export function paletteTokens(query){
 return searchKey(query).split(/\s+/).filter(Boolean)
}

/** Every token has to appear in some field: as text, or with spaces/dashes removed (plate, VIN, phone). */
export function matchesTokens(values,tokens){
 if(!tokens.length)return true
 const list=(Array.isArray(values)?values:[values]).filter(value=>value!=null&&value!=='')
 const text=list.map(searchKey).join(' ')
 const joined=list.map(compact).join(' ')
 return tokens.every(token=>{
  if(/^#\d+$/.test(token))return false
  const short=compact(token)
  return text.includes(token)||(short&&joined.includes(short))
 })
}

/** 0 = exact identifier (whole query = #id, id, plate, VIN, phone), 1 = identifier starts with query, 2 = other match. */
export function exactRank(identifiers,query){
 const raw=searchKey(query)
 const id=raw.match(/^#?(\d+)$/)?.[1]
 const q=compact(raw)
 if(!q)return 2
 const ids=identifiers.filter(value=>value!=null&&value!=='')
 if(id&&ids.some(value=>String(value)===id))return 0
 const keys=ids.map(compact).filter(Boolean)
 if(keys.some(key=>key===q))return 0
 if(q.length>=3&&keys.some(key=>key.startsWith(q)))return 1
 return 2
}

const orderFields=o=>[o.id,o.plate,o.vin,o.make,o.model,o.engine,o.engine_code,o.customer,o.phone,o.title,o.complaint]
export const isArchivedOrder=o=>Boolean(o?.archived_at)||o?.status==='WYDANE'

function ranked(rows,fields,identifiers,tokens,query,extra=()=>0){
 const hash=tokens.length===1&&/^#\d+$/.test(tokens[0])?tokens[0].slice(1):null
 return rows
  .map((row,index)=>({row,index}))
  .filter(({row})=>hash?String(row.id)===hash:matchesTokens(fields(row),tokens))
  .map(item=>({...item,rank:exactRank(identifiers(item.row),query),extra:extra(item.row)}))
  .sort((a,b)=>a.rank-b.rank||a.extra-b.extra||a.index-b.index)
  .map(item=>item.row)
}

const section=(rows,limit)=>({items:rows.slice(0,limit),total:rows.length})

/**
 * Builds palette results for a query.
 * pages: [[id,name,section], ...] (navigation modules). Returns sections with items and totals.
 */
export function buildPaletteResults({query='',orders=[],vehicles=[],customers=[],knowledge=[],pages=[]}={},limits=PALETTE_LIMITS){
 const tokens=paletteTokens(query)
 if(!tokens.length)return {query:'',tokens,pages:section([],0),orders:section([],0),vehicles:section([],0),customers:section([],0),knowledge:section([],0)}
 const hashOnly=tokens.length===1&&/^#\d+$/.test(tokens[0])
 const uniqueOrders=[...new Map(orders.filter(Boolean).map(o=>[String(o.id),o])).values()]
 const pageRows=hashOnly?[]:pages.filter(([,name,group])=>matchesTokens([name,group],tokens))
 return {
  query:searchKey(query),tokens,
  pages:section(pageRows,limits.pages),
  orders:section(ranked(uniqueOrders,orderFields,o=>[o.id,o.plate,o.vin,o.phone],tokens,query,o=>isArchivedOrder(o)?1:0),limits.orders),
  vehicles:section(hashOnly?[]:ranked(vehicles,v=>[v.plate,v.vin,v.make,v.model,v.engine,v.engine_code,v.customer],v=>[v.plate,v.vin],tokens,query),limits.vehicles),
  customers:section(hashOnly?[]:ranked(customers,c=>[c.name,c.phone,c.email,c.company],c=>[c.phone,c.email],tokens,query),limits.customers),
  knowledge:section(hashOnly?[]:ranked(knowledge,k=>[k.vehicle,k.engine,k.symptom,k.dtcs,k.cause,k.solution,k.tags],()=>[],tokens,query),limits.knowledge)
 }
}

/** Polish plural: 1 wynik, 2-4 wyniki, 5+ wyników (12-14 = many). */
export function pluralPl(count,one,few,many){
 const n=Math.abs(Number(count)||0)
 if(n===1)return one
 const last=n%10,lastTwo=n%100
 return last>=2&&last<=4&&!(lastTwo>=12&&lastTwo<=14)?few:many
}

/** Next active index for keyboard navigation; -1 when the list is empty. */
export function moveActive(current,key,length){
 if(!length)return -1
 const at=Math.min(Math.max(Number(current)||0,0),length-1)
 if(key==='ArrowDown')return Math.min(length-1,at+1)
 if(key==='ArrowUp')return Math.max(0,at-1)
 if(key==='Home')return 0
 if(key==='End')return length-1
 if(key==='PageDown')return Math.min(length-1,at+5)
 if(key==='PageUp')return Math.max(0,at-5)
 return at
}

/** Names of data sources that failed to load ('zlecenia', 'wiedza', ...). */
export function failedSources(settled,names){
 return settled.map((result,index)=>result?.status==='rejected'?names[index]:null).filter(Boolean)
}
