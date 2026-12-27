import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { z } from 'zod';
import { canonicalizeJson, sha256Hex } from './src/lib/canonical.ts';
import {
  DOMAIN_TAGS,
  assertPublicJwk,
  computePublicKeyFingerprint,
  importPrivateSigningKey,
  sanitizePublicJwk,
  signCanonicalString,
  verifyCanonicalString,
  type PublicEcJwk,
} from './src/lib/crypto.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction =
  process.env.NODE_ENV === 'production' ||
  (Boolean(process.env.RENDER) && fs.existsSync(path.resolve(__dirname, 'dist', 'index.html')));

// Load Firebase project ID from public client config if present (never contains secrets)
let firebaseProjectId = process.env.FIREBASE_PROJECT_ID || '';
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    if (typeof parsed.projectId === 'string') {
      firebaseProjectId = parsed.projectId;
    }
  }
} catch {
  // Ignore config read errors
}

// HMAC secret for stateless challenge integrity (in-memory random fallback per session)
const CHALLENGE_HMAC_SECRET =
  process.env.CHALLENGE_HMAC_SECRET && process.env.CHALLENGE_HMAC_SECRET.length >= 16
    ? process.env.CHALLENGE_HMAC_SECRET
    : crypto.randomBytes(32).toString('hex');

// Single-use nonce consumption map (stores nonce -> consumedAt ms)
const consumedChallenges = new Map<string, number>();

// Optional server-side Certificate Authority signing key (loaded strictly from process.env)
interface ServerIssuerState {
  configured: boolean;
  keyId: string | null;
  publicJwk: PublicEcJwk | null;
  fingerprint: string | null;
  privateKey: CryptoKey | null;
  loadError: string | null;
}

const serverIssuer: ServerIssuerState = {
  configured: false,
  keyId: null,
  publicJwk: null,
  fingerprint: null,
  privateKey: null,
  loadError: null,
};

function parseIssuerPrivateJwk(rawInput: string): JsonWebKey {
  let candidate = rawInput
    .replace(/^\uFEFF/, '')
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .trim();

  // Strip optional "PRIVATE:" label if copied directly from generator output
  candidate = candidate.replace(/^PRIVATE\s*:\s*/i, '').trim();

  // Strip matching surrounding quotes (e.g. from .env formatting)
  if (
    candidate.length >= 2 &&
    ((candidate.startsWith('"') && candidate.endsWith('"')) ||
      (candidate.startsWith("'") && candidate.endsWith("'")))
  ) {
    candidate = candidate.slice(1, -1).trim();
  }

  // Handle escaped JSON quotes like {\"kty\":\"EC\",...}
  if (candidate.includes('\\"')) {
    candidate = candidate.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  }

  // Attempt direct JSON parse (supporting double-encoded JSON string)
  const tryParse = (text: string): unknown => {
    const first = JSON.parse(text);
    return typeof first === 'string' ? JSON.parse(first) : first;
  };

  try {
    const parsed = tryParse(candidate);
    if (parsed && typeof parsed === 'object') return parsed as JsonWebKey;
  } catch {
    // Fall through to base64 attempt
  }

  // Support base64 / base64url encoded JWK JSON
  try {
    const normalized = candidate.replace(/-/g, '+').replace(/_/g, '/');
    const decoded = Buffer.from(normalized, 'base64').toString('utf8').trim();
    if (decoded.startsWith('{')) {
      const parsed = tryParse(decoded);
      if (parsed && typeof parsed === 'object') return parsed as JsonWebKey;
    }
  } catch {
    // Fall through to explicit error
  }

  throw new Error(
    'ISSUER_PRIVATE_JWK could not be parsed as valid JSON. Re-paste the exact single-line PRIVATE JSON output from generate-keys.mjs (must start with { and end with }, containing "kty":"EC", "crv":"P-256", "x", "y", and "d").'
  );
}

