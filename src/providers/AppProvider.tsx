import { ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { Href, usePathname, useRootNavigationState, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import { AuthProvider, useAuth } from '@/auth/AuthProvider';
import { ChildProvider, useChild } from '@/auth/ChildProvider';
import { decideChildRoute } from '@/auth/childSelection';
import { deviceDraftGeneration, registerDeviceChildDraftCleaner } from '@/auth/deviceChildDraft';
import { decideAuthRedirect, normalizePath } from '@/auth/routeAccess';
import { AssetProvider } from './AssetProvider';
import { ThemeProvider } from './ThemeProvider';
import { Routes } from '@/constants/routes';
import { resolveInitialRoute } from '@/navigation';
import { preloadImageAssets } from '@/services/assets';
import { defaultOnboardingState, defaultProfile, storage } from '@/services/storage';
import { colors, typography } from '@/theme';
import type {
  AppBootstrapPhase,
  InitialRouteDecision,
  OnboardingState,
  UserProfile,
} from '@/types';

/** Register custom fonts here when brand faces are added to /assets/fonts. */
const CUSTOM_FONTS: Record<string, number> = {
  /** TP-001 Fredoka (OFL-1.1) — variable wdth/wght; use fontWeight 500–700. */
  Fredoka: require('../../assets/fonts/Fredoka-wdth-wght.ttf'),
};

type AppContextValue = {
  isReady: boolean;
  phase: AppBootstrapPhase;
  error: string | null;
  onboarding: OnboardingState;
  profile: UserProfile;
  initialRoute: InitialRouteDecision | null;
  refreshSession: () => Promise<void>;
  setOnboardingState: (next: OnboardingState) => Promise<void>;
  setProfileState: (next: UserProfile) => Promise<void>;
  /** __DEV__ only — clears local onboarding/profile and returns to Email. */
  resetOnboardingDev: () => Promise<void>;
};

const AppContext = createContext<AppContextValue | null>(null);

type AppProviderProps = {
  children: ReactNode;
};

function urlRequestsOnboardingReset(url: string | null): boolean {
  if (!url) {
    return false;
  }
  try {
    const parsed = Linking.parse(url);
    const q = parsed.queryParams ?? {};
    const flag = q.resetOnboarding ?? q.reset;
    const value = Array.isArray(flag) ? flag[0] : flag;
    return value === '1' || value === 'true';
  } catch {
    return url.includes('resetOnboarding=1') || url.includes('reset=1');
  }
}

async function shouldResetOnboardingDev(): Promise<boolean> {
  if (!__DEV__) {
    return false;
  }
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('resetOnboarding') === '1' || params.get('reset') === '1') {
        return true;
      }
    } catch {
      /* ignore */
    }
  }
  const initial = await Linking.getInitialURL();
  return urlRequestsOnboardingReset(initial);
}

export function AppProvider({ children }: AppProviderProps) {
  const [assetsReady, setAssetsReady] = useState(false);

  return (
    <ThemeProvider>
      <AssetProvider ready={assetsReady}>
        <AuthProvider>
          <ChildProvider>
            <AppBootstrap onAssetsReady={setAssetsReady}>{children}</AppBootstrap>
          </ChildProvider>
        </AuthProvider>
      </AssetProvider>
    </ThemeProvider>
  );
}

/**
 * Bootstraps EXALO in order:
 * 1. fonts
 * 2. image assets
 * 3. AsyncStorage (+ optional __DEV__ reset)
 * 4. onboarding state
 * 5. profile
 * 6. navigate once authentication has restored
 *
 * Local onboarding is the child-profile flow. It is not authentication.
 */
