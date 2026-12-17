/* ============================================================
   Вращающаяся карта мышц: 8 кадров (шаг 45°) фотографической
   фигуры, плавный поворот перетаскиванием + послойная подсветка
   групп мышц по проценту нагрузки.
   ============================================================ */

import { muscleLayers, muscleClipPath, muscleMaskStyle, anatomyImage } from './anatomy-regions.js';
import { mountSavedFigure, positionFigureFloor } from './character/viewer.js';
import { drawOriginal } from './character/original-canvas.js';
import { MUSCLES, MUSCLE_LABEL } from './muscles.js';

const FRAME_COUNT = 8;
const DEG_PER_FRAME = 360 / FRAME_COUNT;

export const GROUP_LABEL = {
  chest: 'Грудь',
  back: 'Спина',
  shoulders: 'Плечи',
  arms: 'Руки',
  core: 'Пресс',
  glutes: 'Ягодицы',
  legs: 'Ноги',
};

/* подписи ракурсов по ближайшим 45° */
const VIEW_NAME = {
  0: 'Спереди',
  45: 'Спереди-слева',
  90: 'Слева',
  135: 'Сзади-слева',
  180: 'Сзади',
  225: 'Сзади-справа',
  270: 'Справа',
  315: 'Спереди-справа',
};

function nameForFrame(i) {
  const deg = i * DEG_PER_FRAME;
  const near = Math.round(deg / 45) * 45 % 360;
  return VIEW_NAME[near] || '';
}

/* палитра из манифеста: синий → голубой → жёлтый → оранжевый → красный */
const STOPS = [
  [0, [82, 123, 185]],
  [25, [99, 175, 203]],
  [50, [228, 200, 97]],
  [75, [241, 140, 56]],
  [100, [233, 30, 44]],
];

export function heatColor(pct) {
  const v = Math.max(0, Math.min(100, pct));
  for (let i = 1; i < STOPS.length; i++) {
    const [p1, c1] = STOPS[i];
    const [p0, c0] = STOPS[i - 1];
    if (v <= p1) {
      const t = (v - p0) / (p1 - p0 || 1);
      const c = c0.map((x, k) => Math.round(x + (c1[k] - x) * t));
      return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
    }
  }
  return 'rgb(233, 30, 44)';
}

export function muscleHeat(pct, mode) {
  const maxVal = Math.max(1, ...Object.values(pct));
  const heat = {};
  for (const zone of MUSCLES) {
    const value = pct[zone] || 0;
    const share = value / maxVal;
    if (mode === 'share' && share < .22) continue;
    const rel = mode === 'share' ? Math.pow(share, 1.3) * 100 : Math.min(100, value);
    const alpha = mode === 'share' ? Math.min(.92, .24 + rel / 100 * .62) : .86;
    heat[zone] = { value, color: heatColor(rel), opacity: alpha.toFixed(2) };
  }
  return heat;
}

