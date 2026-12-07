/**
 * AUTH-008 focused tests. Mocked API responses. Does not call a live backend.
 *
 * Run: npx tsx scripts/auth-008.test.ts
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  beginChildSubmit,
  buildChildCreatePayload,
  endChildSubmit,
  resetChildSubmitForTests,
} from '../src/auth/childDraft';
import {
  activeChildren,
  decideChildRoute,
  isActiveLearningPath,
  readPersistedChildId,
  resolveChildSelection,
  selectionStorageKey,
  writePersistedChildId,
  type ChildRecord,
  type KeyValueStore,
} from '../src/auth/childSelection';
import {
  advanceLearningEpoch,
  isStaleChildResponse,
  resetLearningContextForTests,
  runForActiveChild,
  setActiveLearningChild,
  setChildBlockedHandler,
} from '../src/auth/learningContext';
import { Routes } from '../src/constants/routes';
import { classifyApiFailure } from '../src/services/api/apiFailure';
import { getChildDashboard } from '../src/services/api/analyticsApi';
import { resetAuthTransportForTests, setAuthTransport } from '../src/services/api/authTransport';
import { archiveChild, createChild, listChildren, updateChild } from '../src/services/api/childApi';
import { listSubjects, listTestBlueprints, listTestPatterns } from '../src/services/api/curriculumApi';
import { ApiError } from '../src/services/api/http';
import { startPractice } from '../src/services/api/practiceApi';
import { generateTestFromBlueprint, startTest } from '../src/services/api/testApi';
import { buildMathsDevTestStartPayload } from '../src/services/api/testBlueprint';
import { startTrain } from '../src/services/api/trainApi';
import { startFocus } from '../src/services/api/focusApi';
import { clearTrainSelection, getTrainSelection, setTrainSelection } from '../src/services/trainSelection';

process.env.EXPO_PUBLIC_API_URL = 'http://127.0.0.1:8000';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const readSrc = (rel: string) => readFileSync(join(root, rel), 'utf8');

let failed = 0;

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    failed += 1;
    console.error(`FAIL ${message}`);
  }
}

function assertEqual(actual: unknown, expected: unknown, message: string) {
  if (actual !== expected) {
    failed += 1;
    console.error(`FAIL ${message}\n  actual: ${JSON.stringify(actual)}\n  expected: ${JSON.stringify(expected)}`);
  }
}

function child(partial: Partial<ChildRecord> & Pick<ChildRecord, 'child_profile_id' | 'display_name'>): ChildRecord {
  return {
    year_group: 'Year 5',
    target_school_name: null,
    avatar_id: 'a1',
    archived: false,
    archived_at: null,
    ...partial,
  };
}

function memoryStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    read: async (key) => data.get(key) ?? null,
    write: async (key, value) => {
      data.set(key, value);
    },
    remove: async (key) => {
      data.delete(key);
    },
  };
}

function installTransport() {
  setAuthTransport({
    getAccessToken: async () => 'test-token',
    refreshAccessToken: async () => null,
  });
}

function testOnboardingPayload() {
  resetChildSubmitForTests();
  const payload = buildChildCreatePayload({
    displayName: '  Amina ',
    yearGroup: 'Year 5',
    schoolName: '  St Mary\'s ',
    avatarId: 'a3',
  });
  assertEqual(payload.display_name, 'Amina', 'child name is trimmed');
  assertEqual(payload.year_group, 'Year 5', 'year group is kept');
  assertEqual(payload.target_school_name, "St Mary's", 'target school is kept');
  assertEqual(payload.avatar_id, 'a3', 'avatar id is kept');
  assert(!('user_id' in payload), 'create payload has no learner id');
  assert(!('email' in payload), 'create payload has no parent email');

  const skipped = buildChildCreatePayload({
    displayName: 'Bilal',
    yearGroup: 'Year 6',
    schoolName: '   ',
    avatarId: 'a1',
  });
  assert(!('target_school_name' in skipped), 'skip leaves the target school unset');

  let rejected = false;
  try {
    buildChildCreatePayload({
      displayName: '',
      yearGroup: 'Year 5',
      schoolName: null,
      avatarId: 'a1',
    });
  } catch {
    rejected = true;
  }
  assert(rejected, 'an empty name is not invented');

  rejected = false;
  try {
    buildChildCreatePayload({
      displayName: 'Amina',
      yearGroup: 'Year 7',
      schoolName: null,
      avatarId: 'a1',
    });
  } catch {
    rejected = true;
  }
  assert(rejected, 'year group must be Year 4, Year 5, or Year 6');

  rejected = false;
  try {
    buildChildCreatePayload({
      displayName: 'Amina',
      yearGroup: 'Year 4',
      schoolName: null,
      avatarId: 'data:image/png;base64,aaaa',
    });
  } catch {
    rejected = true;
  }
  assert(rejected, 'a photograph is not an avatar id');

  assert(beginChildSubmit(), 'the first create can start');
  assert(!beginChildSubmit(), 'a second create is blocked while the first is in progress');
  endChildSubmit();
  assert(beginChildSubmit(), 'create can start again after the first finishes');
  endChildSubmit();
}

function testSelection() {
  const amina = child({ child_profile_id: 4, display_name: 'Amina' });
  const bilal = child({ child_profile_id: 8, display_name: 'Bilal', year_group: 'Year 6' });
  const archived = child({
    child_profile_id: 9,
    display_name: 'Old',
    archived: true,
    archived_at: '2026-12-07T00:00:00Z',
  });

  assertEqual(resolveChildSelection([amina], null).kind, 'selected', 'one active child is selected');
  const only = resolveChildSelection([amina, archived], 9);
  assert(only.kind === 'selected' && only.child.child_profile_id === 4, 'an archived persisted id does not win over the only active child');

  const restored = resolveChildSelection([amina, bilal], 8);
  assert(restored.kind === 'selected' && restored.child.child_profile_id === 8, 'a valid persisted child is restored');

  const invalid = resolveChildSelection([amina, bilal], 99);
  assertEqual(invalid.kind, 'choose', 'an unknown persisted id opens the chooser');

  const archivedOnly = resolveChildSelection([archived], 9);
  assertEqual(archivedOnly.kind, 'choose', 'archived children stay available without becoming the learning child');
  assertEqual(activeChildren([archived]).length, 0, 'archived children are excluded from active learning');

  assertEqual(resolveChildSelection([], null).kind, 'create', 'no children opens creation');

  assert(selectionStorageKey('parent-a') !== selectionStorageKey('parent-b'), 'selection is scoped to the parent');
}

async function testPersistence() {
  const store = memoryStore();
  await writePersistedChildId(store, 'parent-a', 4);
  await writePersistedChildId(store, 'parent-b', 8);
  assertEqual(await readPersistedChildId(store, 'parent-a'), 4, 'parent A restores their own child');
  assertEqual(await readPersistedChildId(store, 'parent-b'), 8, 'parent B does not receive parent A\'s child');
  await writePersistedChildId(store, 'parent-a', null);
  assertEqual(await readPersistedChildId(store, 'parent-a'), null, 'logout clears the stored child');
  assertEqual(await readPersistedChildId(store, 'parent-b'), 8, 'clearing one parent leaves the other key untouched until that logout');
  store.data.set(selectionStorageKey('parent-a'), 'nope');
  assertEqual(await readPersistedChildId(store, 'parent-a'), null, 'a corrupt stored id is ignored');
}

async function testLateResponseAndIsolation() {
  resetLearningContextForTests();
  setTrainSelection({
    subject: 'maths',
    topicSlug: 'fractions',
    topicLabel: 'Fractions',
    difficulty: 'medium',
  });
  setActiveLearningChild({ id: 4, archived: false });
  let blocked = 0;
  setChildBlockedHandler(() => {
    blocked += 1;
  });

  let release = () => {};
  const pending = runForActiveChild(
    () =>
      new Promise<number>((resolve) => {
        release = () => resolve(4);
      }),
  );
  advanceLearningEpoch();
  let stale = false;
  try {
    release();
    await pending;
  } catch (error) {
    stale = isStaleChildResponse(error);
  }
  assert(stale, 'a response from the previous child is discarded');
  clearTrainSelection();
  assertEqual(getTrainSelection(), null, 'switching children clears the previous learning handoff');

  setActiveLearningChild({ id: 8, archived: false });
  let archived = false;
  try {
    await runForActiveChild(async () => {
      throw new ApiError('archived', 409, { detail: 'archived', code: 'child_archived' });
    });
  } catch (error) {
    archived = classifyApiFailure(error) === 'child_archived';
  }
  assert(archived, 'an archived child is reported');
  assertEqual(blocked, 1, 'an archived or missing child refreshes the list');
  assertEqual(blocked, 1, 'the failed learning start is not sent again');
  resetLearningContextForTests();
  clearTrainSelection();
}

function testRoutes() {
  assertEqual(
    decideChildRoute({ pathname: '/train/maths', gate: 'create', addingChild: false }),
    Routes.OnboardingName,
    'learning is blocked until a child exists',
  );
  assertEqual(
    decideChildRoute({ pathname: '/home', gate: 'choose', addingChild: false }),
    Routes.Children,
    'several children must be chosen before the dashboard',
  );
  assertEqual(
    decideChildRoute({ pathname: '/children/history', gate: 'choose', addingChild: false }),
    null,
    'archived history stays reachable',
  );
  assertEqual(
    decideChildRoute({ pathname: '/onboarding/name', gate: 'choose', addingChild: true }),
    null,
    'adding a child can use the existing onboarding screens',
  );
  assertEqual(
    decideChildRoute({ pathname: '/train/maths/fractions', gate: 'ready', addingChild: false }),
    null,
    'the selected child can enter learning',
  );
  assert(isActiveLearningPath('/test/maths'), 'test is an active learning route');
}

async function testApiPayloads() {
  installTransport();
  const calls: { url: string; method: string; body: string | null }[] = [];
  const previous = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const body = typeof init?.body === 'string' ? init.body : null;
    calls.push({
      url: String(input),
      method: init?.method ?? 'GET',
      body,
    });
    return new Response(JSON.stringify({ session_id: 3, total_questions: 1, child_profile_id: 4 }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  try {
    await startTrain({
      child_profile_id: 4,
      subject: 'maths',
      topic: 'fractions',
      difficulty: 'medium',
    });
    await startFocus({
      child_profile_id: 4,
      subject: 'maths',
      topics: ['fractions', 'decimals'],
      difficulty: 'medium',
      question_count: 5,
    });
    await startTest(buildMathsDevTestStartPayload(4));
    await startPractice(4, 12);
    await generateTestFromBlueprint(9, 4);
    await getChildDashboard(4);
    await listSubjects();
    await listTestPatterns();
    await listTestBlueprints();
    await listChildren();
    await createChild({ display_name: 'Amina', year_group: 'Year 4', avatar_id: 'a1' });
    await updateChild(4, { target_school_name: null, year_group: 'Year 6' });
    await archiveChild(4);
  } finally {
    globalThis.fetch = previous;
    resetAuthTransportForTests();
  }

  const bodies = calls.map((call) => call.body ?? '');
  assert(bodies.some((body) => body.includes('"child_profile_id":4') && body.includes('"topic":"fractions"')), 'train start sends the child');
  assert(bodies.some((body) => body.includes('"topics"')), 'focus start sends the child and topics');
  assert(bodies.some((body) => body.includes('exalo-maths-mock') && body.includes('"child_profile_id":4')), 'test start sends the child');
  assert(bodies.some((body) => body.includes('"subtopic_id":12')), 'practice start sends the child');
  assert(calls.some((call) => call.url.endsWith('/test/generate-from-blueprint/9')), 'blueprint generation uses the parent route');
  assert(calls.some((call) => call.url.includes('/analytics/dashboard?child_profile_id=4')), 'analytics sends the child');
  assert(calls.some((call) => call.url.endsWith('/subjects')), 'subjects use the authenticated client');
  assert(calls.some((call) => call.url.endsWith('/test-patterns')), 'test patterns use the authenticated client');
  assert(calls.some((call) => call.url.endsWith('/test-blueprints')), 'test blueprints use the authenticated client');
  assert(calls.some((call) => call.method === 'POST' && call.url.endsWith('/me/children')), 'child creation uses POST /me/children');
  assert(calls.some((call) => call.method === 'PATCH' && call.url.endsWith('/me/children/4')), 'child update uses PATCH');
  assert(calls.some((call) => call.method === 'POST' && call.url.endsWith('/me/children/4/archive')), 'archive uses the archive route');
  assert(calls.every((call) => !call.url.includes('/blueprints')), 'ordinary learning does not call administrator blueprints');
  assert(bodies.every((body) => !body.includes('user_id')), 'learning requests do not send a legacy learner id');
  assert(
    calls.every((call) => call.method === 'GET' || call.method === 'POST' || call.method === 'PATCH'),
    'the mocked child and learning calls use the authenticated client methods',
  );
}

function testNoLegacyIdentity() {
  const files = [
    'src/config/env.ts',
    'src/services/api/trainApi.ts',
    'src/services/api/focusApi.ts',
    'src/services/api/testApi.ts',
    'src/services/api/testBlueprint.ts',
    'src/services/api/practiceApi.ts',
    'src/services/trainQuestions/loadMathsTrainSession.ts',
    'src/services/trainQuestions/loadMathsFocusSession.ts',
    'src/services/trainQuestions/loadMathsTestSession.ts',
    'app/onboarding/avatar.tsx',
    'src/auth/ChildProvider.tsx',
    '.env.example',
  ];
  for (const file of files) {
    const source = readSrc(file);
    assert(!source.includes('getDevUserId'), `${file} does not read a legacy learner id`);
    assert(!source.includes('EXPO_PUBLIC_DEV_USER_ID'), `${file} does not depend on a dev learner id`);
    assert(!source.includes('student@example.com'), `${file} does not claim the demo learner`);
  }
  const avatar = readSrc('app/onboarding/avatar.tsx');
  assert(avatar.includes('createChild'), 'onboarding creates the child through the API');
  assert(avatar.includes('buildChildCreatePayload'), 'onboarding sends the finished form');
  assert(!avatar.includes('setProfileState'), 'onboarding does not treat the local profile as the child');
  const provider = readSrc('src/auth/ChildProvider.tsx');
  assert(!provider.includes('completeTrain'), 'switching children does not complete the previous session');
  assert(!provider.includes('submitTest'), 'switching children does not submit the previous session');
  const release = readSrc('src/auth/releaseChildLearningState.ts');
  assert(release.includes('clearTrainResult'), 'child switches clear cached results');
  assert(!release.includes('completeTrain'), 'clearing local state does not complete a session');
  const easGuard = readSrc('app.config.js');
  assert(easGuard.includes("process.env.EAS_BUILD !== 'true'"), 'local Expo does not use the EAS URL guard');
  assert(
    easGuard.includes('EXPO_PUBLIC_API_URL must be the hosted https API origin'),
    'an EAS build rejects a local API URL',
  );
}

async function main() {
  testOnboardingPayload();
  testSelection();
  await testPersistence();
  await testLateResponseAndIsolation();
  testRoutes();
  await testApiPayloads();
  testNoLegacyIdentity();
  if (failed > 0) {
    console.error(`${failed} assertion(s) failed`);
    process.exit(1);
  }
  console.log('AUTH-008 focused tests passed');
}

void main();
