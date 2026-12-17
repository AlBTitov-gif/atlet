import { sideGuides,traceSide } from './profile-fit.js';
import { characterBinary } from './assets.js';
import { runFaceGraph } from './face-network.js';
import { faceOutline } from './face-shape.js';
import { validPortraitFit } from '../photos.js';

// The worker receives only a local pixel buffer and static weights. No URL,
// storage access or image survives the individual inference.
export async function inferPortrait(name,input) {
  if(!['detector','landmarks','hair-mask'].includes(name)) throw new Error('Unknown portrait graph');
  const net=await characterBinary(name);
  if (typeof Worker!=='function') return runFaceGraph(net,input);
  const source=`const infer=${runFaceGraph.toString()};
    onmessage=({data})=>{postMessage(infer(data.net,data.input));};`;
  const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
  let worker,timeout;
  try {
    worker=new Worker(url);
    return await new Promise((resolve,reject)=>{
      worker.onmessage=e=>resolve(e.data);
      worker.onerror=e=>{ e.preventDefault(); reject(new Error('Worker unavailable')); };
      timeout=setTimeout(()=>reject(new Error('Worker timeout')),12000);
      worker.postMessage({net,input});
    });
  } catch {
    // file:// and restrictive WebViews can disallow Blob workers.
    return runFaceGraph(net,input);
  } finally {
    clearTimeout(timeout);
    worker?.terminate();
    URL.revokeObjectURL(url);
  }
}

function squareCanvas(size) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=size;
  return canvas;
}

function scaledPixels(img,size,detector) {
  const ctx=squareCanvas(size).getContext('2d',{willReadFrequently:true});
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(img,0,0,size,size);
  const pixels=ctx.getImageData(0,0,size,size).data;
  const out=new Float32Array(size*size*3);
  const divisor=detector?127.5:255, bias=detector?1:0;
  for(let i=0,k=0;i<pixels.length;i+=4) {
    out[k++]=pixels[i]/divisor-bias;
    out[k++]=pixels[i+1]/divisor-bias;
    out[k++]=pixels[i+2]/divisor-bias;
  }
  return out;
}

export function paintCrop(canvas,img,frame) {
  const ctx=canvas.getContext('2d');
  ctx.save();
  ctx.fillStyle='#414553';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.translate(canvas.width/2,canvas.height/2);
  if(frame.mirror) ctx.scale(-1,1);
  ctx.rotate(-frame.angle);
  ctx.scale(canvas.width/frame.side,canvas.height/frame.side);
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(img,-frame.x,-frame.y);
  ctx.restore();
}

export function chooseFaces(boxes,scores,frame,threshold=.12) {
  // 16×16×2 and 8×8×6 BlazeFace anchors. Combine adjacent predictions for
  // each person separately. Only the face selected by the user is fitted.
  const detected=[];
  for(let i=0;i<scores.length;i++) {
    if(!(scores[i]>=threshold)) continue;
    const fine=i<512, grid=fine?16:8, a=fine?i>>1:Math.floor((i-512)/6);
    const k=16*i;
    const x=(a%grid+.5)/grid+boxes[k]/128;
    const y=(Math.floor(a/grid)+.5)/grid+boxes[k+1]/128;
    const size=boxes[k+2]/128;
    const angle=Math.atan2(boxes[k+7]-boxes[k+5],boxes[k+6]-boxes[k+4]);
    const weight=1/(1+Math.exp(-scores[i]));
    if(size>.055 && size<1.6 && x>=0 && x<=1 && y>=0 && y<=1 && Number.isFinite(angle)) {
      detected.push({x,y,size,angle,weight});
    }
  }
  detected.sort((a,b)=>b.weight-a.weight);
  const people=[];
  for(const first of detected) {
    if(first.used) continue;
    let total=0,x=0,y=0,size=0,sin=0,cos=0;
    for(const f of detected) {
      if(f.used || Math.hypot(first.x-f.x,first.y-f.y)>.34*Math.max(first.size,f.size)) continue;
      f.used=true;
      total+=f.weight; x+=f.weight*f.x; y+=f.weight*f.y;
      size+=f.weight*f.size;
      sin+=f.weight*Math.sin(f.angle);
      cos+=f.weight*Math.cos(f.angle);
    }
    const span=frame.side*size/total;
    const angle=frame.angle||0, dx=(x/total-.5)*frame.side,dy=(y/total-.5)*frame.side-.082*span;
    people.push({
      x:frame.x+dx*Math.cos(angle)-dy*Math.sin(angle),
      y:frame.y+dx*Math.sin(angle)+dy*Math.cos(angle),
      side:1.75*span,angle:angle+Math.atan2(sin,cos),
    });
    if(people.length>=12) break;
  }
  return people;
}

