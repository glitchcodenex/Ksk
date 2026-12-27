import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Check,
  Copy,
  Download,
  FileText,
  Mail,
  MessageSquare,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { ConfirmDialog, StatusNotice, WorkspaceLayout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { apiGet, apiPost } from '../lib/api';
import { fetchAllParticipants, fetchEditions, fetchProgramme } from '../lib/firestoreService';
import {
  deleteInvitation,
  downloadTextFile,
  duplicateInvitation,
  fetchAllInvitations,
  saveInvitation,
  setInvitationStatus,
} from '../lib/invitationService';
import { DEFAULT_EDITIONS_TEMPLATE, type EditionDoc, type ParticipantDoc } from '../types/domain';
import {
  buildTemplateInvitation,
  DYNAMIC_PLACEHOLDERS,
  formatEditionLabel,
  INVITATION_AUDIENCES,
  INVITATION_PLATFORMS,
  INVITATION_TEMPLATES,
  INVITATION_TONES,
  pickBestTemplateForTonePlatform,
  PLATFORM_CHAR_LIMITS,
  resolvePlaceholders,
  type InvitationAudience,
  type InvitationDoc,
  type InvitationFormValues,
  type InvitationPlatform,
  type InvitationSourceMode,
  type InvitationStatus,
  type InvitationTemplate,
  type InvitationTone,
} from '../types/invitation';

function OrganizerGate({ children }: { children: React.ReactNode }) {
  const { authReady, firebaseUser, isOrganizer } = useAuth();
  if (!authReady) {
    return (
      <WorkspaceLayout section="admin" title="ORGANISER//INVITE">
        <p className="text-sm text-[#6B7280]">Checking organiser permissions...</p>
      </WorkspaceLayout>
    );
  }
  if (!firebaseUser || !isOrganizer) {
    return (
      <WorkspaceLayout section="admin" title="Restricted Workspace">
        <StatusNotice tone="danger" title="Authorised Organiser Role Required">
          ORGANISER//INVITE is restricted to authorised organisers and super-admins.
          Access is enforced server-side and by Firestore Security Rules.
        </StatusNotice>
      </WorkspaceLayout>
    );
  }
  return <>{children}</>;
}

interface MergedEdition {
  editionId: string;
  editionNumber: number;
  programmeYear: number;
  quarter: number;
  title: string;
  status: string;
  ceremonyDate: string;
  registrationDeadline: string;
  venue: string;
}

function defaultFormFromEdition(ed: MergedEdition, organiserName: string): InvitationFormValues {
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://ksk-cyzd.onrender.com';
  return {
    ceremonyId: ed.editionId,
    ceremonyName: `IDENTITY//ZERO — ${ed.title}`,
    editionNumber: ed.editionNumber,
    programmeYear: ed.programmeYear,
    ceremonyDate: ed.ceremonyDate || '',
    ceremonyTime: '',
    venue: ed.venue && ed.venue !== 'To be configured by organizer' ? ed.venue : '',
    registrationDeadline: ed.registrationDeadline || '',
    registrationLink: `${origin}/join`,
    organiserName: organiserName || '',
    additionalInstructions: '',
    audience: 'New participants',
    tone: 'Formal',
    platform: 'Email',
    recipientLabel: '',
  };
}

function formatInvitationError(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback;
  try {
    const parsed = JSON.parse(err.message) as { error?: string };
    if (parsed && typeof parsed.error === 'string') return parsed.error;
  } catch {
    // Plain error string
  }
  return err.message || fallback;
}

export function OrganiserInvitePage() {
  const { firebaseUser, participant } = useAuth();

  const [tab, setTab] = useState<'studio' | 'saved' | 'templates' | 'editions'>('studio');
  const [editions, setEditions] = useState<MergedEdition[]>([]);
  const [participants, setParticipants] = useState<ParticipantDoc[]>([]);
  const [savedList, setSavedList] = useState<InvitationDoc[]>([]);
  const [aiStatus, setAiStatus] = useState<{ checked: boolean; configured: boolean; model: string }>({
    checked: false,
    configured: false,
    model: 'gemini-helium',
  });

  const [loading, setLoading] = useState(true);
  const [busyAi, setBusyAi] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger' | 'gold'; text: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Active draft state
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [draftTitle, setDraftTitle] = useState('Edition 001 — Official Invitation');
  const [draftStatus, setDraftStatus] = useState<InvitationStatus>('DRAFT');
  const [activeTemplateId, setActiveTemplateId] = useState<string>(INVITATION_TEMPLATES[0].id);
  const [sourceMode, setSourceMode] = useState<InvitationSourceMode>('template');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [previewResolved, setPreviewResolved] = useState(true);

  const [form, setForm] = useState<InvitationFormValues>(() => ({
    ceremonyId: 'EDITION-001',
    ceremonyName: 'IDENTITY//ZERO — Edition 001',
    editionNumber: 1,
    programmeYear: 1,
    ceremonyDate: '',
    ceremonyTime: '',
    venue: '',
    registrationDeadline: '',
    registrationLink:
      typeof window !== 'undefined' ? `${window.location.origin}/join` : 'https://ksk-cyzd.onrender.com/join',
    organiserName: participant?.displayName || firebaseUser?.displayName || '',
    additionalInstructions: '',
    audience: 'New participants',
    tone: 'Formal',
    platform: 'Email',
    recipientLabel: '',
  }));

  // Saved library filters
  const [statusFilter, setStatusFilter] = useState<'ALL' | InvitationStatus>('ALL');
  const [editionFilter, setEditionFilter] = useState<string>('ALL');
  const [confirmDelete, setConfirmDelete] = useState<InvitationDoc | null>(null);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    try {
      const [prog, liveEds, invs, parts, statusRes] = await Promise.all([
        fetchProgramme().catch(() => null),
        fetchEditions(true).catch(() => [] as EditionDoc[]),
        fetchAllInvitations().catch(() => [] as InvitationDoc[]),
        fetchAllParticipants(true).catch(() => [] as ParticipantDoc[]),
        apiGet<{ configured: boolean; model: string }>('/api/invitations/ai-status', true).catch(() => ({
          configured: false,
          model: 'gemini-helium',
        })),
      ]);

      const byId = new Map<string, EditionDoc>();
      for (const e of liveEds) byId.set(e.editionId, e);

      const merged: MergedEdition[] = DEFAULT_EDITIONS_TEMPLATE.map((tmpl, idx) => {
        const live = byId.get(tmpl.editionId);
        return {
          editionId: tmpl.editionId,
          editionNumber: idx + 1,
          programmeYear: live?.programmeYear || tmpl.programmeYear,
          quarter: live?.quarter || tmpl.quarter,
          title: live?.title || tmpl.title,
          status: live?.status || tmpl.status,
          ceremonyDate: live?.ceremonyDate || '',
          registrationDeadline: live?.registrationClosesAt || '',
          venue: live?.locationNote || '',
        };
      });

      setEditions(merged);
      setSavedList(invs);
      setParticipants(parts);
      setAiStatus({ checked: true, configured: statusRes.configured, model: statusRes.model });

      // Seed active edition only on initial empty state
      if (!message) {
        const activeId = prog?.activeEditionId || 'EDITION-001';
        const activeEd = merged.find((e) => e.editionId === activeId) || merged[0];
        const orgName = participant?.displayName || firebaseUser?.displayName || '';
        const nextForm = defaultFormFromEdition(activeEd, orgName);
        setForm(nextForm);
        const tpl = INVITATION_TEMPLATES[0];
        const generated = buildTemplateInvitation(tpl, nextForm);
        setDraftTitle(`Edition ${formatEditionLabel(activeEd.editionNumber)} — ${tpl.name}`);
        setSubject(generated.subject);
        setMessage(generated.message);
      }
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, participant, message]);

  useEffect(() => {
    loadWorkspace();
  }, []);

  const refreshSaved = async () => {
    try {
      const invs = await fetchAllInvitations();
      setSavedList(invs);
    } catch (err) {
      setNotice({ tone: 'danger', text: formatInvitationError(err, 'Failed to refresh saved invitations.') });
    }
  };

  const handleSelectEdition = (editionId: string) => {
    const ed = editions.find((e) => e.editionId === editionId);
    if (!ed) return;
    const orgName = form.organiserName || participant?.displayName || firebaseUser?.displayName || '';
    setForm((prev) => ({
      ...prev,
      ceremonyId: ed.editionId,
      ceremonyName: `IDENTITY//ZERO — ${ed.title}`,
      editionNumber: ed.editionNumber,
      programmeYear: ed.programmeYear,
      ceremonyDate: ed.ceremonyDate || prev.ceremonyDate,
      registrationDeadline: ed.registrationDeadline || prev.registrationDeadline,
      venue:
        ed.venue && ed.venue !== 'To be configured by organizer'
          ? ed.venue
          : prev.venue,
      organiserName: orgName,
    }));
    if (!editingId) {
      const tpl = INVITATION_TEMPLATES.find((t) => t.id === activeTemplateId) || INVITATION_TEMPLATES[0];
      setDraftTitle(`Edition ${formatEditionLabel(ed.editionNumber)} — ${tpl.name}`);
    }
    setNotice({
      tone: 'gold',
      text: `Loaded ${ed.editionId} (${ed.title}, Year ${ed.programmeYear}). Confirm ceremony details before saving or copying.`,
    });
  };

  const applyTemplate = (tpl: InvitationTemplate, switchToStudio = false) => {
    const nextForm: InvitationFormValues = {
      ...form,
      platform: tpl.defaultPlatform,
      tone: tpl.defaultTone,
      audience: tpl.defaultAudience,
    };
    setForm(nextForm);
    setActiveTemplateId(tpl.id);
    const out = buildTemplateInvitation(tpl, nextForm);
    setSubject(out.subject);
    setMessage(out.message);
    setSourceMode('template');
    if (!editingId) {
      setDraftTitle(`Edition ${formatEditionLabel(nextForm.editionNumber)} — ${tpl.name}`);
    }
    if (switchToStudio) setTab('studio');
    setNotice({
      tone: 'success',
      text: `Applied ${tpl.code} (${tpl.name}). Missing details remain clearly marked as placeholders.`,
    });
  };

  const handleGenerateTemplate = () => {
    const tpl = pickBestTemplateForTonePlatform(form.tone, form.platform, form.audience);
    setActiveTemplateId(tpl.id);
    const out = buildTemplateInvitation(tpl, form);
    setSubject(out.subject);
    setMessage(out.message);
    setSourceMode('template');
    setNotice({
      tone: 'success',
      text: `Generated from ${tpl.code} — ${tpl.name} (${form.platform} · ${form.tone}).`,
    });
  };

  const handleGenerateAi = async () => {
    setBusyAi(true);
    setNotice(null);
    try {
      const result = await apiPost<{
        subject: string;
        message: string;
        model: string;
        sourceMode: 'ai';
      }>(
        '/api/invitations/generate',
        {
          ceremonyName: form.ceremonyName,
          editionNumber: form.editionNumber,
          programmeYear: form.programmeYear,
          ceremonyDate: form.ceremonyDate,
          ceremonyTime: form.ceremonyTime,
          venue: form.venue,
          registrationDeadline: form.registrationDeadline,
          registrationLink: form.registrationLink,
          organiserName: form.organiserName,
          additionalInstructions: form.additionalInstructions,
          audience: form.audience,
          tone: form.tone,
          platform: form.platform,
          recipientLabel: form.recipientLabel,
        },
        true
      );
      setSubject(result.subject);
      setMessage(result.message);
      setSourceMode('ai');
      setNotice({
        tone: 'success',
        text: `AI draft generated via ${result.model}. Review all details and placeholders before sharing.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI generation failed.';
      setNotice({
        tone: 'gold',
        text: `${msg} You can click "Generate from Template" below for immediate deterministic output.`,
      });
    } finally {
      setBusyAi(false);
    }
  };

  const handleSave = async (targetStatus: InvitationStatus) => {
    if (!firebaseUser) return;
    setSaving(true);
    setNotice(null);
    try {
      const saved = await saveInvitation({
        invitationId: editingId,
        title: draftTitle || `Edition ${formatEditionLabel(form.editionNumber)} — Invitation`,
        ceremonyId: form.ceremonyId,
        ceremonyName: form.ceremonyName,
        editionNumber: form.editionNumber,
        programmeYear: form.programmeYear,
        ceremonyDate: form.ceremonyDate,
        ceremonyTime: form.ceremonyTime,
        venue: form.venue,
        registrationDeadline: form.registrationDeadline,
        registrationLink: form.registrationLink,
        organiserName: form.organiserName,
        additionalInstructions: form.additionalInstructions,
        platform: form.platform,
        audience: form.audience,
        tone: form.tone,
        templateId: activeTemplateId,
        subject,
        message,
        sourceMode,
        recipientLabel: form.recipientLabel,
        status: targetStatus,
        createdBy: firebaseUser.uid,
      });
      setEditingId(saved.invitationId);
      setDraftStatus(saved.status);
      await refreshSaved();
      setNotice({
        tone: 'success',
        text: `Saved "${saved.title}" (${saved.invitationId}) as ${saved.status}.`,
      });
    } catch (err) {
      setNotice({ tone: 'danger', text: formatInvitationError(err, 'Could not save invitation.') });
    } finally {
      setSaving(false);
    }
  };

  const handleNewDraft = () => {
    setEditingId(undefined);
    setDraftStatus('DRAFT');
    setDraftTitle(`Edition ${formatEditionLabel(form.editionNumber)} — New Invitation`);
    setSourceMode('template');
    setNotice({ tone: 'gold', text: 'Started a fresh invitation draft. Previous saved invitations remain untouched.' });
  };

  const openSavedInvitation = (inv: InvitationDoc) => {
    setEditingId(inv.invitationId);
    setDraftTitle(inv.title);
    setDraftStatus(inv.status);
    setActiveTemplateId(inv.templateId || 'custom');
    setSourceMode(inv.sourceMode || 'manual');
    setSubject(inv.subject || '');
    setMessage(inv.message);
    setForm({
      ceremonyId: inv.ceremonyId,
      ceremonyName: inv.ceremonyName || `IDENTITY//ZERO — Edition ${formatEditionLabel(inv.editionNumber)}`,
      editionNumber: inv.editionNumber,
      programmeYear: inv.programmeYear,
      ceremonyDate: inv.ceremonyDate || '',
      ceremonyTime: inv.ceremonyTime || '',
      venue: inv.venue || '',
      registrationDeadline: inv.registrationDeadline || '',
      registrationLink: inv.registrationLink || '',
      organiserName: inv.organiserName || '',
      additionalInstructions: inv.additionalInstructions || '',
      audience: inv.audience,
      tone: inv.tone,
      platform: inv.platform,
      recipientLabel: inv.recipientLabel || '',
    });
    setTab('studio');
    setNotice({ tone: 'gold', text: `Opened saved invitation ${inv.invitationId} (${inv.status}).` });
  };

  const handleDuplicate = async (inv: InvitationDoc) => {
    if (!firebaseUser) return;
    try {
      const copy = await duplicateInvitation(inv, firebaseUser.uid);
      await refreshSaved();
      setNotice({ tone: 'success', text: `Duplicated as "${copy.title}" (${copy.invitationId}).` });
    } catch (err) {
      setNotice({ tone: 'danger', text: formatInvitationError(err, 'Could not duplicate invitation.') });
    }
  };

  const handleStatusToggle = async (inv: InvitationDoc, nextStatus: InvitationStatus) => {
    try {
      await setInvitationStatus(inv.invitationId, nextStatus);
      await refreshSaved();
      if (editingId === inv.invitationId) setDraftStatus(nextStatus);
      setNotice({ tone: 'success', text: `Marked "${inv.title}" as ${nextStatus}.` });
    } catch (err) {
      setNotice({ tone: 'danger', text: formatInvitationError(err, 'Could not update status.') });
    }
  };

  const handleDeleteConfirmed = async () => {
    if (!confirmDelete) return;
    const target = confirmDelete;
    setConfirmDelete(null);
    try {
      await deleteInvitation(target.invitationId);
      if (editingId === target.invitationId) setEditingId(undefined);
      await refreshSaved();
      setNotice({ tone: 'success', text: `Deleted invitation "${target.title}".` });
    } catch (err) {
      setNotice({ tone: 'danger', text: formatInvitationError(err, 'Could not delete invitation.') });
    }
  };

  const previewSubject = useMemo(
    () => (previewResolved ? resolvePlaceholders(subject, form) : subject),
    [previewResolved, subject, form]
  );

  const previewMessage = useMemo(
    () => (previewResolved ? resolvePlaceholders(message, form) : message),
    [previewResolved, message, form]
  );

  const copyText = async (text: string, key: string, successLabel: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setNotice({ tone: 'success', text: successLabel });
      setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 2000);
    } catch {
      setNotice({ tone: 'danger', text: 'Clipboard unavailable. Select and copy the preview text manually.' });
    }
  };

  const handleDownloadTxt = () => {
    const body = previewSubject ? `Subject: ${previewSubject}\n\n${previewMessage}` : previewMessage;
    const safeName = `IDENTITY-ZERO-ED${formatEditionLabel(form.editionNumber)}-${form.platform}.txt`;
    downloadTextFile(safeName, body);
    setNotice({ tone: 'success', text: `Downloaded ${safeName}.` });
  };

  const handlePrintPdf = () => {
    window.print();
  };

  const insertPlaceholder = (token: string) => {
    setMessage((prev) => `${prev}${prev.endsWith(' ') || prev.endsWith('\n') || !prev ? '' : ' '}${token}`);
    setSourceMode('manual');
  };

  const charMeta = PLATFORM_CHAR_LIMITS[form.platform];
  const charCount = previewMessage.length;
  const overHardLimit = Boolean(charMeta.hard && charCount > charMeta.hard);
  const overRecommended = charCount > charMeta.recommended;

  const filteredSaved = useMemo(() => {
    return savedList.filter((inv) => {
      if (statusFilter !== 'ALL' && inv.status !== statusFilter) return false;
      if (editionFilter !== 'ALL' && inv.ceremonyId !== editionFilter) return false;
      return true;
    });
  }, [savedList, statusFilter, editionFilter]);

  return (
    <OrganizerGate>
      <WorkspaceLayout
        section="admin"
        title="ORGANISER//INVITE"
        subtitle="Communications studio for crafting, personalising, saving, and exporting ceremony invitations across all 16 editions. Messages are never auto-sent."
      >
        {/* Print-only clean PDF export view */}
        <div className="hidden print:block p-8 text-black bg-white space-y-4">
          <p className="text-xs font-mono tracking-widest uppercase">
            IDENTITY//ZERO · Edition {formatEditionLabel(form.editionNumber)} · Year {form.programmeYear}
          </p>
          {previewSubject && <h1 className="text-xl font-bold">{previewSubject}</h1>}
          <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">{previewMessage}</pre>
          <p className="text-[11px] text-gray-500 pt-6 border-t border-gray-300">
            Platform: {form.platform} · Audience: {form.audience} · Style: {form.tone}
          </p>
        </div>

        <div className="space-y-6 print:hidden">
          {/* Primary Tab Strip */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#232730] pb-4">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'studio', label: 'Create Invitation' },
                  { id: 'saved', label: `Saved Invitations (${savedList.length})` },
                  { id: 'templates', label: `Templates (${INVITATION_TEMPLATES.length})` },
                  { id: 'editions', label: 'Editions (16)' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`px-3.5 py-2 text-xs font-medium border transition-colors cursor-pointer tabular-nums whitespace-nowrap ${
                    tab === item.id
                      ? 'border-[#C6A259] bg-[#1B170F] text-[#DFC07D]'
                      : 'border-[#232730] text-[#9CA3AF] hover:text-[#E6E6E9]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="text-[11px] font-mono text-[#6B7280] whitespace-nowrap">
              {aiStatus.checked
                ? aiStatus.configured
                  ? `AI Writer: Ready (${aiStatus.model})`
                  : 'AI Writer: Offline — Template Generator Active'
                : 'Checking writer...'}
            </div>
          </div>

          {notice && <StatusNotice tone={notice.tone}>{notice.text}</StatusNotice>}
          {loading && <p className="text-sm text-[#9CA3AF]">Loading ceremony editions and saved invitations...</p>}

          {/* ── TAB 1: CREATE INVITATION STUDIO ── */}
          {!loading && tab === 'studio' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              {/* Left Column: Edition & Details Form */}
              <div className="xl:col-span-6 space-y-5">
                <section className="border border-[#232730] bg-[#111317] p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-[#232730] pb-3">
                    <div>
                      <h2 className="text-sm font-semibold text-[#E6E6E9]">Ceremony &amp; Edition Details</h2>
                      <p className="text-[11px] text-[#6B7280] mt-0.5">
                        {editingId ? `Editing ${editingId} · Status: ${draftStatus}` : 'New unsaved invitation draft'}
                      </p>
                    </div>
                    {editingId && (
                      <button
                        type="button"
                        onClick={handleNewDraft}
                        className="text-xs font-mono text-[#C6A259] hover:text-[#DFC07D] cursor-pointer"
                      >
                        + New Draft
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="space-y-1.5 block sm:col-span-2">
                      <span className="text-xs font-medium text-[#E6E6E9]">Select Edition (16 Planned)</span>
                      <select
                        value={form.ceremonyId}
                        onChange={(e) => handleSelectEdition(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                      >
                        {editions.map((ed) => (
                          <option key={ed.editionId} value={ed.editionId}>
                            {ed.editionId} — {ed.title} (Year {ed.programmeYear} · Q{ed.quarter}) [{ed.status}]
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="space-y-1.5 block sm:col-span-2">
                      <span className="text-xs font-medium text-[#E6E6E9]">Saved Draft Title</span>
                      <input
                        type="text"
                        maxLength={140}
                        value={draftTitle}
                        onChange={(e) => setDraftTitle(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                      />
                    </label>

                    <label className="space-y-1.5 block sm:col-span-2">
                      <span className="text-xs font-medium text-[#E6E6E9]">Ceremony Name</span>
                      <input
                        type="text"
                        maxLength={120}
                        value={form.ceremonyName}
                        onChange={(e) => setForm((p) => ({ ...p, ceremonyName: e.target.value }))}
                        className="w-full px-3 py-2 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                      />
                    </label>

                    <label className="space-y-1.5 block">
                      <span className="text-xs font-medium text-[#E6E6E9]">Edition Number</span>
                      <input
                        type="number"
                        min={1}
                        max={16}
                        value={form.editionNumber}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, editionNumber: Math.max(1, Math.min(16, Number(e.target.value) || 1)) }))
                        }
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                      />
                    </label>
                    <label className="space-y-1.5 block">
                      <span className="text-xs font-medium text-[#E6E6E9]">Programme Year</span>
                      <input
                        type="number"
                        min={1}
                        max={4}
                        value={form.programmeYear}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, programmeYear: Math.max(1, Math.min(4, Number(e.target.value) || 1)) }))
                        }
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                      />
                    </label>

                    <label className="space-y-1.5 block">
                      <span className="text-xs font-medium text-[#E6E6E9]">Ceremony Date</span>
                      <input
                        type="text"
                        maxLength={64}
                        value={form.ceremonyDate}
                        onChange={(e) => setForm((p) => ({ ...p, ceremonyDate: e.target.value }))}
                        placeholder="Leave blank → [DATE TBD]"
                        className="w-full px-3 py-2 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                      />
                    </label>
                    <label className="space-y-1.5 block">
                      <span className="text-xs font-medium text-[#E6E6E9]">Ceremony Time</span>
                      <input
                        type="text"
                        maxLength={64}
                        value={form.ceremonyTime}
                        onChange={(e) => setForm((p) => ({ ...p, ceremonyTime: e.target.value }))}
                        placeholder="Leave blank → [TIME TBD]"
                        className="w-full px-3 py-2 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                      />
                    </label>

                    <label className="space-y-1.5 block sm:col-span-2">
                      <span className="text-xs font-medium text-[#E6E6E9]">Venue or Online Meeting Link</span>
                      <input
                        type="text"
                        maxLength={240}
                        value={form.venue}
                        onChange={(e) => setForm((p) => ({ ...p, venue: e.target.value }))}
                        placeholder="Leave blank → [VENUE / LINK TBD]"
                        className="w-full px-3 py-2 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                      />
                    </label>

                    <label className="space-y-1.5 block">
                      <span className="text-xs font-medium text-[#E6E6E9]">Registration Deadline</span>
                      <input
                        type="text"
                        maxLength={64}
                        value={form.registrationDeadline}
                        onChange={(e) => setForm((p) => ({ ...p, registrationDeadline: e.target.value }))}
                        placeholder="Leave blank → [DEADLINE TBD]"
                        className="w-full px-3 py-2 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                      />
                    </label>
                    <label className="space-y-1.5 block">
                      <span className="text-xs font-medium text-[#E6E6E9]">Organiser Name</span>
                      <input
                        type="text"
                        maxLength={120}
                        value={form.organiserName}
                        onChange={(e) => setForm((p) => ({ ...p, organiserName: e.target.value }))}
                        placeholder="[ORGANISER NAME]"
                        className="w-full px-3 py-2 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                      />
                    </label>

                    <label className="space-y-1.5 block sm:col-span-2">
                      <span className="text-xs font-medium text-[#E6E6E9]">Registration Link</span>
                      <input
                        type="url"
                        maxLength={300}
                        value={form.registrationLink}
                        onChange={(e) => setForm((p) => ({ ...p, registrationLink: e.target.value }))}
                        placeholder="https://ksk-cyzd.onrender.com/join"
                        className="w-full px-3 py-2 text-sm font-mono bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                      />
                    </label>

                    <label className="space-y-1.5 block sm:col-span-2">
                      <span className="text-xs font-medium text-[#E6E6E9]">Additional Instructions</span>
                      <textarea
                        rows={2}
                        maxLength={600}
                        value={form.additionalInstructions}
                        onChange={(e) => setForm((p) => ({ ...p, additionalInstructions: e.target.value }))}
                        placeholder="Optional arrival notes, laptop requirement, or check-in guidance."
                        className="w-full px-3 py-2 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                      />
                    </label>
                  </div>
                </section>

                {/* Audience, Tone, Platform & Personalisation */}
                <section className="border border-[#232730] bg-[#111317] p-5 space-y-4">
                  <h2 className="text-sm font-semibold text-[#E6E6E9] border-b border-[#232730] pb-3">
                    Audience, Style &amp; Channel
                  </h2>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <label className="space-y-1.5 block">
                      <span className="text-xs font-medium text-[#E6E6E9]">Audience</span>
                      <select
                        value={form.audience}
                        onChange={(e) => setForm((p) => ({ ...p, audience: e.target.value as InvitationAudience }))}
                        className="w-full px-3 py-2 text-xs bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                      >
                        {INVITATION_AUDIENCES.map((a) => (
                          <option key={a} value={a}>{a}</option>
                        ))}
                      </select>
                    </label>

                    <label className="space-y-1.5 block">
                      <span className="text-xs font-medium text-[#E6E6E9]">Message Style</span>
                      <select
                        value={form.tone}
                        onChange={(e) => setForm((p) => ({ ...p, tone: e.target.value as InvitationTone }))}
                        className="w-full px-3 py-2 text-xs bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                      >
                        {INVITATION_TONES.map((t) => (
                          <option key={t} value={t}>{t}</option>
                        ))}
                      </select>
                    </label>

                    <label className="space-y-1.5 block">
                      <span className="text-xs font-medium text-[#E6E6E9]">Platform</span>
                      <select
                        value={form.platform}
                        onChange={(e) => setForm((p) => ({ ...p, platform: e.target.value as InvitationPlatform }))}
                        className="w-full px-3 py-2 text-xs bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                      >
                        {INVITATION_PLATFORMS.map((pl) => (
                          <option key={pl} value={pl}>{pl}</option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="space-y-1.5 block">
                      <span className="text-xs font-medium text-[#E6E6E9]">Preview Recipient Name</span>
                      <input
                        type="text"
                        maxLength={120}
                        value={form.recipientLabel}
                        onChange={(e) => setForm((p) => ({ ...p, recipientLabel: e.target.value }))}
                        placeholder="e.g. Aarav or leave blank for {recipient_name}"
                        className="w-full px-3 py-2 text-xs bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                      />
                    </label>
                    <label className="space-y-1.5 block">
                      <span className="text-xs font-medium text-[#E6E6E9]">Pick Registered Participant (Name Only)</span>
                      <select
                        value=""
                        onChange={(e) => {
                          if (e.target.value) setForm((p) => ({ ...p, recipientLabel: e.target.value }));
                        }}
                        className="w-full px-3 py-2 text-xs bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                      >
                        <option value="">Select participant...</option>
                        {participants.map((p) => (
                          <option key={p.participantId} value={p.displayName}>
                            {p.displayName} ({p.participantId})
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <button
                      type="button"
                      disabled={busyAi}
                      onClick={handleGenerateAi}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] disabled:opacity-50 cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>{busyAi ? 'Generating...' : 'Generate with AI'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleGenerateTemplate}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium border border-[#232730] text-[#E6E6E9] hover:border-[#C6A259] cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Generate from Template</span>
                    </button>
                  </div>
                </section>
              </div>

              {/* Right Column: Live Message Preview, Editor & Export */}
              <div className="xl:col-span-6 space-y-5">
                <section className="border border-[#232730] bg-[#111317] p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#232730] pb-3">
                    <div>
                      <h2 className="text-sm font-semibold text-[#E6E6E9]">Live Message Studio &amp; Preview</h2>
                      <p className="text-[11px] font-mono text-[#6B7280] mt-0.5 uppercase">
                        Source: {sourceMode} · {form.platform} · {form.tone}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 border border-[#232730] bg-[#0B0C0E] p-0.5">
                      <button
                        type="button"
                        onClick={() => setPreviewResolved(true)}
                        className={`px-2.5 py-1 text-[11px] cursor-pointer ${
                          previewResolved ? 'bg-[#1B170F] text-[#DFC07D]' : 'text-[#9CA3AF]'
                        }`}
                      >
                        Resolved Preview
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewResolved(false)}
                        className={`px-2.5 py-1 text-[11px] cursor-pointer ${
                          !previewResolved ? 'bg-[#1B170F] text-[#DFC07D]' : 'text-[#9CA3AF]'
                        }`}
                      >
                        Raw Template
                      </button>
                    </div>
                  </div>

                  {/* Subject / Headline */}
                  <label className="space-y-1.5 block">
                    <span className="text-xs font-medium text-[#E6E6E9]">Subject / Headline</span>
                    <input
                      type="text"
                      maxLength={160}
                      value={previewResolved ? previewSubject : subject}
                      onChange={(e) => {
                        setSubject(e.target.value);
                        setSourceMode('manual');
                      }}
                      readOnly={previewResolved}
                      className={`w-full px-3 py-2 text-sm border border-[#232730] text-[#E6E6E9] ${
                        previewResolved ? 'bg-[#0B0C0E]/60' : 'bg-[#0B0C0E]'
                      }`}
                    />
                  </label>

                  {/* Message Body */}
                  <label className="space-y-1.5 block">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#E6E6E9]">
                        {previewResolved ? 'Preview (Switch to Raw Template to Edit)' : 'Editable Invitation Text'}
                      </span>
                      <span
                        className={`text-[11px] font-mono tabular-nums ${
                          overHardLimit
                            ? 'text-[#FCA5A5]'
                            : overRecommended
                            ? 'text-[#DFC07D]'
                            : 'text-[#6B7280]'
                        }`}
                      >
                        {charCount} chars
                        {charMeta.hard ? ` / ${charMeta.hard} max` : ` (target ≤ ${charMeta.recommended})`}
                      </span>
                    </div>
                    <textarea
                      rows={15}
                      maxLength={6000}
                      value={previewResolved ? previewMessage : message}
                      onChange={(e) => {
                        setMessage(e.target.value);
                        setSourceMode('manual');
                      }}
                      readOnly={previewResolved}
                      className={`w-full px-3.5 py-3 text-sm leading-relaxed border border-[#232730] text-[#E6E6E9] ${
                        previewResolved ? 'bg-[#0B0C0E]/60' : 'bg-[#0B0C0E]'
                      }`}
                    />
                  </label>

                  {/* Insert Placeholder Tokens */}
                  {!previewResolved && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-mono text-[#6B7280]">Insert Dynamic Placeholder:</p>
                      <div className="flex flex-wrap gap-1.5">
                        {DYNAMIC_PLACEHOLDERS.map((tok) => (
                          <button
                            key={tok}
                            type="button"
                            onClick={() => insertPlaceholder(tok)}
                            className="px-2 py-1 text-[11px] font-mono border border-[#232730] bg-[#0B0C0E] text-[#DFC07D] hover:border-[#C6A259] cursor-pointer"
                          >
                            {tok}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Copy & Export Actions */}
                  <div className="pt-3 border-t border-[#232730] flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => copyText(previewMessage, 'plain', 'Message copied to clipboard.')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] cursor-pointer"
                    >
                      {copiedKey === 'plain' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>Copy Message</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => copyText(previewMessage, 'wa', 'WhatsApp-ready message copied.')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs border border-[#232730] text-[#E6E6E9] hover:border-[#C6A259] cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5 text-[#C6A259]" />
                      <span>Copy WhatsApp</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          `Subject: ${previewSubject}\n\n${previewMessage}`,
                          'email',
                          'Email-ready subject & body copied.'
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs border border-[#232730] text-[#E6E6E9] hover:border-[#C6A259] cursor-pointer"
                    >
                      <Mail className="w-3.5 h-3.5 text-[#C6A259]" />
                      <span>Copy Email</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadTxt}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs border border-[#232730] text-[#E6E6E9] hover:border-[#C6A259] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>TXT</span>
                    </button>
                    <button
                      type="button"
                      onClick={handlePrintPdf}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs border border-[#232730] text-[#E6E6E9] hover:border-[#C6A259] cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Print / PDF</span>
                    </button>
                  </div>

                  {/* Save to Firestore Library */}
                  <div className="pt-3 border-t border-[#232730] flex flex-wrap items-center justify-between gap-3">
                    <p className="text-[11px] text-[#6B7280]">
                      Messages are never sent automatically.
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleSave('DRAFT')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border border-[#232730] text-[#E6E6E9] hover:border-[#C6A259] disabled:opacity-50 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{saving ? 'Saving...' : 'Save Draft'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleSave('READY')}
                        className="px-4 py-2 text-xs font-semibold bg-[#1B170F] border border-[#C6A259] text-[#DFC07D] hover:bg-[#2A2314] disabled:opacity-50 cursor-pointer"
                      >
                        Mark Ready
                      </button>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* ── TAB 2: SAVED INVITATIONS LIBRARY ── */}
          {!loading && tab === 'saved' && (
            <div className="space-y-5">
              <div className="border border-[#232730] bg-[#111317] p-4 flex flex-wrap items-center gap-4">
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'ALL' | InvitationStatus)}
                  className="px-3 py-2 text-xs bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="DRAFT">DRAFT</option>
                  <option value="READY">READY</option>
                  <option value="ARCHIVED">ARCHIVED</option>
                </select>
                <select
                  value={editionFilter}
                  onChange={(e) => setEditionFilter(e.target.value)}
                  className="px-3 py-2 text-xs bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                >
                  <option value="ALL">All 16 Editions</option>
                  {editions.map((ed) => (
                    <option key={ed.editionId} value={ed.editionId}>
                      {ed.editionId} — {ed.title}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={refreshSaved}
                  className="text-xs font-mono text-[#C6A259] hover:text-[#DFC07D] ml-auto cursor-pointer"
                >
                  Refresh
                </button>
              </div>

              {filteredSaved.length === 0 ? (
                <StatusNotice title="No Saved Invitations Match">
                  Generate and save your first ceremony invitation from the <strong>Create Invitation</strong> tab.
                  Previous editions stay preserved here whenever you create a new edition.
                </StatusNotice>
              ) : (
                <div className="divide-y divide-[#232730] border border-[#232730] bg-[#111317]">
                  {filteredSaved.map((inv) => (
                    <div key={inv.invitationId} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <h3 className="text-sm font-semibold text-[#E6E6E9]">{inv.title}</h3>
                          <span
                            className={`text-[11px] font-mono ${
                              inv.status === 'READY'
                                ? 'text-[#86EFAC]'
                                : inv.status === 'ARCHIVED'
                                ? 'text-[#6B7280]'
                                : 'text-[#DFC07D]'
                            }`}
                          >
                            {inv.status}
                          </span>
                        </div>
                        <p className="text-xs font-mono text-[#C6A259] tabular-nums">
                          {inv.ceremonyId} · Year {inv.programmeYear} · {inv.platform} · {inv.tone} · {inv.audience}
                        </p>
                        <p className="text-xs text-[#9CA3AF] line-clamp-2 max-w-3xl">{inv.message}</p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => openSavedInvitation(inv)}
                          className="px-3 py-1.5 text-xs font-semibold bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            copyText(
                              resolvePlaceholders(inv.message, {
                                ceremonyName: inv.ceremonyName,
                                editionNumber: inv.editionNumber,
                                programmeYear: inv.programmeYear,
                                ceremonyDate: inv.ceremonyDate,
                                ceremonyTime: inv.ceremonyTime,
                                venue: inv.venue,
                                registrationDeadline: inv.registrationDeadline,
                                registrationLink: inv.registrationLink,
                                organiserName: inv.organiserName,
                                additionalInstructions: inv.additionalInstructions,
                                recipientLabel: inv.recipientLabel,
                              }),
                              inv.invitationId,
                              `Copied "${inv.title}".`
                            )
                          }
                          className="px-3 py-1.5 text-xs border border-[#232730] text-[#E6E6E9] hover:border-[#C6A259] cursor-pointer"
                        >
                          Copy
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicate(inv)}
                          className="px-3 py-1.5 text-xs border border-[#232730] text-[#9CA3AF] hover:text-[#E6E6E9] cursor-pointer"
                        >
                          Duplicate
                        </button>
                        {inv.status !== 'ARCHIVED' ? (
                          <button
                            type="button"
                            onClick={() => handleStatusToggle(inv, 'ARCHIVED')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-[#232730] text-[#9CA3AF] hover:text-[#E6E6E9] cursor-pointer"
                          >
                            <Archive className="w-3.5 h-3.5" />
                            <span>Archive</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleStatusToggle(inv, 'DRAFT')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-[#232730] text-[#DFC07D] cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Restore</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(inv)}
                          aria-label="Delete invitation"
                          className="p-1.5 text-[#9CA3AF] hover:text-[#FCA5A5] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ── TAB 3: BUILT-IN TEMPLATES ── */}
          {!loading && tab === 'templates' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {INVITATION_TEMPLATES.map((tpl) => (
                <article
                  key={tpl.id}
                  className="border border-[#232730] bg-[#111317] p-5 flex flex-col justify-between gap-4 hover:border-[#8E7138] transition-colors"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono text-[#C6A259]">{tpl.code}</span>
                      <span className="text-[11px] font-mono text-[#6B7280]">
                        {tpl.defaultPlatform} · {tpl.defaultTone}
                      </span>
                    </div>
                    <h3 className="text-base font-semibold text-[#E6E6E9]">{tpl.name}</h3>
                    <p className="text-xs text-[#9CA3AF] leading-relaxed">{tpl.description}</p>
                    <pre className="mt-2 p-3 bg-[#0B0C0E] border border-[#232730] text-[11px] font-sans text-[#9CA3AF] whitespace-pre-wrap line-clamp-6">
                      {tpl.bodyTemplate}
                    </pre>
                  </div>
                  <div className="flex items-center justify-between pt-3 border-t border-[#232730]">
                    <span className="text-[11px] text-[#6B7280]">{tpl.defaultAudience}</span>
                    <button
                      type="button"
                      onClick={() => applyTemplate(tpl, true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Use Template</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}

          {/* ── TAB 4: EDITION INFORMATION (16 EDITIONS) ── */}
          {!loading && tab === 'editions' && (
            <div className="overflow-x-auto border border-[#232730] bg-[#111317]">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#232730] text-[11px] font-mono text-[#6B7280] uppercase">
                    <th className="py-3 px-4">Edition</th>
                    <th className="py-3 px-4">Year / Qtr</th>
                    <th className="py-3 px-4">Title</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Venue</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#232730]/70">
                  {editions.map((ed) => (
                    <tr key={ed.editionId}>
                      <td className="py-3 px-4 font-mono text-xs text-[#C6A259] whitespace-nowrap">{ed.editionId}</td>
                      <td className="py-3 px-4 font-mono text-xs text-[#9CA3AF] tabular-nums whitespace-nowrap">
                        Y{ed.programmeYear} · Q{ed.quarter}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#E6E6E9] min-w-[160px]">{ed.title}</td>
                      <td className="py-3 px-4 text-xs text-[#9CA3AF] whitespace-nowrap">{ed.ceremonyDate || 'TBD'}</td>
                      <td className="py-3 px-4 text-xs text-[#9CA3AF] max-w-[200px] truncate">{ed.venue || 'TBD'}</td>
                      <td className="py-3 px-4 font-mono text-xs text-[#9CA3AF] whitespace-nowrap">{ed.status}</td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            handleSelectEdition(ed.editionId);
                            setTab('studio');
                          }}
                          className="text-xs font-mono text-[#DFC07D] hover:underline cursor-pointer"
                        >
                          Draft Invite →
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <ConfirmDialog
            open={Boolean(confirmDelete)}
            title="Delete Saved Invitation?"
            description={`Permanently delete "${confirmDelete?.title || ''}"? Consider archiving instead if you want to keep an edition history.`}
            confirmLabel="Delete Invitation"
            onCancel={() => setConfirmDelete(null)}
            onConfirm={handleDeleteConfirmed}
          />
        </div>
      </WorkspaceLayout>
    </OrganizerGate>
  );
}
