import type { PublicEcJwk } from '../lib/crypto';

export type UserRole = 'participant' | 'organizer' | 'ca' | 'super_admin';

export type EditionStatus =
  | 'planned'
  | 'applications-open'
  | 'registration-closed'
  | 'in-progress'
  | 'completed'
  | 'archived'
  | 'cancelled';

export interface CeremonyStageDef {
  number: number;
  title: string;
  description: string;
}

export const CEREMONY_STAGES: CeremonyStageDef[] = [
  { number: 1, title: 'Opening & Origin', description: 'Project introduction, ethical charter, and educational disclaimer.' },
  { number: 2, title: 'Registration & Consent', description: 'Participant check-in, eligibility review, and data-minimization consent.' },
  { number: 3, title: 'Key Generation', description: 'On-device ECDSA P-256 key creation and public JWK registration.' },
  { number: 4, title: 'Proof of Possession', description: 'Single-use cryptographic challenge signed locally and verified by backend.' },
  { number: 5, title: 'Review & Issuance', description: 'Organizer review and CA-signed certificate issuance.' },
  { number: 6, title: 'QR Identity Exchange', description: 'Consent-based QR discovery and mutually signed connections.' },
  { number: 7, title: 'Registry & Audit Review', description: 'Public revocation check and hash-chained audit verification.' },
  { number: 8, title: 'Closing & Archive', description: 'Edition summary publication and downloadable archive report.' },
];

export const PROGRAMME_ID = 'IZ-PROG-001';

export const INDEPENDENT_DISCLAIMER =
  'IDENTITY//ZERO is an independent student-led educational initiative. It is NOT operated, endorsed, or affiliated with ICANN, IANA, Verisign, or the DNS root-zone Key Signing Ceremony. Certificates attest strictly to the cryptographic and programme claims explicitly listed on each record.';

export const OPEN_DOOR_STATEMENT =
  'IDENTITY//ZERO welcomes new participants throughout its four-year programme. Every edition is an opportunity for new students to learn about cryptographic identity, digital trust, and consent-based identity exchange. Previous participants may support newcomers and preserve the educational legacy.';

export const DEFAULT_EDITIONS_TEMPLATE = Array.from({ length: 16 }, (_, idx) => {
  const num = idx + 1;
  const programmeYear = Math.floor(idx / 4) + 1;
  const quarter = (idx % 4) + 1;
  const editionId = `EDITION-${String(num).padStart(3, '0')}`;
  return {
    editionId,
    programmeId: PROGRAMME_ID,
    programmeYear,
    quarter,
    title: `Edition ${String(num).padStart(3, '0')}`,
    summary:
      num === 1
        ? 'Inaugural cryptographic identity ceremony. Initial cohort target: 6–10 participants establishing programme continuity.'
        : `Programme Year ${programmeYear}, Quarter ${quarter} ceremony. Open to new students and returning participants.`,
    status: (num === 1 ? 'applications-open' : 'planned') as EditionStatus,
    currentStage: num === 1 ? 2 : 1,
    targetParticipants: num === 1 ? 10 : 12,
    registrationOpensAt: '',
    registrationClosesAt: '',
    ceremonyDate: '',
    endDate: '',
    locationNote: 'To be configured by organizer',
    isPublic: true,
  };
});

export interface ProgrammeDoc {
  programmeId: string;
  name: string;
  motto: string;
  tagline: string;
  disclaimer?: string;
  contactEmail?: string;
  teamDescription?: string;
  retentionPolicy?: string;
  activeEditionId: string;
  totalYears: number;
  editionsPerYear: number;
  updatedAt?: unknown;
}

export interface EditionDoc {
  editionId: string;
  programmeId: string;
  programmeYear: number;
  quarter: number;
  title: string;
  summary?: string;
  status: EditionStatus;
  currentStage: number;
  targetParticipants: number;
  registrationOpensAt?: string;
  registrationClosesAt?: string;
  ceremonyDate?: string;
  endDate?: string;
  locationNote?: string;
  isPublic: boolean;
  updatedAt?: unknown;
}

export interface RoleDoc {
  uid: string;
  role: UserRole;
  label?: string;
  assignedByUid: string;
  updatedAt?: unknown;
}

