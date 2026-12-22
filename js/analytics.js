/* ============================================================
   Аналитика: объём, история упражнений, рекорды, стрики
   ============================================================ */
import { baseExercises, GROUPS, MUSCLE_GROUPS } from './exercises.js';
import { SPORTS, isSport, sportOf, sportScore, sportIntensity, MINUTES_PER_SET } from './sports.js';
import { MUSCLES, MUSCLE_LABEL, exerciseMuscles } from './muscles.js';
import { num, sum, e1rm, isoDate, startOfWeek, addDays, parseDate, daysBetween, groupBy } from './utils.js';
import { state } from './store.js';
import { setMinutes, activityMinutes, durationUnit } from './activity.js';

function sportAsExercise(s) {
  return {
    id: s.id,
    name: s.name,
    group: 'sport',
    eq: 'sport',
    level: 1,
    compound: false,
    cues: ['Спортивная активность: учитывается время и нагрузка на группы мышц.'],
    alts: [],
    time: true,
    dist: !!s.dist,
    sport: true,
    load: s.load,
    custom: false,
  };
}

export function allExercises() {
  return [...baseExercises(), ...SPORTS.map(sportAsExercise), ...(state.customExercises || [])];
}

export function isSportExercise(id) {
  return isSport({ id });
}

export function exerciseById(id) {
  return allExercises().find((e) => e.id === id) || null;
}

export function exerciseName(id) {
  return exerciseById(id)?.name || 'Упражнение';
}

export function exerciseGroup(id) {
  return exerciseById(id)?.group || 'chest';
}

/** Суммарный тоннаж тренировки, кг */
export function workoutVolume(w) {
  let v = 0;
  for (const it of w.items || []) {
    for (const s of it.sets || []) {
      if (!s.done) continue;
      v += num(s.weight) * num(s.reps);
    }
  }
  return v;
}

export function workoutSets(w) {
  return (w.items || []).reduce((acc, it) => acc + (it.sets || []).filter((s) => s.done).length, 0);
}

export function workoutReps(w) {
  return (w.items || []).reduce(
    (acc, it) => acc + sum(it.sets || [], (s) => (s.done ? num(s.reps) : 0)),
    0
  );
}

export function workoutDuration(w) {
  if (num(w.durationMin) > 0) return Math.round(num(w.durationMin) * 60);
  if (!w.startedAt) return 0;
  const end = w.finishedAt || Date.now();
  return Math.max(0, Math.round((end - w.startedAt) / 1000));
}

export function workoutGroups(w) {
  const map = new Map();
  for (const it of w.items || []) {
    const g = exerciseGroup(it.exerciseId);
    const vol = sum(it.sets || [], (s) => (s.done ? num(s.weight) * num(s.reps) : 0));
    const sets = (it.sets || []).filter((s) => s.done).length;
    const cur = map.get(g) || { group: g, volume: 0, sets: 0, seconds: 0 };
    cur.volume += vol;
    cur.sets += sets;
    cur.seconds += sum(it.sets || [], (s) => (s.done ? num(s.duration) * 60 : 0));
    map.set(g, cur);
  }
  return [...map.values()].sort((a, b) => b.volume - a.volume || b.sets - a.sets);
}

export function finishedWorkouts() {
  return (state.workouts || [])
    .filter((w) => w.finishedAt)
    .slice()
    .sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0));
}

export function workoutsFrom(iso) {
  return finishedWorkouts().filter((w) => (w.date || isoDate(w.startedAt)) >= iso);
}

export function last7() {
  const from = isoDate(addDays(new Date(), -6));
  return workoutsFrom(from);
}

export function weekSummary(offsetWeeks = 0) {
  const start = startOfWeek(new Date());
  start.setDate(start.getDate() + offsetWeeks * 7);
  const from = isoDate(start);
  const to = isoDate(addDays(start, 6));
  const ws = finishedWorkouts().filter((w) => {
    const d = w.date || isoDate(w.startedAt);
    return d >= from && d <= to;
  });
  return {
    from,
    to,
    count: ws.length,
    volume: sum(ws, workoutVolume),
    seconds: sum(ws, workoutDuration),
    sets: sum(ws, workoutSets),
    workouts: ws,
  };
}

