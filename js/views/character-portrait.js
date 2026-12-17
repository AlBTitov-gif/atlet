import { sheet,toast } from '../ui.js';
import { fmtDate } from '../utils.js';
import { photoSource } from '../photos.js';
import { icon } from '../icons.js';
import { createFigureView } from '../character/viewer.js';
import { locatePortrait,fitPortrait,paintCrop } from '../character/portrait.js';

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
  let frame,result,view,revision=0,busy=true;
  const sh=sheet({
    title:'Лицо по фото',id:'character-crop',
    body:`<div class="portrait-comparison" hidden>
      <figure><canvas data-source width="512" height="512"></canvas><figcaption>Снимок</figcaption></figure>
      <figure><canvas data-result></canvas><figcaption>3D-модель</figcaption></figure>
    </div>
    <div class="portrait-crop" hidden>
      <canvas data-crop width="512" height="512" aria-label="Область лица"></canvas>
      <svg viewBox="0 0 320 320" aria-hidden="true">
        <path fill="#080b1877" fill-rule="evenodd" d="M0 0H320V320H0Z M62 160a98 129 0 1 0 196 0a98 129 0 1 0-196 0"/>
        <ellipse cx="160" cy="160" rx="98" ry="129" fill="none" stroke="white" stroke-width="1.5"/>
        <path d="M72 124H248" stroke="white" stroke-dasharray="4 5"/>
      </svg>
    </div>
    <div data-message role="status" class="portrait-message">Ищем лицо на устройстве…</div>
    <div class="portrait-manual" hidden>
      <label>Масштаб<input type="range" min=".50" max="14" step=".01" data-scale></label>
      <label>Наклон<input type="range" min="-45" max="45" step=".1" data-tilt></label>
      <p>Потяните снимок пальцем. Поместите лицо в овал, глаза — на пунктирную линию. Выберите одного человека.</p>
    </div>
    <div class="portrait-options" hidden>
      <button class="look-link" data-adjust-crop>${icon('edit',15)} Изменить область</button>
      <label><input type="checkbox" data-copy="face" checked> Форма и черты лица</label>
      <label><input type="checkbox" data-copy="skin" checked> Цвет кожи <i data-sample="skin"></i></label>
      <label><input type="checkbox" data-copy="hairColor" checked> Цвет волос <i data-sample="hairColor"></i></label>
      <p>Потяните за модель, чтобы повернуть её. Причёску и форму тела можно выбрать в редакторе.</p>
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
  const getSide=()=>Math.min(image.width,image.height);
  const display=()=>paintCrop(crop,image,frame);
  function checked(key) { return find(`[data-copy="${key}"]`).checked; }
  function selected() {
    const changes={};
    for (const key of ['skin','hairColor']) {
      if(checked(key) && result.colors[key]) changes[key]=result.colors[key];
    }
    const record=checked('face')?{data:result.data,fit:result.fit}:null;
    if(record) Object.assign(changes,{usePortrait:true,features:{},likeness:100,tintEyes:false,glasses:'none',beard:'none'});
    return {changes,record};
  }
  function redraw() {
    const {changes,record}=selected();
    submit.disabled=!Object.keys(changes).length;
    view.set({...c,...changes},profile,record||previous);
  }
  function manual(note='') {
    view?.stop();
    view=null;
    result=null;
    busy=false;
    message.textContent=note;
    find('.portrait-comparison').hidden=find('.portrait-options').hidden=true;
    find('.portrait-crop').hidden=find('.portrait-manual').hidden=false;
    find('[data-scale]').value=getSide()/frame.side;
    find('[data-tilt]').value=frame.angle*180/Math.PI;
    submit.disabled=false;
    submit.textContent='Подобрать лицо';
    display();
  }
  async function analyse() {
    const id=++revision;
    busy=true;
    submit.disabled=true;
    message.textContent='Определяем черты лица…';
    try {
      const match=await fitPortrait(image,frame);
      if(id!==revision) return;
      result=match;
      find('.portrait-crop').hidden=find('.portrait-manual').hidden=true;
      find('.portrait-comparison').hidden=find('.portrait-options').hidden=false;
      paintCrop(find('[data-source]'),image,frame);
      for(const field of ['skin','hairColor']) {
        const color=result.colors[field];
        find(`[data-sample="${field}"]`).style.background=color||'transparent';
        const copy=find(`[data-copy="${field}"]`);
        if(copy.disabled && color) copy.checked=true;
        copy.disabled=!color;
        if(!color) copy.checked=false;
      }
      message.textContent='Строим объёмную модель…';
      angle=0;
      view=createFigureView(model,{
        zoom:'face',
        onFrame(){ message.textContent=''; },
        onError(){ message.textContent='Не удалось показать лицо. Проверьте загрузку модели.'; },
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
  crop.onpointerdown=e=>{
    if(busy) return;
    drag={x:frame.x,y:frame.y,left:e.clientX,top:e.clientY};
    crop.setPointerCapture(e.pointerId);
  };
  crop.onpointermove=e=>{
    if(!drag || busy) return;
    const a=frame.angle,k=frame.side/crop.clientWidth;
    const dx=e.clientX-drag.left,dy=e.clientY-drag.top;
    frame.x=Math.max(0,Math.min(image.width,drag.x-k*(dx*Math.cos(a)-dy*Math.sin(a))));
    frame.y=Math.max(0,Math.min(image.height,drag.y-k*(dy*Math.cos(a)+dx*Math.sin(a))));
    display();
  };
  crop.onlostpointercapture=()=>{drag=null;};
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
  find('[data-scale]').oninput=e=>{
    if(!busy) {frame.side=getSide()/Number(e.target.value);display();}
  };
  find('[data-tilt]').oninput=e=>{
    if(!busy) {frame.angle=Number(e.target.value)*Math.PI/180;display();}
  };
  for (const check of sh.el.querySelectorAll('[data-copy]')) check.onchange=redraw;
  find('[data-adjust-crop]').onclick=()=>manual();
  submit.onclick=()=>{
    if(busy) return;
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
      const found=await locatePortrait(image);
      if(!sh.el.isConnected) return;
      frame=found||{x:image.width/2,y:image.height/2,side:getSide(),angle:0};
      if(found) await analyse();
      else manual('Лицо не найдено автоматически. Выделите его вручную.');
    } catch {
      message.textContent=image.width?'Не удалось загрузить модель распознавания. Повторите после загрузки приложения.':
        'Не удалось прочитать снимок. Попробуйте фото JPEG, WebP или PNG.';
    }
  }
  begin();
  return sh;
}
