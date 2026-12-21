import assert from 'node:assert/strict';

// Изолированное хранилище и минимальный DOM: пользовательские данные не читаются.
const memory = new Map();
globalThis.localStorage = {
  getItem: (k) => memory.get(k) ?? null,
  setItem: (k, v) => memory.set(k, String(v)),
  removeItem: (k) => memory.delete(k),
};
class Element {
  innerHTML = '';
  classList = { add() {}, remove() {}, toggle() {} };
  dataset = {};
  setAttribute() {}
  append() {}
  remove() {}
  addEventListener() {}
  querySelector() { return new Element(); }
  querySelectorAll() { return []; }
}
const overlays = new Element();
const toasts = { children: [], append(el) { this.children.push(el); } };
let periodButtons = [];
globalThis.document = {
  createElement: () => new Element(),
  createTextNode: (text) => ({ text }),
  getElementById: (id) => id === 'toasts' ? toasts : overlays,
  querySelector: () => null,
  querySelectorAll: (q) => q === '[data-period]' ? periodButtons : [],
  documentElement: new Element(),
  body: new Element(),
};
let lastScrollTop = null;
globalThis.window = { scrollY: 520, scrollTo({ top }) { lastScrollTop = top; } };

const { state, defaultState } = await import('../js/store.js');
const { isoDate, addDays } = await import('../js/utils.js');
const { ui, setRenderer } = await import('../js/ui.js');
const { muscleProgress, muscleSessionStats, enduranceStats } = await import('../js/analytics.js');
const { anatomy360Html, heatColor, muscleHeat } = await import('../js/anatomy360.js');
const { default: renderProgress, openMuscleSheet } = await import('../js/views/progress.js');
const { syncConfig, setSyncConfig, syncSteps, autoSyncSteps, stepsSyncStatus, stepsShortcutUrl } = await import('../js/stepsync.js');

