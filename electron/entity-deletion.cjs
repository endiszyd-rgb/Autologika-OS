const ENTITY_TABLES={customer:'customers',vehicle:'vehicles',order:'orders'}

function requiredId(value){
 const id=Number(value)
 if(!Number.isInteger(id)||id<1)throw new Error('Nieprawidłowy identyfikator rekordu.')
 return id
}

function count(db,sql,...params){return Number(db.prepare(sql).get(...params)?.n||0)}

function columns(db,table){
 try{return new Set(db.prepare(`PRAGMA table_info(${table})`).all().map(column=>column.name))}catch{return new Set()}
}

// Zlecenia, których dotyczy usunięcie (rekord i jego zależności przez pojazd/klienta).
function scopedOrders(entity){
 if(entity==='customer')return{join:'JOIN vehicles v ON v.id=o.vehicle_id',where:'v.customer_id=?'}
 if(entity==='vehicle')return{join:'',where:'o.vehicle_id=?'}
 return{join:'',where:'o.id=?'}
}

// Części wydane z magazynu do zlecenia aktywnego wracają na stan (jak przy usunięciu pozycji z aktywnego zlecenia);
// w zleceniu wydanym lub zarchiwizowanym zostały zamontowane, więc stan magazynu się nie zmienia.
function inventoryRows(db,entity,id){
 const items=columns(db,'order_items'),orders=columns(db,'orders')
 if(!items.has('inventory_part_id')||!items.has('qty')||!columns(db,'inventory_parts').has('stock'))return[]
 const closed=[orders.has('status')?"o.status='WYDANE'":'',orders.has('archived_at')?'o.archived_at IS NOT NULL':''].filter(Boolean).join(' OR ')||'0'
 const {join,where}=scopedOrders(entity)
 return db.prepare(`SELECT i.inventory_part_id,i.qty,CASE WHEN ${closed} THEN 1 ELSE 0 END closed
  FROM order_items i JOIN orders o ON o.id=i.order_id ${join}
  JOIN inventory_parts p ON p.id=i.inventory_part_id
  WHERE ${where} AND i.inventory_part_id IS NOT NULL`).all(id)
}

function stockSummary(rows){
 const summary={returnedQty:0,returnedItems:0,keptQty:0,keptItems:0}
 for(const row of rows){
  const qty=Math.max(0,Number(row.qty)||0)
  if(Number(row.closed)){summary.keptQty+=qty;summary.keptItems++}
  else{summary.returnedQty+=qty;summary.returnedItems++}
 }
 return summary
}

function paymentSummary(db,entity,id){
 if(!columns(db,'payments').has('amount'))return{count:0,total:0}
 const {join,where}=scopedOrders(entity)
 const row=db.prepare(`SELECT COUNT(*) n,COALESCE(SUM(p.amount),0) total FROM payments p JOIN orders o ON o.id=p.order_id ${join} WHERE ${where}`).get(id)
 return{count:Number(row?.n||0),total:Math.round(Number(row?.total||0)*100)/100}
}

function deletionPreview(db,entity,value){
 const table=ENTITY_TABLES[entity],id=requiredId(value)
 if(!table)throw new Error('Nieobsługiwany typ rekordu.')
 const row=db.prepare(`SELECT * FROM ${table} WHERE id=?`).get(id)
 if(!row)throw new Error(entity==='customer'?'Klient już nie istnieje.':entity==='vehicle'?'Pojazd już nie istnieje.':'Zlecenie już nie istnieje.')
 let vehicles=0,orders=0,attachments=0,appointments=0,files=[]
 if(entity==='customer'){
  vehicles=count(db,'SELECT COUNT(*) n FROM vehicles WHERE customer_id=?',id)
  orders=count(db,'SELECT COUNT(*) n FROM orders o JOIN vehicles v ON v.id=o.vehicle_id WHERE v.customer_id=?',id)
  attachments=count(db,'SELECT COUNT(*) n FROM attachments a JOIN orders o ON o.id=a.order_id JOIN vehicles v ON v.id=o.vehicle_id WHERE v.customer_id=?',id)
  appointments=count(db,'SELECT COUNT(DISTINCT a.id) n FROM appointments a LEFT JOIN orders o ON o.id=a.order_id LEFT JOIN vehicles v ON v.id=COALESCE(a.vehicle_id,o.vehicle_id) WHERE v.customer_id=?',id)
  files=db.prepare("SELECT a.file_path FROM attachments a JOIN orders o ON o.id=a.order_id JOIN vehicles v ON v.id=o.vehicle_id WHERE v.customer_id=? AND COALESCE(a.file_path,'')!=''").all(id)
 }else if(entity==='vehicle'){
  vehicles=1
  orders=count(db,'SELECT COUNT(*) n FROM orders WHERE vehicle_id=?',id)
  attachments=count(db,'SELECT COUNT(*) n FROM attachments a JOIN orders o ON o.id=a.order_id WHERE o.vehicle_id=?',id)
  appointments=count(db,'SELECT COUNT(DISTINCT a.id) n FROM appointments a LEFT JOIN orders o ON o.id=a.order_id WHERE a.vehicle_id=? OR o.vehicle_id=?',id,id)
  files=db.prepare("SELECT a.file_path FROM attachments a JOIN orders o ON o.id=a.order_id WHERE o.vehicle_id=? AND COALESCE(a.file_path,'')!=''").all(id)
 }else{
  orders=1
  attachments=count(db,'SELECT COUNT(*) n FROM attachments WHERE order_id=?',id)
  appointments=count(db,'SELECT COUNT(*) n FROM appointments WHERE order_id=?',id)
  files=db.prepare("SELECT file_path FROM attachments WHERE order_id=? AND COALESCE(file_path,'')!=''").all(id)
 }
 const label=entity==='customer'?row.name:entity==='vehicle'?[row.plate,row.make,row.model].filter(Boolean).join(' · '):`#${row.id} · ${row.title}`
 return {entity,id,label,counts:{customers:entity==='customer'?1:0,vehicles,orders,attachments,appointments},stock:stockSummary(inventoryRows(db,entity,id)),payments:paymentSummary(db,entity,id),files:files.map(x=>x.file_path)}
}

function removeEntity(db,entity,value,{unlink=()=>{}}={}){
 const preview=deletionPreview(db,entity,value),table=ENTITY_TABLES[entity]
 let restoredStock=0
 const execute=()=>{
  restoredStock=0
  const touch=columns(db,'inventory_parts').has('updated_at')?',updated_at=CURRENT_TIMESTAMP':''
  for(const row of inventoryRows(db,entity,preview.id)){
   const qty=Math.max(0,Number(row.qty)||0)
   if(Number(row.closed)||!qty)continue
   if(db.prepare(`UPDATE inventory_parts SET stock=stock+?${touch} WHERE id=?`).run(qty,row.inventory_part_id).changes)restoredStock+=qty
  }
  const result=db.prepare(`DELETE FROM ${table} WHERE id=?`).run(preview.id)
  if(!result.changes)throw new Error('Rekord nie został usunięty.')
 }
 if(typeof db.transaction==='function')db.transaction(execute)()
 else{
  db.exec('BEGIN')
  try{execute();db.exec('COMMIT')}catch(error){db.exec('ROLLBACK');throw error}
 }
 let filesRemoved=0
 for(const file of preview.files)try{unlink(file);filesRemoved++}catch{}
 return {ok:true,...preview,filesRemoved,restoredStock}
}

module.exports={deletionPreview,removeEntity}
