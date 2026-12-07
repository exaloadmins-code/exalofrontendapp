import type { StringStore } from '@/auth/chunkedSecureStorage';

const PENDING_KEY = 'exalo.pending-parent-name';

export type PendingDisplayName = {
  email: string;
  displayName: string;
};

export async function savePendingDisplayName(
  store: StringStore,
  email: string,
  displayName: string,
): Promise<void> {
  const payload: PendingDisplayName = {
    email: email.trim().toLowerCase(),
    displayName: displayName.trim(),
  };
  await store.setItem(PENDING_KEY, JSON.stringify(payload));
}

export async function readPendingDisplayName(
  store: StringStore,
): Promise<PendingDisplayName | null> {
  const raw = await store.getItem(PENDING_KEY);
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<PendingDisplayName>;
    if (typeof parsed.email !== 'string' || typeof parsed.displayName !== 'string') {
      return null;
    }
    if (!parsed.email.trim() || !parsed.displayName.trim()) {
      return null;
    }
    return { email: parsed.email, displayName: parsed.displayName };
  } catch {
    return null;
  }
}

export async function clearPendingDisplayName(store: StringStore): Promise<void> {
  await store.removeItem(PENDING_KEY);
}
