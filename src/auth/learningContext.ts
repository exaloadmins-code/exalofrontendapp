/**
 * Selected-child token for learning starts, plus a generation counter so a
 * response for the previous child cannot update the next child's screen.
 */

import { classifyApiFailure } from '@/services/api/apiFailure';

export class StaleChildResponseError extends Error {
  constructor() {
    super('The selected child changed before this response arrived.');
    this.name = 'StaleChildResponseError';
  }
}

export function isStaleChildResponse(error: unknown): boolean {
  return error instanceof StaleChildResponseError;
}

type ActiveChild = { id: number; archived: boolean };

let epoch = 0;
let active: ActiveChild | null = null;
let onBlocked: (() => void) | null = null;

export function learningEpoch(): number {
  return epoch;
}

export function advanceLearningEpoch(): number {
  epoch += 1;
  return epoch;
}

export function assertCurrentEpoch(started: number): void {
  if (started !== epoch) {
    throw new StaleChildResponseError();
  }
}

export function setActiveLearningChild(child: ActiveChild | null): void {
  active = child;
}

export function requireActiveChildId(): number {
  if (!active || active.archived) {
    throw new Error('Choose an active child before starting learning.');
  }
  return active.id;
}

export function setChildBlockedHandler(handler: (() => void) | null): void {
  onBlocked = handler;
}

export function resetLearningContextForTests(): void {
  epoch = 0;
  active = null;
  onBlocked = null;
}

/**
 * Runs a learning start for the current active child.
 * A child switch while the request is in flight discards the response.
 * Archived and missing-child failures ask the app to refresh the child list.
 * The failed mutation is not sent again.
 */
export async function runForActiveChild<T>(
  work: (childProfileId: number) => Promise<T>,
): Promise<T> {
  const started = epoch;
  const childProfileId = requireActiveChildId();
  try {
    const result = await work(childProfileId);
    assertCurrentEpoch(started);
    return result;
  } catch (error) {
    if (epoch !== started) {
      throw new StaleChildResponseError();
    }
    const kind = classifyApiFailure(error);
    if (kind === 'child_archived' || kind === 'inaccessible_resource') {
      onBlocked?.();
    }
    throw error;
  }
}
