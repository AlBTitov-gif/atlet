/* ============================================================
   Прогресс: графики, группы мышц, рекорды, замеры и фото
   ============================================================ */
import { state, save } from '../store.js';
import { icon } from '../icons.js';
import {
  escapeHtml, num, fmt, fmtVolume, fmtMinutes, fmtDate, fmtDateShort, fmtWeight, isoDate, addDays,
  plural, e1rm, haptic, fmtDateFull,
} from '../utils.js';
import {
  weekSummary, weeklySeries, weeklyCount, groupVolume, topExercises, topRecords, totalStats,
  currentStreak, finishedWorkouts, exerciseName, exerciseGroup, weightSeries, measurementSeries,
} from '../analytics.js';
import { GROUPS, GROUP_ORDER, MUSCLE_GROUPS } from '../exercises.js';
import { bodyMapSvg } from '../body-map.js';
import { anatomySvg, LABEL_META } from '../anatomy.js';
import { anatomy360Html, mountAnatomy360, heatColor } from '../anatomy360.js';
import { muscleLoad, muscleLoadDetail, muscleSessionStats, muscleTarget, muscleProgress, sportBreakdown, enduranceStats } from '../analytics.js';
import { MUSCLE_LABEL } from '../muscles.js';
import { topbar, emptyState, refresh, sheet, confirmDialog, toast, promptDialog } from '../ui.js';
import { openMeasureSheet, openPhotoSheet, PHOTO_TYPES } from './measure.js';
import { stepsSummary, todaySteps } from '../steps.js';
import { stepsSyncStatus, autoSyncSteps } from '../stepsync.js';
import { stepsTarget, enduranceTarget, historyStart, comparePeriods } from '../analytics.js';
import { photoSource } from '../photos.js';

let period = 'month';
let musclePeriod = 'month';
const progressPanels = new Set();

const MUSCLE_PERIODS = [
  { id: 'week', label: 'Неделя', days: 7 },
  { id: 'month', label: 'Месяц', days: 30 },
];

const PERIODS = [
  { id: 'week', label: '7 дней', days: 7 },
  { id: 'month', label: '30 дней', days: 30 },
  { id: 'quarter', label: '90 дней', days: 90 },
  { id: 'all', label: 'Всё', days: 0 },
];

