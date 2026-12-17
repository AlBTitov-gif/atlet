import { previewSidePhoto } from './character-side.js';
import { applyFigurePreset,bodyComposition,characterSettings,editFigureSize,faceStyle,figureFields,figureHistoryDates,figureMeasurements,reshapeHeight,reshapeWeight,resolvedCharacter } from '../character.js';
import { characterImageUrl } from '../character/assets.js';
import { createFigureView,ownerMeasurements,portraitSlot,positionFigureFloor } from '../character/viewer.js';
import { characterSession,randomLook } from '../character/session.js';
import { attachCamera,defaultLens } from '../character/camera-controls.js';
import { state } from '../store.js';
import { loadSavedPortraits } from '../photos.js';
import { sheet,toast,refresh,confirmDialog } from '../ui.js';
import { fmt,fmtDateShort,isoDate } from '../utils.js';
import { icon } from '../icons.js';
import { openMeasureSheet } from './measure.js';
import { editProfileSheet } from './profile.js';
import { studioControls,studioTabs,sizeLabel,sizeCaption } from './character-controls.js';
import { chooseProgressPortrait,previewPortrait } from './character-portrait.js';

const studioViews = ['Спереди','Спереди слева','Слева','Сзади слева','Сзади','Сзади справа','Справа','Спереди справа'];
function studioIcon(path) {
  return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
}
const expandIcon=studioIcon('M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5');
const shrinkIcon=studioIcon('M9 4v5H4 M20 9h-5V4 M15 20v-5h5 M4 15h5v5');
const undoIcon=studioIcon('M8 5 3 10l5 5 M4 10h10a6 6 0 0 1 6 6v2');
const spinIcon=studioIcon('M5 8C1 10 1 14 5 15.5 9 17 15 17 19 15.5 23 14 23 10 19 8 M17 12l3 3.5-2 4 M12 4v9');

function studioLayout() {
  return `<div class="character-stage">
      <div class="look-angle"><span data-view-name>Спереди</span><small data-figure-info></small><time data-figure-date></time></div>
      <div class="look-floor"></div>
      <canvas data-figure-preview role="img" aria-label="Объёмный персонаж. Тяните для поворота, меняйте масштаб двумя пальцами или клавишами плюс и минус." tabindex="0"></canvas>
      <div class="look-grip" role="slider" data-grip hidden tabindex="0"></div>
      <div class="look-pair" aria-live="polite" hidden>
        <div><time data-earlier></time><span data-first-label hidden>Исходная</span><b data-earlier-size></b></div>
        <div><span data-last-label>Сейчас</span><b data-now-size></b></div>
      </div>
      <span class="look-status" role="status">Загружаем модель…</span>
      <button data-turn="-1" aria-label="Повернуть влево">${icon('chevronLeft',23)}</button>
      <button data-turn="1" aria-label="Повернуть вправо">${icon('chevronRight',23)}</button>
      <button data-expand aria-label="Увеличить область просмотра">${expandIcon}</button>
      <button data-front aria-label="Повернуть прямо">${spinIcon}<span>0°</span></button>
      <button data-zoom>Лицо</button>
    </div>
    <div class="look-panel">
      <div class="character-tabs">${Object.entries(studioTabs).map(([id,label])=>
        `<button data-character-tab="${id}">${label}</button>`).join('')}</div>
      <div class="character-controls"></div>
      <small class="look-limit" role="status" hidden></small>
    </div>
    <input type="file" accept="image/*" hidden data-local-photo>
    <input type="file" accept="image/*" hidden data-local-side>
    <input type="file" accept="image/*" capture="user" hidden data-selfie>`;
}

