// Pure helpers for editing parts ordered for repair orders and creating suppliers.
// Used by EditJobPart / NewSupplier / JobPartsPanel in src/main.jsx.

const text=value=>String(value??'').trim()

export function cleanIpcError(error){
 const message=String(error?.message||error||'Nieznany błąd')
 return message.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/,'').trim()||'Nieznany błąd'
}

function parseAmount(value){
 if(value===''||value==null)return 0
 const number=Number(String(value).replace(/\s/g,'').replace(',','.'))
 return Number.isFinite(number)?number:NaN
}

export function jobPartFormState(part={}){
 return {...part,supplier_id:part.supplier_id==null?'':String(part.supplier_id),expected_at:part.expected_at?String(part.expected_at).slice(0,16):''}
}

export function jobPartBlockers(d={}){
 const blockers=[]
 if(!text(d.name))blockers.push('Podaj nazwę części.')
 const qty=Number(String(d.qty??'').replace(',','.'))
 if(!Number.isInteger(qty)||qty<=0)blockers.push('Ilość musi być liczbą całkowitą większą od zera.')
 const cost=parseAmount(d.unit_cost)
 if(!Number.isFinite(cost)||cost<0)blockers.push('Cena zakupu musi być liczbą nie mniejszą niż 0.')
 const price=parseAmount(d.unit_price)
 if(!Number.isFinite(price)||price<0)blockers.push('Cena sprzedaży musi być liczbą nie mniejszą niż 0 (0 = wyliczenie automatyczne).')
 if(d.expected_at&&Number.isNaN(Date.parse(d.expected_at)))blockers.push('Podaj poprawną datę ETA albo zostaw pole puste.')
 return blockers
}

// Backend keeps data.supplier_name when it is not empty, so a stale name would survive
// clearing or changing the supplier. Always send the name matching the chosen supplier.
export function jobPartUpdatePayload(original={},d={},suppliers=[]){
 const supplierId=d.supplier_id==null?'':String(d.supplier_id)
 const originalId=original.supplier_id==null?'':String(original.supplier_id)
 let supplierName
 if(supplierId===originalId)supplierName=supplierId?(suppliers.find(s=>String(s.id)===supplierId)?.name||original.supplier_name||''):(original.supplier_name||'')
 else supplierName=supplierId?(suppliers.find(s=>String(s.id)===supplierId)?.name||''):''
 const qty=Number(String(d.qty).replace(',','.'))
 return {
  ...d,
  name:text(d.name),
  part_no:text(d.part_no),
  brand:text(d.brand),
  barcode:text(d.barcode),
  oe_number:text(d.oe_number),
  external_order_no:text(d.external_order_no),
  qty,
  unit_cost:parseAmount(d.unit_cost),
  unit_price:parseAmount(d.unit_price),
  supplier_id:supplierId?Number(supplierId)||supplierId:'',
  supplier_name:supplierName,
  expected_at:d.expected_at||''
 }
}

export function supplierKey(name){
 return text(name).toLocaleLowerCase('pl-PL').normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/ł/g,'l').replace(/[^a-z0-9]+/g,' ').replace(/\b(sp|z|o|oo|s|a|sa|spolka|zoo)\b/g,' ').replace(/\s+/g,' ').trim()
}

export function findDuplicateSupplier(suppliers=[],name=''){
 const key=supplierKey(name)
 if(!key)return null
 return suppliers.find(s=>supplierKey(s.name)===key)||null
}

export function supplierBlockers(d={}){
 const blockers=[]
 if(!text(d.name))blockers.push('Podaj nazwę dostawcy.')
 const email=text(d.email)
 if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))blockers.push('Adres e-mail wygląda na niepoprawny.')
 const phone=text(d.phone)
 if(phone&&phone.replace(/\D/g,'').length<6)blockers.push('Numer telefonu jest za krótki.')
 return blockers
}

export function supplierPayload(d={}){
 return {name:text(d.name).replace(/\s+/g,' '),phone:text(d.phone),email:text(d.email),notes:text(d.notes)}
}
