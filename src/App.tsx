import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthProvider, useAuth } from './context/AuthContext';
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
import { OrganiserInvitePage } from './pages/OrganiserInvitePage';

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

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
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

            {/* SOCIAL//LINK (Participant-Only Authenticated Ecosystem) */}
            <Route path="/social" element={<Navigate to="/social/identity" replace />} />
            <Route path="/social/identity" element={<RequireAuth><MyIdentityPage /></RequireAuth>} />
            <Route path="/social/qr" element={<RequireAuth><QrIdentityPage /></RequireAuth>} />
            <Route path="/social/scan" element={<RequireAuth><ScanLinkPage /></RequireAuth>} />
            <Route path="/social/profile/:token" element={<RequireAuth><SocialProfileViewPage /></RequireAuth>} />
            <Route path="/social/discover" element={<RequireAuth><DiscoverZeroPage /></RequireAuth>} />
            <Route path="/social/connections" element={<RequireAuth><SocialConnectionsPage /></RequireAuth>} />
            <Route path="/social/projects" element={<RequireAuth><ProjectVaultPage /></RequireAuth>} />
            <Route path="/social/contact" element={<RequireAuth><ContactExchangePage /></RequireAuth>} />
            <Route path="/social/editions" element={<RequireAuth><EditionHistoryPage /></RequireAuth>} />

            {/* Organizer / Admin Console */}
            <Route path="/admin" element={<RequireAuth><AdminOverviewPage /></RequireAuth>} />
            <Route path="/admin/programme" element={<RequireAuth><AdminProgrammePage /></RequireAuth>} />
            <Route path="/admin/editions" element={<RequireAuth><AdminEditionsPage /></RequireAuth>} />
            <Route path="/admin/applications" element={<RequireAuth><AdminApplicationsPage /></RequireAuth>} />
            <Route path="/admin/participants" element={<RequireAuth><AdminParticipantsPage /></RequireAuth>} />
            <Route path="/admin/ceremony" element={<RequireAuth><AdminCeremonyPage /></RequireAuth>} />
            <Route path="/admin/authority" element={<RequireAuth><AdminAuthorityPage /></RequireAuth>} />
            <Route path="/admin/audit" element={<RequireAuth><AdminAuditPage /></RequireAuth>} />
            <Route path="/admin/reports" element={<RequireAuth><AdminReportsPage /></RequireAuth>} />
            <Route path="/admin/roles" element={<RequireAuth><AdminRolesPage /></RequireAuth>} />
            <Route path="/admin/invite" element={<RequireAuth><OrganiserInvitePage /></RequireAuth>} />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}
