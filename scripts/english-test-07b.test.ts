/**
 * EXALO-ENG-API-07B — English Test frontend checks.
 *
 * Behavioural cases call the subject-aware loader, gameplay adapter and
 * write queues against a mocked fetch. They do not start a real session.
 *
 * Source cases check screen wiring that cannot run without React Native.
 * Run: .\node_modules\.bin\tsx.cmd scripts/english-test-07b.test.ts
 */
// @ts-nocheck

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setAuthTransport } from '../src/services/api/authTransport';
import {
  advanceLearningEpoch,
  resetLearningContextForTests,
  setActiveLearningChild,
} from '../src/auth/learningContext';
import { isStaleChildResponse } from '../src/auth/learningContext';
import {
  buildMathsDevTestStartPayload,
  buildTestStartPayload,
  testDevBlueprintFor,
} from '../src/services/api/testBlueprint';
import { backendGameplayQuestionToRow } from '../src/services/trainQuestions/backendAdapter';
import { TrainAnswerWriteQueue } from '../src/services/trainQuestions/answerWriteQueue';
import { TestFlagWriteQueue } from '../src/services/trainQuestions/flagWriteQueue';
import {
  startMathsTestSession,
  startTestSession,
} from '../src/services/trainQuestions/loadMathsTestSession';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const readSrc = (rel) => readFileSync(join(root, rel), 'utf8');

let behavioural = 0;
let sourceChecks = 0;
function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
  behavioural += 1;
}
function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(
      `${message}\n  expected: ${JSON.stringify(expected)}\n  actual:   ${JSON.stringify(actual)}`,
    );
  }
  behavioural += 1;
}
function assertSource(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
  sourceChecks += 1;
}

process.env.EXPO_PUBLIC_API_URL = 'http://127.0.0.1:8000';
setAuthTransport({
  getAccessToken: async () => 'test-token',
  refreshAccessToken: async () => null,
});

const PASSAGE =
  'Read the passage.\nThe cat\'s "mat" was by the door.\n\nWhere was the mat?';
const PUNCTUATION = 'Which sentence is correct: "It\'s raining."';
const CLOZE = 'The missing word is ____ in the sentence.';
const ORDER = 'Order the words: sat / the / cat / mat / on / the';
const OPTIONS = ['mat', 'box', 'hill', 'pond'];

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function installFetch(handler) {
  const calls = [];
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    calls.push({ url, method, body });
    return handler({ url, method, body, calls });
  };
  return calls;
}

function resetChild() {
  resetLearningContextForTests();
  setActiveLearningChild({ id: 17, archived: false });
}

function startBody(code) {
  return {
    session_id: 880,
    total_questions: 20,
    time_limit_minutes: 5,
    started_at: '2026-12-12T10:00:00+00:00',
    expires_at: '2026-12-12T10:05:00+00:00',
    test_blueprint_code: code,
  };
}

function stemFor(number) {
  if (number === 1) return PUNCTUATION;
  if (number === 2) return PASSAGE;
  if (number === 3) return CLOZE;
  if (number === 4) return ORDER;
  return `Question ${number}.`;
}

function questionPayload(number) {
  return {
    question_number: number,
    total_questions: 20,
    stem: stemFor(number),
    options: [...OPTIONS],
    answered: false,
    selected_answer: null,
    flagged: number === 4,
    has_diagram: false,
  };
}

function paperFetch(code) {
  return installFetch(({ url, method }) => {
    if (method === 'POST' && url.endsWith('/test/start')) {
      return jsonResponse(200, startBody(code));
    }
    const match = url.match(/\/questions\/(\d+)$/);
    return jsonResponse(200, questionPayload(Number(match?.[1])));
  });
}

