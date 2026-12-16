/* ============================================================
   Автоматические шаги.
   Сайт не может читать «Здоровье» напрямую, поэтому схема такая:
   iPhone-автоматизация (Команды) ежедневно отправляет шаги на
   ваш личный адрес-приёмник, а приложение забирает их оттуда.
   ============================================================ */
import { state, save } from './store.js';
import { isoDate, escapeHtml } from './utils.js';
import { sheet, toast, refresh, ui } from './ui.js';
import { setSteps, stepsFor, parseGarminDays } from './steps.js';

const DEFAULT_STEPS_URL = 'https://atlet-steps.albtitov.workers.dev/steps';
const SYNC_INTERVAL = 60 * 1000;
let pendingSync = null;

export function syncConfig() {
  // Старые копии могли хранить настройки вне settings. Ключ не меняем.
  if (!state.settings.stepsSync) state.settings.stepsSync = { ...(state.stepsSync || {}) };
  const c = state.settings.stepsSync;
  let changed = false;
  if (!c.token) { c.token = makeToken(); changed = true; }
  if (!c.url) { c.url = DEFAULT_STEPS_URL; changed = true; }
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
  return Array.from(a, (b) => b.toString(36).padStart(2, '0')).join('');
}

export function setSyncConfig(patch) {
  const c = syncConfig();
  if (patch.url !== undefined) {
    const url = new URL(patch.url.trim());
    if (url.protocol !== 'https:') throw new Error('Адрес приёмника должен начинаться с https://');
    patch = { ...patch, url: url.href };
    if (patch.url !== c.url) patch = { ...patch, lastSync: 0, lastAttempt: 0, lastDataDate: '', lastError: '' };
  }
  Object.assign(c, patch);
  save({ immediate: true });
  return c;
}

/** Забрать шаги с приёмника. Возвращает число добавленных дней. */
export function syncSteps({ silent = true, force = false } = {}) {
  // При возврате с iPhone или ручной проверке старый запрос мог уйти
  // ещё до отправки шагов. Объединяем только обычные фоновые опросы.
  if (pendingSync && silent && !force) return pendingSync.promise;
  pendingSync?.controller.abort();
  const request = { controller: new AbortController() };
  pendingSync = request;
  request.promise = receiveSteps(silent, request).finally(() => {
    if (pendingSync === request) pendingSync = null;
  });
  return request.promise;
}

async function receiveSteps(silent, request) {
  const c = syncConfig();
  if (!c.enabled || !c.url) {
    if (!silent) toast('Сначала включите автошаги и укажите адрес', 'danger');
    return 0;
  }
  // Приёмник хранит и историю импорта из «Здоровья». Она нужна для
  // периодов 90 дней / Всё, в том числе при открытии на новом устройстве.
  const from = '1970-01-01';
  const to = isoDate(new Date());
  const receiver = c.url;
  const token = c.token;
  const { controller } = request;
  const isCurrent = () => pendingSync === request && c.enabled && c.url === receiver &&
    c.token === token && state.settings.stepsSync === c;
  const timeout = setTimeout(() => controller.abort(), 15000);
  c.lastAttempt = Date.now();
  try {
    const url = new URL(receiver);
    url.searchParams.set('token', token);
    url.searchParams.set('from', from);
    const res = await fetch(url.href, { cache: 'no-store', signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data || typeof data !== 'object' || data.error) throw new Error('Некорректный ответ приёмника');
    const rows = normalize(data);
    if (!isCurrent()) return 0;
    let added = 0;
    let latestDate = '';
    for (const r of rows) {
      if (r.date < from || r.date > to) continue;
      if (r.date > latestDate) latestDate = r.date;
      const count = Math.round(r.steps);
      // Это итог за день, а не прибавка. Повторный синк не удваивает шаги.
      if (!Object.prototype.hasOwnProperty.call(state.steps || {}, r.date) || stepsFor(r.date) !== count) {
        // История может содержать тысячи дней: сохраняем пакет один раз
        // ниже, а не перезаписываем localStorage для каждого дня.
        setSteps(r.date, count, { persist: false });
        added++;
      }
    }
    c.lastSync = Date.now();
    c.lastDataDate = latestDate;
    c.lastError = '';
    save({ immediate: true });
    updateStepsDisplay(added > 0);
    if (!silent) {
      if (!latestDate) toast('Данных пока нет. Сверьте ключ в команде и в профиле.', 'info', 4500);
      else if (latestDate !== to) toast(`Последние данные за ${latestDate}. За сегодня данных нет.`, 'info', 4500);
      else toast(added ? `Обновлено дней: ${added}` : 'На приёмнике столько же шагов за сегодня', added ? 'success' : 'info');
    }
    return added;
  } catch (e) {
    if (!isCurrent()) return 0;
    c.lastError = e.name === 'AbortError' ? 'Приёмник не ответил за 15 секунд' : 'Не удалось связаться с приёмником';
    save({ immediate: true });
    updateStepsDisplay();
    if (!silent) toast(`${c.lastError}. Сохранённые шаги оставлены.`, 'danger');
    return 0;
  } finally {
    clearTimeout(timeout);
  }
}

function normalize(data) {
  const list = Array.isArray(data) ? data : Array.isArray(data.steps) ? data.steps :
    Object.entries(data).map(([date, value]) => ({ date, steps: value && typeof value === 'object' ? value.steps : value }));
  return list.filter((x) => x && typeof x === 'object').map((x) => ({
    date: cut(x.date ?? x.day), steps: x.steps ?? x.value,
  })).filter((x) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(x.date)) return false;
    const date = new Date(x.date);
    if (!Number.isFinite(date.getTime()) || date.toISOString() !== `${x.date}T00:00:00.000Z`) return false;
    if (x.steps === null || x.steps === '' || !['number', 'string'].includes(typeof x.steps)) return false;
    const n = Number(x.steps);
    return Number.isFinite(n) && n >= 0 && n <= 100000;
  }).map((x) => ({ date: x.date, steps: Number(x.steps) }));
}

