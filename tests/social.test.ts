import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSocialQrPayload,
  isSafeHttpUrl,
  normalizeSafeUrl,
  parseCsvTags,
  parseScannedSocialQr,
  socialPairId,
  socialRequestId,
} from '../src/types/social.ts';

describe('SOCIAL//LINK URL & Input Safety', () => {
  it('accepts empty, https://, and http:// URLs', () => {
    assert.equal(isSafeHttpUrl(''), true);
    assert.equal(isSafeHttpUrl('   '), true);
    assert.equal(isSafeHttpUrl('https://github.com/example'), true);
    assert.equal(isSafeHttpUrl('http://localhost:3000/test'), true);
  });

  it('blocks unsafe URL schemes (javascript:, data:, vbscript:, file:)', () => {
    assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
    assert.equal(isSafeHttpUrl('JAVASCRIPT:alert(1)'), false);
    assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false);
    assert.equal(isSafeHttpUrl('vbscript:msgbox(1)'), false);
    assert.equal(isSafeHttpUrl('file:///etc/passwd'), false);
    assert.equal(normalizeSafeUrl('javascript:alert(1)'), '');
  });

  it('parses and deduplicates CSV tags respecting maxItems and maxLen', () => {
    const tags = parseCsvTags('Rust, rust, TypeScript, PKI,  , Cryptography', 3, 20);
    assert.deepEqual(tags, ['Rust', 'TypeScript', 'PKI']);
  });
});

describe('SOCIAL//LINK Deterministic IDs & Anti-Duplicate Keys', () => {
  it('produces order-independent pair IDs for mutual connections', () => {
    assert.equal(socialPairId('uidA', 'uidB'), 'uidA_uidB');
    assert.equal(socialPairId('uidB', 'uidA'), 'uidA_uidB');
  });

  it('produces directional deterministic request IDs', () => {
    assert.equal(socialRequestId('alice', 'bob'), 'REQ_alice_bob');
    assert.notEqual(socialRequestId('alice', 'bob'), socialRequestId('bob', 'alice'));
  });
});

describe('SOCIAL//LINK QR Payload & Scanner Domain Validation', () => {
  it('builds canonical QR URL using only the opaque token', () => {
    const payload = buildSocialQrPayload('SLQR-1A2B3C4D5E6F7788');
    assert.equal(payload, 'https://ksk-cyzd.onrender.com/social/profile/SLQR-1A2B3C4D5E6F7788');
  });

  it('accepts valid production URL, localhost URL, and direct SLQR token', () => {
    assert.deepEqual(
      parseScannedSocialQr('https://ksk-cyzd.onrender.com/social/profile/SLQR-1A2B3C4D5E6F7788'),
      { ok: true, tokenId: 'SLQR-1A2B3C4D5E6F7788' }
    );
    assert.deepEqual(
      parseScannedSocialQr('http://localhost:3000/social/profile/SLQR-AABBCCDD11223344'),
      { ok: true, tokenId: 'SLQR-AABBCCDD11223344' }
    );
    assert.deepEqual(
      parseScannedSocialQr('slqr-11223344aabbccdd'),
      { ok: true, tokenId: 'SLQR-11223344AABBCCDD' }
    );
  });

  it('rejects untrusted domains, wrong routes, and malformed tokens', () => {
    const badDomain = parseScannedSocialQr('https://evil.example/social/profile/SLQR-1A2B3C4D5E6F7788');
    assert.equal(badDomain.ok, false);

    const badRoute = parseScannedSocialQr('https://ksk-cyzd.onrender.com/verify?cert=123');
    assert.equal(badRoute.ok, false);

    const badToken = parseScannedSocialQr('https://ksk-cyzd.onrender.com/social/profile/not-a-token');
    assert.equal(badToken.ok, false);

    const empty = parseScannedSocialQr('   ');
    assert.equal(empty.ok, false);
  });
});
