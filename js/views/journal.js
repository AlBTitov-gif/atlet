/* ============================================================
   Журнал: календарь, история тренировок, детали
   ============================================================ */
import { state, save } from '../store.js';
import { calendarActivities, activityNames, activityPicture, activityLegend } from './calendar-activity.js';
import { musclePicture, muscleThumb } from './exercise-muscles.js';
import { sportMuscleLoads } from '../muscles.js';
import { icon } from '../icons.js';
import {
  escapeHtml, uid, plural, fmtVolume, fmtMinutes, fmtDate, fmtDateFull, fmtDuration, fmtDateShort,
  isoDate, parseDate, addDays, startOfWeek, monthLabel, weekdayShort, num, relDay, e1rm, haptic,
} from '../utils.js';
import {
  finishedWorkouts, workoutVolume, workoutSets, workoutReps, workoutDuration, workoutGroups,
  exerciseById, isSportExercise, strengthMuscleLoads,
} from '../analytics.js';
import { GROUPS } from '../exercises.js';
import { topbar, emptyState, refresh, sheet, toast, confirmDialog, promptDialog, closeSheets } from '../ui.js';
import { repeatWorkout, startSession } from '../session.js';

let monthCursor = new Date();
let expandedCal = true;

export default function renderJournal() {
  const all = finishedWorkouts();
  const days = calendarActivities(all, isoDate(monthCursor).slice(0, 7));
  const byMonth = new Map();
  for (const w of all) {
    const ym = (w.date || isoDate(w.startedAt)).slice(0, 7);
    if (!byMonth.has(ym)) byMonth.set(ym, []);
    byMonth.get(ym).push(w);
  }

  const body = `
    <div class="pad" style="margin-top:4px">
      ${calendar(all, days)}
    </div>
    <div class="section-title"><h2>История</h2><span class="muted">${all.length} ${plural(all.length, 'тренировка', 'тренировки', 'тренировок')}</span></div>
    <div class="pad">
      ${
        all.length
          ? [...byMonth.entries()]
              .map(
                ([ym, ws]) => `<div class="month-block">
            <div class="month-title">${monthLabel(ym)} <span class="muted">· ${ws.length}</span></div>
            <div class="card list">
              ${ws.map(journalRow).join('')}
            </div>
          </div>`
              )
              .join('')
          : emptyState({
              iconName: 'calendar',
              title: 'Журнал пуст',
              text: 'Завершённые тренировки появятся здесь: объём, время, группы мышц и лучшие подходы.',
              action: `<button class="btn btn--primary btn--sm" data-action="start-blank">${icon('play', 15)} Начать тренировку</button>
                <button class="btn btn--soft btn--sm" data-action="import-history" style="margin-top:2px">${icon('upload', 15)} Импортировать историю</button>`,
            })
      }
    </div>`;

  return {
    html:
      topbar({
        title: 'Журнал',
        sub: `${all.length} ${plural(all.length, 'запись', 'записи', 'записей')}`,
        actions: `<button class="btn btn--icon btn--soft" data-action="start-blank" aria-label="Новая тренировка">${icon('plus', 20)}</button>`,
      }) + `<div class="view">${body}</div>`,
    mount() {
      for (const b of document.querySelectorAll('[data-cal-nav]')) {
        b.addEventListener('click', () => {
          const dir = Number(b.dataset.calNav);
          monthCursor = new Date(monthCursor.getFullYear(), monthCursor.getMonth() + dir, 1);
          haptic();
          refresh();
        });
      }
      document.querySelector('[data-cal-toggle]')?.addEventListener('click', () => {
        expandedCal = !expandedCal;
        refresh();
      });
      for (const b of document.querySelectorAll('[data-cal-jump]')) {
        b.addEventListener('click', () => {
          const [y, m] = b.dataset.calJump.split('-').map(Number);
          monthCursor = new Date(y, m - 1, 1);
          haptic();
          refresh();
        });
      }
      for (const b of document.querySelectorAll('[data-cal-day]:not([disabled]):not([data-action])')) {
        b.addEventListener('click', () => openDaySheet(b.dataset.calDay, days.get(b.dataset.calDay)));
      }
    },
  };
}

