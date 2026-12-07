/**
 * Parent bootstrap coordinator.
 *
 * GET /me is the source of an existing parent. POST /auth/bootstrap runs only
 * when the API reports parent_not_bootstrapped. A successful profile is never
 * rewritten on later logins. Display names are never invented, and this module
 * does not create or claim a child.
 */

import { ApiError } from '@/services/api/http';
import { classifyApiFailure } from '@/services/api/apiFailure';
import { normalizeDisplayName } from '@/auth/passwordPolicy';

export type ParentProfile = {
  id: number;
  displayName: string;
  status: 'active' | 'disabled';
  createdAt: string;
  updatedAt: string;
};

/** Identifies the signed-in parent for AUTH-008. The API still authorises from the JWT. */
export type AuthenticatedParentState = {
  parentId: number;
  displayName: string;
  status: 'active';
  authUserId: string;
  email: string | null;
};

export type ParentResolution =
  | { kind: 'active'; parent: ParentProfile; bootstrapped: boolean }
  | { kind: 'needs_display_name' }
  | { kind: 'disabled'; parent: ParentProfile | null };

export function buildBootstrapBody(displayName: string): { display_name: string } {
  const cleaned = normalizeDisplayName(displayName);
  if (!cleaned) {
    throw new Error('Display name is required.');
  }
  return { display_name: cleaned };
}

export function readMetadataDisplayName(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== 'object') {
    return null;
  }
  const value = (metadata as Record<string, unknown>).display_name;
  if (typeof value !== 'string') {
    return null;
  }
  return normalizeDisplayName(value);
}

export function chooseDisplayName(
  metadata: unknown,
  pending: { email: string; displayName: string } | null,
  sessionEmail: string | null,
): string | null {
  const fromMetadata = readMetadataDisplayName(metadata);
  if (fromMetadata) {
    return fromMetadata;
  }
  if (!pending || !sessionEmail) {
    return null;
  }
  if (pending.email.trim().toLowerCase() !== sessionEmail.trim().toLowerCase()) {
    return null;
  }
  return normalizeDisplayName(pending.displayName);
}

export function parseParentProfile(body: unknown): ParentProfile {
  if (!body || typeof body !== 'object') {
    throw new ApiError('The parent profile response was incomplete.', 0, body);
  }
  const record = body as Record<string, unknown>;
  const status = record.status;
  if (
    typeof record.id !== 'number' ||
    !Number.isInteger(record.id) ||
    typeof record.display_name !== 'string' ||
    (status !== 'active' && status !== 'disabled') ||
    typeof record.created_at !== 'string' ||
    typeof record.updated_at !== 'string'
  ) {
    throw new ApiError('The parent profile response was incomplete.', 0, body);
  }
  return {
    id: record.id,
    displayName: record.display_name,
    status,
    createdAt: record.created_at,
    updatedAt: record.updated_at,
  };
}

export async function ensureParentAccount(args: {
  displayName: string | null;
  getMe: () => Promise<ParentProfile>;
  bootstrap: (displayName: string) => Promise<ParentProfile>;
}): Promise<ParentResolution> {
  try {
    const parent = await args.getMe();
    if (parent.status === 'disabled') {
      return { kind: 'disabled', parent };
    }
    return { kind: 'active', parent, bootstrapped: false };
  } catch (error) {
    const failure = classifyApiFailure(error);
    if (failure === 'parent_disabled') {
      return { kind: 'disabled', parent: null };
    }
    if (failure !== 'parent_not_bootstrapped') {
      throw error;
    }
    const displayName = args.displayName ? normalizeDisplayName(args.displayName) : null;
    if (!displayName) {
      return { kind: 'needs_display_name' };
    }
    try {
      const parent = await args.bootstrap(displayName);
      if (parent.status === 'disabled') {
        return { kind: 'disabled', parent };
      }
      return { kind: 'active', parent, bootstrapped: true };
    } catch (bootstrapError) {
      if (classifyApiFailure(bootstrapError) === 'parent_disabled') {
        return { kind: 'disabled', parent: null };
      }
      throw bootstrapError;
    }
  }
}
