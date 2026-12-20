// Pure helpers for the technical documentation screen (technical-manual.jsx).

const COMPACT=/[\s.\-\/_,]+/g

export function normalizeSearch(value){
 return String(value??'').toLocaleLowerCase('pl').replace(/ł/g,'l').normalize('NFD').replace(/[̀-ͯ]/g,'').trim()
}

// Words of a query, normalized (lower case, no Polish diacritics), empty words dropped.
export function searchTokens(query){
 return normalizeSearch(query).split(/\s+/).filter(Boolean)
}

// Every token must occur in at least one of the values (words in any order).
// A token also matches with separators ignored: '1.9tdi' = '1.9 TDI', 'cayc' = 'CAY C'.
export function matchesTokens(tokens,...values){
 if(!tokens?.length)return true
 const hay=values.flat().map(normalizeSearch).filter(Boolean)
 if(!hay.length)return false
 const compact=hay.map(value=>value.replace(COMPACT,''))
 return tokens.every(token=>{
  const short=token.replace(COMPACT,'')
  return hay.some(value=>value.includes(token))||(short&&compact.some(value=>value.includes(short)))
 })
}

const PAGE_FIELDS=['title','section','subsection','make','model','engine_code','work_tags','notes']

export function pageMatches(row,tokens){
 return matchesTokens(tokens,...PAGE_FIELDS.map(field=>row?.[field]))
}

// technicalManual:list returns at most this many rows (LIMIT in electron/main.cjs).
export const MANUAL_LIST_LIMIT=500

// The server filters with one LIKE phrase that is not diacritic-insensitive
// ('glowica' misses 'Głowica'), so search is done on the client. Only when the
// unfiltered list hits the row limit is the longest word also sent to the server.
export function serverQuery(query){
 const words=String(query??'').trim().split(/\s+/).filter(Boolean)
 if(!words.length)return ''
 return words.reduce((best,word)=>word.length>best.length?word:best,'')
}

// Union of two page lists by id, original order first.
export function mergeRows(first,second){
 const seen=new Set(),out=[]
 for(const row of [...(first||[]),...(second||[])]){const key=row?.id;if(key!=null&&seen.has(key))continue;if(key!=null)seen.add(key);out.push(row)}
 return out
}

export function filterPages(rows,query){
 const tokens=searchTokens(query)
 return (rows||[]).filter(row=>pageMatches(row,tokens))
}

export function readableError(error){
 const text=String(error?.message||error||'').replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'').trim()
 return text||'Nieznany błąd.'
}

// Ignore responses of requests that were superseded by a newer one.
export function createLatestGuard(){
 let seq=0
 return {begin(){return ++seq},isLatest(id){return id===seq}}
}

export function pluralPunkt(n){
 const count=Math.abs(Number(n)||0),last=count%10,lastTwo=count%100
 if(count===1)return 'punkt'
 return last>=2&&last<=4&&(lastTwo<12||lastTwo>14)?'punkty':'punktów'
}

export function pluralKrok(n){
 const count=Math.abs(Number(n)||0),last=count%10,lastTwo=count%100
 if(count===1)return 'krok'
 return last>=2&&last<=4&&(lastTwo<12||lastTwo>14)?'kroki':'kroków'
}

export function pluralModel(n){
 const count=Math.abs(Number(n)||0),last=count%10,lastTwo=count%100
 if(count===1)return 'model'
 return last>=2&&last<=4&&(lastTwo<12||lastTwo>14)?'modele':'modeli'
}
