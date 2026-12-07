/**
 * Child onboarding payload. Values come from the form the parent just finished.
 * Nothing is invented, and a device learner profile is not claimed.
 */

import { isApprovedAvatarId } from '@/constants/avatarCatalogue';
import { classifyApiFailure } from '@/services/api/apiFailure';
import { ApiError } from '@/services/api/http';

export const CHILD_YEAR_GROUPS = ['Year 4', 'Year 5', 'Year 6'] as const;
export type ChildYearGroup = (typeof CHILD_YEAR_GROUPS)[number];

export type ChildCreateBody = {
  display_name: string;
  year_group: ChildYearGroup;
  target_school_name?: string;
  avatar_id: string;
};

let submitInFlight = false;

export function beginChildSubmit(): boolean {
  if (submitInFlight) {
    return false;
  }
  submitInFlight = true;
  return true;
}

export function endChildSubmit(): void {
  submitInFlight = false;
}

export function resetChildSubmitForTests(): void {
  submitInFlight = false;
}

export function isChildYearGroup(value: string | null | undefined): value is ChildYearGroup {
  return CHILD_YEAR_GROUPS.some((year) => year === value);
}

export function buildChildCreatePayload(draft: {
  displayName: string | null;
  yearGroup: string | null;
  schoolName: string | null;
  avatarId: string | null;
}): ChildCreateBody {
  const displayName = draft.displayName?.trim() ?? '';
  if (!displayName) {
    throw new Error("Enter the child's name.");
  }
  if (!isChildYearGroup(draft.yearGroup)) {
    throw new Error('Choose Year 4, Year 5, or Year 6.');
  }
  const avatarId = draft.avatarId?.trim() ?? '';
  if (!isApprovedAvatarId(avatarId)) {
    throw new Error('Choose an avatar.');
  }
  const school = draft.schoolName?.trim() ?? '';
  return {
    display_name: displayName,
    year_group: draft.yearGroup,
    avatar_id: avatarId,
    ...(school ? { target_school_name: school } : {}),
  };
}

export function childActionMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 0) {
      return 'Could not reach Exalo. Try again.';
    }
    const kind = classifyApiFailure(error);
    if (kind === 'authentication') {
      return 'Sign in again to continue.';
    }
    if (kind === 'parent_disabled') {
      return 'This parent account is disabled.';
    }
    if (kind === 'child_archived') {
      return 'This child is archived. Choose an active child to keep learning.';
    }
    if (kind === 'inaccessible_resource') {
      return 'That child is no longer available. Choose another profile.';
    }
    if (error.status === 422) {
      return 'Check the child details and try again.';
    }
    return 'Something went wrong. Try again.';
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'Something went wrong. Try again.';
}
