/**
 * Authenticated API transport.
 * The token is read at request time. Callers cannot pass a cached Authorization header.
 */

export type AuthTransport = {
  getAccessToken: () => Promise<string | null>;
  /** Returns the new access token, or null when refresh fails. Must be single-flight. */
  refreshAccessToken: () => Promise<string | null>;
  onSessionInvalid?: () => void;
};

const emptyTransport: AuthTransport = {
  getAccessToken: async () => null,
  refreshAccessToken: async () => null,
};

let transport: AuthTransport = emptyTransport;

export function setAuthTransport(next: AuthTransport): void {
  transport = next;
}

export function getAuthTransport(): AuthTransport {
  return transport;
}

export function resetAuthTransportForTests(): void {
  transport = emptyTransport;
}
