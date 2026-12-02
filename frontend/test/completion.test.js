import test from 'node:test';
import assert from 'node:assert/strict';
import { isCompleted, lessonParts, splitByCompletion, swapOrders } from '../src/course/completion.js';

const lesson = (id, order) => ({ key: `block-${id}`, block: { id }, order });
const quiz = (id, order, lastScore = null) => ({ key: `quiz-${id}`, quiz: { id, lastScore }, order });

test('marked lessons and taken quizzes count as complete; order is kept', () => {
  const items = [lesson(1, 1), quiz(2, 2, { score: 1, maxScore: 1 }), lesson(3, 3), quiz(4, 4)];
  assert.equal(isCompleted(items[0], [1]), true);
  assert.equal(isCompleted(items[3], [4]), false, 'a quiz is only complete once taken');
  const { todo, done } = splitByCompletion(items, [3]);
  assert.deepEqual(todo.map((item) => item.key), ['block-1', 'quiz-4']);
  assert.deepEqual(done.map((item) => item.key), ['quiz-2', 'block-3']);
});

test('moving swaps positions with the neighbour, and stops at the ends', () => {
  const items = [lesson(10, 1), quiz(11, 2), lesson(12, 5)];
  assert.deepEqual(swapOrders(items, 2, 'up'), { 12: 2, 11: 5 });
  assert.deepEqual(swapOrders(items, 0, 'down'), { 10: 2, 11: 1 });
  assert.equal(swapOrders(items, 0, 'up'), null);
  assert.equal(swapOrders(items, 2, 'down'), null);
});

test('lesson cards describe what the lesson contains', () => {
  assert.equal(lessonParts([{ type: 'text' }]), 'Reading');
  assert.equal(lessonParts([{ type: 'text' }, { type: 'pdf' }, { type: 'video' }]), 'Reading, PDF and Video');
  assert.equal(lessonParts([{ type: 'video' }, { type: 'pdf' }]), 'PDF and Video');
  assert.equal(lessonParts([]), 'Lesson');
});
