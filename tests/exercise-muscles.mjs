import assert from 'node:assert/strict';
import { allExercises, exerciseById } from '../js/analytics.js';
import { GROUP_ORDER } from '../js/exercises.js';
import { MUSCLES, MUSCLE_LABEL, exerciseMuscles } from '../js/muscles.js';
import { muscleThumb, musclePanel } from '../js/views/exercise-muscles.js';
import { renderExerciseDetail } from '../js/views/exercises.js';
import { exerciseRow } from '../js/views/picker.js';

const seen = new Set();
for (const ex of allExercises()) {
  const panel = musclePanel(ex);
  assert.ok(panel && renderExerciseDetail({ id: ex.id }).html.includes(panel), ex.name);
  assert.match(exerciseRow(ex), /muscle-thumb/);
  const weights = exerciseMuscles(ex);
  const max = Math.max(...Object.values(weights));
  assert.equal(panel.match(/data-muscle-zone=/g).length, Object.keys(weights).length);
  for (const [key, weight] of Object.entries(weights)) {
    const group = weight === max ? 'main' : 'extra';
    assert.ok(panel.includes(`is-${group}" data-muscle-zone="${key}"`), ex.name);
    assert.ok(panel.includes(MUSCLE_LABEL[key]));
    assert.equal(muscleThumb(ex).includes(`data-muscle-zone="${key}"`), weight === max);
    seen.add(key);
  }
}
assert.deepEqual(seen, new Set(MUSCLES));
assert.match(muscleThumb(exerciseById('curl')), /figure--front/);
assert.match(muscleThumb(exerciseById('pushdown')), /figure--back/);
assert.match(muscleThumb(exerciseById('hip-thrust')), /data-muscle-zone="glutes"/);
assert.match(musclePanel(exerciseById('bench-press')), /Грудь.*\s+.*Трицепс, Плечи/);
assert.doesNotMatch(musclePanel(exerciseById('plank')), /Также работают/);
for (const group of GROUP_ORDER) {
  const ex = { id: 'custom-test', name: '"<тест>"', custom: true, group };
  assert.match(musclePanel(ex), /Примерная схема/);
  assert.doesNotMatch(muscleThumb(ex, true), /<тест>/);
}
assert.equal(muscleThumb(null), '');
console.log('PASS: exercise images, primary and supporting groups, tied loads, custom exercises, all 11 zones');
