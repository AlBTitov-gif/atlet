import { sheet,toast } from '../ui.js';
import { fmtDate } from '../utils.js';
import { photoSource } from '../photos.js';
import { icon } from '../icons.js';
import { createFigureView } from '../character/viewer.js';
import { locatePortraits,fitPortrait,paintCrop } from '../character/portrait.js';
import { attachPortraitControls } from '../character/crop.js';
import { suggestHair } from '../character/hair-match.js';
import { characterOptions } from '../character.js';

// Open the progress gallery only after an explicit action. Do not select or
// analyse a diary photo implicitly when switching between the two characters.
export function chooseProgressPortrait(photos,open) {
  const available=[...photos].reverse().filter(p=>photoSource(p));
  if(!available.length) return toast('Не удалось открыть фото прогресса');
  const sh=sheet({title:'Фото прогресса',body:`<div class="look-gallery">
    ${available.map((p,i)=>`<button data-progress-photo="${i}">
      <img src="${photoSource(p)}" loading="lazy" alt="">${fmtDate(p.date)}
    </button>`).join('')}</div>`});
  sh.el.addEventListener('click',e=>{
    const button=e.target.closest('[data-progress-photo]');
    if(!button) return;
    const src=photoSource(available[Number(button.dataset.progressPhoto)]);
    sh.close();
    open(src);
  });
}

