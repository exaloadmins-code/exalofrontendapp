/**
 * Navigation gate for parent authentication.
 * Local onboarding is only the child-profile flow after an active parent exists.
 * It is not proof of authentication or ownership.
 */

import { Routes } from '@/constants/routes';

export type AuthPhase =
  | 'restoring'
  | 'bootstrapping'
  | 'signed_out'
  | 'verification_required'
  | 'needs_display_name'
  | 'disabled'
  | 'recovery'
  | 'ready'
  | 'error';

const PUBLIC_AUTH_PATHS = new Set<string>([
  Routes.Login,
  Routes.Register,
  Routes.VerifyEmail,
  Routes.ForgotPassword,
  Routes.ResetPassword,
  Routes.AuthCallback,
]);

export function normalizePath(pathname: string | null | undefined): string {
  if (!pathname || pathname === '') {
    return '/';
  }
  const withoutQuery = pathname.split('?')[0]?.split('#')[0] ?? '/';
  if (withoutQuery.length > 1 && withoutQuery.endsWith('/')) {
    return withoutQuery.slice(0, -1);
  }
  return withoutQuery;
}

export function isPublicAuthPath(pathname: string | null | undefined): boolean {
  return PUBLIC_AUTH_PATHS.has(normalizePath(pathname));
}

export function isProtectedPath(pathname: string | null | undefined): boolean {
  const path = normalizePath(pathname);
  if (path === '/') {
    return false;
  }
  return !isPublicAuthPath(path);
}

export type AuthRedirectInput = {
  pathname: string | null | undefined;
  phase: AuthPhase;
  /** Existing child-profile route. Not an authentication decision. */
  childHref: string;
};

/**
 * Return the path the user must be on, or null when the current path is allowed.
 * Restoring and bootstrapping return null so the splash can cover the tree
 * without a premature redirect.
 */
export function decideAuthRedirect(input: AuthRedirectInput): string | null {
  const path = normalizePath(input.pathname);
  const childHref = normalizePath(input.childHref);

  if (
    input.phase === 'restoring' ||
    input.phase === 'bootstrapping' ||
    input.phase === 'error'
  ) {
    return null;
  }

  if (input.phase === 'signed_out') {
    if (path === '/' || isPublicAuthPath(path)) {
      return path === '/' ? Routes.Login : null;
    }
    return Routes.Login;
  }

  if (input.phase === 'verification_required') {
    if (
      path === Routes.VerifyEmail ||
      path === Routes.Login ||
      path === Routes.Register ||
      path === Routes.AuthCallback
    ) {
      return null;
    }
    return Routes.VerifyEmail;
  }

  if (input.phase === 'needs_display_name') {
    return path === Routes.DisplayName ? null : Routes.DisplayName;
  }

  if (input.phase === 'disabled') {
    return path === Routes.AccountDisabled ? null : Routes.AccountDisabled;
  }

  if (input.phase === 'recovery') {
    return path === Routes.ResetPassword ? null : Routes.ResetPassword;
  }

  const onboardingIncomplete = childHref.startsWith('/onboarding');
  const onAuthOrRoot = path === '/' || path.startsWith('/auth/');
  const leftOnboarding =
    onboardingIncomplete && !path.startsWith('/onboarding') && !path.startsWith('/auth/');
  if ((onAuthOrRoot || leftOnboarding) && path !== childHref) {
    return childHref;
  }
  return null;
}
