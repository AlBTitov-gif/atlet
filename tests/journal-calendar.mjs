import assert from 'node:assert/strict';
import { state } from '../js/store.js';
import { isoDate } from '../js/utils.js';

globalThis.document = { addEventListener() {} };
const { default: renderJournal } = await import('../js/views/journal.js');
const month = isoDate(new Date()).slice(0, 7);
const date = day => `${month}-${String(day).padStart(2, '0')}`;
const gym = { exerciseId: 'bench-press', sets: [{ done: true, weight: 20, reps: 10 }] };
const sport = { exerciseId: 'sport-swimming', sets: [{ done: true, duration: 30 }] };
const workout = (day, ...items) => ({ date: date(day), name: 'Тест', finishedAt: 1, items });
state.workouts = [
  workout(1, gym), workout(2, sport),
  workout(3, sport), workout(3, gym),
  workout(4, gym, sport),
  workout(5, sport, { ...gym, sets: [{ done: false }] }),
  { ...workout(6, gym), finishedAt: null },
  workout(7, { exerciseId: 'treadmill', sets: [{ done: true, duration: 20 }] }),
  workout(8, sport), workout(8, sport),
];
const html = renderJournal().html;
const cell = day => html.match(new RegExp(`data-cal-day="${date(day)}"[^>]*`))[0];
assert.match(cell(1), /data-activity="gym".*Зал/s);
assert.match(cell(2), /data-activity="sport".*Спорт/s);
assert.match(cell(3), /data-activity="mixed".*Зал и спорт/s);
assert.match(cell(4), /data-activity="mixed"/);
assert.match(cell(5), /data-activity="sport"/);
assert.match(cell(6), /disabled/);
assert.doesNotMatch(cell(6), /data-activity/);
assert.match(cell(7), /data-activity="gym"/);
assert.match(cell(8), /data-activity="sport"/);
assert.ok(html.includes('Тренировок за месяц — 9 · Дней с занятиями — 7'));
console.log('PASS: journal distinguishes gym, sport, mixed days, skipped sets and unfinished workouts');
