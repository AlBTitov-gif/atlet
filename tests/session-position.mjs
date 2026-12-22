import assert from 'node:assert/strict';
import { load, save } from '../js/store.js';
globalThis.document = { addEventListener() {} };
const {
  startSession, startEmpty, currentSessionItem, updateSet, completeSet, uncompleteSet,
  addExercise, removeItem, moveItem, replaceExercise, addSet, activeSession,
} = await import('../js/session.js');

const memory = new Map();
globalThis.localStorage = {
  getItem: key => memory.get(key) ?? null,
  setItem: (key, value) => memory.set(key, value),
  removeItem: key => memory.delete(key),
};
const draft = startSession({ items: ['curl', 'squat', 'curl', 'plank'].map(exerciseId =>
  ({ exerciseId, sets: 2, reps: '10' })) });
const [a, b, c, d] = draft.workout.items;
assert.equal(currentSessionItem(), null);
const complete = (it, n) => completeSet(it.id, it.sets[n].id, { startRest: false });
updateSet(c.id, c.sets[0].id, { weight: 12 });
assert.equal(currentSessionItem(), c);
complete(c, 0);
const completed = structuredClone(c.sets[0]);
assert.equal(currentSessionItem(), c);
delete draft.currentItemId;
assert.equal(currentSessionItem(), c);
d.collapsed = true;
assert.equal(complete(c, 1).nextItem, d);
assert.equal(d.collapsed, false);
assert.equal(currentSessionItem(), d);
assert.equal(completed.weight, 12);
assert.deepEqual(c.sets[0], completed);
uncompleteSet(c.id, c.sets[1].id);
assert.equal(currentSessionItem(), c);
moveItem(c.id, -1);
assert.equal(currentSessionItem(), c);
replaceExercise(c.id, 'bench-press');
assert.equal(currentSessionItem().id, c.id);
addSet(b.id);
assert.equal(currentSessionItem(), b);
const added = addExercise('squat');
assert.equal(currentSessionItem(), added);
removeItem(added.id);
assert.equal(currentSessionItem(), d);
save({ immediate: true });
load();
assert.equal(currentSessionItem().id, d.id);
assert.equal(activeSession().workout.items[0].id, a.id);

const pair = startSession({ items: ['curl', 'squat'].map(exerciseId => ({ exerciseId, sets: 1, reps: '10' })) });
const [first, second] = pair.workout.items;
complete(second, 0);
assert.equal(currentSessionItem(), first);
complete(first, 0);
assert.equal(currentSessionItem(), first);
delete pair.currentItemId;
second.sets[0].completedAt = 1;
assert.equal(currentSessionItem(), first);
startEmpty();
assert.equal(currentSessionItem(), null);
console.log('PASS: session position, out-of-order and repeated exercises, old drafts, undo, reorder, reload and reset');
