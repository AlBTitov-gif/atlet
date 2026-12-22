import assert from 'node:assert/strict';
import { isoDate, parseDate, addDays } from '../js/utils.js';
import { load, state, defaultState, replaceState, migrate, save, exportJSON } from '../js/store.js';
import { progressRange } from '../js/periods.js';
import { stepsInRange } from '../js/steps.js';
import { muscleSessionStats } from '../js/analytics.js';

const memory = new Map();
globalThis.localStorage = {
  getItem: key => memory.get(key) ?? null,
  setItem: (key,value) => memory.set(key,String(value)),
  removeItem: key => memory.delete(key),
};
const ago = days => isoDate(addDays(new Date(), -days));
load();
assert.equal(state.firstInstallDate, ago(0));
assert.equal(progressRange('all').days, 1);
const today = ago(0);
globalThis.atletInstalledOn = ago(6);
load();
assert.deepEqual(progressRange('all'), { from:ago(6), to:today, days:7, label:'Всё' });
delete globalThis.atletInstalledOn;
load();
assert.equal(state.firstInstallDate, ago(6));
state.steps = { [ago(7)]: 98000, [ago(6)]: 8000, [today]: 4000 };
const range = progressRange('all');
const steps = stepsInRange(range.from, range.to, 8000);
assert.equal(steps.total, 12000);
assert.equal(steps.days, 7);
assert.equal(steps.pct, 12000 / 56000 * 100);
for (const [period,length] of [['week',7],['month',30],['quarter',90]]) {
  assert.equal(progressRange(period).days, length);
}
const legacy = {workouts:[], programs:[
  {preset:true,createdAt:+parseDate(ago(18))}, {preset:true,createdAt:+parseDate(ago(11))},
  {createdAt:+parseDate(ago(90))},
], steps:{[ago(1000)]:100}, photos:[{date:ago(400)}], labs:[{date:ago(700)}]};
assert.equal(migrate(legacy).firstInstallDate, ago(18));
assert.equal(migrate({...legacy,firstInstallDate:'2025-02-31'}).firstInstallDate, ago(18));
assert.equal(migrate({firstInstallDate:ago(-7)}).firstInstallDate, today);
replaceState({ ...defaultState(), firstInstallDate:ago(18) });
replaceState(defaultState());
load();
assert.equal(state.firstInstallDate, ago(18));
assert.equal(JSON.parse(exportJSON()).firstInstallDate, ago(18));
state.settings.earlierInstallDate = ago(22);
save({immediate:true});
load();
assert.equal(progressRange('all').days,23);
delete state.settings.earlierInstallDate;
assert.equal(progressRange('all').days,19);
const lift = (date, weight) => ({date,finishedAt:1,items:[{exerciseId:'bench-press',sets:[{done:true,weight,reps:8}]}]});
state.workouts = [lift(ago(18), 30)];
const chest = () => muscleSessionStats(ago(18), today, {periodBest:true}).find(row=>row.muscle==='chest');
const current = chest();
state.workouts.push(lift(ago(19), 120));
assert.deepEqual(chest(),current);
assert.equal(progressRange('all').from,ago(18));
console.log('PASS: first install, Windows date, legacy launch, backup, earlier date, activity boundary, fixed periods');
