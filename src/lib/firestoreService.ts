import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type Query,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from './firebase';
import { computeAuditHash, generateRandomId } from './crypto';
import {
  DEFAULT_EDITIONS_TEMPLATE,
  INDEPENDENT_DISCLAIMER,
  PROGRAMME_ID,
  type ApplicationDoc,
  type AuditEventDoc,
  type CertificateDoc,
  type ChallengeDoc,
  type ConnectionDoc,
  type DeletionRequestDoc,
  type EditionDoc,
  type ExchangeCodeDoc,
  type IssuerKeyDoc,
  type ParticipantDoc,
  type ProgrammeDoc,
  type PublicKeyDoc,
  type RevocationDoc,
  type RoleDoc,
  type UserDoc,
  type UserRole,
} from '../types/domain';

export const BOOTSTRAP_ADMIN_EMAIL = 'santa2d43@gmail.com';

export async function logAuditEvent(input: {
  editionId?: string;
  actorLabel: string;
  actionType: string;
  objectType: string;
  objectId: string;
  result: 'success' | 'denied' | 'failed';
  summary: string;
  isPublic?: boolean;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  try {
    let prevHash = '0'.repeat(64);
    try {
      const latestSnap = await getDocs(
        query(collection(db, 'auditEvents'), where('isPublic', '==', true), limit(5))
      );
      if (!latestSnap.empty) {
        const docs = latestSnap.docs.map((d) => d.data() as AuditEventDoc);
        prevHash = docs[docs.length - 1]?.eventHash || prevHash;
      }
    } catch {
      // Fall back to genesis prevHash if read unavailable
    }
    const eventId = generateRandomId('AUD', 8);
    const eventHash = await computeAuditHash(prevHash, {
      eventId,
      programmeId: PROGRAMME_ID,
      editionId: input.editionId,
      actorUid: uid,
      actionType: input.actionType,
      objectType: input.objectType,
      objectId: input.objectId,
      result: input.result,
      summary: input.summary.slice(0, 320),
    });
    const docData: Record<string, unknown> = {
      eventId,
      programmeId: PROGRAMME_ID,
      actorUid: uid,
      actorLabel: input.actorLabel.slice(0, 120),
      actionType: input.actionType.slice(0, 80),
      objectType: input.objectType.slice(0, 64),
      objectId: input.objectId.slice(0, 120),
      result: input.result,
      summary: input.summary.slice(0, 320),
      prevHash,
      eventHash,
      isPublic: Boolean(input.isPublic),
      createdAt: serverTimestamp(),
    };
    if (input.editionId) {
      docData.editionId = input.editionId;
    }
    await setDoc(doc(db, 'auditEvents', eventId), docData);
  } catch (err) {
    console.warn('Audit log write skipped:', err instanceof Error ? err.message : String(err));
  }
}

export async function initializeProgrammeAndEditions(actorLabel: string): Promise<void> {
  const path = 'programmes';
  try {
    const batch = writeBatch(db);
    const progRef = doc(db, 'programmes', PROGRAMME_ID);
    batch.set(progRef, {
      programmeId: PROGRAMME_ID,
      name: 'IDENTITY//ZERO',
      motto: 'ESTABLISH · VERIFY · ATTEST · CONNECT',
      tagline: 'Your identity. Your keys. Your legacy.',
      disclaimer: INDEPENDENT_DISCLAIMER,
      contactEmail: 'contact@identityzero.edu.example',
      teamDescription: 'Independent student-led programme committee overseeing quarterly cryptographic identity ceremonies across four programme years.',
      retentionPolicy: 'Minimum personal metadata is retained for programme continuity. Private keys never leave participant devices. Account deletion requests are reviewed while preserving non-PII public revocation references.',
      activeEditionId: 'EDITION-001',
      totalYears: 4,
      editionsPerYear: 4,
      updatedAt: serverTimestamp(),
    });
    for (const ed of DEFAULT_EDITIONS_TEMPLATE) {
      batch.set(doc(db, 'editions', ed.editionId), {
        ...ed,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    await logAuditEvent({
      editionId: 'EDITION-001',
      actorLabel,
      actionType: 'programme.initialize',
      objectType: 'programme',
      objectId: PROGRAMME_ID,
      result: 'success',
      summary: 'Initialized IDENTITY//ZERO four-year programme and EDITION-001 through EDITION-016.',
      isPublic: true,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchProgramme(): Promise<ProgrammeDoc | null> {
  try {
    const snap = await getDoc(doc(db, 'programmes', PROGRAMME_ID));
    return snap.exists() ? (snap.data() as ProgrammeDoc) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `programmes/${PROGRAMME_ID}`);
  }
}

export async function updateProgrammeConfig(
  updates: Partial<ProgrammeDoc>,
  actorLabel: string
): Promise<void> {
  const path = `programmes/${PROGRAMME_ID}`;
  try {
    const safe: Record<string, unknown> = {
      programmeId: PROGRAMME_ID,
      name: updates.name ?? 'IDENTITY//ZERO',
      motto: updates.motto ?? 'ESTABLISH · VERIFY · ATTEST · CONNECT',
      tagline: updates.tagline ?? 'Your identity. Your keys. Your legacy.',
      activeEditionId: updates.activeEditionId ?? 'EDITION-001',
      totalYears: updates.totalYears ?? 4,
      editionsPerYear: updates.editionsPerYear ?? 4,
      updatedAt: serverTimestamp(),
    };
    if (updates.disclaimer !== undefined) safe.disclaimer = updates.disclaimer.slice(0, 600);
    if (updates.contactEmail !== undefined) safe.contactEmail = updates.contactEmail.slice(0, 160);
    if (updates.teamDescription !== undefined) safe.teamDescription = updates.teamDescription.slice(0, 500);
    if (updates.retentionPolicy !== undefined) safe.retentionPolicy = updates.retentionPolicy.slice(0, 600);
    await setDoc(doc(db, 'programmes', PROGRAMME_ID), safe);
    await logAuditEvent({
      actorLabel,
      actionType: 'programme.update',
      objectType: 'programme',
      objectId: PROGRAMME_ID,
      result: 'success',
      summary: 'Updated programme configuration and governance metadata.',
      isPublic: true,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchEditions(includePrivate = false): Promise<EditionDoc[]> {
  try {
    const q = includePrivate
      ? query(collection(db, 'editions'), limit(20))
      : query(collection(db, 'editions'), where('isPublic', '==', true), limit(20));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as EditionDoc)
      .sort((a, b) => a.editionId.localeCompare(b.editionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'editions');
  }
}

export async function saveEdition(edition: EditionDoc, actorLabel: string): Promise<void> {
  const path = `editions/${edition.editionId}`;
  try {
    await setDoc(doc(db, 'editions', edition.editionId), {
      editionId: edition.editionId,
      programmeId: PROGRAMME_ID,
      programmeYear: edition.programmeYear,
      quarter: edition.quarter,
      title: edition.title.slice(0, 120),
      summary: (edition.summary || '').slice(0, 800),
      status: edition.status,
      currentStage: Math.max(1, Math.min(8, Math.round(edition.currentStage))),
      targetParticipants: Math.max(1, Math.min(5000, Math.round(edition.targetParticipants))),
      registrationOpensAt: (edition.registrationOpensAt || '').slice(0, 40),
      registrationClosesAt: (edition.registrationClosesAt || '').slice(0, 40),
      ceremonyDate: (edition.ceremonyDate || '').slice(0, 40),
      endDate: (edition.endDate || '').slice(0, 40),
      locationNote: (edition.locationNote || '').slice(0, 160),
      isPublic: Boolean(edition.isPublic),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      editionId: edition.editionId,
      actorLabel,
      actionType: 'edition.update',
      objectType: 'edition',
      objectId: edition.editionId,
      result: 'success',
      summary: `Updated ${edition.editionId} (status: ${edition.status}, stage: ${edition.currentStage}/8).`,
      isPublic: edition.isPublic,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchUserRole(uid: string, email?: string | null, emailVerified?: boolean): Promise<UserRole> {
  if (emailVerified && email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
    return 'super_admin';
  }
  try {
    const snap = await getDoc(doc(db, 'roles', uid));
    if (snap.exists()) {
      return (snap.data() as RoleDoc).role;
    }
    return 'participant';
  } catch {
    return 'participant';
  }
}

export async function ensureUserAndParticipant(user: {
  uid: string;
  email: string | null;
  displayName: string | null;
}): Promise<{ userDoc: UserDoc; participant: ParticipantDoc }> {
  const userRef = doc(db, 'users', user.uid);
  try {
    const existingSnap = await getDoc(userRef);
    if (existingSnap.exists()) {
      const userDoc = existingSnap.data() as UserDoc;
      const partSnap = await getDoc(doc(db, 'participants', userDoc.participantId));
      if (partSnap.exists()) {
        return { userDoc, participant: partSnap.data() as ParticipantDoc };
      }
      const newPart: ParticipantDoc = {
        participantId: userDoc.participantId,
        ownerUid: user.uid,
        displayName: (user.displayName || 'Student Participant').slice(0, 80),
        publicVisible: false,
        allowConnections: true,
        eligibilityStatus: 'unreviewed',
        firstEditionId: 'EDITION-001',
        editionIds: ['EDITION-001'],
      };
      await setDoc(doc(db, 'participants', newPart.participantId), {
        ...newPart,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { userDoc, participant: newPart };
    }

    const participantId = generateRandomId('IZP', 6);
    const displayName = (user.displayName || 'Student Participant').slice(0, 80);
    const userDoc: UserDoc = {
      uid: user.uid,
      email: (user.email || '').slice(0, 180),
      displayName,
      participantId,
    };
    const participant: ParticipantDoc = {
      participantId,
      ownerUid: user.uid,
      displayName,
      department: '',
      institution: '',
      bio: '',
      learningAreas: '',
      publicVisible: false,
      allowConnections: true,
      eligibilityStatus: 'unreviewed',
      firstEditionId: 'EDITION-001',
      editionIds: ['EDITION-001'],
    };
    await setDoc(userRef, {
      ...userDoc,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'participants', participantId), {
      ...participant,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { userDoc, participant };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
  }
}

export async function updateParticipantProfile(
  participantId: string,
  patch: Partial<ParticipantDoc>
): Promise<void> {
  const path = `participants/${participantId}`;
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.displayName !== undefined) clean.displayName = patch.displayName.slice(0, 80);
    if (patch.department !== undefined) clean.department = patch.department.slice(0, 100);
    if (patch.institution !== undefined) clean.institution = patch.institution.slice(0, 120);
    if (patch.bio !== undefined) clean.bio = patch.bio.slice(0, 400);
    if (patch.learningAreas !== undefined) clean.learningAreas = patch.learningAreas.slice(0, 240);
    if (patch.publicVisible !== undefined) clean.publicVisible = Boolean(patch.publicVisible);
    if (patch.allowConnections !== undefined) clean.allowConnections = Boolean(patch.allowConnections);
    if (patch.activeKeyId !== undefined) clean.activeKeyId = patch.activeKeyId.slice(0, 80);
    if (patch.activeFingerprint !== undefined) clean.activeFingerprint = patch.activeFingerprint.slice(0, 128);
    if (patch.editionIds !== undefined) clean.editionIds = patch.editionIds.slice(0, 16);
    if (patch.eligibilityStatus !== undefined) clean.eligibilityStatus = patch.eligibilityStatus;
    await updateDoc(doc(db, 'participants', participantId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchAllParticipants(isStaffView: boolean): Promise<ParticipantDoc[]> {
  try {
    const q = isStaffView
      ? query(collection(db, 'participants'), limit(100))
      : query(collection(db, 'participants'), where('publicVisible', '==', true), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ParticipantDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'participants');
  }
}

export async function submitApplication(input: {
  applicantUid: string;
  participantId: string;
  editionId: string;
  displayName: string;
  department: string;
  institution: string;
  motivation: string;
  learningAreas: string;
  consentAcknowledged: boolean;
  isReturning: boolean;
}): Promise<string> {
  const applicationId = generateRandomId('APP', 6);
  const path = `applications/${applicationId}`;
  try {
    await setDoc(doc(db, 'applications', applicationId), {
      applicationId,
      applicantUid: input.applicantUid,
      participantId: input.participantId,
      editionId: input.editionId,
      displayName: input.displayName.slice(0, 80),
      department: input.department.slice(0, 100),
      institution: input.institution.slice(0, 120),
      motivation: input.motivation.slice(0, 800),
      learningAreas: input.learningAreas.slice(0, 240),
      consentAcknowledged: Boolean(input.consentAcknowledged),
      isReturning: Boolean(input.isReturning),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      editionId: input.editionId,
      actorLabel: input.displayName,
      actionType: 'application.submit',
      objectType: 'application',
      objectId: applicationId,
      result: 'success',
      summary: `Submitted application for ${input.editionId}.`,
      isPublic: false,
    });
    return applicationId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchMyApplications(uid: string): Promise<ApplicationDoc[]> {
  try {
    const q = query(collection(db, 'applications'), where('applicantUid', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ApplicationDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'applications');
  }
}

export async function fetchAllApplications(): Promise<ApplicationDoc[]> {
  try {
    const q = query(collection(db, 'applications'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ApplicationDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'applications');
  }
}

export async function reviewApplication(
  applicationId: string,
  status: ApplicationDoc['status'],
  reviewerNotes: string,
  reviewerUid: string,
  actorLabel: string,
  editionId: string
): Promise<void> {
  const path = `applications/${applicationId}`;
  try {
    await updateDoc(doc(db, 'applications', applicationId), {
      status,
      reviewerNotes: reviewerNotes.slice(0, 400),
      reviewedByUid: reviewerUid,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      editionId,
      actorLabel,
      actionType: 'application.review',
      objectType: 'application',
      objectId: applicationId,
      result: 'success',
      summary: `Set application ${applicationId} status to ${status}.`,
      isPublic: false,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function registerPublicKey(key: Omit<PublicKeyDoc, 'createdAt' | 'updatedAt'>): Promise<void> {
  const path = `keys/${key.keyId}`;
  try {
    await setDoc(doc(db, 'keys', key.keyId), {
      ...key,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'participants', key.participantId), {
      activeKeyId: key.keyId,
      activeFingerprint: key.fingerprint,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchKeysForParticipant(participantId: string): Promise<PublicKeyDoc[]> {
  try {
    const q = query(collection(db, 'keys'), where('participantId', '==', participantId), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as PublicKeyDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'keys');
  }
}

export async function fetchAllPublicKeys(): Promise<PublicKeyDoc[]> {
  try {
    const snap = await getDocs(query(collection(db, 'keys'), limit(100)));
    return snap.docs.map((d) => d.data() as PublicKeyDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'keys');
  }
}

export async function updateKeyStatus(
  keyId: string,
  status: 'rotated' | 'revoked',
  reason: string,
  editionId: string,
  actorLabel: string
): Promise<void> {
  const path = `keys/${keyId}`;
  try {
    await updateDoc(doc(db, 'keys', keyId), {
      status,
      revocationReason: reason.slice(0, 240),
      updatedAt: serverTimestamp(),
    });
    if (status === 'revoked') {
      const revocationId = generateRandomId('REV', 6);
      await setDoc(doc(db, 'revocations', revocationId), {
        revocationId,
        targetType: 'key',
        targetId: keyId,
        editionId,
        reason: reason.slice(0, 300),
        revokedByUid: auth.currentUser?.uid || '',
        effectiveAt: new Date().toISOString(),
        createdAt: serverTimestamp(),
      });
    }
    await logAuditEvent({
      editionId,
      actorLabel,
      actionType: `key.${status}`,
      objectType: 'key',
      objectId: keyId,
      result: 'success',
      summary: `Key ${keyId} marked as ${status}.`,
      isPublic: true,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordKeyPopVerified(
  keyId: string,
  receiptId: string,
  verifiedAt: string
): Promise<void> {
  const path = `keys/${keyId}`;
  try {
    await updateDoc(doc(db, 'keys', keyId), {
      popStatus: 'verified',
      popReceiptId: receiptId,
      popVerifiedAt: verifiedAt,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveChallengeRecord(ch: Omit<ChallengeDoc, 'createdAt' | 'updatedAt'>): Promise<void> {
  const path = `challenges/${ch.challengeId}`;
  try {
    await setDoc(doc(db, 'challenges', ch.challengeId), {
      ...ch,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function consumeChallengeRecord(
  challengeId: string,
  status: 'consumed' | 'expired' | 'failed',
  receiptId?: string,
  verifierMode?: string
): Promise<void> {
  const path = `challenges/${challengeId}`;
  try {
    const patch: Record<string, unknown> = {
      status,
      updatedAt: serverTimestamp(),
    };
    if (receiptId) patch.receiptId = receiptId;
    if (verifierMode) patch.verifierMode = verifierMode;
    await updateDoc(doc(db, 'challenges', challengeId), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchMyChallenges(uid: string): Promise<ChallengeDoc[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'challenges'), where('ownerUid', '==', uid), limit(30))
    );
    return snap.docs.map((d) => d.data() as ChallengeDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'challenges');
  }
}

export async function fetchIssuerKeys(): Promise<IssuerKeyDoc[]> {
  try {
    const snap = await getDocs(query(collection(db, 'issuerKeys'), limit(30)));
    return snap.docs.map((d) => d.data() as IssuerKeyDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'issuerKeys');
  }
}

export async function publishIssuerKey(
  key: Omit<IssuerKeyDoc, 'createdAt' | 'updatedAt'>,
  actorLabel: string
): Promise<void> {
  const path = `issuerKeys/${key.keyId}`;
  try {
    await setDoc(doc(db, 'issuerKeys', key.keyId), {
      ...key,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      actorLabel,
      actionType: 'issuer_key.publish',
      objectType: 'issuerKey',
      objectId: key.keyId,
      result: 'success',
      summary: `Published CA public verification key ${key.keyId} (${key.mode} mode).`,
      isPublic: true,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function issueCertificateRecord(
  cert: Omit<CertificateDoc, 'createdAt' | 'updatedAt'>,
  actorLabel: string
): Promise<void> {
  const path = `certificates/${cert.certificateId}`;
  try {
    await setDoc(doc(db, 'certificates', cert.certificateId), {
      ...cert,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      editionId: cert.editionId,
      actorLabel,
      actionType: 'certificate.issue',
      objectType: 'certificate',
      objectId: cert.certificateId,
      result: 'success',
      summary: `Issued ${cert.certificateType} certificate ${cert.certificateId} for ${cert.participantId}.`,
      isPublic: true,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function revokeCertificate(
  certificateId: string,
  editionId: string,
  reason: string,
  actorLabel: string
): Promise<void> {
  const revocationId = generateRandomId('REV', 6);
  try {
    await setDoc(doc(db, 'revocations', revocationId), {
      revocationId,
      targetType: 'certificate',
      targetId: certificateId,
      editionId,
      reason: reason.slice(0, 300),
      revokedByUid: auth.currentUser?.uid || '',
      effectiveAt: new Date().toISOString(),
      createdAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'certificates', certificateId), {
      status: 'revoked',
      revocationRef: revocationId,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      editionId,
      actorLabel,
      actionType: 'certificate.revoke',
      objectType: 'certificate',
      objectId: certificateId,
      result: 'success',
      summary: `Revoked certificate ${certificateId} (ref: ${revocationId}).`,
      isPublic: true,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `certificates/${certificateId}`);
  }
}

export async function fetchCertificateById(certificateId: string): Promise<CertificateDoc | null> {
  try {
    const snap = await getDoc(doc(db, 'certificates', certificateId.trim()));
    return snap.exists() ? (snap.data() as CertificateDoc) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `certificates/${certificateId}`);
  }
}

export async function fetchPublicCertificates(): Promise<CertificateDoc[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'certificates'),
        where('status', 'in', ['valid', 'revoked', 'superseded']),
        limit(100)
      )
    );
    return snap.docs.map((d) => d.data() as CertificateDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'certificates');
  }
}

export async function fetchRevocations(): Promise<RevocationDoc[]> {
  try {
    const snap = await getDocs(query(collection(db, 'revocations'), limit(100)));
    return snap.docs.map((d) => d.data() as RevocationDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'revocations');
  }
}

export async function createExchangeCode(
  code: Omit<ExchangeCodeDoc, 'createdAt'>
): Promise<void> {
  const path = `exchangeCodes/${code.codeId}`;
  try {
    await setDoc(doc(db, 'exchangeCodes', code.codeId), {
      ...code,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function resolveExchangeCode(codeId: string): Promise<ExchangeCodeDoc | null> {
  const clean = codeId.trim().toUpperCase();
  if (!/^[A-Z0-9_-]{4,64}$/.test(clean)) return null;
  try {
    const snap = await getDoc(doc(db, 'exchangeCodes', clean));
    return snap.exists() ? (snap.data() as ExchangeCodeDoc) : null;
  } catch {
    return null;
  }
}

export async function createConnectionRequest(
  conn: Omit<ConnectionDoc, 'createdAt' | 'updatedAt'>
): Promise<void> {
  const path = `connections/${conn.connectionId}`;
  try {
    await setDoc(doc(db, 'connections', conn.connectionId), {
      ...conn,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function approveConnectionAsB(
  connectionId: string,
  participantBKeyId: string,
  participantBFingerprint: string,
  signatureB: string
): Promise<void> {
  const path = `connections/${connectionId}`;
  try {
    await updateDoc(doc(db, 'connections', connectionId), {
      status: 'mutual',
      participantBKeyId,
      participantBFingerprint,
      signatureB,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateConnectionStatus(
  connectionId: string,
  status: 'declined' | 'removed' | 'blocked'
): Promise<void> {
  const path = `connections/${connectionId}`;
  try {
    await updateDoc(doc(db, 'connections', connectionId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchConnectionsForUser(uid: string): Promise<ConnectionDoc[]> {
  try {
    const [asA, asB] = await Promise.all([
      getDocs(query(collection(db, 'connections'), where('participantAUid', '==', uid), limit(50))),
      getDocs(query(collection(db, 'connections'), where('participantBUid', '==', uid), limit(50))),
    ]);
    const map = new Map<string, ConnectionDoc>();
    asA.docs.forEach((d) => map.set(d.id, d.data() as ConnectionDoc));
    asB.docs.forEach((d) => map.set(d.id, d.data() as ConnectionDoc));
    return Array.from(map.values());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'connections');
  }
}

export async function fetchAllConnectionsAdmin(): Promise<ConnectionDoc[]> {
  try {
    const snap = await getDocs(query(collection(db, 'connections'), limit(100)));
    return snap.docs.map((d) => d.data() as ConnectionDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'connections');
  }
}

export async function fetchAuditEvents(publicOnly: boolean): Promise<AuditEventDoc[]> {
  try {
    const q = publicOnly
      ? query(collection(db, 'auditEvents'), where('isPublic', '==', true), limit(100))
      : query(collection(db, 'auditEvents'), orderBy('eventId', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AuditEventDoc);
  } catch {
    const fallback = publicOnly
      ? query(collection(db, 'auditEvents'), where('isPublic', '==', true), limit(100))
      : query(collection(db, 'auditEvents'), limit(100));
    const snap = await getDocs(fallback);
    return snap.docs.map((d) => d.data() as AuditEventDoc);
  }
}

export async function fetchRoles(): Promise<RoleDoc[]> {
  try {
    const snap = await getDocs(query(collection(db, 'roles'), limit(100)));
    return snap.docs.map((d) => d.data() as RoleDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'roles');
  }
}

export async function assignRole(
  uid: string,
  role: UserRole,
  label: string,
  actorUid: string,
  actorLabel: string
): Promise<void> {
  const path = `roles/${uid}`;
  try {
    await setDoc(doc(db, 'roles', uid), {
      uid,
      role,
      label: label.slice(0, 120),
      assignedByUid: actorUid,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      actorLabel,
      actionType: 'role.assign',
      objectType: 'role',
      objectId: uid,
      result: 'success',
      summary: `Assigned role "${role}" to account ${uid}.`,
      isPublic: false,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeRole(uid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'roles', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `roles/${uid}`);
  }
}

export async function createDeletionRequest(
  participantId: string,
  scope: DeletionRequestDoc['scope'],
  reason: string
): Promise<string> {
  const requestId = generateRandomId('DEL', 6);
  const uid = auth.currentUser?.uid || '';
  try {
    await setDoc(doc(db, 'deletionRequests', requestId), {
      requestId,
      requesterUid: uid,
      participantId,
      scope,
      reason: reason.slice(0, 400),
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return requestId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `deletionRequests/${requestId}`);
  }
}

export async function fetchDeletionRequests(isStaffView: boolean): Promise<DeletionRequestDoc[]> {
  const uid = auth.currentUser?.uid;
  try {
    const q = isStaffView
      ? query(collection(db, 'deletionRequests'), limit(50))
      : query(collection(db, 'deletionRequests'), where('requesterUid', '==', uid || ''), limit(20));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as DeletionRequestDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'deletionRequests');
  }
}

export function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number | boolean>>): void {
  const escape = (val: string | number | boolean) => {
    const s = String(val ?? '');
    if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// ─── Super-Admin Fresh Reset & Backup Helpers ───────────────────────────────
export interface ResetParticipantDbOptions {
  currentAdminUid: string;
  currentAdminParticipantId?: string;
  keepOwnAdminRecord: boolean;
  eraseApplications: boolean;
  eraseUsers: boolean;
  eraseCryptoActivity: boolean;
  actorLabel: string;
}

export interface ResetParticipantDbResult {
  participantsDeleted: number;
  applicationsDeleted: number;
  usersDeleted: number;
  keysDeleted: number;
  challengesDeleted: number;
  connectionsDeleted: number;
  exchangeCodesDeleted: number;
  deletionRequestsDeleted: number;
}

async function fetchAllDocsPaged(collectionName: string, pageSize = 250): Promise<QueryDocumentSnapshot[]> {
  const results: QueryDocumentSnapshot[] = [];
  let lastDocId: string | null = null;
  while (true) {
    const colRef = collection(db, collectionName);
    const q: Query = lastDocId
      ? query(colRef, orderBy(documentId()), startAfter(lastDocId), limit(pageSize))
      : query(colRef, orderBy(documentId()), limit(pageSize));
    const snap: QuerySnapshot = await getDocs(q);
    if (snap.empty) break;
    results.push(...snap.docs);
    if (snap.docs.length < pageSize) break;
    lastDocId = snap.docs[snap.docs.length - 1].id;
  }
  return results;
}

async function deleteDocsInBatches(
  collectionName: string,
  shouldDelete: (snap: QueryDocumentSnapshot) => boolean,
  batchSize = 250
): Promise<number> {
  const docs = await fetchAllDocsPaged(collectionName, batchSize);
  const targets = docs.filter(shouldDelete);
  let deleted = 0;
  for (let i = 0; i < targets.length; i += batchSize) {
    const slice = targets.slice(i, i + batchSize);
    const batch = writeBatch(db);
    for (const d of slice) {
      batch.delete(d.ref);
    }
    await batch.commit();
    deleted += slice.length;
  }
  return deleted;
}

export async function exportParticipantsBackupJson(options: {
  includeApplications: boolean;
  includeUsers: boolean;
  includeCryptoActivity: boolean;
}): Promise<{ counts: Record<string, number> }> {
  const payload: Record<string, unknown> = {
    exportedAt: new Date().toISOString(),
    programmeId: PROGRAMME_ID,
    note: 'Pre-reset backup snapshot exported from IDENTITY//ZERO Admin Console.',
  };
  const counts: Record<string, number> = {};

  const participants = (await fetchAllDocsPaged('participants')).map((d) => ({ id: d.id, ...d.data() }));
  payload.participants = participants;
  counts.participants = participants.length;

  if (options.includeApplications) {
    const applications = (await fetchAllDocsPaged('applications')).map((d) => ({ id: d.id, ...d.data() }));
    payload.applications = applications;
    counts.applications = applications.length;
  }

  if (options.includeUsers) {
    const users = (await fetchAllDocsPaged('users')).map((d) => ({ id: d.id, ...d.data() }));
    payload.users = users;
    counts.users = users.length;
  }

  if (options.includeCryptoActivity) {
    for (const col of ['keys', 'challenges', 'connections', 'exchangeCodes', 'deletionRequests'] as const) {
      const items = (await fetchAllDocsPaged(col)).map((d) => ({ id: d.id, ...d.data() }));
      payload[col] = items;
      counts[col] = items.length;
    }
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  downloadJson(`identity-zero-participants-backup-${stamp}.json`, payload);
  return { counts };
}

export async function resetParticipantDatabase(
  options: ResetParticipantDbOptions
): Promise<ResetParticipantDbResult> {
  const result: ResetParticipantDbResult = {
    participantsDeleted: 0,
    applicationsDeleted: 0,
    usersDeleted: 0,
    keysDeleted: 0,
    challengesDeleted: 0,
    connectionsDeleted: 0,
    exchangeCodesDeleted: 0,
    deletionRequestsDeleted: 0,
  };

  try {
    result.participantsDeleted = await deleteDocsInBatches('participants', (d) => {
      if (!options.keepOwnAdminRecord) return true;
      const data = d.data() as Partial<ParticipantDoc>;
      if (data.ownerUid === options.currentAdminUid) return false;
      if (options.currentAdminParticipantId && d.id === options.currentAdminParticipantId) return false;
      return true;
    });

    if (options.eraseApplications) {
      result.applicationsDeleted = await deleteDocsInBatches('applications', () => true);
    }

    if (options.eraseUsers) {
      // Security rules enforce uid != request.auth.uid so the active admin account doc is always preserved
      result.usersDeleted = await deleteDocsInBatches('users', (d) => d.id !== options.currentAdminUid);
    }

    if (options.eraseCryptoActivity) {
      result.keysDeleted = await deleteDocsInBatches('keys', () => true);
      result.challengesDeleted = await deleteDocsInBatches('challenges', () => true);
      result.connectionsDeleted = await deleteDocsInBatches('connections', () => true);
      result.exchangeCodesDeleted = await deleteDocsInBatches('exchangeCodes', () => true);
      result.deletionRequestsDeleted = await deleteDocsInBatches('deletionRequests', () => true);
    }

    await logAuditEvent({
      actorLabel: options.actorLabel,
      actionType: 'database.participants_reset',
      objectType: 'database',
      objectId: 'participants',
      result: 'success',
      summary: `Reset participant database: ${result.participantsDeleted} participants, ${result.applicationsDeleted} apps, ${result.usersDeleted} users, ${result.keysDeleted} keys, ${result.connectionsDeleted} connections erased.`,
      isPublic: false,
    });

    return result;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'participants');
  }
}

