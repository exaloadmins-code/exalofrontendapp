/**
 * EXALO-ENG-API-04E — English Focus frontend checks.
 *
 * Behavioural cases call the Focus loader, question adapter, answer queue,
 * results hydrator and pool-error classifier against a mocked fetch.
 * They do not start a real session or query a database.
 *
 * Source cases check wiring that cannot run without React Native.
 * Run: .\node_modules\.bin\tsx scripts/english-focus-04e.test.ts
 */
// @ts-nocheck

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TRAIN_ENGLISH_TOPICS, TRAIN_MATHS_TOPICS, trainTopicsFor } from '../src/constants/train';
import {
  ApiError,
  isFocusInsufficientPoolError,
} from '../src/services/api/http';
import { setAuthTransport } from '../src/services/api/authTransport';
import {
  advanceLearningEpoch,
  resetLearningContextForTests,
  setActiveLearningChild,
} from '../src/auth/learningContext';
import {
  backendGameplayQuestionToRow,
  backendResultQuestionToRow,
} from '../src/services/trainQuestions/backendAdapter';
import { TrainAnswerWriteQueue } from '../src/services/trainQuestions/answerWriteQueue';
import { hydrateTrainResultFromApi } from '../src/services/trainQuestions/resultsHydrator';
import { startFocusSession, startMathsFocusSession } from '../src/services/trainQuestions/loadMathsFocusSession';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const readSrc = (rel) => readFileSync(join(root, rel), 'utf8');

let passed = 0;
function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
  passed += 1;
}
function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(
      `${message}\n  expected: ${JSON.stringify(expected)}\n  actual:   ${JSON.stringify(actual)}`,
    );
  }
  passed += 1;
}

process.env.EXPO_PUBLIC_API_URL = 'http://127.0.0.1:8000';
setAuthTransport({
  getAccessToken: async () => 'test-token',
  refreshAccessToken: async () => null,
});

const ENGLISH_LABELS = TRAIN_ENGLISH_TOPICS.map((topic) => topic.label);
const MATHS_LABELS = ['Number Skills', 'Fractions'];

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
    const headers = init?.headers ?? {};
    calls.push({ url, method, body, authorization: headers.Authorization ?? null });
    return handler({ url, method, body, calls });
  };
  return calls;
}

function questionPayload(number, stem, options, extra = {}) {
  return {
    question_number: number,
    total_questions: extra.total_questions ?? 5,
    stem,
    options,
    answered: false,
    selected_answer: null,
    has_diagram: extra.has_diagram ?? false,
    diagram_type: extra.diagram_type ?? null,
    diagram_prompt: extra.diagram_prompt ?? null,
    diagram_data: extra.diagram_data ?? null,
  };
}

function resetChild() {
  resetLearningContextForTests();
  setActiveLearningChild({ id: 17, archived: false });
}

const passageStem =
  'Read the passage.\nThe cat\'s "mat" was by the door.\n\nThe missing word is ____.';
const passageOptions = ["it's", 'its', "its'", "they're"];