export default function renderProgress() {
  const total = totalStats();
  const from = period === 'all' ? historyStart() : isoDate(addDays(new Date(), -(PERIODS.find(p => p.id === period)?.days || 30) + 1));
  const periodDays = Math.max(1, Math.round((new Date(isoDate(new Date())) - new Date(from)) / 86400000) + 1);
  const stepGoal = stepsTarget();
  const comparison = period === 'all' ? null : comparePeriods(from);
  const ws = finishedWorkouts().filter((w) => (w.date || isoDate(w.startedAt)) >= from);
  const vol = ws.reduce((a, w) => a + (w.items || []).reduce((b, it) => b + it.sets.reduce((c, s) => c + (num(s.weight) || 0) * (num(s.reps) || 0), 0), 0), 0);
  const sets = ws.reduce((a, w) => a + (w.items || []).reduce((b, it) => b + it.sets.length, 0), 0);
  const avgPerWeek = periodDays >= 7 ? ws.length / (periodDays / 7) : ws.length;
  const gv = groupVolume(from, isoDate(new Date()));
  const top = topExercises(6, periodDays);
  const recs = topRecords(8);
  const wser = weeklySeries(8);
  const cser = weeklyCount(8);
  const streak = currentStreak();
  const measurements = measurementSeries();
  const lastM = measurements[measurements.length - 1];
  const load = muscleLoad(from, isoDate(new Date()));
  const pctMap = Object.fromEntries(load.groups.map((g) => [g.group, g.pct]));
  const muscleLoads = muscleLoadDetail(from, isoDate(new Date()));
  const musclePct = Object.fromEntries(muscleLoads.map((m) => [m.muscle, m.pct]));

  // ---- прогресс по мышцам ----
  // Одна шкала цели: неделя — 1 взвешенная тренировка, месяц — 4.
  const isWeek = musclePeriod === 'week';
  const mPeriodDays = isWeek ? 7 : 30;
  const mFrom = isoDate(addDays(new Date(), -mPeriodDays + 1));
  const mTarget = muscleTarget(musclePeriod);
  const mShare = Object.fromEntries(
    muscleLoadDetail(mFrom, isoDate(new Date())).map((m) => [m.muscle, m.pct])
  );
  const mStats = muscleSessionStats(mFrom, isoDate(new Date()), { decayDays: isWeek ? 7 : 0 }).map((s) => {
    const share = mShare[s.muscle] || 0;
    return {
      ...s,
      share,
      ...muscleProgress(s.sessionsEff, musclePeriod),
    };
  });
  const mMap = Object.fromEntries(mStats.map((s) => [s.muscle, s.pct]));
  const sportPct = load.groups.filter((g) => g.group === 'sport' || g.group === 'cardio').reduce((a, g) => a + g.pct, 0);
  const sports = sportBreakdown(from, isoDate(new Date()));
  const endurance = enduranceStats(from, isoDate(new Date()));
  const steps = stepsSummary(7);
  const todayStepsCount = todaySteps();
  const syncStatus = stepsSyncStatus();

  const body = `
    <div class="pad" style="margin-top:6px">
      <div class="segmented">
        ${PERIODS.map((p) => `<button data-period="${p.id}" class="${period === p.id ? 'is-on' : ''}">${p.label}</button>`).join('')}
      </div>
    </div>

    <div class="pad activity-panels">
      <details class="card activity-panel" data-progress-panel="endurance" ${progressPanels.has('endurance') ? 'open' : ''}>
        <summary>
          <span class="activity-panel__label">Выносливость</span>
          <span class="activity-panel__value num">${endurance.minutes} мин</span>
          <span class="activity-panel__pct num">${Math.round(endurance.pct)}%</span>
        </summary>
        <div class="activity-panel__body">
        <div class="endu">
          <div class="endu__val">${endurance.minutes}<small> мин</small></div>
          <div class="endu__pct num">${Math.round(endurance.pct)}%</div>
        </div>
        <div class="endu__bar"><i style="width:${Math.min(100, endurance.pct)}%"></i></div>
        <div class="endu__sub">
          цель ${endurance.target} мин за ${periodLabel(period).toLowerCase()} · тренировки ${endurance.trainMinutes} мин + шаги ${endurance.walkMinutes} мин
        </div>
        ${
          endurance.byName.length
            ? `<div class="endu__list">${endurance.byName
                .slice(0, 5)
                .map(
                  (x) => `<div class="mrow"><span class="mrow__name">${escapeHtml(x.name)}</span><span class="mrow__val num">${x.actualMinutes} мин → ${x.minutes} мин</span></div>`
                )
                .join("")}</div>`
            : ""
        }
          <div class="hint-box" style="margin-top:10px">Цель — ${enduranceTarget()} мин в неделю. В списке: фактическое время → вклад в выносливость с коэффициентом активности. Шаги переводятся в минуты приблизительно.</div>
        </div>
      </details>

      <details class="card activity-panel" data-progress-panel="steps" ${progressPanels.has('steps') ? 'open' : ''}>
        <summary>
          <span class="activity-panel__label">Шаги</span>
          <span class="activity-panel__value num">${todayStepsCount.toLocaleString('ru-RU')}</span>
          <span class="activity-panel__pct num">${Math.round((todayStepsCount / stepGoal) * 100)}%</span>
        </summary>
        <div class="activity-panel__body">
        <div class="tiny" style="margin-bottom:8px">Цель — ${stepGoal.toLocaleString('ru-RU')} шагов в день</div>
        <div class="endu">
          <div class="endu__val">${todayStepsCount.toLocaleString('ru-RU')}<small> сегодня</small></div>
          <div class="endu__pct num">${Math.round((todayStepsCount / stepGoal) * 100)}%</div>
        </div>
        <div class="endu__bar"><i style="width:${Math.min(100, (todayStepsCount / stepGoal) * 100)}%;background:linear-gradient(90deg,#5b9dff,#34d399)"></i></div>
        <div class="steps-chart">
          ${steps.series
            .map((x) => {
              const h = Math.max(3, Math.round((x.steps / Math.max(stepGoal, steps.best || 1)) * 44));
              const d = new Date(x.date);
              return `<div class="steps-col" title="${x.date}: ${x.steps}">
                <i style="height:${h}px"></i>
                <span>${d.getDate()}</span>
              </div>`;
            })
            .join("")}
        </div>
        <div class="endu__sub">в среднем ${steps.avg.toLocaleString('ru-RU')} в день · ${steps.minutes} мин ходьбы за неделю</div>
        <div class="endu__sub" data-steps-sync-status style="margin-top:10px">${escapeHtml(syncStatus)}</div>
        </div>
      </details>
    </div>

    <div class="section-title"><h2>Прогресс по мышцам</h2></div>
    <div class="pad">
      <div class="segmented segmented--sm" style="margin-bottom:10px">
        ${MUSCLE_PERIODS.map((p) => `<button data-mperiod="${p.id}" class="${musclePeriod === p.id ? 'is-on' : ''}">${p.label}</button>`).join('')}
      </div>
      <div class="card card--pad bodymap-card">
        <div class="anatomy-wrap">
          ${anatomy360Html(mMap, 'goal')}
        </div>
        <div class="anatomy-caption">
          <span class="anatomy-caption__dot"></span>
          <span>${mStats.filter((s) => s.sessions > 0).length} из ${mStats.length} мышц · ${isWeek ? 'неделя' : 'месяц'}</span>
        </div>
        <div class="bodymap-legend">
          ${mStats
            .slice()
            .sort((a, b) => b.pct - a.pct || b.sessionsEff - a.sessionsEff)
            .map((s) => {
              const shown = s.pct >= 100 ? '100' : s.pct < 10 ? s.pct.toFixed(1) : String(Math.round(s.pct));
              const width = s.pct;
              const color = heatColor(s.pct);
              const info = `${fmt(s.sessionsEff, 2)}/${mTarget}`;
              return `<button class="bm-row bm-row--tap" data-muscle="${s.muscle}">
                <span class="bm-dot" style="background:${color}"></span>
                <span class="bm-name">${MUSCLE_LABEL[s.muscle]}</span>
                <span class="bm-count num">${info}</span>
                <span class="bm-pct num">${shown}%</span>
                <span class="bm-track"><span class="bm-fill" style="width:${width}%;background:${color}"></span></span>
              </button>`;
            })
            .join("")}
        </div>
        <div class="hint-box" style="margin-top:10px">Цель ${isWeek ? 'недели' : 'месяца'} — ${mTarget} ${plural(mTarget, 'взвешенная тренировка', 'взвешенные тренировки', 'взвешенных тренировок')} мышцы = 100%. ${isWeek ? 'Одна тренировка даёт до 1. Её вклад уменьшается на 1/7 в день и исчезает через 7 дней.' : 'Вклад зависит от выполненных подходов и интенсивности.'} Это оценка нагрузки; историю тренировок уменьшение не меняет.</div>
        <div class="f360__hint" style="margin-top:6px">Нажмите на мышцу — подробности</div>
      </div>
      ${load.workouts === 0 ? '<div class="hint-box" style="margin-top:10px">Нет данных за период — проведите тренировку или добавьте спорт.</div>' : ""}
    </div>


    ${comparison ? comparisonHtml(comparison) : ''}
    <div class="section-title"><h2>Объём по неделям</h2><span class="muted">кг</span></div>
    <div class="pad">
      <div class="card card--pad">
        ${barChart(wser.map((x) => ({ label: x.label, value: Math.round(x.volume) })), { fmt: (v) => (v >= 1000 ? (v / 1000).toFixed(1) + 'т' : v) })}
      </div>
    </div>

    <div class="section-title"><h2>Тренировок в неделю</h2></div>
    <div class="pad">
      <div class="card card--pad">
        ${barChart(cser.map((x) => ({ label: x.label, value: x.value })), { fmt: (v) => v, accent: '#5b9dff' })}
      </div>
    </div>

    ${
      sports.length
        ? `<div class="section-title"><h2>Спорт за период</h2><span class="muted">${fmtMinutes(load.sportSeconds)}</span></div>
        <div class="pad"><div class="card card--pad">
          ${sports
            .map(
              (sp) => `<div class="gbar">
                <span class="gbar__dot" style="background:${GROUPS.sport.color}"></span>
                <span class="gbar__label" style="width:auto;flex:1">${escapeHtml(sp.name)}</span>
                <span class="gbar__val num" style="width:auto">${fmtMinutes(sp.minutes * 60)}</span>
                <span class="badge" style="margin-left:8px">${sp.sessions}</span>
              </div>`
            )
            .join("")}
          <button class="btn btn--soft btn--sm btn--block" style="margin-top:10px" data-action="open-sport">${icon("plus", 15)} Добавить спорт</button>
        </div></div>`
        : `<div class="pad" style="margin-top:10px">
            <button class="btn btn--outline btn--block" data-action="open-sport">${icon("plus", 17)} Добавить спорт</button>
          </div>`
    }

    ${
      top.length
        ? `<div class="section-title"><h2>Топ упражнений</h2><span class="muted">${periodLabel(period)}</span></div>
        <div class="pad"><div class="card list">
          ${top
            .map((t) => {
              const g = GROUPS[t.group] || GROUPS.chest;
              return `<button class="list__row" data-action="open-exercise" data-id="${t.exerciseId}">
                <span class="list__icon" style="background:${g.color}1a;color:${g.color}">${icon('dumbbell', 17)}</span>
                <span class="grow"><span class="list__label ellipsis" style="display:block">${escapeHtml(t.name)}</span><span class="list__sub">${t.sessions} ${plural(t.sessions, 'тренировка', 'тренировки', 'тренировок')} · ${t.sets} подх. · макс ${fmt(t.best)} кг</span></span>
                ${icon('chevronRight', 18, 'list__chev')}
              </button>`;
            })
            .join('')}
        </div></div>`
        : ''
    }

    ${
      recs.length
        ? `<div class="section-title"><h2>Силовые рекорды</h2><span class="muted">расчёт 1ПМ</span></div>
        <div class="pad"><div class="card list">
          ${recs
            .map(
              (r, i) => `<button class="list__row" data-action="open-exercise" data-id="${r.exerciseId}">
              <span class="list__icon ${i === 0 ? 'list__icon--accent' : ''}">${icon('trophy', 17)}</span>
              <span class="grow"><span class="list__label ellipsis" style="display:block">${escapeHtml(r.name)}</span><span class="list__sub">${fmt(r.weight)} кг × ${r.reps} · ${fmtDate(r.date)}</span></span>
              <span class="badge badge--accent">${Math.round(r.e1rm)} кг</span>
            </button>`
            )
            .join('')}
        </div></div>`
        : ''
    }

    <div class="section-title"><h2>Замеры тела</h2><button class="link" data-action="open-measure">Добавить</button></div>
    <div class="pad">
      ${
        lastM
          ? `<div class="card card--pad">
              <div class="row" style="align-items:flex-start">
                <div class="grow">
                  <div class="tiny">ПОСЛЕДНИЙ ЗАМЕР · ${fmtDate(lastM.date)}</div>
                  <div class="row" style="gap:16px;margin-top:8px;flex-wrap:wrap">
                    ${num(lastM.weight) ? `<div><div class="num" style="font-size:22px;font-weight:750">${fmt(lastM.weight, 1)}<span class="muted"> кг</span></div><div class="tiny">вес</div></div>` : ''}
                    ${num(lastM.waist) ? `<div><div class="num" style="font-size:22px;font-weight:750">${fmt(lastM.waist, 1)}<span class="muted"> см</span></div><div class="tiny">талия</div></div>` : ''}
                    ${num(lastM.chest) ? `<div><div class="num" style="font-size:22px;font-weight:750">${fmt(lastM.chest, 1)}<span class="muted"> см</span></div><div class="tiny">грудь</div></div>` : ''}
                  </div>
                </div>
                <button class="btn btn--icon btn--soft" data-action="open-measure">${icon('plus', 18)}</button>
              </div>
              ${
                weightSeries().length > 1
                  ? `<div style="margin-top:12px">${lineChart(weightSeries().slice(-14), { unit: 'кг' })}</div>`
                  : ''
              }
              <button class="btn btn--ghost btn--sm btn--block" style="margin-top:6px" data-action="measure-history">Вся история замеров</button>
            </div>`
          : `<div class="card card--pad" style="text-align:center;padding:22px">
              <div class="empty__icon" style="margin:0 auto 8px">${icon('ruler', 24)}</div>
              <div class="h3">Ведите замеры</div>
              <div class="muted" style="margin-top:4px">Вес, грудь, талия, бёдра — прогресс в цифрах, а не только в зеркале.</div>
              <button class="btn btn--primary btn--sm" style="margin-top:12px" data-action="open-measure">${icon('plus', 15)} Добавить замер</button>
            </div>`
      }
    </div>

    <div class="section-title"><h2>Фото прогресса</h2><button class="link" data-action="open-photo">Добавить</button></div>
    <div class="pad">
      ${photoGallery()}
    </div>

    <div class="pad" style="margin-top:14px">
      <div class="card card--pad">
        <div class="tiny">ВСЕГО С НАЧАЛА</div>
        <div class="row" style="gap:18px;margin-top:8px;flex-wrap:wrap">
          <div><div class="num" style="font-size:20px;font-weight:750">${total.workouts}</div><div class="tiny">тренировок</div></div>
          <div><div class="num" style="font-size:20px;font-weight:750">${fmtVolume(total.volume)}</div><div class="tiny">объём</div></div>
          <div><div class="num" style="font-size:20px;font-weight:750">${fmt(total.hours, 1)}</div><div class="tiny">часов</div></div>
          <div><div class="num" style="font-size:20px;font-weight:750">${total.sets}</div><div class="tiny">подходов</div></div>
        </div>
        ${total.firstDate ? `<div class="tiny" style="margin-top:10px">Первая тренировка: ${fmtDate(total.firstDate)}</div>` : ''}
      </div>
    </div>`;

  return {
    html:
      topbar({
        title: 'Прогресс',
        sub: 'Аналитика без подписки',
        actions: `<button class="btn btn--icon btn--soft" data-action="open-measure" aria-label="Добавить замер">${icon('ruler', 19)}</button>
                  <button class="btn btn--icon btn--soft" data-action="open-photo" aria-label="Добавить фото">${icon('camera', 19)}</button>`,
      }) + `<div class="view">${body}</div>`,
    mount() {
      mountAnatomy360();
      autoSyncSteps();
      for (const panel of document.querySelectorAll('[data-progress-panel]')) {
        panel.addEventListener('toggle', () => {
          if (panel.open) progressPanels.add(panel.dataset.progressPanel);
          else progressPanels.delete(panel.dataset.progressPanel);
        });
      }
      for (const b of document.querySelectorAll('[data-mperiod]')) {
        b.addEventListener('click', () => {
          musclePeriod = b.dataset.mperiod;
          refresh();
        });
      }
      for (const b of document.querySelectorAll('[data-muscle]')) {
        b.addEventListener('click', () => openMuscleSheet(b.dataset.muscle));
      }
      for (const b of document.querySelectorAll('[data-period]')) {
        b.addEventListener('click', () => {
          period = b.dataset.period;
          haptic();
          refresh();
        });
      }
    },
  };
}


