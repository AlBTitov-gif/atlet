/* ============================================================
   Прогресс: графики, группы мышц, рекорды, замеры и фото
   ============================================================ */
import { state, save } from '../store.js';
import { musclePicture, muscleThumb } from './exercise-muscles.js';
import { activityThumb } from './calendar-activity.js';
import { icon } from '../icons.js';
import {
  escapeHtml, num, fmt, fmtVolume, fmtMinutes, fmtDate, fmtDateShort, fmtWeight, isoDate, addDays,
  plural, e1rm, haptic, fmtDateFull,
  parseDate, validInstallDate,
} from '../utils.js';
import {
  weekSummary, weeklySeries, weeklyCount, groupVolume, topExercises, topRecords, totalStats,
  currentStreak, finishedWorkouts, exerciseById, exerciseName, exerciseGroup, weightSeries, measurementSeries,
  workoutVolume, workoutSets, workoutDuration,
} from '../analytics.js';
import { GROUPS, GROUP_ORDER, MUSCLE_GROUPS } from '../exercises.js';
import { bodyMapSvg } from '../body-map.js';
import { anatomySvg, LABEL_META } from '../anatomy.js';
import { anatomy360Html, mountAnatomy360, heatColor, muscleHeat } from '../anatomy360.js';
import { drawOriginal } from '../character/original-canvas.js';
import { muscleLoad, muscleLoadDetail, muscleSessionStats, muscleTarget, muscleProgress, sportBreakdown, enduranceStats } from '../analytics.js';
import { MUSCLE_LABEL } from '../muscles.js';
import { topbar, emptyState, refresh, sheet, confirmDialog, toast, promptDialog } from '../ui.js';
import { openMeasureSheet, openPhotoSheet, PHOTO_TYPES } from './measure.js';
import { stepsInRange, stepsFor } from '../steps.js';
import { stepsSyncStatus, autoSyncSteps } from '../stepsync.js';
import { stepsTarget, enduranceTarget, comparePeriods } from '../analytics.js';
import { photoSource } from '../photos.js';
import { PROGRESS_PERIODS, progressRange, periodBins } from '../periods.js';
import { openOriginalEditor,savedOriginal } from './original-figure.js';
import { muscleChart, mountMuscleChart } from './muscle-chart.js';
import { renderHealth } from './health.js';

let period = 'month';
const progressPanels = new Set();
let stepsDaysLimit = 30;

