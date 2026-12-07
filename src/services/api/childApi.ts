/**
 * Parent-owned child profiles. Identity comes from the authenticated API.
 */

import type { ChildRecord } from '@/auth/childSelection';
import type { ChildCreateBody } from '@/auth/childDraft';
import { apiRequest } from '@/services/api/http';

export type ChildUpdateBody = {
  display_name?: string;
  year_group?: string;
  target_school_name?: string | null;
  avatar_id?: string | null;
};

export function listChildren(): Promise<ChildRecord[]> {
  return apiRequest<ChildRecord[]>('/me/children');
}

export function createChild(body: ChildCreateBody): Promise<ChildRecord> {
  return apiRequest<ChildRecord>('/me/children', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function updateChild(childProfileId: number, body: ChildUpdateBody): Promise<ChildRecord> {
  return apiRequest<ChildRecord>(`/me/children/${childProfileId}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}

export function archiveChild(childProfileId: number): Promise<ChildRecord> {
  return apiRequest<ChildRecord>(`/me/children/${childProfileId}/archive`, {
    method: 'POST',
  });
}