function frameHtml(index, heat, prefix) {
  const angle = index * DEG_PER_FRAME;
  const n = String(angle).padStart(3, '0');
  const tints = muscleLayers(angle).map((layer) => {
    const zone = layer.muscle;
    if (!heat[zone]) return '';
    const { value: v, color, opacity } = heat[zone];
    return (
      `<div class="f360-tint" data-zone="${zone}" data-pct="${v.toFixed(1)}" ` +
      `style="background:${color};opacity:${opacity};` +
      `${layer.contour ? `clip-path:url(#${prefix}-${angle}-${zone});` : ''}` +
      `${muscleMaskStyle(angle, layer)}"></div>`
    );
  }).join('');
  return (
    `<div class="f360-frame ${index === 0 ? 'is-on' : ''}" data-frame="${index}">` +
    `<img class="f360-frame__body" src="${anatomyImage(n+'-body.webp')}" alt="" ` +
    `loading="eager" draggable="false">` +
    `<div class="f360-frame__tints">${tints}</div>` +
    `</div>`
  );
}

/**
 * @param {Record<string, number>} pct — проценты по группам мышц
 * @param {'goal'|'share'} mode — как считать цвет
 */
let figureId = 0;
export function anatomy360Html(pct = {}, mode = 'goal', character = null, original = null) {
  const custom=!!(character || original);
  const prefix = 'muscle-clip-' + (++figureId);
  const heat = character ? null : muscleHeat(pct, mode);
  const description = original && heat ? Object.entries(heat).map(([key,{value}])=>
    MUSCLE_LABEL[key]+' '+Number(value.toFixed(1)).toLocaleString('ru-RU')+'%'
  ).join(', ') : '';
  const clips = custom ? '' : Array.from({ length: FRAME_COUNT }, (_, i) => muscleLayers(i * 45).filter(layer => layer.contour).map(layer => `<clipPath id="${prefix}-${i * 45}-${layer.muscle}" clipPathUnits="objectBoundingBox"><path d="${muscleClipPath(layer)}" clip-rule="evenodd" fill-rule="evenodd"/></clipPath>`).join('')).join('');
  const definitions = custom ? '': `<svg width="0" height="0" aria-hidden="true" style="position:absolute;pointer-events:none"><defs>${clips}</defs></svg>`;
  const frames = custom ? `<canvas class="${character?'f360-athlete':'f360-original'}" width="480" height="800" role="img" aria-label="Ваш персонаж и нагрузка мышц"${description?` aria-description="${description}"`:''}></canvas>
      <span class="f360-status" role="status">Загружаем модель…</span>` :
    Array.from({ length: FRAME_COUNT }, (_, i) => frameHtml(i, heat, prefix)).join('');
  const dots = Array.from({ length: 8 }, (_, k) =>
    `<button class="f360__dot ${k === 0 ? 'is-on' : ''}" data-goto="${k}" aria-pressed="${k===0}" aria-label="${VIEW_NAME[k * 45]}"></button>`
  ).join('');
  return `<div class="f360 ${character?'f360--model':''}" data-angle="0">${definitions}
    <div class="f360__stage" data-stage${original?' tabindex="0" role="group" aria-label="Ракурс мужской фигуры"':''}>
      ${frames}
      <span class="f360__badge" data-badge>Спереди</span>
    </div>
    ${(character || original)?'<button class="f360-toggle" data-heat aria-pressed="true">Показать без подсветки</button>':''}
    <div class="f360__legend"><span>меньше</span><i class="f360__grad"></i><span>больше</span></div>
    <div class="f360__nav">
      <button class="f360__arrow" data-dir="-1" aria-label="Повернуть влево">‹</button>
      <div class="f360__dots">${dots}</div>
      <button class="f360__arrow" data-dir="1" aria-label="Повернуть вправо">›</button>
    </div>
    <div class="f360__hint">${!character && original?'Тяните фигуру для поворота на 45°':'Тяните фигуру — поворот плавный'}</div>
  </div>`;
}


/** Навешивает плавное вращение: перетаскивание, кнопки, точки */
export function mountAnatomy360(root = document,pct={},mode='goal',original=null) {
  const fig = root.querySelector('.f360');
  if (!fig) return;
  const frames = [...fig.querySelectorAll('.f360-frame')];
  const dots = [...fig.querySelectorAll('.f360__dot')];
  const badge = fig.querySelector('[data-badge]');
  const stage = fig.querySelector('[data-stage]');
  const N = FRAME_COUNT;
  const canvas = fig.querySelector('.f360-athlete');
  const heat = muscleHeat(pct,mode);
  const status=fig.querySelector('.f360-status');
  const viewer=canvas && mountSavedFigure(canvas,{
    heat,
    onFrame(scene,view,camera) {
      status.hidden=true;
      positionFigureFloor(stage,canvas,scene,camera);
    },
    onError() { status.textContent='Не удалось загрузить модель. Доступна карта «Анатомия».'; },
  });
  const plate=fig.querySelector('.f360-original');
  let shown=-1,lit=true,request=0;
  async function paintPlate(frame) {
    if(!plate || !original || shown===frame) return;
    shown=frame;
    const id=++request;
    plate.setAttribute('aria-busy','true');
    const render=colors=>drawOriginal(plate,original.sizes,original.c,frame,colors).catch(()=>null);
    let ok=await render(lit?heat:null);
    if(request!==id) return;
    const missingMask=!ok && lit;
    if(missingMask) {
      // A missing colour mask should not hide a perfectly good body image.
      ok=await render(null);
      if(request!==id) return;
      if(ok) {lit=false;showHeat(false);}
    }
    plate.setAttribute('aria-busy','false');
    status.hidden=ok && !missingMask;
    if(!ok) {
      shown=-1;
      status.textContent='Не удалось загрузить ракурс. Попробуйте повернуть фигуру.';
      return;
    }
    if(missingMask) status.textContent='Подсветка недоступна. Повторите попытку.';
    plate.setAttribute('aria-label',nameForFrame(frame)+(lit?' · Нагрузка мышц':' · Без подсветки'));
    badge.textContent=nameForFrame(frame);
  }
  const toggle=fig.querySelector('[data-heat]');
  function showHeat(show) {
    toggle.setAttribute('aria-pressed',String(show));
    toggle.textContent=show?'Показать без подсветки':'Показать нагрузку';
    fig.querySelector('.f360__legend').style.visibility=show?'visible':'hidden';
  }
  toggle?.addEventListener('click',()=>{
    const show=toggle.getAttribute('aria-pressed')!=='true';
    showHeat(show);
    if(plate) {lit=show;shown=-1;paintPlate(Math.round(normalize(pos))%N);}
    else if(viewer) viewer.update({heat:show?heat:null});
  });

  let pos = 0;
  let raf = 0;
  const normalize = (v) => ((v % N) + N) % N;

  const paint = () => {
    const p = normalize(original?Math.round(pos):pos);
    viewer?.update({angle:p*DEG_PER_FRAME});
    const i0 = Math.floor(p);
    const i1 = (i0 + 1) % N;
    const f = p - i0;
    frames.forEach((fr, i) => {
      let o = 0;
      if (i === i0) o = 1 - f;
      else if (i === i1) o = f;
      fr.style.opacity = o < 0.02 ? '0' : String(o);
      fr.style.zIndex = o > 0.5 ? '2' : '1';
    });
    const near = Math.round(p) % N;
    paintPlate(near);
    dots.forEach(d => {
      const selected=Number(d.dataset.goto)===near;
      if(d.classList.contains('is-on')===selected) return;
      d.classList.toggle('is-on',selected);
      d.setAttribute('aria-pressed',String(selected));
    });
    if (badge && !plate) badge.textContent = nameForFrame(near);
    fig.dataset.angle = String(Math.round(near * DEG_PER_FRAME));
  };

  const stopAnim = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  };

  const animateTo = (next, duration = 320) => {
    stopAnim();
    if(original) {pos=normalize(Math.round(next));paint();return;}
    const start = pos;
    let delta = normalize(next) - normalize(start);
    if (delta > N / 2) delta -= N;
    if (delta < -N / 2) delta += N;
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / duration);
      const e = 1 - Math.pow(1 - k, 3);
      pos = start + delta * e;
      paint();
      if (k < 1) raf = requestAnimationFrame(step);
      else {
        pos = normalize(start + delta);
        paint();
        raf = 0;
      }
    };
    raf = requestAnimationFrame(step);
  };

  for (const b of fig.querySelectorAll('[data-goto]')) {
    b.addEventListener('click', () => animateTo(Number(b.dataset.goto)));
  }
  for (const b of fig.querySelectorAll('[data-dir]')) {
    b.addEventListener('click', () => animateTo(Math.round(pos) + Number(b.dataset.dir)));
  }

  if(original) stage.addEventListener('keydown',e=>{
    if(e.key!=='ArrowLeft' && e.key!=='ArrowRight') return;
    e.preventDefault();
    animateTo(Math.round(pos)+(e.key==='ArrowLeft'?-1:1));
  });

  let dragging = false;
  let pointer = null;
  let lastX = 0;
  let lastT = 0;
  let vel = 0;

  stage.addEventListener('pointerdown', (e) => {
    if(original && (!e.isPrimary || e.button!==0 || dragging)) return;
    stopAnim();
    pointer=e.pointerId;
    dragging = true;
    lastX = e.clientX;
    lastT = performance.now();
    vel = 0;
    stage.style.cursor = 'grabbing';
    stage.setPointerCapture?.(e.pointerId);
  });

  stage.addEventListener('pointermove', (e) => {
    if (!dragging || (original && pointer!==e.pointerId)) return;
    const now = performance.now();
    const dx = e.clientX - lastX;
    const dt = Math.max(16, now - lastT);
    lastX = e.clientX;
    lastT = now;
    const width = stage.clientWidth || 320;
    const dPos = original?-dx/Math.max(38,width*.17):(-dx / width) * (viewer?4.5:2.4);
    pos = normalize(pos + dPos);
    vel = dPos / (dt / 1000);
    if(!original) stage.classList.add('is-moving');
    paint();
  });

  const finish = (e) => {
    if (!dragging || (original && pointer!==e.pointerId)) return;
    pointer=null;
    dragging = false;
    stage.style.cursor = '';
    stage.classList.remove('is-moving');
    if(!viewer) animateTo(Math.round(normalize(pos + (original?0:vel*.08))), 220);
  };

  stage.addEventListener('pointerup', finish);
  stage.addEventListener('pointercancel', finish);
  stage.addEventListener(original?'lostpointercapture':'pointerleave',finish);

  stage.addEventListener(
    'wheel',
    (e) => {
      if (Math.abs(e.deltaX) < Math.abs(e.deltaY)) return;
      e.preventDefault();
      stopAnim();
      pos = normalize(pos + (e.deltaX > 0 ? 0.18 : -0.18));
      paint();
      clearTimeout(stage._wt);
      stage._wt = setTimeout(() => animateTo(Math.round(pos), 260), 120);
    },
    { passive: false }
  );

  paint();
}
