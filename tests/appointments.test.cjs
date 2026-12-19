const test=require('node:test')
const assert=require('node:assert/strict')
const {DatabaseSync}=require('node:sqlite')
const {listAppointments,createAppointment,updateAppointment,removeAppointment}=require('../electron/appointments.cjs')

function fixture(){
 const db=new DatabaseSync(':memory:')
 db.exec(`
  CREATE TABLE customers(id INTEGER PRIMARY KEY,name TEXT);
  CREATE TABLE vehicles(id INTEGER PRIMARY KEY,customer_id INTEGER,plate TEXT,make TEXT,model TEXT);
  CREATE TABLE orders(id INTEGER PRIMARY KEY,vehicle_id INTEGER,title TEXT,status TEXT);
  CREATE TABLE order_items(id INTEGER PRIMARY KEY,order_id INTEGER,kind TEXT,name TEXT,work_name TEXT);
  CREATE TABLE appointments(id INTEGER PRIMARY KEY,order_id INTEGER,vehicle_id INTEGER,title TEXT,start_at TEXT,end_at TEXT,bay TEXT,status TEXT,notes TEXT);
  INSERT INTO customers VALUES(1,'Jan Kowalski');
  INSERT INTO vehicles VALUES(1,1,'PO 1234A','Toyota','Corolla'),(2,1,'PO 5678B','Ford','Focus');
  INSERT INTO orders VALUES(1,1,'Serwis okresowy','NAPRAWA');
  INSERT INTO order_items VALUES(1,1,'ROBOCIZNA','Wymiana oleju',NULL),(2,1,'LABOR','Kontrola hamulców','Diagnostyka układu hamulcowego'),(3,1,'CZESC','Filtr oleju',NULL);
 `)
 return db
}

test('appointment linked to an order inherits its vehicle and legacy status',()=>{
 const db=fixture()
 const created=createAppointment(db,{order_id:1,title:'Diagnostyka',start_at:'2026-09-09T22:30:00Z',end_at:'2026-09-10T00:30:00Z',bay:'Diagnostyka',status:'PROGRESS'})
 const rows=listAppointments(db,'2026-09-10T00:00:00Z','2026-09-11T00:00:00Z')
 assert.equal(rows.length,1)
 assert.equal(rows[0].id,created.id)
 assert.equal(rows[0].vehicle_id,1)
 assert.equal(rows[0].customer,'Jan Kowalski')
 assert.equal(rows[0].status,'W_TRAKCIE')
 assert.equal(rows[0].order_title,'Serwis okresowy')
 assert.equal(rows[0].work_summary,'Wymiana oleju • Diagnostyka układu hamulcowego')
 assert.equal(rows[0].work_count,2)
})

test('appointment validation protects order linkage, status and deletion',()=>{
 const db=fixture()
 const {id}=createAppointment(db,{vehicle_id:1,title:'Serwis',start_at:'2026-09-09T08:00:00Z',end_at:'2026-09-09T09:00:00Z'})
 assert.throws(()=>updateAppointment(db,id,{order_id:1,vehicle_id:2}),/innego pojazdu/)
 assert.throws(()=>updateAppointment(db,id,{status:'UNKNOWN'}),/status wizyty/)
 assert.equal(removeAppointment(db,id),true)
 assert.throws(()=>removeAppointment(db,id),/nie istnieje/)
})

test('appointment saved with an explicit conflict override can change status/notes without a new override',()=>{
 const db=fixture()
 const slot={start_at:'2026-09-09T08:00:00Z',end_at:'2026-09-09T10:00:00Z',bay:'Stanowisko 1'}
 const a=createAppointment(db,{...slot,title:'A'})
 const b=createAppointment(db,{title:'B',start_at:'2026-09-09T09:00:00Z',end_at:'2026-09-09T11:00:00Z',bay:'Stanowisko 1',override_conflict:true,override_reason:'Pilne',override_actor:'Endi'})
 const audit=()=>db.prepare('SELECT COUNT(*) c FROM schedule_conflict_overrides').get().c
 assert.equal(audit(),1)
 assert.deepEqual(updateAppointment(db,a.id,{notes:'Klient czeka'}).conflicts,[])
 assert.deepEqual(updateAppointment(db,a.id,{status:'ZAKONCZONY'}).conflicts,[])
 assert.deepEqual(updateAppointment(db,b.id,{status:'ANULOWANY'}).conflicts,[])
 assert.equal(audit(),1)
 // powrót z anulowania zajmuje stanowisko na nowo – kolizja z A (ZAKONCZONY nadal zajmuje czas) wymaga wyjątku
 assert.throws(()=>updateAppointment(db,b.id,{status:'PLAN'}),/jawny wyjątek/)
})

test('moving or rebooking an appointment still checks conflicts',()=>{
 const db=fixture()
 createAppointment(db,{title:'A',start_at:'2026-09-09T08:00:00Z',end_at:'2026-09-09T10:00:00Z',bay:'Stanowisko 1'})
 const b=createAppointment(db,{title:'B',start_at:'2026-09-09T10:00:00Z',end_at:'2026-09-09T11:00:00Z',bay:'Stanowisko 1'})
 const c=createAppointment(db,{title:'C',start_at:'2026-09-09T08:00:00Z',end_at:'2026-09-09T09:00:00Z',bay:'Stanowisko 2'})
 assert.throws(()=>updateAppointment(db,b.id,{start_at:'2026-09-09T09:30:00Z'}),/jawny wyjątek/)
 assert.throws(()=>updateAppointment(db,c.id,{bay:'Stanowisko 1'}),/jawny wyjątek/)
 assert.throws(()=>createAppointment(db,{title:'D',start_at:'2026-09-09T08:30:00Z',end_at:'2026-09-09T09:00:00Z',bay:'Stanowisko 2'}),/jawny wyjątek/)
 assert.equal(typeof createAppointment(db,{title:'E',start_at:'2026-09-09T08:30:00Z',end_at:'2026-09-09T09:00:00Z',bay:'Stanowisko 2',status:'ANULOWANY'}).id,'number')
})
