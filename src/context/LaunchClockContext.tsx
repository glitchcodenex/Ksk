import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { SOCIAL_LINK_LAUNCH_AT_ISO, SOCIAL_LINK_LAUNCH_AT_MS } from '../lib/timeUtils';

export type LaunchClockStatus = 'verifying' | 'sealed' | 'live' | 'error';

interface ServerLaunchPayload {
  serverNowMs: number;
  serverNowIso: string;
  socialLinkLaunchAtIso: string;
  socialLinkLaunchAtMs: number;
  timezone: string;
  socialLinkLive: boolean;
  remainingMs: number;
}

interface LaunchClockContextValue {
  status: LaunchClockStatus;
  /** True ONLY when server-verified time >= 2027-01-01T00:00:00+05:30. Fail-closed on error. */
  socialLinkLive: boolean;
  /** Trusted server time anchored to performance.now() (immune to OS/browser clock edits). */
  serverNowMs: number | null;
  launchAtMs: number;
  launchAtIso: string;
  timezone: string;
  remainingMs: number;
  lastError: string | null;
  refreshServerTime: () => Promise<void>;
}

const LaunchClockContext = createContext<LaunchClockContextValue | null>(null);

export function LaunchClockProvider({ children }: { children: React.ReactNode }) {
  // Anchor server time to monotonic performance.now() so changing OS/browser clock CANNOT alter remainingMs.
  const anchorRef = useRef<{ serverMs: number; perfMs: number } | null>(null);
  const recheckTriggeredRef = useRef(false);

  const [status, setStatus] = useState<LaunchClockStatus>('verifying');
  const [serverVerifiedLive, setServerVerifiedLive] = useState(false);
  const [displayNowMs, setDisplayNowMs] = useState<number | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);

  const syncWithServer = useCallback(async () => {
    try {
      const resp = await fetch('/api/time/launch-status', {
        method: 'GET',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      if (!resp.ok) {
        throw new Error(`Time verification failed (${resp.status}).`);
      }
      const data = (await resp.json()) as ServerLaunchPayload;
      if (typeof data.serverNowMs !== 'number' || !Number.isFinite(data.serverNowMs)) {
        throw new Error('Invalid server time payload.');
      }
      const nowPerf = performance.now();
      anchorRef.current = { serverMs: data.serverNowMs, perfMs: nowPerf };
      setDisplayNowMs(data.serverNowMs);
      setLastError(null);

      // Strictly respect immutable launch instant
      const isLive = Boolean(data.socialLinkLive) && data.serverNowMs >= SOCIAL_LINK_LAUNCH_AT_MS;
      setServerVerifiedLive(isLive);
      setStatus(isLive ? 'live' : 'sealed');
      if (!isLive) {
        recheckTriggeredRef.current = false;
      }
    } catch (err) {
      // FAIL CLOSED: never unlock SOCIAL//LINK if server time cannot be verified
      anchorRef.current = null;
      setServerVerifiedLive(false);
      setDisplayNowMs(null);
      setStatus('error');
      setLastError(
        err instanceof Error ? err.message : 'Unable to verify trusted server time.'
      );
    }
  }, []);

  // Initial sync + periodic re-sync + visibility/focus re-sync
  useEffect(() => {
    syncWithServer();
    const resyncInterval = window.setInterval(syncWithServer, 60_000);
    const onFocus = () => {
      syncWithServer();
    };
    const onVis = () => {
      if (document.visibilityState === 'visible') syncWithServer();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(resyncInterval);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [syncWithServer]);

  // Smooth 1s display tick anchored ONLY to monotonic performance.now()
  useEffect(() => {
    const tick = window.setInterval(() => {
      const anchor = anchorRef.current;
      if (!anchor) return;
      const estimatedServerMs = anchor.serverMs + Math.max(0, performance.now() - anchor.perfMs);
      setDisplayNowMs(estimatedServerMs);

      // When countdown reaches zero locally, immediately re-verify with the server to unlock automatically
      if (
        !serverVerifiedLive &&
        estimatedServerMs >= SOCIAL_LINK_LAUNCH_AT_MS &&
        !recheckTriggeredRef.current
      ) {
        recheckTriggeredRef.current = true;
        syncWithServer();
      }
    }, 1000);
    return () => window.clearInterval(tick);
  }, [serverVerifiedLive, syncWithServer]);

  const remainingMs =
    displayNowMs !== null ? Math.max(0, SOCIAL_LINK_LAUNCH_AT_MS - displayNowMs) : 0;

  return (
    <LaunchClockContext.Provider
      value={{
        status,
        socialLinkLive: serverVerifiedLive,
        serverNowMs: displayNowMs,
        launchAtMs: SOCIAL_LINK_LAUNCH_AT_MS,
        launchAtIso: SOCIAL_LINK_LAUNCH_AT_ISO,
        timezone: 'Asia/Kolkata',
        remainingMs,
        lastError,
        refreshServerTime: syncWithServer,
      }}
    >
      {children}
    </LaunchClockContext.Provider>
  );
}

export function useLaunchClock(): LaunchClockContextValue {
  const ctx = useContext(LaunchClockContext);
  if (!ctx) {
    throw new Error('useLaunchClock must be used inside LaunchClockProvider.');
  }
  return ctx;
}
