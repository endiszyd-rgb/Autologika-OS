// GPT-104-2c: podgląd i zapis przyjęcia prawdziwymi funkcjami programu, na pełnym schemacie z getDb() i danych syntetycznych.
// SQLite z node:sqlite zastępuje better-sqlite3; npm run test:bridge:native puszcza to samo na natywnym module w Electronie.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs')
const {generateKeyPairSync,sign,randomUUID}=require('node:crypto')
const {profile,violations}=require('./bridge-fixture.cjs')
const {getDb}=require('../electron/db.cjs'),{createIntake}=require('../electron/bridge/intake.cjs'),{createLedger}=require('../shared/jarvis-bridge/operation-ledger.cjs')
const {createCustomer,createVehicle,updateCustomer}=require('../electron/record-editing.cjs'),{createAppointment,createResource}=require('../electron/appointments.cjs')

const ctx={workshop_id:'w',provider_id:'p',generation:'g',principal_id:'j',owner_id:'o'}
const {publicKey,privateKey}=generateKeyPairSync('ed25519')
const keys=new Map([['k',{publicKey:publicKey.export({format:'jwk'}).x,ownerId:'o',workshopId:'w',providerId:'p',principalId:'j'}]])
const TABLES=['customers','vehicles','orders','order_notes','order_events','appointments','appointment_resources','work_resources','sync_queue','bridge_consumed_proofs']
let db,time,policy,cloud,errors,intake,n=0

test.before(()=>{db=getDb();db.exec('PRAGMA foreign_keys=ON')})
test.after(()=>{assert.equal(db.pragma('integrity_check',{simple:true}),'ok');assert.deepEqual(db.pragma('foreign_key_check'),[]);db.close();fs.rmSync(profile,{recursive:true,force:true})})
test.beforeEach(()=>{
 time=Date.parse('2027-01-04T09:00:00Z')/1000;policy={revision:'policy_1',diagnosis_limit:350,labor_rate:200,diagnosis_fee:0};cloud=true;errors=[]
 intake=build(db)
})
const build=connection=>createIntake({db:connection,ledger:createLedger(connection,{clock:()=>time}),getPolicy:()=>policy,getKeys:()=>keys,isCloudConfigured:()=>cloud,now:()=>time,onError:item=>errors.push(item)})
const row=(table,id)=>db.prepare(`SELECT * FROM ${table} WHERE id=?`).get(id)
const counts=()=>Object.fromEntries(TABLES.map(name=>[name,db.prepare(`SELECT COUNT(*) c FROM ${name}`).get().c]))
const refusal=(code,action)=>{let caught;assert.throws(action,error=>{caught=error;assert.equal(error.code,code,error.stack);return true});return caught}
// Każda próba dostaje własne stanowisko, klienta i auto, więc testy nie zależą od siebie.
function scene(){
 n++
 const bay=row('work_resources',createResource(db,{resource_type:'BAY',name:'Stanowisko próbne '+n}).id),lift=row('work_resources',createResource(db,{resource_type:'LIFT',name:'Podnośnik próbny '+n}).id)
 const customer=row('customers',createCustomer(db,{name:'Klient Próbny '+n,phone:String(700000000+n)}).id)
 const vehicle=row('vehicles',createVehicle(db,{customer_id:Number(customer.id),make:'Demo',model:'Jeden',plate:'WA '+(10000+n),mileage:120000}).id)
 const known=(kind,item)=>({mode:'existing',ref:`${kind}_${item.cloud_id}`,version:Number(item.version)})
 const plan={customer:known('customer',customer),vehicle:known('vehicle',vehicle),order:{title:'Diagnostyka',complaint:'Brak mocy pod górę',priority:'NORMALNY'},
  diagnostic_slot:{start_at:'2027-01-05T08:00:00+01:00',end_at:'2027-01-05T09:00:00+01:00',bay_ref:'bay_'+bay.cloud_id}}
 return {bay,lift,customer,vehicle,plan,fresh:{customer:{mode:'new',name:'Nowa Osoba '+n,phone:String(800000000+n),email:`Osoba${n}@Example.pl`},vehicle:{mode:'new',make:'Demo',model:'Dwa',plate:`kr ${20000+n}`}}}
}
function proof(preview,change={}){
 const claims={...ctx,v:1,aud:'autologika-bridge-v1',kid:'k',operation_id:preview.operation_id,plan_sha256:preview.plan_sha256,session_id:'s',turn_id:'t',proof_id:randomUUID(),channel:'panel',iat:time,exp:time+30,...change}
 const bytes=Buffer.from(JSON.stringify(Object.fromEntries(Object.keys(claims).sort().map(key=>[key,claims[key]]))))
 return bytes.toString('base64url')+'.'+sign(null,bytes,privateKey).toString('base64url')
}
const body=preview=>({operation_id:preview.operation_id,plan_sha256:preview.plan_sha256})
const check=(schema,value)=>{assert.deepEqual(violations({$ref:'#/components/schemas/'+schema},value),[]);return value}
const preview=plan=>check('Preview',intake.preview(ctx,plan))
const commit=(shown,token=proof(shown))=>check('Receipt',intake.commit(ctx,body(shown),token))

