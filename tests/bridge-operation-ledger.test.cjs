'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {mkdtempSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {generateKeyPairSync,sign,randomUUID}=require('node:crypto');
const {createLedger}=require('../shared/jarvis-bridge/operation-ledger.cjs');
const ctx={workshop_id:'w',provider_id:'p',generation:'g',principal_id:'j',owner_id:'o'};
const {publicKey,privateKey}=generateKeyPairSync('ed25519');
const keys=new Map([['k',{publicKey:publicKey.export({format:'jwk'}).x,ownerId:'o',workshopId:'w',providerId:'p',principalId:'j'}]]);
const example={
 plan:{customer:{mode:'existing',ref:'customer_demo_1',version:2},vehicle:{mode:'existing',ref:'vehicle_demo_1',version:3},order:{title:'Diagnostyka',complaint:'Syntetyczny brak mocy',priority:'NORMALNY'},diagnostic_slot:{start_at:'2027-01-05T08:00:00+01:00',end_at:'2027-01-05T09:00:00+01:00',bay_ref:'bay_demo_1'}},
 display:{customer:'Klient testowy',vehicle:'Demo',plate:'TEST1',complaint:'Syntetyczny brak mocy',start_at:'2027-01-05T08:00:00+01:00',end_at:'2027-01-05T09:00:00+01:00',bay:'Stanowisko testowe'}
};
const expectedHash='0bbcb3c8d9a3ad5b38cf0e7252f1c275f5705adf615acaa0758cf0335bf27938';
function proof(preview,proofId=randomUUID()){
 const c={...ctx,v:1,aud:'autologika-bridge-v1',kid:'k',operation_id:preview.operation_id,plan_sha256:preview.plan_sha256,session_id:'s',turn_id:'t',proof_id:proofId,channel:'panel',iat:1000,exp:1030};
 const bytes=Buffer.from(JSON.stringify(Object.fromEntries(Object.keys(c).sort().map(k=>[k,c[k]]))));
 return bytes.toString('base64url')+'.'+sign(null,bytes,privateKey).toString('base64url');
}
const makePreview=ledger=>ledger.preview(ctx,structuredClone(example),1040);
const commit=(ledger,p,token,apply)=>ledger.commit(ctx,p.operation_id,p.plan_sha256,token,{keys,apply});
const count=(db,table)=>db.prepare('SELECT count(*) n FROM '+table).get().n;
const createBusiness=db=>db.exec('CREATE TABLE synthetic_orders (id INTEGER PRIMARY KEY, complaint TEXT NOT NULL)');
function applyOrder(db,plan){
 const id=Number(db.prepare('INSERT INTO synthetic_orders(complaint) VALUES (?)').run(plan.order.complaint).lastInsertRowid);
 return {synthetic_id:id,complaint:db.prepare('SELECT complaint FROM synthetic_orders WHERE id=?').get(id).complaint};
}
function memory(fn){
 const db=new DatabaseSync(':memory:');
 try { createBusiness(db); return fn(db,createLedger(db,{clock:()=>1000})); }
 finally {db.close();}
}
test('canonical contract hash matches published #114 OpenAPI; persists normalized plan',()=>memory((db,ledger)=>{
 const input=structuredClone(example);
 const p=ledger.preview(ctx,input,1040);
 assert.equal(p.plan_sha256,expectedHash);
 assert.deepEqual(p.plan,example.plan);
 input.plan.order.complaint='mutated outside preview';
 p.plan.order.complaint='mutated response';
 assert.equal(count(db,'synthetic_orders'),0);
 assert.equal(count(db,'bridge_consumed_proofs'),0);
 const result=commit(ledger,p,proof(p),({plan,display})=>{
   assert.deepEqual(plan,example.plan);
   assert.deepEqual(display,example.display);
   return applyOrder(db,plan);
 });
 assert.equal(result.replayed,false);
 assert.equal(result.receipt.complaint,example.plan.order.complaint);
 assert.equal(db.prepare('SELECT plan_json FROM bridge_operations').get().plan_json,null);
}));
test('persistent plan, receipt, binding, replay and expiry across reopen',()=>{
 const dir=mkdtempSync(join(tmpdir(),'bridge-ledger-'));
 let db;
 try {
 const file=join(dir,'synthetic.sqlite');
 db=new DatabaseSync(file); createBusiness(db);
 let time=1000;
 let ledger=createLedger(db,{clock:()=>time});
 const a=makePreview(ledger), b=makePreview(ledger), proofId=randomUUID();
 const token=proof(a,proofId);
 db.close(); db=new DatabaseSync(file); ledger=createLedger(db,{clock:()=>time});
 assert.throws(()=>ledger.commit(ctx,a.operation_id,'b'.repeat(64),token,{keys,apply:()=>assert.fail('wrong digest')}),/PLAN_MISMATCH/);
 const first=commit(ledger,a,token,({plan})=>applyOrder(db,plan));
 assert.equal(first.state,'COMMITTED'); assert.equal(first.replayed,false);
 assert.throws(()=>commit(ledger,b,proof(b,proofId),()=>assert.fail('reused proof')),/PROOF_REUSED/);
 for(const field of ['workshop_id','provider_id','principal_id','generation','owner_id']) {
   assert.throws(()=>ledger.status({...ctx,[field]:'other'},a.operation_id),/NOT_FOUND/);
 }
 db.close(); db=new DatabaseSync(file); ledger=createLedger(db,{clock:()=>time});
 assert.deepEqual(commit(ledger,a,null,()=>assert.fail('replay ran apply')).receipt,first.receipt);
 assert.equal(commit(ledger,a,null).replayed,true);
 assert.equal(count(db,'synthetic_orders'),1);
 time=1040;
 assert.equal(ledger.status(ctx,b.operation_id).state,'EXPIRED');
 assert.equal(ledger.status(ctx,a.operation_id).state,'COMMITTED');
 assert.equal(db.prepare('SELECT plan_json FROM bridge_operations WHERE operation_id=?').get(b.operation_id).plan_json,null);
 time=1000;
 assert.equal(commit(ledger,b,proof(b),()=>assert.fail('expired ran apply')).state,'EXPIRED');
 } finally {if(db)db.close();rmSync(dir,{recursive:true,force:true});}
});
test('canonical ordering and Unicode, display change alters hash',()=>memory((db,ledger)=>{
 const a=makePreview(ledger);
 const reordered={display:{...example.display},plan:{...example.plan}};
 assert.equal(ledger.preview(ctx,reordered,1040).plan_sha256,a.plan_sha256);
 const changed=structuredClone(example); changed.display.complaint='Inna treść';
 assert.notEqual(ledger.preview(ctx,changed,1040).plan_sha256,a.plan_sha256);
}));
test('reject malformed plan, caller hash, non-NFC, floats, getter, long expiry',()=>memory((db,ledger)=>{
 const bad=[expectedHash,{plan:{},display:{},hash:'x'},{plan:{n:1.2},display:{}},{plan:{n:undefined},display:{}},
 {plan:{s:'e\u0301'},display:{}},{plan:{s:'\ud800'},display:{}},{plan:{n:-0},display:{}},
 {plan:{get evil(){assert.fail('getter invoked');}},display:{}},{plan:{array:[,1]},display:{}}];
 for(const input of bad) assert.throws(()=>ledger.preview(ctx,input,1040),/INVALID_PLAN/);
 assert.throws(()=>ledger.preview(ctx,example,1301),/INVALID_EXPIRY/);
 assert.equal(count(db,'bridge_operations'),0);
}));
test('tampered persisted plan fails before apply or consuming proof',()=>memory((db,ledger)=>{
 const p=makePreview(ledger);
 db.prepare('UPDATE bridge_operations SET plan_json=? WHERE operation_id=?').run('{}',p.operation_id);
 assert.throws(()=>commit(ledger,p,proof(p),()=>assert.fail('tampered plan ran')),/INVALID_STORED_PLAN/);
 assert.equal(count(db,'bridge_consumed_proofs'),0);
 assert.equal(count(db,'synthetic_orders'),0);
}));
test('rollback after business write; same proof can be used after retry',()=>memory((db,ledger)=>{
 const p=makePreview(ledger), token=proof(p);
 assert.throws(()=>commit(ledger,p,token,({plan})=>{
   applyOrder(db,plan); throw new Error('injected business failure');
 }),/injected business failure/);
 assert.equal(count(db,'bridge_consumed_proofs'),0);
 assert.equal(count(db,'synthetic_orders'),0);
 assert.equal(ledger.status(ctx,p.operation_id).state,'PREVIEWED');
 assert.equal(commit(ledger,p,token,({plan})=>applyOrder(db,plan)).state,'COMMITTED');
 assert.equal(count(db,'bridge_consumed_proofs'),1);
 assert.equal(count(db,'synthetic_orders'),1);
}));
for(const [name,callback,code] of [
 ['async function',async()=>assert.fail('async function invoked'),'INVALID_APPLY'],
 ['promise',()=>Promise.resolve({synthetic_id:1}),'INVALID_RECEIPT'],
 ['rejected promise',()=>Promise.reject(new Error('async failure')),'INVALID_RECEIPT'],
 ['thenable',()=>({then(){assert.fail('thenable invoked');}}),'INVALID_RECEIPT'],
 ['empty object',()=>({}),'INVALID_RECEIPT'],
 ['undefined',()=>undefined,'INVALID_RECEIPT'],
 ['primitive',()=>1,'INVALID_RECEIPT'],
 ['array',()=>[],'INVALID_RECEIPT'],
 ['getter',()=>({get id(){assert.fail('getter invoked');}}),'INVALID_RECEIPT'],
]) test('reject '+name+'; proof remains usable',()=>memory((db,ledger)=>{
 const p=makePreview(ledger),token=proof(p);
 assert.throws(()=>commit(ledger,p,token,callback),new RegExp(code));
 assert.equal(count(db,'bridge_consumed_proofs'),0);
 assert.equal(ledger.status(ctx,p.operation_id).state,'PREVIEWED');
 assert.equal(commit(ledger,p,token,({plan})=>applyOrder(db,plan)).state,'COMMITTED');
}));
test('missing apply and caller-supplied receipt are rejected',()=>memory((db,ledger)=>{
 const p=makePreview(ledger),token=proof(p);
 assert.throws(()=>ledger.commit(ctx,p.operation_id,p.plan_sha256,token,{keys,receipt:{fake:1}}),/INVALID_APPLY/);
 assert.equal(count(db,'bridge_consumed_proofs'),0);
}));
test('Promise returned after a DB insert causes full rollback',()=>memory((db,ledger)=>{
 const p=makePreview(ledger);
 assert.throws(()=>commit(ledger,p,proof(p),({plan})=>Promise.resolve(applyOrder(db,plan))),/INVALID_RECEIPT/);
 assert.equal(count(db,'synthetic_orders'),0);
 assert.equal(count(db,'bridge_consumed_proofs'),0);
 assert.equal(ledger.status(ctx,p.operation_id).state,'PREVIEWED');
}));
for(const fault of ['proof insert','receipt update','commit']) test('rollback injected failure at '+fault,()=>{
 const db=new DatabaseSync(':memory:'); createBusiness(db);
 let armed=false;
 const proxy={
   exec(sql){ if(armed&&fault==='commit'&&sql==='COMMIT') {armed=false;throw new Error('injected fault');} return db.exec(sql);},
   prepare(sql){
     const stmt=db.prepare(sql);
     if((fault==='proof insert'&&sql.startsWith('INSERT INTO bridge_consumed_proofs'))||
        (fault==='receipt update'&&sql.startsWith("UPDATE bridge_operations SET state='COMMITTED'"))) {
       return {run(...args){const result=stmt.run(...args);if(armed){armed=false;throw new Error('injected fault');}return result;}};
     }
     return stmt;
   }
 };
 try {
  const ledger=createLedger(proxy,{clock:()=>1000});
  const p=makePreview(ledger),token=proof(p);
  armed=true;
  assert.throws(()=>commit(ledger,p,token,({plan})=>applyOrder(db,plan)),/injected fault/);
  assert.equal(ledger.status(ctx,p.operation_id).state,'PREVIEWED');
  assert.equal(count(db,'bridge_consumed_proofs'),0);
  assert.equal(count(db,'synthetic_orders'),0);
  assert.equal(commit(ledger,p,token,({plan})=>applyOrder(db,plan)).state,'COMMITTED');
 } finally {db.close();}
});
test('rollback failure preserves original transaction error',()=>{
 const original=new Error('original write failure');
 const calls=[];
 const db={exec(sql){calls.push(sql);if(sql==='ROLLBACK')throw new Error('rollback failure');},prepare(sql){if(sql==='PRAGMA table_info(bridge_operations)')return {all:()=>['plan_json','policy_revision','intent_sha256','committed_at'].map(name=>({name}))};throw original;}};
 const ledger=createLedger(db);
 assert.throws(()=>ledger.status({},'synthetic'),error=>error===original);
 assert.deepEqual(calls.slice(-2),['BEGIN IMMEDIATE','ROLLBACK']);
});

