import React, { useCallback, useEffect, useState } from 'react';
import { Pin, Eye, Archive, Send, Save, Trash2 } from 'lucide-react';
import { ConfirmDialog, StatusNotice, WorkspaceLayout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import {
  deleteAnnouncementAdmin,
  fetchAllAnnouncementsAdmin,
  saveAnnouncement,
  toggleAnnouncementPin,
} from '../lib/bulletinService';
import {
  FIRST_KSK_ANNOUNCEMENT_TEMPLATES,
  isSafeHttpUrl,
  SOCIAL_LINK_LAUNCH_ANNOUNCEMENT,
} from '../lib/bulletinUtils';
import { fetchFirstKskConfig, getDeadlineMs } from '../lib/ceremonyConfigService';
import { formatInstantInTimezone } from '../lib/timeUtils';
import { fetchEditions } from '../lib/firestoreService';
import {
  ANNOUNCEMENT_CATEGORIES,
  AUDIENCE_OPTIONS,
  PARTICIPANT_GROUP_OPTIONS,
  type AnnouncementAudience,
  type AnnouncementCategory,
  type AnnouncementDoc,
  type AnnouncementPriority,
  type AnnouncementStatus,
} from '../types/bulletin';
import type { EditionDoc } from '../types/domain';

export function AdminBulletinPage() {
  const { authReady, firebaseUser, participant, isOrganizer, isSuperAdmin } = useAuth();

  const [list, setList] = useState<AnnouncementDoc[]>([]);
  const [editions, setEditions] = useState<EditionDoc[]>([]);
  const [deadlineText, setDeadlineText] = useState<string | null>(null);
  const [regStatus, setRegStatus] = useState<'OPEN' | 'CLOSED' | null>(null);

  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [existingPublishedAt, setExistingPublishedAt] = useState<string>('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<AnnouncementCategory>('GENERAL');
  const [priority, setPriority] = useState<AnnouncementPriority>('normal');
  const [coverImageUrl, setCoverImageUrl] = useState('');
  const [externalLink, setExternalLink] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [pinned, setPinned] = useState(false);
  const [audience, setAudience] = useState<AnnouncementAudience>('all_verified');
  const [targetEditionId, setTargetEditionId] = useState('EDITION-001');
  const [selectedGroups, setSelectedGroups] = useState<string[]>(['eligible']);
  const [showPreview, setShowPreview] = useState(false);

  const [confirmAction, setConfirmAction] = useState<{
    status: AnnouncementStatus;
    title: string;
    description: string;
    target?: AnnouncementDoc;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger' | 'gold'; text: string } | null>(null);

  const load = useCallback(async () => {
    const [anns, eds, cfg] = await Promise.all([
      fetchAllAnnouncementsAdmin().catch(() => []),
      fetchEditions(true).catch(() => []),
      fetchFirstKskConfig().catch(() => null),
    ]);
    setList(anns);
    setEditions(eds);
    if (cfg) {
      setRegStatus(cfg.registrationStatus);
      const ms = getDeadlineMs(cfg);
      setDeadlineText(ms ? formatInstantInTimezone(ms, cfg.timezone) : null);
    }
  }, []);

  useEffect(() => {
    if (isOrganizer) load();
  }, [isOrganizer, load]);

  if (!authReady) {
    return (
      <WorkspaceLayout section="admin" title="ZERO//BULLETIN">
        <p className="text-sm text-[#6B7280]">Checking organiser permissions...</p>
      </WorkspaceLayout>
    );
  }

  if (!firebaseUser || !isOrganizer) {
    return (
      <WorkspaceLayout section="admin" title="Restricted Workspace">
        <StatusNotice tone="danger" title="Authorised Organiser Role Required">
          Only authorised organisers and super-admins can manage ZERO//BULLETIN announcements.
          Permissions are enforced via Firestore Security Rules.
        </StatusNotice>
      </WorkspaceLayout>
    );
  }

  const resetForm = () => {
    setEditingId(undefined);
    setExistingPublishedAt('');
    setTitle('');
    setDescription('');
    setCategory('GENERAL');
    setPriority('normal');
    setCoverImageUrl('');
    setExternalLink('');
    setExpiresAt('');
    setPinned(false);
    setAudience('all_verified');
    setTargetEditionId('EDITION-001');
    setSelectedGroups(['eligible']);
    setShowPreview(false);
  };

  const loadForEdit = (ann: AnnouncementDoc) => {
    setEditingId(ann.announcementId);
    setExistingPublishedAt(ann.publishedAt || '');
    setTitle(ann.title);
    setDescription(ann.description);
    setCategory(ann.category);
    setPriority(ann.priority);
    setCoverImageUrl(ann.coverImageUrl || '');
    setExternalLink(ann.externalLink || '');
    setExpiresAt(ann.expiresAt || '');
    setPinned(ann.pinned);
    setAudience(ann.audience);
    setTargetEditionId(ann.targetEditionId || 'EDITION-001');
    setSelectedGroups(ann.selectedGroups || ['eligible']);
    setShowPreview(false);
    setNotice(null);
  };

  const applyFirstKskTemplate = (templateId: string) => {
    const tpl = FIRST_KSK_ANNOUNCEMENT_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    const firstEd = editions.find((e) => e.editionId === 'EDITION-001');
    const out = tpl.build({
      deadlineText,
      registrationStatus: regStatus,
      ceremonyDateText: firstEd?.ceremonyDate || null,
    });
    setEditingId(undefined);
    setExistingPublishedAt('');
    setTitle(out.title);
    setDescription(out.description);
    setCategory(tpl.category);
    setPriority(tpl.priority);
    setAudience('first_ksk');
    setTargetEditionId('EDITION-001');
    setNotice({
      tone: 'gold',
      text: `Loaded "${tpl.label}" template using verified EDITION-001 configuration. Review before publishing.`,
    });
  };

  const performSave = async (status: AnnouncementStatus, target?: AnnouncementDoc) => {
    if (!firebaseUser) return;
    setBusy(true);
    setNotice(null);
    try {
      const actorLabel = participant?.displayName || firebaseUser.email || 'Organiser';
      if (target) {
        await saveAnnouncement(
          {
            announcementId: target.announcementId,
            title: target.title,
            description: target.description,
            category: target.category,
            coverImageUrl: target.coverImageUrl,
            priority: target.priority,
            externalLink: target.externalLink,
            expiresAt: target.expiresAt,
            pinned: target.pinned,
            status,
            audience: target.audience,
            targetEditionId: target.targetEditionId,
            selectedGroups: target.selectedGroups,
            authorUid: target.authorUid,
            authorName: target.authorName,
            existingPublishedAt: target.publishedAt,
          },
          actorLabel
        );
      } else {
        if (!title.trim() || !description.trim()) {
          throw new Error('Title and description are required.');
        }
        await saveAnnouncement(
          {
            announcementId: editingId,
            title,
            description,
            category,
            coverImageUrl,
            priority,
            externalLink,
            expiresAt,
            pinned,
            status,
            audience,
            targetEditionId: audience === 'specific_edition' || audience === 'first_ksk' ? targetEditionId : '',
            selectedGroups: audience === 'selected_groups' ? selectedGroups : [],
            authorUid: firebaseUser.uid,
            authorName: participant?.displayName || 'IDENTITY//ZERO Committee',
            existingPublishedAt,
          },
          actorLabel
        );
      }
      setNotice({
        tone: 'success',
        text:
          status === 'draft'
            ? 'Announcement saved as private draft.'
            : status === 'published'
            ? 'Announcement published to ZERO//BULLETIN.'
            : 'Announcement archived.',
      });
      setConfirmAction(null);
      if (!target) resetForm();
      await load();
    } catch (err) {
      setNotice({ tone: 'danger', text: err instanceof Error ? err.message : 'Unable to save announcement.' });
      setConfirmAction(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <WorkspaceLayout
      section="admin"
      title="ZERO//BULLETIN Studio"
      subtitle="Communications · Create, draft, preview, pin, publish, and archive official IDENTITY//ZERO announcements."
    >
      <div className="space-y-8">
        {notice && <StatusNotice tone={notice.tone}>{notice.text}</StatusNotice>}

        <StatusNotice tone="gold" title="Predefined Launch Announcement (Server-Time Activated)">
          <p className="text-xs">
            <strong>{SOCIAL_LINK_LAUNCH_ANNOUNCEMENT.title}</strong> is served automatically by the backend at{' '}
            <strong>1 January 2027, 12:00 AM IST</strong> once trusted server time reaches zero. No cron job is claimed
            or required — clients cannot unlock or display it prematurely.
          </p>
        </StatusNotice>

        {/* First KSK Quick Templates */}
        <section className="border border-[#232730] bg-[#111317] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-mono text-[#C6A259] uppercase">First KSK Announcement Presets</h2>
            <span className="text-[11px] text-[#6B7280]">
              Deadline: {deadlineText || 'Not yet confirmed'} · Status: {regStatus || 'OPEN'}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {FIRST_KSK_ANNOUNCEMENT_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => applyFirstKskTemplate(tpl.id)}
                className="px-3 py-1.5 text-xs border border-[#232730] bg-[#0B0C0E] text-[#E6E6E9] hover:border-[#C6A259] cursor-pointer"
              >
                {tpl.label}
              </button>
            ))}
          </div>
        </section>

        {/* Composer */}
        <section className="border border-[#232730] bg-[#111317] p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#232730] pb-3">
            <h2 className="text-base font-semibold text-[#E6E6E9]">
              {editingId ? `Editing ${editingId}` : 'Create Announcement'}
            </h2>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowPreview((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-mono text-[#DFC07D] hover:underline cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                {showPreview ? 'Hide Preview' : 'Preview'}
              </button>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs text-[#9CA3AF] hover:text-[#E6E6E9] cursor-pointer"
                >
                  New Draft
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="space-y-1.5 block md:col-span-2">
              <span className="text-xs font-medium text-[#E6E6E9]">Title</span>
              <input
                value={title}
                maxLength={140}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Official announcement headline"
                className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
              />
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-[#E6E6E9]">Category</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as AnnouncementCategory)}
                className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
              >
                {ANNOUNCEMENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-[#E6E6E9]">Priority</span>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as AnnouncementPriority)}
                className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
              >
                <option value="normal">Normal</option>
                <option value="important">Important</option>
                <option value="urgent">Urgent</option>
              </select>
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-[#E6E6E9]">Audience</span>
              <select
                value={audience}
                onChange={(e) => setAudience(e.target.value as AnnouncementAudience)}
                className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
              >
                {AUDIENCE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </label>

            {audience === 'specific_edition' && (
              <label className="space-y-1.5 block">
                <span className="text-xs font-medium text-[#E6E6E9]">Target Edition</span>
                <select
                  value={targetEditionId}
                  onChange={(e) => setTargetEditionId(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm font-mono bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                >
                  {Array.from({ length: 16 }, (_, i) => `EDITION-${String(i + 1).padStart(3, '0')}`).map((id) => (
                    <option key={id} value={id}>{id}</option>
                  ))}
                </select>
              </label>
            )}

            {audience === 'selected_groups' && (
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-[#E6E6E9] block">Participant Groups</span>
                <div className="flex flex-wrap gap-2 pt-1">
                  {PARTICIPANT_GROUP_OPTIONS.map((grp) => {
                    const checked = selectedGroups.includes(grp);
                    return (
                      <label key={grp} className="inline-flex items-center gap-1.5 text-xs text-[#9CA3AF] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedGroups((prev) =>
                              checked ? prev.filter((g) => g !== grp) : [...prev, grp]
                            )
                          }
                          className="accent-[#C6A259]"
                        />
                        <span>{grp}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <label className="space-y-1.5 block md:col-span-2">
              <span className="text-xs font-medium text-[#E6E6E9]">Description</span>
              <textarea
                rows={6}
                maxLength={5000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Write verified announcement details here..."
                className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
              />
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-[#E6E6E9]">Cover Image URL (optional)</span>
              <input
                value={coverImageUrl}
                onChange={(e) => setCoverImageUrl(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
              />
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-[#E6E6E9]">External Link (optional)</span>
              <input
                value={externalLink}
                onChange={(e) => setExternalLink(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
              />
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-[#E6E6E9]">Expiry Date (optional)</span>
              <input
                type="date"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
              />
            </label>

            <label className="flex items-center gap-2.5 pt-6 text-xs text-[#E6E6E9] cursor-pointer">
              <input
                type="checkbox"
                checked={pinned}
                onChange={(e) => setPinned(e.target.checked)}
                className="accent-[#C6A259]"
              />
              <span>Pin announcement to the top of ZERO//BULLETIN</span>
            </label>
          </div>

          {showPreview && (
            <div className="border border-[#C6A259]/60 bg-[#0B0C0E] p-5 space-y-2">
              <p className="text-[11px] font-mono text-[#C6A259]">
                PREVIEW · {category} · {priority.toUpperCase()} {pinned ? '· PINNED' : ''}
              </p>
              {coverImageUrl && isSafeHttpUrl(coverImageUrl) && (
                <img src={coverImageUrl} alt="Preview" className="w-full max-h-48 object-cover mb-2" />
              )}
              <h3 className="text-lg font-semibold text-[#E6E6E9]">{title || 'Untitled announcement'}</h3>
              <p className="text-sm text-[#9CA3AF] whitespace-pre-line leading-relaxed">
                {description || 'Announcement body preview...'}
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => performSave('draft')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs border border-[#232730] text-[#E6E6E9] hover:border-[#C6A259] disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              Save Draft
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                setConfirmAction({
                  status: 'published',
                  title: 'Publish Announcement?',
                  description: `Publish "${title.trim() || 'Untitled'}" to ${
                    AUDIENCE_OPTIONS.find((a) => a.value === audience)?.label || audience
                  }? Verify all dates and facts before proceeding.`,
                })
              }
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              Publish Now
            </button>
          </div>
        </section>

        {/* Existing Announcements */}
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-[#E6E6E9]">
            All Announcements ({list.length})
          </h2>
          <div className="divide-y divide-[#232730] border border-[#232730] bg-[#111317]">
            {list.map((ann) => (
              <div key={ann.announcementId} className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                    <span className="text-[#C6A259]">{ann.category}</span>
                    <span className="text-[#9CA3AF] uppercase">{ann.status}</span>
                    <span className="text-[#6B7280]">{ann.audience}</span>
                    {ann.pinned && (
                      <span className="inline-flex items-center gap-1 text-[#DFC07D]">
                        <Pin className="w-3 h-3" />
                        PINNED
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-semibold text-[#E6E6E9] truncate">{ann.title}</p>
                  <p className="text-xs text-[#6B7280] line-clamp-1">{ann.description}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs">
                  <button
                    type="button"
                    onClick={() => loadForEdit(ann)}
                    className="px-3 py-1.5 border border-[#232730] text-[#E6E6E9] hover:border-[#C6A259] cursor-pointer"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await toggleAnnouncementPin(
                        ann.announcementId,
                        !ann.pinned,
                        ann.title,
                        participant?.displayName || 'Organiser'
                      );
                      await load();
                    }}
                    className="px-3 py-1.5 border border-[#232730] text-[#DFC07D] hover:border-[#C6A259] cursor-pointer"
                  >
                    {ann.pinned ? 'Unpin' : 'Pin'}
                  </button>
                  {ann.status !== 'archived' && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmAction({
                          status: 'archived',
                          title: 'Archive Announcement?',
                          description: `Archive "${ann.title}"? It will be hidden from the participant feed while remaining preserved in organiser records.`,
                          target: ann,
                        })
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 border border-[#232730] text-[#9CA3AF] hover:text-[#E6E6E9] cursor-pointer"
                    >
                      <Archive className="w-3 h-3" />
                      Archive
                    </button>
                  )}
                  {isSuperAdmin && (
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteAnnouncementAdmin(ann.announcementId);
                        await load();
                      }}
                      className="p-1.5 border border-[#7F2929]/60 text-[#FCA5A5] hover:bg-[#1C1111] cursor-pointer"
                      aria-label="Delete announcement"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
            {list.length === 0 && (
              <p className="p-8 text-center text-sm text-[#6B7280]">
                No custom announcements created yet. Use the presets above or write a new announcement.
              </p>
            )}
          </div>
        </section>

        <ConfirmDialog
          open={Boolean(confirmAction)}
          title={confirmAction?.title || 'Confirm'}
          description={confirmAction?.description || ''}
          confirmLabel={confirmAction?.status === 'archived' ? 'Archive' : 'Publish'}
          onCancel={() => setConfirmAction(null)}
          onConfirm={() => {
            if (confirmAction) performSave(confirmAction.status, confirmAction.target);
          }}
        />
      </div>
    </WorkspaceLayout>
  );
}
