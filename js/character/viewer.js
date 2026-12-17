import { resolvedCharacter, recentFigureMeasures, figureMeasurements } from '../character.js';
import { state } from '../store.js';
import { storedPortrait } from '../photos.js';
import { isoDate } from '../utils.js';
import { decodePortrait } from './portrait.js';
import { makeAthlete, paintAthlete, studioCamera, comparisonCamera } from './scene.js';
import { releaseComparison } from './studio-gl.js';
import { paintMeasurement } from './tape.js';
import { pickMeasurement } from './picking.js';

export function ownerMeasurements(until=isoDate()) {
  return recentFigureMeasures(state.settings,state.measurements,until);
}

export function portraitSlot(source) {
  return source==='free'?'freePortrait':'portrait';
}

export function positionFigureFloor(stage,canvas,scene,camera) {
  const sole=scene.c.shoes==='bare'?0:scene.c.model==='m'?1.5:1;
  stage.style.setProperty('--floor',(50+100*(camera.center+sole)/camera.span)+'%');
  stage.style.setProperty('--floor-width',Math.min(74,54*scene.sizes.height/camera.span*canvas.height/canvas.width)+'%');
}

function sceneRequest(raw,profile,record) {
  const c=resolvedCharacter(raw,profile);
  const key=JSON.stringify([c.model,c.build,c.hair,c.glasses,c.features,c.faceType,c.shoes,
    c.likeness,c.muscularity,c.bellyCurve,c.mirrorHair,c.hairReveal,c.hairVolume,c.hairLength,
    figureMeasurements(c,profile)]);
  return {c,profile,record:c.usePortrait?record:null,key};
}

// One controller per visible canvas. Coalesce rapid slider and pointer changes.
// Only rebuild the mesh when shape, accessories or the source face change.
export function createFigureView(canvas,options={}) {
  const view={angle:options.angle||0,zoom:options.zoom||'body',heat:options.heat||null};
  let scene,comparison,half,camera,frame,queued,previousLeft,faceMemo;
  let revision=0,stopped=false,loading=0;
  function paintComparison(ratio) {
    if(!half) half=document.createElement('canvas');
    const margin=Math.round(45*ratio);
    const w=Math.floor(canvas.width/2),h=Math.max(1,canvas.height-margin*2);
    if(half.width!==w || half.height!==h) {half.width=w;half.height=h;}
    const camera=comparisonCamera(half,scene,comparison,view);
    const ctx=canvas.getContext('2d');
    // The left image can stay on the canvas during a slider drag if the
    // camera, tape and materials are unchanged. Refitting the common camera
    // must still redraw both sides, even for a frozen reference figure.
    const key=JSON.stringify([camera,canvas.width,canvas.height,ratio,scene.c]);
    if(previousLeft?.key!==key || previousLeft.parts!==scene.parts) {
      paintAthlete(half,scene,view,{...camera,reference:true});
      paintMeasurement(half,scene,camera,ratio);
      ctx.clearRect(0,0,w,canvas.height);
      ctx.drawImage(half,0,margin);
      previousLeft={key,parts:scene.parts};
    }
    paintAthlete(half,comparison,view,camera);
    paintMeasurement(half,comparison,camera,ratio);
    ctx.clearRect(w,0,canvas.width-w,canvas.height);
    ctx.drawImage(half,w,margin);
    canvas.dataset.renderer=half.dataset.renderer;
    return camera;
  }
  function paint() {
    if(!canvas.isConnected || stopped || !scene) return;
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w || !h) return;
    const dpr=window.devicePixelRatio || 1;
    const ratio=options.heat
      ? Math.min(3,Math.max(2,dpr),1800/Math.max(w,h))
      : Math.min(2.5,Math.max(1.6,dpr),1450/Math.max(w,h));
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
  async function prepare(request,previous,id) {
    if(!request) return null;
    const {c,profile,key,record}=request;
    // Keep an unmodified comparison in memory while the editable figure
    // changes. Colours and muscle definition are applied at draw time.
    if(previous?.key===key && previous.record===record) return {...previous,c};
    const face=record ? await decodePortrait(record).catch(()=>null) : null;
    if(stopped || id!==revision || !canvas.isConnected) return null;
    // Do not allocate working memory for one-off profile thumbnails.
    if(previous) faceMemo??={};
    const next=await makeAthlete(c,profile,face,faceMemo);
    if(stopped || id!==revision || !canvas.isConnected) return null;
    if(record && !face) options.onPortraitError?.();
    return {...next,key,record};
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
        const {main,other}=task;
        const next=await prepare(main,!other && comparison?comparison:scene,id);
        if(!next || stopped || id!==revision || !canvas.isConnected) return;
        const second=await prepare(other,comparison||next,id);
        if(stopped || id!==revision || !canvas.isConnected) return;
        scene=next;
        comparison=second;
        if(!second) half=previousLeft=null;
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
    revision++;
    queued={main:sceneRequest(raw,profile,record),
      other:other && sceneRequest(other.c,other.profile,other.record)};
    canvas.setAttribute('aria-busy','true');
    schedule();
  }
  function stop() {
    stopped=true;
    observer?.disconnect();
    cancelAnimationFrame(frame);
    if(comparison) releaseComparison();
    scene=comparison=half=queued=previousLeft=faceMemo=null;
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