test('podgląd niczego nie zapisuje poza własnym rejestrem',()=>{
 const {plan,fresh}=scene(),before=counts()
 preview(plan);preview({...plan,...fresh})
 assert.deepEqual(counts(),before)
})
test('zapisany klient i auto: zlecenie, termin i kolejka wysyłki powstają razem',()=>{
 const {plan,vehicle,customer,bay,lift}=scene(),before=counts()
 plan.order.mileage=130000;plan.order.intake_notes='Klient czeka';plan.diagnostic_slot.resource_refs=['lift_'+lift.cloud_id]
 const shown=preview(plan),saved=commit(shown),after=counts()
 assert.equal(shown.summary,`Klient: ${customer.name}. Auto: Demo Jeden, ${vehicle.plate}. Usterka: Brak mocy pod górę. Termin: 05.01.2027 08:00 do 09:00, ${bay.name}.`)
 for(const [name,extra] of Object.entries({customers:0,vehicles:0,orders:1,order_notes:1,order_events:1,appointments:1,appointment_resources:2,work_resources:0,bridge_consumed_proofs:1}))assert.equal(after[name]-before[name],extra,name)
 assert.ok(after.sync_queue>before.sync_queue)
 const order=row('orders',saved.order.order_number)
 assert.deepEqual([order.vehicle_id,order.diagnosis_limit,order.labor_rate,order.diagnosis_fee,order.status],[vehicle.id,350,200,0,'PRZYJETE'])
 assert.equal(db.prepare('SELECT intake_notes FROM order_notes WHERE order_id=?').get(order.id).intake_notes,'Klient czeka')
 assert.equal(row('vehicles',vehicle.id).mileage,130000)
 assert.equal(saved.replayed,false);assert.equal(saved.cloud_sync,'PENDING');assert.equal(saved.appointment.start_at,'2027-01-05T08:00:00+01:00')
 assert.deepEqual(saved.order.ref,'order_'+order.cloud_id)
})
test('nowy klient z nowym autem oraz nowe auto zapisanego klienta',()=>{
 const one=scene();cloud=false
 const shown=preview({...one.plan,...one.fresh}),saved=commit(shown)
 assert.equal(shown.plan.customer.email,one.fresh.customer.email.toLowerCase());assert.equal(shown.plan.vehicle.plate,one.fresh.vehicle.plate.toUpperCase())
 assert.equal(saved.customer.name,one.fresh.customer.name);assert.equal(saved.cloud_sync,'NOT_CONFIGURED')
 const two=scene(),other=commit(preview({...two.plan,vehicle:two.fresh.vehicle}))
 assert.equal(other.customer.ref,'customer_'+two.customer.cloud_id)
 assert.equal(row('vehicles',row('orders',other.order.order_number).vehicle_id).customer_id,two.customer.id)
})
test('powtórka oddaje to samo potwierdzenie, także bez dowodu i po terminie; stan operacji zgodny z kontraktem',()=>{
 const shown=preview(scene().plan)
 assert.deepEqual(check('Operation',intake.status(ctx,shown.operation_id)).preview,shown)
 const saved=commit(shown),before=counts();time+=4000
 assert.deepEqual(commit(shown,''),{...saved,replayed:true});assert.deepEqual(counts(),before)
 assert.deepEqual(check('Operation',intake.status(ctx,shown.operation_id)).receipt,{...saved,replayed:true})
 refusal('OPERATION_UNKNOWN',()=>intake.status({...ctx,principal_id:'inny'},shown.operation_id))
 refusal('OPERATION_UNKNOWN',()=>intake.status(ctx,randomUUID()))
})
test('bez ważnego dowodu nic się nie zapisuje',()=>{
 const {plan}=scene(),shown=preview(plan),other=preview(scene().plan),before=counts()
 refusal('CONFIRMATION_REQUIRED',()=>commit(shown,null))
 refusal('CONFIRMATION_INVALID',()=>commit(shown,proof(other)))
 refusal('CONFIRMATION_INVALID',()=>commit(shown,proof(shown,{channel:'voice'})))
 refusal('IDEMPOTENCY_CONFLICT',()=>intake.commit(ctx,{...body(shown),plan_sha256:'0'.repeat(64)},proof(shown)))
 assert.deepEqual(counts(),before)
 const id=randomUUID();commit(shown,proof(shown,{proof_id:id}))
 refusal('CONFIRMATION_INVALID',()=>commit(other,proof(other,{proof_id:id})))
})
test('wygasły podgląd kończy się bez zapisu',()=>{
 const shown=preview(scene().plan),before=counts();time+=300
 refusal('STALE_PREVIEW',()=>commit(shown));assert.deepEqual(counts(),before)
 check('Operation',intake.status(ctx,shown.operation_id))
})
test('sprzeczna tożsamość, otwarte zlecenie i zajęty termin zatrzymują podgląd',()=>{
 const a=scene(),b=scene(),before=counts()
 const clients=refusal('AMBIGUOUS_MATCH',()=>preview({...a.plan,...a.fresh,customer:{mode:'new',name:'Ktoś',phone:'+48 '+a.customer.phone}})).details.customer_candidates
 assert.deepEqual(clients.map(item=>check('CustomerCandidate',item).ref),['customer_'+a.customer.cloud_id])
 const cars=refusal('IDENTITY_CONFLICT',()=>preview({...a.plan,vehicle:{mode:'new',make:'Demo',plate:a.vehicle.plate.replace(' ','-')}})).details.vehicle_candidates
 assert.deepEqual(cars.map(item=>check('VehicleCandidate',item).ref),['vehicle_'+a.vehicle.cloud_id])
 refusal('IDENTITY_CONFLICT',()=>preview({...a.plan,customer:b.plan.customer}))
 refusal('IDENTITY_CONFLICT',()=>preview({...a.plan,customer:a.fresh.customer}))
 refusal('STALE_PREVIEW',()=>preview({...a.plan,vehicle:{...a.plan.vehicle,version:a.plan.vehicle.version+1}}))
 assert.deepEqual(counts(),before)
 const saved=commit(preview(a.plan))
 const open=refusal('ACTIVE_ORDER_EXISTS',()=>preview({...a.plan,order:{...a.plan.order,title:'Inne'},diagnostic_slot:{...b.plan.diagnostic_slot}})).details.existing_order
 assert.equal(open.order_number,saved.order.order_number)
 refusal('SLOT_CONFLICT',()=>preview({...b.plan,diagnostic_slot:a.plan.diagnostic_slot}))
})
test('to samo przyjęcie w ciągu 10 minut wskazuje istniejące zlecenie, także przy dwóch równoległych podglądach',()=>{
 const {plan,fresh}=scene(),whole={...plan,...fresh},first=preview(whole),second=preview(whole),saved=commit(first),before=counts()
 for(const again of [()=>preview(whole),()=>commit(second)])assert.deepEqual(refusal('DUPLICATE_RECENT',again).details.existing_order,{ref:saved.order.ref,order_number:saved.order.order_number,label:'Diagnostyka'})
 time+=600;refusal('AMBIGUOUS_MATCH',()=>preview(whole));assert.deepEqual(counts(),before)
})
test('zmiana danych, zasad lub terminu między podglądem a zapisem wycofuje wszystko',()=>{
 const a=scene(),shown=preview(a.plan);updateCustomer(db,a.customer.id,{...a.customer,name:'Zmieniony'})
 let before=counts();refusal('STALE_PREVIEW',()=>commit(shown));assert.deepEqual(counts(),before)
 const b=scene(),next=preview(b.plan);policy={...policy,revision:'policy_2'}
 before=counts();refusal('STALE_PREVIEW',()=>commit(next));assert.deepEqual(counts(),before)
 policy={...policy,revision:'policy_1'}
 createAppointment(db,{title:'Szybszy',bay:b.bay.name,start_at:'2027-01-05T08:30:00+01:00',end_at:'2027-01-05T09:30:00+01:00'})
 before=counts();refusal('SLOT_CONFLICT',()=>commit(next));assert.deepEqual(counts(),before)
 assert.equal(intake.status(ctx,next.operation_id).state,'PREVIEWED')
})
test('brak zasad przyjęcia blokuje podgląd, bo kwot nie wolno zgadywać',()=>{
 const {plan}=scene()
 for(const bad of [null,{revision:'x'},{...policy,labor_rate:NaN},{...policy,revision:''}]){policy=bad;refusal('UNAVAILABLE',()=>preview(plan))}
})
test('niższy przebieg jest odczytany właścicielowi i nie obniża kartoteki',()=>{
 const {plan,vehicle}=scene();plan.order.mileage=90000
 const shown=preview(plan),saved=commit(shown)
 assert.match(shown.display.mileage_warning,/90000 km jest niższy niż zapisany 120000 km/)
 assert.equal(row('vehicles',vehicle.id).mileage,120000)
 assert.match(db.prepare('SELECT intake_notes FROM order_notes WHERE order_id=?').get(saved.order.order_number).intake_notes,/90000 km/)
})
test('awaria w dowolnym zapisie wycofuje całość, a ten sam dowód działa przy ponowieniu',()=>{
 const start=scene(),whole={...start.plan,...start.fresh};let writes=0,failAt=0
 const flaky={exec:sql=>db.exec(sql),transaction:fn=>db.transaction(fn),prepare(sql){const statement=db.prepare(sql);return /^\s*(INSERT|UPDATE|DELETE)/i.test(sql)?{run:(...args)=>{const result=statement.run(...args);if(++writes===failAt)throw new Error('Klient Tajny 600100200');return result}}:statement}}
 intake=build(flaky)
 const shown=preview(whole),token=proof(shown),before=counts()
 let step=0
 for(;;){
  writes=0;failAt=++step
  let failed=null;try{commit(shown,token)}catch(error){failed=error}
  if(!failed)break
  assert.equal(failed.code,'INTERNAL_ERROR');assert.doesNotMatch(failed.message+JSON.stringify(errors),/Tajny|600100200/)
  assert.deepEqual(counts(),before,'krok '+step);assert.equal(intake.status(ctx,shown.operation_id).state,'PREVIEWED')
 }
 assert.ok(step>8,'sprawdzono kroków: '+(step-1));assert.equal(counts().orders,before.orders+1)
})
test('nieprawidłowe dane są odrzucane przed odczytem bazy',()=>{
 const {plan,fresh}=scene(),bad=(change)=>refusal('INVALID_INPUT',()=>preview({...plan,...change}))
 for(const change of [{extra:1},{customer:null},{customer:{...plan.customer,name:'x'}},{customer:{mode:'new',name:' '}},{customer:{mode:'new',name:'A',phone:'brak'}},{customer:{mode:'new',name:'A',email:'x'}},
  {vehicle:{mode:'new',make:'Demo'}},{vehicle:{...fresh.vehicle,vin:'KRÓTKI'}},{vehicle:{...fresh.vehicle,plate:' - '}},
  ...[{labor_rate:1},{priority:'X'},{mileage:-1},{mileage:1.5},{title:'x'.repeat(181)},{complaint:'\u0000'},{complaint:'\ud800'}].map(item=>({order:{...plan.order,...item}})),
  ...[{start_at:'2027-01-05T08:00:00+02:00'},{start_at:'2027-01-05T08:00:30+01:00'},{end_at:'2027-01-05T08:00:00+01:00'},{bay_ref:'bay_nieistniejace'},{resource_refs:'x'},{start_at:'2027-01-03T08:00:00+01:00',end_at:'2027-01-03T09:00:00+01:00'}].map(item=>({diagnostic_slot:{...plan.diagnostic_slot,...item}}))])bad(change)
 refusal('INVALID_INPUT',()=>intake.commit(ctx,{operation_id:'x',plan_sha256:'0'.repeat(64)},'x'))
 refusal('INVALID_INPUT',()=>intake.commit(ctx,{...body(preview(plan)),plan},'x'))
})
