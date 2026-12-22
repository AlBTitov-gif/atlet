/* ============================================================
   Активная тренировка: старт, подходы, отдых, завершение
   ============================================================ */
import { state, save, offerUndo } from './store.js';
import { durationUnit, alignSportDuration } from './activity.js';
import { uid, isoDate, num, e1rm, haptic } from './utils.js';
import { exerciseById, exerciseGroup, workoutVolume, workoutSets, lastPerformance, suggestionFor } from './analytics.js';
import { restFor } from './exercise-rest.js';
import { restTimer, settings, applySettings } from './timer.js';

export function activeSession() {
  const s = state.session;
  return s && s.workout && Array.isArray(s.workout.items) ? s : null;
}

export function isActive() {
  return !!activeSession();
}

function hasPendingSets(item) {
  return item.sets.some(set => !set.done);
}

function nextPendingItem(items, item) {
  const index = items.indexOf(item);
  return items.slice(index + 1).find(hasPendingSets) || items.slice(0, index).find(hasPendingSets) || null;
}

// Храним id карточки в черновике, так как упражнение может повторяться.
export function currentSessionItem(session = activeSession()) {
  if (!session) return null;
  const items = session.workout.items;
  const current = items.find(item => item.id === session.currentItemId);
  if (current) return current;

  // Старые черновики не хранят позицию. Учитываем и работу не по порядку.
  let latest = null, time = -1;
  for (const item of items) {
    for (const set of item.sets) {
      if (set.done && num(set.completedAt) >= time) {
        latest = item;
        time = num(set.completedAt);
      }
    }
  }
  if (!latest || hasPendingSets(latest)) return latest;
  return nextPendingItem(items, latest) || latest;
}

/* ---------- создание ---------- */
function makeItem(exerciseId, sets = 3, reps = '8-12', rest = null, note = '', source = lastPerformance(exerciseId)) {
  const plan = suggestionFor(exerciseId, reps, sets, source);
  const setList = plan.sets.map(st => ({ ...st, id: uid('s'), done: false }));
  return {
    id: uid('it'),
    exerciseId,
    note: note || '',
    rest: rest ?? null,
    targetSets: Math.max(1, sets),
    targetReps: String(reps || '8-12'),
    plan: { sourceWorkoutId: source?.workoutId || null, sourceDate: source?.date || '', text: plan.text },
    sets: setList,
  };
}

export function startSession({ name, customName = false, programId = null, dayIndex = null, programDay = null, items = [], notes = '' } = {}) {
  const w = {
    id: uid('w'),
    name: name || 'Тренировка',
    customName,
    programId,
    dayIndex,
    date: isoDate(new Date()),
    startedAt: Date.now(),
    finishedAt: null,
    notes,
    items: (items && items.length ? items : programDay ? dayToItems(programDay) : []).map((it) =>
      it.sets && it.sets[0] && typeof it.sets[0] === 'object'
        ? it
        : makeItem(it.exerciseId, it.sets || 3, it.reps || '8-12', it.rest, it.note)
    ),
  };
  if (w.items.length) w.items[0].collapsed = false;
  state.session = { workout: w, summary: null };
  save({ immediate: true });
  return state.session;
}

export function dayToItems(day) {
  return (day?.items || []).map(it => makeItem(it.exerciseId, it.sets || 3, it.reps || '8-12', it.rest, it.note));
}

export function startFromProgramDay(program, day, extra = {}) {
  const items = dayToItems(day);
  return startSession({
    name: extra.name || day.name || day.focus,
    customName: !!extra.name,
    programId: program.id,
    dayIndex: program.days.indexOf(day),
    items,
    notes: extra.notes || '',
  });
}

export function startEmpty() {
  return startSession({ name: 'Свободная тренировка', items: [] });
}

export function updateSession(mutator) {
  const s = activeSession();
  if (!s) return null;
  mutator(s.workout);
  s.workout.updatedAt = Date.now();
  save();
  return s.workout;
}

/* ---------- упражнения ---------- */
export function addExercise(exerciseId, opts = {}) {
  const s = activeSession();
  if (!s) return null;
  const ex = exerciseById(exerciseId);
  if (!ex) return null;
  const item = makeItem(
    exerciseId,
    opts.sets || (ex.group === 'cardio' || ex.sport ? 1 : 3),
    opts.reps || (ex.time ? durationUnit(ex) === 'sec' ? '30-45' : '20' : '8-12'),
    opts.rest,
    opts.note
  );
  if (opts.afterId) {
    const i = s.workout.items.findIndex((x) => x.id === opts.afterId);
    s.workout.items.splice(i >= 0 ? i + 1 : s.workout.items.length, 0, item);
  } else {
    s.workout.items.push(item);
  }
  item.collapsed = false;
  s.currentItemId = item.id;
  save();
  return item;
}

