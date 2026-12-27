import type {
  AnnouncementAudience,
  AnnouncementCategory,
  AnnouncementDoc,
  AnnouncementPriority,
} from '../types/bulletin.ts';
import { SOCIAL_LINK_LAUNCH_AT_ISO } from './timeUtils.ts';

export const SOCIAL_LINK_LAUNCH_ANNOUNCEMENT_ID = 'ANN-SOCIAL-LINK-LAUNCH';

export const SOCIAL_LINK_LAUNCH_ANNOUNCEMENT: Omit<
  AnnouncementDoc,
  'authorUid' | 'createdAt' | 'updatedAt'
> = {
  announcementId: SOCIAL_LINK_LAUNCH_ANNOUNCEMENT_ID,
  title: 'SOCIAL//LINK IS NOW LIVE',
  description: [
    'The next chapter of IDENTITY//ZERO begins here.',
    '',
    'SOCIAL//LINK is officially open. Connect with fellow verified participants, discover projects, share your interests and build meaningful connections within the community.',
    '',
    'Your identity. Your network. Your connections.',
  ].join('\n'),
  category: 'SOCIAL//LINK',
  publishedAt: SOCIAL_LINK_LAUNCH_AT_ISO,
  authorName: 'IDENTITY//ZERO Programme Committee',
  priority: 'important',
  externalLink: '',
  expiresAt: '',
  pinned: true,
  status: 'published',
  audience: 'all_verified',
  targetEditionId: '',
  selectedGroups: [],
};

