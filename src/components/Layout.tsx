import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Lock, Menu, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLaunchClock } from '../context/LaunchClockContext';
import {
  fetchMyAnnouncementReadIds,
  fetchMyNotifications,
  fetchPublishedAnnouncements,
} from '../lib/bulletinService';
import { countUnreadImportant } from '../lib/bulletinUtils';
import { INDEPENDENT_DISCLAIMER } from '../types/domain';

export function PublicLayout({ children }: { children: React.ReactNode }) {
  const { firebaseUser, isStaff, offline } = useAuth();
  const { socialLinkLive } = useLaunchClock();
  const [menuOpen, setMenuOpen] = useState(false);

  const navLinks: Array<{ to: string; label: string; locked?: boolean }> = [
    { to: '/programme', label: 'Programme' },
    { to: '/editions', label: 'Editions' },
    { to: '/origin', label: 'Origin' },
    { to: '/verify', label: 'Verify' },
    { to: '/archive', label: 'Archive' },
    { to: socialLinkLive ? '/social/identity' : '/social-launch', label: 'SOCIAL//LINK', locked: !socialLinkLive },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#0B0C0E] text-[#E6E6E9]">
      {/* Strict 3-zone single-row header */}
      <header className="sticky top-0 z-40 h-16 border-b border-[#232730] bg-[#0B0C0E]/95 backdrop-blur-sm">
        <div className="max-w-6xl mx-auto h-full px-6 flex items-center justify-between gap-8">
          <Link
            to="/"
            className="text-base font-semibold tracking-[0.14em] text-[#E6E6E9] hover:text-[#DFC07D] transition-colors whitespace-nowrap shrink-0"
          >
            IDENTITY<span className="text-[#C6A259]">//</span>ZERO
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm text-[#9CA3AF]">
            {navLinks.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) =>
                  `inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 py-1 border-b transition-colors ${
                    isActive
                      ? 'text-[#E6E6E9] border-[#C6A259]'
                      : 'border-transparent hover:text-[#E6E6E9]'
                  }`
                }
              >
                <span>{link.label}</span>
                {link.locked && <Lock className="w-3 h-3 text-[#C6A259]" aria-label="Locked until launch" />}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              to={!firebaseUser ? '/login' : isStaff ? '/admin' : '/dashboard'}
              className="px-4 py-2 text-xs font-semibold tracking-wide bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] transition-colors whitespace-nowrap shrink-0"
            >
              {!firebaseUser ? 'Sign In' : isStaff ? 'Admin' : 'Portal'}
            </Link>
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="md:hidden p-2 text-[#9CA3AF] hover:text-[#E6E6E9] cursor-pointer"
            >
              {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <nav className="md:hidden border-b border-[#232730] bg-[#111317] px-6 py-4 flex flex-col gap-3">
            {navLinks.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                onClick={() => setMenuOpen(false)}
                className={({ isActive }) =>
                  `flex items-center justify-between py-2 text-sm border-b border-[#232730]/60 last:border-b-0 ${
                    isActive ? 'text-[#C6A259] font-medium' : 'text-[#E6E6E9]'
                  }`
                }
              >
                <span>{link.label}</span>
                {link.locked && <Lock className="w-3.5 h-3.5 text-[#C6A259]" aria-label="Locked until launch" />}
              </NavLink>
            ))}
            <NavLink
              to="/about"
              onClick={() => setMenuOpen(false)}
              className="py-2 text-sm text-[#9CA3AF]"
            >
              About &amp; Charter
            </NavLink>
            {firebaseUser && isStaff && (
              <NavLink
                to="/admin"
                onClick={() => setMenuOpen(false)}
                className="py-2 text-sm text-[#DFC07D] font-medium"
              >
                Admin Console
              </NavLink>
            )}
            {firebaseUser && (
              <NavLink
                to="/dashboard"
                onClick={() => setMenuOpen(false)}
                className="py-2 text-sm text-[#E6E6E9]"
              >
                Participant Portal
              </NavLink>
            )}
            <NavLink
              to="/login"
              onClick={() => setMenuOpen(false)}
              className="py-2 text-sm text-[#9CA3AF]"
            >
              {firebaseUser ? 'Account' : 'Sign In'}
            </NavLink>
          </nav>
        )}
      </header>

      {offline && (
        <div className="bg-[#231B0E] border-b border-[#8E7138]/50 px-6 py-2.5 text-center text-xs text-[#DFC07D]">
          Network connection interrupted. Live registry reads may be unavailable until connectivity returns.
        </div>
      )}

      <main className="flex-1">{children}</main>

      <footer className="border-t border-[#232730] bg-[#0B0C0E]">
        <div className="max-w-6xl mx-auto px-6 py-12 grid grid-cols-1 md:grid-cols-12 gap-8">
          <div className="md:col-span-6 space-y-3">
            <p className="text-sm font-semibold tracking-[0.14em] text-[#E6E6E9]">
              IDENTITY<span className="text-[#C6A259]">//</span>ZERO
            </p>
            <p className="text-xs text-[#9CA3AF] leading-relaxed max-w-xl">
              {INDEPENDENT_DISCLAIMER}
            </p>
          </div>
          <div className="md:col-span-3 space-y-2 text-xs text-[#9CA3AF]">
            <p className="text-[#E6E6E9] font-medium mb-3">Programme</p>
            <Link to="/about" className="block hover:text-[#E6E6E9]">Why IDENTITY//ZERO</Link>
            <Link to="/origin" className="block hover:text-[#E6E6E9]">Origin &amp; Inspiration</Link>
            <Link to="/programme" className="block hover:text-[#E6E6E9]">Four-Year Schedule</Link>
            <Link to="/verify" className="block hover:text-[#E6E6E9]">Verify Certificate</Link>
          </div>
          <div className="md:col-span-3 space-y-2 text-xs text-[#9CA3AF]">
            <p className="text-[#E6E6E9] font-medium mb-3">Governance</p>
            <Link to="/privacy" className="block hover:text-[#E6E6E9]">Privacy &amp; Data Notice</Link>
            <Link to="/terms" className="block hover:text-[#E6E6E9]">Terms &amp; Disclaimer</Link>
            <Link to="/archive" className="block hover:text-[#E6E6E9]">Public Archive</Link>
            <Link to="/admin" className="block hover:text-[#DFC07D]">Admin Console</Link>
            <Link to="/login" className="block hover:text-[#E6E6E9]">Sign In</Link>
          </div>
        </div>
        <div className="border-t border-[#232730]/70">
          <div className="max-w-6xl mx-auto px-6 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-[#6B7280]">
            <span>ESTABLISH · VERIFY · ATTEST · CONNECT</span>
            <span>Independent Student Cryptographic Education Programme</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