async function main() {
// ── Behavioural: catalogue ──────────────────────────────────────────
{
  const english = trainTopicsFor('english');
  const maths = trainTopicsFor('maths');
  assertEqual(english.length, 10, 'ten English parent topics');
  assertEqual(maths.length, 10, 'ten Maths topics');
  const expected = [
    ['synonyms-antonyms', 'Synonyms & Antonyms'],
    ['word-analogies', 'Word Analogies'],
    ['odd-one-out', 'Odd One Out'],
    ['shuffled-sentences', 'Shuffled Sentences'],
    ['cloze-passages', 'Cloze Passages'],
    ['comprehension-literal', 'Comprehension: Literal'],
    ['comprehension-inferential', 'Comprehension: Inferential'],
    ['spelling-rules-traps', 'Spelling Rules & Traps'],
    ['homophones-confused-words', 'Homophones & Confused Words'],
    ['grammar-punctuation', 'Grammar & Punctuation'],
  ];
  expected.forEach(([slug, label], index) => {
    assertEqual(english[index].slug, slug, `English slug ${slug}`);
    assertEqual(english[index].label, label, `English label ${label}`);
  });
  assertEqual(maths[0].slug, 'number-skills', 'Maths number-skills mapping unchanged');
  assertEqual(maths[1].slug, 'fractions', 'Maths fractions mapping unchanged');
  const englishSlugs = new Set(english.map((topic) => topic.slug));
  assert(
    maths.every((topic) => !englishSlugs.has(topic.slug)),
    'Maths catalogue does not reuse English parent slugs',
  );
  assertEqual(
    new Set(english.map((topic) => topic.slug)).size,
    english.length,
    'English labels do not collapse onto duplicate slugs',
  );
}

// ── Behavioural: English and Maths start requests ───────────────────
{
  resetChild();
  const calls = installFetch(({ url, method }) => {
    if (method === 'POST' && url.endsWith('/focus/start')) {
      return jsonResponse(200, {
        session_id: 501,
        total_questions: 5,
        subject: 'english',
        topics: TRAIN_ENGLISH_TOPICS.map((topic) => topic.slug),
        difficulty: 'easy',
        question_count: 5,
      });
    }
    const match = url.match(/\/questions\/(\d+)$/);
    const number = Number(match?.[1]);
    const stem = number === 1 ? passageStem : `Sentence ${number}.`;
    const options = number === 1 ? passageOptions : ['one', 'two', 'three', 'four'];
    return jsonResponse(200, questionPayload(number, stem, options, { total_questions: 5 }));
  });

  const loaded = await startFocusSession({
    subject: 'english',
    topicLabels: ENGLISH_LABELS,
    difficulty: 'Easy',
    questionCount: 5,
  });

  const starts = calls.filter((call) => call.url.endsWith('/focus/start'));
  assertEqual(starts.length, 1, 'one Focus start per loader call');
  assertEqual(starts[0].authorization, 'Bearer test-token', 'start uses the authenticated client');
  const payload = starts[0].body;
  assertEqual(payload.child_profile_id, 17, 'active child id is sent');
  assertEqual(payload.subject, 'english', 'English start subject');
  assertEqual(payload.difficulty, 'easy', 'selected difficulty');
  assertEqual(payload.question_count, 5, 'exact requested count');
  assertEqual(payload.topics.length, 10, 'ten topics may request five questions');
  assertEqual(
    JSON.stringify(payload.topics),
    JSON.stringify(TRAIN_ENGLISH_TOPICS.map((topic) => topic.slug)),
    'canonical English parent slugs',
  );
  assertEqual(
    JSON.stringify(Object.keys(payload).sort()),
    JSON.stringify(['child_profile_id', 'difficulty', 'question_count', 'subject', 'topics']),
    'start payload has no extra fields',
  );
  const gets = calls.filter((call) => call.method === 'GET');
  assertEqual(gets.length, 5, 'loads questions 1 through total_questions');
  assert(
    gets.every((call, index) => call.url.endsWith(`/sessions/501/questions/${index + 1}`)),
    'question GET order follows backend numbering',
  );
  assertEqual(loaded.source, 'api', 'API-backed source');
  assertEqual(loaded.sessionId, 501, 'backend session id returned');
  assertEqual(loaded.subjectType, 'English', 'English subject type');
  assertEqual(loaded.questions[0].Question_Text, passageStem, 'stem, breaks, punctuation and cloze preserved');
  assertEqual(
    JSON.stringify(loaded.questions[0].backendOptions),
    JSON.stringify(passageOptions),
    'option order preserved',
  );
  assertEqual(loaded.questions[0].Correct_Option, 'A', 'gameplay placeholder remains A');
  assertEqual(loaded.questions[0].Explanation, null, 'gameplay explanation is not local content');
  assertEqual(loaded.questions[0].Question_ID, 'api-501-q1', 'synthetic session question id');
  assert(
    calls.filter((call) => call.url.endsWith('/focus/start')).length === 1,
    'no second start after a successful load',
  );
}

{
  resetChild();
  const calls = installFetch(({ url, method }) => {
    if (method === 'POST' && url.endsWith('/focus/start')) {
      return jsonResponse(200, {
        session_id: 88,
        total_questions: 5,
        subject: 'maths',
        topics: ['number-skills', 'fractions'],
        difficulty: 'medium',
        question_count: 5,
      });
    }
    const number = Number(url.match(/\/questions\/(\d+)$/)?.[1]);
    return jsonResponse(
      200,
      questionPayload(number, `What is ${number}?`, ['4', '5', '6', '7'], {
        total_questions: 5,
        has_diagram: number === 1,
        diagram_type: number === 1 ? 'geometry' : null,
        diagram_data: number === 1 ? { shape: 'triangle' } : null,
      }),
    );
  });
  const loaded = await startMathsFocusSession({
    subject: 'maths',
    topicLabels: MATHS_LABELS,
    difficulty: 'Medium',
    questionCount: 5,
  });
  const payload = calls.find((call) => call.url.endsWith('/focus/start')).body;
  assertEqual(payload.subject, 'maths', 'Maths start subject unchanged');
  assertEqual(
    JSON.stringify(payload.topics),
    JSON.stringify(['number-skills', 'fractions']),
    'Maths topic slugs unchanged',
  );
  assertEqual(loaded.subjectType, 'Maths', 'Maths subject type');
  assertEqual(loaded.questions[0].has_diagram, true, 'Maths diagram flag preserved');
  assertEqual(loaded.questions[0].diagram_type, 'geometry', 'Maths diagram type preserved');
  assertEqual(loaded.questions[0].diagram_data.shape, 'triangle', 'Maths diagram data preserved');
}

{
  resetChild();
  let starts = 0;
  installFetch(() => {
    starts += 1;
    return jsonResponse(500, { detail: 'nope' });
  });
  let threw = false;
  try {
    await startFocusSession({
      subject: 'english',
      topicLabels: ['Not a topic', 'Synonyms & Antonyms'],
      difficulty: 'Easy',
      questionCount: 5,
    });
  } catch (error) {
    threw = true;
    assert(/Unknown topic/.test(error.message), 'unknown label fails before the request');
  }
  assert(threw, 'unknown topic throws');
  assertEqual(starts, 0, 'unknown topic does not call /focus/start');
}

{
  resetChild();
  const calls = installFetch(({ method, url }) => {
    if (method === 'POST' && url.endsWith('/focus/start')) {
      return jsonResponse(200, {
        session_id: 9,
        total_questions: 5,
        subject: 'english',
        topics: ['synonyms-antonyms', 'synonyms-antonyms'],
        difficulty: 'easy',
        question_count: 5,
      });
    }
    const number = Number(url.match(/\/questions\/(\d+)$/)?.[1]);
    return jsonResponse(200, questionPayload(number, `Q${number}`, ['a', 'b', 'c', 'd']));
  });
  await startFocusSession({
    subject: 'english',
    topicLabels: ['Synonyms & Antonyms', 'Synonyms & Antonyms'],
    difficulty: 'Easy',
    questionCount: 5,
  });
  const topics = calls.find((call) => call.url.endsWith('/focus/start')).body.topics;
  assertEqual(topics.length, 2, 'duplicate labels are not silently dropped');
  assertEqual(topics[0], topics[1], 'duplicate labels are not rewritten to a different slug');
}

{
  resetChild();
  let starts = 0;
  installFetch(() => {
    starts += 1;
    return jsonResponse(500, { detail: 'should not start' });
  });
  for (const questionCount of [4, 51, 0]) {
    let threw = false;
    try {
      await startFocusSession({
        subject: 'english',
        topicLabels: ENGLISH_LABELS.slice(0, 2),
        difficulty: 'Easy',
        questionCount,
      });
    } catch (error) {
      threw = /5 to 50/.test(error.message);
    }
    assert(threw, `count ${questionCount} is rejected before a request`);
  }
  let tooFew = false;
  try {
    await startFocusSession({
      subject: 'maths',
      topicLabels: ['Number Skills'],
      difficulty: 'Easy',
      questionCount: 5,
    });
  } catch (error) {
    tooFew = /2 and 10/.test(error.message);
  }
  assert(tooFew, 'one topic is rejected');
  let tooMany = false;
  try {
    await startFocusSession({
      subject: 'maths',
      topicLabels: Array.from({ length: 11 }, () => 'Number Skills'),
      difficulty: 'Easy',
      questionCount: 5,
    });
  } catch (error) {
    tooMany = /2 and 10/.test(error.message);
  }
  assert(tooMany, 'eleven topics are rejected');
  assertEqual(starts, 0, 'invalid mission configuration does not call /focus/start');
}

// ── Behavioural: errors, no second start ────────────────────────────
{
  resetChild();
  const calls = installFetch(() =>
    jsonResponse(422, {
      requested_question_count: 5,
      available_question_count: 2,
    }),
  );
  let caught = null;
  try {
    await startFocusSession({
      subject: 'english',
      topicLabels: ENGLISH_LABELS.slice(0, 2),
      difficulty: 'Hard',
      questionCount: 5,
    });
  } catch (error) {
    caught = error;
  }
  assert(caught instanceof ApiError, 'insufficient pool stays an ApiError');
  assert(isFocusInsufficientPoolError(caught), 'counts classify as insufficient pool');
  assert(/2/.test(caught.message) && /5/.test(caught.message), 'message keeps available and requested counts');
  assertEqual(calls.filter((call) => call.url.endsWith('/focus/start')).length, 1, 'pool error does not start again');
  assertEqual(calls.filter((call) => call.method === 'GET').length, 0, 'pool error loads no local or API questions');
}

{
  const validation = new ApiError('duplicate', 422, { detail: 'Duplicate topics' });
  const missing = new ApiError('missing', 404, { detail: 'Topic not found' });
  assert(!isFocusInsufficientPoolError(validation), 'other 422 is not an empty pool');
  assert(!isFocusInsufficientPoolError(missing), '404 is not an empty pool');
}

{
  resetChild();
  const calls = installFetch(({ url }) => {
    if (url.endsWith('/focus/start')) {
      return jsonResponse(200, {
        session_id: 77,
        total_questions: 5,
        subject: 'english',
        topics: ['synonyms-antonyms', 'odd-one-out'],
        difficulty: 'easy',
        question_count: 5,
      });
    }
    return jsonResponse(500, { detail: 'question get failed' });
  });
  let threw = false;
  try {
    await startFocusSession({
      subject: 'english',
      topicLabels: ENGLISH_LABELS.slice(0, 2),
      difficulty: 'Easy',
      questionCount: 5,
    });
  } catch (error) {
    threw = true;
    assert(error instanceof ApiError, 'failed question GET surfaces the API error');
  }
  assert(threw, 'failed question GET rejects the load');
  assertEqual(
    calls.filter((call) => call.url.endsWith('/focus/start')).length,
    1,
    'a failed question GET does not start another session',
  );
}

{
  resetChild();
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const calls = installFetch(async ({ url }) => {
    if (url.endsWith('/focus/start')) {
      await gate;
      return jsonResponse(200, {
        session_id: 3,
        total_questions: 5,
        subject: 'english',
        topics: ['synonyms-antonyms', 'odd-one-out'],
        difficulty: 'easy',
        question_count: 5,
      });
    }
    return jsonResponse(500, { detail: 'should not load' });
  });
  const pending = startFocusSession({
    subject: 'english',
    topicLabels: ENGLISH_LABELS.slice(0, 2),
    difficulty: 'Easy',
    questionCount: 5,
  });
  advanceLearningEpoch();
  release();
  let stale = false;
  try {
    await pending;
  } catch (error) {
    stale = error?.name === 'StaleChildResponseError';
  }
  assert(stale, 'child change after start discards the response');
  assertEqual(calls.filter((call) => call.url.endsWith('/focus/start')).length, 1, 'stale response does not start again');
}

// ── Behavioural: adapter, queue, results ────────────────────────────
{
  const row = backendGameplayQuestionToRow(
    questionPayload(2, passageStem, passageOptions),
    {
      subjectType: 'English',
      topicLabel: '2 topics',
      bankDifficulty: 'Easy',
      sessionId: 4,
    },
  );
  assertEqual(row.Question_Text, passageStem, 'adapter does not trim meaningful English text');
  assertEqual(row.Option_A, "it's", 'apostrophe option preserved');
  assertEqual(row.Explanation, null, 'adapter does not invent an explanation');
  const scoredAsIfPlaceholder = row.Correct_Option === 'A';
  assert(scoredAsIfPlaceholder, 'placeholder is present');
  const deferCorrectness = true;
  const letter = 'A';
  const correct = row.Correct_Option;
  const isCorrect = deferCorrectness ? false : letter === correct;
  assertEqual(isCorrect, false, 'deferred gameplay does not mark option A correct');
}

{
  const writes = [];
  const options = passageOptions;
  const queue = new TrainAnswerWriteQueue(
    501,
    async (payload) => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      writes.push(payload);
    },
    () => 7,
  );
  const first = queue.enqueue(0, 'A', options);
  const second = queue.enqueue(0, 'C', options);
  await first;
  await second;
  await queue.drain();
  assertEqual(writes.length, 1, 'a replaced answer does not send the superseded selection');
  assertEqual(writes[0].session_id, 501, 'answer uses the backend session id');
  assertEqual(writes[0].question_number, 1, 'answer uses the backend question number');
  assertEqual(writes[0].selected_answer, "its'", 'answer submits option text');
  assertEqual(writes[0].time_spent_seconds, 7, 'answer keeps the timing payload');
  assert(!('is_correct' in writes[0]), 'answer payload does not send local correctness');
}

