/**
 * Pure child-selection rules. The backend child list is authoritative.
 * A persisted id is only a hint, and only for the same parent.
 */

import { normalizePath } from '@/auth/routeAccess';
import { Routes } from '@/constants/routes';

export type ChildGate = 'idle' | 'loading' | 'create' | 'choose' | 'ready' | 'error';

export type ChildRecord = {
  child_profile_id: number;
  display_name: string;
  year_group: string | null;
  target_school_name: string | null;
  avatar_id: string | null;
  archived: boolean;
  archived_at: string | null;
};

export function activeChildren<T extends { archived: boolean }>(children: T[]): T[] {
  return children.filter((child) => !child.archived);
}

export type SelectionDecision<T> =
  | { kind: 'create' }
  | { kind: 'choose' }
  | { kind: 'selected'; child: T };

/**
 * One active child is selected immediately.
 * Several active children restore a still-active persisted id, otherwise the parent chooses.
 * Archived children are never the active learning selection.
 * When every child is archived, the parent stays on the chooser so history remains reachable.
 */
export function resolveChildSelection<T extends { archived: boolean; child_profile_id: number }>(
  children: T[],
  persistedId: number | null,
): SelectionDecision<T> {
  const active = activeChildren(children);
  if (active.length === 0) {
    return children.length > 0 ? { kind: 'choose' } : { kind: 'create' };
  }
  if (active.length === 1) {
    return { kind: 'selected', child: active[0] };
  }
  const restored = active.find((child) => child.child_profile_id === persistedId);
  if (restored) {
    return { kind: 'selected', child: restored };
  }
  return { kind: 'choose' };
}

export function selectionStorageKey(parentAuthUserId: string): string {
  return `exalo.selected-child.${parentAuthUserId}`;
}

export type KeyValueStore = {
  read(key: string): Promise<string | null>;
  write(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
};

export async function readPersistedChildId(
  store: KeyValueStore,
  parentAuthUserId: string,
): Promise<number | null> {
  const raw = await store.read(selectionStorageKey(parentAuthUserId));
  if (!raw || !/^\d+$/.test(raw)) {
    return null;
  }
  const value = Number(raw);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

export async function writePersistedChildId(
  store: KeyValueStore,
  parentAuthUserId: string,
  childId: number | null,
): Promise<void> {
  const key = selectionStorageKey(parentAuthUserId);
  if (childId == null) {
    await store.remove(key);
    return;
  }
  await store.write(key, String(childId));
}

const LEARNING_PREFIXES = ['/home', '/journey', '/train', '/focus', '/test', '/maths'];

export function isActiveLearningPath(pathname: string | null | undefined): boolean {
  const path = normalizePath(pathname);
  return LEARNING_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

function isChildDraftPath(path: string): boolean {
  return (
    path === Routes.OnboardingName ||
    path === Routes.OnboardingYear ||
    path === Routes.OnboardingSchool ||
    path === Routes.OnboardingAvatar
  );
}

/**
 * Ready parents with an active child may open learning.
 * Creating or choosing a child cannot open learning, including from a restored route.
 * Archived history and the profile screen stay reachable.
 */
export function decideChildRoute(input: {
  pathname: string | null | undefined;
  gate: ChildGate;
  addingChild: boolean;
}): string | null {
  const path = normalizePath(input.pathname);
  if (input.gate === 'idle' || input.gate === 'loading' || input.gate === 'error') {
    return null;
  }
  if (path.startsWith('/auth/')) {
    return null;
  }
  if (input.gate === 'create') {
    if (isChildDraftPath(path) || path === Routes.Profile) {
      return null;
    }
    return Routes.OnboardingName;
  }
  if (input.gate === 'choose') {
    if (
      path === Routes.Children ||
      path === Routes.ChildHistory ||
      path === Routes.Profile ||
      (input.addingChild && isChildDraftPath(path))
    ) {
      return null;
    }
    return Routes.Children;
  }
  return null;
}