export function chooseFace(boxes,scores,frame) {
  return chooseFaces(boxes,scores,frame)[0]||null;
}

// In profile the line between the two predicted eyes is almost vertical
// or degenerate, so do not roll the crop by the frontal eye-line angle.
export async function locateSide(canvas,active=()=>true) {
  const {width,height}=canvas, side=Math.max(width,height);
  const tile=squareCanvas(256);
  const area={x:width/2,y:height/2,side,angle:0};
  // A near-occluded eye can suppress detection from one direction. Retry
  // the full detection mirrored, not just the subsequent landmark crop.
  const regions=[area,{...area,mirror:true}];
  if(height>width*1.25) regions.push({...area,y:height*.32,side:Math.max(width,height*.64)});
  else regions.push({...area,side:side*.8});
  for(const region of regions) {
    if(!active()) return null;
    paintCrop(tile,canvas,region);
    const [boxes,scores]=await inferPortrait('detector',scaledPixels(tile,128,true));
    if(!active()) return null;
    const faces=chooseFaces(boxes,scores,region,-.48).map(f=>
      region.mirror?{...f,x:2*region.x-f.x}:f).filter(f=>
      f.x>0 && f.x<width && f.y>0 && f.y<height && f.side>height*.13);
    if(faces.length>1 && chooseFaces(boxes,scores,region,.4).length>1) return null;
    if(!faces.length) continue;
    const face=faces[0];
    for(const alternate of [false,true]) {
      const frame={...face,side:face.side*(alternate?.92:.82),angle:0,mirror:!!region.mirror!==alternate};
      paintCrop(tile,canvas,frame);
      const [coords,score]=await inferPortrait('landmarks',scaledPixels(tile,256,false));
      if(!active()) return null;
      if(!(score[0]>=0)) continue;
      const guides=sideGuides(coords,frame,width,height);
      if(!guides) continue;
      return traceSide(canvas.getContext('2d').getImageData(0,0,width,height),guides);
    }
  }
  return null;
}

