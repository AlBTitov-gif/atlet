import { originalTones,originalLook,originalSettings,originalStyles,originalFabric,womenTones,womenStyles } from './original-look.js';
import { muscleHeat } from '../anatomy360.js';
import { MUSCLES } from '../muscles.js';
import { drawOriginal } from './original-canvas.js';
import { drawHeadwear } from './original-style.js';
import { womanAccessoryCard } from './women.js';
import { originalGestures } from './original-gestures.js';

const plateViews=['Спереди','Спереди слева','Слева','Сзади слева','Сзади','Сзади справа','Справа','Спереди справа'];
const plateLabels={skin:'Тон кожи',hair:'Цвет волос',shorts:'Цвет боксеров',style:'Причёска',
  beard:'Борода',glasses:'Очки',hat:'Головной убор',fabric:'Цвет ткани'};
const plateColors={...originalTones,fabric:originalFabric};
const plateTabs={hair:'Волосы',face:'Лицо',extras:'Аксессуары',kit:'Боксеры'};
const plateSamples={chest:92,back:76,shoulders:35,biceps:82,triceps:47,forearms:22,
  core:52,glutes:67,quads:100,hamstrings:58,calves:18};

function styleRow(part,config) {
  const label=config.labels[part],colors=config.tones[part];
  const choices=Object.entries(colors||config.styles[part]);
  return `<div class="oc-row" data-row="${part}" role="group" aria-label="${label}">
    <div class="oc-title">${label}<span data-title="${part}"></span></div>
    <div class="${colors?'oc-tones':'oc-cards'}" style="--count:${choices.length}">
      ${choices.map(([id,item])=>colors?
        `<button type="button" data-tone="${part}" data-shade="${id}" style="--swatch:${item[1]}" title="${item[0]}" aria-label="${label}, ${item[0].toLowerCase()}"></button>`:
        `<button type="button" data-choice="${part}" data-option="${id}"><canvas aria-hidden="true" width="128" height="104"></canvas><span>${item}</span></button>`
      ).join('')}
    </div>
  </div>`;
}

// Static thumbnails preview one change in isolation. Only the large
// preview uses the combined draft. Reuse one full-size drawing surface.
async function styleCards(root,model) {
  const plate=document.createElement('canvas'),temp=document.createElement('canvas');
  temp.width=480;temp.height=800;
  const ctx=temp.getContext('2d');
  for(const angle of [0,1]) {
    await drawOriginal(plate,{model},angle);
    for(const button of root.querySelectorAll('[data-choice]')) {
      if(!root.isConnected) return;
      const {choice,option}=button.dataset;
      const angled=choice==='hat'||(model==='f' && choice==='style');
      if(angled!==(angle===1)) continue;
      ctx.drawImage(plate,0,0);
      const card=button.querySelector('canvas');
      if(model==='f' && choice!=='style') {
        try {await womanAccessoryCard(card,choice,option);card.hidden=false;}
        catch {card.hidden=true;}
        continue;
      }
      if(option!=='source') {
        try {
          if(model==='f')await drawOriginal(temp,{model,look:{[choice]:option}},angle);
          else await drawHeadwear(ctx,angle,{[choice]:option});
        }
        catch {card.hidden=true;continue;}
      }
      card.hidden=false;
      const c=card.getContext('2d');
      c.imageSmoothingQuality='high';
      const [x,y,w]=model==='f'?[247,0,158]:{
        style:[238,0,116],hat:[244,0,136],glasses:[238,25,94],beard:[238,36,102]
      }[choice];
      c.drawImage(temp,x-w/2,y,w,w*card.height/card.width,0,0,card.width,card.height);
    }
  }
}