/* ---------- свод по одной мышце ---------- */
export function openMuscleSheet(muscle) {
  const isWeek = musclePeriod === "week";
  const days = isWeek ? 7 : 30;
  const target = muscleTarget(musclePeriod);
  const to = isoDate(new Date());
  const from = isoDate(addDays(new Date(), -days + 1));
  const prevTo = isoDate(addDays(new Date(), -days));
  const prevFrom = isoDate(addDays(new Date(), -days * 2 + 1));

  const cur = muscleSessionStats(from, to, { decayDays: isWeek ? 7 : 0 }).find((x) => x.muscle === muscle);
  const prev = muscleSessionStats(prevFrom, prevTo, { decayDays: isWeek ? 7 : 0 }).find((x) => x.muscle === muscle);
  const eff = cur.sessionsEff || 0;
  const { pct, rawPct } = muscleProgress(eff, musclePeriod);
  const goalDone = pct >= 10 ? String(Math.round(pct)) : pct.toFixed(1);
  const avgIntensity = cur.sets > 0 ? cur.score / cur.sets : 0;

  const delta = cur.sessions - prev.sessions;
  const color = heatColor(pct);
  const status = eff >= target
      ? "Цель выполнена"
      : eff > 0
        ? "Цель не добрана"
        : "Не тренировалась";
  const subtitle = `${eff.toFixed(1)} из ${target} тренировок (с учётом интенсивности)`;

  const topRows = cur.top.length
    ? cur.top
        .map(
          (t) => `<div class="mrow">
            <span class="mrow__name">${escapeHtml(exerciseName(t.id))}</span>
            <span class="mrow__val num">${t.sets} ${plural(t.sets, "подход", "подхода", "подходов")}</span>
          </div>`
        )
        .join("")
    : '<div class="hint-box">За период нет упражнений на эту мышцу</div>';

  const sh = sheet({
    title: MUSCLE_LABEL[muscle],
    sub: isWeek ? "Прогресс за неделю" : "Прогресс за месяц",
    body: `
      <div class="mprog">
        <div class="mprog__ring" style="--p:${pct}%;--c:${color}">
          <b>${goalDone}%</b><span>${isWeek ? "за неделю" : "за месяц"}</span>
        </div>
        <div class="mprog__info">
          <div class="mprog__status" style="color:${color}">${status}</div>
          <div class="mprog__sub">${subtitle}</div>
          <div class="mprog__delta ${delta > 0 ? "is-up" : delta < 0 ? "is-down" : ""}">
            ${delta > 0 ? "+" : ""}${delta} к прошлому периоду
          </div>
        </div>
      </div>

      <div class="metrics" style="margin-top:14px">
        <div class="metric"><div class="metric__v">${eff.toFixed(1)}</div><div class="metric__l">Тренировок (взвеш.)</div></div>
        <div class="metric"><div class="metric__v">${cur.sets}</div><div class="metric__l">Подходов</div></div>
        <div class="metric"><div class="metric__v">${fmtVolume(cur.volume)}</div><div class="metric__l">Объём</div></div>
      </div>

      <div class="section-title" style="margin-top:16px"><h2>${isWeek ? 'Норма недели' : 'Норма месяца'}</h2></div>
      <div class="hint-box">${eff.toFixed(1)} из ${target} тренировок · ${goalDone}% · средняя интенсивность подхода ${avgIntensity.toFixed(2)}${rawPct > 100 ? ` · без ограничения шкалы: ${Math.round(rawPct)}%` : ''}</div>

      <div class="section-title" style="margin-top:16px"><h2>Последний раз</h2></div>
      <div class="hint-box">${cur.lastDate ? fmtDateFull(new Date(cur.lastDate), true) : "Пока не было"}</div>

      <div class="section-title" style="margin-top:16px"><h2>Упражнения</h2></div>
      <div class="card">${topRows}</div>
    `,
  });
  return sh;
}

