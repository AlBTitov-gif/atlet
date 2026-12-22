import { allExercises } from '../analytics.js';
import { isSport } from '../sports.js';
import { MUSCLE_LABEL } from '../muscles.js';
import { escapeHtml, isoDate } from '../utils.js';
import { muscleGroups, musclePicture, muscleThumb } from './exercise-muscles.js';

// Порядок кадров на общей фотографии 5 × 5, слева направо.
const calendarPhotos = [
  'sport-football', 'sport-volleyball', 'sport-basketball', 'sport-tennis', 'sport-table-tennis',
  'sport-badminton', 'sport-hockey', 'sport-swimming', 'sport-running', 'sport-cycling',
  'sport-equestrian', 'sport-cross-country-skiing', 'sport-skiing', 'sport-martial', 'sport-gym-dance',
  'sport-hiking', 'sport-yoga', 'sport-other', 'treadmill', 'walking-treadmill',
  'bike', 'rower', 'elliptical', 'jump-rope', 'sprint',
];

export function calendarActivities(workouts, month = '') {
  return groupActivities(workouts, w => {
    const date = w.date || isoDate(w.startedAt);
    return date.startsWith(month) ? date : null;
  });
}

function groupActivities(workouts, keyFor, planned = false) {
  const catalog = new Map(allExercises().map(ex => [ex.id, ex]));
  const groups = new Map();
  for (const w of workouts) {
    if (!planned && !w.finishedAt) continue;
    const key = keyFor(w);
    if (key == null) continue;
    const day = groups.get(key) || { workouts: [], muscles: new Set(), symbols: new Map(), sport: false, gym: false };
    day.workouts.push(w);
    const items = w.items || [];
    // Старые импорты без признака done сохраняем. Явно пропущенные подходы не учитываем.
    for (const item of items) {
      const sets = item.sets || [];
      if (!planned && sets.some(set => 'done' in set) && !sets.some(set => set.done)) continue;
      const ex = catalog.get(item.exerciseId);
      const sport = isSport(ex || { id: item.exerciseId });
      if (sport) day.sport = true;
      else day.gym = true;
      if (!ex) continue;
      const symbol = calendarPhotos.includes(ex.id) ? ex.id : sport ? 'sport-other' : '';
      if (symbol) day.symbols.set(ex.id, { symbol, name: ex.name });
      else for (const key of muscleGroups(ex).main) day.muscles.add(key);
    }
    groups.set(key, day);
  }
  return groups;
}

const groupNames = new Set([...Object.values(MUSCLE_LABEL), 'Руки', 'Ноги', 'Спорт', 'Кардио'].map(s => s.toLowerCase()));

export function workoutTitle(w, activity) {
  const name = w.name?.trim() || 'Тренировка';
  if (w.customName) return name;
  const parts = name.toLowerCase().split(/\s*[+·,]\s*/);
  const generic = /^(свободная тренировка|тренировка|импорт|импортированная тренировка)$/i.test(name);
  const programName = w.programId && (w.customName === false || name.includes(' · '));
  if (!programName && !generic && !parts.every(part => groupNames.has(part))) return name;

  // До завершения показываем план, в истории — те же основные мышцы, что на миниатюре.
  activity ??= groupActivities([w], item => item, !w.finishedAt).get(w);
  if (!activity) return name;
  const muscles = [...activity.muscles].map(key => MUSCLE_LABEL[key].toLowerCase());
  // Сохраняем порядок групп из названия программы, добавляя новые по порядку упражнений.
  const labels = new Set([...parts.filter(part => muscles.includes(part)), ...muscles]);
  for (const { symbol, name } of activity.symbols.values()) {
    if (isSport({ id: symbol })) labels.add(name.toLowerCase());
  }
  if (!labels.size) return name;
  const title = [...labels].join(' + ');
  return title[0].toUpperCase() + title.slice(1);
}

export function workoutPicture(title, activity) {
  if (!activity) return '';
  const label = activityNames(activity);
  const attrs = label && label !== title
    ? `role="img" aria-label="${escapeHtml(label)}"` : 'aria-hidden="true"';
  return `<span class="wo-picture" ${attrs}>${activityPicture(activity)}</span>`;
}

export function workoutRows(workouts, renderRow) {
  // В один день может быть несколько разных тренировок.
  const activities = groupActivities(workouts, w => w);
  return workouts.map(w => {
    const activity = activities.get(w);
    const title = workoutTitle(w, activity);
    return renderRow(w, workoutPicture(title, activity), title);
  }).join('');
}

export function activityNames(day) {
  return [...day.symbols.values()].map(item => item.name)
    .concat([...day.muscles].map(key => MUSCLE_LABEL[key])).join(', ');
}

function symbolImage(item) {
  const index = calendarPhotos.indexOf(item.symbol);
  const x = (index % 5) * 25;
  const y = Math.floor(index / 5) * 25;
  return `<span class="cal-symbol" data-photo="${item.symbol}" style="background-position:${x}% ${y}%"></span>`;
}

// В списках выбирают вид спорта, а в разборе нагрузки смотрят мышцы.
export function activityThumb(ex, interactive = false) {
  if (!isSport(ex)) return muscleThumb(ex, interactive);
  const symbol = calendarPhotos.includes(ex.id) ? ex.id : 'sport-other';
  const image = `<span class="muscle-thumb" aria-hidden="true">${symbolImage({ symbol })}</span>`;
  if (!interactive) return image;
  return `<button type="button" class="muscle-open" data-action="exercise-muscles" data-id="${escapeHtml(ex.id)}"
    aria-label="Показать мышцы · ${escapeHtml(ex.name)}">${image}</button>`;
}

export function activityPicture(day) {
  const symbols = [...day.symbols.values()];
  const muscles = [...day.muscles];
  const muscle = muscles.length ? musclePicture(muscles.slice(0, 4)) : '';
  const count = muscle ? 1 : 2;
  const images = symbols.slice(0, count).map(symbolImage).join('') + muscle;
  const more = Math.max(0, symbols.length - count) + Math.max(0, muscles.length - 4);
  return `<span class="cal-art" aria-hidden="true">${images || musclePicture(['equipment'])}</span>${more > 0 ? `<small class="cal-more" aria-hidden="true">+${more}</small>` : ''}`;
}

export function activityLegend(days) {
  const entries = new Map();
  for (const day of days) {
    for (const [id, item] of day.symbols) entries.set(id, [symbolImage(item), item.name]);
    for (const key of day.muscles) entries.set(key, [musclePicture([key]), MUSCLE_LABEL[key]]);
  }
  if (!entries.size) return '';
  return `<div class="cal-key">${[...entries.values()].map(([image, label]) =>
    `<span class="cal-key__item"><span aria-hidden="true">${image}</span>${escapeHtml(label)}</span>`
  ).join('')}</div>`;
}
