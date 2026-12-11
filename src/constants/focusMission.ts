/**
 * Focus mission bounds shared by the setup screen and the API loader.
 * Kept free of artboard imports so the loader can run in Node tests.
 *
 * Frontend count is 5–50 with no default. The backend accepts any integer >= 1.
 */

export const FOCUS_MIN_QUESTION_COUNT = 5;
export const FOCUS_MAX_QUESTION_COUNT = 50;

export const FOCUS_DIFFICULTIES = ['Easy', 'Medium', 'Hard'] as const;
export type FocusDifficulty = (typeof FOCUS_DIFFICULTIES)[number];

/** True when `n` is a usable Focus session size (5–50 inclusive). */
export function isValidFocusQuestionCount(n: number): boolean {
  return (
    Number.isInteger(n) &&
    n >= FOCUS_MIN_QUESTION_COUNT &&
    n <= FOCUS_MAX_QUESTION_COUNT
  );
}

/**
 * Parse free-text Focus question-count input.
 * Rejects empty, decimals, signs — never silently clamps.
 */
export function parseFocusQuestionCountInput(
  raw: string,
):
  | { ok: true; value: number }
  | { ok: false; reason: 'empty' | 'invalid' | 'tooLow' | 'tooHigh' } {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { ok: false, reason: 'empty' };
  }
  if (!/^\d+$/.test(trimmed)) {
    return { ok: false, reason: 'invalid' };
  }
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value)) {
    return { ok: false, reason: 'invalid' };
  }
  if (value < FOCUS_MIN_QUESTION_COUNT) {
    return { ok: false, reason: 'tooLow' };
  }
  if (value > FOCUS_MAX_QUESTION_COUNT) {
    return { ok: false, reason: 'tooHigh' };
  }
  return { ok: true, value };
}
