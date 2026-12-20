const test=require('node:test')
const assert=require('node:assert/strict')
const {DatabaseSync}=require('node:sqlite')
const {ensureInstalledJobPart,syncJobPartBilling}=require('../electron/job-part-installation.cjs')

function database(){
 const db=new DatabaseSync(':memory:')
 db.exec(`
  CREATE TABLE suppliers(id INTEGER PRIMARY KEY,name TEXT);
  CREATE TABLE orders(id INTEGER PRIMARY KEY,status TEXT,archived_at TEXT,parts_cost REAL DEFAULT 0,parts_sale REAL DEFAULT 0,other_cost REAL DEFAULT 0,other_sale REAL DEFAULT 0);
  CREATE TABLE order_items(id INTEGER PRIMARY KEY,order_id INTEGER,kind TEXT,name TEXT,qty REAL,unit_cost REAL,unit_price REAL,part_no TEXT,oe_number TEXT,supplier TEXT,notes TEXT,technical_description TEXT,hours_snapshot REAL,price_snapshot REAL);
  CREATE TABLE job_part_orders(id INTEGER PRIMARY KEY,order_id INTEGER,supplier_id INTEGER,name TEXT,qty REAL,unit_cost REAL,unit_price REAL,part_no TEXT,oe_number TEXT,supplier_name TEXT,status TEXT,cloud_id TEXT);
  INSERT INTO orders(id,status) VALUES(3,'NAPRAWA');
  INSERT INTO job_part_orders(id,order_id,name,qty,unit_cost,unit_price,status,cloud_id) VALUES
   (1,3,'Tarcza hamulcowa',1,150,220,'ODEBRANE','jp-left'),
   (2,3,'Tarcza hamulcowa',1,150,220,'ODEBRANE','jp-right');
 `)
 return db
}
const part=(db,id)=>db.prepare('SELECT * FROM job_part_orders WHERE id=?').get(id)
const items=db=>db.prepare("SELECT technical_description link FROM order_items ORDER BY id").all().map(row=>row.link)
const sale=db=>db.prepare('SELECT parts_sale FROM orders WHERE id=3').get().parts_sale

test('dwie identyczne części zamawiane po montażu są naliczone osobno',()=>{
 const db=database()
 const first=ensureInstalledJobPart(db,part(db,1)),second=ensureInstalledJobPart(db,part(db,2))
 assert.equal(first.created,true)
 assert.equal(second.created,true)
 assert.notEqual(first.itemId,second.itemId)
 assert.deepEqual(items(db),['AUTOLOGIKA_JOB_PART:jp-left','AUTOLOGIKA_JOB_PART:jp-right'])
 assert.equal(sale(db),440)
})

test('cofnięcie montażu jednej z identycznych części nie usuwa naliczenia drugiej',()=>{
 const db=database()
 ensureInstalledJobPart(db,part(db,1))
 ensureInstalledJobPart(db,part(db,2))
 const result=syncJobPartBilling(db,{...part(db,1),status:'ZAMONTOWANE'},'ODEBRANE')
 assert.equal(result.removed,true)
 assert.deepEqual(items(db),['AUTOLOGIKA_JOB_PART:jp-right'])
 assert.equal(sale(db),220)
})

test('starsza pozycja bez powiązania jest nadal przejmowana zamiast dublowania',()=>{
 const db=database()
 db.exec(`INSERT INTO order_items(id,order_id,kind,name,qty,unit_cost,unit_price,technical_description) VALUES(5,3,'CZESC','Tarcza hamulcowa',1,150,220,NULL)`)
 const result=ensureInstalledJobPart(db,part(db,1))
 assert.deepEqual(result,{created:false,itemId:5,orderId:3})
 assert.deepEqual(items(db),['AUTOLOGIKA_JOB_PART:jp-left'])
})
