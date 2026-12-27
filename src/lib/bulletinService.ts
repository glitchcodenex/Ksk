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
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { logAuditEvent } from './firestoreService';
import { generateRandomId } from './crypto';
import {
  buildNotificationId,
  isSafeHttpUrl,
  sanitizeAnnouncementReadId,
  sortAnnouncements,
} from './bulletinUtils';
import type {
  AnnouncementAudience,
  AnnouncementCategory,
  AnnouncementDoc,
  AnnouncementPriority,
  AnnouncementStatus,
  NotificationDoc,
  NotificationType,
} from '../types/bulletin';

export interface SaveAnnouncementInput {
  announcementId?: string;
  title: string;
  description: string;
  category: AnnouncementCategory;
  coverImageUrl?: string;
  priority: AnnouncementPriority;
  externalLink?: string;
  expiresAt?: string;
  pinned: boolean;
  status: AnnouncementStatus;
  audience: AnnouncementAudience;
  targetEditionId?: string;
  selectedGroups?: string[];
  authorUid: string;
  authorName: string;
  existingPublishedAt?: string;
}

export async function fetchAllAnnouncementsAdmin(): Promise<AnnouncementDoc[]> {
  try {
    const snap = await getDocs(query(collection(db, 'announcements'), limit(150)));
    return sortAnnouncements(snap.docs.map((d) => d.data() as AnnouncementDoc));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'announcements');
  }
}

export async function fetchPublishedAnnouncements(): Promise<AnnouncementDoc[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'announcements'),
        where('status', '==', 'published'),
        limit(100)
      )
    );
    return sortAnnouncements(snap.docs.map((d) => d.data() as AnnouncementDoc));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'announcements');
  }
}

export async function fetchAnnouncementById(announcementId: string): Promise<AnnouncementDoc | null> {
  try {
    const snap = await getDoc(doc(db, 'announcements', announcementId));
    return snap.exists() ? (snap.data() as AnnouncementDoc) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `announcements/${announcementId}`);
  }
}

