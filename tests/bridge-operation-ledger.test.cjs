'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {mkdtempSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {generateKeyPairSync,sign,randomUUID}=require('node:crypto');
const {createLedger}=require('../shared/jarvis-bridge/operation-ledger.cjs');
test('persistent receipt, binding, replay and expiry',()=>{
 const dir=mkdtempSync(join(tmpdir(),'bridge-ledger-'));
 let db;
 try {
 const file=join(dir,'synthetic.sqlite');
 db=new DatabaseSync(file);
 let time=1000;
 let ledger=createLedger(db,{clock:()=>time});
 const ctx={workshop_id:'w',provider_id:'p',generation:'g',principal_id:'j',owner_id:'o'};
 const hash='a'.repeat(64);
 const {publicKey,privateKey}=generateKeyPairSync('ed25519');
 const keys=new Map([['k',{publicKey:publicKey.export({format:'jwk'}).x,ownerId:'o',workshopId:'w',providerId:'p',principalId:'j'}]]);
 const proofId=randomUUID();
 function proof(id){
 const c={...ctx,v:1,aud:'autologika-bridge-v1',kid:'k',operation_id:id,plan_sha256:hash,session_id:'s',turn_id:'t',proof_id:proofId,channel:'panel',iat:1000,exp:1030};
 const bytes=Buffer.from(JSON.stringify(Object.fromEntries(Object.keys(c).sort().map(k=>[k,c[k]]))));
 return bytes.toString('base64url')+'.'+sign(null,bytes,privateKey).toString('base64url');
 }
 const a=ledger.preview(ctx,hash,1040).operation_id;
 const b=ledger.preview(ctx,hash,1040).operation_id;
 const receipt={synthetic_id:1};
 assert.throws(()=>ledger.commit(ctx,a,'b'.repeat(64),proof(a),{keys,receipt}),/PLAN_MISMATCH/);
 assert.equal(ledger.commit(ctx,a,hash,proof(a),{keys,receipt}).state,'COMMITTED');
 assert.throws(()=>ledger.commit(ctx,b,hash,proof(b),{keys,receipt}),/PROOF_REUSED/);
 assert.throws(()=>ledger.status({...ctx,workshop_id:'other'},a),/NOT_FOUND/);
 db.close(); db=new DatabaseSync(file); ledger=createLedger(db,{clock:()=>time});
 assert.deepEqual(ledger.commit(ctx,a,hash,null,{keys,receipt:{synthetic_id:2}}).receipt,receipt);
 time=1040;
 assert.equal(ledger.status(ctx,b).state,'EXPIRED');
 assert.equal(ledger.status(ctx,a).state,'COMMITTED');
 } finally {if(db)db.close();rmSync(dir,{recursive:true,force:true});}
});

test('rollback failure preserves original transaction error',()=>{
 const original=new Error('original write failure');
 const calls=[];
 const db={exec(sql){calls.push(sql);if(sql==='ROLLBACK')throw new Error('rollback failure');},prepare(){throw original;}};
 const ledger=createLedger(db);
 assert.throws(()=>ledger.status({},'synthetic'),error=>error===original);
 assert.deepEqual(calls.slice(-2),['BEGIN IMMEDIATE','ROLLBACK']);
});
