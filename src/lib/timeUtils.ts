/**
 * Pure time & countdown helpers for SOCIAL//LINK launch & First KSK deadline.
 * All security-critical comparisons MUST use trusted server time.
 */

export const SOCIAL_LINK_LAUNCH_AT_ISO = '2027-01-01T00:00:00+05:30';
export const SOCIAL_LINK_LAUNCH_AT_MS = Date.parse(SOCIAL_LINK_LAUNCH_AT_ISO);
export const DEFAULT_CEREMONY_TIMEZONE = 'Asia/Kolkata';

export interface CountdownParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  totalMs: number;
}

export function splitCountdown(remainingMs: number): CountdownParts {
  const safeMs = Math.max(0, Math.floor(remainingMs));
  const totalSec = Math.floor(safeMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return { days, hours, minutes, seconds, totalMs: safeMs };
}

export function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

export const TIMEZONE_OFFSETS: Record<string, string> = {
  'Asia/Kolkata': '+05:30',
  UTC: '+00:00',
  'Asia/Dubai': '+04:00',
  'Asia/Singapore': '+08:00',
  'Europe/London': '+00:00',
  'America/New_York': '-05:00',
  'America/Los_Angeles': '-08:00',
};

/**
 * Converts a local date ("YYYY-MM-DD") + time ("HH:mm") + timezone into an ISO-8601 string with offset.
 * Returns null if inputs are incomplete or invalid.
 */
export function localDateTimeToIso(
  dateStr: string,
  timeStr: string,
  timezone = DEFAULT_CEREMONY_TIMEZONE
): { iso: string; ms: number } | null {
  const d = dateStr.trim();
  const t = timeStr.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
  if (!/^\d{2}:\d{2}$/.test(t)) return null;
  const offset = TIMEZONE_OFFSETS[timezone] || '+05:30';
  const iso = `${d}T${t}:00${offset}`;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  return { iso, ms };
}

/**
 * Formats an epoch ms instant into a human-readable date/time in the given IANA timezone.
 */
export function formatInstantInTimezone(
  ms: number | null | undefined,
  timezone = DEFAULT_CEREMONY_TIMEZONE
): string {
  if (!ms || Number.isNaN(ms)) return 'To be announced';
  try {
    const formatted = new Intl.DateTimeFormat('en-IN', {
      timeZone: timezone,
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(ms));
    const zoneLabel = timezone === 'Asia/Kolkata' ? 'IST' : timezone;
    return `${formatted} ${zoneLabel}`;
  } catch {
    return new Date(ms).toISOString();
  }
}

/**
 * Extracts local "YYYY-MM-DD" and "HH:mm" strings for populating date/time inputs in the target timezone.
 */
export function epochMsToLocalInputs(
  ms: number | null | undefined,
  timezone = DEFAULT_CEREMONY_TIMEZONE
): { date: string; time: string } {
  if (!ms || Number.isNaN(ms)) return { date: '', time: '23:59' };
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date(ms));
    const get = (type: string) => parts.find((p) => p.type === type)?.value || '';
    const hour = get('hour') === '24' ? '00' : get('hour');
    return {
      date: `${get('year')}-${get('month')}-${get('day')}`,
      time: `${hour}:${get('minute')}`,
    };
  } catch {
    return { date: '', time: '23:59' };
  }
}

export type EffectiveRegistrationState =
  | 'OPEN_WITH_DEADLINE'
  | 'OPEN_NO_DEADLINE'
  | 'CLOSED_BY_ORGANIZER'
  | 'CLOSED_EXPIRED'
  | 'VERIFYING';

export function computeFirstKskState(params: {
  serverTimeVerified: boolean;
  serverNowMs: number | null;
  registrationStatus: 'OPEN' | 'CLOSED';
  deadlineMs: number | null;
}): {
  state: EffectiveRegistrationState;
  isOpen: boolean;
  remainingMs: number;
} {
  if (params.registrationStatus === 'CLOSED') {
    return { state: 'CLOSED_BY_ORGANIZER', isOpen: false, remainingMs: 0 };
  }
  if (!params.serverTimeVerified || params.serverNowMs === null) {
    return { state: 'VERIFYING', isOpen: false, remainingMs: 0 };
  }
  if (params.deadlineMs === null) {
    return { state: 'OPEN_NO_DEADLINE', isOpen: true, remainingMs: 0 };
  }
  const remainingMs = Math.max(0, params.deadlineMs - params.serverNowMs);
  if (remainingMs <= 0) {
    return { state: 'CLOSED_EXPIRED', isOpen: false, remainingMs: 0 };
  }
  return { state: 'OPEN_WITH_DEADLINE', isOpen: true, remainingMs };
}
