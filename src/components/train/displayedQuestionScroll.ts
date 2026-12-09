/**
 * Identity of the question occurrence shown in TrainQuizPlayer.
 *
 * The visible index is not enough: a continuous Train page can be replaced
 * while the index stays 0. Question_ID is not enough either: local repeats and
 * a later session can reuse an id. Object identity is not enough: a re-render
 * may clone the same occurrence.
 *
 * A collection generation increments only when the loaded rows are replaced.
 * An append that keeps the existing row objects, and a clone of the same
 * occurrence list, keep the current generation.
 */

export type DisplayedQuestionIdentity = {
  questionId: string;
  questionText: string;
  sessionQuestionNumber: number | null;
  optionStamp: string;
};

type QuestionIdentitySource = {
  Question_ID: string;
  Question_Text: string;
  backendQuestionNumber?: number | null;
  Option_A?: string | null;
  Option_B?: string | null;
  Option_C?: string | null;
  Option_D?: string | null;
  Option_E?: string | null;
};

export function displayedQuestionIdentity(
  question: QuestionIdentitySource,
): DisplayedQuestionIdentity {
  return {
    questionId: question.Question_ID,
    questionText: question.Question_Text,
    sessionQuestionNumber: question.backendQuestionNumber ?? null,
    optionStamp: [
      question.Option_A,
      question.Option_B,
      question.Option_C,
      question.Option_D,
      question.Option_E,
    ]
      .map((value) => value ?? '')
      .join('\u001f'),
  };
}

export function sameDisplayedQuestionIdentity(
  left: DisplayedQuestionIdentity,
  right: DisplayedQuestionIdentity,
): boolean {
  return (
    left.questionId === right.questionId &&
    left.questionText === right.questionText &&
    left.sessionQuestionNumber === right.sessionQuestionNumber &&
    left.optionStamp === right.optionStamp
  );
}

/** True when `next` only adds rows after the existing object references. */
export function isAppendedQuestionCollection(
  previous: readonly unknown[],
  next: readonly unknown[],
): boolean {
  if (next.length <= previous.length) {
    return false;
  }
  for (let index = 0; index < previous.length; index += 1) {
    if (previous[index] !== next[index]) {
      return false;
    }
  }
  return true;
}

export function isRecreatedQuestionCollection(
  previous: readonly DisplayedQuestionIdentity[],
  next: readonly DisplayedQuestionIdentity[],
): boolean {
  if (previous.length !== next.length) {
    return false;
  }
  return previous.every((row, index) =>
    sameDisplayedQuestionIdentity(row, next[index]),
  );
}

export function nextQuestionCollectionGeneration(
  generation: number,
  previousRows: readonly unknown[],
  nextRows: readonly unknown[],
  previousIdentities: readonly DisplayedQuestionIdentity[],
  nextIdentities: readonly DisplayedQuestionIdentity[],
): number {
  if (
    isAppendedQuestionCollection(previousRows, nextRows) ||
    isRecreatedQuestionCollection(previousIdentities, nextIdentities)
  ) {
    return generation;
  }
  return generation + 1;
}

/**
 * Changes when the learner is showing a different question occurrence.
 * Stable for answer changes, timers, and clones of the same occurrence.
 */
export function displayedQuestionScrollKey(
  collectionGeneration: number,
  index: number,
  identity: DisplayedQuestionIdentity | null,
): string {
  return [
    collectionGeneration,
    index,
    identity?.questionId ?? '',
    identity?.sessionQuestionNumber ?? '',
  ].join('\u001f');
}

/** Scroll offset after a display transition. Same key keeps the offset. */
export function scrollOffsetAfterDisplay(
  previousKey: string | null,
  nextKey: string,
  currentOffset: number,
): number {
  if (previousKey === nextKey) {
    return currentOffset;
  }
  return 0;
}
