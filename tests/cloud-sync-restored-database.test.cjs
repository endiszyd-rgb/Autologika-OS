// Pełne syncNow na prawdziwym SQLite i serwerze w pamięci: PC po odtworzeniu starszej kopii obok nowszego cloud-sync.json.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),Module=require('node:module')
const {DatabaseSync}=require('node:sqlite')
const root=path.join(__dirname,'..','electron'),profile=fs.mkdtempSync(path.join(os.tmpdir(),'autologika-restore-'))
let db=null
const stub=(id,exports)=>{const m=new Module(id);m.filename=id;m.loaded=true;m.exports=exports;require.cache[id]=m}
stub(require.resolve('electron'),{app:{getPath:()=>profile},net:null})
stub(path.join(root,'db.cjs'),{getDb:()=>db})
// Automat zamykania zleceń wymaga całego schematu, a z synchronizacją nie ma tu związku.
const closeout=require('../electron/closeout-automation.cjs');stub(path.join(root,'closeout-automation.cjs'),{...closeout,reconcileCloseoutAutomation(){}})
const sync=require('../electron/cloud-sync.cjs'),originalFetch=globalThis.fetch
test.after(()=>{globalThis.fetch=originalFetch;fs.rmSync(profile,{recursive:true,force:true})})

const file=name=>path.join(profile,name),DAY='2026-12-01T'
function open(name){
 const x=new DatabaseSync(file(name))
 x.exec(`CREATE TABLE IF NOT EXISTS sync_meta(key TEXT PRIMARY KEY,value TEXT);
 CREATE TABLE IF NOT EXISTS sync_queue(id INTEGER PRIMARY KEY AUTOINCREMENT,entity_type TEXT,row_id INTEGER,cloud_id TEXT,operation TEXT,queued_at TEXT,attempts INTEGER DEFAULT 0,last_error TEXT);
 CREATE TABLE IF NOT EXISTS customers(id INTEGER PRIMARY KEY,cloud_id TEXT UNIQUE,name TEXT,updated_at TEXT,deleted_at TEXT,version INTEGER DEFAULT 1);
 CREATE TABLE IF NOT EXISTS vehicles(id INTEGER PRIMARY KEY,cloud_id TEXT UNIQUE,customer_id INTEGER,updated_at TEXT,deleted_at TEXT,version INTEGER DEFAULT 1);
 CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY,cloud_id TEXT UNIQUE,vehicle_id INTEGER,updated_at TEXT,deleted_at TEXT,version INTEGER DEFAULT 1)`)
 return x
}
function server(){
 const s={rows:new Map(),xid:100,pulls:[],offline:false}
 s.put=(cloud_id,name,time,deleted_at=null)=>s.rows.set(cloud_id,{id:s.rows.get(cloud_id)?.id||s.rows.size+1,entity_type:'customers',cloud_id,payload:{name},updated_at:DAY+time+'Z',deleted_at,version:1,device_id:'telefon',received_xid:++s.xid})
 globalThis.fetch=async(url,{method='GET',body}={})=>{
  const u=new URL(url),q=u.searchParams,json=v=>new Response(JSON.stringify(v))
  if(u.pathname.endsWith('/rpc/sync_cursor'))return json(s.xid+1)
  if(!u.pathname.endsWith('/sync_records'))return json([])
  if(method==='POST'){const r=JSON.parse(body);s.rows.set(r.cloud_id,{...r,id:s.rows.get(r.cloud_id)?.id||s.rows.size+1,received_xid:++s.xid});return new Response(null,{status:204})}
  if(method==='PATCH'){const id=q.get('cloud_id').slice(3),r=s.rows.get(id);if(r)s.rows.set(id,{...r,...JSON.parse(body),received_xid:++s.xid});return new Response(null,{status:204})}
  const ids=q.get('cloud_id');if(ids)return json([...s.rows.values()].filter(r=>ids.includes(r.cloud_id)&&q.get('entity_type')==='eq.'+r.entity_type))
  if(s.offline)throw new Error('brak sieci')
  const since=Number(q.get('received_xid')?.slice(4)||0),after=Number(q.get('id')?.slice(3)||0);s.pulls.push(since||'wszystko')
  return json([...s.rows.values()].filter(r=>r.received_xid>=since&&r.id>after).sort((a,b)=>a.id-b.id))
 }
 return s
}
const run=async()=>{const r=await sync.syncNow();assert.equal(r.ok,true,r.error);return r}
const names=()=>Object.fromEntries(db.prepare('SELECT cloud_id,name FROM customers WHERE deleted_at IS NULL ORDER BY cloud_id').all().map(r=>[r.cloud_id,r.name]))
const edit=(cloud_id,name,time)=>{db.prepare('INSERT INTO customers(cloud_id,name,updated_at) VALUES(?,?,?) ON CONFLICT(cloud_id) DO UPDATE SET name=excluded.name,updated_at=excluded.updated_at').run(cloud_id,name,DAY.replace('T',' ')+time);db.prepare("INSERT INTO sync_queue(entity_type,row_id,cloud_id,operation,queued_at) VALUES('customers',?,?,'UPSERT',?)").run(db.prepare('SELECT id FROM customers WHERE cloud_id=?').get(cloud_id).id,cloud_id,DAY.replace('T',' ')+time)}