export function currentStreak() {
  const days = new Set(finishedWorkouts().map((w) => w.date || isoDate(w.startedAt)));
  let d = new Date();
  let streak = 0;
  // если сегодня ещё не тренировались — начинаем со вчера
  if (!days.has(isoDate(d))) d = addDays(d, -1);
  while (days.has(isoDate(d))) {
    streak++;
    d = addDays(d, -1);
  }
  return streak;
}

/** История подходов по упражнению: [{date, workoutId, sets:[...], best:{weight,reps,e1rm}, volume}] */
export function exerciseHistory(exerciseId) {
  const out = [];
  for (const w of finishedWorkouts()) {
    for (const it of w.items || []) {
      if (it.exerciseId !== exerciseId) continue;
      const sets = (it.sets || []).filter((s) => s.done);
      if (!sets.length) continue;
      let best = { weight: 0, reps: 0, e1rm: 0 };
      for (const s of sets) {
        const wv = num(s.weight);
        const rv = num(s.reps);
        const est = e1rm(wv, rv);
        if (est > best.e1rm) best = { weight: wv, reps: rv, e1rm: est, set: s };
      }
      out.push({
        date: w.date || isoDate(w.startedAt),
        workoutId: w.id,
        workoutName: w.name,
        startedAt: num(w.startedAt),
        finishedAt: num(w.finishedAt),
        plannedSets: num(it.plannedSets) || Math.max(num(it.targetSets), (it.sets || []).length),
        sets,
        best,
        volume: sum(sets, (s) => num(s.weight) * num(s.reps)),
      });
    }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || b.startedAt - a.startedAt || b.finishedAt - a.finishedAt);
}

export function lastPerformance(exerciseId) {
  const h = exerciseHistory(exerciseId);
  return h[0] || null;
}

export function personalRecords(exerciseId) {
  const h = exerciseHistory(exerciseId);
  let maxWeight = 0;
  let maxReps = 0;
  let maxVolume = 0;
  let best1rm = 0;
  for (const entry of h) {
    maxWeight = Math.max(maxWeight, ...entry.sets.map(s => num(s.weight)));
    const reps = Math.max(...entry.sets.map((s) => num(s.reps)));
    if (reps > maxReps) maxReps = reps;
    const e = Math.max(...entry.sets.map((s) => e1rm(num(s.weight), num(s.reps))));
    if (e > best1rm) best1rm = e;
    if (entry.volume > maxVolume) maxVolume = entry.volume;
  }
  return { maxWeight, maxReps, maxVolume, best1rm, sessions: h.length };
}

/** Личные рекорды всей базы — топ упражнений по 1ПМ */
export function topRecords(limit = 12, fromIso = '1970-01-01', toIso = isoDate(new Date())) {
  const recs = [];
  for (const w of finishedWorkouts()) {
    const date = w.date || isoDate(w.startedAt);
    if (date < fromIso || date > toIso) continue;
    for (const it of w.items || []) {
      const sets = (it.sets || []).filter((s) => s.done && num(s.reps) > 0);
      if (!sets.length) continue;
      const bestSet = sets.reduce(
        (b, s) => (e1rm(num(s.weight), num(s.reps)) > e1rm(num(b.weight), num(b.reps)) ? s : b),
        sets[0]
      );
      const wv = num(bestSet.weight);
      if (wv <= 0) continue;
      recs.push({
        exerciseId: it.exerciseId,
        name: exerciseName(it.exerciseId),
        weight: wv,
        reps: num(bestSet.reps),
        e1rm: e1rm(wv, num(bestSet.reps)),
        date: w.date || isoDate(w.startedAt),
      });
    }
  }
  // max weight по упражнению, а не по всем сессиям
  const byEx = new Map();
  for (const r of recs) {
    const cur = byEx.get(r.exerciseId);
    if (!cur || r.e1rm > cur.e1rm) byEx.set(r.exerciseId, r);
  }
  return [...byEx.values()].sort((a, b) => b.e1rm - a.e1rm).slice(0, limit);
}

