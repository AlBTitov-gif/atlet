import { characterSettings,figureFields,figureMeasurements,editFigureSize } from '../character.js';
import { muscleHeat } from '../anatomy360.js';
import { MUSCLES } from '../muscles.js';
import { originalDefinition } from './original.js';
import { drawOriginal } from './original-canvas.js';

const plateViews=['Спереди','Спереди слева','Слева','Сзади слева','Сзади','Сзади справа','Справа','Спереди справа'];
const plateFields={
  'Корпус':['neck','shoulders','chest','waist','belly','hips'],
  'Руки':['biceps','forearm','wrist','armLength'],
  'Ноги':['thigh','calf','ankle','inseam']
};
const plateNames={thin:'Худое',slim:'Стройное',regular:'Среднее',fit:'Исходное',central:'С животом',lower:'С бёдрами',broad:'Крупное',full:'Полное'};

function studioPlateRange(key) {
  const [label,lo,hi,unit]=key==='definition'?['Рельеф мышц',0,100,'%']:figureFields[key];
  return `<label class="oc-range"><span>${label}</span>
    <input data-slider="${key}" type="range" min="${lo}" max="${hi}" step="${key==='definition'?1:.1}" aria-label="${label}">
    <span class="oc-number"><input type="number" inputmode="decimal" data-size="${key}" min="${lo}" max="${hi}" step="0.1" aria-label="${label}, ${unit}">${unit}</span>
  </label>`;
}

