import { figureFields,figureMeasurements } from '../character.js';
import { originalTones,originalLook,originalSettings,originalPreset,originalSizeChanges,copyOriginalMeasurements,editOriginalSize } from './original-sizes.js';
import { muscleHeat } from '../anatomy360.js';
import { MUSCLES } from '../muscles.js';
import { originalDefinition } from './original.js';
import { drawOriginal } from './original-canvas.js';
import { originalGestures } from './original-gestures.js';

const plateViews=['Спереди','Спереди слева','Слева','Сзади слева','Сзади','Сзади справа','Справа','Спереди справа'];
const plateFields={
  'Корпус':['neck','shoulders','chest','waist','belly','hips'],
  'Руки':['biceps','forearm','wrist','armLength'],
  'Ноги':['thigh','calf','ankle','inseam']
};
const plateHelp={
  'Корпус':'Плечи измеряют по прямой между их внешними краями. Для талии укажите обхват в узком месте, для живота — на уровне пупка.',
  'Руки':'Длину руки измеряют от плечевого сустава до запястья. Укажите обхват одной руки.',
  'Ноги':'Длину ноги измеряют по внутренней стороне от паха до пола без обуви. Укажите обхват одной ноги.'
};
const plateNames={thin:'Худое',slim:'Стройное',regular:'Среднее',fit:'Исходное',central:'С животом',lower:'С бёдрами',broad:'Крупное',full:'Полное'};

const plateDate=date=>date.split('-').reverse().join('.');
function plateSummary(sizes,readings) {
  function n(key) {
    const approx=readings && !readings[key]?'≈':'';
    return approx+String(sizes[key]).replace('.',',');
  }
  return n('height')+' см · '+n('weight')+' кг';
}

function plateReadings(c,profile) {
  if(c.source==='profile') return profile;
  if(c.followWeight) return c.dimensions;
  if(!c.origin) return null;
  const fixed=Object.entries(c.dimensions).filter(([key])=>
    key==='weight' || key==='height' || !c.linked.includes(key));
  return Object.fromEntries(fixed);
}

function plateDifferenceRows(changes) {
  const n=v=>String(v).replace('.',',');
  return changes.map(({key,a,b,delta,estimatedA,estimatedB})=>{
    const [label,,,unit]=figureFields[key];
    const d=(delta>0?'+':'−')+n(Math.abs(delta));
    return `<tr><th scope="row"><button type="button" data-to-size="${key}">${label}</button></th>
      <td>${estimatedA?'≈':''}${n(a)}</td><td>${estimatedB?'≈':''}${n(b)}</td>
      <td>${estimatedA || estimatedB?'≈':''}${d} ${unit}</td></tr>`;
  }).join('');
}

const toneParts={skin:'Тон кожи',hair:'Волосы',shorts:'Шорты'};
function studioColorRow(part) {
  const title=toneParts[part];
  const buttons=Object.entries(originalTones[part]).map(([code,[name,color]])=>
    `<button type="button" data-tone="${part}" data-shade="${code}" style="--swatch:${color}"
      aria-label="${title}, ${name.toLowerCase()}" title="${name}"></button>`);
  return `<div class="oc-tones" role="group" aria-label="${title}">
    <div>${title}<span data-tone-name="${part}"></span></div>
    ${buttons.join('')}
  </div>`;
}

function studioPlateRange(key) {
  const [label,lo,hi,unit]=key==='definition'?['Рельеф мышц',0,100,'%']:figureFields[key];
  const step=key==='definition'?1:.1;
  return `<div class="oc-range">
    <div class="oc-field"><span>${label}</span>
      <small data-origin="${key}" hidden></small>
      <button type="button" data-release="${key}" aria-label="Вернуть исходное значение поля «${label}»" hidden>↺ Сбросить</button>
    </div>
    <input data-slider="${key}" type="range" min="${lo}" max="${hi}" step="${step}" aria-label="${label}">
    <span class="oc-number"><input type="number" inputmode="decimal" data-size="${key}" min="${lo}" max="${hi}" step="${step}" aria-label="${label}, ${unit}">${unit}</span>
  </div>`;
}

