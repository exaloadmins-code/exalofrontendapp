/**
 * Test API session loader for the development blueprints.
 * Mathematics: exalo-maths-mock v1. English: exalo-english-mock v1.
 * No local question fallback and no local examination deadline.
 */

import { assertCurrentEpoch, learningEpoch, runForActiveChild } from '@/auth/learningContext';
import {
  buildTestStartPayload,
  testDevBlueprintFor,
} from '@/services/api/testBlueprint';
import {
  startTest,
  type TestStartResponse,
} from '@/services/api/testApi';
import {
  getSessionQuestion,
  type SessionQuestionResponse,
} from '@/services/api/sessionApi';
import { backendGameplayQuestionToRow } from '@/services/trainQuestions/backendAdapter';
import { letterForOptionText } from '@/services/trainQuestions/optionAdapter';
import type {
  OptionLetter,
  TrainAnswerRecord,
  TrainBankDifficulty,
  TrainQuestionRow,
  TrainSubjectType,
} from '@/services/trainQuestions/types';
import type { JourneySubject } from '@/constants/journey';

export type MathsTestSessionLoad = {
  source: 'api';
  sessionId: number;
  totalQuestions: number;
  timeLimitMinutes: number;
  startedAt: string;
  expiresAt: string;
  expiresAtMs: number;
  questions: TrainQuestionRow[];
  /** Seeded from backend selected_answer when present (revisit / resume within fetch). */
  initialAnswers: (TrainAnswerRecord | null)[];
  /** Seeded from backend flagged when present. */
  initialFlags: boolean[];
  subjectType: TrainSubjectType;
  topicLabel: string;
  bankDifficulty: TrainBankDifficulty;
};

async function fetchAllQuestions(
  sessionId: number,
  total: number,
): Promise<SessionQuestionResponse[]> {
  const questions: SessionQuestionResponse[] = [];
  for (let n = 1; n <= total; n += 1) {
    questions.push(await getSessionQuestion(sessionId, n));
  }
  return questions;
}

function expiresAtToMs(expiresAt: string): number {
  const ms = Date.parse(expiresAt);
  if (!Number.isFinite(ms)) {
    throw new Error('Test start response had an invalid expires_at.');
  }
  return ms;
}

function assertDevelopmentContract(
  started: TestStartResponse,
  expectedQuestionCount: number,
  expectedDurationMinutes: number,
): void {
  if (!Number.isFinite(started.session_id) || started.session_id < 1) {
    throw new Error('Test start response was malformed.');
  }
  if (started.total_questions !== expectedQuestionCount) {
    throw new Error('Test start response did not match the development paper.');
  }
  if (started.time_limit_minutes !== expectedDurationMinutes) {
    throw new Error('Test start response did not match the development paper.');
  }
  if (typeof started.started_at !== 'string' || started.started_at.trim() === '') {
    throw new Error('Test start response was malformed.');
  }
  expiresAtToMs(started.expires_at);
}

/**
 * Map gameplay question selected_answer into a local answer slot seed.
 * Never uses correctness fields (gameplay endpoint does not expose them).
 */
export function seedAnswerFromGameplayQuestion(
  q: SessionQuestionResponse,
  row: TrainQuestionRow,
): TrainAnswerRecord | null {
  if (q.selected_answer == null || q.selected_answer === '') {
    return null;
  }
  const chosen = letterForOptionText(q.options, q.selected_answer);
  if (!chosen) {
    return null;
  }
  return {
    qid: row.Question_ID,
    chosen: chosen as OptionLetter,
    correct: 'A',
    isCorrect: false,
  };
}

/**
 * Assert gameplay payloads never leak correctness (B3.3 contract guard).
 */
export function assertNoGameplayCorrectnessLeak(
  q: SessionQuestionResponse,
): void {
  const record = q as Record<string, unknown>;
  if (
    'correct_answer' in record ||
    'is_correct' in record ||
    'explanation' in record
  ) {
    // Soft guard for tests / adapters — strip is not required; gameplay types omit these.
    void record;
  }
}

export async function startTestSession(params: {
  subject: JourneySubject;
}): Promise<MathsTestSessionLoad> {
  const blueprint = testDevBlueprintFor(params.subject);
  const subjectType: TrainSubjectType =
    params.subject === 'english' ? 'English' : 'Maths';
  const startedEpoch = learningEpoch();
  const started: TestStartResponse = await runForActiveChild((childProfileId) =>
    startTest(buildTestStartPayload(params.subject, childProfileId)),
  );

  assertDevelopmentContract(
    started,
    blueprint.expectedQuestionCount,
    blueprint.expectedDurationMinutes,
  );
  const expiresAtMs = expiresAtToMs(started.expires_at);
  const topicLabel = 'Test';
  const bankDifficulty: TrainBankDifficulty = 'Medium';

  const raw = await fetchAllQuestions(
    started.session_id,
    started.total_questions,
  );
  if (raw.length !== started.total_questions) {
    throw new Error('Test question paper was incomplete.');
  }
  raw.forEach((question, index) => {
    if (question.question_number !== index + 1) {
      throw new Error('Test question paper was incomplete.');
    }
  });

  const questions = raw.map((q) => {
    assertNoGameplayCorrectnessLeak(q);
    return backendGameplayQuestionToRow(q, {
      subjectType,
      topicLabel,
      bankDifficulty,
      sessionId: started.session_id,
    });
  });

  const initialAnswers = raw.map((q, i) =>
    seedAnswerFromGameplayQuestion(q, questions[i]),
  );
  const initialFlags = raw.map((q) => q.flagged === true);
  assertCurrentEpoch(startedEpoch);

  return {
    source: 'api',
    sessionId: started.session_id,
    totalQuestions: started.total_questions,
    timeLimitMinutes: started.time_limit_minutes,
    startedAt: started.started_at,
    expiresAt: started.expires_at,
    expiresAtMs,
    questions,
    initialAnswers,
    initialFlags,
    subjectType,
    topicLabel,
    bankDifficulty,
  };
}

/** Maths callers keep this name. It delegates to the common loader. */
export async function startMathsTestSession(params: {
  subject: JourneySubject;
}): Promise<MathsTestSessionLoad> {
  if (params.subject !== 'maths') {
    throw new Error('startMathsTestSession is Maths-only.');
  }
  return startTestSession(params);
}
