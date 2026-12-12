import { Href, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TestInstructionsView } from '@/components/test';
import { TrainQuizPlayer } from '@/components/train/TrainQuizPlayer';
import { TrainResultsView } from '@/components/train/TrainResultsView';
import { normalizeJourneySubject } from '@/constants/journey';
import { Routes } from '@/constants/routes';
import {
  TEST,
  TEST_COPY as COPY,
} from '@/constants/test';
import { isStaleChildResponse } from '@/auth/learningContext';
import { getSessionResults } from '@/services/api/sessionApi';
import {
  submitTest,
  type TestResultsResponse,
} from '@/services/api/testApi';
import {
  TestFlagWriteQueue,
  TrainAnswerWriteQueue,
  hydrateTrainResultFromApi,
  startTestSession,
  testResultsToShared,
  type OptionLetter,
  type TrainAnswerRecord,
  type TrainBankDifficulty,
  type TrainQuestionRow,
} from '@/services/trainQuestions';
import type { TrainResultSnapshot } from '@/services/trainResults';
import { fonts } from '@/theme';

type TestPhase = 'instructions' | 'loading' | 'play' | 'results' | 'error';

/**
 * Test — Mathematics and English both use the development blueprint API.
 *
 * POST /test/start → GET /sessions/.../questions → answer and flag queues →
 * POST /test/submit → GET /sessions/.../results → shared Results UI.
 *
 * Instructions stay on the 45-question / 45-minute production display.
 * Gameplay count and countdown come from the backend response.
 * There is no local paper, local score, or local deadline.
 *
 * Lifecycle:
 *   instructions → (Start Test) → loading → play → results
 *
 * Try Again returns to instructions (fresh session; never resumes completed).
 */
