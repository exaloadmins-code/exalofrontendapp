/**
 * Loads the authenticated parent's children and keeps the active selection.
 * Selection is stored per parent and dropped on logout or account change.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '@/auth/AuthProvider';
import {
  beginChildSubmit,
  childActionMessage,
  endChildSubmit,
  type ChildCreateBody,
} from '@/auth/childDraft';
import {
  activeChildren,
  readPersistedChildId,
  resolveChildSelection,
  writePersistedChildId,
  type ChildGate,
  type ChildRecord,
  type KeyValueStore,
} from '@/auth/childSelection';
import { clearDeviceChildDraft } from '@/auth/deviceChildDraft';
import {
  setActiveLearningChild,
  setChildBlockedHandler,
} from '@/auth/learningContext';
import { releaseChildLearningState } from '@/auth/releaseChildLearningState';
import { archiveChild, createChild, listChildren, updateChild, type ChildUpdateBody } from '@/services/api/childApi';

type ChildContextValue = {
  gate: ChildGate;
  errorMessage: string | null;
  children: ChildRecord[];
  selected: ChildRecord | null;
  addingChild: boolean;
  refresh: () => Promise<void>;
  selectChild: (childProfileId: number) => Promise<void>;
  beginAddChild: () => void;
  cancelAddChild: () => void;
  createChild: (body: ChildCreateBody) => Promise<ChildRecord>;
  updateSelected: (patch: ChildUpdateBody) => Promise<ChildRecord>;
  archiveSelected: () => Promise<ChildRecord>;
};

const ChildContext = createContext<ChildContextValue | null>(null);

const childStore: KeyValueStore = {
  read: (key) => AsyncStorage.getItem(key),
  write: (key, value) => AsyncStorage.setItem(key, value),
  remove: (key) => AsyncStorage.removeItem(key),
};

export function ChildProvider({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const parentId =
    auth.phase === 'ready' && auth.authenticatedParent
      ? auth.authenticatedParent.authUserId
      : null;
  const [gate, setGate] = useState<ChildGate>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [childList, setChildList] = useState<ChildRecord[]>([]);
  const [selected, setSelected] = useState<ChildRecord | null>(null);
  const [addingChild, setAddingChild] = useState(false);
  const selectedIdRef = useRef<number | null>(null);
  const clearedDraftFor = useRef<string | null>(null);
  const parentIdRef = useRef<string | null>(null);
  const loadGeneration = useRef(0);

  const applySelection = useCallback((list: ChildRecord[], next: ChildRecord | null) => {
    const nextId = next?.child_profile_id ?? null;
    if (nextId !== selectedIdRef.current) {
      releaseChildLearningState();
    }
    selectedIdRef.current = nextId;
    setChildList(list);
    setSelected(next);
    setActiveLearningChild(
      next ? { id: next.child_profile_id, archived: next.archived } : null,
    );
  }, []);

  const load = useCallback(async (authUserId: string) => {
    const generation = loadGeneration.current + 1;
    loadGeneration.current = generation;
    setGate((current) => (current === 'ready' || current === 'choose' || current === 'create' ? current : 'loading'));
    setErrorMessage(null);
    try {
      const list = await listChildren();
      if (generation !== loadGeneration.current || parentIdRef.current !== authUserId) {
        return;
      }
      const persisted = await readPersistedChildId(childStore, authUserId);
      if (generation !== loadGeneration.current || parentIdRef.current !== authUserId) {
        return;
      }
      const decision = resolveChildSelection(list, persisted);
      if (decision.kind === 'selected') {
        await writePersistedChildId(childStore, authUserId, decision.child.child_profile_id);
        if (generation !== loadGeneration.current) {
          return;
        }
        applySelection(list, decision.child);
        setGate('ready');
        return;
      }
      if (persisted != null) {
        await writePersistedChildId(childStore, authUserId, null);
      }
      if (generation !== loadGeneration.current) {
        return;
      }
      applySelection(list, null);
      if (decision.kind === 'create' && clearedDraftFor.current !== authUserId) {
        clearedDraftFor.current = authUserId;
        clearDeviceChildDraft();
      }
      setGate(decision.kind);
    } catch (error) {
      if (generation !== loadGeneration.current) {
        return;
      }
      setErrorMessage(childActionMessage(error));
      setGate('error');
    }
  }, [applySelection]);

  useEffect(() => {
    const previous = parentIdRef.current;
    if (previous && previous !== parentId) {
      void writePersistedChildId(childStore, previous, null);
      void AsyncStorage.removeItem('@exalo/streak_state');
      releaseChildLearningState();
      selectedIdRef.current = null;
      setSelected(null);
      setChildList([]);
      setActiveLearningChild(null);
      setAddingChild(false);
    }
    parentIdRef.current = parentId;
    if (!parentId) {
      setGate('idle');
      setErrorMessage(null);
      return;
    }
    void load(parentId);
  }, [load, parentId]);

  useEffect(() => {
    setChildBlockedHandler(() => {
      const current = parentIdRef.current;
      if (current) {
        void load(current);
      }
    });
    return () => setChildBlockedHandler(null);
  }, [load]);

  const selectChild = useCallback(async (childProfileId: number) => {
    const match = activeChildren(childList).find(
      (child) => child.child_profile_id === childProfileId,
    );
    if (!match || !parentId) {
      return;
    }
    applySelection(childList, match);
    await writePersistedChildId(childStore, parentId, match.child_profile_id);
    setAddingChild(false);
    setGate('ready');
  }, [applySelection, childList, parentId]);

  const createFromDraft = useCallback(async (body: ChildCreateBody) => {
    if (!parentId) {
      throw new Error('Sign in again to continue.');
    }
    if (!beginChildSubmit()) {
      throw new Error('Child creation is already in progress.');
    }
    try {
      const created = await createChild(body);
      const list = [...childList.filter((child) => child.child_profile_id !== created.child_profile_id), created];
      applySelection(list, created);
      await writePersistedChildId(childStore, parentId, created.child_profile_id);
      setAddingChild(false);
      setGate('ready');
      return created;
    } finally {
      endChildSubmit();
    }
  }, [applySelection, childList, parentId]);

  const updateSelected = useCallback(async (patch: ChildUpdateBody) => {
    if (!selected || selected.archived) {
      throw new Error('Choose an active child before editing.');
    }
    const saved = await updateChild(selected.child_profile_id, patch);
    const list = childList.map((child) =>
      child.child_profile_id === saved.child_profile_id ? saved : child,
    );
    applySelection(list, saved.archived ? null : saved);
    if (!saved.archived && parentId) {
      await writePersistedChildId(childStore, parentId, saved.child_profile_id);
      setGate('ready');
    }
    return saved;
  }, [applySelection, childList, parentId, selected]);

  const archiveSelected = useCallback(async () => {
    if (!selected || !parentId) {
      throw new Error('Choose a child before archiving.');
    }
    const saved = await archiveChild(selected.child_profile_id);
    const list = childList.map((child) =>
      child.child_profile_id === saved.child_profile_id ? saved : child,
    );
    const decision = resolveChildSelection(list, null);
    const next = decision.kind === 'selected' ? decision.child : null;
    applySelection(list, next);
    await writePersistedChildId(childStore, parentId, next?.child_profile_id ?? null);
    setAddingChild(false);
    setGate(decision.kind === 'selected' ? 'ready' : decision.kind);
    return saved;
  }, [applySelection, childList, parentId, selected]);

  const value = useMemo<ChildContextValue>(() => ({
    gate,
    errorMessage,
    children: childList,
    selected,
    addingChild,
    refresh: async () => {
      if (parentId) {
        await load(parentId);
      }
    },
    selectChild,
    beginAddChild: () => {
      clearDeviceChildDraft();
      setAddingChild(true);
    },
    cancelAddChild: () => setAddingChild(false),
    createChild: createFromDraft,
    updateSelected,
    archiveSelected,
  }), [
    addingChild,
    archiveSelected,
    childList,
    createFromDraft,
    errorMessage,
    gate,
    load,
    parentId,
    selectChild,
    selected,
    updateSelected,
  ]);

  return <ChildContext.Provider value={value}>{children}</ChildContext.Provider>;
}

export function useChild(): ChildContextValue {
  const value = useContext(ChildContext);
  if (!value) {
    throw new Error('useChild must be used within ChildProvider');
  }
  return value;
}
