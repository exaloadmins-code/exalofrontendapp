import 'react-native-url-polyfill/auto';
import '@/auth/installAuthCrypto';

import { AppState, Platform } from 'react-native';
import * as Linking from 'expo-linking';
import * as SecureStore from 'expo-secure-store';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getSupabasePublishableKey, getSupabaseUrl } from '@/config/env';
import { createChunkedStorage, type StringStore } from '@/auth/chunkedSecureStorage';
import { readMetadataDisplayName } from '@/auth/parentAccount';
import {
  createSessionManager,
  toManagedSession,
  type ManagedSession,
} from '@/auth/sessionManager';
import { setAuthTransport } from '@/services/api/authTransport';

const secureOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK,
};

function ignoreMissingKey(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /not found|could not be found|no such key|item with specified key/i.test(message);
}

const nativeSecureStore: StringStore = {
  getItem: (key) => SecureStore.getItemAsync(key, secureOptions),
  setItem: (key, value) => SecureStore.setItemAsync(key, value, secureOptions),
  removeItem: async (key) => {
    try {
      await SecureStore.deleteItemAsync(key, secureOptions);
    } catch (error) {
      if (!ignoreMissingKey(error)) {
        throw error;
      }
    }
  },
};

function createWebStore(): StringStore {
  return {
    async getItem(key) {
      if (typeof localStorage === 'undefined') {
        return null;
      }
      return localStorage.getItem(key);
    },
    async setItem(key, value) {
      if (typeof localStorage === 'undefined') {
        throw new Error('Browser session storage is unavailable.');
      }
      localStorage.setItem(key, value);
    },
    async removeItem(key) {
      if (typeof localStorage === 'undefined') {
        return;
      }
      localStorage.removeItem(key);
    },
  };
}

function createSessionStorage() {
  if (Platform.OS === 'web') {
    return createWebStore();
  }
  return createChunkedStorage(nativeSecureStore);
}

let client: SupabaseClient | null = null;
let clientError: Error | null = null;
let appStateBound = false;

function bindLifecycle(supabase: SupabaseClient): void {
  if (appStateBound) {
    return;
  }
  appStateBound = true;
  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      void supabase.auth.startAutoRefresh();
    } else {
      void supabase.auth.stopAutoRefresh();
    }
  });
}

/** One Supabase client for the whole app. */
export function getSupabase(): SupabaseClient {
  if (client) {
    return client;
  }
  if (clientError) {
    throw clientError;
  }
  try {
    const supabase = createClient(getSupabaseUrl(), getSupabasePublishableKey(), {
      auth: {
        storage: createSessionStorage(),
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
        flowType: 'pkce',
      },
    });
    bindLifecycle(supabase);
    client = supabase;
    return supabase;
  } catch (error) {
    clientError =
      error instanceof Error ? error : new Error('Supabase client could not be created.');
    throw clientError;
  }
}

export function getPendingNameStore(): StringStore {
  if (Platform.OS === 'web') {
    return createWebStore();
  }
  return nativeSecureStore;
}

async function readCurrentSession(): Promise<ManagedSession | null> {
  const { data, error } = await getSupabase().auth.getSession();
  if (error) {
    return null;
  }
  return toManagedSession(data.session, readMetadataDisplayName);
}

export const sessionManager = createSessionManager({
  getSession: readCurrentSession,
  refreshSession: async () => {
    const { data, error } = await getSupabase().auth.refreshSession();
    if (error || !data.session) {
      return null;
    }
    return toManagedSession(data.session, readMetadataDisplayName);
  },
  signOut: async () => {
    const supabase = getSupabase();
    const { error } = await supabase.auth.signOut({ scope: 'global' });
    if (error) {
      await supabase.auth.signOut({ scope: 'local' });
    }
  },
});

async function readFreshAccessToken(): Promise<string | null> {
  const current = await sessionManager.restore();
  if (!current) {
    return null;
  }
  const now = Math.floor(Date.now() / 1000);
  if (current.expiresAt != null && current.expiresAt - now < 30) {
    const refreshed = await sessionManager.refresh();
    return refreshed?.accessToken ?? null;
  }
  return current.accessToken;
}

setAuthTransport({
  getAccessToken: readFreshAccessToken,
  refreshAccessToken: async () => {
    const refreshed = await sessionManager.refresh();
    return refreshed?.accessToken ?? null;
  },
  onSessionInvalid: () => {
    void sessionManager.signOut();
  },
});

/** Deep link Supabase will redirect to after email confirmation or recovery. */
export function getAuthRedirectUrl(): string {
  return Linking.createURL('/auth/callback');
}