/** Объём по группам мышц за период */
export function groupVolume(fromIso, toIso = isoDate(new Date())) {
  const totals = {};
  for (const g of Object.keys(GROUPS)) totals[g] = { volume: 0, sets: 0 };
  const ws = finishedWorkouts().filter((w) => {
    const d = w.date || isoDate(w.startedAt);
    return d >= fromIso && d <= toIso;
  });
  for (const w of ws) {
    for (const it of w.items || []) {
      const g = exerciseGroup(it.exerciseId);
      if (!totals[g]) totals[g] = { volume: 0, sets: 0 };
      for (const s of it.sets || []) {
        if (!s.done) continue;
        totals[g].volume += num(s.weight) * num(s.reps) + (num(s.weight) === 0 ? num(s.reps) : 0);
        totals[g].sets += 1;
      }
    }
  }
  return totals;
}

/**
 * Нагрузка по группам мышц в процентах (как в Fitness Online):
 * силовые — подходы, спорт — минуты, пересчитанные в эквивалент подходов.
 * Возвращает { groups: [{group, pct, sets, seconds, isSport}], total, sportSeconds }
 */
export function muscleLoad(fromIso, toIso = isoDate(new Date())) {
  const scores = {};
  const seconds = {};
  const rawSets = {};
  for (const g of Object.keys(GROUPS)) {
    scores[g] = 0;
    seconds[g] = 0;
    rawSets[g] = 0;
  }
  const ws = finishedWorkouts().filter((w) => {
    const d = w.date || isoDate(w.startedAt);
    return d >= fromIso && d <= toIso;
  });
  for (const w of ws) {
    for (const it of w.items || []) {
      const ex = exerciseById(it.exerciseId);
      const g = ex?.group || 'chest';
      const done = (it.sets || []).filter((s) => s.done);
      if (!done.length) continue;

      if (ex?.sport || isSportExercise(it.exerciseId)) {
        const sp = sportOf(ex) || { load: { legs: 0.5, core: 0.5, cardio: 0.5 } };
        const minutes = activityMinutes(w, it, ex);
        const eq = sportScore(minutes || 30);
        for (const [mg, weight] of Object.entries(sp.load)) {
          if (mg === 'cardio') {
            scores.cardio = (scores.cardio || 0) + eq * weight;
          } else if (scores[mg] !== undefined) {
            scores[mg] += eq * weight;
          }
        }
        seconds.sport = (seconds.sport || 0) + (minutes || 30) * 60;
        rawSets.sport = (rawSets.sport || 0) + 1;
      } else {
        const factor = ex?.compound ? 1.2 : 1;
        scores[g] = (scores[g] || 0) + done.length * factor;
        rawSets[g] += done.length;
        seconds[g] += sum(done, (s) => num(s.duration) * 60);
      }
    }
  }
  const total = Object.values(scores).reduce((x, y) => x + y, 0);
  const display = Object.keys(GROUPS)
    .map((g) => ({
      group: g,
      pct: total > 0 ? (scores[g] / total) * 100 : 0,
      sets: rawSets[g] || 0,
      seconds: seconds[g] || 0,
      isSport: g === 'cardio' || g === 'sport',
    }))
    .filter((x) => x.pct > 0.01)
    .sort((x, y) => y.pct - x.pct);
  return { groups: display, total, sportSeconds: seconds.sport || 0, workouts: ws.length };
}

/** Время по видам спорта за период: [{name, minutes, sessions}] */
export function sportBreakdown(fromIso, toIso = isoDate(new Date())) {
  const map = new Map();
  const ws = finishedWorkouts().filter((w) => {
    const d = w.date || isoDate(w.startedAt);
    return d >= fromIso && d <= toIso;
  });
  for (const w of ws) {
    for (const it of w.items || []) {
      const ex = exerciseById(it.exerciseId);
      if (!ex?.sport) continue;
      const done = (it.sets || []).filter((s) => s.done);
      if (!done.length) continue;
      const minutes = activityMinutes(w, it, ex);
      const cur = map.get(it.exerciseId) || { id: it.exerciseId, name: ex.name, minutes: 0, sessions: 0 };
      cur.minutes += minutes;
      cur.sessions += 1;
      map.set(it.exerciseId, cur);
    }
  }
  return [...map.values()].sort((a, b) => b.minutes - a.minutes);
}



