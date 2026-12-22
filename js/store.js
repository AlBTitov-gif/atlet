/* ============================================================
   Хранилище: единый стейт в localStorage + подписки
   ============================================================ */
import { debounce, uid, isoDate, earliestInstallDate, validInstallDate } from './utils.js';
import { photosForExport, storePhotos, saveImportBackup, readImportBackup, clearPhotoStorage, discardPortrait, storedPortrait, validPortraitFit } from './photos.js';
import { alignSportDuration } from './activity.js';
import { characterSettings } from './character.js';
import { originalSettings } from './character/original-look.js';
import { checkedLabs } from './health.js';

const KEY = 'atlet.state.v1';
const BACKUP_KEY = 'atlet.backup.v1';
const INSTALL_KEY = 'atlet.firstInstall.v1';
let checkLegacyInstall = false;
const portraitSlots = ['portrait','freePortrait'];
export const SCHEMA_VERSION = 1;

export function defaultSettings() {
  return {
    name: '',
    height: 0,
    gender: 'm',
    birthYear: 0,
    unit: 'kg', // kg | lb
    theme: 'dark', // dark | light
    restSec: 90,
    restPresets: [45, 60, 90, 120, 180],
    autoTimer: true,
    sound: true,
    vibrate: true,
    keepAwake: true,
    notify: false,
    restEngine: 'web',
    restEngineExplicit: false,
    restShortcutName: 'Отдых Атлет',
    restShortcutReady: false,
    showPrev: true,
    e1rmFormula: 'epley',
    weeklyGoal: 4,
    stepsGoal: 8000,
    enduranceGoal: 150,
    muscleWeeklyGoal: 1,
    muscleMonthlyGoal: 4,
    onboardingDone: false,
    lastSeenAt: 0,
    installHintDone: false,
  };
}

export function defaultState() {
  return {
    v: SCHEMA_VERSION,
    firstInstallDate: isoDate(),
    settings: defaultSettings(),
    customExercises: [],
    programs: [],
    workouts: [],
    measurements: [],
    labs: [],
    photos: [],
    portrait: null,
    freePortrait: null,
    steps: {},
    stepsSync: { enabled: true, url: 'https://atlet-steps.albtitov.workers.dev/steps', token: '' },
    session: null,
    activeProgramId: null,
    programStart: null,
    updatedAt: Date.now(),
  };
}

const listeners = new Set();
export let state = defaultState();
export const storageStatus = { error: '', recovered: false, backupWarning: '' };
let lastUndo = null;

export function offerUndo(label, restore) {
  lastUndo = { label, restore };
  emit('undo:available', label);
}

export function undoLast() {
  if (!lastUndo) return false;
  const entry = lastUndo;
  entry.restore();
  if (!save({ immediate: true })) return false;
  lastUndo = null;
  return true;
}

function deepMerge(base, patch) {
  if (Array.isArray(base)) return Array.isArray(patch) ? patch : base;
  if (base && typeof base === 'object') {
    const out = { ...base };
    for (const [k, v] of Object.entries(patch || {})) {
      if (['__proto__', 'prototype', 'constructor'].includes(k)) continue;
      out[k] = deepMerge(base[k], v);
    }
    return out;
  }
  return patch === undefined ? base : patch;
}