export interface UserDoc {
  uid: string;
  email: string;
  displayName: string;
  participantId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ParticipantDoc {
  participantId: string;
  ownerUid: string;
  displayName: string;
  department?: string;
  institution?: string;
  bio?: string;
  learningAreas?: string;
  publicVisible: boolean;
  allowConnections: boolean;
  eligibilityStatus: 'unreviewed' | 'eligible' | 'restricted';
  firstEditionId: string;
  editionIds: string[];
  activeKeyId?: string;
  activeFingerprint?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ApplicationDoc {
  applicationId: string;
  applicantUid: string;
  participantId: string;
  editionId: string;
  displayName: string;
  department?: string;
  institution?: string;
  motivation: string;
  learningAreas?: string;
  consentAcknowledged: boolean;
  isReturning?: boolean;
  status: 'pending' | 'approved' | 'invited' | 'waitlisted' | 'declined';
  reviewerNotes?: string;
  reviewedByUid?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PublicKeyDoc {
  keyId: string;
  participantId: string;
  ownerUid: string;
  editionId: string;
  algorithm: 'ECDSA';
  curve: 'P-256';
  hash: 'SHA-256';
  publicJwk: PublicEcJwk;
  fingerprint: string;
  status: 'active' | 'rotated' | 'revoked';
  popStatus: 'unverified' | 'verified';
  popVerifiedAt?: string;
  popReceiptId?: string;
  revocationReason?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ChallengeDoc {
  challengeId: string;
  participantId: string;
  ownerUid: string;
  keyId: string;
  editionId: string;
  purpose: string;
  nonce: string;
  payloadHash: string;
  serverToken?: string;
  expiresAt: string;
  status: 'issued' | 'consumed' | 'expired' | 'failed';
  receiptId?: string;
  verifierMode?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface IssuerKeyDoc {
  keyId: string;
  label: string;
  algorithm: 'ECDSA';
  curve: 'P-256';
  hash: 'SHA-256';
  publicJwk: PublicEcJwk;
  fingerprint: string;
  mode: 'server' | 'offline';
  status: 'active' | 'retired' | 'revoked';
  publishedByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CertificateDoc {
  certificateId: string;
  programmeId: string;
  editionId: string;
  participantId: string;
  ownerUid: string;
  recipientDisplayName: string;
  keyId: string;
  participantFingerprint: string;
  certificateType: string;
  claims: string[];
  canonicalPayload: string;
  issuerKeyId: string;
  issuerSignature: string;
  issuanceMode: 'server' | 'offline';
  status: 'valid' | 'revoked' | 'superseded';
  replacesCertificateId?: string;
  revocationRef?: string;
  disclaimer: string;
  issuedAt: string;
  issuedByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ConnectionDoc {
  connectionId: string;
  editionId: string;
  participantAId: string;
  participantAUid: string;
  participantADisplayName: string;
  participantAKeyId: string;
  participantAFingerprint: string;
  participantBId: string;
  participantBUid: string;
  participantBDisplayName: string;
  participantBKeyId?: string;
  participantBFingerprint?: string;
  purpose: string;
  consentStatement: string;
  canonicalPayload: string;
  signatureA: string;
  signatureB?: string;
  status: 'pending_b' | 'mutual' | 'declined' | 'blocked' | 'removed';
  expiresAt: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RevocationDoc {
  revocationId: string;
  targetType: 'key' | 'certificate' | 'issuerKey';
  targetId: string;
  editionId?: string;
  reason: string;
  revokedByUid: string;
  effectiveAt: string;
  createdAt?: unknown;
}

export interface AuditEventDoc {
  eventId: string;
  programmeId: string;
  editionId?: string;
  actorUid: string;
  actorLabel: string;
  actionType: string;
  objectType: string;
  objectId: string;
  result: 'success' | 'denied' | 'failed';
  summary: string;
  prevHash: string;
  eventHash: string;
  isPublic: boolean;
  createdAt?: unknown;
}

export interface ExchangeCodeDoc {
  codeId: string;
  participantId: string;
  ownerUid: string;
  displayName: string;
  editionId: string;
  keyId: string;
  fingerprint: string;
  expiresAt: string;
  createdAt?: unknown;
}

export interface DeletionRequestDoc {
  requestId: string;
  requesterUid: string;
  participantId: string;
  scope: 'profile' | 'applications' | 'full_account';
  reason: string;
  status: 'open' | 'in_review' | 'completed' | 'declined';
  createdAt?: unknown;
  updatedAt?: unknown;
}
