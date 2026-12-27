import React, { useEffect, useState } from 'react';
import { ConfirmDialog, StatusNotice, WorkspaceLayout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { apiGet, apiPost } from '../lib/api';
import { canonicalizeJson } from '../lib/canonical';
import {
  DOMAIN_TAGS,
  assertPublicJwk,
  computePublicKeyFingerprint,
  generateRandomId,
  sanitizePublicJwk,
  shortFingerprint,
  verifyCanonicalString,
  type PublicEcJwk,
} from '../lib/crypto';
import {
  assignRole,
  downloadCsv,
  downloadJson,
  exportParticipantsBackupJson,
  fetchAllApplications,
  fetchAllConnectionsAdmin,
  fetchAllParticipants,
  fetchAllPublicKeys,
  fetchAuditEvents,
  fetchEditions,
  fetchIssuerKeys,
  fetchProgramme,
  fetchPublicCertificates,
  fetchRevocations,
  fetchRoles,
  initializeProgrammeAndEditions,
  issueCertificateRecord,
  logAuditEvent,
  publishIssuerKey,
  removeRole,
  resetParticipantDatabase,
  reviewApplication,
  revokeCertificate,
  saveEdition,
  updateParticipantProfile,
  updateProgrammeConfig,
} from '../lib/firestoreService';
import {
  CEREMONY_STAGES,
  INDEPENDENT_DISCLAIMER,
  PROGRAMME_ID,
  type ApplicationDoc,
  type AuditEventDoc,
  type CertificateDoc,
  type ConnectionDoc,
  type EditionDoc,
  type EditionStatus,
  type IssuerKeyDoc,
  type ParticipantDoc,
  type ProgrammeDoc,
  type PublicKeyDoc,
  type RevocationDoc,
  type RoleDoc,
  type UserRole,
} from '../types/domain';

function StaffGate({ children }: { children: React.ReactNode }) {
  const { authReady, firebaseUser, isStaff } = useAuth();
  if (!authReady) return <WorkspaceLayout section="admin" title="Loading..."><p className="text-sm text-[#6B7280]">Checking permissions...</p></WorkspaceLayout>;
  if (!firebaseUser || !isStaff) {
    return (
      <WorkspaceLayout section="admin" title="Restricted Console">
        <StatusNotice tone="danger" title="Organizer or CA Role Required">
          Your account does not hold an organizer, certificate authority, or super-admin role.
          Permissions are enforced server-side and via Firestore Security Rules.
        </StatusNotice>
      </WorkspaceLayout>
    );
  }
  return <>{children}</>;
}

export function AdminOverviewPage() {
  const { participant } = useAuth();
  const [editions, setEditions] = useState<EditionDoc[]>([]);
  const [apps, setApps] = useState<ApplicationDoc[]>([]);
  const [participants, setParticipants] = useState<ParticipantDoc[]>([]);
  const [keys, setKeys] = useState<PublicKeyDoc[]>([]);
  const [certs, setCerts] = useState<CertificateDoc[]>([]);
  const [conns, setConns] = useState<ConnectionDoc[]>([]);
  const [revs, setRevs] = useState<RevocationDoc[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const load = async () => {
    const [e, a, p, k, c, cn, r] = await Promise.all([
      fetchEditions(true).catch(() => []),
      fetchAllApplications().catch(() => []),
      fetchAllParticipants(true).catch(() => []),
      fetchAllPublicKeys().catch(() => []),
      fetchPublicCertificates().catch(() => []),
      fetchAllConnectionsAdmin().catch(() => []),
      fetchRevocations().catch(() => []),
    ]);
    setEditions(e);
    setApps(a);
    setParticipants(p);
    setKeys(k);
    setCerts(c);
    setConns(cn);
    setRevs(r);
  };

  useEffect(() => {
    load().catch(() => {});
  }, []);

  const handleInit = async () => {
    setBusy(true);
    setNotice(null);
    try {
      await initializeProgrammeAndEditions(participant?.displayName || 'Organizer');
      await load();
      setNotice({ tone: 'success', text: 'Programme and all 16 editions (EDITION-001 through EDITION-016) initialized in Firestore.' });
    } catch (err) {
      setNotice({ tone: 'danger', text: err instanceof Error ? err.message : 'Initialization failed.' });
    } finally {
      setBusy(false);
    }
  };

  const pendingApps = apps.filter((a) => a.status === 'pending').length;
  const popVerified = keys.filter((k) => k.popStatus === 'verified').length;
  const mutualConns = conns.filter((c) => c.status === 'mutual').length;

  return (
    <StaffGate>
      <WorkspaceLayout
        section="admin"
        title="Programme Operations Overview"
        subtitle="Manage the four-year schedule, participant eligibility, ceremony stages, certificate issuance, and tamper-evident audit records."
      >
        <div className="space-y-8">
          {notice && <StatusNotice tone={notice.tone}>{notice.text}</StatusNotice>}

          {editions.length === 0 && (
            <StatusNotice tone="gold" title="Initialize Four-Year Registry">
              <p className="mb-4">
                No editions are currently written in Firestore. Click below to initialize the root
                programme record and EDITION-001 through EDITION-016 with programme-relative years
                and quarters.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={handleInit}
                className="px-5 py-2.5 text-xs font-semibold bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] cursor-pointer"
              >
                {busy ? 'Initializing...' : 'Initialize Programme & 16 Editions'}
              </button>
            </StatusNotice>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#232730] bg-[#111317] divide-y lg:divide-y-0 lg:divide-x divide-[#232730] tabular-nums">
            <div className="p-5">
              <p className="text-xs font-mono text-[#6B7280]">Editions</p>
              <p className="text-2xl font-semibold text-[#E6E6E9] mt-1">{editions.length} / 16</p>
              <p className="text-xs text-[#9CA3AF] mt-1">4 years · 4 per year</p>
            </div>
            <div className="p-5">
              <p className="text-xs font-mono text-[#6B7280]">Applications</p>
              <p className="text-2xl font-semibold text-[#DFC07D] mt-1">{pendingApps}</p>
              <p className="text-xs text-[#9CA3AF] mt-1">{apps.length} total submitted</p>
            </div>
            <div className="p-5">
              <p className="text-xs font-mono text-[#6B7280]">Participants &amp; PoP</p>
              <p className="text-2xl font-semibold text-[#E6E6E9] mt-1">{participants.length}</p>
              <p className="text-xs text-[#9CA3AF] mt-1">{popVerified} verified keys</p>
            </div>
            <div className="p-5">
              <p className="text-xs font-mono text-[#6B7280]">Certificates &amp; Links</p>
              <p className="text-2xl font-semibold text-[#E6E6E9] mt-1">{certs.length}</p>
              <p className="text-xs text-[#9CA3AF] mt-1">{mutualConns} mutual · {revs.length} revoked</p>
            </div>
          </div>
        </div>
      </WorkspaceLayout>
    </StaffGate>
  );
}

export function AdminProgrammePage() {
  const { participant } = useAuth();
  const [prog, setProg] = useState<ProgrammeDoc>({
    programmeId: PROGRAMME_ID,
    name: 'IDENTITY//ZERO',
    motto: 'ESTABLISH · VERIFY · ATTEST · CONNECT',
    tagline: 'Your identity. Your keys. Your legacy.',
    disclaimer: INDEPENDENT_DISCLAIMER,
    contactEmail: '',
    teamDescription: '',
    retentionPolicy: '',
    activeEditionId: 'EDITION-001',
    totalYears: 4,
    editionsPerYear: 4,
  });
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  useEffect(() => {
    fetchProgramme().then((p) => { if (p) setProg(p); }).catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    try {
      await updateProgrammeConfig(prog, participant?.displayName || 'Organizer');
      setNotice({ tone: 'success', text: 'Programme settings saved.' });
    } catch (err) {
      setNotice({ tone: 'danger', text: err instanceof Error ? err.message : 'Unable to save settings.' });
    }
  };

  return (
    <StaffGate>
      <WorkspaceLayout section="admin" title="Programme Configuration" subtitle="Configure public metadata, active edition, team contact info, and data retention policy.">
        <form onSubmit={handleSave} className="max-w-2xl border border-[#232730] bg-[#111317] p-6 space-y-5">
          {notice && <StatusNotice tone={notice.tone}>{notice.text}</StatusNotice>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1 text-xs text-[#9CA3AF]">
              <span>Active Edition ID</span>
              <input value={prog.activeEditionId} onChange={(e) => setProg({ ...prog, activeEditionId: e.target.value })} className="w-full px-3 py-2 bg-[#0B0C0E] border border-[#232730] text-sm font-mono text-[#E6E6E9]" />
            </label>
            <label className="block space-y-1 text-xs text-[#9CA3AF]">
              <span>Contact Email</span>
              <input value={prog.contactEmail || ''} onChange={(e) => setProg({ ...prog, contactEmail: e.target.value })} className="w-full px-3 py-2 bg-[#0B0C0E] border border-[#232730] text-sm text-[#E6E6E9]" />
            </label>
          </div>
          <label className="block space-y-1 text-xs text-[#9CA3AF]">
            <span>Tagline</span>
            <input value={prog.tagline} onChange={(e) => setProg({ ...prog, tagline: e.target.value })} className="w-full px-3 py-2 bg-[#0B0C0E] border border-[#232730] text-sm text-[#E6E6E9]" />
          </label>
          <label className="block space-y-1 text-xs text-[#9CA3AF]">
            <span>Project Team Description</span>
            <textarea rows={3} value={prog.teamDescription || ''} onChange={(e) => setProg({ ...prog, teamDescription: e.target.value })} className="w-full px-3 py-2 bg-[#0B0C0E] border border-[#232730] text-sm text-[#E6E6E9]" />
          </label>
          <label className="block space-y-1 text-xs text-[#9CA3AF]">
            <span>Data Retention Policy</span>
            <textarea rows={3} value={prog.retentionPolicy || ''} onChange={(e) => setProg({ ...prog, retentionPolicy: e.target.value })} className="w-full px-3 py-2 bg-[#0B0C0E] border border-[#232730] text-sm text-[#E6E6E9]" />
          </label>
          <button type="submit" className="px-5 py-2.5 text-sm font-semibold bg-[#C6A259] text-[#0B0C0E] cursor-pointer">
            Save Configuration
          </button>
        </form>
      </WorkspaceLayout>
    </StaffGate>
  );
}

export function AdminEditionsPage() {
  const { participant } = useAuth();
  const [editions, setEditions] = useState<EditionDoc[]>([]);
  const [selected, setSelected] = useState<EditionDoc | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const load = async () => {
    const list = await fetchEditions(true);
    setEditions(list);
    if (list.length > 0 && !selected) setSelected(list[0]);
  };

  useEffect(() => {
    load().catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setNotice(null);
    try {
      await saveEdition(selected, participant?.displayName || 'Organizer');
      setNotice({ tone: 'success', text: `Saved ${selected.editionId}.` });
      await load();
    } catch (err) {
      setNotice({ tone: 'danger', text: err instanceof Error ? err.message : 'Save failed.' });
    }
  };

  return (
    <StaffGate>
      <WorkspaceLayout section="admin" title="Edition Manager (16 Editions)" subtitle="Configure dates, registration windows, statuses, and stage progress for Year 1–4 ceremonies.">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 border border-[#232730] divide-y divide-[#232730] bg-[#111317] max-h-[600px] overflow-y-auto">
            {editions.map((ed) => (
              <button
                key={ed.editionId}
                type="button"
                onClick={() => setSelected({ ...ed })}
                className={`w-full text-left p-4 hover:bg-[#16191F] transition-colors cursor-pointer ${
                  selected?.editionId === ed.editionId ? 'bg-[#1B1E26]' : ''
                }`}
              >
                <div className="flex justify-between text-xs font-mono">
                  <span className="text-[#DFC07D]">{ed.editionId}</span>
                  <span className="text-[#9CA3AF]">Y{ed.programmeYear} Q{ed.quarter}</span>
                </div>
                <p className="text-xs text-[#9CA3AF] mt-1 capitalize">{ed.status.replace('-', ' ')} · Stage {ed.currentStage}/8</p>
              </button>
            ))}
            {editions.length === 0 && (
              <p className="p-6 text-xs text-[#6B7280]">Initialize the programme from Overview to populate all 16 editions.</p>
            )}
          </div>

          <div className="lg:col-span-7">
            {selected ? (
              <form onSubmit={handleSave} className="border border-[#232730] bg-[#111317] p-6 space-y-4">
                {notice && <StatusNotice tone={notice.tone}>{notice.text}</StatusNotice>}
                <h2 className="font-mono text-base text-[#DFC07D]">{selected.editionId}</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block space-y-1 text-xs text-[#9CA3AF]">
                    <span>Title</span>
                    <input value={selected.title} onChange={(e) => setSelected({ ...selected, title: e.target.value })} className="w-full px-3 py-2 bg-[#0B0C0E] border border-[#232730] text-sm text-[#E6E6E9]" />
                  </label>
                  <label className="block space-y-1 text-xs text-[#9CA3AF]">
                    <span>Status</span>
                    <select value={selected.status} onChange={(e) => setSelected({ ...selected, status: e.target.value as EditionStatus })} className="w-full px-3 py-2 bg-[#0B0C0E] border border-[#232730] text-sm text-[#E6E6E9]">
                      {['planned', 'applications-open', 'registration-closed', 'in-progress', 'completed', 'archived', 'cancelled'].map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1 text-xs text-[#9CA3AF]">
                    <span>Stage (1–8)</span>
                    <input type="number" min={1} max={8} value={selected.currentStage} onChange={(e) => setSelected({ ...selected, currentStage: Number(e.target.value) })} className="w-full px-3 py-2 bg-[#0B0C0E] border border-[#232730] text-sm text-[#E6E6E9]" />
                  </label>
                  <label className="block space-y-1 text-xs text-[#9CA3AF]">
                    <span>Target Participants</span>
                    <input type="number" min={1} max={5000} value={selected.targetParticipants} onChange={(e) => setSelected({ ...selected, targetParticipants: Number(e.target.value) })} className="w-full px-3 py-2 bg-[#0B0C0E] border border-[#232730] text-sm text-[#E6E6E9]" />
                  </label>
                  <label className="block space-y-1 text-xs text-[#9CA3AF]">
                    <span>Registration Opens</span>
                    <input type="date" value={selected.registrationOpensAt || ''} onChange={(e) => setSelected({ ...selected, registrationOpensAt: e.target.value })} className="w-full px-3 py-2 bg-[#0B0C0E] border border-[#232730] text-sm text-[#E6E6E9]" />
                  </label>
                  <label className="block space-y-1 text-xs text-[#9CA3AF]">
                    <span>Ceremony Date</span>
                    <input type="date" value={selected.ceremonyDate || ''} onChange={(e) => setSelected({ ...selected, ceremonyDate: e.target.value })} className="w-full px-3 py-2 bg-[#0B0C0E] border border-[#232730] text-sm text-[#E6E6E9]" />
                  </label>
                </div>
                <label className="block space-y-1 text-xs text-[#9CA3AF]">
                  <span>Public Summary</span>
                  <textarea rows={3} value={selected.summary || ''} onChange={(e) => setSelected({ ...selected, summary: e.target.value })} className="w-full px-3 py-2 bg-[#0B0C0E] border border-[#232730] text-sm text-[#E6E6E9]" />
                </label>
                <label className="flex items-center gap-2 text-xs text-[#9CA3AF]">
                  <input type="checkbox" checked={selected.isPublic} onChange={(e) => setSelected({ ...selected, isPublic: e.target.checked })} className="accent-[#C6A259]" />
                  <span>Visible on public programme pages</span>
                </label>
                <button type="submit" className="px-5 py-2.5 text-xs font-semibold bg-[#C6A259] text-[#0B0C0E] cursor-pointer">
                  Save Edition
                </button>
              </form>
            ) : null}
          </div>
        </div>
      </WorkspaceLayout>
    </StaffGate>
  );
}

export function AdminApplicationsPage() {
  const { firebaseUser, participant } = useAuth();
  const [apps, setApps] = useState<ApplicationDoc[]>([]);
  const [notesMap, setNotesMap] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const load = () => fetchAllApplications().then(setApps).catch(() => {});
  useEffect(() => { load(); }, []);

  const act = async (app: ApplicationDoc, status: ApplicationDoc['status']) => {
    if (!firebaseUser) return;
    setNotice(null);
    try {
      await reviewApplication(
        app.applicationId,
        status,
        notesMap[app.applicationId] ?? app.reviewerNotes ?? '',
        firebaseUser.uid,
        participant?.displayName || 'Organizer',
        app.editionId
      );
      if (status === 'approved' || status === 'invited') {
        await updateParticipantProfile(app.participantId, { eligibilityStatus: 'eligible' });
      }
      setNotice({ tone: 'success', text: `Application ${app.applicationId} updated to ${status}.` });
      await load();
    } catch (err) {
      setNotice({ tone: 'danger', text: err instanceof Error ? err.message : 'Update failed.' });
    }
  };

  return (
    <StaffGate>
      <WorkspaceLayout section="admin" title="Applications & Invitations" subtitle="Review student applications and transparently record eligibility decisions.">
        <div className="space-y-4">
          {notice && <StatusNotice tone={notice.tone}>{notice.text}</StatusNotice>}
          {apps.map((app) => (
            <div key={app.applicationId} className="border border-[#232730] bg-[#111317] p-5 space-y-3 text-sm">
              <div className="flex flex-wrap justify-between gap-2">
                <div>
                  <p className="font-mono text-xs text-[#DFC07D]">{app.applicationId} · {app.editionId} · {app.participantId}</p>
                  <p className="text-base font-semibold text-[#E6E6E9] mt-1">{app.displayName}</p>
                  <p className="text-xs text-[#9CA3AF]">{app.department || '—'} · {app.institution || '—'}</p>
                </div>
                <span className="font-mono text-xs uppercase text-[#9CA3AF]">{app.status}</span>
              </div>
              <p className="text-xs text-[#E6E6E9] leading-relaxed">{app.motivation}</p>
              <input
                placeholder="Reviewer notes (optional)"
                value={notesMap[app.applicationId] ?? app.reviewerNotes ?? ''}
                onChange={(e) => setNotesMap({ ...notesMap, [app.applicationId]: e.target.value })}
                className="w-full px-3 py-2 bg-[#0B0C0E] border border-[#232730] text-xs text-[#E6E6E9]"
              />
              <div className="flex flex-wrap gap-2">
                {(['approved', 'invited', 'waitlisted', 'declined'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => act(app, st)}
                    className={`px-3 py-1.5 text-xs border cursor-pointer capitalize ${
                      st === 'approved' ? 'border-[#C6A259] text-[#DFC07D] hover:bg-[#1B170F]' : 'border-[#232730] text-[#9CA3AF] hover:text-[#E6E6E9]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {apps.length === 0 && (
            <p className="p-8 border border-[#232730] text-center text-sm text-[#6B7280]">No applications submitted yet.</p>
          )}
        </div>
      </WorkspaceLayout>
    </StaffGate>
  );
}

export function AdminParticipantsPage() {
  const { firebaseUser, participant, isSuperAdmin } = useAuth();
  const [list, setList] = useState<ParticipantDoc[]>([]);
  const [keys, setKeys] = useState<PublicKeyDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger' | 'gold'; text: string } | null>(null);

  // Reset participant database options & inline confirmation
  const [eraseApplications, setEraseApplications] = useState(true);
  const [eraseUsers, setEraseUsers] = useState(true);
  const [keepOwnAdminRecord, setKeepOwnAdminRecord] = useState(true);
  const [eraseCryptoActivity, setEraseCryptoActivity] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [busyBackup, setBusyBackup] = useState(false);
  const [busyReset, setBusyReset] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [p, k] = await Promise.all([
        fetchAllParticipants(true).catch(() => []),
        fetchAllPublicKeys().catch(() => []),
      ]);
      setList(p);
      setKeys(k);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleBackup = async () => {
    setBusyBackup(true);
    setNotice(null);
    try {
      const { counts } = await exportParticipantsBackupJson({
        includeApplications: eraseApplications,
        includeUsers: eraseUsers,
        includeCryptoActivity: eraseCryptoActivity,
      });
      const summary = Object.entries(counts)
        .map(([k, v]) => `${v} ${k}`)
        .join(', ');
      setNotice({ tone: 'gold', text: `JSON backup downloaded (${summary}).` });
    } catch (err) {
      setNotice({ tone: 'danger', text: err instanceof Error ? err.message : 'Unable to export backup.' });
    } finally {
      setBusyBackup(false);
    }
  };

  const handleReset = async () => {
    if (!firebaseUser || !isSuperAdmin || confirmText.trim().toUpperCase() !== 'ERASE') return;
    setBusyReset(true);
    setNotice(null);
    try {
      const res = await resetParticipantDatabase({
        currentAdminUid: firebaseUser.uid,
        currentAdminParticipantId: participant?.participantId,
        keepOwnAdminRecord,
        eraseApplications,
        eraseUsers,
        eraseCryptoActivity,
        actorLabel: participant?.displayName || firebaseUser.email || 'Super Admin',
      });
      setConfirmOpen(false);
      setConfirmText('');
      await load();
      const parts = [
        `${res.participantsDeleted} participants`,
        ...(eraseApplications ? [`${res.applicationsDeleted} applications`] : []),
        ...(eraseUsers ? [`${res.usersDeleted} user profiles`] : []),
        ...(eraseCryptoActivity
          ? [
              `${res.keysDeleted} keys`,
              `${res.challengesDeleted} challenges`,
              `${res.connectionsDeleted} connections`,
              `${res.exchangeCodesDeleted} QR codes`,
              `${res.deletionRequestsDeleted} deletion requests`,
            ]
          : []),
      ];
      setNotice({
        tone: 'success',
        text: `Participant database cleared for a fresh start. Erased: ${parts.join(', ')}. Programme, 16 editions, roles, deadline settings, audit logs, certificates, and revocations remain intact.`,
      });
    } catch (err) {
      setNotice({ tone: 'danger', text: err instanceof Error ? err.message : 'Failed to erase participant records.' });
    } finally {
      setBusyReset(false);
    }
  };

  return (
    <StaffGate>
      <WorkspaceLayout section="admin" title="Participant Directory" subtitle="Minimal programme identity records without private emails or phone numbers.">
        <div className="space-y-8">
          {notice && <StatusNotice tone={notice.tone}>{notice.text}</StatusNotice>}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs font-mono text-[#9CA3AF] tabular-nums">
              {loading ? 'Loading records...' : `${list.length} participant record${list.length === 1 ? '' : 's'} loaded`}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => load()}
                className="px-3 py-1.5 text-xs border border-[#232730] text-[#E6E6E9] hover:border-[#C6A259] cursor-pointer"
              >
                Refresh
              </button>
              {isSuperAdmin && (
                <button
                  type="button"
                  disabled={busyBackup}
                  onClick={handleBackup}
                  className="px-3 py-1.5 text-xs border border-[#232730] text-[#DFC07D] hover:border-[#C6A259] disabled:opacity-50 cursor-pointer"
                >
                  {busyBackup ? 'Exporting...' : 'Export Backup (JSON)'}
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto border border-[#232730]">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#111317] text-xs font-mono text-[#6B7280] border-b border-[#232730]">
                <tr>
                  <th className="py-3 px-4">ID</th>
                  <th className="py-3 px-4">Display Name</th>
                  <th className="py-3 px-4">Eligibility</th>
                  <th className="py-3 px-4">Active Key / PoP</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232730]">
                {list.map((p) => {
                  const k = keys.find((item) => item.keyId === p.activeKeyId);
                  return (
                    <tr key={p.participantId}>
                      <td className="py-3 px-4 font-mono text-xs text-[#DFC07D]">{p.participantId}</td>
                      <td className="py-3 px-4 text-[#E6E6E9]">{p.displayName}</td>
                      <td className="py-3 px-4 text-xs capitalize text-[#9CA3AF]">{p.eligibilityStatus}</td>
                      <td className="py-3 px-4 font-mono text-xs text-[#9CA3AF]">
                        {k ? `${shortFingerprint(k.fingerprint)} · ${k.popStatus}` : 'None'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <select
                          value={p.eligibilityStatus}
                          onChange={async (e) => {
                            const nextStatus = e.target.value as ParticipantDoc['eligibilityStatus'];
                            await updateParticipantProfile(p.participantId, {
                              eligibilityStatus: nextStatus,
                            });
                            await logAuditEvent({
                              editionId: p.firstEditionId || 'EDITION-001',
                              actorLabel: participant?.displayName || firebaseUser?.email || 'Organiser',
                              actionType: 'participant.verification_updated',
                              objectType: 'participant',
                              objectId: p.participantId,
                              result: 'success',
                              summary: `Updated participant ${p.participantId} eligibility to ${nextStatus}.`,
                              isPublic: false,
                            });
                            load();
                          }}
                          className="px-2 py-1 bg-[#0B0C0E] border border-[#232730] text-xs text-[#E6E6E9]"
                        >
                          <option value="unreviewed">unreviewed</option>
                          <option value="eligible">eligible</option>
                          <option value="restricted">restricted</option>
                        </select>
                      </td>
                    </tr>
                  );
                })}
                {list.length === 0 && (
                  <tr><td colSpan={5} className="py-8 text-center text-[#6B7280]">No participants registered yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>

          <section className="border border-[#7F2929]/70 bg-[#140E0E] p-6 space-y-5">
            <div className="space-y-1">
              <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#FCA5A5]">Super-Admin Action</p>
              <h2 className="text-base font-semibold text-[#E6E6E9]">Reset Participant Database</h2>
              <p className="text-xs text-[#9CA3AF] leading-relaxed max-w-3xl">
                Permanently erase old participant records to start fresh. Your programme configuration, 16 editions,
                deadline settings, organiser roles, tamper-evident audit logs, issued certificates, revocations, and
                SOCIAL//LINK launch lock are preserved.
              </p>
            </div>

            {!isSuperAdmin ? (
              <p className="text-xs text-[#FCA5A5]">
                Only Super-Admin accounts can erase the participant database. Sign in with the programme owner account to use this action.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-[#E6E6E9]">
                  <label className="flex items-start gap-2.5 p-3 border border-[#232730] bg-[#0B0C0E]/60">
                    <input type="checkbox" checked readOnly className="mt-0.5 accent-[#C6A259]" />
                    <span>
                      <strong className="block text-[#E6E6E9]">Participant Directory (participants)</strong>
                      <span className="text-[#9CA3AF]">Always erased when resetting for a fresh list.</span>
                    </span>
                  </label>
                  <label className="flex items-start gap-2.5 p-3 border border-[#232730] bg-[#0B0C0E]/60 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={eraseApplications}
                      onChange={(e) => setEraseApplications(e.target.checked)}
                      className="mt-0.5 accent-[#C6A259]"
                    />
                    <span>
                      <strong className="block text-[#E6E6E9]">Applications (applications)</strong>
                      <span className="text-[#9CA3AF]">Clears all previously submitted edition applications.</span>
                    </span>
                  </label>
                  <label className="flex items-start gap-2.5 p-3 border border-[#232730] bg-[#0B0C0E]/60 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={eraseUsers}
                      onChange={(e) => setEraseUsers(e.target.checked)}
                      className="mt-0.5 accent-[#C6A259]"
                    />
                    <span>
                      <strong className="block text-[#E6E6E9]">Non-Admin Account Profiles (users)</strong>
                      <span className="text-[#9CA3AF]">Gives returning people a brand-new participant ID on next sign-in.</span>
                    </span>
                  </label>
                  <label className="flex items-start gap-2.5 p-3 border border-[#232730] bg-[#0B0C0E]/60 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={keepOwnAdminRecord}
                      onChange={(e) => setKeepOwnAdminRecord(e.target.checked)}
                      className="mt-0.5 accent-[#C6A259]"
                    />
                    <span>
                      <strong className="block text-[#E6E6E9]">Keep My Super-Admin Record</strong>
                      <span className="text-[#9CA3AF]">Preserves your own participant profile in the directory.</span>
                    </span>
                  </label>
                  <label className="flex items-start gap-2.5 p-3 border border-[#232730] bg-[#0B0C0E]/60 cursor-pointer md:col-span-2">
                    <input
                      type="checkbox"
                      checked={eraseCryptoActivity}
                      onChange={(e) => setEraseCryptoActivity(e.target.checked)}
                      className="mt-0.5 accent-[#C6A259]"
                    />
                    <span>
                      <strong className="block text-[#E6E6E9]">Also Erase Ceremony Keys &amp; Activity (optional)</strong>
                      <span className="text-[#9CA3AF]">
                        Deletes public keys, PoP challenges, connections, QR exchange codes, and deletion requests. Issued certificates and revocations are never deleted.
                      </span>
                    </span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    disabled={busyBackup || busyReset}
                    onClick={handleBackup}
                    className="px-4 py-2 text-xs border border-[#232730] bg-[#111317] text-[#DFC07D] hover:border-[#C6A259] disabled:opacity-50 cursor-pointer"
                  >
                    {busyBackup ? 'Exporting Backup...' : '1. Download JSON Backup First'}
                  </button>
                  <button
                    type="button"
                    disabled={busyReset}
                    onClick={() => {
                      setConfirmText('');
                      setConfirmOpen(true);
                    }}
                    className="px-4 py-2 text-xs font-semibold bg-[#7F2929] text-[#FEE2E2] hover:bg-[#991B1B] disabled:opacity-50 cursor-pointer"
                  >
                    2. Erase Selected Data
                  </button>
                </div>
              </>
            )}
          </section>

          {confirmOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
              <div className="w-full max-w-md border border-[#7F2929] bg-[#111317] p-6 space-y-4">
                <h3 className="text-base font-semibold text-[#E6E6E9]">Confirm Permanent Database Reset</h3>
                <p className="text-xs text-[#9CA3AF] leading-relaxed">
                  This will permanently delete the selected Firestore records. This action cannot be undone unless you downloaded a backup first.
                  Type <span className="font-mono text-[#FCA5A5] font-semibold">ERASE</span> below to confirm.
                </p>
                <input
                  autoFocus
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder="Type ERASE to confirm"
                  className="w-full px-3 py-2 bg-[#0B0C0E] border border-[#232730] font-mono text-sm text-[#E6E6E9] focus:outline-none focus:border-[#FCA5A5]"
                />
                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    disabled={busyReset}
                    onClick={() => {
                      setConfirmOpen(false);
                      setConfirmText('');
                    }}
                    className="px-4 py-2 text-xs border border-[#232730] text-[#9CA3AF] hover:text-[#E6E6E9] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busyReset || confirmText.trim().toUpperCase() !== 'ERASE'}
                    onClick={handleReset}
                    className="px-4 py-2 text-xs font-semibold bg-[#7F2929] text-[#FEE2E2] hover:bg-[#991B1B] disabled:opacity-40 cursor-pointer"
                  >
                    {busyReset ? 'Erasing...' : 'Permanently Erase'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </WorkspaceLayout>
    </StaffGate>
  );
}

export function AdminCeremonyPage() {
  const { participant } = useAuth();
  const [editions, setEditions] = useState<EditionDoc[]>([]);
  const [activeEdId, setActiveEdId] = useState('EDITION-001');
  const [keys, setKeys] = useState<PublicKeyDoc[]>([]);
  const [certs, setCerts] = useState<CertificateDoc[]>([]);
  const [conns, setConns] = useState<ConnectionDoc[]>([]);

  const load = async () => {
    const [e, k, c, cn] = await Promise.all([
      fetchEditions(true).catch(() => []),
      fetchAllPublicKeys().catch(() => []),
      fetchPublicCertificates().catch(() => []),
      fetchAllConnectionsAdmin().catch(() => []),
    ]);
    setEditions(e);
    setKeys(k);
    setCerts(c);
    setConns(cn);
  };

  useEffect(() => { load(); }, []);

  const current = editions.find((e) => e.editionId === activeEdId) || editions[0];
  const setStage = async (stageNum: number) => {
    if (!current) return;
    await saveEdition({ ...current, currentStage: stageNum, status: 'in-progress' }, participant?.displayName || 'Organizer');
    await load();
  };

  return (
    <StaffGate>
      <WorkspaceLayout section="admin" title="Live Ceremony Control" subtitle="Advance ceremony stages safely without exposing private keys or private application data.">
        {!current ? (
          <StatusNotice tone="gold">Initialize editions in the Overview panel first.</StatusNotice>
        ) : (
          <div className="space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-4 border border-[#232730] bg-[#111317] p-5">
              <select value={current.editionId} onChange={(e) => setActiveEdId(e.target.value)} className="px-3 py-2 bg-[#0B0C0E] border border-[#232730] font-mono text-sm text-[#DFC07D]">
                {editions.map((e) => <option key={e.editionId} value={e.editionId}>{e.editionId}</option>)}
              </select>
              <div className="flex gap-6 text-xs tabular-nums text-[#9CA3AF]">
                <span>Keys: <strong className="text-[#E6E6E9]">{keys.filter((k) => k.editionId === current.editionId).length}</strong></span>
                <span>PoP Verified: <strong className="text-[#DFC07D]">{keys.filter((k) => k.editionId === current.editionId && k.popStatus === 'verified').length}</strong></span>
                <span>Certs: <strong className="text-[#E6E6E9]">{certs.filter((c) => c.editionId === current.editionId).length}</strong></span>
                <span>Mutual Links: <strong className="text-[#E6E6E9]">{conns.filter((c) => c.editionId === current.editionId && c.status === 'mutual').length}</strong></span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {CEREMONY_STAGES.map((st) => (
                <button
                  key={st.number}
                  type="button"
                  onClick={() => setStage(st.number)}
                  className={`text-left p-4 border transition-colors cursor-pointer ${
                    current.currentStage === st.number
                      ? 'border-[#C6A259] bg-[#1B170F]'
                      : 'border-[#232730] bg-[#111317] hover:border-[#6B7280]'
                  }`}
                >
                  <p className="text-xs font-mono text-[#C6A259]">Stage 0{st.number}</p>
                  <p className="text-sm font-semibold text-[#E6E6E9] mt-1">{st.title}</p>
                </button>
              ))}
            </div>
          </div>
        )}
      </WorkspaceLayout>
    </StaffGate>
  );
}

export function AdminAuthorityPage() {
  const { firebaseUser, participant, isCA } = useAuth();
  const [serverStatus, setServerStatus] = useState<{
    serverSigningConfigured: boolean;
    mode: string;
    keyId: string | null;
    publicJwk: PublicEcJwk | null;
    fingerprint: string | null;
    note: string;
  } | null>(null);
  const [issuerKeys, setIssuerKeys] = useState<IssuerKeyDoc[]>([]);
  const [participants, setParticipants] = useState<ParticipantDoc[]>([]);
  const [allKeys, setAllKeys] = useState<PublicKeyDoc[]>([]);
  const [certs, setCerts] = useState<CertificateDoc[]>([]);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger' | 'gold'; text: string } | null>(null);

  // Publish public issuer key form
  const [pubLabel, setPubLabel] = useState('IDENTITY//ZERO Offline CA Key');
  const [pubJwkText, setPubJwkText] = useState('');

  // Issuance form
  const [targetParticipantId, setTargetParticipantId] = useState('');
  const [editionId, setEditionId] = useState('EDITION-001');
  const [certType, setCertType] = useState('Ceremony Participation & Key Custody');
  const [claimText, setClaimText] = useState('Demonstrated ECDSA P-256 proof-of-possession during ceremony');
  const [offlineIssuerKeyId, setOfflineIssuerKeyId] = useState('');
  const [offlineDraftPayload, setOfflineDraftPayload] = useState('');
  const [offlineDraftCertId, setOfflineDraftCertId] = useState('');
  const [offlineSig, setOfflineSig] = useState('');
  const [revokeTarget, setRevokeTarget] = useState<CertificateDoc | null>(null);

  const load = async () => {
    const [st, ik, p, ak, c] = await Promise.all([
      apiGet<typeof serverStatus>('/api/issuer/status').catch(() => null),
      fetchIssuerKeys().catch(() => []),
      fetchAllParticipants(true).catch(() => []),
      fetchAllPublicKeys().catch(() => []),
      fetchPublicCertificates().catch(() => []),
    ]);
    if (st) setServerStatus(st);
    setIssuerKeys(ik);
    setParticipants(p);
    setAllKeys(ak);
    setCerts(c);
    if (ik.length > 0 && !offlineIssuerKeyId) setOfflineIssuerKeyId(ik[0].keyId);
  };

  useEffect(() => { load(); }, []);

  const publishServerPublicKey = async () => {
    if (!serverStatus?.publicJwk || !serverStatus.keyId || !firebaseUser) return;
    try {
      await publishIssuerKey({
        keyId: serverStatus.keyId,
        label: 'Server-Managed CA Signing Key',
        algorithm: 'ECDSA',
        curve: 'P-256',
        hash: 'SHA-256',
        publicJwk: serverStatus.publicJwk,
        fingerprint: serverStatus.fingerprint || (await computePublicKeyFingerprint(serverStatus.publicJwk)),
        mode: 'server',
        status: 'active',
        publishedByUid: firebaseUser.uid,
      }, participant?.displayName || 'CA Officer');
      setNotice({ tone: 'success', text: `Published server CA public key ${serverStatus.keyId}.` });
      await load();
    } catch (err) {
      setNotice({ tone: 'danger', text: err instanceof Error ? err.message : 'Publish failed.' });
    }
  };

  const handlePublishOfflineKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setNotice(null);
    try {
      const parsed = JSON.parse(pubJwkText) as JsonWebKey;
      assertPublicJwk(parsed);
      const clean = sanitizePublicJwk(parsed);
      const fp = await computePublicKeyFingerprint(clean);
      const keyId = `IZ-CA-${fp.slice(0, 8).toUpperCase()}`;
      await publishIssuerKey({
        keyId,
        label: pubLabel.trim().slice(0, 120),
        algorithm: 'ECDSA',
        curve: 'P-256',
        hash: 'SHA-256',
        publicJwk: clean,
        fingerprint: fp,
        mode: 'offline',
        status: 'active',
        publishedByUid: firebaseUser.uid,
      }, participant?.displayName || 'CA Officer');
      setPubJwkText('');
      setNotice({ tone: 'success', text: `Published offline CA public verification key ${keyId}.` });
      await load();
    } catch (err) {
      setNotice({ tone: 'danger', text: err instanceof Error ? err.message : 'Invalid public JWK JSON.' });
    }
  };

  const handleServerSign = async () => {
    const part = participants.find((p) => p.participantId === targetParticipantId);
    const key = allKeys.find((k) => k.keyId === part?.activeKeyId);
    if (!part || !key || !firebaseUser) {
      setNotice({ tone: 'danger', text: 'Select a participant with a registered active key.' });
      return;
    }
    setNotice(null);
    try {
      const certificateId = generateRandomId('CERT', 6);
      const signed = await apiPost<{
        canonicalPayload: string;
        issuerSignature: string;
        issuerKeyId: string;
        issuedAt: string;
      }>(
        '/api/certificates/sign',
        {
          certificateId,
          programmeId: PROGRAMME_ID,
          editionId,
          participantId: part.participantId,
          participantFingerprint: key.fingerprint,
          certificateType: certType.trim(),
          claims: [claimText.trim()],
        },
        true
      );
      await issueCertificateRecord({
        certificateId,
        programmeId: PROGRAMME_ID,
        editionId,
        participantId: part.participantId,
        ownerUid: part.ownerUid,
        recipientDisplayName: part.displayName,
        keyId: key.keyId,
        participantFingerprint: key.fingerprint,
        certificateType: certType.trim(),
        claims: [claimText.trim()],
        canonicalPayload: signed.canonicalPayload,
        issuerKeyId: signed.issuerKeyId,
        issuerSignature: signed.issuerSignature,
        issuanceMode: 'server',
        status: 'valid',
        disclaimer: INDEPENDENT_DISCLAIMER,
        issuedAt: signed.issuedAt,
        issuedByUid: firebaseUser.uid,
      }, participant?.displayName || 'CA Officer');
      setNotice({ tone: 'success', text: `Issued server-signed certificate ${certificateId}.` });
      await load();
    } catch (err) {
      setNotice({ tone: 'danger', text: err instanceof Error ? err.message : 'Issuance failed.' });
    }
  };

  const prepareOfflinePayload = () => {
    const part = participants.find((p) => p.participantId === targetParticipantId);
    const key = allKeys.find((k) => k.keyId === part?.activeKeyId);
    if (!part || !key || !offlineIssuerKeyId) {
      setNotice({ tone: 'danger', text: 'Select a participant with an active key and a published offline issuer key.' });
      return;
    }
    const certId = generateRandomId('CERT', 6);
    const issuedAt = new Date().toISOString();
    const canonical = canonicalizeJson({
      domain: DOMAIN_TAGS.CERTIFICATE,
      certificateId: certId,
      certificateType: certType.trim(),
      claims: [claimText.trim()],
      editionId,
      issuedAt,
      issuerKeyId: offlineIssuerKeyId,
      participantFingerprint: key.fingerprint,
      participantId: part.participantId,
      programmeId: PROGRAMME_ID,
      replacesCertificateId: null,
    });
    setOfflineDraftCertId(certId);
    setOfflineDraftPayload(canonical);
    setNotice({ tone: 'gold', text: 'Canonical payload ready. Sign these exact UTF-8 bytes offline with your CA private key and paste the base64url ECDSA signature below.' });
  };

  const publishOfflineSignedCert = async () => {
    const part = participants.find((p) => p.participantId === targetParticipantId);
    const key = allKeys.find((k) => k.keyId === part?.activeKeyId);
    const issuerKey = issuerKeys.find((k) => k.keyId === offlineIssuerKeyId);
    if (!part || !key || !issuerKey || !offlineDraftPayload || !offlineSig.trim() || !firebaseUser) return;
    setNotice(null);
    try {
      const valid = await verifyCanonicalString(issuerKey.publicJwk, offlineDraftPayload, offlineSig.trim());
      if (!valid) {
        throw new Error('Signature rejected: does not verify against the selected published issuer public key and exact canonical payload.');
      }
      const parsed = JSON.parse(offlineDraftPayload) as { issuedAt: string; claims: string[]; certificateType: string };
      await issueCertificateRecord({
        certificateId: offlineDraftCertId,
        programmeId: PROGRAMME_ID,
        editionId,
        participantId: part.participantId,
        ownerUid: part.ownerUid,
        recipientDisplayName: part.displayName,
        keyId: key.keyId,
        participantFingerprint: key.fingerprint,
        certificateType: parsed.certificateType,
        claims: parsed.claims,
        canonicalPayload: offlineDraftPayload,
        issuerKeyId: issuerKey.keyId,
        issuerSignature: offlineSig.trim(),
        issuanceMode: 'offline',
        status: 'valid',
        disclaimer: INDEPENDENT_DISCLAIMER,
        issuedAt: parsed.issuedAt,
        issuedByUid: firebaseUser.uid,
      }, participant?.displayName || 'CA Officer');
      setOfflineDraftPayload('');
      setOfflineSig('');
      setNotice({ tone: 'success', text: `Verified and published offline-signed certificate ${offlineDraftCertId}.` });
      await load();
    } catch (err) {
      setNotice({ tone: 'danger', text: err instanceof Error ? err.message : 'Unable to publish certificate.' });
    }
  };

  return (
    <StaffGate>
      <WorkspaceLayout
        section="admin"
        title="Certificate Authority & Signing"
        subtitle="Organizer signing keys are never stored in browser storage, Firestore, or frontend code."
      >
        <div className="space-y-8">
          {!isCA && (
            <StatusNotice tone="gold">Viewing in read-only mode. Issuing or revoking certificates requires the Certificate Authority or Super-Admin role.</StatusNotice>
          )}
          {notice && <StatusNotice tone={notice.tone}>{notice.text}</StatusNotice>}

          <StatusNotice
            tone={serverStatus?.serverSigningConfigured ? 'success' : 'gold'}
            title={serverStatus?.serverSigningConfigured ? 'Protected Server CA Key Active' : 'Offline CA Signing Mode Active'}
          >
            <p>{serverStatus?.note || 'Checking signing configuration...'}</p>
            {serverStatus?.serverSigningConfigured && isCA && (
              <button type="button" onClick={publishServerPublicKey} className="mt-3 px-4 py-2 text-xs font-semibold bg-[#C6A259] text-[#0B0C0E] cursor-pointer">
                Publish Server Public Key to Registry
              </button>
            )}
          </StatusNotice>

          {/* Publish Offline Issuer Public Key */}
          <form onSubmit={handlePublishOfflineKey} className="border border-[#232730] bg-[#111317] p-6 space-y-4">
            <h2 className="text-base font-semibold">Publish CA Public Verification Key</h2>
            <p className="text-xs text-[#9CA3AF]">Paste ONLY the public EC P-256 JWK (never include the private &quot;d&quot; field).</p>
            <input value={pubLabel} onChange={(e) => setPubLabel(e.target.value)} className="w-full px-3 py-2 bg-[#0B0C0E] border border-[#232730] text-sm text-[#E6E6E9]" />
            <textarea rows={3} value={pubJwkText} onChange={(e) => setPubJwkText(e.target.value)} placeholder='{"kty":"EC","crv":"P-256","x":"...","y":"..."}' className="w-full px-3 py-2 bg-[#0B0C0E] border border-[#232730] font-mono text-xs text-[#E6E6E9]" />
            <button type="submit" disabled={!isCA} className="px-4 py-2 text-xs font-semibold bg-[#C6A259] text-[#0B0C0E] disabled:opacity-50 cursor-pointer">
              Publish Public Key
            </button>
          </form>

          {/* Issue Certificate */}
          <section className="border border-[#232730] bg-[#111317] p-6 space-y-4">
            <h2 className="text-base font-semibold">Issue Certificate</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1 text-xs text-[#9CA3AF]">
                <span>Participant</span>
                <select value={targetParticipantId} onChange={(e) => setTargetParticipantId(e.target.value)} className="w-full px-3 py-2 bg-[#0B0C0E] border border-[#232730] text-sm text-[#E6E6E9]">
                  <option value="">Choose participant...</option>
                  {participants.map((p) => (
                    <option key={p.participantId} value={p.participantId}>
                      {p.displayName} ({p.participantId}) {p.activeKeyId ? '— Key Ready' : '— No Key'}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1 text-xs text-[#9CA3AF]">
                <span>Edition ID</span>
                <input value={editionId} onChange={(e) => setEditionId(e.target.value)} className="w-full px-3 py-2 bg-[#0B0C0E] border border-[#232730] font-mono text-sm text-[#E6E6E9]" />
              </label>
            </div>
            <label className="block space-y-1 text-xs text-[#9CA3AF]">
              <span>Certificate Type</span>
              <input value={certType} onChange={(e) => setCertType(e.target.value)} className="w-full px-3 py-2 bg-[#0B0C0E] border border-[#232730] text-sm text-[#E6E6E9]" />
            </label>
            <label className="block space-y-1 text-xs text-[#9CA3AF]">
              <span>Explicit Claim Attested</span>
              <input value={claimText} onChange={(e) => setClaimText(e.target.value)} className="w-full px-3 py-2 bg-[#0B0C0E] border border-[#232730] text-sm text-[#E6E6E9]" />
            </label>

            <div className="flex flex-wrap gap-3 pt-2">
              {serverStatus?.serverSigningConfigured && (
                <button type="button" disabled={!isCA} onClick={handleServerSign} className="px-5 py-2.5 text-xs font-semibold bg-[#C6A259] text-[#0B0C0E] disabled:opacity-50 cursor-pointer">
                  Sign &amp; Issue via Server CA
                </button>
              )}
              <select value={offlineIssuerKeyId} onChange={(e) => setOfflineIssuerKeyId(e.target.value)} className="px-3 py-2 bg-[#0B0C0E] border border-[#232730] font-mono text-xs text-[#E6E6E9]">
                <option value="">Select Issuer Key...</option>
                {issuerKeys.map((ik) => <option key={ik.keyId} value={ik.keyId}>{ik.keyId} ({ik.mode})</option>)}
              </select>
              <button type="button" disabled={!isCA} onClick={prepareOfflinePayload} className="px-4 py-2 text-xs border border-[#232730] text-[#E6E6E9] hover:border-[#C6A259] disabled:opacity-50 cursor-pointer">
                Prepare Offline Signing Payload
              </button>
            </div>

            {offlineDraftPayload && (
              <div className="space-y-3 pt-4 border-t border-[#232730]">
                <p className="text-xs font-mono text-[#DFC07D]">Canonical Bytes for {offlineDraftCertId}</p>
                <textarea readOnly rows={4} value={offlineDraftPayload} className="w-full px-3 py-2 bg-[#0B0C0E] border border-[#232730] font-mono text-xs text-[#9CA3AF]" />
                <input value={offlineSig} onChange={(e) => setOfflineSig(e.target.value)} placeholder="Paste base64url raw ECDSA P-256 signature (64 bytes)" className="w-full px-3 py-2 bg-[#0B0C0E] border border-[#232730] font-mono text-xs text-[#E6E6E9]" />
                <button type="button" onClick={publishOfflineSignedCert} className="px-5 py-2 text-xs font-semibold bg-[#C6A259] text-[#0B0C0E] cursor-pointer">
                  Verify Signature &amp; Publish Certificate
                </button>
              </div>
            )}
          </section>

          {/* Published Certificates & Revocation */}
          <section className="space-y-3">
            <h2 className="text-base font-semibold">Issued Certificates ({certs.length})</h2>
            <div className="divide-y divide-[#232730] border border-[#232730] bg-[#111317] text-xs">
              {certs.map((c) => (
                <div key={c.certificateId} className="p-4 flex flex-wrap justify-between gap-2">
                  <div>
                    <p className="font-mono text-[#DFC07D]">{c.certificateId} · {c.editionId}</p>
                    <p className="text-[#E6E6E9] mt-0.5">{c.recipientDisplayName} · {c.status}</p>
                  </div>
                  {c.status === 'valid' && isCA && (
                    <button type="button" onClick={() => setRevokeTarget(c)} className="px-3 py-1 border border-[#7F2929] text-[#FCA5A5] cursor-pointer">
                      Revoke
                    </button>
                  )}
                </div>
              ))}
              {certs.length === 0 && <p className="p-6 text-center text-[#6B7280]">No certificates issued yet.</p>}
            </div>
          </section>

          <ConfirmDialog
            open={Boolean(revokeTarget)}
            title="Revoke certificate?"
            description="This creates a permanent entry in the public revocation registry and marks the certificate revoked. Existing bytes remain preserved for historical audit."
            confirmLabel="Revoke Certificate"
            onCancel={() => setRevokeTarget(null)}
            onConfirm={async () => {
              if (!revokeTarget) return;
              await revokeCertificate(revokeTarget.certificateId, revokeTarget.editionId, 'Revoked by authorized signing officer.', participant?.displayName || 'CA Officer');
              setRevokeTarget(null);
              await load();
            }}
          />
        </div>
      </WorkspaceLayout>
    </StaffGate>
  );
}

export function AdminAuditPage() {
  const [events, setEvents] = useState<AuditEventDoc[]>([]);
  useEffect(() => {
    fetchAuditEvents(false).then(setEvents).catch(() => {});
  }, []);

  return (
    <StaffGate>
      <WorkspaceLayout section="admin" title="Audit Log Viewer" subtitle="Append-only tamper-evident SHA-256 hash-chained records.">
        <div className="divide-y divide-[#232730] border border-[#232730] bg-[#111317] text-xs">
          {events.map((ev) => (
            <div key={ev.eventId} className="p-4 space-y-1">
              <div className="flex flex-wrap justify-between gap-2">
                <span className="font-mono text-[#DFC07D]">{ev.eventId} · {ev.actionType}</span>
                <span className="font-mono text-[#6B7280]">{ev.isPublic ? 'public' : 'staff'} · {ev.result}</span>
              </div>
              <p className="text-[#E6E6E9]">{ev.summary}</p>
              <p className="font-mono text-[11px] text-[#6B7280] break-all">prev: {ev.prevHash.slice(0, 20)}… · hash: {ev.eventHash.slice(0, 20)}…</p>
            </div>
          ))}
          {events.length === 0 && <p className="p-8 text-center text-[#6B7280]">No audit events recorded yet.</p>}
        </div>
      </WorkspaceLayout>
    </StaffGate>
  );
}

export function AdminReportsPage() {
  const [editions, setEditions] = useState<EditionDoc[]>([]);
  const [certs, setCerts] = useState<CertificateDoc[]>([]);
  const [revs, setRevs] = useState<RevocationDoc[]>([]);
  const [apps, setApps] = useState<ApplicationDoc[]>([]);

  useEffect(() => {
    Promise.all([
      fetchEditions(true).catch(() => []),
      fetchPublicCertificates().catch(() => []),
      fetchRevocations().catch(() => []),
      fetchAllApplications().catch(() => []),
    ]).then(([e, c, r, a]) => {
      setEditions(e);
      setCerts(c);
      setRevs(r);
      setApps(a);
    });
  }, []);

  const exportFullJson = () => {
    downloadJson('identity-zero-programme-report.json', {
      generatedAt: new Date().toISOString(),
      disclaimer: INDEPENDENT_DISCLAIMER,
      programmeId: PROGRAMME_ID,
      years: [1, 2, 3, 4].map((year) => ({
        year,
        editions: editions.filter((e) => e.programmeYear === year).map((e) => ({
          editionId: e.editionId,
          status: e.status,
          applications: apps.filter((a) => a.editionId === e.editionId).length,
          certificates: certs.filter((c) => c.editionId === e.editionId).length,
          revocations: revs.filter((r) => r.editionId === e.editionId).length,
        })),
      })),
    });
  };

  const exportCsv = () => {
    downloadCsv(
      'identity-zero-editions.csv',
      ['EditionID', 'Year', 'Quarter', 'Status', 'Stage', 'Target', 'Applications', 'Certificates'],
      editions.map((e) => [
        e.editionId,
        e.programmeYear,
        e.quarter,
        e.status,
        e.currentStage,
        e.targetParticipants,
        apps.filter((a) => a.editionId === e.editionId).length,
        certs.filter((c) => c.editionId === e.editionId).length,
      ])
    );
  };

  return (
    <StaffGate>
      <WorkspaceLayout section="admin" title="Annual & Four-Year Reports" subtitle="Generate downloadable JSON and CSV summaries across all 16 editions.">
        <div className="space-y-6">
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={exportFullJson} className="px-5 py-2.5 text-xs font-semibold bg-[#C6A259] text-[#0B0C0E] cursor-pointer">
              Download Four-Year JSON Report
            </button>
            <button type="button" onClick={exportCsv} className="px-5 py-2.5 text-xs border border-[#232730] text-[#E6E6E9] hover:border-[#C6A259] cursor-pointer">
              Download Editions CSV
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
            {[1, 2, 3, 4].map((year) => {
              const yEds = editions.filter((e) => e.programmeYear === year);
              const yIds = new Set(yEds.map((e) => e.editionId));
              return (
                <div key={year} className="border border-[#232730] bg-[#111317] p-5 space-y-2">
                  <p className="text-xs font-mono text-[#C6A259]">Programme Year {year}</p>
                  <p className="text-xl font-semibold text-[#E6E6E9]">{yEds.length} Editions</p>
                  <p className="text-xs text-[#9CA3AF]">
                    {apps.filter((a) => yIds.has(a.editionId)).length} apps · {certs.filter((c) => yIds.has(c.editionId)).length} certs
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </WorkspaceLayout>
    </StaffGate>
  );
}

export function AdminRolesPage() {
  const { firebaseUser, participant, isSuperAdmin } = useAuth();
  const [roles, setRoles] = useState<RoleDoc[]>([]);
  const [uid, setUid] = useState('');
  const [roleVal, setRoleVal] = useState<UserRole>('organizer');
  const [label, setLabel] = useState('');
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const load = () => fetchRoles().then(setRoles).catch(() => {});
  useEffect(() => { load(); }, []);

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !uid.trim()) return;
    setNotice(null);
    try {
      await assignRole(uid.trim(), roleVal, label.trim(), firebaseUser.uid, participant?.displayName || 'Super Admin');
      setUid('');
      setLabel('');
      setNotice({ tone: 'success', text: 'Role assignment saved.' });
      await load();
    } catch (err) {
      setNotice({ tone: 'danger', text: err instanceof Error ? err.message : 'Unable to assign role.' });
    }
  };

  return (
    <StaffGate>
      <WorkspaceLayout section="admin" title="Role & Permission Management" subtitle="Authoritative roles live in /roles/{uid} and are strictly enforced by Firestore Security Rules.">
        <div className="space-y-8">
          {!isSuperAdmin && (
            <StatusNotice tone="gold">Only Super-Admin accounts may grant or revoke administrative roles.</StatusNotice>
          )}
          {notice && <StatusNotice tone={notice.tone}>{notice.text}</StatusNotice>}
          <form onSubmit={handleAssign} className="border border-[#232730] bg-[#111317] p-6 space-y-4 max-w-xl">
            <h2 className="text-base font-semibold">Assign Role</h2>
            <input required value={uid} onChange={(e) => setUid(e.target.value)} placeholder="Firebase Auth UID" className="w-full px-3 py-2 bg-[#0B0C0E] border border-[#232730] font-mono text-sm text-[#E6E6E9]" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select value={roleVal} onChange={(e) => setRoleVal(e.target.value as UserRole)} className="px-3 py-2 bg-[#0B0C0E] border border-[#232730] text-sm text-[#E6E6E9]">
                <option value="participant">participant</option>
                <option value="organizer">organizer</option>
                <option value="ca">ca (signing officer)</option>
                <option value="super_admin">super_admin</option>
              </select>
              <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Label (optional)" className="px-3 py-2 bg-[#0B0C0E] border border-[#232730] text-sm text-[#E6E6E9]" />
            </div>
            <button type="submit" disabled={!isSuperAdmin} className="px-5 py-2 text-xs font-semibold bg-[#C6A259] text-[#0B0C0E] disabled:opacity-50 cursor-pointer">
              Save Role Assignment
            </button>
          </form>

          <div className="divide-y divide-[#232730] border border-[#232730] bg-[#111317] text-xs font-mono">
            {roles.map((r) => (
              <div key={r.uid} className="p-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-[#DFC07D]">{r.uid}</span>
                  <span className="mx-2 text-[#6B7280]">·</span>
                  <span className="text-[#E6E6E9]">{r.role}</span>
                  {r.label && <span className="ml-2 text-[#9CA3AF]">({r.label})</span>}
                </div>
                {isSuperAdmin && r.uid !== firebaseUser?.uid && (
                  <button
                    type="button"
                    onClick={async () => {
                      await removeRole(r.uid);
                      await load();
                    }}
                    className="text-[#FCA5A5] hover:underline cursor-pointer"
                  >
                    Revoke
                  </button>
                )}
              </div>
            ))}
            {roles.length === 0 && <p className="p-6 text-[#6B7280] font-sans">No delegated roles assigned yet (bootstrapped owner holds super_admin).</p>}
          </div>
        </div>
      </WorkspaceLayout>
    </StaffGate>
  );
}