export function removeItem(itemId) {
  const s = activeSession();
  if (!s) return;
  const items = s.workout.items;
  const index = items.findIndex(it => it.id === itemId);
  if (index < 0) return;
  items.splice(index, 1);
  if (s.currentItemId === itemId) s.currentItemId = (items[index] || items[index - 1])?.id;
  save();
}

export function moveItem(itemId, dir) {
  const s = activeSession();
  if (!s) return;
  const items = s.workout.items;
  const i = items.findIndex((x) => x.id === itemId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= items.length) return;
  [items[i], items[j]] = [items[j], items[i]];
  s.currentItemId = itemId;
  save();
}

export function replaceExercise(itemId, newExerciseId) {
  const s = activeSession();
  if (!s) return;
  const it = s.workout.items.find((x) => x.id === itemId);
  if (!it) return;
  const replacement = makeItem(newExerciseId, it.sets.length, it.targetReps, it.rest, it.note);
  Object.assign(it, replacement, { id: it.id });
  s.currentItemId = itemId;
  save();
}

/* ---------- подходы ---------- */
export function addSet(itemId, copyFrom = null) {
  const s = activeSession();
  if (!s) return;
  const it = s.workout.items.find((x) => x.id === itemId);
  if (!it) return;
  const last = copyFrom || it.sets[it.sets.length - 1];
  s.currentItemId = itemId;
  it.sets.push({
    id: uid('s'),
    weight: last ? num(last.weight) : 0,
    reps: last ? num(last.reps) : 10,
    duration: last?.duration || 0,
    durationUnit: last?.durationUnit || durationUnit(exerciseById(it.exerciseId)),
    distance: last?.distance || 0,
    goal: last?.goal ? { ...last.goal } : null,
    done: false,
  });
  save();
}

export function removeSet(itemId, setId) {
  const s = activeSession();
  if (!s) return;
  const it = s.workout.items.find((x) => x.id === itemId);
  if (!it || it.sets.length <= 1) return;
  const index = it.sets.findIndex(x => x.id === setId);
  const removed = it.sets[index];
  if (!removed) return;
  s.currentItemId = itemId;
  it.sets = it.sets.filter((x) => x.id !== setId);
  save();
  const workoutId = s.workout.id;
  offerUndo('Подход удалён', () => {
    const item = activeSession()?.workout.id === workoutId && activeSession().workout.items.find(x => x.id === itemId);
    if (!item) throw new Error('Тренировка уже завершена или упражнение удалено');
    if (!item.sets.some(x => x.id === removed.id)) item.sets.splice(index, 0, removed);
  });
}

export function updateSet(itemId, setId, patch) {
  const s = activeSession();
  if (!s) return;
  const it = s.workout.items.find((x) => x.id === itemId);
  const set = it?.sets.find((x) => x.id === setId);
  if (!set) return;
  for (const key of ['weight', 'reps', 'duration', 'distance']) if (key in patch) patch[key] = Math.max(0, num(patch[key]));
  if ('duration' in patch) patch.durationUnit = durationUnit(exerciseById(it.exerciseId));
  Object.assign(set, patch);
  s.currentItemId = itemId;
  save();
}

/**
 * Отметить подход выполненным. Возвращает { item, set, nextItem, isPr }.
 */
export function completeSet(itemId, setId, { startRest = true } = {}) {
  const s = activeSession();
  if (!s) return null;
  const it = s.workout.items.find((x) => x.id === itemId);
  if (!it) return null;
  const set = it.sets.find((x) => x.id === setId);
  if (!set) return null;
  const ex = exerciseById(it.exerciseId);
  if (ex?.time ? !(num(set.duration) > 0) : !(num(set.reps) > 0)) throw new Error(ex?.time ? 'Укажите длительность подхода' : 'Укажите число повторений');

  const isPr = checkPr(it.exerciseId, set);
  set.done = true;
  set.completedAt = Date.now();
  const nextItem = hasPendingSets(it) ? null : nextPendingItem(s.workout.items, it);
  s.currentItemId = (nextItem || it).id;
  if (nextItem) nextItem.collapsed = false;
  haptic('heavy');
  save();

  let restStarted = false;
  const rest = restFor(it, state.settings, settings.restSec);
  if (startRest && settings.autoTimer && rest !== 'off') {
    restStarted = restTimer.start(rest, {
      label: exerciseById(it.exerciseId)?.name || '',
      title: `${it.sets.filter((x) => x.done).length} подход готов`,
    }) !== false;
  }
  return { item: it, set, nextItem, isPr, restStarted };
}

export function uncompleteSet(itemId, setId) {
  const s = activeSession();
  if (!s) return;
  const it = s.workout.items.find((x) => x.id === itemId);
  const set = it?.sets.find((x) => x.id === setId);
  if (set) {
    set.done = false;
    s.currentItemId = itemId;
    haptic();
    save();
  }
}