/* ============================================================
   Модель нагрузки v2: интенсивность через %e1RM, спорт по
   коэффициентам вида, отдельная метрика выносливости.
   ============================================================ */

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Лучший расчётный максимум по каждому упражнению (за всё время) */
function bestE1rmMap(workouts = finishedWorkouts()) {
  const best = {};
  for (const w of workouts) {
    for (const it of w.items || []) {
      for (const s of it.sets || []) {
        if (!s.done) continue;
        const e = e1rm(s.weight, s.reps);
        if (e > 0 && (!best[it.exerciseId] || e > best[it.exerciseId])) best[it.exerciseId] = e;
      }
    }
  }
  return best;
}

/**
 * Оценка одного подхода (0.15…1.6 «эффективных подхода»):
 * % от лучшего e1RM × поправка на число повторов.
 */
export function setScore(ex, set, best) {
  const reps = num(set.reps);
  const weight = num(set.weight);
  const minutes = setMinutes(set, ex);
  if (ex && ex.time && weight <= 0) {
    return minutes > 0 ? clamp(minutes / 2, 0.2, 1.6) : 0;
  }
  if (ex?.eq === 'bodyweight' && weight <= 0 && reps > 0) return clamp(reps / 10, 0.2, 1.6);
  const e = e1rm(weight, reps);
  if (e <= 0) return minutes > 0 ? clamp(minutes / 2, 0.2, 1.6) : 0;
  const max = best && best[ex.id] ? best[ex.id] : e;
  const rel = clamp(e / max, 0, 1.15);
  const repsFactor = clamp(1 + 0.03 * (reps - 8), 0.5, 1.6);
  return clamp(rel * repsFactor, 0.15, 1.6);
}

const FULL_MUSCLE_SETS = 3;

/** Нагрузка на отдельные мышцы в силовой части одной тренировки. */
export function strengthMuscleLoads(workout) {
  const scores = new Map();
  let best;
  for (const item of workout.items || []) {
    const ex = exerciseById(item.exerciseId);
    if (!ex || isSport(ex) || !MUSCLE_GROUPS.includes(ex.group)) continue;
    const sets = item.sets || [];
    // Как в календаре, учитываем старые записи без поля done.
    const done = sets.some(s => 'done' in s) ? sets.filter(s => s.done) : sets;
    if (!done.length) continue;
    best ??= bestE1rmMap();
    const amount = sum(done, s => setScore(ex, s, best));
    if (!amount) continue;
    for (const [key, weight] of Object.entries(exerciseMuscles(ex))) {
      if (weight > 0) scores.set(key, (scores.get(key) || 0) + amount * weight);
    }
  }
  return [...scores].sort((a, b) => b[1] - a[1]).map(([key, score]) => ({
    key, label: MUSCLE_LABEL[key],
    percent: clamp(Math.round(score * 100 / FULL_MUSCLE_SETS), 1, 100),
  }));
}

/** Минуты спорта за период с учётом интенсивности вида */
export function enduranceStats(fromIso, toIso = isoDate(new Date())) {
  const days = Math.max(1, Math.round((new Date(toIso) - new Date(fromIso)) / 86400000) + 1);
  const target = Math.round((days / 7) * enduranceTarget());
  let minutes = 0;
  let actualMinutes = 0;
  let sessions = 0;
  const byName = {};
  const actualByName = {};
  for (const w of finishedWorkouts()) {
    const d = w.date || isoDate(w.startedAt);
    if (d < fromIso || d > toIso) continue;
    for (const it of w.items || []) {
      const ex = exerciseById(it.exerciseId);
      if (!ex) continue;
      const done = (it.sets || []).filter((s) => s.done);
      if (!done.length) continue;
      const isSp = ex.sport || ex.group === 'cardio';
      if (!isSp) continue;
      const mins = activityMinutes(w, it, ex);
      if (mins <= 0) continue;
      const k = ex.sport ? sportIntensity(ex.id) : 0.8;
      minutes += mins * k;
      actualMinutes += mins;
      sessions += 1;
      const key = ex.sport ? sportNameSafe(ex) : ex.name;
      byName[key] = (byName[key] || 0) + mins * k;
      actualByName[key] = (actualByName[key] || 0) + mins;
    }
  }
  const rawPct = target > 0 ? (minutes / target) * 100 : 0;
  return {
    minutes: Math.round(minutes),
    actualMinutes: Math.round(actualMinutes),
    trainMinutes: Math.round(minutes),
    sessions,
    target,
    rawPct,
    pct: Math.min(100, rawPct),
    byName: Object.entries(byName)
      .map(([name, m]) => ({ name, minutes: Math.round(m), actualMinutes: Math.round(actualByName[name] || 0) }))
      .sort((a, b) => b.minutes - a.minutes),
  };
}