export function isSafeHttpUrl(raw: string | undefined): boolean {
  if (!raw) return true;
  const trimmed = raw.trim();
  if (!trimmed) return true;
  try {
    const u = new URL(trimmed);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeAnnouncementReadId(uid: string, announcementId: string): string {
  return `${uid}_${announcementId}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

export function buildNotificationId(uid: string, sourceKey: string): string {
  const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
  const safeKey = sourceKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return `NTF_${safeUid}_${safeKey}`;
}

export interface AudienceContext {
  isStaff: boolean;
  emailVerified: boolean;
  editionIds: string[];
  eligibilityStatus: 'unreviewed' | 'eligible' | 'restricted';
  hasVerifiedKey: boolean;
  socialLinkLive: boolean;
  serverNowMs: number | null;
}

export function isAnnouncementExpired(ann: AnnouncementDoc, serverNowMs: number | null): boolean {
  if (!ann.expiresAt || !ann.expiresAt.trim()) return false;
  const expMs = Date.parse(ann.expiresAt);
  if (Number.isNaN(expMs)) return false;
  const refMs = serverNowMs ?? Date.now();
  return expMs <= refMs;
}

/**
 * Determines whether a participant is eligible to see a given announcement.
 * Fail-closed for SOCIAL//LINK audience before server-verified launch time.
 */
export function isAnnouncementVisibleToParticipant(
  ann: AnnouncementDoc,
  ctx: AudienceContext
): boolean {
  if (ctx.isStaff) return true;
  if (!ctx.emailVerified) return false;
  if (ann.status !== 'published') return false;
  if (isAnnouncementExpired(ann, ctx.serverNowMs)) return false;

  switch (ann.audience as AnnouncementAudience) {
    case 'all_verified':
      return true;
    case 'first_ksk':
      return ctx.editionIds.includes('EDITION-001');
    case 'specific_edition':
      return Boolean(ann.targetEditionId && ctx.editionIds.includes(ann.targetEditionId));
    case 'social_link':
      return ctx.socialLinkLive;
    case 'selected_groups': {
      const groups = ann.selectedGroups || [];
      if (groups.length === 0) return false;
      const memberGroups = new Set<string>();
      if (ctx.eligibilityStatus === 'eligible') memberGroups.add('eligible');
      if (ctx.editionIds.length > 1) memberGroups.add('returning');
      if (ctx.hasVerifiedKey) memberGroups.add('key_verified');
      return groups.some((g) => memberGroups.has(g));
    }
    default:
      return false;
  }
}

export function sortAnnouncements(items: AnnouncementDoc[]): AnnouncementDoc[] {
  return [...items].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    const aTime = a.publishedAt ? Date.parse(a.publishedAt) : 0;
    const bTime = b.publishedAt ? Date.parse(b.publishedAt) : 0;
    return (Number.isNaN(bTime) ? 0 : bTime) - (Number.isNaN(aTime) ? 0 : aTime);
  });
}

export function countUnreadImportant(
  visibleAnnouncements: AnnouncementDoc[],
  readIds: Set<string>
): number {
  return visibleAnnouncements.filter(
    (a) =>
      a.status === 'published' &&
      (a.priority === 'important' || a.priority === 'urgent' || a.category === 'IMPORTANT') &&
      !readIds.has(a.announcementId)
  ).length;
}

export interface FirstKskTemplatePreset {
  id: string;
  label: string;
  category: AnnouncementCategory;
  priority: AnnouncementPriority;
  build: (facts: {
    deadlineText: string | null;
    registrationStatus: 'OPEN' | 'CLOSED' | null;
    ceremonyDateText: string | null;
  }) => { title: string; description: string };
}

export const FIRST_KSK_ANNOUNCEMENT_TEMPLATES: FirstKskTemplatePreset[] = [
  {
    id: 'ksk_reg_open',
    label: 'Registration Opening',
    category: 'REGISTRATION',
    priority: 'important',
    build: ({ deadlineText }) => ({
      title: 'First KSK Registration Is Now Open',
      description: [
        'Applications for EDITION-001 (First Key Signing Ceremony) are open to verified student participants.',
        '',
        deadlineText
          ? `Configured Registration Deadline: ${deadlineText}`
          : 'Registration Deadline: To be confirmed by organisers (no unverified date listed).',
        '',
        'Submit your application from the Join page and review your participant consent notice before signing.',
      ].join('\n'),
    }),
  },
  {
    id: 'ksk_deadline_reminder',
    label: 'Deadline Reminder',
    category: 'REGISTRATION',
    priority: 'urgent',
    build: ({ deadlineText }) => ({
      title: 'Reminder: First KSK Registration Deadline Approaching',
      description: [
        'This is a reminder to submit your application for the First Key Signing Ceremony (EDITION-001).',
        '',
        deadlineText
          ? `Configured Registration Closes: ${deadlineText}`
          : 'Official deadline has not yet been confirmed — check the Join page for live status.',
        '',
        'Existing submitted applications remain preserved after registration closes.',
      ].join('\n'),
    }),
  },
  {
    id: 'ksk_reg_closed',
    label: 'Registration Closure',
    category: 'REGISTRATION',
    priority: 'important',
    build: () => ({
      title: 'First KSK Registration Is Now Closed',
      description: [
        'Thank you for your interest in the First Key Signing Ceremony (EDITION-001).',
        '',
        'New applications for EDITION-001 are closed. Previously submitted applications remain preserved and under organiser review.',
      ].join('\n'),
    }),
  },
  {
    id: 'ksk_schedule_update',
    label: 'Ceremony Schedule Update',
    category: 'CEREMONY',
    priority: 'important',
    build: ({ ceremonyDateText }) => ({
      title: 'First KSK Ceremony Schedule Update',
      description: [
        'An updated schedule notice has been prepared for EDITION-001 participants.',
        '',
        ceremonyDateText
          ? `Configured Ceremony Date: ${ceremonyDateText}`
          : 'Ceremony Date: To be confirmed by organisers.',
        '',
        'Please review your Participant Portal for key generation and Proof-of-Possession steps ahead of the session.',
      ].join('\n'),
    }),
  },
  {
    id: 'ksk_instructions',
    label: 'Participant Instructions',
    category: 'CEREMONY',
    priority: 'normal',
    build: () => ({
      title: 'First KSK Participant Preparation Instructions',
      description: [
        'Before attending the First Key Signing Ceremony, please ensure:',
        '1. Your IDENTITY//ZERO account email is verified.',
        '2. You have generated your on-device ECDSA P-256 key inside the Portal.',
        '3. You never share or export your private key to any external party.',
        '4. You complete Proof-of-Possession verification before certificate review.',
      ].join('\n'),
    }),
  },
  {
    id: 'ksk_important_notice',
    label: 'Important Ceremony Notice',
    category: 'IMPORTANT',
    priority: 'urgent',
    build: () => ({
      title: 'Important Notice — First Key Signing Ceremony',
      description: [
        'Please review this official update for EDITION-001 participants carefully.',
        '',
        '[Replace with verified organiser notice. Do not publish unverified dates or external claims.]',
      ].join('\n'),
    }),
  },
];