const calendarLabels = { gym: 'Зал', sport: 'Спорт', mixed: 'Зал и спорт' };

function calendar(all, trainedDays) {
  const first = new Date(monthCursor.getFullYear(), monthCursor.getMonth(), 1);
  const last = new Date(monthCursor.getFullYear(), monthCursor.getMonth() + 1, 0);
  const startOffset = (first.getDay() + 6) % 7;
  const days = [];
  for (let i = 0; i < startOffset; i++) days.push(null);
  for (let d = 1; d <= last.getDate(); d++) days.push(new Date(monthCursor.getFullYear(), monthCursor.getMonth(), d));

  const todayIso = isoDate(new Date());
  const weeks = Math.ceil(days.length / 7);
  const limitWeeks = expandedCal ? weeks : 5;
  const shownDays = days.slice(0, limitWeeks * 7);

  const monthKeys = [...new Set(all.map((w) => (w.date || isoDate(w.startedAt)).slice(0, 7)))].sort().reverse();
  const monthCount = new Map();
  for (const w of all) {
    const k = (w.date || isoDate(w.startedAt)).slice(0, 7);
    monthCount.set(k, (monthCount.get(k) || 0) + 1);
  }
  const curKey = isoDate(monthCursor).slice(0, 7);
  const isCurrentMonth = curKey === isoDate(new Date()).slice(0, 7);

  return `<div class="card cal">
    <div class="cal__head">
      <button class="cal__nav" data-cal-nav="-1" aria-label="Предыдущий месяц">${icon('chevronLeft', 18)}</button>
      <div class="cal__month">${monthLabel(curKey)}</div>
      <button class="cal__nav" data-cal-nav="1" aria-label="Следующий месяц">${icon('chevronRight', 18)}</button>
    </div>
    ${
      monthKeys.length > 1
        ? `<div class="cal__months">
            ${isCurrentMonth ? '' : `<button class="cal__jump" data-cal-jump="${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}">Сегодня</button>`}
            ${monthKeys.map((k) => `<button class="cal__month-chip ${k === curKey ? 'is-on' : ''}" data-cal-jump="${k}">
              ${monthShort(k)} <span class="cal__month-n">${monthCount.get(k)}</span>
            </button>`).join('')}
          </div>`
        : ''
    }
    <div class="cal__weekdays">${['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'].map((d) => `<span>${d}</span>`).join('')}</div>
    <div class="cal__grid">
      ${shownDays
        .map((d) => {
          if (!d) return '<span class="cal__cell cal__cell--empty"></span>';
          const iso = isoDate(d);
          const tr = trainedDays.get(iso);
          const isToday = iso === todayIso;
          const future = iso > todayIso;
          const kind = tr?.sport ? (tr.gym ? 'mixed' : 'sport') : 'gym';
          const label = tr ? [calendarLabels[kind], activityNames(tr)].filter(Boolean).join(', ') : '';
          const target = tr?.workouts.length === 1
            ? `data-action="open-workout" data-id="${escapeHtml(tr.workouts[0].id)}"` : '';
          return `<button class="cal__cell ${isToday ? 'is-today' : ''} ${tr ? 'has-workout' : ''} ${future ? 'is-future' : ''}"
            data-cal-day="${iso}" ${tr ? `data-activity="${kind}"` : 'disabled'} ${target}
            aria-label="${fmtDate(d)}${label ? ', ' + escapeHtml(label) : ''}" ${label ? `title="${escapeHtml(label)}"` : ''}>
            <span class="cal-date">${d.getDate()}</span>
            ${tr ? activityPicture(tr) : ''}
          </button>`;
        })
        .join('')}
    </div>
    ${
      weeks > 5
        ? `<button class="cal__more" data-cal-toggle>${expandedCal ? 'Свернуть' : 'Показать все дни'} ${icon(expandedCal ? 'chevronUp' : 'chevronDown', 15)}</button>`
        : ''
    }
    ${activityLegend(trainedDays.values())}
    <div class="cal__foot">
      Тренировок за месяц — ${monthCount.get(curKey) || 0} · Дней с занятиями — ${trainedDays.size}
    </div>
  </div>`;
}

