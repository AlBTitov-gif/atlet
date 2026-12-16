/* ============================================================
   Шаги: дневные итоги, импорт и выполнение дневной цели.
   ============================================================ */
import { state, save } from './store.js';
import { isoDate, addDays, num } from './utils.js';
import { sheet, toast, refresh } from './ui.js';

export function stepsMap() {
  if (!state.steps || typeof state.steps !== 'object') state.steps = {};
  return state.steps;
}

export function stepsFor(dateIso) {
  return num(stepsMap()[dateIso]) || 0;
}

export function todaySteps() {
  return stepsFor(isoDate(new Date()));
}

export function setSteps(dateIso, count, { persist = true } = {}) {
  const m = stepsMap();
  const c = Math.max(0, Math.round(num(count)));
  // Подтверждённый ноль отличается от дня без полученных данных.
  m[dateIso] = c;
  if (persist) save({ immediate: true });
}

export function addSteps(dateIso, delta) {
  setSteps(dateIso, stepsFor(dateIso) + num(delta));
}

/** Ряд шагов за N дней: [{date, steps}] от старых к новым */
export function stepsSeries(days = 7) {
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = isoDate(addDays(new Date(), -i));
    out.push({ date: d, steps: stepsFor(d) });
  }
  return out;
}

export function stepsSummary(days = 7) {
  const s = stepsSeries(days);
  const total = s.reduce((a, x) => a + x.steps, 0);
  const active = s.filter((x) => x.steps > 0).length;
  return {
    series: s,
    total,
    days: s.length,
    avg: active ? Math.round(total / s.length) : 0,
    best: Math.max(0, ...s.map((x) => x.steps)),
  };
}

export function stepsInRange(from, to = isoDate(new Date()), dailyGoal = state.settings.stepsGoal) {
  const days = Math.max(1, Math.round((new Date(to) - new Date(from)) / 86400000) + 1);
  const goal = Math.max(100, Math.min(100000, num(dailyGoal, 8000)));
  const entries = Object.entries(stepsMap()).filter(([date]) => date >= from && date <= to);
  const total = entries.reduce((n, [, value]) => n + Math.max(0, num(value)), 0);
  // Среднее дневных процентов без потолка: 12000 / 8000 = 150%.
  // Отсутствующие дни входят в знаменатель days с результатом 0%.
  const goalDays = entries.filter(([, value]) => num(value) >= goal).length;
  return { total, days, avg: Math.round(total / days), goalDays,
    pct: total / (goal * days) * 100 };
}

/** Лист: добавить/изменить шаги за день */
export function openStepsSheet(dateIso = isoDate(new Date()), onSaved) {
  const cur = stepsFor(dateIso);
  const body = `<div class="dialog" style="padding:0">
    <p style="margin-top:0">Сколько шагов прошли. Можно ввести вручную или импортировать из Здоровья / Google Fit.</p>
    <div class="field" style="margin-top:14px">
      <div class="field__label">Дата</div>
      <input class="input" type="date" data-sd value="${dateIso}" max="${isoDate(new Date())}">
    </div>
    <div class="field" style="margin-top:10px">
      <div class="field__label">Шаги</div>
      <input class="input" type="number" inputmode="numeric" min="0" max="100000" data-sc value="${cur || ''}" placeholder="например, 8500">
    </div>
    <div class="chip-row" style="margin-top:12px">
      ${[4000, 6000, 8000, 10000, 12000]
        .map((v) => `<button class="chip" data-quick-steps="${v}">${v.toLocaleString('ru-RU')}</button>`)
        .join('')}
    </div>
    <div class="btn-row" style="margin-top:16px">
      <button class="btn btn--soft" data-close>Отмена</button>
      <button class="btn btn--primary" data-save-steps>Сохранить</button>
    </div>
  </div>`;
  const sh = sheet({ title: 'Шаги за день', body });
  const dEl = sh.el.querySelector('[data-sd]');
  const cEl = sh.el.querySelector('[data-sc]');
  dEl.addEventListener('change', () => {
    cEl.value = stepsFor(dEl.value) || '';
  });
  for (const b of sh.el.querySelectorAll('[data-quick-steps]')) {
    b.addEventListener('click', () => {
      cEl.value = b.dataset.quickSteps;
      for (const x of sh.el.querySelectorAll('[data-quick-steps]')) x.classList.toggle('is-on', x === b);
    });
  }
  sh.el.querySelector('[data-save-steps]').addEventListener('click', () => {
    const d = dEl.value || isoDate(new Date());
    setSteps(d, cEl.value);
    sh.close('save');
    toast('Шаги сохранены');
    if (onSaved) onSaved();
    else refresh();
  });
  return sh;
}

/**
 * Импорт из ссылки: ?steps=8500&date=2026-11-30
 * Так можно передавать шаги из приложения «Здоровье» через команду (Shortcuts).
 */
export function consumeStepsFromUrl() {
  try {
    const p = new URLSearchParams(location.search);
    const raw = p.get('steps');
    if (!raw) return false;
    const date = p.get('date') || p.get('d') || isoDate(new Date());
    const count = num(raw);
    if (!(count > 0)) return false;
    setSteps(date, count);
    p.delete('steps');
    p.delete('date');
    p.delete('d');
    const q = p.toString();
    history.replaceState(null, '', location.pathname + (q ? '?' + q : '') + location.hash);
    return count;
  } catch (e) {
    console.error(e);
    return false;
  }
}

/** Импорт шагов из CSV/JSON: [{date, steps}] или "2026-11-30,8500" */
export function parseStepsText(text) {
  const out = [];
  const t = String(text || '').trim();
  if (!t) return out;
  if (t.startsWith('[') || t.startsWith('{')) {
    try {
      const data = JSON.parse(t);
      const arr = Array.isArray(data) ? data : data.steps || data.data || [];
      for (const row of arr) {
        const d = row.date || row.day || row.d;
        const c = row.steps || row.count || row.value || row.s;
        if (d && c) out.push({ date: String(d).slice(0, 10), steps: num(c) });
      }
      return out;
    } catch {
      return out;
    }
  }
  for (const line of t.split(/\r?\n/)) {
    const m = line.match(/(\d{4}-\d{2}-\d{2})[;,\s]+(\d+)/);
    if (m) out.push({ date: m[1], steps: num(m[2]) });
  }
  return out;
}

export function importSteps(rows) {
  let n = 0;
  for (const r of rows) {
    if (!r.date || !(r.steps > 0)) continue;
    setSteps(r.date, r.steps);
    n++;
  }
  return n;
}
export function parseGarminDays(data) {
  if (!Array.isArray(data)) throw new Error('format');
  const days = new Map();
  for (const row of data) {
    const date = row?.calendarDate;
    const steps = row?.totalSteps;
    if (steps == null) continue;
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)
        || new Date(date).toISOString().slice(0, 10) !== date
        || !Number.isSafeInteger(steps) || steps < 0) throw new Error('format');
    if (days.has(date) && days.get(date) !== steps) throw new Error('conflict');
    days.set(date, steps);
  }
  if (!days.size) throw new Error('empty');
  return days;
}
