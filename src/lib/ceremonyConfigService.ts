import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { DEFAULT_CEREMONY_TIMEZONE } from './timeUtils';

export const FIRST_KSK_DOC_ID = 'first-ksk';
export const FIRST_KSK_EDITION_ID = 'EDITION-001';

export interface CeremonyConfigDoc {
  ceremonyId: string;
  editionId: string;
  title: string;
  registrationDeadline: Timestamp | null;
  registrationDeadlineIso: string;
  timezone: string;
  registrationStatus: 'OPEN' | 'CLOSED';
  announcement: string;
  updatedAt?: unknown;
  updatedBy?: string;
}

export function getDeadlineMs(cfg: CeremonyConfigDoc | null): number | null {
  if (!cfg) return null;
  if (cfg.registrationDeadline && typeof cfg.registrationDeadline.toMillis === 'function') {
    return cfg.registrationDeadline.toMillis();
  }
  if (cfg.registrationDeadlineIso) {
    const ms = Date.parse(cfg.registrationDeadlineIso);
    return Number.isNaN(ms) ? null : ms;
  }
  return null;
}

export async function fetchFirstKskConfig(): Promise<CeremonyConfigDoc | null> {
  const path = `ceremonies/${FIRST_KSK_DOC_ID}`;
  try {
    const snap = await getDoc(doc(db, 'ceremonies', FIRST_KSK_DOC_ID));
    if (!snap.exists()) return null;
    return snap.data() as CeremonyConfigDoc;
  } catch (err) {
    console.warn('Unable to read ceremonies/first-ksk:', err instanceof Error ? err.message : String(err));
    return null;
  }
}

export function subscribeFirstKskConfig(
  onUpdate: (cfg: CeremonyConfigDoc | null) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'ceremonies', FIRST_KSK_DOC_ID),
    (snap) => {
      onUpdate(snap.exists() ? (snap.data() as CeremonyConfigDoc) : null);
    },
    (err) => {
      console.warn('Subscription error on ceremonies/first-ksk:', err.message);
      onUpdate(null);
    }
  );
}

export interface SaveFirstKskInput {
  deadlineIso: string;
  deadlineMs: number | null;
  timezone: string;
  registrationStatus: 'OPEN' | 'CLOSED';
  announcement: string;
  updatedByUid: string;
}

export async function saveFirstKskConfig(input: SaveFirstKskInput): Promise<CeremonyConfigDoc> {
  const path = `ceremonies/${FIRST_KSK_DOC_ID}`;
  try {
    const ts = input.deadlineMs !== null ? Timestamp.fromMillis(input.deadlineMs) : null;
    await setDoc(doc(db, 'ceremonies', FIRST_KSK_DOC_ID), {
      ceremonyId: FIRST_KSK_DOC_ID,
      editionId: FIRST_KSK_EDITION_ID,
      title: 'FIRST KEY SIGNING CEREMONY',
      registrationDeadline: ts,
      registrationDeadlineIso: input.deadlineIso.trim().slice(0, 64),
      timezone: input.timezone || DEFAULT_CEREMONY_TIMEZONE,
      registrationStatus: input.registrationStatus,
      announcement: input.announcement.trim().slice(0, 400),
      updatedAt: serverTimestamp(),
      updatedBy: input.updatedByUid,
    });
    const saved = await getDoc(doc(db, 'ceremonies', FIRST_KSK_DOC_ID));
    return saved.data() as CeremonyConfigDoc;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}
