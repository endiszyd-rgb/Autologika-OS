'use strict';
// Isolated ledger increment. Not wired to HTTP or application DB.
// db is a synchronous SQLite connection (prepare/run/get/exec).
const { randomUUID } = require('node:crypto');
const { verifyOwnerProof } = require('./owner-proof.cjs');
const bindings = ['workshop_id','provider_id','generation','principal_id','owner_id'];
function fail(code) { throw Object.assign(new Error(code), { code }); }
function createLedger(db, { clock = () => Math.floor(Date.now()/1000) } = {}) {
  db.exec(`CREATE TABLE IF NOT EXISTS bridge_operations (
    operation_id TEXT PRIMARY KEY, binding TEXT NOT NULL, plan_sha256 TEXT NOT NULL,
    expires_at INTEGER NOT NULL, state TEXT NOT NULL CHECK(state IN ('PREVIEWED','EXPIRED','COMMITTED')),
    receipt TEXT
  ); CREATE TABLE IF NOT EXISTS bridge_consumed_proofs (
    proof_id TEXT PRIMARY KEY, operation_id TEXT NOT NULL UNIQUE
  );`);
  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); db.exec('COMMIT'); return result; }
    catch (error) {
      // A failed rollback must not replace the original transaction failure.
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
      db.prepare("UPDATE bridge_operations SET state='EXPIRED' WHERE operation_id=?").run(r.operation_id);
      r.state='EXPIRED';
    }
    return r;
  }
  function view(r) { return {operation_id:r.operation_id, state:r.state, expires_at:r.expires_at, receipt:r.receipt===null?null:JSON.parse(r.receipt)}; }
  return {
    preview(ctx, hash, expiresAt) {
      if(typeof hash!=='string'||! /^[0-9a-f]{64}$/.test(hash)||hash.length!==64) fail('INVALID_HASH');
      return transaction(()=>{
        if(!Number.isSafeInteger(expiresAt)||expiresAt<=now()) fail('INVALID_EXPIRY');
        const id=randomUUID();
        db.prepare("INSERT INTO bridge_operations VALUES (?,?,?,?,'PREVIEWED',NULL)").run(id,binding(ctx),hash,expiresAt);
        return view(row(id,ctx));
      });
    },
    status(ctx,id) { return transaction(()=>view(expire(row(id,ctx),now()))); },
    // ctx and keys are trusted server inputs. receipt is synthetic in this increment.
    commit(ctx,id,hash,proof,{keys,channels=['panel'],receipt}={}) {
      return transaction(()=>{
        const r=expire(row(id,ctx),now());
        if(r.plan_sha256!==hash) fail('PLAN_MISMATCH');
        if(r.state==='COMMITTED'||r.state==='EXPIRED') return view(r);
        const claims=verifyOwnerProof(proof,{keys,channels,operationType:'intake',now:now(),
          previewExpiresAt:r.expires_at,expected:{...Object.fromEntries(bindings.map(k=>[k,ctx[k]])),operation_id:id,plan_sha256:hash}});
        if(db.prepare('SELECT 1 FROM bridge_consumed_proofs WHERE proof_id=?').get(claims.proof_id)) fail('PROOF_REUSED');
        const serialized=JSON.stringify(receipt);
        if(typeof serialized!=='string'||receipt===null||typeof receipt!=='object'||Array.isArray(receipt)) fail('INVALID_RECEIPT');
        db.prepare('INSERT INTO bridge_consumed_proofs VALUES (?,?)').run(claims.proof_id,id);
        db.prepare("UPDATE bridge_operations SET state='COMMITTED',receipt=? WHERE operation_id=?").run(serialized,id);
        return view(row(id,ctx));
      });
    }
  };
}
module.exports={createLedger};