async function initServerIssuer() {
  const raw = process.env.ISSUER_PRIVATE_JWK?.trim();
  if (!raw) return;
  try {
    const jwk = parseIssuerPrivateJwk(raw);
    if (jwk.kty !== 'EC' || jwk.crv !== 'P-256' || typeof jwk.d !== 'string') {
      serverIssuer.loadError =
        'ISSUER_PRIVATE_JWK must be a valid EC P-256 private JWK containing "kty":"EC", "crv":"P-256", "x", "y", and "d".';
      console.warn(serverIssuer.loadError);
      return;
    }
    const privateKey = await importPrivateSigningKey(jwk, false);
    const publicJwk = sanitizePublicJwk({
      kty: 'EC',
      crv: 'P-256',
      x: String(jwk.x || '').replace(/\s+/g, '').replace(/=+$/, ''),
      y: String(jwk.y || '').replace(/\s+/g, '').replace(/=+$/, ''),
    });
    const fingerprint = await computePublicKeyFingerprint(publicJwk);
    const keyId =
      process.env.ISSUER_KEY_ID?.trim() ||
      `IZ-CA-${fingerprint.slice(0, 8).toUpperCase()}`;
    serverIssuer.configured = true;
    serverIssuer.keyId = keyId;
    serverIssuer.publicJwk = publicJwk;
    serverIssuer.fingerprint = fingerprint;
    serverIssuer.privateKey = privateKey;
    serverIssuer.loadError = null;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    serverIssuer.loadError = msg;
    console.warn('ISSUER_PRIVATE_JWK not loaded:', msg);
  }
}

// ─── Firebase ID Token Verification (via Google Public SecureToken JWKS) ────
interface JwkCache {
  keys: Array<JsonWebKey & { kid?: string }>;
  expiresAt: number;
}
let jwkCache: JwkCache = { keys: [], expiresAt: 0 };

async function getGoogleSecureTokenKeys(): Promise<Array<JsonWebKey & { kid?: string }>> {
  const now = Date.now();
  if (jwkCache.keys.length > 0 && now < jwkCache.expiresAt) {
    return jwkCache.keys;
  }
  const resp = await fetch(
    'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Unable to fetch Firebase public verification keys.');
  }
  const body = (await resp.json()) as { keys?: Array<JsonWebKey & { kid?: string }> };
  const keys = body.keys ?? [];
  jwkCache = { keys, expiresAt: now + 5 * 60 * 1000 };
  return keys;
}

interface VerifiedCaller {
  uid: string;
  email: string;
  emailVerified: boolean;
}

function decodeBase64UrlJson(segment: string): Record<string, unknown> {
  const norm = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = norm + '='.repeat((4 - (norm.length % 4)) % 4);
  return JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as Record<string, unknown>;
}

async function verifyFirebaseIdToken(authHeader?: string): Promise<VerifiedCaller | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const header = decodeBase64UrlJson(parts[0]);
    const payload = decodeBase64UrlJson(parts[1]);

    if (header.alg !== 'RS256' || typeof header.kid !== 'string') return null;
    if (!firebaseProjectId) return null;

    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.aud !== firebaseProjectId) return null;
    if (payload.iss !== `https://securetoken.google.com/${firebaseProjectId}`) return null;
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
    if (typeof payload.sub !== 'string' || !payload.sub) return null;

    const keys = await getGoogleSecureTokenKeys();
    const match = keys.find((k) => k.kid === header.kid);
    if (!match) return null;

    const keyObj = crypto.createPublicKey({ key: match as crypto.JsonWebKey, format: 'jwk' });
    const sigBuf = Buffer.from(
      parts[2].replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (parts[2].length % 4)) % 4),
      'base64'
    );
    const valid = crypto.verify(
      'RSA-SHA256',
      Buffer.from(`${parts[0]}.${parts[1]}`, 'utf8'),
      keyObj,
      sigBuf
    );
    if (!valid) return null;

    return {
      uid: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : '',
      emailVerified: payload.email_verified === true,
    };
  } catch {
    return null;
  }
}

