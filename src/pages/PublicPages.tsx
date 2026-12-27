import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import { PublicLayout, StatusNotice } from '../components/Layout';
import { FirstKskDeadlineCard, SocialLinkLaunchPanel } from '../components/CountdownWidgets';
import { useAuth } from '../context/AuthContext';
import { useLaunchClock } from '../context/LaunchClockContext';
import {
  getDeadlineMs,
  subscribeFirstKskConfig,
  type CeremonyConfigDoc,
} from '../lib/ceremonyConfigService';
import { computeFirstKskState } from '../lib/timeUtils';
import {
  downloadJson,
  fetchAuditEvents,
  fetchEditions,
  fetchMyApplications,
  fetchProgramme,
  fetchPublicCertificates,
  fetchRevocations,
  submitApplication,
} from '../lib/firestoreService';
import {
  CEREMONY_STAGES,
  DEFAULT_EDITIONS_TEMPLATE,
  INDEPENDENT_DISCLAIMER,
  OPEN_DOOR_STATEMENT,
  type ApplicationDoc,
  type AuditEventDoc,
  type CertificateDoc,
  type EditionDoc,
  type ProgrammeDoc,
  type RevocationDoc,
} from '../types/domain';
import { shortFingerprint } from '../lib/crypto';

function CustodyGeometry() {
  return (
    <div className="relative w-full h-full min-h-[280px] border border-[#232730] bg-[#111317] flex items-center justify-center p-8 overflow-hidden">
      <svg
        viewBox="0 0 320 320"
        className="w-64 h-64 sm:w-72 sm:h-72 text-[#C6A259]"
        role="img"
        aria-label="Seven-node custody ring representing distributed cryptographic responsibility"
      >
        <circle cx="160" cy="160" r="132" fill="none" stroke="#232730" strokeWidth="1" />
        <circle cx="160" cy="160" r="98" fill="none" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1" strokeDasharray="3 5" />
        <circle cx="160" cy="160" r="56" fill="none" stroke="#232730" strokeWidth="1" />
        <circle cx="160" cy="160" r="18" fill="#16191F" stroke="currentColor" strokeWidth="1.2" />
        {Array.from({ length: 7 }).map((_, i) => {
          const angle = (i * 2 * Math.PI) / 7 - Math.PI / 2;
          const x = 160 + 98 * Math.cos(angle);
          const y = 160 + 98 * Math.sin(angle);
          const ox = 160 + 132 * Math.cos(angle);
          const oy = 160 + 132 * Math.sin(angle);
          return (
            <g key={i}>
              <line x1="160" y1="160" x2={ox} y2={oy} stroke="#232730" strokeWidth="1" />
              <circle cx={x} cy={y} r="5" fill="#0B0C0E" stroke="currentColor" strokeWidth="1.5" />
              <circle cx={ox} cy={oy} r="2" fill="#6B7280" />
            </g>
          );
        })}
        <text
          x="160"
          y="164"
          textAnchor="middle"
          fill="#DFC07D"
          fontSize="11"
          fontFamily="IBM Plex Mono, monospace"
          letterSpacing="2"
        >
          00
        </text>
      </svg>
    </div>
  );
}

