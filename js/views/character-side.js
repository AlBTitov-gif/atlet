import { sheet } from '../ui.js';
import { createFigureView } from '../character/viewer.js';
import { traceSide,measureSide } from '../character/profile-fit.js';
import { paintCrop,decodePortrait,locateSide } from '../character/portrait.js';

// Only the frontal record and the fitted distances can leave this sheet.
// The side image, traced contour and editable markers are local to it.
export function previewSidePhoto(file,c,profile,record,accept) {
  const labels=['Зрачок','Кончик носа','Выступ подбородка','Переносица','Спинка носа','Верхняя губа','Нижняя губа'];
  const prompts=['Коснитесь центра зрачка','Отметьте кончик носа','Отметьте самую выступающую точку подбородка'];
  const src=document.createElement('canvas'), link=URL.createObjectURL(file);
  let img=new Image(),points=[],frame,focus=0,drag,viewer,angle,newRecord,fit,frontData;
  let automatic=null,recognizing=false;
  const history=[];
  const sh=sheet({
    title:'Фото в профиль',id:'character-side',
    body:`<div class="portrait-message" role="status" data-side-note>Открываем снимок…</div>
      <button class="look-link" data-side-skip hidden>Перейти к ручной разметке</button>
      <div data-side-editor hidden>
        <canvas tabindex="0" aria-label="Точки лица. Перемещайте их пальцем или стрелками." data-side-image width="860" height="860"></canvas>
        <div class="portrait-tools">
          <button data-side-back>Отменить</button>
          <button data-side-auto hidden>Вернуть авто</button>
          <button data-side-reset>Сначала</button>
        </div>
        <label class="look-date" data-side-focus hidden>Точка<select aria-label="Выберите точку">
          ${labels.map((v,i)=>`<option value="${i}">${v}</option>`).join('')}
        </select></label>
        <p data-side-help>Проведите пальцем по снимку для точной установки. Нужен крупный план строго сбоку, голова прямо.</p>
      </div>
      <div data-side-compare hidden>
        <div class="portrait-comparison">
          <figure><canvas data-side-source width="512" height="512"></canvas><figcaption>Снимок</figcaption></figure>
          <figure><canvas data-side-model role="img" aria-label="Уточнённая модель в профиль"></canvas><figcaption>3D-модель</figcaption></figure>
        </div>
        <div class="portrait-tools" role="group" aria-label="Сравнить форму">
          <button data-side-before>До уточнения</button>
          <button data-side-after>Сейчас</button>
        </div>
        <button class="look-link" data-side-edit>Поправить точки</button>
        <p>Показано при сходстве 100%. После применения его можно изменить.</p>
      </div>
      <p>Приложение сохранит только пропорции лица. Снимок сбоку в дневник не попадёт.</p>`,
    foot:'<button class="btn btn--soft" data-close>Отмена</button><button class="btn btn--primary" data-side-next disabled>Сравнить</button>',
    onClose(){
      recognizing=false;
      viewer?.stop();
      URL.revokeObjectURL(link);
      img.close?.();
      img.removeAttribute?.('src');
      src.width=0;
    },
  });
  const find=q=>sh.el.querySelector(q);
  const editor=find('[data-side-editor]'),compare=find('[data-side-compare]');
  const canvas=find('[data-side-image]'),ctx=canvas.getContext('2d');
  const note=find('[data-side-note]'),next=find('[data-side-next]');
  const choose=find('[data-side-focus]'),select=choose.querySelector('select');
  const back=find('[data-side-back]'),reset=find('[data-side-reset]');
  const restore=find('[data-side-auto]'),manual=find('[data-side-skip]');
  function snapshot() {
    return {points:points.map(p=>({...p})),frame:{...frame},focus};
  }
  function remember(mark) {
    history.push(mark);
    if(history.length>32) history.shift();
  }
  function paint() {
    paintCrop(canvas,src,frame);
    const scale=canvas.width/frame.side;
    const displayed=points.map(p=>({x:(p.x-frame.x)*scale+430,y:(p.y-frame.y)*scale+430}));
    if(points.length===7) {
      ctx.beginPath();
      for(const i of [3,4,1,5,6,2]) ctx.lineTo(displayed[i].x,displayed[i].y);
      ctx.strokeStyle='#e7fcffaa';
      ctx.lineWidth=3;
      ctx.setLineDash([6,7]); ctx.stroke(); ctx.setLineDash([]);
    }
    displayed.forEach(({x,y},i)=>{
      const active=focus===i;
      ctx.beginPath(); ctx.arc(x,y,active?16:11,0,Math.PI*2);
      ctx.strokeStyle='#121821'; ctx.lineWidth=6; ctx.stroke();
      ctx.fillStyle=active?'#cefa49':'#fff'; ctx.fill();
      ctx.beginPath(); ctx.arc(x,y,4,0,Math.PI*2); ctx.fillStyle='#111721'; ctx.fill();
    });
    if(!drag) return;
    const p=points[focus],cx=displayed[focus].x<430?718:142,cy=137;
    ctx.save();ctx.beginPath();ctx.arc(cx,cy,116,0,Math.PI*2);ctx.clip();
    ctx.fillStyle='#283244'; ctx.fill();
    const d=95/scale;
    ctx.drawImage(src,p.x-d/2,p.y-d/2,d,d,cx-116,cy-116,232,232);
    ctx.strokeStyle='white';ctx.lineWidth=4;ctx.stroke();
    ctx.beginPath();ctx.arc(cx,cy,10,0,Math.PI*2);ctx.strokeStyle='#141922';ctx.lineWidth=7;ctx.stroke();
    ctx.strokeStyle='#cefa49';ctx.lineWidth=4;ctx.stroke();
    ctx.restore();
  }
  function refreshMarks(error) {
    const complete=points.length===7;
    choose.hidden=!complete;
    back.disabled=!history.length;
    restore.hidden=!automatic;
    restore.disabled=!!automatic && points.length===7 && points.every((p,i)=>p.x===automatic[i].x && p.y===automatic[i].y);
    reset.disabled=!points.length;
    reset.textContent=automatic && complete?'Вручную':'Сначала';
    next.disabled=!measureSide(points);
    select.value=String(focus);
    const instruction=automatic && restore.disabled?'Все 7 точек расставлены автоматически':'Проверьте контур носа, губ и подбородка';
    note.textContent=error || (complete?(next.disabled?'Проверьте положение точек от глаза до подбородка':instruction):
      (points.length+1)+' из 3 · '+prompts[points.length]);
    find('[data-side-help]').textContent=complete?'Проверьте зрачок и контур лица. Если всё верно, нажмите «Сравнить». Любую точку можно перетащить или сдвинуть стрелками.':
      'Коснитесь нужного места и двигайте палец для точной установки. Для снимка держите голову ровно.';
    paint();
  }
  function fullFrame() {
    frame={x:src.width/2,y:src.height/2,side:Math.max(src.width,src.height),angle:0};
  }
  function focusFace(marks) {
    points=marks.map(p=>({...p}));
    const [eye,tip,chin]=points;
    const span=chin.y-eye.y;
    frame={x:(eye.x+tip.x)/2,y:eye.y+.43*span,side:1.55*span,angle:0};
    focus=0;
  }
  function finish() {
    if(!drag) return;
    const {prior,added,before:origin}=drag;
    drag=null;
    if(points.length===3) {
      const proposed=traceSide(src.getContext('2d').getImageData(0,0,src.width,src.height),points);
      if(!proposed) {
        points.pop();focus=1;
        return refreshMarks('Не удалось определить профиль. Проверьте зрачок, кончик носа и выступ подбородка.');
      }
      focusFace(proposed);
    }
    if(added || points[focus].x!==origin.x || points[focus].y!==origin.y) remember(prior);
    refreshMarks();
  }
  function location(e) {
    const rect=canvas.getBoundingClientRect();
    const x=frame.x+frame.side*((e.clientX-rect.left)/rect.width-.5);
    const y=frame.y+frame.side*((e.clientY-rect.top)/rect.height-.5);
    return {x:Math.min(src.width-1,Math.max(0,x)),y:Math.min(src.height-1,Math.max(0,y))};
  }
  canvas.onpointerdown=e=>{
    if(drag || e.button!==0) return;
    const prior=snapshot(),p=location(e);
    const added=points.length<3;
    if(added) {focus=points.length;points.push(p);}
    else {
      const dist=points.map(q=>Math.hypot(p.x-q.x,p.y-q.y));
      const nearest=Math.min(...dist);
      if(nearest>frame.side*.1) return;
      focus=dist.indexOf(nearest);
    }
    drag={id:e.pointerId,added,before:points[focus],start:p,prior};
    canvas.setPointerCapture(e.pointerId);
    select.value=String(focus);
    paint();
  };
  canvas.onpointermove=e=>{
    if(!drag || drag.id!==e.pointerId) return;
    const p=location(e),{before,start}=drag;
    points[focus]={x:Math.max(0,Math.min(src.width-1,before.x+p.x-start.x)),
      y:Math.max(0,Math.min(src.height-1,before.y+p.y-start.y))};
    paint();
  };
  canvas.onpointerup=e=>{if(drag?.id===e.pointerId) finish();};
  canvas.onpointercancel=canvas.onlostpointercapture=e=>{
    if(drag?.id!==e.pointerId) return;
    if(drag.added) points.pop(); else points[focus]=drag.before;
    focus=Math.min(focus,Math.max(0,points.length-1));
    drag=null;
    refreshMarks();
  };
  canvas.onkeydown=e=>{
    if(!points.length || !['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    if(!e.repeat) remember(snapshot());
    const p=points[focus],step=frame.side/500;
    p.x=Math.min(src.width-1,Math.max(0,p.x+step*((e.key==='ArrowRight')-(e.key==='ArrowLeft'))));
    p.y=Math.min(src.height-1,Math.max(0,p.y+step*((e.key==='ArrowDown')-(e.key==='ArrowUp'))));
    refreshMarks();
  };
  select.onchange=()=>{focus=Number(select.value);paint();canvas.focus({preventScroll:true});};
  reset.onclick=()=>{
    remember(snapshot());
    points=[];focus=0;fullFrame();refreshMarks();
  };
  restore.onclick=()=>{
    remember(snapshot());
    focusFace(automatic);
    refreshMarks();
  };
  back.onclick=()=>{
    if(!history.length) return;
    ({points,frame,focus}=history.pop());
    refreshMarks();
  };
  function showEditor(message='') {
    viewer?.stop();
    viewer=null;
    compare.hidden=true;
    editor.hidden=false;
    next.textContent='Сравнить';
    refreshMarks(message);
  }
  find('[data-side-edit]').onclick=()=>showEditor();
  manual.onclick=()=>{
    recognizing=false;
    manual.hidden=true;
    showEditor();
  };
  const before=find('[data-side-before]'),after=find('[data-side-after]');
  function compareShape(previous) {
    before.setAttribute('aria-pressed',String(previous));
    after.setAttribute('aria-pressed',String(!previous));
    next.disabled=true;
    viewer.set({...c,likeness:100},profile,previous?record:newRecord);
  }
  before.onclick=()=>compareShape(true);
  after.onclick=()=>compareShape(false);
  next.onclick=()=>{
    if(next.disabled) return;
    if(!compare.hidden) {
      accept(newRecord,angle);
      return sh.close();
    }
    const side=measureSide(points);
    if(!side) return;
    const [eye,tip,chin]=points,dir=Math.sign(tip.x-eye.x),span=chin.y-eye.y;
    angle=dir<0?90:270;
    newRecord={data:frontData,fit:{...fit,side}};
    editor.hidden=true;
    compare.hidden=false;
    next.disabled=true;
    next.textContent='Применить';
    note.textContent='Уточняем форму лица…';
    find('.sheet__body').scrollTop=0;
    const cropSpan=span*(c.model==='m'?1.83:2.04);
    paintCrop(find('[data-side-source]'),src,{x:eye.x-dir*.11*cropSpan,y:eye.y+.23*cropSpan,side:cropSpan,angle:0});
    const model=find('[data-side-model]');
    let failed=false;
    function fail() {
      failed=true;
      note.textContent='Не удалось построить лицо. Проверьте снимок и повторите.';
      next.disabled=true;
    }
    viewer=createFigureView(model,{angle,zoom:'face',onFrame(){
      if(failed) return;
      const previous=before.getAttribute('aria-pressed')==='true';
      note.textContent=previous?'Профиль до уточнения':'Сравните профиль с фотографией';
      next.disabled=previous;
    },onError:fail,onPortraitError:fail});
    viewer.update({lens:{x:.5+dir*.19,y:.54,scale:1.8}});
    compareShape(false);
  };
  async function load() {
    try {
      if(typeof createImageBitmap==='function') {
        try { img=await createImageBitmap(file); } catch { /* Try native decode below. */ }
      }
      if(!sh.el.isConnected) {img.close?.();return;}
      if(img instanceof Image) {img.src=link;await img.decode();}
      const front=await decodePortrait(record);
      if(!sh.el.isConnected) return;
      fit={points:front.points,tone:front.tone};
      // A legacy portrait without landmarks was re-centred by decodePortrait.
      // Keep that same coordinate frame with its newly saved points.
      frontData=record.fit ? record.data : front.image.toDataURL('image/jpeg',.92);
      const scale=Math.min(1,1440/Math.max(img.width,img.height));
      src.width=Math.round(img.width*scale);
      src.height=Math.round(img.height*scale);
      src.getContext('2d',{willReadFrequently:true}).drawImage(img,0,0,src.width,src.height);
      fullFrame();
      recognizing=true;
      note.textContent='Ищем точки лица на устройстве…';
      manual.hidden=false;
      const active=()=>recognizing && sh.el.isConnected;
      const marks=await locateSide(src,active).catch(()=>null);
      if(!active()) return;
      recognizing=false;
      manual.hidden=true;
      if(marks) {
        automatic=marks;
        focusFace(automatic);
        showEditor();
      } else {
        showEditor('Профиль не распознан. Укажите центр зрачка или выберите другое фото.');
      }
    } catch { note.textContent='Не удалось прочитать фото. Попробуйте снимок JPEG, WebP или PNG.'; }
  }
  load();
  return sh;
}
