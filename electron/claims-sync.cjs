// Synchronizacja tabel szkód: klucze lokalne ↔ identyfikatory chmurowe oraz prywatny zasobnik plików.
const crypto=require('node:crypto')
const {CLAIM_TABLES}=require('./claims-schema.cjs')
const {DOCUMENTS}=require('../shared/claims/documents.cjs')
const BUCKET='claim-files'
const CLAIM=['claim_id','claim_cloud_id','insurance_claims',true]
const LINKS={
 insurers:[],
 insurance_claims:[['order_id','order_cloud_id','orders'],['vehicle_id','vehicle_cloud_id','vehicles'],['customer_id','customer_cloud_id','customers'],['insurer_id','insurer_cloud_id','insurers']],
 claim_damages:[CLAIM],claim_estimates:[CLAIM],claim_messages:[CLAIM],claim_documents:[CLAIM],claim_invoices:[CLAIM],claim_events:[CLAIM],
 claim_estimate_items:[CLAIM,['estimate_id','estimate_cloud_id','claim_estimates',true],['order_item_id','order_item_cloud_id','order_items'],['job_part_order_id','job_part_order_cloud_id','job_part_orders']],
 claim_files:[CLAIM,['damage_id','damage_cloud_id','claim_damages'],['estimate_id','estimate_cloud_id','claim_estimates'],['estimate_item_id','estimate_item_cloud_id','claim_estimate_items']],
 claim_payments:[CLAIM,['payment_id','payment_cloud_id','payments']]
}
const isClaimTable=table=>Object.hasOwn(LINKS,table)
function claimPayload(db,table,row){
 const payload={...row};for(const key of ['id','file_path'])delete payload[key]
 for(const [local,cloud,target] of LINKS[table]){payload[cloud]=row[local]?db.prepare(`SELECT cloud_id FROM ${target} WHERE id=?`).get(row[local])?.cloud_id||null:null;delete payload[local]}
 return payload
}
// Zwraca kolumny lokalne albo null, gdy brakuje rekordu nadrzędnego (np. usuniętego na innym urządzeniu).
function claimColumns(db,table,payload){
 const data={...payload};for(const key of ['id','file_path'])delete data[key]
 for(const [local,cloud,target,required] of LINKS[table]){delete data[cloud];data[local]=payload[cloud]?db.prepare(`SELECT id FROM ${target} WHERE cloud_id=?`).get(payload[cloud])?.id||null:null;if(required&&!data[local])return null}
 // Płatność usunięta w zleceniu: nie przywracamy wpłaty bez jej odpowiednika w finansach.
 if(table==='claim_payments'&&payload.payment_cloud_id&&!data.payment_id)return null
 return data
}
// Podpis na tym komputerze jest ważniejszy niż usunięcie z innego urządzenia. Rekord zostaje i wraca do chmury.
function snapshotHas(doc,cloudId){try{const s=JSON.parse(doc.snapshot_json);return Array.isArray(s?.files)?s.files.some(f=>f.cloud_id===cloudId):true}catch{return true}}
function keptBySignature(db,table,row){
 if(!row||!['insurance_claims','claim_files','claim_documents'].includes(table))return false
 if(table==='claim_documents')return !!row.content_hash
 const docs=db.prepare("SELECT snapshot_json FROM claim_documents WHERE claim_id=? AND deleted_at IS NULL AND COALESCE(content_hash,'')!=''").all(table==='insurance_claims'?row.id:row.claim_id)
 return table==='insurance_claims'?docs.length>0:docs.some(d=>snapshotHas(d,row.cloud_id))
}
function requeueSigned(db,table,row,remoteUpdated){
 const at=new Date(Math.max(Date.now(),(Date.parse(remoteUpdated)||0)+1)).toISOString()
 db.prepare(`UPDATE ${table} SET updated_at=?,version=COALESCE(version,1)+1 WHERE id=?`).run(at,row.id)
 db.prepare('DELETE FROM sync_queue WHERE entity_type=? AND row_id=?').run(table,row.id)
 db.prepare("INSERT INTO sync_queue(entity_type,row_id,cloud_id,operation) VALUES (?,?,?,'UPSERT')").run(table,row.id,row.cloud_id)
}
// Cloud moze dostac konkurencyjny podpis z innego urzadzenia. Nie zamieniaj
// lokalnego podpisanego dokumentu na wersje bez wszystkich lokalnych podpisow.
const SIGNATURE_CONFLICT='Konflikt podpisów dokumentu szkody. Lokalny dokument pozostaje zapisany; sprawdź wersje przed ponowną synchronizacją.'
const canonical=value=>value&&typeof value==='object'?(Array.isArray(value)?value.map(canonical):Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]))):value
const signatureKey=value=>JSON.stringify(canonical(value))
function preservesSignatures(local,incoming){
 if(!local?.content_hash)return true
 if(!incoming||['type','title','body','content_hash','snapshot_json','claim_id'].some(k=>String(local[k]??'')!==String(incoming[k]??'')))return false
 try{
  const parse=v=>Array.isArray(v)?v:JSON.parse(v||'[]')
  const old=parse(local.signatures_json),next=parse(incoming.signatures_json)
  if(!Array.isArray(old)||!old.length||!Array.isArray(next))return false
  const keys=new Set(next.map(signatureKey))
  return old.every(s=>keys.has(signatureKey(s)))&&(local.status!=='SIGNED'||incoming.status==='SIGNED')
 }catch{return false}
}
// Dwie osoby podpisały tę samą treść na dwóch komputerach: składamy komplet. Null, gdy treść albo podpis tej samej roli się różni.
function unionSignatures(local,incoming){
 if(!local?.content_hash||!incoming?.content_hash||['type','title','body','content_hash','snapshot_json','claim_id'].some(k=>String(local[k]??'')!==String(incoming[k]??'')))return null
 try{
  const parse=v=>Array.isArray(v)?v:JSON.parse(v||'[]'),signs=[...parse(incoming.signatures_json)],signers=DOCUMENTS[local.type]?.signers||[]
  for(const s of parse(local.signatures_json)){const twin=signs.find(x=>x.role===s.role);if(!twin)signs.push(s);else if(signatureKey(twin)!==signatureKey(s))return null}
  return{signatures_json:JSON.stringify(signs),status:signers.length&&signers.every(role=>signs.some(s=>s.role===role))?'SIGNED':'PARTIAL'}
 }catch{return null}
}
// Dokument podpisano na innym urządzeniu, a tu został szkic. Podpisana wersja wygrywa bez względu na zegary.
// Niewysłana zmiana szkicu nie ginie: zostaje jako osobny dokument, a historia szkody mówi, co się stało.
function adoptSignedDocument(db,local,incoming){
 const pending=!!db.prepare("SELECT 1 FROM sync_queue WHERE entity_type='claim_documents' AND row_id=?").get(local.id)
 if(pending&&!local.deleted_at&&(local.body!==incoming.body||local.title!==incoming.title)){
  const at=new Date().toISOString(),insert=(table,row)=>{const data={...row,claim_id:local.claim_id,cloud_id:crypto.randomUUID(),created_at:at,updated_at:at},keys=Object.keys(data),id=db.prepare(`INSERT INTO ${table}(${keys.join(',')}) VALUES (${keys.map(()=>'?').join(',')})`).run(...keys.map(k=>data[k])).lastInsertRowid;db.prepare('DELETE FROM sync_queue WHERE entity_type=? AND row_id=?').run(table,id);db.prepare("INSERT INTO sync_queue(entity_type,row_id,cloud_id,operation) VALUES (?,?,?,'UPSERT')").run(table,id,data.cloud_id)}
  const title=`${String(local.title).slice(0,170)} (szkic sprzed podpisu)`
  insert('claim_documents',{type:local.type,title,body:local.body,status:'DRAFT',signatures_json:'[]'})
  insert('claim_events',{event_type:'DOCUMENT',title:'Dokument podpisano na innym urządzeniu',details:`Obowiązuje podpisana wersja. Zmiany z tego komputera zapisano jako „${title}”.`})
 }
 db.prepare("UPDATE claim_documents SET updated_at='1970-01-01T00:00:00.000Z' WHERE id=?").run(local.id)
 db.prepare("DELETE FROM sync_queue WHERE entity_type='claim_documents' AND row_id=?").run(local.id)
}
function holdSignatureConflict(db,row,remoteUpdated){
 requeueSigned(db,'claim_documents',row,remoteUpdated)
 db.prepare("UPDATE sync_queue SET last_error=? WHERE entity_type='claim_documents' AND row_id=?").run(SIGNATURE_CONFLICT,row.id)
}
const signatureConflicts=db=>new Set(db.prepare("SELECT row_id FROM sync_queue WHERE entity_type='claim_documents' AND last_error=?").all(SIGNATURE_CONFLICT).map(q=>q.row_id))
// Dwie podpisane wersje tego samego dokumentu: żadnej nie wolno zmienić ani skasować, więc zostają osobno,
// każda z własnymi podpisami i sumą. Użytkownik wskazuje, która obowiązuje; druga dostaje oznaczenie „zastąpiony”.
function splitSignedVersions(db,local,remote,keep,adopt){
 const now=Date.now(),at=new Date(now).toISOString(),replaced=mine=>(keep==='LOCAL')===mine?null:at
 const insert=(table,row)=>{const data={...row,claim_id:local.claim_id,cloud_id:crypto.randomUUID(),updated_at:at},keys=Object.keys(data),id=db.prepare(`INSERT INTO ${table}(${keys.join(',')}) VALUES (${keys.map(()=>'?').join(',')})`).run(...keys.map(k=>data[k])).lastInsertRowid;db.prepare("INSERT INTO sync_queue(entity_type,row_id,cloud_id,operation) VALUES (?,?,?,'UPSERT')").run(table,id,data.cloud_id);return Number(id)}
 const pick=row=>Object.fromEntries(['type','title','body','status','signatures_json','snapshot_json','content_hash','created_at'].map(k=>[k,row[k]]))
 const copyId=insert('claim_documents',{...pick(local),superseded_at:replaced(true)})
 db.prepare("DELETE FROM sync_queue WHERE entity_type='claim_documents' AND row_id=?").run(local.id)
 db.prepare("UPDATE claim_documents SET content_hash=NULL,signatures_json='[]',status='DRAFT',updated_at='1970-01-01T00:00:00.000Z' WHERE id=?").run(local.id)
 adopt()
 const later=new Date(Math.max(now,(Date.parse(remote.updated_at)||0)+1)).toISOString()
 db.prepare('UPDATE claim_documents SET superseded_at=?,updated_at=?,version=COALESCE(version,1)+1 WHERE id=?').run(replaced(false),later,local.id)
 db.prepare("INSERT INTO sync_queue(entity_type,row_id,cloud_id,operation) VALUES ('claim_documents',?,?,'UPSERT')").run(local.id,local.cloud_id)
 const names=json=>JSON.parse(json||'[]').map(s=>`${s.name} (${s.role})`).join(', '),cloud=db.prepare('SELECT signatures_json FROM claim_documents WHERE id=?').get(local.id),[valid,other]=keep==='LOCAL'?[local,cloud]:[cloud,local]
 insert('claim_events',{event_type:'SIGNATURE',title:`Wybrano obowiązującą wersję: ${local.title}`,details:`Obowiązuje: ${names(valid.signatures_json)}. Zastąpiona, zachowana w aktach: ${names(other.signatures_json)}.`,created_at:at})
 return keep==='LOCAL'?copyId:local.id
}
const isMissingBucket=error=>/bucket not found|"statusCode":\s*"?404"?.*bucket/i.test(String(error?.message||error||''))
module.exports={BUCKET,LINKS,CLAIM_TABLES,isClaimTable,claimPayload,claimColumns,keptBySignature,requeueSigned,isMissingBucket,preservesSignatures,unionSignatures,adoptSignedDocument,holdSignatureConflict,SIGNATURE_CONFLICT,signatureConflicts,splitSignedVersions}

