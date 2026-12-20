import { characterTexture } from './assets.js';
import { originalTones,originalFabric } from './original-look.js';

// The last three views mirror the artwork. Coordinates are in the
// unscaled 480 x 800 plate, texture samples are at triple resolution.
const detailLayers=new Map();
export async function drawHeadwear(ctx,frame,look) {
  const view=Math.min(frame,8-frame);
  const key=JSON.stringify([view,look.style,look.hair,look.beard,look.glasses,look.hat,look.fabric,look.fittedHair]);
  let layer=detailLayers.get(key);
  if(!layer) {
    const [grooming,cloth]=await Promise.all([
      look.style||look.beard||look.glasses?characterTexture('grooming'):null,
      look.hat?characterTexture('headwear'):null
    ]);
    layer=headLayer(view,look,grooming,cloth);
    if(detailLayers.size>=24)detailLayers.delete(detailLayers.keys().next().value);
    detailLayers.set(key,layer);
  }
  ctx.save();
  if(frame>4) {ctx.translate(480,0);ctx.scale(-1,1);}
  ctx.drawImage(layer,166,0);
  ctx.restore();
}

function headLayer(view,look,atlas,cloth) {
  const tile=document.createElement('canvas');
  tile.width=144*3;tile.height=116*3;
  const g=tile.getContext('2d',{willReadFrequently:true});
  g.setTransform(3,0,0,3,-166*3,0);
  const fill=(p,color)=>{g.fillStyle=color;g.fill(new Path2D(p));};
  function gradient(coords,...stops) {
    const ramp=g.createLinearGradient(...coords);
    stops.forEach((color,i)=>ramp.addColorStop(i/(stops.length-1),color));
    return ramp;
  }
  function cutout(row,x,y,w,h,shadow=0) {
    g.save();
    if(shadow) {
      g.shadowColor='#1b0c0596';
      g.shadowBlur=shadow*3;g.shadowOffsetY=shadow*2.7;
    }
    g.drawImage(atlas,view*w*3,row*3,w*3,h*3,x,y,w,h);
    g.restore();
  }
  if(look.style) {
    // Keep curls inside the cap, including at the rear strap.
    g.save();
    if(look.hat==='cap') {
      const [x,width]=[[238,72],[254,82],[251,91],[243,79],[240,72]][view];
      g.beginPath();g.rect(x-width/2,0,width,55);g.rect(194,55,110,49);g.clip();
    }
    cutout({crew:0,waves:104,curls:208}[look.style],194,0,110,104);
    g.restore();
  }
  if(look.beard && view<4)cutout(look.beard==='trim'?312:368,190,60,86,56);
  if(look.style || look.beard) {
    // Tint only the neutral hair layers. Reflections, skin, rims and
    // clothing keep their own lighting, even with very light hair.
    const pixels=g.getImageData(0,0,tile.width,tile.height),rgba=pixels.data;
    const dye=hairPalette(look.hair||'source');
    for(let i=0;i<rgba.length;i+=4) {
      if(!rgba[i+3])continue;
      const k=rgba[i]*3;
      rgba[i]=dye[k];rgba[i+1]=dye[k+1];rgba[i+2]=dye[k+2];
    }
    g.putImageData(pixels,0,0);
  }
  if(look.style) {
    // Clear just the old raised forelock underneath the new hairstyle.
    // Retain original sideburns behind the ear opening and around the nape.
    g.save();g.globalCompositeOperation='destination-over';
    fill([
      'M194 61H203L211 36L225 28L254 28L264 38L273 61H281V4H194Z',
      'M207 40H215L227 28L264 26L288 58L288 73L276 95H302V4H207Z',
      'M198 36H209L246 23L267 44L273 99H305V3H198Z',
      'M194 51L205 51L224 26L260 37L267 99H292V4H194Z',
      'M196 62H208L223 33H255L273 62H283V4H196Z'
    ][view],'#0a0c10');
    g.restore();
  }
  if(look.glasses && view<4)cutout({clear:424,sun:454,sport:484}[look.glasses],190,46,92,30,1.45);
  if(cloth)styleHeadwear({g,view,fill,gradient},look,cloth);
  const layer=document.createElement('canvas');
  layer.width=144;layer.height=116;
  const out=layer.getContext('2d',{willReadFrequently:true});
  out.imageSmoothingQuality='high';
  out.drawImage(tile,0,0,144,116);
  return layer;
}

