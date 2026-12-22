// Synchronizacja tabel szkód: klucze lokalne ↔ identyfikatory chmurowe oraz prywatny zasobnik plików.
const {CLAIM_TABLES}=require('./claims-schema.cjs')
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
const isMissingBucket=error=>/bucket not found|"statusCode":\s*"?404"?.*bucket/i.test(String(error?.message||error||''))
module.exports={BUCKET,LINKS,CLAIM_TABLES,isClaimTable,claimPayload,claimColumns,isMissingBucket}
