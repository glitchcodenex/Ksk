import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildNotificationId,
  countUnreadImportant,
  FIRST_KSK_ANNOUNCEMENT_TEMPLATES,
  isAnnouncementVisibleToParticipant,
  isSafeHttpUrl,
  sanitizeAnnouncementReadId,
  SOCIAL_LINK_LAUNCH_ANNOUNCEMENT,
  sortAnnouncements,
} from '../src/lib/bulletinUtils.ts';
import type { AnnouncementDoc } from '../src/types/bulletin.ts';

function makeAnn(overrides: Partial<AnnouncementDoc> = {}): AnnouncementDoc {
  return {
    announcementId: 'ANN-TEST01',
    title: 'Test Notice',
    description: 'Details',
    category: 'GENERAL',
    authorUid: 'org-1',
    authorName: 'Committee',
    priority: 'normal',
    pinned: false,
    status: 'published',
    audience: 'all_verified',
    publishedAt: '2026-12-27T10:00:00.000Z',
    ...overrides,
  };
}

test('SOCIAL//LINK launch announcement contains exact requested title and message', () => {
  assert.equal(SOCIAL_LINK_LAUNCH_ANNOUNCEMENT.title, 'SOCIAL//LINK IS NOW LIVE');
  assert.ok(SOCIAL_LINK_LAUNCH_ANNOUNCEMENT.description.includes('The next chapter of IDENTITY//ZERO begins here.'));
  assert.ok(SOCIAL_LINK_LAUNCH_ANNOUNCEMENT.description.includes('Your identity. Your network. Your connections.'));
  assert.equal(SOCIAL_LINK_LAUNCH_ANNOUNCEMENT.publishedAt, '2027-01-01T00:00:00+05:30');
});

test('isSafeHttpUrl accepts safe schemes and blocks dangerous URLs', () => {
  assert.equal(isSafeHttpUrl(''), true);
  assert.equal(isSafeHttpUrl('https://ksk-cyzd.onrender.com/join'), true);
  assert.equal(isSafeHttpUrl('http://localhost:3000'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>x</script>'), false);
});

test('deterministic read receipt and notification IDs prevent duplicates', () => {
  assert.equal(sanitizeAnnouncementReadId('uid123', 'ANN-01'), 'uid123_ANN-01');
  assert.equal(
    buildNotificationId('uid123', 'social_link_live_2027'),
    buildNotificationId('uid123', 'social_link_live_2027')
  );
  assert.notEqual(
    buildNotificationId('uid123', 'first_ksk_open'),
    buildNotificationId('uid456', 'first_ksk_open')
  );
});

test('isAnnouncementVisibleToParticipant enforces email verification, drafts, expiry, and audience rules', () => {
  const baseCtx = {
    isStaff: false,
    emailVerified: true,
    editionIds: ['EDITION-001'],
    eligibilityStatus: 'eligible' as const,
    hasVerifiedKey: false,
    socialLinkLive: false,
    serverNowMs: Date.parse('2026-12-27T12:00:00.000Z'),
  };

  // Unverified user stays restricted
  assert.equal(
    isAnnouncementVisibleToParticipant(makeAnn(), { ...baseCtx, emailVerified: false }),
    false
  );

  // Draft private to staff
  assert.equal(
    isAnnouncementVisibleToParticipant(makeAnn({ status: 'draft' }), baseCtx),
    false
  );
  assert.equal(
    isAnnouncementVisibleToParticipant(makeAnn({ status: 'draft' }), { ...baseCtx, isStaff: true }),
    true
  );

  // Expired announcement hidden
  assert.equal(
    isAnnouncementVisibleToParticipant(makeAnn({ expiresAt: '2026-12-20' }), baseCtx),
    false
  );

  // SOCIAL//LINK audience strictly locked before launch
  assert.equal(
    isAnnouncementVisibleToParticipant(makeAnn({ audience: 'social_link' }), baseCtx),
    false
  );
  assert.equal(
    isAnnouncementVisibleToParticipant(makeAnn({ audience: 'social_link' }), {
      ...baseCtx,
      socialLinkLive: true,
    }),
    true
  );

  // Edition & group targeting
  assert.equal(
    isAnnouncementVisibleToParticipant(makeAnn({ audience: 'first_ksk' }), baseCtx),
    true
  );
  assert.equal(
    isAnnouncementVisibleToParticipant(
      makeAnn({ audience: 'specific_edition', targetEditionId: 'EDITION-002' }),
      baseCtx
    ),
    false
  );
  assert.equal(
    isAnnouncementVisibleToParticipant(
      makeAnn({ audience: 'selected_groups', selectedGroups: ['eligible'] }),
      baseCtx
    ),
    true
  );
  assert.equal(
    isAnnouncementVisibleToParticipant(
      makeAnn({ audience: 'selected_groups', selectedGroups: ['key_verified'] }),
      baseCtx
    ),
    false
  );
});

test('sortAnnouncements orders pinned notices first and latest published first', () => {
  const sorted = sortAnnouncements([
    makeAnn({ announcementId: 'OLD', publishedAt: '2026-12-01T00:00:00Z', pinned: false }),
    makeAnn({ announcementId: 'PIN', publishedAt: '2026-11-01T00:00:00Z', pinned: true }),
    makeAnn({ announcementId: 'NEW', publishedAt: '2026-12-25T00:00:00Z', pinned: false }),
  ]);
  assert.deepEqual(
    sorted.map((a) => a.announcementId),
    ['PIN', 'NEW', 'OLD']
  );
});

test('countUnreadImportant counts only unread important or urgent notices', () => {
  const anns = [
    makeAnn({ announcementId: 'A1', priority: 'normal' }),
    makeAnn({ announcementId: 'A2', priority: 'important' }),
    makeAnn({ announcementId: 'A3', priority: 'urgent' }),
    makeAnn({ announcementId: 'A4', category: 'IMPORTANT', priority: 'normal' }),
  ];
  assert.equal(countUnreadImportant(anns, new Set(['A2'])), 2);
});

test('First KSK templates never invent unverified deadlines or ceremony dates', () => {
  const regOpen = FIRST_KSK_ANNOUNCEMENT_TEMPLATES.find((t) => t.id === 'ksk_reg_open');
  assert.ok(regOpen);
  const built = regOpen.build({
    deadlineText: null,
    registrationStatus: 'OPEN',
    ceremonyDateText: null,
  });
  assert.ok(built.description.includes('To be confirmed'));

  const sched = FIRST_KSK_ANNOUNCEMENT_TEMPLATES.find((t) => t.id === 'ksk_schedule_update');
  assert.ok(sched);
  const schedBuilt = sched.build({
    deadlineText: null,
    registrationStatus: 'OPEN',
    ceremonyDateText: null,
  });
  assert.ok(schedBuilt.description.includes('To be confirmed'));
});
