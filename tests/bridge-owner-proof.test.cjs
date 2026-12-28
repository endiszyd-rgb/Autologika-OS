'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createPrivateKey, sign } = require('node:crypto');
const { verifyOwnerProof, OwnerProofError } = require('../shared/jarvis-bridge/owner-proof.cjs');
const vectors = require('./fixtures/jarvis-owner-proof-vectors.json');

const keys = new Map([[vectors.kid, { publicKey: vectors.public_key, ownerId: 'owner_demo', workshopId: 'workshop_demo', providerId: 'provider_demo', principalId: 'jarvis_demo' }]]);
const base = vectors.cases[0];
const claims = JSON.parse(Buffer.from(base.proof.split('.')[0], 'base64url'));
const previewExpiresAt = claims.exp;
const ctx = (c = base, overrides = {}) => ({
  keys, expected: { ...c.expected, owner_id: 'owner_demo' }, now: c.now,
  channels: c.channels, operationType: 'intake', previewExpiresAt, ...overrides,
});
const assertRejected = (proof, options, reason) => assert.throws(
  () => verifyOwnerProof(proof, options),
  e => e instanceof OwnerProofError && e.reason === reason,
);
for (const c of vectors.cases) {
  test('JARVIS vector: ' + c.name, () => {
    if (c.result === 'ok') {
      const result = verifyOwnerProof(c.proof, ctx(c));
      assert.equal(result.turn_id, 'turn_7');
      assert.equal(result.proof_id, claims.proof_id);
      assert.ok(Object.isFrozen(result));
    } else assertRejected(c.proof, ctx(c), c.result);
  });
}

// The seed is deliberately public, copied from the upstream synthetic fixture.
const privateKey = createPrivateKey({ format: 'der', type: 'pkcs8', key: Buffer.concat([
  Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(vectors.seed_hex, 'hex'),
]) });
const canonical = value => JSON.stringify(Object.fromEntries(Object.entries(value).sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0)));
function signed(text) {
  const b = Buffer.from(text);
  return b.toString('base64url') + '.' + sign(null, b, privateKey).toString('base64url');
}
const signedChange = change => signed(canonical({ ...claims, ...change }));

for (const [name, change] of Object.entries({
  'extra field': { extra: 1 }, 'no proof id': { proof_id: undefined },
  'wrong audience': { aud: 'other' }, 'wrong version': { v: 2 },
  'boolean version': { v: true }, 'bad proof ID': { proof_id: 'short' },
  'bad operation ID': { operation_id: 'short' }, 'negative iat': { iat: -1 },
  'noninteger iat': { iat: claims.iat + 0.5 }, 'unsafe timestamp': { exp: Number.MAX_SAFE_INTEGER + 1 },
  'oversize TTL': { exp: claims.iat + 61 }, 'zero TTL': { exp: claims.iat },
  'unknown channel': { channel: 'model' }, 'bad hash': { plan_sha256: 'A'.repeat(64) },
  'empty owner': { owner_id: '' }, 'newline in ID': { session_id: 's1\n' },
  'space in ID': { turn_id: 'a b' },
})) {
  test('reject signed malformed ' + name, () => assertRejected(signedChange(change), ctx(), 'claims'));
}
for (const [name,text] of Object.entries({
  duplicate: canonical(claims).slice(0,-1) + ',"generation":"gen_demo"}',
  whitespace: ' ' + canonical(claims),
  decimal: canonical(claims).replace('"v":1','"v":1.0'),
  exponent: canonical(claims).replace('"v":1','"v":1e0'),
  'noncanonical ordering': JSON.stringify({v:1,...claims}),
  'escaped ID': canonical(claims).replace('owner_demo','owner\\u005fdemo'),
  'non-object': '[]',
  BOM: '\uFEFF' + canonical(claims),
})) {
  test('reject signed ' + name, () => assertRejected(signed(text), ctx(), 'claims'));
}
test('reject invalid UTF-8 even when signed', () => {
  const b=Buffer.from([0xff,0xfe]);
  assertRejected(b.toString('base64url')+'.'+sign(null,b,privateKey).toString('base64url'),ctx(),'claims');
});
test('reject padding and excessive length', () => {
  const [b,s] = base.proof.split('.');
  assertRejected(b+'=.'+s,ctx(),'format');
  assertRejected('x'.repeat(2049),ctx(),'format');
});
test('reject wrong owner even if the pinned key signed it', () => {
  assertRejected(signedChange({ owner_id: 'other' }),ctx(),'binding');
});
test('reject wrong trusted workshop and provider', () => {
  for (const k of ['workshop_id','provider_id']) {
    assertRejected(base.proof,ctx(base,{expected:{...ctx().expected,[k]:'other'}}),'binding');
  }
});
test('reject valid signature from a key paired to another tenant, provider or principal', () => {
  for (const field of ['workshopId','providerId','principalId']) {
    const foreign = new Map([[vectors.kid, {...keys.get(vectors.kid), [field]:'other'}]]);
    assertRejected(base.proof,ctx(base,{keys:foreign}),'binding');
  }
});
test('verify session and turn when provided by trusted context', () => {
  assert.equal(verifyOwnerProof(base.proof,ctx(base,{expected:{...ctx().expected,session_id:'session_demo',turn_id:'turn_7'}})).turn_id,'turn_7');
  assertRejected(base.proof,ctx(base,{expected:{...ctx().expected,turn_id:'other'}}),'binding');
});
test('default panel only and explicit voice only for intake', () => {
  assertRejected(base.proof,ctx(base,{channels:undefined}),'channel');
  assertRejected(base.proof,ctx(base,{operationType:'device'}),'context');
  assert.equal(verifyOwnerProof(vectors.cases.find(c=>c.name==='panel only').proof,ctx(base,{channels:undefined})).channel,'panel');
});
test('reject missing trusted owner, tenant, preview expiry, or invalid clock', () => {
  for (const field of ['owner_id','workshop_id','generation']) {
    const expected={...ctx().expected}; delete expected[field];
    assertRejected(base.proof,ctx(base,{expected}),'context');
  }
  assertRejected(base.proof,ctx(base,{previewExpiresAt:undefined}),'context');
  assertRejected(base.proof,ctx(base,{now:NaN}),'context');
});
test('proof cannot outlive preview; expiry has no grace period', () => {
  assertRejected(base.proof,ctx(base,{previewExpiresAt:claims.exp-1}),'expired');
  assertRejected(base.proof,ctx(base,{now:claims.exp}),'expired');
});
test('repeated proof verification is intentionally pure: caller MUST consume proof in transaction', () => {
  assert.equal(verifyOwnerProof(base.proof,ctx()).proof_id,verifyOwnerProof(base.proof,ctx()).proof_id);
});
