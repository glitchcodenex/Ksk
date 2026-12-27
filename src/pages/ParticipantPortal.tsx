import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ConfirmDialog, StatusNotice, WorkspaceLayout } from '../components/Layout';
import { QrCameraScanner, QrDisplay } from '../components/QrComponents';
import { useAuth } from '../context/AuthContext';
import { apiPost } from '../lib/api';
import { canonicalizeJson, formatFingerprint } from '../lib/canonical';
import {
  DOMAIN_TAGS,
  computePublicKeyFingerprint,
  exportPublicJwk,
  generateIdentityKeyPair,
  generateRandomId,
  shortFingerprint,
  signCanonicalString,
  type PublicEcJwk,
} from '../lib/crypto';
import {
  checkKeystoreSupport,
  getDeviceKey,
  listDeviceKeys,
  saveDeviceKey,
} from '../lib/keystore';
import {
  approveConnectionAsB,
  consumeChallengeRecord,
  createConnectionRequest,
  createDeletionRequest,
  createExchangeCode,
  downloadJson,
  fetchAllPublicKeys,
  fetchConnectionsForUser,
  fetchDeletionRequests,
  fetchEditions,
  fetchKeysForParticipant,
  fetchMyApplications,
  fetchMyChallenges,
  fetchPublicCertificates,
  recordKeyPopVerified,
  registerPublicKey,
  resolveExchangeCode,
  saveChallengeRecord,
  updateConnectionStatus,
  updateKeyStatus,
  updateParticipantProfile,
} from '../lib/firestoreService';
import {
  CEREMONY_STAGES,
  DEFAULT_EDITIONS_TEMPLATE,
  type ApplicationDoc,
  type CertificateDoc,
  type ChallengeDoc,
  type ConnectionDoc,
  type DeletionRequestDoc,
  type EditionDoc,
  type ExchangeCodeDoc,
  type PublicKeyDoc,
} from '../types/domain';

