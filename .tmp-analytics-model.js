/* ============================================================
   Модель нагрузки v2: интенсивность через %e1RM, спорт по
   коэффициентам вида, отдельная метрика выносливости.
   ============================================================ */

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Лучший расчётный максимум по каждому упражнению (за всё время) */
function bestE1rmMap() {
  const best = {};
  for (const w of finishedWorkouts()) {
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
  const seconds = num(set.duration);
  if (ex && ex.time && weight <= 0) {
    // упражнение на время (планка, кардио) — 60 секунд ≈ 0.8
    return clamp((seconds / 60) * 0.8, 0.2, 1.6);
  }
  const e = e1rm(weight, reps);
  if (e <= 0) return seconds > 0 ? clamp((seconds / 60) * 0.8, 0.2, 1.6) : 0;
  const max = best && best[ex.id] ? best[ex.id] : e;
  const rel = clamp(e / max, 0, 1.15);
  const repsFactor = clamp(1 + 0.03 * (reps - 8), 0.5, 1.6);
  return clamp(rel * repsFactor, 0.15, 1.6);
}

/** Минуты спорта за период с учётом интенсивности вида */
export function enduranceStats(fromIso, toIso = isoDate(new Date())) {
  const days = Math.max(1, Math.round((new Date(toIso) - new Date(fromIso)) / 86400000) + 1);
  const target = Math.round((days / 7) * 150); // 150 минут в неделю
  let minutes = 0;
  let sessions = 0;
  const byName = {};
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
      const mins = done.reduce((a, s) => a + (num(s.duration) || 0), 0) / 60;
      if (mins <= 0) continue;
      const k = ex.sport ? sportIntensity(ex.id) : 0.8;
      minutes += mins * k;
      sessions += 1;
      const key = ex.sport ? sportNameSafe(ex) : ex.name;
      byName[key] = (byName[key] || 0) + mins * k;
    }
  }
  return {
    minutes: Math.round(minutes),
    sessions,
    target,
    pct: target > 0 ? Math.min(200, (minutes / target) * 100) : 0,
    byName: Object.entries(byName)
      .map(([name, m]) => ({ name, minutes: Math.round(m) }))
      .sort((a, b) => b.minutes - a.minutes),
  };
}

function sportNameSafe(ex) {
  const s = sportOf(ex);
  return s ? s.name : ex.name;
}

/** Статистика по мышцам с учётом интенсивности */
export function muscleSessionStats(fromIso, toIso = isoDate(new Date())) {
  const best = bestE1rmMap();
  const out = {};
  for (const m of MUSCLES) {
    out[m] = {
      muscle: m, sessions: 0, sessionsEff: 0, sets: 0, volume: 0,
      score: 0, lastDate: '', ex: {},
    };
  }
  const list = finishedWorkouts().filter((w) => {
    const d = w.date || isoDate(w.startedAt);
    return d >= fromIso && d <= toIso;
  });
  for (const w of list) {
    const d = w.date || isoDate(w.startedAt);
    const perMuscle = {};
    for (const it of w.items || []) {
      const ex = exerciseById(it.exerciseId);
      if (!ex) continue;
      const done = (it.sets || []).filter((s) => s.done);
      if (!done.length) continue;
      const mm = exerciseMuscles(ex);
      const sport = ex.sport;
      const minutes = done.reduce((a, s) => a + (num(s.duration) || 0), 0) / 60;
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
      out[m].sessionsEff += clamp(sc / 3, 0.25, 1.6);
      if (d > out[m].lastDate) out[m].lastDate = d;
    }
  }
  return MUSCLES.map((m) => {
    const r = out[m];
    const top = Object.values(r.ex).sort((a, b) => b.score - a.score).slice(0, 3);
    return {
      muscle: m, sessions: r.sessions, sessionsEff: Math.round(r.sessionsEff * 10) / 10,
      sets: r.sets, volume: r.volume, score: Math.round(r.score * 10) / 10,
      lastDate: r.lastDate, top,
    };
  });
}

/** Цель: 4 тренировки мышцы в месяц, взвешенные по интенсивности */
export function muscleTarget() {
  return 4;
}

/** Доля нагрузки по конкретным мышцам (взвешенная по интенсивности) */
export function muscleLoadDetail(fromIso, toIso = isoDate(new Date())) {
  const rows = muscleSessionStats(fromIso, toIso);
  const total = rows.reduce((a, r) => a + r.score, 0);
  return rows
    .map((r) => ({ ...r, pct: total > 0 ? (r.score / total) * 100 : 0 }))
    .sort((a, b) => b.pct - a.pct);
}