function cut(v) {
  return v ? String(v).slice(0, 10) : '';
}

/** Обновление шага и статуса без сброса прокрутки и поворота фигуры при опросе. */
function updateStepsDisplay(changed = false) {
  if (typeof document === 'undefined') return;
  if (changed && ui.view === 'progress') {
    const scrollY = window.scrollY || 0;
    refresh();
    window.scrollTo({ top: scrollY, behavior: 'instant' });
  }
  for (const el of document.querySelectorAll('[data-steps-sync-status], [data-ss-status]')) {
    el.textContent = stepsSyncStatus();
  }
}

/** Фоновый опрос — раз в минуту; при запуске и возврате сразу проверяем свежие шаги. */

const personal = globalThis.AtletPersonal;
let personalMessage = '';

export function personalDays(rows, today = isoDate()) {
  if (!Array.isArray(rows)) throw new Error('format');
  if (!rows.length) return new Map();
  const days = parseGarminDays(rows);
  const start = new Date(today + 'T00:00:00Z');
  start.setUTCDate(start.getUTCDate() - 6);
  const from = start.toISOString().slice(0, 10);
  for (const date of days.keys()) {
    if (date < from || date > today) throw new Error('date');
  }
  return days;
}

if (personal) globalThis.atletDays = (message, rows) => {
  personalMessage = message;
  let changed = false;
  if (rows !== null) {
    try {
      const days = personalDays(rows);
      for (const [date, count] of days) {
        if (state.steps?.[date] === count) continue;
        setSteps(date, count, { persist: false });
        changed = true;
      }
      const time = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
      personalMessage = 'Проверено в ' + time + (days.has(isoDate())
        ? ' · сегодня ' + days.get(isoDate()) + ' шагов' : ' · за сегодня данных нет');
      if (changed && !save({ immediate: true })) personalMessage = 'Не удалось сохранить шаги на устройстве';
    } catch { personalMessage = 'Проверьте даты и формат данных Garmin'; }
  }
  updateStepsDisplay(changed);
  if (changed && ui.view === 'today') refresh();
};