function sportNameSafe(ex) {
  const s = sportOf(ex);
  return s ? s.name : ex.name;
}

/** Статистика по мышцам с учётом интенсивности */
export function muscleSessionStats(fromIso, toIso = isoDate(new Date()), { decayDays = 0, bins = null, periodBest = false } = {}) {
  const out = {};
  for (const m of MUSCLES) {
    out[m] = {
      muscle: m, sessions: 0, sessionsEff: 0, sets: 0, volume: 0,
      score: 0, lastDate: '', ex: {},
      series: bins?.map(bin => ({ ...bin, sets: 0, volume: 0, load: 0 })),
    };
  }
  const list = finishedWorkouts().filter((w) => {
    const d = w.date || isoDate(w.startedAt);
    return d >= fromIso && d <= toIso;
  });
  const best = bestE1rmMap(periodBest ? list : undefined);
  for (const w of list) {
    const d = w.date || isoDate(w.startedAt);
    const index = bins?.findIndex(bin => bin.from <= d && d <= bin.to);
    const perMuscle = {};
    for (const it of w.items || []) {
      const ex = exerciseById(it.exerciseId);
      if (!ex) continue;
      const done = (it.sets || []).filter((s) => s.done);
      if (!done.length) continue;
      const mm = exerciseMuscles(ex);
      const sport = ex.sport;
      const minutes = activityMinutes(w, it, ex);
      const sportAmount = sport && minutes > 0 ? (minutes * sportIntensity(ex.id)) / 10 : 0;
      let amount = 0;
      if (!sport) {
        amount = done.reduce((a, s) => a + setScore(ex, s, best), 0);
      }
      const vol = done.reduce((a, s) => a + (num(s.weight) || 0) * (num(s.reps) || 0), 0);
      for (const [m, weight] of Object.entries(mm)) {
        const row = out[m];
        if (!row) continue;
        const contribution = (amount + sportAmount) * weight;
        if (contribution <= 0) continue;
        row.sets += done.length;
        row.volume += vol;
        const point = row.series?.[index];
        if (point) {
          point.sets += done.length;
          point.volume += vol;
        }
        row.score += contribution;
        const pm = perMuscle[m] || (perMuscle[m] = 0);
        perMuscle[m] = pm + contribution;
        const e = row.ex[it.exerciseId] || (row.ex[it.exerciseId] = { id: it.exerciseId, sets: 0, volume: 0, score: 0 });
        e.sets += done.length;
        e.volume += vol;
        e.score += contribution;
      }
    }
    for (const [m, sc] of Object.entries(perMuscle)) {
      out[m].sessions += 1;
      // 3 «эффективных подхода» ≈ одна полноценная тренировка мышцы
      const ageDays = Math.round((new Date(toIso) - new Date(d)) / 86400000);
      const freshness = decayDays > 0 ? clamp(1 - ageDays / decayDays, 0, 1) : 1;
      // В недельной шкале одна тренировка даёт не более одной полной
      // тренировки мышцы: сверхнагрузка не создаёт запас, скрывающий спад.
      const load = clamp(sc / FULL_MUSCLE_SETS, 0.25, decayDays > 0 ? 1 : 1.6);
      out[m].sessionsEff += load * freshness;
      const point = out[m].series?.[index];
      if (point) point.load += load;
      if (d > out[m].lastDate) out[m].lastDate = d;
    }
  }
  return MUSCLES.map((m) => {
    const r = out[m];
    const top = Object.values(r.ex).sort((a, b) => b.score - a.score).slice(0, 3);
    return {
      muscle: m, sessions: r.sessions, sessionsEff: Math.round(r.sessionsEff * 10000) / 10000,
      sets: r.sets, volume: r.volume, score: Math.round(r.score * 10) / 10,
      lastDate: r.lastDate, top,
      ...(bins ? { series: r.series } : {}),
    };
  });
}