export function mountOriginalEditor(root,options={}) {
  const base=characterSettings({source:'free',model:'m',build:'fit'});
  const baseSizes=figureMeasurements(base);
  const preset=b=>characterSettings({...base,build:b});
  let user=characterSettings({...options.saved,model:'m',source:'free'});
  let follow=options.saved?.source==='profile' && !!options.profile;
  let selected=options.saved && (follow || Object.keys(user.dimensions).length || user.definition!=null)?'':user.build;
  let frame=0,mode='off',paired=false;
  const byProfile=characterSettings({source:'profile',model:'m',autoBuild:true});
  const measurements=()=>follow?figureMeasurements(byProfile,options.profile):figureMeasurements(user);
  let queued=0,sequence=0,active=false;
  const samples={chest:92,back:76,shoulders:35,biceps:82,triceps:47,forearms:22,
    core:52,glutes:67,quads:100,hamstrings:58,calves:18};
  const items=(keys,prefix,names)=>keys.map(k=>`<button type="button" data-${prefix}="${k}">${names[k]}</button>`).join('');
  root.innerHTML=`<div class="oc-layout">
    <div class="oc-model">
      <div class="oc-bar">
        <span class="oc-angle"></span>
        <button type="button" data-pair aria-pressed="false">Сравнить</button>
      </div>
      <div class="oc-stage" tabindex="0" role="group" aria-label="Ракурс персонажа">
        <figure hidden><canvas data-base width="480" height="800" aria-label="Оригинал"></canvas><figcaption>Оригинал</figcaption></figure>
        <figure><canvas data-figure-out width="480" height="800" aria-label="Выбранная фигура"></canvas><figcaption hidden>Мой вариант</figcaption></figure>
      </div>
      <div class="oc-stepper">
        <button type="button" data-rotate="-1" aria-label="Повернуть влево">‹</button>
        ${plateViews.map((name,i)=>`<button type="button" class="oc-dot" aria-label="${name}" data-view="${i}"></button>`).join('')}
        <button type="button" data-rotate="1" aria-label="Повернуть вправо">›</button>
      </div>
    </div>
    <div class="oc-controls">
      <div class="oc-heading"><h2>Телосложение</h2><button type="button" data-reset>Сбросить</button></div>
      <div class="oc-presets">${items(['thin','slim','regular','fit','central','lower','broad','full'],'bodyshape',plateNames)}</div>
      ${options.profile?'<button type="button" class="oc-me" data-use-me>По моим замерам</button>':''}
      <div class="oc-metrics">${studioPlateRange('height')}${studioPlateRange('weight')}${studioPlateRange('definition')}</div>
      <div class="oc-title">Подсветка мышц</div>
      <div class="oc-heat">
        <button type="button" data-sample="off">Без цвета</button>
        <button type="button" data-sample="groups">${options.load?'Моя нагрузка':'Пример по группам'}</button>
        ${[0,25,50,75,100].map(v=>`<button type="button" data-sample="${v}">${v}%</button>`).join('')}
      </div>
      <div class="oc-title">Замеры</div>
      ${Object.entries(plateFields).map(([name,keys])=>`<details><summary>${name}</summary>${keys.map(studioPlateRange).join('')}</details>`).join('')}
      <p class="oc-note" role="status">${options.save?'Изменения фигуры не меняют записи в дневнике.':'Примерка на устройстве. После закрытия настройки сбросятся.'}</p>
    </div>
  </div>`;
  const one=sel=>root.querySelector(sel);
  const stage=one('.oc-stage');
  const current=one('[data-figure-out]'),ref=one('[data-base]');
  const msg=one('.oc-note');
  const status=msg.textContent;
  const hasMeasurements=Object.keys(options.profile?.values||{}).length>0;
  const followNote=hasMeasurements?'Фигура следует за замерами из дневника. Ручная правка создаст свободный вариант.':
    'Замеров пока нет. После их добавления фигура изменится автоматически.';
  function refreshFields() {
    const sizes=measurements();
    one('[data-use-me]')?.setAttribute('aria-pressed',String(follow));
    for(const input of root.querySelectorAll('[data-slider]')) {
      const key=input.dataset.slider;
      const number=one('[data-size="'+key+'"]');
      const value=key==='definition'?originalDefinition(follow?byProfile:user,sizes):sizes[key];
      input.value=String(value);
      input.style.setProperty('--pos',100*(value-input.min)/(input.max-input.min)+'%');
      if(document.activeElement!==number) number.value=String(value);
    }
    for(const button of root.querySelectorAll('[data-bodyshape]')) button.setAttribute('aria-pressed',String(selected===button.dataset.bodyshape));
  }
  function queue() {
    sequence++;
    const note=follow?followNote:status;
    if(queued) cancelAnimationFrame(queued);
    queued=requestAnimationFrame(async()=>{
      queued=0;
      const id=sequence;
      const heat=mode==='off'?null:muscleHeat(mode==='groups'?options.load||samples:Object.fromEntries(MUSCLES.map(key=>[key,Number(mode)])),'goal');
      const jobs=[drawOriginal(current,measurements(),follow?byProfile:user,frame,heat)];
      if(paired) jobs.push(drawOriginal(ref,baseSizes,base,frame,heat));
      try {
        await Promise.all(jobs);
        if(id!==sequence) return;
        one('.oc-angle').textContent=plateViews[frame]+' · '+frame*45+'°';
        for(const b of root.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed',String(Number(b.dataset.view)===frame));
        msg.textContent=note;
        root.dataset.rendered=String(sequence);
      } catch {
        if(id===sequence) msg.textContent='Не удалось открыть выбранный ракурс. Повторите попытку.';
      }
    });
  }
  function change(key,n,origin=user) {
    if(follow) {
      const sizes=measurements();
      origin=characterSettings({...base,dimensions:sizes,
        definition:sizes.bodyfat?originalDefinition(byProfile,sizes):undefined,
        linked:Object.keys(sizes).filter(k=>!options.profile.values[k])});
      follow=false;
      if(dragBase) dragBase=origin;
    }
    user=key==='definition'?characterSettings({...origin,definition:n}):
      editFigureSize(key==='height'||key==='weight'?{...origin,followWeight:true}:origin,key,n);
    selected='';
    refreshFields();queue();
  }
  let dragBase=null;
  for(const input of root.querySelectorAll('[data-slider]')) {
    input.addEventListener('pointerdown',()=>{dragBase=user;});
    input.addEventListener('input',()=>change(input.dataset.slider,Number(input.value),dragBase||user));
    for(const event of ['pointerup','pointercancel','blur','change']) input.addEventListener(event,()=>{dragBase=null;});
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
  let start=0,down=0;
  stage.addEventListener('pointerdown',e=>{
    if(!e.isPrimary || e.button!==0) return;
    stage.setPointerCapture?.(e.pointerId);active=true;start=e.clientX;down=frame;
  });
  stage.addEventListener('pointermove',e=>{
    if(!active || !e.isPrimary) return;
    const steps=Math.round((start-e.clientX)/Math.max(38,stage.clientWidth*.17));
    const next=((down+steps)%8+8)%8;
    if(next!==frame) {frame=next;queue();}
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture']) stage.addEventListener(name,()=>{active=false;});
  stage.addEventListener('keydown',e=>{
    if(e.key==='ArrowRight'||e.key==='ArrowLeft') {e.preventDefault();turn(e.key==='ArrowRight'?1:-1);}
  });
  function light(value) {
    mode=value;
    for(const b of root.querySelectorAll('[data-sample]')) b.setAttribute('aria-pressed',String(mode===b.dataset.sample));
  }
  root.addEventListener('click',e=>{
    const button=e.target.closest('button');
    if(!button || !root.contains(button)) return;
    const d=button.dataset;
    if(d.rotate) return turn(Number(d.rotate));
    if('view' in d) frame=Number(d.view);
    else if(d.bodyshape || 'reset' in d) {
      follow=false;selected=d.bodyshape||'fit';user=preset(selected);
      if(!d.bodyshape) {frame=0;light('off');}
    } else if('sample' in d) light(d.sample);
    else if('pair' in d) {
      paired=!paired;
      button.setAttribute('aria-pressed',String(paired));
      ref.parentElement.hidden=!paired;
      current.nextElementSibling.hidden=!paired;
    } else if('useMe' in d) {
      follow=!follow;
      selected=follow || Object.keys(user.dimensions).length || user.definition!=null?'':user.build;
    } else return;
    refreshFields();queue();
  });
  options.apply?.addEventListener('click',()=>{
    const field=document.activeElement;
    // Safari may leave the numeric field focused when a button is tapped.
    if(root.contains(field) && field.matches('[data-size]')) field.blur();
    options.save(follow?byProfile:user);
  });
  light(mode);refreshFields();queue();
}
