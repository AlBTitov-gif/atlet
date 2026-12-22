import assert from 'node:assert/strict';
import { state, defaultState } from '../js/store.js';
import { muscleSessionStats, muscleTarget, muscleProgress } from '../js/analytics.js';
import { isoDate, addDays } from '../js/utils.js';
import { progressRange, periodBins } from '../js/periods.js';
import { musclePoints, muscleChart } from '../js/views/muscle-chart.js';

Object.assign(state, defaultState());
const today = new Date();
state.firstInstallDate = isoDate(addDays(today, -610));
state.workouts = [0, 3, 6, 6, 7, 29, 30, 89, 90, 600].map((age, i) => ({
  id: 'w' + i, date: isoDate(addDays(today, -age)), finishedAt: +today,
  items: [{ exerciseId: 'bench-press', sets: [
    ...Array.from({ length: 3 }, () => ({ done: true, weight: 40, reps: 8 })),
    { done: false, weight: 100, reps: 10 },
  ] }],
}));
for (const [period, count] of [['week', 4], ['month', 6], ['quarter', 8], ['all', 10]]) {
  const { from, to, days } = progressRange(period);
  const weekly = period === 'week';
  const bins = periodBins(from, to, 10);
  const rows = muscleSessionStats(from, to, { decayDays: weekly ? 7 : 0, bins });
  const target = muscleTarget(period, days);
  const chest = rows.find(row => row.muscle === 'chest');
  const points = musclePoints(chest.series, target, weekly);
  assert.equal(points.length, bins.length);
  assert.equal(points.reduce((n, p) => n + p.sets, 0), count * 3);
  assert.equal(points.reduce((n, p) => n + p.volume, 0), count * 960);
  for (const row of rows) {
    const end = musclePoints(row.series, target, weekly).at(-1);
    assert.equal(end.goal, muscleProgress(row.sessionsEff, period, days).rawPct);
  }
  assert.match(muscleChart([rows.find(row => row.muscle === 'calves')], target, weekly), /нет нагрузки/);
  if (weekly) {
    assert.equal(points[0].goal, 200);
    assert.equal(points[1].sets, 0);
    assert.ok(Math.abs(points[1].goal - 200 * 6 / 7) < 0.01);
    assert.ok(points.at(-1).goal > 100);
  } else {
    assert.ok(points.every((p, i) => !i || p.goal >= points[i-1].goal));
  }
}
console.log('PASS: muscle charts, selected range, weighted goal, decay, overflow, volume, completed sets and empty groups');