/** Цель: 4 тренировки мышцы в месяц, взвешенные по интенсивности */
export function muscleTarget(period = 'month', days = period === 'week' ? 7 : period === 'quarter' ? 90 : 30) {
  const base = Math.max(0.25, Math.min(50, num(state.settings[period === 'week' ? 'muscleWeeklyGoal' : 'muscleMonthlyGoal'], period === 'week' ? 1 : 4)));
  return period === 'week' ? base : base * Math.max(1, days) / 30;
}

export function stepsTarget() {
  return Math.max(100, Math.min(100000, num(state.settings.stepsGoal, 8000)));
}

export function enduranceTarget() {
  return Math.max(10, Math.min(3000, num(state.settings.enduranceGoal, 150)));
}

export function historyStart() {
  const dates = finishedWorkouts().map(w => w.date || isoDate(w.startedAt));
  dates.push(...Object.keys(state.steps || {}));
  for (const row of state.labs || []) dates.push(row.date);
  dates.push(state.settings.profileWeightDate, state.settings.profileHeightDate);
  dates.push(state.settings.profileFallback?.height?.date, state.settings.profileFallback?.weight?.date);
  dates.push(...(state.measurements || []).map(m => m.date), ...(state.photos || []).map(p => p.date));
  const today = isoDate(new Date());
  return dates.filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= today).sort()[0] || today;
}

export function comparePeriods(fromIso, toIso = isoDate(new Date())) {
  const length = Math.max(1, daysBetween(parseDate(fromIso), parseDate(toIso)) + 1);
  const prevTo = isoDate(addDays(parseDate(fromIso), -1));
  const prevFrom = isoDate(addDays(parseDate(fromIso), -length));
  const collect = (from, to) => {
    const map = new Map();
    const workouts = finishedWorkouts().filter(w => { const d = w.date || isoDate(w.startedAt); return d >= from && d <= to; });
    const days = new Set();
    for (const w of workouts) {
      days.add(w.date || isoDate(w.startedAt));
      for (const it of w.items || []) {
        const ex = exerciseById(it.exerciseId);
        if (ex?.time || ex?.sport) continue;
        for (const set of it.sets || []) {
          if (!set.done) continue;
          const old = map.get(it.exerciseId) || { weight: 0, reps: 0 };
          const weight = num(set.weight), reps = num(set.reps);
          if (weight > old.weight || weight === old.weight && reps > old.reps) map.set(it.exerciseId, { weight, reps });
        }
      }
    }
    return { workouts: workouts.length, days: days.size, exercises: map };
  };
  const current = collect(fromIso, toIso), previous = collect(prevFrom, prevTo);
  const exercises = [...current.exercises].filter(([id]) => previous.exercises.has(id)).map(([id, now]) => ({ id, name: exerciseName(id), now, before: previous.exercises.get(id) })).sort((a, b) => Math.abs(b.now.weight - b.before.weight) - Math.abs(a.now.weight - a.before.weight)).slice(0, 5);
  return { current, previous, prevFrom, prevTo, exercises };
}

/** Единая шкала выполнения цели для фигуры, списка и подробностей мышцы. */
export function muscleProgress(sessionsEff, period = 'month', days) {
  const target = muscleTarget(period, days);
  const rawPct = Math.max(0, num(sessionsEff) / target * 100);
  return { target, rawPct, pct: Math.min(100, rawPct) };
}

