/**
 * IDENTITY//ZERO — Standard Web Crypto ECDSA P-256 / SHA-256 Module
 * All private keys generated in browser contexts are non-extractable CryptoKeys.
 */

import {
  base64UrlToBytes,
  bytesToBase64Url,
  bytesToHex,
  canonicalizeJson,
  sha256Hex,
  utf8ToBytes,
} from './canonical.ts';

export interface PublicEcJwk {
  kty: 'EC';
  crv: 'P-256';
  x: string;
  y: string;
  use?: 'sig';
  key_ops?: string[];
  ext?: boolean;
  alg?: 'ES256';
}

export const DOMAIN_TAGS = {
  POP_CHALLENGE: 'IDENTITY_ZERO:POP_CHALLENGE:v1',
  CERTIFICATE: 'IDENTITY_ZERO:CERTIFICATE:v1',
  CONNECTION: 'IDENTITY_ZERO:MUTUAL_CONNECTION:v1',
  AUDIT_EVENT: 'IDENTITY_ZERO:AUDIT_EVENT:v1',
  EXCHANGE_REF: 'IDENTITY_ZERO:EXCHANGE_REF:v1',
} as const;

export function assertPublicJwk(jwk: unknown): asserts jwk is PublicEcJwk {
  if (!jwk || typeof jwk !== 'object') {
    throw new Error('Public JWK must be an object.');
  }
  const obj = jwk as Record<string, unknown>;
  if ('d' in obj && obj.d !== undefined) {
    throw new Error('Security violation: private key material ("d") is forbidden in public JWK.');
  }
  if (obj.kty !== 'EC' || obj.crv !== 'P-256') {
    throw new Error('Unsupported key type or curve. Only EC P-256 is permitted.');
  }
  if (typeof obj.x !== 'string' || obj.x.length < 32 || obj.x.length > 80) {
    throw new Error('Invalid EC P-256 coordinate "x".');
  }
  if (typeof obj.y !== 'string' || obj.y.length < 32 || obj.y.length > 80) {
    throw new Error('Invalid EC P-256 coordinate "y".');
  }
}

export function sanitizePublicJwk(jwk: JsonWebKey): PublicEcJwk {
  assertPublicJwk(jwk);
  return {
    kty: 'EC',
    crv: 'P-256',
    x: jwk.x,
    y: jwk.y,
    use: 'sig',
    alg: 'ES256',
    ext: true,
    key_ops: ['verify'],
  };
}

/**
 * Generates an ECDSA P-256 key pair.
 * Private keys default to non-extractable (extractable = false).
 */
export async function generateIdentityKeyPair(extractable = false): Promise<CryptoKeyPair> {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Web Crypto API is not available in this browser context. Use HTTPS or a supported modern browser.');
  }
  return globalThis.crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    extractable,
    ['sign', 'verify']
  );
}

export async function exportPublicJwk(publicKey: CryptoKey): Promise<PublicEcJwk> {
  const raw = await globalThis.crypto.subtle.exportKey('jwk', publicKey);
  return sanitizePublicJwk(raw);
}

export async function importPublicVerifyKey(jwk: PublicEcJwk): Promise<CryptoKey> {
  assertPublicJwk(jwk);
  return globalThis.crypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, ext: true },
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['verify']
  );
}

export async function importPrivateSigningKey(jwk: JsonWebKey, extractable = false): Promise<CryptoKey> {
  if (jwk.kty !== 'EC' || jwk.crv !== 'P-256' || typeof jwk.d !== 'string') {
    throw new Error('Invalid EC P-256 private JWK (expected kty="EC", crv="P-256", and private coordinate "d").');
  }
  const cleanCoord = (val: unknown, name: string): string => {
    if (typeof val !== 'string') {
      throw new Error(`Missing EC P-256 coordinate "${name}" in private JWK.`);
    }
    const cleaned = val.replace(/\s+/g, '').replace(/=+$/, '');
    const decodedLen = base64UrlToBytes(cleaned).length;
    if (decodedLen !== 32) {
      throw new Error(
        `EC P-256 coordinate "${name}" decoded to ${decodedLen} bytes (expected 32 bytes — regenerate and re-paste the complete unmodified private JWK).`
      );
    }
    return cleaned;
  };
  const x = cleanCoord(jwk.x, 'x');
  const y = cleanCoord(jwk.y, 'y');
  const d = cleanCoord(jwk.d, 'd');
  try {
    return await globalThis.crypto.subtle.importKey(
      'jwk',
      { kty: 'EC', crv: 'P-256', x, y, d },
      { name: 'ECDSA', namedCurve: 'P-256' },
      extractable,
      ['sign']
    );
  } catch {
    throw new Error(
      'Private JWK coordinates (x, y, d) do not form a valid P-256 key pair. Regenerate a fresh key pair and paste the complete unmodified PRIVATE JWK (or its base64 string).'
    );
  }
}

/**
 * Deterministic SHA-256 fingerprint over the minimal canonical public key coordinates.
 */
export async function computePublicKeyFingerprint(jwk: PublicEcJwk): Promise<string> {
  assertPublicJwk(jwk);
  const minimal = { crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y };
  return sha256Hex(canonicalizeJson(minimal));
}

export async function signCanonicalString(privateKey: CryptoKey, canonicalText: string): Promise<string> {
  const data = utf8ToBytes(canonicalText);
  const buffer = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
  const sig = await globalThis.crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    privateKey,
    buffer
  );
  return bytesToBase64Url(new Uint8Array(sig));
}

export async function signCanonicalObject(privateKey: CryptoKey, payload: unknown): Promise<{
  canonicalPayload: string;
  signature: string;
}> {
  const canonicalPayload = canonicalizeJson(payload);
  const signature = await signCanonicalString(privateKey, canonicalPayload);
  return { canonicalPayload, signature };
}

export async function verifyCanonicalString(
  publicJwk: PublicEcJwk,
  canonicalText: string,
  signatureB64u: string
): Promise<boolean> {
  try {
    assertPublicJwk(publicJwk);
    const key = await importPublicVerifyKey(publicJwk);
    const data = utf8ToBytes(canonicalText);
    const sig = base64UrlToBytes(signatureB64u);
    if (sig.length !== 64) {
      return false;
    }
    const dataBuf = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
    const sigBuf = sig.buffer.slice(sig.byteOffset, sig.byteOffset + sig.byteLength) as ArrayBuffer;
    return await globalThis.crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      sigBuf,
      dataBuf
    );
  } catch {
    return false;
  }
}

export async function verifyCanonicalObject(
  publicJwk: PublicEcJwk,
  payload: unknown,
  signatureB64u: string
): Promise<boolean> {
  return verifyCanonicalString(publicJwk, canonicalizeJson(payload), signatureB64u);
}

export function generateSecureNonce(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export function generateRandomId(prefix: string, byteLength = 8): string {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  return `${prefix}-${bytesToHex(bytes).toUpperCase()}`;
}

export async function computeAuditHash(
  prevHash: string,
  fields: {
    eventId: string;
    programmeId: string;
    editionId?: string;
    actorUid: string;
    actionType: string;
    objectType: string;
    objectId: string;
    result: string;
    summary: string;
  }
): Promise<string> {
  const canonical = canonicalizeJson({
    domain: DOMAIN_TAGS.AUDIT_EVENT,
    prevHash,
    ...fields,
  });
  return sha256Hex(canonical);
}

export function shortFingerprint(hex: string): string {
  const clean = hex.toUpperCase();
  if (clean.length <= 16) return clean;
  return `${clean.slice(0, 8)}…${clean.slice(-8)}`;
}
