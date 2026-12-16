import { characterSettings, characterOptions, characterColors, portraitColors } from '../character.js';
import { characterSvg } from '../character-svg.js';
import { state, save, releaseUnusedPortrait } from '../store.js';
import { photoSource, storePhotos } from '../photos.js';
import { sheet, toast, refresh } from '../ui.js';
import { uid, fmtDate } from '../utils.js';
import { icon } from '../icons.js';

const characterTabs = {
  body: ['Фигура', 'model','build','skin'],
  hair: ['Волосы', 'hair','hairColor'],
  face: ['Лицо', 'eyes','beard','glasses'],
  outfit: ['Форма', 'kit','shirt'],
  photo: ['Фото'],
};
const fieldNames = {
  model:'Персонаж', build:'Телосложение', skin:'Цвет кожи', hair:'Причёска',
  hairColor:'Цвет волос', eyes:'Цвет глаз', beard:'Борода', glasses:'Аксессуары',
  kit:'Спортивная форма', shirt:'Цвет формы',
};
const characterViews = ['Спереди','Спереди слева','Слева','Сзади слева','Сзади','Сзади справа','Справа','Спереди справа'];

function characterChoices(key, draft) {
  const name = fieldNames[key];
  const colors = characterColors[key];
  const choices = colors
    ? colors.map(value => `<button data-key="${key}" data-choice="${value}" aria-pressed="${value===draft[key]}" aria-label="${name} ${value}" style="--swatch:${value}"></button>`).join('')
      + `<label class="custom-color"><input type="color" data-color="${key}" aria-label="Свой оттенок — ${name}" value="${draft[key]}"></label>`
    : Object.entries(characterOptions[key]).map(([value,label]) =>
      `<button data-key="${key}" data-choice="${value}" aria-pressed="${draft[key]===value}">${
        key==='hair' ? characterSvg({...draft,hair:value},{portrait:true}) : ''}${label}</button>`).join('');
  return `<fieldset><legend>${name}${colors?`<span class="current-color" style="background:${draft[key]}"></span>`:''}</legend>
    <div class="character-choices ${colors?'swatches':key}">${choices}</div></fieldset>`;
}

function portraitPanel(hasFace) {
  const photos = [...state.photos].reverse().map((p,i) => {
    const src = photoSource(p);
    return src ? `<button data-progress-photo="${i}"><img src="${src}" loading="lazy" alt="">${fmtDate(p.date)}</button>` : '';
  }).join('');
  return `<p>Выберите портрет анфас при ровном освещении. По снимку можно подобрать цвет кожи и волос или добавить лицо на вид спереди.</p>
    <button class="btn btn--primary btn--block" data-file>${icon('camera',18)} Выбрать фото</button>
    <input type="file" accept="image/*" hidden>
    ${hasFace ? '<button class="btn btn--soft btn--block" data-clear-face>Вернуть рисованное лицо</button>':''}
    <p>Обработка на устройстве. Исходный снимок из галереи не сохраняется.</p>
    ${photos?`<h3>Фото прогресса</h3><div class="character-photos">${photos}</div>`:''}`;
}