function safeParse(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function installFromMetadata(data) {
  // В старых версиях встроенные программы создавались при первом запуске.
  // Их дата не зависит от того, за сколько лет были импортированы шаги и замеры.
  const presets = !validInstallDate(data?.firstInstallDate) && Array.isArray(data?.programs)
    ? data.programs.filter(p => p?.preset && Number.isFinite(p.createdAt)).map(p => isoDate(p.createdAt)) : [];
  return earliestInstallDate(data?.firstInstallDate, ...presets);
}

export function migrate(data) {
  if (!data || typeof data !== 'object') return defaultState();
  const base = defaultState();
  const next = deepMerge(base, data);
  next.firstInstallDate = installFromMetadata(data);
  next.settings = { ...base.settings, ...(data.settings || {}) };
  if (next.settings.character) {
    const original=next.settings.character;
    const c=characterSettings(original,next.settings.gender);
    // The flat 2.10 character always used the selected iris colour unless
    // a photo covered the face. Preserve this choice during the first load.
    if(original.source==null && original.tintEyes==null && !data.portrait?.id &&
      typeof original.eyes==='string' && /^#[a-f0-9]{6}$/i.test(original.eyes)) c.tintEyes=true;
    next.settings.character=c;
  }
  for(const [key,model] of [['originalMale','m'],['originalFemale','f']]) {
    const saved=next.settings[key];
    if(saved && typeof saved==='object' && !Array.isArray(saved))next.settings[key]=originalSettings(saved,model);
    else delete next.settings[key];
  }
  // Legacy studio backups retain their measurements and portraits. Select
  // the matching standard figure without overwriting either saved appearance.
  if(next.settings.figureMode==='studio') {
    const model=next.settings.character?.model || next.settings.gender;
    next.settings.figureMode=next.settings.useOriginalMale!==true && model==='f'?'female':'male';
  }
  if(!['male','female'].includes(next.settings.figureMode))delete next.settings.figureMode;
  if (next.settings.altCharacter) next.settings.altCharacter = characterSettings(next.settings.altCharacter);
  for (const slot of portraitSlots) {
    const id = data[slot]?.id;
    next[slot] = typeof id === 'string' && /^face_[a-z0-9_-]{1,100}$/i.test(id) ? {id} : null;
  }
  for (const [key, value] of Object.entries(base.settings)) {
    if (typeof value === 'number') next.settings[key] = Number.isFinite(Number(next.settings[key])) && Number(next.settings[key]) >= 0 ? Number(next.settings[key]) : value;
    if (typeof value === 'boolean') next.settings[key] = typeof next.settings[key] === 'boolean' ? next.settings[key] : value;
  }
  next.customExercises = Array.isArray(data.customExercises) ? data.customExercises : [];
  next.programs = Array.isArray(data.programs) ? data.programs : [];
  next.workouts = Array.isArray(data.workouts) ? data.workouts : [];
  next.measurements = Array.isArray(data.measurements) ? data.measurements : [];
  next.labs = Array.isArray(data.labs) ? data.labs : [];
  next.photos = Array.isArray(data.photos) ? data.photos : [];
  next.session = data.session && data.session.workout && Array.isArray(data.session.workout.items)
    ? data.session
    : null;
  next.v = SCHEMA_VERSION;
  for (const w of [...next.workouts, ...(next.session ? [next.session.workout] : [])]) if (Number(w.durationMin) > 0) alignSportDuration(w, Number(w.durationMin));
  return next;
}

export function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {}
  let parsed = raw ? safeParse(raw) : null;
  if (!parsed || !Array.isArray(parsed.workouts)) {
    try {
      raw = localStorage.getItem(BACKUP_KEY);
      parsed = raw ? safeParse(raw) : null;
      storageStatus.recovered = !!parsed;
    } catch {}
  }
  if (parsed) {
    state = migrate(parsed);
  } else {
    state = defaultState();
  }
  let saved;
  try { saved = localStorage.getItem(INSTALL_KEY); } catch {}
  checkLegacyInstall = !!parsed && !validInstallDate(saved) && !validInstallDate(parsed.firstInstallDate);
  state.firstInstallDate = earliestInstallDate(state.firstInstallDate, saved, globalThis.atletInstalledOn);
  if (saved !== state.firstInstallDate) rememberInstallDate();
  return state;
}

function rememberInstallDate() {
  try { localStorage.setItem(INSTALL_KEY, state.firstInstallDate); } catch {}
}

// Синхронизация старых версий убирала createdAt у встроенных программ.
// Один раз при обновлении ищем эту отметку в локальной копии до обмена.
export async function recoverFirstInstall() {
  if (!checkLegacyInstall) return false;
  checkLegacyInstall = false;
  const raw = await readImportBackup('before-cloud').catch(() => null);
  if (!raw) return false;
  const date = installFromMetadata(safeParse(raw));
  if (date >= state.firstInstallDate) return false;
  state.firstInstallDate = date;
  rememberInstallDate();
  save({ immediate: true });
  return true;
}

function persistNow() {
  state.updatedAt = Date.now();
  try {
    const json = JSON.stringify(state);
    localStorage.setItem(KEY, json);
    storageStatus.error = '';
    // лёгкая резервная копия раз в сутки
    const lastBackup = Number(localStorage.getItem('atlet.backup.at') || 0);
    if (Date.now() - lastBackup > 86400000) {
      try {
        const previous=safeParse(localStorage.getItem(BACKUP_KEY));
        localStorage.setItem(BACKUP_KEY, json);
        localStorage.setItem('atlet.backup.at', String(Date.now()));
        storageStatus.backupWarning = '';
        // A replaced portrait may have been kept solely for the previous
        // daily backup. Only retire it after the new backup was committed.
        for(const slot of portraitSlots) {
          if(previous?.[slot]?.id && previous[slot].id!==state[slot]?.id) {
            releaseUnusedPortrait(previous[slot]).catch(()=>{});
          }
        }
      } catch {
        storageStatus.backupWarning = 'Не удалось обновить резервную копию. Сделайте экспорт данных.';
        emit('storage:backup-error', storageStatus.backupWarning);
      }
    }
    emit('storage:saved');
    return true;
  } catch (e) {
    console.error('Не удалось сохранить данные', e);
    storageStatus.error = 'Изменения не сохранены. Освободите место или экспортируйте данные.';
    emit('storage:error', e);
    return false;
  }
}
const persist = debounce(persistNow, 300);

export function save(opts = {}) {
  let ok = true;
  if (opts.immediate) { persist.cancel(); ok = persistNow(); }
  else persist();
  emit('change', state);
  return ok;
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function emit(type, detail) {
  for (const fn of [...listeners]) {
    try {
      fn(type, detail ?? state);
    } catch (e) {
      console.error(e);
    }
  }
}

export function replaceState(next) {
  const previous = state;
  state = migrate(next);
  state.firstInstallDate = earliestInstallDate(previous.firstInstallDate, state.firstInstallDate);
  if (!save({ immediate: true })) { state = previous; throw new Error(storageStatus.error); }
  rememberInstallDate();
  lastUndo = null;
}

export async function resetAll() {
  await clearPhotoStorage();
  lastUndo = null;
  state = { ...defaultState(), firstInstallDate: state.firstInstallDate };
  try {
    localStorage.removeItem(KEY);
    localStorage.removeItem(BACKUP_KEY);
    localStorage.removeItem('atlet.backup.at');
  } catch {}
  save({ immediate: true });
}

/* ---------- сериализация ---------- */
export function exportJSON() {
  const data = { ...state, photos: photosForExport(state.photos), exportedAt: new Date().toISOString(), app: 'atlet' };
  for (const slot of portraitSlots) {
    if (!state[slot]) continue;
    const portrait = storedPortrait(state[slot]);
    if (!portrait) throw new Error('Портрет недоступен. Повторно откройте приложение перед экспортом.');
    data[slot] = {...state[slot],...portrait};
  }
  return JSON.stringify(data, null, 2);
}

export function inspectBackup(text) {
  const data = JSON.parse(text, (key, value) => ['__proto__', 'prototype', 'constructor'].includes(key) ? undefined : value);
  if (!data || data.app !== 'atlet' || !Array.isArray(data.workouts) || !Array.isArray(data.programs) || !Array.isArray(data.measurements) || !Array.isArray(data.photos) || !data.settings || typeof data.settings !== 'object') throw new Error('Это не полная резервная копия Атлета. Программы импортируйте через «Импорт программ».');
  const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(value);
  const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
  const validSet = s => s && ['weight', 'reps', 'duration', 'distance'].every(k => s[k] === undefined || (Number.isFinite(Number(s[k])) && Number(s[k]) >= 0));
  const safeOptionalId = obj => obj.id === undefined || validId(obj.id);
  for (const w of [...data.workouts, ...(data.session?.workout ? [data.session.workout] : [])]) {
    if (!Array.isArray(w?.items) || w.items.some(i => !i || !safeOptionalId(i) || !validId(i.exerciseId) || !Array.isArray(i.sets) || i.sets.some(s => !validSet(s) || !safeOptionalId(s)))) throw new Error('Повреждены подходы тренировки');
  }
  if (!Array.isArray(data.customExercises) || data.customExercises.some(e => !e || !validId(e.id) || typeof e.name !== 'string' || !Array.isArray(e.cues || []))) throw new Error('Повреждена база упражнений');
  if (data.workouts.some(w => !w || !validId(w.id) || !validDate(w.date) || !Array.isArray(w.items) || w.items.some(i => !i || !validId(i.exerciseId) || !Array.isArray(i.sets) || i.sets.some(s => !validSet(s))))) throw new Error('Повреждена структура тренировок');
  inspectProgramList(data.programs);
  for (const slot of portraitSlots) {
    const p = data[slot];
    if (p && (typeof p.data !== 'string' || p.data.length > 800000 || p.fit != null && !validPortraitFit(p.fit) ||
        !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p.data))) throw new Error('В копии повреждён портрет персонажа');
  }
  if (data.measurements.some(m => !m || !validId(m.id) || !validDate(m.date))) throw new Error('Повреждена структура замеров');
  data.labs = checkedLabs(data.labs === undefined ? [] : data.labs);
  if (data.photos.some(p => !p || !validId(p.id) || !validDate(p.date) || typeof p.data !== 'string' || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=\r\n]+$/.test(p.data))) throw new Error('В резервной копии недоступны или повреждены фото');
  return data;
}

