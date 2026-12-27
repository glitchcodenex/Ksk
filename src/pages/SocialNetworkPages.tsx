import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, Plus, Search, Trash2, UserMinus, UserPlus, X } from 'lucide-react';
import { ConfirmDialog, StatusNotice, WorkspaceLayout } from '../components/Layout';
import {
  ConnectionStateText,
  SafeExternalLink,
  SocialAvatar,
  SocialProfileView,
  visibilityLabel,
} from '../components/SocialShared';
import { useAuth } from '../context/AuthContext';
import { fetchEditions, fetchMyApplications, fetchPublicCertificates } from '../lib/firestoreService';
import {
  acceptSocialRequest,
  createSocialProject,
  deleteContactExchange,
  deleteSocialProject,
  deriveConnectionState,
  fetchContactExchanges,
  fetchDiscoverableProfiles,
  fetchMyParticipantEditions,
  fetchMySocialConnections,
  fetchMySocialRequests,
  fetchOwnProjects,
  fetchPublicParticipantProjects,
  formatSocialError,
  getPeerFromConnection,
  rejectSocialRequest,
  removeSocialConnection,
  sendSocialRequest,
  shareContactInfo,
  updateSocialProject,
  withdrawSocialRequest,
} from '../lib/socialService';
import {
  DEFAULT_EDITIONS_TEMPLATE,
  type ApplicationDoc,
  type CertificateDoc,
  type EditionDoc,
} from '../types/domain';
import {
  isSafeHttpUrl,
  parseCsvTags,
  PROJECT_CATEGORIES,
  TECHNICAL_DOMAINS,
  type ContactExchangeDoc,
  type ParticipantEditionDoc,
  type SocialConnectionDoc,
  type SocialProfileDoc,
  type SocialProjectDoc,
  type SocialRequestDoc,
  type SocialVisibility,
} from '../types/social';

// ─── DISCOVER//ZERO ──────────────────────────────────────────────────────────