export async function saveAnnouncement(
  input: SaveAnnouncementInput,
  actorLabel: string
): Promise<AnnouncementDoc> {
  const isNew = !input.announcementId;
  const announcementId = input.announcementId || generateRandomId('ANN', 6);
  const path = `announcements/${announcementId}`;

  if (input.coverImageUrl && !isSafeHttpUrl(input.coverImageUrl)) {
    throw new Error('Cover image URL must use https:// or http://.');
  }
  if (input.externalLink && !isSafeHttpUrl(input.externalLink)) {
    throw new Error('External link must use https:// or http://.');
  }

  const publishedAt =
    input.status === 'published'
      ? input.existingPublishedAt || new Date().toISOString()
      : input.existingPublishedAt || '';

  const payload: Record<string, unknown> = {
    announcementId,
    title: input.title.trim().slice(0, 140),
    description: input.description.trim().slice(0, 5000),
    category: input.category,
    coverImageUrl: (input.coverImageUrl || '').trim().slice(0, 320),
    publishedAt,
    authorUid: input.authorUid,
    authorName: (input.authorName || 'Organiser').trim().slice(0, 100),
    priority: input.priority,
    externalLink: (input.externalLink || '').trim().slice(0, 320),
    expiresAt: (input.expiresAt || '').trim().slice(0, 64),
    pinned: Boolean(input.pinned),
    status: input.status,
    audience: input.audience,
    targetEditionId: (input.targetEditionId || '').trim().slice(0, 32),
    selectedGroups: (input.selectedGroups || []).slice(0, 10),
    updatedAt: serverTimestamp(),
  };

  try {
    if (isNew) {
      payload.createdAt = serverTimestamp();
      await setDoc(doc(db, 'announcements', announcementId), payload);
    } else {
      await updateDoc(doc(db, 'announcements', announcementId), payload);
    }

    const actionType =
      input.status === 'archived'
        ? 'announcement.archived'
        : input.status === 'published'
        ? isNew
          ? 'announcement.published'
          : 'announcement.edited'
        : isNew
        ? 'announcement.created'
        : 'announcement.edited';

    await logAuditEvent({
      editionId: input.targetEditionId || undefined,
      actorLabel,
      actionType,
      objectType: 'announcement',
      objectId: announcementId,
      result: 'success',
      summary: `${actionType.replace('announcement.', 'Announcement ')}: "${payload.title}" (${input.category}, ${input.status}).`,
      isPublic: false,
    });

    const saved = await getDoc(doc(db, 'announcements', announcementId));
    return saved.data() as AnnouncementDoc;
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function toggleAnnouncementPin(
  announcementId: string,
  pinned: boolean,
  title: string,
  actorLabel: string
): Promise<void> {
  const path = `announcements/${announcementId}`;
  try {
    await updateDoc(doc(db, 'announcements', announcementId), {
      pinned: Boolean(pinned),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      actorLabel,
      actionType: 'announcement.edited',
      objectType: 'announcement',
      objectId: announcementId,
      result: 'success',
      summary: `${pinned ? 'Pinned' : 'Unpinned'} announcement "${title.slice(0, 120)}".`,
      isPublic: false,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteAnnouncementAdmin(announcementId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'announcements', announcementId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `announcements/${announcementId}`);
  }
}

// ─── Read Receipts ──────────────────────────────────────────────────────────
export async function fetchMyAnnouncementReadIds(uid: string): Promise<Set<string>> {
  try {
    const snap = await getDocs(
      query(collection(db, 'announcementReads'), where('uid', '==', uid), limit(200))
    );
    const set = new Set<string>();
    snap.docs.forEach((d) => {
      const data = d.data() as { announcementId?: string };
      if (data.announcementId) set.add(data.announcementId);
    });
    return set;
  } catch {
    return new Set();
  }
}

export async function markAnnouncementRead(uid: string, announcementId: string): Promise<void> {
  const readId = sanitizeAnnouncementReadId(uid, announcementId);
  try {
    const ref = doc(db, 'announcementReads', readId);
    const existing = await getDoc(ref);
    if (existing.exists()) return;
    await setDoc(ref, {
      readId,
      uid,
      announcementId,
      readAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal read receipt error
  }
}

// ─── In-App Notifications (Deduplicated via Deterministic IDs) ───────────────
export async function fetchMyNotifications(uid: string): Promise<NotificationDoc[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'notifications'), where('uid', '==', uid), limit(100))
    );
    return snap.docs
      .map((d) => d.data() as NotificationDoc)
      .sort((a, b) => {
        const at = (a.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
        const bt = (b.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
        return bt - at;
      });
  } catch {
    return [];
  }
}

export async function ensureNotificationOnce(params: {
  uid: string;
  sourceKey: string;
  type: NotificationType;
  title: string;
  message: string;
  href: string;
  priority: NotificationDoc['priority'];
}): Promise<boolean> {
  const notificationId = buildNotificationId(params.uid, params.sourceKey);
  try {
    const ref = doc(db, 'notifications', notificationId);
    const existing = await getDoc(ref);
    if (existing.exists()) return false;
    await setDoc(ref, {
      notificationId,
      uid: params.uid,
      type: params.type,
      title: params.title.slice(0, 140),
      message: params.message.slice(0, 400),
      href: params.href.slice(0, 200),
      priority: params.priority,
      sourceKey: params.sourceKey.slice(0, 80),
      read: false,
      createdAt: serverTimestamp(),
    });
    return true;
  } catch {
    return false;
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), {
      read: true,
      readAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

export async function markAllNotificationsRead(items: NotificationDoc[]): Promise<void> {
  const unread = items.filter((n) => !n.read);
  if (unread.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const item of unread.slice(0, 250)) {
      batch.update(doc(db, 'notifications', item.notificationId), {
        read: true,
        readAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'notifications');
  }
}
