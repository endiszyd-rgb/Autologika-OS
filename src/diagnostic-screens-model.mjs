import {filterOrderRows} from './order-list-model.mjs'

/** Pusta karta diagnostyczna (gdy zlecenie nie ma jeszcze zapisanej diagnozy). */
export const EMPTY_DIAGNOSIS=Object.freeze({symptom_confirmed:'',dtcs:'',measurements:'',hypothesis:'',conclusion:'',recommendation:'',time_hours:0})

/** Komunikat błędu IPC bez technicznego prefiksu Electron. */
export function readableError(error){
 return String(error?.message||error||'Nieznany błąd').replace(/^Error invoking remote method '[^']+': (?:[A-Za-z]*Error:\s*)?/,'').trim()||'Nieznany błąd'
}

/** Zachowuje wybrane zlecenie, w przeciwnym razie pierwsze w etapie DIAGNOZA, potem pierwsze aktywne. */
export function pickDiagnosisOrder(orders,currentId=''){
 const rows=orders||[]
 if(currentId!==''&&currentId!=null&&rows.some(row=>String(row.id)===String(currentId)))return String(currentId)
 const preferred=rows.find(row=>row.status==='DIAGNOZA')||rows[0]
 return preferred?String(preferred.id):''
}

/**
 * Lista do wyboru po wyszukiwaniu (słowa w dowolnej kolejności, rejestracja/VIN bez spacji).
 * Wybrane zlecenie zostaje na liście, żeby select nie pokazywał innego pojazdu niż karta poniżej.
 */
export function diagnosisOrderOptions(orders,query='',selectedId=''){
 const rows=orders||[],found=filterOrderRows(rows,{query})
 const selected=rows.find(row=>String(row.id)===String(selectedId))
 return selected&&!found.includes(selected)?[selected,...found]:found
}

export function diagnosisOrderLabel(order){
 return `${[order.make,order.model].filter(Boolean).join(' ')||'Pojazd bez opisu'} · ${order.plate||'bez rejestracji'} · ${order.customer||'bez właściciela'} · #${order.id}`
}

/** Przypadek / przypadki / przypadków. */
export function casesLabel(count){
 const n=Math.abs(Math.trunc(Number(count)||0)),last=n%10,lastTwo=n%100
 const word=n===1?'przypadek':last>=2&&last<=4&&(lastTwo<12||lastTwo>14)?'przypadki':'przypadków'
 return `${n} ${word}`
}

export const isSubmitShortcut=event=>Boolean(event&&event.key==='Enter'&&(event.ctrlKey||event.metaKey))

/** Tworzy strażnika odpowiedzi: tylko ostatnie żądanie może zapisać wynik w stanie. */
export function createLatestGuard(){
 let current=0
 return {next(){const token=++current;return ()=>token===current}}
}
