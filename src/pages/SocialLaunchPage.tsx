import React from 'react';
import { Link } from 'react-router-dom';
import { PublicLayout, WorkspaceLayout } from '../components/Layout';
import { SocialLinkLaunchPanel } from '../components/CountdownWidgets';
import { useAuth } from '../context/AuthContext';
import { useLaunchClock } from '../context/LaunchClockContext';

export function SocialLaunchPage() {
  const { firebaseUser } = useAuth();
  const { socialLinkLive } = useLaunchClock();

  const content = (
    <div className="space-y-8">
      <SocialLinkLaunchPanel />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 border border-[#232730] bg-[#111317] p-6 text-xs">
        <div className="space-y-1.5">
          <p className="font-mono text-[#C6A259]">01 · SERVER-TIME ENFORCED</p>
          <p className="text-[#9CA3AF] leading-relaxed">
            Unlock timing is determined exclusively by trusted server time and Firestore Security Rules.
            Device clock changes cannot bypass the launch seal.
          </p>
        </div>
        <div className="space-y-1.5">
          <p className="font-mono text-[#C6A259]">02 · NO MANUAL OVERRIDE</p>
          <p className="text-[#9CA3AF] leading-relaxed">
            Neither participants nor organisers can unlock SOCIAL//LINK ahead of 01 January 2027,
            12:00 AM IST. Access opens automatically at zero.
          </p>
        </div>
        <div className="space-y-1.5">
          <p className="font-mono text-[#C6A259]">03 · PRIVACY FIRST</p>
          <p className="text-[#9CA3AF] leading-relaxed">
            When live, SOCIAL//LINK remains strictly participant-only with opt-in discovery,
            owner-controlled visibility, and mutual approval for connections.
          </p>
        </div>
      </div>

      {!socialLinkLive && (
        <div className="flex flex-wrap items-center gap-4 text-xs text-[#9CA3AF]">
          <Link to="/join" className="text-[#DFC07D] hover:underline">
            Apply for the First Key Signing Ceremony →
          </Link>
          {firebaseUser && (
            <Link to="/dashboard" className="hover:text-[#E6E6E9]">
              Return to Key Ceremony Portal
            </Link>
          )}
        </div>
      )}
    </div>
  );

  if (firebaseUser) {
    return (
      <WorkspaceLayout
        section="portal"
        title="SOCIAL//LINK"
        subtitle="Official launch countdown — 01 January 2027, 12:00 AM IST (Asia/Kolkata)."
      >
        {content}
      </WorkspaceLayout>
    );
  }

  return (
    <PublicLayout>
      <div className="max-w-4xl mx-auto px-6 py-16 space-y-8">
        {content}
      </div>
    </PublicLayout>
  );
}
