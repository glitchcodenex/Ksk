export type AnnouncementCategory =
  | 'GENERAL'
  | 'CEREMONY'
  | 'SOCIAL//LINK'
  | 'REGISTRATION'
  | 'IMPORTANT'
  | 'EDITION UPDATES';

export const ANNOUNCEMENT_CATEGORIES: AnnouncementCategory[] = [
  'GENERAL',
  'CEREMONY',
  'SOCIAL//LINK',
  'REGISTRATION',
  'IMPORTANT',
  'EDITION UPDATES',
];

export type AnnouncementStatus = 'draft' | 'published' | 'archived';

export type AnnouncementPriority = 'normal' | 'important' | 'urgent';

export type AnnouncementAudience =
  | 'all_verified'
  | 'first_ksk'
  | 'specific_edition'
  | 'social_link'
  | 'selected_groups';

export const AUDIENCE_OPTIONS: Array<{ value: AnnouncementAudience; label: string; description: string }> = [
  {
    value: 'all_verified',
    label: 'All Verified Participants',
    description: 'Visible to every signed-in participant with a verified email.',
  },
  {
    value: 'first_ksk',
    label: 'First KSK Participants',
    description: 'Visible to participants enrolled in EDITION-001 (or staff).',
  },
  {
    value: 'specific_edition',
    label: 'Specific Edition Participants',
    description: 'Visible to participants enrolled in the selected edition.',
  },
  {
    value: 'social_link',
    label: 'SOCIAL//LINK Participants',
    description: 'Locked until the official server-verified SOCIAL//LINK launch.',
  },
  {
    value: 'selected_groups',
    label: 'Selected Participant Groups',
    description: 'Visible to matching participant groups (e.g. eligible, returning, alumni, organizer).',
  },
];

export const PARTICIPANT_GROUP_OPTIONS = ['eligible', 'returning', 'key_verified', 'organizer'] as const;

export interface AnnouncementDoc {
  announcementId: string;
  title: string;
  description: string;
  category: AnnouncementCategory;
  coverImageUrl?: string;
  publishedAt?: string;
  authorUid: string;
  authorName: string;
  priority: AnnouncementPriority;
  externalLink?: string;
  expiresAt?: string;
  pinned: boolean;
  status: AnnouncementStatus;
  audience: AnnouncementAudience;
  targetEditionId?: string;
  selectedGroups?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AnnouncementReadDoc {
  readId: string;
  uid: string;
  announcementId: string;
  readAt?: unknown;
}

export type NotificationType =
  | 'important_announcement'
  | 'first_ksk_open'
  | 'deadline_approaching'
  | 'social_link_live'
  | 'edition_announcement';

export interface NotificationDoc {
  notificationId: string;
  uid: string;
  type: NotificationType;
  title: string;
  message: string;
  href: string;
  priority: AnnouncementPriority;
  sourceKey: string;
  read: boolean;
  createdAt?: unknown;
  readAt?: unknown;
}
