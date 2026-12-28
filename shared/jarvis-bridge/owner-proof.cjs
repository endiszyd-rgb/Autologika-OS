'use strict';

const { createPublicKey, verify } = require('node:crypto');
const { TextDecoder } = require('node:util');

const AUDIENCE = 'autologika-bridge-v1';
const MAX_PROOF_LENGTH = 2048;
const MAX_TTL = 60;
const CLOCK_SKEW = 30;
const REF = /^[A-Za-z0-9_-]{1,128}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HASH = /^[0-9a-f]{64}$/;
const BOUND = ['operation_id', 'plan_sha256', 'workshop_id', 'provider_id', 'generation', 'principal_id'];
const REFS = ['kid', 'workshop_id', 'provider_id', 'generation', 'principal_id', 'owner_id', 'session_id', 'turn_id'];
const FIELDS = [...BOUND, 'v', 'aud', 'kid', 'owner_id', 'session_id', 'turn_id', 'proof_id', 'channel', 'iat', 'exp'].sort();
const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const epoch = value => Number.isSafeInteger(value) && value >= 0;
const identifier = (pattern, value) => typeof value === 'string' && pattern.test(value) && !/[\r\n]/.test(value);

class OwnerProofError extends Error {
  constructor(reason) {
    super(reason);
    this.name = 'OwnerProofError';
    this.reason = reason;
  }
}
function reject(reason) { throw new OwnerProofError(reason); }

function unbase64url(text) {
  if (!identifier(/^[A-Za-z0-9_-]+$/, text)) reject('format');
  const bytes = Buffer.from(text, 'base64url');
  if (bytes.toString('base64url') !== text) reject('format');
  return bytes;
}

function readClaims(body) {
  let claims;
  try {
    // Preserve BOM as an invalid character; never silently replace malformed UTF-8.
    claims = JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(body));
  } catch {
    reject('claims');
  }
  if (!isObject(claims) || Object.keys(claims).sort().join(',') !== FIELDS.join(',') ||
      Object.keys(claims).length !== FIELDS.length) reject('claims');
  if (claims.v !== 1 || claims.aud !== AUDIENCE ||
      !REFS.every(k => identifier(REF, claims[k])) ||
      !identifier(UUID, claims.operation_id) || !identifier(UUID, claims.proof_id) ||
      !identifier(HASH, claims.plan_sha256) ||
      !['panel', 'voice'].includes(claims.channel) ||
      !epoch(claims.iat) || !epoch(claims.exp) ||
      claims.exp <= claims.iat || claims.exp - claims.iat > MAX_TTL) reject('claims');
  // Flat schema and exact canonical bytes reject duplicates, alternate number syntax,
  // whitespace, escapes, reordering and noncanonical spellings. Verify the actual bytes.
  const canonical = JSON.stringify(Object.fromEntries(FIELDS.map(k => [k, claims[k]])));
  if (!body.equals(Buffer.from(canonical, 'utf8'))) reject('claims');
  return claims;
}

/**
 * Verify only a new intake's signed confirmation. This is NOT a commit authorization
 * or replay ledger. Every context input must come from trusted server state, never
 * the HTTP request or the model. The caller must re-check scopes, generation,
 * recovery gate and preview expiry, and insert a unique proof_id in the SAME
 * transaction as the business mutation and receipt. Do not log the token or claims.
 *
 * keys: Map<kid, {publicKey: canonical base64url raw Ed25519 public key, ownerId,
 *          workshopId, providerId, principalId}> (the trusted pairing record)
 * expected: six BOUND fields + owner_id from authenticated pairing / stored preview;
 * optionally session_id and turn_id, if independently available in trusted state.
 * channels: server policy; panel by default; voice explicitly opt-in for intake only.
 * previewExpiresAt: trusted epoch seconds; no proof may exceed this expiry.
 */
function verifyOwnerProof(proof, { keys, expected, now = Date.now() / 1000,
  channels = ['panel'], operationType, previewExpiresAt } = {}) {
  if (operationType !== 'intake' || !(keys instanceof Map) || !isObject(expected) ||
      ![...BOUND, 'owner_id'].every(k => own(expected, k)) ||
      Object.keys(expected).some(k => ![...BOUND, 'owner_id', 'session_id', 'turn_id'].includes(k)) ||
      !BOUND.every(k => typeof expected[k] === 'string') ||
      !identifier(REF, expected.owner_id) ||
      ['session_id', 'turn_id'].some(k => own(expected, k) && !identifier(REF, expected[k])) ||
      !Number.isFinite(now) || now < 0 || !epoch(previewExpiresAt) ||
      !Array.isArray(channels) || channels.some(c => !['panel', 'voice'].includes(c))) reject('context');
  if (typeof proof !== 'string' || proof.length > MAX_PROOF_LENGTH) reject('format');
  const parts = proof.split('.');
  if (parts.length !== 2) reject('format');
  const body = unbase64url(parts[0]);
  const signature = unbase64url(parts[1]);
  if (signature.length !== 64) reject('signature');
  const claims = readClaims(body);
  const pin = keys.get(claims.kid);
  if (!isObject(pin) || !identifier(REF, pin.ownerId) ||
      typeof pin.publicKey !== 'string' ||
      ![pin.workshopId, pin.providerId, pin.principalId].every(v => identifier(REF, v))) reject('key');
  let publicKey;
  try {
    if (unbase64url(pin.publicKey).length !== 32) reject('key');
    publicKey = createPublicKey({ format: 'jwk', key: {
      kty: 'OKP', crv: 'Ed25519', x: pin.publicKey,
    } });
    if (publicKey.asymmetricKeyType !== 'ed25519') reject('key');
  } catch {
    reject('key');
  }
  let valid = false;
  try { valid = verify(null, body, publicKey, signature); } catch { /* fail closed */ }
  if (!valid) reject('signature');
  if (pin.ownerId !== claims.owner_id || pin.workshopId !== claims.workshop_id ||
      pin.providerId !== claims.provider_id || pin.principalId !== claims.principal_id ||
      Object.keys(expected).some(k => claims[k] !== expected[k])) reject('binding');
  if (!channels.includes(claims.channel)) reject('channel');
  if (claims.iat > now + CLOCK_SKEW || claims.exp <= now ||
      claims.exp > previewExpiresAt || now >= previewExpiresAt) reject('expired');
  return Object.freeze(claims);
}

module.exports = { verifyOwnerProof, OwnerProofError };
