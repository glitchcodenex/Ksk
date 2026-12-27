import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ExternalLink, Pin, CheckCircle2, Sparkles } from 'lucide-react';
import { StatusNotice, WorkspaceLayout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { useLaunchClock } from '../context/LaunchClockContext';
import {
  fetchAnnouncementById,
  fetchMyAnnouncementReadIds,
  fetchPublishedAnnouncements,
  markAnnouncementRead,
  ensureNotificationOnce,
} from '../lib/bulletinService';
import {
  countUnreadImportant,
  isAnnouncementVisibleToParticipant,
  isSafeHttpUrl,
  SOCIAL_LINK_LAUNCH_ANNOUNCEMENT,
  SOCIAL_LINK_LAUNCH_ANNOUNCEMENT_ID,
  sortAnnouncements,
} from '../lib/bulletinUtils';
import { fetchAllPublicKeys } from '../lib/firestoreService';
import { fetchFirstKskConfig, getDeadlineMs } from '../lib/ceremonyConfigService';
import {
  ANNOUNCEMENT_CATEGORIES,
  type AnnouncementCategory,
  type AnnouncementDoc,
} from '../types/bulletin';

function formatDate(iso?: string): string {
  if (!iso) return 'Date pending';
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(ms));
}

function priorityStyle(priority: AnnouncementDoc['priority']): string {
  if (priority === 'urgent') return 'text-[#FCA5A5]';
  if (priority === 'important') return 'text-[#DFC07D]';
  return 'text-[#6B7280]';
}