export async function locatePortraits(img,active=()=>true) {
  const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
  const span=Math.max(w,h);
  const regions=[{x:w/2,y:h/2,side:span,angle:0}];
  if(h>w*.96) {
    // A full-height progress photo may have a small head in the upper third.
    regions.push({x:w/2,y:h*.21,side:Math.min(w,h*.52),angle:0});
  } else {
    // Overlapping tiles pick up smaller faces on wide group photographs.
    const side=Math.min(w,Math.max(.61*w,.82*h));
    for(const x of [side/2,w-side/2]) regions.push({x,y:h/2,side,angle:0});
  }
  const tile=squareCanvas(256);
  const people=[];
  function overlaps(p,box) {
    const largest=Math.max(p.side,box.side);
    return Math.min(p.side,box.side)>.53*largest && Math.hypot(p.x-box.x,p.y-box.y)<.26*largest;
  }
  async function scan(tiles) {
    const candidates=[];
    for(const area of tiles) {
      if(!active()) return;
      paintCrop(tile,img,area);
      const [boxes,scores]=await inferPortrait('detector',scaledPixels(tile,128,true));
      for(const box of chooseFaces(boxes,scores,area)) {
        if(box.x<0 || box.y<0 || box.x>w || box.y>h) continue;
        if(candidates.some(p=>overlaps(p,box))) continue;
        candidates.push(box);
      }
      // The common case (one close portrait) is validated by fitPortrait.
      if(candidates.length===1 && candidates[0].side>span*.72) {
        people.push(candidates[0]);
        return;
      }
      if(candidates.length>=12) break;
    }
    // A torso or the back of a head can trigger the coarse detector. Verify
    // proposals before offering a choice. Do not retain unselected landmarks.
    for(let box of candidates.slice(0,12)) {
      if(!active()) return;
      if(box.side<span*.42) {
        // Confirm small faces in a centred crop. This is sensitive to the
        // structure of a face, without relying on hair or skin colour.
        const focus={...box,side:box.side*1.4};
        paintCrop(tile,img,focus);
        const [boxes,scores]=await inferPortrait('detector',scaledPixels(tile,128,true));
        const closer=chooseFaces(boxes,scores,focus,1.14).find(p=>overlaps(p,box));
        if(!closer) continue;
        box=closer;
      }
      if(!active() || people.some(p=>overlaps(p,box))) continue;
      paintCrop(tile,img,box);
      if(await portraitPoints(tile)) people.push(box);
    }
  }
  await scan(regions);
  if(!people.length && active()) {
    // A small head in a full-length photo may be under ten pixels after
    // the first 128 px resize. Scan the upper band at a higher resolution.
    const side=Math.min(h*.36,w);
    const centres=w/h>1.05?[.25,.75,.5]:[.5,.26,.74];
    await scan(centres.map(x=>({x:w*x,y:h*.145,side,angle:0})));
  }
  return people.slice(0,12);
}

export async function locatePortrait(img) {
  return (await locatePortraits(img))[0]||null;
}

function sampledColor(data,side,locations,radius) {
  const channels=[[],[],[]];
  for(const [x,y] of locations) {
    const cx=Math.round(x*side), cy=Math.round(y*side);
    for(let v=Math.max(0,cy-radius);v<=Math.min(side-1,cy+radius);v++) {
      for(let u=Math.max(0,cx-radius);u<=Math.min(side-1,cx+radius);u++) {
        const pos=(v*side+u)*4;
        for(let i=0;i<3;i++) channels[i].push(data[pos+i]);
      }
    }
  }
  if(!channels[0].length) return null;
  return '#'+channels.map(a=>a.sort((x,y)=>x-y)[Math.floor(a.length*.52)].toString(16).padStart(2,'0')).join('');
}

function faceColors(canvas,points,img,frame) {
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  const data=ctx.getImageData(0,0,canvas.width,canvas.height).data;
  const point=i=>[points[3*i],points[3*i+1]];
  const forehead=point(10), left=point(234), right=point(454);
  const radius=Math.max(2,Math.round((right[0]-left[0])*canvas.width*.033));
  // The face crop may end at the forehead. Sample a separate, wider area
  // above the landmarks. This area never goes into the saved portrait.
  const expanded=squareCanvas(384);
  paintCrop(expanded,img,{...frame,side:frame.side*1.6});
  const hair=expanded.getContext('2d').getImageData(0,0,384,384).data;
  const span=right[0]-left[0];
  // Landmark 10 is on the forehead below the hairline, not on the scalp.
  // Follow three arcs over the crown. Omit samples beyond the original
  // photo instead of treating the padded crop as dark grey hair.
  const hairLocations=[];
  const sin=Math.sin(frame.angle), cos=Math.cos(frame.angle);
  const w=img.naturalWidth||img.width, h=img.naturalHeight||img.height;
  for(const height of [.264,.303,.342]) {
    for(const dx of [-.31,-.2,-.09,0,.09,.2,.31]) {
      const x=forehead[0]-.5+dx*span;
      const y=forehead[1]-.5-(height-.62*dx*dx)*span;
      const u=frame.mirror?-x:x;
      const X=frame.x+frame.side*(u*cos-y*sin),Y=frame.y+frame.side*(u*sin+y*cos);
      const margin=frame.side*span*.021;
      if(X>margin && X<w-margin && Y>margin && Y<h-margin) {
        hairLocations.push([.5+x/1.6,.5+y/1.6]);
      }
    }
  }
  const color=hairLocations.length>=6?sampledColor(hair,384,hairLocations,Math.ceil(radius*.4)):null;
  return {
    skin:sampledColor(data,canvas.width,[50,280,101,330,151].map(point),radius),
    hairColor:color,
  };
}

