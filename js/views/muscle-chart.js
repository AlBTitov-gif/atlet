import { fmt, plural } from '../utils.js';
import { MUSCLE_LABEL } from '../muscles.js';
import { musclePicture } from './exercise-muscles.js';

const chartMetrics = { goal: 'Цель, %', sets: 'Подходы', volume: 'Объём, кг' };
let selectedGroup = '';
let selectedMetric = 'goal';

// За неделю каждый столбец соответствует одному дню. Для остальных
// периодов нагрузка накапливается без убывания, цель едина для всей оси.
export function musclePoints(series, target, weekly) {
  return series.map((bin, i) => {
    let effective = 0;
    for (let j = 0; j <= i; j++) {
      effective += series[j].load * (weekly ? 1 - (i - j) / 7 : 1);
    }
    const goal = Math.round(effective * 10000) / 10000 / target * 100;
    return { ...bin, goal };
  });
}

function pointDate(iso) {
  return iso.slice(2).split('-').reverse().join('.');
}

function pointLabel(bin, metric) {
  const end = pointDate(bin.to);
  const date = metric === 'goal' || bin.from === bin.to ? end : pointDate(bin.from) + ' – ' + end;
  const amount = metric === 'goal' ? fmt(bin.goal, bin.goal < 1 ? 2 : 1) + '%'
    : metric === 'sets' ? fmt(bin.sets) + ' ' + plural(bin.sets, 'подход', 'подхода', 'подходов')
      : fmt(bin.volume, 2) + ' кг';
  return { date, amount };
}

function chartPlot(row, target, weekly, metric) {
  if (!row.sessions) return '<p class="hint-box">За выбранный период нет нагрузки на эту группу мышц.</p>';
  const points = musclePoints(row.series, target, weekly);
  const max = Math.max(...points.map(p => p[metric]));
  if (!max) return '<p class="hint-box">За этот период нет объёма с отягощением. Посмотрите подходы или выполнение цели.</p>';
  const scale = metric === 'goal' && max >= 50 ? 100 : Math.pow(10, Math.floor(Math.log10(max)));
  const ceiling = Math.ceil(max / scale) * scale;
  const last = points.length - 1;
  const active = metric === 'goal' ? last : points.findLastIndex(p => p[metric] > 0);
  const label = pointLabel(points[active], metric);
  const axis = value => value >= 10000 ? fmt(value / 1000, 1) + ' тыс.' : fmt(value, 2);
  const ticks = [ceiling, ceiling / 2, 0];
  const note = metric === 'goal'
    ? 'Доля цели на конец каждого интервала. Можно превысить 100%.' + (weekly ? ' Вклад тренировки уменьшается на 1/7 в день.' : '')
    : metric === 'sets' ? 'Выполненные подходы за каждый интервал.'
      : 'Вес × повторения за каждый интервал. Учитывается весь объём упражнений с участием группы.';
  return `<div class="trend-reading" aria-live="polite">
      <strong>${label.amount}</strong><span>${label.date}</span>
    </div>
    <div class="trend-graph">
      <div class="trend-scale" aria-hidden="true">${ticks.map(n => `<span>${axis(n)}</span>`).join('')}</div>
      <div class="trend-bars">
        ${points.map((point, i) => {
          const info = pointLabel(point, metric);
          return `<button data-point="${i}" aria-pressed="${i === active}" aria-label="${info.date} · ${info.amount}">
            <span style="height:${point[metric] / ceiling * 100}%"></span>
          </button>`;
        }).join('')}
      </div>
      <div class="trend-dates">${[...new Set([0, Math.floor(last / 2), last])].map(i =>
        `<span>${pointDate(points[i].to)}</span>`).join('')}</div>
    </div>
    <p class="tiny">${note} Нажмите на столбец, чтобы увидеть значение.</p>`;
}

export function muscleChart(rows, target, weekly) {
  const row = rows.find(r => r.muscle === selectedGroup) || rows.reduce((a, b) => b.sessionsEff > a.sessionsEff ? b : a);
  const photo = `<span class="progress-photo" data-trend-photo aria-hidden="true">${musclePicture([row.muscle])}</span>`;
  return `<div class="row h3">${rows.length === 1 ? photo : ''}Динамика нагрузки</div>
    ${rows.length > 1 ? `<div class="row">${photo}<select class="select grow" aria-label="Группа мышц" data-trend-group>${rows.map(r =>
      `<option value="${r.muscle}" ${r === row ? 'selected' : ''}>${MUSCLE_LABEL[r.muscle]}</option>`).join('')}</select></div>` : ''}
    <div class="segmented">${Object.entries(chartMetrics).map(([id, title]) =>
      `<button data-trend-metric="${id}" class="${id === selectedMetric ? 'is-on' : ''}" aria-pressed="${id === selectedMetric}">${title}</button>`).join('')}
    </div>
    <div data-trend-plot>${chartPlot(row, target, weekly, selectedMetric)}</div>`;
}

export function mountMuscleChart(root, rows, target, weekly) {
  if (!root) return;
  const select = root.querySelector('[data-trend-group]');
  const plot = root.querySelector('[data-trend-plot]');
  const current = () => rows.find(r => r.muscle === select?.value) || rows[0];
  let metric = selectedMetric;
  select?.addEventListener('change', () => {
    selectedGroup = select.value;
    root.querySelector('[data-trend-photo]').innerHTML = musclePicture([selectedGroup]);
    plot.innerHTML = chartPlot(current(), target, weekly, metric);
  });
  const buttons = root.querySelectorAll('[data-trend-metric]');
  for (const button of buttons) button.addEventListener('click', () => {
    metric = button.dataset.trendMetric;
    if (select) selectedMetric = metric;
    for (const b of buttons) {
      b.setAttribute('aria-pressed', String(b === button));
      b.classList.toggle('is-on', b === button);
    }
    plot.innerHTML = chartPlot(current(), target, weekly, metric);
  });
  plot.addEventListener('click', event => {
    const button = event.target.closest('[data-point]');
    if (!button) return;
    const points = musclePoints(current().series, target, weekly);
    const label = pointLabel(points[Number(button.dataset.point)], metric);
    for (const b of plot.querySelectorAll('[data-point]')) b.setAttribute('aria-pressed', String(b === button));
    plot.querySelector('.trend-reading strong').textContent = label.amount;
    plot.querySelector('.trend-reading span').textContent = label.date;
  });
}
