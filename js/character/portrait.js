import { characterBinary } from './assets.js';
import { runFaceGraph } from './face-network.js';
import { faceOutline } from './face-shape.js';
import { validPortraitFit } from '../photos.js';

// The worker receives only a local pixel buffer and static weights. No URL,
// storage access or image survives the individual inference.
async function inferPortrait(name,input) {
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
  ctx.rotate(-frame.angle);
  ctx.scale(canvas.width/frame.side,canvas.height/frame.side);
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(img,-frame.x,-frame.y);
  ctx.restore();
}

export function chooseFace(boxes,scores,frame) {
  // 16×16×2 and 8×8×6 BlazeFace anchors. Combine overlapping predictions
  // for the highest-confidence face instead of averaging different people.
  const detected=[];
  for(let i=0;i<scores.length;i++) {
    if(scores[i]<.12) continue;
    const fine=i<512, grid=fine?16:8, a=fine?i>>1:Math.floor((i-512)/6);
    const k=16*i;
    const x=(a%grid+.5)/grid+boxes[k]/128;
    const y=(Math.floor(a/grid)+.5)/grid+boxes[k+1]/128;
    const size=boxes[k+2]/128;
    const angle=Math.atan2(boxes[k+7]-boxes[k+5],boxes[k+6]-boxes[k+4]);
    const weight=1/(1+Math.exp(-scores[i]));
    if (size>.055 && size<1.6) detected.push({x,y,size,angle,weight});
  }
  if(!detected.length) return null;
  detected.sort((a,b)=>b.weight-a.weight);
  const first=detected[0];
  let total=0,x=0,y=0,size=0,angle=0;
  for (const f of detected) {
    if(Math.hypot(first.x-f.x,first.y-f.y)>.26*first.size) continue;
    total+=f.weight; x+=f.weight*f.x; y+=f.weight*f.y;
    size+=f.weight*f.size; angle+=f.weight*f.angle;
  }
  const span=frame.side*size/total;
  return {x:frame.x+(x/total-.5)*frame.side, y:frame.y+(y/total-.5)*frame.side-.082*span,
          side:1.75*span,angle:angle/total};
}

export async function locatePortrait(img) {
  const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
  const regions=[{x:w/2,y:h/2,side:Math.max(w,h),angle:0}];
  // A full-height progress photo may have a small head in the upper third.
  if(h>w*.96) regions.push({x:w/2,y:h*.21,side:Math.min(w,h*.52),angle:0});
  const tile=squareCanvas(256);
  for(const area of regions) {
    paintCrop(tile,img,area);
    const [boxes,scores]=await inferPortrait('detector',scaledPixels(tile,128,true));
    const box=chooseFace(boxes,scores,area);
    if(box) return box;
  }
  return null;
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
      const X=frame.x+frame.side*(x*cos-y*sin),Y=frame.y+frame.side*(x*sin+y*cos);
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

export async function fitPortrait(img,frame) {
  const canvas=squareCanvas(512);
  paintCrop(canvas,img,frame);
  const [coords,score]=await inferPortrait('landmarks',scaledPixels(canvas,256,false));
  const points=Array.from(coords,n=>Math.round(n/256*1e5)/1e5);
  const fit={points,tone:'#888888'};
  if(score[0]<0 || !validPortraitFit(fit)) throw new Error('Лицо не найдено. Поместите его в центр и повторите.');
  if (faceOutline.some(i=>points[i*3]<.01 || points[i*3]>.99 || points[i*3+1]<.01 || points[i*3+1]>.99)) {
    throw new Error('Лицо выходит за границы. Уменьшите масштаб или сдвиньте фото.');
  }
  if(Math.abs(points[454*3+2]-points[234*3+2])>.44*(points[454*3]-points[234*3])) {
    throw new Error('Для сходства нужен снимок анфас. Выберите фото с меньшим поворотом головы.');
  }
  const colors=faceColors(canvas,points,img,frame);
  fit.tone=colors.skin;
  return {data:clipPortrait(canvas,points,fit.tone),fit,colors};
}

const decodedPortraits=new WeakMap();
export async function decodePortrait(record) {
  if(!record?.data) return null;
  if(decodedPortraits.has(record)) return decodedPortraits.get(record);
  const promise=(async()=>{
    const image=new Image();
    image.src=record.data;
    await image.decode();
    if(validPortraitFit(record.fit)) return {image,points:record.fit.points,tone:record.fit.tone};
    // Compatibility with a manually cropped, front-only portrait from 2.10.
    const side=Math.max(image.width,image.height)*1.46;
    const {fit}=await fitPortrait(image,{x:image.width/2,y:image.height/2,side,angle:0});
    return {image:await portraitTile(image,side),points:fit.points,tone:fit.tone};
  })();
  decodedPortraits.set(record,promise);
  return promise;
}

function portraitTile(image,side) {
  const canvas=squareCanvas(512);
  paintCrop(canvas,image,{x:image.width/2,y:image.height/2,side,angle:0});
  return canvas;
}
