// Komunikaty wyszukiwarki części w edycji pozycji wyceny (QuotePartLookup).
// Czyste funkcje – testowane w tests/quote-part-lookup-model.test.mjs.

export const errorText=error=>{
 const text=String(error?.message||error||'').replace(/^Error invoking remote method '[^']*':\s*/,'').replace(/^Error:\s*/,'').trim()
 return text||'Nieznany błąd'
}

export const inventoryList=value=>Array.isArray(value)?value:Array.isArray(value?.items)?value.items:[]

const clean=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim()
// 2–4, 22–24… (bez 12–14) – forma „są … pasujące”
const few=n=>{const last=Math.abs(n)%10,lastTwo=Math.abs(n)%100;return last>=2&&last<=4&&(lastTwo<12||lastTwo>14)}

export function otherPartsSentence(n){
 if(n===1)return 'W magazynie jest 1 część pasująca do frazy, bez przypisania do tego pojazdu.'
 return few(n)?`W magazynie są ${n} części pasujące do frazy, bez przypisania do tego pojazdu.`:`W magazynie jest ${n} części pasujących do frazy, bez przypisania do tego pojazdu.`
}

// Części z magazynu pasujące do frazy bez względu na przypisanie do auta
// (to samo dopasowanie tekstu co matchingVehicleParts w vehicle-part-match.js).
export function phraseMatches(parts,query){
 const needle=clean(query)
 if(!needle)return []
 return inventoryList(parts).filter(part=>clean(`${part.name} ${part.part_no} ${part.brand} ${part.cross_numbers}`).includes(needle)).sort((a,b)=>String(a.name).localeCompare(String(b.name),'pl'))
}

// state: {status:'idle'|'loading'|'ready'|'error', error?}
// matchCount – części przypisane do auta i pasujące do frazy,
// otherCount – części pasujące do frazy, ale nieprzypisane do tego auta (vehicle_fitment).
export function inventoryNotice(state,query,matchCount,otherCount=0){
 const phrase=String(query||'').trim()
 if(state?.status==='error')return{tone:'error',title:'Nie udało się wczytać magazynu',detail:`${errorText(state.error)}. Wyszukiwanie po kodzie EAN i numerze katalogowym nadal działa.`,retry:true,showAll:0}
 if(!phrase)return null
 if(state?.status==='loading'||state?.status==='idle')return{tone:'loading',title:'Wczytuję magazyn…',detail:'Wyniki pojawią się za chwilę.',retry:false,showAll:0}
 if(matchCount>0)return null
 const shown=phrase.length>40?phrase.slice(0,40)+'…':phrase
 if(otherCount>0)return{tone:'missing',title:`Brak części przypisanych do tego auta: „${shown}”`,detail:`${otherPartsSentence(otherCount)} Sprawdź zgodność przed wyborem.`,retry:false,showAll:otherCount}
 return{tone:'missing',title:`Brak w magazynie: „${shown}”`,detail:'Zeskanuj kod EAN, wyszukaj numer katalogowy albo uzupełnij dane części ręcznie.',retry:false,showAll:0}
}