function monthShort(ym) {
  const [y, m] = ym.split('-').map(Number);
  const names = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  return names[m - 1] + ' ' + String(y).slice(2);
}

function journalRow(w) {
  const groups = workoutGroups(w);
  const main = groups[0];
  const g = GROUPS[main?.group] || GROUPS.chest;
  return `<button class="list__row" data-action="open-workout" data-id="${w.id}">
    <span class="list__icon" style="background:${g.color}1a;color:${g.color}">${icon('dumbbell', 17)}</span>
    <span class="grow" style="min-width:0">
      <span class="list__label ellipsis" style="display:block">${escapeHtml(w.name)}</span>
      <span class="list__sub ellipsis" style="display:block">${weekdayShort(w.date)}, ${fmtDate(w.date)} · ${workoutSets(w)} подх. · ${fmtVolume(workoutVolume(w))}</span>
    </span>
    ${icon('chevronRight', 18, 'list__chev')}
  </button>`;
}

function openDaySheet(iso, day) {
  const count = day.workouts.length;
  sheet({
    title: fmtDate(parseDate(iso)),
    sub: `${count} ${plural(count, 'тренировка', 'тренировки', 'тренировок')}`,
    body: `${activityLegend([day])}<div class="card list">${day.workouts.map(journalRow).join('')}</div>`,
  });
}

/* ============================================================
   Детали тренировки
   ============================================================ */
function workoutMuscleBars(w, sports, strength) {
  const sections = sports.map(({ symbol, name }) => ({ name, rows: sportMuscleLoads(symbol) }));
  if (strength.length) sections.unshift({ name: 'Силовые упражнения', rows: strength });
  if (!sections.length) return '';
  const showNames = sections.length > 1 || (!strength.length && sections[0].name !== w.name);
  return `<div class="section-title" style="padding-left:0"><h2>Группы мышц</h2></div>
    <div class="card card--pad wo-load">
      ${sections.map(({ name, rows }) => `
        ${showNames ? `<div class="wo-load__name">${escapeHtml(name)}</div>` : ''}
        ${rows.map(({ key, label, percent }) => `
          <div class="gbar">
            <button type="button" class="wo-load__photo" title="${label}" aria-label="${label}">${musclePicture([key])}</button>
            <span class="gbar__track" aria-hidden="true"><span class="gbar__fill" style="--load:${percent}"></span></span>
            <span class="gbar__val num">${percent}%</span>
          </div>`).join('')}`).join('')}
      <div class="wo-load__note">${strength.length
        ? 'Оценка по выполненным подходам. В силовых упражнениях 100% — три эффективных подхода на мышцу или больше.'
        : 'Примерная нагрузка для каждой группы по шкале от 0 до 100%.'}</div>
    </div>`;
}

