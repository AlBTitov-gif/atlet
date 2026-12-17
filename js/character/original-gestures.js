import { originalHit } from './original-canvas.js';

// Both the editor and Progress use the same eight stops. The comparison
// plate rotates with the current one but cannot open or change a reading.
export function originalGestures(stage,canvas,{current,rotate,select}) {
  let drag=null,point=null,interaction=0;
  const frame=n=>((n%8)+8)%8;
  stage.addEventListener('keydown',e=>{
    if(e.target!==stage || (e.key!=='ArrowLeft' && e.key!=='ArrowRight')) return;
    e.preventDefault();
    rotate(frame(current()+(e.key==='ArrowRight'?1:-1)));
  });
  stage.addEventListener('pointerdown',e=>{
    interaction++;
    point=null;
    if(drag) {drag.tap=false;return;}
    if(!e.isPrimary || e.button!==0 || e.target.closest('figcaption,button,select')) return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,start:current(),time:e.timeStamp,tap:e.target===canvas};
    stage.setPointerCapture?.(e.pointerId);
    stage.style.cursor='grabbing';
  });
  const moved=e=>Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>7;
  stage.addEventListener('pointermove',e=>{
    if(!drag || drag.id!==e.pointerId) return;
    if(moved(e)) drag.tap=false;
    const steps=Math.round((drag.x-e.clientX)/Math.max(38,stage.clientWidth*.17));
    const next=frame(drag.start+steps);
    if(next!==current()) rotate(next);
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture']) stage.addEventListener(name,e=>{
    if(!drag || drag.id!==e.pointerId) return;
    const tap=name==='pointerup' && drag.tap && !moved(e) && e.timeStamp-drag.time<600;
    drag=null;
    stage.style.cursor='';
    if(!tap || !select || stage.closest('dialog') || canvas.getAttribute('aria-busy')==='true') return;
    point={x:e.clientX,y:e.clientY,time:e.timeStamp};
  });
  // Wait for the browser's click before opening a sheet. On touchscreens a
  // sheet opened on pointerup would receive that click on its own backdrop.
  stage.addEventListener('click',async e=>{
    const tap=point;
    point=null;
    if(!tap || e.timeStamp-tap.time>750 || Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>8) return;
    if(Number(canvas.dataset.originalView)!==current()*45) return;
    const id=interaction;
    const hit=await originalHit(canvas,tap.x,tap.y).catch(()=>null);
    if(hit && id===interaction && canvas.isConnected && !stage.closest('dialog')) select(hit);
  });
}
