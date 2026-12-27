import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarClock, Lock, ShieldCheck, Unlock } from 'lucide-react';
import { useLaunchClock } from '../context/LaunchClockContext';
import {
  computeFirstKskState,
  DEFAULT_CEREMONY_TIMEZONE,
  formatInstantInTimezone,
  pad2,
  splitCountdown,
} from '../lib/timeUtils';
import { getDeadlineMs, type CeremonyConfigDoc } from '../lib/ceremonyConfigService';

function TimeGrid({
  remainingMs,
  tone,
}: {
  remainingMs: number;
  tone: 'sealed' | 'deadline';
}) {
  const { days, hours, minutes, seconds } = splitCountdown(remainingMs);
  const cells = [
    { label: 'Days', value: pad2(days) },
    { label: 'Hours', value: pad2(hours) },
    { label: 'Minutes', value: pad2(minutes) },
    { label: 'Seconds', value: pad2(seconds) },
  ];

  return (
    <div className="grid grid-cols-4 gap-2 sm:gap-4" role="timer" aria-live="off">
      {cells.map((cell) => (
        <div
          key={cell.label}
          className={`border px-2 py-4 sm:px-4 sm:py-5 text-center transition-colors ${
            tone === 'sealed'
              ? 'border-[#2E2A20] bg-[#0B0C0E]'
              : 'border-[#232730] bg-[#0B0C0E]'
          }`}
        >
          <p
            className={`font-mono text-2xl sm:text-4xl lg:text-[2.75rem] font-semibold tracking-tight tabular-nums leading-none ${
              tone === 'sealed' ? 'text-[#DFC07D]' : 'text-[#E6E6E9]'
            }`}
          >
            {cell.value}
          </p>
          <p className="mt-2 text-[10px] sm:text-[11px] font-mono uppercase tracking-[0.14em] text-[#6B7280]">
            {cell.label}
          </p>
        </div>
      ))}
    </div>
  );
}

/**
 * Visually distinct LOCKED-ACCESS launch identity for SOCIAL//LINK.
 * Automatically transitions to LIVE strictly via trusted server-side time.
 */