export function openPersonalSteps() {
  const sh = sheet({ title: 'Garmin Connect', body: `
    <div style="display:grid;gap:16px;line-height:1.45">
      <strong data-steps-sync-status>${escapeHtml(stepsSyncStatus())}</strong>
      <div>1. В браузере войдите в Garmin Connect. Откройте Personal API Key, нажмите Create Key и выберите срок до года.</div>
      <button class="btn" data-garmin-web>Открыть Garmin Connect ↗</button>
      <div>2. Скопируйте ключ сразу. Вставьте его в защищённое окно на этом телефоне. Не пересылайте ключ другим людям.</div>
      <div>После подключения итоги Garmin за 7 дней заменят шаги за совпавшие даты. Проверка при открытии и раз в 15 минут, пока приложение активно. Когда ключ истечёт, создайте новый.</div>
      <button class="btn btn--primary" data-personal-key>Настроить ключ</button>
      <button class="btn" data-personal-check>Проверить сейчас</button>
    </div>` });
  sh.el.querySelector('[data-garmin-web]').onclick = () => personal.keyPage();
  sh.el.querySelector('[data-personal-key]').onclick = () => personal.setup();
  sh.el.querySelector('[data-personal-check]').onclick = () =>
    personal.connected() ? personal.sync(true) : personal.setup();
}

export async function autoSyncSteps({ force = false } = {}) {
  if (personal) return personal.sync(false);
  const c = syncConfig();
  if (!c.enabled || !c.url) return;
  if (!force && c.lastAttempt && Date.now() - c.lastAttempt < SYNC_INTERVAL) return 0;
  return syncSteps({ silent: true, force });
}

export function stepsSyncStatus() {
  if (personal) return 'Garmin · ' + (personalMessage || (personal.connected() ? 'Подключено' : 'Настройте личный ключ в профиле'));
  const c = state.settings.stepsSync || state.stepsSync;
  if (!c || !c.enabled) return 'Apple «Фитнес»: подключите шаги через «Команды»';
  if (c.lastError) return `${c.lastError}. Показаны сохранённые шаги.`;
  if (!c.lastSync || !c.lastDataDate) return 'Apple «Фитнес»: ожидается первая отправка с iPhone';
  const checked = new Date(c.lastSync).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  if (c.lastDataDate !== isoDate()) return `Проверено ${checked} · последние данные за ${c.lastDataDate}. Данных за сегодня нет.`;
  return `Проверено ${checked} · данные за ${c.lastDataDate}`;
}

export function stepsShortcutUrl(receiver, token) {
  const url = new URL(receiver);
  if (url.protocol !== 'https:') throw new Error('Укажите HTTPS-адрес приёмника');
  url.hash = '';
  url.searchParams.delete('date');
  url.searchParams.delete('steps');
  url.searchParams.delete('from');
  url.searchParams.set('token', token);
  return `${url.href}&date=ДАТА&steps=ШАГИ`;
}

