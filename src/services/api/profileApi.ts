/**
 * Parent profile API. Child creation is AUTH-008 and is intentionally absent.
 */

import { buildBootstrapBody, parseParentProfile, type ParentProfile } from '@/auth/parentAccount';
import { apiRequest } from '@/services/api/http';

export type { ParentProfile };

export function getParentProfile(): Promise<ParentProfile> {
  return apiRequest<unknown>('/me').then(parseParentProfile);
}

export function bootstrapParent(displayName: string): Promise<ParentProfile> {
  return apiRequest<unknown>('/auth/bootstrap', {
    method: 'POST',
    body: JSON.stringify(buildBootstrapBody(displayName)),
  }).then(parseParentProfile);
}

export function updateParentDisplayName(displayName: string): Promise<ParentProfile> {
  return apiRequest<unknown>('/me', {
    method: 'PATCH',
    body: JSON.stringify(buildBootstrapBody(displayName)),
  }).then(parseParentProfile);
}