export function SocialLinkLaunchPanel({
  compact = false,
  showEnterCta = true,
}: {
  compact?: boolean;
  showEnterCta?: boolean;
}) {
  const { status, socialLinkLive, remainingMs, lastError, refreshServerTime } = useLaunchClock();

  if (socialLinkLive) {
    return (
      <section className="border border-[#2D5E43] bg-[#0E1713] p-6 sm:p-10 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#2D5E43]/60 pb-5">
          <div className="flex items-center gap-3">
            <Unlock className="w-5 h-5 text-[#86EFAC]" />
            <span className="text-xs font-mono tracking-[0.18em] text-[#86EFAC] uppercase">
              LIVE · ACCESS OPEN
            </span>
          </div>
          <span className="text-xs font-mono text-[#9CA3AF]">
            Official Launch · 01 January 2027 (IST)
          </span>
        </div>

        <div className="space-y-2 max-w-2xl">
          <h2 className={`${compact ? 'text-2xl sm:text-3xl' : 'text-3xl sm:text-4xl'} font-semibold tracking-tight text-[#E6E6E9]`}>
            SOCIAL//LINK IS NOW LIVE
          </h2>
          <p className="text-sm sm:text-base text-[#9CA3AF] leading-relaxed">
            Your IDENTITY//ZERO network starts here. Authenticated participants can now access their
            personal QR pass, scan peers, discover opted-in members, and manage connections under
            existing privacy rules.
          </p>
        </div>

        {showEnterCta && (
          <div className="flex flex-wrap items-center gap-4 pt-1">
            <Link
              to="/social/identity"
              className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] transition-colors whitespace-nowrap"
            >
              <span>Enter SOCIAL//LINK</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/social/discover"
              className="text-sm text-[#E6E6E9] border-b border-[#6B7280] hover:border-[#C6A259] pb-0.5 transition-colors whitespace-nowrap"
            >
              Open DISCOVER//ZERO
            </Link>
          </div>
        )}
      </section>
    );
  }

  return (
    <section
      className={`relative border border-[#3A311E] bg-[#0D0E12] ${
        compact ? 'p-6 sm:p-8' : 'p-6 sm:p-10 lg:p-12'
      } space-y-7`}
    >
      {/* Top seal row */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#232730] pb-5">
        <div className="flex items-center gap-2.5">
          <Lock className="w-4 h-4 text-[#C6A259]" />
          <span className="text-xs font-mono tracking-[0.2em] text-[#C6A259] uppercase">
            {status === 'error'
              ? 'TIME CHECK REQUIRED · ACCESS SEALED'
              : status === 'verifying'
              ? 'VERIFYING SERVER TIME'
              : 'ACCESS SEALED'}
          </span>
        </div>
        <span className="text-[11px] font-mono text-[#9CA3AF] tracking-wider uppercase">
          OFFICIAL LAUNCH — 01 JANUARY 2027
        </span>
      </div>

      {/* Heading */}
      <div className="space-y-2.5 max-w-2xl">
        <h2
          className={`${
            compact ? 'text-2xl sm:text-3xl' : 'text-3xl sm:text-5xl'
          } font-semibold tracking-[0.06em] text-[#E6E6E9]`}
        >
          SOCIAL<span className="text-[#C6A259]">//</span>LINK
        </h2>
        <p className="text-sm sm:text-base text-[#9CA3AF] leading-relaxed">
          A new way to connect with the IDENTITY//ZERO community.
        </p>
      </div>

      {/* Countdown */}
      {status === 'error' ? (
        <div className="border border-[#7F2929] bg-[#1C1111] p-5 space-y-3">
          <p className="text-sm text-[#FCA5A5] leading-relaxed">
            Access remains locked because trusted server time could not be verified ({lastError || 'offline'}).
          </p>
          <button
            type="button"
            onClick={refreshServerTime}
            className="px-4 py-2 text-xs font-medium border border-[#232730] bg-[#111317] text-[#E6E6E9] hover:border-[#C6A259] cursor-pointer"
          >
            Retry Time Verification
          </button>
        </div>
      ) : status === 'verifying' ? (
        <div className="py-8 text-center text-xs font-mono text-[#9CA3AF] border border-[#232730] bg-[#0B0C0E]">
          Synchronizing with trusted server clock...
        </div>
      ) : (
        <TimeGrid remainingMs={remainingMs} tone="sealed" />
      )}

      {/* Footer note */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-[#232730]">
        <div className="space-y-1">
          <p className="text-sm text-[#E6E6E9]">
            Social networking will become available when the countdown reaches zero.
          </p>
          <p className="text-xs font-mono text-[#6B7280]">
            01 January 2027 · 12:00 AM IST (Asia/Kolkata) · Server-Time Enforced
          </p>
        </div>
        {compact && (
          <Link
            to="/social-launch"
            className="text-xs font-mono text-[#C6A259] border-b border-[#C6A259]/50 hover:border-[#DFC07D] hover:text-[#DFC07D] pb-0.5 whitespace-nowrap self-start sm:self-center"
          >
            View Launch Seal →
          </Link>
        )}
      </div>
    </section>
  );
}

/**
 * Visually distinct REGISTRATION DEADLINE card for the First Key Signing Ceremony.
 * Driven strictly by organizer-configured Firestore doc + trusted server time.
 */
export function FirstKskDeadlineCard({
  config,
  editionTitle,
  editionSummary,
  editionTarget,
  onRegisterClick,
}: {
  config: CeremonyConfigDoc | null;
  editionTitle: string;
  editionSummary?: string;
  editionTarget?: number;
  onRegisterClick?: () => void;
}) {
  const { serverNowMs, status } = useLaunchClock();
  const timezone = config?.timezone || DEFAULT_CEREMONY_TIMEZONE;
  const deadlineMs = getDeadlineMs(config);
  const rawStatus = config?.registrationStatus || 'OPEN';

  const evalState = computeFirstKskState({
    serverTimeVerified: status !== 'verifying' && status !== 'error' && serverNowMs !== null,
    serverNowMs,
    registrationStatus: rawStatus,
    deadlineMs,
  });

  const isClosed =
    evalState.state === 'CLOSED_BY_ORGANIZER' || evalState.state === 'CLOSED_EXPIRED';

  return (
    <section className="border border-[#232730] bg-[#111317] divide-y divide-[#232730]">
      <div className="p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CalendarClock className={`w-4 h-4 ${isClosed ? 'text-[#FCA5A5]' : 'text-[#C6A259]'}`} />
            <span
              className={`text-xs font-mono tracking-[0.14em] uppercase ${
                isClosed ? 'text-[#FCA5A5]' : 'text-[#DFC07D]'
              }`}
            >
              {isClosed
                ? 'REGISTRATION CLOSED'
                : evalState.state === 'VERIFYING'
                ? 'VERIFYING STATUS'
                : evalState.state === 'OPEN_NO_DEADLINE'
                ? 'REGISTRATION OPEN'
                : 'REGISTRATION CLOSES IN'}
            </span>
          </div>
          <span className="text-xs font-mono text-[#6B7280] tabular-nums">
            EDITION-001 · Year 1 Q1
          </span>
        </div>

        <div className="space-y-2">
          <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#E6E6E9]">
            FIRST KEY SIGNING CEREMONY
          </h2>
          <p className="text-sm text-[#9CA3AF] leading-relaxed">
            Your opportunity to become part of IDENTITY//ZERO begins here.
          </p>
        </div>

        {isClosed ? (
          <div className="border border-[#7F2929]/70 bg-[#1A1010] p-6 space-y-2">
            <p className="text-lg font-semibold text-[#E6E6E9] tracking-wide">
              REGISTRATION CLOSED
            </p>
            <p className="text-sm text-[#FCA5A5]/90 leading-relaxed">
              Thank you for your interest in the First Key Signing Ceremony.
            </p>
            {config?.announcement && (
              <p className="text-xs text-[#9CA3AF] pt-2 border-t border-[#7F2929]/40">
                {config.announcement}
              </p>
            )}
          </div>
        ) : evalState.state === 'OPEN_WITH_DEADLINE' ? (
          <TimeGrid remainingMs={evalState.remainingMs} tone="deadline" />
        ) : evalState.state === 'VERIFYING' ? (
          <div className="py-6 text-center text-xs font-mono text-[#9CA3AF] border border-[#232730] bg-[#0B0C0E]">
            Checking trusted server time for registration status...
          </div>
        ) : (
          <div className="border border-[#232730] bg-[#0B0C0E] p-5 text-sm text-[#9CA3AF]">
            The official closing date for Edition 001 will be announced by the organising committee.
            Early applications are welcome while registration remains open.
          </div>
        )}

        {!isClosed && config?.announcement && (
          <div className="border border-[#8E7138]/50 bg-[#1B170F] px-4 py-3 text-xs text-[#DFC07D] leading-relaxed">
            {config.announcement}
          </div>
        )}
      </div>

      {/* Metadata & Registration Action Row */}
      <div className="p-6 sm:px-8 grid grid-cols-1 md:grid-cols-12 gap-5 items-center bg-[#0B0C0E]/50">
        <div className="md:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <p className="font-mono text-[#6B7280] uppercase">Edition</p>
            <p className="text-[#E6E6E9] mt-1">
              {editionTitle}
              {editionTarget ? ` · Target ${editionTarget} participants` : ''}
            </p>
          </div>
          <div>
            <p className="font-mono text-[#6B7280] uppercase">Registration Deadline</p>
            <p className="text-[#E6E6E9] mt-1 tabular-nums">
              {formatInstantInTimezone(deadlineMs, timezone)}
            </p>
          </div>
          <div className="sm:col-span-2">
            <p className="text-[#9CA3AF] leading-relaxed">
              {editionSummary ||
                'Sign in with Google, review the independence notice, and submit your minimal application before the timer reaches zero. Previously submitted applications are always preserved.'}
            </p>
          </div>
        </div>

        <div className="md:col-span-4 flex md:justify-end">
          {isClosed ? (
            <div className="inline-flex items-center gap-2 px-5 py-3 text-xs font-mono border border-[#232730] text-[#6B7280] cursor-not-allowed">
              <ShieldCheck className="w-4 h-4" />
              <span>Applications Closed</span>
            </div>
          ) : (
            <button
              type="button"
              disabled={!evalState.isOpen}
              onClick={onRegisterClick}
              className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Register for First KSK</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
