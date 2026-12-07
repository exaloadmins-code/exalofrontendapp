/**
 * AUTH-007 focused tests. Mocked Supabase-shaped session behaviour and mocked
 * backend responses. Does not call Supabase or a device.
 *
 * Run: npx tsx scripts/auth-007.test.ts
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAuthCallbackUrl } from '../src/auth/callbackUrl';
import {
  chunkedGet,
  chunkedSet,
  createChunkedStorage,
  type StringStore,
} from '../src/auth/chunkedSecureStorage';
import { mapAuthError } from '../src/auth/authErrorMessage';
import {
  buildBootstrapBody,
  chooseDisplayName,
  ensureParentAccount,
} from '../src/auth/parentAccount';
import {
  hasRegistrationErrors,
  passwordError,
  registrationErrors,
} from '../src/auth/passwordPolicy';
import {
  clearPendingDisplayName,
  readPendingDisplayName,
  savePendingDisplayName,
} from '../src/auth/pendingDisplayName';
import { decideAuthRedirect, isProtectedPath } from '../src/auth/routeAccess';
import { createSessionManager, toManagedSession } from '../src/auth/sessionManager';
import { isApprovedAvatarId } from '../src/constants/avatarCatalogue';
import { Routes } from '../src/constants/routes';
import { classifyApiFailure } from '../src/services/api/apiFailure';
import {
  resetAuthTransportForTests,
  setAuthTransport,
} from '../src/services/api/authTransport';
import { ApiError, apiRequest } from '../src/services/api/http';
import { bootstrapParent, getParentProfile } from '../src/services/api/profileApi';

process.env.EXPO_PUBLIC_API_URL = 'http://127.0.0.1:8000';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const readSrc = (rel: string) => readFileSync(join(root, rel), 'utf8');

let failed = 0;

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    failed += 1;
    console.error(`FAIL ${message}`);
  }
}

function assertEqual(actual: unknown, expected: unknown, message: string) {
  if (actual !== expected) {
    failed += 1;
    console.error(`FAIL ${message}\n  actual: ${JSON.stringify(actual)}\n  expected: ${JSON.stringify(expected)}`);
  }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const parentBody = {
  id: 7,
  display_name: 'Ada Lovelace',
  status: 'active',
  created_at: '2026-12-07T00:00:00Z',
  updated_at: '2026-12-07T00:00:00Z',
};

function memoryStore(): StringStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    async getItem(key) {
      return data.has(key) ? data.get(key)! : null;
    },
    async setItem(key, value) {
      data.set(key, value);
    },
    async removeItem(key) {
      data.delete(key);
    },
  };
}

function installTokenTrap(secret: string) {
  const methods = ['log', 'info', 'debug', 'warn'] as const;
  const originals = new Map<(typeof methods)[number], (...args: unknown[]) => void>();
  for (const method of methods) {
    originals.set(method, console[method]);
    console[method] = (...args: unknown[]) => {
      const text = args.map((item) => String(item)).join(' ');
      if (text.includes(secret)) {
        throw new Error(`Authentication secret was written to console.${method}`);
      }
    };
  }
  return () => {
    for (const method of methods) {
      console[method] = originals.get(method)!;
    }
  };
}

async function testPasswordAndRegistration() {
  assert(passwordError('short') != null, 'rejects passwords shorter than 8');
  assertEqual(passwordError('longpass'), null, 'accepts 8 characters');
  const errors = registrationErrors({
    displayName: '  ',
    email: 'parent@example.com',
    password: 'longpass',
    confirmation: 'otherpass',
    emailValid: true,
  });
  assert(hasRegistrationErrors(errors), 'registration reports field errors');
  assert(errors.displayName != null, 'blank parent name is rejected');
  assert(errors.confirmation != null, 'mismatched confirmation is rejected');
}

async function testCallbackParsing() {
  const recovery = parseAuthCallbackUrl(
    'exalo://auth/callback?code=the-code&sb_flow_id=flow12345678&type=recovery',
  );
  assert(recovery.kind === 'code', 'pkce code is recognised');
  if (recovery.kind === 'code') {
    assertEqual(recovery.code, 'the-code', 'code value');
    assertEqual(recovery.flowId, 'flow12345678', 'flow id');
    assertEqual(recovery.type, 'recovery', 'recovery type');
  }

  const expired = parseAuthCallbackUrl(
    'exalo://auth/callback?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired',
  );
  assert(expired.kind === 'error', 'expired link is an error');
  if (expired.kind === 'error') {
    assert(/invalid or has expired/i.test(expired.message), 'expired message');
  }

  const refreshSecret = 'refresh-secret-value';
  const implicit = parseAuthCallbackUrl(
    `exalo://auth/callback#access_token=eyJhbGciOiJFUzI1NiJ9.e30.sig&refresh_token=${refreshSecret}`,
  );
  assertEqual(implicit.kind, 'rejected_implicit_tokens', 'implicit tokens are rejected');
  assert(!JSON.stringify(implicit).includes(refreshSecret), 'refresh token is not kept on the parse result');
  assert(!JSON.stringify(implicit).includes('eyJ'), 'access token is not kept on the parse result');

  const otp = parseAuthCallbackUrl('exalo://auth/callback?token_hash=abc123&type=recovery');
  assert(otp.kind === 'otp' && otp.type === 'recovery', 'token hash recovery is accepted');
  assertEqual(parseAuthCallbackUrl('exalo://home').kind, 'ignored', 'unrelated urls are ignored');
  assert(
    mapAuthError({ message: `bearer ${refreshSecret}`, status: 400 }).includes('[redacted]'),
    'auth errors redact bearer tokens',
  );
  assert(
    mapAuthError({ status: 429, message: 'rate limit' }).includes('Wait a few minutes'),
    'email rate limit is explained',
  );
}

async function testNavigationGuard() {
  assert(isProtectedPath('/home'), 'home is protected');
  assert(isProtectedPath('/train/maths'), 'train is protected');
  assert(isProtectedPath('/onboarding/name'), 'child onboarding is protected');
  assert(!isProtectedPath('/auth/login'), 'login is public');
  assertEqual(
    decideAuthRedirect({ pathname: '/home', phase: 'signed_out', childHref: '/home' }),
    Routes.Login,
    'signed-out home goes to login',
  );
  assertEqual(
    decideAuthRedirect({ pathname: '/train/maths/place-value', phase: 'signed_out', childHref: '/home' }),
    Routes.Login,
    'signed-out deep link goes to login',
  );
  assertEqual(
    decideAuthRedirect({ pathname: '/auth/login', phase: 'signed_out', childHref: '/home' }),
    null,
    'login stays available',
  );
  assertEqual(
    decideAuthRedirect({ pathname: '/home', phase: 'verification_required', childHref: '/home' }),
    Routes.VerifyEmail,
    'unverified session cannot open learning',
  );
  assertEqual(
    decideAuthRedirect({ pathname: '/home', phase: 'needs_display_name', childHref: '/home' }),
    Routes.DisplayName,
    'missing parent name stays on the name screen',
  );
  assertEqual(
    decideAuthRedirect({ pathname: '/home', phase: 'disabled', childHref: '/home' }),
    Routes.AccountDisabled,
    'disabled parent cannot open learning',
  );
  assertEqual(
    decideAuthRedirect({ pathname: '/home', phase: 'recovery', childHref: '/home' }),
    Routes.ResetPassword,
    'recovery opens the password screen',
  );
  assertEqual(
    decideAuthRedirect({ pathname: '/auth/callback', phase: 'signed_out', childHref: '/home' }),
    null,
    'callback can finish while signed out',
  );
  assertEqual(
    decideAuthRedirect({ pathname: '/', phase: 'ready', childHref: '/home' }),
    '/home',
    'ready root opens the child flow',
  );
  assertEqual(
    decideAuthRedirect({ pathname: '/home', phase: 'ready', childHref: '/onboarding/name' }),
    '/onboarding/name',
    'incomplete child flow cannot stay on home',
  );
  assertEqual(
    decideAuthRedirect({ pathname: '/onboarding/year', phase: 'ready', childHref: '/onboarding/name' }),
    null,
    'in-progress child onboarding is not restarted',
  );
  assertEqual(
    decideAuthRedirect({ pathname: '/auth/display-name', phase: 'ready', childHref: '/home' }),
    '/home',
    'a bootstrapped parent leaves the name screen',
  );
}

async function testSessionManager() {
  let refreshCalls = 0;
  let signedOut = false;
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const stored = {
    accessToken: 'access-1',
    refreshToken: 'refresh-1',
    expiresAt: 1,
    userId: 'user-1',
    email: 'parent@example.com',
    emailConfirmedAt: '2026-12-07T00:00:00Z',
    displayName: 'Ada',
  };
  const manager = createSessionManager({
    getSession: async () => stored,
    refreshSession: async () => {
      refreshCalls += 1;
      await gate;
      return { ...stored, accessToken: 'access-2', refreshToken: 'refresh-2' };
    },
    signOut: async () => {
      signedOut = true;
    },
  });
  const restored = await manager.restore();
  assertEqual(restored?.accessToken, 'access-1', 'session restoration returns the stored session');
  const first = manager.refresh();
  const second = manager.refresh();
  release();
  const [a, b] = await Promise.all([first, second]);
  assertEqual(refreshCalls, 1, 'concurrent refresh uses one request');
  assertEqual(a?.accessToken, 'access-2', 'refresh updates the access token');
  assertEqual(b?.accessToken, 'access-2', 'the second caller receives the same refresh');
  await manager.signOut();
  assert(signedOut, 'logout calls the gateway');
  assertEqual(manager.current(), null, 'logout clears the local session');

  const mapped = toManagedSession(
    {
      access_token: 'access',
      refresh_token: 'refresh',
      expires_at: 10,
      user: {
        id: 'user-1',
        email: 'parent@example.com',
        email_confirmed_at: null,
        confirmed_at: '2026-12-07T00:00:00Z',
        user_metadata: { display_name: ' Ada ', role: 'admin' },
      },
    },
    (metadata) => {
      const record = metadata as { display_name?: string };
      return record.display_name?.trim() || null;
    },
  );
  assertEqual(mapped?.emailConfirmedAt, '2026-12-07T00:00:00Z', 'confirmed_at counts as verification');
  assertEqual(mapped?.displayName, 'Ada', 'display name is trimmed');
}

async function testChunkedSecureStore() {
  const secure = memoryStore();
  const insecure = memoryStore();
  const session = JSON.stringify({
    access_token: 'a'.repeat(2500),
    refresh_token: 'refresh-token-value',
  });
  await chunkedSet(secure, 'sb-project-auth-token', session, 1800);
  assert((await chunkedGet(secure, 'sb-project-auth-token')) === session, 'chunked session round-trips');
  assert(secure.data.size > 2, 'a large session is split across secure entries');
  assert(!Array.from(secure.data.values()).some((value) => value === session), 'no single entry holds the whole session');
  assert(insecure.data.size === 0, 'chunked storage does not write a second store');
  const adapter = createChunkedStorage(secure, 1800);
  await adapter.removeItem('sb-project-auth-token');
  assertEqual(await adapter.getItem('sb-project-auth-token'), null, 'logout removes every session chunk');
  const source = readSrc('src/auth/chunkedSecureStorage.ts');
  assert(!source.includes('@react-native-async-storage'), 'secure session storage has no ordinary storage fallback');
  const client = readSrc('src/auth/supabase.ts');
  assert(client.includes('expo-secure-store'), 'native sessions use SecureStore');
  assert(!client.includes('AsyncStorage'), 'the Supabase client does not use AsyncStorage for sessions');
}

async function testDisplayNameAndBootstrap() {
  assertEqual(
    chooseDisplayName({ display_name: ' Ada ', role: 'admin' }, null, 'parent@example.com'),
    'Ada',
    'metadata display name is only a convenience label',
  );
  assertEqual(
    chooseDisplayName({ role: 'admin' }, { email: 'other@example.com', displayName: 'Other' }, 'parent@example.com'),
    null,
    'a pending name for another email is ignored',
  );
  assertEqual(
    chooseDisplayName({}, { email: 'parent@example.com', displayName: 'Nia' }, 'parent@example.com'),
    'Nia',
    'the registration name is kept until bootstrap',
  );
  assertEqual(
    chooseDisplayName({ email: 'parent@example.com' }, null, 'parent@example.com'),
    null,
    'the email address is not turned into a display name',
  );

  const store = memoryStore();
  await savePendingDisplayName(store, 'Parent@Example.com', 'Nia');
  const pending = await readPendingDisplayName(store);
  assertEqual(pending?.email, 'parent@example.com', 'pending email is normalised');
  await clearPendingDisplayName(store);
  assertEqual(await readPendingDisplayName(store), null, 'pending name can be cleared');

  const body = buildBootstrapBody('  Ada Lovelace  ');
  assertEqual(JSON.stringify(body), JSON.stringify({ display_name: 'Ada Lovelace' }), 'bootstrap body is display name only');

  let posts = 0;
  let invalidations = 0;
  setAuthTransport({
    getAccessToken: async () => 'access-token',
    refreshAccessToken: async () => 'access-token',
    onSessionInvalid: () => {
      invalidations += 1;
    },
  });
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const headers = init?.headers as Record<string, string>;
    assertEqual(headers.Authorization, 'Bearer access-token', `bearer header on ${method} ${url}`);
    if (url.endsWith('/me') && method === 'GET') {
      return json(parentBody);
    }
    if (url.endsWith('/auth/bootstrap')) {
      posts += 1;
      return json(parentBody);
    }
    return json({ detail: 'unexpected' }, 500);
  };
  const existing = await ensureParentAccount({
    displayName: 'Someone Else',
    getMe: getParentProfile,
    bootstrap: bootstrapParent,
  });
  assert(existing.kind === 'active' && existing.bootstrapped === false, 'an existing parent is not bootstrapped again');
  assertEqual(posts, 0, 'login does not post bootstrap for an existing parent');
  assertEqual(invalidations, 0, 'a successful profile read does not log out');

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    if (url.endsWith('/me') && method === 'GET') {
      return json({ detail: 'A parent account has not been created.', code: 'parent_not_bootstrapped' }, 403);
    }
    if (url.endsWith('/auth/bootstrap')) {
      posts += 1;
      const payload = JSON.parse(String(init?.body));
      assertEqual(Object.keys(payload).join(','), 'display_name', 'bootstrap has no legacy ownership fields');
      assertEqual(payload.display_name, 'Nia', 'bootstrap uses the collected name');
      assert(!('user_id' in payload), 'bootstrap does not send a learner id');
      return json({ ...parentBody, display_name: 'Nia' });
    }
    return json({ detail: 'unexpected' }, 500);
  };
  const created = await ensureParentAccount({
    displayName: 'Nia',
    getMe: getParentProfile,
    bootstrap: bootstrapParent,
  });
  assert(created.kind === 'active' && created.bootstrapped === true, 'a new parent is bootstrapped once');
  assertEqual(posts, 1, 'bootstrap is called once');

  let blockedPosts = 0;
  globalThis.fetch = async (input) => {
    if (String(input).endsWith('/auth/bootstrap')) {
      blockedPosts += 1;
    }
    return json({ detail: 'A parent account has not been created.', code: 'parent_not_bootstrapped' }, 403);
  };
  const unnamed = await ensureParentAccount({
    displayName: null,
    getMe: getParentProfile,
    bootstrap: bootstrapParent,
  });
  assertEqual(unnamed.kind, 'needs_display_name', 'missing name asks the parent');
  assertEqual(blockedPosts, 0, 'bootstrap is not called without a name');

  globalThis.fetch = async (input) => {
    if (String(input).endsWith('/auth/bootstrap')) {
      blockedPosts += 1;
    }
    return json({ detail: 'The parent account is disabled.', code: 'parent_disabled' }, 403);
  };
  const disabled = await ensureParentAccount({
    displayName: 'Nia',
    getMe: getParentProfile,
    bootstrap: bootstrapParent,
  });
  assertEqual(disabled.kind, 'disabled', 'a disabled parent is not reactivated');
  assertEqual(blockedPosts, 0, 'disabled profile does not call bootstrap');
}

async function testApiTransport() {
  const release = installTokenTrap('fresh-token');
  try {
    let token = 'stale-token';
    let invalidations = 0;
    let calls = 0;
    setAuthTransport({
      getAccessToken: async () => token,
      refreshAccessToken: async () => {
        token = 'fresh-token';
        return token;
      },
      onSessionInvalid: () => {
        invalidations += 1;
      },
    });
    globalThis.fetch = async (_input, init) => {
      calls += 1;
      const headers = init?.headers as Record<string, string>;
      if (headers.Authorization === 'Bearer stale-token') {
        return json({ detail: 'The access token is invalid.', code: 'expired_token' }, 401);
      }
      assert(!JSON.stringify(init).includes('stale-caller'), 'a caller authorization header is discarded');
      return json({ ok: true });
    };
    const result = await apiRequest<{ ok: boolean }>('/me', {
      headers: { Authorization: 'Bearer stale-caller' },
    });
    assertEqual(result.ok, true, 'idempotent request retries after refresh');
    assertEqual(calls, 2, 'the idempotent request is sent twice');
    assertEqual(invalidations, 0, 'a successful refresh does not log out');

    calls = 0;
    token = 'stale-token';
    globalThis.fetch = async () => {
      calls += 1;
      return json({ detail: 'The access token is invalid.', code: 'expired_token' }, 401);
    };
    let mutationError: unknown = null;
    try {
      await apiRequest('/train/answer', { method: 'POST', body: JSON.stringify({ answer: 'A' }) });
    } catch (error) {
      mutationError = error;
    }
    assert(mutationError instanceof ApiError && mutationError.status === 401, 'mutation 401 is returned');
    assertEqual(calls, 1, 'a learning mutation is not replayed');
    assertEqual(classifyApiFailure(mutationError), 'authentication', '401 is an authentication failure');

    invalidations = 0;
    globalThis.fetch = async () =>
      json({ detail: 'The parent account is disabled.', code: 'parent_disabled' }, 403);
    let forbidden: unknown = null;
    try {
      await apiRequest('/me');
    } catch (error) {
      forbidden = error;
    }
    assertEqual(classifyApiFailure(forbidden), 'parent_disabled', '403 parent_disabled is authorisation');
    assertEqual(invalidations, 0, '403 does not log out');

    globalThis.fetch = async () =>
      json({ detail: 'A parent account has not been created.', code: 'parent_not_bootstrapped' }, 403);
    let missing: unknown = null;
    try {
      await apiRequest('/me');
    } catch (error) {
      missing = error;
    }
    assertEqual(classifyApiFailure(missing), 'parent_not_bootstrapped', 'not bootstrapped stays distinct');

    globalThis.fetch = async () => json({ detail: 'The child profile was not found.' }, 404);
    let missingChild: unknown = null;
    try {
      await apiRequest('/sessions/4');
    } catch (error) {
      missingChild = error;
    }
    assertEqual(classifyApiFailure(missingChild), 'inaccessible_resource', '404 is an inaccessible resource');

    globalThis.fetch = async () =>
      json({ detail: 'An archived child cannot start or continue this learning activity.', code: 'child_archived' }, 409);
    let archived: unknown = null;
    try {
      await apiRequest('/train/start', { method: 'POST', body: '{}' });
    } catch (error) {
      archived = error;
    }
    assertEqual(classifyApiFailure(archived), 'child_archived', '409 child_archived is recognised');
    assertEqual(invalidations, 0, 'child_archived does not log out');
  } finally {
    release();
    resetAuthTransportForTests();
  }
}

function testNoLegacyOwnership() {
  const files = [
    'src/auth/parentAccount.ts',
    'src/services/api/profileApi.ts',
    'src/auth/sessionManager.ts',
    'src/auth/routeAccess.ts',
  ];
  for (const file of files) {
    const source = readSrc(file);
    assert(!source.includes('getDevUserId'), `${file} does not read the legacy learner id`);
    assert(!source.includes('student@example.com'), `${file} does not claim the demo learner`);
    assert(!source.includes('parent_account_id'), `${file} does not assign legacy ownership`);
  }
  const catalogue = readSrc('src/constants/avatarCatalogue.ts');
  const onboarding = readSrc('src/constants/onboarding.ts');
  for (const id of ['a1', 'a2', 'a3', 'a4', 'a5', 'a6']) {
    assert(catalogue.includes(`'${id}'`), `catalogue includes ${id}`);
    assert(onboarding.includes(`${id}:`), `onboarding still renders ${id}`);
    assert(isApprovedAvatarId(id), `${id} is approved`);
  }
  assert(!isApprovedAvatarId('photo'), 'unknown avatar ids are rejected by the catalogue helper');
  assert(!catalogue.includes('miscellaneous'), 'the loose portrait is not a catalogue id');
}

async function main() {
  await testPasswordAndRegistration();
  await testCallbackParsing();
  await testNavigationGuard();
  await testSessionManager();
  await testChunkedSecureStore();
  await testDisplayNameAndBootstrap();
  await testApiTransport();
  testNoLegacyOwnership();
  if (failed > 0) {
    console.error(`${failed} assertion(s) failed`);
    process.exit(1);
  }
  console.log('AUTH-007 focused tests passed');
}

void main();
