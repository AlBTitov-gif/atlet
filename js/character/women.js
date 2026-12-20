import { characterTexture } from './assets.js';
import { womenTones } from './original-look.js';
import { toneFormula } from './original-colors.js';
import { hairPalette,drawHeadwear } from './original-style.js';

// Five views share the same scale. Flip the complete drawing AND the
// picking coordinate, so even the partly hidden arm selects the same zone.
const womenPlates=new Map();
// Keep IDs in sync with tools/character/pack_women.cjs, independently of display order.
const womenKeys=['','chest','back','shoulders','biceps','triceps','forearms','core','glutes','quads','hamstrings','calves'];
function womenCanvas(width=480,height=800) {
  const c=document.createElement('canvas');
  c.width=width;c.height=height;
  return c.getContext('2d',{willReadFrequently:true});
}
async function loadWoman(view) {
  if(womenPlates.has(view))return womenPlates.get(view);
  const pending=Promise.all([characterTexture('woman-tanga-'+view),characterTexture('woman-tanga-zones-'+view)])
    .then(([body,index])=>{
      // Decode lossless material and muscle IDs only once per view.
      const ctx=womenCanvas();
      ctx.drawImage(index,0,0);
      const mask=ctx.getImageData(0,0,480,800).data;
      ctx.clearRect(0,0,480,800);ctx.drawImage(body,0,0);
      return {mask,pixels:ctx.getImageData(0,0,480,800).data};
    });
  womenPlates.set(view,pending);
  try {return await pending;}catch(e){womenPlates.delete(view);throw e;}
}

function kitDye(name) {
  if(!name)return null;
  const rgb=womenTones.top[name][1].slice(1).match(/../g).map(s=>parseInt(s,16));
  return rgb.map(t=>{
    const values=new Uint8ClampedArray(256);
    for(let i=0;i<256;i++) {
      const gain=(i/92)**1.14;
      values[i]=t*(gain<1?gain:1+(gain-1)*(1-t/255))+.22*Math.max(0,i-102);
    }
    return values;
  });
}

// Preserve catchlights and the whites of the eyes when changing skin tone.
const womanEyes=[[[226,65],[254,65]],[[203,65],[227,65]],[[205,65]],[],[]];
function paintWoman(ctx,source,view,look,heat) {
  const {pixels,mask}=source;
  const image=ctx.createImageData(480,800),out=image.data;
  const lips=look?.lips?womenTones.lips[look.lips][1].slice(1).match(/../g).map(h=>parseInt(h,16)):null;
  const tones=toneFormula('skin',look?.skin);
  // Keep the stored shorts colour for the new tanga cut.
  const top=kitDye(look?.top),bottom=kitDye(look?.shorts);
  const hair=look?.hair?hairPalette(look.hair):null;
  const palette=womenKeys.map(key=>{
    const tint=heat?.[key];
    return tint?[...tint.color.match(/\d+/g).map(Number),Number(tint.opacity)]:null;
  });
  for(let k=0;k<pixels.length;k+=4) {
    if(!pixels[k+3])continue;
    const zone=mask[k],kind=mask[k+1],amount=mask[k+2]/255;
    const tint=palette[zone];
    const lum=Math.round(.3*pixels[k]+.59*pixels[k+1]+.11*pixels[k+2]);
    const cloth=kind===2?top:kind===3?bottom:null;
    const fabric=kind===2||kind===3;
    let eye=1;
    if(tones && k>=480*60*4 && k<480*70*4) {
      for(const [x,y] of womanEyes[view]) {
        const d=((k/4%480-x)/6)**2+((Math.floor(k/1920)-y)/2.4)**2;
        eye=Math.min(eye,.42+.58*Math.min(1,d));
      }
    }
    const skin=kind===1 || kind===5?eye:(1-amount)*eye;
    for(let c=0;c<3;c++) {
      const input=pixels[k+c];
      let value=input;
      if(tones)value+=(tones[c][input]-input)*skin;
      if(lips && kind===5)value+=(lips[c]*lum/137-value)*amount*.76;
      if(cloth)value+=(cloth[c][lum]-input)*amount;
      if(hair && kind===4)value+=(hair[3*lum+c]-input)*amount;
      if(tint) {
        // Under load use neutral garment lighting. A white top, dark
        // bottoms or different skin must never hide an active group.
        const level=fabric?lum/93:lum/178;
        const light=level<1?level:1+(level-1)*(1-tint[c]/255);
        value=(1-tint[3])*value+tint[3]*tint[c]*light;
      }
      out[k+c]=value;
    }
    out[k+3]=pixels[k+3];
  }
  ctx.putImageData(image,0,0);
}