// Kopia ma stary stan i kolejkę „before”, potem PC pracuje dalej i kursor idzie do przodu.
async function restored(t,before=()=>{}){
 t.after(()=>{db?.close();db=null}) // Windows nie usunie otwartej bazy
 for(const f of fs.readdirSync(profile))fs.rmSync(file(f),{force:true})
 const s=server();sync._testing.resetReceiveCursor();db=open('praca.db')
 sync.saveConfig({url:'https://synthetic.supabase.co',key:'sb_publishable_synthetic_key',accessToken:'t',expiresAt:0,user:{id:'w'}})
 s.put('stary','Stary klient','08:00:00');await run()
 before(s);db.exec(`VACUUM INTO '${file('kopia.db')}'`)
 s.put('nowy','Dodany po kopii','09:00:00');await run();await run()
 assert.equal(names().nowy,'Dodany po kopii');assert.equal(typeof s.pulls.at(-1),'number','zwykła synchronizacja pobiera tylko nowości')
 db.close();fs.copyFileSync(file('kopia.db'),file('praca.db'));db=open('praca.db');s.pulls=[]
 return s
}

test('po odtworzeniu kopii brakujące rekordy wracają, a następna synchronizacja jest znowu przyrostowa',async t=>{
 const s=await restored(t);assert.equal(names().nowy,undefined);assert.equal(sync.databaseRewound(sync.loadConfig(),db),true)
 await run();assert.equal(names().nowy,'Dodany po kopii');assert.deepEqual(s.pulls,['wszystko'])
 assert.equal(sync.databaseRewound(sync.loadConfig(),db),false);await run();assert.equal(typeof s.pulls[1],'number')
})
test('kolejka z kopii nie nadpisuje nowszych danych, a niewysłana praca dociera',async t=>{
 const s=await restored(t,()=>{edit('stary','Zmiana sprzed kopii','08:30:00');edit('tylko-pc','Tylko na PC','08:31:00')})
 s.put('stary','Nowsza zmiana z telefonu','10:00:00');s.rows.delete('tylko-pc')
 await run()
 assert.equal(s.rows.get('stary').payload.name,'Nowsza zmiana z telefonu');assert.equal(names().stary,'Nowsza zmiana z telefonu')
 assert.equal(s.rows.get('tylko-pc').payload.name,'Tylko na PC');assert.equal(names().nowy,'Dodany po kopii')
 assert.equal(db.prepare('SELECT COUNT(*) n FROM sync_queue').get().n,0)
})
test('usunięcia: nowsze z telefonu zostaje, czekające dociera, ale nie kasuje późniejszej zmiany',async t=>{
 const s=await restored(t,s=>{s.put('usuwany','Do usunięcia','08:00:00');s.put('zbedny','Skasowany na PC','08:00:00');db.prepare("INSERT INTO sync_queue(entity_type,cloud_id,operation,queued_at) VALUES('customers','zbedny','DELETE','2026-12-01 08:30:00')").run();db.prepare("INSERT INTO sync_queue(entity_type,cloud_id,operation,queued_at) VALUES('customers','usuwany','DELETE','2026-12-01 08:30:00')").run()})
 s.put('usuwany','Poprawiony później','11:00:00');s.put('stary','Stary klient','11:00:00',DAY+'11:00:00Z')
 await run()
 assert.ok(s.rows.get('zbedny').deleted_at);assert.equal(names().zbedny,undefined);assert.equal(s.rows.get('usuwany').deleted_at,null);assert.equal(names().usuwany,'Poprawiony później');assert.equal(names().stary,undefined)
})
test('przerwane pobieranie zostawia rozpoznanie na następny raz',async t=>{
 const s=await restored(t);s.offline=true
 assert.equal((await sync.syncNow()).ok,false);assert.equal(sync.databaseRewound(sync.loadConfig(),db),true)
 s.offline=false;await run();assert.equal(names().nowy,'Dodany po kopii')
})
test('baza bez znacznika, czyli po aktualizacji programu, pobiera wszystko raz',async t=>{
 const s=await restored(t);await run();db.prepare("DELETE FROM sync_meta WHERE key='pull_cursor'").run();s.pulls=[]
 await run();await run();assert.equal(s.pulls[0],'wszystko');assert.equal(typeof s.pulls[1],'number')
})
// Uwaga z recenzji: jedna synchronizacja wysyła 250 wpisów, a pełne pobranie obejmuje też resztę kolejki.
test('pełne pobranie nie cofa zmian i usunięć, które nie zmieściły się w pierwszej paczce',async t=>{
 const s=await restored(t);s.put('ta-sama-sekunda','Wersja z chmury','12:00:00');s.put('kasowany','Wersja z chmury','12:00:00')
 for(let i=0;i<250;i++)edit('paczka-'+i,'Klient '+i,'11:00:00')
 edit('ta-sama-sekunda','Niewysłana zmiana','12:00:00')
 db.prepare("INSERT INTO sync_queue(entity_type,cloud_id,operation,queued_at) VALUES('customers','kasowany','DELETE','2026-12-01 12:00:01')").run()
 await run();assert.deepEqual(s.pulls,['wszystko']);assert.equal(names()['ta-sama-sekunda'],'Niewysłana zmiana');assert.equal(names().kasowany,undefined)
 await run();assert.equal(s.rows.get('ta-sama-sekunda').payload.name,'Niewysłana zmiana');assert.ok(s.rows.get('kasowany').deleted_at)
 assert.equal(names()['ta-sama-sekunda'],'Niewysłana zmiana');assert.equal(names().nowy,'Dodany po kopii')
})
test('nowsza zmiana z chmury nadal wygrywa z czekającą',async t=>{
 const s=await restored(t);for(let i=0;i<250;i++)edit('paczka-'+i,'Klient '+i,'11:00:00')
 s.put('spozniony','Nowsza z telefonu','13:00:00');edit('spozniony','Starsza z PC','12:00:00')
 await run();assert.equal(names().spozniony,'Nowsza z telefonu');await run();assert.equal(s.rows.get('spozniony').payload.name,'Nowsza z telefonu')
})
test('uzgadnianie powiązań też omija czekające zmiany, a zwykłe powiązanie z chmury działa',async t=>{
 const s=await restored(t),time=DAY+'12:00:00Z',row=(entity_type,cloud_id,payload)=>s.rows.set(cloud_id,{id:s.rows.size+1,entity_type,cloud_id,payload,updated_at:time,deleted_at:null,version:1,device_id:'telefon',received_xid:++s.xid})
 db.exec(`CREATE TABLE order_repair_operations(id INTEGER PRIMARY KEY,cloud_id TEXT UNIQUE,order_id INTEGER,name TEXT,updated_at TEXT,deleted_at TEXT,version INTEGER DEFAULT 1);
 CREATE TABLE order_items(id INTEGER PRIMARY KEY,cloud_id TEXT UNIQUE,order_id INTEGER,kind TEXT,name TEXT,repair_operation_id INTEGER,updated_at TEXT,deleted_at TEXT,version INTEGER DEFAULT 1);
 INSERT INTO orders(id,cloud_id,updated_at) VALUES(1,'zlecenie','2026-12-01 08:00:00');
 INSERT INTO order_repair_operations(id,cloud_id,order_id,name,updated_at) VALUES(1,'A',1,'A','2026-12-01 08:00:00'),(2,'B',1,'B','2026-12-01 08:00:00');
 INSERT INTO order_items(id,cloud_id,order_id,kind,name,repair_operation_id,updated_at) VALUES(1,'czeka',1,'ROBOCIZNA','x',2,'2026-12-01 12:00:00'),(2,'zwykly',1,'ROBOCIZNA','y',2,'2026-12-01 08:00:00')`)
 for(const id of ['czeka','zwykly'])row('order_items',id,{order_cloud_id:'zlecenie',kind:'ROBOCIZNA',name:id,repair_operation_cloud_id:'A'})
 for(let i=0;i<250;i++)edit('paczka-'+i,'Klient '+i,'11:00:00')
 db.prepare("INSERT INTO sync_queue(entity_type,row_id,cloud_id,operation,queued_at) VALUES('order_items',1,'czeka','UPSERT','2026-12-01 12:00:00')").run()
 await run();const link=id=>db.prepare('SELECT o.cloud_id FROM order_items i JOIN order_repair_operations o ON o.id=i.repair_operation_id WHERE i.cloud_id=?').get(id)?.cloud_id
 assert.equal(link('czeka'),'B');assert.equal(link('zwykly'),'A')
 await run();assert.equal(s.rows.get('czeka').payload.repair_operation_cloud_id,'B')
})