export function previewPortrait(input,c,profile,previous,accept) {
  let image=new Image();
  const link=typeof input==='string'?null:URL.createObjectURL(input);
  let frame,initial,result,view,revision=0,busy=true,failed=false,people=[];
  const sh=sheet({
    title:'Лицо по фото',id:'character-crop',
    body:`<div class="portrait-picker" hidden>
      <b>Выберите лицо</b>
      <p>Для модели будет использован только выбранный портрет.</p>
      <div class="portrait-people"></div>
      <button class="look-link" data-manual-face>Выделить вручную</button>
    </div>
    <div class="portrait-comparison" hidden>
      <figure><canvas data-source width="512" height="512"></canvas><figcaption>Снимок</figcaption></figure>
      <figure><canvas data-result tabindex="0" role="img" aria-label="Модель лица. Тяните для поворота."></canvas><figcaption>3D-модель</figcaption></figure>
    </div>
    <div class="portrait-crop" hidden>
      <canvas data-crop width="512" height="512" tabindex="0" aria-label="Область лица. Стрелки двигают снимок, плюс и минус меняют масштаб."></canvas>
      <svg viewBox="0 0 320 320" aria-hidden="true">
        <path fill="#080b1877" fill-rule="evenodd" d="M0 0H320V320H0Z M62 160a98 129 0 1 0 196 0a98 129 0 1 0-196 0"/>
        <ellipse cx="160" cy="160" rx="98" ry="129" fill="none" stroke="white" stroke-width="1.5"/>
        <path d="M72 124H248" stroke="white" stroke-dasharray="4 5"/>
      </svg>
    </div>
    <div data-message role="status" class="portrait-message">Ищем лицо на устройстве…</div>
    <button class="look-link" data-switch-person hidden>Другое лицо на снимке</button>
    <div class="portrait-manual" hidden>
      <div class="portrait-tools">
        <button data-rotate="-1" aria-label="Повернуть влево на 90 градусов">↶</button>
        <button data-rotate="1" aria-label="Повернуть вправо на 90 градусов">↷</button>
        <button data-mirror aria-pressed="false">Зеркально</button>
        <button data-crop-reset>Сбросить</button>
      </div>
      <label>Масштаб<input type="range" min=".10" max="20" step=".01" data-scale></label>
      <label>Поворот<input type="range" min="-180" max="180" step=".1" data-tilt></label>
      <p>Поместите лицо в овал, глаза — на пунктир. Двигайте снимок одним пальцем, меняйте масштаб и наклон двумя.</p>
    </div>
    <div class="portrait-options" hidden>
      <div class="portrait-tools" role="group" aria-label="Ракурс модели">
        <button data-portrait-angle="0">Анфас</button><button data-portrait-angle="45">Три четверти</button>
        <button data-portrait-angle="90">Профиль</button>
      </div>
      <button class="look-link" data-adjust-crop>${icon('edit',15)} Изменить область</button>
      <label><input type="checkbox" data-copy="face" checked> Форма и черты лица</label>
      <label><input type="checkbox" data-copy="skin" checked> Цвет кожи <i data-sample="skin"></i></label>
      <label><input type="checkbox" data-copy="hairColor" checked> Цвет волос <i data-sample="hairColor"></i></label>
      <button class="look-row portrait-match" data-match-hair><span>Подобрать причёску по фото</span>${icon('sparkles',16)}</button>
      <label class="look-date" data-style-picker hidden>Причёска<select data-style-choice></select></label>
      <p data-style-message role="status"></p>
      <p>Потяните за модель, чтобы повернуть её. После применения можно добавить фото сбоку для уточнения профиля.</p>
    </div>
    <p>${icon('lock',14)} Фрагмент лица и параметры попадут в хранилище и резервную копию только после сохранения персонажа.</p>`,
    foot:'<button class="btn btn--soft" data-close>Отмена</button><button class="btn btn--primary" data-apply disabled>Применить</button>',
    onClose:()=>{
      revision++;
      view?.stop();
      if(link) URL.revokeObjectURL(link);
      image.close?.();
      image.removeAttribute?.('src');
    },
  });
  const find=q=>sh.el.querySelector(q);
  const crop=find('[data-crop]'),model=find('[data-result]'),message=find('[data-message]');
  const submit=find('[data-apply]');
  const matchHair=find('[data-match-hair]'),styleChoice=find('[data-style-choice]');
  const styleNote=find('[data-style-message]'),stylePicker=find('[data-style-picker]');
  const getSide=()=>Math.min(image.width,image.height);
  const picker=find('.portrait-picker'), switchFace=find('[data-switch-person]');
  const top=()=>{find('.sheet__body').scrollTop=0;};
  function display(next=frame) {
    frame=next;
    find('[data-scale]').value=getSide()/frame.side;
    find('[data-tilt]').value=frame.angle*180/Math.PI;
    find('[data-mirror]').setAttribute('aria-pressed',String(!!frame.mirror));
    paintCrop(crop,image,frame);
  }
  const stopDrag=attachPortraitControls(crop,{
    frame:()=>frame,image:()=>image,enabled:()=>!busy && !result && picker.hidden,set:display,
  });
  function startCrop(box) {
    initial=box||{x:image.width/2,y:image.height/2,side:getSide(),angle:0};
    frame={...initial};
    picker.hidden=true;
    switchFace.hidden=people.length<2;
    submit.hidden=false;
    top();
    if(box) return analyse();
    manual(people.length?'':'Лицо не найдено автоматически. Выделите его вручную.');
  }
  function choosePerson() {
    revision++;
    busy=false;
    view?.stop();
    view=result=null;
    stopDrag();
    submit.hidden=switchFace.hidden=true;
    find('.portrait-comparison').hidden=find('.portrait-options').hidden=true;
    find('.portrait-crop').hidden=find('.portrait-manual').hidden=true;
    message.textContent='';
    picker.hidden=false;
    top();
    const grid=find('.portrait-people');
    if(grid.childElementCount) return;
    people.sort((a,b)=>a.y-b.y);
    const rows=[];
    for(const box of people) {
      const row=rows.at(-1);
      if(row && box.y-row[0].y<.38*Math.min(row[0].side,box.side)) row.push(box);
      else rows.push([box]);
    }
    people=rows.flatMap(row=>row.sort((a,b)=>a.x-b.x));
    for(const [index,box] of people.entries()) {
      const button=document.createElement('button');
      button.dataset.person=index;
      button.setAttribute('aria-label',`Лицо ${index+1}`);
      const tile=document.createElement('canvas');
      tile.width=tile.height=240;
      paintCrop(tile,image,box);
      button.append(tile);
      button.onclick=()=>startCrop(box);
      grid.append(button);
    }
  }
  switchFace.onclick=choosePerson;
  find('[data-manual-face]').onclick=()=>startCrop(null);
  function checked(key) { return find(`[data-copy="${key}"]`).checked; }
  function selected() {
    const changes={};
    for (const key of ['skin','hairColor']) {
      if(checked(key) && result.colors[key]) changes[key]=result.colors[key];
    }
    const record=checked('face')?{data:result.data,fit:result.fit}:null;
    if(record) Object.assign(changes,{usePortrait:true,features:{},shapeOnly:false,likeness:100,tintEyes:false,glasses:'none',beard:'none'});
    const style=result.haircuts?.[styleChoice.value];
    if(style) Object.assign(changes,style);
    return {changes,record};
  }
  function redraw() {
    if(!view || !result) return;
    const {changes,record}=selected();
    submit.disabled=true;
    failed=false;
    view.set({...c,...changes},profile,record||previous);
  }
  function colorSample(field) {
    const color=result.colors[field];
    find(`[data-sample="${field}"]`).style.background=color||'transparent';
    const copy=find(`[data-copy="${field}"]`);
    if(copy.disabled && color) copy.checked=true;
    copy.disabled=!color;
    if(!color) copy.checked=false;
  }
  styleChoice.onchange=redraw;
  matchHair.onclick=async()=>{
    if(!result || busy || result.matching) return;
    const match=result;
    match.matching=true;
    matchHair.disabled=submit.disabled=true;
    styleNote.textContent='Сравниваем контур волос с причёсками…';
    try {
      const {choices,color}=await suggestHair(image,frame,match.fit,c.model);
      if(match!==result || !sh.el.isConnected) return;
      if(choices.length) {
        match.haircuts=choices;
        styleChoice.replaceChildren(...choices.map(({hair},i)=>new Option(characterOptions.hair[hair],String(i))),new Option('Оставить свою',''));
        styleChoice.value='0';
        stylePicker.hidden=false;
        matchHair.hidden=true;
        styleNote.textContent=choices.length>1?'В списке похожие варианты. Выберите подходящий или оставьте свою причёску.':
          'Подбор по видимому контуру. Можно оставить свою причёску.';
      } else styleNote.textContent='Не видно контура волос. Попробуйте снимок, на котором голова помещается в кадр.';
      if(color || choices[0]?.hair==='shaved') {
        result.colors.hairColor=color||null;
        colorSample('hairColor');
      }
    } catch {
      if(result===match) styleNote.textContent='Не удалось подобрать причёску. Её можно выбрать на вкладке «Волосы».';
    } finally {
      if(match===result && sh.el.isConnected) {
        match.matching=false;
        matchHair.disabled=false;
        redraw();
      }
    }
  };
  function manual(note='') {
    view?.stop();
    view=null;
    result=null;
    busy=false;
    message.textContent=note;
    find('.portrait-comparison').hidden=find('.portrait-options').hidden=true;
    find('.portrait-crop').hidden=find('.portrait-manual').hidden=false;
    submit.disabled=false;
    submit.textContent='Подобрать лицо';
    display();
    top();
  }
  async function analyse() {
    const id=++revision;
    busy=true;
    stopDrag();
    submit.disabled=true;
    find('.portrait-manual').hidden=true;
    message.textContent='Определяем черты лица…';
    try {
      const match=await fitPortrait(image,frame);
      if(id!==revision) return;
      result=match;
      find('.portrait-crop').hidden=find('.portrait-manual').hidden=true;
      find('.portrait-comparison').hidden=find('.portrait-options').hidden=false;
      paintCrop(find('[data-source]'),image,frame);
      for(const field of ['skin','hairColor']) colorSample(field);
      stylePicker.hidden=true;
      styleNote.textContent='';
      matchHair.hidden=matchHair.disabled=false;
      message.textContent='Строим объёмную модель…';
      angle=0;
      top();
      model.removeAttribute('data-ready');
      function fail() {
        failed=true;
        submit.disabled=true;
        message.textContent='Не удалось показать лицо. Измените область или попробуйте другое фото.';
      }
      view=createFigureView(model,{
        zoom:'face',
        onFrame(){
          if(failed || id!==revision || !result) return;
          submit.disabled=result.matching===true || !Object.keys(selected().changes).length;
          message.textContent=result.facePixels<105?'Лицо мелкое. На снимке крупным планом сходство будет точнее.':'';
        },
        onPortraitError:fail,
        onError:fail,
      });
      submit.textContent='Применить';
      busy=false;
      redraw();
    } catch (e) {
      if(id!==revision) return;
      manual(e.message?.match(/[А-Яа-я]/)?e.message:'Не удалось обработать фото. Проверьте область лица и повторите.');
    }
  }
  let drag,angle=0;
  for(const button of sh.el.querySelectorAll('[data-portrait-angle]')) button.onclick=()=>{
    angle=Number(button.dataset.portraitAngle);
    view?.update({angle});
  };
  model.onpointerdown=e=>{
    drag={left:e.clientX,angle};
    model.setPointerCapture(e.pointerId);
  };
  model.onpointermove=e=>{
    if(!drag || !view) return;
    angle=drag.angle-(e.clientX-drag.left)*180/model.clientWidth;
    view.update({angle});
  };
  model.onlostpointercapture=()=>{drag=null;};
  model.onkeydown=e=>{
    if(e.key==='ArrowLeft' || e.key==='ArrowRight') {
      e.preventDefault();
      angle+=e.key==='ArrowLeft'?-10:10;
      view?.update({angle});
    }
  };
  for(const btn of sh.el.querySelectorAll('[data-rotate]')) btn.onclick=()=>{
    const target=frame.angle-Number(btn.dataset.rotate)*Math.PI/2*(frame.mirror?-1:1);
    display({...frame,angle:Math.atan2(Math.sin(target),Math.cos(target))});
  };
  find('[data-mirror]').onclick=()=>display({...frame,mirror:!frame.mirror});
  find('[data-crop-reset]').onclick=()=>display({...initial});
  find('[data-scale]').oninput=e=>{
    if(!busy) {frame.side=getSide()/Number(e.target.value);display();}
  };
  find('[data-tilt]').oninput=e=>{
    if(!busy) {frame.angle=Number(e.target.value)*Math.PI/180;display();}
  };
  for (const check of sh.el.querySelectorAll('[data-copy]')) check.onchange=redraw;
  find('[data-adjust-crop]').onclick=()=>manual();
  submit.onclick=()=>{
    if(busy || !picker.hidden || submit.disabled) return;
    if(!result) return analyse();
    accept(selected());
    sh.close();
  };
  async function begin() {
    try {
      // Some WebKit builds can decode selected files but reject blob: image
      // URLs. Decode the File directly where available, including EXIF rotation.
      if(link && typeof createImageBitmap==='function') {
        try { image=await createImageBitmap(input); }
        catch { /* Let the native image decoder try this format below. */ }
      }
      if(!sh.el.isConnected) { image.close?.(); return; }
      if(image instanceof Image) {
        image.src=link||input;
        await image.decode();
      }
      if(!sh.el.isConnected) return;
      const id=revision;
      people=await locatePortraits(image,()=>id===revision);
      if(!sh.el.isConnected) return;
      if(people.length>1) choosePerson();
      else await startCrop(people[0]);
    } catch {
      message.textContent=image.width?'Не удалось загрузить модель распознавания. Повторите после загрузки приложения.':
        'Не удалось прочитать снимок. Попробуйте фото JPEG, WebP или PNG.';
    }
  }
  begin();
  return sh;
}
