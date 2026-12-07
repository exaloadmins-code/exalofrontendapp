/**
 * Single-flight session refresh and local session cleanup.
 * Tokens stay inside this object. Callers that only need routing use the
 * non-secret fields exposed by the auth provider.
 */

export type ManagedSession = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number | null;
  userId: string;
  email: string | null;
  emailConfirmedAt: string | null;
  displayName: string | null;
};

export type SessionGateway = {
  getSession: () => Promise<ManagedSession | null>;
  refreshSession: () => Promise<ManagedSession | null>;
  signOut: () => Promise<void>;
};

export type RawAuthUser = {
  id?: string;
  email?: string | null;
  email_confirmed_at?: string | null;
  confirmed_at?: string | null;
  user_metadata?: unknown;
};

export type RawAuthSession = {
  access_token?: string;
  refresh_token?: string;
  expires_at?: number | null;
  user?: RawAuthUser | null;
};

export function toManagedSession(
  session: RawAuthSession | null | undefined,
  readDisplayName: (metadata: unknown) => string | null,
): ManagedSession | null {
  if (!session?.access_token || !session.refresh_token || !session.user?.id) {
    return null;
  }
  return {
    accessToken: session.access_token,
    refreshToken: session.refresh_token,
    expiresAt: session.expires_at ?? null,
    userId: session.user.id,
    email: session.user.email ?? null,
    emailConfirmedAt: session.user.email_confirmed_at ?? session.user.confirmed_at ?? null,
    displayName: readDisplayName(session.user.user_metadata),
  };
}

export function isVerifiedSession(session: ManagedSession | null): boolean {
  return Boolean(session?.emailConfirmedAt);
}

export function createSessionManager(gateway: SessionGateway) {
  let current: ManagedSession | null = null;
  let refreshFlight: Promise<ManagedSession | null> | null = null;

  return {
    current(): ManagedSession | null {
      return current;
    },
    async restore(): Promise<ManagedSession | null> {
      current = await gateway.getSession();
      return current;
    },
    refresh(): Promise<ManagedSession | null> {
      if (!refreshFlight) {
        refreshFlight = (async () => {
          try {
            const next = await gateway.refreshSession();
            current = next;
            return next;
          } catch {
            current = null;
            return null;
          } finally {
            refreshFlight = null;
          }
        })();
      }
      return refreshFlight;
    },
    async signOut(): Promise<void> {
      await gateway.signOut();
      current = null;
    },
    replace(session: ManagedSession | null): void {
      current = session;
    },
  };
}
