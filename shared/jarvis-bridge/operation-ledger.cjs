'use strict';
// Isolated ledger. Not wired to HTTP or application DB.
// db is a synchronous SQLite connection (prepare/run/get/exec).
const { randomUUID, createHash } = require('node:crypto');
const { types } = require('node:util');
const { verifyOwnerProof } = require('./owner-proof.cjs');
const bindings = ['workshop_id','provider_id','generation','principal_id','owner_id'];
function fail(code) { throw Object.assign(new Error(code), { code }); }
const plain = v => v !== null && typeof v === 'object' &&
  (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);

// Contract canonical JSON: no floats, undefined, toJSON, accessors, sparse arrays,
// cycles, malformed Unicode or non-NFC text. Keys in the v1 plan/display schema
// are ASCII. No coercion: normalize/validate the domain plan before preview.
function canonical(value, code, depth=0, seen=new Set()) {
  if(depth>32) fail(code);
  if(value===null || typeof value==='boolean') return JSON.stringify(value);
  if(typeof value==='string') {
    if(!value.isWellFormed() || value!==value.normalize('NFC')) fail(code);
    return JSON.stringify(value);
  }
  if(typeof value==='number') {
    if(!Number.isSafeInteger(value)||Object.is(value,-0)) fail(code);
    return String(value);
  }
  if(!value || typeof value!=='object' || seen.has(value)) fail(code);
  seen.add(value);
  try {
    if(Array.isArray(value)) {
      if(Reflect.ownKeys(value).length!==value.length+1) fail(code);
      const parts=[];
      for(let i=0;i<value.length;i++) {
        const d=Object.getOwnPropertyDescriptor(value,String(i));
        if(!d || !own(d,'value') || !d.enumerable) fail(code);
        parts.push(canonical(d.value,code,depth+1,seen));
      }
      return '['+parts.join(',')+']';
    }
    if(!plain(value)) fail(code);
    const keys=Reflect.ownKeys(value);
    if(keys.some(k=>typeof k!=='string'||!/^[A-Za-z0-9_-]+$/.test(k)||/[\r\n]/.test(k))) fail(code);
    return '{'+keys.sort().map(k=>{
      const d=Object.getOwnPropertyDescriptor(value,k);
      if(!d.enumerable||!own(d,'value')) fail(code);
      return JSON.stringify(k)+':'+canonical(d.value,code,depth+1,seen);
    }).join(',')+'}';
  } finally { seen.delete(value); }
}
function encodeObject(value,code) {
  if(!plain(value)) fail(code);
  const bytes=canonical(value,code);
  if(Buffer.byteLength(bytes,'utf8')>65536) fail(code);
  return bytes;
}
function digest(json) { return createHash('sha256').update(json,'utf8').digest('hex'); }

