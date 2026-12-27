import React, { useEffect, useMemo, useState } from 'react';
import { Archive, Lock } from 'lucide-react';
import { StatusNotice, WorkspaceLayout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { fetchAllAnnouncementsAdmin } from '../lib/bulletinService';
import { fetchFirstKskConfig } from '../lib/ceremonyConfigService';
import { fetchAllParticipants, fetchEditions } from '../lib/firestoreService';
import { DEFAULT_EDITIONS_TEMPLATE, type EditionDoc, type ParticipantDoc } from '../types/domain';
import type { AnnouncementDoc } from '../types/bulletin';

export function AdminEditionArchivePage() {
  const { authReady, firebaseUser, isStaff } = useAuth();
  const [editions, setEditions] = useState<EditionDoc[]>([]);
  const [participants, setParticipants] = useState<ParticipantDoc[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementDoc[]>([]);
  const [firstKskRegStatus, setFirstKskRegStatus] = useState<'OPEN' | 'CLOSED' | null>(null);
  const [selectedEditionId, setSelectedEditionId] = useState<string>('EDITION-001');
  const [yearFilter, setYearFilter] = useState<'ALL' | 1 | 2 | 3 | 4>('ALL');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isStaff) return;
    let active = true;
    setLoading(true);
    Promise.all([
      fetchEditions(true).catch(() => []),
      fetchAllParticipants(true).catch(() => []),
      fetchAllAnnouncementsAdmin().catch(() => []),
      fetchFirstKskConfig().catch(() => null),
    ])
      .then(([eds, parts, anns, ksk]) => {
        if (!active) return;
        setEditions(eds);
        setParticipants(parts);
        setAnnouncements(anns);
        setFirstKskRegStatus(ksk?.registrationStatus || null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isStaff]);

  // Always represent all 16 editions (merge persisted records over template defaults without inventing dates)
  const mergedEditions = useMemo(() => {
    const byId = new Map(editions.map((e) => [e.editionId, e]));
    return DEFAULT_EDITIONS_TEMPLATE.map((tpl, idx) => {
      const existing = byId.get(tpl.editionId);
      const doc = existing || tpl;
      return {
        ...doc,
        editionNumber: idx + 1,
        hasPersistedDoc: Boolean(existing),
      };
    });
  }, [editions]);

  const filtered = useMemo(
    () =>
      yearFilter === 'ALL'
        ? mergedEditions
        : mergedEditions.filter((e) => e.programmeYear === yearFilter),
    [mergedEditions, yearFilter]
  );

  const selected = mergedEditions.find((e) => e.editionId === selectedEditionId) || mergedEditions[0];
  const linkedParticipants = useMemo(
    () => participants.filter((p) => (p.editionIds || []).includes(selected.editionId)),
    [participants, selected]
  );
  const linkedAnnouncements = useMemo(
    () =>
      announcements.filter(
        (a) =>
          a.targetEditionId === selected.editionId ||
          (selected.editionId === 'EDITION-001' && a.audience === 'first_ksk')
      ),
    [announcements, selected]
  );

  if (!authReady) {
    return (
      <WorkspaceLayout section="admin" title="EDITION ARCHIVE">
        <p className="text-sm text-[#6B7280]">Checking permissions...</p>
      </WorkspaceLayout>
    );
  }

  if (!firebaseUser || !isStaff) {
    return (
      <WorkspaceLayout section="admin" title="Restricted Archive">
        <StatusNotice tone="danger" title="Staff Role Required">
          Only authorised organisers and staff can access the historical Edition Archive.
        </StatusNotice>
      </WorkspaceLayout>
    );
  }

  return (
    <WorkspaceLayout
      section="admin"
      title="EDITION ARCHIVE"
      subtitle="Ceremony Management · Read-only historical view across all 16 quarterly editions (4 years × 4 editions). Unconfirmed dates remain explicitly unmarked."
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#232730] pb-4">
          <div className="flex flex-wrap items-center gap-2">
            {(['ALL', 1, 2, 3, 4] as const).map((y) => (
              <button
                key={String(y)}
                type="button"
                onClick={() => setYearFilter(y)}
                className={`px-3 py-1.5 text-xs font-mono border cursor-pointer ${
                  yearFilter === y
                    ? 'border-[#C6A259] bg-[#1B170F] text-[#DFC07D]'
                    : 'border-[#232730] bg-[#111317] text-[#9CA3AF]'
                }`}
              >
                {y === 'ALL' ? 'ALL 16 EDITIONS' : `YEAR ${y}`}
              </button>
            ))}
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#9CA3AF]">
            <Lock className="w-3.5 h-3.5 text-[#C6A259]" />
            READ-ONLY ARCHIVE VIEW
          </span>
        </div>

        {loading ? (
          <p className="text-sm text-[#6B7280] py-8">Loading 16-edition archive...</p>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 border border-[#232730] bg-[#111317] divide-y divide-[#232730] max-h-[640px] overflow-y-auto">
              {filtered.map((ed) => {
                const count = participants.filter((p) => (p.editionIds || []).includes(ed.editionId)).length;
                const isArchived = ed.status === 'archived' || ed.status === 'completed';
                const regLabel =
                  ed.editionId === 'EDITION-001' && firstKskRegStatus
                    ? firstKskRegStatus
                    : ed.status.replace('-', ' ').toUpperCase();
                return (
                  <button
                    key={ed.editionId}
                    type="button"
                    onClick={() => setSelectedEditionId(ed.editionId)}
                    className={`w-full text-left p-4 transition-colors cursor-pointer ${
                      selected.editionId === ed.editionId ? 'bg-[#1B1E26]' : 'hover:bg-[#16191F]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-mono">
                      <span className="text-[#DFC07D]">
                        #{String(ed.editionNumber).padStart(2, '0')} · {ed.editionId}
                      </span>
                      <span className="text-[#6B7280]">Y{ed.programmeYear} Q{ed.quarter}</span>
                    </div>
                    <p className="text-sm font-medium text-[#E6E6E9] mt-1">{ed.title}</p>
                    <div className="flex flex-wrap items-center justify-between gap-2 mt-1 text-[11px] text-[#9CA3AF]">
                      <span className="inline-flex items-center gap-1">
                        {isArchived && <Archive className="w-3 h-3 text-[#C6A259]" />}
                        {regLabel}
                      </span>
                      <span className="tabular-nums">{count} participant{count === 1 ? '' : 's'}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-7 border border-[#232730] bg-[#111317] divide-y divide-[#232730]">
              <div className="p-6 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                  <span className="text-[#C6A259]">
                    EDITION {String(selected.editionNumber).padStart(2, '0')} / 16 · YEAR {selected.programmeYear}
                  </span>
                  <span className="text-[#9CA3AF] uppercase">
                    {selected.status === 'archived' ? 'ARCHIVED' : selected.status.replace('-', ' ')}
                  </span>
                </div>
                <h2 className="text-xl font-semibold text-[#E6E6E9]">{selected.title}</h2>
                <p className="text-xs text-[#9CA3AF] leading-relaxed">{selected.summary || 'No summary recorded yet.'}</p>
              </div>

              <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <p className="font-mono text-[#6B7280] uppercase mb-1">Ceremony Date</p>
                  <p className="text-[#E6E6E9]">
                    {selected.ceremonyDate && selected.ceremonyDate.trim()
                      ? selected.ceremonyDate
                      : 'Unconfirmed / To be scheduled'}
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[#6B7280] uppercase mb-1">Registration Status</p>
                  <p className="text-[#E6E6E9]">
                    {selected.editionId === 'EDITION-001' && firstKskRegStatus
                      ? firstKskRegStatus
                      : selected.status.replace('-', ' ').toUpperCase()}
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[#6B7280] uppercase mb-1">Archive State</p>
                  <p className="text-[#E6E6E9]">
                    {selected.status === 'archived' ? 'Archived (Preserved)' : 'Active / Planned'}
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[#6B7280] uppercase mb-1">Record Source</p>
                  <p className="text-[#E6E6E9]">
                    {selected.hasPersistedDoc ? 'Stored in Firestore (editions)' : 'Planned template (not yet initialized)'}
                  </p>
                </div>
              </div>

              <div className="p-6 space-y-3">
                <p className="text-xs font-mono text-[#6B7280] uppercase">
                  Participant History ({linkedParticipants.length})
                </p>
                {linkedParticipants.length === 0 ? (
                  <p className="text-xs text-[#6B7280]">No participant records linked to {selected.editionId}.</p>
                ) : (
                  <div className="max-h-48 overflow-y-auto divide-y divide-[#232730] border border-[#232730] bg-[#0B0C0E] text-xs">
                    {linkedParticipants.map((p) => (
                      <div key={p.participantId} className="px-3 py-2 flex items-center justify-between gap-2">
                        <span className="text-[#E6E6E9] truncate">{p.displayName}</span>
                        <span className="font-mono text-[#C6A259] shrink-0">
                          {p.participantId} · {p.eligibilityStatus}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-6 space-y-3">
                <p className="text-xs font-mono text-[#6B7280] uppercase">
                  Linked Announcements ({linkedAnnouncements.length})
                </p>
                {linkedAnnouncements.length === 0 ? (
                  <p className="text-xs text-[#6B7280]">No ZERO//BULLETIN announcements reference {selected.editionId}.</p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {linkedAnnouncements.map((a) => (
                      <div key={a.announcementId} className="border border-[#232730] bg-[#0B0C0E] p-3 flex items-center justify-between gap-2">
                        <span className="text-[#E6E6E9] truncate">{a.title}</span>
                        <span className="font-mono text-[#6B7280] shrink-0 uppercase">{a.status}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </WorkspaceLayout>
  );
}