function periodLabel(p) {
  return { week: '7 дней', month: '30 дней', quarter: '90 дней', all: 'всё время' }[p] || '';
}

function comparisonHtml(data) {
  const { current, previous } = data;
  const delta = current.workouts - previous.workouts;
  return `<div class="pad" style="margin-top:14px"><details class="card activity-panel">
    <summary><span class="activity-panel__label">Сравнение периодов</span><span class="activity-panel__value num">${delta > 0 ? '+' : ''}${delta} трен.</span></summary>
    <div class="activity-panel__body"><div class="tiny">Прошлый период: ${fmtDate(data.prevFrom)} — ${fmtDate(data.prevTo)}</div>
      <div class="mrow"><span>Тренировок</span><span>${previous.workouts} → ${current.workouts}</span></div>
      <div class="mrow"><span>Дней с тренировками</span><span>${previous.days} → ${current.days}</span></div>
      <div class="tiny" style="margin-top:12px">Лучший рабочий подход каждого упражнения: прошлый → текущий период. Повторы сравнивайте с учётом веса.</div>
      ${data.exercises.map(e => `<div class="mrow"><span class="mrow__name">${escapeHtml(e.name)}</span><span class="num">${fmt(e.before.weight)}×${e.before.reps} → ${fmt(e.now.weight)}×${e.now.reps}</span></div>`).join('') || '<div class="muted" style="margin-top:8px">Пока нет одинаковых упражнений в обоих периодах.</div>'}
    </div></details></div>`;
}

