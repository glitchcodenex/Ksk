import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider, testFirestoreConnection } from '../lib/firebase';
import {
  ensureUserAndParticipant,
  fetchUserRole,
} from '../lib/firestoreService';
import type { ParticipantDoc, UserDoc, UserRole } from '../types/domain';

interface AuthContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  userDoc: UserDoc | null;
  participant: ParticipantDoc | null;
  role: UserRole;
  isStaff: boolean;
  isOrganizer: boolean;
  isCA: boolean;
  isSuperAdmin: boolean;
  offline: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userDoc, setUserDoc] = useState<UserDoc | null>(null);
  const [participant, setParticipant] = useState<ParticipantDoc | null>(null);
  const [role, setRole] = useState<UserRole>('participant');
  const [offline, setOffline] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const hydrateUser = useCallback(async (user: User | null) => {
    if (!user) {
      setUserDoc(null);
      setParticipant(null);
      setRole('participant');
      return;
    }
    try {
      const [resolvedRole, ensured] = await Promise.all([
        fetchUserRole(user.uid, user.email, user.emailVerified),
        ensureUserAndParticipant({
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
        }),
      ]);
      setRole(resolvedRole);
      setUserDoc(ensured.userDoc);
      setParticipant(ensured.participant);
      setAuthError(null);
    } catch (err) {
      console.error('Failed to load user profile:', err);
      setAuthError(err instanceof Error ? err.message : 'Unable to load account record.');
    }
  }, []);

  useEffect(() => {
    testFirestoreConnection().then((res) => {
      if (res.offline) setOffline(true);
    });
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      await hydrateUser(user);
      setAuthReady(true);
    });
    return () => unsub();
  }, [hydrateUser]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const rawMsg = err instanceof Error ? err.message : 'Google sign-in failed.';
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      const projectId = auth.app.options.projectId || 'unknown';
      let hint = '';
      if (code === 'auth/unauthorized-domain') {
        hint = ` Add the exact hostname "${host}" (no https:// or trailing slash) inside Firebase project "${projectId}" → Authentication → Settings → Authorized domains, verify it appears in the saved list, then wait 1–2 minutes and hard-refresh.`;
      } else if (code === 'auth/popup-blocked') {
        hint = ' Allow pop-ups for this site in your browser settings and try again.';
      } else if (code === 'auth/popup-closed-by-user') {
        hint = ' The sign-in window was closed before completing login.';
      } else if (code === 'auth/operation-not-allowed') {
        hint = ' Enable Google as a sign-in provider under Firebase Console → Authentication → Sign-in method.';
      } else if (code === 'auth/api-key-http-referrer-blocked' || rawMsg.includes('referer')) {
        hint = ` Your browser API key may restrict allowed websites in Google Cloud Console → APIs & Services → Credentials. Add https://${host}/* to allowed referrers.`;
      } else if (code === 'auth/cancelled-popup-request') {
        hint = ' Another sign-in popup was already open. Close it and click once.';
      }
      setAuthError(`${code ? `[${code}] ` : ''}${rawMsg}${hint}`);
      throw err;
    }
  }, []);

  const signOutUser = useCallback(async () => {
    await signOut(auth);
  }, []);

  const refreshProfile = useCallback(async () => {
    await hydrateUser(auth.currentUser);
  }, [hydrateUser]);

  const isSuperAdmin = role === 'super_admin';
  const isOrganizer = role === 'organizer' || isSuperAdmin;
  const isCA = role === 'ca' || isSuperAdmin;
  const isStaff = isOrganizer || isCA;

  return (
    <AuthContext.Provider
      value={{
        authReady,
        firebaseUser,
        userDoc,
        participant,
        role,
        isStaff,
        isOrganizer,
        isCA,
        isSuperAdmin,
        offline,
        authError,
        signInWithGoogle,
        signOutUser,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }
  return ctx;
}