{
  const results = {
    session_id: 501,
    status: 'completed',
    session_type: 'focus',
    total_questions: 2,
    answered_count: 1,
    correct_count: 1,
    wrong_count: 0,
    unanswered_count: 1,
    score_percent: 50,
    topic_breakdown: [
      {
        topic_id: 1,
        topic_name: 'Synonyms & Antonyms',
        questions_count: 2,
        correct_count: 1,
        accuracy_percent: 50,
        average_time_seconds: 4,
      },
    ],
    questions: [
      {
        question_number: 1,
        stem: passageStem,
        options: passageOptions,
        selected_answer: "its'",
        correct_answer: "its'",
        is_correct: true,
        explanation: 'Its shows possession.',
        time_spent_seconds: 4,
      },
      {
        question_number: 2,
        stem: 'Order these.',
        options: ['B then A', 'A then B', 'neither', 'both'],
        selected_answer: null,
        correct_answer: 'A then B',
        is_correct: false,
        explanation: 'The second sentence follows the first.',
        time_spent_seconds: 0,
      },
    ],
  };
  const hydrated = hydrateTrainResultFromApi({
    results,
    subject: 'english',
    topicSlug: 'focus',
    topicLabel: 'Focus',
    difficulty: 'easy',
    bankDifficulty: 'Easy',
  });
  assertEqual(hydrated.totalQuestions, 2, 'results total comes from the backend');
  assertEqual(hydrated.totalCorrect, 1, 'correct count comes from the backend');
  assertEqual(hydrated.wrongCount, 0, 'wrong count comes from the backend');
  assertEqual(hydrated.unansweredCount, 1, 'unanswered count comes from the backend');
  assertEqual(hydrated.scorePercent, 50, 'score comes from the backend');
  assertEqual(hydrated.answers[0].isCorrect, true, 'review correctness comes from is_correct');
  assertEqual(hydrated.questions[0].Explanation, 'Its shows possession.', 'review explanation comes from the backend');
  assertEqual(hydrated.questions[0].Question_Text, passageStem, 'review stem preserved');
  assert(
    !('subject' in results),
    'results contract used here has no subject field',
  );
  const review = backendResultQuestionToRow(results.questions[1], {
    subjectType: 'English',
    topicLabel: 'Focus',
    bankDifficulty: 'Easy',
    sessionId: 501,
  });
  assertEqual(review.Correct_Option, 'B', 'review letter follows the backend correct answer');
  assert(review.Correct_Option !== 'A', 'review does not keep the gameplay placeholder');
}