/* ---------- графики ---------- */
export function barChart(data, { fmt: fmtFn = (v) => v, accent = 'var(--accent)', height = 104 } = {}) {
  if (!data.length) return '<div class="muted">Нет данных</div>';
  const max = Math.max(1, ...data.map((d) => d.value));
  return `<div class="bars" style="height:${height}px">
    ${data
      .map(
        (d) => `<div class="bars__col">
          <div class="bars__val num">${d.value ? fmtFn(d.value) : ''}</div>
          <div class="bars__track">
            <div class="bars__bar" style="height:${Math.max(2, (d.value / max) * 100)}%;background:${d.value ? accent : 'var(--surface-3)'}"></div>
          </div>
          <div class="bars__label">${d.label}</div>
        </div>`
      )
      .join('')}
  </div>`;
}

export function lineChart(points, { unit = '', color = 'var(--accent)', height = 110 } = {}) {
  if (points.length < 2) return '<div class="muted">Мало данных для графика</div>';
  const W = 300;
  const H = height;
  const padX = 6;
  const padY = 14;
  const vals = points.map((p) => p.value);
  let min = Math.min(...vals);
  let max = Math.max(...vals);
  if (max - min < 1) {
    min -= 1;
    max += 1;
  }
  const span = max - min;
  const x = (i) => padX + (i / (points.length - 1)) * (W - padX * 2);
  const y = (v) => H - padY - ((v - min) / span) * (H - padY * 2);
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const area = `${path} L${x(points.length - 1).toFixed(1)},${H - 2} L${padX},${H - 2} Z`;
  const last = points[points.length - 1];
  const first = points[0];
  const diff = last.value - first.value;
  return `<div class="linechart">
    <div class="row" style="margin-bottom:4px">
      <span class="num" style="font-weight:720;font-size:17px">${fmt(last.value, 1)} ${unit}</span>
      <span class="spacer"></span>
      <span class="badge ${diff > 0 ? 'badge--accent' : diff < 0 ? 'badge--warn' : ''}">${diff > 0 ? '+' : ''}${fmt(diff, 1)} ${unit}</span>
    </div>
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" class="linechart__svg" style="width:100%;height:${H}px">
      <defs><linearGradient id="lg-${unit}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${color}" stop-opacity=".28"/>
        <stop offset="1" stop-color="${color}" stop-opacity="0"/>
      </linearGradient></defs>
      <path d="${area}" fill="url(#lg-${unit})"/>
      <path d="${path}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>
      ${points
        .map(
          (p, i) =>
            i === points.length - 1 || i === 0
              ? `<circle cx="${x(i)}" cy="${y(p.value)}" r="3.2" fill="${color}"/>`
              : ''
        )
        .join('')}
    </svg>
    <div class="row" style="margin-top:2px">
      <span class="tiny">${fmtDateShort(first.date)}</span>
      <span class="spacer"></span>
      <span class="tiny">${fmtDateShort(last.date)}</span>
    </div>
  </div>`;
}

