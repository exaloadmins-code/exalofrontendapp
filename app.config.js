/**
 * Static Expo config stays in app.json.
 * An EAS build evaluates this file in Node, where EAS_BUILD is set, and
 * refuses to continue when the public API URL is a local or LAN address.
 * Local Expo start does not set EAS_BUILD, so browser and emulator development
 * keeps using the local .env.
 */

const LOCAL_HOST =
  /^(localhost|127\.0\.0\.1|10\.0\.2\.2|.*\.local)$|^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;

function assertEasPublicEnv() {
  if (process.env.EAS_BUILD !== 'true') {
    return;
  }

  const supabase = (process.env.EXPO_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = (process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '').trim();
  const api = (process.env.EXPO_PUBLIC_API_URL || '').trim().replace(/\/+$/, '');

  if (!supabase.startsWith('https://')) {
    throw new Error(
      'EXPO_PUBLIC_SUPABASE_URL must be the hosted https project URL for an EAS build.',
    );
  }
  if (!key || /service_role|sb_secret_|supabase_secret/i.test(key)) {
    throw new Error(
      'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY must be the publishable key for an EAS build.',
    );
  }

  let hostname = '';
  try {
    hostname = new URL(api).hostname;
  } catch {
    hostname = '';
  }
  if (!api.startsWith('https://') || LOCAL_HOST.test(hostname)) {
    throw new Error(
      'EXPO_PUBLIC_API_URL must be the hosted https API origin for an EAS build.',
    );
  }
}

module.exports = ({ config }) => {
  assertEasPublicEnv();
  return config;
};
