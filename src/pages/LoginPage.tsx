import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { PublicLayout, StatusNotice } from '../components/Layout';
import { useAuth } from '../context/AuthContext';

export function LoginPage() {
  const { authReady, firebaseUser, isStaff, authError, signInWithGoogle } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (authReady && firebaseUser) {
      navigate(isStaff ? '/admin' : '/dashboard', { replace: true });
    }
  }, [authReady, firebaseUser, isStaff, navigate]);

  return (
    <PublicLayout>
      <div className="max-w-md mx-auto px-6 py-24">
        <div className="border border-[#232730] bg-[#111317] p-8 space-y-6">
          <div>
            <p className="text-xs font-mono text-[#C6A259] mb-2">Account Access</p>
            <h1 className="text-2xl font-semibold text-[#E6E6E9]">Sign in to IDENTITY//ZERO</h1>
            <p className="mt-2 text-sm text-[#9CA3AF] leading-relaxed">
              Access your participant portal, cryptographic keys, proof-of-possession workflow,
              certificates, and connections.
            </p>
          </div>

          {authError && <StatusNotice tone="danger">{authError}</StatusNotice>}

          <button
            type="button"
            onClick={() => {
              signInWithGoogle().catch(() => {});
            }}
            className="w-full py-3 px-4 text-sm font-semibold bg-[#C6A259] text-[#0B0C0E] hover:bg-[#DFC07D] transition-colors cursor-pointer"
          >
            Continue with Google
          </button>

          <p className="text-xs text-[#6B7280] leading-relaxed">
            Private cryptographic keys are never transmitted during sign-in or stored in our
            database. Role permissions are enforced server-side and in Firestore Security Rules.
          </p>
        </div>
      </div>
    </PublicLayout>
  );
}