test('old experimental 2a layout fails closed, no migration or invented plan',()=>{
 const db=new DatabaseSync(':memory:');
 try {
 db.exec("CREATE TABLE bridge_operations (operation_id TEXT PRIMARY KEY, binding TEXT NOT NULL, plan_sha256 TEXT NOT NULL, expires_at INTEGER NOT NULL, state TEXT NOT NULL, receipt TEXT)");
 assert.throws(()=>createLedger(db),/LEDGER_SCHEMA_UNSUPPORTED/);
 assert.equal(db.prepare('PRAGMA table_info(bridge_operations)').all().some(c=>c.name==='plan_json'),false);
 } finally {db.close();}
});

// RV-GPT-104-2B P1: SQLite can end the transaction by itself (disk full, I/O error) while
// domain code swallows the error. The operation must never become COMMITTED outside it.
for(const [name,sql] of [['ROLLBACK','ROLLBACK'],['ROLLBACK and a new BEGIN','ROLLBACK; BEGIN IMMEDIATE']])
test('apply ending the transaction by '+name+' never reports COMMITTED',()=>memory((db,ledger)=>{
 const p=makePreview(ledger),token=proof(p);
 assert.throws(()=>commit(ledger,p,token,({plan})=>{const receipt=applyOrder(db,plan);db.exec(sql);return receipt;}),{code:'APPLY_ENDED_TRANSACTION'});
 const after=ledger.status(ctx,p.operation_id);
 assert.equal(after.state,'PREVIEWED'); assert.equal(after.receipt,null);
 assert.equal(count(db,'synthetic_orders'),0);
 assert.equal(count(db,'bridge_consumed_proofs'),0);
 assert.equal(commit(ledger,p,token,({plan})=>applyOrder(db,plan)).state,'COMMITTED');
 assert.equal(count(db,'synthetic_orders'),1);
}));
test('apply committing by itself is reported and cannot write twice',()=>memory((db,ledger)=>{
 const p=makePreview(ledger);
 assert.throws(()=>commit(ledger,p,proof(p),({plan})=>{const receipt=applyOrder(db,plan);db.exec('COMMIT');return receipt;}),{code:'APPLY_ENDED_TRANSACTION'});
 assert.equal(ledger.status(ctx,p.operation_id).receipt,null);
 assert.throws(()=>commit(ledger,p,proof(p),()=>assert.fail('second write ran')),/UNIQUE/);
 assert.equal(count(db,'synthetic_orders'),1);
}));
// RV-GPT-104-2B P2: a preview nobody returns to must not keep customer data.
test('new preview expires abandoned previews and drops their customer data',()=>{
 const db=new DatabaseSync(':memory:'); createBusiness(db);
 try {
  let time=1000;
  const ledger=createLedger(db,{clock:()=>time});
  const stored=id=>({...db.prepare('SELECT state,plan_json FROM bridge_operations WHERE operation_id=?').get(id)});
  const old=makePreview(ledger),done=makePreview(ledger),live=ledger.preview(ctx,structuredClone(example),1041);
  commit(ledger,done,proof(done),({plan})=>applyOrder(db,plan));
  time=1040;
  ledger.preview(ctx,structuredClone(example),1100);
  assert.deepEqual(stored(old.operation_id),{state:'EXPIRED',plan_json:null});
  assert.equal(stored(live.operation_id).state,'PREVIEWED');
  assert.notEqual(stored(live.operation_id).plan_json,null);
  assert.equal(ledger.status(ctx,done.operation_id).state,'COMMITTED');
 } finally {db.close();}
});
