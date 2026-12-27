import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { StatusNotice, WorkspaceLayout } from '../components/Layout';
import { FirstKskDeadlineCard } from '../components/CountdownWidgets';
import { useAuth } from '../context/AuthContext';
import { useLaunchClock } from '../context/LaunchClockContext';
import {
  getDeadlineMs,
  saveFirstKskConfig,
  subscribeFirstKskConfig,
  type CeremonyConfigDoc,
} from '../lib/ceremonyConfigService';
import { logAuditEvent } from '../lib/firestoreService';
import {
  DEFAULT_CEREMONY_TIMEZONE,
  epochMsToLocalInputs,
  formatInstantInTimezone,
  localDateTimeToIso,
  TIMEZONE_OFFSETS,
} from '../lib/timeUtils';

export function AdminDeadlinePage() {
  const { authReady, firebaseUser, participant, isOrganizer } = useAuth();
  const { serverNowMs } = useLaunchClock();

  const [config, setConfig] = useState<CeremonyConfigDoc | null>(null);
  const [deadlineDate, setDeadlineDate] = useState('');
  const [deadlineTime, setDeadlineTime] = useState('23:59');
  const [timezone, setTimezone] = useState(DEFAULT_CEREMONY_TIMEZONE);
  const [regStatus, setRegStatus] = useState<'OPEN' | 'CLOSED'>('OPEN');
  const [announcement, setAnnouncement] = useState('');
  const [hydrated, setHydrated] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger' | 'gold'; text: string } | null>(null);

  useEffect(() => {
    const unsub = subscribeFirstKskConfig((cfg) => {
      setConfig(cfg);
      if (cfg && !hydrated) {
        const tz = cfg.timezone || DEFAULT_CEREMONY_TIMEZONE;
        const ms = getDeadlineMs(cfg);
        const inputs = epochMsToLocalInputs(ms, tz);
        setDeadlineDate(inputs.date);
        setDeadlineTime(inputs.time);
        setTimezone(tz);
        setRegStatus(cfg.registrationStatus || 'OPEN');
        setAnnouncement(cfg.announcement || '');
        setHydrated(true);
      } else if (!cfg && !hydrated) {
        setHydrated(true);
      }
    });
    return () => unsub();
  }, [hydrated]);

  if (!authReady) {
    return (
      <WorkspaceLayout section="admin" title="Registration Deadline">
        <p className="text-sm text-[#6B7280]">Checking organiser permissions...</p>
      </WorkspaceLayout>
    );
  }

  if (!firebaseUser || !isOrganizer) {
    return (
      <WorkspaceLayout section="admin" title="Restricted Configuration">
        <StatusNotice tone="danger" title="Authorised Organiser Role Required">
          Only authorised organisers and super-admins can configure the First KSK registration deadline.
          Permissions are enforced via Firestore Security Rules.
        </StatusNotice>
      </WorkspaceLayout>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);

    let deadlineIso = '';
    let deadlineMs: number | null = null;
    if (deadlineDate.trim()) {
      const converted = localDateTimeToIso(deadlineDate, deadlineTime || '23:59', timezone);
      if (!converted) {
        setNotice({ tone: 'danger', text: 'Enter a valid deadline date and 24-hour time.' });
        return;
      }
      deadlineIso = converted.iso;
      deadlineMs = converted.ms;
    }

    // Prevent reopening when the configured deadline has already passed (server time check)
    if (regStatus === 'OPEN' && deadlineMs !== null && serverNowMs !== null && deadlineMs <= serverNowMs) {
      setNotice({
        tone: 'danger',
        text: 'Cannot set registration to OPEN because the configured deadline has already passed. Set a new future deadline first, or keep status CLOSED.',
      });
      return;
    }

    setSaving(true);
    try {
      const saved = await saveFirstKskConfig({
        deadlineIso,
        deadlineMs,
        timezone,
        registrationStatus: regStatus,
        announcement,
        updatedByUid: firebaseUser.uid,
      });
      const prevStatus = config?.registrationStatus;
      setConfig(saved);
      const actionType =
        prevStatus && prevStatus !== regStatus
          ? regStatus === 'OPEN'
            ? 'registration.opened'
            : 'registration.closed'
          : 'registration.deadline_updated';
      await logAuditEvent({
        editionId: 'EDITION-001',
        actorLabel: participant?.displayName || firebaseUser.email || 'Organiser',
        actionType,
        objectType: 'ceremony',
        objectId: 'first-ksk',
        result: 'success',
        summary: `First KSK registration set to ${regStatus}${
          deadlineMs ? ` (deadline: ${formatInstantInTimezone(deadlineMs, timezone)})` : ' (deadline TBD)'
        }.`,
        isPublic: false,
      });
      setNotice({
        tone: 'success',
        text: `Saved First KSK registration settings (${regStatus}${
          deadlineMs ? ` · closes ${formatInstantInTimezone(deadlineMs, timezone)}` : ' · no deadline set'
        }). Changes are live on the Join page immediately.`,
      });
    } catch (err) {
      setNotice({
        tone: 'danger',
        text: err instanceof Error ? err.message : 'Unable to save registration deadline configuration.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <WorkspaceLayout
      section="admin"
      title="Registration Deadline — First KSK"
      subtitle="Ceremony Management · Configure the official deadline, timezone, and OPEN/CLOSED status for EDITION-001. Enforced via trusted server time and Firestore rules."
    >
      <div className="space-y-8">
        {notice && <StatusNotice tone={notice.tone}>{notice.text}</StatusNotice>}

        <form onSubmit={handleSave} className="border border-[#232730] bg-[#111317] p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#232730] pb-3">
            <h2 className="text-base font-semibold text-[#E6E6E9]">
              First Key Signing Ceremony Configuration (`ceremonies/first-ksk`)
            </h2>
            <Link to="/join" className="text-xs font-mono text-[#C6A259] hover:underline">
              View Join Page →
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-[#E6E6E9]">Deadline Date</span>
              <input
                type="date"
                value={deadlineDate}
                onChange={(e) => setDeadlineDate(e.target.value)}
                className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
              />
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-[#E6E6E9]">Deadline Time (24h)</span>
              <input
                type="time"
                value={deadlineTime}
                onChange={(e) => setDeadlineTime(e.target.value)}
                className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
              />
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-[#E6E6E9]">Timezone</span>
              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
              >
                {Object.keys(TIMEZONE_OFFSETS).map((tz) => (
                  <option key={tz} value={tz}>
                    {tz} ({TIMEZONE_OFFSETS[tz]})
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-[#E6E6E9]">Registration Status</span>
              <select
                value={regStatus}
                onChange={(e) => setRegStatus(e.target.value as 'OPEN' | 'CLOSED')}
                className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
              >
                <option value="OPEN">OPEN</option>
                <option value="CLOSED">CLOSED</option>
              </select>
            </label>
          </div>

          <label className="space-y-1.5 block">
            <span className="text-xs font-medium text-[#E6E6E9]">Optional Announcement Message</span>
            <textarea
              rows={2}
              maxLength={400}
              value={announcement}
              onChange={(e) => setAnnouncement(e.target.value)}
              placeholder="e.g. Cohort seats are filling quickly — complete your application before the deadline."
              className="w-full px-3 py-2.5 text-sm bg-[#0B0C0E] border border-[#232730] text-[#E6E6E9]"
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
            <button
              type="button"
              onClick={() => {
                setDeadlineDate('');
                setDeadlineTime('23:59');
              }}
              className="text-xs text-[#9CA3AF] hover:text-[#E6E6E9] cursor-pointer"
            >
              Clear deadline date (keep TBD)
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 text-xs font-semibold bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Registration Settings'}
            </button>
          </div>
        </form>

        <div className="space-y-3">
          <p className="text-xs font-mono text-[#6B7280] uppercase">Live Join Page Preview</p>
          <FirstKskDeadlineCard
            config={config}
            editionTitle="Edition 001"
            editionTarget={10}
            onRegisterClick={() => {}}
          />
        </div>
      </div>
    </WorkspaceLayout>
  );
}
