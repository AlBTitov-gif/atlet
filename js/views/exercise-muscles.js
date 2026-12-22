import { exerciseMuscles, MUSCLE_LABEL } from '../muscles.js';
import { anatomyImage, muscleLayers, muscleMaskStyle } from '../anatomy-regions.js';
import { escapeHtml } from '../utils.js';

// Для каждой мышцы выбираем сторону, где она хорошо видна.
const rearMuscles = new Set(['back', 'triceps', 'glutes', 'hamstrings', 'calves']);
const projections = new Map();
for (const angle of [0, 180]) {
  const view = angle ? 'back' : 'front';
  // В standalone одна общая ссылка на встроенную картинку для всего списка.
  const file = (angle ? '180' : '000') + '-body.webp';
  if (typeof document !== 'undefined' && document.documentElement?.style) {
    document.documentElement.style.setProperty('--muscle-' + view, `url("${new URL(anatomyImage(file), document.baseURI).href}")`);
  }
  for (const layer of muscleLayers(angle)) {
    if (rearMuscles.has(layer.muscle) !== Boolean(angle)) continue;
    // Шорты закрывают ягодицы, штатная маска прозрачна. Контур задан в CSS.
    let style = layer.muscle === 'glutes' ? '' : muscleMaskStyle(angle, layer);
    if (layer.contour) {
      const points = layer.contour.map(([x, y]) => `${x / 4.8}% ${y / 8}%`);
      style += `clip-path:polygon(${points.join(',')});`;
    }
    projections.set(layer.muscle, { view, style });
  }
}

export function muscleGroups(ex) {
  const entries = Object.entries(exerciseMuscles(ex)).filter(([key, weight]) => projections.has(key) && weight > 0);
  entries.sort((a, b) => b[1] - a[1]);
  const main = [], extra = [];
  for (const [key, weight] of entries) (weight === entries[0][1] ? main : extra).push(key);
  return { main, extra };
}

function muscleNames(keys) {
  return keys.map(key => MUSCLE_LABEL[key]).join(', ');
}

function figures(main, extra = []) {
  return ['front', 'back'].map(view => {
    const layers = [...main, ...extra].map(key => {
      const layer = projections.get(key);
      if (layer.view !== view) return '';
      return `<span class="muscle-zone ${main.includes(key) ? 'is-main' : 'is-extra'}" data-muscle-zone="${key}" style="${layer.style}"></span>`;
    }).join('');
    return layers ? `<span class="muscle-figure muscle-figure--${view}">${layers}</span>` : '';
  }).join('');
}

// Порядок крупных планов в muscle-closeups.webp, четыре столбца и три ряда.
const musclePhotos = [
  'biceps', 'triceps', 'forearms', 'shoulders',
  'chest', 'back', 'core', 'glutes',
  'quads', 'hamstrings', 'calves', 'equipment',
];

export function musclePicture(keys) {
  const photos = keys.map(key => {
    const index = musclePhotos.indexOf(key);
    if (index < 0) return '';
    const x = (index % 4) * 100 / 3;
    const y = Math.floor(index / 4) * 50;
    const attr = key === 'equipment' ? 'data-equipment' : `data-muscle-zone="${key}"`;
    return `<span class="muscle-photo" ${attr} style="background-position:${x}% ${y}%"></span>`;
  });
  return `<span class="muscle-photos" data-count="${keys.length}">${photos.join('')}</span>`;
}

export function muscleThumb(ex, interactive = false) {
  const { main } = muscleGroups(ex);
  if (!main.length) return '';
  const label = 'Основная нагрузка — ' + muscleNames(main);
  const image = `<span class="muscle-thumb" role="img" aria-label="${label}">${musclePicture(main)}</span>`;
  if (!interactive) return image;
  return `<button type="button" class="muscle-open" data-action="exercise-muscles" data-id="${escapeHtml(ex.id)}"
    aria-label="Показать мышцы · ${escapeHtml(ex.name)} · ${label}">${image}</button>`;
}

export function musclePanel(ex) {
  const { main, extra } = muscleGroups(ex);
  if (!main.length) return '';
  return `<div class="muscle-panel">
    <div class="muscle-figures" aria-hidden="true">${figures(main, extra)}</div>
    <div class="muscle-legend">
      <div class="is-main"><span>Основная нагрузка</span>${muscleNames(main)}</div>
      ${extra.length ? `<div class="is-extra"><span>Также работают</span>${muscleNames(extra)}</div>` : ''}
      ${ex.custom || ex.id === 'sport-other' ? '<small>Примерная схема по выбранной группе</small>' : ''}
    </div>
  </div>`;
}