/** Проверка личного рекорда (по 1ПМ среди завершённых тренировок) */
function checkPr(exerciseId, set) {
  const w = num(set.weight);
  const r = num(set.reps);
  if (w <= 0 || r <= 0) return false;
  const cur = e1rm(w, r);
  let best = 0;
  for (const wo of state.workouts || []) {
    for (const it of wo.items || []) {
      if (it.exerciseId !== exerciseId) continue;
      for (const st of it.sets || []) {
        if (!st.done) continue;
        best = Math.max(best, e1rm(num(st.weight), num(st.reps)));
      }
    }
  }
  // а также в этой сессии
  return cur > best + 0.01 && best > 0;
}

/* ---------- завершение ---------- */
export function sessionStats(w) {
  const done = (w.items || []).flatMap((it) => it.sets.filter((s) => s.done));
  return {
    sets: done.length,
    volume: workoutVolume(w),
    duration: Math.max(1, Math.round(((w.finishedAt || Date.now()) - w.startedAt) / 1000)),
    exercises: (w.items || []).filter((it) => it.sets.some((s) => s.done)).length,
  };
}

export function finishSession() {
  const s = activeSession();
  if (!s) return null;
  const w = s.workout;
  const now = Date.now();
  const manualMin = num(w.durationMin);
  if (manualMin > 0) alignSportDuration(w, manualMin);
  // если дата/время заданы вручную — считаем от них, иначе от «сейчас»
  if (w.startedAt && w.date && w.date !== isoDate(new Date())) {
    w.finishedAt = manualMin > 0 ? w.startedAt + manualMin * 60000 : w.startedAt + 60 * 60000;
  } else {
    w.finishedAt = now;
    if (manualMin > 0) w.startedAt = now - manualMin * 60000;
  }
  if (!w.date) w.date = isoDate(new Date(w.finishedAt));
  // оставляем только выполненные подходы + пустые упражнения убираем
  w.items = w.items.filter((it) => it.sets.some((set) => set.done));
  for (const it of w.items) {
    delete it.sessionRest;
    it.plannedSets = it.sets.length;
    it.sets = it.sets.filter((set) => set.done);
  }
  const hasAny = w.items.length > 0;
  const previousWorkouts = state.workouts;
  if (hasAny) {
    state.workouts = [w, ...(state.workouts || []).filter((x) => x.id !== w.id)];
    if (w.programId) {
      state.activeProgramId = w.programId;
      state.programStart = state.programStart || Date.now();
    }
  }
  state.session = null;
  if (!save({ immediate: true })) {
    state.session = s;
    state.workouts = previousWorkouts;
    throw new Error('Тренировка не сохранена. Сделайте экспорт и повторите сохранение.');
  }
  restTimer.skip();
  return hasAny ? w : null;
}

export function discardSession() {
  state.session = null;
  restTimer.skip();
  save({ immediate: true });
}

/* ---------- сессия из прошлой тренировки ---------- */
export function repeatWorkout(workout, { sameDate = false } = {}) {
  const items = (workout.items || []).map(it => makeItem(
    it.exerciseId, it.plannedSets || it.sets?.length || 3,
    String(it.targetReps || it.sets?.[0]?.reps || '8-12'), it.rest, it.note,
    lastPerformance(it.exerciseId) || { workoutId: workout.id, date: workout.date, plannedSets: it.plannedSets || it.sets?.length || 3, sets: (it.sets || []).filter(st => st.done) }
  ));
  return startSession({
    name: workout.name,
    customName: workout.customName,
    programId: workout.programId || null,
    dayIndex: workout.dayIndex ?? null,
    items,
    notes: workout.notes || '',
  });
}

/** Скопировать прошлые подходы упражнения в текущую сессию */
export function fillFromLast(itemId) {
  const s = activeSession();
  if (!s) return;
  const it = s.workout.items.find((x) => x.id === itemId);
  if (!it) return;
  const source = lastPerformance(it.exerciseId);
  if (!source) return false;
  const fresh = makeItem(it.exerciseId, Math.max(source.sets.length, num(source.plannedSets)), it.targetReps, it.rest, it.note, source);
  // Уже выполненные подходы текущей тренировки сохраняются.
  const completedExtra = it.sets.slice(fresh.sets.length).filter(st => st.done);
  it.sets = fresh.sets.map((st, i) => it.sets[i]?.done ? it.sets[i] : st);
  it.sets.push(...completedExtra);
  it.plan = fresh.plan;
  it.targetSets = it.sets.length;
  save();
  return true;
}

/* ---------- сессия: применение настроек таймера ---------- */
export function syncTimerSettings() {
  applySettings(state.settings);
}
