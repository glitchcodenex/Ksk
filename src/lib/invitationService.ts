import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { isSafeHttpUrl } from '../types/social';
import type {
  InvitationAudience,
  InvitationDoc,
  InvitationPlatform,
  InvitationSourceMode,
  InvitationStatus,
  InvitationTone,
} from '../types/invitation';

function generateInvitationId(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return `INV-${hex}`;
}

export async function fetchAllInvitations(): Promise<InvitationDoc[]> {
  const path = 'invitations';
  try {
    const q = query(collection(db, 'invitations'), limit(200));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as InvitationDoc);
    return items.sort((a, b) => {
      const aSec = (a.updatedAt as { seconds?: number } | undefined)?.seconds ?? 0;
      const bSec = (b.updatedAt as { seconds?: number } | undefined)?.seconds ?? 0;
      return bSec - aSec;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export interface SaveInvitationInput {
  invitationId?: string;
  title: string;
  ceremonyId: string;
  ceremonyName: string;
  editionNumber: number;
  programmeYear: number;
  ceremonyDate: string;
  ceremonyTime: string;
  venue: string;
  registrationDeadline: string;
  registrationLink: string;
  organiserName: string;
  additionalInstructions: string;
  platform: InvitationPlatform;
  audience: InvitationAudience;
  tone: InvitationTone;
  templateId: string;
  subject: string;
  message: string;
  sourceMode: InvitationSourceMode;
  recipientLabel: string;
  status: InvitationStatus;
  createdBy: string;
}

function validateAndSanitize(input: SaveInvitationInput) {
  const title = input.title.trim().slice(0, 140);
  const message = input.message.trim().slice(0, 6000);
  if (!title) throw new Error('Invitation title is required.');
  if (!message) throw new Error('Invitation message cannot be empty.');
  const regLink = input.registrationLink.trim();
  if (regLink && !isSafeHttpUrl(regLink)) {
    throw new Error('Registration link must start with https:// or http://.');
  }
  return {
    title,
    ceremonyId: input.ceremonyId,
    ceremonyName: input.ceremonyName.trim().slice(0, 120),
    editionNumber: Math.max(1, Math.min(16, Number(input.editionNumber) || 1)),
    programmeYear: Math.max(1, Math.min(4, Number(input.programmeYear) || 1)),
    ceremonyDate: input.ceremonyDate.trim().slice(0, 64),
    ceremonyTime: input.ceremonyTime.trim().slice(0, 64),
    venue: input.venue.trim().slice(0, 240),
    registrationDeadline: input.registrationDeadline.trim().slice(0, 64),
    registrationLink: regLink.slice(0, 300),
    organiserName: input.organiserName.trim().slice(0, 120),
    additionalInstructions: input.additionalInstructions.trim().slice(0, 600),
    platform: input.platform,
    audience: input.audience,
    tone: input.tone,
    templateId: (input.templateId || 'custom').slice(0, 64),
    subject: input.subject.trim().slice(0, 160),
    message,
    sourceMode: input.sourceMode,
    recipientLabel: input.recipientLabel.trim().slice(0, 120),
    status: input.status,
  };
}

export async function saveInvitation(input: SaveInvitationInput): Promise<InvitationDoc> {
  const payload = validateAndSanitize(input);
  const id = input.invitationId || generateInvitationId();
  const path = `invitations/${id}`;
  try {
    if (input.invitationId) {
      await updateDoc(doc(db, 'invitations', id), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'invitations', id), {
        invitationId: id,
        ...payload,
        createdBy: input.createdBy,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    const snap = await getDoc(doc(db, 'invitations', id));
    return snap.data() as InvitationDoc;
  } catch (err) {
    handleFirestoreError(err, input.invitationId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function duplicateInvitation(source: InvitationDoc, actorUid: string): Promise<InvitationDoc> {
  return saveInvitation({
    title: `${source.title} (Copy)`.slice(0, 140),
    ceremonyId: source.ceremonyId,
    ceremonyName: source.ceremonyName || '',
    editionNumber: source.editionNumber,
    programmeYear: source.programmeYear,
    ceremonyDate: source.ceremonyDate || '',
    ceremonyTime: source.ceremonyTime || '',
    venue: source.venue || '',
    registrationDeadline: source.registrationDeadline || '',
    registrationLink: source.registrationLink || '',
    organiserName: source.organiserName || '',
    additionalInstructions: source.additionalInstructions || '',
    platform: source.platform,
    audience: source.audience,
    tone: source.tone,
    templateId: source.templateId || 'custom',
    subject: source.subject || '',
    message: source.message,
    sourceMode: source.sourceMode || 'manual',
    recipientLabel: source.recipientLabel || '',
    status: 'DRAFT',
    createdBy: actorUid,
  });
}

export async function setInvitationStatus(
  invitationId: string,
  status: InvitationStatus
): Promise<void> {
  const path = `invitations/${invitationId}`;
  try {
    await updateDoc(doc(db, 'invitations', invitationId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteInvitation(invitationId: string): Promise<void> {
  const path = `invitations/${invitationId}`;
  try {
    await deleteDoc(doc(db, 'invitations', invitationId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function downloadTextFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