const hairPalettes=new Map();
export function hairPalette(name) {
  if(hairPalettes.has(name))return hairPalettes.get(name);
  const rgb=originalTones.hair[name][1].slice(1).match(/../g).map(h=>parseInt(h,16));
  const table=new Uint8ClampedArray(256*3);
  for(let i=0;i<256;i++) {
    const value=(i/57)**(rgb[0]>110?.95:1.13);
    const gloss=Math.max(0,i-64)*.57;
    for(let k=0;k<3;k++) {
      const t=rgb[k];
      table[i*3+k]=t*(value<1?value:1+(value-1)*(1-t/260))+gloss*(1-t/255);
    }
  }
  hairPalettes.set(name,table);
  return table;
}

// Use a single transfer curve per fabric. Keep the dark folds and
// let the raised threads pick up a neutral reflection from above.
const fabricPalettes=new Map();
function fabricPalette(name) {
  if(fabricPalettes.has(name))return fabricPalettes.get(name);
  const dye=originalFabric[name][1].slice(1).match(/../g).map(x=>parseInt(x,16));
  const table=new Uint8ClampedArray(256*3);
  for(let i=0;i<256;i++) {
    const light=i/154;
    const gloss=Math.max(0,light-1)*48;
    const value=light**1.32;
    for(let k=0;k<3;k++) {
      const t=dye[k];
      const intensity=value<=1?value:1+(value-1)*(1-(t/255)**2);
      table[i*3+k]=t*intensity+gloss*(1-t/255);
    }
  }
  fabricPalettes.set(name,table);
  return table;
}

// The atlas contains one cap and one terry band per angle. The artwork
// is mirrored with the head. All colours share the same light and folds.
function styleHeadwear({g,view,fill,gradient},look,atlas) {
  const cap=look.hat==='cap';
  const low=look.style==='crew';
  // Shorter cuts have less volume at the temples. Anchor the band
  // at the forehead in profile so it still rests just above the ear.
  const [offset,scale]=cap||!low?[0,1]:[
    [238,.938],[251,.946],[206,.946],[216,.946],[240,.932]
  ][view];
  const cloth=document.createElement('canvas');
  cloth.width=432;cloth.height=192;
  const c=cloth.getContext('2d',{willReadFrequently:true});
  c.drawImage(atlas,view*432,cap?0:192,432,192,0,0,432,192);
  const pixels=c.getImageData(0,0,432,192),rgba=pixels.data;
  const dye=fabricPalette(look.fabric||'source');
  for(let i=0;i<rgba.length;i+=4) {
    if(!rgba[i+3])continue;
    const value=rgba[i]*3;
    rgba[i]=dye[value];rgba[i+1]=dye[value+1];rgba[i+2]=dye[value+2];
  }
  c.putImageData(pixels,0,0);
  // Hide the original raised forelock under the fitted crown. Leave
  // enough hair at the back to show through the strap opening.
  if(cap && !look.fittedHair)fill(view>=3?'M190 0H305V25H190Z':'M190 0H305V34H232L215 41H190Z','#0a0c10');
  // A soft shadow under the brim falls across the forehead and fades
  // at eye level. At the back only the contact shadow is visible.
  if(cap&&view<3) {
    const path=[
      'M207 39H269L267 64H209Z',
      'M215 36L274 40L263 64H211Z',
      'M206 36L245 41L236 64H200Z'
    ][view];
    fill(path,gradient([0,41,0,64],'#211309ae','#23150d70','#25170d32','#24160b00'));
  }
  g.save();
  g.translate(offset,0);g.scale(scale,1);g.translate(-offset,0);
  g.shadowColor=cap?'#0c0604a6':'#140b059e';
  g.shadowOffsetY=cap?6:4;
  g.shadowBlur=cap?7:4;
  g.drawImage(cloth,166,0,144,64);
  g.restore();
}
