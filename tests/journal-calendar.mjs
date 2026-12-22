import assert from 'node:assert/strict';
import { calendarActivities, activityNames, activityPicture, activityLegend } from '../js/views/calendar-activity.js';
import { SPORTS } from '../js/sports.js';
import { exerciseMuscles, MUSCLE_LABEL } from '../js/muscles.js';
import { baseExercises } from '../js/exercises.js';
import { state } from '../js/store.js';
import { isoDate } from '../js/utils.js';

globalThis.document = { addEventListener() {} };
const { default: renderJournal, renderWorkoutDetail } = await import('../js/views/journal.js');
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
const done = exerciseId => ({ exerciseId, sets: [{ done: true }] });
const football = done('sport-football');
const shoulder = done('ohp');
const days = calendarActivities([
  workout(1, football, football),
  workout(2, gym, shoulder, gym),
  workout(3, football), workout(3, shoulder, gym),
  workout(4, gym, { ...shoulder, sets: [{ done: false }] }),
  workout(5, football, sport, done('sport-basketball')),
  workout(6, { exerciseId: 'squat', sets: [{ reps: 6 }] }),
  workout(7, { ...gym, sets: [{ done: false }] }),
  { ...workout(8, gym), finishedAt: null },
  workout(9, done('curl'), done('pushdown')),
  workout(10, done('curl'), done('curl')),
  workout(11, gym, shoulder, done('pull-up'), done('squat'), done('curl')),
  { ...workout(10, gym), date: '1999-01-01' },
], month);
const art = n => activityPicture(days.get(date(n)));
assert.equal(days.size, 10);
assert.equal(art(1).match(/data-photo="sport-football"/g).length, 1);
assert.doesNotMatch(art(1), /muscle-zone/);
assert.doesNotMatch(activityLegend(days.values()), /\p{Extended_Pictographic}/u);
assert.equal(activityNames(days.get(date(2))), 'Грудь, Плечи');
assert.equal(art(2).match(/data-muscle-zone="chest"/g).length, 1);
assert.match(art(2), /data-muscle-zone="shoulders"/);
assert.doesNotMatch(art(2), /triceps/);
assert.match(art(3), /data-photo="sport-football"/);
assert.match(art(3), /data-muscle-zone="chest"/);
assert.equal(activityNames(days.get(date(4))), 'Грудь');
assert.match(art(5), /\+1/);
assert.match(activityLegend([days.get(date(5))]), /Баскетбол/);
assert.match(art(6), /quads/);
assert.doesNotMatch(art(7), /data-muscle-zone/);
assert.match(art(7), /data-equipment/);
assert.match(art(9), /data-count="2".*data-muscle-zone="biceps".*data-muscle-zone="triceps"/);
assert.match(art(10), /data-count="1".*data-muscle-zone="biceps"/);
assert.doesNotMatch(art(10), /muscle-figure/);
assert.equal(art(11).match(/data-muscle-zone=/g).length, 4);
assert.match(art(11), /\+1/);
assert.match(activityLegend([days.get(date(11))]), /Бицепс/);
const symbols = new Set();
for (const ex of [...SPORTS, ...baseExercises()]) {
  const day = calendarActivities([workout(1, done(ex.id))]).get(date(1));
  assert.ok(activityNames(day), ex.name);
  if (ex.id.startsWith('sport-')) {
    const picture = activityPicture(day);
    assert.ok(picture.includes(`data-photo="${ex.id}"`));
    const coords = picture.match(/background-position:(\d+)% (\d+)%/);
    assert.ok(coords && coords.slice(1).every(n => Number(n) <= 100 && Number(n) % 25 === 0));
    symbols.add(coords[0]);
  }
}
assert.equal(symbols.size, SPORTS.length);
const detail = (name, ...items) => {
  state.workouts = [{ ...workout(1, ...items), name, id: 'one' }];
  return renderWorkoutDetail({ id: 'one' }).html;
};
const horse = detail('Конный спорт', done('sport-equestrian'));
const heading = horse.split('<div class="metrics"')[0];
assert.match(heading, /data-photo="sport-equestrian".*class="h2">Конный спорт<.*class="tiny"/s);
assert.equal(heading.match(/Конный спорт/g).length, 1);
assert.doesNotMatch(horse, /cal-key/);
assert.equal(horse.match(/data-photo="sport-equestrian"/g).length, 1);
assert.match(horse, /wo-ex.*data-action="exercise-muscles".*data-muscle-zone="core"/s);
const bars = html => html.split('<div class="gbar">').slice(1).map(row => {
  const [, label] = row.match(/class="wo-load__photo" title="([^"]+)"/);
  const [, key] = row.match(/data-muscle-zone="([a-z]+)"/);
  const [, load] = row.match(/style="--load:(\d+)"/);
  const [, value] = row.match(/class="gbar__val num">(\d+)%/);
  assert.equal(MUSCLE_LABEL[key], label);
  assert.ok(row.includes(`aria-label="${label}"`));
  assert.equal(load, value);
  assert.ok(Number(load) > 0 && Number(load) <= 100);
  return [label, Number(value)];
});
assert.deepEqual(bars(horse), [
  ['Пресс', 90], ['Спина', 60], ['Бицепс бедра', 60], ['Ягодицы', 50],
  ['Квадрицепс', 50], ['Голень', 30], ['Предплечья', 20],
]);
for (const { id, name } of SPORTS) {
  const expected = Object.entries(exerciseMuscles({ id, sport: true }))
    .map(([key, weight]) => [MUSCLE_LABEL[key], Math.round(weight * 100)])
    .sort((a, b) => b[1] - a[1]);
  const html = detail(name, done(id), done(id));
  assert.deepEqual(bars(html), expected, name);
  assert.doesNotMatch(html, /class="gbar__label"/);
}
assert.doesNotMatch(detail('Зал', gym, { ...sport, sets: [{ done: false }] }), /wo-load/);
assert.doesNotMatch(detail('Дорожка', done('treadmill')), /wo-load/);
assert.equal(detail('Два вида спорта', football, sport).match(/wo-load__name/g).length, 2);
const mixed = detail('Зал & спорт', football, gym, shoulder);
assert.match(mixed, /wo-load__name">Футбол.*Подходы по группам мышц.*gbar__label">Грудь/s);
assert.match(mixed, /wo-picture.*sport-football.*data-muscle-zone="chest".*data-muscle-zone="shoulders".*Зал &amp; спорт/s);
assert.match(mixed, /wo-ex.*data-id="bench-press".*data-muscle-zone="chest"/s);
assert.doesNotMatch(detail('Без подходов'), /cal-key|undefined/);
state.customExercises = [{ id: 'my-lift', group: 'chest', custom: true }];
assert.match(activityPicture(calendarActivities([workout(1, done('my-lift'))]).get(date(1))), /chest/);
console.log('PASS: calendar pictures for every exercise and sport, mixed dates, primary muscles, legacy and custom entries');
console.log('PASS: journal distinguishes gym, sport, mixed days, skipped sets and unfinished workouts');