function createLedger(db, { clock = () => Math.floor(Date.now()/1000) } = {}) {
  db.exec(`CREATE TABLE IF NOT EXISTS bridge_operations (
    operation_id TEXT PRIMARY KEY, binding TEXT NOT NULL, plan_sha256 TEXT NOT NULL,
    expires_at INTEGER NOT NULL, state TEXT NOT NULL CHECK(state IN ('PREVIEWED','EXPIRED','COMMITTED')),
    receipt TEXT, plan_json TEXT, policy_revision TEXT, intent_sha256 TEXT NOT NULL, committed_at INTEGER
  ); CREATE TABLE IF NOT EXISTS bridge_consumed_proofs (
    proof_id TEXT PRIMARY KEY, operation_id TEXT NOT NULL UNIQUE
  );`);
  // 2a had no stored plan, 2b no policy or intent. An old experimental ledger cannot be trusted;
  // refuse rather than invent a plan or migrate any application's database.
  const columns=new Set(db.prepare('PRAGMA table_info(bridge_operations)').all().map(c=>c.name));
  if(!['plan_json','policy_revision','intent_sha256','committed_at'].every(c=>columns.has(c))) fail('LEDGER_SCHEMA_UNSUPPORTED');
  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); db.exec('COMMIT'); return result; }
    catch (error) {
      // Preserve the original transaction failure, including SQLite auto-rollback.
      try { db.exec('ROLLBACK'); } catch { /* preserve original error */ }
      throw error;
    }
  }
  function binding(ctx) {
    if (!ctx || !bindings.every(k => typeof ctx[k] === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(ctx[k]) && !/[\r\n]/.test(ctx[k]))) fail('INVALID_CONTEXT');
    return JSON.stringify(bindings.map(k => ctx[k]));
  }
  function now() { const n=clock(); if (!Number.isSafeInteger(n)||n<0) fail('INVALID_CLOCK'); return n; }
  function row(id, ctx) {
    const r=db.prepare('SELECT * FROM bridge_operations WHERE operation_id=?').get(id);
    if (!r || r.binding !== binding(ctx)) fail('NOT_FOUND');
    return r;
  }
  function expire(r,n) {
    if(r.state==='PREVIEWED' && n>=r.expires_at) {
      db.prepare("UPDATE bridge_operations SET state='EXPIRED',plan_json=NULL WHERE operation_id=?").run(r.operation_id);
      r.state='EXPIRED'; r.plan_json=null;
    }
    return r;
  }
  function view(r) {
    return {operation_id:r.operation_id, state:r.state, expires_at:r.expires_at, plan_sha256:r.plan_sha256, policy_revision:r.policy_revision,
      receipt:r.receipt===null?null:JSON.parse(r.receipt), ...(r.state==='PREVIEWED'?JSON.parse(r.plan_json):{})};
  }
  return {
    preview(ctx, input, expiresAt, {policyRevision=null}={}) {
      // Only normalized plan/display, never a caller-provided digest.
      const json=encodeObject(input,'INVALID_PLAN');
      const stored=JSON.parse(json);
      if(Object.keys(stored).length!==2||!plain(stored.plan)||!plain(stored.display)) fail('INVALID_PLAN');
      if(policyRevision!==null&&(typeof policyRevision!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(policyRevision))) fail('INVALID_POLICY');
      const hash=digest(json), intent=digest(canonical(stored.plan,'INVALID_PLAN'));
      return transaction(()=>{
        const n=now();
        if(!Number.isSafeInteger(expiresAt)||expiresAt<=n||expiresAt-n>300) fail('INVALID_EXPIRY');
        // Previews nobody came back to must not keep customer data past their expiry.
        db.prepare("UPDATE bridge_operations SET state='EXPIRED',plan_json=NULL WHERE state='PREVIEWED' AND expires_at<=?").run(n);
        const id=randomUUID();
        db.prepare("INSERT INTO bridge_operations (operation_id,binding,plan_sha256,expires_at,state,receipt,plan_json,policy_revision,intent_sha256) VALUES (?,?,?,?,'PREVIEWED',NULL,?,?,?)").run(id,binding(ctx),hash,expiresAt,json,policyRevision,intent);
        return view(row(id,ctx));
      });
    },
    status(ctx,id) { return transaction(()=>view(expire(row(id,ctx),now()))); },
    // Receipt of the same plan committed within the last `seconds`, or null. Opens no
    // transaction, so the domain adapter can repeat the check inside apply.
    recent(ctx,plan,seconds) {
      const r=db.prepare("SELECT receipt FROM bridge_operations WHERE state='COMMITTED' AND binding=? AND intent_sha256=? AND committed_at>? ORDER BY committed_at DESC LIMIT 1")
        .get(binding(ctx),digest(canonical(plan,'INVALID_PLAN')),now()-seconds);
      return r?JSON.parse(r.receipt):null;
    },
    // apply is TRUSTED, synchronous domain code on the SAME connection. Never
    // invoke a model-supplied callback, schedule async work, or commit inside apply.
    // Authorization/scopes/recovery gate must be checked by the future HTTP adapter.
    commit(ctx,id,hash,proof,{keys,channels=['panel'],apply}={}) {
      return transaction(()=>{
        const n=now();
        const r=expire(row(id,ctx),n);
        if(r.plan_sha256!==hash) fail('PLAN_MISMATCH');
        if(r.state==='COMMITTED') return {...view(r),replayed:true};
        if(r.state==='EXPIRED') return view(r);
        if(typeof r.plan_json!=='string'||digest(r.plan_json)!==r.plan_sha256) fail('INVALID_STORED_PLAN');
        const stored=JSON.parse(r.plan_json);
        if(encodeObject(stored,'INVALID_STORED_PLAN')!==r.plan_json||
          Object.keys(stored).length!==2||!plain(stored.plan)||!plain(stored.display)) fail('INVALID_STORED_PLAN');
        const claims=verifyOwnerProof(proof,{keys,channels,operationType:'intake',now:n,
          previewExpiresAt:r.expires_at,expected:{...Object.fromEntries(bindings.map(k=>[k,ctx[k]])),operation_id:id,plan_sha256:hash}});
        if(db.prepare('SELECT 1 FROM bridge_consumed_proofs WHERE proof_id=?').get(claims.proof_id)) fail('PROOF_REUSED');
        if(typeof apply!=='function'||types.isAsyncFunction(apply)||types.isGeneratorFunction(apply)) fail('INVALID_APPLY');
        db.prepare('INSERT INTO bridge_consumed_proofs VALUES (?,?)').run(claims.proof_id,id);
        // A savepoint exists only inside this transaction: if it is gone, apply (or SQLite
        // itself, e.g. on a full disk) ended the transaction and nothing may be marked COMMITTED.
        db.exec('SAVEPOINT bridge_apply');
        const receipt=apply({plan:stored.plan,display:stored.display,operation_id:id,plan_sha256:hash,policy_revision:r.policy_revision,now:n});
        if(types.isPromise(receipt)) {
          // A rejected Promise from a misconfigured trusted callback must not create
          // an unhandled rejection; the transaction is rejected, never awaited.
          Promise.prototype.then.call(receipt,undefined,()=>{});
          fail('INVALID_RECEIPT');
        }
        try { db.exec('RELEASE bridge_apply'); } catch { fail('APPLY_ENDED_TRANSACTION'); }
        const serialized=encodeObject(receipt,'INVALID_RECEIPT');
        if(serialized==='{}') fail('INVALID_RECEIPT');
        db.prepare("UPDATE bridge_operations SET state='COMMITTED',receipt=?,plan_json=NULL,committed_at=? WHERE operation_id=?").run(serialized,n,id);
        return {...view(row(id,ctx)),replayed:false};
      });
    }
  };
}
module.exports={createLedger};
