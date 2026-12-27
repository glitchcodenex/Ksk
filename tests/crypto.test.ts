import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { canonicalizeJson, sha256Hex } from '../src/lib/canonical.ts';
import {
  DOMAIN_TAGS,
  assertPublicJwk,
  computeAuditHash,
  computePublicKeyFingerprint,
  exportPublicJwk,
  generateIdentityKeyPair,
  generateSecureNonce,
  signCanonicalObject,
  signCanonicalString,
  verifyCanonicalObject,
  verifyCanonicalString,
} from '../src/lib/crypto.ts';
import { DEFAULT_EDITIONS_TEMPLATE } from '../src/types/domain.ts';

describe('IDENTITY//ZERO Cryptographic Core', () => {
  it('produces deterministic RFC 8785 canonical JSON regardless of key order', () => {
    const a = canonicalizeJson({ z: 1, a: 'hello', nested: { b: true, a: [3, 2, 1] } });
    const b = canonicalizeJson({ nested: { a: [3, 2, 1], b: true }, a: 'hello', z: 1 });
    assert.equal(a, b);
    assert.equal(a, '{"a":"hello","nested":{"a":[3,2,1],"b":true},"z":1}');
  });

  it('generates ECDSA P-256 key pairs and deterministic SHA-256 fingerprints', async () => {
    const kp = await generateIdentityKeyPair(false);
    const pubJwk = await exportPublicJwk(kp.publicKey);
    assert.equal(pubJwk.kty, 'EC');
    assert.equal(pubJwk.crv, 'P-256');
    assert.equal('d' in pubJwk, false);

    const fp1 = await computePublicKeyFingerprint(pubJwk);
    const fp2 = await computePublicKeyFingerprint({ ...pubJwk });
    assert.equal(fp1, fp2);
    assert.equal(fp1.length, 64);
  });

  it('rejects private key material ("d") in public JWK exports', async () => {
    const kp = await generateIdentityKeyPair(true);
    const rawPriv = await globalThis.crypto.subtle.exportKey('jwk', kp.privateKey);
    assert.throws(() => assertPublicJwk(rawPriv), /private key material/i);
  });

  it('verifies valid ECDSA P-256 signatures and rejects tampered payloads', async () => {
    const kp = await generateIdentityKeyPair(false);
    const pubJwk = await exportPublicJwk(kp.publicKey);
    const payload = {
      domain: DOMAIN_TAGS.POP_CHALLENGE,
      challengeId: 'CHL-TEST-1',
      nonce: generateSecureNonce(32),
      editionId: 'EDITION-001',
    };
    const { canonicalPayload, signature } = await signCanonicalObject(kp.privateKey, payload);
    assert.equal(await verifyCanonicalString(pubJwk, canonicalPayload, signature), true);

    const tampered = canonicalizeJson({ ...payload, editionId: 'EDITION-002' });
    assert.equal(await verifyCanonicalString(pubJwk, tampered, signature), false);
  });

  it('rejects signatures verified with the wrong public key', async () => {
    const alice = await generateIdentityKeyPair(false);
    const bob = await generateIdentityKeyPair(false);
    const bobPub = await exportPublicJwk(bob.publicKey);
    const payload = { domain: DOMAIN_TAGS.POP_CHALLENGE, nonce: generateSecureNonce(32) };
    const { signature } = await signCanonicalObject(alice.privateKey, payload);
    assert.equal(await verifyCanonicalObject(bobPub, payload, signature), false);
  });

  it('enforces domain separation across operations', async () => {
    const kp = await generateIdentityKeyPair(false);
    const pub = await exportPublicJwk(kp.publicKey);
    const base = { id: 'X-1', editionId: 'EDITION-001' };
    const { signature } = await signCanonicalObject(kp.privateKey, {
      domain: DOMAIN_TAGS.POP_CHALLENGE,
      ...base,
    });
    assert.equal(
      await verifyCanonicalObject(pub, { domain: DOMAIN_TAGS.CERTIFICATE, ...base }, signature),
      false
    );
  });

  it('verifies both sides of a mutually signed connection payload', async () => {
    const a = await generateIdentityKeyPair(false);
    const b = await generateIdentityKeyPair(false);
    const [pubA, pubB] = await Promise.all([exportPublicJwk(a.publicKey), exportPublicJwk(b.publicKey)]);
    const statement = {
      domain: DOMAIN_TAGS.CONNECTION,
      connectionId: 'CON-001',
      editionId: 'EDITION-001',
      participantAId: 'IZP-ALICE',
      participantBId: 'IZP-BOB',
      purpose: 'Educational identity exchange',
    };
    const canonical = canonicalizeJson(statement);
    const [sigA, sigB] = await Promise.all([
      signCanonicalString(a.privateKey, canonical),
      signCanonicalString(b.privateKey, canonical),
    ]);
    assert.equal(await verifyCanonicalString(pubA, canonical, sigA), true);
    assert.equal(await verifyCanonicalString(pubB, canonical, sigB), true);
    assert.equal(await verifyCanonicalString(pubA, canonical, sigB), false);
  });

  it('validates CA certificate signature and detects alteration', async () => {
    const ca = await generateIdentityKeyPair(false);
    const caPub = await exportPublicJwk(ca.publicKey);
    const cert = {
      domain: DOMAIN_TAGS.CERTIFICATE,
      certificateId: 'CERT-001',
      editionId: 'EDITION-001',
      participantId: 'IZP-001',
      claims: ['Verified proof-of-possession of ECDSA P-256 key'],
    };
    const { canonicalPayload, signature } = await signCanonicalObject(ca.privateKey, cert);
    assert.equal(await verifyCanonicalString(caPub, canonicalPayload, signature), true);

    const altered = canonicalizeJson({ ...cert, claims: ['Altered unauthorized claim'] });
    assert.equal(await verifyCanonicalString(caPub, altered, signature), false);
  });

  it('computes tamper-evident SHA-256 audit chain hashes', async () => {
    const genesis = '0'.repeat(64);
    const h1 = await computeAuditHash(genesis, {
      eventId: 'AUD-1',
      programmeId: 'IZ-PROG-001',
      actorUid: 'u1',
      actionType: 'key.register',
      objectType: 'key',
      objectId: 'KEY-1',
      result: 'success',
      summary: 'Registered public key',
    });
    const h2 = await computeAuditHash(h1, {
      eventId: 'AUD-2',
      programmeId: 'IZ-PROG-001',
      actorUid: 'u1',
      actionType: 'certificate.issue',
      objectType: 'certificate',
      objectId: 'CERT-1',
      result: 'success',
      summary: 'Issued certificate',
    });
    assert.equal(h1.length, 64);
    assert.equal(h2.length, 64);
    assert.notEqual(h1, h2);
    const h2Tampered = await computeAuditHash(await sha256Hex('tampered'), {
      eventId: 'AUD-2',
      programmeId: 'IZ-PROG-001',
      actorUid: 'u1',
      actionType: 'certificate.issue',
      objectType: 'certificate',
      objectId: 'CERT-1',
      result: 'success',
      summary: 'Issued certificate',
    });
    assert.notEqual(h2, h2Tampered);
  });

  it('configures 4 programme years x 4 quarters = 16 stable edition records', () => {
    assert.equal(DEFAULT_EDITIONS_TEMPLATE.length, 16);
    assert.equal(DEFAULT_EDITIONS_TEMPLATE[0].editionId, 'EDITION-001');
    assert.equal(DEFAULT_EDITIONS_TEMPLATE[15].editionId, 'EDITION-016');
    assert.equal(DEFAULT_EDITIONS_TEMPLATE[15].programmeYear, 4);
    assert.equal(DEFAULT_EDITIONS_TEMPLATE[15].quarter, 4);
    const unique = new Set(DEFAULT_EDITIONS_TEMPLATE.map((e) => e.editionId));
    assert.equal(unique.size, 16);
  });
});