function plateMarkup(load,config) {
  const row=part=>styleRow(part,config);
  const extras=config.female?row('earrings')+row('necklace'):row('hat')+row('fabric');
  const uncover=config.female?'':'<button type="button" data-uncover hidden>Снять головной убор</button>';
  const undo=`<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M8 5 3 10l5 5 M4 10h10a6 6 0 0 1 6 6v2"/></svg>`;
  return `<div class="oc-layout">
    <div class="oc-model">
      <div class="oc-bar">
        <div class="oc-modes" role="group" aria-label="Просмотр">
          <button type="button" data-mode-view="face">Лицо</button>
          <button type="button" data-mode-view="body">В полный рост</button>
          <button type="button" data-mode-view="map">Мышцы</button>
        </div>
        <button type="button" data-expand aria-label="Увеличить" aria-haspopup="dialog">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <path d="M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6"/><path d="m5 5 14 14m0-14L5 19"/>
          </svg>
        </button>
      </div>
      <div class="oc-stage" tabindex="0" role="group" aria-label="Поворот персонажа">
        <canvas data-figure-out width="480" height="800" role="img"></canvas>
        <div class="oc-recovery" hidden>
          <div role="status">Не удалось загрузить ракурс</div>
          <button type="button" data-retry>Повторить</button>
        </div>
      </div>
      <div class="oc-stepper">
        <button type="button" data-rotate="-1" aria-label="Повернуть влево">‹</button>
        ${plateViews.map((name,i)=>`<button type="button" class="oc-dot" aria-label="${name}" data-view="${i}"></button>`).join('')}
        <button type="button" data-rotate="1" aria-label="Повернуть вправо">›</button>
      </div>
      <div class="oc-light" role="group" aria-label="Подсветка мышц" hidden>
        <button type="button" data-sample="groups">${load?'Моя нагрузка':'Пример'}</button>
        ${[0,25,50,75,100].map(v=>`<button type="button" data-sample="${v}">${v}%</button>`).join('')}
      </div>
    </div>
    <div class="oc-controls">
      <div class="oc-tabs" role="group" aria-label="Настройка внешности">
        ${Object.entries(config.tabs).map(([id,title])=>`<button type="button" data-look-tab="${id}">${title}</button>`).join('')}
      </div>
      <div class="oc-options">
        <section data-look-panel="hair">${row('style')}${row('hair')}${uncover}</section>
        <section data-look-panel="face">${row('skin')}${row(config.female?'lips':'beard')}</section>
        <section data-look-panel="extras">${row('glasses')}${extras}</section>
        <section data-look-panel="kit">${config.female?row('top'):''}${row('shorts')}</section>
      </div>
      <div class="oc-actions">
        <button type="button" data-undo-fit aria-label="Отменить изменение" title="Отменить">${undo}</button>
        <button type="button" data-redo-fit aria-label="Повторить изменение" title="Повторить">${undo}</button>
        <button type="button" data-random-look>Случайный образ</button>
        <button type="button" data-reset>Сбросить</button>
      </div>
    </div>
    <dialog class="oc-inspect" aria-label="Просмотр персонажа"></dialog>
  </div>`;
}