export function openCharacter() {
  let draft = characterSettings(state.settings.character, state.settings.gender);
  let frame = 0, portrait = false, tab = 'body', pending = false;
  let face = photoSource(state.portrait || {}), clearPortrait = false;
  const originalFace = face;
  const sh = sheet({
    title: 'Мой персонаж', id:'character-studio',
    body: `<div class="character-stage">
        <span data-view-name></span>
        <button data-random aria-label="Случайный образ">${icon('sparkles',19)}</button>
        <div data-figure-preview></div>
        <button data-turn="-1" aria-label="Повернуть влево">${icon('chevronLeft',24)}</button>
        <button data-turn="1" aria-label="Повернуть вправо">${icon('chevronRight',24)}</button>
        <button data-zoom></button>
      </div>
      <div class="character-tabs">${Object.entries(characterTabs).map(([id,[label]]) =>
        `<button data-character-tab="${id}">${id==='photo'?icon('camera',15):''}${label}</button>`).join('')}</div>
      <div class="character-controls"></div>`,
    foot:'<button class="btn btn--soft" data-close>Отмена</button><button class="btn btn--primary" data-save-character>Сохранить</button>',
  });
  const find = q => sh.el.querySelector(q);
  const controls = find('.character-controls');
  const preview = find('[data-figure-preview]');
  const draw = () => {
    preview.innerHTML = characterSvg(draft,{frame,portrait,face});
    find('[data-view-name]').textContent = characterViews[frame];
    find('[data-zoom]').textContent = portrait ? 'В полный рост' : 'Крупнее';
    find('.character-stage').classList.toggle('is-portrait',portrait);
  };
  function render() {
    draw();
    sh.el.querySelectorAll('[data-character-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.characterTab===tab)));
    controls.innerHTML = tab==='photo' ? portraitPanel(face || (state.portrait && !clearPortrait)) :
      (tab==='face' && face ? '<p>Цвет глаз виден на рисованном лице. <button class="link" data-clear-face>Вернуть рисованное лицо</button></p>' : '') +
      characterTabs[tab].slice(1).map(key=>characterChoices(key,draft)).join('');
  }
  function turn(step) {
    frame = (frame+step+8)%8;
    draw();
  }
  let startX = null;
  preview.onpointerdown = e => {
    startX = e.clientX;
    preview.setPointerCapture(e.pointerId);
  };
  preview.onpointermove = e => {
    if (startX === null || Math.abs(e.clientX-startX)<34) return;
    turn(e.clientX<startX ? 1 : -1);
    startX = e.clientX;
  };
  preview.onlostpointercapture = () => { startX = null; };
  controls.oninput = e => {
    const key = e.target.dataset.color;
    if (!key) return;
    draft[key] = e.target.value;
    draw();
    const field = e.target.closest('fieldset');
    field.querySelector('.current-color').style.background = draft[key];
    field.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.choice===draft[key])));
  };
  function usePortrait(selection) {
    Object.assign(draft,selection.colors);
    if (selection.face) {
      face = selection.face;
      clearPortrait = false;
    }
    frame = 0;
    portrait = true;
    render();
  }
  controls.onchange = async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    const src = URL.createObjectURL(file);
    try { await alignPortrait(src, usePortrait, sh.el); }
    finally { URL.revokeObjectURL(src); }
  };
  sh.el.addEventListener('click', async e => {
    const button = e.target.closest('button');
    if (!button || pending) return;
    const d = button.dataset;
    if (d.characterTab) {
      tab = d.characterTab;
      portrait = ['hair','face','photo'].includes(tab);
      if (portrait) frame = 0;
      controls.scrollTop = 0;
    } else if (d.turn) return turn(Number(d.turn));
    else if ('zoom' in d) { portrait = !portrait; return draw(); }
    else if ('random' in d) {
      for (const [k,v] of Object.entries({...characterOptions,...characterColors})) {
        if (k==='model') continue;
        const values = Array.isArray(v)?v:Object.keys(v);
        draft[k] = values[Math.floor(Math.random()*values.length)];
      }
      if (draft.model==='f') draft.beard = 'none';
    } else if (d.key) {
      if (d.key === 'model' && draft.model !== d.choice && !state.settings.character &&
          draft.hair === characterSettings(null, draft.model).hair) {
        draft.hair = characterSettings(null, d.choice).hair;
      }
      draft[d.key] = d.choice;
    } else if ('file' in d) return find('input[type=file]').click();
    else if ('progressPhoto' in d) {
      const photo = state.photos.at(-Number(d.progressPhoto)-1);
      return alignPortrait(photoSource(photo),usePortrait,sh.el);
    } else if ('clearFace' in d) {
      face = '';
      clearPortrait = true;
    }
    else if ('saveCharacter' in d) {
      pending = true;
      button.disabled = true;
      const previousPortrait = state.portrait;
      let nextPortrait = previousPortrait;
      try {
        if (clearPortrait || face !== originalFace) {
          nextPortrait = face ? (await storePhotos([{id:uid('face_'),data:face}]))[0] : null;
        }
        if (!sh.el.isConnected) return;
        const previous = state.settings;
        state.portrait = nextPortrait;
        state.settings = {...state.settings,character:characterSettings(draft),classicMap:false};
        if (!save({immediate:true})) {
          state.settings = previous;
          state.portrait = previousPortrait;
          return;
        }
        sh.close();
        const y = window.scrollY;
        refresh();
        window.scrollTo(0,y);
        toast('Персонаж сохранён');
      } catch {
        toast('Не удалось сохранить портрет. Проверьте свободное место.', 'danger');
      } finally {
        if (previousPortrait !== nextPortrait) {
          const unused = state.portrait === nextPortrait ? previousPortrait : nextPortrait;
          releaseUnusedPortrait(unused).catch(() => toast('Не удалось очистить старый фрагмент фото', 'danger'));
        }
        pending = false;
        button.disabled = false;
      }
      return;
    } else return;
    render();
    if (d.key) controls.querySelector(`[data-key="${d.key}"][data-choice="${d.choice}"]`)?.focus({preventScroll:true});
  });
  render();
  return sh;
}

