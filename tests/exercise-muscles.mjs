import assert from 'node:assert/strict';
import { allExercises, exerciseById } from '../js/analytics.js';
import { GROUP_ORDER } from '../js/exercises.js';
import { MUSCLES, MUSCLE_LABEL, exerciseMuscles } from '../js/muscles.js';
import { muscleThumb, musclePanel, musclePicture } from '../js/views/exercise-muscles.js';
import renderExercises, { renderExerciseDetail } from '../js/views/exercises.js';
import { SPORTS } from '../js/sports.js';
import { activityThumb } from '../js/views/calendar-activity.js';
import { exerciseRow } from '../js/views/picker.js';

const library = renderExercises().html;
for (const sport of SPORTS) {
  const ex = exerciseById(sport.id);
  const row = library.split(`data-id="${sport.id}"`)[1].split('</button>')[0];
  for (const html of [row, exerciseRow(ex), activityThumb(sport), activityThumb(ex, true)]) {
    assert.ok(html.includes(`data-photo="${sport.id}"`), sport.name);
    assert.doesNotMatch(html, /data-muscle-zone/);
  }
  assert.ok(activityThumb(ex, true).includes(`data-action="exercise-muscles" data-id="${sport.id}"`));
}
assert.match(activityThumb({ group: 'sport', id: 'custom-test' }), /data-photo="sport-other"/);
assert.match(exerciseRow(exerciseById('curl')), /data-muscle-zone="biceps"/);

const seen = new Set();
for (const ex of allExercises()) {
  const panel = musclePanel(ex);
  assert.ok(panel && renderExerciseDetail({ id: ex.id }).html.includes(panel), ex.name);
  assert.match(exerciseRow(ex), /muscle-thumb/);
  const weights = exerciseMuscles(ex);
  const max = Math.max(...Object.values(weights));
  assert.doesNotMatch(panel, /mask-image|clip-path|polygon\(/);
  const views = [...panel.matchAll(/muscle-figure--(front|back)"><svg viewBox="0 0 480 800"[^>]*>(.*?)<\/svg>/gs)];
  assert.ok(views.length > 0 && views.length <= 2, ex.name);
  for (const [, view, paths] of views) {
    for (const [, key, d] of paths.matchAll(/<path [^>]*data-muscle-zone="(\w+)" d="([^"]+)"/g)) {
      const rear = ['back', 'triceps', 'glutes', 'hamstrings', 'calves'].includes(key);
      assert.equal(view, rear ? 'back' : 'front', key);
      const count = ['back', 'core'].includes(key) ? 1 : 2;
      assert.equal(d.match(/M/g)?.length, count, key);
      assert.equal(d.match(/Z/g)?.length, count, key);
      assert.match(d, /C/);
    }
  }
  assert.equal(panel.match(/<path class="muscle-zone /g)?.length, Object.keys(weights).length);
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
const frames = MUSCLES.map(key => {
  const picture = musclePicture([key]);
  assert.ok(picture.includes(`data-muscle-zone="${key}"`));
  return picture.match(/background-position:([\d.]+% [\d.]+%)/)[1];
});
assert.equal(new Set(frames).size, MUSCLES.length);
assert.match(muscleThumb(exerciseById('curl')), /data-muscle-zone="biceps" style="background-position:0% 0%"/);
assert.match(muscleThumb(exerciseById('pushdown')), /data-muscle-zone="triceps" style="background-position:33\.33/);
assert.match(musclePanel(exerciseById('curl')), /figure--front/);
assert.match(musclePanel(exerciseById('pushdown')), /figure--back/);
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
