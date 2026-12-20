const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const os=require('node:os')
const path=require('node:path')
const {DatabaseSync}=require('node:sqlite')
const {deletionPreview,removeEntity}=require('../electron/entity-deletion.cjs')

function fixture(){
 const db=new DatabaseSync(':memory:')
 db.exec(`
  PRAGMA foreign_keys=ON;
  CREATE TABLE customers(id INTEGER PRIMARY KEY,name TEXT);
  CREATE TABLE vehicles(id INTEGER PRIMARY KEY,customer_id INTEGER,plate TEXT,make TEXT,model TEXT,FOREIGN KEY(customer_id) REFERENCES customers(id) ON DELETE CASCADE);
  CREATE TABLE orders(id INTEGER PRIMARY KEY,vehicle_id INTEGER,title TEXT,FOREIGN KEY(vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE);
  CREATE TABLE attachments(id INTEGER PRIMARY KEY,order_id INTEGER,file_path TEXT,FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE);
  CREATE TABLE appointments(id INTEGER PRIMARY KEY,order_id INTEGER,vehicle_id INTEGER,FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE SET NULL,FOREIGN KEY(vehicle_id) REFERENCES vehicles(id) ON DELETE SET NULL);
  INSERT INTO customers VALUES(1,'Jan Kowalski');
  INSERT INTO vehicles VALUES(1,1,'PO 1234A','Toyota','Corolla');
  INSERT INTO orders VALUES(1,1,'Serwis');
  INSERT INTO appointments VALUES(1,1,1);
 `)
 return db
}

test('customer deletion previews and removes the complete ownership tree',()=>{
 const db=fixture(),dir=fs.mkdtempSync(path.join(os.tmpdir(),'autologika-delete-')),file=path.join(dir,'photo.jpg')
 fs.writeFileSync(file,'test')
 db.prepare('INSERT INTO attachments VALUES(1,1,?)').run(file)
 const preview=deletionPreview(db,'customer',1)
 assert.deepEqual(preview.counts,{customers:1,vehicles:1,orders:1,attachments:1,appointments:1})
 const result=removeEntity(db,'customer',1,{unlink:value=>fs.unlinkSync(value)})
 assert.equal(result.ok,true)
 assert.equal(result.filesRemoved,1)
 assert.equal(fs.existsSync(file),false)
 assert.equal(db.prepare('SELECT COUNT(*) n FROM customers').get().n,0)
 assert.equal(db.prepare('SELECT COUNT(*) n FROM vehicles').get().n,0)
 assert.equal(db.prepare('SELECT COUNT(*) n FROM orders').get().n,0)
 const appointment=db.prepare('SELECT order_id,vehicle_id FROM appointments').get()
 assert.equal(appointment.order_id,null)
 assert.equal(appointment.vehicle_id,null)
})

test('order deletion retains its customer and vehicle',()=>{
 const db=fixture(),preview=deletionPreview(db,'order',1)
 assert.equal(preview.counts.orders,1)
 assert.equal(preview.counts.appointments,1)
 removeEntity(db,'order',1)
 assert.equal(db.prepare('SELECT COUNT(*) n FROM customers').get().n,1)
 assert.equal(db.prepare('SELECT COUNT(*) n FROM vehicles').get().n,1)
 assert.equal(db.prepare('SELECT COUNT(*) n FROM orders').get().n,0)
 assert.equal(db.prepare('SELECT order_id FROM appointments').get().order_id,null)
})