interface AuthedRequest extends Request {
  caller?: VerifiedCaller;
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const caller = await verifyFirebaseIdToken(req.headers.authorization);
  if (!caller || !caller.emailVerified) {
    res.status(401).json({ error: 'Authentication with a verified email account is required.' });
    return;
  }
  req.caller = caller;
  next();
}

function hmacSign(value: string): string {
  return crypto.createHmac('sha256', CHALLENGE_HMAC_SECRET).update(value).digest('base64url');
}

function timingSafeMatch(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

// ─── Schemas ────────────────────────────────────────────────────────────────
const PublicJwkSchema = z.object({
  kty: z.literal('EC'),
  crv: z.literal('P-256'),
  x: z.string().min(32).max(80),
  y: z.string().min(32).max(80),
  use: z.literal('sig').optional(),
  alg: z.literal('ES256').optional(),
  ext: z.boolean().optional(),
  key_ops: z.array(z.string()).optional(),
});

const PopChallengeSchema = z.object({
  participantId: z.string().regex(/^[a-zA-Z0-9_-]{3,64}$/),
  keyId: z.string().regex(/^[a-zA-Z0-9_-]{3,80}$/),
  editionId: z.string().regex(/^EDITION-[0-9]{3}$/),
  purpose: z.string().min(3).max(80).default('key_possession'),
});

const PopVerifySchema = z.object({
  serverToken: z.string().min(10).max(2048),
  signature: z.string().min(20).max(512),
  publicJwk: PublicJwkSchema,
  participantId: z.string().regex(/^[a-zA-Z0-9_-]{3,64}$/),
  keyId: z.string().regex(/^[a-zA-Z0-9_-]{3,80}$/),
  editionId: z.string().regex(/^EDITION-[0-9]{3}$/),
});

const CertVerifySchema = z.object({
  canonicalPayload: z.string().min(10).max(4096),
  issuerSignature: z.string().min(20).max(512),
  issuerPublicJwk: PublicJwkSchema,
});

const ConnectionVerifySchema = z.object({
  canonicalPayload: z.string().min(10).max(4096),
  signatureA: z.string().min(20).max(512),
  publicJwkA: PublicJwkSchema,
  signatureB: z.string().min(20).max(512),
  publicJwkB: PublicJwkSchema,
});

const CertSignSchema = z.object({
  certificateId: z.string().regex(/^[a-zA-Z0-9_-]{3,64}$/),
  programmeId: z.string().min(3).max(64),
  editionId: z.string().regex(/^EDITION-[0-9]{3}$/),
  participantId: z.string().regex(/^[a-zA-Z0-9_-]{3,64}$/),
  participantFingerprint: z.string().min(16).max(128),
  certificateType: z.string().min(3).max(80),
  claims: z.array(z.string().min(3).max(240)).min(1).max(10),
  replacesCertificateId: z.string().max(64).optional(),
});

async function startServer() {
  await initServerIssuer();

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));

  // Baseline security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    next();
  });

  // ── Public Health & Issuer Status ─────────────────────────────────────────
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'IDENTITY//ZERO',
      caMode: serverIssuer.configured ? 'server' : 'offline',
      firebaseProjectConfigured: Boolean(firebaseProjectId),
    });
  });

  app.get('/api/issuer/status', (_req, res) => {
    res.json({
      serverSigningConfigured: serverIssuer.configured,
      mode: serverIssuer.configured ? 'server' : 'offline',
      keyId: serverIssuer.keyId,
      publicJwk: serverIssuer.publicJwk,
      fingerprint: serverIssuer.fingerprint,
      note: serverIssuer.configured
        ? 'Protected server-side ECDSA P-256 signing key loaded from environment.'
        : serverIssuer.loadError ||
          'No ISSUER_PRIVATE_JWK configured on server. Use the integrated Offline CA Signing workflow or set ISSUER_PRIVATE_JWK in server environment secrets.',
    });
  });

  // ── Proof-of-Possession Challenge Issuance ────────────────────────────────
  app.post('/api/pop/challenge', requireAuth, async (req: AuthedRequest, res) => {
    const parsed = PopChallengeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid challenge request parameters.' });
      return;
    }

    const { participantId, keyId, editionId, purpose } = parsed.data;
    const challengeId = `CHL-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    const nonce = crypto.randomBytes(32).toString('hex'); // 256 bits
    const issuedAt = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString(); // 10 minutes

    const challengePayload = {
      domain: DOMAIN_TAGS.POP_CHALLENGE,
      challengeId,
      editionId,
      expiresAt,
      issuedAt,
      keyId,
      nonce,
      participantId,
      purpose,
      uid: req.caller!.uid,
    };
    const canonicalPayload = canonicalizeJson(challengePayload);
    const payloadHash = await sha256Hex(canonicalPayload);
    const encodedPayload = Buffer.from(canonicalPayload, 'utf8').toString('base64url');
    const tokenMac = hmacSign(encodedPayload);
    const serverToken = `${encodedPayload}.${tokenMac}`;

    res.json({
      challengeId,
      nonce,
      issuedAt,
      expiresAt,
      purpose,
      editionId,
      keyId,
      participantId,
      canonicalPayload,
      payloadHash,
      serverToken,
    });
  });

  // ── Proof-of-Possession Signature Verification & Atomic Consumption ───────
  app.post('/api/pop/verify', requireAuth, async (req: AuthedRequest, res) => {
    const parsed = PopVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid proof-of-possession verification payload.' });
      return;
    }

    const { serverToken, signature, publicJwk, participantId, keyId, editionId } = parsed.data;
    const dotIdx = serverToken.indexOf('.');
    if (dotIdx <= 0) {
      res.status(400).json({ error: 'Malformed challenge token.' });
      return;
    }

    const encodedPayload = serverToken.slice(0, dotIdx);
    const providedMac = serverToken.slice(dotIdx + 1);
    const expectedMac = hmacSign(encodedPayload);
    if (!timingSafeMatch(providedMac, expectedMac)) {
      res.status(403).json({ error: 'Challenge integrity verification failed.' });
      return;
    }

    let challenge: Record<string, unknown>;
    let canonicalPayload: string;
    try {
      canonicalPayload = Buffer.from(encodedPayload, 'base64url').toString('utf8');
      challenge = JSON.parse(canonicalPayload) as Record<string, unknown>;
    } catch {
      res.status(400).json({ error: 'Unable to parse challenge payload.' });
      return;
    }

    if (challenge.domain !== DOMAIN_TAGS.POP_CHALLENGE) {
      res.status(400).json({ error: 'Challenge domain separation tag mismatch.' });
      return;
    }
    if (
      challenge.uid !== req.caller!.uid ||
      challenge.participantId !== participantId ||
      challenge.keyId !== keyId ||
      challenge.editionId !== editionId
    ) {
      res.status(403).json({ error: 'Challenge binding mismatch for account, participant, key, or edition.' });
      return;
    }

    const expiresMs = Date.parse(String(challenge.expiresAt || ''));
    if (!Number.isFinite(expiresMs) || expiresMs < Date.now()) {
      res.status(410).json({ error: 'Challenge has expired. Generate a fresh challenge.' });
      return;
    }

    const challengeId = String(challenge.challengeId || '');
    if (!challengeId || consumedChallenges.has(challengeId)) {
      res.status(409).json({ error: 'Challenge has already been consumed (replay blocked).' });
      return;
    }

    try {
      assertPublicJwk(publicJwk);
    } catch (e) {
      res.status(400).json({ error: e instanceof Error ? e.message : 'Invalid public key.' });
      return;
    }

    const ok = await verifyCanonicalString(publicJwk as PublicEcJwk, canonicalPayload, signature);
    if (!ok) {
      res.status(422).json({
        verified: false,
        error: 'ECDSA P-256 signature verification failed for this challenge and public key.',
      });
      return;
    }

    // Atomically mark consumed after cryptographic verification passes
    consumedChallenges.set(challengeId, Date.now());
    const verifiedAt = new Date().toISOString();
    const fingerprint = await computePublicKeyFingerprint(publicJwk as PublicEcJwk);
    const receiptId = `RCP-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
    const receiptDigest = await sha256Hex(
      canonicalizeJson({ challengeId, keyId, participantId, fingerprint, verifiedAt, receiptId })
    );

    res.json({
      verified: true,
      challengeId,
      receiptId,
      receiptDigest,
      fingerprint,
      verifiedAt,
      verifierMode: 'server-ecdsa-p256',
    });
  });

  // ── Independent Certificate Signature Verification ────────────────────────
  app.post('/api/certificates/verify', async (req, res) => {
    const parsed = CertVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid certificate verification request.' });
      return;
    }
    const { canonicalPayload, issuerSignature, issuerPublicJwk } = parsed.data;
    const valid = await verifyCanonicalString(
      issuerPublicJwk as PublicEcJwk,
      canonicalPayload,
      issuerSignature
    );
    const issuerFingerprint = await computePublicKeyFingerprint(issuerPublicJwk as PublicEcJwk);
    res.json({
      signatureValid: valid,
      issuerFingerprint,
      checkedAt: new Date().toISOString(),
    });
  });

  // ── Mutual Connection Dual-Signature Verification ─────────────────────────
  app.post('/api/connections/verify', async (req, res) => {
    const parsed = ConnectionVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid connection verification request.' });
      return;
    }
    const { canonicalPayload, signatureA, publicJwkA, signatureB, publicJwkB } = parsed.data;
    const [validA, validB] = await Promise.all([
      verifyCanonicalString(publicJwkA as PublicEcJwk, canonicalPayload, signatureA),
      verifyCanonicalString(publicJwkB as PublicEcJwk, canonicalPayload, signatureB),
    ]);
    res.json({
      validA,
      validB,
      bothValid: validA && validB,
      checkedAt: new Date().toISOString(),
    });
  });

  // ── Server-Side Certificate Authority Signing (Env-Configured Only) ───────
  app.post('/api/certificates/sign', requireAuth, async (req: AuthedRequest, res) => {
    if (!serverIssuer.configured || !serverIssuer.privateKey || !serverIssuer.keyId) {
      res.status(503).json({
        error:
          'Server CA signing key (ISSUER_PRIVATE_JWK) is not configured. Use the integrated Offline CA Signing workflow or configure ISSUER_PRIVATE_JWK in server secrets.',
      });
      return;
    }

    // Only verified owner/super-admin email or explicitly granted server allowlist may invoke server CA signing
    const allowedSigners = (process.env.CA_SIGNER_EMAILS || 'santa2d43@gmail.com')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (!allowedSigners.includes(req.caller!.email.toLowerCase())) {
      res.status(403).json({ error: 'Caller is not authorized to invoke server CA signing.' });
      return;
    }

    const parsed = CertSignSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid certificate payload fields.' });
      return;
    }

    const issuedAt = new Date().toISOString();
    const payload = {
      domain: DOMAIN_TAGS.CERTIFICATE,
      certificateId: parsed.data.certificateId,
      certificateType: parsed.data.certificateType,
      claims: parsed.data.claims,
      editionId: parsed.data.editionId,
      issuedAt,
      issuerKeyId: serverIssuer.keyId,
      participantFingerprint: parsed.data.participantFingerprint,
      participantId: parsed.data.participantId,
      programmeId: parsed.data.programmeId,
      replacesCertificateId: parsed.data.replacesCertificateId || null,
    };
    const canonicalPayload = canonicalizeJson(payload);
    const issuerSignature = await signCanonicalString(serverIssuer.privateKey, canonicalPayload);

    res.json({
      canonicalPayload,
      issuerSignature,
      issuerKeyId: serverIssuer.keyId,
      issuerFingerprint: serverIssuer.fingerprint,
      issuedAt,
      issuanceMode: 'server',
    });
  });

  // ── Vite Dev Middleware / Production Static Assets ────────────────────────
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`IDENTITY//ZERO server running on http://0.0.0.0:${PORT} (CA mode: ${serverIssuer.configured ? 'server' : 'offline'})`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
