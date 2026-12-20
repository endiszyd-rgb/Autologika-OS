const test=require('node:test')
const assert=require('node:assert/strict')
const {DatabaseSync}=require('node:sqlite')
const {createOrderItem,issueInventoryPart,removeOrderItem,updateOrderItem,updateOrderItemDescription}=require('../electron/inventory-usage.cjs')
const {ensureInstalledJobPart,syncJobPartBilling}=require('../electron/job-part-installation.cjs')

function database(){
 const db=new DatabaseSync(':memory:')
 db.exec(`
  CREATE TABLE suppliers(id INTEGER PRIMARY KEY,name TEXT);
  CREATE TABLE inventory_parts(id INTEGER PRIMARY KEY,supplier_id INTEGER,name TEXT,part_no TEXT,location TEXT,stock REAL,unit_cost REAL,sell_price REAL,updated_at TEXT);
  CREATE TABLE orders(id INTEGER PRIMARY KEY,status TEXT,archived_at TEXT,parts_cost REAL DEFAULT 0,parts_sale REAL DEFAULT 0,other_cost REAL DEFAULT 0,other_sale REAL DEFAULT 0);
  CREATE TABLE order_items(id INTEGER PRIMARY KEY,order_id INTEGER,kind TEXT,name TEXT,qty REAL,unit_cost REAL,unit_price REAL,part_no TEXT,oe_number TEXT,supplier TEXT,notes TEXT,catalog_work_id TEXT,catalog_variant_id TEXT,work_name TEXT,variant_name TEXT,customer_description TEXT,technical_description TEXT,hours_snapshot REAL,price_snapshot REAL,inventory_part_id INTEGER);
  CREATE TABLE job_part_orders(id INTEGER PRIMARY KEY,order_id INTEGER,name TEXT,qty REAL,unit_cost REAL,unit_price REAL,part_no TEXT,oe_number TEXT,supplier_name TEXT,status TEXT,installed_at TEXT,updated_at TEXT,cloud_id TEXT);
  CREATE TABLE order_events(id INTEGER PRIMARY KEY,order_id INTEGER,event_type TEXT,title TEXT,details TEXT);
  INSERT INTO suppliers VALUES(1,'Moto Dostawca');
  INSERT INTO inventory_parts VALUES(7,1,'Filtr oleju','W 712/95','A-03',4,24.5,49,NULL);
  INSERT INTO orders(id,status) VALUES(3,'NAPRAWA');
 `)
 db.transaction=fn=>()=>{db.exec('BEGIN');try{const result=fn();db.exec('COMMIT');return result}catch(error){db.exec('ROLLBACK');throw error}}
 return db
}

test('repair labor edit and removal keep operation totals and related scope consistent',()=>{
 const db=database()
 db.exec(`ALTER TABLE order_items ADD COLUMN repair_operation_id INTEGER;
 ALTER TABLE job_part_orders ADD COLUMN repair_operation_id INTEGER;
 CREATE TABLE order_repair_operations(id INTEGER PRIMARY KEY,title TEXT,planned_hours REAL,labor_rate REAL,labor_cost_rate REAL,customer_description TEXT,updated_at TEXT);
 CREATE TABLE repair_parts(id INTEGER PRIMARY KEY,repair_operation_id INTEGER,reserved_qty REAL,issued_qty REAL,returned_qty REAL,installed_qty REAL,order_item_id INTEGER);
 CREATE TABLE order_qc(id INTEGER PRIMARY KEY,repair_operation_id INTEGER);
 CREATE TABLE work_procedure_runs(id INTEGER PRIMARY KEY,repair_operation_id INTEGER);
 INSERT INTO order_repair_operations VALUES(1,'Labor',1,200,0,'',NULL);
 INSERT INTO order_items(id,order_id,kind,name,qty,unit_price,repair_operation_id) VALUES(1,3,'ROBOCIZNA','Labor',1,200,1);
 INSERT INTO repair_parts VALUES(1,1,1,0,0,0,NULL);
 INSERT INTO order_qc VALUES(1,1);
 INSERT INTO work_procedure_runs VALUES(1,1);`)
 updateOrderItem(db,1,{name:'Labor',qty:2,unit_price:300,unit_cost:0})
 const op=db.prepare('SELECT * FROM order_repair_operations').get()
 assert.equal(op.planned_hours*op.labor_rate,600)
 assert.throws(()=>removeOrderItem(db,1),/rezerwacje/)
 assert.equal(db.prepare('SELECT COUNT(*) n FROM order_items').get().n,1)
 db.exec('UPDATE repair_parts SET reserved_qty=0')
 removeOrderItem(db,1)
 for(const table of ['order_items','order_repair_operations','repair_parts','order_qc','work_procedure_runs'])assert.equal(db.prepare(`SELECT COUNT(*) n FROM ${table}`).get().n,0)
 db.close()
})