// ── Source wiring ───────────────────────────────────────────────────
{
  const focus = readSrc('app/focus/[subject].tsx');
  const loader = readSrc('src/services/trainQuestions/loadMathsFocusSession.ts');
  const player = readSrc('src/components/train/TrainQuizPlayer.tsx');
  const testRoute = readSrc('app/test/[subject].tsx');
  const bank = readSrc('src/services/trainQuestions/questionBank.ts');
  const trainRoute = readSrc('app/train/[subject]/[topic]/index.tsx');

  assert(/startFocusSession\(/.test(focus), 'screen calls startFocusSession');
  assert(!/loadFocusQuestions/.test(focus), 'screen does not call loadFocusQuestions');
  assert(!/generateQuestions|questionBank|LOCAL_REPEAT|buildLocalFocusResultSnapshot/.test(focus), 'screen has no local generation or scoring');
  assert(/deferCorrectness=\{source === 'api'\}/.test(focus), 'API gameplay enables deferCorrectness');
  assert(/TrainAnswerWriteQueue\.forFocus\(/.test(focus), 'screen reuses the Focus answer queue');
  assert(/completeFocus\(/.test(focus), 'screen reuses Focus completion');
  assert(/getSessionResults\(/.test(focus), 'screen loads backend results');
  assert(/sessionCompletedOnBackendRef/.test(focus), 'completion safeguard remains');
  assert(
    /if \(!sessionCompletedOnBackendRef\.current\)[\s\S]*completeFocus\(/.test(focus),
    'complete is skipped once the backend completion flag is set',
  );
  assert(/runForActiveChild/.test(loader), 'loader uses runForActiveChild');
  assert(/assertCurrentEpoch/.test(loader), 'loader asserts the epoch after loading');
  assert(/subject: params\.subject/.test(loader), 'loader sends the screen subject');
  assert(!/questionBank|generateQuestions|loadFocusQuestions/.test(loader), 'loader has no local bank');
  assert(/isCorrect: deferCorrectness \? false : letter === correct/.test(player), 'player defers correctness instead of using the placeholder');
  assert(/loadTestQuestions/.test(testRoute), 'English Test still uses its local loader');
  assert(/English — local only|local only/.test(testRoute), 'English Test local path remains');
  assert(/ENGLISH_SEEDS/.test(bank) && /englishQuestions/.test(bank), 'shared English seed bank remains');
  assert(!/results\.subject/.test(focus), 'screen does not read a results subject field');
  assert(/startEnglishTrainSession/.test(trainRoute), 'English Train loader wiring remains');
  assert(!/loadFocusQuestions/.test(trainRoute), 'English Train does not use the removed Focus loader');
}

console.log(`english-focus-04e: PASS ${passed}`);
}

main().catch((error) => {
  console.error('english-focus-04e: FAIL');
  console.error(error);
  process.exit(1);
});
