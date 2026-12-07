import { ApiError } from '@/services/api/http';

export type ApiFailureKind =
  | 'authentication'
  | 'parent_not_bootstrapped'
  | 'parent_disabled'
  | 'inaccessible_resource'
  | 'child_archived'
  | 'other';

/**
 * Distinguish authentication failure from authorisation failure.
 * A 403 is not a reason to log out. parent_disabled and parent_not_bootstrapped
 * stay on their own codes. child_archived is a conflict (or a profile-edit 403),
 * not a missing session.
 */
export function classifyApiFailure(error: unknown): ApiFailureKind {
  if (!(error instanceof ApiError)) {
    return 'other';
  }
  if (error.status === 401) {
    return 'authentication';
  }
  if (error.status === 404) {
    return 'inaccessible_resource';
  }
  if (error.status === 403 && error.code === 'parent_not_bootstrapped') {
    return 'parent_not_bootstrapped';
  }
  if (error.status === 403 && error.code === 'parent_disabled') {
    return 'parent_disabled';
  }
  if (
    (error.status === 409 || error.status === 403) &&
    error.code === 'child_archived'
  ) {
    return 'child_archived';
  }
  return 'other';
}