export function inspectProgramList(programs) {
  const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(value);
  if (!Array.isArray(programs) || programs.some(p => !p || !validId(p.id) || typeof p.name !== 'string' || !Array.isArray(p.days) || p.days.some(d => !d || d.id !== undefined && !validId(d.id) || !Array.isArray(d.items) || d.items.some(i => !i || i.id !== undefined && !validId(i.id) || !validId(i.exerciseId) || !Number.isInteger(Number(i.sets)) || i.sets < 1 || i.sets > 100)))) throw new Error('Повреждена структура программ');
  return programs;
}

export async function importJSON(text) {
  const data = inspectBackup(text);
  await saveImportBackup(exportJSON());
  const images = data.photos.map(p => ({ ...p, id: uid('ph') }));
  const slots = portraitSlots.filter(slot=>data[slot]);
  const previous = portraitSlots.map(slot=>state[slot]);
  for (const slot of slots) images.push({id:uid('face_'),data:data[slot].data,fit:data[slot].fit});
  const photos = await storePhotos(images);
  const portraits = photos.splice(data.photos.length);
  slots.forEach((slot,i)=>{ data[slot]=portraits[i]; });
  try {
    replaceState({ ...data, photos });
  } finally {
    for (const p of [...previous,...portraits]) releaseUnusedPortrait(p).catch(()=>{});
  }
}

