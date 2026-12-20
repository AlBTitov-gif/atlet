import assert from 'node:assert/strict';
import { restFor, restValue } from '../js/exercise-rest.js';
import { normalizeProgram, presetPrograms } from '../js/templates.js';

const storage = new Map(), launches = [];
globalThis.localStorage = {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: key => storage.delete(key),
};
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'iPhone' } });
globalThis.document = { addEventListener() {} };
globalThis.window = { location: { assign: url => launches.push(new URL(url).searchParams.get('text')) } };
const store = await import('../js/store.js');
const session = await import('../js/session.js');
const profile = store.state.settings;
Object.assign(profile, {
  restSec: 105, exerciseRest: { squat: 83 }, restEngine: 'iphone', restShortcutReady: true,
});
session.syncTimerSettings();
assert.equal(restFor({ exerciseId: 'bench-press' }, profile), 105);
assert.equal(restFor({ exerciseId: 'squat' }, profile), 83);
assert.equal(restFor({ exerciseId: 'squat', rest: 0 }, profile), 83);
assert.equal(restFor(presetPrograms()[0].days[0].items[0], profile), 120);
for (const value of [-1, 0, 'abc', 10.1, 901, null]) assert.equal(restValue(value), null);
const entry = { exerciseId: 'squat', reps: '8', sets: 3 };
const program = normalizeProgram({ id: 'test', name: 'Test', days: [
  { items: [entry, { ...entry, rest: 'off' }] },
  { items: [{ ...entry, rest: '75' }] },
] });
assert.deepEqual(program.days.flatMap(d => d.items.map(it => it.rest)), [null, 'off', 75]);
store.state.programs = [program];
const [a, b] = session.startFromProgramDay(program, program.days[0]).workout.items;
const complete = (it, index) => session.completeSet(it.id, it.sets[index].id).restStarted;
assert.equal(complete(a, 0), true);
const done = structuredClone(a.sets[0]);
a.sessionRest = 42;
assert.equal(complete(a, 1), true);
assert.deepEqual(a.sets[0], done);
assert.equal(complete(b, 0), false);
assert.deepEqual(launches, ['83', '42']);
store.save({ immediate: true });
const restored = store.load();
const resumed = restored.session.workout.items[0];
assert.equal(restored.settings.exerciseRest.squat, 83);
assert.equal(resumed.sessionRest, 42);
assert.equal(restored.programs[0].days[0].items[0].rest, null);
assert.equal(complete(resumed, 2), true);
const saved = session.finishSession();
assert.equal(saved.items[0].sessionRest, undefined);
const repeat = session.repeatWorkout(saved).workout.items[0];
assert.equal(complete(repeat, 0), true);
const [second] = session.startFromProgramDay(program, program.days[1]).workout.items;
assert.equal(complete(second, 0), true);
second.sessionRest = 'off';
assert.equal(complete(second, 1), false);
restored.settings.autoTimer = false;
session.syncTimerSettings();
second.sessionRest = 90;
assert.equal(complete(second, 2), false);
assert.deepEqual(launches, ['83', '42', '42', '83', '75']);
console.log('PASS: exercise defaults, day and session overrides, disabled rest, reload, repeat and iPhone handoff');