export function DiscoverZeroPage() {
  const { firebaseUser, participant } = useAuth();
  const [profiles, setProfiles] = useState<SocialProfileDoc[]>([]);
  const [requests, setRequests] = useState<SocialRequestDoc[]>([]);
  const [connections, setConnections] = useState<SocialConnectionDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [domainFilter, setDomainFilter] = useState('ALL');
  const [interestFilter, setInterestFilter] = useState('ALL');
  const [selected, setSelected] = useState<SocialProfileDoc | null>(null);
  const [selectedProjects, setSelectedProjects] = useState<SocialProjectDoc[]>([]);
  const [note, setNote] = useState('');
  const [busyUid, setBusyUid] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!firebaseUser) return;
    setLoading(true);
    setError(null);
    try {
      const [profs, reqs, conns] = await Promise.all([
        fetchDiscoverableProfiles(),
        fetchMySocialRequests(firebaseUser.uid),
        fetchMySocialConnections(firebaseUser.uid),
      ]);
      setProfiles(profs);
      setRequests(reqs);
      setConnections(conns);
    } catch (err) {
      setError(formatSocialError(err, 'Unable to load discoverable participants.'));
    } finally {
      setLoading(false);
    }
  }, [firebaseUser]);

  useEffect(() => {
    load();
  }, [load]);

  const allInterests = useMemo(() => {
    const set = new Set<string>();
    for (const p of profiles) {
      for (const i of p.interests || []) set.add(i);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [profiles]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return profiles.filter((p) => {
      if (p.uid === firebaseUser?.uid) return false;
      if (domainFilter !== 'ALL' && !(p.expertise || []).includes(domainFilter)) return false;
      if (interestFilter !== 'ALL' && !(p.interests || []).includes(interestFilter)) return false;
      if (!q) return true;
      return (
        p.displayName.toLowerCase().includes(q) ||
        p.participantId.toLowerCase().includes(q) ||
        (p.organization || '').toLowerCase().includes(q) ||
        (p.skills || []).some((s) => s.toLowerCase().includes(q)) ||
        (p.expertise || []).some((e) => e.toLowerCase().includes(q))
      );
    });
  }, [profiles, firebaseUser, searchQuery, domainFilter, interestFilter]);

  const openProfile = async (p: SocialProfileDoc) => {
    setSelected(p);
    setSelectedProjects([]);
    setNote('');
    try {
      const prjs = await fetchPublicParticipantProjects(p.uid);
      setSelectedProjects(prjs);
    } catch {
      setSelectedProjects([]);
    }
  };

  const handleRequest = async (target: SocialProfileDoc, reqNote = '') => {
    if (!firebaseUser || !participant) return;
    setBusyUid(target.uid);
    setNotice(null);
    try {
      await sendSocialRequest({
        senderUid: firebaseUser.uid,
        senderParticipantId: participant.participantId,
        senderDisplayName: participant.displayName || firebaseUser.displayName || 'Participant',
        receiverUid: target.uid,
        receiverParticipantId: target.participantId,
        receiverDisplayName: target.displayName,
        note: reqNote,
      });
      await load();
      setNote('');
      setNotice({ tone: 'success', text: `Connection request sent to ${target.displayName}.` });
    } catch (err) {
      setNotice({ tone: 'danger', text: formatSocialError(err, 'Could not send request.') });
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <WorkspaceLayout
      section="portal"
      title="DISCOVER//ZERO"
      subtitle="Participant-only directory displaying exclusively opted-in members. Private emails and hidden profiles never appear here."
    >
      <div className="space-y-6">
        <div className="border border-[#232730] bg-[#111317] p-5 grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-6 relative">
            <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by display name, participant ID, or skill..."
              className="w-full pl-9 pr-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
            />
          </div>
          <div className="md:col-span-3">
            <select
              value={domainFilter}
              onChange={(e) => setDomainFilter(e.target.value)}
              className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
            >
              <option value="ALL">All Technical Domains</option>
              {TECHNICAL_DOMAINS.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <select
              value={interestFilter}
              onChange={(e) => setInterestFilter(e.target.value)}
              className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
            >
              <option value="ALL">All Interests</option>
              {allInterests.map((i) => (
                <option key={i} value={i}>{i}</option>
              ))}
            </select>
          </div>
        </div>

        {notice && <StatusNotice tone={notice.tone}>{notice.text}</StatusNotice>}
        {error && <StatusNotice tone="danger">{error}</StatusNotice>}
        {loading && <p className="text-sm text-[#9CA3AF]">Loading opted-in participants...</p>}

        {!loading && !error && filtered.length === 0 && (
          <StatusNotice tone="neutral" title="No Matching Participants">
            No opted-in participants match your current filters. To appear in DISCOVER//ZERO yourself, enable opt-in discovery and set visibility to &ldquo;All Verified Participants&rdquo; in{' '}
            <Link to="/social/identity" className="text-[#C6A259] underline">MY//IDENTITY</Link>.
          </StatusNotice>
        )}

        {!loading && filtered.length > 0 && firebaseUser && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filtered.map((p) => {
              const rel = deriveConnectionState(firebaseUser.uid, p.uid, requests, connections);
              return (
                <article
                  key={p.uid}
                  className="border border-[#232730] bg-[#111317] p-5 flex flex-col justify-between gap-4 hover:border-[#8E7138] transition-colors"
                >
                  <div className="space-y-3">
                    <div className="flex items-start gap-3.5">
                      <SocialAvatar name={p.displayName} avatarUrl={p.avatarUrl} size="md" />
                      <div className="min-w-0 flex-1">
                        <h3 className="text-base font-semibold text-[#E6E6E9] truncate">{p.displayName}</h3>
                        <p className="text-xs font-mono text-[#C6A259] tabular-nums">{p.participantId}</p>
                        {p.organization && (
                          <p className="text-xs text-[#9CA3AF] truncate mt-0.5">{p.organization}</p>
                        )}
                      </div>
                      <ConnectionStateText state={rel.state} />
                    </div>
                    {p.bio && (
                      <p className="text-xs text-[#9CA3AF] leading-relaxed line-clamp-2">{p.bio}</p>
                    )}
                    {(p.skills.length > 0 || p.expertise.length > 0) && (
                      <p className="text-[11px] font-mono text-[#6B7280] line-clamp-2">
                        {[...p.expertise, ...p.skills].slice(0, 6).join(' · ')}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-3 border-t border-[#232730]">
                    <button
                      type="button"
                      onClick={() => openProfile(p)}
                      className="text-xs text-[#E6E6E9] hover:text-[#DFC07D] cursor-pointer"
                    >
                      View Profile
                    </button>
                    {rel.state === 'NONE' || rel.state === 'WITHDRAWN' || rel.state === 'REJECTED' ? (
                      <button
                        type="button"
                        disabled={busyUid === p.uid}
                        onClick={() => handleRequest(p)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] disabled:opacity-50 cursor-pointer"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>{busyUid === p.uid ? 'Sending...' : 'Connect'}</span>
                      </button>
                    ) : (
                      <Link to="/social/connections" className="text-xs font-mono text-[#C6A259]">
                        Manage →
                      </Link>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Selected profile modal */}
        {selected && firebaseUser && (
          <div
            className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 overflow-y-auto"
            role="dialog"
            aria-modal="true"
          >
            <div className="max-w-3xl w-full my-8 bg-[#0B0C0E] border border-[#232730] max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between px-6 py-4 border-b border-[#232730] bg-[#111317]">
                <span className="text-xs font-mono text-[#C6A259]">DISCOVER//ZERO PROFILE</span>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  aria-label="Close profile modal"
                  className="p-1 text-[#9CA3AF] hover:text-[#E6E6E9] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-6 space-y-5">
                {(() => {
                  const rel = deriveConnectionState(firebaseUser.uid, selected.uid, requests, connections);
                  return (
                    <>
                      <SocialProfileView
                        profile={selected}
                        isSelf={false}
                        isConnected={rel.state === 'CONNECTED'}
                        projects={selectedProjects}
                      />
                      {(rel.state === 'NONE' || rel.state === 'REJECTED' || rel.state === 'WITHDRAWN') && (
                        <div className="flex flex-col sm:flex-row sm:items-end gap-3 border border-[#232730] bg-[#111317] p-4">
                          <label className="flex-1 space-y-1">
                            <span className="text-xs text-[#E6E6E9]">Optional Note</span>
                            <input
                              type="text"
                              maxLength={300}
                              value={note}
                              onChange={(e) => setNote(e.target.value)}
                              placeholder="Short introduction..."
                              className="w-full px-3 py-2 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                            />
                          </label>
                          <button
                            type="button"
                            disabled={busyUid === selected.uid}
                            onClick={() => handleRequest(selected, note)}
                            className="px-5 py-2.5 text-xs font-semibold bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] cursor-pointer whitespace-nowrap"
                          >
                            Send Connection Request
                          </button>
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
            </div>
          </div>
        )}
      </div>
    </WorkspaceLayout>
  );
}

// ─── CONNECTIONS ─────────────────────────────────────────────────────────────

export function SocialConnectionsPage() {
  const { firebaseUser } = useAuth();
  const [tab, setTab] = useState<'accepted' | 'incoming' | 'sent'>('accepted');
  const [requests, setRequests] = useState<SocialRequestDoc[]>([]);
  const [connections, setConnections] = useState<SocialConnectionDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<SocialConnectionDoc | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!firebaseUser) return;
    setLoading(true);
    setError(null);
    try {
      const [reqs, conns] = await Promise.all([
        fetchMySocialRequests(firebaseUser.uid),
        fetchMySocialConnections(firebaseUser.uid),
      ]);
      setRequests(reqs);
      setConnections(conns);
    } catch (err) {
      setError(formatSocialError(err, 'Failed to load connections.'));
    } finally {
      setLoading(false);
    }
  }, [firebaseUser]);

  useEffect(() => {
    load();
  }, [load]);

  const incoming = requests.filter((r) => r.receiverUid === firebaseUser?.uid && r.status === 'pending');
  const sent = requests.filter((r) => r.senderUid === firebaseUser?.uid && r.status === 'pending');

  const handleAccept = async (req: SocialRequestDoc) => {
    setBusyId(req.requestId);
    setNotice(null);
    try {
      await acceptSocialRequest(req);
      await load();
      setNotice({ tone: 'success', text: `Connected with ${req.senderDisplayName}.` });
    } catch (err) {
      setNotice({ tone: 'danger', text: formatSocialError(err, 'Could not approve connection.') });
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (req: SocialRequestDoc) => {
    setBusyId(req.requestId);
    setNotice(null);
    try {
      await rejectSocialRequest(req.requestId);
      await load();
      setNotice({ tone: 'success', text: `Declined request from ${req.senderDisplayName}.` });
    } catch (err) {
      setNotice({ tone: 'danger', text: formatSocialError(err, 'Could not decline request.') });
    } finally {
      setBusyId(null);
    }
  };

  const handleWithdraw = async (req: SocialRequestDoc) => {
    setBusyId(req.requestId);
    setNotice(null);
    try {
      await withdrawSocialRequest(req.requestId);
      await load();
      setNotice({ tone: 'success', text: `Withdrew request to ${req.receiverDisplayName}.` });
    } catch (err) {
      setNotice({ tone: 'danger', text: formatSocialError(err, 'Could not withdraw request.') });
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveConfirmed = async () => {
    if (!confirmRemove) return;
    const target = confirmRemove;
    setConfirmRemove(null);
    setBusyId(target.connectionId);
    try {
      await removeSocialConnection(target.connectionId);
      await load();
      setNotice({ tone: 'success', text: 'Connection removed.' });
    } catch (err) {
      setNotice({ tone: 'danger', text: formatSocialError(err, 'Could not remove connection.') });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <WorkspaceLayout
      section="portal"
      title="CONNECTIONS"
      subtitle="Mutual approval only. No one is added to your network without your explicit confirmation."
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-2 border-b border-[#232730] pb-4">
          <button
            type="button"
            onClick={() => setTab('accepted')}
            className={`px-4 py-2 text-xs font-medium border cursor-pointer tabular-nums ${
              tab === 'accepted'
                ? 'border-[#C6A259] bg-[#1B170F] text-[#DFC07D]'
                : 'border-[#232730] text-[#9CA3AF] hover:text-[#E6E6E9]'
            }`}
          >
            Accepted ({connections.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('incoming')}
            className={`px-4 py-2 text-xs font-medium border cursor-pointer tabular-nums ${
              tab === 'incoming'
                ? 'border-[#C6A259] bg-[#1B170F] text-[#DFC07D]'
                : 'border-[#232730] text-[#9CA3AF] hover:text-[#E6E6E9]'
            }`}
          >
            Incoming ({incoming.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('sent')}
            className={`px-4 py-2 text-xs font-medium border cursor-pointer tabular-nums ${
              tab === 'sent'
                ? 'border-[#C6A259] bg-[#1B170F] text-[#DFC07D]'
                : 'border-[#232730] text-[#9CA3AF] hover:text-[#E6E6E9]'
            }`}
          >
            Sent ({sent.length})
          </button>
        </div>

        {notice && <StatusNotice tone={notice.tone}>{notice.text}</StatusNotice>}
        {error && <StatusNotice tone="danger">{error}</StatusNotice>}
        {loading && <p className="text-sm text-[#9CA3AF]">Loading network...</p>}

        {!loading && tab === 'accepted' && firebaseUser && (
          connections.length === 0 ? (
            <StatusNotice title="No Approved Connections Yet">
              Scan a participant QR in <Link to="/social/scan" className="text-[#C6A259] underline">SCAN//LINK</Link> or browse opted-in members in <Link to="/social/discover" className="text-[#C6A259] underline">DISCOVER//ZERO</Link>.
            </StatusNotice>
          ) : (
            <div className="divide-y divide-[#232730] border border-[#232730] bg-[#111317]">
              {connections.map((conn) => {
                const peer = getPeerFromConnection(conn, firebaseUser.uid);
                return (
                  <div key={conn.connectionId} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <SocialAvatar name={peer.displayName} size="sm" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#E6E6E9] truncate">{peer.displayName}</p>
                        <p className="text-xs font-mono text-[#C6A259] tabular-nums">{peer.participantId}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <Link
                        to="/social/contact"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#232730] text-[#E6E6E9] hover:border-[#C6A259]"
                      >
                        <Mail className="w-3.5 h-3.5 text-[#C6A259]" />
                        <span>Exchange Contact</span>
                      </Link>
                      <button
                        type="button"
                        disabled={busyId === conn.connectionId}
                        onClick={() => setConfirmRemove(conn)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#7F2929] text-[#FCA5A5] hover:bg-[#1C1111] cursor-pointer"
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        )}

        {!loading && tab === 'incoming' && (
          incoming.length === 0 ? (
            <StatusNotice title="No Pending Incoming Requests">
              Requests from other participants awaiting your approval will appear here.
            </StatusNotice>
          ) : (
            <div className="divide-y divide-[#232730] border border-[#232730] bg-[#111317]">
              {incoming.map((req) => (
                <div key={req.requestId} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <p className="text-sm font-semibold text-[#E6E6E9]">{req.senderDisplayName}</p>
                    <p className="text-xs font-mono text-[#C6A259] tabular-nums">{req.senderParticipantId}</p>
                    {req.note && <p className="text-xs text-[#9CA3AF] pt-1">&ldquo;{req.note}&rdquo;</p>}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === req.requestId}
                      onClick={() => handleAccept(req)}
                      className="px-4 py-2 text-xs font-semibold bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] cursor-pointer"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={busyId === req.requestId}
                      onClick={() => handleReject(req)}
                      className="px-4 py-2 text-xs border border-[#232730] text-[#9CA3AF] hover:text-[#E6E6E9] cursor-pointer"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )
        )}

        {!loading && tab === 'sent' && (
          sent.length === 0 ? (
            <StatusNotice title="No Pending Outgoing Requests">
              Connection requests you send remain pending until approved by the recipient.
            </StatusNotice>
          ) : (
            <div className="divide-y divide-[#232730] border border-[#232730] bg-[#111317]">
              {sent.map((req) => (
                <div key={req.requestId} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <p className="text-sm font-semibold text-[#E6E6E9]">{req.receiverDisplayName}</p>
                    <p className="text-xs font-mono text-[#C6A259] tabular-nums">{req.receiverParticipantId}</p>
                    {req.note && <p className="text-xs text-[#9CA3AF] pt-1">&ldquo;{req.note}&rdquo;</p>}
                  </div>
                  <button
                    type="button"
                    disabled={busyId === req.requestId}
                    onClick={() => handleWithdraw(req)}
                    className="px-4 py-2 text-xs border border-[#232730] text-[#9CA3AF] hover:text-[#E6E6E9] cursor-pointer shrink-0"
                  >
                    Withdraw
                  </button>
                </div>
              ))}
            </div>
          )
        )}

        <ConfirmDialog
          open={Boolean(confirmRemove)}
          title="Remove Connection?"
          description="Removing this connection revokes connection-only profile access between both participants immediately."
          confirmLabel="Remove Connection"
          onCancel={() => setConfirmRemove(null)}
          onConfirm={handleRemoveConfirmed}
        />
      </div>
    </WorkspaceLayout>
  );
}

// ─── PROJECT//VAULT ──────────────────────────────────────────────────────────

export function ProjectVaultPage() {
  const { firebaseUser, participant } = useAuth();
  const [projects, setProjects] = useState<SocialProjectDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const [editing, setEditing] = useState<SocialProjectDoc | 'new' | null>(null);
  const [detail, setDetail] = useState<SocialProjectDoc | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<SocialProjectDoc | null>(null);
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState('');
  const [shortDescription, setShortDescription] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<string>(PROJECT_CATEGORIES[0]);
  const [techText, setTechText] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [liveUrl, setLiveUrl] = useState('');
  const [visibility, setVisibility] = useState<SocialVisibility>('participants');

  const load = useCallback(async () => {
    if (!firebaseUser) return;
    setLoading(true);
    setError(null);
    try {
      const list = await fetchOwnProjects(firebaseUser.uid);
      setProjects(list);
    } catch (err) {
      setError(formatSocialError(err, 'Failed to load your projects.'));
    } finally {
      setLoading(false);
    }
  }, [firebaseUser]);

  useEffect(() => {
    load();
  }, [load]);

  const openEditor = (p: SocialProjectDoc | 'new') => {
    setEditing(p);
    setNotice(null);
    if (p === 'new') {
      setTitle('');
      setShortDescription('');
      setDescription('');
      setCategory(PROJECT_CATEGORIES[0]);
      setTechText('');
      setGithubUrl('');
      setLiveUrl('');
      setVisibility('participants');
    } else {
      setTitle(p.title);
      setShortDescription(p.shortDescription || '');
      setDescription(p.description);
      setCategory(p.category || PROJECT_CATEGORIES[0]);
      setTechText((p.technologies || []).join(', '));
      setGithubUrl(p.githubUrl || '');
      setLiveUrl(p.liveUrl || '');
      setVisibility(p.visibility);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !participant || !editing) return;
    setNotice(null);

    if (githubUrl.trim() && !isSafeHttpUrl(githubUrl)) {
      setNotice({ tone: 'danger', text: 'GitHub URL must start with https:// or http://.' });
      return;
    }
    if (liveUrl.trim() && !isSafeHttpUrl(liveUrl)) {
      setNotice({ tone: 'danger', text: 'Live URL must start with https:// or http://.' });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title,
        shortDescription,
        description,
        category,
        technologies: parseCsvTags(techText, 15),
        githubUrl,
        liveUrl,
        visibility,
      };
      if (editing === 'new') {
        await createSocialProject({
          ...payload,
          ownerUid: firebaseUser.uid,
          participantId: participant.participantId,
        });
        setNotice({ tone: 'success', text: 'Project added to your vault.' });
      } else {
        await updateSocialProject(editing.projectId, payload);
        setNotice({ tone: 'success', text: 'Project updated.' });
      }
      setEditing(null);
      await load();
    } catch (err) {
      setNotice({ tone: 'danger', text: formatSocialError(err, 'Could not save project.') });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    const target = confirmDelete;
    setConfirmDelete(null);
    try {
      await deleteSocialProject(target.projectId);
      setNotice({ tone: 'success', text: `Deleted "${target.title}".` });
      await load();
    } catch (err) {
      setNotice({ tone: 'danger', text: formatSocialError(err, 'Could not delete project.') });
    }
  };

  return (
    <WorkspaceLayout
      section="portal"
      title="PROJECT//VAULT"
      subtitle="Publish and curate your technical portfolio across programme editions with per-project visibility control."
    >
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-4 border-b border-[#232730] pb-4">
          <p className="text-xs font-mono text-[#6B7280] tabular-nums">{projects.length} project(s)</p>
          <button
            type="button"
            onClick={() => openEditor('new')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Project</span>
          </button>
        </div>

        {notice && <StatusNotice tone={notice.tone}>{notice.text}</StatusNotice>}
        {error && <StatusNotice tone="danger">{error}</StatusNotice>}

        {editing && (
          <form onSubmit={handleSave} className="border border-[#C6A259]/60 bg-[#111317] p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-[#232730] pb-3">
              <h2 className="text-base font-semibold text-[#E6E6E9]">
                {editing === 'new' ? 'New Project Entry' : `Edit: ${editing.title}`}
              </h2>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="text-xs text-[#9CA3AF] hover:text-[#E6E6E9] cursor-pointer"
              >
                Cancel
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="space-y-1.5 block">
                <span className="text-xs font-medium text-[#E6E6E9]">Project Title *</span>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                />
              </label>
              <label className="space-y-1.5 block">
                <span className="text-xs font-medium text-[#E6E6E9]">Category</span>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                >
                  {PROJECT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </label>
            </div>

            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-[#E6E6E9]">Short Summary</span>
              <input
                type="text"
                maxLength={240}
                value={shortDescription}
                onChange={(e) => setShortDescription(e.target.value)}
                placeholder="One-sentence summary shown on project cards."
                className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
              />
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-[#E6E6E9]">Full Description *</span>
              <textarea
                required
                rows={4}
                maxLength={2000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
              />
            </label>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="space-y-1.5 block">
                <span className="text-xs font-medium text-[#E6E6E9]">Technologies (comma-separated)</span>
                <input
                  type="text"
                  value={techText}
                  onChange={(e) => setTechText(e.target.value)}
                  placeholder="TypeScript, WebCrypto, Go"
                  className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                />
              </label>
              <label className="space-y-1.5 block">
                <span className="text-xs font-medium text-[#E6E6E9]">Visibility</span>
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as SocialVisibility)}
                  className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                >
                  <option value="private">Private (Owner Only)</option>
                  <option value="connections">Approved Connections Only</option>
                  <option value="participants">All Verified Participants</option>
                </select>
              </label>
              <label className="space-y-1.5 block">
                <span className="text-xs font-medium text-[#E6E6E9]">GitHub Repository URL</span>
                <input
                  type="url"
                  value={githubUrl}
                  onChange={(e) => setGithubUrl(e.target.value)}
                  placeholder="https://github.com/..."
                  className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                />
              </label>
              <label className="space-y-1.5 block">
                <span className="text-xs font-medium text-[#E6E6E9]">Live Demo URL</span>
                <input
                  type="url"
                  value={liveUrl}
                  onChange={(e) => setLiveUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                />
              </label>
            </div>

            <div className="flex justify-end gap-3">
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 text-xs font-semibold bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Saving...' : editing === 'new' ? 'Create Project' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}

        {loading && <p className="text-sm text-[#9CA3AF]">Loading projects...</p>}

        {!loading && projects.length === 0 && !editing && (
          <StatusNotice title="Your Vault is Empty">
            Add software projects, cryptography experiments, or research papers to showcase on your participant profile.
          </StatusNotice>
        )}

        {!loading && projects.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {projects.map((p) => {
              const vis = visibilityLabel(p.visibility);
              return (
                <article
                  key={p.projectId}
                  className="border border-[#232730] bg-[#111317] p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-base font-semibold text-[#E6E6E9]">{p.title}</h3>
                      <span className="text-[11px] font-mono text-[#6B7280] shrink-0">{p.category}</span>
                    </div>
                    <p className="text-xs text-[#9CA3AF] leading-relaxed">
                      {p.shortDescription || p.description}
                    </p>
                    {p.technologies.length > 0 && (
                      <p className="text-[11px] font-mono text-[#6B7280]">{p.technologies.join(' · ')}</p>
                    )}
                    <div className="flex items-center gap-4 pt-1">
                      <SafeExternalLink href={p.githubUrl} label="Repository" />
                      <SafeExternalLink href={p.liveUrl} label="Live Demo" />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-3 pt-3 border-t border-[#232730]">
                    <span className="inline-flex items-center gap-1.5 text-[11px] text-[#9CA3AF]">
                      {vis.icon}
                      <span>{vis.label}</span>
                    </span>
                    <div className="flex items-center gap-3 text-xs">
                      <button
                        type="button"
                        onClick={() => setDetail(p)}
                        className="text-[#9CA3AF] hover:text-[#E6E6E9] cursor-pointer"
                      >
                        Details
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditor(p)}
                        className="text-[#C6A259] hover:text-[#DFC07D] cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(p)}
                        className="text-[#FCA5A5] hover:underline cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {detail && (
          <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4" role="dialog" aria-modal="true">
            <div className="max-w-xl w-full border border-[#232730] bg-[#111317] p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-mono text-[#C6A259]">{detail.category}</p>
                  <h3 className="text-xl font-semibold text-[#E6E6E9] mt-1">{detail.title}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setDetail(null)}
                  className="text-[#9CA3AF] hover:text-[#E6E6E9] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <p className="text-sm text-[#E6E6E9]/90 leading-relaxed whitespace-pre-wrap">{detail.description}</p>
              {detail.technologies.length > 0 && (
                <p className="text-xs font-mono text-[#6B7280]">{detail.technologies.join(' · ')}</p>
              )}
              <div className="flex items-center gap-5 pt-2 border-t border-[#232730]">
                <SafeExternalLink href={detail.githubUrl} label="GitHub Repository" />
                <SafeExternalLink href={detail.liveUrl} label="Live Demo" />
              </div>
            </div>
          </div>
        )}

        <ConfirmDialog
          open={Boolean(confirmDelete)}
          title="Delete Project?"
          description={`Permanently remove "${confirmDelete?.title || ''}" from your PROJECT//VAULT?`}
          confirmLabel="Delete Project"
          onCancel={() => setConfirmDelete(null)}
          onConfirm={handleDelete}
        />
      </div>
    </WorkspaceLayout>
  );
}

// ─── CONTACT//EXCHANGE ───────────────────────────────────────────────────────

export function ContactExchangePage() {
  const { firebaseUser, participant } = useAuth();
  const [connections, setConnections] = useState<SocialConnectionDoc[]>([]);
  const [exchanges, setExchanges] = useState<ContactExchangeDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const [selectedConnId, setSelectedConnId] = useState('');
  const [includeEmail, setIncludeEmail] = useState(false);
  const [sharedHandle, setSharedHandle] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<ContactExchangeDoc | null>(null);

  const load = useCallback(async () => {
    if (!firebaseUser) return;
    setLoading(true);
    setError(null);
    try {
      const [conns, exs] = await Promise.all([
        fetchMySocialConnections(firebaseUser.uid),
        fetchContactExchanges(firebaseUser.uid),
      ]);
      setConnections(conns);
      setExchanges(exs);
      if (conns.length > 0 && !selectedConnId) {
        setSelectedConnId(conns[0].connectionId);
      }
    } catch (err) {
      setError(formatSocialError(err, 'Failed to load contact exchanges.'));
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, selectedConnId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleShare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !participant) return;
    const conn = connections.find((c) => c.connectionId === selectedConnId);
    if (!conn) {
      setNotice({ tone: 'danger', text: 'Select an approved connection first.' });
      return;
    }
    const peer = getPeerFromConnection(conn, firebaseUser.uid);
    const sharedEmail = includeEmail ? firebaseUser.email || '' : '';
    if (!sharedEmail && !sharedHandle.trim()) {
      setNotice({ tone: 'danger', text: 'Check "Share my email" or enter a preferred contact handle.' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      await shareContactInfo({
        connectionId: conn.connectionId,
        senderUid: firebaseUser.uid,
        senderParticipantId: participant.participantId,
        senderDisplayName: participant.displayName || firebaseUser.displayName || 'Participant',
        receiverUid: peer.uid,
        sharedEmail,
        sharedHandle,
        note,
      });
      setIncludeEmail(false);
      setSharedHandle('');
      setNote('');
      await load();
      setNotice({ tone: 'success', text: `Shared selected contact info with ${peer.displayName}.` });
    } catch (err) {
      setNotice({ tone: 'danger', text: formatSocialError(err, 'Could not share contact details.') });
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    const target = confirmDelete;
    setConfirmDelete(null);
    try {
      await deleteContactExchange(target.exchangeId);
      await load();
      setNotice({ tone: 'success', text: 'Contact exchange record deleted.' });
    } catch (err) {
      setNotice({ tone: 'danger', text: formatSocialError(err, 'Could not delete record.') });
    }
  };

  const received = exchanges.filter((e) => e.receiverUid === firebaseUser?.uid);
  const sent = exchanges.filter((e) => e.senderUid === firebaseUser?.uid);

  return (
    <WorkspaceLayout
      section="portal"
      title="CONTACT//EXCHANGE"
      subtitle="Explicit opt-in contact sharing exclusively between mutually approved connections. Nothing is ever shared automatically."
    >
      <div className="space-y-8">
        {notice && <StatusNotice tone={notice.tone}>{notice.text}</StatusNotice>}
        {error && <StatusNotice tone="danger">{error}</StatusNotice>}
        {loading && <p className="text-sm text-[#9CA3AF]">Loading contact exchanges...</p>}

        {!loading && connections.length === 0 && (
          <StatusNotice title="No Approved Connections Yet">
            You must be mutually connected with a participant before exchanging private contact information. Visit{' '}
            <Link to="/social/connections" className="text-[#C6A259] underline">CONNECTIONS</Link> or{' '}
            <Link to="/social/scan" className="text-[#C6A259] underline">SCAN//LINK</Link>.
          </StatusNotice>
        )}

        {!loading && connections.length > 0 && firebaseUser && (
          <form onSubmit={handleShare} className="border border-[#232730] bg-[#111317] p-6 space-y-5">
            <h2 className="text-base font-semibold text-[#E6E6E9] border-b border-[#232730] pb-3">
              Share Contact Information (Consent Required)
            </h2>
            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-[#E6E6E9]">Recipient Connection</span>
              <select
                value={selectedConnId}
                onChange={(e) => setSelectedConnId(e.target.value)}
                className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
              >
                {connections.map((c) => {
                  const peer = getPeerFromConnection(c, firebaseUser.uid);
                  return (
                    <option key={c.connectionId} value={c.connectionId}>
                      {peer.displayName} ({peer.participantId})
                    </option>
                  );
                })}
              </select>
            </label>

            <label className="flex items-start gap-3 p-4 border border-[#232730] bg-[#0B0C0E] cursor-pointer">
              <input
                type="checkbox"
                checked={includeEmail}
                onChange={(e) => setIncludeEmail(e.target.checked)}
                className="mt-1 accent-[#C6A259]"
              />
              <span className="text-xs leading-relaxed">
                <span className="block font-medium text-[#E6E6E9]">
                  Explicitly share my account email ({firebaseUser.email})
                </span>
                <span className="text-[#9CA3AF]">
                  Unchecked by default. Only the selected recipient will see this entry, and you can delete it anytime.
                </span>
              </span>
            </label>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="space-y-1.5 block">
                <span className="text-xs font-medium text-[#E6E6E9]">Preferred Handle (optional)</span>
                <input
                  type="text"
                  maxLength={160}
                  value={sharedHandle}
                  onChange={(e) => setSharedHandle(e.target.value)}
                  placeholder="Signal, Discord, Matrix, or Telegram handle"
                  className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                />
              </label>
              <label className="space-y-1.5 block">
                <span className="text-xs font-medium text-[#E6E6E9]">Note (optional)</span>
                <input
                  type="text"
                  maxLength={300}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Let's collaborate on the Q2 project"
                  className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                />
              </label>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2.5 text-xs font-semibold bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Sharing...' : 'Share Selected Info'}
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-[#E6E6E9]">Shared With You ({received.length})</h2>
            {received.length === 0 ? (
              <p className="text-xs text-[#6B7280] border border-[#232730] bg-[#111317] p-4">
                No contact details have been shared with you yet.
              </p>
            ) : (
              <div className="space-y-3">
                {received.map((ex) => (
                  <div key={ex.exchangeId} className="border border-[#232730] bg-[#111317] p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-[#E6E6E9]">{ex.senderDisplayName}</p>
                        <p className="text-[11px] font-mono text-[#C6A259]">{ex.senderParticipantId}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(ex)}
                        aria-label="Delete received contact"
                        className="text-[#9CA3AF] hover:text-[#FCA5A5] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    {ex.sharedEmail && (
                      <p className="text-xs font-mono text-[#E6E6E9] break-all">{ex.sharedEmail}</p>
                    )}
                    {ex.sharedHandle && (
                      <p className="text-xs text-[#9CA3AF]">{ex.sharedHandle}</p>
                    )}
                    {ex.note && <p className="text-xs text-[#9CA3AF] italic">&ldquo;{ex.note}&rdquo;</p>}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-[#E6E6E9]">You Shared ({sent.length})</h2>
            {sent.length === 0 ? (
              <p className="text-xs text-[#6B7280] border border-[#232730] bg-[#111317] p-4">
                You have not shared contact details with anyone yet.
              </p>
            ) : (
              <div className="space-y-3">
                {sent.map((ex) => (
                  <div key={ex.exchangeId} className="border border-[#232730] bg-[#111317] p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-mono text-[#6B7280]">{ex.exchangeId}</p>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(ex)}
                        className="inline-flex items-center gap-1 text-xs text-[#FCA5A5] hover:underline cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Revoke</span>
                      </button>
                    </div>
                    {ex.sharedEmail && (
                      <p className="text-xs font-mono text-[#E6E6E9] break-all">{ex.sharedEmail}</p>
                    )}
                    {ex.sharedHandle && (
                      <p className="text-xs text-[#9CA3AF]">{ex.sharedHandle}</p>
                    )}
                    {ex.note && <p className="text-xs text-[#9CA3AF] italic">&ldquo;{ex.note}&rdquo;</p>}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <ConfirmDialog
          open={Boolean(confirmDelete)}
          title="Delete Contact Exchange Record?"
          description="This permanently removes the shared contact entry for both participants."
          confirmLabel="Delete Record"
          onCancel={() => setConfirmDelete(null)}
          onConfirm={handleDelete}
        />
      </div>
    </WorkspaceLayout>
  );
}

// ─── EDITION//HISTORY ────────────────────────────────────────────────────────

export function EditionHistoryPage() {
  const { firebaseUser, participant } = useAuth();
  const [editions, setEditions] = useState<EditionDoc[]>([]);
  const [records, setRecords] = useState<ParticipantEditionDoc[]>([]);
  const [apps, setApps] = useState<ApplicationDoc[]>([]);
  const [certs, setCerts] = useState<CertificateDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!firebaseUser) return;
    setLoading(true);
    Promise.all([
      fetchEditions(false).catch(() => []),
      fetchMyParticipantEditions(firebaseUser.uid).catch(() => []),
      fetchMyApplications(firebaseUser.uid).catch(() => []),
      fetchPublicCertificates().catch(() => []),
    ])
      .then(([eds, recs, myApps, allCerts]) => {
        setEditions(eds);
        setRecords(recs);
        setApps(myApps);
        setCerts(
          participant
            ? allCerts.filter((c) => c.participantId === participant.participantId)
            : []
        );
      })
      .catch((err) => setError(formatSocialError(err, 'Unable to load edition history.')))
      .finally(() => setLoading(false));
  }, [firebaseUser, participant]);

  const timeline = useMemo(() => {
    const byId = new Map<string, EditionDoc>();
    for (const e of editions) byId.set(e.editionId, e);
    return DEFAULT_EDITIONS_TEMPLATE.map((tmpl, idx) => {
      const live = byId.get(tmpl.editionId);
      const record = records.find((r) => r.editionId === tmpl.editionId);
      const app = apps.find((a) => a.editionId === tmpl.editionId);
      const cert = certs.find((c) => c.editionId === tmpl.editionId);
      return {
        editionId: tmpl.editionId,
        editionNumber: idx + 1,
        programmeYear: tmpl.programmeYear,
        quarter: tmpl.quarter,
        title: live?.title || tmpl.title,
        summary: live?.summary || tmpl.summary,
        status: live?.status || tmpl.status,
        record,
        app,
        cert,
      };
    });
  }, [editions, records, apps, certs]);

  const participatedCount = timeline.filter(
    (t) => t.record || t.cert || t.app?.status === 'approved'
  ).length;

  return (
    <WorkspaceLayout
      section="portal"
      title="EDITION//HISTORY"
      subtitle="Your persistent record across all 16 quarterly ceremonies (Year 1–4). Prior editions are preserved without overwriting."
    >
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="border border-[#232730] bg-[#111317] p-5">
            <p className="text-[11px] font-mono text-[#6B7280] uppercase">Persistent Identity</p>
            <p className="text-lg font-mono font-semibold text-[#C6A259] tabular-nums mt-1">
              {participant?.participantId || '—'}
            </p>
          </div>
          <div className="border border-[#232730] bg-[#111317] p-5">
            <p className="text-[11px] font-mono text-[#6B7280] uppercase">Programme Editions</p>
            <p className="text-lg font-mono font-semibold text-[#E6E6E9] tabular-nums mt-1">16 (4 × Q1–Q4)</p>
          </div>
          <div className="border border-[#232730] bg-[#111317] p-5">
            <p className="text-[11px] font-mono text-[#6B7280] uppercase">Editions Recorded</p>
            <p className="text-lg font-mono font-semibold text-[#86EFAC] tabular-nums mt-1">
              {participatedCount}
            </p>
          </div>
        </div>

        {error && <StatusNotice tone="danger">{error}</StatusNotice>}
        {loading && <p className="text-sm text-[#9CA3AF]">Loading 16-edition timeline...</p>}

        {!loading && (
          <div className="overflow-x-auto border border-[#232730] bg-[#111317]">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#232730] text-[11px] font-mono text-[#6B7280] uppercase">
                  <th className="py-3 px-4">Edition</th>
                  <th className="py-3 px-4">Year / Qtr</th>
                  <th className="py-3 px-4">Theme</th>
                  <th className="py-3 px-4">Your Status</th>
                  <th className="py-3 px-4">Certificate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232730]/70">
                {timeline.map((item) => {
                  const statusLabel = item.cert
                    ? 'Certified'
                    : item.record
                    ? item.record.participationStatus
                    : item.app
                    ? `Application: ${item.app.status}`
                    : 'Not Joined';
                  const highlight = Boolean(item.cert || item.record || item.app?.status === 'approved');
                  return (
                    <tr key={item.editionId} className={highlight ? 'bg-[#16191F]/60' : ''}>
                      <td className="py-3 px-4 font-mono text-xs text-[#C6A259] tabular-nums whitespace-nowrap">
                        {item.editionId}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-[#9CA3AF] tabular-nums whitespace-nowrap">
                        Y{item.programmeYear} · Q{item.quarter}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#E6E6E9] min-w-[200px]">
                        {item.title}
                      </td>
                      <td
                        className={`py-3 px-4 font-mono text-xs capitalize whitespace-nowrap ${
                          highlight ? 'text-[#86EFAC]' : 'text-[#6B7280]'
                        }`}
                      >
                        {statusLabel}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs whitespace-nowrap">
                        {item.cert ? (
                          <Link
                            to={`/verify?cert=${encodeURIComponent(item.cert.certificateId)}`}
                            className="text-[#DFC07D] hover:underline"
                          >
                            {item.cert.certificateId}
                          </Link>
                        ) : (
                          <span className="text-[#6B7280]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </WorkspaceLayout>
  );
}