async function womenHair(ctx,view,look) {
  if(!look?.style)return;
  const atlas=await characterTexture('woman-hair');
  const layer=womenCanvas(320,320);
  const row={pixie:0,bob:1,pony:2}[look.style];
  layer.drawImage(atlas,view*320,row*320,320,320,0,0,320,320);
  const img=layer.getImageData(0,0,320,320),d=img.data;
  const dye=hairPalette(look.hair||'source');
  for(let i=0;i<d.length;i+=4) {
    if(!d[i+3])continue;
    const offset=d[i]*3;
    d[i]=dye[offset];d[i+1]=dye[offset+1];d[i+2]=dye[offset+2];
  }
  layer.putImageData(img,0,0);
  // Remove only the part of the original bun beyond the skull.
  const bun=[null,'M278 54H300V97H265Q278 80 278 54Z','M284 46H315V97H266Q279 79 284 46Z','M274 48H305V95H266Q277 69 274 48Z',null][view];
  if(bun && look.style!=='pony') {ctx.fillStyle='#0a0c10';ctx.fill(new Path2D(bun));}
  if(!look.hat) {
    ctx.drawImage(layer.canvas,160,0,160,160);
    return;
  }
  // Tuck the crown under the hat, blending back to the full length
  // below the ears. Keep the end of the ponytail behind the strap.
  const pony=look.style==='pony',cap=look.hat==='cap';
  const center=[240,238,240,236,240][view];
  const tight=look.style==='bob' ? .83 : pony ? .94 : .92;
  for(let y=0;y<160;y++) {
    const t=Math.max(0,Math.min(1,(y-46)/44));
    const scale=tight+(1-tight)*t*t*(3-2*t);
    const tie=view>0 && view<4 && pony && cap;
    if(tie && y<23)continue;
    const sy=tie && y<61?Math.round((y-23)*61/38):y;
    ctx.drawImage(layer.canvas,0,sy*2,320,2,center+(160-center)*scale,y,160*scale,1);
  }
}

// Fit the existing photographic glasses and headwear independently to
// the bridge, ears and crown. Their optical centres differ from the cap.
const womenGlasses=[
  [238,240,65,.985],[226,211,65,1.04],[201,198,65,.99],[200,192,65,.96]
];
const womenHats=[
  [238,240,1.02],[253,238,.96],[249,239,.95],[243,237,.97],[240,240,1]
];
async function womanAccessories(ctx,view,look) {
  if(look?.glasses && view<4 && !(look.style==='bob' && view===3)) {
    const [pivot,x,y,scale]=womenGlasses[view];
    ctx.save();
    if(look.style==='bob' && view>0) {
      ctx.beginPath();ctx.rect(160,0,view===1?87:63,108);ctx.clip();
    }
    ctx.translate(x,y);ctx.scale(scale,1);ctx.translate(-pivot,-61);
    await drawHeadwear(ctx,view,{glasses:look.glasses});
    ctx.restore();
  }
  if(look?.hat) {
    const [pivot,x,scale]=womenHats[view];
    const fit=look.hat==='band' && look.style?[1.045,1.04,1.04,1.075,1.09][view]:1;
    ctx.save();ctx.translate(x,5);ctx.scale(scale*fit,1);ctx.translate(-pivot,0);
    await drawHeadwear(ctx,view,{hat:look.hat,fabric:look.fabric,fittedHair:look.style==='pony' && view>0 && view<4});
    ctx.restore();
  }
}

export async function womanView(frame,look,heat) {
  const view=Math.min(frame,8-frame);
  const ctx=womenCanvas();
  // Plain views still work when a mask is missing during offline setup.
  const styled=look?.hair||look?.skin||look?.top||look?.shorts||look?.lips;
  if(heat || styled) {
    const source=await loadWoman(view);
    paintWoman(ctx,source,view,look,heat);
  } else ctx.drawImage(await characterTexture('woman-tanga-'+view),0,0);
  ctx.globalCompositeOperation='destination-over';
  ctx.fillStyle='#0a0c10';ctx.fillRect(0,0,480,800);
  ctx.globalCompositeOperation='source-over';
  await womenHair(ctx,view,look);
  await womanAccessories(ctx,view,look);
  if(frame<=4)return ctx.canvas;
  const mirrored=womenCanvas();
  mirrored.translate(480,0);mirrored.scale(-1,1);mirrored.drawImage(ctx.canvas,0,0);
  return mirrored.canvas;
}

export async function womanPick(frame) {
  const {mask,pixels}=await loadWoman(Math.min(frame,8-frame));
  return (x,y)=>{
    const k=4*(y*480+(frame>4?479-x:x)),muscle=womenKeys[mask[k]];
    if(!muscle||pixels[k+3]<80)return null;
    return {muscle,row:y};
  };
}
