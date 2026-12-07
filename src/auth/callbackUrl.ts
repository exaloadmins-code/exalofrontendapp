/**
 * Parse Supabase auth redirects without returning access or refresh tokens.
 * PKCE delivers a one-time `code` plus `sb_flow_id`. Implicit token fragments
 * are rejected so they are not kept in navigation state.
 */

export const PKCE_FLOW_ID_PARAM = 'sb_flow_id';

export type AuthCallbackParse =
  | { kind: 'code'; code: string; flowId: string | null; type: string | null }
  | { kind: 'otp'; tokenHash: string; type: OtpCallbackType }
  | { kind: 'error'; message: string }
  | { kind: 'rejected_implicit_tokens' }
  | { kind: 'ignored' };

const OTP_TYPES = [
  'signup',
  'invite',
  'magiclink',
  'recovery',
  'email_change',
  'email',
] as const;

export type OtpCallbackType = (typeof OTP_TYPES)[number];

function combinedPath(url: URL): string {
  const host = url.hostname;
  const path = url.pathname.replace(/^\/+/, '');
  return [host, path].filter(Boolean).join('/');
}

export function isAuthCallbackUrl(raw: string): boolean {
  try {
    return combinedPath(new URL(raw)).includes('auth/callback');
  } catch {
    return raw.includes('auth/callback');
  }
}

function first(params: URLSearchParams, name: string): string | null {
  const value = params.get(name);
  if (value == null || value.trim() === '') {
    return null;
  }
  return value;
}

function hashParams(url: URL): URLSearchParams {
  const hash = url.hash.startsWith('#') ? url.hash.slice(1) : url.hash;
  return new URLSearchParams(hash);
}

function hasToken(params: URLSearchParams): boolean {
  return params.has('access_token') || params.has('refresh_token');
}

function safeErrorMessage(params: URLSearchParams): string {
  const description = params.get('error_description') ?? params.get('error') ?? '';
  const decoded = decodeURIComponent(description.replace(/\+/g, ' ')).trim();
  const redacted = decoded
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '')
    .replace(/(access_token|refresh_token)=\S+/gi, '')
    .trim();
  if (/expired|invalid|not found/i.test(redacted)) {
    return 'This link is invalid or has expired. Request a new email.';
  }
  if (redacted) {
    return redacted.slice(0, 240);
  }
  return 'This link is invalid or has expired. Request a new email.';
}

function asOtpType(value: string | null): OtpCallbackType | null {
  if (!value) {
    return null;
  }
  return (OTP_TYPES as readonly string[]).includes(value) ? (value as OtpCallbackType) : null;
}

export function parseAuthCallbackUrl(raw: string): AuthCallbackParse {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { kind: 'ignored' };
  }
  if (!combinedPath(url).includes('auth/callback')) {
    return { kind: 'ignored' };
  }

  const query = url.searchParams;
  const hash = hashParams(url);
  if (hasToken(query) || hasToken(hash)) {
    return { kind: 'rejected_implicit_tokens' };
  }
  if (query.has('error') || hash.has('error')) {
    return { kind: 'error', message: safeErrorMessage(query.has('error') ? query : hash) };
  }

  const code = first(query, 'code');
  if (code) {
    const flowId = first(query, PKCE_FLOW_ID_PARAM);
    return {
      kind: 'code',
      code,
      flowId,
      type: first(query, 'type'),
    };
  }

  const tokenHash = first(query, 'token_hash');
  const otpType = asOtpType(first(query, 'type'));
  if (tokenHash && otpType) {
    return { kind: 'otp', tokenHash, type: otpType };
  }

  return { kind: 'ignored' };
}