export async function openCharacter() {
  await loadSavedPortraits(state.portrait,state.freePortrait).catch(()=>{});
  if(document.getElementById('character-studio')) return;
  const session=characterSession();
  // The original male has its own editor. Open either 3D draft as female,
  // preserving existing female settings and leaving storage alone on cancel.
  for(const {c} of Object.values(session.drafts)) {
    if(c.model==='f') continue;
    if(c.hair===characterSettings(null,'m').hair) c.hair=characterSettings(null,'f').hair;
    c.model='f';
    c.beard='none';
  }
  let active=session.active, draft=session.drafts[active];
  let tab='body',angle=0,zoom='body',until='',pending=false,expanded=false;
  let paired=false,reference=null,lens=defaultLens,side=0;
  let profile,current,dates,view,catalogModel,activeInput,sizeStart,mark='height',heightGuide=false;
  const sh=sheet({
    title:'Женский персонаж', id:'character-studio', closeOnMask:false, body:studioLayout(),
    foot:`<button data-undo aria-label="Отменить изменение" title="Отменить">${undoIcon}</button>
      <button data-redo aria-label="Повторить изменение" title="Повторить">${undoIcon}</button>
      <button data-random aria-label="Случайный образ" title="Случайный образ">${icon('sparkles',19)}</button>
      <button class="btn btn--primary" data-save-character>${icon('check',18)} Сохранить</button>`,
    onClose:()=>view?.stop(),
  });
  const find=q=>sh.el.querySelector(q);
  const controls=find('.character-controls'), canvas=find('[data-figure-preview]');
  const stage=find('.character-stage'), status=find('.look-status'), limit=find('.look-limit');
  const grip=find('[data-grip]');
  let handle,gesture;
  find('.sheet__close').insertAdjacentHTML('beforebegin',`<div class="look-modes" role="group" aria-label="Режим персонажа">
    <button data-mode="profile">По замерам</button><button data-mode="free">Свободно</button></div>`);
  view=createFigureView(canvas,{
    onFrame(scene,current,camera,comparison,position) {
      status.hidden=true;
      handle=position;
      grip.hidden=!(position && camera.measure===mark && active==='free' && tab==='sizes');
      if(!grip.hidden) {
        const [title,min,max,unit]=figureFields[mark];
        grip.style.left=position.x+'px';
        grip.style.top=position.y+'px';
        grip.textContent=position.vertical?'↕':'↔';
        grip.setAttribute('aria-label','Изменить на модели · '+title);
        grip.setAttribute('aria-valuemin',min);
        grip.setAttribute('aria-valuemax',max);
        grip.setAttribute('aria-valuenow',scene.sizes[mark]);
        grip.setAttribute('aria-valuetext',fmt(scene.sizes[mark])+' '+unit);
        grip.setAttribute('aria-orientation',position.vertical?'vertical':'horizontal');
      }
      if(current.zoom==='body' && !comparison) positionFigureFloor(stage,canvas,scene,camera);
      const limits=[...new Set([...scene.transform.limits,...(comparison?.transform.limits||[])])];
      limit.hidden=limits.length===0 || !['body','sizes'].includes(tab);
      if(!limit.hidden) limit.textContent=`Для этой фигуры ограничены размеры «${limits.map(k=>figureFields[k][0]).join('», «')}». Записи не меняются.`;
    },
    onError() {
      grip.hidden=true;
      status.hidden=false;
      status.innerHTML='Не удалось загрузить модель. <button data-retry>Повторить</button>';
    },
    onPortraitError() { toast('Не удалось построить лицо. Выберите более чёткий снимок анфас.','danger'); },
  });
  function updateProfile() {
    // Switching to Free never consults measurement history.
    current=active==='profile'?ownerMeasurements():{};
    reference=null;
    if(!until) paired=false;
    lens=defaultLens;
    if(paired) zoom='body';
    profile=until && active==='profile'?ownerMeasurements(until):current;
    dates=active==='profile'?figureHistoryDates(state.settings,state.measurements,isoDate()):[];
  }
  function updateHistory() {
    find('[data-undo]').disabled=!draft.past.length;
    find('[data-redo]').disabled=!draft.future.length;
  }
  function recordChange() {
    session.remember(draft);
    updateHistory();
  }
  function updateCamera() {
    angle=((angle%360)+360)%360;
    find('[data-view-name]').textContent=studioViews[Math.round(angle/45)%8];
    find('[data-front] span').textContent=(Math.round(angle)%360)+'°';
    stage.dataset.zoom=zoom;
    for(const button of controls.querySelectorAll('[data-face-angle]')) {
      button.setAttribute('aria-pressed',String(zoom==='face' && Math.round(Math.min(angle,360-angle))===Number(button.dataset.faceAngle)));
    }
    stage.classList.toggle('is-zoomed',lens.scale>1);
    const zoomBtn=find('button[data-zoom]');
    zoomBtn.textContent=paired?'Одна фигура':lens.scale>1?'Сбросить ×'+fmt(lens.scale):{body:'Ближе',torso:'Лицо',face:'В рост'}[zoom];
    zoomBtn.setAttribute('aria-label',zoomBtn.textContent);
    view.update({angle,zoom,lens,side,previewPair:!!reference,
      measure:tab==='sizes'?mark:heightGuide?'height':''});
  }
  function showSize(key) {
    mark=key;
    if(active!=='free' || tab!=='sizes' || key==='weight') grip.hidden=true;
    const time=find('[data-figure-date]');
    time.textContent=until?fmtDateShort(until)+'.'+until.slice(0,4):'';
    time.dateTime=until;
    const sizes=figureMeasurements(draft.c,profile);
    const [label]=figureFields[key];
    stage.classList.toggle('is-paired',paired);
    find('.look-pair').hidden=!paired;
    if(paired) {
      const before=reference?.c || draft.c;
      const previous=reference?figureMeasurements(before):sizes;
      const now=reference?sizes:figureMeasurements(draft.c,current);
      const caption=(values,c,p)=>tab==='sizes'?label+' · '+sizeLabel(values,key,c,p):sizeCaption(values,c,p);
      find('[data-earlier]').hidden=!!reference;
      find('[data-first-label]').hidden=!reference;
      find('[data-last-label]').textContent=reference?'Вариант':'Сейчас';
      find('[data-earlier]').textContent=time.textContent;
      find('[data-earlier]').dateTime=until;
      find('[data-earlier-size]').textContent=caption(previous,before,profile);
      find('[data-now-size]').textContent=caption(now,draft.c,current);
    }
    find('[data-figure-info]').textContent=tab==='sizes'?`${label} · ${sizeLabel(sizes,key,draft.c,profile)}`:
      sizeCaption(sizes,draft.c,profile);
    for(const el of controls.querySelectorAll('[data-dimension],[data-mark]')) {
      const current=(el.dataset.dimension||el.dataset.mark)===key;
      el.classList.toggle('is-measured',current);
      if(el.dataset.mark) el.setAttribute('aria-pressed',String(current));
    }
  }
  function redraw() {
    showSize(mark);
    const first=reference||draft;
    view.set(first.c,profile,first.record,paired?{c:draft.c,profile:current,record:draft.record}:null);
    updateCamera();
  }
  function render(resetScroll=false) {
    activeInput=null;
    heightGuide=false;
    const c=draft.c;
    if(catalogModel!==c.model) {
      catalogModel=c.model;
      controls.style.setProperty('--look-atlas',`url("${characterImageUrl('catalog-'+c.model)}")`);
    }
    const before=resetScroll?0:controls.scrollTop;
    controls.innerHTML=studioControls({tab,c,profile,current,dates,until,paired,record:draft.record,
      hasMetadata:!!state[portraitSlot(active)] && !draft.clear, hasPhotos:!!state.photos.length});
    controls.scrollTop=before;
    for(const btn of sh.el.querySelectorAll('.character-tabs button,[data-mode]')) {
      const current=btn.dataset.mode?btn.dataset.mode===active:btn.dataset.characterTab===tab;
      btn.setAttribute('aria-pressed',String(current));
    }
    updateHistory();
    redraw();
  }
  function refreshOwner() {
    if(!sh.el.isConnected) return;
    const previous=current.values;
    until='';
    updateProfile();
    const changed=id=>current.values[id]!==previous[id];
    if(!changed(mark)) mark=Object.keys(figureFields).find(changed)||mark;
    zoom='body';
    render();
  }
  function switchTab(next) {
    if(next!=='sizes' && until) {until='';updateProfile();}
    if(reference && !['body','sizes'].includes(next)) {reference=null;paired=false;}
    tab=next;
    lens=defaultLens;
    zoom=['face','hair','photo'].includes(tab)?'face':'body';
    if(zoom==='face') angle=0;
    render(true);
  }
  function switchView() {
    if(paired) {paired=false;reference=null;return render();}
    if(lens.scale>1) {lens=defaultLens;return updateCamera();}
    zoom=({body:'torso',torso:'face',face:'body'})[zoom];
    updateCamera();
  }
  function expand() {
    expanded=!expanded;
    sh.el.classList.toggle('is-expanded',expanded);
    const button=find('[data-expand]');
    button.innerHTML=expanded?shrinkIcon:expandIcon;
    button.setAttribute('aria-label',expanded?'Вернуться к настройкам':'Увеличить область просмотра');
    view.update({});
  }
  attachCamera(canvas,{
    enabled:()=>!pending && !gesture,
    canZoom:()=>!paired && !pending && !gesture,
    lens:()=>lens,angle:()=>angle,cycle:switchView,
    turn(next) {angle=next;updateCamera();},
    zoom(next) {lens=next;updateCamera();},
    tap({x,y}) {
      if(tab!=='sizes' || pending) return;
      const hit=view.pick(x,y);
      if(!hit) return;
      const {key}=hit;
      side=hit.side;
      if(key==='height') {zoom='body';lens=defaultLens;}
      else if(mark==='height' && zoom==='body') lens=defaultLens;
      showSize(key);
      updateCamera();
      const target=find(`[data-dimension="${key}"],[data-mark="${key}"]`);
      if(target && !expanded) target.scrollIntoView({block:'center',inline:'nearest'});
    },
  });

  function updateDimensions(except) {
    const sizes=figureMeasurements(draft.c);
    for(const row of controls.querySelectorAll('[data-dimension]')) {
      const key=row.dataset.dimension;
      for(const field of row.querySelectorAll('input')) if(field!==except) field.value=sizes[key];
      row.querySelector('button').disabled=!(key in draft.c.dimensions);
      row.querySelector('[data-estimate]').hidden=key in draft.c.dimensions && !draft.c.estimated.includes(key);
    }
  }
  function adjustOnFigure(start,value) {
    if(active!=='free' || pending || mark!==start.key || tab!=='sizes') return;
    const [,lo,hi]=figureFields[mark];
    const next=Math.max(lo,Math.min(hi,Math.round(value*10)/10));
    if(next===start.last) return;
    if(!start.edited) {
      recordChange();
      activeInput=null;
      start.edited=true;
    }
    start.last=next;
    draft.c=next===start.value?characterSettings(start.c):editFigureSize(start.c,mark,next);
    updateDimensions();
    redraw();
  }
  function gripStart() {
    const value=figureMeasurements(draft.c)[mark];
    return {key:mark,value,last:value,c:characterSettings(draft.c)};
  }
  grip.onpointerdown=e=>{
    if(!e.isPrimary || e.button!==0 || !handle || pending || grip.hidden) return;
    e.preventDefault();
    const [,min,max]=figureFields[mark];
    const distance=handle.vertical?canvas.clientHeight:canvas.clientWidth;
    gesture={...gripStart(),...handle,id:e.pointerId,x:e.clientX,y:e.clientY,step:(max-min)/Math.max(230,distance*.79)};
    grip.setPointerCapture(e.pointerId);
    grip.classList.add('is-moving');
  };
  grip.onpointermove=e=>{
    if(gesture?.id!==e.pointerId) return;
    const delta=gesture.vertical?e.clientY-gesture.y:e.clientX-gesture.x;
    if(!gesture.edited && Math.abs(delta)<3) return;
    adjustOnFigure(gesture,gesture.value+delta*gesture.sign*gesture.step);
  };
  grip.onlostpointercapture=()=>{
    gesture=null;
    grip.classList.remove('is-moving');
  };
  grip.onkeydown=e=>{
    if(grip.hidden || active!=='free' || pending) return;
    const [,min,max]=figureFields[mark],start=gripStart();
    const values={ArrowUp:.1,ArrowRight:.1,ArrowDown:-.1,ArrowLeft:-.1,PageUp:1,PageDown:-1,
      Home:min-start.value,End:max-start.value};
    if(!Object.hasOwn(values,e.key)) return;
    e.preventDefault();
    adjustOnFigure(start,start.value+values[e.key]);
  };
  controls.addEventListener('focusin',e=>{
    const id=e.target.dataset.size||e.target.dataset.adjust;
    if(!id) return;
    zoom='body';
    if(mark!==id) lens=defaultLens;
    showSize(id);
    updateCamera();
  });
  function showComposition(c) {
    const sizes=figureMeasurements(c,profile);
    const values=bodyComposition(c,sizes);
    for(const key of ['definition','bellyCurve','muscularity']) {
      const field=find(`[data-tune="${key}"]`);
      if(field!==activeInput) field.value=values[key];
      find(`[data-value="${key}"]`).textContent=values[key]+'%';
    }
  }
  function sizeChange(value,stature) {
    lens=defaultLens;
    heightGuide=stature;
    const c=draft.c=(stature?reshapeHeight:reshapeWeight)(sizeStart,value);
    const sizes=figureMeasurements(c);
    const build=resolvedCharacter(c).build;
    for(const btn of controls.querySelectorAll('[data-key="build"]')) {
      btn.setAttribute('aria-pressed',String(btn.dataset.choice===build));
    }
    const auto=find('[data-auto-build]');
    auto.textContent=c.followWeight?'✓ Авто':'Авто';
    auto.setAttribute('aria-pressed',String(c.followWeight));
    find('[data-weight-reading]').textContent=fmt(sizes.weight)+' кг';
    find('[data-reshape]').setAttribute('aria-valuetext',fmt(sizes.weight)+' кг');
    find('[data-height-reading]').textContent=fmt(sizes.height)+' см';
    find('[data-stature]').setAttribute('aria-valuetext',fmt(sizes.height)+' см');
    find('[data-sizes-caption]').textContent=sizeCaption(sizes,c,profile);
    showComposition(c);
    zoom='body';
  }
  controls.oninput=e=>{
    const el=e.target,{color,tune,adjust,size}=el.dataset;
    const key=adjust||size;
    const n=el.valueAsNumber;
    const stature='stature' in el.dataset;
    const reshape=(stature || 'reshape' in el.dataset) && active==='free';
    if(pending || !(color||tune||key||reshape)) return;
    if(key && (!Number.isFinite(n) || !el.validity.valid)) return;
    if(activeInput!==el) {
      recordChange();
      activeInput=el;
      if(reshape || key) sizeStart=characterSettings(draft.c);
    }
    const c=draft.c;
    if(!stature) heightGuide=false;
    if(reshape) sizeChange(n,stature);
    else if(color) {
      c[color]=el.value;
      if(color==='eyes') c.tintEyes=true;
      el.parentElement.style.setProperty('--custom',el.value);
      el.parentElement.dataset.active='true';
      for(const b of el.closest('fieldset').querySelectorAll('button')) b.setAttribute('aria-pressed','false');
      const natural=find('[data-natural-eyes]');
      if(natural) natural.textContent='Исходный';
    } else if(tune) {
      if(['definition','muscularity','bellyCurve','likeness','hairReveal','hairVolume','hairLength'].includes(tune)) c[tune]=n;
      else c.features[tune]=n;
      find(`[data-value="${tune}"]`).textContent=n+(el.min==='0'?'%':'');
      if(tune==='muscularity') showComposition(c);
      if(tune==='hairLength' && ['long','braid','bun'].includes(c.hair)) {
        lens=defaultLens;
        if(Math.cos(angle*Math.PI/180)>.12) angle=128;
        zoom='torso';
      } else if(tune==='hairReveal') {
        lens=defaultLens;
        angle=0;
        zoom='face';
      }
      if(tune==='bellyCurve' && Math.abs(Math.sin(angle*Math.PI/180))<.4) {
        lens=defaultLens;
        angle=75;
        zoom='body';
      }
    } else {
      draft.c=editFigureSize(sizeStart,key,n);
      mark=key;
      zoom='body';
      updateDimensions(el);
    }
    redraw();
  };
  controls.onchange=e=>{
    activeInput=null;
    if('until' in e.target.dataset) {
      until=e.target.value;
      paired=!!until;
      updateProfile();
      if(paired && mark==='height' && profile.values.height===current.values.height) {
        const changed=['weight','waist','belly','chest','hips','biceps','thigh','calf'].find(id=>
          current.values[id] && profile.values[id] && current.values[id]!==profile.values[id]);
        if(changed) mark=changed;
      }
      render();
    }
  };
  controls.addEventListener('focusout',e=>{
    if(e.target.dataset.size && !e.target.validity.valid || e.target.dataset.size && !e.target.value) {
      const [,min,max]=figureFields[e.target.dataset.size];
      toast(`Введите число от ${min} до ${max} с точностью до десятых`);
      updateDimensions();
    }
    activeInput=null;
  });
  function openPhoto(src) {
    previewPortrait(src,draft.c,profile,draft.record,({changes,record})=>{
      if(!sh.el.isConnected) return;
      recordChange();
      draft.c=characterSettings({...draft.c,...changes});
      if(record) { draft.record=record; draft.clear=false; }
      switchTab('photo');
    });
  }
  async function copyBuild() {
    const ok=await confirmDialog({
      title:'Перенести фигуру?',
      text:'Модель тела, параметры фигуры и рельеф заменят текущие в режиме «Свободно». Портрет и одежда останутся прежними. Изменение можно отменить.',
      ok:'Перенести',danger:false,
    });
    if(!ok || !sh.el.isConnected) return;
    session.copyBuild(profile);
    active='free';
    draft=session.drafts.free;
    until='';
    updateProfile();
    switchTab('sizes');
  }
  const sideInput=find('[data-local-side]');
  sideInput.onchange=()=>{
    const file=sideInput.files?.[0];
    sideInput.value='';
    if(!file || pending || !draft.record) return;
    previewSidePhoto(file,draft.c,profile,draft.record,(record,rotation)=>{
      if(!sh.el.isConnected) return;
      recordChange();
      draft.record=record;
      draft.c.likeness=100;
      angle=rotation;
      lens=defaultLens;
      zoom='face';
      render(true);
    });
  };
  const input=find('[data-local-photo]');
  const selfie=find('[data-selfie]');
  input.onchange=selfie.onchange=e=>{
    const file=e.target.files?.[0];
    e.target.value='';
    if(!file || pending) return;
    openPhoto(file);
  };
  async function commit(button) {
    pending=button.disabled=true;
    try {
      if(!await session.commit(active,()=>sh.el.isConnected)) return;
      sh.close('save');
      const y=window.scrollY;
      refresh();
      window.scrollTo(0,y);
      toast(active==='free'?'Сохранён свободный персонаж':'Персонаж сохранён по замерам');
    } catch {
      toast('Не удалось сохранить персонажа. Проверьте доступ к хранилищу и свободное место.','danger');
    } finally { pending=button.disabled=false; }
  }
  sh.el.addEventListener('click',e=>{
    const button=e.target.closest('button');
    if(!button || pending || !sh.el.isConnected) return;
    const d=button.dataset;
    if('turn' in d) { angle=Math.round(angle/45)*45+Number(d.turn)*45; return updateCamera(); }
    if('front' in d) { angle=0; return updateCamera(); }
    if('expand' in d) return expand();
    if('zoom' in d) return switchView();
    if('compareFree' in d && active==='free') {
      // Only a preview. Neither the frozen left figure nor its portrait
      // becomes an extra diary entry or a third persisted character.
      if(reference) {
        session.restoreFree(reference);
        reference=null;
      } else reference=session.captureFree();
      paired=!!reference;
      zoom='body';
      lens=defaultLens;
      render();
      find('[data-compare-free]')?.focus({preventScroll:true});
      return;
    }
    if('compare' in d) {paired=!paired;zoom='body';lens=defaultLens;return render();}
    if('retry' in d) {status.textContent='Загружаем модель…'; return redraw();}
    if('faceAngle' in d) {
      zoom='face';
      lens=defaultLens;
      angle=Number(d.faceAngle);
      return updateCamera();
    }
    if('sideFile' in d) return sideInput.click();
    if('file' in d) return input.click();
    if('camera' in d) return selfie.click();
    if('gallery' in d) return chooseProgressPortrait(state.photos,openPhoto);
    if('measure' in d) return openMeasureSheet(refreshOwner);
    if('profile' in d) return editProfileSheet(refreshOwner);
    if('copyBuild' in d) return copyBuild();
    if('saveCharacter' in d) return commit(button);
    if(d.mark) { zoom='body'; lens=defaultLens; showSize(d.mark); return updateCamera(); }
    if(d.characterTab) return switchTab(d.characterTab);
    if(d.mode) {
      if(d.mode===active) return;
      active=d.mode;
      draft=session.drafts[active];
      until='';
      updateProfile();
      return render(true);
    }
    if('undo' in d || 'redo' in d) {
      session.travel(draft,'undo' in d);
      return render();
    }
    const c=draft.c;
    recordChange();
    if('random' in d) {
      draft.c=randomLook(c,!!draft.record);
      zoom='body';
      lens=defaultLens;
      angle=0;
    } else if('shapeOnly' in d) {
      c.shapeOnly=!c.shapeOnly;
      button.setAttribute('aria-pressed',String(c.shapeOnly));
      return redraw();
    } else if('clearSide' in d && draft.record) {
      const fit={...draft.record.fit};
      delete fit.side;
      draft.record={...draft.record,fit};
    } else if('clearFace' in d) {
      draft.record=null;
      draft.clear=true;
      c.usePortrait=false;
    } else if('switchFace' in d) c.usePortrait=!c.usePortrait;
    else if('naturalEyes' in d) c.tintEyes=false;
    else if('resetFeatures' in d) c.features=characterSettings().features;
    else if('mirrorHair' in d) c.mirrorHair=!c.mirrorHair;
    else if('resetHair' in d) {
      const defaults=characterSettings();
      for(const key of ['hairLength','hairReveal','hairVolume','mirrorHair']) c[key]=defaults[key];
    }
    else if('resetSizes' in d) { c.dimensions={}; c.linked=[]; c.estimated=[]; }
    else if('autoBuild' in d) {
      c.build=resolvedCharacter(c,profile).build;
      if(active==='profile') {
        c.autoBuild=!c.autoBuild;
        if(c.autoBuild) for(const key of ['definition','muscularity','bellyCurve']) delete c[key];
      }
      else c.followWeight=!c.followWeight;
    }
    else if(['definition','muscularity','bellyCurve'].includes(d.auto)) delete c[d.auto];
    else if(d.auto) {
      delete c.dimensions[d.auto];
      c.linked=c.linked.filter(id=>id!==d.auto);
      c.estimated=c.estimated.filter(id=>id!==d.auto);
    }
    else if(d.key) {
      if(d.key==='build') draft.c=applyFigurePreset(c,d.choice);
      if(d.key==='faceType') {
        c.usePortrait=false;
        c.tintEyes=false;
        const style=faceStyle(c.model,d.choice);
        if(style) {c.skin=style.tone; c.hairColor=style.hairColor;}
      }
      if(d.key==='eyes') c.tintEyes=true;
      if(d.key==='hair' && zoom==='torso') { angle=0; zoom='face'; }
      if(d.key!=='build') c[d.key]=d.choice;
    } else return;
    render();
    if(d.key) controls.querySelector(`[data-key="${d.key}"][data-choice="${d.choice}"]`)?.focus({preventScroll:true});
  });
  updateProfile();
  render();
  return sh;
}