function AppBootstrap({
  children,
  onAssetsReady,
}: AppProviderProps & { onAssetsReady: (ready: boolean) => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const navigationState = useRootNavigationState();
  const auth = useAuth();
  const child = useChild();
  const [phase, setPhase] = useState<AppBootstrapPhase>('idle');
  const [error, setError] = useState<string | null>(null);
  const [onboarding, setOnboarding] = useState<OnboardingState>(defaultOnboardingState);
  const [profile, setProfile] = useState<UserProfile>(defaultProfile);
  registerDeviceChildDraftCleaner(() => {
    const fresh = defaultOnboardingState();
    setOnboarding(fresh);
    void storage.setOnboarding(fresh);
  });
  const [initialRoute, setInitialRoute] = useState<InitialRouteDecision | null>(null);
  const [isReady, setIsReady] = useState(false);

  const bootstrap = useCallback(async () => {
    try {
      setError(null);
      setIsReady(false);
      onAssetsReady(false);

      setPhase('fonts');
      if (Object.keys(CUSTOM_FONTS).length > 0) {
        try {
          const Font = await import('expo-font');
          await Promise.race([
            Font.loadAsync(CUSTOM_FONTS),
            new Promise<never>((_, reject) => {
              setTimeout(() => reject(new Error('Font load timed out')), 10000);
            }),
          ]);
        } catch (fontError) {
          console.warn('[EXALO] Font load skipped:', fontError);
        }
      }

      setPhase('assets');
      await preloadImageAssets();
      onAssetsReady(true);

      setPhase('storage');
      await storage.init();

      if (await shouldResetOnboardingDev()) {
        await storage.resetOnboardingSession();
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
          try {
            const url = new URL(window.location.href);
            url.searchParams.delete('resetOnboarding');
            url.searchParams.delete('reset');
            window.history.replaceState({}, '', url.pathname + url.search + url.hash);
          } catch {
            /* ignore */
          }
        }
      }

      setPhase('onboarding');
      const draftGeneration = deviceDraftGeneration();
      const onboardingState = await storage.getOnboarding();
      if (deviceDraftGeneration() === draftGeneration) {
        setOnboarding(onboardingState);
      }

      setPhase('profile');
      const profileState = await storage.getProfile();
      setProfile(profileState);

      setPhase('navigate');
      const decision = resolveInitialRoute(onboardingState, profileState);
      setInitialRoute(decision);

      setPhase('ready');
      setIsReady(true);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to initialise EXALO';
      setError(message);
      setPhase('error');
      onAssetsReady(true);
      setIsReady(true);
    }
  }, [onAssetsReady]);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    if (!navigationState?.key || !isReady || phase === 'error') {
      return;
    }
    if (auth.phase === 'restoring' || auth.phase === 'bootstrapping' || auth.phase === 'error') {
      return;
    }
    const childHref =
      child.gate === 'create'
        ? Routes.OnboardingName
        : child.gate === 'choose'
          ? Routes.Children
          : Routes.Home;
    const childBlocking =
      auth.phase === 'ready' &&
      (child.gate === 'idle' || child.gate === 'loading' || child.gate === 'error');
    const authTarget = childBlocking
      ? null
      : decideAuthRedirect({
          pathname,
          phase: auth.phase,
          childHref,
        });
    const childTarget =
      !childBlocking && auth.phase === 'ready' && !authTarget
        ? decideChildRoute({
            pathname,
            gate: child.gate,
            addingChild: child.addingChild,
          })
        : null;
    const target = authTarget ?? childTarget;
    if (target && normalizePath(target) !== normalizePath(pathname)) {
      router.replace(target as Href);
    }
  }, [
    auth.phase,
    child.addingChild,
    child.gate,
    isReady,
    navigationState?.key,
    pathname,
    phase,
    router,
  ]);

  const setOnboardingState = useCallback(async (next: OnboardingState) => {
    setOnboarding(next);
    await storage.setOnboarding(next);
  }, []);

  const setProfileState = useCallback(async (next: UserProfile) => {
    setProfile(next);
    await storage.setProfile(next);
  }, []);

  const resetOnboardingDev = useCallback(async () => {
    if (!__DEV__) {
      return;
    }
    await storage.resetOnboardingSession();
    const fresh = defaultOnboardingState();
    const freshProfile = defaultProfile();
    setOnboarding(fresh);
    setProfile(freshProfile);
    setInitialRoute({
      target: Routes.OnboardingEmail,
      href: Routes.OnboardingEmail,
      reason: 'DEV reset — restart onboarding at Email',
    });
    router.replace(Routes.OnboardingEmail as Href);
  }, [router]);

  const value = useMemo<AppContextValue>(
    () => ({
      isReady,
      phase,
      error,
      onboarding,
      profile,
      initialRoute,
      refreshSession: bootstrap,
      setOnboardingState,
      setProfileState,
      resetOnboardingDev,
    }),
    [
      isReady,
      phase,
      error,
      onboarding,
      profile,
      initialRoute,
      bootstrap,
      setOnboardingState,
      setProfileState,
      resetOnboardingDev,
    ],
  );

  const childHref =
    child.gate === 'create'
      ? Routes.OnboardingName
      : child.gate === 'choose'
        ? Routes.Children
        : Routes.Home;
  const childBlocking =
    isReady &&
    auth.phase === 'ready' &&
    (child.gate === 'idle' || child.gate === 'loading' || child.gate === 'error');
  const authTarget =
    isReady && phase !== 'error' && !childBlocking
      ? decideAuthRedirect({ pathname, phase: auth.phase, childHref })
      : null;
  const childTarget =
    isReady && phase !== 'error' && auth.phase === 'ready' && !childBlocking && !authTarget
      ? decideChildRoute({
          pathname,
          gate: child.gate,
          addingChild: child.addingChild,
        })
      : null;
  const redirectTarget = authTarget ?? childTarget;
  const redirectPending =
    redirectTarget != null && normalizePath(redirectTarget) !== normalizePath(pathname);
  const authBlocking = auth.phase === 'restoring' || auth.phase === 'bootstrapping';
  const showSplash =
    phase !== 'error' &&
    auth.phase !== 'error' &&
    child.gate !== 'error' &&
    (phase !== 'ready' || authBlocking || childBlocking || redirectPending);

  useEffect(() => {
    const selected = child.selected;
    if (!selected) {
      return;
    }
    setProfile((prev) => {
      const yearGroup =
        selected.year_group === 'Year 4' ||
        selected.year_group === 'Year 5' ||
        selected.year_group === 'Year 6'
          ? selected.year_group
          : null;
      if (
        prev.displayName === selected.display_name &&
        prev.yearGroup === yearGroup &&
        prev.schoolName === selected.target_school_name &&
        prev.avatarId === selected.avatar_id
      ) {
        return prev;
      }
      const next = {
        ...prev,
        displayName: selected.display_name,
        yearGroup,
        schoolName: selected.target_school_name,
        avatarId: selected.avatar_id,
      };
      void storage.setProfile(next);
      return next;
    });
  }, [child.selected]);

  useEffect(() => {
    if (!isReady || auth.phase !== 'signed_out') {
      return;
    }
    const fresh = defaultOnboardingState();
    setOnboarding(fresh);
    void storage.setOnboarding(fresh);
    setProfile((prev) => {
      if (!prev.displayName && !prev.yearGroup && !prev.schoolName && !prev.avatarId && !prev.email) {
        return prev;
      }
      const next = {
        ...prev,
        displayName: null,
        email: null,
        yearGroup: null,
        schoolName: null,
        avatarId: null,
      };
      void storage.setProfile(next);
      return next;
    });
  }, [auth.phase, isReady]);

  return (
    <AppContext.Provider value={value}>
      {children}
      {showSplash ? <BootstrapSplash phase={phase} /> : null}
      {phase === 'error' ? <BootstrapError message={error} onRetry={bootstrap} /> : null}
      {phase !== 'error' && auth.phase === 'error' ? (
        <BootstrapError message={auth.errorMessage} onRetry={() => void auth.retry()} />
      ) : null}
      {phase !== 'error' && auth.phase === 'ready' && child.gate === 'error' ? (
        <BootstrapError message={child.errorMessage} onRetry={() => void child.refresh()} />
      ) : null}
    </AppContext.Provider>
  );
}

export function useAppContext(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useAppContext must be used within AppProvider');
  }
  return ctx;
}

function BootstrapSplash({ phase }: { phase: AppBootstrapPhase }) {
  return (
    <View style={styles.splash} pointerEvents="auto">
      <ActivityIndicator size="large" color={colors.orange} />
      <Text style={styles.splashTitle}>EXALO</Text>
      <Text style={styles.splashCaption}>Initialising · {phase}</Text>
    </View>
  );
}

function BootstrapError({
  message,
  onRetry,
}: {
  message: string | null;
  onRetry: () => void;
}) {
  return (
    <View style={styles.splash} pointerEvents="auto">
      <Text style={styles.splashTitle}>Launch interrupted</Text>
      <Text style={styles.splashCaption}>{message ?? 'Unknown error'}</Text>
      <Text style={styles.retry} onPress={onRetry}>
        Tap to retry
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  splash: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.backgroundDark,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 12,
    zIndex: 100,
  },
  splashTitle: {
    ...typography.title,
    color: colors.textPrimary,
  },
  splashCaption: {
    ...typography.caption,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  retry: {
    ...typography.button,
    color: colors.orange,
    marginTop: 8,
  },
});