const PORTAL_COMM_NAV = [
  { to: '/bulletin', label: 'ZERO//BULLETIN' },
  { to: '/notifications', label: 'Notifications' },
];

const PORTAL_NAV = [
  { to: '/dashboard', label: 'Overview' },
  { to: '/identity', label: 'Identity' },
  { to: '/keys', label: 'Keys' },
  { to: '/verification', label: 'Proof of Possession' },
  { to: '/certificates', label: 'Certificates' },
  { to: '/exchange', label: 'QR Exchange' },
  { to: '/network', label: 'Connections' },
  { to: '/history', label: 'History' },
  { to: '/settings', label: 'Privacy & Export' },
];

const SOCIAL_NAV = [
  { to: '/social/identity', label: 'MY//IDENTITY' },
  { to: '/social/scan', label: 'SCAN//LINK' },
  { to: '/social/discover', label: 'DISCOVER//ZERO' },
  { to: '/social/connections', label: 'CONNECTIONS' },
  { to: '/social/projects', label: 'PROJECT//VAULT' },
  { to: '/social/qr', label: 'QR//IDENTITY' },
  { to: '/social/contact', label: 'CONTACT//EXCHANGE' },
  { to: '/social/editions', label: 'EDITION//HISTORY' },
];

const ADMIN_NAV = [
  { to: '/admin', label: 'Overview', exact: true },
  { to: '/admin/programme', label: 'Programme' },
  { to: '/admin/applications', label: 'Applications' },
  { to: '/admin/participants', label: 'Participants' },
  { to: '/admin/roles', label: 'Roles' },
];

