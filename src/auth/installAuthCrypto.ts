/**
 * PKCE S256 needs WebCrypto (`crypto.getRandomValues` and `crypto.subtle.digest`).
 * Hermes does not always provide `crypto.subtle`, and Supabase then falls back
 * to the weaker `plain` code challenge. Install SHA-256 via expo-crypto first.
 */
import * as ExpoCrypto from 'expo-crypto';

type MutableCrypto = Crypto & {
  subtle?: SubtleCrypto;
  getRandomValues?: <T extends ArrayBufferView>(array: T) => T;
};

function bytesOf(data: BufferSource): Uint8Array {
  if (data instanceof ArrayBuffer) {
    return new Uint8Array(data);
  }
  return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
}

function installBtoa(): void {
  if (typeof globalThis.btoa === 'function') {
    return;
  }
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  globalThis.btoa = (value: string) => {
    let output = '';
    for (let index = 0; index < value.length; index += 3) {
      const a = value.charCodeAt(index);
      const b = index + 1 < value.length ? value.charCodeAt(index + 1) : 0;
      const c = index + 2 < value.length ? value.charCodeAt(index + 2) : 0;
      const triple = (a << 16) | (b << 8) | c;
      output += alphabet[(triple >> 18) & 63];
      output += alphabet[(triple >> 12) & 63];
      output += index + 1 < value.length ? alphabet[(triple >> 6) & 63] : '=';
      output += index + 2 < value.length ? alphabet[triple & 63] : '=';
    }
    return output;
  };
}

export function installAuthCrypto(): void {
  installBtoa();
  const root = globalThis as typeof globalThis & { crypto?: MutableCrypto };
  if (!root.crypto) {
    root.crypto = {} as MutableCrypto;
  }
  const cryptoObj = root.crypto;
  if (typeof cryptoObj.getRandomValues !== 'function') {
    cryptoObj.getRandomValues = (<T extends ArrayBufferView>(array: T) => {
      const bytes = ExpoCrypto.getRandomBytes(array.byteLength);
      new Uint8Array(array.buffer, array.byteOffset, array.byteLength).set(bytes);
      return array;
    }) as MutableCrypto['getRandomValues'];
  }
  if (!cryptoObj.subtle || typeof cryptoObj.subtle.digest !== 'function') {
    const subtle = {
      async digest(algorithm: AlgorithmIdentifier, data: BufferSource): Promise<ArrayBuffer> {
        const name = typeof algorithm === 'string' ? algorithm : algorithm.name;
        if (name !== 'SHA-256') {
          throw new Error(`Unsupported digest ${name}`);
        }
        const view = bytesOf(data);
        const buffer = new ArrayBuffer(view.byteLength);
        new Uint8Array(buffer).set(view);
        return ExpoCrypto.digest(ExpoCrypto.CryptoDigestAlgorithm.SHA256, buffer);
      },
    };
    cryptoObj.subtle = subtle as SubtleCrypto;
  }
}

installAuthCrypto();
