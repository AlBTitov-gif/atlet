import { anatomyImage,muscleLayers } from '../anatomy-regions.js';
import { originalPixels,originalSurface } from './original.js';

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
// from showing through a neighbouring mask when the arm changes size.
const plateMaps=new Map();
async function originalMap(angle,number) {
  if(plateMaps.has(angle)) return plateMaps.get(angle);
  const layers=muscleLayers(angle);
  const order=['shoulders','arms_lo','arms_up','chest','back','core','glutes','legs_up','legs_lo'];
  const images=await Promise.all(order.map(key=>loadPlateAsset(number+'-'+key+'.png')));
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
  const map={zone,opacity,keys};
  plateMaps.set(angle,map);
  return map;
}

function originalTint(source,map,heat) {
  const {zone,opacity,keys}=map;
  const palette=keys.map(key=>{
    const tint=heat[key];
    return tint?[...tint.color.match(/\d+/g).map(Number),Number(tint.opacity)]:null;
  });
  const canvas=originalCanvas(),ctx=canvas.getContext('2d',{willReadFrequently:true});
  const ink=ctx.createImageData(originalW,originalH);
  for(let i=0,k=0;i<zone.length;i++,k+=4) {
    const color=palette[zone[i]];
    if(!color || source[k]<32) continue;
    ink.data[k]=color[0];ink.data[k+1]=color[1];ink.data[k+2]=color[2];
    ink.data[k+3]=opacity[i]*color[3];
  }
  const coat=originalCanvas();
  coat.getContext('2d').putImageData(ink,0,0);
  ctx.putImageData(new ImageData(source,originalW,originalH),0,0);
  ctx.globalCompositeOperation='color';
  ctx.drawImage(coat,0,0);
  return ctx.getImageData(0,0,originalW,originalH).data;
}

export async function drawOriginal(canvas,sizes,settings,frame,heat=null) {
  const id=(plateJobs.get(canvas)||0)+1;
  plateJobs.set(canvas,id);
  const angle=45*frame, number=String(angle).padStart(3,'0');
  const [image,map]=await Promise.all([loadPlateAsset(number+'-body.webp'),heat?originalMap(angle,number):null]);
  if(plateJobs.get(canvas)!==id) return false;
  const source=originalSource(image);
  let pixels=originalSurface(source,sizes,frame,settings);
  if(map) pixels=originalTint(pixels,map,heat);
  pixels=originalPixels(pixels,sizes,frame);
  if(canvas.width!==originalW) canvas.width=originalW;
  if(canvas.height!==originalH) canvas.height=originalH;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  if(pixels===source) ctx.drawImage(image,0,0);
  else ctx.putImageData(new ImageData(pixels,originalW,originalH),0,0);
  canvas.dataset.originalView=String(angle);
  return true;
}
