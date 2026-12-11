import assert from 'node:assert/strict';
const memory = new Map();
globalThis.localStorage = { getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, String(v)), removeItem: k => memory.delete(k) };
class Element {
  innerHTML = ''; dataset = {}; classList = { add() {}, remove() {}, toggle() {} };
  addEventListener() {} setAttribute() {} append() {} remove() {} querySelector() { return new Element(); } querySelectorAll() { return []; }
}
let selectedPeriod = 'week';
globalThis.document = {
  querySelector: () => null,
  querySelectorAll: q => q === '[data-period]' ? [{ dataset: { period: selectedPeriod }, addEventListener: (_, fn) => fn() }] : [],
  getElementById: () => new Element(), createElement: () => new Element(), documentElement: new Element(), body: new Element(),
};
globalThis.window = { scrollTo() {} };
const { state, defaultState } = await import('../js/store.js');
const { stepsInRange, setSteps } = await import('../js/steps.js');
const { enduranceStats } = await import('../js/analytics.js');
const { isoDate, addDays } = await import('../js/utils.js');
const { progressRange } = await import('../js/periods.js');
const { default: renderProgress } = await import('../js/views/progress.js');
Object.assign(state, defaultState()); state.settings.stepsSync = { enabled: false };
const today = isoDate(new Date()), ago = n => isoDate(addDays(new Date(), -n));

for (const [count, pct] of [[0, 0], [4000, 50], [8000, 100], [12000, 150], [16000, 200]]) {
  state.steps = { [today]: count };
  assert.equal(stepsInRange(today, today).pct, pct);
  assert.equal(stepsInRange(today, today).total, count, 'actual counts are not capped');
}
state.steps = { [ago(1)]: 16000 };
assert.equal(stepsInRange(ago(1), today).pct, 100, 'average includes 200% and 0% without a daily cap');
state.steps = { [ago(1)]: 8000, [today]: 8000 };
assert.equal(stepsInRange(ago(1), today).pct, 100);
assert.equal(stepsInRange(ago(1), today).goalDays, 2);
state.settings.stepsGoal = 10000;
assert.equal(stepsInRange(today, today).pct, 80, 'custom daily goal applies');
state.settings.stepsGoal = 8000;

for (const period of ['week', 'month', 'quarter', 'all']) {
  state.steps = { [ago(120)]: 1, [today]: 56000, [ago(6)]: 8000, [ago(200)]: 99999 };
  selectedPeriod = period; renderProgress().mount();
  const range = progressRange(period);
  const result = stepsInRange(range.from, range.to);
  const expectedCredit = Object.entries(state.steps).filter(([date]) => date >= range.from && date <= range.to)
    .reduce((n, [, value]) => n + value, 0);
  assert.equal(result.pct, expectedCredit / (8000 * range.days) * 100);
  const html = renderProgress().html;
  const panel = html.match(/data-progress-panel="steps"[^]*?<\/details>/)[0];
  assert.ok(panel.includes('>' + Math.round(result.pct) + '%</span>'), period + ' uses daily percentages');
  assert.ok(!panel.includes('мин ходьбы'));
  assert.ok(panel.includes('цель выполнена в ' + result.goalDays + ' из ' + range.days + ' дней'));
  const dates = [...panel.matchAll(/data-steps-date="([^"]+)"/g)].map(m => m[1]);
  assert.equal(dates.length, Math.min(30, range.days));
  assert.equal(dates[0], today);
  assert.equal(dates.at(-1), ago(dates.length - 1));
  assert.ok(dates.every(date => date >= range.from && date <= range.to));
}

state.steps = {};
setSteps(today, 0, { persist: false });
assert.equal(Object.hasOwn(state.steps, today), true, 'explicit zero remains distinguishable from missing');
selectedPeriod = 'quarter'; renderProgress().mount();
let more;
document.querySelector = selector => selector === '[data-steps-more]' ? { addEventListener: (_, fn) => { more = fn; } } : null;
renderProgress().mount();
assert.equal(typeof more, 'function'); more();
let dailyPanel = renderProgress().html.match(/data-progress-panel="steps"[^]*?<\/details>/)[0];
assert.equal([...dailyPanel.matchAll(/data-steps-date=/g)].length, 60);
assert.ok(dailyPanel.includes('0 шагов')); assert.ok(dailyPanel.includes('Нет данных'));
document.querySelector = () => null;

state.steps = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [ago(i), 12000]));
selectedPeriod = 'week'; renderProgress().mount();
const stepsPanel = renderProgress().html.match(/data-progress-panel="steps"[^]*?<\/details>/)[0];
assert.equal(stepsInRange(ago(6), today).pct, 150);
assert.ok(stepsPanel.includes('>150%</span>') && stepsPanel.includes('>150%</div>'), 'summary and details preserve overachievement');
assert.ok(stepsPanel.includes('width:100%'), 'the filled bar stays inside the card');

state.workouts = [{ id: 'football', name: 'Футбол', date: today, startedAt: Date.now() - 4500000,
  finishedAt: Date.now(), durationMin: 75,
  items: [{ exerciseId: 'sport-football', sets: [{ duration: 75, done: true }] }] }];
state.steps = {};
const before = enduranceStats(ago(6), today);
state.steps = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [ago(i), 50000]));
assert.deepEqual(enduranceStats(ago(6), today), before, 'step counts never affect training goal');
assert.equal(before.actualMinutes, 75);
assert.equal(before.trainMinutes, 68);
assert.ok(before.byName.every(x => x.name !== 'Шаги'));
state.workouts[0].durationMin = 300;
const exceeded = enduranceStats(ago(6), today);
assert.equal(exceeded.pct, 100);
assert.ok(exceeded.rawPct > 100 && exceeded.minutes > exceeded.target, 'excess training minutes are preserved');
selectedPeriod = 'week'; renderProgress().mount();
const html = renderProgress().html;
assert.ok(html.includes('Спорт и кардио'));
assert.ok(html.includes('сверх цели'));
assert.ok(!html.includes('шаги 0 мин') && !html.includes('Шаги переводятся в минуты'));
console.log('PASS: daily goal 0/50/100/150/200%, uncapped period average and missing days, custom goals, all periods, separate sport and step metrics, preserved training duration');