// Изображение декодируется локально. В хранилище по выбору пользователя
// отправляется только обрезанный JPEG без метаданных исходного файла.
async function alignPortrait(source, apply, parent) {
  const img = new Image();
  img.src = source;
  try { await img.decode(); }
  catch { toast('Не удалось открыть снимок. Попробуйте JPEG или PNG.', 'danger'); return; }
  if (!parent.isConnected) return;
  const sh = sheet({
    title:'Портрет по фото', id:'character-crop',
    body:`<p>Переместите фото пальцем. Совместите лицо с овалом, а глаза с пунктиром.</p>
      <div class="portrait-crop"><canvas width="320" height="320"></canvas>
        <svg viewBox="0 0 320 320" aria-hidden="true">
          <path fill="#080b1888" fill-rule="evenodd" d="M0 0H320V320H0Z M75 160a85 110 0 1 0 170 0a85 110 0 1 0-170 0"/>
          <ellipse cx="160" cy="160" rx="85" ry="110" fill="none" stroke="white" stroke-width="2"/>
          <path d="M78 162H242" stroke="white" stroke-dasharray="5 6"/>
        </svg>
      </div>
      <label class="portrait-scale">Масштаб<input type="range" min="0.69" max="9" value="1" step=".01"></label>
      <label><input type="checkbox" data-skin checked>Цвет кожи <i data-skin-sample></i></label>
      <label><input type="checkbox" data-hair checked>Цвет волос <i data-hair-sample></i></label>
      <label><input type="checkbox" data-face>Лицо на виде спереди</label>
      <p>Если выбрать лицо, его фрагмент сохранится на устройстве и войдёт в экспорт дневника. Остальные ракурсы останутся рисованными.</p>`,
    foot:'<button class="btn btn--soft" data-close>Отмена</button><button class="btn btn--primary" data-apply>Применить</button>',
  });
  const find = q=>sh.el.querySelector(q);
  const canvas = find('canvas'), ctx = canvas.getContext('2d',{willReadFrequently:true});
  const base = 320/Math.min(img.naturalWidth,img.naturalHeight);
  let zoom = 1, x = 0, y = 0, start, colors;
  function paint() {
    const w = img.naturalWidth*base*zoom, h = img.naturalHeight*base*zoom;
    const clamp = (v,limit)=>Math.max(-limit,Math.min(limit,v));
    x = clamp(x,Math.max(0,w/2-85));
    y = clamp(y,Math.max(0,h/2-110));
    ctx.clearRect(0,0,320,320);
    ctx.drawImage(img,160+x-w/2,160+y-h/2,w,h);
    colors = portraitColors(ctx.getImageData(0,0,320,320).data);
    find('[data-skin-sample]').style.background = colors.skin || 'transparent';
    find('[data-hair-sample]').style.background = colors.hairColor || 'transparent';
  }
  canvas.onpointerdown = e=>{
    start = {x,y,px:e.clientX,py:e.clientY};
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = e=>{
    if (!start) return;
    x = start.x+(e.clientX-start.px)*320/canvas.clientWidth;
    y = start.y+(e.clientY-start.py)*320/canvas.clientHeight;
    paint();
  };
  canvas.onlostpointercapture = ()=>{start = null;};
  find('input[type=range]').oninput = e=>{
    const next = Number(e.target.value);
    x *= next/zoom;
    y *= next/zoom;
    zoom = next;
    paint();
  };
  find('[data-apply]').onclick = ()=>{
    const selected = {};
    if (find('[data-skin]').checked && colors.skin) selected.skin = colors.skin;
    if (find('[data-hair]').checked && colors.hairColor) selected.hairColor = colors.hairColor;
    let face = '';
    if (find('[data-face]').checked) {
      const crop = document.createElement('canvas');
      crop.width = 170;
      crop.height = 220;
      crop.getContext('2d').drawImage(canvas,75,50,170,220,0,0,170,220);
      face = crop.toDataURL('image/jpeg',.88);
    }
    if (!face && !Object.keys(selected).length) return toast('Выберите, что перенести с фото');
    apply({colors:selected,face});
    sh.close();
  };
  paint();
}
