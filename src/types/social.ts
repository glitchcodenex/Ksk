/**
 * IDENTITY//ZERO — SOCIAL//LINK Domain Types & Safe URL Helpers
 * Strictly separated from the cryptographic ceremony key/signing domain.
 */

export type SocialVisibility = 'private' | 'participants' | 'connections';

export type SocialConnectionState =
  | 'NONE'
  | 'REQUEST_SENT'
  | 'REQUEST_RECEIVED'
  | 'CONNECTED'
  | 'REJECTED'
  | 'WITHDRAWN';

export interface SocialProfileDoc {
  uid: string;
  participantId: string;
  displayName: string;
  avatarUrl: string;
  bio: string;
  organization: string;
  skills: string[];
  interests: string[];
  expertise: string[];
  linkedin: string;
  instagram: string;
  github: string;
  snapchat: string;
  portfolio: string;
  achievements: string[];
  discoverable: boolean;
  visibility: SocialVisibility;
  socialVisibility: SocialVisibility;
  qrToken: string;
  profileCompleted: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SocialQrTokenDoc {
  tokenId: string;
  ownerUid: string;
  participantId: string;
  active: boolean;
  createdAt?: unknown;
}

export interface SocialProjectDoc {
  projectId: string;
  ownerUid: string;
  participantId: string;
  title: string;
  shortDescription: string;
  description: string;
  category: string;
  technologies: string[];
  githubUrl: string;
  liveUrl: string;
  visibility: SocialVisibility;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SocialRequestDoc {
  requestId: string;
  senderUid: string;
  senderParticipantId: string;
  senderDisplayName: string;
  receiverUid: string;
  receiverParticipantId: string;
  receiverDisplayName: string;
  status: 'pending' | 'accepted' | 'rejected' | 'withdrawn';
  note: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SocialConnectionDoc {
  connectionId: string;
  participantUids: [string, string];
  participantIds: [string, string];
  participantNames: [string, string];
  createdAt?: unknown;
}

export interface ContactExchangeDoc {
  exchangeId: string;
  connectionId: string;
  senderUid: string;
  senderParticipantId: string;
  senderDisplayName: string;
  receiverUid: string;
  sharedEmail: string;
  sharedHandle: string;
  note: string;
  createdAt?: unknown;
}

export interface ParticipantEditionDoc {
  recordId: string;
  participantUid: string;
  participantId: string;
  editionId: string;
  editionNumber: number;
  programmeYear: number;
  participationStatus: 'enrolled' | 'active' | 'completed' | 'alumni' | 'organizer';
  note: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const SOCIAL_PRODUCTION_ORIGIN = 'https://ksk-cyzd.onrender.com';

export const ALLOWED_QR_HOSTS = new Set<string>([
  'ksk-cyzd.onrender.com',
  'localhost',
  '127.0.0.1',
]);

export const PROJECT_CATEGORIES = [
  'Cryptography & Security',
  'Web & Full-Stack',
  'Systems & Networking',
  'AI & Data',
  'Mobile & IoT',
  'Research & Education',
  'Open Source',
  'Design & Product',
] as const;

export const TECHNICAL_DOMAINS = [
  'Cryptography',
  'DNS & PKI',
  'Web Security',
  'Full-Stack',
  'Cloud & DevOps',
  'Systems',
  'Mobile',
  'AI / ML',
  'Research',
  'Hardware',
] as const;

/**
 * Validates external URLs safely — blocks javascript:, data:, vbscript:, file:, etc.
 * Allows empty string (for optional fields) or strictly http(s):// URLs.
 */
export function isSafeHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function normalizeSafeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (!isSafeHttpUrl(trimmed)) return '';
  return trimmed;
}

export function socialPairId(uidA: string, uidB: string): string {
  return uidA < uidB ? `${uidA}_${uidB}` : `${uidB}_${uidA}`;
}

export function socialRequestId(senderUid: string, receiverUid: string): string {
  return `REQ_${senderUid}_${receiverUid}`;
}

export function parseCsvTags(input: string, maxItems: number, maxLen = 40): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of input.split(',')) {
    const clean = part.trim().slice(0, maxLen);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

/**
 * Builds the canonical QR payload URL containing ONLY the profile route & opaque token.
 * Contains NO auth credentials, NO private data, NO email, and NO cryptographic private key.
 */
export function buildSocialQrPayload(tokenId: string): string {
  const origin =
    typeof window !== 'undefined' && ALLOWED_QR_HOSTS.has(window.location.hostname)
      ? window.location.origin
      : SOCIAL_PRODUCTION_ORIGIN;
  return `${origin}/social/profile/${encodeURIComponent(tokenId)}`;
}

/**
 * Strictly validates a scanned QR string or manually pasted token/URL.
 * Checks allowed domain (when URL), exact /social/profile/ route, and safe opaque token pattern.
 */
export function parseScannedSocialQr(raw: string): { ok: true; tokenId: string } | { ok: false; error: string } {
  const input = raw.trim();
  if (!input) return { ok: false, error: 'Empty QR code or token.' };

  // Direct opaque token fallback (e.g. SLQR-XXXXXXXXXXXX)
  if (/^SLQR-[A-Z0-9]{8,32}$/i.test(input)) {
    return { ok: true, tokenId: input.toUpperCase() };
  }

  try {
    const url = new URL(input);
    const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';
    const hostAllowed = ALLOWED_QR_HOSTS.has(url.hostname) || (Boolean(currentHost) && url.hostname === currentHost);
    if (!hostAllowed) {
      return {
        ok: false,
        error: `Rejected QR code: unrecognized domain "${url.hostname}". Only verified IDENTITY//ZERO domains are permitted.`,
      };
    }
    if (!url.pathname.startsWith('/social/profile/')) {
      return {
        ok: false,
        error: 'Rejected QR code: invalid route. Expected an IDENTITY//ZERO participant profile link.',
      };
    }
    const token = decodeURIComponent(url.pathname.replace('/social/profile/', '').split('/')[0] || '').toUpperCase();
    if (!/^SLQR-[A-Z0-9]{8,32}$/.test(token)) {
      return { ok: false, error: 'Rejected QR code: malformed opaque participant token.' };
    }
    return { ok: true, tokenId: token };
  } catch {
    return {
      ok: false,
      error: 'Invalid QR code format. Scan an IDENTITY//ZERO QR code or paste an SLQR-... token.',
    };
  }
}
