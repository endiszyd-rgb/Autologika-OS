// Wczytanie list dla okna „+ Część” w Centrum zlecenia: awaria jednej listy nie kasuje drugiej
// i jest zgłaszana użytkownikowi zamiast cichego, pustego formularza.
const LABELS={suppliers:'dostawców',inventory:'magazynu'}
// Electron dokleja „Error invoking remote method 'kanał': Error: ” – użytkownik widzi tylko przyczynę.
export const cleanIpcError=message=>String(message||'').replace(/^Error invoking remote method '[^']*':\s*/,'').replace(/^Error:\s*/,'').trim()

export function settleNewPartLists([suppliers,inventory]=[]){
 const pick=result=>result?.status==='fulfilled'&&Array.isArray(result.value)?result.value:[]
 const failed=Object.entries({suppliers,inventory}).filter(([,result])=>result?.status!=='fulfilled'||!Array.isArray(result.value)).map(([key])=>key)
 const cause=cleanIpcError([suppliers,inventory].find(result=>result?.status==='rejected')?.reason?.message).replace(/\.$/,'')
 return {
  suppliers:pick(suppliers),
  inventory:pick(inventory),
  error:failed.length?`Nie wczytano listy ${failed.map(key=>LABELS[key]).join(' ani ')}.${cause?` ${cause}.`:''} Część możesz wpisać ręcznie.`:''
 }
}

export async function loadNewPartLists(api){
 return settleNewPartLists(await Promise.allSettled([
  Promise.resolve().then(()=>api.suppliers.list()),
  Promise.resolve().then(()=>api.inventory.list(''))
 ]))
}
