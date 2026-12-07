import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Href, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import type { Session } from '@supabase/supabase-js';
import { mapAuthError } from '@/auth/authErrorMessage';
import { parseAuthCallbackUrl } from '@/auth/callbackUrl';
import {
  chooseDisplayName,
  ensureParentAccount,
  readMetadataDisplayName,
  type AuthenticatedParentState,
  type ParentProfile,
} from '@/auth/parentAccount';
import { normalizeDisplayName, passwordConfirmationError } from '@/auth/passwordPolicy';
import {
  clearPendingDisplayName,
  readPendingDisplayName,
  savePendingDisplayName,
} from '@/auth/pendingDisplayName';
import { isVerifiedSession, toManagedSession } from '@/auth/sessionManager';
import { getAuthRedirectUrl, getPendingNameStore, getSupabase, sessionManager } from '@/auth/supabase';
import type { AuthPhase } from '@/auth/routeAccess';
import { Routes } from '@/constants/routes';
import { bootstrapParent, getParentProfile } from '@/services/api/profileApi';

export type AuthActionResult =
  | { ok: true; next?: 'verify' | 'app' }
  | { ok: false; message: string; next?: 'verify' };

type AuthContextValue = {
  phase: AuthPhase;
  parent: ParentProfile | null;
  /** Set only for an active bootstrapped parent. AUTH-008 reads this. */
  authenticatedParent: AuthenticatedParentState | null;
  pendingEmail: string | null;
  errorMessage: string | null;
  linkMessage: string | null;
  signIn: (email: string, password: string) => Promise<AuthActionResult>;
  signUp: (input: {
    displayName: string;
    email: string;
    password: string;
  }) => Promise<AuthActionResult>;
  resendVerification: (email: string) => Promise<AuthActionResult>;
  requestPasswordReset: (email: string) => Promise<AuthActionResult>;
  updatePassword: (password: string, confirmation: string) => Promise<AuthActionResult>;
  submitDisplayName: (displayName: string) => Promise<AuthActionResult>;
  signOut: () => Promise<void>;
  retry: () => Promise<void>;
  completeCallback: (url: string) => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

type AuthProviderProps = {
  children: ReactNode;
};

export function AuthProvider({ children }: AuthProviderProps) {
  const router = useRouter();
  const [phase, setPhase] = useState<AuthPhase>('restoring');
  const [parent, setParent] = useState<ParentProfile | null>(null);
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [linkMessage, setLinkMessage] = useState<string | null>(null);
  const generation = useRef(0);
  const recoveryRef = useRef(false);
  const handledUrls = useRef(new Set<string>());

  const adopt = useCallback(async (session: Session | null) => {
    const gen = ++generation.current;
    const managed = toManagedSession(session, readMetadataDisplayName);
    sessionManager.replace(managed);
    if (!managed) {
      setParent(null);
      setAuthUserId(null);
      setEmail(null);
      setPhase('signed_out');
      return;
    }
    setEmail(managed.email);
    setAuthUserId(managed.userId);
    if (!isVerifiedSession(managed)) {
      setPendingEmail(managed.email);
      setParent(null);
      setPhase('verification_required');
      return;
    }
    if (recoveryRef.current) {
      setPhase('recovery');
      return;
    }
    setPhase('bootstrapping');
    try {
      const pending = await readPendingDisplayName(getPendingNameStore());
      const displayName = chooseDisplayName(
        session?.user.user_metadata,
        pending,
        managed.email,
      );
      const result = await ensureParentAccount({
        displayName,
        getMe: getParentProfile,
        bootstrap: bootstrapParent,
      });
      if (gen !== generation.current) {
        return;
      }
      if (result.kind === 'active') {
        setParent(result.parent);
        if (result.bootstrapped) {
          await clearPendingDisplayName(getPendingNameStore());
        }
        setPhase('ready');
        return;
      }
      if (result.kind === 'needs_display_name') {
        setParent(null);
        setPhase('needs_display_name');
        return;
      }
      setParent(result.parent);
      setPhase('disabled');
    } catch (error) {
      if (gen !== generation.current) {
        return;
      }
      setErrorMessage(
        error instanceof Error ? error.message : 'Could not load the parent account.',
      );
      setPhase('error');
    }
  }, []);

  const completeCallback = useCallback(
    async (url: string) => {
      if (!url || handledUrls.current.has(url)) {
        return;
      }
      handledUrls.current.add(url);
      const parsed = parseAuthCallbackUrl(url);
      if (parsed.kind === 'ignored') {
        return;
      }
      if (url.includes('?') || url.includes('#')) {
        router.replace(Routes.AuthCallback as Href);
      }
      if (parsed.kind === 'rejected_implicit_tokens') {
        setLinkMessage('This link used an unsupported format. Request a new email.');
        setPhase('signed_out');
        return;
      }
      if (parsed.kind === 'error') {
        setLinkMessage(parsed.message);
        setPhase('signed_out');
        return;
      }
      try {
        const supabase = getSupabase();
        if (parsed.kind === 'code') {
          if (parsed.type === 'recovery') {
            recoveryRef.current = true;
          }
          const { error } = await supabase.auth.exchangeCodeForSession(
            parsed.code,
            parsed.flowId ? { flowId: parsed.flowId } : undefined,
          );
          if (error) {
            recoveryRef.current = false;
            setLinkMessage(mapAuthError(error));
            setPhase('signed_out');
          }
          return;
        }
        if (parsed.type === 'recovery') {
          recoveryRef.current = true;
        }
        const { error } = await supabase.auth.verifyOtp({
          token_hash: parsed.tokenHash,
          type: parsed.type,
        });
        if (error) {
          recoveryRef.current = false;
          setLinkMessage(mapAuthError(error));
          setPhase('signed_out');
        }
      } catch (error) {
        recoveryRef.current = false;
        setLinkMessage(error instanceof Error ? error.message : 'The link could not be opened.');
        setPhase('signed_out');
      }
    },
    [router],
  );

  useEffect(() => {
    let unsubscribe = () => {};
    try {
      const supabase = getSupabase();
      const { data } = supabase.auth.onAuthStateChange((event, session) => {
        if (event === 'PASSWORD_RECOVERY') {
          recoveryRef.current = true;
        }
        if (event === 'TOKEN_REFRESHED') {
          if (session) {
            sessionManager.replace(toManagedSession(session, readMetadataDisplayName));
          }
          return;
        }
        if (event === 'SIGNED_OUT') {
          generation.current += 1;
          recoveryRef.current = false;
          sessionManager.replace(null);
          setParent(null);
          setAuthUserId(null);
          setEmail(null);
          setPhase('signed_out');
          return;
        }
        setTimeout(() => {
          void adopt(session);
        }, 0);
      });
      unsubscribe = () => data.subscription.unsubscribe();
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Authentication could not start.',
      );
      setPhase('error');
    }
    return unsubscribe;
  }, [adopt]);

  useEffect(() => {
    let active = true;
    const handle = (url: string | null) => {
      if (!active || !url) {
        return;
      }
      void completeCallback(url);
    };
    void Linking.getInitialURL().then(handle);
    const subscription = Linking.addEventListener('url', (event) => handle(event.url));
    return () => {
      active = false;
      subscription.remove();
    };
  }, [completeCallback]);

  const signIn = useCallback(async (emailAddress: string, password: string) => {
    const { data, error } = await getSupabase().auth.signInWithPassword({
      email: emailAddress.trim(),
      password,
    });
    if (error) {
      if (error.code === 'email_not_confirmed') {
        setPendingEmail(emailAddress.trim());
      }
      return {
        ok: false as const,
        message: mapAuthError(error),
        next: error.code === 'email_not_confirmed' ? ('verify' as const) : undefined,
      };
    }
    if (!data.session) {
      setPendingEmail(emailAddress.trim());
      return {
        ok: false as const,
        message: 'Confirm your email before signing in.',
        next: 'verify' as const,
      };
    }
    return { ok: true as const, next: 'app' as const };
  }, []);

  const signUp = useCallback(
    async (input: { displayName: string; email: string; password: string }) => {
      const displayName = normalizeDisplayName(input.displayName);
      if (!displayName) {
        return { ok: false as const, message: 'Enter your name.' };
      }
      const emailAddress = input.email.trim();
      await savePendingDisplayName(getPendingNameStore(), emailAddress, displayName);
      const { data, error } = await getSupabase().auth.signUp({
        email: emailAddress,
        password: input.password,
        options: {
          data: { display_name: displayName },
          emailRedirectTo: getAuthRedirectUrl(),
        },
      });
      if (error) {
        return { ok: false as const, message: mapAuthError(error) };
      }
      const identities = data.user?.identities;
      if (data.user && Array.isArray(identities) && identities.length === 0) {
        return {
          ok: false as const,
          message: 'An account with this email already exists. Sign in, or reset the password.',
        };
      }
      setPendingEmail(emailAddress);
      if (!data.session) {
        return { ok: true as const, next: 'verify' as const };
      }
      return { ok: true as const, next: 'app' as const };
    },
    [],
  );

  const resendVerification = useCallback(async (emailAddress: string) => {
    const { error } = await getSupabase().auth.resend({
      type: 'signup',
      email: emailAddress.trim(),
      options: { emailRedirectTo: getAuthRedirectUrl() },
    });
    if (error) {
      return { ok: false as const, message: mapAuthError(error) };
    }
    setPendingEmail(emailAddress.trim());
    return { ok: true as const, next: 'verify' as const };
  }, []);

  const requestPasswordReset = useCallback(async (emailAddress: string) => {
    const { error } = await getSupabase().auth.resetPasswordForEmail(emailAddress.trim(), {
      redirectTo: getAuthRedirectUrl(),
    });
    if (error) {
      return { ok: false as const, message: mapAuthError(error) };
    }
    return { ok: true as const };
  }, []);

  const updatePassword = useCallback(
    async (password: string, confirmation: string) => {
      const confirmationError = passwordConfirmationError(password, confirmation);
      if (confirmationError) {
        return { ok: false as const, message: confirmationError };
      }
      const { error } = await getSupabase().auth.updateUser({ password });
      if (error) {
        return { ok: false as const, message: mapAuthError(error) };
      }
      recoveryRef.current = false;
      const { data } = await getSupabase().auth.getSession();
      await adopt(data.session);
      return { ok: true as const, next: 'app' as const };
    },
    [adopt],
  );

  const submitDisplayName = useCallback(
    async (displayName: string) => {
      const cleaned = normalizeDisplayName(displayName);
      if (!cleaned) {
        return { ok: false as const, message: 'Enter your name.' };
      }
      const emailAddress = email ?? pendingEmail;
      if (emailAddress) {
        await savePendingDisplayName(getPendingNameStore(), emailAddress, cleaned);
      }
      const { error } = await getSupabase().auth.updateUser({ data: { display_name: cleaned } });
      if (error) {
        return { ok: false as const, message: mapAuthError(error) };
      }
      const { data } = await getSupabase().auth.getSession();
      await adopt(data.session);
      return { ok: true as const, next: 'app' as const };
    },
    [adopt, email, pendingEmail],
  );

  const signOut = useCallback(async () => {
    generation.current += 1;
    await sessionManager.signOut();
    setParent(null);
    setAuthUserId(null);
    setEmail(null);
    setPhase('signed_out');
  }, []);

  const retry = useCallback(async () => {
    setErrorMessage(null);
    setPhase('restoring');
    const { data, error } = await getSupabase().auth.getSession();
    if (error) {
      setErrorMessage(mapAuthError(error));
      setPhase('error');
      return;
    }
    await adopt(data.session);
  }, [adopt]);

  const authenticatedParent = useMemo<AuthenticatedParentState | null>(() => {
    if (phase !== 'ready' || !parent || parent.status !== 'active' || !authUserId) {
      return null;
    }
    return {
      parentId: parent.id,
      displayName: parent.displayName,
      status: 'active',
      authUserId,
      email,
    };
  }, [authUserId, email, parent, phase]);

  const value = useMemo<AuthContextValue>(
    () => ({
      phase,
      parent,
      authenticatedParent,
      pendingEmail,
      errorMessage,
      linkMessage,
      signIn,
      signUp,
      resendVerification,
      requestPasswordReset,
      updatePassword,
      submitDisplayName,
      signOut,
      retry,
      completeCallback,
    }),
    [
      authenticatedParent,
      completeCallback,
      errorMessage,
      linkMessage,
      parent,
      pendingEmail,
      phase,
      requestPasswordReset,
      resendVerification,
      retry,
      signIn,
      signOut,
      signUp,
      submitDisplayName,
      updatePassword,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}
