import assert from 'node:assert/strict';
import { calendarActivities, activityNames, activityPicture, activityLegend, workoutTitle } from '../js/views/calendar-activity.js';
import { SPORTS } from '../js/sports.js';
import { exerciseMuscles, MUSCLE_LABEL } from '../js/muscles.js';
import { baseExercises } from '../js/exercises.js';
import { state } from '../js/store.js';
import { isoDate } from '../js/utils.js';

globalThis.document = { addEventListener() {} };
const { default: renderJournal, renderWorkoutDetail } = await import('../js/views/journal.js');
const { default: renderToday } = await import('../js/views/today.js');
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
const legacy = {
  ...workout(1, gym, shoulder, done('curl'), gym, { ...done('pushdown'), sets: [{ done: false }] }),
  id: 'legacy', name: 'Грудь + бицепс · Грудь · Бицепс', programId: 'old',
};
const original = structuredClone(legacy);
const expectedTitle = 'Грудь + бицепс + плечи';
state.workouts = [legacy];
for (const view of [renderToday(), renderJournal(), renderWorkoutDetail({ id: legacy.id })]) {
  assert.ok(view.html.includes('>' + expectedTitle + '<'));
  assert.ok(!view.html.includes(legacy.name));
}
assert.deepEqual(legacy, original);
assert.equal(workoutTitle({ ...legacy, programId: null }), expectedTitle);
assert.equal(workoutTitle({ ...legacy, items: [gym, gym] }), 'Грудь');
assert.equal(workoutTitle({ ...legacy, name: 'Вечер с друзьями' }), 'Вечер с друзьями');
assert.equal(workoutTitle({ ...legacy, name: 'Мой день', customName: true }), 'Мой день');
assert.equal(workoutTitle({ ...legacy, customName: true, name: 'Грудь' }), 'Грудь');
assert.equal(workoutTitle({ ...legacy, items: [football] }), 'Футбол');
assert.equal(workoutTitle({ ...legacy, items: [done('sport-equestrian')] }), 'Конный спорт');
assert.equal(workoutTitle({ ...legacy, items: [] }), legacy.name);
assert.equal(workoutTitle({ ...legacy, name: 'Свободная тренировка', programId: null }), 'Грудь + плечи + бицепс');
assert.equal(workoutTitle({ ...legacy, finishedAt: null }), expectedTitle + ' + трицепс');
state.workouts = [
  { ...workout(1, gym, done('curl'), { ...shoulder, sets: [{ done: false }] }), id: 'lift', name: 'Зал' },
  { ...workout(1, football), id: 'match', name: 'Футбол' },
  { ...workout(2, done('sport-equestrian')), id: 'ride', name: 'Конный спорт' },
];
for (const list of [renderToday().html, renderJournal().html.split('class="month-block"')[1]]) {
  const row = id => list.split(`data-action="open-workout" data-id="${id}">`)[1].split('</button>')[0];
  assert.match(row('lift'), /wo-picture.*data-muscle-zone="chest".*data-muscle-zone="biceps".*list__label.*Зал/s);
  assert.doesNotMatch(row('lift'), /shoulders|sport-football/);
  assert.match(row('match'), /wo-picture.*data-photo="sport-football".*list__label.*Футбол/s);
  assert.doesNotMatch(row('match'), /data-muscle-zone/);
  assert.match(row('ride'), /data-photo="sport-equestrian"/);
}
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
const bars = html => html.split('<div class="gbar">').slice(1).filter(row => row.includes('wo-load__photo')).map(row => {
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
const press = (count, weight = 60) => ({
  exerciseId: 'bench-press', sets: Array.from({ length: count }, () => ({ done: true, weight, reps: 8 })),
});
const three = press(3);
const saved = structuredClone(three);
const strength = detail('Грудь', three, { ...sport, sets: [{ done: false }] });
assert.deepEqual(three, saved);
assert.deepEqual(bars(strength), [['Грудь', 100], ['Трицепс', 35], ['Плечи', 25]]);
assert.doesNotMatch(strength.split('<h2>Упражнения</h2>')[0], /class="gbar__label"|Плавание/);
assert.deepEqual(bars(detail('Повтор', press(1), press(2))), bars(strength));
assert.deepEqual(bars(detail('Два веса', press(1, 30), press(1, 60)))[0], ['Грудь', 50]);
assert.deepEqual(bars(detail('Больше трёх', press(5)))[0], ['Грудь', 100]);
assert.deepEqual(bars(detail('Пропуск', { ...gym, sets: [{ done: false, weight: 99, reps: 8 }] })), []);
assert.deepEqual(bars(detail('Планка', { exerciseId: 'plank', sets: [{ done: true, duration: 60 }] })), [['Пресс', 17]]);
assert.deepEqual(bars(detail('Старая запись', { exerciseId: 'pull-up', sets: [{ reps: 10 }] })),
  [['Спина', 33], ['Бицепс', 15], ['Предплечья', 7]]);
const allMuscles = new Set();
for (const ex of baseExercises().filter(ex => ex.group !== 'cardio')) {
  const rows = bars(detail(ex.name, { exerciseId: ex.id, sets: [{ done: true, weight: 20, reps: 8, duration: 60 }] }));
  const expected = Object.keys(exerciseMuscles(ex)).map(key => MUSCLE_LABEL[key]);
  assert.deepEqual(rows.map(([label]) => label).sort(), expected.sort(), ex.name);
  rows.forEach(([label]) => allMuscles.add(label));
}
assert.equal(allMuscles.size, 11);
assert.doesNotMatch(detail('Дорожка', done('treadmill')), /wo-load/);
assert.deepEqual(bars(detail('Разминка и жим', done('treadmill'), three)), bars(strength));
assert.equal(detail('Два вида спорта', football, sport).match(/wo-load__name/g).length, 2);
const mixed = detail('Зал & спорт', football, gym, shoulder);
assert.match(mixed, /wo-load__name">Силовые упражнения.*wo-load__name">Футбол/s);
assert.deepEqual(bars(mixed), [...bars(detail('Зал', gym, shoulder)), ...bars(detail('Футбол', football))]);
assert.match(mixed, /wo-picture.*sport-football.*data-muscle-zone="chest".*data-muscle-zone="shoulders".*Зал &amp; спорт/s);
assert.match(mixed, /wo-ex.*data-id="bench-press".*data-muscle-zone="chest"/s);
assert.doesNotMatch(detail('Без подходов'), /cal-key|undefined/);
state.customExercises = [{ id: 'my-lift', group: 'chest', custom: true }];
assert.deepEqual(bars(detail('Своё', { ...press(1), exerciseId: 'my-lift' })), [['Грудь', 33]]);
assert.match(activityPicture(calendarActivities([workout(1, done('my-lift'))]).get(date(1))), /chest/);
console.log('PASS: calendar pictures for every exercise and sport, mixed dates, primary muscles, legacy and custom entries');
console.log('PASS: journal distinguishes gym, sport, mixed days, skipped sets and unfinished workouts');
