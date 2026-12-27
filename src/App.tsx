import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LaunchClockProvider, useLaunchClock } from './context/LaunchClockContext';
import {
  AboutPage,
  ArchivePage,
  EditionsPage,
  HomePage,
  JoinPage,
  OriginPage,
  PrivacyPage,
  ProgrammePage,
  TermsPage,
} from './pages/PublicPages';
import { VerifyPage } from './pages/VerifyPage';
import { LoginPage } from './pages/LoginPage';
import {
  CertificatesPage,
  DashboardPage,
  ExchangePage,
  HistoryPage,
  IdentityPage,
  KeysPage,
  NetworkPage,
  SettingsPage,
  VerificationPage,
} from './pages/ParticipantPortal';
import {
  AdminApplicationsPage,
  AdminAuditPage,
  AdminAuthorityPage,
  AdminCeremonyPage,
  AdminEditionsPage,
  AdminOverviewPage,
  AdminParticipantsPage,
  AdminProgrammePage,
  AdminReportsPage,
  AdminRolesPage,
} from './pages/AdminConsole';
import {
  MyIdentityPage,
  QrIdentityPage,
  ScanLinkPage,
  SocialProfileViewPage,
} from './pages/SocialIdentityPages';
import {
  ContactExchangePage,
  DiscoverZeroPage,
  EditionHistoryPage,
  ProjectVaultPage,
  SocialConnectionsPage,
} from './pages/SocialNetworkPages';
import React, { useEffect, useState } from 'react';
import { apiGet } from './lib/api';
import { OrganiserInvitePage } from './pages/OrganiserInvitePage';
import { SocialLaunchPage } from './pages/SocialLaunchPage';
import { AdminDeadlinePage } from './pages/AdminDeadlinePage';
import { BulletinDetailPage, BulletinFeedPage } from './pages/BulletinPages';
import { NotificationsPage } from './pages/NotificationsPage';
import { AdminBulletinPage } from './pages/AdminBulletinPage';
import { AdminEditionArchivePage } from './pages/AdminEditionArchivePage';
import { StatusNotice, WorkspaceLayout } from './components/Layout';

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { authReady, firebaseUser } = useAuth();
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#0B0C0E] text-[#9CA3AF] flex items-center justify-center text-sm">
        Loading IDENTITY//ZERO...
      </div>
    );
  }
  if (!firebaseUser) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

function SocialAccessGate({ children }: { children: React.ReactNode }) {
  const { authReady, firebaseUser } = useAuth();
  const [checkState, setCheckState] = useState<'checking' | 'allowed' | 'denied'>('checking');
  const [denyReason, setDenyReason] = useState<string>('');

  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    if (!firebaseUser.emailVerified) {
      setCheckState('denied');
      setDenyReason('Only verified email accounts can access SOCIAL//LINK.');
      return;
    }
    let active = true;
    setCheckState('checking');
    apiGet<{ authorized: boolean; reason?: string }>('/api/social/access-status', true)
      .then((res) => {
        if (!active) return;
        if (res.authorized) {
          setCheckState('allowed');
        } else {
          setCheckState('denied');
          setDenyReason(res.reason || 'SOCIAL//LINK access is currently restricted.');
        }
      })
      .catch(() => {
        if (!active) return;
        setCheckState('denied');
        setDenyReason('Unable to confirm backend authorization. Access remains locked until verified.');
      });
    return () => {
      active = false;
    };
  }, [authReady, firebaseUser]);

  if (!authReady || checkState === 'checking') {
    return (
      <div className="min-h-screen bg-[#0B0C0E] text-[#9CA3AF] flex items-center justify-center text-sm">
        Verifying SOCIAL//LINK authorization...
      </div>
    );
  }
  if (checkState === 'denied') {
    return (
      <WorkspaceLayout section="portal" title="SOCIAL//LINK Restricted">
        <StatusNotice tone="gold" title="Verified Participant Access Required">
          {denyReason}
        </StatusNotice>
      </WorkspaceLayout>
    );
  }
  return <>{children}</>;
}