export default function renderProgress() {
  const { from, to, days: periodDays } = progressRange(period);
  const stepGoal = stepsTarget();
  const comparison = period === 'all' ? null : comparePeriods(from);
  const ws = finishedWorkouts().filter(w => { const date = w.date || isoDate(w.startedAt); return date >= from && date <= to; });
  const total = { workouts: ws.length, volume: ws.reduce((n, w) => n + workoutVolume(w), 0), sets: ws.reduce((n, w) => n + workoutSets(w), 0), hours: ws.reduce((n, w) => n + workoutDuration(w), 0) / 3600, firstDate: ws.map(w => w.date || isoDate(w.startedAt)).sort()[0] };
  const top = topExercises(6, periodDays, from, to);
  const recs = topRecords(8, from, to);
  const bins = periodBins(from, to);
  const wser = bins.map(bin => { const workouts = ws.filter(w => { const d = w.date || isoDate(w.startedAt); return d >= bin.from && d <= bin.to; }); return { ...bin, volume: workouts.reduce((n, w) => n + workoutVolume(w), 0), count: workouts.length }; });
  const cser = wser.map(bin => ({ ...bin, value: bin.count }));
  const measurements = measurementSeries().filter(m => m.date >= from && m.date <= to);
  const weights = weightSeries().filter(m => m.date >= from && m.date <= to);
  const lastM = measurements[measurements.length - 1];
  const isWeek = period === 'week';
  const mTarget = muscleTarget(period, periodDays);
  const mStats = muscleSessionStats(from, to, { decayDays: isWeek ? 7 : 0, bins: periodBins(from, to, 10), periodBest: period === 'all' }).map((s) => {
    return {
      ...s,
      ...muscleProgress(s.sessionsEff, period, periodDays),
    };
  });
  const original=savedOriginal();
  const mMap = Object.fromEntries(mStats.map((s) => [s.muscle, s.pct]));
  const sports = sportBreakdown(from, to);
  const endurance = enduranceStats(from, to);
  const steps = stepsInRange(from, to, stepGoal);
  const stepPct = steps.pct;
  const stepBins = bins.map(bin => ({ ...bin, steps: stepsInRange(bin.from, bin.to).total }));
  const bestStepsBin = Math.max(stepGoal, ...stepBins.map(b => b.steps));
  const syncStatus = stepsSyncStatus();
  const health = renderHealth({from, to, steps, endurance, total, progressPanels});

  const body = `
    <div class="pad" style="margin-top:6px">
      <div class="segmented">
        ${PROGRESS_PERIODS.map((p) => `<button data-period="${p.id}" class="${period === p.id ? 'is-on' : ''}">${p.label}</button>`).join('')}
      </div>
      ${period === 'all'
        ? `<button class="row tiny" data-first-install style="margin-top:4px;min-height:36px;text-align:left" aria-label="Уточнить дату первой установки">
            <span>С первой установки · ${installDay(from)} — ${installDay(to)}</span>${icon('edit', 14)}
          </button>`
        : `<div class="tiny" style="margin-top:8px">${fmtDate(from)} — ${fmtDate(to)} · общий период аналитики</div>`}
    </div>

    <div class="pad activity-panels">
      ${health.html}
      <details class="card activity-panel" data-progress-panel="endurance" ${progressPanels.has('endurance') ? 'open' : ''}>
        <summary>
          <span class="activity-panel__label">Спорт и кардио</span>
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
          тренировки ${endurance.trainMinutes} из ${endurance.target} зачётных мин за ${periodLabel(period).toLowerCase()}
          ${endurance.rawPct > 100 ? ` · сверх цели ${Math.max(0, endurance.minutes - endurance.target)} мин` : ''}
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
          <div class="hint-box" style="margin-top:10px">Цель тренировок — ${enduranceTarget()} мин в неделю. В списке: фактическое время → зачётные минуты с коэффициентом активности. Шаги учитываются отдельно по дневной цели.</div>
        </div>
      </details>

      <details class="card activity-panel" data-progress-panel="steps" ${progressPanels.has('steps') ? 'open' : ''}>
        <summary>
          <span class="activity-panel__label">Шаги</span>
          <span class="activity-panel__value num">${steps.total.toLocaleString('ru-RU')}</span>
          <span class="activity-panel__pct num">${Math.round(stepPct)}%</span>
        </summary>
        <div class="activity-panel__body">
        <div class="tiny" style="margin-bottom:8px">Цель — ${stepGoal.toLocaleString('ru-RU')} шагов в день · ${(stepGoal * periodDays).toLocaleString('ru-RU')} за период</div>
        <div class="endu">
          <div class="endu__val">${steps.total.toLocaleString('ru-RU')}<small> за период</small></div>
          <div class="endu__pct num">${Math.round(stepPct)}%</div>
        </div>
        <div class="endu__bar"><i style="width:${Math.min(100, stepPct)}%;background:linear-gradient(90deg,#5b9dff,#34d399)"></i></div>
        <div class="steps-chart">
          ${stepBins
            .map((x) => {
              const h = Math.max(3, Math.round((x.steps / bestStepsBin) * 44));
              
              return `<div class="steps-col" title="${x.from} — ${x.to}: ${x.steps}">
                <i style="height:${h}px"></i>
                <span>${x.label}</span>
              </div>`;
            })
            .join("")}
        </div>
        <div class="endu__sub">в среднем ${steps.avg.toLocaleString('ru-RU')} в день · цель выполнена в ${steps.goalDays} из ${periodDays} дней</div>
        <div class="steps-days-title">Шаги по дням</div>
        <div class="steps-days" data-steps-days role="list" aria-label="Шаги по дням">
          ${Array.from({ length: Math.min(periodDays, stepsDaysLimit) }, (_, i) => {
            const date = isoDate(addDays(parseDate(to), -i));
            const received = Object.prototype.hasOwnProperty.call(state.steps || {}, date);
            return `<div class="steps-day" role="listitem" data-steps-date="${date}">
              <time datetime="${date}">${fmtDateFull(date)}</time>
              <span class="num ${received ? '' : 'muted'}">${received ? stepsFor(date).toLocaleString('ru-RU') + ' шагов' : 'Нет данных'}</span>
            </div>`;
          }).join('')}
        </div>
        ${periodDays > stepsDaysLimit ? `<button class="btn btn--soft btn--sm btn--block" data-steps-more style="margin-top:8px">Показать ещё ${Math.min(30, periodDays - stepsDaysLimit)} дней</button>` : ''}
        <div class="hint-box" style="margin-top:10px">Процент — среднее выполнения цели по дням, без ограничения сверху. Например, при цели 8 000 шагов: 12 000 = 150%. Дни без шагов учитываются как 0%.</div>
        <div class="endu__sub" data-steps-sync-status style="margin-top:10px">${escapeHtml(syncStatus)}</div>
        </div>
      </details>
    </div>

    <div class="section-title"><h2>Прогресс по мышцам</h2><button class="link" data-edit-original>Внешность</button></div>
    <div class="pad">
      <div class="card card--pad bodymap-card">
        <div class="anatomy-wrap">
          ${anatomy360Html(mMap, 'goal', original)}
        </div>
        <div class="anatomy-caption">
          <span class="anatomy-caption__dot"></span>
          <span>${mStats.filter((s) => s.sessions > 0).length} из ${mStats.length} мышц · ${periodLabel(period)}</span>
        </div>
        <div class="bodymap-legend">
          ${mStats
            .slice()
            .sort((a, b) => b.pct - a.pct || b.sessionsEff - a.sessionsEff)
            .map((s) => {
              const shown = musclePercent(s.pct);
              const width = s.pct;
              const color = heatColor(s.pct);
              const info = `${fmt(s.sessionsEff, 2)}/${fmt(mTarget, 2)}`;
              return `<button class="bm-row bm-row--tap" data-muscle="${s.muscle}">
                <span class="progress-photo" role="img" aria-label="${MUSCLE_LABEL[s.muscle]}" title="${MUSCLE_LABEL[s.muscle]}">${musclePicture([s.muscle])}</span>
                <span class="bm-track" aria-hidden="true"><span class="bm-fill" style="width:${width}%;background:${color}"></span></span>
                <span class="bm-values">
                  <span class="bm-pct num">${shown}%</span>
                  <span class="bm-count num">${info}</span>
                </span>
              </button>`;
            })
            .join("")}
        </div>
        <div class="hint-box" style="margin-top:10px">Цель периода — ${fmt(mTarget, 2)} ${plural(mTarget, 'взвешенная тренировка', 'взвешенные тренировки', 'взвешенных тренировок')} мышцы = 100%. ${isWeek ? 'Одна тренировка даёт до 1. Её вклад уменьшается на 1/7 в день и исчезает через 7 дней.' : 'Вклад зависит от выполненных подходов и интенсивности.'} Это оценка нагрузки; историю тренировок уменьшение не меняет.</div>
        <div class="f360__hint" style="margin-top:6px">Нажмите на группу мышц, чтобы посмотреть диаграмму и упражнения</div>
      </div>
      <div class="card card--pad muscle-trend">${muscleChart(mStats, mTarget, isWeek)}</div>
      ${ws.length === 0 ? '<div class="hint-box" style="margin-top:10px">Нет данных за период — проведите тренировку или добавьте спорт.</div>' : ""}
    </div>


    ${comparison ? comparisonHtml(comparison) : ''}
    <div class="section-title"><h2>Объём за период</h2><span class="muted">кг</span></div>
    <div class="pad">
      <div class="card card--pad">
        ${barChart(wser.map((x) => ({ ...x, value: Math.round(x.volume) })), { fmt: (v) => (v >= 1000 ? (v / 1000).toFixed(1) + 'т' : v) })}
      </div>
    </div>

    <div class="section-title"><h2>Тренировки за период</h2></div>
    <div class="pad">
      <div class="card card--pad">
        ${barChart(cser, { fmt: (v) => v, accent: '#5b9dff' })}
      </div>
    </div>

    ${
      sports.length
        ? `<div class="section-title"><h2>Спорт за период</h2><span class="muted">${fmtMinutes(sports.reduce((n, sp) => n + sp.minutes, 0) * 60)}</span></div>
        <div class="pad"><div class="card card--pad">
          ${sports
            .map(
              (sp) => `<div class="gbar">
                ${activityThumb(exerciseById(sp.id), true)}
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
              return `<button class="list__row" data-action="open-exercise" data-id="${t.exerciseId}">
                ${activityThumb(exerciseById(t.exerciseId))}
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
              (r) => `<button class="list__row" data-action="open-exercise" data-id="${r.exerciseId}">
              ${muscleThumb(exerciseById(r.exerciseId))}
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
                weights.length > 1
                  ? `<div style="margin-top:12px">${lineChart(weights.slice(-14), { unit: 'кг' })}</div>`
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
      ${photoGallery(from, to)}
    </div>

    <div class="pad" style="margin-top:14px">
      <div class="card card--pad">
        <div class="tiny">ИТОГО ЗА ВЫБРАННЫЙ ПЕРИОД</div>
        <div class="row" style="gap:18px;margin-top:8px;flex-wrap:wrap">
          <div><div class="num" style="font-size:20px;font-weight:750">${total.workouts}</div><div class="tiny">тренировок</div></div>
          <div><div class="num" style="font-size:20px;font-weight:750">${fmtVolume(total.volume)}</div><div class="tiny">объём</div></div>
          <div><div class="num" style="font-size:20px;font-weight:750">${fmt(total.hours, 1)}</div><div class="tiny">часов</div></div>
          <div><div class="num" style="font-size:20px;font-weight:750">${total.sets}</div><div class="tiny">подходов</div></div>
        </div>
        ${total.firstDate ? `<div class="tiny" style="margin-top:10px">Первая тренировка в периоде: ${fmtDate(total.firstDate)}</div>` : ''}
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
      health.mount();
      mountMuscleChart(document.querySelector('.muscle-trend'), mStats, mTarget, isWeek);
      document.querySelector('[data-edit-original]')?.addEventListener('click',()=>openOriginalEditor(original.model,mMap));
      mountAnatomy360(document,mMap,'goal',original,openMuscleSheet);
      autoSyncSteps();
      document.querySelector('[data-first-install]')?.addEventListener('click', () => editFirstInstall(from));
      for (const panel of document.querySelectorAll('[data-progress-panel]')) {
        panel.addEventListener('toggle', () => {
          if (panel.open) progressPanels.add(panel.dataset.progressPanel);
          else progressPanels.delete(panel.dataset.progressPanel);
        });
      }
      for (const b of document.querySelectorAll('[data-muscle]')) {
        b.addEventListener('click', () => openMuscleSheet(b.dataset.muscle));
      }
      for (const b of document.querySelectorAll('[data-period]')) {
        b.addEventListener('click', () => {
          period = b.dataset.period;
          stepsDaysLimit = 30;
          haptic();
          refresh();
        });
      }
      document.querySelector('[data-steps-more]')?.addEventListener('click', () => {
        const scroll = document.querySelector('[data-steps-days]')?.scrollTop || 0;
        stepsDaysLimit += 30;
        progressPanels.add('steps');
        refresh();
        const list = document.querySelector('[data-steps-days]');
        if (list) list.scrollTop = scroll;
      });
    },
  };
}


/* ---------- свод по одной мышце ---------- */
// The list and the detail ring use the same localised labels. A rounded
// near-target value should not read as 100% while the goal is still open.
function musclePercent(pct) {
  if(pct>=100) return '100';
  if(pct>=99.5) return fmt(Math.min(99.9,pct),1);
  return fmt(pct,pct<10?1:0);
}

// Display the same saved build twice. Only the chosen muscle's colour
// changes between adjacent periods. A change in load is not a tape reading.
function muscleComparison(muscle,periods,target,model) {
  const clothed=muscle==='glutes' && model!=='f';
  const date=d=>d.slice(2).split('-').reverse().join('.');
  const figures=periods.map(({from,to,pct,title,eff},index)=>{
    const percent=musclePercent(pct)+'%';
    const label=MUSCLE_LABEL[muscle]+', '+title.toLowerCase()+', '+percent;
    return `<figure style="--load-color:${heatColor(pct)}" data-load-pct="${pct}">
      <figcaption>${title}<span>${date(from)} – ${date(to)}</span></figcaption>
      ${clothed?'':`<canvas width="480" height="800" data-load-view="${index}" aria-label="${label}"></canvas>`}
      <strong>${percent}</strong><span>${fmt(eff,2)} из ${fmt(target,2)}</span>
    </figure>`;
  }).join('');
  const title=clothed?(periods.length>1?'Нагрузка по периодам':'Нагрузка за всё время'):
    (periods.length>1?'Сравнить на фигуре':'Нагрузка на фигуре');
  const help=clothed?'Ягодицы закрыты шортами. Цвет показан рядом с процентом.':
    (periods.length===1?'':'Размеры обеих фигур одинаковые. ')+'Цвет показывает выполнение цели для выбранной группы мышц.';
  return `<details class="mprog__compare">
    <summary>${title}</summary>
    <div class="mprog__figures">${figures}</div>
    <p>${help}</p>
    <button type="button" class="link" data-load-retry hidden>Повторить загрузку фигуры</button>
  </details>`;
}

function mountMuscleComparison(root,original,muscle,periods) {
  const details=root.querySelector('.mprog__compare');
  if(!details || (muscle==='glutes' && original.model!=='f')) return;
  const frame=({back:4,glutes:4,triceps:3,hamstrings:4,calves:4})[muscle] || 0;
  const retry=details.querySelector('[data-load-retry]');
  const views=[...details.querySelectorAll('[data-load-view]')];
  let pending=false,done=false;
  async function paint() {
    if(!details.open || done || pending) return;
    pending=true;
    retry.hidden=true;
    details.setAttribute('aria-busy','true');
    try {
      await Promise.all(views.map((canvas,i)=>{
        const palette=muscleHeat({[muscle]:periods[i].pct},'goal');
        return drawOriginal(canvas,original,frame,{[muscle]:palette[muscle]});
      }));
      done=true;
      details.classList.remove('is-unavailable');
    } catch {
      details.classList.add('is-unavailable');
      retry.hidden=false;
    } finally {
      pending=false;
      details.setAttribute('aria-busy','false');
    }
  }
  details.addEventListener('toggle',()=>{
    if(!details.open) return;
    // Keep the entire pair visible on short phone screens when possible.
    // The surrounding sheet owns the scroll position, not the main page.
    const scroller=details.closest('.sheet__body');
    if(scroller) {
      const area=scroller.getBoundingClientRect(),box=details.getBoundingClientRect();
      if(box.bottom>area.bottom && box.top>area.top) {
        scroller.scrollTop+=Math.min(box.top-area.top,box.bottom-area.bottom+8);
      }
    }
    paint();
  });
  retry.addEventListener('click',paint);
}

function installDay(day) {
  return day.split('-').reverse().join('.');
}

async function editFirstInstall(from) {
  const detected = state.firstInstallDate;
  const value = await promptDialog({
    title: 'Первая установка Атлета',
    label: `Самая ранняя отметка на устройствах — ${installDay(detected)}. Если вы установили приложение раньше, укажите дату. Чтобы вернуть автоматический расчёт, очистите поле.`,
    value: from, inputType: 'date',
  });
  if (value === null) return;
  if (value && (!validInstallDate(value) || value > detected)) {
    toast('Укажите дату не позднее ' + installDay(detected));
    return;
  }
  const previous = state.settings.earlierInstallDate;
  if (value && value < detected) state.settings.earlierInstallDate = value;
  else delete state.settings.earlierInstallDate;
  if (!save({ immediate: true })) {
    if (previous) state.settings.earlierInstallDate = previous;
    else delete state.settings.earlierInstallDate;
    toast('Дата не сохранилась');
    return;
  }
  stepsDaysLimit = 30;
  refresh();
}

export function openMuscleSheet(muscle) {
  const isWeek = period === 'week';
  const { from, to, days } = progressRange(period);
  const target = muscleTarget(period, days);
  const prevTo = isoDate(addDays(parseDate(from), -1));
  const prevFrom = isoDate(addDays(parseDate(from), -days));

  const cur = muscleSessionStats(from, to, { decayDays: isWeek ? 7 : 0, bins: periodBins(from, to, 10), periodBest: period === 'all' }).find((x) => x.muscle === muscle);
  const prev = period==='all' ? null :
    muscleSessionStats(prevFrom, prevTo, { decayDays: isWeek ? 7 : 0 }).find((x) => x.muscle === muscle);
  const eff = cur.sessionsEff || 0;
  const { pct, rawPct } = muscleProgress(eff, period, days);
  const goalDone = musclePercent(pct);
  const avgIntensity = cur.sets > 0 ? cur.score / cur.sets : 0;

  const original=savedOriginal();
  const periods=[{from,to,pct,eff,title:period==='all'?'Всё время':'Сейчас'}];
  if(period!=='all') periods.unshift({
    from:prevFrom,to:prevTo,title:'Ранее',eff:prev.sessionsEff,
    pct:muscleProgress(prev.sessionsEff,period,days).pct
  });
  const delta = prev ? cur.sessions - prev.sessions : 0;
  const color = heatColor(pct);
  const status = eff >= target
      ? "Цель выполнена"
      : eff > 0
        ? "Цель не добрана"
        : "Не тренировалась";
  const subtitle = `${fmt(eff, 2)} из ${fmt(target, 2)} тренировок (с учётом интенсивности)`;

  const topRows = cur.top.length
    ? cur.top
        .map(
          (t) => `<div class="mrow">
            ${muscleThumb(exerciseById(t.id), true)}
            <span class="mrow__name grow">${escapeHtml(exerciseName(t.id))}</span>
            <span class="mrow__val num">${t.sets} ${plural(t.sets, "подход", "подхода", "подходов")}</span>
          </div>`
        )
        .join("")
    : '<div class="hint-box">За период нет упражнений на эту мышцу</div>';

  const sh = sheet({
    title: MUSCLE_LABEL[muscle],
    sub: `Прогресс · ${periodLabel(period)}`,
    body: `
      <div class="mprog">
        <div class="mprog__ring" style="--p:${pct}%;--c:${color}">
          <b>${goalDone}%</b><span>${periodLabel(period)}</span>
        </div>
        <div class="mprog__info">
          <div class="mprog__status" style="--tone:${color}">${status}</div>
          <div class="mprog__sub">${subtitle}</div>
          <div class="mprog__delta ${delta > 0 ? "is-up" : delta < 0 ? "is-down" : ""}" ${period === 'all' ? 'hidden' : ''}>
            Всего тренировок <span class="nowrap">${prev?.sessions??0} → ${cur.sessions}</span>
          </div>
        </div>
      </div>

      <div class="metrics mprog__totals" style="margin-top:14px">
        <div class="metric"><div class="metric__v">${fmt(eff, 2)}</div><div class="metric__l metric__l--wrap">Взвешенных тренировок</div></div>
        <div class="metric"><div class="metric__v">${cur.sets}</div><div class="metric__l">Подходов</div></div>
        <div class="metric"><div class="metric__v">${fmtVolume(cur.volume)}</div><div class="metric__l">Объём</div></div>
      </div>

      <div class="muscle-trend">${muscleChart([cur], target, isWeek)}</div>
      ${muscleComparison(muscle,periods,target,original.model)}
      <div class="section-title" style="margin-top:16px"><h2>Цель выбранного периода</h2></div>
      <div class="hint-box">${fmt(eff, 2)} из ${fmt(target, 2)} тренировок · ${goalDone}% · средняя интенсивность подхода ${fmt(avgIntensity, 2)}${rawPct > 100 ? ` · без ограничения шкалы: ${Math.round(rawPct)}%` : ''}</div>

      <div class="section-title" style="margin-top:16px"><h2>Последний раз</h2></div>
      <div class="hint-box">${cur.lastDate ? fmtDateFull(new Date(cur.lastDate), true) : "Пока не было"}</div>

      <div class="section-title" style="margin-top:16px"><h2>Упражнения</h2></div>
      <div class="card mprog__exercises">${topRows}</div>
    `,
  });
  mountMuscleChart(sh.el.querySelector('.muscle-trend'), [cur], target, isWeek);
  mountMuscleComparison(sh.el,original,muscle,periods);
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
      ${data.exercises.map(e => `<div class="mrow">${muscleThumb(exerciseById(e.id), true)}
            <span class="mrow__name grow">${escapeHtml(e.name)}</span><span class="num">${fmt(e.before.weight)}×${e.before.reps} → ${fmt(e.now.weight)}×${e.now.reps}</span></div>`).join('') || '<div class="muted" style="margin-top:8px">Пока нет одинаковых упражнений в обоих периодах.</div>'}
    </div></details></div>`;
}

/* ---------- графики ---------- */
export function barChart(data, { fmt: fmtFn = (v) => v, accent = 'var(--accent)', height = 104 } = {}) {
  if (!data.length) return '<div class="muted">Нет данных</div>';
  const max = Math.max(1, ...data.map((d) => d.value));
  return `<div class="bars" style="height:${height}px">
    ${data
      .map(
        (d) => `<div class="bars__col" title="${d.from || d.label}${d.to ? ' — ' + d.to : ''}: ${d.value}">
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

function photoGallery(from, to) {
  const photos = (state.photos || []).filter(p => p.date >= from && p.date <= to).slice().sort((a, b) => (a.date < b.date ? 1 : -1));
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
  ${photos.length > 6 ? `<button class="btn btn--ghost btn--sm btn--block" style="margin-top:8px" data-action="all-photos" data-from="${from}" data-to="${to}">Фото за период (${photos.length})</button>` : ''}`;
}