export function DashboardPage() {
  const { firebaseUser, participant, refreshProfile } = useAuth();
  const [apps, setApps] = useState<ApplicationDoc[]>([]);
  const [keys, setKeys] = useState<PublicKeyDoc[]>([]);
  const [certs, setCerts] = useState<CertificateDoc[]>([]);
  const [conns, setConns] = useState<ConnectionDoc[]>([]);
  const [editions, setEditions] = useState<EditionDoc[]>(DEFAULT_EDITIONS_TEMPLATE);

  useEffect(() => {
    refreshProfile().catch(() => {});
    fetchEditions(false).then((list) => { if (list.length > 0) setEditions(list); }).catch(() => {});
  }, [refreshProfile]);

  useEffect(() => {
    if (!firebaseUser || !participant) return;
    fetchMyApplications(firebaseUser.uid).then(setApps).catch(() => {});
    fetchKeysForParticipant(participant.participantId).then(setKeys).catch(() => {});
    fetchPublicCertificates()
      .then((all) => setCerts(all.filter((c) => c.participantId === participant.participantId)))
      .catch(() => {});
    fetchConnectionsForUser(firebaseUser.uid).then(setConns).catch(() => {});
  }, [firebaseUser, participant]);

  const activeKey = keys.find((k) => k.status === 'active');
  const mutualCount = conns.filter((c) => c.status === 'mutual').length;
  const activeEdition = editions.find((e) => e.editionId === (participant?.firstEditionId || 'EDITION-001')) || editions[0];

  return (
    <WorkspaceLayout
      section="portal"
      title={`Welcome, ${participant?.displayName || 'Participant'}`}
      subtitle="Manage your persistent programme identity, on-device cryptographic keys, verification receipts, certificates, and mutually signed connections."
    >
      <div className="space-y-10">
        <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#232730] bg-[#111317] divide-y lg:divide-y-0 lg:divide-x divide-[#232730]">
          <div className="p-5">
            <p className="text-xs font-mono text-[#6B7280]">Eligibility</p>
            <p className="text-lg font-semibold text-[#E6E6E9] mt-1 capitalize">{participant?.eligibilityStatus || 'unreviewed'}</p>
            <p className="text-xs text-[#9CA3AF] mt-1">{apps.length} application{apps.length === 1 ? '' : 's'}</p>
          </div>
          <div className="p-5">
            <p className="text-xs font-mono text-[#6B7280]">Active Key</p>
            <p className="text-lg font-semibold text-[#E6E6E9] mt-1">{activeKey ? 'Registered' : 'Not created'}</p>
            <p className="text-xs font-mono text-[#9CA3AF] mt-1">
              {activeKey ? shortFingerprint(activeKey.fingerprint) : 'Create in Keys'}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs font-mono text-[#6B7280]">Proof of Possession</p>
            <p className="text-lg font-semibold mt-1 text-[#DFC07D]">
              {activeKey?.popStatus === 'verified' ? 'Verified' : 'Pending'}
            </p>
            <p className="text-xs text-[#9CA3AF] mt-1">ECDSA P-256 · SHA-256</p>
          </div>
          <div className="p-5">
            <p className="text-xs font-mono text-[#6B7280]">Records</p>
            <p className="text-lg font-semibold text-[#E6E6E9] mt-1 tabular-nums">{certs.length} certs · {mutualCount} links</p>
            <p className="text-xs text-[#9CA3AF] mt-1">{activeEdition.editionId}</p>
          </div>
        </div>

        {/* Ceremony Progress */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-[#E6E6E9]">
              Ceremony Progress · {activeEdition.editionId}
            </h2>
            <span className="text-xs font-mono text-[#C6A259] tabular-nums">
              Stage {activeEdition.currentStage} / 8
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-t border-l border-[#232730]">
            {CEREMONY_STAGES.map((st) => {
              const done = st.number < activeEdition.currentStage;
              const current = st.number === activeEdition.currentStage;
              return (
                <div
                  key={st.number}
                  className={`p-4 border-r border-b border-[#232730] ${
                    current ? 'bg-[#1B170F]' : done ? 'bg-[#111317]' : 'bg-[#0B0C0E]'
                  }`}
                >
                  <p className={`text-[11px] font-mono tabular-nums ${current ? 'text-[#DFC07D]' : done ? 'text-[#86EFAC]' : 'text-[#6B7280]'}`}>
                    0{st.number} · {current ? 'Current' : done ? 'Complete' : 'Upcoming'}
                  </p>
                  <p className="text-sm font-medium text-[#E6E6E9] mt-1">{st.title}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Next Actions */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Link to="/keys" className="border border-[#232730] bg-[#111317] p-5 hover:border-[#C6A259] transition-colors">
            <p className="text-xs font-mono text-[#C6A259] mb-2">Step 01</p>
            <h3 className="text-base font-semibold text-[#E6E6E9]">Generate Device Key</h3>
            <p className="text-xs text-[#9CA3AF] mt-1">Create a non-extractable ECDSA P-256 key pair inside your browser.</p>
          </Link>
          <Link to="/verification" className="border border-[#232730] bg-[#111317] p-5 hover:border-[#C6A259] transition-colors">
            <p className="text-xs font-mono text-[#C6A259] mb-2">Step 02</p>
            <h3 className="text-base font-semibold text-[#E6E6E9]">Prove Key Possession</h3>
            <p className="text-xs text-[#9CA3AF] mt-1">Sign a fresh single-use server challenge to verify key control.</p>
          </Link>
          <Link to="/exchange" className="border border-[#232730] bg-[#111317] p-5 hover:border-[#C6A259] transition-colors">
            <p className="text-xs font-mono text-[#C6A259] mb-2">Step 03</p>
            <h3 className="text-base font-semibold text-[#E6E6E9]">QR Identity Exchange</h3>
            <p className="text-xs text-[#9CA3AF] mt-1">Exchange public references and co-sign mutual connections.</p>
          </Link>
        </section>
      </div>
    </WorkspaceLayout>
  );
}

export function IdentityPage() {
  const { participant, refreshProfile } = useAuth();
  const [displayName, setDisplayName] = useState('');
  const [department, setDepartment] = useState('');
  const [institution, setInstitution] = useState('');
  const [bio, setBio] = useState('');
  const [learningAreas, setLearningAreas] = useState('');
  const [publicVisible, setPublicVisible] = useState(false);
  const [allowConnections, setAllowConnections] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  useEffect(() => {
    if (!participant) return;
    setDisplayName(participant.displayName || '');
    setDepartment(participant.department || '');
    setInstitution(participant.institution || '');
    setBio(participant.bio || '');
    setLearningAreas(participant.learningAreas || '');
    setPublicVisible(Boolean(participant.publicVisible));
    setAllowConnections(Boolean(participant.allowConnections));
  }, [participant]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!participant) return;
    setSaving(true);
    setNotice(null);
    try {
      await updateParticipantProfile(participant.participantId, {
        displayName: displayName.trim(),
        department: department.trim(),
        institution: institution.trim(),
        bio: bio.trim(),
        learningAreas: learningAreas.trim(),
        publicVisible,
        allowConnections,
      });
      await refreshProfile();
      setNotice({ tone: 'success', text: 'Public identity profile updated.' });
    } catch (err) {
      setNotice({ tone: 'danger', text: err instanceof Error ? err.message : 'Unable to save profile.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <WorkspaceLayout
      section="portal"
      title="Programme Identity Profile"
      subtitle="Keep fields minimal. Email addresses, phone numbers, and government IDs are never placed in your public profile."
    >
      <form onSubmit={handleSave} className="max-w-2xl border border-[#232730] bg-[#111317] p-6 sm:p-8 space-y-5">
        {notice && <StatusNotice tone={notice.tone}>{notice.text}</StatusNotice>}
        <div className="text-xs font-mono text-[#6B7280] pb-3 border-b border-[#232730]">
          Permanent Programme ID: <span className="text-[#DFC07D]">{participant?.participantId}</span>
        </div>
        <label className="block space-y-1.5 text-xs text-[#9CA3AF]">
          <span>Display Name</span>
          <input required maxLength={80} value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="w-full px-3 py-2.5 bg-[#0B0C0E] border border-[#232730] text-sm text-[#E6E6E9]" />
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block space-y-1.5 text-xs text-[#9CA3AF]">
            <span>Department (optional)</span>
            <input maxLength={100} value={department} onChange={(e) => setDepartment(e.target.value)} className="w-full px-3 py-2.5 bg-[#0B0C0E] border border-[#232730] text-sm text-[#E6E6E9]" />
          </label>
          <label className="block space-y-1.5 text-xs text-[#9CA3AF]">
            <span>Institution (optional, consented)</span>
            <input maxLength={120} value={institution} onChange={(e) => setInstitution(e.target.value)} className="w-full px-3 py-2.5 bg-[#0B0C0E] border border-[#232730] text-sm text-[#E6E6E9]" />
          </label>
        </div>
        <label className="block space-y-1.5 text-xs text-[#9CA3AF]">
          <span>Areas of Learning</span>
          <input maxLength={240} value={learningAreas} onChange={(e) => setLearningAreas(e.target.value)} className="w-full px-3 py-2.5 bg-[#0B0C0E] border border-[#232730] text-sm text-[#E6E6E9]" />
        </label>
        <label className="block space-y-1.5 text-xs text-[#9CA3AF]">
          <span>Short Introduction</span>
          <textarea rows={3} maxLength={400} value={bio} onChange={(e) => setBio(e.target.value)} className="w-full px-3 py-2.5 bg-[#0B0C0E] border border-[#232730] text-sm text-[#E6E6E9]" />
        </label>
        <div className="space-y-3 pt-2 border-t border-[#232730] text-xs text-[#9CA3AF]">
          <label className="flex items-start gap-3 cursor-pointer">
            <input type="checkbox" checked={publicVisible} onChange={(e) => setPublicVisible(e.target.checked)} className="mt-0.5 accent-[#C6A259]" />
            <span>Opt in to public profile visibility (display name, optional department/institution, learning areas).</span>
          </label>
          <label className="flex items-start gap-3 cursor-pointer">
            <input type="checkbox" checked={allowConnections} onChange={(e) => setAllowConnections(e.target.checked)} className="mt-0.5 accent-[#C6A259]" />
            <span>Allow other participants to send consent-based connection requests via QR exchange.</span>
          </label>
        </div>
        <button type="submit" disabled={saving} className="px-5 py-2.5 text-sm font-semibold bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] disabled:opacity-50 cursor-pointer">
          {saving ? 'Saving...' : 'Save Profile'}
        </button>
      </form>
    </WorkspaceLayout>
  );
}

export function KeysPage() {
  const { firebaseUser, participant, refreshProfile } = useAuth();
  const [keys, setKeys] = useState<PublicKeyDoc[]>([]);
  const [localIds, setLocalIds] = useState<string[]>([]);
  const [support, setSupport] = useState<{ supported: boolean; secureContext: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [editionId, setEditionId] = useState('EDITION-001');
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger' | 'gold'; text: string } | null>(null);
  const [confirmAction, setConfirmAction] = useState<{ key: PublicKeyDoc; action: 'rotated' | 'revoked' } | null>(null);

  const load = async () => {
    if (!participant) return;
    const [remote, local, sup] = await Promise.all([
      fetchKeysForParticipant(participant.participantId),
      listDeviceKeys().catch(() => []),
      checkKeystoreSupport(),
    ]);
    setKeys(remote);
    setLocalIds(local.map((l) => l.keyId));
    setSupport(sup);
  };

  useEffect(() => {
    load().catch(() => {});
  }, [participant]);

  const handleGenerate = async () => {
    if (!firebaseUser || !participant) return;
    setBusy(true);
    setNotice(null);
    try {
      const sup = await checkKeystoreSupport();
      if (!sup.supported) {
        throw new Error('This browser does not support Web Crypto ECDSA P-256 + IndexedDB storage.');
      }
      const pair = await generateIdentityKeyPair(false);
      const publicJwk = await exportPublicJwk(pair.publicKey);
      const fingerprint = await computePublicKeyFingerprint(publicJwk);
      const keyId = generateRandomId('KEY', 6);

      // Save non-extractable private key ONLY in IndexedDB on this device
      await saveDeviceKey({
        keyId,
        participantId: participant.participantId,
        fingerprint,
        privateKey: pair.privateKey,
        publicKey: pair.publicKey,
        createdAtIso: new Date().toISOString(),
        extractable: false,
      });

      // Mark previous active keys rotated
      const prevActive = keys.filter((k) => k.status === 'active');
      for (const old of prevActive) {
        await updateKeyStatus(old.keyId, 'rotated', 'Superseded by newly generated key.', old.editionId, participant.displayName);
      }

      // Register ONLY public JWK & fingerprint in Firestore
      await registerPublicKey({
        keyId,
        participantId: participant.participantId,
        ownerUid: firebaseUser.uid,
        editionId,
        algorithm: 'ECDSA',
        curve: 'P-256',
        hash: 'SHA-256',
        publicJwk,
        fingerprint,
        status: 'active',
        popStatus: 'unverified',
      });

      await refreshProfile();
      await load();
      setNotice({
        tone: 'success',
        text: `Generated non-extractable key ${keyId}. Private key stays solely in this browser’s IndexedDB; public JWK registered.`,
      });
    } catch (err) {
      setNotice({ tone: 'danger', text: err instanceof Error ? err.message : 'Key generation failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmStatus = async () => {
    if (!confirmAction || !participant) return;
    const { key, action } = confirmAction;
    setConfirmAction(null);
    setBusy(true);
    try {
      await updateKeyStatus(
        key.keyId,
        action,
        action === 'revoked' ? 'Revoked by key holder from participant portal.' : 'Rotated by key holder.',
        key.editionId,
        participant.displayName
      );
      await load();
      setNotice({ tone: 'gold', text: `Key ${key.keyId} marked as ${action}. Historical record preserved.` });
    } catch (err) {
      setNotice({ tone: 'danger', text: err instanceof Error ? err.message : 'Unable to update key status.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <WorkspaceLayout
      section="portal"
      title="Cryptographic Key Custody"
      subtitle="Generate ECDSA P-256 key pairs locally. Private keys are non-extractable and never leave this device."
    >
      <div className="space-y-8">
        <StatusNotice tone="gold" title="No Private-Key Recovery">
          Non-extractable keys stored in IndexedDB cannot be exported or recovered if you clear
          browser site data or lose this device. If a key is lost, revoke it below and generate a
          new key pair — your prior key history and certificates remain auditable as revoked.
        </StatusNotice>

        {support && !support.supported && (
          <StatusNotice tone="danger">
            Web Crypto or IndexedDB is unavailable in this browser. Switch to an updated HTTPS browser.
          </StatusNotice>
        )}

        {notice && <StatusNotice tone={notice.tone}>{notice.text}</StatusNotice>}

        <div className="border border-[#232730] bg-[#111317] p-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <label className="block space-y-1.5 text-xs text-[#9CA3AF]">
            <span>Edition for New Key</span>
            <select
              value={editionId}
              onChange={(e) => setEditionId(e.target.value)}
              className="px-3 py-2.5 bg-[#0B0C0E] border border-[#232730] text-sm text-[#E6E6E9]"
            >
              {DEFAULT_EDITIONS_TEMPLATE.map((ed) => (
                <option key={ed.editionId} value={ed.editionId}>{ed.editionId}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={handleGenerate}
            className="px-6 py-2.5 text-sm font-semibold bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            {busy ? 'Generating...' : 'Generate New ECDSA P-256 Key'}
          </button>
        </div>

        <section className="space-y-4">
          <h2 className="text-lg font-semibold">Registered Keys ({keys.length})</h2>
          <div className="space-y-4">
            {keys.map((k) => {
              const presentLocally = localIds.includes(k.keyId);
              return (
                <div key={k.keyId} className="border border-[#232730] bg-[#111317] p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-sm text-[#DFC07D]">{k.keyId}</p>
                      <p className="text-xs text-[#9CA3AF] mt-1">
                        {k.algorithm} {k.curve} · {k.hash} · {k.editionId} · Status: {k.status} · PoP: {k.popStatus}
                      </p>
                    </div>
                    <p className={`text-xs font-mono ${presentLocally ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'}`}>
                      {presentLocally ? 'Private key on this device' : 'Not stored on this device'}
                    </p>
                  </div>
                  <p className="font-mono text-xs text-[#9CA3AF] break-all">
                    SHA-256: {formatFingerprint(k.fingerprint)}
                  </p>
                  <div className="flex flex-wrap gap-3 pt-2 border-t border-[#232730]">
                    <button
                      type="button"
                      onClick={() => downloadJson(`${k.keyId}-public-jwk.json`, k.publicJwk)}
                      className="text-xs text-[#E6E6E9] border border-[#232730] px-3 py-1.5 hover:border-[#C6A259] cursor-pointer"
                    >
                      Export Public JWK
                    </button>
                    {k.status === 'active' && (
                      <>
                        <button
                          type="button"
                          onClick={() => setConfirmAction({ key: k, action: 'rotated' })}
                          className="text-xs text-[#9CA3AF] border border-[#232730] px-3 py-1.5 hover:text-[#E6E6E9] cursor-pointer"
                        >
                          Mark Rotated
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmAction({ key: k, action: 'revoked' })}
                          className="text-xs text-[#FCA5A5] border border-[#7F2929] px-3 py-1.5 hover:bg-[#1C1111] cursor-pointer"
                        >
                          Revoke Key
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
            {keys.length === 0 && (
              <p className="p-8 border border-[#232730] text-center text-sm text-[#6B7280]">
                No keys registered yet. Generate your first ECDSA P-256 key pair above.
              </p>
            )}
          </div>
        </section>

        <ConfirmDialog
          open={Boolean(confirmAction)}
          title={confirmAction?.action === 'revoked' ? 'Revoke this key?' : 'Mark key as rotated?'}
          description="This permanently updates the key record and preserves its history in the public registry. Revoked keys are also written to the public revocation registry."
          confirmLabel={confirmAction?.action === 'revoked' ? 'Revoke Key' : 'Mark Rotated'}
          onCancel={() => setConfirmAction(null)}
          onConfirm={handleConfirmStatus}
        />
      </div>
    </WorkspaceLayout>
  );
}

export function VerificationPage() {
  const { firebaseUser, participant } = useAuth();
  const [keys, setKeys] = useState<PublicKeyDoc[]>([]);
  const [challenges, setChallenges] = useState<ChallengeDoc[]>([]);
  const [selectedKeyId, setSelectedKeyId] = useState('');
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<{
    challengeId: string;
    receiptId: string;
    verifiedAt: string;
    verifierMode: string;
    fingerprint: string;
  } | null>(null);
  const [error, setError] = useState('');

  const load = async () => {
    if (!firebaseUser || !participant) return;
    const [kList, cList] = await Promise.all([
      fetchKeysForParticipant(participant.participantId),
      fetchMyChallenges(firebaseUser.uid),
    ]);
    setKeys(kList);
    setChallenges(cList);
    const active = kList.find((k) => k.status === 'active');
    if (active && !selectedKeyId) setSelectedKeyId(active.keyId);
  };

  useEffect(() => {
    load().catch(() => {});
  }, [firebaseUser, participant]);

  const runPopFlow = async () => {
    if (!participant || !firebaseUser) return;
    const key = keys.find((k) => k.keyId === selectedKeyId);
    if (!key) return;
    setBusy(true);
    setError('');
    setReceipt(null);
    try {
      // 1. Load non-extractable private key from local IndexedDB
      const stored = await getDeviceKey(key.keyId);
      if (!stored) {
        throw new Error('Private key for this Key ID is not stored in this browser. Use the device that created it, or rotate to a new key.');
      }

      // 2. Request fresh single-use HMAC-bound challenge from backend
      const challenge = await apiPost<{
        challengeId: string;
        nonce: string;
        expiresAt: string;
        purpose: string;
        editionId: string;
        canonicalPayload: string;
        payloadHash: string;
        serverToken: string;
      }>(
        '/api/pop/challenge',
        {
          participantId: participant.participantId,
          keyId: key.keyId,
          editionId: key.editionId,
          purpose: 'key_possession',
        },
        true
      );

      await saveChallengeRecord({
        challengeId: challenge.challengeId,
        participantId: participant.participantId,
        ownerUid: firebaseUser.uid,
        keyId: key.keyId,
        editionId: key.editionId,
        purpose: challenge.purpose,
        nonce: challenge.nonce,
        payloadHash: challenge.payloadHash,
        serverToken: challenge.serverToken,
        expiresAt: challenge.expiresAt,
        status: 'issued',
      });

      // 3. Sign exact canonical challenge bytes locally
      const signature = await signCanonicalString(stored.privateKey, challenge.canonicalPayload);

      // 4. Verify signature & atomically consume challenge on trusted backend
      const verified = await apiPost<{
        verified: boolean;
        challengeId: string;
        receiptId: string;
        verifiedAt: string;
        verifierMode: string;
        fingerprint: string;
      }>(
        '/api/pop/verify',
        {
          serverToken: challenge.serverToken,
          signature,
          publicJwk: key.publicJwk,
          participantId: participant.participantId,
          keyId: key.keyId,
          editionId: key.editionId,
        },
        true
      );

      if (!verified.verified) {
        await consumeChallengeRecord(challenge.challengeId, 'failed');
        throw new Error('Signature verification failed.');
      }

      await consumeChallengeRecord(
        challenge.challengeId,
        'consumed',
        verified.receiptId,
        verified.verifierMode
      );
      await recordKeyPopVerified(key.keyId, verified.receiptId, verified.verifiedAt);
      setReceipt(verified);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Proof-of-possession failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <WorkspaceLayout
      section="portal"
      title="Proof of Possession"
      subtitle="Cryptographically prove control of your private key by signing a fresh single-use server challenge."
    >
      <div className="space-y-8">
        <div className="border border-[#232730] bg-[#111317] p-6 space-y-5">
          <label className="block space-y-1.5 text-xs text-[#9CA3AF]">
            <span>Select Registered Key</span>
            <select
              value={selectedKeyId}
              onChange={(e) => setSelectedKeyId(e.target.value)}
              className="w-full max-w-md px-3 py-2.5 bg-[#0B0C0E] border border-[#232730] text-sm text-[#E6E6E9]"
            >
              <option value="">Choose a key...</option>
              {keys.filter((k) => k.status === 'active').map((k) => (
                <option key={k.keyId} value={k.keyId}>
                  {k.keyId} ({k.editionId}) — {k.popStatus}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={busy || !selectedKeyId}
            onClick={runPopFlow}
            className="px-6 py-2.5 text-sm font-semibold bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'Running Challenge-Response...' : 'Verify Key Possession'}
          </button>
          <p className="text-xs text-[#6B7280] leading-relaxed">
            Flow: backend issues a 256-bit single-use nonce bound to your account and key → browser
            signs canonical JSON locally → backend verifies ECDSA P-256 signature and consumes the
            challenge against replay.
          </p>
        </div>

        {error && <StatusNotice tone="danger">{error}</StatusNotice>}

        {receipt && (
          <StatusNotice tone="success" title="Proof of Possession Verified">
            <div className="space-y-1 font-mono text-xs mt-2">
              <p>Receipt ID: {receipt.receiptId}</p>
              <p>Challenge ID: {receipt.challengeId}</p>
              <p>Verifier: {receipt.verifierMode}</p>
              <p>Verified At: {receipt.verifiedAt}</p>
              <p className="break-all">Fingerprint: {receipt.fingerprint}</p>
            </div>
          </StatusNotice>
        )}

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Recent Challenges ({challenges.length})</h2>
          <div className="divide-y divide-[#232730] border border-[#232730] bg-[#111317] text-xs">
            {challenges.map((c) => (
              <div key={c.challengeId} className="p-4 flex flex-wrap justify-between gap-2">
                <div>
                  <span className="font-mono text-[#DFC07D]">{c.challengeId}</span>
                  <span className="mx-2 text-[#6B7280]">·</span>
                  <span className="text-[#9CA3AF]">{c.keyId}</span>
                </div>
                <span className="font-mono uppercase text-[#9CA3AF]">{c.status}</span>
              </div>
            ))}
            {challenges.length === 0 && (
              <p className="p-6 text-center text-[#6B7280]">No proof-of-possession challenges yet.</p>
            )}
          </div>
        </section>
      </div>
    </WorkspaceLayout>
  );
}

export function CertificatesPage() {
  const { participant } = useAuth();
  const [certs, setCerts] = useState<CertificateDoc[]>([]);

  useEffect(() => {
    if (!participant) return;
    fetchPublicCertificates()
      .then((all) => setCerts(all.filter((c) => c.participantId === participant.participantId)))
      .catch(() => {});
  }, [participant]);

  return (
    <WorkspaceLayout
      section="portal"
      title="Your Issued Certificates"
      subtitle="Cryptographically signed certificates issued by an authorized IDENTITY//ZERO signing officer."
    >
      <div className="space-y-4">
        {certs.map((c) => (
          <div key={c.certificateId} className="border border-[#232730] bg-[#111317] p-6 space-y-4">
            <div className="flex flex-wrap justify-between gap-3">
              <div>
                <p className="font-mono text-sm text-[#DFC07D]">{c.certificateId}</p>
                <p className="text-base font-semibold text-[#E6E6E9] mt-1">{c.certificateType}</p>
                <p className="text-xs text-[#9CA3AF] mt-1">
                  {c.editionId} · Issuer: {c.issuerKeyId} ({c.issuanceMode}) · Status: {c.status}
                </p>
              </div>
              <div className="flex items-center gap-3 self-start">
                <Link
                  to={`/verify?id=${encodeURIComponent(c.certificateId)}`}
                  className="px-3 py-1.5 text-xs font-medium bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D]"
                >
                  Open Public Verification
                </Link>
                <button
                  type="button"
                  onClick={() => downloadJson(`${c.certificateId}.json`, c)}
                  className="px-3 py-1.5 text-xs border border-[#232730] text-[#E6E6E9] hover:border-[#C6A259] cursor-pointer"
                >
                  Download JSON
                </button>
              </div>
            </div>
            <ul className="text-xs text-[#9CA3AF] list-disc list-inside space-y-1">
              {c.claims.map((claim, idx) => <li key={idx}>{claim}</li>)}
            </ul>
          </div>
        ))}
        {certs.length === 0 && (
          <p className="p-8 border border-[#232730] text-center text-sm text-[#6B7280]">
            No certificates have been issued for your participant ID yet. Complete Proof of Possession so organizers can review and issue your certificate.
          </p>
        )}
      </div>
    </WorkspaceLayout>
  );
}

export function ExchangePage() {
  const { firebaseUser, participant } = useAuth();
  const [keys, setKeys] = useState<PublicKeyDoc[]>([]);
  const [myCode, setMyCode] = useState<ExchangeCodeDoc | null>(null);
  const [manualInput, setManualInput] = useState('');
  const [resolved, setResolved] = useState<ExchangeCodeDoc | null>(null);
  const [purpose, setPurpose] = useState('Edition identity exchange');
  const [consent, setConsent] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger' | 'gold'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!participant) return;
    fetchKeysForParticipant(participant.participantId).then(setKeys).catch(() => {});
  }, [participant]);

  const activeKey = keys.find((k) => k.status === 'active');

  const generateMyQr = async () => {
    if (!firebaseUser || !participant || !activeKey) return;
    setBusy(true);
    setNotice(null);
    try {
      const codeId = generateRandomId('EX', 4);
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
      const entry: Omit<ExchangeCodeDoc, 'createdAt'> = {
        codeId,
        participantId: participant.participantId,
        ownerUid: firebaseUser.uid,
        displayName: participant.displayName,
        editionId: activeKey.editionId,
        keyId: activeKey.keyId,
        fingerprint: activeKey.fingerprint,
        expiresAt,
      };
      await createExchangeCode(entry);
      setMyCode(entry);
      setNotice({ tone: 'success', text: `Opaque exchange code ${codeId} created (valid 30 minutes). Contains public identity only.` });
    } catch (err) {
      setNotice({ tone: 'danger', text: err instanceof Error ? err.message : 'Unable to create exchange code.' });
    } finally {
      setBusy(false);
    }
  };

  const lookupCode = async (raw: string) => {
    const clean = raw.trim().toUpperCase();
    setNotice(null);
    setResolved(null);
    setConsent(false);
    if (!clean) return;
    const found = await resolveExchangeCode(clean);
    if (!found) {
      setNotice({ tone: 'danger', text: `No active exchange reference found for "${clean}".` });
      return;
    }
    if (Date.parse(found.expiresAt) < Date.now()) {
      setNotice({ tone: 'danger', text: 'This exchange code has expired. Ask the other participant to generate a fresh code.' });
      return;
    }
    if (found.ownerUid === firebaseUser?.uid) {
      setNotice({ tone: 'gold', text: 'That is your own exchange code. Scan another participant’s code.' });
      return;
    }
    setResolved(found);
  };

  const sendSignedRequest = async () => {
    if (!firebaseUser || !participant || !activeKey || !resolved || !consent) return;
    setBusy(true);
    setNotice(null);
    try {
      const stored = await getDeviceKey(activeKey.keyId);
      if (!stored) {
        throw new Error('Local private key not found in this browser.');
      }
      const connectionId = generateRandomId('CON', 6);
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      const consentStatement = `Both parties consent to record a mutual educational identity link in ${activeKey.editionId}.`;
      const payload = {
        domain: DOMAIN_TAGS.CONNECTION,
        connectionId,
        consentStatement,
        editionId: activeKey.editionId,
        expiresAt,
        participantAId: participant.participantId,
        participantAKeyId: activeKey.keyId,
        participantBId: resolved.participantId,
        purpose: purpose.trim().slice(0, 160),
      };
      const canonicalPayload = canonicalizeJson(payload);
      const signatureA = await signCanonicalString(stored.privateKey, canonicalPayload);

      await createConnectionRequest({
        connectionId,
        editionId: activeKey.editionId,
        participantAId: participant.participantId,
        participantAUid: firebaseUser.uid,
        participantADisplayName: participant.displayName,
        participantAKeyId: activeKey.keyId,
        participantAFingerprint: activeKey.fingerprint,
        participantBId: resolved.participantId,
        participantBUid: resolved.ownerUid,
        participantBDisplayName: resolved.displayName,
        purpose: purpose.trim().slice(0, 160),
        consentStatement,
        canonicalPayload,
        signatureA,
        status: 'pending_b',
        expiresAt,
      });

      setResolved(null);
      setConsent(false);
      setNotice({
        tone: 'success',
        text: `Signed connection request ${connectionId} sent to ${resolved.displayName}. Waiting for their co-signature.`,
      });
    } catch (err) {
      setNotice({ tone: 'danger', text: err instanceof Error ? err.message : 'Unable to send connection request.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <WorkspaceLayout
      section="portal"
      title="QR Identity Exchange"
      subtitle="Share a short-lived opaque reference containing public identity data only. Never contains private keys or emails."
    >
      <div className="space-y-8">
        {!activeKey && (
          <StatusNotice tone="gold">
            Generate an active ECDSA P-256 key in <Link to="/keys" className="underline">Keys</Link> before starting a QR exchange.
          </StatusNotice>
        )}
        {notice && <StatusNotice tone={notice.tone}>{notice.text}</StatusNotice>}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Share side */}
          <section className="border border-[#232730] bg-[#111317] p-6 space-y-5">
            <div>
              <h2 className="text-lg font-semibold text-[#E6E6E9]">Share Your Reference</h2>
              <p className="text-xs text-[#9CA3AF] mt-1">
                Exposes: display name, participant ID, key ID, and SHA-256 fingerprint only.
              </p>
            </div>
            <button
              type="button"
              disabled={!activeKey || busy}
              onClick={generateMyQr}
              className="px-5 py-2.5 text-xs font-semibold bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] disabled:opacity-50 cursor-pointer"
            >
              Generate 30-Min QR Code
            </button>
            {myCode && (
              <div className="space-y-3 pt-2">
                <QrDisplay value={myCode.codeId} size={200} />
                <p className="font-mono text-sm text-[#DFC07D]">Manual Code: {myCode.codeId}</p>
                <p className="text-xs text-[#6B7280]">Expires: {myCode.expiresAt.slice(0, 19).replace('T', ' ')} UTC</p>
              </div>
            )}
          </section>

          {/* Scan side */}
          <section className="border border-[#232730] bg-[#111317] p-6 space-y-5">
            <div>
              <h2 className="text-lg font-semibold text-[#E6E6E9]">Scan or Enter Code</h2>
              <p className="text-xs text-[#9CA3AF] mt-1">
                Use your device camera over HTTPS or paste the opaque reference code manually.
              </p>
            </div>
            <QrCameraScanner onDetected={lookupCode} />
            <form
              onSubmit={(e) => {
                e.preventDefault();
                lookupCode(manualInput);
              }}
              className="flex gap-2"
            >
              <input
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder="EX-XXXXXXXX"
                className="flex-1 px-3 py-2 bg-[#0B0C0E] border border-[#232730] font-mono text-sm text-[#E6E6E9]"
              />
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium border border-[#232730] text-[#E6E6E9] hover:border-[#C6A259] cursor-pointer"
              >
                Resolve
              </button>
            </form>

            {resolved && (
              <div className="border border-[#8E7138]/60 bg-[#1B170F] p-4 space-y-3 text-xs">
                <p className="font-semibold text-[#E6E6E9] text-sm">Confirm Connection Consent</p>
                <p className="text-[#E6E6E9]">Name: {resolved.displayName} ({resolved.participantId})</p>
                <p className="font-mono text-[#DFC07D] break-all">Fingerprint: {resolved.fingerprint}</p>
                <label className="block space-y-1 text-[#9CA3AF]">
                  <span>Purpose</span>
                  <input value={purpose} onChange={(e) => setPurpose(e.target.value)} className="w-full px-2.5 py-1.5 bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]" />
                </label>
                <label className="flex items-start gap-2 text-[#9CA3AF] cursor-pointer">
                  <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 accent-[#C6A259]" />
                  <span>I consent to share my participant ID, display name, and public key fingerprint to request a dual-signed link.</span>
                </label>
                <button
                  type="button"
                  disabled={!consent || !activeKey || busy}
                  onClick={sendSignedRequest}
                  className="px-4 py-2 text-xs font-semibold bg-[#C6A259] text-[#0B0C0E] disabled:opacity-50 cursor-pointer"
                >
                  Sign &amp; Send Request
                </button>
              </div>
            )}
          </section>
        </div>
      </div>
    </WorkspaceLayout>
  );
}

export function NetworkPage() {
  const { firebaseUser, participant } = useAuth();
  const [conns, setConns] = useState<ConnectionDoc[]>([]);
  const [myKeys, setMyKeys] = useState<PublicKeyDoc[]>([]);
  const [allKeys, setAllKeys] = useState<PublicKeyDoc[]>([]);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger' | 'gold'; text: string } | null>(null);
  const [verifyMap, setVerifyMap] = useState<Record<string, boolean>>({});

  const load = async () => {
    if (!firebaseUser || !participant) return;
    const [c, mk, ak] = await Promise.all([
      fetchConnectionsForUser(firebaseUser.uid),
      fetchKeysForParticipant(participant.participantId),
      fetchAllPublicKeys(),
    ]);
    setConns(c);
    setMyKeys(mk);
    setAllKeys(ak);
  };

  useEffect(() => {
    load().catch(() => {});
  }, [firebaseUser, participant]);

  const activeKey = myKeys.find((k) => k.status === 'active');

  const handleCoSign = async (conn: ConnectionDoc) => {
    if (!activeKey) {
      setNotice({ tone: 'danger', text: 'Create an active key before co-signing a connection.' });
      return;
    }
    try {
      const stored = await getDeviceKey(activeKey.keyId);
      if (!stored) {
        throw new Error('Private key not found on this device.');
      }
      const sigB = await signCanonicalString(stored.privateKey, conn.canonicalPayload);

      // Verify BOTH signatures on server before persisting mutual approval
      const keyA = allKeys.find((k) => k.keyId === conn.participantAKeyId);
      if (!keyA) throw new Error('Initiating participant public key not found.');

      const verifyRes = await apiPost<{ bothValid: boolean }>(
        '/api/connections/verify',
        {
          canonicalPayload: conn.canonicalPayload,
          signatureA: conn.signatureA,
          publicJwkA: keyA.publicJwk as PublicEcJwk,
          signatureB: sigB,
          publicJwkB: activeKey.publicJwk as PublicEcJwk,
        },
        false
      );
      if (!verifyRes.bothValid) {
        throw new Error('Dual-signature verification failed. Connection was not approved.');
      }

      await approveConnectionAsB(conn.connectionId, activeKey.keyId, activeKey.fingerprint, sigB);
      setNotice({ tone: 'success', text: `Connection ${conn.connectionId} mutually signed and verified.` });
      await load();
    } catch (err) {
      setNotice({ tone: 'danger', text: err instanceof Error ? err.message : 'Unable to co-sign connection.' });
    }
  };

  const verifyStoredConnection = async (conn: ConnectionDoc) => {
    const keyA = allKeys.find((k) => k.keyId === conn.participantAKeyId);
    const keyB = allKeys.find((k) => k.keyId === conn.participantBKeyId);
    if (!keyA || !keyB || !conn.signatureB) return;
    const res = await apiPost<{ bothValid: boolean }>(
      '/api/connections/verify',
      {
        canonicalPayload: conn.canonicalPayload,
        signatureA: conn.signatureA,
        publicJwkA: keyA.publicJwk,
        signatureB: conn.signatureB,
        publicJwkB: keyB.publicJwk,
      },
      false
    );
    setVerifyMap((prev) => ({ ...prev, [conn.connectionId]: res.bothValid }));
  };

  return (
    <WorkspaceLayout
      section="portal"
      title="Mutually Signed Connections"
      subtitle="Both participants sign the exact same canonical statement with their own private keys."
    >
      <div className="space-y-6">
        {notice && <StatusNotice tone={notice.tone}>{notice.text}</StatusNotice>}
        <p className="text-xs text-[#9CA3AF]">
          Removing or blocking a connection ends active visibility inside your network. Previously
          created cryptographic signatures remain historical mathematical artifacts.
        </p>
        <div className="space-y-4">
          {conns.map((conn) => {
            const isIncoming = conn.participantBUid === firebaseUser?.uid && conn.status === 'pending_b';
            const peerName = conn.participantAUid === firebaseUser?.uid ? conn.participantBDisplayName : conn.participantADisplayName;
            const peerId = conn.participantAUid === firebaseUser?.uid ? conn.participantBId : conn.participantAId;
            return (
              <div key={conn.connectionId} className="border border-[#232730] bg-[#111317] p-5 space-y-3 text-sm">
                <div className="flex flex-wrap justify-between gap-2">
                  <div>
                    <p className="font-mono text-xs text-[#DFC07D]">{conn.connectionId} · {conn.editionId}</p>
                    <p className="text-base font-semibold text-[#E6E6E9] mt-1">{peerName} <span className="font-mono text-xs text-[#6B7280]">({peerId})</span></p>
                    <p className="text-xs text-[#9CA3AF] mt-1">{conn.purpose} · Status: {conn.status}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 self-start">
                    {isIncoming && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleCoSign(conn)}
                          className="px-3 py-1.5 text-xs font-semibold bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] cursor-pointer"
                        >
                          Co-Sign &amp; Approve
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await updateConnectionStatus(conn.connectionId, 'declined');
                            await load();
                          }}
                          className="px-3 py-1.5 text-xs border border-[#232730] text-[#9CA3AF] hover:text-[#E6E6E9] cursor-pointer"
                        >
                          Decline
                        </button>
                      </>
                    )}
                    {conn.status === 'mutual' && (
                      <>
                        <button
                          type="button"
                          onClick={() => verifyStoredConnection(conn)}
                          className="px-3 py-1.5 text-xs border border-[#232730] text-[#E6E6E9] hover:border-[#C6A259] cursor-pointer"
                        >
                          Verify Both Sigs
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await updateConnectionStatus(conn.connectionId, 'removed');
                            await load();
                          }}
                          className="px-3 py-1.5 text-xs border border-[#7F2929] text-[#FCA5A5] cursor-pointer"
                        >
                          Remove
                        </button>
                      </>
                    )}
                  </div>
                </div>
                {verifyMap[conn.connectionId] !== undefined && (
                  <p className={`text-xs font-mono ${verifyMap[conn.connectionId] ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'}`}>
                    {verifyMap[conn.connectionId] ? 'Both ECDSA P-256 signatures verified valid.' : 'Dual-signature verification failed.'}
                  </p>
                )}
              </div>
            );
          })}
          {conns.length === 0 && (
            <p className="p-8 border border-[#232730] text-center text-sm text-[#6B7280]">
              No connection requests yet. Visit <Link to="/exchange" className="text-[#C6A259] underline">QR Exchange</Link> to connect.
            </p>
          )}
        </div>
      </div>
    </WorkspaceLayout>
  );
}

export function HistoryPage() {
  const { firebaseUser, participant } = useAuth();
  const [apps, setApps] = useState<ApplicationDoc[]>([]);
  const [keys, setKeys] = useState<PublicKeyDoc[]>([]);
  const [certs, setCerts] = useState<CertificateDoc[]>([]);

  useEffect(() => {
    if (!firebaseUser || !participant) return;
    fetchMyApplications(firebaseUser.uid).then(setApps).catch(() => {});
    fetchKeysForParticipant(participant.participantId).then(setKeys).catch(() => {});
    fetchPublicCertificates()
      .then((all) => setCerts(all.filter((c) => c.participantId === participant.participantId)))
      .catch(() => {});
  }, [firebaseUser, participant]);

  return (
    <WorkspaceLayout
      section="portal"
      title="Participation History"
      subtitle="Your persistent programme identity spans all 16 editions across four years."
    >
      <div className="space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border border-[#232730] bg-[#111317] p-5">
          <div>
            <p className="text-xs font-mono text-[#6B7280]">Persistent Programme ID</p>
            <p className="text-lg font-mono text-[#DFC07D]">{participant?.participantId}</p>
          </div>
          <Link to="/join" className="px-4 py-2 text-xs font-semibold bg-[#C6A259] text-[#0B0C0E]">
            Apply to Another Edition
          </Link>
        </div>
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Edition Applications ({apps.length})</h2>
          <div className="divide-y divide-[#232730] border border-[#232730] bg-[#111317] text-sm">
            {apps.map((a) => (
              <div key={a.applicationId} className="p-4 flex justify-between gap-2">
                <span>{a.editionId} · {a.applicationId}</span>
                <span className="font-mono text-xs text-[#9CA3AF] uppercase">{a.status}</span>
              </div>
            ))}
            {apps.length === 0 && <p className="p-5 text-xs text-[#6B7280]">No edition applications recorded yet.</p>}
          </div>
        </section>
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Key Rotation History ({keys.length})</h2>
          <div className="divide-y divide-[#232730] border border-[#232730] bg-[#111317] text-xs font-mono">
            {keys.map((k) => (
              <div key={k.keyId} className="p-4 flex flex-wrap justify-between gap-2">
                <span className="text-[#DFC07D]">{k.keyId} · {k.editionId}</span>
                <span className="text-[#9CA3AF]">{k.status} · PoP: {k.popStatus}</span>
              </div>
            ))}
            {keys.length === 0 && <p className="p-5 text-[#6B7280] font-sans">No keys generated yet.</p>}
          </div>
        </section>
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Certificates Across Editions ({certs.length})</h2>
          <div className="divide-y divide-[#232730] border border-[#232730] bg-[#111317] text-xs font-mono">
            {certs.map((c) => (
              <div key={c.certificateId} className="p-4 flex justify-between gap-2">
                <span className="text-[#DFC07D]">{c.certificateId} · {c.editionId}</span>
                <span className="text-[#9CA3AF]">{c.status}</span>
              </div>
            ))}
            {certs.length === 0 && <p className="p-5 text-[#6B7280] font-sans">No certificates issued yet.</p>}
          </div>
        </section>
      </div>
    </WorkspaceLayout>
  );
}

export function SettingsPage() {
  const { firebaseUser, participant } = useAuth();
  const [scope, setScope] = useState<DeletionRequestDoc['scope']>('profile');
  const [reason, setReason] = useState('');
  const [requests, setRequests] = useState<DeletionRequestDoc[]>([]);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  useEffect(() => {
    if (firebaseUser) {
      fetchDeletionRequests(false).then(setRequests).catch(() => {});
    }
  }, [firebaseUser]);

  const handleExportMine = async () => {
    if (!firebaseUser || !participant) return;
    const [apps, keys, certs, conns] = await Promise.all([
      fetchMyApplications(firebaseUser.uid).catch(() => []),
      fetchKeysForParticipant(participant.participantId).catch(() => []),
      fetchPublicCertificates().then((all) => all.filter((c) => c.participantId === participant.participantId)).catch(() => []),
      fetchConnectionsForUser(firebaseUser.uid).catch(() => []),
    ]);
    downloadJson(`${participant.participantId}-export.json`, {
      exportedAt: new Date().toISOString(),
      note: 'Private cryptographic keys are stored solely in your browser IndexedDB and are excluded from this export.',
      participant,
      applications: apps,
      publicKeys: keys,
      certificates: certs,
      connections: conns,
    });
  };

  const handleDeletionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!participant || !reason.trim()) return;
    setNotice(null);
    try {
      const id = await createDeletionRequest(participant.participantId, scope, reason.trim());
      setReason('');
      setNotice({ tone: 'success', text: `Deletion request ${id} submitted for organizer review.` });
      setRequests(await fetchDeletionRequests(false));
    } catch (err) {
      setNotice({ tone: 'danger', text: err instanceof Error ? err.message : 'Unable to submit request.' });
    }
  };

  return (
    <WorkspaceLayout
      section="portal"
      title="Privacy, Consent & Data Export"
      subtitle="Download your permitted programme records or submit a deletion request."
    >
      <div className="space-y-8 max-w-2xl">
        <section className="border border-[#232730] bg-[#111317] p-6 space-y-4">
          <h2 className="text-lg font-semibold">Export Your Records</h2>
          <p className="text-sm text-[#9CA3AF]">
            Downloads a JSON archive containing your profile, applications, public keys,
            certificates, and connections. Private keys never leave IndexedDB.
          </p>
          <button
            type="button"
            onClick={handleExportMine}
            className="px-5 py-2.5 text-xs font-semibold bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] cursor-pointer"
          >
            Download My JSON Export
          </button>
        </section>

        <form onSubmit={handleDeletionSubmit} className="border border-[#232730] bg-[#111317] p-6 space-y-4">
          <h2 className="text-lg font-semibold">Request Data Deletion</h2>
          {notice && <StatusNotice tone={notice.tone}>{notice.text}</StatusNotice>}
          <label className="block space-y-1.5 text-xs text-[#9CA3AF]">
            <span>Scope</span>
            <select value={scope} onChange={(e) => setScope(e.target.value as DeletionRequestDoc['scope'])} className="w-full px-3 py-2 bg-[#0B0C0E] border border-[#232730] text-sm text-[#E6E6E9]">
              <option value="profile">Public profile visibility &amp; metadata</option>
              <option value="applications">Edition application records</option>
              <option value="full_account">Full account removal request</option>
            </select>
          </label>
          <label className="block space-y-1.5 text-xs text-[#9CA3AF]">
            <span>Reason / Notes</span>
            <textarea required rows={3} maxLength={400} value={reason} onChange={(e) => setReason(e.target.value)} className="w-full px-3 py-2 bg-[#0B0C0E] border border-[#232730] text-sm text-[#E6E6E9]" />
          </label>
          <button type="submit" className="px-5 py-2.5 text-xs font-medium border border-[#7F2929] text-[#FCA5A5] hover:bg-[#1C1111] cursor-pointer">
            Submit Deletion Request
          </button>
        </form>

        {requests.length > 0 && (
          <div className="divide-y divide-[#232730] border border-[#232730] bg-[#111317] text-xs">
            {requests.map((r) => (
              <div key={r.requestId} className="p-4 flex justify-between">
                <span className="font-mono text-[#DFC07D]">{r.requestId} · {r.scope}</span>
                <span className="font-mono uppercase text-[#9CA3AF]">{r.status}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </WorkspaceLayout>
  );
}