const today = isoDate(new Date());
const yesterday = isoDate(addDays(new Date(), -1));
const reset = () => Object.assign(state, defaultState());
const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });
let refreshes = 0;
setRenderer(() => { refreshes++; });
ui.view = 'progress';
reset();
state.workouts = [{
  id: 'fixture', date: today, startedAt: Date.now() - 3600000, finishedAt: Date.now(),
  items: [{ exerciseId: 'bench-press', sets: Array.from({ length: 3 }, () => ({ weight: 100, reps: 8, done: true })) }],
}];
const chest = muscleSessionStats(today).find((x) => x.muscle === 'chest');
assert.equal(chest.sessionsEff, 1);
assert.equal(muscleProgress(chest.sessionsEff, 'month').pct, 25);
assert.equal(muscleProgress(chest.sessionsEff, 'week').pct, 100);
assert.equal(muscleProgress(0, 'week').pct, 0);
assert.deepEqual(muscleProgress(6, 'month'), { target: 4, rawPct: 150, pct: 100 });
let html = renderProgress().html;
assert.ok(!html.includes('Обновить шаги') && !html.includes('Подключить «Фитнес»') && !html.includes('Ввести вручную'));
const chestRow = html.match(/<button class="bm-row[^]*?data-muscle="chest">([^]*?)<\/button>/)[1];
assert.ok(chestRow.includes('25%'));
assert.ok(chestRow.includes(`background:${heatColor(25)}`));
assert.match(html,/<canvas class="f360-original"[^>]+aria-description="Грудь 25%,/);
const monthly=muscleHeat({chest:muscleProgress(chest.sessionsEff,'month').pct},'goal');
assert.deepEqual(monthly.chest,{value:25,color:heatColor(25),opacity:'0.86'});
assert.ok(anatomy360Html({chest:25}).includes('data-zone="chest" data-pct="25.0" style="background:' + heatColor(25)));
let detail = openMuscleSheet('chest').el.innerHTML;
assert.ok(detail.includes('<b>25%</b>'));
assert.deepEqual([...detail.matchAll(/data-load-pct="([^"]+)"/g)].map(m=>Number(m[1])),[0,25]);
assert.equal((detail.match(/data-load-view=/g)||[]).length,2);
const covered=openMuscleSheet('glutes').el.innerHTML;
assert.match(covered,/Ягодицы закрыты шортами/);
assert.doesNotMatch(covered,/data-load-view=/);
const priorGender=state.settings.gender;
state.settings.gender='f';
assert.match(openMuscleSheet('chest').el.innerHTML,/mprog__compare/);
const femaleGlutes=openMuscleSheet('glutes').el.innerHTML;
assert.match(femaleGlutes,/data-load-view=/);
assert.doesNotMatch(femaleGlutes,/закрыты шортами/);
const priorSettings=state.settings;
state.settings={...priorSettings,character:{model:'f'},figureMode:'studio'};
assert.match(openMuscleSheet('chest').el.innerHTML,/mprog__compare/);
assert.match(openMuscleSheet('glutes').el.innerHTML,/data-load-view=/);
const restoredMap=renderProgress().html;
assert.match(restoredMap,/data-edit-original/);
assert.match(restoredMap,/class="f360-original"/);
assert.doesNotMatch(restoredMap,/data-action="character"|data-figure-mode|f360-athlete/);
state.settings=priorSettings;
state.settings.gender=priorGender;
assert.ok(detail.includes('metric__l--wrap">Взвешенных тренировок'));
assert.ok(detail.includes('средняя интенсивность подхода 1<'));
assert.ok(!detail.includes('>1.0<'));
assert.ok(detail.includes('--p:25%;--c:' + heatColor(25)));
// Цвет одной мышцы не меняется при росте нагрузки другой.
const tint = (map) => anatomy360Html(map, 'goal').match(/data-zone="chest"[^>]+/)[0];
assert.equal(tint({ chest: 25, back: 10 }), tint({ chest: 25, back: 100 }));
assert.ok(anatomy360Html({ chest: 7.5 }, 'goal').includes('data-pct="7.5"'));
assert.ok(anatomy360Html({ chest: 0 }, 'goal').includes('data-zone="chest" data-pct="0.0" style="background:' + heatColor(0)));
// Переключение недели использует ту же шкалу во всех трёх представлениях.
let switchWeek;
periodButtons = [{ dataset: { period: 'week' }, addEventListener: (_, f) => { switchWeek = f; } }];
state.settings.stepsSync = { enabled: false };
renderProgress().mount();
switchWeek();
html = renderProgress().html;
assert.match(html,/<canvas class="f360-original"[^>]+aria-description="Грудь 100%,/);
assert.ok(html.match(/data-muscle="chest">([^]*?)<\/button>/)[1].includes('100%'));
detail = openMuscleSheet('chest').el.innerHTML;
assert.ok(detail.includes('<b>100%</b>'));
assert.deepEqual([...detail.matchAll(/data-load-pct="([^"]+)"/g)].map(m=>Number(m[1])),[0,100]);
assert.ok(detail.includes('1 из 1 тренировок'));
assert.ok(detail.includes('--c:' + heatColor(100)));
console.log('PASS: month/week/list/figure/detail share the goal scale; low loads and overflow are handled');

reset();
state.stepsSync = { enabled: false, url: 'https://example.test/steps', token: 'preserve-existing-key' };
assert.equal(syncConfig().enabled, false);
assert.equal(syncConfig().token, 'preserve-existing-key');
setSyncConfig({ enabled: true });
assert.throws(() => setSyncConfig({ url: 'http://example.test' }));
const shortcut = stepsShortcutUrl('https://example.test/steps?from=old&token=old#hash', 'private-key');
assert.ok(shortcut.includes('token=private-key&date=ДАТА&steps=ШАГИ'));
assert.ok(!shortcut.includes('#') && !shortcut.includes('from='));
let requests = 0;
globalThis.fetch = async (url) => {
  requests++;
  assert.equal(new URL(url).searchParams.get('token'), 'preserve-existing-key');
  assert.equal(new URL(url).searchParams.get('from'), '1970-01-01');
  return response({ [today]: 8500, [yesterday]: 6000 });
};
assert.equal(await syncSteps(), 2);
assert.equal(state.steps[today], 8500);
assert.ok(refreshes > 0);
assert.equal(lastScrollTop, 520);
assert.equal(enduranceStats(today, today).minutes, 0, 'steps do not become training minutes');
assert.equal(await syncSteps(), 0);
assert.equal(state.steps[today], 8500);
assert.ok(stepsSyncStatus().includes(today));
const beforeThrottle = requests;
const paintedBeforePoll = refreshes;
await autoSyncSteps();
assert.equal(requests, beforeThrottle);
await autoSyncSteps({ force: true });
assert.equal(requests, beforeThrottle + 1);
assert.equal(refreshes, paintedBeforePoll);
syncConfig().lastAttempt = Date.now() - 61000;
await autoSyncSteps();
assert.equal(requests, beforeThrottle + 2);
assert.equal(refreshes, paintedBeforePoll);
globalThis.fetch = async () => response({ [today]: 0 });
assert.equal(await syncSteps(), 1);
assert.equal(state.steps[today] ?? 0, 0);
state.steps[today] = 9000;
globalThis.fetch = async () => response({});
await syncSteps();
assert.equal(state.steps[today], 9000);
assert.ok(stepsSyncStatus().includes('первая отправка'));
globalThis.fetch = async () => response([
  { date: today, steps: '9200' }, { date: yesterday, steps: 'bad' },
  { date: '2026-99-99', steps: 40 }, { date: '2026-02-30', steps: 50 },
  { date: '2099-01-01', steps: 100 }, { date: '2020-01-01', steps: 100 },
  { date: yesterday, steps: -1 }, { date: yesterday, steps: 100001 }, null,
]);
assert.equal(await syncSteps(), 2);
assert.equal(state.steps[today], 9200);
assert.equal(state.steps[yesterday], 6000);
assert.equal(state.steps['2020-01-01'], 100);
globalThis.fetch = async () => response({}, 503);
await syncSteps();
assert.equal(state.steps[today], 9200);
assert.ok(stepsSyncStatus().includes('сохранённые'));
const successTime = syncConfig().lastSync;
globalThis.fetch = async () => { const e = new Error('timeout'); e.name = 'AbortError'; throw e; };
await syncSteps();
assert.ok(syncConfig().lastError.includes('15 секунд'));
assert.equal(syncConfig().lastSync, successTime);
console.log('PASS: import replaces daily totals, preserves zero, rejects bad data; failures keep saved steps');

let release;
requests = 0;
globalThis.fetch = () => { requests++; return new Promise((resolve) => { release = resolve; }); };
const a = syncSteps(), b = syncSteps();
assert.equal(a, b);
release(response({ [today]: 9300 }));
await a;
assert.equal(requests, 1);
assert.equal(state.steps[today], 9300);
// Ответ старого приёмника не применяется после смены адреса.
const stale = syncSteps();
setSyncConfig({ url: 'https://other.test/steps' });
release(response({ [today]: 9999 }));
await stale;
assert.equal(state.steps[today], 9300);
assert.ok(JSON.parse(memory.get('atlet.state.v1')).steps[today] === 9300);
console.log('PASS: concurrent requests coalesce, stale responses are ignored, totals persist in isolated storage');

// Возврат из «Команд» не должен ждать предыдущего запроса, начатого до отправки.
const beforeReturn = syncSteps();
const finishOld = release;
const onReturn = autoSyncSteps({ force: true });
assert.notEqual(release, finishOld, 'return must fetch a fresh response');
release(response({ [today]: 9600 }));
assert.equal(await onReturn, 1);
finishOld(response({ [today]: 9300 }));
assert.equal(await beforeReturn, 0);
assert.equal(state.steps[today], 9600);
assert.equal(syncConfig().lastError, '');

// Ручная проверка также получает новый ответ. Завершение старого запроса
// не должно снять блокировку параллельных фоновых запросов.
const poll = syncSteps();
const finishPoll = release;
const check = syncSteps({ silent: false });
assert.notEqual(release, finishPoll);
finishPoll(response({}, 503));
await poll;
assert.equal(syncConfig().lastError, '');
assert.equal(syncSteps(), check);
release(response({ [yesterday]: 6000 }));
assert.equal(await check, 0);
assert.match(toasts.children.at(-1).innerHTML, /За сегодня данных нет/);
assert.ok(stepsSyncStatus().includes(yesterday));
assert.ok(stepsSyncStatus().includes('за сегодня нет'));
assert.equal(state.steps[today], 9600);
console.log('PASS: return and manual check supersede old requests, missing today is explicit');

// История за несколько лет сохраняется одним пакетом, без удвоения.
const history = Object.fromEntries(Array.from({ length: 1418 }, (_, i) =>
  [isoDate(addDays(new Date(2020, 0, 1), i)), 1000 + i]));
let stateWrites = 0;
const storeItem = localStorage.setItem;
localStorage.setItem = (key, value) => {
  if (key === 'atlet.state.v1') stateWrites++;
  storeItem(key, value);
};
globalThis.fetch = async () => response(history);
assert.equal(await syncSteps(), 1418);
assert.equal(stateWrites, 1);
for (const [date, count] of Object.entries(history)) assert.equal(state.steps[date], count);
assert.equal(await syncSteps(), 0);
console.log('PASS: multi-year history imports all 1418 days with one state write; repeated sync is idempotent');