const ADMIN_CEREMONY_NAV = [
  { to: '/admin/editions', label: 'Editions (16)' },
  { to: '/admin/deadline', label: 'Registration Deadline' },
  { to: '/admin/ceremony', label: 'Ceremony Live' },
  { to: '/admin/edition-archive', label: 'EDITION ARCHIVE' },
  { to: '/admin/authority', label: 'Certificate Authority' },
];

const ADMIN_COMM_NAV = [
  { to: '/admin/bulletin', label: 'ZERO//BULLETIN' },
  { to: '/admin/invite', label: 'ORGANISER//INVITE' },
];

const ADMIN_SYSTEM_NAV = [
  { to: '/admin/audit', label: 'Audit Log' },
  { to: '/admin/reports', label: 'Reports & Export' },
];

export function WorkspaceLayout({
  section,
  title,
  subtitle,
  children,
}: {
  section: 'portal' | 'admin';
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  const { firebaseUser, participant, role, isStaff, signOutUser } = useAuth();
  const { socialLinkLive } = useLaunchClock();
  const navigate = useNavigate();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [unreadBulletin, setUnreadBulletin] = useState(0);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  useEffect(() => {
    if (section !== 'portal' || !firebaseUser?.emailVerified) return;
    let active = true;
    Promise.all([
      fetchPublishedAnnouncements().catch(() => []),
      fetchMyAnnouncementReadIds(firebaseUser.uid).catch(() => new Set<string>()),
      fetchMyNotifications(firebaseUser.uid).catch(() => []),
    ]).then(([anns, reads, notifs]) => {
      if (!active) return;
      setUnreadBulletin(countUnreadImportant(anns, reads));
      setUnreadNotifications(notifs.filter((n) => !n.read).length);
    });
    return () => {
      active = false;
    };
  }, [section, firebaseUser?.uid, firebaseUser?.emailVerified, location.pathname]);

  const links = section === 'admin' ? ADMIN_NAV : PORTAL_NAV;

  const handleSignOut = async () => {
    await signOutUser();
    navigate('/');
  };

  return (
    <div className="min-h-screen bg-[#0B0C0E] text-[#E6E6E9] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-[#232730] bg-[#111317]">
        <div className="h-16 px-6 flex items-center border-b border-[#232730]">
          <Link to="/" className="text-sm font-semibold tracking-[0.14em] text-[#E6E6E9] whitespace-nowrap">
            IDENTITY<span className="text-[#C6A259]">//</span>ZERO
          </Link>
        </div>

        <nav className="flex-1 overflow-y-auto py-5 px-3 space-y-1">
          {section === 'portal' && (
            <div className="space-y-1 pb-5 mb-5 border-b border-[#232730]">
              <div className="px-3 pb-2 flex items-center justify-between gap-2">
                <p className="text-[11px] font-mono text-[#C6A259]">SOCIAL//LINK</p>
                {!socialLinkLive && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-mono text-[#6B7280]">
                    <Lock className="w-3 h-3 text-[#C6A259]" />
                    SEALED
                  </span>
                )}
              </div>
              {SOCIAL_NAV.map((item) => {
                const targetTo = socialLinkLive ? item.to : '/social-launch';
                const active = socialLinkLive
                  ? location.pathname === item.to || location.pathname.startsWith(`${item.to}/`)
                  : location.pathname === '/social-launch';
                return (
                  <Link
                    key={item.to}
                    to={targetTo}
                    className={`flex items-center justify-between gap-2 px-3 py-2 text-xs font-mono tracking-wide transition-colors whitespace-nowrap truncate ${
                      active
                        ? 'bg-[#1B1E26] text-[#DFC07D] font-medium'
                        : socialLinkLive
                        ? 'text-[#9CA3AF] hover:text-[#E6E6E9] hover:bg-[#16191F]'
                        : 'text-[#6B7280] hover:text-[#DFC07D] hover:bg-[#16191F]'
                    }`}
                  >
                    <span className="truncate">{item.label}</span>
                    {!socialLinkLive && <Lock className="w-3 h-3 shrink-0 opacity-70" />}
                  </Link>
                );
              })}
            </div>
          )}

          {section === 'portal' && (
            <div className="space-y-1 pb-5 mb-5 border-b border-[#232730]">
              <p className="px-3 pb-2 text-[11px] font-mono text-[#C6A259]">Community</p>
              {PORTAL_COMM_NAV.map((item) => {
                const active = location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);
                const badge = item.to === '/bulletin' ? unreadBulletin : unreadNotifications;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`flex items-center justify-between gap-2 px-3 py-2 text-xs font-mono tracking-wide transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#1B1E26] text-[#DFC07D] font-medium'
                        : 'text-[#9CA3AF] hover:text-[#E6E6E9] hover:bg-[#16191F]'
                    }`}
                  >
                    <span className="truncate">{item.label}</span>
                    {badge > 0 && (
                      <span className="text-[11px] font-mono font-semibold text-[#DFC07D] tabular-nums">
                        {badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          )}

          <p className="px-3 pb-2 text-[11px] font-mono text-[#6B7280]">
            {section === 'admin' ? 'Operations' : 'Key Ceremony'}
          </p>
          {links.map((item) => {
            const active = item.to === '/admin'
              ? location.pathname === '/admin'
              : location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`block px-3 py-2 text-sm transition-colors whitespace-nowrap truncate ${
                  active
                    ? 'bg-[#1B1E26] text-[#DFC07D] font-medium'
                    : 'text-[#9CA3AF] hover:text-[#E6E6E9] hover:bg-[#16191F]'
                }`}
              >
                {item.label}
              </Link>
            );
          })}

          {section === 'admin' && (
            <>
              <div className="pt-5 mt-5 border-t border-[#232730] space-y-1">
                <p className="px-3 pb-2 text-[11px] font-mono text-[#6B7280]">
                  Ceremony Management
                </p>
                {ADMIN_CEREMONY_NAV.map((item) => {
                  const active = location.pathname === item.to;
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      className={`block px-3 py-2 text-xs font-mono tracking-wide transition-colors whitespace-nowrap truncate ${
                        active
                          ? 'bg-[#1B1E26] text-[#DFC07D] font-medium'
                          : 'text-[#9CA3AF] hover:text-[#E6E6E9] hover:bg-[#16191F]'
                      }`}
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </div>
              <div className="pt-5 mt-5 border-t border-[#232730] space-y-1">
                <p className="px-3 pb-2 text-[11px] font-mono text-[#C6A259]">
                  Communications
                </p>
                {ADMIN_COMM_NAV.map((item) => {
                  const active = location.pathname === item.to;
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      className={`block px-3 py-2 text-xs font-mono tracking-wide transition-colors whitespace-nowrap truncate ${
                        active
                          ? 'bg-[#1B1E26] text-[#DFC07D] font-medium'
                          : 'text-[#9CA3AF] hover:text-[#E6E6E9] hover:bg-[#16191F]'
                      }`}
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </div>
              <div className="pt-5 mt-5 border-t border-[#232730] space-y-1">
                <p className="px-3 pb-2 text-[11px] font-mono text-[#6B7280]">
                  System
                </p>
                {ADMIN_SYSTEM_NAV.map((item) => {
                  const active = location.pathname === item.to;
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      className={`block px-3 py-2 text-xs font-mono tracking-wide transition-colors whitespace-nowrap truncate ${
                        active
                          ? 'bg-[#1B1E26] text-[#DFC07D] font-medium'
                          : 'text-[#9CA3AF] hover:text-[#E6E6E9] hover:bg-[#16191F]'
                      }`}
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            </>
          )}

          <div className="pt-6 mt-6 border-t border-[#232730] space-y-1">
            {section === 'portal' && isStaff && (
              <Link
                to="/admin"
                className="block px-3 py-2 text-sm text-[#C6A259] hover:bg-[#16191F] transition-colors"
              >
                Switch to Organizer Console
              </Link>
            )}
            {section === 'admin' && (
              <Link
                to="/dashboard"
                className="block px-3 py-2 text-sm text-[#9CA3AF] hover:text-[#E6E6E9] hover:bg-[#16191F] transition-colors"
              >
                Switch to Participant Portal
              </Link>
            )}
            <Link
              to="/verify"
              className="block px-3 py-2 text-sm text-[#9CA3AF] hover:text-[#E6E6E9] hover:bg-[#16191F]"
            >
              Public Verifier
            </Link>
            <Link
              to="/"
              className="block px-3 py-2 text-sm text-[#9CA3AF] hover:text-[#E6E6E9] hover:bg-[#16191F]"
            >
              Public Site
            </Link>
          </div>
        </nav>

        <div className="p-4 border-t border-[#232730] space-y-2">
          <p className="text-xs text-[#E6E6E9] truncate font-medium">
            {participant?.displayName || firebaseUser?.displayName || 'Account'}
          </p>
          <p className="text-[11px] font-mono text-[#6B7280] truncate">
            {participant?.participantId || 'Unassigned'} · {role}
          </p>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full text-left text-xs text-[#9CA3AF] hover:text-[#E6E6E9] pt-1 cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <header className="lg:hidden sticky top-0 z-40 h-14 border-b border-[#232730] bg-[#111317] px-4 flex items-center justify-between">
        <Link to="/" className="text-sm font-semibold tracking-[0.12em] whitespace-nowrap">
          IDENTITY<span className="text-[#C6A259]">//</span>ZERO
        </Link>
        <button
          type="button"
          onClick={() => setDrawerOpen((v) => !v)}
          className="px-3 py-1.5 text-xs border border-[#232730] text-[#E6E6E9] flex items-center gap-2 cursor-pointer"
        >
          {drawerOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          <span>{section === 'admin' ? 'Console' : 'Portal'}</span>
        </button>
      </header>

      {drawerOpen && (
        <div className="lg:hidden border-b border-[#232730] bg-[#111317] px-4 py-3 space-y-1">
          {section === 'portal' && (
            <div className="pb-2 mb-2 border-b border-[#232730] space-y-1">
              <div className="px-3 py-1 flex items-center justify-between">
                <p className="text-[11px] font-mono text-[#C6A259]">SOCIAL//LINK</p>
                {!socialLinkLive && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-mono text-[#6B7280]">
                    <Lock className="w-3 h-3 text-[#C6A259]" />
                    SEALED
                  </span>
                )}
              </div>
              {SOCIAL_NAV.map((item) => (
                <Link
                  key={item.to}
                  to={socialLinkLive ? item.to : '/social-launch'}
                  onClick={() => setDrawerOpen(false)}
                  className={`flex items-center justify-between gap-2 px-3 py-2 text-xs font-mono ${
                    (socialLinkLive ? location.pathname === item.to : location.pathname === '/social-launch')
                      ? 'bg-[#1B1E26] text-[#DFC07D] font-medium'
                      : socialLinkLive ? 'text-[#9CA3AF]' : 'text-[#6B7280]'
                  }`}
                >
                  <span>{item.label}</span>
                  {!socialLinkLive && <Lock className="w-3 h-3 shrink-0 opacity-70" />}
                </Link>
              ))}
            </div>
          )}
          {section === 'portal' && (
            <div className="pb-2 mb-2 border-b border-[#232730] space-y-1">
              <p className="px-3 py-1 text-[11px] font-mono text-[#C6A259]">Community</p>
              {PORTAL_COMM_NAV.map((item) => {
                const badge = item.to === '/bulletin' ? unreadBulletin : unreadNotifications;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setDrawerOpen(false)}
                    className={`flex items-center justify-between px-3 py-2 text-xs font-mono ${
                      location.pathname === item.to ? 'bg-[#1B1E26] text-[#DFC07D] font-medium' : 'text-[#9CA3AF]'
                    }`}
                  >
                    <span>{item.label}</span>
                    {badge > 0 && <span className="text-[#DFC07D] font-semibold tabular-nums">{badge}</span>}
                  </Link>
                );
              })}
            </div>
          )}
          <p className="px-3 py-1 text-[11px] font-mono text-[#6B7280]">
            {section === 'admin' ? 'Operations' : 'Key Ceremony'}
          </p>
          {links.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setDrawerOpen(false)}
              className={`block px-3 py-2.5 text-sm ${
                location.pathname === item.to
                  ? 'bg-[#1B1E26] text-[#DFC07D] font-medium'
                  : 'text-[#9CA3AF]'
              }`}
            >
              {item.label}
            </Link>
          ))}
          {section === 'admin' && (
            <>
              <div className="pt-2 mt-2 border-t border-[#232730] space-y-1">
                <p className="px-3 py-1 text-[11px] font-mono text-[#6B7280]">Ceremony Management</p>
                {ADMIN_CEREMONY_NAV.map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setDrawerOpen(false)}
                    className={`block px-3 py-2 text-xs font-mono ${
                      location.pathname === item.to ? 'bg-[#1B1E26] text-[#DFC07D] font-medium' : 'text-[#9CA3AF]'
                    }`}
                  >
                    {item.label}
                  </Link>
                ))}
              </div>
              <div className="pt-2 mt-2 border-t border-[#232730] space-y-1">
                <p className="px-3 py-1 text-[11px] font-mono text-[#C6A259]">Communications</p>
                {ADMIN_COMM_NAV.map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setDrawerOpen(false)}
                    className={`block px-3 py-2 text-xs font-mono ${
                      location.pathname === item.to ? 'bg-[#1B1E26] text-[#DFC07D] font-medium' : 'text-[#9CA3AF]'
                    }`}
                  >
                    {item.label}
                  </Link>
                ))}
              </div>
              <div className="pt-2 mt-2 border-t border-[#232730] space-y-1">
                <p className="px-3 py-1 text-[11px] font-mono text-[#6B7280]">System</p>
                {ADMIN_SYSTEM_NAV.map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setDrawerOpen(false)}
                    className={`block px-3 py-2 text-xs font-mono ${
                      location.pathname === item.to ? 'bg-[#1B1E26] text-[#DFC07D] font-medium' : 'text-[#9CA3AF]'
                    }`}
                  >
                    {item.label}
                  </Link>
                ))}
              </div>
            </>
          )}
          <div className="pt-2 mt-2 border-t border-[#232730] flex flex-wrap gap-4 px-3 text-xs">
            {isStaff && (
              <Link
                to={section === 'admin' ? '/dashboard' : '/admin'}
                onClick={() => setDrawerOpen(false)}
                className="text-[#C6A259]"
              >
                {section === 'admin' ? 'Participant Portal' : 'Organizer Console'}
              </Link>
            )}
            <Link to="/" onClick={() => setDrawerOpen(false)} className="text-[#9CA3AF]">
              Public Site
            </Link>
            <button type="button" onClick={handleSignOut} className="text-[#9CA3AF] cursor-pointer">
              Sign Out
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-64 min-w-0">
        <div className="max-w-5xl mx-auto px-5 sm:px-8 py-8 sm:py-10">
          <div className="mb-8 pb-6 border-b border-[#232730]">
            <p className="text-xs font-mono text-[#C6A259] mb-2">
              {section === 'admin' ? 'Organizer Console' : 'Participant Portal'}
              {participant?.participantId ? ` · ${participant.participantId}` : ''}
            </p>
            <h1 className="text-2xl sm:text-3xl font-semibold text-[#E6E6E9] tracking-tight text-balance">
              {title}
            </h1>
            {subtitle && (
              <p className="mt-2 text-sm text-[#9CA3AF] max-w-2xl leading-relaxed">
                {subtitle}
              </p>
            )}
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}

export function StatusNotice({
  tone = 'neutral',
  title,
  children,
}: {
  tone?: 'neutral' | 'gold' | 'success' | 'danger';
  title?: string;
  children: React.ReactNode;
}) {
  const styles = {
    neutral: 'border-[#232730] bg-[#111317] text-[#9CA3AF]',
    gold: 'border-[#8E7138]/60 bg-[#1B170F] text-[#DFC07D]',
    success: 'border-[#2D5E43] bg-[#101C16] text-[#86EFAC]',
    danger: 'border-[#7F2929] bg-[#1C1111] text-[#FCA5A5]',
  }[tone];

  return (
    <div className={`border p-4 text-sm leading-relaxed ${styles}`} role="status">
      {title && <p className="font-semibold mb-1 text-[#E6E6E9]">{title}</p>}
      <div>{children}</div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="max-w-md w-full border border-[#232730] bg-[#111317] p-6 space-y-4">
        <h2 className="text-lg font-semibold text-[#E6E6E9]">{title}</h2>
        <p className="text-sm text-[#9CA3AF] leading-relaxed">{description}</p>
        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-xs font-medium border border-[#232730] text-[#E6E6E9] hover:bg-[#16191F] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-4 py-2 text-xs font-semibold bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] cursor-pointer"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