export function compactPhotoBackup() {
  try {
    const backup = safeParse(localStorage.getItem(BACKUP_KEY));
    if (!backup?.photos) return;
    backup.photos = backup.photos.map(p => {
      try {
        if (!p.data || photosForExport([{ id: p.id }])[0].data !== p.data) return p;
        const { data, ...metadata } = p;
        return metadata;
      } catch { return p; }
    });
    localStorage.setItem(BACKUP_KEY, JSON.stringify(backup));
  } catch {}
}

export function setSettings(patch) {
  state.settings = { ...state.settings, ...patch };
  save();
}

export async function releaseUnusedPortrait(portrait) {
  if (!portrait?.id) return;
  for (const key of [KEY, BACKUP_KEY]) {
    const raw = localStorage.getItem(key);
    if (!raw) continue;
    const data = safeParse(raw);
    if (!data || portraitSlots.some(slot=>data[slot]?.id===portrait.id) || data.photos?.some(p => p.id === portrait.id)) return;
  }
  await discardPortrait(portrait.id);
}

/* ---------- поиск по стейту ---------- */
export function workoutById(id) {
  return state.workouts.find((w) => w.id === id) || null;
}

export function customExercises() {
  return state.customExercises || [];
}

export function touchWorkout(w) {
  w.updatedAt = Date.now();
}