test('wydanie części zmniejsza stan i dodaje wycenioną pozycję do zlecenia',()=>{
 const db=database()
 const result=issueInventoryPart(db,{inventoryPartId:7,orderId:3,qty:2,oeNumber:'11428507683'})
 assert.equal(result.remaining,2)
 assert.equal(db.prepare('SELECT stock FROM inventory_parts WHERE id=7').get().stock,2)
 const item=db.prepare('SELECT * FROM order_items WHERE id=?').get(result.id)
 assert.equal(item.inventory_part_id,7)
 assert.equal(item.name,'Filtr oleju')
 assert.equal(item.qty,2)
 assert.equal(item.unit_cost,24.5)
 assert.equal(item.unit_price,49)
 assert.equal(item.oe_number,'11428507683')
 const order=db.prepare('SELECT parts_cost,parts_sale FROM orders WHERE id=3').get()
 assert.equal(order.parts_cost,49)
 assert.equal(order.parts_sale,98)
})

test('ręczne dodanie pozycji waliduje dane, przelicza zlecenie i zapisuje historię',()=>{
 const db=database()
 const result=createOrderItem(db,3,{kind:'USLUGA_ZEW',name:'Geometria kół',qty:1,unit_cost:100,unit_price:180,customer_description:'Ustawienie geometrii'})
 assert.ok(result.id>0)
 assert.equal(db.prepare('SELECT other_cost FROM orders WHERE id=3').get().other_cost,100)
 assert.equal(db.prepare('SELECT other_sale FROM orders WHERE id=3').get().other_sale,180)
 assert.equal(db.prepare("SELECT COUNT(*) count FROM order_events WHERE event_type='ORDER_ITEM_ADDED'").get().count,1)
 assert.throws(()=>createOrderItem(db,3,{kind:'CZESC',name:'Błędna część',qty:-1,unit_cost:1,unit_price:1}),/liczbą całkowitą/)
})

test('zamknięte zlecenie chroni dodawanie, opisy i usuwanie pozycji oraz stan magazynu',()=>{
 const db=database(),issued=issueInventoryPart(db,{inventoryPartId:7,orderId:3,qty:1})
 db.exec("UPDATE orders SET status='WYDANE' WHERE id=3")
 assert.throws(()=>createOrderItem(db,3,{kind:'MATERIAL',name:'Czyściwo',qty:1,unit_cost:1,unit_price:2}),/zamknięte/)
 assert.throws(()=>updateOrderItemDescription(db,issued.id,'zmieniony opis'),/zamknięte/)
 assert.throws(()=>removeOrderItem(db,issued.id),/zamknięte/)
 assert.equal(db.prepare('SELECT stock FROM inventory_parts WHERE id=7').get().stock,3)
 assert.equal(db.prepare('SELECT COUNT(*) count FROM order_items WHERE id=?').get(issued.id).count,1)
})

test('brak stanu cofa całą operację',()=>{
 const db=database()
 assert.throws(()=>issueInventoryPart(db,{inventoryPartId:7,orderId:3,qty:5}),/Za mało części/)
 assert.equal(db.prepare('SELECT stock FROM inventory_parts WHERE id=7').get().stock,4)
 assert.equal(db.prepare('SELECT COUNT(*) count FROM order_items').get().count,0)
})

test('ilość części musi być wyrażona w pełnych sztukach',()=>{
 const db=database()
 assert.throws(()=>issueInventoryPart(db,{inventoryPartId:7,orderId:3,qty:1.97}),/liczbą całkowitą/)
 assert.throws(()=>createOrderItem(db,3,{kind:'CZESC',name:'Część',qty:1.5,unit_cost:10,unit_price:20}),/liczbą całkowitą/)
 const material=createOrderItem(db,3,{kind:'MATERIAL',name:'Olej',qty:1.5,unit_cost:10,unit_price:20})
 assert.equal(db.prepare('SELECT qty FROM order_items WHERE id=?').get(material.id).qty,1.5)
})

test('usunięcie pozycji magazynowej zwraca pełną ilość na stan i przelicza zlecenie',()=>{
 const db=database()
 const issued=issueInventoryPart(db,{inventoryPartId:7,orderId:3,qty:2})
 const result=removeOrderItem(db,issued.id)
 assert.equal(result.removed,true)
 assert.equal(result.restored,2)
 assert.equal(db.prepare('SELECT stock FROM inventory_parts WHERE id=7').get().stock,4)
 assert.equal(db.prepare('SELECT COUNT(*) count FROM order_items').get().count,0)
 const order=db.prepare('SELECT parts_cost,parts_sale FROM orders WHERE id=3').get()
 assert.equal(order.parts_cost,0)
 assert.equal(order.parts_sale,0)
})