async function main() {
  // ── Behavioural: blueprint identity ──────────────────────────────
  {
    const maths = testDevBlueprintFor('maths');
    const english = testDevBlueprintFor('english');
    assertEqual(maths.code, 'exalo-maths-mock', 'Maths blueprint code');
    assertEqual(english.code, 'exalo-english-mock', 'English blueprint code');
    assertEqual(maths.version, 1, 'Maths version');
    assertEqual(english.version, 1, 'English version');
    assertEqual(maths.purpose, 'development', 'Maths purpose');
    assertEqual(english.purpose, 'development', 'English purpose');
    assertEqual(maths.expectedQuestionCount, 20, 'Maths expected count');
    assertEqual(english.expectedQuestionCount, 20, 'English expected count');
    assertEqual(maths.expectedDurationMinutes, 5, 'Maths expected duration');
    assertEqual(english.expectedDurationMinutes, 5, 'English expected duration');
    let rejected = false;
    try {
      testDevBlueprintFor('verbal');
    } catch (err) {
      rejected = err instanceof Error && /Unsupported Test subject/.test(err.message);
    }
    assert(rejected, 'unsupported subject is rejected');
    let emptyRejected = false;
    try {
      testDevBlueprintFor(null);
    } catch {
      emptyRejected = true;
    }
    assert(emptyRejected, 'null subject is rejected');
  }

  // ── Behavioural: payloads ────────────────────────────────────────
  {
    const maths = buildMathsDevTestStartPayload(17);
    const english = buildTestStartPayload('english', 17);
    const commonMaths = buildTestStartPayload('maths', 17);
    assertEqual(JSON.stringify(maths), JSON.stringify(commonMaths), 'Maths wrapper matches the common builder');
    assertEqual(maths.test_blueprint_code, 'exalo-maths-mock', 'Maths payload code');
    assertEqual(english.test_blueprint_code, 'exalo-english-mock', 'English payload code');
    assertEqual(maths.child_profile_id, 17, 'Maths child id');
    assertEqual(english.child_profile_id, 17, 'English child id');
    for (const payload of [maths, english]) {
      assertEqual(payload.test_blueprint_version, 1, 'version 1');
      assertEqual(payload.purpose, 'development', 'purpose development');
      assertEqual('number_of_questions' in payload, false, 'no frontend count');
      assertEqual('time_limit_minutes' in payload, false, 'no frontend duration');
      assertEqual('test_pattern_id' in payload, false, 'no legacy pattern id');
      assertEqual(
        JSON.stringify(Object.keys(payload).sort()),
        JSON.stringify([
          'child_profile_id',
          'purpose',
          'test_blueprint_code',
          'test_blueprint_version',
        ]),
        'payload fields',
      );
    }
  }

  // ── Behavioural: English paper ───────────────────────────────────
  {
    resetChild();
    const calls = paperFetch('exalo-english-mock');
    const loaded = await startTestSession({ subject: 'english' });
    const starts = calls.filter((call) => call.method === 'POST' && call.url.endsWith('/test/start'));
    assertEqual(starts.length, 1, 'one English start');
    assertEqual(starts[0].body.test_blueprint_code, 'exalo-english-mock', 'English start code');
    assertEqual(starts[0].body.child_profile_id, 17, 'English active child');
    assertEqual(loaded.sessionId, 880, 'English session id');
    assertEqual(loaded.totalQuestions, 20, 'English question count');
    assertEqual(loaded.timeLimitMinutes, 5, 'English duration from the response');
    assertEqual(loaded.expiresAt, '2026-12-12T10:05:00+00:00', 'backend expiry preserved');
    assert(Number.isFinite(loaded.expiresAtMs), 'expiry parses');
    assertEqual(loaded.subjectType, 'English', 'English gameplay metadata');
    assertEqual(loaded.questions.length, 20, 'complete English paper');
    const gets = calls.filter((call) => call.method === 'GET');
    assertEqual(gets.length, 20, 'questions 1 through 20');
    assert(
      gets.every((call, index) => call.url.endsWith(`/sessions/880/questions/${index + 1}`)),
      'English question order',
    );
    assertEqual(loaded.questions[1].Question_Text, PASSAGE, 'passage stem preserved');
    assert(loaded.questions[1].Question_Text.includes('\n'), 'line breaks preserved');
    assertEqual(loaded.questions[0].Question_Text, PUNCTUATION, 'punctuation stem preserved');
    assertEqual(loaded.questions[2].Question_Text, CLOZE, 'cloze stem preserved');
    assertEqual(loaded.questions[3].Question_Text, ORDER, 'sentence-order stem preserved');
    assertEqual(
      JSON.stringify(loaded.questions[1].backendOptions),
      JSON.stringify(OPTIONS),
      'option order preserved',
    );
    assertEqual(loaded.questions[0].Correct_Option, 'A', 'gameplay placeholder is not a revealed key');
    assertEqual(loaded.questions[0].Explanation, null, 'gameplay has no explanation');
    assertEqual(loaded.questions[0].backendQuestionNumber, 1, 'backend question number');
    assertEqual(loaded.initialFlags[3], true, 'backend flag seed');
    assertEqual(loaded.initialAnswers.every((answer) => answer == null), true, 'unanswered slots stay empty');
  }

  // ── Behavioural: Mathematics paper ───────────────────────────────
  {
    resetChild();
    const calls = paperFetch('exalo-maths-mock');
    const loaded = await startMathsTestSession({ subject: 'maths' });
    const starts = calls.filter((call) => call.method === 'POST');
    assertEqual(starts.length, 1, 'one Maths start');
    assertEqual(starts[0].body.test_blueprint_code, 'exalo-maths-mock', 'Maths start code unchanged');
    assertEqual(starts[0].body.test_blueprint_version, 1, 'Maths version');
    assertEqual(starts[0].body.purpose, 'development', 'Maths purpose');
    assertEqual(loaded.subjectType, 'Maths', 'Maths gameplay metadata');
    assertEqual(loaded.questions.length, 20, 'complete Maths paper');
    assertEqual(loaded.questions[0].backendOptions[0], 'mat', 'Maths option order');
    assertEqual(loaded.expiresAtMs, Date.parse('2026-12-12T10:05:00+00:00'), 'Maths deadline');
  }

  {
    resetChild();
    installFetch(() => jsonResponse(500, { detail: 'no' }));
    let rejected = false;
    try {
      await startMathsTestSession({ subject: 'english' });
    } catch (err) {
      rejected = err instanceof Error && /Maths-only/.test(err.message);
    }
    assert(rejected, 'Maths wrapper rejects English before a request');
  }

  // ── Behavioural: failures ────────────────────────────────────────
  {
    resetChild();
    const calls = installFetch(() =>
      jsonResponse(422, { detail: 'Insufficient unique questions for exact-quota blueprint' }),
    );
    let rejected = false;
    try {
      await startTestSession({ subject: 'english' });
    } catch {
      rejected = true;
    }
    assert(rejected, 'shortage start is rejected');
    assertEqual(calls.filter((call) => call.method === 'POST').length, 1, 'no replacement start after 422');
    assertEqual(calls.filter((call) => call.method === 'GET').length, 0, 'no question GET after 422');
  }

  {
    resetChild();
    const calls = installFetch(() =>
      jsonResponse(200, { ...startBody('exalo-english-mock'), total_questions: 45 }),
    );
    let rejected = false;
    try {
      await startTestSession({ subject: 'english' });
    } catch (err) {
      rejected = err instanceof Error && /development paper/.test(err.message);
    }
    assert(rejected, 'unexpected question count is rejected');
    assertEqual(calls.filter((call) => call.method === 'GET').length, 0, 'count mismatch does not load questions');
    assertEqual(calls.filter((call) => call.method === 'POST').length, 1, 'count mismatch does not start again');
  }

  {
    resetChild();
    const calls = installFetch(() =>
      jsonResponse(200, { ...startBody('exalo-english-mock'), time_limit_minutes: 45 }),
    );
    let rejected = false;
    try {
      await startTestSession({ subject: 'english' });
    } catch (err) {
      rejected = err instanceof Error && /development paper/.test(err.message);
    }
    assert(rejected, 'unexpected duration is rejected');
    assertEqual(calls.filter((call) => call.method === 'GET').length, 0, 'duration mismatch does not load questions');
    assertEqual(calls.filter((call) => call.method === 'POST').length, 1, 'duration mismatch does not start again');
  }

  {
    resetChild();
    installFetch(() =>
      jsonResponse(200, { ...startBody('exalo-english-mock'), session_id: 0 }),
    );
    let rejected = false;
    try {
      await startTestSession({ subject: 'english' });
    } catch (err) {
      rejected = err instanceof Error && /malformed/.test(err.message);
    }
    assert(rejected, 'invalid session id is rejected');
  }

  {
    resetChild();
    const calls = installFetch(() =>
      jsonResponse(200, { ...startBody('exalo-english-mock'), expires_at: 'not-a-deadline' }),
    );
    let rejected = false;
    try {
      await startTestSession({ subject: 'english' });
    } catch (err) {
      rejected = err instanceof Error && /expires_at/.test(err.message);
    }
    assert(rejected, 'unusable deadline is rejected');
    assertEqual(calls.filter((call) => call.method === 'GET').length, 0, 'bad deadline does not open a paper');
  }

  {
    resetChild();
    const calls = installFetch(({ url, method }) => {
      if (method === 'POST') {
        return jsonResponse(200, startBody('exalo-english-mock'));
      }
      const number = Number(url.match(/\/questions\/(\d+)$/)?.[1]);
      if (number === 3) {
        return jsonResponse(500, { detail: 'unavailable' });
      }
      return jsonResponse(200, questionPayload(number));
    });
    let rejected = false;
    try {
      await startTestSession({ subject: 'english' });
    } catch {
      rejected = true;
    }
    assert(rejected, 'question retrieval failure rejects the paper');
    assertEqual(calls.filter((call) => call.method === 'POST').length, 1, 'failed GET does not start another session');
  }

  {
    resetChild();
    installFetch(({ url, method }) => {
      if (method === 'POST') {
        return jsonResponse(200, startBody('exalo-english-mock'));
      }
      const number = Number(url.match(/\/questions\/(\d+)$/)?.[1]);
      if (number === 2) {
        advanceLearningEpoch();
      }
      return jsonResponse(200, questionPayload(number));
    });
    let stale = false;
    try {
      await startTestSession({ subject: 'english' });
    } catch (err) {
      stale = isStaleChildResponse(err);
    }
    assert(stale, 'obsolete child context is rejected');
  }

  // ── Behavioural: queues ──────────────────────────────────────────
  {
    resetChild();
    const calls = installFetch(() => jsonResponse(200, { saved: true, flagged: true }));
    const answers = TrainAnswerWriteQueue.forTest(880);
    await answers.enqueue(0, 'A', OPTIONS);
    await answers.enqueue(0, 'C', OPTIONS);
    await answers.drain();
    const answerPosts = calls.filter((call) => call.url.endsWith('/test/answer'));
    assertEqual(answerPosts.at(-1).body.selected_answer, 'hill', 'latest answer text is sent');
    assertEqual(answerPosts.at(-1).body.question_number, 1, 'answer uses backend question number');
    assertEqual(answerPosts.at(-1).body.session_id, 880, 'answer uses backend session id');
    const flags = new TestFlagWriteQueue(880);
    await flags.enqueue(3, true);
    await flags.enqueue(3, false);
    await flags.drain();
    const flagPosts = calls.filter((call) => call.url.endsWith('/test/flag'));
    assertEqual(flagPosts.at(-1).body.flagged, false, 'latest flag state is sent');
    assertEqual(flagPosts.at(-1).body.question_number, 4, 'flag uses backend question number');
  }

  // ── Behavioural: adapter does not invent correctness ─────────────
  {
    const row = backendGameplayQuestionToRow(
      {
        question_number: 2,
        total_questions: 20,
        stem: PASSAGE,
        options: OPTIONS,
        answered: false,
        selected_answer: null,
      },
      {
        subjectType: 'English',
        topicLabel: 'Test',
        bankDifficulty: 'Medium',
        sessionId: 880,
      },
    );
    assertEqual(row.Subject_Type, 'English', 'adapter subject');
    assertEqual(row.Explanation, null, 'adapter explanation stays empty');
    assertEqual(row.Correct_Option, 'A', 'adapter placeholder');
    assertEqual('is_correct' in row, false, 'adapter row has no is_correct field');
  }

  // ── Source wiring ────────────────────────────────────────────────
  {
    const screen = readSrc('app/test/[subject].tsx');
    const instructions = readSrc('src/components/test/TestInstructionsView.tsx');
    const constants = readSrc('src/constants/test.ts');
    const loader = readSrc('src/services/trainQuestions/loadMathsTestSession.ts');
    const bank = readSrc('src/services/trainQuestions/questionBank.ts');
    const trainLoader = readSrc('src/services/trainQuestions/loadTrainQuestions.ts');
    const player = readSrc('src/components/train/TrainQuizPlayer.tsx');
    assertSource(/startTestSession\(\{ subject \}\)/.test(screen), 'screen calls startTestSession');
    assertSource(!/loadTestQuestions/.test(screen), 'screen has no local Test loader');
    assertSource(!/TEST_DURATION_MS|Date\.now\(\) \+/.test(screen), 'screen has no local deadline');
    assertSource(!/buildTestResultSnapshot|finalizeLocalAttempt/.test(screen), 'screen has no local results');
    assertSource(/deferCorrectness/.test(screen), 'screen enables deferred correctness');
    assertSource(/setSessionEndsAtMs\(loaded\.expiresAtMs\)/.test(screen), 'screen uses backend expiry');
    assertSource(/TrainAnswerWriteQueue\.forTest\(/.test(screen), 'screen uses the Test answer queue');
    assertSource(/new TestFlagWriteQueue\(/.test(screen), 'screen uses the Test flag queue');
    assertSource(/await queue\.drain\(\)/.test(screen) && /await flagQueue\.drain\(\)/.test(screen), 'queues drain before submit');
    assertSource(/submitTest\(/.test(screen), 'screen submits through the Test API');
    assertSource(/sessionSubmittedOnBackendRef/.test(screen), 'confirmed submission guard remains');
    assertSource(/TestInstructionsView/.test(screen), 'instructions render before start');
    assertSource(/TEST_INSTRUCTIONS_DISPLAY/.test(instructions), 'instructions use the display constants');
    assertSource(/questionCount:\s*45/.test(constants) && /durationMinutes:\s*45/.test(constants), 'instructions remain 45/45');
    assertSource(!/exalo-english-mock|expectedQuestionCount/.test(constants), 'instructions are not the development contract');
    assertSource(!/questionBank|generateQuestions|ENGLISH_SEEDS/.test(loader), 'loader does not read the local bank');
    assertSource(/ENGLISH_SEEDS/.test(bank), 'shared English seed bank remains');
    assertSource(/generateQuestions/.test(trainLoader), 'Train loader still imports generateQuestions');
    assertSource(/isCorrect: deferCorrectness \? false : letter === correct/.test(player), 'player does not score the placeholder when deferred');
    assertSource(/if \(onBeforeSeeResultsRef\.current\)/.test(player), 'timeout uses the backend submit path when provided');
  }

  console.log(`english-test-07b: PASS behavioural ${behavioural}, source ${sourceChecks}`);
}

main().catch((error) => {
  console.error('english-test-07b: FAIL');
  console.error(error);
  process.exit(1);
});