export function mountOriginalEditor(root,options={}) {
  const female=options.model==='f',model=female?'f':'m';
  const config=female?{
    female,styles:womenStyles,tones:womenTones,tabs:{...plateTabs,kit:'Форма'},
    labels:{...plateLabels,shorts:'Цвет танга',top:'Цвет топа',lips:'Оттенок губ',
      earrings:'Серьги',necklace:'Подвеска'}
  }:{styles:originalStyles,tones:plateColors,tabs:plateTabs,labels:plateLabels};
  root.innerHTML=plateMarkup(options.load,config);
  const one=sel=>root.querySelector(sel);
  const stage=one('.oc-stage'),canvas=one('[data-figure-out]'),stagePanel=one('.oc-model');
  const recovery=one('.oc-recovery');
  const dialog=one('.oc-inspect'),expand=one('[data-expand]');
  const past=[],future=[];
  let look=originalLook(options.saved?.look,model),frame=0,serial=0;
  let tab='hair',mode='body',sample='groups';
  const checked=(selector,test)=>{
    for(const b of root.querySelectorAll(selector)) b.setAttribute('aria-pressed',String(test(b.dataset)));
  };

  function sync() {
    one('.oc-layout').dataset.section=tab;
    checked('[data-choice]',d=>(look?.[d.choice]||'source')===d.option);
    checked('[data-tone]',d=>(look?.[d.tone]||'source')===d.shade);
    checked('[data-look-tab]',d=>d.lookTab===tab);
    for(const panel of root.querySelectorAll('[data-look-panel]')) panel.hidden=panel.dataset.lookPanel!==tab;
    for(const [key,palette] of Object.entries(config.tones)) {
      one('[data-title="'+key+'"]').textContent=palette[look?.[key]||'source'][0];
    }
    if(!female) {
      one('[data-row=fabric]').hidden=!look?.hat;
      one('[data-uncover]').hidden=!look?.hat;
    }
    one('[data-undo-fit]').disabled=!past.length;
    one('[data-redo-fit]').disabled=!future.length;
    one('[data-reset]').disabled=!look;
  }
  async function render() {
    const id=++serial;
    checked('[data-view]',d=>Number(d.view)===frame);
    checked('[data-mode-view]',d=>d.modeView===mode);
    checked('[data-sample]',d=>d.sample===sample);
    stagePanel.dataset.focus=mode;
    one('.oc-light').hidden=mode!=='map';
    const values=sample==='groups'?options.load||plateSamples:Object.fromEntries(MUSCLES.map(k=>[k,Number(sample)]));
    const heat=mode==='map'?muscleHeat(values,'goal'):null;
    canvas.setAttribute('aria-busy','true');
    recovery.hidden=true;
    if(options.apply) options.apply.disabled=true;
    const ok=await drawOriginal(canvas,{model,look},frame,heat,female && mode==='face').catch(()=>false);
    if(id!==serial) return;
    canvas.hidden=!ok;
    recovery.hidden=ok;
    canvas.setAttribute('aria-busy','false');
    if(!ok) return;
    canvas.setAttribute('aria-label','Персонаж · '+plateViews[frame]+' · '+frame*45+'°');
    if(options.apply) options.apply.disabled=false;
    root.dataset.rendered=String(id);
  }
  function rotate(next) {frame=next;render();}
  originalGestures(stage,canvas,{current:()=>frame,rotate});
  function edit(next) {
    const normalized=originalLook(next,model);
    if(JSON.stringify(normalized)!==JSON.stringify(look)) {
      past.push(look);
      if(past.length>40) past.shift();
      future.length=0;
      look=normalized;
    }
    sync();render();
  }
  function revise(from,to) {
    if(!from.length) return;
    to.push(look);look=from.pop();
    sync();render();
  }
  function randomStyle() {
    const draft={};
    for(const [part,palette] of Object.entries({...config.tones,...config.styles})) {
      const keys=Object.keys(palette);
      draft[part]=keys[Math.floor(Math.random()*keys.length)];
    }
    return draft;
  }
  expand.hidden=typeof dialog.showModal!=='function';
  expand.addEventListener('click',()=>{
    if(dialog.open) {dialog.close();return;}
    dialog.append(stagePanel);
    dialog.showModal();
    expand.setAttribute('aria-label','Вернуться к настройкам');
    expand.focus({preventScroll:true});
  });
  dialog.addEventListener('close',()=>{
    one('.oc-layout').prepend(stagePanel);
    expand.setAttribute('aria-label','Увеличить');
    expand.focus({preventScroll:true});
  });
  root.addEventListener('click',e=>{
    const b=e.target.closest('button');
    if(!b || !root.contains(b)) return;
    const d=b.dataset;
    if('retry' in d) {loadCards();return render();}
    if('undoFit' in d) return revise(past,future);
    if('redoFit' in d) return revise(future,past);
    if('reset' in d) return edit(undefined);
    if('randomLook' in d) return edit(randomStyle());
    if('uncover' in d) return edit({...look,hat:'source'});
    if(d.lookTab) {
      tab=d.lookTab;
      if(tab==='kit') mode='body';
      if(female && tab==='extras')mode='face';
      one('.oc-options').scrollTop=0;
      sync();
    } else if(d.tone || d.choice) {
      const key=d.tone||d.choice;
      if((key==='shorts'||key==='top') && mode==='face') mode='body';
      if(key==='skin' && mode==='map') mode='body';
      if(female && tab==='extras' && frame>=3 && frame<=5 && d.option!=='source')frame=0;
      return edit({...look,[key]:d.option||d.shade});
    } else if(d.modeView) mode=d.modeView;
    else if(d.sample) sample=d.sample;
    else if(d.rotate) return rotate((frame+Number(d.rotate)+8)%8);
    else if('view' in d) return rotate(Number(d.view));
    else return;
    render();
  });
  options.apply?.addEventListener('click',()=>options.save(originalSettings({look},model)));
  function loadCards() {
    // Keep every text option accessible on a partial asset download.
    styleCards(root,model).catch(()=>root.querySelectorAll('.oc-cards canvas').forEach(c=>c.hidden=true));
  }
  sync();render();loadCards();
}
