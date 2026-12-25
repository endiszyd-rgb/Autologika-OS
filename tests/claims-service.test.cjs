const test=require('node:test'),assert=require('node:assert/strict')
const {DatabaseSync}=require('node:sqlite')
const {migrateSchemaV19,CLAIM_TABLES}=require('../electron/claims-schema.cjs')
const {createSqliteStore}=require('../electron/claims.cjs')
const {createClaimsService}=require('../shared/claims/service.cjs')
const claimsSync=require('../electron/claims-sync.cjs')
const M=require('../shared/claims/model.cjs')

function setup(){
 const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON')
 db.exec(`CREATE TABLE customers(id INTEGER PRIMARY KEY,name TEXT,phone TEXT,email TEXT,cloud_id TEXT);CREATE TABLE vehicles(id INTEGER PRIMARY KEY,customer_id INTEGER,plate TEXT,vin TEXT,make TEXT,model TEXT,year INTEGER,mileage INTEGER,cloud_id TEXT);
 CREATE TABLE orders(id INTEGER PRIMARY KEY,vehicle_id INTEGER,title TEXT,status TEXT,archived_at TEXT,labor_hours REAL,labor_rate REAL,parts_sale REAL,other_sale REAL,parts_cost REAL,other_cost REAL,diagnosis_fee REAL,discount REAL,final_price REAL,cloud_id TEXT);
 CREATE TABLE order_items(id INTEGER PRIMARY KEY,order_id INTEGER,kind TEXT,name TEXT,part_no TEXT,qty REAL,unit_price REAL,unit_cost REAL,cloud_id TEXT);CREATE TABLE job_part_orders(id INTEGER PRIMARY KEY,cloud_id TEXT);
 CREATE TABLE payments(id INTEGER PRIMARY KEY AUTOINCREMENT,order_id INTEGER,amount REAL,method TEXT,reference TEXT,note TEXT,paid_at TEXT,cloud_id TEXT);CREATE TABLE order_events(id INTEGER PRIMARY KEY,order_id INTEGER,event_type TEXT,title TEXT,details TEXT);
 CREATE TABLE app_settings(id INTEGER PRIMARY KEY,setting_key TEXT UNIQUE,value TEXT,cloud_id TEXT,updated_at TEXT,deleted_at TEXT,version INTEGER DEFAULT 1);
 INSERT INTO customers VALUES(1,'Jan Testowy','500','j@example.com','cu1');INSERT INTO vehicles VALUES(1,1,'WE 1','WVWZZZ1KZBW000001','VW','Golf',2015,100000,'v1'),(2,1,'WE 2','','Fiat','Panda',2010,1,'v2');
 INSERT INTO orders VALUES(1,1,'Naprawa blacharska','NAPRAWA',NULL,0,0,3000,0,2500,0,0,0,NULL,'o1'),(2,2,'Inne auto','NAPRAWA',NULL,0,0,0,0,0,0,0,0,NULL,'o2');`)
 migrateSchemaV19(db);migrateSchemaV19(db)
 db.transaction=fn=>()=>{db.exec('BEGIN');try{const r=fn();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}
 const touched=[],S=createClaimsService(createSqliteStore(db,{onOrderChange:id=>touched.push(id)}));return{db,S,touched}
}
const line=(name,category,qty,unit_price,extra={})=>({name,category,qty,unit_price,...extra})

test('szkoda ze zlecenia: dane pojazdu i klienta, historia zmian, blokady',async()=>{
 const {S,db}=setup(),c=await S.create({data:{order_id:1,kind:'OC',claim_no:'PL/1',event_date:'2026-11-20',reported_at:'2026-11-24'}})
 assert.equal(c.injured_name,'Jan Testowy');assert.equal(c.vin,'WVWZZZ1KZBW000001');assert.equal(c.vehicle_id,1);assert.equal(c.status,'PRZYJETA')
 await assert.rejects(S.create({data:{order_id:1}}),/ma już przypisaną/);await assert.rejects(S.create({data:{vehicle_id:2,claim_no:'pl 1'}}),/już istnieje/);await assert.rejects(S.create({data:{}}),/Wybierz pojazd/)
 await assert.rejects(S.update({id:c.id,data:{reported_at:'2026-11-01'}}),/wcześniejsza/);await assert.rejects(S.update({id:c.id,data:{event_date:'2026-02-31'}}),/data/)
 await S.update({id:c.id,data:{adjuster_name:'Anna L.'}});const d=await S.get({id:c.id});assert.match(d.events.find(e=>e.event_type==='UPDATED').details,/likwidator: puste → Anna L\./)
 assert.equal((await S.insurers()).length,M.SEED_INSURERS.length);assert.ok((await S.insurers()).every(i=>!i.phone&&!i.portal_url))
 assert.ok(db.prepare("SELECT COUNT(*) n FROM sync_queue WHERE entity_type='insurance_claims'").get().n>=1)
})
test('kosztorys, wpłata częściowa i księgowanie w zleceniu',async()=>{
 const {S,db,touched}=setup(),c=await S.create({data:{order_id:1,claim_no:'A1',reported_at:'2026-11-24'}}),e=await S.createEstimate({claimId:c.id,source:'WORKSHOP',items:[line('Zderzak','CZESC',1,1000,{part_no:'5K0807221',unit_cost:1000}),line('Lakierowanie','LAKIERNICTWO',5,200)]})
 assert.equal(e.vat_rate,0,'domyślnie warsztat zwolniony z VAT');let d=await S.addPayment({claimId:c.id,data:{amount:'1 500,00',paid_at:'2026-12-01'}})
 let m=M.claimMoney(d);assert.deepEqual([m.claimed,m.paid,m.underpaid],[2000,1500,500]);assert.equal(d.payments[0].payee,'WORKSHOP')
 assert.equal(db.prepare('SELECT SUM(amount) s FROM payments WHERE order_id=1').get().s,1500);assert.deepEqual(touched,[1])
 await assert.rejects(S.setStatus({id:c.id,status:'ROZLICZONA'}),/powód/);await S.setStatus({id:c.id,status:'ROZLICZONA',note:'Ugoda'})
 // usunięcie w panelu płatności zlecenia usuwa też wpłatę szkody
 db.prepare('DELETE FROM payments').run();d=await S.get({id:c.id});assert.equal(d.payments.length,0)
 d=await S.addPayment({claimId:c.id,data:{amount:2100}});m=M.claimMoney(d);assert.equal(m.overpaid,100);await S.removePayment({id:d.payments[0].id});assert.equal(db.prepare('SELECT COUNT(*) n FROM payments').get().n,0)
 await assert.rejects(S.addPayment({claimId:c.id,data:{amount:0}}),/liczbę od/);await assert.rejects(S.addPayment({claimId:c.id,data:{amount:'abc'}}),/liczbę/)
})
test('wpłata przed powiązaniem zlecenia księguje się po powiązaniu, tylko raz',async()=>{
 const {S,db}=setup(),c=await S.create({data:{vehicle_id:1}});await S.addPayment({claimId:c.id,data:{amount:700}});assert.equal(db.prepare('SELECT COUNT(*) n FROM payments').get().n,0)
 await assert.rejects(S.update({id:c.id,data:{order_id:2}}),/innego pojazdu/);await S.update({id:c.id,data:{order_id:1}});assert.equal(db.prepare('SELECT SUM(amount) s FROM payments WHERE order_id=1').get().s,700)
 await S.update({id:c.id,data:{order_id:1}});assert.equal(db.prepare('SELECT COUNT(*) n FROM payments').get().n,1);await assert.rejects(S.update({id:c.id,data:{order_id:null}}),/zaksięgowane/)
})
test('kosztorysowa: wypłata poszkodowanemu nie trafia do finansów warsztatu',async()=>{const {S,db}=setup(),c=await S.create({data:{order_id:1,settlement_method:'KOSZTORYSOWA'}}),d=await S.addPayment({claimId:c.id,data:{amount:900}});assert.equal(d.payments[0].payee,'INJURED');assert.equal(db.prepare('SELECT COUNT(*) n FROM payments').get().n,0)})
test('wersje kosztorysu: starsza tylko do odczytu, kopia zachowuje pozycje, przeniesienie bez dubli',async()=>{
 const {S,db}=setup(),c=await S.create({data:{order_id:1}}),v1=await S.createEstimate({claimId:c.id,source:'WORKSHOP',items:[line('Zderzak','CZESC',1,1000),line('Montaż','BLACHARSTWO',2,200)]})
 let p=await S.pendingTransfer({claimId:c.id});assert.deepEqual(p.items.map(i=>[i.part,i.order_kind]),[[true,'USLUGA_ZEW'],[false,'ROBOCIZNA']])
 db.exec("INSERT INTO order_items(id,order_id,kind,name) VALUES(5,1,'ROBOCIZNA','Montaż')");await S.markTransferred({id:p.items[1].id,orderItemId:5});await assert.rejects(S.saveItem({estimateId:v1.id,id:p.items[1].id,data:line('X','BLACHARSTWO',1,1)}),/już w zleceniu/)
 const v2=await S.createEstimate({claimId:c.id,source:'WORKSHOP',copyFrom:v1.id});assert.equal(v2.revision,2);await assert.rejects(S.addItems({estimateId:v1.id,items:[line('Y','CZESC',1,1)]}),/starsza wersja/)
 p=await S.pendingTransfer({claimId:c.id});assert.deepEqual(p.items.map(i=>i.name),['Zderzak']);await assert.rejects(S.addItems({estimateId:v2.id,items:[line('Część','CZESC',1.5,10)]}),/pełnych sztukach/)
})
test('podpis zamraża dokument; późniejsze zmiany danych go nie zmieniają; manipulacja jest wykrywana',async()=>{
 const {S,db}=setup(),c=await S.create({data:{order_id:1,claim_no:'Z9'}});await S.saveDamage({claimId:c.id,data:{zone:'MASKA',damage_type:'WGNIECENIE',confirmed:true,note:'przód <b>'}});await S.createEstimate({claimId:c.id,source:'WORKSHOP',items:[line('Maska','CZESC',1,500)]})
 const draft=await S.draftDocument({claimId:c.id,type:'RAPORT'});assert.ok(draft.body.includes('Z9'));assert.ok(draft.missing.includes('ubezpieczyciel'))
 const doc=await S.saveDocument({claimId:c.id,data:draft}),strokes=[Array.from({length:12},(_,i)=>[i*10,20+i])]
 await assert.rejects(S.signDocument({id:doc.id,role:'Obcy',name:'A',strokes}),/nie przewiduje/);await assert.rejects(S.signDocument({id:doc.id,role:'Warsztat',name:'A',strokes:[[[1,1],[2,2]]]}),/zbyt krótki/)
 const signed=await S.signDocument({id:doc.id,role:'Warsztat',name:'Endi',strokes});assert.equal(signed.status,'SIGNED');await assert.rejects(S.saveDocument({claimId:c.id,id:doc.id,data:{...draft,body:'inne'}}),/nie można zmienić/);await assert.rejects(S.removeDocument({id:doc.id}),/zostaje/)
 const e=(await S.get({id:c.id})).estimates[0];await S.addItems({estimateId:e.id,items:[line('Dopisana później','CZESC',1,9999)]});const html=(await S.renderDocument({id:doc.id,imageFor:async()=>null})).html
 assert.ok(!html.includes('Dopisana później'));assert.ok(html.includes('przód &lt;b&gt;'));assert.ok(html.includes('<polyline'));await assert.rejects(S.remove({id:c.id}),/Zamknij/)
 db.prepare('UPDATE claim_documents SET body=? WHERE id=?').run('podmiana',doc.id);await assert.rejects(S.renderDocument({id:doc.id,imageFor:async()=>null}),/Suma kontrolna/)
})
test('dokument prawny ma adnotację do czasu weryfikacji',async()=>{const {S}=setup(),c=await S.create({data:{order_id:1}}),doc=await S.saveDocument({claimId:c.id,data:await S.draftDocument({claimId:c.id,type:'CESJA'})}),html=async()=>(await S.renderDocument({id:doc.id,imageFor:async()=>null})).html;assert.match(await html(),/wymaga weryfikacji prawnej/);await S.saveSettings({value:{reviewed:{CESJA:{by:'r.pr. Test',at:'2026-12-01'}}}});assert.doesNotMatch(await html(),/wymaga weryfikacji prawnej/)})
test('usunięcie szkody kasuje dzieci miękko i cofa się w całości przy błędzie',async()=>{
 const {S,db}=setup(),c=await S.create({data:{vehicle_id:1}});await S.saveDamage({claimId:c.id,data:{zone:'DACH'}});await assert.rejects(S.saveDamage({claimId:c.id,data:{zone:'NIEMA'}}),/Element/);await S.remove({id:c.id});assert.equal(db.prepare('SELECT COUNT(*) n FROM claim_damages WHERE deleted_at IS NULL').get().n,0);await assert.rejects(S.get({id:c.id}),/nie istnieje/)
 const store=createSqliteStore(db);await assert.rejects(store.commit([{entity:'insurers',data:{name:'Do wycofania'}},{entity:'insurers',data:{zle:1}}]),/Nieznane pole/);assert.equal(db.prepare("SELECT COUNT(*) n FROM insurers WHERE name='Do wycofania'").get().n,0);await assert.rejects(store.list('customers'),/Nieznany/)
})
test('Do uwagi i statystyki ubezpieczyciela liczą się z zapisów',async()=>{
 const {S}=setup(),pzu=(await S.insurers()).find(i=>i.name==='PZU'),reported=M.addDays(M.localDay(),-60),c=await S.create({data:{order_id:1,insurer_id:pzu.id,reported_at:reported,claim_no:'P1'}});assert.match((await S.attention())[0].text,/minął/)
 await S.createEstimate({claimId:c.id,source:'WORKSHOP',items:[line('Praca','MECHANIKA',10,200)]});await S.createEstimate({claimId:c.id,source:'INSURER',items:[line('Praca','MECHANIKA',10,120)]});await S.update({id:c.id,data:{accepted_amount:1476}});await S.addPayment({claimId:c.id,data:{amount:1476,paid_at:M.addDays(reported,20)}})
 const o=await S.overview();assert.deepEqual([o.stats[0].avgDays,o.stats[0].underpaidCount,o.stats[0].rateAvg],[20,1,120]);assert.equal(o.totals.receivable,524);assert.match(await S.exportCsv({type:'CLAIMS'}),/P1;Przyjęta;PZU/)
})
test('zysk bez kosztu zakupu nie trafia do sum, średniej marży ani kolumny Zysk w CSV',async()=>{
 const {S,db}=setup(),pzu=(await S.insurers()).find(i=>i.name==='PZU').id,close=id=>db.prepare("UPDATE insurance_claims SET status='ZAMKNIETA' WHERE id=?").run(id)
 // zlecenie: część 3000 zł bez kosztu
 const a=await S.create({data:{order_id:1,insurer_id:pzu,claim_no:'ZLEC'}});db.exec("UPDATE orders SET parts_sale=3000,parts_cost=0 WHERE id=1;INSERT INTO order_items(id,order_id,kind,name,qty,unit_price,unit_cost) VALUES(5,1,'CZESC','Zderzak',1,3000,0)");close(a.id)
 // kosztorys bez zlecenia: koszt kompletny
 const b=await S.create({data:{vehicle_id:1,insurer_id:pzu,claim_no:'KOSZT'}});await S.createEstimate({claimId:b.id,source:'WORKSHOP',items:[{...line('Lampa','CZESC',1,1000),unit_cost:600}]});close(b.id)
 const kompletny=(await S.overview()).rows.find(r=>r.claim_no==='KOSZT').money,csv=async no=>(await S.exportCsv({type:'CLAIMS'})).split(/\r?\n/).find(l=>l.includes(no)).split(';')
 let o=await S.overview();assert.equal(o.rows.find(r=>r.claim_no==='ZLEC').money.missingCost,1);assert.deepEqual([o.totals.profit,o.totals.profitSkipped,o.stats[0].margin,o.stats[0].marginSkipped],[kompletny.profit,1,kompletny.margin,1])
 let row=await csv('ZLEC');assert.equal(row[10],'');assert.match(row[12].replace(/[\u00a0\u202f]/g,' '),/1 poz\. bez kosztu zakupu\. Zysk najwyżej 3 ?000,00 zł/);row=await csv('KOSZT');assert.notEqual(row[10],'');assert.equal(row[12].replace(/"/g,'').trim(),'')
 db.exec('UPDATE order_items SET unit_cost=2000 WHERE id=5;UPDATE orders SET parts_cost=2000 WHERE id=1');o=await S.overview();assert.deepEqual([o.totals.profitSkipped,o.stats[0].marginSkipped],[0,0]);assert.equal((await csv('ZLEC'))[12].replace(/"/g,'').trim(),'')
})
test('synchronizacja zamienia klucze lokalne na chmurowe i z powrotem',async()=>{
 const {S,db}=setup(),c=await S.create({data:{order_id:1}});await S.addPayment({claimId:c.id,data:{amount:10}});db.exec("UPDATE payments SET cloud_id='p1'");const row=db.prepare('SELECT * FROM claim_payments').get(),payload=claimsSync.claimPayload(db,'claim_payments',row)
 assert.equal(payload.payment_cloud_id,'p1');assert.ok(!('claim_id' in payload)&&!('id' in payload));assert.equal(claimsSync.claimColumns(db,'claim_payments',payload).claim_id,c.id);assert.equal(claimsSync.claimColumns(db,'claim_payments',{...payload,claim_cloud_id:'brak'}),null)
 for(const table of CLAIM_TABLES){const cols=db.prepare(`PRAGMA table_info(${table})`).all().map(x=>x.name);for(const [local] of claimsSync.LINKS[table])assert.ok(cols.includes(local),`${table}.${local}`);assert.ok(cols.filter(x=>x.endsWith('_id')&&!['cloud_id','catalog_work_id','catalog_variant_id'].includes(x)).every(x=>claimsSync.LINKS[table].some(([l])=>l===x)),table)}
})


test('regresja: nie można usunąć zdjęcia należącego do podpisanego raportu',async()=>{
 const {S}=setup(),c=await S.create({data:{order_id:1,claim_no:'PHOTO-TEST'}})
 const f=await S.registerFile({claimId:c.id,file:{cloud_id:'photo-test-1',stage:'PRZED',name:'test.jpg',mime:'image/jpeg',file_path:'synthetic.jpg',size_bytes:10,sha256:'a'.repeat(64)}})
 const d=await S.saveDocument({claimId:c.id,data:await S.draftDocument({claimId:c.id,type:'RAPORT'})})
 await S.signDocument({id:d.id,role:'Warsztat',name:'Test',strokes:[Array.from({length:12},(_,i)=>[i*10,20+i])]})
 const before=(await S.renderDocument({id:d.id,imageFor:async(id)=>id?'data:image/jpeg;base64,AAAA':null})).html
 assert.match(before,/data:image\/jpeg;base64,AAAA/)
 await assert.rejects(S.removeFile({id:f.id}),/podpisanego dokumentu/)
 const after=(await S.renderDocument({id:d.id,imageFor:async(id)=>id?'data:image/jpeg;base64,AAAA':null})).html
 assert.match(after,/data:image\/jpeg;base64,AAAA/,'podpisany raport nie może utracić zdjęcia z momentu podpisania')
 const later=await S.registerFile({claimId:c.id,file:{cloud_id:'photo-test-2',stage:'PO',name:'later.jpg',mime:'image/jpeg',file_path:'later.jpg',size_bytes:10,sha256:'b'.repeat(64)}})
 await S.removeFile({id:later.id});assert.equal((await S.get({id:c.id})).files.length,1)
})

test('typ nadwozia: zapis w szkodzie, kontrola wartości, uzupełnienie starszej bazy',async()=>{
 const {S,db}=setup(),c=await S.create({data:{order_id:1,claim_no:'BODY-1'}});await S.update({id:c.id,data:{body_type:'KOMBI'}});assert.equal(db.prepare('SELECT body_type FROM insurance_claims WHERE id=?').get(c.id).body_type,'KOMBI')
 await assert.rejects(S.update({id:c.id,data:{body_type:'RAKIETA'}}),/nadwozia/)
 db.exec('ALTER TABLE insurance_claims DROP COLUMN body_type');require('../electron/claims-schema.cjs').migrateSchemaV19(db);assert.equal(db.prepare('SELECT claim_no,body_type FROM insurance_claims WHERE id=?').get(c.id).claim_no,'BODY-1')
})


test('równoczesne podpisy dwóch ról zachowują oba podpisy, a ponowienie jest idempotentne',async()=>{
 const {S,db}=setup(),c=await S.create({data:{order_id:1}}),doc=await S.saveDocument({claimId:c.id,data:await S.draftDocument({claimId:c.id,type:'CESJA'})})
 const strokes=[Array.from({length:12},(_,i)=>[i*10,20+i])]
 const first={id:doc.id,role:'Cedent',name:'A',strokes},second={id:doc.id,role:'Cesjonariusz',name:'B',strokes}
 await Promise.all([S.signDocument(first),S.signDocument(second)])
 const signed=(await S.get({id:c.id})).documents.find(d=>d.id===doc.id)
 assert.equal(signed.status,'SIGNED');assert.deepEqual(signed.signatures.map(s=>s.role),['Cedent','Cesjonariusz'])
 const retried=await S.signDocument(first);assert.deepEqual(retried.signatures,signed.signatures)
 await assert.rejects(S.signDocument({...first,name:'Inny'}),/już złożony/)
 db.prepare("UPDATE claim_documents SET signatures_json='[]' WHERE id=?").run(doc.id)
 await assert.rejects(S.removeDocument({id:doc.id}),/zostaje/)
 await assert.rejects(S.saveDocument({claimId:c.id,id:doc.id,data:{type:'CESJA',title:'A',body:'B'}}),/nie można zmienić/)
})

test('PC: konflikt pobrania podpisów nie zastępuje ważnego podpisu brakującą wersją',async()=>{
 const {S,db}=setup(),c=await S.create({data:{order_id:1}}),doc=await S.saveDocument({claimId:c.id,data:await S.draftDocument({claimId:c.id,type:'CESJA'})})
 const signed=await S.signDocument({id:doc.id,role:'Cedent',name:'A',strokes:[Array.from({length:12},(_,i)=>[i*10,20+i])]})
 const row=db.prepare('SELECT * FROM claim_documents WHERE id=?').get(doc.id),payload=claimsSync.claimPayload(db,'claim_documents',row)
 const {applyPayload}=require('../electron/cloud-sync.cjs')._testing
 assert.equal(claimsSync.preservesSignatures(row,{...row,signatures_json:'[]'}),false)
 applyPayload(db,'claim_documents',row.cloud_id,{...payload,signatures_json:'[]',status:'DRAFT'},'2030-01-01T00:00:00.000Z')
 assert.equal(db.prepare('SELECT signatures_json FROM claim_documents WHERE id=?').get(doc.id).signatures_json,row.signatures_json)
 const queued=()=>db.prepare("SELECT operation,last_error FROM sync_queue WHERE entity_type='claim_documents' AND row_id=?").get(doc.id);assert.equal(queued().operation,'UPSERT');assert.equal(queued().last_error,null,'brakujący podpis wraca do chmury bez blokady')
 applyPayload(db,'claim_documents',row.cloud_id,{...payload,signatures_json:JSON.stringify([{...signed.signatures[0],name:'Ktoś inny'}])},'2031-01-01T00:00:00.000Z')
 assert.equal(db.prepare('SELECT signatures_json FROM claim_documents WHERE id=?').get(doc.id).signatures_json,row.signatures_json);assert.match(queued().last_error,/Konflikt podpisów/)
 assert.equal(claimsSync.preservesSignatures(row,{...row,signatures_json:JSON.stringify([...signed.signatures,{role:'Cesjonariusz',name:'B'}]),status:'SIGNED'}),true)
})

test('PC: stable cloud_id lustrzanej wpłaty po powiązaniu i równoczesnym ponowieniu',async()=>{
 const {S,db}=setup(),c=await S.create({data:{vehicle_id:1}})
 await S.addPayment({claimId:c.id,data:{amount:700}})
 const p=db.prepare('SELECT * FROM claim_payments').get()
 await Promise.all([S.update({id:c.id,data:{order_id:1}}),S.update({id:c.id,data:{order_id:1}})])
 const payments=db.prepare('SELECT * FROM payments').all()
 assert.equal(payments.length,1);assert.equal(payments[0].amount,700);assert.equal(payments[0].cloud_id,'claim-payment-'+p.cloud_id)
 await S.removePayment({id:p.id});assert.equal(db.prepare('SELECT COUNT(*) n FROM payments').get().n,0)
})

test('podpisany raport nie drukuje podmienionego pliku ani obrazu bez potwierdzonej sumy',async()=>{
 const {S,db}=setup(),c=await S.create({data:{order_id:1}}),hash='a'.repeat(64)
 const f=await S.registerFile({claimId:c.id,file:{cloud_id:'hash-test',stage:'PRZED',name:'test.jpg',mime:'image/jpeg',file_path:'synthetic.jpg',size_bytes:10,sha256:hash}})
 const d=await S.saveDocument({claimId:c.id,data:await S.draftDocument({claimId:c.id,type:'RAPORT'})})
 await S.signDocument({id:d.id,role:'Warsztat',name:'Test',strokes:[Array.from({length:12},(_,i)=>[i*10,20+i])]})
 await assert.rejects(S.renderDocument({id:d.id,imageFor:async()=>null}),/Brakuje zdjęcia/)
 await assert.rejects(S.renderDocument({id:d.id,imageFor:async(_id,expected)=>{assert.equal(expected,hash);throw Error('wrong digest')}}),/sumy kontrolnej zdjęcia/)
 db.prepare('UPDATE claim_files SET sha256=? WHERE id=?').run('b'.repeat(64),f.id)
 await assert.rejects(S.renderDocument({id:d.id,imageFor:async()=>{throw Error('not called')}}),/nie zgadza się z migawką/)
})

test('wpłata z innego urządzenia: ostrzeżenie, doksięgowanie jednym zapisem i bez drugiej kwoty',async()=>{
 const {S,db}=setup(),c=await S.create({data:{order_id:1}}),foreign=cloud=>db.prepare("INSERT INTO claim_payments(claim_id,amount,paid_at,payer,payee,created_at,cloud_id) VALUES (?,700,'2026-12-01','INSURER','WORKSHOP','2026-12-01',?)").run(c.id,cloud),sum=()=>db.prepare('SELECT COALESCE(SUM(amount),0) n FROM payments').get().n,warned=async()=>(await S.findings({id:c.id})).some(f=>f.id==='unposted-payment')
 foreign('p1');assert.equal(await warned(),true);assert.ok((await S.attention()).some(a=>/nie jest zaksięgowana/.test(a.text)))
 await Promise.all([S.update({id:c.id,data:{order_id:1}}),S.update({id:c.id,data:{order_id:1}})]);assert.equal(sum(),700);assert.equal(await warned(),false);assert.ok(!(await S.attention()).some(a=>/nie jest zaksięgowana/.test(a.text)))
 // Finanse zapisało już drugie urządzenie, brakuje tylko powiązania.
 foreign('p2');db.prepare("INSERT INTO payments(order_id,amount,method,cloud_id) VALUES (1,700,'PRZELEW','claim-payment-p2')").run();await S.update({id:c.id,data:{order_id:1}});assert.equal(sum(),1400);assert.equal(db.prepare('SELECT count(*) n FROM claim_payments WHERE payment_id IS NULL').get().n,0)
 // Wpłata dla poszkodowanego nie należy do finansów warsztatu.
 db.prepare("INSERT INTO claim_payments(claim_id,amount,paid_at,payer,payee,created_at) VALUES (?,50,'2026-12-01','INSURER','INJURED','2026-12-01')").run(c.id);assert.equal(await warned(),false);await S.update({id:c.id,data:{order_id:1}});assert.equal(sum(),1400)
})

test('zastąpiona wersja dokumentu: kolumna dochodzi do istniejącej bazy, a dalszy podpis jest zablokowany',async()=>{
 const {db,S}=setup();db.exec('ALTER TABLE claim_documents DROP COLUMN superseded_at');migrateSchemaV19(db);assert.ok(db.prepare('PRAGMA table_info(claim_documents)').all().some(c=>c.name==='superseded_at'))
 const c=await S.create({data:{order_id:1}}),doc=await S.saveDocument({claimId:c.id,data:await S.draftDocument({claimId:c.id,type:'CESJA'})}),strokes=[Array.from({length:12},(_,i)=>[10*i,20+i])]
 await S.signDocument({id:doc.id,role:'Cedent',name:'Jan',strokes});db.prepare('UPDATE claim_documents SET superseded_at=? WHERE id=?').run('2026-12-24T10:00:00Z',doc.id)
 await assert.rejects(S.signDocument({id:doc.id,role:'Cesjonariusz',name:'Anna',strokes}),/zastąpiono/)
})
