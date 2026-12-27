import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  isSafeHttpUrl,
  normalizeSafeUrl,
  socialPairId,
  socialRequestId,
  type ContactExchangeDoc,
  type ParticipantEditionDoc,
  type SocialConnectionDoc,
  type SocialConnectionState,
  type SocialProfileDoc,
  type SocialProjectDoc,
  type SocialQrTokenDoc,
  type SocialRequestDoc,
  type SocialVisibility,
} from '../types/social';

/**
 * Generates an opaque, cryptographically random identifier using Web Crypto.
 * Never embeds emails, UIDs, or private keys.
 */
function generateOpaqueId(prefix: string, byteLength = 8): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return `${prefix}-${hex}`;
}

/**
 * Formats Firestore errors thrown by handleFirestoreError into user-readable text.
 */
export function formatSocialError(err: unknown, fallback = 'Operation failed.'): string {
  if (!(err instanceof Error)) return fallback;
  try {
    const parsed = JSON.parse(err.message) as { error?: string; operationType?: string; path?: string };
    if (parsed && typeof parsed.error === 'string') {
      if (parsed.error.toLowerCase().includes('missing or insufficient permissions')) {
        return `Access denied for ${parsed.path || 'this record'}. Ensure your account is signed in with a verified email and permitted to view or edit it.`;
      }
      return parsed.error;
    }
  } catch {
    // Plain Error message
  }
  return err.message || fallback;
}

function assertSafeUrl(raw: string, label: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (!isSafeHttpUrl(trimmed)) {
    throw new Error(`${label} must start with https:// or http:// (unsafe URL schemes are blocked).`);
  }
  return normalizeSafeUrl(trimmed);
}

// ─── Social Profile & QR Identity ────────────────────────────────────────────

export async function fetchSocialProfile(uid: string): Promise<SocialProfileDoc | null> {
  const path = `socialProfiles/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'socialProfiles', uid));
    if (!snap.exists()) return null;
    return snap.data() as SocialProfileDoc;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

/**
 * Ensures the signed-in participant has a SOCIAL//LINK profile document
 * initialized with conservative privacy defaults:
 *   discoverable: false, visibility: 'private', socialVisibility: 'connections'
 */
export async function ensureSocialProfile(input: {
  uid: string;
  participantId: string;
  displayName: string;
  organization?: string;
  bio?: string;
}): Promise<SocialProfileDoc> {
  const existing = await fetchSocialProfile(input.uid).catch(() => null);
  if (existing) return existing;

  const qrToken = generateOpaqueId('SLQR', 8);
  const safeName = (input.displayName || 'Participant').trim().slice(0, 80) || 'Participant';
  const profilePath = `socialProfiles/${input.uid}`;
  const tokenPath = `socialQrTokens/${qrToken}`;

  const profileData: Record<string, unknown> = {
    uid: input.uid,
    participantId: input.participantId,
    displayName: safeName,
    avatarUrl: '',
    bio: (input.bio || '').trim().slice(0, 500),
    organization: (input.organization || '').trim().slice(0, 120),
    skills: [],
    interests: [],
    expertise: [],
    linkedin: '',
    instagram: '',
    github: '',
    snapchat: '',
    portfolio: '',
    achievements: [],
    discoverable: false,
    visibility: 'private' as SocialVisibility,
    socialVisibility: 'connections' as SocialVisibility,
    qrToken,
    profileCompleted: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'socialProfiles', input.uid), profileData);
    batch.set(doc(db, 'socialQrTokens', qrToken), {
      tokenId: qrToken,
      ownerUid: input.uid,
      participantId: input.participantId,
      active: true,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    const created = await fetchSocialProfile(input.uid);
    if (!created) {
      throw new Error('Created profile could not be loaded.');
    }
    return created;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${profilePath} + ${tokenPath}`);
  }
}

export interface SocialProfilePatch {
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
}

