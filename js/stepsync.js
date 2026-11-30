/* ============================================================
   Автоматические шаги.
   Сайт не может читать «Здоровье» напрямую, поэтому схема такая:
   iPhone-автоматизация (Команды) ежедневно отправляет шаги на
   ваш личный адрес-приёмник, а приложение забирает их оттуда.
   ============================================================ */
import { state, save } from './store.js';
import { isoDate, addDays, num } from './utils.js';
import { sheet, toast, refresh } from './ui.js';
import { setSteps, stepsFor, importSteps } from './steps.js';

export function syncConfig() {
  const URL = 'https://atlet-steps.albtitov.workers.dev/steps';
  if (!state.settings.stepsSync) state.settings.stepsSync = { enabled: true, url: URL, token: '' };
  const c = state.settings.stepsSync;
  let changed = false;
  if (!c.token) { c.token = makeToken(); changed = true; }
  if (!c.url) { c.url = URL; c.enabled = true; changed = true; }
  if (c.enabled === undefined) { c.enabled = true; changed = true; }
  if (changed) save({ immediate: true });
  return c;
}

function makeToken() {
  const a = new Uint8Array(9);
  try {
    crypto.getRandomValues(a);
  } catch {
    for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(a, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 14);
}

export function setSyncConfig(patch) {
  const c = syncConfig();
  Object.assign(c, patch);
  save({ immediate: true });
  return c;
}

/** Забрать шаги с приёмника. Возвращает число добавленных дней. */
export async function syncSteps({ silent = true } = {}) {
  const c = syncConfig();
  if (!c.enabled || !c.url) {
    if (!silent) toast('Сначала включите автошаги и укажите адрес', 'danger');
    return 0;
  }
  const from = isoDate(addDays(new Date(), -30));
  const url = `${c.url}${c.url.includes('?') ? '&' : '?'}token=${encodeURIComponent(c.token)}&from=${from}`;
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const rows = normalize(data);
    let added = 0;
    for (const r of rows) {
      if (!r.date || !(r.steps > 0)) continue;
      if (stepsFor(r.date) !== r.steps) {
        setSteps(r.date, r.steps);
        added++;
      }
    }
    c.lastSync = Date.now();
    save();
    if (!silent) toast(added ? `Обновлено дней: ${added}` : 'Шаги уже актуальны', 'success');
    return added;
  } catch (e) {
    console.error('steps sync', e);
    if (!silent) toast('Не удалось получить шаги', 'danger');
    return 0;
  }
}

function normalize(data) {
  if (!data) return [];
  if (Array.isArray(data)) return data.map((x) => ({ date: cut(x.date || x.day), steps: num(x.steps || x.value) }));
  if (data.steps && Array.isArray(data.steps)) return normalize(data.steps);
  if (typeof data === 'object') {
    return Object.entries(data)
      .filter(([k]) => /^\d{4}-\d{2}-\d{2}$/.test(k))
      .map(([k, v]) => ({ date: k, steps: num(typeof v === 'object' ? v.steps : v) }));
  }
  return [];
}

function cut(v) {
  return v ? String(v).slice(0, 10) : '';
}

/** Автосинк при открытии: не чаще раза в 3 часа */
export async function autoSyncSteps() {
  const c = syncConfig();
  if (!c.enabled || !c.url) return;
  if (c.lastSync && Date.now() - c.lastSync < 3 * 3600 * 1000) return;
  await syncSteps({ silent: true });
}

/* ---------- настройка ---------- */
export function openStepsSyncSheet() {
  const c = syncConfig();
  const body = `<div class="dialog" style="padding:0">
    <p style="margin-top:0">Приложение само забирает шаги с вашего адреса-приёмника. Настройка занимает пару минут, дальше всё автоматически.</p>

    <label class="row" style="gap:10px;margin-top:12px">
      <span class="grow">Включить автошаги</span>
      <input type="checkbox" data-ss-enabled ${c.enabled ? 'checked' : ''}>
    </label>

    <div class="field" style="margin-top:12px">
      <div class="field__label">Адрес приёмника</div>
      <input class="input" data-ss-url placeholder="https://ваш-воркер.workers.dev/steps" value="${(c.url || '').replace(/"/g, '&quot;')}">
    </div>

    <div class="field" style="margin-top:10px">
      <div class="field__label">Ваш ключ (вставьте в команду на iPhone)</div>
      <input class="input" data-ss-token value="${c.token}" readonly>
    </div>

    <div style="display:block;margin-top:12px;padding:12px;border-radius:12px;background:var(--surface-2);font-size:12px;line-height:1.5;color:var(--text-3)">
      <div>Адрес в команде на iPhone:</div>
      <div style="margin:6px 0;color:var(--text);font-family:ui-monospace,Menlo,monospace;font-size:11px;word-break:break-all">адрес?token=${c.token}&amp;date=ДАТА&amp;steps=ШАГИ</div>
      <div>Метод POST. Дальше приложение забирает шаги само.</div>
    </div>

    <div class="btn-row" style="margin-top:16px">
      <button class="btn btn--soft" data-ss-check>Проверить</button>
      <button class="btn btn--primary" data-ss-save>Сохранить</button>
    </div>
  </div>`;
  const sh = sheet({ title: 'Автоматические шаги', body });
  sh.el.querySelector('[data-ss-save]').addEventListener('click', () => {
    setSyncConfig({
      enabled: !!sh.el.querySelector('[data-ss-enabled]').checked,
      url: sh.el.querySelector('[data-ss-url]').value.trim(),
    });
    sh.close('save');
    toast('Сохранено');
    refresh();
    syncSteps({ silent: false });
  });
  sh.el.querySelector('[data-ss-check]').addEventListener('click', async () => {
    setSyncConfig({
      enabled: !!sh.el.querySelector('[data-ss-enabled]').checked,
      url: sh.el.querySelector('[data-ss-url]').value.trim(),
      lastSync: 0,
    });
    await syncSteps({ silent: false });
  });
  return sh;
}