/** Доля нагрузки по конкретным мышцам (взвешенная по интенсивности) */
export function muscleLoadDetail(fromIso, toIso = isoDate(new Date())) {
  const rows = muscleSessionStats(fromIso, toIso);
  const total = rows.reduce((a, r) => a + r.score, 0);
  return rows
    .map((r) => ({ ...r, pct: total > 0 ? (r.score / total) * 100 : 0 }))
    .sort((a, b) => b.pct - a.pct);
}

/** Данные для графика объёма по неделям: [{label, volume, count}] */
export function weeklySeries(weeks = 8) {
  const out = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const s = weekSummary(-i);
    out.push({
      label: i === 0 ? 'сейчас' : `${s.from.slice(8)}.${s.from.slice(5, 7)}`,
      volume: s.volume,
      count: s.count,
      seconds: s.seconds,
    });
  }
  return out;
}

/** Частота по неделям для графика */
export function weeklyCount(weeks = 8) {
  const out = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const s = weekSummary(-i);
    out.push({ label: i === 0 ? 'тек' : `${s.from.slice(8)}.${s.from.slice(5, 7)}`, value: s.count });
  }
  return out;
}

/** Топ упражнений по объёму и частоте */
export function topExercises(limit = 8, days = 90, fromIso = null, toIso = isoDate(new Date())) {
  const from = fromIso || isoDate(addDays(new Date(), 1 - days));
  const map = new Map();
  for (const w of finishedWorkouts()) {
    const d = w.date || isoDate(w.startedAt);
    if (d < from || d > toIso) continue;
    for (const it of w.items || []) {
      const sets = (it.sets || []).filter((s) => s.done);
      if (!sets.length) continue;
      const cur = map.get(it.exerciseId) || {
        exerciseId: it.exerciseId,
        sessions: 0,
        sets: 0,
        volume: 0,
        best: 0,
      };
      cur.sessions += 1;
      cur.sets += sets.length;
      cur.volume += sum(sets, (s) => num(s.weight) * num(s.reps));
      cur.best = Math.max(cur.best, ...sets.map((s) => num(s.weight)));
      map.set(it.exerciseId, cur);
    }
  }
  return [...map.values()]
    .sort((a, b) => b.sessions - a.sessions || b.volume - a.volume)
    .slice(0, limit)
    .map((r) => ({ ...r, name: exerciseName(r.exerciseId), group: exerciseGroup(r.exerciseId) }));
}