export async function saveSocialProfile(uid: string, patch: SocialProfilePatch): Promise<SocialProfileDoc> {
  const displayName = patch.displayName.trim().slice(0, 80);
  if (!displayName) {
    throw new Error('Display name is required.');
  }

  const avatarUrl = assertSafeUrl(patch.avatarUrl, 'Avatar URL').slice(0, 320);
  const linkedin = assertSafeUrl(patch.linkedin, 'LinkedIn URL').slice(0, 240);
  const instagram = assertSafeUrl(patch.instagram, 'Instagram URL').slice(0, 240);
  const github = assertSafeUrl(patch.github, 'GitHub URL').slice(0, 240);
  const portfolio = assertSafeUrl(patch.portfolio, 'Portfolio URL').slice(0, 240);

  const bio = patch.bio.trim().slice(0, 500);
  const organization = patch.organization.trim().slice(0, 120);
  const snapchat = patch.snapchat.trim().slice(0, 120);
  const skills = patch.skills.slice(0, 20);
  const interests = patch.interests.slice(0, 20);
  const expertise = patch.expertise.slice(0, 10);
  const achievements = patch.achievements.slice(0, 12);
  const profileCompleted = Boolean(displayName && (bio || skills.length > 0 || organization));

  const path = `socialProfiles/${uid}`;
  try {
    await updateDoc(doc(db, 'socialProfiles', uid), {
      displayName,
      avatarUrl,
      bio,
      organization,
      skills,
      interests,
      expertise,
      linkedin,
      instagram,
      github,
      snapchat,
      portfolio,
      achievements,
      discoverable: Boolean(patch.discoverable),
      visibility: patch.visibility,
      socialVisibility: patch.socialVisibility,
      profileCompleted,
      updatedAt: serverTimestamp(),
    });
    const updated = await fetchSocialProfile(uid);
    if (!updated) throw new Error('Profile not found after update.');
    return updated;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

/**
 * Rotates the opaque QR token while keeping permanent participantId untouched.
 * Marks the previous token inactive so previously printed/shared QR codes stop resolving.
 */
export async function regenerateSocialQrToken(input: {
  uid: string;
  participantId: string;
  oldTokenId: string;
}): Promise<string> {
  const newTokenId = generateOpaqueId('SLQR', 8);
  const path = `socialQrTokens/${newTokenId}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'socialQrTokens', newTokenId), {
      tokenId: newTokenId,
      ownerUid: input.uid,
      participantId: input.participantId,
      active: true,
      createdAt: serverTimestamp(),
    });
    if (input.oldTokenId) {
      const oldRef = doc(db, 'socialQrTokens', input.oldTokenId);
      batch.update(oldRef, { active: false });
    }
    batch.update(doc(db, 'socialProfiles', input.uid), {
      qrToken: newTokenId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return newTokenId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export type ResolveQrResult =
  | {
      status: 'ok';
      token: SocialQrTokenDoc;
      profile: SocialProfileDoc;
      isSelf: boolean;
      isConnected: boolean;
    }
  | {
      status: 'invalid' | 'revoked' | 'private';
      message: string;
      participantId?: string;
      ownerUid?: string;
    };

/**
 * Resolves an opaque SLQR token into a permitted participant profile.
 * Strictly respects owner-controlled visibility and revoked tokens.
 */
export async function resolveSocialQrToken(
  tokenId: string,
  viewerUid: string,
  viewerIsStaff: boolean
): Promise<ResolveQrResult> {
  const cleanToken = tokenId.trim().toUpperCase();
  if (!/^SLQR-[A-Z0-9]{8,32}$/.test(cleanToken)) {
    return { status: 'invalid', message: 'Invalid or malformed QR identity token.' };
  }

  let tokenDoc: SocialQrTokenDoc | null = null;
  try {
    const snap = await getDoc(doc(db, 'socialQrTokens', cleanToken));
    if (!snap.exists()) {
      return { status: 'invalid', message: 'No participant identity matches this QR token.' };
    }
    tokenDoc = snap.data() as SocialQrTokenDoc;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `socialQrTokens/${cleanToken}`);
  }

  if (!tokenDoc.active) {
    return {
      status: 'revoked',
      message: 'This QR code has been regenerated and deactivated by its owner. Ask the participant to share their current QR code.',
    };
  }

  const isSelf = tokenDoc.ownerUid === viewerUid;
  let isConnected = false;
  if (!isSelf) {
    try {
      const connSnap = await getDoc(doc(db, 'socialConnections', socialPairId(viewerUid, tokenDoc.ownerUid)));
      isConnected = connSnap.exists();
    } catch {
      isConnected = false;
    }
  }

  try {
    const profSnap = await getDoc(doc(db, 'socialProfiles', tokenDoc.ownerUid));
    if (!profSnap.exists()) {
      return {
        status: 'private',
        message: 'This participant has not yet published a SOCIAL//LINK profile.',
        participantId: tokenDoc.participantId,
        ownerUid: tokenDoc.ownerUid,
      };
    }
    const profile = profSnap.data() as SocialProfileDoc;
    return {
      status: 'ok',
      token: tokenDoc,
      profile,
      isSelf,
      isConnected,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (msg.includes('permission') && !viewerIsStaff) {
      return {
        status: 'private',
        message: 'This participant has set their profile visibility to private or connections-only.',
        participantId: tokenDoc.participantId,
        ownerUid: tokenDoc.ownerUid,
      };
    }
    handleFirestoreError(err, OperationType.GET, `socialProfiles/${tokenDoc.ownerUid}`);
  }
}

// ─── DISCOVER//ZERO ──────────────────────────────────────────────────────────

/**
 * Fetches only participants who explicitly opted in to discovery
 * AND set their profile visibility to 'participants'.
 */
export async function fetchDiscoverableProfiles(): Promise<SocialProfileDoc[]> {
  const path = 'socialProfiles';
  try {
    const q = query(
      collection(db, 'socialProfiles'),
      where('discoverable', '==', true),
      where('visibility', '==', 'participants'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as SocialProfileDoc)
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

// ─── PROJECT//VAULT ──────────────────────────────────────────────────────────

export async function fetchOwnProjects(ownerUid: string): Promise<SocialProjectDoc[]> {
  const path = 'socialProjects';
  try {
    const q = query(
      collection(db, 'socialProjects'),
      where('ownerUid', '==', ownerUid),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as SocialProjectDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

/**
 * Fetches projects visible to other authenticated participants.
 * Uses visibility == 'participants' filter so Firestore rules authorize the list query.
 */
export async function fetchPublicParticipantProjects(ownerUid: string): Promise<SocialProjectDoc[]> {
  const path = 'socialProjects';
  try {
    const q = query(
      collection(db, 'socialProjects'),
      where('ownerUid', '==', ownerUid),
      where('visibility', '==', 'participants'),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as SocialProjectDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export interface ProjectInput {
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
}

export async function createSocialProject(input: ProjectInput): Promise<SocialProjectDoc> {
  const title = input.title.trim().slice(0, 120);
  const description = input.description.trim().slice(0, 2000);
  if (!title) throw new Error('Project title is required.');
  if (!description) throw new Error('Project description is required.');

  const projectId = generateOpaqueId('PRJ', 8);
  const githubUrl = assertSafeUrl(input.githubUrl, 'GitHub URL').slice(0, 300);
  const liveUrl = assertSafeUrl(input.liveUrl, 'Live URL').slice(0, 300);

  const data: Record<string, unknown> = {
    projectId,
    ownerUid: input.ownerUid,
    participantId: input.participantId,
    title,
    shortDescription: input.shortDescription.trim().slice(0, 240),
    description,
    category: (input.category || 'Open Source').trim().slice(0, 80),
    technologies: input.technologies.slice(0, 15),
    githubUrl,
    liveUrl,
    visibility: input.visibility,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'socialProjects', projectId), data);
    const snap = await getDoc(doc(db, 'socialProjects', projectId));
    return snap.data() as SocialProjectDoc;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `socialProjects/${projectId}`);
  }
}

export async function updateSocialProject(
  projectId: string,
  patch: Omit<ProjectInput, 'ownerUid' | 'participantId'>
): Promise<SocialProjectDoc> {
  const title = patch.title.trim().slice(0, 120);
  const description = patch.description.trim().slice(0, 2000);
  if (!title) throw new Error('Project title is required.');
  if (!description) throw new Error('Project description is required.');

  const githubUrl = assertSafeUrl(patch.githubUrl, 'GitHub URL').slice(0, 300);
  const liveUrl = assertSafeUrl(patch.liveUrl, 'Live URL').slice(0, 300);

  const path = `socialProjects/${projectId}`;
  try {
    await updateDoc(doc(db, 'socialProjects', projectId), {
      title,
      shortDescription: patch.shortDescription.trim().slice(0, 240),
      description,
      category: (patch.category || 'Open Source').trim().slice(0, 80),
      technologies: patch.technologies.slice(0, 15),
      githubUrl,
      liveUrl,
      visibility: patch.visibility,
      updatedAt: serverTimestamp(),
    });
    const snap = await getDoc(doc(db, 'socialProjects', projectId));
    return snap.data() as SocialProjectDoc;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteSocialProject(projectId: string): Promise<void> {
  const path = `socialProjects/${projectId}`;
  try {
    await deleteDoc(doc(db, 'socialProjects', projectId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ─── Connections & Mutual Approval Requests ──────────────────────────────────

export async function fetchMySocialRequests(uid: string): Promise<SocialRequestDoc[]> {
  const path = 'socialRequests';
  try {
    const [sentSnap, receivedSnap] = await Promise.all([
      getDocs(query(collection(db, 'socialRequests'), where('senderUid', '==', uid), limit(100))),
      getDocs(query(collection(db, 'socialRequests'), where('receiverUid', '==', uid), limit(100))),
    ]);
    const map = new Map<string, SocialRequestDoc>();
    for (const d of sentSnap.docs) {
      map.set(d.id, d.data() as SocialRequestDoc);
    }
    for (const d of receivedSnap.docs) {
      map.set(d.id, d.data() as SocialRequestDoc);
    }
    return Array.from(map.values());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchMySocialConnections(uid: string): Promise<SocialConnectionDoc[]> {
  const path = 'socialConnections';
  try {
    const q = query(
      collection(db, 'socialConnections'),
      where('participantUids', 'array-contains', uid),
      limit(150)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as SocialConnectionDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export function deriveConnectionState(
  myUid: string,
  targetUid: string,
  requests: SocialRequestDoc[],
  connections: SocialConnectionDoc[]
): { state: SocialConnectionState; request?: SocialRequestDoc; connection?: SocialConnectionDoc } {
  const pair = socialPairId(myUid, targetUid);
  const connection = connections.find((c) => c.connectionId === pair);
  if (connection) return { state: 'CONNECTED', connection };

  const incoming = requests.find((r) => r.senderUid === targetUid && r.receiverUid === myUid && r.status === 'pending');
  if (incoming) return { state: 'REQUEST_RECEIVED', request: incoming };

  const outgoing = requests.find((r) => r.senderUid === myUid && r.receiverUid === targetUid);
  if (outgoing) {
    if (outgoing.status === 'pending') return { state: 'REQUEST_SENT', request: outgoing };
    if (outgoing.status === 'accepted') return { state: 'CONNECTED', request: outgoing };
    if (outgoing.status === 'rejected') return { state: 'REJECTED', request: outgoing };
    if (outgoing.status === 'withdrawn') return { state: 'WITHDRAWN', request: outgoing };
  }

  return { state: 'NONE' };
}

export async function sendSocialRequest(input: {
  senderUid: string;
  senderParticipantId: string;
  senderDisplayName: string;
  receiverUid: string;
  receiverParticipantId: string;
  receiverDisplayName: string;
  note?: string;
}): Promise<SocialRequestDoc> {
  if (input.senderUid === input.receiverUid) {
    throw new Error('You cannot send a connection request to yourself.');
  }

  const requestId = socialRequestId(input.senderUid, input.receiverUid);
  const reqRef = doc(db, 'socialRequests', requestId);
  const connRef = doc(db, 'socialConnections', socialPairId(input.senderUid, input.receiverUid));
  const cleanNote = (input.note || '').trim().slice(0, 300);

  try {
    const existingConn = await getDoc(connRef).catch(() => null);
    if (existingConn?.exists()) {
      throw new Error('You are already connected with this participant.');
    }

    const existingReq = await getDoc(reqRef).catch(() => null);
    if (existingReq?.exists()) {
      const data = existingReq.data() as SocialRequestDoc;
      if (data.status === 'pending') {
        throw new Error('A connection request is already pending.');
      }
      if (data.status === 'accepted') {
        throw new Error('This request was already accepted.');
      }
      // Re-send after withdrawn or rejected (allowed by Firestore rules)
      await updateDoc(reqRef, {
        status: 'pending',
        note: cleanNote,
        updatedAt: serverTimestamp(),
      });
      const updated = await getDoc(reqRef);
      return updated.data() as SocialRequestDoc;
    }

    await setDoc(reqRef, {
      requestId,
      senderUid: input.senderUid,
      senderParticipantId: input.senderParticipantId,
      senderDisplayName: input.senderDisplayName.slice(0, 80),
      receiverUid: input.receiverUid,
      receiverParticipantId: input.receiverParticipantId,
      receiverDisplayName: input.receiverDisplayName.slice(0, 80),
      status: 'pending',
      note: cleanNote,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const created = await getDoc(reqRef);
    return created.data() as SocialRequestDoc;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `socialRequests/${requestId}`);
  }
}

/**
 * Atomically approves a pending incoming request and creates the deterministic
 * mutual connection document so duplicates and race conditions are impossible.
 */
export async function acceptSocialRequest(req: SocialRequestDoc): Promise<SocialConnectionDoc> {
  const pairId = socialPairId(req.senderUid, req.receiverUid);
  const reqRef = doc(db, 'socialRequests', req.requestId);
  const connRef = doc(db, 'socialConnections', pairId);

  const firstIsSender = req.senderUid < req.receiverUid;
  const participantUids: [string, string] = firstIsSender
    ? [req.senderUid, req.receiverUid]
    : [req.receiverUid, req.senderUid];
  const participantIds: [string, string] = firstIsSender
    ? [req.senderParticipantId, req.receiverParticipantId]
    : [req.receiverParticipantId, req.senderParticipantId];
  const participantNames: [string, string] = firstIsSender
    ? [req.senderDisplayName, req.receiverDisplayName]
    : [req.receiverDisplayName, req.senderDisplayName];

  try {
    await runTransaction(db, async (tx) => {
      const reqSnap = await tx.get(reqRef);
      if (!reqSnap.exists()) {
        throw new Error('Connection request no longer exists.');
      }
      const current = reqSnap.data() as SocialRequestDoc;
      if (current.status !== 'pending') {
        throw new Error(`Request is already ${current.status}.`);
      }
      const connSnap = await tx.get(connRef);
      tx.update(reqRef, {
        status: 'accepted',
        updatedAt: serverTimestamp(),
      });
      if (!connSnap.exists()) {
        tx.set(connRef, {
          connectionId: pairId,
          participantUids,
          participantIds,
          participantNames,
          createdAt: serverTimestamp(),
        });
      }
    });
    const created = await getDoc(connRef);
    return created.data() as SocialConnectionDoc;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `socialConnections/${pairId}`);
  }
}

export async function rejectSocialRequest(requestId: string): Promise<void> {
  const path = `socialRequests/${requestId}`;
  try {
    await updateDoc(doc(db, 'socialRequests', requestId), {
      status: 'rejected',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function withdrawSocialRequest(requestId: string): Promise<void> {
  const path = `socialRequests/${requestId}`;
  try {
    await updateDoc(doc(db, 'socialRequests', requestId), {
      status: 'withdrawn',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function removeSocialConnection(connectionId: string): Promise<void> {
  const path = `socialConnections/${connectionId}`;
  try {
    await deleteDoc(doc(db, 'socialConnections', connectionId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ─── CONTACT//EXCHANGE (Explicit Consent Only) ───────────────────────────────

export async function fetchContactExchanges(uid: string): Promise<ContactExchangeDoc[]> {
  const path = 'contactExchanges';
  try {
    const [sentSnap, recvSnap] = await Promise.all([
      getDocs(query(collection(db, 'contactExchanges'), where('senderUid', '==', uid), limit(100))),
      getDocs(query(collection(db, 'contactExchanges'), where('receiverUid', '==', uid), limit(100))),
    ]);
    const map = new Map<string, ContactExchangeDoc>();
    for (const d of sentSnap.docs) map.set(d.id, d.data() as ContactExchangeDoc);
    for (const d of recvSnap.docs) map.set(d.id, d.data() as ContactExchangeDoc);
    return Array.from(map.values());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function shareContactInfo(input: {
  connectionId: string;
  senderUid: string;
  senderParticipantId: string;
  senderDisplayName: string;
  receiverUid: string;
  sharedEmail: string;
  sharedHandle: string;
  note: string;
}): Promise<ContactExchangeDoc> {
  if (!input.sharedEmail.trim() && !input.sharedHandle.trim()) {
    throw new Error('Provide an email address or handle to share.');
  }
  const exchangeId = generateOpaqueId('CEX', 8);
  const path = `contactExchanges/${exchangeId}`;
  try {
    await setDoc(doc(db, 'contactExchanges', exchangeId), {
      exchangeId,
      connectionId: input.connectionId,
      senderUid: input.senderUid,
      senderParticipantId: input.senderParticipantId,
      senderDisplayName: input.senderDisplayName.slice(0, 80),
      receiverUid: input.receiverUid,
      sharedEmail: input.sharedEmail.trim().slice(0, 180),
      sharedHandle: input.sharedHandle.trim().slice(0, 160),
      note: input.note.trim().slice(0, 300),
      createdAt: serverTimestamp(),
    });
    const created = await getDoc(doc(db, 'contactExchanges', exchangeId));
    return created.data() as ContactExchangeDoc;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteContactExchange(exchangeId: string): Promise<void> {
  const path = `contactExchanges/${exchangeId}`;
  try {
    await deleteDoc(doc(db, 'contactExchanges', exchangeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ─── EDITION//HISTORY ────────────────────────────────────────────────────────

export async function fetchMyParticipantEditions(uid: string): Promise<ParticipantEditionDoc[]> {
  const path = 'participantEditions';
  try {
    const q = query(
      collection(db, 'participantEditions'),
      where('participantUid', '==', uid),
      limit(32)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as ParticipantEditionDoc)
      .sort((a, b) => a.editionNumber - b.editionNumber);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export function getPeerFromConnection(conn: SocialConnectionDoc, myUid: string): {
  uid: string;
  participantId: string;
  displayName: string;
} {
  const idx = conn.participantUids[0] === myUid ? 1 : 0;
  return {
    uid: conn.participantUids[idx],
    participantId: conn.participantIds[idx],
    displayName: conn.participantNames[idx],
  };
}
