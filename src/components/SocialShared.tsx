import React, { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Globe, Lock, ShieldCheck, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ensureSocialProfile, formatSocialError } from '../lib/socialService';
import {
  isSafeHttpUrl,
  type SocialConnectionState,
  type SocialProfileDoc,
  type SocialProjectDoc,
  type SocialVisibility,
} from '../types/social';

export function SafeExternalLink({
  href,
  label,
  className = '',
}: {
  href: string;
  label: string;
  className?: string;
}) {
  const clean = href.trim();
  if (!clean || !isSafeHttpUrl(clean)) return null;
  return (
    <a
      href={clean}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex items-center gap-1.5 text-xs text-[#DFC07D] hover:text-[#E6E6E9] transition-colors ${className}`}
    >
      <span>{label}</span>
      <ExternalLink className="w-3 h-3 shrink-0" />
    </a>
  );
}

export function SocialAvatar({
  name,
  avatarUrl,
  size = 'md',
}: {
  name: string;
  avatarUrl?: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const safeUrl = avatarUrl && isSafeHttpUrl(avatarUrl) && avatarUrl.trim() ? avatarUrl.trim() : '';
  const initials = (name || 'ID')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  const dims = {
    sm: 'w-10 h-10 text-xs',
    md: 'w-14 h-14 text-sm',
    lg: 'w-20 h-20 text-lg',
  }[size];

  if (safeUrl && !imgFailed) {
    return (
      <img
        src={safeUrl}
        alt={`${name} avatar`}
        onError={() => setImgFailed(true)}
        className={`${dims} object-cover border border-[#232730] bg-[#16191F] shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${dims} border border-[#232730] bg-[#16191F] text-[#C6A259] font-mono font-semibold flex items-center justify-center shrink-0`}
    >
      {initials || 'ID'}
    </div>
  );
}

export function visibilityLabel(v: SocialVisibility): { label: string; icon: React.ReactNode } {
  switch (v) {
    case 'participants':
      return { label: 'Verified Participants', icon: <Globe className="w-3.5 h-3.5 text-[#C6A259]" /> };
    case 'connections':
      return { label: 'Approved Connections Only', icon: <Users className="w-3.5 h-3.5 text-[#DFC07D]" /> };
    default:
      return { label: 'Private (Owner Only)', icon: <Lock className="w-3.5 h-3.5 text-[#9CA3AF]" /> };
  }
}

export function ConnectionStateText({ state }: { state: SocialConnectionState }) {
  const map: Record<SocialConnectionState, { label: string; cls: string }> = {
    NONE: { label: 'Not Connected', cls: 'text-[#6B7280]' },
    REQUEST_SENT: { label: 'Request Sent', cls: 'text-[#DFC07D]' },
    REQUEST_RECEIVED: { label: 'Approval Needed', cls: 'text-[#DFC07D]' },
    CONNECTED: { label: 'Connected', cls: 'text-[#86EFAC]' },
    REJECTED: { label: 'Declined Previously', cls: 'text-[#9CA3AF]' },
    WITHDRAWN: { label: 'Withdrawn', cls: 'text-[#9CA3AF]' },
  };
  const info = map[state];
  return <span className={`text-xs font-mono ${info.cls}`}>{info.label}</span>;
}

/**
 * Renders a participant profile strictly respecting socialVisibility and viewer relationship.
 * Never displays private emails, UIDs, or cryptographic key material.
 */
export function SocialProfileView({
  profile,
  isSelf,
  isConnected,
  projects = [],
  actions,
}: {
  profile: SocialProfileDoc;
  isSelf: boolean;
  isConnected: boolean;
  projects?: SocialProjectDoc[];
  actions?: React.ReactNode;
}) {
  const canViewSocialLinks =
    isSelf ||
    profile.socialVisibility === 'participants' ||
    (profile.socialVisibility === 'connections' && isConnected);

  const hasSocialLinks = Boolean(
    profile.linkedin || profile.github || profile.instagram || profile.portfolio || profile.snapchat
  );

  return (
    <div className="border border-[#232730] bg-[#111317] divide-y divide-[#232730]">
      <div className="p-6 flex flex-col sm:flex-row sm:items-start justify-between gap-5">
        <div className="flex items-start gap-4 min-w-0">
          <SocialAvatar name={profile.displayName} avatarUrl={profile.avatarUrl} size="lg" />
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h2 className="text-xl font-semibold text-[#E6E6E9] truncate">{profile.displayName}</h2>
              <span className="inline-flex items-center gap-1 text-xs font-mono text-[#86EFAC]">
                <ShieldCheck className="w-3.5 h-3.5" />
                Verified Identity
              </span>
            </div>
            <p className="text-xs font-mono text-[#C6A259] tabular-nums">{profile.participantId}</p>
            {profile.organization && (
              <p className="text-sm text-[#9CA3AF]">{profile.organization}</p>
            )}
            {profile.bio && (
              <p className="text-sm text-[#E6E6E9]/90 leading-relaxed max-w-2xl pt-1">{profile.bio}</p>
            )}
          </div>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
      </div>

      {(profile.skills.length > 0 || profile.interests.length > 0 || profile.expertise.length > 0) && (
        <div className="p-6 grid grid-cols-1 md:grid-cols-3 gap-6">
          <div>
            <p className="text-[11px] font-mono text-[#6B7280] uppercase mb-2">Skills</p>
            <p className="text-sm text-[#E6E6E9] leading-relaxed">
              {profile.skills.length > 0 ? profile.skills.join(' · ') : '—'}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-mono text-[#6B7280] uppercase mb-2">Interests</p>
            <p className="text-sm text-[#E6E6E9] leading-relaxed">
              {profile.interests.length > 0 ? profile.interests.join(' · ') : '—'}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-mono text-[#6B7280] uppercase mb-2">Technical Domains</p>
            <p className="text-sm text-[#E6E6E9] leading-relaxed">
              {profile.expertise.length > 0 ? profile.expertise.join(' · ') : '—'}
            </p>
          </div>
        </div>
      )}

      {profile.achievements.length > 0 && (
        <div className="p-6">
          <p className="text-[11px] font-mono text-[#6B7280] uppercase mb-3">Achievements &amp; Recognition</p>
          <ul className="space-y-1.5 text-sm text-[#E6E6E9]/90">
            {profile.achievements.map((item, idx) => (
              <li key={`${item}-${idx}`} className="flex items-start gap-2.5">
                <span className="text-[#C6A259] font-mono text-xs pt-0.5 tabular-nums">
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="p-6">
        <p className="text-[11px] font-mono text-[#6B7280] uppercase mb-3">External Social Profiles</p>
        {!canViewSocialLinks ? (
          <p className="text-xs text-[#9CA3AF]">
            External links are restricted to{' '}
            {profile.socialVisibility === 'connections' ? 'approved connections only' : 'the profile owner'}.
          </p>
        ) : !hasSocialLinks ? (
          <p className="text-xs text-[#6B7280]">No external links provided.</p>
        ) : (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <SafeExternalLink href={profile.github} label="GitHub" />
            <SafeExternalLink href={profile.linkedin} label="LinkedIn" />
            <SafeExternalLink href={profile.portfolio} label="Portfolio" />
            <SafeExternalLink href={profile.instagram} label="Instagram" />
            {profile.snapchat && (
              <span className="text-xs text-[#9CA3AF]">
                Snapchat: <span className="text-[#E6E6E9] font-mono">{profile.snapchat}</span>
              </span>
            )}
          </div>
        )}
      </div>

      {projects.length > 0 && (
        <div className="p-6 space-y-4">
          <p className="text-[11px] font-mono text-[#6B7280] uppercase">Shared Projects</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {projects.map((p) => (
              <div key={p.projectId} className="border border-[#232730] bg-[#0B0C0E] p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#E6E6E9]">{p.title}</h3>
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
            ))}
          </div>
        </div>
      )}

      <div className="px-6 py-3 bg-[#0B0C0E]/60 text-[11px] text-[#6B7280]">
        Private email addresses and ceremony key material are never exposed on participant profiles.
      </div>
    </div>
  );
}

export function useSocialBootstrap() {
  const { firebaseUser, participant, authReady } = useAuth();
  const [profile, setProfile] = useState<SocialProfileDoc | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!authReady) return;
    if (!firebaseUser || !participant) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const doc = await ensureSocialProfile({
        uid: firebaseUser.uid,
        participantId: participant.participantId,
        displayName: participant.displayName || firebaseUser.displayName || 'Participant',
        organization: participant.institution || participant.department || '',
        bio: participant.bio || '',
      });
      setProfile(doc);
    } catch (err) {
      setError(formatSocialError(err, 'Unable to initialize your SOCIAL//LINK profile.'));
    } finally {
      setLoading(false);
    }
  }, [authReady, firebaseUser, participant]);

  useEffect(() => {
    load();
  }, [load]);

  return { profile, setProfile, loading, error, reload: load };
}
