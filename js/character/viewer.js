import { resolvedCharacter, recentFigureMeasures, figureMeasurements } from '../character.js';
import { state } from '../store.js';
import { storedPortrait } from '../photos.js';
import { isoDate } from '../utils.js';
import { decodePortrait } from './portrait.js';
import { makeAthlete, paintAthlete, studioCamera, comparisonCamera } from './scene.js';
import { paintMeasurement } from './tape.js';
import { pickMeasurement } from './picking.js';

export function ownerMeasurements(until=isoDate()) {
  return recentFigureMeasures(state.settings,state.measurements,until);
}

export function portraitSlot(source) {
  return source==='free'?'freePortrait':'portrait';
}

// One controller per visible canvas. Coalesce rapid slider and pointer changes.
// Only rebuild the mesh when shape, accessories or the source face change.
export function createFigureView(canvas,options={}) {
  const view={angle:options.angle||0,zoom:options.zoom||'body',heat:options.heat||null};
  let scene,comparison,half,camera,meshKey,meshRecord,frame,queued;
  let revision=0,stopped=false,loading=0;
  function paintComparison(ratio) {
    if(!half) half=document.createElement('canvas');
    const margin=Math.round(45*ratio);
    const w=Math.floor(canvas.width/2),h=Math.max(1,canvas.height-margin*2);
    if(half.width!==w || half.height!==h) {half.width=w;half.height=h;}
    const camera=comparisonCamera(half,scene,comparison,view);
    const ctx=canvas.getContext('2d');
    ctx.clearRect(0,0,canvas.width,canvas.height);
    for(const person of [scene,comparison]) {
      paintAthlete(half,person,view,camera);
      paintMeasurement(half,person,camera,ratio);
      ctx.drawImage(half,person===scene?0:w,margin);
    }
    canvas.dataset.renderer=half.dataset.renderer;
    return camera;
  }
  function paint() {
    if(!canvas.isConnected || stopped || !scene) return;
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w || !h) return;
    const ratio=Math.min(2.5,Math.max(1.6,window.devicePixelRatio || 1),1450/Math.max(w,h));
    const width=Math.round(w*ratio),height=Math.round(h*ratio);
    if(canvas.width!==width || canvas.height!==height) {
      canvas.width=width;
      canvas.height=height;
    }
    let handle;
    if(comparison) camera=paintComparison(ratio);
    else {
      camera=studioCamera(canvas,scene,view);
      paintAthlete(canvas,scene,view,camera);
      if(view.measure) handle=paintMeasurement(canvas,scene,camera);
    }
    canvas.dataset.ready='true';
    canvas.setAttribute('aria-busy','false');
    options.onFrame?.(scene,view,camera,comparison,handle);
  }
  async function render() {
    frame=0;
    if(stopped || !canvas.isConnected) return;
    const task=queued, id=revision;
    queued=null;
    if(!task && loading===id && id!==0) return;
    try {
      if(task) {
        loading=id;
        const {c,profile,record,other}=task;
        const key=JSON.stringify([c.model,c.build,c.hair,c.glasses,c.features,c.faceType,c.shoes,
          c.likeness,c.muscularity,c.bellyCurve,c.mirrorHair,c.hairReveal,c.hairVolume,c.hairLength,
          figureMeasurements(c,profile),other && figureMeasurements(c,other)]);
        if(!scene || meshKey!==key || meshRecord!==record) {
          const face=record ? await decodePortrait(record).catch(()=>null) : null;
          if(stopped || id!==revision || !canvas.isConnected) return;
          const next=await makeAthlete(c,profile,face);
          if(stopped || id!==revision || !canvas.isConnected) return;
          const second=other?await makeAthlete(c,other,face):null;
          if(stopped || id!==revision || !canvas.isConnected) return;
          scene=next;
          comparison=second;
          if(!second) half=null;
          meshKey=key;
          meshRecord=record;
          if(record && !face) options.onPortraitError?.();
        } else {
          scene.c=c;
          if(comparison) comparison.c=resolvedCharacter(c,other);
        }
      }
      loading=0;
      paint();
    } catch (error) {
      if(stopped || id!==revision || !canvas.isConnected) return;
      loading=0;
      canvas.dataset.ready='error';
      canvas.setAttribute('aria-busy','false');
      options.onError?.(error);
    }
  }
  function schedule() {
    if(!frame && !stopped) frame=requestAnimationFrame(render);
  }
  function set(raw,profile,record,other=null) {
    const c=resolvedCharacter(raw,profile);
    revision++;
    queued={c,profile,record:c.usePortrait?record:null,other};
    canvas.setAttribute('aria-busy','true');
    schedule();
  }
  function stop() {
    stopped=true;
    observer?.disconnect();
    cancelAnimationFrame(frame);
    scene=comparison=half=meshRecord=queued=null;
  }
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(()=>{
    if(!canvas.isConnected) stop();
    else schedule();
  }):null;
  observer?.observe(canvas);
  function update(patch) {
    Object.assign(view,patch);
    canvas.setAttribute('aria-busy','true');
    schedule();
  }
  function pick(x,y) {
    if(!camera || !scene || view.zoom==='face' || canvas.getAttribute('aria-busy')==='true') return null;
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!comparison) return pickMeasurement(scene,camera,w,h,x,y);
    const right=x>w*.5, height=half.height*h/canvas.height;
    return pickMeasurement(right?comparison:scene,camera,w*.5,height,x-(right?w*.5:0),y-.5*(h-height));
  }
  return {set,stop,update,pick};
}

export function mountSavedFigure(canvas,options={}) {
  const c=state.settings.character;
  if(!c || !canvas) return null;
  const controller=createFigureView(canvas,options);
  const profile=c.source==='free'?{}:ownerMeasurements();
  controller.set(c,profile,storedPortrait(state[portraitSlot(c.source)]));
  return controller;
}
