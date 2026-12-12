/**
 * Development Test blueprint selectors (no HTTP / env).
 * Instruction display stays on TEST_INSTRUCTIONS_DISPLAY and is not read here.
 */

export const DEV_TEST_EXPECTED_QUESTION_COUNT = 20;
export const DEV_TEST_EXPECTED_DURATION_MINUTES = 5;

export const TEST_DEV_BLUEPRINTS = {
  maths: {
    code: 'exalo-maths-mock',
    version: 1,
    purpose: 'development' as const,
    expectedQuestionCount: DEV_TEST_EXPECTED_QUESTION_COUNT,
    expectedDurationMinutes: DEV_TEST_EXPECTED_DURATION_MINUTES,
  },
  english: {
    code: 'exalo-english-mock',
    version: 1,
    purpose: 'development' as const,
    expectedQuestionCount: DEV_TEST_EXPECTED_QUESTION_COUNT,
    expectedDurationMinutes: DEV_TEST_EXPECTED_DURATION_MINUTES,
  },
} as const;

export type TestDevSubject = keyof typeof TEST_DEV_BLUEPRINTS;

/** Compatibility view of the Mathematics development blueprint identity. */
export const MATHS_TEST_DEV_BLUEPRINT = {
  code: TEST_DEV_BLUEPRINTS.maths.code,
  version: TEST_DEV_BLUEPRINTS.maths.version,
  purpose: TEST_DEV_BLUEPRINTS.maths.purpose,
};

export type TestBlueprintPurpose = 'production' | 'development';

export type TestStartPayload = {
  child_profile_id: number;
  test_blueprint_code: string;
  test_blueprint_version: number;
  purpose: TestBlueprintPurpose;
};

export function isTestDevSubject(
  subject: string | null | undefined,
): subject is TestDevSubject {
  return subject === 'maths' || subject === 'english';
}

/** Resolve the development execution blueprint. Does not default an unknown subject. */
export function testDevBlueprintFor(subject: string | null | undefined) {
  if (!isTestDevSubject(subject)) {
    throw new Error(`Unsupported Test subject "${subject ?? ''}".`);
  }
  return TEST_DEV_BLUEPRINTS[subject];
}

/** Build the development start payload. Count, duration and quotas are not sent. */
export function buildTestStartPayload(
  subject: TestDevSubject,
  childProfileId: number,
): TestStartPayload {
  const blueprint = testDevBlueprintFor(subject);
  return {
    child_profile_id: childProfileId,
    test_blueprint_code: blueprint.code,
    test_blueprint_version: blueprint.version,
    purpose: blueprint.purpose,
  };
}

/** Maths callers keep this name. It delegates to the common builder. */
export function buildMathsDevTestStartPayload(childProfileId: number): TestStartPayload {
  return buildTestStartPayload('maths', childProfileId);
}

/**
 * Compatibility predicate for the Mathematics blueprint identity.
 * The Test screen uses startTestSession for both supported subjects.
 */
export function usesMathsTestApi(subject: string | null | undefined): boolean {
  return subject === 'maths';
}