test('edycja pozycji magazynowej koryguje stan, ceny i sumy zlecenia',()=>{
 const db=database(),issued=issueInventoryPart(db,{inventoryPartId:7,orderId:3,qty:1})
 const result=updateOrderItem(db,issued.id,{name:'Filtr oleju premium',qty:2,unit_cost:25,unit_price:55,part_no:'W 712/95',oe_number:'OE-1',supplier:'Moto Dostawca',customer_description:'Wymiana filtra'})
 assert.equal(result.stockDelta,-1)
 assert.equal(db.prepare('SELECT stock FROM inventory_parts WHERE id=7').get().stock,2)
 const item=db.prepare('SELECT * FROM order_items WHERE id=?').get(issued.id)
 assert.equal(item.name,'Filtr oleju premium')
 assert.equal(item.qty,2)
 assert.equal(item.unit_price,55)
 assert.equal(item.customer_description,'Wymiana filtra')
 const order=db.prepare('SELECT parts_cost,parts_sale FROM orders WHERE id=3').get()
 assert.equal(order.parts_cost,50)
 assert.equal(order.parts_sale,110)
 assert.equal(db.prepare("SELECT COUNT(*) count FROM order_events WHERE event_type='ORDER_ITEM_UPDATED'").get().count,1)
})

test('edycja nie pozwala wydać większej ilości niż stan ani zmienić zamkniętego zlecenia',()=>{
 const db=database(),issued=issueInventoryPart(db,{inventoryPartId:7,orderId:3,qty:1})
 assert.throws(()=>updateOrderItem(db,issued.id,{name:'Filtr',qty:6,unit_cost:20,unit_price:40}),/Za mało części/)
 assert.equal(db.prepare('SELECT stock FROM inventory_parts WHERE id=7').get().stock,3)
 db.exec("UPDATE orders SET status='WYDANE' WHERE id=3")
  assert.throws(()=>updateOrderItem(db,issued.id,{name:'Filtr',qty:1,unit_cost:20,unit_price:40}),/zamknięte/)
})

test('edycja naliczonej części aktualizuje powiązane zamówienie',()=>{
 const db=database()
 db.exec(`INSERT INTO job_part_orders VALUES(12,3,'Czujnik',1,80,120,'CAT-1','OE-1','Dostawca','ZAMONTOWANE',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'job-part-cloud-12')`)
 const item=createOrderItem(db,3,{kind:'CZESC',name:'Czujnik',qty:1,unit_cost:80,unit_price:120})
 db.prepare('UPDATE order_items SET technical_description=? WHERE id=?').run('AUTOLOGIKA_JOB_PART:job-part-cloud-12',item.id)
 const result=updateOrderItem(db,item.id,{name:'Czujnik ciśnienia',qty:2,unit_cost:75,unit_price:145,part_no:'CAT-2',oe_number:'OE-2',supplier:'Nowy dostawca'})
 assert.equal(result.linkedJobPartCloudId,'job-part-cloud-12')
 assert.deepEqual({...db.prepare('SELECT name,qty,unit_cost,unit_price,part_no,oe_number,supplier_name,status FROM job_part_orders WHERE id=12').get()},{name:'Czujnik ciśnienia',qty:2,unit_cost:75,unit_price:145,part_no:'CAT-2',oe_number:'OE-2',supplier_name:'Nowy dostawca',status:'ZAMONTOWANE'})
})

test('usunięcie naliczonej części cofa powiązane zamówienie do odebranych',()=>{
 const db=database()
 db.exec(`INSERT INTO job_part_orders VALUES(12,3,'Czujnik',1,80,120,'CAT-1','OE-1','Dostawca','ZAMONTOWANE',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'job-part-cloud-12')`)
 const item=createOrderItem(db,3,{kind:'CZESC',name:'Czujnik',qty:1,unit_cost:80,unit_price:120})
 db.prepare('UPDATE order_items SET technical_description=? WHERE id=?').run('AUTOLOGIKA_JOB_PART:job-part-cloud-12',item.id)
 const result=removeOrderItem(db,item.id)
 assert.equal(result.linkedJobPartCloudId,'job-part-cloud-12')
 const linked=db.prepare('SELECT status,installed_at FROM job_part_orders WHERE id=12').get()
 assert.equal(linked.status,'ODEBRANE')
 assert.equal(linked.installed_at,null)
})