export default function TestScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { subject: subjectParam } = useLocalSearchParams<{ subject: string }>();
  const subject = normalizeJourneySubject(subjectParam);

  const subjectTypeLabel =
    subject === 'english' ? 'English' : subject === 'maths' ? 'Maths' : '';

  const [phase, setPhase] = useState<TestPhase>(() =>
    subject ? 'instructions' : 'error',
  );
  const [questions, setQuestions] = useState<TrainQuestionRow[]>([]);
  const [expectedTotal, setExpectedTotal] = useState(0);
  const [answers, setAnswers] = useState<TrainAnswerRecord[]>([]);
  const [sessionKey, setSessionKey] = useState(0);
  const [sessionEndsAtMs, setSessionEndsAtMs] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(() =>
    subject ? null : COPY.missingSubjectBody,
  );
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [apiResults, setApiResults] = useState<TrainResultSnapshot | null>(
    null,
  );
  const [initialAnswers, setInitialAnswers] = useState<
    (TrainAnswerRecord | null)[] | undefined
  >(undefined);
  const [initialFlags, setInitialFlags] = useState<boolean[] | undefined>(
    undefined,
  );

  const finalizedRef = useRef(false);
  /** Prevents double Start Test from overlapping paper loads. */
  const startingRef = useRef(false);
  /** Invalidates in-flight Start loads when returning to instructions. */
  const startGenerationRef = useRef(0);
  const writeQueueRef = useRef<TrainAnswerWriteQueue | null>(null);
  const flagQueueRef = useRef<TestFlagWriteQueue | null>(null);
  const completingRef = useRef(false);
  /** True after POST /test/submit succeeded — Results retry must not re-submit. */
  const sessionSubmittedOnBackendRef = useRef(false);
  const bankDifficultyRef = useRef<TrainBankDifficulty>('Medium');
  const questionsRef = useRef<TrainQuestionRow[]>([]);
  questionsRef.current = questions;

  const exitToJourney = () => {
    if (subject) {
      router.replace(`/journey/${subject}` as Href);
      return;
    }
    if (router.canGoBack()) {
      router.back();
    }
  };

  const resetToInstructions = useCallback(() => {
    startGenerationRef.current += 1;
    startingRef.current = false;
    finalizedRef.current = false;
    completingRef.current = false;
    sessionSubmittedOnBackendRef.current = false;
    writeQueueRef.current = null;
    flagQueueRef.current = null;
    setQuestions([]);
    setExpectedTotal(0);
    setAnswers([]);
    setSessionEndsAtMs(null);
    setSessionId(null);
    setApiResults(null);
    setInitialAnswers(undefined);
    setInitialFlags(undefined);
    setError(null);
    setPhase('instructions');
  }, []);

  /** Route entry / subject change → instructions only (no paper, no timer). */
  useEffect(() => {
    if (!subject) {
      startGenerationRef.current += 1;
      startingRef.current = false;
      finalizedRef.current = false;
      setPhase('error');
      setError(COPY.missingSubjectBody);
      setQuestions([]);
      setAnswers([]);
      setSessionEndsAtMs(null);
      setSessionId(null);
      setApiResults(null);
      return;
    }
    resetToInstructions();
  }, [subject, resetToInstructions]);

  const startTest = () => {
    if (!subject || startingRef.current) {
      return;
    }
    startingRef.current = true;
    const generation = startGenerationRef.current + 1;
    startGenerationRef.current = generation;
    finalizedRef.current = false;
    completingRef.current = false;
    sessionSubmittedOnBackendRef.current = false;
    writeQueueRef.current = null;
    flagQueueRef.current = null;
    setPhase('loading');
    setError(null);
    setAnswers([]);
    setSessionEndsAtMs(null);
    setApiResults(null);
    setInitialAnswers(undefined);
    setInitialFlags(undefined);

    startTestSession({ subject })
      .then((loaded) => {
        if (generation !== startGenerationRef.current) {
          return;
        }
        writeQueueRef.current = TrainAnswerWriteQueue.forTest(loaded.sessionId);
        flagQueueRef.current = new TestFlagWriteQueue(loaded.sessionId);
        bankDifficultyRef.current = loaded.bankDifficulty;
        setSessionId(loaded.sessionId);
        setQuestions(loaded.questions);
        setExpectedTotal(loaded.totalQuestions);
        setInitialAnswers(loaded.initialAnswers);
        setInitialFlags(loaded.initialFlags);
        finalizedRef.current = false;
        setAnswers([]);
        setSessionEndsAtMs(loaded.expiresAtMs);
        setSessionKey((k) => k + 1);
        setPhase('play');
        startingRef.current = false;
      })
      .catch((err: unknown) => {
        if (generation !== startGenerationRef.current) {
          return;
        }
        if (isStaleChildResponse(err)) {
          startingRef.current = false;
          setPhase('instructions');
          return;
        }
        startingRef.current = false;
        void err;
        setError(COPY.startErrorBody);
        setQuestions([]);
        setExpectedTotal(0);
        setSessionEndsAtMs(null);
        setSessionId(null);
        setPhase('error');
      });
  };

  const onAnswerChange = (
    sessionIndex: number,
    letter: OptionLetter,
  ) => {
    if (sessionId == null) {
      return;
    }
    const q = questionsRef.current[sessionIndex];
    const options = q?.backendOptions;
    if (!options || !writeQueueRef.current) {
      return;
    }
    void writeQueueRef.current
      .enqueue(sessionIndex, letter, options)
      .catch(() => {
        // Surface on finalize; keep gameplay responsive.
      });
  };

  const onFlagChange = (sessionIndex: number, flagged: boolean) => {
    if (sessionId == null) {
      return;
    }
    const queue =
      flagQueueRef.current ?? new TestFlagWriteQueue(sessionId);
    flagQueueRef.current = queue;
    void queue.enqueue(sessionIndex, flagged).catch(() => {
      // Surface on finalize; keep gameplay responsive.
    });
  };

  const onBeforeSeeResults = async (_runAnswers: TrainAnswerRecord[]) => {
    if (sessionId == null || !subject) {
      return;
    }
    if (completingRef.current) {
      throw new Error(COPY.finishErrorBody);
    }
    completingRef.current = true;
    try {
      const queue =
        writeQueueRef.current ?? TrainAnswerWriteQueue.forTest(sessionId);
      writeQueueRef.current = queue;
      const flagQueue =
        flagQueueRef.current ?? new TestFlagWriteQueue(sessionId);
      flagQueueRef.current = flagQueue;

      if (!sessionSubmittedOnBackendRef.current) {
        await queue.drain();
        await flagQueue.drain();
        await submitTest({ session_id: sessionId });
        sessionSubmittedOnBackendRef.current = true;
      }

      // Test DTO uses incorrect_count / score_percentage — narrow then adapt.
      const rawResults: unknown = await getSessionResults(sessionId);
      if (!isTestResultsPayload(rawResults)) {
        throw new Error('Test Results response was malformed.');
      }
      const shared = testResultsToShared(rawResults);
      const hydrated = hydrateTrainResultFromApi({
        results: shared,
        subject,
        topicSlug: 'test',
        topicLabel: 'Test',
        difficulty: 'medium',
        bankDifficulty: bankDifficultyRef.current,
      });
      setApiResults({
        subject,
        topicSlug: 'test',
        topicLabel: 'Test',
        difficulty: 'medium',
        questionCount: hydrated.totalQuestions,
        title: COPY.title(subjectTypeLabel),
        answers: hydrated.answers,
        questions: hydrated.questions,
        totalQuestions: hydrated.totalQuestions,
        totalCorrect: hydrated.totalCorrect,
        completedAt: Date.now(),
        sessionId: hydrated.sessionId,
        source: 'api',
      });
    } catch (err) {
      completingRef.current = false;
      void err;
      throw new Error(COPY.finishErrorBody);
    }
  };

  const onSeeResults = (runAnswers: TrainAnswerRecord[]) => {
    setAnswers(runAnswers);
    setPhase('results');
  };

  const onTryAgain = () => {
    // Same subject → Instructions. Do NOT resume completed backend session.
    if (!subject) {
      router.replace(Routes.Home as Href);
      return;
    }
    resetToInstructions();
  };

  const onHome = () => {
    router.replace(Routes.Home as Href);
  };

  const quizTitle = COPY.title(subjectTypeLabel || 'Subject');
  const quizSubtitle = COPY.subtitle(
    questions.length,
    expectedTotal || questions.length,
  );

  const resultsSnapshot: TrainResultSnapshot | null =
    phase === 'results' ? apiResults : null;

  if (!subject || phase === 'error') {
    return (
      <View
        style={[
          styles.centerRoot,
          {
            paddingTop: insets.top + 24,
            paddingBottom: insets.bottom + 24,
            paddingHorizontal: 24,
          },
        ]}
      >
        <View style={styles.errorCard}>
          <Text style={styles.errorTitle}>
            {subject
              ? error === COPY.finishErrorBody
                ? COPY.finishErrorTitle
                : error === COPY.startErrorBody
                  ? COPY.startErrorTitle
                  : COPY.errorTitle
              : COPY.missingSubjectTitle}
          </Text>
          <Text style={styles.errorBody}>
            {error ?? COPY.missingSubjectBody}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={COPY.back}
            onPress={
              subject
                ? () => {
                    resetToInstructions();
                  }
                : exitToJourney
            }
            style={styles.cta}
          >
            <Text style={styles.ctaLabel}>
              {subject ? COPY.goBack : COPY.back}
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  if (phase === 'instructions') {
    return (
      <TestInstructionsView
        subject={subject}
        subjectLabel={subjectTypeLabel}
        starting={false}
        onBack={exitToJourney}
        onStart={startTest}
      />
    );
  }

  if (phase === 'loading') {
    return (
      <View
        style={[
          styles.centerRoot,
          { paddingTop: insets.top, paddingBottom: insets.bottom },
        ]}
      >
        <ActivityIndicator color={TEST.loadingText} />
        <Text style={styles.loadingText}>
          {COPY.loading(subjectTypeLabel)}
        </Text>
      </View>
    );
  }

  if (phase === 'results' && resultsSnapshot) {
    return (
      <TrainResultsView
        result={resultsSnapshot}
        onTryAgain={onTryAgain}
        onHome={onHome}
      />
    );
  }

  return (
    <TrainQuizPlayer
      key={sessionKey}
      title={quizTitle}
      subtitle={quizSubtitle}
      questions={questions}
      onExit={exitToJourney}
      onSeeResults={onSeeResults}
      sessionEndsAtMs={sessionEndsAtMs ?? undefined}
      deferCorrectness
      onAnswerChange={onAnswerChange}
      onBeforeSeeResults={onBeforeSeeResults}
      initialAnswers={initialAnswers}
      initialFlags={initialFlags}
      allowUnansweredNavigation
      showQuestionNavigator
      allowFlagging
      requireFinishReview
      showEndTest
      onFlagChange={onFlagChange}
    />
  );
}

function isTestResultsPayload(
  value: unknown,
): value is TestResultsResponse {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.session_id === 'number' &&
    typeof record.incorrect_count === 'number' &&
    typeof record.score_percentage === 'number' &&
    Array.isArray(record.questions)
  );
}

const styles = StyleSheet.create({
  centerRoot: {
    flex: 1,
    backgroundColor: TEST.background,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: {
    fontFamily: fonts.display,
    fontSize: 16,
    fontWeight: '500',
    color: TEST.loadingText,
    textAlign: 'center',
    paddingHorizontal: 24,
  },
  errorCard: {
    maxWidth: TEST.emptyMaxWidth,
    width: '100%',
    borderRadius: 24,
    backgroundColor: TEST.panel,
    borderWidth: 1,
    borderColor: TEST.errorBorder,
    padding: 32,
    alignItems: 'center',
  },
  errorTitle: {
    fontFamily: fonts.display,
    fontSize: 24,
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: 12,
    textAlign: 'center',
  },
  errorBody: {
    fontFamily: fonts.display,
    fontSize: 14,
    fontWeight: '500',
    color: TEST.errorText,
    marginBottom: 24,
    textAlign: 'center',
  },
  cta: {
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 16,
    backgroundColor: TEST.cta,
  },
  ctaLabel: {
    fontFamily: fonts.display,
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
});