export function BulletinFeedPage() {
  const { firebaseUser, participant, isStaff } = useAuth();
  const { socialLinkLive, serverNowMs } = useLaunchClock();

  const [announcements, setAnnouncements] = useState<AnnouncementDoc[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [hasVerifiedKey, setHasVerifiedKey] = useState(false);
  const [launchAnn, setLaunchAnn] = useState<AnnouncementDoc | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | AnnouncementCategory>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!firebaseUser) return;
    setLoading(true);
    setError(null);
    try {
      const [published, reads, keys, launchResp, kskCfg] = await Promise.all([
        fetchPublishedAnnouncements(),
        fetchMyAnnouncementReadIds(firebaseUser.uid),
        fetchAllPublicKeys().catch(() => []),
        fetch('/api/bulletin/launch-announcement', { cache: 'no-store' })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
        fetchFirstKskConfig().catch(() => null),
      ]);

      setAnnouncements(published);
      setReadIds(reads);
      setHasVerifiedKey(
        keys.some((k) => k.ownerUid === firebaseUser.uid && k.popStatus === 'verified')
      );

      // Server-verified launch announcement (never shown before trusted server time >= launch instant)
      const serverLaunchAvailable = Boolean(launchResp?.available && launchResp?.announcement);
      if (serverLaunchAvailable) {
        const ann: AnnouncementDoc = {
          ...SOCIAL_LINK_LAUNCH_ANNOUNCEMENT,
          ...launchResp.announcement,
          authorUid: 'system',
        };
        setLaunchAnn(ann);
        await ensureNotificationOnce({
          uid: firebaseUser.uid,
          sourceKey: 'social_link_live_2027',
          type: 'social_link_live',
          title: 'SOCIAL//LINK IS NOW LIVE',
          message:
            'SOCIAL//LINK is officially open. Complete your social profile to connect with verified participants.',
          href: `/bulletin/${SOCIAL_LINK_LAUNCH_ANNOUNCEMENT_ID}`,
          priority: 'important',
        });
      } else {
        setLaunchAnn(null);
      }

      // Sync deduplicated notification for First KSK registration state if open
      if (kskCfg && kskCfg.registrationStatus === 'OPEN') {
        const deadlineMs = getDeadlineMs(kskCfg);
        const now = serverNowMs ?? Date.now();
        if (deadlineMs === null || deadlineMs > now) {
          await ensureNotificationOnce({
            uid: firebaseUser.uid,
            sourceKey: `first_ksk_open_${kskCfg.registrationDeadlineIso || 'tbd'}`,
            type: 'first_ksk_open',
            title: 'First KSK Registration Open',
            message: 'Applications are open for EDITION-001 (First Key Signing Ceremony).',
            href: '/join',
            priority: 'important',
          });
        }
        if (deadlineMs !== null && deadlineMs > now && deadlineMs - now <= 72 * 3600 * 1000) {
          await ensureNotificationOnce({
            uid: firebaseUser.uid,
            sourceKey: `first_ksk_deadline_${deadlineMs}`,
            type: 'deadline_approaching',
            title: 'First KSK Deadline Approaching',
            message: 'Less than 72 hours remain to apply for EDITION-001.',
            href: '/join',
            priority: 'urgent',
          });
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load announcements.');
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, serverNowMs]);

  useEffect(() => {
    load();
  }, [load]);

  const visible = useMemo(() => {
    const ctx = {
      isStaff,
      emailVerified: Boolean(firebaseUser?.emailVerified),
      editionIds: participant?.editionIds || [],
      eligibilityStatus: participant?.eligibilityStatus || 'unreviewed',
      hasVerifiedKey,
      socialLinkLive,
      serverNowMs,
    };
    const filtered = announcements.filter((a) => isAnnouncementVisibleToParticipant(a, ctx));
    const merged = launchAnn && !filtered.some((a) => a.announcementId === launchAnn.announcementId)
      ? [launchAnn, ...filtered]
      : filtered;
    return sortAnnouncements(merged);
  }, [announcements, launchAnn, isStaff, firebaseUser, participant, hasVerifiedKey, socialLinkLive, serverNowMs]);

  const unreadImportantCount = useMemo(
    () => countUnreadImportant(visible, readIds),
    [visible, readIds]
  );

  const displayed = useMemo(
    () =>
      categoryFilter === 'ALL'
        ? visible
        : visible.filter((a) => a.category === categoryFilter),
    [visible, categoryFilter]
  );

  return (
    <WorkspaceLayout
      section="portal"
      title="ZERO//BULLETIN"
      subtitle="Official announcement centre for the IDENTITY//ZERO community. Pinned notices appear first."
    >
      <div className="space-y-6">
        {error && <StatusNotice tone="danger">{error}</StatusNotice>}

        {!firebaseUser?.emailVerified && (
          <StatusNotice tone="gold" title="Verified Email Required">
            Verify your account email to read participant-only announcements and receive edition updates.
          </StatusNotice>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#232730] pb-4">
          <div className="flex flex-wrap items-center gap-2">
            {(['ALL', ...ANNOUNCEMENT_CATEGORIES] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 text-[11px] font-mono border transition-colors cursor-pointer ${
                  categoryFilter === cat
                    ? 'border-[#C6A259] bg-[#1B170F] text-[#DFC07D]'
                    : 'border-[#232730] bg-[#111317] text-[#9CA3AF] hover:text-[#E6E6E9]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-4 text-xs font-mono">
            {unreadImportantCount > 0 && (
              <span className="text-[#DFC07D]">
                {unreadImportantCount} unread important
              </span>
            )}
            <Link to="/notifications" className="text-[#9CA3AF] hover:text-[#E6E6E9]">
              Notifications →
            </Link>
          </div>
        </div>

        {loading ? (
          <p className="text-sm text-[#6B7280] py-8">Loading announcements...</p>
        ) : displayed.length === 0 ? (
          <div className="border border-[#232730] bg-[#111317] p-8 text-center space-y-2">
            <p className="text-sm text-[#E6E6E9]">No published announcements in this category yet.</p>
            <p className="text-xs text-[#6B7280]">
              New ceremony notices, First KSK updates, and community milestones will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {displayed.map((ann) => {
              const isRead = readIds.has(ann.announcementId);
              const isLaunch = ann.announcementId === SOCIAL_LINK_LAUNCH_ANNOUNCEMENT_ID;
              return (
                <Link
                  key={ann.announcementId}
                  to={`/bulletin/${ann.announcementId}`}
                  className={`block border p-5 sm:p-6 transition-colors ${
                    isLaunch
                      ? 'border-[#C6A259] bg-[#16130B] hover:border-[#DFC07D]'
                      : ann.pinned
                      ? 'border-[#8E7138]/70 bg-[#12110E] hover:border-[#C6A259]'
                      : 'border-[#232730] bg-[#111317] hover:border-[#6B7280]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono mb-2">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-[#C6A259]">{ann.category}</span>
                      <span className={priorityStyle(ann.priority)}>
                        {ann.priority.toUpperCase()}
                      </span>
                      {ann.pinned && (
                        <span className="inline-flex items-center gap-1 text-[#DFC07D]">
                          <Pin className="w-3 h-3" />
                          PINNED
                        </span>
                      )}
                      {isLaunch && (
                        <span className="inline-flex items-center gap-1 text-[#86EFAC]">
                          <Sparkles className="w-3 h-3" />
                          OFFICIAL LAUNCH
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-[#6B7280]">
                      <span>{formatDate(ann.publishedAt)}</span>
                      {!isRead ? (
                        <span className="text-[#DFC07D] font-semibold">UNREAD</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#6B7280]">
                          <CheckCircle2 className="w-3 h-3" />
                          READ
                        </span>
                      )}
                    </div>
                  </div>
                  <h2 className="text-lg font-semibold text-[#E6E6E9] tracking-tight">
                    {ann.title}
                  </h2>
                  <p className="mt-2 text-sm text-[#9CA3AF] leading-relaxed line-clamp-3 whitespace-pre-line">
                    {ann.description}
                  </p>
                  <div className="mt-4 flex items-center justify-between text-xs text-[#6B7280]">
                    <span>By {ann.authorName}</span>
                    <span className="text-[#C6A259] font-mono">Read full notice →</span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </WorkspaceLayout>
  );
}

export function BulletinDetailPage() {
  const { announcementId } = useParams<{ announcementId: string }>();
  const { firebaseUser, participant, isStaff } = useAuth();
  const { socialLinkLive, serverNowMs } = useLaunchClock();

  const [ann, setAnn] = useState<AnnouncementDoc | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!announcementId || !firebaseUser) return;
      setLoading(true);
      setError(null);
      try {
        if (announcementId === SOCIAL_LINK_LAUNCH_ANNOUNCEMENT_ID) {
          const resp = await fetch('/api/bulletin/launch-announcement', { cache: 'no-store' });
          const data = resp.ok ? await resp.json() : null;
          if (!data?.available || !data?.announcement) {
            if (active) setError('The official SOCIAL//LINK launch announcement is sealed until 1 January 2027, 12:00 AM IST.');
            return;
          }
          const launchDoc: AnnouncementDoc = {
            ...SOCIAL_LINK_LAUNCH_ANNOUNCEMENT,
            ...data.announcement,
            authorUid: 'system',
          };
          if (active) setAnn(launchDoc);
          await markAnnouncementRead(firebaseUser.uid, launchDoc.announcementId);
          return;
        }

        const fetched = await fetchAnnouncementById(announcementId);
        if (!fetched) {
          if (active) setError('Announcement not found or you do not have permission to view it.');
          return;
        }
        const ctx = {
          isStaff,
          emailVerified: Boolean(firebaseUser.emailVerified),
          editionIds: participant?.editionIds || [],
          eligibilityStatus: participant?.eligibilityStatus || 'unreviewed',
          hasVerifiedKey: false,
          socialLinkLive,
          serverNowMs,
        };
        if (!isAnnouncementVisibleToParticipant(fetched, ctx)) {
          if (active) setError('This announcement is not currently available for your account or audience.');
          return;
        }
        if (active) setAnn(fetched);
        await markAnnouncementRead(firebaseUser.uid, fetched.announcementId);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load announcement.');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [announcementId, firebaseUser, participant, isStaff, socialLinkLive, serverNowMs]);

  return (
    <WorkspaceLayout
      section="portal"
      title={ann?.title || 'ZERO//BULLETIN'}
      subtitle="Official IDENTITY//ZERO community notice."
    >
      <div className="space-y-6">
        <Link to="/bulletin" className="inline-flex items-center gap-1.5 text-xs font-mono text-[#C6A259] hover:underline">
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to ZERO//BULLETIN
        </Link>

        {loading ? (
          <p className="text-sm text-[#6B7280] py-8">Loading announcement...</p>
        ) : error ? (
          <StatusNotice tone="danger">{error}</StatusNotice>
        ) : ann ? (
          <article className="border border-[#232730] bg-[#111317] divide-y divide-[#232730]">
            {ann.coverImageUrl && isSafeHttpUrl(ann.coverImageUrl) && (
              <div className="bg-[#0B0C0E]">
                <img
                  src={ann.coverImageUrl}
                  alt={ann.title}
                  className="w-full max-h-80 object-cover"
                />
              </div>
            )}
            <div className="p-6 space-y-3">
              <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono">
                <span className="text-[#C6A259]">{ann.category}</span>
                <span className={priorityStyle(ann.priority)}>{ann.priority.toUpperCase()}</span>
                {ann.pinned && (
                  <span className="inline-flex items-center gap-1 text-[#DFC07D]">
                    <Pin className="w-3 h-3" />
                    PINNED
                  </span>
                )}
                <span className="text-[#6B7280]">Published: {formatDate(ann.publishedAt)}</span>
                {ann.expiresAt && <span className="text-[#6B7280]">Expires: {formatDate(ann.expiresAt)}</span>}
              </div>
              <h2 className="text-2xl font-semibold text-[#E6E6E9] tracking-tight">{ann.title}</h2>
              <p className="text-xs text-[#9CA3AF]">Published by {ann.authorName}</p>
            </div>
            <div className="p-6">
              <p className="text-sm text-[#E6E6E9]/90 leading-relaxed whitespace-pre-line max-w-3xl">
                {ann.description}
              </p>
              {ann.externalLink && isSafeHttpUrl(ann.externalLink) && (
                <a
                  href={ann.externalLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-6 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D]"
                >
                  <span>Open External Reference</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </article>
        ) : null}
      </div>
    </WorkspaceLayout>
  );
}