function RequireSocialLaunch({ children }: { children: React.ReactNode }) {
  const { socialLinkLive } = useLaunchClock();
  // STRICT TIME-LOCK: fail-closed until trusted server time >= 2027-01-01T00:00:00+05:30
  if (!socialLinkLive) {
    return <SocialLaunchPage />;
  }
  return (
    <RequireAuth>
      <SocialAccessGate>{children}</SocialAccessGate>
    </RequireAuth>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <LaunchClockProvider>
          <BrowserRouter>
            <Routes>
              {/* Public routes */}
              <Route path="/" element={<HomePage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/origin" element={<OriginPage />} />
              <Route path="/programme" element={<ProgrammePage />} />
              <Route path="/editions" element={<EditionsPage />} />
              <Route path="/join" element={<JoinPage />} />
              <Route path="/verify" element={<VerifyPage />} />
              <Route path="/archive" element={<ArchivePage />} />
              <Route path="/privacy" element={<PrivacyPage />} />
              <Route path="/terms" element={<TermsPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/social-launch" element={<SocialLaunchPage />} />

              {/* Participant Portal */}
              <Route path="/dashboard" element={<RequireAuth><DashboardPage /></RequireAuth>} />
              <Route path="/identity" element={<RequireAuth><IdentityPage /></RequireAuth>} />
              <Route path="/keys" element={<RequireAuth><KeysPage /></RequireAuth>} />
              <Route path="/verification" element={<RequireAuth><VerificationPage /></RequireAuth>} />
              <Route path="/certificates" element={<RequireAuth><CertificatesPage /></RequireAuth>} />
              <Route path="/exchange" element={<RequireAuth><ExchangePage /></RequireAuth>} />
              <Route path="/network" element={<RequireAuth><NetworkPage /></RequireAuth>} />
              <Route path="/history" element={<RequireAuth><HistoryPage /></RequireAuth>} />
              <Route path="/settings" element={<RequireAuth><SettingsPage /></RequireAuth>} />
              <Route path="/bulletin" element={<RequireAuth><BulletinFeedPage /></RequireAuth>} />
              <Route path="/bulletin/:announcementId" element={<RequireAuth><BulletinDetailPage /></RequireAuth>} />
              <Route path="/notifications" element={<RequireAuth><NotificationsPage /></RequireAuth>} />

              {/* SOCIAL//LINK (Server-Time Locked Until 01 Jan 2027 00:00 IST) */}
              <Route path="/social" element={<RequireSocialLaunch><Navigate to="/social/identity" replace /></RequireSocialLaunch>} />
              <Route path="/social/identity" element={<RequireSocialLaunch><MyIdentityPage /></RequireSocialLaunch>} />
              <Route path="/social/qr" element={<RequireSocialLaunch><QrIdentityPage /></RequireSocialLaunch>} />
              <Route path="/social/scan" element={<RequireSocialLaunch><ScanLinkPage /></RequireSocialLaunch>} />
              <Route path="/social/profile/:token" element={<RequireSocialLaunch><SocialProfileViewPage /></RequireSocialLaunch>} />
              <Route path="/social/discover" element={<RequireSocialLaunch><DiscoverZeroPage /></RequireSocialLaunch>} />
              <Route path="/social/connections" element={<RequireSocialLaunch><SocialConnectionsPage /></RequireSocialLaunch>} />
              <Route path="/social/projects" element={<RequireSocialLaunch><ProjectVaultPage /></RequireSocialLaunch>} />
              <Route path="/social/contact" element={<RequireSocialLaunch><ContactExchangePage /></RequireSocialLaunch>} />
              <Route path="/social/editions" element={<RequireSocialLaunch><EditionHistoryPage /></RequireSocialLaunch>} />

              {/* Organizer / Admin Console */}
              <Route path="/admin" element={<RequireAuth><AdminOverviewPage /></RequireAuth>} />
              <Route path="/admin/programme" element={<RequireAuth><AdminProgrammePage /></RequireAuth>} />
              <Route path="/admin/editions" element={<RequireAuth><AdminEditionsPage /></RequireAuth>} />
              <Route path="/admin/deadline" element={<RequireAuth><AdminDeadlinePage /></RequireAuth>} />
              <Route path="/admin/applications" element={<RequireAuth><AdminApplicationsPage /></RequireAuth>} />
              <Route path="/admin/participants" element={<RequireAuth><AdminParticipantsPage /></RequireAuth>} />
              <Route path="/admin/ceremony" element={<RequireAuth><AdminCeremonyPage /></RequireAuth>} />
              <Route path="/admin/authority" element={<RequireAuth><AdminAuthorityPage /></RequireAuth>} />
              <Route path="/admin/audit" element={<RequireAuth><AdminAuditPage /></RequireAuth>} />
              <Route path="/admin/reports" element={<RequireAuth><AdminReportsPage /></RequireAuth>} />
              <Route path="/admin/roles" element={<RequireAuth><AdminRolesPage /></RequireAuth>} />
              <Route path="/admin/invite" element={<RequireAuth><OrganiserInvitePage /></RequireAuth>} />
              <Route path="/admin/bulletin" element={<RequireAuth><AdminBulletinPage /></RequireAuth>} />
              <Route path="/admin/edition-archive" element={<RequireAuth><AdminEditionArchivePage /></RequireAuth>} />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </LaunchClockProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
