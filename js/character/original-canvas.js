import { womanView,womanPick } from './women.js';
import { anatomyImage,muscleLayers,MASK_PRIORITY } from '../anatomy-regions.js';
import { profileArmCoverage } from './original.js';
import { drawHeadwear } from './original-style.js';
import { originalLook } from './original-look.js';
import { originalAppearance,originalInk } from './original-colors.js';
import { originalContours } from './original-contours.js';

// Keep the old 480 × 800 artwork at native resolution. Reuse decoded plates
// but never read back the canvas that was already changed by another edit.
const plateAssets=new Map();
const plateJobs=new WeakMap();
const originalW=480, originalH=800;
function originalCanvas() {
  const c=document.createElement('canvas');
  c.width=originalW;c.height=originalH;
  return c;
}
async function loadPlateAsset(id) {
  if(plateAssets.has(id)) return plateAssets.get(id);
  const pending=(async()=>{
    const image=new Image();
    const variable=id.endsWith('.png')?getComputedStyle(document.documentElement)
      .getPropertyValue('--anatomy-'+id.slice(0,-4)).trim():'';
    image.src=variable?variable.replace(/^url\(["']?|["']?\)$/g,''):anatomyImage(id);
    await image.decode();
    return image;
  })();
  plateAssets.set(id,pending);
  try {return await pending;} catch(error) {plateAssets.delete(id);throw error;}
}

const plateSources=new WeakMap();
function originalSource(image) {
  if(!plateSources.has(image)) {
    const ctx=originalCanvas().getContext('2d',{willReadFrequently:true});
    ctx.drawImage(image,0,0);
    plateSources.set(image,ctx.getImageData(0,0,originalW,originalH).data);
  }
  return plateSources.get(image);
}

// Priority and split contours are the same as the original eight-view map.
// Cache the winning muscle at each pixel. This prevents a different colour
// from showing through a neighbouring mask.
const plateMaps=new Map();
async function originalMap(angle,number) {
  if(plateMaps.has(angle)) return plateMaps.get(angle);
  const pending=buildOriginalMap(angle,number);
  plateMaps.set(angle,pending);
  try {return await pending;} catch(error) {plateMaps.delete(angle);throw error;}
}
async function buildOriginalMap(angle,number) {
  const layers=muscleLayers(angle);
  const order=MASK_PRIORITY;
  const names=order.map(key=>number+'-'+key+'.png');
  const [body,images]=await Promise.all([loadPlateAsset(number+'-body.webp'),Promise.all(names.map(loadPlateAsset))]);
  // Keep a compact two-byte-per-pixel index, not 72 decoded mask bitmaps.
  for(const name of names) plateAssets.delete(name);
  const ctx=originalCanvas().getContext('2d',{willReadFrequently:true});
  const count=originalW*originalH;
  const zone=new Uint8Array(count),opacity=new Uint8Array(count);
  const keys=[''];
  for(let i=0;i<order.length;i++) {
    for(const layer of layers.filter(l=>l.mask===order[i])) {
      ctx.clearRect(0,0,originalW,originalH);
      ctx.save();
      if(layer.contour) {
        ctx.beginPath();
        if(layer.inverse) ctx.rect(0,0,originalW,originalH);
        for(const [j,[x,y]] of layer.contour.entries()) j?ctx.lineTo(x,y):ctx.moveTo(x,y);
        ctx.closePath();ctx.clip('evenodd');
      }
      ctx.drawImage(images[i],0,0,originalW,originalH);
      ctx.restore();
      const pixels=ctx.getImageData(0,0,originalW,originalH).data;
      const key=keys.push(layer.muscle)-1;
      for(let j=0;j<count;j++) {
        const a=pixels[j*4+3];
        if(a && !zone[j]) {zone[j]=key;opacity[j]=a;}
      }
    }
  }
  return calibrateOriginalMap(originalSource(body),{zone,opacity,keys},angle);
}

// Only the newly decoded map is writable. Keep the source pixels and
// the shared layer list intact so a repeat render is identical.
export function calibrateOriginalMap(source,map,angle) {
  const {zone,opacity,keys}=map;
  finishSkinMask(source,zone,opacity,angle);
  if(angle===90 || angle===270) refineProfile(source,zone,opacity,keys,angle===270);
  originalContours(source,zone,opacity,keys,angle);
  return map;
}

// In both profiles the near arm covers the trunk and part of the thigh.
// Correct coarse masks that cross the arm outline.
function refineProfile(source,zone,opacity,keys,mirrored) {
  const index=name=>keys.indexOf(name);
  const front=index('biceps'),back=index('triceps'),forearm=index('forearms');
  const core=index('core'),chest=index('chest'),shoulder=index('shoulders'),spine=index('back');
  for(let y=162;y<=439;y++) {
    const row=y*originalW;
    for(let x=188;x<=303;x++) {
      const i=row+(mirrored?originalW-1-x:x);
      const k=zone[i],a=profileArmCoverage(x,y);
      const skin=source[i*4]>48 && source[i*4]-source[i*4+2]>=15;
      if(!k && !skin) continue;
      // A sloping fold at the elbow separates the triceps from the
      // forearm. The shoulder cap follows the curved edge of the deltoid.
      const cap=195-21*((x-251)/31)**2;
      if(y<199 && x>=216 && x<=290 && skin && (y<cap || k===shoulder)) {
        const name=y<=cap?shoulder:x<235?chest:x<262?front:back;
        zone[i]=name;opacity[i]=255;
      } else if(skin && y<=208 && x>=277 && k!==shoulder) {
        const boundary=171+.67*(x-277)+.016*(x-277)**2;
        zone[i]=y<boundary?spine:back;
        opacity[i]=255;
      } else if(y>=351+.16*(x-236)) {
        if(a>.01 || k===forearm || keys[k]==='glutes') {
          zone[i]=0;opacity[i]=0;
        }
      } else if((a>.12 && k!==shoulder) || (skin && x>271 && y>=202 && y<=313)) {
        const t=Math.max(0,Math.min(1,(x-249)/35));
        const elbow=258+11*t*t*(3-2*t)-3*Math.sin(Math.PI*t);
        const split=264-9*Math.max(0,Math.min(1,(y-222)/36));
        zone[i]=y>=elbow?forearm:x<split?front:back;
        opacity[i]=skin && x>271?255:Math.round(a*255);
      } else if(k!==shoulder && x<254) {
        const belt=321-(x-235)*.213;
        if(x<240 && y<218-.014*(x-208)**2) {
          zone[i]=chest;opacity[i]=255;
        } else if(y>=196 && y<belt) {
          zone[i]=core;opacity[i]=255;
        } else if(y>=belt) {
          zone[i]=0;opacity[i]=0;
        }
      } else if(y>=220 && (k===forearm || k===back || k===front || y>=311 && keys[k]==='glutes')) {
        const flank=y<321-(x-235)*.213 || y<318 && skin;
        zone[i]=flank?core:0;opacity[i]=flank?255:0;
      }
    }
  }
}

// Stop the paint at a slanted wrist line and above each bare foot.
// Coordinates are on the original illustrations.
const ankleCenters=[[165,305],[195,307],null,[196,314],[168,312]];
const wristLines=[[68,405,354,.52],[110,384,353,.54],null,[96,400,351,.5],[68,412,358,.5]];
function paintLimit(angle,x,y) {
  const view=Math.min(angle,360-angle)/45;
  if(angle>180) x=originalW-1-x;
  if(y<114 || y>694) return 0;
  if(y>=680) {
    const axis=view===2?262:ankleCenters[view][x<238?0:1];
    const tilt=view===2?.18:x<238?-.23:.23;
    const end=(view===3?691:689)+tilt*(x-axis);
    return Math.max(0,Math.min(1,end+.75-y));
  }
  if(y<325 || y>=441) return 1;
  if(view===2) {
    const end=351+.16*(x-236);
    if(y>=end && (y<=425 || profileArmCoverage(x,y)>.01)) return 0;
    return 1;
  }
  if(x>149 && x<330) return y>=336 && y<=417?0:1;
  const [left,right,h,tilt]=wristLines[view];
  const cut=h+Math.min(10,tilt*(x<240?x-left:right-x));
  return Math.min(1,Math.max(0,cut+1-y));
}

// Preserve a quiet area over each kneecap. The old holes were jagged
// and touched the silhouette. Both knees now have a continuous rim.
function kneeTint(x,y,view) {
  if(view>1 || y<502 || y>558) return 1;
  const a=x<237;
  const t=(y-529)/23;
  const center=view===0?(a?182-3*t:291+3*t):(a?195+2*t:288+4*t);
  const radius=(view===0?14:12)*(1-.18*t);
  const d=((x-center)/radius)**2+t*t;
  const f=Math.max(0,Math.min(1,(d-.06)/1.16));
  return .37+.63*f*f*(3-2*f);
}

// The legacy masks sometimes stop a few pixels before a neighbouring
// muscle. Grow labels only through visible skin, never across clothing,
// air, a hand or a foot. This is done once per direction.
function finishSkinMask(source,zone,opacity,angle) {
  const w=originalW;
  const holes=new Uint8Array(zone.length),queue=[];
  const view=Math.min(angle,360-angle)/45;
  for(let y=0;y<originalH;y++) for(let x=0;x<w;x++) {
    const i=y*w+x, k=i*4;
    const limit=paintLimit(angle,x,y);
    if(!limit) {zone[i]=0;opacity[i]=0;continue;}
    if(y<142 || source[k]<49 || source[k]-source[k+2]<15) continue;
    if(!zone[i]) {
      if(view===2 && y>=327 && y<427) continue;
      holes[i]=1;
    }
    const xx=angle>180?w-1-x:x;
    opacity[i]=Math.round(255*limit*kneeTint(xx,y,view));
  }
  const offsets=[-w,w,-1,1];
  for(let i=w;i<zone.length-w;i++) if(holes[i]) {
    for(const d of offsets) if(zone[i+d] && !holes[i+d]) {
      zone[i]=zone[i+d];queue.push(i);break;
    }
  }
  for(let j=0;j<queue.length;j++) {
    const i=queue[j];
    for(const d of offsets) if(holes[i+d] && !zone[i+d]) {
      zone[i+d]=zone[i];
      queue.push(i+d);
    }
  }
}

// Composition is synchronous. Reuse two scratch canvases even while
// changing the preview. Only the finished, independent ImageData is retained.
let tintTools;
function originalTint(source,map,heat,bare,customSkin) {
  const {zone,opacity,keys}=map;
  const palette=keys.map(key=>{
    const tint=heat[key];
    return tint?[...tint.color.match(/\d+/g).map(Number),Number(tint.opacity)]:null;
  });
  if(!tintTools) {
    const ctx=originalCanvas().getContext('2d',{willReadFrequently:true});
    const coat=originalCanvas().getContext('2d');
    tintTools={ctx,coat,ink:ctx.createImageData(originalW,originalH)};
  }
  const {ctx,coat,ink}=tintTools;
  ink.data.fill(0);
  for(let i=0,k=0;i<zone.length;i++,k+=4) {
    const color=palette[zone[i]];
    // Sample the neutral light here. A warm garment or a darker skin
    // must not change where a muscle starts or how its colour is scaled.
    const warmth=bare[k]-bare[k+2];
    if(!color || bare[k]<43 || warmth<9) continue;
    ink.data[k]=color[0];ink.data[k+1]=color[1];ink.data[k+2]=color[2];
    ink.data[k+3]=originalInk(i,opacity[i],customSkin)*color[3]*Math.min(1,(bare[k]-42)/34,(warmth-8)/15);
  }
  coat.putImageData(ink,0,0);
  ctx.putImageData(new ImageData(source,originalW,originalH),0,0);
  ctx.globalCompositeOperation='color';
  ctx.drawImage(coat.canvas,0,0);
  return ctx.getImageData(0,0,originalW,originalH).data;
}

// Only appearance and lighting vary. No diary or body data enters rendering.
export async function drawOriginal(canvas,settings,frame,heat=null,portrait=false) {
  const model=settings?.model==='f'?'f':'m';
  const look=originalLook(settings?.look,model);
  const closeup=portrait && model==='f';
  const styleKey=JSON.stringify([model,look,closeup]);
  let job=plateJobs.get(canvas);
  if(!job || job.styleKey!==styleKey) {
    job={styleKey,views:new Map(),sequence:0};
    plateJobs.set(canvas,job);
  }
  const id=++job.sequence;
  const stale=()=>plateJobs.get(canvas)!==job || job.sequence!==id;
  const angle=45*frame, number=String(angle).padStart(3,'0');
  const key=number+JSON.stringify(heat);
  let view=job.views.get(key);
  if(view) job.views.delete(key);
  else {
    try {
      if(model==='f') {
        view=await womanView(frame,look,heat,closeup);
        if(stale())return false;
      } else {
        const [image,map]=await Promise.all([loadPlateAsset(number+'-body.webp'),heat?originalMap(angle,number):null]);
        if(stale()) return false;
        const source=originalSource(image);
        const styled=originalAppearance(source,source,frame,look,map,heat);
        const pixels=map?originalTint(styled,map,heat,source,look?.skin):styled;
        view=pixels===source?image:new ImageData(pixels,originalW,originalH);
        if(look?.style || look?.glasses || look?.hat || look?.beard) {
          const ctx=originalCanvas().getContext('2d',{willReadFrequently:true});
          if(view instanceof ImageData) ctx.putImageData(view,0,0);
          else ctx.drawImage(view,0,0);
          await drawHeadwear(ctx,frame,look);
          if(stale()) return false;
          view=ctx.canvas;
        }
      }
    } catch(error) {
      if(stale()) return false;
      throw error;
    }
  }
  job.views.set(key,view);
  if(job.views.size>8) job.views.delete(job.views.keys().next().value);
  const width=closeup?view.width:originalW,height=closeup?view.height:originalH;
  if(canvas.width!==width) canvas.width=width;
  if(canvas.height!==height) canvas.height=height;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  if(view instanceof ImageData) ctx.putImageData(view,0,0);
  else ctx.drawImage(view,0,0);
  job.visible={frame,model};
  canvas.dataset.originalView=String(angle);
  return true;
}

// A tap uses the currently displayed plate. Decode colour labels on demand
// even in plain view. A later turn or style change invalidates a pending tap.
export async function originalHit(canvas,clientX,clientY) {
  const box=canvas.getBoundingClientRect();
  const scale=Math.min(box.width/originalW,box.height/originalH);
  if(!scale) return null;
  const x=Math.floor(originalW/2+(clientX-box.left-box.width/2)/scale);
  const y=Math.floor(originalH/2+(clientY-box.top-box.height/2)/scale);
  if(x<0 || x>=originalW || y<0 || y>=originalH) return null;
  const view=plateJobs.get(canvas)?.visible;
  if(!view) return null;
  const {frame,model}=view;
  if(model==='f') {
    if(!view.pick)view.pick=await womanPick(frame);
    return view===plateJobs.get(canvas)?.visible?view.pick(x,y):null;
  }
  if(y<114 || y>705)return null;
  const angle=45*frame,number=String(angle).padStart(3,'0');
  if(!view.pick) {
    const [image,map]=await Promise.all([loadPlateAsset(number+'-body.webp'),originalMap(angle,number)]);
    if(view!==plateJobs.get(canvas)?.visible) return null;
    const source=originalSource(image);
    view.pick=(x,y)=>{
      const i=y*originalW+x;
      if(i<0 || !map.zone[i] || map.opacity[i]<=20) return null;
      const j=4*i;
      if(source[j]<=55 || source[j]-source[j+2]<15) return null;
      return {muscle:map.keys[map.zone[i]],row:Math.floor(i/originalW)};
    };
  }
  return view.pick(x,y);
}