export function renderWorkoutDetail(params) {
  const w = (state.workouts || []).find((x) => x.id === params.id);
  if (!w) {
    return {
      html: topbar({ title: 'Тренировка', back: 'go-back' }) + `<div class="view">${emptyState({ title: 'Не найдено', text: 'Тренировка удалена.' })}</div>`,
      mount() {},
    };
  }
  const strength = strengthMuscleLoads(w);
  const cardio = workoutGroups(w).find(g => g.group === 'cardio' && g.sets > 0);
  const vol = workoutVolume(w);
  const sets = workoutSets(w);
  const dur = workoutDuration(w);
  const [activity] = calendarActivities([w]).values();
  const sports = activity ? [...activity.symbols.values()].filter(item => isSportExercise(item.symbol)) : [];
  const label = activity && activityNames(activity);
  const pictureAttrs = label && label !== w.name
    ? `role="img" aria-label="${escapeHtml(label)}"` : 'aria-hidden="true"';

  const body = `
    <div class="pad wo-detail">
      <div class="card card--pad">
        <div class="row wo-heading">
          ${activity ? `<span class="wo-picture" ${pictureAttrs}>${activityPicture(activity)}</span>` : ''}
          <div class="grow">
            <div class="h2">${escapeHtml(w.name)}</div>
            <div class="wo-meta">
              <span class="tiny">${fmtDateFull(w.date)}</span>
              ${w.programId ? `<span class="badge badge--accent">${icon('layers', 12)} программа</span>` : ''}
            </div>
          </div>
        </div>
        <div class="metrics" style="margin-top:14px">
          <div class="metric"><div class="metric__v">${fmtVolume(vol)}</div><div class="metric__l">Объём</div></div>
          <div class="metric"><div class="metric__v">${fmtMinutes(dur)}</div><div class="metric__l">Время</div></div>
          <div class="metric"><div class="metric__v">${sets}</div><div class="metric__l">Подходов</div></div>
        </div>
        <div class="metrics" style="margin-top:8px;grid-template-columns:repeat(2,1fr)">
          <div class="metric"><div class="metric__v">${w.items.length}</div><div class="metric__l">Упражнений</div></div>
          <div class="metric"><div class="metric__v">${workoutReps(w)}</div><div class="metric__l">Повторений</div></div>
        </div>
      </div>

      ${workoutMuscleBars(w, sports, strength)}
      ${cardio ? `<div class="section-title" style="padding-left:0"><h2>${strength.length || sports.length ? 'Подходы' : 'Группы мышц'}</h2></div>
        <div class="card card--pad">
          <div class="gbar">
            <span class="gbar__dot" style="background:${GROUPS.cardio.color}"></span>
            <span class="gbar__label">${GROUPS.cardio.label}</span>
            <span class="gbar__track"><span class="gbar__fill" style="width:100%;background:${GROUPS.cardio.color}"></span></span>
            <span class="gbar__val num">${cardio.sets}</span>
          </div>
        </div>` : ''}

      <div class="section-title" style="padding-left:0"><h2>Упражнения</h2></div>
      ${w.items
        .map((it) => {
          const ex = exerciseById(it.exerciseId);
          const g = GROUPS[ex?.group] || GROUPS.chest;
          const best = it.sets.reduce((b, s) => (e1rm(num(s.weight), num(s.reps)) > e1rm(num(b.weight), num(b.reps)) ? s : b), it.sets[0] || {});
          return `<div class="card wo-ex">
          <div class="row">
            ${muscleThumb(ex, true)}
            <div class="grow" style="min-width:0">
              <div class="h3 ellipsis">${escapeHtml(ex?.name || it.exerciseId)}</div>
              <div class="muted">${g.label} · ${it.sets.length} ${plural(it.sets.length, 'подход', 'подхода', 'подходов')}</div>
            </div>
          </div>
          <div class="wo-sets">
            ${it.sets
              .map(
                (s, i) => `<span class="wo-set ${s === best ? 'is-best' : ''}">
                <span class="wo-set__i">${i + 1}</span>
                <span class="num">${formatSet(s, ex)}</span>
              </span>`
              )
              .join('')}
          </div>
        </div>`;
        })
        .join('')}

      ${w.notes ? `<div class="card card--pad" style="margin-top:12px"><div class="tiny">ЗАМЕТКА</div><p style="margin-top:6px;font-size:14.5px;color:var(--text-2)">${escapeHtml(w.notes)}</p></div>` : ''}

      <div class="btn-row" style="margin-top:18px">
        <button class="btn btn--primary" data-action="repeat-workout" data-id="${w.id}">${icon('repeat', 17)} Повторить</button>
        <button class="btn btn--soft" data-action="share-workout" data-id="${w.id}">${icon('share', 17)} Поделиться</button>
      </div>
      <button class="btn btn--ghost btn--block" style="margin-top:8px" data-action="delete-workout" data-id="${w.id}">${icon('trash', 16)} Удалить запись</button>
    </div>`;

  return {
    html:
      topbar({
        title: 'Тренировка',
        back: 'go-back',
        actions: `<button class="btn btn--icon btn--soft" data-action="workout-menu" data-id="${w.id}" aria-label="Меню">${icon('dots', 20)}</button>`,
      }) + `<div class="view">${body}</div>`,
    mount() {
      for (const photo of document.querySelectorAll('.wo-load__photo')) {
        photo.addEventListener('click', () => toast(photo.title, 'info', 1600));
      }
    },
  };
}
import { formatSet } from '../activity.js';