/** История замеров: последний и динамика */
export function measurementSeries() {
  return (state.measurements || [])
    .slice()
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

export function latestMeasurement() {
  const ser = measurementSeries();
  return ser.length ? ser[ser.length - 1] : null;
}

export function weightSeries() {
  return measurementSeries()
    .filter((m) => num(m.weight) > 0)
    .map((m) => ({ date: m.date, value: num(m.weight) }));
}

/** Средняя длительность тренировки, мин */
export function avgDuration() {
  const ws = finishedWorkouts();
  if (!ws.length) return 0;
  return Math.round(sum(ws.slice(0, 20), workoutDuration) / Math.min(20, ws.length) / 60);
}

export function totalStats() {
  const ws = finishedWorkouts();
  return {
    workouts: ws.length,
    volume: sum(ws, workoutVolume),
    sets: sum(ws, workoutSets),
    hours: sum(ws, workoutDuration) / 3600,
    firstDate: ws.length ? ws[ws.length - 1].date || isoDate(ws[ws.length - 1].startedAt) : null,
  };
}

/** Предложение следующей тренировки */
export function nextProgramDay(program) {
  if (!program || !program.days?.length) return null;
  const done = (state.workouts || []).filter(
    (w) => w.programId === program.id && w.finishedAt
  ).length;
  return program.days[done % program.days.length];
}

export function lastWorkoutForProgram(programId) {
  const ws = finishedWorkouts().filter((w) => w.programId === programId);
  return ws[0] || null;
}

/** Практические рекомендации по прогрессии для упражнения */
export function suggestionFor(exerciseId, targetReps = '8-12', targetSets = 3, last = lastPerformance(exerciseId)) {
  const ex = exerciseById(exerciseId);
  const range = parseReps(targetReps);
  const previous = last?.sets || [];
  const count = Math.max(1, Math.round(num(targetSets, 3)));
  const sets = Array.from({ length: count }, (_, i) => {
    const actual = previous[i] || previous.at(-1);
    const value = {
      weight: num(actual?.weight), reps: actual ? num(actual.reps) : ex?.time ? 0 : range.lo,
      duration: actual ? num(actual.duration) : ex?.time ? range.lo : 0,
      durationUnit: actual?.durationUnit || durationUnit(ex),
      distance: num(actual?.distance),
    };
    const saved = actual?.goal;
    const goal = ex?.time ? { ...value } : {
      weight: Math.max(value.weight, num(saved?.weight)),
      reps: saved && num(saved.weight) > value.weight ? num(saved.reps) : Math.max(value.reps, saved ? num(saved.reps) : range.lo),
      progressReps: Math.max(1, num(saved?.progressReps) || Math.max(range.lo, Math.min(range.hi, value.reps))),
    };
    return { ...value, goal };
  });
  let text = last ? 'Повторите прошлый результат; цель можно скорректировать по самочувствию.' : 'Первая запись: выберите рабочий вес и повторения.';
  let increase = 0;
  const full = previous.length >= Math.max(count, num(last?.plannedSets)) && previous.every(st => {
    const goal = st.goal;
    return num(st.reps) >= (goal ? num(goal.reps) : range.lo) && num(st.weight) >= num(goal?.weight);
  });
  if (last && !ex?.time && !full) text = 'Предыдущая цель выполнена не полностью: сначала повторите её без новой прибавки веса.';
  if (last && !ex?.time && full && ['barbell', 'dumbbell'].includes(ex?.eq) && previous.every(st => num(st.weight) > 0) && (ex.eq !== 'dumbbell' || sets.at(-1).weight >= 10)) {
    const row = sets.at(-1), actual = previous[count - 1];
    const baseReps = Math.max(row.goal.progressReps, Math.min(range.hi, num(actual.reps)));
    if (num(actual.reps) < baseReps) {
      row.goal.reps = Math.min(baseReps, num(actual.reps) + 1);
      text = `Последний подход: доберите ${row.goal.reps} повт. на ${row.goal.weight} кг перед следующей прибавкой.`;
    } else {
      const weight = ex.eq === 'dumbbell'
        ? Math.round((Math.floor((row.weight + 0.00001) / 2.5) + 1) * 2.5 * 100) / 100
        : Math.round((row.weight + 2.5) * 100) / 100;
      // На большие ступени гантелей не переносим прежние повторения целиком.
      // Это предложение одного пробного подхода; остальные повторяют прошлую запись.
      increase = weight - row.weight;
      row.goal = { weight, reps: Math.max(1, baseReps - 2), progressReps: baseReps };
      text = `Все прошлые подходы выполнены. Пробная цель только последнего: ${weight} кг × ${row.goal.reps}; затем добрать до ${baseReps} повт. Остальные — как в прошлый раз.`;
    }
  } else if (last && !ex?.time && full && sets.at(-1).reps < range.hi) {
    const row = sets.at(-1);
    row.goal.reps = Math.min(range.hi, row.reps + 1);
    text = `Последний подход: ${row.goal.reps} повт. с прежним весом. Шаг увеличения веса для этого инвентаря не задан.`;
  }
  return { source: last, sets, text, increase, weight: sets.at(-1).goal.weight, reps: sets.at(-1).goal.reps };
}

export function parseReps(reps) {
  const m = String(reps).match(/(\d+)\s*[-–]\s*(\d+)/);
  if (m) return { lo: num(m[1]), hi: num(m[2]) };
  const n = num(reps);
  return { lo: n || 10, hi: n || 10 };
}

/** Сколько раз упражнение встречается в программе */
export function countInProgram(program, exerciseId) {
  return (program?.days || []).reduce(
    (acc, d) => acc + d.items.filter((i) => i.exerciseId === exerciseId).length,
    0
  );
}

export function daysSinceLastWorkout() {
  const ws = finishedWorkouts();
  if (!ws.length) return null;
  return daysBetween(parseDate(ws[0].date || isoDate(ws[0].startedAt)), new Date());
}
