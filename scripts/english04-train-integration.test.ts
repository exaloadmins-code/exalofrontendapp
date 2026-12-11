/**
 * ENGLISH-04 — static frontend Train integration checks, adapted for the
 * authenticated child-profile contract.
 * Run: npm run test:english-train
 *
 * Does not call the backend or touch any database.
 * Avoids importing React Native barrels where possible (source text checks).
 */
// @ts-nocheck

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TRAIN_ENGLISH_TOPICS } from '../src/constants/train';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const readSrc = (rel) => readFileSync(join(root, rel), 'utf8');

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(
      `${message}\n  expected: ${JSON.stringify(expected)}\n  actual:   ${JSON.stringify(actual)}`,
    );
  }
}

const expectedTopics = [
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

assertEqual(TRAIN_ENGLISH_TOPICS.length, 10, 'exactly 10 English topic cards');
expectedTopics.forEach(([slug, label], index) => {
  assertEqual(TRAIN_ENGLISH_TOPICS[index].slug, slug, `topic ${index + 1} slug`);
  assertEqual(TRAIN_ENGLISH_TOPICS[index].label, label, `topic ${index + 1} label`);
});

const questionBank = readSrc('src/services/trainQuestions/questionBank.ts');
const englishSeedsStart = questionBank.indexOf('const ENGLISH_SEEDS');
assert(englishSeedsStart >= 0, 'ENGLISH_SEEDS present');
const afterEnglish = questionBank.slice(englishSeedsStart);
const nextConst = afterEnglish.indexOf('\nconst ', 1);
const englishBlock = nextConst >= 0 ? afterEnglish.slice(0, nextConst) : afterEnglish;
const englishSeedBlocks = (englishBlock.match(/\bdistractors\s*:/g) || []).length;
assertEqual(englishSeedBlocks, 60, '60 local English demo seed entries preserved');
const bankHash = createHash('sha256').update(questionBank).digest('hex');
console.log('questionBank.ts sha256:', bankHash);

const gameplay = readSrc('app/train/[subject]/[topic]/index.tsx');
assert(gameplay.includes('startEnglishTrainSession'), 'gameplay uses English API loader');
assert(gameplay.includes('does not fall back to local questions'), 'API failure is not a local fallback');
assert(!gameplay.includes('getEnglishTrainMode'), 'gameplay does not read a train mode flag');
assert(!gameplay.includes('EXPO_PUBLIC_ENGLISH_TRAIN_MODE'), 'gameplay does not read the retired mode variable');
assert(!gameplay.includes("englishMode === 'demo'"), 'gameplay has no demonstration branch');
assert(!gameplay.includes('loadTrainQuestions'), 'gameplay does not select the local question loader');
assert(!gameplay.includes('demoBanner'), 'gameplay does not render a demonstration banner');
assert(!gameplay.includes("source: 'local'"), 'gameplay does not store a local Train result');
assert(!gameplay.includes('reloadToken'), 'initial load does not keep a reload token');
assert(!gameplay.includes('retryLoad'), 'initial load does not expose a retry handler');
assert(
  !gameplay.includes('COPY.retry'),
  'initial loading-error card does not expose the premature Retry control',
);
assert(gameplay.includes('accessibilityLabel={COPY.back}'), 'loading-error card keeps Back');
assert(
  gameplay.includes('onPress={exitToSelection}'),
  'Back leaves the loading error through the existing exit path',
);
assert(gameplay.includes('isStaleChildResponse'), 'stale child response stays explicit');
assert(!gameplay.includes('getDevUserId'), 'gameplay does not use the legacy development user');
assert(!gameplay.includes('LOCAL_REPEAT_TO_FILL'), 'API gameplay screen must not reference LOCAL_REPEAT_TO_FILL');

const englishLoader = readSrc('src/services/trainQuestions/loadEnglishTrainSession.ts');
assert(englishLoader.includes("subject: 'english'"), 'API subject is english');
assert(englishLoader.includes('child_profile_id: childProfileId'), 'sends the active child profile id');
assert(englishLoader.includes('runForActiveChild'), 'uses the shared active-child guard');
assert(englishLoader.includes('assertCurrentEpoch'), 'discards a response after the child epoch changes');
assert(englishLoader.includes('startTrain('), 'uses shared Train API client');
assert(englishLoader.includes('isEmptyPoolError'), 'empty pool mapped to informative error');
assert(!englishLoader.includes('loadTrainQuestions'), 'English API loader never imports local bank');
assert(!englishLoader.includes('getDevUserId'), 'English API loader does not use the legacy development user');
assert(!englishLoader.includes('user_id'), 'English API loader does not send a legacy user id');
assert(!englishLoader.includes('generateQuestions'), 'English API loader does not build local questions');

const mathsLoader = readSrc('src/services/trainQuestions/loadMathsTrainSession.ts');
assert(mathsLoader.includes("subject: 'maths'"), 'Maths loader still maths-only');
assert(mathsLoader.includes('startMathsTrainSession is Maths-only'), 'Maths guard preserved');
assert(mathsLoader.includes('runForActiveChild'), 'Maths still uses the active-child guard');
assert(mathsLoader.includes('child_profile_id: childProfileId'), 'Maths still sends the child profile id');
assert(!mathsLoader.includes('getDevUserId'), 'Maths loader does not return to the legacy development user');

const release = readSrc('src/auth/releaseChildLearningState.ts');
assert(release.includes('advanceLearningEpoch'), 'child change advances the learning epoch');

const envSource = readSrc('src/config/env.ts');
assert(!envSource.includes('getEnglishTrainMode'), 'train mode helper is removed');
assert(!envSource.includes('EXPO_PUBLIC_ENGLISH_TRAIN_MODE'), 'retired train mode variable is not read');

const exampleEnv = readSrc('.env.example');
assert(!exampleEnv.includes('EXPO_PUBLIC_ENGLISH_TRAIN_MODE'), 'example env no longer documents the retired variable');

const demoCopy = readSrc('src/constants/trainGameplay.ts');
assert(
  !demoCopy.includes('Demonstration questions — not the full English question bank.'),
  'demonstration banner copy is removed from Train gameplay copy',
);
assert(
  !demoCopy.includes("retry: 'Retry'"),
  'premature Train loading Retry copy is absent from Train gameplay copy',
);

const player = readSrc('src/components/train/TrainQuizPlayer.tsx');
assert(player.includes('<ScrollView'), 'Train player scroll container remains');
assert(player.includes('ref={questionScrollRef}'), 'scroll reset targets the question content');
assert(
  player.includes('scrollTo({ x: 0, y: 0, animated: false })'),
  'question transitions reset scroll without animation',
);
assert(
  player.includes('displayedQuestionScrollKey'),
  'scroll reset uses displayed-question identity',
);
assert(player.includes('useLayoutEffect'), 'scroll reset runs before paint');

console.log('ENGLISH-04 frontend static checks: PASS');