/* ---------- настройка ---------- */
export function openStepsSyncSheet() {
  const c = syncConfig();
  const body = `<div class="dialog" style="padding:0">
    <p style="margin-top:0">Шаги Apple «Фитнеса» передаются из «Здоровья» через команду на iPhone. После однократной настройки «Атлет» получает их при открытии и возврате в приложение.</p>
    <p class="hint-box" data-ss-status>${escapeHtml(stepsSyncStatus())}</p>

    <label class="row" style="gap:10px;margin-top:12px">
      <span class="grow">Получать шаги с iPhone</span>
      <input type="checkbox" data-ss-enabled ${c.enabled ? 'checked' : ''}>
    </label>

    <div class="field" style="margin-top:12px">
      <div class="field__label">Адрес приёмника</div>
      <input class="input" type="url" data-ss-url placeholder="https://ваш-воркер.workers.dev/steps" value="${escapeHtml(c.url)}">
    </div>

    <div class="field" style="margin-top:10px">
      <div class="field__label">Ваш ключ (вставьте в команду на iPhone)</div>
      <input class="input" data-ss-token value="${escapeHtml(c.token)}" readonly>
    </div>

    <div class="field" style="margin-top:12px">
      <div class="field__label">Адрес для команды на iPhone</div>
      <textarea class="input" data-ss-shortcut readonly rows="4" style="font-size:12px;word-break:break-all">${escapeHtml(stepsShortcutUrl(c.url, c.token))}</textarea>
      <button class="btn btn--soft btn--block" data-ss-copy style="margin-top:8px">Скопировать адрес</button>
    </div>

    <details style="margin-top:16px" open>
      <summary style="font-weight:650">Настроить на iPhone — один раз</summary>
      <ol style="padding-left:20px;line-height:1.6;font-size:13px">
<li>Измените существующую команду шагов на iPhone: каждый день она должна передавать сегодня и шесть предыдущих дней, каждый отдельно.</li>
<li>Перед поиском: текущая дата → начало дня → переменная «День». Добавьте «Повторить» 7 раз.</li>
<li>Внутри цикла: «Конец» = «День» + 1 день. Найдите шаги iPhone с началом не раньше Дня и строго раньше Конца; ограничение числа образцов выключено.</li>
<li>Вычислите «Сумма». Если она больше нуля: форматируйте именно День как yyyy-MM-dd, подставьте дату и сумму в адрес выше, выполните «Получить содержимое URL», метод POST. Пустое значение и ноль автоматически не отправляйте: сохранённые данные останутся.</li>
<li>В конце каждой итерации вычтите 1 день из Дня и снова задайте переменную День. Поиск и отправка должны находиться внутри цикла.</li>
<li>Проверьте вручную несколько дат, затем назначьте ежедневной автоматизации изменённую команду, немедленный запуск. Если чтение при блокировке не состоялось, повторите после разблокировки.</li>
      </ol>
<p class="muted" style="font-size:12px">Обновление сайта само не изменяет команду. <a href="docs/shagi-7-dnei.md" target="_blank" rel="noopener">Подробная инструкция на 7 дней</a>. Повторная отправка заменяет итог дня без удвоения.</p>
      <p class="muted" style="font-size:12px">Для автоматической отправки: «Команды» → «Автоматизация» → «Время суток» → ежедневно в 22:30 → «Запустить немедленно» → выполнить «Шаги в Атлет». Можно добавить дневное время и запуск при закрытии «Фитнеса». Данные обновляются после отправки команды, а не непрерывно.</p>
    </details>
    <p class="muted" style="font-size:12px">Приёмник хранит дату и число шагов под вашим ключом. Тренировки и фото не отправляются. При подключении Apple Watch потребуется пересмотреть источник, чтобы не удвоить шаги.</p>

    <div class="btn-row" style="margin-top:16px">
      <button class="btn btn--soft" data-ss-check>Проверить</button>
      <button class="btn btn--primary" data-ss-save>Сохранить</button>
    </div>
  </div>`;
  const sh = sheet({ title: 'Шаги Apple «Фитнес»', body });
  const readConfig = () => {
    try {
      setSyncConfig({
        enabled: !!sh.el.querySelector('[data-ss-enabled]').checked,
        url: sh.el.querySelector('[data-ss-url]').value.trim(),
      });
      return true;
    } catch {
      toast('Укажите корректный адрес приёмника с https://', 'danger');
      return false;
    }
  };
  const updateShortcut = () => {
    try {
      sh.el.querySelector('[data-ss-shortcut]').value = stepsShortcutUrl(sh.el.querySelector('[data-ss-url]').value.trim(), c.token);
    } catch {
      sh.el.querySelector('[data-ss-shortcut]').value = '';
    }
  };
  sh.el.querySelector('[data-ss-url]').addEventListener('input', updateShortcut);
  sh.el.querySelector('[data-ss-copy]').addEventListener('click', async () => {
    updateShortcut();
    const input = sh.el.querySelector('[data-ss-shortcut]');
    if (!input.value) { toast('Сначала укажите HTTPS-адрес приёмника', 'danger'); return; }
    try {
      await navigator.clipboard.writeText(input.value);
      toast('Адрес скопирован. В команде замените ДАТА и ШАГИ переменными.');
    } catch {
      input.focus();
      input.select();
      toast('Адрес выделен — нажмите «Скопировать»');
    }
  });
  sh.el.querySelector('[data-ss-save]').addEventListener('click', async () => {
    if (!readConfig()) return;
    sh.close('save');
    toast('Сохранено');
    refresh();
    if (c.enabled) await syncSteps({ silent: false });
  });
  sh.el.querySelector('[data-ss-check]').addEventListener('click', async () => {
    if (!readConfig()) return;
    const btn = sh.el.querySelector('[data-ss-check]');
    btn.disabled = true;
    btn.textContent = 'Проверяем…';
    try { await syncSteps({ silent: false }); }
    finally {
      btn.disabled = false;
      btn.textContent = 'Проверить';
      sh.el.querySelector('[data-ss-status]').textContent = stepsSyncStatus();
    }
  });
  return sh;
}
