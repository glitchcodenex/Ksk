import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { StatusNotice, WorkspaceLayout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import {
  fetchMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../lib/bulletinService';
import type { NotificationDoc } from '../types/bulletin';

function formatTimestamp(ts: unknown): string {
  const ms = (ts as { toMillis?: () => number } | undefined)?.toMillis?.();
  if (!ms) return 'Recent';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(ms));
}

export function NotificationsPage() {
  const { firebaseUser } = useAuth();
  const [items, setItems] = useState<NotificationDoc[]>([]);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!firebaseUser) return;
    setLoading(true);
    try {
      const list = await fetchMyNotifications(firebaseUser.uid);
      setItems(list);
    } finally {
      setLoading(false);
    }
  }, [firebaseUser]);

  useEffect(() => {
    load();
  }, [load]);

  const unreadCount = useMemo(() => items.filter((n) => !n.read).length, [items]);
  const visible = useMemo(
    () => (filter === 'unread' ? items.filter((n) => !n.read) : items),
    [items, filter]
  );

  const handleMarkRead = async (n: NotificationDoc) => {
    if (n.read) return;
    await markNotificationRead(n.notificationId);
    setItems((prev) =>
      prev.map((item) =>
        item.notificationId === n.notificationId ? { ...item, read: true } : item
      )
    );
  };

  const handleMarkAll = async () => {
    setBusy(true);
    try {
      await markAllNotificationsRead(items);
      setItems((prev) => prev.map((item) => ({ ...item, read: true })));
    } finally {
      setBusy(false);
    }
  };

  return (
    <WorkspaceLayout
      section="portal"
      title="Notifications"
      subtitle="In-app ceremony, registration, and ZERO//BULLETIN updates. No external unsolicited messages are sent."
    >
      <div className="space-y-6">
        {!firebaseUser?.emailVerified && (
          <StatusNotice tone="gold" title="Verified Email Required">
            Verify your account email to receive participant-only notifications.
          </StatusNotice>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#232730] pb-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-3 py-1.5 text-xs font-mono border cursor-pointer ${
                filter === 'all'
                  ? 'border-[#C6A259] bg-[#1B170F] text-[#DFC07D]'
                  : 'border-[#232730] bg-[#111317] text-[#9CA3AF]'
              }`}
            >
              ALL ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('unread')}
              className={`px-3 py-1.5 text-xs font-mono border cursor-pointer ${
                filter === 'unread'
                  ? 'border-[#C6A259] bg-[#1B170F] text-[#DFC07D]'
                  : 'border-[#232730] bg-[#111317] text-[#9CA3AF]'
              }`}
            >
              UNREAD ({unreadCount})
            </button>
          </div>

          <button
            type="button"
            disabled={busy || unreadCount === 0}
            onClick={handleMarkAll}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#232730] text-[#E6E6E9] hover:border-[#C6A259] disabled:opacity-40 cursor-pointer"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            Mark All Read
          </button>
        </div>

        {loading ? (
          <p className="text-sm text-[#6B7280] py-8">Loading notifications...</p>
        ) : visible.length === 0 ? (
          <div className="border border-[#232730] bg-[#111317] p-8 text-center space-y-2">
            <Bell className="w-5 h-5 text-[#6B7280] mx-auto" />
            <p className="text-sm text-[#E6E6E9]">
              {filter === 'unread' ? 'You are all caught up.' : 'No notifications yet.'}
            </p>
            <Link to="/bulletin" className="text-xs font-mono text-[#C6A259] hover:underline inline-block pt-1">
              Visit ZERO//BULLETIN →
            </Link>
          </div>
        ) : (
          <div className="divide-y divide-[#232730] border border-[#232730] bg-[#111317]">
            {visible.map((n) => (
              <div
                key={n.notificationId}
                className={`p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 ${
                  !n.read ? 'bg-[#14130F]' : ''
                }`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                    <span className={n.priority === 'urgent' ? 'text-[#FCA5A5]' : 'text-[#C6A259]'}>
                      {n.priority.toUpperCase()}
                    </span>
                    <span className="text-[#6B7280]">{formatTimestamp(n.createdAt)}</span>
                    {!n.read && <span className="text-[#DFC07D] font-semibold">NEW</span>}
                  </div>
                  <p className="text-sm font-semibold text-[#E6E6E9]">{n.title}</p>
                  <p className="text-xs text-[#9CA3AF] leading-relaxed">{n.message}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0 text-xs">
                  {n.href && (
                    <Link
                      to={n.href}
                      onClick={() => handleMarkRead(n)}
                      className="px-3 py-1.5 border border-[#C6A259]/70 text-[#DFC07D] hover:bg-[#1B170F]"
                    >
                      Open
                    </Link>
                  )}
                  {!n.read && (
                    <button
                      type="button"
                      onClick={() => handleMarkRead(n)}
                      className="px-3 py-1.5 border border-[#232730] text-[#9CA3AF] hover:text-[#E6E6E9] cursor-pointer"
                    >
                      Mark read
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </WorkspaceLayout>
  );
}
