import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { Copy, Download, Eye, RefreshCw, ShieldAlert, UserPlus } from 'lucide-react';
import { ConfirmDialog, StatusNotice, WorkspaceLayout } from '../components/Layout';
import { QrCameraScanner, QrDisplay } from '../components/QrComponents';
import {
  ConnectionStateText,
  SocialProfileView,
  useSocialBootstrap,
  visibilityLabel,
} from '../components/SocialShared';
import { useAuth } from '../context/AuthContext';
import {
  acceptSocialRequest,
  deriveConnectionState,
  fetchMySocialConnections,
  fetchMySocialRequests,
  fetchOwnProjects,
  fetchPublicParticipantProjects,
  formatSocialError,
  regenerateSocialQrToken,
  resolveSocialQrToken,
  saveSocialProfile,
  sendSocialRequest,
  withdrawSocialRequest,
  type ResolveQrResult,
} from '../lib/socialService';
import {
  buildSocialQrPayload,
  isSafeHttpUrl,
  parseCsvTags,
  parseScannedSocialQr,
  TECHNICAL_DOMAINS,
  type SocialConnectionDoc,
  type SocialProjectDoc,
  type SocialRequestDoc,
  type SocialVisibility,
} from '../types/social';

export function MyIdentityPage() {
  const { firebaseUser } = useAuth();
  const { profile, setProfile, loading, error } = useSocialBootstrap();
  const [previewMode, setPreviewMode] = useState<'edit' | 'participants' | 'connections'>('edit');
  const [ownProjects, setOwnProjects] = useState<SocialProjectDoc[]>([]);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger' | 'gold'; text: string } | null>(null);

  const [displayName, setDisplayName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [organization, setOrganization] = useState('');
  const [bio, setBio] = useState('');
  const [skillsText, setSkillsText] = useState('');
  const [interestsText, setInterestsText] = useState('');
  const [expertiseSelected, setExpertiseSelected] = useState<string[]>([]);
  const [achievementsText, setAchievementsText] = useState('');
  const [github, setGithub] = useState('');
  const [linkedin, setLinkedin] = useState('');
  const [portfolio, setPortfolio] = useState('');
  const [instagram, setInstagram] = useState('');
  const [snapchat, setSnapchat] = useState('');
  const [discoverable, setDiscoverable] = useState(false);
  const [visibility, setVisibility] = useState<SocialVisibility>('private');
  const [socialVisibility, setSocialVisibility] = useState<SocialVisibility>('connections');

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.displayName || '');
    setAvatarUrl(profile.avatarUrl || '');
    setOrganization(profile.organization || '');
    setBio(profile.bio || '');
    setSkillsText((profile.skills || []).join(', '));
    setInterestsText((profile.interests || []).join(', '));
    setExpertiseSelected(profile.expertise || []);
    setAchievementsText((profile.achievements || []).join('\n'));
    setGithub(profile.github || '');
    setLinkedin(profile.linkedin || '');
    setPortfolio(profile.portfolio || '');
    setInstagram(profile.instagram || '');
    setSnapchat(profile.snapchat || '');
    setDiscoverable(Boolean(profile.discoverable));
    setVisibility(profile.visibility || 'private');
    setSocialVisibility(profile.socialVisibility || 'connections');
  }, [profile]);

  useEffect(() => {
    if (!firebaseUser) return;
    fetchOwnProjects(firebaseUser.uid)
      .then(setOwnProjects)
      .catch(() => {});
  }, [firebaseUser]);

  const toggleDomain = (domain: string) => {
    setExpertiseSelected((prev) =>
      prev.includes(domain)
        ? prev.filter((d) => d !== domain)
        : prev.length >= 10
        ? prev
        : [...prev, domain]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setNotice(null);

    const urlChecks: Array<[string, string]> = [
      [avatarUrl, 'Avatar URL'],
      [github, 'GitHub URL'],
      [linkedin, 'LinkedIn URL'],
      [portfolio, 'Portfolio URL'],
      [instagram, 'Instagram URL'],
    ];
    for (const [val, label] of urlChecks) {
      if (val.trim() && !isSafeHttpUrl(val)) {
        setNotice({ tone: 'danger', text: `${label} must begin with https:// or http://.` });
        return;
      }
    }

    setSaving(true);
    try {
      const updated = await saveSocialProfile(firebaseUser.uid, {
        displayName,
        avatarUrl,
        organization,
        bio,
        skills: parseCsvTags(skillsText, 20),
        interests: parseCsvTags(interestsText, 20),
        expertise: expertiseSelected,
        achievements: achievementsText
          .split('\n')
          .map((l) => l.trim().slice(0, 140))
          .filter(Boolean)
          .slice(0, 12),
        github,
        linkedin,
        portfolio,
        instagram,
        snapchat,
        discoverable,
        visibility,
        socialVisibility,
      });
      setProfile(updated);
      setNotice({
        tone: 'success',
        text: 'Your SOCIAL//LINK identity and visibility settings have been saved.',
      });
    } catch (err) {
      setNotice({ tone: 'danger', text: formatSocialError(err, 'Could not save profile.') });
    } finally {
      setSaving(false);
    }
  };

  const previewProfile = profile
    ? {
        ...profile,
        displayName: displayName || profile.displayName,
        avatarUrl,
        organization,
        bio,
        skills: parseCsvTags(skillsText, 20),
        interests: parseCsvTags(interestsText, 20),
        expertise: expertiseSelected,
        achievements: achievementsText
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean)
          .slice(0, 12),
        github,
        linkedin,
        portfolio,
        instagram,
        snapchat,
        discoverable,
        visibility,
        socialVisibility,
      }
    : null;

  return (
    <WorkspaceLayout
      section="portal"
      title="MY//IDENTITY"
      subtitle="Manage your persistent participant profile, professional links, and strict owner-controlled visibility across all 16 editions."
    >
      {loading && <p className="text-sm text-[#9CA3AF]">Loading your SOCIAL//LINK identity...</p>}
      {error && <StatusNotice tone="danger" title="Identity Error">{error}</StatusNotice>}

      {!loading && profile && (
        <div className="space-y-6">
          {/* View mode switcher */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#232730] pb-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setPreviewMode('edit')}
                className={`px-3.5 py-2 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  previewMode === 'edit'
                    ? 'border-[#C6A259] bg-[#1B170F] text-[#DFC07D]'
                    : 'border-[#232730] text-[#9CA3AF] hover:text-[#E6E6E9]'
                }`}
              >
                Edit Profile
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode('participants')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  previewMode === 'participants'
                    ? 'border-[#C6A259] bg-[#1B170F] text-[#DFC07D]'
                    : 'border-[#232730] text-[#9CA3AF] hover:text-[#E6E6E9]'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Preview: Other Participant</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode('connections')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  previewMode === 'connections'
                    ? 'border-[#C6A259] bg-[#1B170F] text-[#DFC07D]'
                    : 'border-[#232730] text-[#9CA3AF] hover:text-[#E6E6E9]'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Preview: Approved Connection</span>
              </button>
            </div>
            <Link
              to="/social/qr"
              className="text-xs font-mono text-[#C6A259] hover:text-[#DFC07D] whitespace-nowrap"
            >
              View QR//IDENTITY →
            </Link>
          </div>

          {notice && <StatusNotice tone={notice.tone}>{notice.text}</StatusNotice>}

          {previewMode !== 'edit' && previewProfile ? (
            <div className="space-y-4">
              <StatusNotice tone="gold">
                Previewing as{' '}
                <strong>
                  {previewMode === 'connections' ? 'an approved connection' : 'another authenticated participant'}
                </strong>
                .{' '}
                {visibility === 'private'
                  ? 'Note: Your profile visibility is currently Private, so others cannot open it.'
                  : visibility === 'connections' && previewMode === 'participants'
                  ? 'Note: Your profile visibility is Connections Only, so non-connected participants will see a restricted notice.'
                  : 'This reflects the exact fields permitted by your current privacy controls.'}
              </StatusNotice>
              <SocialProfileView
                profile={previewProfile}
                isSelf={false}
                isConnected={previewMode === 'connections'}
                projects={ownProjects.filter((p) =>
                  previewMode === 'connections'
                    ? p.visibility === 'participants' || p.visibility === 'connections'
                    : p.visibility === 'participants'
                )}
              />
            </div>
          ) : (
            <form onSubmit={handleSave} className="space-y-8">
              {/* Privacy Controls First-Class */}
              <section className="border border-[#232730] bg-[#111317] p-6 space-y-5">
                <div className="border-b border-[#232730] pb-3">
                  <h2 className="text-base font-semibold text-[#E6E6E9]">Visibility &amp; Discovery Controls</h2>
                  <p className="text-xs text-[#9CA3AF] mt-1">
                    Conservative defaults keep your profile private until you explicitly choose to share it.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <label className="space-y-1.5 block">
                    <span className="text-xs font-medium text-[#E6E6E9]">Profile Visibility</span>
                    <select
                      value={visibility}
                      onChange={(e) => setVisibility(e.target.value as SocialVisibility)}
                      className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                    >
                      <option value="private">Private (Only Me)</option>
                      <option value="connections">Approved Connections Only</option>
                      <option value="participants">All Verified Participants</option>
                    </select>
                    <span className="block text-[11px] text-[#6B7280]">
                      Current: {visibilityLabel(visibility).label}
                    </span>
                  </label>

                  <label className="space-y-1.5 block">
                    <span className="text-xs font-medium text-[#E6E6E9]">External Social Links Visibility</span>
                    <select
                      value={socialVisibility}
                      onChange={(e) => setSocialVisibility(e.target.value as SocialVisibility)}
                      className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                    >
                      <option value="private">Private (Only Me)</option>
                      <option value="connections">Approved Connections Only</option>
                      <option value="participants">All Verified Participants</option>
                    </select>
                    <span className="block text-[11px] text-[#6B7280]">
                      Controls who sees GitHub, LinkedIn, Instagram, Snapchat, and portfolio links.
                    </span>
                  </label>
                </div>

                <label className="flex items-start gap-3 p-4 border border-[#232730] bg-[#0B0C0E] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={discoverable}
                    onChange={(e) => setDiscoverable(e.target.checked)}
                    className="mt-1 accent-[#C6A259]"
                  />
                  <span className="text-xs leading-relaxed">
                    <span className="block font-medium text-[#E6E6E9]">
                      Opt in to DISCOVER//ZERO participant directory
                    </span>
                    <span className="text-[#9CA3AF]">
                      Only verified participants can browse DISCOVER//ZERO. To appear in search results, Profile Visibility must also be set to &ldquo;All Verified Participants&rdquo;.
                    </span>
                  </span>
                </label>

                {discoverable && visibility !== 'participants' && (
                  <StatusNotice tone="gold">
                    You opted into DISCOVER//ZERO, but your Profile Visibility is set to{' '}
                    <strong>{visibilityLabel(visibility).label}</strong>. Change Profile Visibility to{' '}
                    <strong>All Verified Participants</strong> to appear in discovery searches.
                  </StatusNotice>
                )}
              </section>

              {/* Core Profile */}
              <section className="border border-[#232730] bg-[#111317] p-6 space-y-5">
                <h2 className="text-base font-semibold text-[#E6E6E9] border-b border-[#232730] pb-3">
                  Core Identity
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <label className="space-y-1.5 block">
                    <span className="text-xs font-medium text-[#E6E6E9]">Display Name *</span>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                    />
                  </label>
                  <label className="space-y-1.5 block">
                    <span className="text-xs font-medium text-[#E6E6E9]">Permanent Participant ID</span>
                    <input
                      type="text"
                      readOnly
                      value={profile.participantId}
                      className="w-full px-3 py-2.5 text-sm font-mono bg-[#0B0C0E]/60 border border-[#232730] text-[#C6A259]"
                    />
                  </label>
                  <label className="space-y-1.5 block">
                    <span className="text-xs font-medium text-[#E6E6E9]">Institution / Organization</span>
                    <input
                      type="text"
                      maxLength={120}
                      value={organization}
                      onChange={(e) => setOrganization(e.target.value)}
                      placeholder="University, lab, or student society"
                      className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                    />
                  </label>
                  <label className="space-y-1.5 block">
                    <span className="text-xs font-medium text-[#E6E6E9]">Avatar Image URL (optional)</span>
                    <input
                      type="url"
                      maxLength={320}
                      value={avatarUrl}
                      onChange={(e) => setAvatarUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                    />
                  </label>
                </div>

                <label className="space-y-1.5 block">
                  <span className="text-xs font-medium text-[#E6E6E9]">Short Bio</span>
                  <textarea
                    rows={3}
                    maxLength={500}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="What you build, study, or explore in digital identity and security."
                    className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                  />
                  <span className="block text-[11px] font-mono text-[#6B7280] tabular-nums">
                    {bio.length}/500
                  </span>
                </label>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <label className="space-y-1.5 block">
                    <span className="text-xs font-medium text-[#E6E6E9]">Skills (comma-separated)</span>
                    <input
                      type="text"
                      value={skillsText}
                      onChange={(e) => setSkillsText(e.target.value)}
                      placeholder="TypeScript, Rust, PKI, Threat Modeling"
                      className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                    />
                  </label>
                  <label className="space-y-1.5 block">
                    <span className="text-xs font-medium text-[#E6E6E9]">Interests (comma-separated)</span>
                    <input
                      type="text"
                      value={interestsText}
                      onChange={(e) => setInterestsText(e.target.value)}
                      placeholder="Zero-Knowledge Proofs, DNSSEC, Open Source"
                      className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                    />
                  </label>
                </div>

                <div className="space-y-2">
                  <span className="text-xs font-medium text-[#E6E6E9]">Technical Domains (up to 10)</span>
                  <div className="flex flex-wrap gap-2">
                    {TECHNICAL_DOMAINS.map((domain) => {
                      const active = expertiseSelected.includes(domain);
                      return (
                        <button
                          key={domain}
                          type="button"
                          onClick={() => toggleDomain(domain)}
                          className={`px-3 py-1.5 text-xs border transition-colors cursor-pointer ${
                            active
                              ? 'border-[#C6A259] bg-[#1B170F] text-[#DFC07D]'
                              : 'border-[#232730] bg-[#0B0C0E] text-[#9CA3AF] hover:text-[#E6E6E9]'
                          }`}
                        >
                          {domain}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="space-y-1.5 block">
                  <span className="text-xs font-medium text-[#E6E6E9]">Achievements (one per line)</span>
                  <textarea
                    rows={3}
                    value={achievementsText}
                    onChange={(e) => setAchievementsText(e.target.value)}
                    placeholder="Completed EDITION-001 Ceremony&#10;Published open-source WebAuthn demo"
                    className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                  />
                </label>
              </section>

              {/* External Social Links */}
              <section className="border border-[#232730] bg-[#111317] p-6 space-y-5">
                <div className="border-b border-[#232730] pb-3">
                  <h2 className="text-base font-semibold text-[#E6E6E9]">External Social Links</h2>
                  <p className="text-xs text-[#9CA3AF] mt-1">
                    Manual links only (no third-party OAuth required). All URLs must use https:// or http://.
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <label className="space-y-1.5 block">
                    <span className="text-xs font-medium text-[#E6E6E9]">GitHub URL</span>
                    <input
                      type="url"
                      value={github}
                      onChange={(e) => setGithub(e.target.value)}
                      placeholder="https://github.com/username"
                      className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                    />
                  </label>
                  <label className="space-y-1.5 block">
                    <span className="text-xs font-medium text-[#E6E6E9]">LinkedIn URL</span>
                    <input
                      type="url"
                      value={linkedin}
                      onChange={(e) => setLinkedin(e.target.value)}
                      placeholder="https://linkedin.com/in/username"
                      className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                    />
                  </label>
                  <label className="space-y-1.5 block">
                    <span className="text-xs font-medium text-[#E6E6E9]">Portfolio URL</span>
                    <input
                      type="url"
                      value={portfolio}
                      onChange={(e) => setPortfolio(e.target.value)}
                      placeholder="https://yourdomain.example"
                      className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                    />
                  </label>
                  <label className="space-y-1.5 block">
                    <span className="text-xs font-medium text-[#E6E6E9]">Instagram URL</span>
                    <input
                      type="url"
                      value={instagram}
                      onChange={(e) => setInstagram(e.target.value)}
                      placeholder="https://instagram.com/username"
                      className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                    />
                  </label>
                  <label className="space-y-1.5 block">
                    <span className="text-xs font-medium text-[#E6E6E9]">Snapchat Handle</span>
                    <input
                      type="text"
                      maxLength={120}
                      value={snapchat}
                      onChange={(e) => setSnapchat(e.target.value)}
                      placeholder="@username"
                      className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
                    />
                  </label>
                </div>
              </section>

              <div className="flex items-center justify-end gap-3">
                <button
                  type="submit"
                  disabled={saving}
                  className="px-6 py-2.5 text-xs font-semibold tracking-wide bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save Identity Settings'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </WorkspaceLayout>
  );
}

export function QrIdentityPage() {
  const { firebaseUser } = useAuth();
  const { profile, setProfile, loading, error } = useSocialBootstrap();
  const [confirmRegen, setConfirmRegen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const qrPayload = profile ? buildSocialQrPayload(profile.qrToken) : '';

  const handleDownloadPng = async () => {
    if (!profile || !qrPayload) return;
    try {
      const dataUrl = await QRCode.toDataURL(qrPayload, {
        width: 512,
        margin: 3,
        color: { dark: '#0B0C0E', light: '#F4F1EA' },
        errorCorrectionLevel: 'M',
      });
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `IDENTITY-ZERO-${profile.participantId}-QR.png`;
      a.click();
      setNotice({ tone: 'success', text: 'High-resolution QR code PNG downloaded.' });
    } catch {
      setNotice({ tone: 'danger', text: 'Failed to export QR code PNG.' });
    }
  };

  const handleCopyLink = async () => {
    if (!qrPayload) return;
    try {
      await navigator.clipboard.writeText(qrPayload);
      setNotice({ tone: 'success', text: 'Authenticated profile link copied to clipboard.' });
    } catch {
      setNotice({ tone: 'danger', text: 'Could not access clipboard. Copy the link text manually.' });
    }
  };

  const handleRegenerate = async () => {
    if (!firebaseUser || !profile) return;
    setConfirmRegen(false);
    setBusy(true);
    setNotice(null);
    try {
      const nextToken = await regenerateSocialQrToken({
        uid: firebaseUser.uid,
        participantId: profile.participantId,
        oldTokenId: profile.qrToken,
      });
      setProfile({ ...profile, qrToken: nextToken });
      setNotice({
        tone: 'success',
        text: 'QR token rotated. Your previous QR code is now deactivated; your permanent Participant ID is unchanged.',
      });
    } catch (err) {
      setNotice({ tone: 'danger', text: formatSocialError(err, 'Failed to regenerate QR token.') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <WorkspaceLayout
      section="portal"
      title="QR//IDENTITY"
      subtitle="Your unique, regeneratable participant QR pass. Scanning requires an authenticated IDENTITY//ZERO session."
    >
      {loading && <p className="text-sm text-[#9CA3AF]">Loading your QR pass...</p>}
      {error && <StatusNotice tone="danger">{error}</StatusNotice>}

      {!loading && profile && (
        <div className="space-y-6">
          {notice && <StatusNotice tone={notice.tone}>{notice.text}</StatusNotice>}

          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 border border-[#232730] bg-[#111317] p-6 sm:p-8">
            <div className="md:col-span-5 flex flex-col items-center justify-center gap-4">
              <QrDisplay value={qrPayload} size={240} />
              <p className="text-[11px] font-mono text-[#6B7280] text-center break-all">{profile.qrToken}</p>
            </div>

            <div className="md:col-span-7 flex flex-col justify-between space-y-6">
              <div className="space-y-4">
                <div>
                  <p className="text-[11px] font-mono text-[#6B7280] uppercase">Permanent Participant ID</p>
                  <p className="text-xl font-mono font-semibold text-[#C6A259] tabular-nums mt-1">
                    {profile.participantId}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-mono text-[#6B7280] uppercase">Display Name</p>
                  <p className="text-base text-[#E6E6E9] mt-1">{profile.displayName}</p>
                </div>
                <div>
                  <p className="text-[11px] font-mono text-[#6B7280] uppercase">QR Target Route (Authenticated Only)</p>
                  <p className="text-xs font-mono text-[#9CA3AF] break-all mt-1 bg-[#0B0C0E] border border-[#232730] p-3">
                    {qrPayload}
                  </p>
                </div>
                <p className="text-xs text-[#9CA3AF] leading-relaxed">
                  This QR code contains only an opaque lookup token. It never stores emails, phone numbers, session credentials, or ceremony private keys.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleDownloadPng}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Download PNG</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs border border-[#232730] text-[#E6E6E9] hover:border-[#C6A259] cursor-pointer"
                >
                  <Copy className="w-4 h-4" />
                  <span>Copy Link</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmRegen(true)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs border border-[#7F2929] text-[#FCA5A5] hover:bg-[#1C1111] disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Regenerate QR Token</span>
                </button>
              </div>
            </div>
          </div>

          <ConfirmDialog
            open={confirmRegen}
            title="Regenerate QR Identity Token?"
            description="Your previous QR code will immediately stop resolving when scanned. Your permanent Participant ID, connections, projects, and ceremony certificates remain completely unchanged."
            confirmLabel="Regenerate Token"
            onCancel={() => setConfirmRegen(false)}
            onConfirm={handleRegenerate}
          />
        </div>
      )}
    </WorkspaceLayout>
  );
}

function ProfileResolutionPanel({
  result,
  tokenId,
  viewerUid,
  viewerParticipantId,
  viewerDisplayName,
}: {
  result: ResolveQrResult;
  tokenId: string;
  viewerUid: string;
  viewerParticipantId: string;
  viewerDisplayName: string;
}) {
  const [projects, setProjects] = useState<SocialProjectDoc[]>([]);
  const [requests, setRequests] = useState<SocialRequestDoc[]>([]);
  const [connections, setConnections] = useState<SocialConnectionDoc[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const loadRelations = async () => {
    try {
      const [reqs, conns] = await Promise.all([
        fetchMySocialRequests(viewerUid),
        fetchMySocialConnections(viewerUid),
      ]);
      setRequests(reqs);
      setConnections(conns);
    } catch {
      // Ignore if offline
    }
  };

  useEffect(() => {
    loadRelations();
    if (result.status === 'ok') {
      if (result.isSelf) {
        fetchOwnProjects(result.profile.uid).then(setProjects).catch(() => {});
      } else {
        fetchPublicParticipantProjects(result.profile.uid).then(setProjects).catch(() => {});
      }
    }
  }, [result, viewerUid]);

  if (result.status !== 'ok') {
    return (
      <StatusNotice
        tone={result.status === 'revoked' ? 'danger' : 'gold'}
        title={
          result.status === 'revoked'
            ? 'Deactivated QR Code'
            : result.status === 'private'
            ? 'Profile Restricted'
            : 'Invalid QR Code'
        }
      >
        <p>{result.message}</p>
        {result.participantId && (
          <p className="mt-2 font-mono text-xs">Reference ID: {result.participantId}</p>
        )}
      </StatusNotice>
    );
  }

  const rel = deriveConnectionState(viewerUid, result.profile.uid, requests, connections);

  const handleSendRequest = async () => {
    setBusy(true);
    setNotice(null);
    try {
      await sendSocialRequest({
        senderUid: viewerUid,
        senderParticipantId: viewerParticipantId,
        senderDisplayName: viewerDisplayName,
        receiverUid: result.profile.uid,
        receiverParticipantId: result.profile.participantId,
        receiverDisplayName: result.profile.displayName,
        note,
      });
      setNote('');
      await loadRelations();
      setNotice({ tone: 'success', text: 'Connection request sent. Waiting for recipient approval.' });
    } catch (err) {
      setNotice({ tone: 'danger', text: formatSocialError(err, 'Unable to send connection request.') });
    } finally {
      setBusy(false);
    }
  };

  const handleAccept = async () => {
    if (!rel.request) return;
    setBusy(true);
    setNotice(null);
    try {
      await acceptSocialRequest(rel.request);
      await loadRelations();
      setNotice({ tone: 'success', text: 'Connection approved and added to your network.' });
    } catch (err) {
      setNotice({ tone: 'danger', text: formatSocialError(err, 'Failed to accept request.') });
    } finally {
      setBusy(false);
    }
  };

  const handleWithdraw = async () => {
    if (!rel.request) return;
    setBusy(true);
    setNotice(null);
    try {
      await withdrawSocialRequest(rel.request.requestId);
      await loadRelations();
      setNotice({ tone: 'success', text: 'Pending request withdrawn.' });
    } catch (err) {
      setNotice({ tone: 'danger', text: formatSocialError(err, 'Failed to withdraw request.') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {notice && <StatusNotice tone={notice.tone}>{notice.text}</StatusNotice>}

      <SocialProfileView
        profile={result.profile}
        isSelf={result.isSelf}
        isConnected={result.isConnected || rel.state === 'CONNECTED'}
        projects={projects}
        actions={
          result.isSelf ? (
            <Link
              to="/social/identity"
              className="px-4 py-2 text-xs border border-[#232730] text-[#E6E6E9] hover:border-[#C6A259]"
            >
              Edit My Profile
            </Link>
          ) : (
            <div className="flex flex-col items-end gap-2">
              <ConnectionStateText state={rel.state} />
              {rel.state === 'CONNECTED' && (
                <Link
                  to="/social/contact"
                  className="px-4 py-2 text-xs bg-[#C6A259] text-[#0B0C0E] font-semibold hover:bg-[#DFC07D]"
                >
                  Exchange Contact Info
                </Link>
              )}
              {rel.state === 'REQUEST_RECEIVED' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleAccept}
                  className="px-4 py-2 text-xs bg-[#C6A259] text-[#0B0C0E] font-semibold hover:bg-[#DFC07D] cursor-pointer"
                >
                  Approve Request
                </button>
              )}
              {rel.state === 'REQUEST_SENT' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleWithdraw}
                  className="px-4 py-2 text-xs border border-[#232730] text-[#9CA3AF] hover:text-[#E6E6E9] cursor-pointer"
                >
                  Withdraw Request
                </button>
              )}
            </div>
          )
        }
      />

      {!result.isSelf && (rel.state === 'NONE' || rel.state === 'REJECTED' || rel.state === 'WITHDRAWN') && (
        <div className="border border-[#232730] bg-[#111317] p-5 flex flex-col sm:flex-row sm:items-end gap-4">
          <label className="flex-1 space-y-1.5">
            <span className="text-xs font-medium text-[#E6E6E9]">Optional Connection Note</span>
            <input
              type="text"
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={`Introduce yourself to ${result.profile.displayName}...`}
              className="w-full px-3 py-2 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
            />
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={handleSendRequest}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4" />
            <span>{busy ? 'Sending...' : 'Request Connection'}</span>
          </button>
        </div>
      )}

      <p className="text-[11px] font-mono text-[#6B7280]">Verified via token {tokenId}</p>
    </div>
  );
}

export function ScanLinkPage() {
  const { firebaseUser, participant, isStaff } = useAuth();
  const navigate = useNavigate();
  const [manualInput, setManualInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [resolved, setResolved] = useState<{ tokenId: string; result: ResolveQrResult } | null>(null);

  const handleScanValue = async (raw: string) => {
    if (!firebaseUser) return;
    setError(null);
    setResolved(null);

    const parsed = parseScannedSocialQr(raw);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }

    setResolving(true);
    try {
      const result = await resolveSocialQrToken(parsed.tokenId, firebaseUser.uid, isStaff);
      setResolved({ tokenId: parsed.tokenId, result });
    } catch (err) {
      setError(formatSocialError(err, 'Failed to resolve scanned QR code.'));
    } finally {
      setResolving(false);
    }
  };

  return (
    <WorkspaceLayout
      section="portal"
      title="SCAN//LINK"
      subtitle="Scan another verified participant's QR//IDENTITY pass to validate identity and request a mutual connection."
    >
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="border border-[#232730] bg-[#111317] p-6 space-y-4">
            <h2 className="text-base font-semibold text-[#E6E6E9]">Camera Scanner</h2>
            <p className="text-xs text-[#9CA3AF] leading-relaxed">
              Only verified IDENTITY//ZERO domains and active opaque <span className="font-mono">SLQR-</span> tokens are accepted.
            </p>
            <QrCameraScanner onDetected={handleScanValue} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleScanValue(manualInput);
            }}
            className="border border-[#232730] bg-[#111317] p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-[#E6E6E9]">Manual Link or Token Entry</h2>
            <p className="text-xs text-[#9CA3AF] leading-relaxed">
              Paste a scanned profile URL or opaque <span className="font-mono">SLQR-</span> token directly if camera access is unavailable.
            </p>
            <input
              type="text"
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              placeholder="https://ksk-cyzd.onrender.com/social/profile/SLQR-... or SLQR-..."
              className="w-full px-3 py-2.5 text-sm font-mono bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
            />
            <button
              type="submit"
              disabled={resolving || !manualInput.trim()}
              className="px-5 py-2.5 text-xs font-semibold bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] disabled:opacity-50 cursor-pointer"
            >
              {resolving ? 'Validating...' : 'Validate & Open Profile'}
            </button>
          </form>
        </div>

        {error && (
          <StatusNotice tone="danger" title="QR Validation Rejected">
            <div className="flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          </StatusNotice>
        )}

        {resolved && firebaseUser && participant && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#E6E6E9]">Resolved Participant Identity</h3>
              <button
                type="button"
                onClick={() => navigate(`/social/profile/${encodeURIComponent(resolved.tokenId)}`)}
                className="text-xs font-mono text-[#C6A259] hover:text-[#DFC07D] cursor-pointer"
              >
                Open Full Profile Page →
              </button>
            </div>
            <ProfileResolutionPanel
              result={resolved.result}
              tokenId={resolved.tokenId}
              viewerUid={firebaseUser.uid}
              viewerParticipantId={participant.participantId}
              viewerDisplayName={participant.displayName || firebaseUser.displayName || 'Participant'}
            />
          </div>
        )}
      </div>
    </WorkspaceLayout>
  );
}

export function SocialProfileViewPage() {
  const { token } = useParams<{ token: string }>();
  const { firebaseUser, participant, isStaff } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ResolveQrResult | null>(null);

  useEffect(() => {
    if (!firebaseUser || !token) return;
    setLoading(true);
    setError(null);
    resolveSocialQrToken(decodeURIComponent(token), firebaseUser.uid, isStaff)
      .then(setResult)
      .catch((err) => setError(formatSocialError(err, 'Failed to load participant profile.')))
      .finally(() => setLoading(false));
  }, [firebaseUser, token, isStaff]);

  return (
    <WorkspaceLayout
      section="portal"
      title="Participant Identity"
      subtitle="Authenticated QR profile lookup. Access strictly enforces the owner's privacy controls."
    >
      <div className="space-y-5">
        <Link to="/social/scan" className="text-xs font-mono text-[#C6A259] hover:text-[#DFC07D]">
          ← Back to SCAN//LINK
        </Link>

        {loading && <p className="text-sm text-[#9CA3AF]">Validating identity token...</p>}
        {error && <StatusNotice tone="danger">{error}</StatusNotice>}

        {!loading && !error && result && firebaseUser && participant && token && (
          <ProfileResolutionPanel
            result={result}
            tokenId={decodeURIComponent(token).toUpperCase()}
            viewerUid={firebaseUser.uid}
            viewerParticipantId={participant.participantId}
            viewerDisplayName={participant.displayName || firebaseUser.displayName || 'Participant'}
          />
        )}
      </div>
    </WorkspaceLayout>
  );
}
