/**
 * Expo public env.
 *
 * EXPO_PUBLIC_* values are inlined by Metro only when referenced statically
 * (`process.env.EXPO_PUBLIC_FOO`), not through a dynamic lookup.
 * Do not hardcode machine IPs, service-role keys, or other secrets here.
 */

function requiredStatic(name: string, value: string | undefined): string {
  const trimmed = value?.trim() ?? '';
  if (!trimmed) {
    throw new Error(
      `${name} is not set. Add it to your local .env (see .env.example) and restart Expo.`,
    );
  }
  return trimmed;
}

/** Backend API origin, no trailing slash. Example: http://127.0.0.1:8000 */
export function getApiBaseUrl(): string {
  const url = requiredStatic('EXPO_PUBLIC_API_URL', process.env.EXPO_PUBLIC_API_URL).replace(
    /\/+$/,
    '',
  );
  if (!/^https?:\/\//i.test(url)) {
    throw new Error(
      `EXPO_PUBLIC_API_URL must be an absolute http(s) URL (got ${JSON.stringify(url)}).`,
    );
  }
  return url;
}

/** Supabase project URL. Example: https://<project-ref>.supabase.co */
export function getSupabaseUrl(): string {
  const url = requiredStatic(
    'EXPO_PUBLIC_SUPABASE_URL',
    process.env.EXPO_PUBLIC_SUPABASE_URL,
  ).replace(/\/+$/, '');
  if (!/^https:\/\//i.test(url)) {
    throw new Error(
      `EXPO_PUBLIC_SUPABASE_URL must be an absolute https URL (got ${JSON.stringify(url)}).`,
    );
  }
  return url;
}

/**
 * Supabase publishable (anon) key. This is the only Supabase API key the app may hold.
 * Service-role keys, secret keys, and JWT signing secrets are rejected.
 */
export function getSupabasePublishableKey(): string {
  const key = requiredStatic(
    'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
  if (/service_role|sb_secret_|supabase_secret/i.test(key)) {
    throw new Error(
      'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY must be the publishable key, not a secret or service-role key.',
    );
  }
  return key;
}