function clipPortrait(canvas,points,tone) {
  // Keep the facial oval, excluding the room, clothes and other people.
  const result=squareCanvas(canvas.width);
  const ctx=result.getContext('2d');
  ctx.fillStyle=tone;
  ctx.fillRect(0,0,result.width,result.height);
  ctx.beginPath();
  for(const i of faceOutline) ctx.lineTo(points[i*3]*canvas.width,points[i*3+1]*canvas.height);
  ctx.closePath();
  ctx.clip();
  ctx.drawImage(canvas,0,0);
  return result.toDataURL('image/jpeg',.92);
}

async function portraitPoints(canvas) {
  const [coords,score]=await inferPortrait('landmarks',scaledPixels(canvas,256,false));
  const points=Array.from(coords,n=>Math.round(n/256*1e5)/1e5);
  return score[0]>=0 && validPortraitFit({points,tone:'#888888'})?points:null;
}

export async function fitPortrait(img,frame) {
  const canvas=squareCanvas(512);
  paintCrop(canvas,img,frame);
  const points=await portraitPoints(canvas);
  if(!points) throw new Error('Лицо не найдено. Поместите его в центр и повторите.');
  const fit={points,tone:'#888888'};
  if (faceOutline.some(i=>points[i*3]<.01 || points[i*3]>.99 || points[i*3+1]<.01 || points[i*3+1]>.99)) {
    throw new Error('Лицо выходит за границы. Уменьшите масштаб или сдвиньте фото.');
  }
  if(Math.abs(points[454*3+2]-points[234*3+2])>.44*(points[454*3]-points[234*3])) {
    throw new Error('Для сходства нужен снимок анфас. Выберите фото с меньшим поворотом головы.');
  }
  const colors=faceColors(canvas,points,img,frame);
  fit.tone=colors.skin;
  const facePixels=frame.side*(points[454*3]-points[234*3]);
  return {data:clipPortrait(canvas,points,fit.tone),fit,colors,facePixels};
}

const decodedPortraits=new WeakMap();
export async function decodePortrait(record) {
  if(!record?.data) return null;
  if(decodedPortraits.has(record)) return decodedPortraits.get(record);
  const promise=(async()=>{
    const image=new Image();
    image.src=record.data;
    await image.decode();
    if(validPortraitFit(record.fit)) return {image,points:record.fit.points,tone:record.fit.tone,side:record.fit.side};
    // Compatibility with a manually cropped, front-only portrait from 2.10.
    const side=Math.max(image.width,image.height)*1.46;
    const {fit}=await fitPortrait(image,{x:image.width/2,y:image.height/2,side,angle:0});
    return {image:await portraitTile(image,side),points:fit.points,tone:fit.tone};
  })();
  decodedPortraits.set(record,promise);
  promise.catch(()=>decodedPortraits.delete(record));
  return promise;
}

function portraitTile(image,side) {
  const canvas=squareCanvas(512);
  paintCrop(canvas,image,{x:image.width/2,y:image.height/2,side,angle:0});
  return canvas;
}