function groupBars(gv) {
  const max = Math.max(1, ...Object.values(gv).map((x) => x.sets));
  const entries = GROUP_ORDER.map((g) => ({ g, ...gv[g] })).filter((x) => x.sets > 0);
  if (!entries.length) return '<div class="muted">Пока нет данных за период</div>';
  return entries
    .sort((a, b) => b.sets - a.sets)
    .map(
      (x) => `<div class="gbar">
        <span class="gbar__dot" style="background:${GROUPS[x.g].color}"></span>
        <span class="gbar__label">${GROUPS[x.g].label}</span>
        <span class="gbar__track"><span class="gbar__fill" style="width:${(x.sets / max) * 100}%;background:${GROUPS[x.g].color}"></span></span>
        <span class="gbar__val num">${x.sets}</span>
      </div>`
    )
    .join('');
}

function photoGallery() {
  const photos = (state.photos || []).slice().sort((a, b) => (a.date < b.date ? 1 : -1));
  if (!photos.length) {
    return `<div class="card card--pad" style="text-align:center;padding:22px">
      <div class="empty__icon" style="margin:0 auto 8px">${icon('camera', 24)}</div>
      <div class="h3">Фото прогресса</div>
      <div class="muted" style="margin-top:4px">Сравнивайте себя по месяцам. Фото хранятся только на этом устройстве.</div>
      <button class="btn btn--primary btn--sm" style="margin-top:12px" data-action="open-photo">${icon('camera', 15)} Добавить фото</button>
    </div>`;
  }
  return `<div class="photo-grid">
    ${photos
      .slice(0, 6)
      .map(
        (p, i) => `<button class="photo-card" data-action="view-photo" data-id="${p.id}">
          <img src="${photoSource(p)}" alt="Фото прогресса ${fmtDate(p.date)}" loading="lazy">
          <span class="photo-card__date">${fmtDate(p.date)}</span>
          <span class="photo-card__tag">${PHOTO_TYPES[p.type] || 'Фото'}</span>
        </button>`
      )
      .join('')}
  </div>
  ${photos.length > 6 ? `<button class="btn btn--ghost btn--sm btn--block" style="margin-top:8px" data-action="all-photos">Все фото (${photos.length})</button>` : ''}`;
}