function stockFixture(){
 const db=new DatabaseSync(':memory:')
 db.exec(`
  PRAGMA foreign_keys=ON;
  CREATE TABLE customers(id INTEGER PRIMARY KEY,name TEXT);
  CREATE TABLE vehicles(id INTEGER PRIMARY KEY,customer_id INTEGER,plate TEXT,make TEXT,model TEXT,FOREIGN KEY(customer_id) REFERENCES customers(id) ON DELETE CASCADE);
  CREATE TABLE orders(id INTEGER PRIMARY KEY,vehicle_id INTEGER,title TEXT,status TEXT,archived_at TEXT,FOREIGN KEY(vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE);
  CREATE TABLE attachments(id INTEGER PRIMARY KEY,order_id INTEGER,file_path TEXT,FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE);
  CREATE TABLE appointments(id INTEGER PRIMARY KEY,order_id INTEGER,vehicle_id INTEGER,FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE SET NULL,FOREIGN KEY(vehicle_id) REFERENCES vehicles(id) ON DELETE SET NULL);
  CREATE TABLE inventory_parts(id INTEGER PRIMARY KEY,name TEXT,stock REAL,updated_at TEXT);
  CREATE TABLE order_items(id INTEGER PRIMARY KEY,order_id INTEGER,kind TEXT,name TEXT,qty REAL,inventory_part_id INTEGER,FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE,FOREIGN KEY(inventory_part_id) REFERENCES inventory_parts(id) ON DELETE SET NULL);
  CREATE TABLE payments(id INTEGER PRIMARY KEY,order_id INTEGER,amount REAL,FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE);
  INSERT INTO customers VALUES(1,'Jan Kowalski');
  INSERT INTO vehicles VALUES(1,1,'PO 1234A','Toyota','Corolla');
  INSERT INTO orders VALUES(1,1,'Hamulce','NAPRAWA',NULL);
  INSERT INTO orders VALUES(2,1,'Olej','WYDANE','2026-12-01 10:00:00');
  INSERT INTO orders VALUES(3,1,'Filtr','GOTOWE','2026-12-02 10:00:00');
  INSERT INTO inventory_parts VALUES(10,'Klocki',3,NULL),(11,'Filtr oleju',5,NULL);
  INSERT INTO order_items VALUES(100,1,'CZESC','Klocki',2,10),(101,1,'ROBOCIZNA','Wymiana',1,NULL),(102,1,'CZESC','Filtr oleju',1,11);
  INSERT INTO order_items VALUES(200,2,'CZESC','Filtr oleju',1,11),(300,3,'CZESC','Klocki',1,10);
  INSERT INTO payments VALUES(1,2,350.5),(2,2,100);
 `)
 return db
}
const stockOf=(db,id)=>db.prepare('SELECT stock FROM inventory_parts WHERE id=?').get(id).stock

test('deleting an active order returns its inventory parts to stock',()=>{
 const db=stockFixture()
 const preview=deletionPreview(db,'order',1)
 assert.deepEqual(preview.counts,{customers:0,vehicles:0,orders:1,attachments:0,appointments:0})
 assert.deepEqual(preview.stock,{returnedQty:3,returnedItems:2,keptQty:0,keptItems:0})
 const result=removeEntity(db,'order',1)
 assert.equal(stockOf(db,10),5)
 assert.equal(stockOf(db,11),6)
 assert.equal(result.restoredStock,3)
 assert.ok(db.prepare('SELECT updated_at FROM inventory_parts WHERE id=10').get().updated_at)
})

test('deleting a closed or archived order keeps stock (parts were installed)',()=>{
 const db=stockFixture()
 const preview=deletionPreview(db,'order',2)
 assert.deepEqual(preview.stock,{returnedQty:0,returnedItems:0,keptQty:1,keptItems:1})
 assert.deepEqual(preview.payments,{count:2,total:450.5})
 removeEntity(db,'order',2)
 removeEntity(db,'order',3)
 assert.equal(stockOf(db,10),3)
 assert.equal(stockOf(db,11),5)
})

test('deleting a vehicle or customer returns parts only from its active orders',()=>{
 for(const entity of ['vehicle','customer']){
  const db=stockFixture()
  const preview=deletionPreview(db,entity,1)
  assert.deepEqual(preview.stock,{returnedQty:3,returnedItems:2,keptQty:2,keptItems:2})
  assert.deepEqual(preview.payments,{count:2,total:450.5})
  const result=removeEntity(db,entity,1)
  assert.equal(result.restoredStock,3)
  assert.equal(stockOf(db,10),5)
  assert.equal(stockOf(db,11),6)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM order_items').get().n,0)
 }
})

test('stock is not changed when the delete fails',()=>{
 const db=stockFixture()
 db.exec(`CREATE TRIGGER block_delete BEFORE DELETE ON orders BEGIN SELECT RAISE(ABORT,'zablokowane'); END;`)
 assert.throws(()=>removeEntity(db,'order',1),/zablokowane/)
 assert.equal(stockOf(db,10),3)
 assert.equal(stockOf(db,11),5)
})

test('preview works on databases without inventory or payment tables',()=>{
 const db=fixture(),preview=deletionPreview(db,'order',1)
 assert.deepEqual(preview.stock,{returnedQty:0,returnedItems:0,keptQty:0,keptItems:0})
 assert.deepEqual(preview.payments,{count:0,total:0})
 assert.equal(removeEntity(db,'order',1).restoredStock,0)
})
