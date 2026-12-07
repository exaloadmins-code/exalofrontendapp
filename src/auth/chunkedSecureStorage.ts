/**
 * Chunked string storage for native sessions.
 *
 * Expo SecureStore values can be rejected above about 2048 bytes. A Supabase
 * session (access token + refresh token) can exceed that, so the session is
 * split into chunks that each stay in the secure store.
 *
 * There is no plaintext fallback. If a chunk cannot be written, the error
 * propagates and the value is not copied into ordinary app storage.
 */

export type StringStore = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

/** Stay under the historical ~2048-byte SecureStore item limit for ASCII JWT text. */
export const SECURE_CHUNK_SIZE = 1800;

const COUNT_SUFFIX = '.count';

function countKey(key: string): string {
  return `${key}${COUNT_SUFFIX}`;
}

function partKey(key: string, index: number): string {
  return `${key}.${index}`;
}

export async function chunkedGet(
  store: StringStore,
  key: string,
): Promise<string | null> {
  const countRaw = await store.getItem(countKey(key));
  if (countRaw == null) {
    return null;
  }
  const count = Number(countRaw);
  if (!Number.isInteger(count) || count < 1) {
    return null;
  }
  let value = '';
  for (let index = 0; index < count; index += 1) {
    const part = await store.getItem(partKey(key, index));
    if (part == null) {
      return null;
    }
    value += part;
  }
  return value;
}

export async function chunkedRemove(store: StringStore, key: string): Promise<void> {
  const countRaw = await store.getItem(countKey(key));
  const count = Number(countRaw);
  if (Number.isInteger(count) && count > 0) {
    for (let index = 0; index < count; index += 1) {
      await store.removeItem(partKey(key, index));
    }
  }
  await store.removeItem(countKey(key));
}

export async function chunkedSet(
  store: StringStore,
  key: string,
  value: string,
  chunkSize = SECURE_CHUNK_SIZE,
): Promise<void> {
  if (!Number.isInteger(chunkSize) || chunkSize < 1) {
    throw new Error('Secure session chunk size must be a positive integer.');
  }
  const chunks: string[] = [];
  for (let index = 0; index < value.length; index += chunkSize) {
    chunks.push(value.slice(index, index + chunkSize));
  }
  if (chunks.length === 0) {
    chunks.push('');
  }
  await chunkedRemove(store, key);
  await store.setItem(countKey(key), String(chunks.length));
  for (let index = 0; index < chunks.length; index += 1) {
    await store.setItem(partKey(key, index), chunks[index]);
  }
}

/** Supabase auth storage adapter backed only by the provided string store. */
export function createChunkedStorage(store: StringStore, chunkSize = SECURE_CHUNK_SIZE) {
  return {
    getItem: (key: string) => chunkedGet(store, key),
    setItem: (key: string, value: string) => chunkedSet(store, key, value, chunkSize),
    removeItem: (key: string) => chunkedRemove(store, key),
  };
}