test('montaż części jest idempotentny także dla operacji grupowej',()=>{
 const db=database()
 db.exec(`INSERT INTO job_part_orders VALUES(12,3,'Czujnik',2,80,125,'CAT-1','OE-1','Dostawca','ODEBRANE',NULL,CURRENT_TIMESTAMP,'job-part-cloud-12')`)
 const part=db.prepare('SELECT * FROM job_part_orders WHERE id=12').get()
 const first=ensureInstalledJobPart(db,part),second=ensureInstalledJobPart(db,part)
 assert.equal(first.created,true)
 assert.equal(second.created,false)
 assert.equal(first.itemId,second.itemId)
 assert.equal(db.prepare("SELECT COUNT(*) count FROM order_items WHERE technical_description='AUTOLOGIKA_JOB_PART:job-part-cloud-12'").get().count,1)
 assert.deepEqual({...db.prepare('SELECT parts_cost,parts_sale FROM orders WHERE id=3').get()},{parts_cost:160,parts_sale:250})
})

test('cofnięcie statusu zamontowane usuwa powiązane naliczenie',()=>{
 const db=database()
 db.exec(`INSERT INTO job_part_orders VALUES(12,3,'Czujnik',2,80,125,'CAT-1','OE-1','Dostawca','ZAMONTOWANE',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'job-part-cloud-12')`)
 const part=db.prepare('SELECT * FROM job_part_orders WHERE id=12').get()
 ensureInstalledJobPart(db,part)
 const result=syncJobPartBilling(db,part,'ODEBRANE')
 assert.equal(result.removed,true)
 assert.equal(db.prepare("SELECT COUNT(*) count FROM order_items WHERE technical_description='AUTOLOGIKA_JOB_PART:job-part-cloud-12'").get().count,0)
 assert.deepEqual({...db.prepare('SELECT parts_cost,parts_sale FROM orders WHERE id=3').get()},{parts_cost:0,parts_sale:0})
})

// Edytor OrderItemEditor (main.jsx) inicjuje ilość z hours_snapshot ?? qty i odsyła ją przy każdym zapisie.
const editorQty=item=>item.hours_snapshot??item.qty
test('kolejne edycje ilości części nie zostawiają starej ilości w snapshot i ponowny zapis jej nie cofa',()=>{
 const db=database(),issued=issueInventoryPart(db,{inventoryPartId:7,orderId:3,qty:1})
 const row=()=>db.prepare('SELECT * FROM order_items WHERE id=?').get(issued.id)
 updateOrderItem(db,issued.id,{name:'Filtr oleju',qty:2,unit_cost:24.5,unit_price:49})
 updateOrderItem(db,issued.id,{name:'Filtr oleju',qty:3,unit_cost:24.5,unit_price:50})
 assert.equal(row().qty,3)
 assert.equal(row().hours_snapshot,null)
 assert.equal(row().price_snapshot,150)
 assert.equal(editorQty(row()),3)
 // Ponowne otwarcie edytora i zapis samego opisu nie może zmienić ilości ani stanu.
 updateOrderItem(db,issued.id,{name:'Filtr oleju',qty:editorQty(row()),unit_cost:24.5,unit_price:50,customer_description:'Filtr z magazynu'})
 assert.equal(row().qty,3)
 assert.equal(db.prepare('SELECT stock FROM inventory_parts WHERE id=7').get().stock,1)
 assert.equal(db.prepare('SELECT parts_sale FROM orders WHERE id=3').get().parts_sale,150)
})

test('materiał dodany ręcznie i edytowany trzyma ilość tylko w qty, robocizna zachowuje snapshot czasu',()=>{
 const db=database()
 const material=createOrderItem(db,3,{kind:'MATERIAL',name:'Smar miedziany',qty:2,unit_price:10})
 assert.equal(db.prepare('SELECT hours_snapshot FROM order_items WHERE id=?').get(material.id).hours_snapshot,null)
 updateOrderItem(db,material.id,{name:'Smar miedziany',qty:5,unit_price:10})
 const item=db.prepare('SELECT * FROM order_items WHERE id=?').get(material.id)
 assert.equal(editorQty(item),5)
 assert.equal(item.price_snapshot,50)
 const labor=createOrderItem(db,3,{kind:'ROBOCIZNA',name:'Wymiana',qty:1.5,unit_price:200,hours_snapshot:1.5,price_snapshot:300})
 updateOrderItem(db,labor.id,{name:'Wymiana',qty:2,unit_price:200})
 const work=db.prepare('SELECT * FROM order_items WHERE id=?').get(labor.id)
 assert.equal(work.hours_snapshot,2)
 assert.equal(work.price_snapshot,400)
})