export function HomePage() {
  const { firebaseUser, isStaff } = useAuth();
  const [programme, setProgramme] = useState<ProgrammeDoc | null>(null);
  const [editions, setEditions] = useState<EditionDoc[]>(DEFAULT_EDITIONS_TEMPLATE);

  useEffect(() => {
    fetchProgramme().then((p) => { if (p) setProgramme(p); }).catch(() => {});
    fetchEditions(false).then((list) => { if (list.length > 0) setEditions(list); }).catch(() => {});
  }, []);

  const activeEdition =
    editions.find((e) => e.editionId === (programme?.activeEditionId || 'EDITION-001')) ||
    editions[0];

  return (
    <PublicLayout>
      {/* Hero */}
      <section className="border-b border-[#232730]">
        <div className="max-w-6xl mx-auto px-6 py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center">
            <p className="text-xs font-mono text-[#C6A259] tracking-wide mb-5">
              Edition 001 · Four-Year Student Programme
            </p>
            <h1 className="text-4xl sm:text-5xl lg:text-[3.5rem] font-semibold tracking-tight leading-[1.08] text-[#E6E6E9] text-balance">
              Your identity. Your keys. Your legacy.
            </h1>
            <p className="mt-6 text-base text-[#9CA3AF] leading-relaxed max-w-xl">
              IDENTITY//ZERO is an independent student-led cryptographic identity ceremony and
              educational programme grounded in key custody, ECDSA P-256 verification, and
              consent-based identity exchange.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-6">
              <Link
                to="/join"
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] transition-colors whitespace-nowrap"
              >
                <span>Apply for {activeEdition.editionId}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/verify"
                className="text-sm text-[#E6E6E9] border-b border-[#6B7280] hover:border-[#C6A259] hover:text-[#DFC07D] pb-0.5 transition-colors whitespace-nowrap"
              >
                Verify a certificate
              </Link>
              <Link
                to={!firebaseUser ? '/login' : isStaff ? '/admin/applications' : '/dashboard'}
                className="text-sm text-[#C6A259] border-b border-[#C6A259]/60 hover:border-[#DFC07D] hover:text-[#DFC07D] pb-0.5 transition-colors whitespace-nowrap"
              >
                {!firebaseUser ? 'Organizer Sign In' : isStaff ? 'Admin & Approvals' : 'My Portal'}
              </Link>
            </div>
          </div>
          <div className="lg:col-span-5">
            <CustodyGeometry />
          </div>
        </div>
      </section>

      {/* Programme Metric Row */}
      <section className="border-b border-[#232730] bg-[#111317]/60">
        <div className="max-w-6xl mx-auto px-6 py-8 grid grid-cols-2 lg:grid-cols-4 gap-8">
          <div>
            <p className="text-xs font-mono text-[#6B7280] mb-1">Structure</p>
            <p className="text-2xl font-semibold text-[#E6E6E9] tabular-nums">16 Editions</p>
            <p className="text-xs text-[#9CA3AF] mt-1">4 years · 4 per year</p>
          </div>
          <div>
            <p className="text-xs font-mono text-[#6B7280] mb-1">Cryptographic Standard</p>
            <p className="text-2xl font-semibold text-[#E6E6E9] tabular-nums">ECDSA P-256</p>
            <p className="text-xs text-[#9CA3AF] mt-1">SHA-256 · RFC 8785 JCS</p>
          </div>
          <div>
            <p className="text-xs font-mono text-[#6B7280] mb-1">Key Custody</p>
            <p className="text-2xl font-semibold text-[#E6E6E9]">On-Device</p>
            <p className="text-xs text-[#9CA3AF] mt-1">Non-extractable Web Crypto</p>
          </div>
          <div>
            <p className="text-xs font-mono text-[#6B7280] mb-1">Current Cycle</p>
            <p className="text-2xl font-semibold text-[#DFC07D] tabular-nums">{activeEdition.editionId}</p>
            <p className="text-xs text-[#9CA3AF] mt-1 capitalize">{activeEdition.status.replace('-', ' ')}</p>
          </div>
        </div>
      </section>

      {/* SOCIAL//LINK Official Launch Countdown */}
      <section className="border-b border-[#232730]">
        <div className="max-w-6xl mx-auto px-6 py-12 lg:py-16">
          <SocialLinkLaunchPanel compact />
        </div>
      </section>

      {/* Motto & Open-Door */}
      <section className="border-b border-[#232730]">
        <div className="max-w-6xl mx-auto px-6 py-16 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-12">
          <div className="lg:col-span-5">
            <p className="text-xs font-mono text-[#C6A259] mb-3">Open-Door Principle</p>
            <h2 className="text-2xl sm:text-3xl font-semibold text-[#E6E6E9] tracking-tight text-balance">
              Every edition welcomes new students.
            </h2>
          </div>
          <div className="lg:col-span-7 space-y-6">
            <p className="font-serif italic text-2xl sm:text-[1.7rem] leading-snug text-[#E6E6E9]">
              “{OPEN_DOOR_STATEMENT}”
            </p>
            <p className="text-sm text-[#9CA3AF] leading-relaxed">
              The initial cohort target of 6–10 participants applies strictly to Edition 001 and is
              never a permanent membership cap. Recruitment is never required for standing,
              participation, or certificates.
            </p>
          </div>
        </div>
      </section>

      {/* Ceremony Lifecycle */}
      <section className="border-b border-[#232730]">
        <div className="max-w-6xl mx-auto px-6 py-16 lg:py-20">
          <div className="max-w-2xl mb-12">
            <p className="text-xs font-mono text-[#C6A259] mb-3">Ceremony Lifecycle</p>
            <h2 className="text-2xl sm:text-3xl font-semibold text-[#E6E6E9] tracking-tight">
              Eight disciplined stages from enrollment to archive
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 border-t border-l border-[#232730]">
            {CEREMONY_STAGES.map((stage) => (
              <div key={stage.number} className="p-6 border-r border-b border-[#232730] bg-[#0B0C0E] hover:bg-[#111317] transition-colors">
                <p className="text-xs font-mono text-[#C6A259] tabular-nums mb-3">
                  Stage 0{stage.number}
                </p>
                <h3 className="text-base font-semibold text-[#E6E6E9] mb-2">{stage.title}</h3>
                <p className="text-xs text-[#9CA3AF] leading-relaxed">{stage.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Independent Disclaimer */}
      <section className="bg-[#111317]/40">
        <div className="max-w-6xl mx-auto px-6 py-14 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-mono text-[#C6A259]">Independence Statement</p>
            <p className="text-sm text-[#9CA3AF] leading-relaxed">{INDEPENDENT_DISCLAIMER}</p>
          </div>
          <Link
            to="/origin"
            className="text-sm text-[#E6E6E9] border-b border-[#C6A259] pb-0.5 hover:text-[#DFC07D] whitespace-nowrap shrink-0 self-start lg:self-center"
          >
            Read origin &amp; charter
          </Link>
        </div>
      </section>
    </PublicLayout>
  );
}

export function AboutPage() {
  return (
    <PublicLayout>
      <div className="max-w-4xl mx-auto px-6 py-16 space-y-12">
        <header className="pb-8 border-b border-[#232730]">
          <p className="text-xs font-mono text-[#C6A259] mb-3">Why IDENTITY//ZERO</p>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-balance">
            Separating programme identity, cryptographic control, and participation attestation.
          </h1>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[
            {
              index: '01',
              title: 'Programme Identity',
              text: 'A persistent, random participant identifier (IZP-...) carried across all four programme years without exposing private emails or student numbers.',
            },
            {
              index: '02',
              title: 'Cryptographic Identity',
              text: 'An ECDSA P-256 key pair generated locally in the participant’s browser. The private key stays non-extractable inside IndexedDB; only the public JWK and SHA-256 fingerprint are registered.',
            },
            {
              index: '03',
              title: 'Ceremony Participation',
              text: 'Edition-specific attendance records, proof-of-possession receipts, and CA-signed certificates bound to a specific edition and key fingerprint.',
            },
          ].map((item) => (
            <div key={item.index} className="border border-[#232730] bg-[#111317] p-6 space-y-3">
              <p className="text-xs font-mono text-[#C6A259]">{item.index}</p>
              <h2 className="text-lg font-semibold text-[#E6E6E9]">{item.title}</h2>
              <p className="text-sm text-[#9CA3AF] leading-relaxed">{item.text}</p>
            </div>
          ))}
        </div>

        <StatusNotice tone="gold" title="What proof-of-possession does — and does not — prove">
          A valid proof-of-possession signature proves mathematical control over the private key
          corresponding to a registered public JWK. It does not by itself prove a real-world
          student’s legal identity. Real-world eligibility is reviewed through a separate,
          transparent organizer approval step.
        </StatusNotice>
      </div>
    </PublicLayout>
  );
}

export function OriginPage() {
  return (
    <PublicLayout>
      <div className="max-w-3xl mx-auto px-6 py-16 space-y-10">
        <header className="pb-8 border-b border-[#232730]">
          <p className="text-xs font-mono text-[#C6A259] mb-3">Origin &amp; Inspiration</p>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-balance">
            Inspired by distributed key custody, built purely for student education.
          </h1>
        </header>

        <div className="space-y-6 text-base text-[#9CA3AF] leading-relaxed">
          <p>
            IDENTITY//ZERO draws conceptual inspiration from the seven trusted community
            representatives who participate in the Internet’s DNS root-zone Key Signing Ceremony.
            Those ceremonies demonstrate a rare civic engineering principle: digital trust is
            stronger when procedures are documented, audited, witnessable, and distributed across
            accountable stewards rather than concentrated in silence.
          </p>
          <p className="font-serif italic text-2xl text-[#E6E6E9] py-6 border-y border-[#232730]">
            “ESTABLISH · VERIFY · ATTEST · CONNECT”
          </p>
          <p>
            In our student-led initiative, each ceremony translates those institutional ideals into
            hands-on operational security: canonical RFC 8785 serialization, non-extractable Web
            Crypto key custody, single-use proof-of-possession challenges, revocation transparency,
            and mutual consent-based QR identity exchange.
          </p>
        </div>

        <StatusNotice tone="neutral" title="Non-Affiliation Disclosure">
          {INDEPENDENT_DISCLAIMER}
        </StatusNotice>
      </div>
    </PublicLayout>
  );
}

export function ProgrammePage() {
  const [editions, setEditions] = useState<EditionDoc[]>(DEFAULT_EDITIONS_TEMPLATE);
  const [fromDb, setFromDb] = useState(false);

  useEffect(() => {
    fetchEditions(false)
      .then((list) => {
        if (list.length > 0) {
          setEditions(list);
          setFromDb(true);
        }
      })
      .catch(() => {});
  }, []);

  const years = [1, 2, 3, 4];

  return (
    <PublicLayout>
      <div className="max-w-6xl mx-auto px-6 py-16 space-y-12">
        <header className="pb-8 border-b border-[#232730] flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs font-mono text-[#C6A259] mb-3">Four-Year Programme Timeline</p>
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight">
              Sixteen quarterly editions across four programme years
            </h1>
            <p className="mt-3 text-sm text-[#9CA3AF] leading-relaxed">
              Dates are intentionally programme-relative (Year 1–4, Quarter 1–4) and configured
              directly by organizers inside the admin console.
            </p>
          </div>
          <Link
            to="/join"
            className="px-5 py-2.5 text-xs font-semibold bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] whitespace-nowrap self-start md:self-auto"
          >
            Apply to Join
          </Link>
        </header>

        {!fromDb && (
          <StatusNotice tone="neutral">
            Showing the canonical 16-edition programme template. Once an organizer initializes the
            registry in the Admin Console, live configured dates and statuses appear here.
          </StatusNotice>
        )}

        <div className="space-y-10">
          {years.map((year) => (
            <section key={year} className="space-y-4">
              <h2 className="text-lg font-semibold text-[#E6E6E9] pb-2 border-b border-[#232730]">
                Programme Year {year}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                {editions
                  .filter((e) => e.programmeYear === year)
                  .map((ed) => (
                    <div key={ed.editionId} className="border border-[#232730] bg-[#111317] p-5 flex flex-col justify-between gap-4">
                      <div>
                        <p className="text-xs font-mono text-[#C6A259] tabular-nums">
                          {ed.editionId} · Y{ed.programmeYear} Q{ed.quarter}
                        </p>
                        <h3 className="text-base font-semibold text-[#E6E6E9] mt-2">{ed.title}</h3>
                        <p className="text-xs text-[#9CA3AF] mt-2 leading-relaxed">{ed.summary}</p>
                      </div>
                      <div className="pt-3 border-t border-[#232730] text-xs text-[#9CA3AF] space-y-1 tabular-nums">
                        <p className="capitalize text-[#E6E6E9]">{ed.status.replace('-', ' ')}</p>
                        <p>Stage {ed.currentStage}/8 · Target {ed.targetParticipants}</p>
                        <p className="text-[#6B7280]">{ed.ceremonyDate || 'Date TBD'}</p>
                      </div>
                    </div>
                  ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </PublicLayout>
  );
}

export function EditionsPage() {
  const [editions, setEditions] = useState<EditionDoc[]>(DEFAULT_EDITIONS_TEMPLATE);
  const [filter, setFilter] = useState<'all' | 'open' | 'active' | 'completed'>('all');

  useEffect(() => {
    fetchEditions(false)
      .then((list) => { if (list.length > 0) setEditions(list); })
      .catch(() => {});
  }, []);

  const filtered = editions.filter((e) => {
    if (filter === 'open') return e.status === 'applications-open';
    if (filter === 'active') return e.status === 'in-progress' || e.status === 'registration-closed';
    if (filter === 'completed') return e.status === 'completed' || e.status === 'archived';
    return true;
  });

  return (
    <PublicLayout>
      <div className="max-w-6xl mx-auto px-6 py-16 space-y-8">
        <header className="pb-6 border-b border-[#232730] flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-mono text-[#C6A259] mb-2">Edition Registry</p>
            <h1 className="text-3xl font-semibold tracking-tight">Upcoming &amp; Past Ceremonies</h1>
          </div>
          <div className="flex flex-wrap gap-1 p-1 border border-[#232730] bg-[#111317]">
            {[
              { id: 'all', label: 'All (16)' },
              { id: 'open', label: 'Open' },
              { id: 'active', label: 'In Progress' },
              { id: 'completed', label: 'Completed' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id as typeof filter)}
                className={`px-3 py-1.5 text-xs whitespace-nowrap transition-colors cursor-pointer ${
                  filter === tab.id
                    ? 'bg-[#C6A259] text-[#0B0C0E] font-semibold'
                    : 'text-[#9CA3AF] hover:text-[#E6E6E9]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </header>

        <div className="overflow-x-auto border border-[#232730]">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#111317] text-xs font-mono text-[#6B7280] border-b border-[#232730]">
              <tr>
                <th className="py-3 px-4">Edition</th>
                <th className="py-3 px-4">Cycle</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Stage</th>
                <th className="py-3 px-4">Ceremony Date</th>
                <th className="py-3 px-4 text-right">Target</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#232730] tabular-nums">
              {filtered.map((ed) => (
                <tr key={ed.editionId} className="hover:bg-[#111317]/60">
                  <td className="py-3.5 px-4 font-mono text-[#DFC07D]">{ed.editionId}</td>
                  <td className="py-3.5 px-4 text-[#E6E6E9]">Year {ed.programmeYear} · Q{ed.quarter}</td>
                  <td className="py-3.5 px-4 text-[#9CA3AF] capitalize">{ed.status.replace('-', ' ')}</td>
                  <td className="py-3.5 px-4 text-[#9CA3AF]">{ed.currentStage} / 8</td>
                  <td className="py-3.5 px-4 text-[#6B7280]">{ed.ceremonyDate || 'To be set'}</td>
                  <td className="py-3.5 px-4 text-right text-[#E6E6E9]">{ed.targetParticipants}</td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[#6B7280]">
                    No editions match this filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </PublicLayout>
  );
}

export function JoinPage() {
  const { authReady, firebaseUser, participant, signInWithGoogle } = useAuth();
  const { serverNowMs, status: clockStatus } = useLaunchClock();
  const navigate = useNavigate();
  const formRef = useRef<HTMLDivElement | null>(null);
  const [editions, setEditions] = useState<EditionDoc[]>(DEFAULT_EDITIONS_TEMPLATE);
  const [firstKskCfg, setFirstKskCfg] = useState<CeremonyConfigDoc | null>(null);
  const [myApps, setMyApps] = useState<ApplicationDoc[]>([]);
  const [editionId, setEditionId] = useState('EDITION-001');
  const [displayName, setDisplayName] = useState('');
  const [department, setDepartment] = useState('');
  const [institution, setInstitution] = useState('');
  const [learningAreas, setLearningAreas] = useState('');
  const [motivation, setMotivation] = useState('');
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  useEffect(() => {
    fetchEditions(false)
      .then((list) => {
        if (list.length > 0) {
          setEditions(list);
          const open = list.find((e) => e.status === 'applications-open');
          if (open) setEditionId(open.editionId);
        }
      })
      .catch(() => {});
    const unsub = subscribeFirstKskConfig(setFirstKskCfg);
    return () => unsub();
  }, []);

  useEffect(() => {
    if (participant?.displayName) setDisplayName(participant.displayName);
    if (firebaseUser) {
      fetchMyApplications(firebaseUser.uid).then(setMyApps).catch(() => {});
    }
  }, [firebaseUser, participant]);

  const firstKskEdition = editions.find((e) => e.editionId === 'EDITION-001') || editions[0];
  const firstKskEval = computeFirstKskState({
    serverTimeVerified: clockStatus !== 'verifying' && clockStatus !== 'error' && serverNowMs !== null,
    serverNowMs,
    registrationStatus: firstKskCfg?.registrationStatus || 'OPEN',
    deadlineMs: getDeadlineMs(firstKskCfg),
  });
  const selectedEditionClosed = editionId === 'EDITION-001' && !firstKskEval.isOpen;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !participant) return;
    setFeedback(null);
    if (selectedEditionClosed) {
      setFeedback({
        tone: 'danger',
        text: 'Registration for the First Key Signing Ceremony (EDITION-001) is currently closed.',
      });
      return;
    }
    if (!consent) {
      setFeedback({ tone: 'danger', text: 'Please acknowledge the data minimization and independence notice.' });
      return;
    }
    setSubmitting(true);
    try {
      const appId = await submitApplication({
        applicantUid: firebaseUser.uid,
        participantId: participant.participantId,
        editionId,
        displayName: displayName.trim(),
        department: department.trim(),
        institution: institution.trim(),
        learningAreas: learningAreas.trim(),
        motivation: motivation.trim(),
        consentAcknowledged: consent,
        isReturning: myApps.some((a) => a.status === 'approved' || a.status === 'invited'),
      });
      setFeedback({
        tone: 'success',
        text: `Application ${appId} submitted for ${editionId}. An organizer will review your eligibility.`,
      });
      setMotivation('');
      setConsent(false);
      const refreshed = await fetchMyApplications(firebaseUser.uid);
      setMyApps(refreshed);
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof Error ? err.message : 'Unable to submit application. Ensure the edition is initialized in Firestore.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PublicLayout>
      <div className="max-w-4xl mx-auto px-6 py-16 space-y-10">
        <header className="pb-6 border-b border-[#232730]">
          <p className="text-xs font-mono text-[#C6A259] mb-2">Join the Network</p>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight">Apply for an Edition</h1>
          <p className="mt-3 text-sm text-[#9CA3AF] leading-relaxed">
            {OPEN_DOOR_STATEMENT}
          </p>
        </header>

        {/* FIRST KSK — Live Registration Deadline Timer */}
        <FirstKskDeadlineCard
          config={firstKskCfg}
          editionTitle={firstKskEdition.title}
          editionSummary={firstKskEdition.summary}
          editionTarget={firstKskEdition.targetParticipants}
          onRegisterClick={() => {
            setEditionId('EDITION-001');
            formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
        />

        <div ref={formRef}>
        {!authReady ? (
          <p className="text-sm text-[#6B7280]">Checking authentication state...</p>
        ) : !firebaseUser ? (
          <div className="border border-[#232730] bg-[#111317] p-8 space-y-5">
            <h2 className="text-lg font-semibold text-[#E6E6E9]">Sign in to submit an application</h2>
            <p className="text-sm text-[#9CA3AF] leading-relaxed">
              We use Google Sign-In strictly to associate your application with your account and
              prevent unauthorized edits. Do not submit passwords, phone numbers, home addresses,
              or government IDs.
            </p>
            <button
              type="button"
              onClick={async () => {
                await signInWithGoogle();
              }}
              className="px-6 py-3 text-sm font-semibold bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] cursor-pointer"
            >
              Continue with Google
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6 border border-[#232730] bg-[#111317] p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#232730] text-xs">
              <span className="text-[#9CA3AF]">
                Programme ID: <span className="font-mono text-[#DFC07D]">{participant?.participantId}</span>
              </span>
              <button
                type="button"
                onClick={() => navigate('/dashboard')}
                className="text-[#C6A259] hover:underline cursor-pointer"
              >
                Open Participant Portal
              </button>
            </div>

            {selectedEditionClosed && (
              <StatusNotice tone="danger" title="Registration Closed for EDITION-001">
                New applications for the First Key Signing Ceremony are disabled. Previously submitted applications remain preserved below.
              </StatusNotice>
            )}

            {feedback && (
              <StatusNotice tone={feedback.tone}>{feedback.text}</StatusNotice>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <label className="block space-y-1.5 text-xs text-[#9CA3AF]">
                <span>Target Edition</span>
                <select
                  value={editionId}
                  onChange={(e) => setEditionId(e.target.value)}
                  className="w-full px-3 py-2.5 bg-[#0B0C0E] border border-[#232730] text-sm text-[#E6E6E9]"
                >
                  {editions.map((ed) => (
                    <option key={ed.editionId} value={ed.editionId}>
                      {ed.editionId} — Y{ed.programmeYear} Q{ed.quarter} ({ed.status})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1.5 text-xs text-[#9CA3AF]">
                <span>Display Name</span>
                <input
                  required
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="How you wish to appear"
                  className="w-full px-3 py-2.5 bg-[#0B0C0E] border border-[#232730] text-sm text-[#E6E6E9]"
                />
              </label>

              <label className="block space-y-1.5 text-xs text-[#9CA3AF]">
                <span>Programme / Department (optional)</span>
                <input
                  maxLength={100}
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="e.g. Computer Science"
                  className="w-full px-3 py-2.5 bg-[#0B0C0E] border border-[#232730] text-sm text-[#E6E6E9]"
                />
              </label>

              <label className="block space-y-1.5 text-xs text-[#9CA3AF]">
                <span>Institution (optional, consented)</span>
                <input
                  maxLength={120}
                  value={institution}
                  onChange={(e) => setInstitution(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-3 py-2.5 bg-[#0B0C0E] border border-[#232730] text-sm text-[#E6E6E9]"
                />
              </label>
            </div>

            <label className="block space-y-1.5 text-xs text-[#9CA3AF]">
              <span>Areas of Learning (optional)</span>
              <input
                maxLength={240}
                value={learningAreas}
                onChange={(e) => setLearningAreas(e.target.value)}
                placeholder="e.g. Public-key infrastructure, DNS security, operational hygiene"
                className="w-full px-3 py-2.5 bg-[#0B0C0E] border border-[#232730] text-sm text-[#E6E6E9]"
              />
            </label>

            <label className="block space-y-1.5 text-xs text-[#9CA3AF]">
              <span>Why would you like to participate?</span>
              <textarea
                required
                rows={4}
                maxLength={800}
                value={motivation}
                onChange={(e) => setMotivation(e.target.value)}
                placeholder="Share what you hope to learn from the cryptographic identity ceremony."
                className="w-full px-3 py-2.5 bg-[#0B0C0E] border border-[#232730] text-sm text-[#E6E6E9]"
              />
            </label>

            <label className="flex items-start gap-3 text-xs text-[#9CA3AF] cursor-pointer">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-0.5 accent-[#C6A259]"
              />
              <span>
                I understand that IDENTITY//ZERO is an independent educational programme, not
                affiliated with ICANN or IANA. I consent to storing the minimal application fields
                above for organizer review, and I will keep my private cryptographic keys strictly
                on my own device.
              </span>
            </label>

            <button
              type="submit"
              disabled={submitting || selectedEditionClosed}
              className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>
                {selectedEditionClosed
                  ? 'Registration Closed'
                  : submitting
                  ? 'Submitting...'
                  : 'Submit Application'}
              </span>
            </button>
          </form>
        )}
        </div>

        {myApps.length > 0 && (
          <section className="space-y-4">
            <h2 className="text-lg font-semibold text-[#E6E6E9]">Your Applications</h2>
            <div className="divide-y divide-[#232730] border border-[#232730] bg-[#111317]">
              {myApps.map((app) => (
                <div key={app.applicationId} className="p-4 flex flex-wrap items-center justify-between gap-3 text-sm">
                  <div>
                    <p className="font-mono text-xs text-[#DFC07D]">{app.applicationId} · {app.editionId}</p>
                    <p className="text-[#E6E6E9] mt-1">{app.displayName}</p>
                  </div>
                  <p className="text-xs font-mono uppercase text-[#9CA3AF]">{app.status}</p>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </PublicLayout>
  );
}

export function ArchivePage() {
  const [certs, setCerts] = useState<CertificateDoc[]>([]);
  const [revocations, setRevocations] = useState<RevocationDoc[]>([]);
  const [events, setEvents] = useState<AuditEventDoc[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetchPublicCertificates().catch(() => []),
      fetchRevocations().catch(() => []),
      fetchAuditEvents(true).catch(() => []),
    ]).then(([c, r, e]) => {
      setCerts(c);
      setRevocations(r);
      setEvents(e);
      setLoading(false);
    });
  }, []);

  const exportPublicArchive = () => {
    downloadJson('identity-zero-public-archive.json', {
      exportedAt: new Date().toISOString(),
      disclaimer: INDEPENDENT_DISCLAIMER,
      certificatesCount: certs.length,
      revocationsCount: revocations.length,
      publicCertificates: certs.map((c) => ({
        certificateId: c.certificateId,
        editionId: c.editionId,
        participantId: c.participantId,
        keyFingerprint: c.participantFingerprint,
        issuerKeyId: c.issuerKeyId,
        status: c.status,
        issuedAt: c.issuedAt,
      })),
      revocations,
      publicAuditEvents: events,
    });
  };

  return (
    <PublicLayout>
      <div className="max-w-6xl mx-auto px-6 py-16 space-y-12">
        <header className="pb-6 border-b border-[#232730] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-mono text-[#C6A259] mb-2">Public Archive &amp; Registry</p>
            <h1 className="text-3xl font-semibold tracking-tight">Certificates, Revocations &amp; Public Ledger</h1>
            <p className="mt-2 text-sm text-[#9CA3AF]">
              Excludes private application details and email addresses. Only public verification records appear here.
            </p>
          </div>
          <button
            type="button"
            onClick={exportPublicArchive}
            className="px-4 py-2 text-xs font-medium border border-[#232730] bg-[#111317] text-[#E6E6E9] hover:border-[#C6A259] whitespace-nowrap cursor-pointer"
          >
            Download JSON Archive
          </button>
        </header>

        {loading ? (
          <p className="text-sm text-[#6B7280]">Loading public registry...</p>
        ) : (
          <div className="space-y-12">
            <section className="space-y-4">
              <h2 className="text-lg font-semibold">Issued Certificates ({certs.length})</h2>
              <div className="overflow-x-auto border border-[#232730]">
                <table className="w-full text-sm text-left">
                  <thead className="bg-[#111317] text-xs font-mono text-[#6B7280] border-b border-[#232730]">
                    <tr>
                      <th className="py-3 px-4">Certificate ID</th>
                      <th className="py-3 px-4">Edition</th>
                      <th className="py-3 px-4">Key Fingerprint</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#232730] tabular-nums">
                    {certs.map((c) => (
                      <tr key={c.certificateId}>
                        <td className="py-3 px-4 font-mono text-[#DFC07D]">{c.certificateId}</td>
                        <td className="py-3 px-4 text-[#E6E6E9]">{c.editionId}</td>
                        <td className="py-3 px-4 font-mono text-xs text-[#9CA3AF]">
                          {shortFingerprint(c.participantFingerprint)}
                        </td>
                        <td className="py-3 px-4 capitalize text-[#9CA3AF]">{c.status}</td>
                        <td className="py-3 px-4 text-right">
                          <Link to={`/verify?id=${encodeURIComponent(c.certificateId)}`} className="text-xs text-[#C6A259] hover:underline">
                            Verify
                          </Link>
                        </td>
                      </tr>
                    ))}
                    {certs.length === 0 && (
                      <tr><td colSpan={5} className="py-6 text-center text-[#6B7280]">No certificates issued yet.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="space-y-4">
              <h2 className="text-lg font-semibold">Revocation Registry ({revocations.length})</h2>
              <div className="divide-y divide-[#232730] border border-[#232730] bg-[#111317]">
                {revocations.map((r) => (
                  <div key={r.revocationId} className="p-4 flex flex-wrap justify-between gap-2 text-xs">
                    <div>
                      <span className="font-mono text-[#FCA5A5]">{r.revocationId}</span>
                      <span className="mx-2 text-[#6B7280]">·</span>
                      <span className="text-[#E6E6E9]">{r.targetType}: {r.targetId}</span>
                      <p className="text-[#9CA3AF] mt-1">{r.reason}</p>
                    </div>
                    <span className="font-mono text-[#6B7280]">{r.effectiveAt.slice(0, 10)}</span>
                  </div>
                ))}
                {revocations.length === 0 && (
                  <p className="p-6 text-center text-sm text-[#6B7280]">No revocations recorded.</p>
                )}
              </div>
            </section>

            <section className="space-y-4">
              <h2 className="text-lg font-semibold">Tamper-Evident Public Audit Events ({events.length})</h2>
              <p className="text-xs text-[#9CA3AF] max-w-3xl leading-relaxed">
                Each record includes a SHA-256 digest chained to the previous event hash. Note on
                threat model: hash chaining detects casual modification of stored records, though
                it cannot alone prevent rewriting history without externally anchored, signed
                checkpoints.
              </p>
              <div className="divide-y divide-[#232730] border border-[#232730] bg-[#111317]">
                {events.map((ev) => (
                  <div key={ev.eventId} className="p-4 text-xs space-y-1">
                    <div className="flex flex-wrap justify-between gap-2">
                      <span className="font-mono text-[#DFC07D]">{ev.eventId} · {ev.actionType}</span>
                      <span className="font-mono text-[#6B7280]">{ev.result}</span>
                    </div>
                    <p className="text-[#E6E6E9]">{ev.summary}</p>
                    <p className="font-mono text-[11px] text-[#6B7280] truncate">
                      Hash: {ev.eventHash}
                    </p>
                  </div>
                ))}
                {events.length === 0 && (
                  <p className="p-6 text-center text-sm text-[#6B7280]">No public audit events recorded yet.</p>
                )}
              </div>
            </section>
          </div>
        )}
      </div>
    </PublicLayout>
  );
}

export function PrivacyPage() {
  return (
    <PublicLayout>
      <div className="max-w-3xl mx-auto px-6 py-16 space-y-8 text-sm text-[#9CA3AF] leading-relaxed">
        <header className="pb-6 border-b border-[#232730]">
          <p className="text-xs font-mono text-[#C6A259] mb-2">Privacy &amp; Data Minimization</p>
          <h1 className="text-3xl font-semibold text-[#E6E6E9]">Privacy Notice</h1>
        </header>
        <p>
          IDENTITY//ZERO collects strictly the minimum metadata required to operate an educational
          cryptographic identity ceremony. We do not ask for phone numbers, home addresses,
          government IDs, student numbers, or passwords.
        </p>
        <div className="space-y-3 border border-[#232730] bg-[#111317] p-6">
          <h2 className="text-base font-semibold text-[#E6E6E9]">What stays private vs. public</h2>
          <p><strong className="text-[#E6E6E9]">Strictly on your device:</strong> Your ECDSA P-256 private key (stored as a non-extractable CryptoKey in IndexedDB).</p>
          <p><strong className="text-[#E6E6E9]">Strictly private in database:</strong> Your Google Sign-In email address and edition application motivation text.</p>
          <p><strong className="text-[#E6E6E9]">Publicly visible only by opt-in:</strong> Your minimal identity profile (display name, optional department/institution, learning areas).</p>
          <p><strong className="text-[#E6E6E9]">Public verification records:</strong> Registered public JWKs, SHA-256 fingerprints, issued certificates, issuer public keys, and revocation notices.</p>
        </div>
        <p>
          You may export your records or submit a data-deletion request from your Participant
          Portal at any time. Public revocation entries containing non-PII key IDs may be retained
          to preserve cryptographic verification integrity across editions.
        </p>
      </div>
    </PublicLayout>
  );
}

export function TermsPage() {
  return (
    <PublicLayout>
      <div className="max-w-3xl mx-auto px-6 py-16 space-y-8 text-sm text-[#9CA3AF] leading-relaxed">
        <header className="pb-6 border-b border-[#232730]">
          <p className="text-xs font-mono text-[#C6A259] mb-2">Terms &amp; Project Disclaimer</p>
          <h1 className="text-3xl font-semibold text-[#E6E6E9]">Terms of Participation</h1>
        </header>
        <StatusNotice tone="gold" title="Independent Educational Initiative">
          {INDEPENDENT_DISCLAIMER}
        </StatusNotice>
        <p>
          Participants are responsible for understanding that browser-bound non-extractable keys
          cannot be recovered if browser storage is cleared or a device is lost. If a key is lost,
          use the revocation workflow and generate a replacement key; historical revoked records
          remain intact.
        </p>
        <p>
          Connections created via QR exchange require explicit consent and dual ECDSA P-256
          signatures from both participants. Removing or blocking a connection ends active
          standing inside the portal without erasing previously published cryptographic audit
          hashes.
        </p>
      </div>
    </PublicLayout>
  );
}
