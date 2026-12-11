/**
 * English Train API session loader — continuous pages of up to 20.
 *
 * Uses the same authenticated Train contract as Maths.
 * An empty pool or an API error is returned to the caller.
 * LOCAL_REPEAT_TO_FILL does not apply on this path.
 */

import { assertCurrentEpoch, learningEpoch, runForActiveChild } from '@/auth/learningContext';
import {
  formatEmptyPoolMessage,
  isEmptyPoolError,
} from '@/services/api/http';
import {
  continueTrainSession,
  getTrainQuestion,
  startTrain,
  type TrainQuestionResponse,
} from '@/services/api/trainApi';
import { backendGameplayQuestionToRow } from '@/services/trainQuestions/backendAdapter';
import type {
  TrainBankDifficulty,
  TrainQuestionRow,
  TrainSubjectType,
} from '@/services/trainQuestions/types';
import type { TrainDifficulty } from '@/constants/train';
import { normalizeTrainDifficulty, trainTopicLabel } from '@/constants/train';
import type { JourneySubject } from '@/constants/journey';

export type EnglishTrainSessionLoad = {
  source: 'api';
  sessionId: number;
  totalQuestions: number;
  pageSize: number;
  addedCount: number;
  hasMore: boolean;
  questions: TrainQuestionRow[];
  subjectType: TrainSubjectType;
  topicLabel: string;
  bankDifficulty: TrainBankDifficulty;
};

export type EnglishTrainContinueLoad = {
  sessionId: number;
  addedCount: number;
  addedFromQuestionNumber: number;
  addedToQuestionNumber: number;
  totalQuestions: number;
  pageSize: number;
  hasMore: boolean;
  /** Newly appended page rows only (not the full session). */
  questions: TrainQuestionRow[];
};

function toBankDifficulty(raw: TrainDifficulty | string): TrainBankDifficulty {
  const d = normalizeTrainDifficulty(raw);
  if (d === 'hard') return 'Hard';
  if (d === 'medium') return 'Medium';
  return 'Easy';
}

async function fetchQuestionRange(
  sessionId: number,
  fromNumber: number,
  toNumber: number,
): Promise<TrainQuestionResponse[]> {
  const questions: TrainQuestionResponse[] = [];
  for (let n = fromNumber; n <= toNumber; n += 1) {
    questions.push(await getTrainQuestion(sessionId, n));
  }
  return questions;
}

function mapRows(
  sessionId: number,
  payload: TrainQuestionResponse[],
  topicLabel: string,
  bankDifficulty: TrainBankDifficulty,
): TrainQuestionRow[] {
  return payload.map((q) =>
    backendGameplayQuestionToRow(q, {
      subjectType: 'English',
      topicLabel,
      bankDifficulty,
      sessionId,
    }),
  );
}

export async function startEnglishTrainSession(params: {
  subject: JourneySubject;
  topicSlug: string;
  difficulty: TrainDifficulty | string;
}): Promise<EnglishTrainSessionLoad> {
  if (params.subject !== 'english') {
    throw new Error('startEnglishTrainSession is English-only.');
  }
  const topicLabel = trainTopicLabel(params.subject, params.topicSlug);
  if (!topicLabel) {
    throw new Error(`Unknown English topic slug "${params.topicSlug}".`);
  }
  const bankDifficulty = toBankDifficulty(params.difficulty);
  const startedEpoch = learningEpoch();

  let started;
  try {
    started = await runForActiveChild((childProfileId) =>
      startTrain({
        child_profile_id: childProfileId,
        subject: 'english',
        topic: params.topicSlug,
        difficulty: normalizeTrainDifficulty(params.difficulty),
      }),
    );
  } catch (err) {
    if (isEmptyPoolError(err)) {
      throw new Error(formatEmptyPoolMessage(err.body));
    }
    throw err;
  }

  const raw = await fetchQuestionRange(
    started.session_id,
    1,
    started.total_questions,
  );
  assertCurrentEpoch(startedEpoch);
  return {
    source: 'api',
    sessionId: started.session_id,
    totalQuestions: started.total_questions,
    pageSize: started.page_size,
    addedCount: started.added_count,
    hasMore: started.has_more,
    questions: mapRows(started.session_id, raw, topicLabel, bankDifficulty),
    subjectType: 'English',
    topicLabel,
    bankDifficulty,
  };
}

export async function continueEnglishTrainSession(params: {
  sessionId: number;
  subject: JourneySubject;
  topicSlug: string;
  difficulty: TrainDifficulty | string;
}): Promise<EnglishTrainContinueLoad> {
  if (params.subject !== 'english') {
    throw new Error('continueEnglishTrainSession is English-only.');
  }
  const topicLabel = trainTopicLabel(params.subject, params.topicSlug);
  if (!topicLabel) {
    throw new Error(`Unknown English topic slug "${params.topicSlug}".`);
  }
  const bankDifficulty = toBankDifficulty(params.difficulty);
  const startedEpoch = learningEpoch();
  const cont = await continueTrainSession(params.sessionId);
  assertCurrentEpoch(startedEpoch);
  if (cont.session_id !== params.sessionId) {
    throw new Error('Train continue returned a different session_id.');
  }
  if (cont.added_count <= 0) {
    throw new Error('Train continue added no questions.');
  }
  const raw = await fetchQuestionRange(
    cont.session_id,
    cont.added_from_question_number,
    cont.added_to_question_number,
  );
  assertCurrentEpoch(startedEpoch);
  return {
    sessionId: cont.session_id,
    addedCount: cont.added_count,
    addedFromQuestionNumber: cont.added_from_question_number,
    addedToQuestionNumber: cont.added_to_question_number,
    totalQuestions: cont.total_questions,
    pageSize: cont.page_size,
    hasMore: cont.has_more,
    questions: mapRows(cont.session_id, raw, topicLabel, bankDifficulty),
  };
}
