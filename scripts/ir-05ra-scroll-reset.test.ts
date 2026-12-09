/**
 * IR-05R-A — displayed-question scroll identity.
 * Run: npx --yes tsx scripts/ir-05ra-scroll-reset.test.ts
 *
 * Exercises the occurrence key used by TrainQuizPlayer.
 * Does not mount React Native and does not prove a browser scroll offset.
 */
// @ts-nocheck

import {
  displayedQuestionIdentity,
  displayedQuestionScrollKey,
  isAppendedQuestionCollection,
  nextQuestionCollectionGeneration,
  scrollOffsetAfterDisplay,
} from '../src/components/train/displayedQuestionScroll';

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(
      `${message}\n  expected: ${JSON.stringify(expected)}\n  actual:   ${JSON.stringify(actual)}`,
    );
  }
}

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS  ${name}`);
}

function row(id, text, extra = {}) {
  return {
    Question_ID: id,
    Question_Text: text,
    Option_A: 'A1',
    Option_B: 'B1',
    Option_C: 'C1',
    Option_D: 'D1',
    Option_E: null,
    ...extra,
  };
}

function generationAfter(previous, next, generation = 0) {
  return nextQuestionCollectionGeneration(
    generation,
    previous,
    next,
    previous.map(displayedQuestionIdentity),
    next.map(displayedQuestionIdentity),
  );
}

function keyFor(rows, index, generation = 0) {
  const question = rows[index];
  return displayedQuestionScrollKey(
    generation,
    index,
    question ? displayedQuestionIdentity(question) : null,
  );
}

check('initial question key is stable for the first occurrence', () => {
  const questions = [row('EASY-001', 'Passage one'), row('EASY-002', 'Passage two')];
  const first = keyFor(questions, 0);
  const again = keyFor(questions, 0);
  assertEqual(again, first, 'same occurrence keeps one key');
  assertEqual(scrollOffsetAfterDisplay(null, first, 240), 0, 'first display starts at top');
});

check('next and previous change the key and reset offset', () => {
  const questions = [row('EASY-001', 'Passage one'), row('EASY-002', 'Passage two')];
  const first = keyFor(questions, 0);
  const second = keyFor(questions, 1);
  assertEqual(first === second, false, 'next question is a new occurrence');
  assertEqual(scrollOffsetAfterDisplay(first, second, 480), 0, 'next starts at top');
  assertEqual(scrollOffsetAfterDisplay(second, first, 360), 0, 'previous starts at top');
});

check('append keeps the visible key until the index moves', () => {
  const first = row('api-9-q1', 'Batch one question', { backendQuestionNumber: 1 });
  const second = row('api-9-q2', 'Batch one last', { backendQuestionNumber: 2 });
  const added = row('api-9-q3', 'Next batch first', { backendQuestionNumber: 3 });
  const before = [first, second];
  const after = [first, second, added];
  assertEqual(isAppendedQuestionCollection(before, after), true, 'continuous page appends');
  const generation = generationAfter(before, after);
  assertEqual(generation, 0, 'append does not start a new collection generation');
  const visible = keyFor(before, 1);
  const stillVisible = keyFor(after, 1, generation);
  assertEqual(stillVisible, visible, 'the current question is unchanged by the append');
  assertEqual(scrollOffsetAfterDisplay(visible, stillVisible, 500), 500, 'offset survives the append');
  const opened = keyFor(after, 2, generation);
  assertEqual(scrollOffsetAfterDisplay(stillVisible, opened, 500), 0, 'the new page starts at top');
});

check('replaced batch at the same index resets even when that index is reused', () => {
  const before = [row('Q1', 'Same opening'), row('Q2', 'Old sibling')];
  const after = [row('Q1', 'Same opening'), row('Q9', 'New sibling')];
  const generation = generationAfter(before, after);
  assertEqual(generation, 1, 'replacement is a new collection');
  const previous = keyFor(before, 0, 0);
  const next = keyFor(after, 0, generation);
  assertEqual(previous === next, false, 'same index and reused id still change occurrence');
  assertEqual(scrollOffsetAfterDisplay(previous, next, 420), 0, 'reused index starts at top');
});

check('a different session question number is a new occurrence at the same index', () => {
  const before = [row('shared-stem', 'Notice', { backendQuestionNumber: 1 })];
  const after = [row('shared-stem', 'Notice', { backendQuestionNumber: 21 })];
  const generation = generationAfter(before, after);
  const previous = keyFor(before, 0, 0);
  const next = keyFor(after, 0, generation);
  assertEqual(previous === next, false, 'session question number distinguishes the occurrence');
});

check('recreating the same occurrences does not reset', () => {
  const before = [row('EASY-004', 'Planting a bean'), row('EASY-005', 'The match')];
  const after = before.map((question) => ({ ...question }));
  const generation = generationAfter(before, after);
  assertEqual(generation, 0, 'clone keeps the collection generation');
  const previous = keyFor(before, 0, 0);
  const next = keyFor(after, 0, generation);
  assertEqual(next, previous, 'cloned current question keeps its key');
  assertEqual(scrollOffsetAfterDisplay(previous, next, 275), 275, 'recreation keeps the offset');
});

check('answer selection and same-key updates keep the offset', () => {
  const questions = [row('EASY-010', 'Long options')];
  const key = keyFor(questions, 0);
  assertEqual(scrollOffsetAfterDisplay(key, key, 310), 310, 'same question keeps the offset');
});

check('rapid navigation leaves only the final question at the top', () => {
  const questions = [
    row('EASY-001', 'One'),
    row('EASY-002', 'Two'),
    row('EASY-003', 'Three'),
  ];
  let key = null;
  let offset = 0;
  const show = (index, scrolled) => {
    const next = keyFor(questions, index);
    offset = scrollOffsetAfterDisplay(key, next, scrolled);
    key = next;
    return offset;
  };
  show(0, 0);
  offset = 600;
  show(1, offset);
  offset = 700;
  const finalOffset = show(2, offset);
  assertEqual(finalOffset, 0, 'final question starts at top');
  assertEqual(key, keyFor(questions, 2), 'final key is the last question');
  assertEqual(scrollOffsetAfterDisplay(key, key, 180), 180, 'later same-question scroll is kept');
});

console.log(`IR-05R-A scroll identity checks: ${passed} passed`);