export function mountOriginalEditor(root,options={}) {
  const base=originalSettings();
  const baseSizes=figureMeasurements(base);
  const {look:savedLook,keepSize:savedLock,...saved}=originalSettings(options.saved);
  let look=savedLook,keepSize=!!savedLock;
  const styled=c=>look?{...c,look}:c;
  let follow=saved.source==='profile' && !!options.profile;
  let user=saved.source==='profile'?saved.free||base:saved;
  let lastAuto=user.followWeight?user:null;
  let frame=0,mode='off',paired=false;
  const byProfile=originalSettings({source:'profile'});
  let previous=null,reference=null;
  const measurements=()=>follow?figureMeasurements(byProfile,options.profile):figureMeasurements(user);
  let queued=0,sequence=0;
  const samples={chest:92,back:76,shoulders:35,biceps:82,triceps:47,forearms:22,
    core:52,glutes:67,quads:100,hamstrings:58,calves:18};
  const revisionIcon=`<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M8 5 3 10l5 5 M4 10h10a6 6 0 0 1 6 6v2"/>
  </svg>`;
  const items=(keys,prefix,names)=>keys.map(k=>`<button type="button" data-${prefix}="${k}">${names[k]}</button>`).join('');
  const samplesTitle=options.load?'Моя нагрузка':'Пример по группам';
  const levels=[0,25,50,75,100];
  root.innerHTML=`<div class="oc-layout">
    <div class="oc-model">
      <div class="oc-bar">
        <span class="oc-angle"><span data-direction></span><span data-degrees></span></span>
        <div class="oc-revisions">
          <button type="button" data-undo-fit aria-label="Отменить изменение фигуры" title="Отменить изменение" disabled>${revisionIcon}</button>
          <button type="button" data-redo-fit aria-label="Повторить изменение фигуры" title="Повторить изменение" disabled>${revisionIcon}</button>
        </div>
        <button type="button" data-pair aria-pressed="false">Сравнить</button>
        <button type="button" data-expand aria-haspopup="dialog" aria-label="Увеличить фигуру" title="Увеличить фигуру">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6"/>
            <path d="m5 5 14 14m0-14L5 19"/>
          </svg>
        </button>
      </div>
      <div class="oc-stage" tabindex="0" role="group" aria-label="Ракурс персонажа">
        <div class="oc-recovery" hidden>
          <div role="status"></div>
          <button type="button" data-retry>Повторить</button>
          <button type="button" data-plain hidden>Без цвета</button>
        </div>
        <figure hidden>
          <div class="oc-drawing"><canvas data-base width="480" height="800" aria-label="Оригинал"></canvas></div>
          <figcaption>
            <label class="oc-history">
              <span data-before aria-live="polite">Оригинал</span>
              <select data-history hidden aria-label="С чем сравнить фигуру"><option value="">Оригинал</option></select>
            </label>
            <span data-baseline></span>
          </figcaption>
        </figure>
        <figure>
          <div class="oc-drawing"><canvas data-figure-out width="480" height="800" aria-label="Выбранная фигура"></canvas></div>
          <figcaption hidden>
            <div class="oc-selection">
              <span data-after></span>
              <button type="button" data-pin aria-label="Закрепить эту фигуру слева для сравнения" title="Закрепить эту фигуру слева для сравнения">Закрепить</button>
            </div>
            <span data-current></span>
          </figcaption>
        </figure>
      </div>
      <div class="oc-stepper">
        <button type="button" data-rotate="-1" aria-label="Повернуть влево">‹</button>
        ${plateViews.map((name,i)=>`<button type="button" class="oc-dot" aria-label="${name}" data-view="${i}"></button>`).join('')}
        <button type="button" data-rotate="1" aria-label="Повернуть вправо">›</button>
      </div>
    </div>
    <div class="oc-controls">
      <div class="oc-heading">
        <h2>Телосложение</h2>
        <button type="button" data-to-colors aria-label="Настроить цвета">Цвета</button>
        <button type="button" data-reset aria-label="Сбросить всю фигуру">Сбросить</button>
      </div>
      <div class="oc-comparison" hidden>
        <div class="oc-reference">
          <button type="button" data-differences aria-expanded="false">Разница в замерах</button>
          <button type="button" data-restore hidden>Вернуть образец</button>
        </div>
        <div class="oc-differences" hidden>
          <p class="oc-help" data-estimate-note hidden>≈ означает расчётное значение.</p>
          <table aria-label="Разница в размерах фигур">
            <thead><tr><th>Замер</th><th>Слева</th><th>Справа</th><th>Разница</th></tr></thead>
            <tbody></tbody>
          </table>
          <p class="oc-help" data-difference-note></p>
        </div>
      </div>
      <div class="oc-presets">${items(['thin','slim','regular','fit','central','lower','broad','full'],'bodyshape',plateNames)}</div>
      <button type="button" class="oc-keep" role="switch" aria-checked="false" data-keep-size
        aria-label="Сохранять рост и вес при смене телосложения">
        <span>Сохранять рост и вес</span><span data-keep-values></span>
      </button>
      <div class="oc-modes" role="group" aria-label="Источник размеров">
        <button type="button" data-free-mode>Вручную</button>
        <button type="button" data-mass-mode>Рост и вес</button>
        ${options.profile?'<button type="button" data-use-me aria-label="По моим замерам">Мои замеры</button>':''}
      </div>
      <p class="oc-explain"></p>
      <div class="oc-metrics">${studioPlateRange('height')}${studioPlateRange('weight')}${studioPlateRange('definition')}</div>
      <div class="oc-title">Подсветка мышц</div>
      <div class="oc-heat">
        <button type="button" data-sample="off">Без цвета</button>
        <button type="button" data-sample="groups">${samplesTitle}</button>
        ${levels.map(v=>`<button type="button" data-sample="${v}">${v}%</button>`).join('')}
      </div>
      <p class="oc-help oc-shared-heat" hidden>Обе фигуры показывают одну нагрузку. Дата сравнения меняет только замеры.</p>
      <div class="oc-title">Замеры</div>
      <p class="oc-help">Коснитесь нужной части тела, чтобы перейти к замеру.</p>
      ${Object.entries(plateFields).map(([name,keys])=>`<details><summary>${name}</summary><p class="oc-help">${plateHelp[name]}</p>${keys.map(studioPlateRange).join('')}</details>`).join('')}
      <div class="oc-heading oc-color-title">
        <h3>Цвета</h3>
        <button type="button" data-clear-colors>Вернуть исходные</button>
      </div>
      ${Object.keys(toneParts).map(studioColorRow).join('')}
      <p class="oc-note" role="status">${options.save?'Изменения фигуры не меняют записи в дневнике.':'Примерка на устройстве. После закрытия настройки сбросятся.'}</p>
    </div>
    <dialog class="oc-inspect" aria-label="Крупный план фигуры" data-area="full">
      <div class="oc-inspect-controls">
        <div role="group" aria-label="Область просмотра">
          <button type="button" data-part="full" aria-pressed="true">Целиком</button>
          <button type="button" data-part="torso" aria-pressed="false">Корпус</button>
          <button type="button" data-part="legs" aria-pressed="false">Ноги</button>
        </div>
        <label class="oc-light-picker">
          <span data-light-label>Без цвета</span>
          <select data-light aria-label="Подсветка мышц">
            <option value="off">Без цвета</option>
            <option value="groups">${samplesTitle}</option>
            ${levels.map(v=>`<option value="${v}">${v}%</option>`).join('')}
          </select>
        </label>
      </div>
    </dialog>
  </div>`;
  const one=sel=>root.querySelector(sel);
  const stage=one('.oc-stage');
  const current=one('[data-figure-out]'),ref=one('[data-base]');
  const recovery=one('.oc-recovery');
  const model=one('.oc-model'),dialog=one('.oc-inspect');
  const expand=one('[data-expand]'),picker=one('[data-light]');
  const slot=document.createElement('div');
  expand.hidden=typeof dialog.showModal!=='function';
  function region(name) {
    dialog.dataset.area=name;
    for(const button of dialog.querySelectorAll('[data-part]')) {
      button.setAttribute('aria-pressed',String(button.dataset.part===name));
    }
  }
  function focusView(open) {
    const title=open?'Вернуться к настройкам':'Увеличить фигуру';
    expand.title=title;
    expand.setAttribute('aria-label',title);
    expand.focus({preventScroll:true});
  }
  expand.addEventListener('click',()=>{
    if(dialog.open) {dialog.close();return;}
    // Move the existing canvases, including their cached views. The
    // placeholder keeps the exact scroll position of a long edit form.
    slot.style.height=model.offsetHeight+'px';
    model.replaceWith(slot);
    dialog.prepend(model);
    region('full');
    dialog.showModal();
    focusView(true);
  });
  dialog.addEventListener('close',()=>{
    slot.replaceWith(model);
    focusView(false);
  });
  picker.addEventListener('change',()=>{light(picker.value);queue();});
  const history=one('[data-history]');
  for(const date of options.dates||[]) history.add(new Option(plateDate(date),date));
  history.hidden=history.options.length<2;
  history.addEventListener('change',()=>{
    previous=history.value && history.value!=='reference'?options.atDay(history.value):null;
    queue();
  });
  // Size edits replace their draft instead of mutating it. Reuse those
  // snapshots for local undo without retaining images, diary entries or
  // controls such as the viewing angle and the active heat preview.
  const snapshot=()=>({follow,user,lastAuto,look,keepSize});
  const past=[],future=[];
  const undo=one('[data-undo-fit]'),redo=one('[data-redo-fit]');
  let dragging=null;
  function refreshHistory() {
    undo.disabled=!past.length;
    redo.disabled=!future.length;
  }
  function record(before,slider=null) {
    const after=JSON.stringify(snapshot());
    if(JSON.stringify(before)===after) return;
    if(!slider || slider!==dragging) {
      past.push(before);
      if(past.length>40) past.shift();
    } else if(JSON.stringify(past.at(-1))===after) {
      past.pop();
      slider=null;
    }
    dragging=slider;
    future.length=0;
    refreshHistory();
  }
  function revise(forward) {
    const from=forward?future:past;
    if(!from.length) return;
    dragging=null;
    (forward?past:future).push(snapshot());
    ({follow,user,lastAuto,look,keepSize}=from.pop());
    refreshHistory();refreshColors();refreshFields();queue();
  }
  root.addEventListener('keydown',e=>{
    if(dialog.open || e.altKey || !(e.ctrlKey || e.metaKey) || e.target.matches('[data-size]')) return;
    if(e.code!=='KeyZ' && e.code!=='KeyY') return;
    e.preventDefault();
    revise(e.code==='KeyY' || e.shiftKey);
  });
  function pin() {
    // All edits replace their draft. Hold the exact settings, sizes and
    // colours for this comparison only, including a manual alternative.
    if(!reference) history.add(new Option('Образец','reference'),1);
    reference={
      sizes:measurements(),settings:styled(follow?byProfile:user),
      readings:plateReadings(follow?byProfile:user,readings),...snapshot()
    };
    history.hidden=false;
    history.value='reference';
    previous=null;
  }
  const msg=one('.oc-note');
  const status=msg.textContent;
  const readings=options.profile?.values||{};
  const known=Object.keys(readings).length;
  const total=Object.keys(figureFields).length;
  const followNote='Новые замеры меняют фигуру автоматически. Ручная правка создаст отдельный вариант.';
  const fields=[...root.querySelectorAll('[data-slider]')].map(input=>{
    const key=input.dataset.slider;
    const field=input.closest('.oc-range');
    return {input,key,number:field.querySelector('[data-size]'),note:field.querySelector('[data-origin]'),release:field.querySelector('[data-release]')};
  });
  const hint=one('.oc-explain');
  const shadeButtons=[...root.querySelectorAll('[data-tone]')];
  function refreshColors() {
    for(const b of shadeButtons) {
      const {tone,shade}=b.dataset;
      const active=shade===(look?.[tone]||'source');
      b.setAttribute('aria-pressed',String(active));
      if(active) {
        const [name,color]=originalTones[tone][shade];
        one('[data-tone-name="'+tone+'"]').textContent=name;
        one('[data-to-colors]').style.setProperty('--'+tone,color);
      }
    }
    one('[data-clear-colors]').disabled=!look;
  }
  function refreshFields() {
    const sizes=measurements();
    const auto=!follow && !!user.followWeight;
    const start=auto?figureMeasurements(user.manual):null;
    one('[data-keep-size]').setAttribute('aria-checked',String(keepSize));
    one('[data-keep-values]').textContent=plateSummary(sizes,follow?readings:null);
    one('[data-use-me]')?.setAttribute('aria-pressed',String(follow));
    one('[data-free-mode]').setAttribute('aria-pressed',String(!follow && !auto));
    one('[data-mass-mode]').setAttribute('aria-pressed',String(auto));
    if(follow) hint.textContent=known?`Учтено ${known} из ${total} замеров.${known<total?' Остальные рассчитаны.':''}`:
      'Добавьте замеры в «Прогрессе», и фигура изменится автоматически.';
    else if(keepSize && !auto) hint.textContent='При выборе телосложения рост и вес сохранятся. Остальные размеры пересчитаются.';
    else if(auto) hint.textContent='Укажите рост и вес. Правка других замеров включит ручной режим.';
    else hint.textContent=options.profile?'Здесь можно менять фигуру независимо от дневника.':
      'Выберите телосложение и уточните размеры.';
    for(const {input,key,number,note,release} of fields) {
      const value=key==='definition'?originalDefinition(follow?byProfile:user,sizes):sizes[key];
      input.value=String(value);
      input.style.setProperty('--pos',100*(value-input.min)/(input.max-input.min)+'%');
      if(document.activeElement!==number) number.value=String(value);
      const massField=key==='weight' || key==='height';
      const fixed=key==='definition'?user.definition!=null:auto?massField && start[key]!==value:
        user.dimensions[key] && !user.linked.includes(key);
      release.hidden=follow || !fixed;
      const date=options.profile?.dates?.[key];
      note.hidden=!follow && !(auto && !massField && !fixed);
      if(follow) note.textContent=!readings[key]?'Расчёт':date?plateDate(date):'Профиль';
      else if(auto) note.textContent='Расчёт';
    }
    const template=!follow && !auto && user.definition==null?
      figureMeasurements(originalPreset(user.build,user.fitted?sizes:null)):null;
    const selected=template && Object.keys(template).every(k=>template[k]===sizes[k])?user.build:'';
    for(const button of root.querySelectorAll('[data-bodyshape]')) button.setAttribute('aria-pressed',String(selected===button.dataset.bodyshape));
  }
  const differencePanel=one('.oc-differences');
  const differenceTable=differencePanel.querySelector('table');
  let lastRows='';
  function compareSizes(before,sizes,sample) {
    one('.oc-comparison').hidden=!paired;
    one('[data-restore]').hidden=!sample;
    if(!paired || differencePanel.hidden) return;
    const left=sample?.readings || previous?.values;
    const right=plateReadings(follow?byProfile:user,readings);
    const changes=originalSizeChanges(before,sizes,left,right);
    const rows=plateDifferenceRows(changes);
    if(rows!==lastRows) {
      differenceTable.tBodies[0].innerHTML=rows;
      lastRows=rows;
    }
    differenceTable.hidden=!rows;
    const estimated=changes.some(x=>x.estimatedA || x.estimatedB);
    one('[data-estimate-note]').hidden=!estimated;
    const note=rows?'Нажмите на название замера, чтобы изменить его.':
      'Размеры совпадают. Цвета и рельеф на замеры не влияют.';
    one('[data-difference-note]').textContent=note+(sample?' Образец действует до закрытия.':'');
  }
  function queue() {
    sequence++;
    const note=follow?followNote:status;
    if(queued) cancelAnimationFrame(queued);
    current.setAttribute('aria-busy','true');
    queued=requestAnimationFrame(async()=>{
      queued=0;
      const id=sequence;
      const heat=mode==='off'?null:muscleHeat(mode==='groups'?options.load||samples:Object.fromEntries(MUSCLES.map(key=>[key,Number(mode)])),'goal');
      const sizes=measurements();
      const sample=paired && history.value==='reference'?reference:null;
      const before=sample?.sizes || (paired && previous?figureMeasurements(byProfile,previous):baseSizes);
      const jobs=[drawOriginal(current,sizes,styled(follow?byProfile:user),frame,heat)];
      if(paired) {
        const settings=sample?.settings || (previous?styled(byProfile):base);
        jobs.push(drawOriginal(ref,before,settings,frame,heat));
      }
      try {
        await Promise.all(jobs);
        if(id!==sequence) return;
        if(paired) {
          // A common scale and a fixed point at the soles keep the heights
          // meaningful while preserving the original pixels on both canvases.
          const height=Math.max(before.height,sizes.height);
          ref.style.setProperty('--oc-scale',before.height/height);
          current.style.setProperty('--oc-scale',sizes.height/height);
          const title=sample?'Образец':previous?plateDate(history.value):'Оригинал';
          one('[data-before]').textContent=title;
          one('[data-baseline]').textContent=plateSummary(before,sample?.readings || previous?.values);
          one('[data-after]').textContent=follow?'Сейчас':'Вариант';
          one('[data-current]').textContent=plateSummary(sizes,follow?readings:null);
          ref.setAttribute('aria-label',previous?'Фигура на '+title:title);
        } else current.style.removeProperty('--oc-scale');
        compareSizes(before,sizes,sample);
        const pinButton=one('[data-pin]');
        pinButton.parentElement.classList.toggle('has-sample',!!reference);
        pinButton.textContent=reference?'← Обновить образец':'Закрепить';
        pinButton.title=reference?'Обновить образец по фигуре справа':'Закрепить эту фигуру слева для сравнения';
        pinButton.setAttribute('aria-label',pinButton.title);
        one('.oc-shared-heat').hidden=!(paired && previous && heat);
        if(recovery.contains(document.activeElement)) stage.focus({preventScroll:true});
        recovery.hidden=true;
        msg.textContent=note;
        root.dataset.rendered=String(sequence);
      } catch {
        if(id!==sequence) return;
        // A missing plate or mask must never leave the old pair on screen
        // under the new angle, heat percentage or comparison date.
        recovery.hidden=false;
        recovery.querySelector('[role=status]').textContent=heat?
          'Не удалось показать ракурс с подсветкой.':'Не удалось загрузить ракурс.';
        one('[data-plain]').hidden=!heat;
      } finally {
        if(id===sequence) {
          one('[data-direction]').textContent=plateViews[frame]+' · ';
          one('[data-degrees]').textContent=frame*45+'°';
          for(const b of root.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed',String(Number(b.dataset.view)===frame));
          current.setAttribute('aria-busy','false');
        }
      }
    });
  }
  function change(key,n,slider) {
    const before=snapshot();
    if(follow) {
      const sizes=measurements();
      if(user.followWeight) lastAuto=user;
      user=copyOriginalMeasurements(sizes,options.profile,sizes.bodyfat?originalDefinition(byProfile,sizes):undefined);
      follow=false;
    }
    if(user.followWeight) lastAuto=user;
    user=editOriginalSize(user,key,n);
    record(before,slider);
    refreshFields();queue();
  }
  for(const {input,key,release} of fields) {
    input.addEventListener('input',()=>change(key,Number(input.value),input));
    // A continuous movement of the thumb is one change.
    for(const event of ['change','blur','pointerdown','pointercancel']) {
      input.addEventListener(event,()=>{dragging=null;});
    }
    release.addEventListener('click',()=>{change(key,null);input.focus({preventScroll:true});});
  }
  for(const input of root.querySelectorAll('[data-size]')) {
    input.addEventListener('change',()=>{
      const key=input.dataset.size;
      if(input.value && Number.isFinite(input.valueAsNumber)) {
        const n=Math.max(Number(input.min),Math.min(Number(input.max),input.valueAsNumber));
        change(key,n);
        input.value=one('[data-slider="'+key+'"]').value;
      } else input.value=one('[data-slider="'+key+'"]').value;
    });
    input.addEventListener('keydown',e=>{if(e.key==='Enter') input.blur();});
  }
  function turn(step) {frame=(frame+step+8)%8;queue();}
  function focusSize(field) {
    const input=one('[data-slider="'+field+'"]');
    if(!input) return;
    const group=input.closest('details');
    if(group) group.open=true;
    input.focus({preventScroll:true});
    input.scrollIntoView({block:'start',inline:'nearest'});
  }
  originalGestures(stage,current,{
    current:()=>frame,
    rotate:next=>{frame=next;queue();},
    select({muscle,row}) {
      const field={
        chest:'chest',shoulders:row<138?'neck':'shoulders',biceps:'biceps',triceps:'biceps',
        back:row<146?'neck':row<245?'chest':'waist',core:row<282?'waist':'belly',
        forearms:row<333?'forearm':'wrist',quads:'thigh',hamstrings:'thigh',
        calves:row<658?'calf':'ankle'
      }[muscle];
      focusSize(field);
    }
  });
  function light(value) {
    mode=value;
    picker.value=value;
    one('[data-light-label]').textContent=value==='groups'?(options.load?'Нагрузка':'Пример'):picker.selectedOptions[0].textContent;
    for(const b of root.querySelectorAll('[data-sample]')) b.setAttribute('aria-pressed',String(mode===b.dataset.sample));
  }
  root.addEventListener('click',e=>{
    const button=e.target.closest('button');
    if(!button || !root.contains(button)) return;
    const d=button.dataset;
    if('undoFit' in d || 'redoFit' in d) return revise('redoFit' in d);
    if('retry' in d) return queue();
    if('plain' in d) {light('off');queue();return;}
    if(d.toSize) return focusSize(d.toSize);
    if('differences' in d) {
      differencePanel.hidden=!differencePanel.hidden;
      button.setAttribute('aria-expanded',String(!differencePanel.hidden));
      queue();return;
    }
    if('toColors' in d) {
      const first=one('[data-tone="skin"][aria-pressed="true"]');
      first.focus({preventScroll:true});
      one('.oc-color-title').scrollIntoView({block:'start',inline:'nearest'});
      return;
    }
    const before=snapshot();
    if(d.tone || 'clearColors' in d) {
      look=d.tone?originalLook({...look,[d.tone]:d.shade}):undefined;
      record(before);refreshColors();queue();return;
    }
    if(d.part) return region(d.part);
    if(d.rotate) return turn(Number(d.rotate));
    if('view' in d) frame=Number(d.view);
    else if('pin' in d) pin();
    else if('restore' in d) {
      if(!reference) return;
      ({follow,user,lastAuto,look,keepSize}=reference);
      refreshColors();
    } else if('keepSize' in d) keepSize=!keepSize;
    else if(d.bodyshape) {
      user=originalPreset(d.bodyshape,keepSize?measurements():null);
      follow=false;lastAuto=null;
    } else if('reset' in d) {
      follow=false;lastAuto=null;user=base;keepSize=false;
      differencePanel.hidden=true;
      one('[data-differences]').setAttribute('aria-expanded','false');
      frame=0;light('off');history.value='';previous=null;look=undefined;refreshColors();
    } else if('sample' in d) light(d.sample);
    else if('pair' in d) {
      paired=!paired;
      button.setAttribute('aria-pressed',String(paired));
      stage.classList.toggle('oc-paired',paired);
      ref.closest('figure').hidden=!paired;
      current.closest('figure').querySelector('figcaption').hidden=!paired;
    } else if('useMe' in d) follow=true;
    else if('freeMode' in d) {
      if(user.followWeight) {lastAuto=user;user=user.manual;}
      follow=false;
    } else if('massMode' in d) {
      if(!user.followWeight) user=originalSettings({...lastAuto,followWeight:true,
        dimensions:lastAuto?.dimensions||measurements(),manual:user});
      follow=false;
    } else return;
    record(before);
    refreshFields();queue();
  });
  options.apply?.addEventListener('click',()=>{
    const field=document.activeElement;
    // Safari may leave the numeric field focused when a button is tapped.
    if(root.contains(field) && field.matches('[data-size]')) field.blur();
    const c=styled(follow?{...byProfile,free:user}:user);
    options.save(keepSize?{...c,keepSize:true}:c);
  });
  light(mode);refreshColors();refreshFields();queue();
}
