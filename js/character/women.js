import { characterTexture } from './assets.js';
import { womenTones } from './original-look.js';
import { toneFormula } from './original-colors.js';
import { hairPalette } from './original-style.js';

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
  ctx.drawImage(layer.canvas,160,0,160,160);
}

// Product sheet coordinates in the three visible eyewear views.
const frameSamples={
  oval:[[16,96,472,178],[517,99,505,179],[1063,90,459,184]],
  catEye:[[11,431,480,177],[517,430,506,178],[1060,425,465,183]],
  butterfly:[[8,751,488,218],[513,750,511,220],[1058,751,473,216]]
};
const gemSamples={
  pearl:[65,1096,126,126],hoops:[317,1061,131,191],drops:[586,1037,99,233],
  heart:[827,1051,144,199],crystal:[1086,1047,131,208],emerald:[1357,1044,95,223]
};

// Show the actual pieces in the selection cards. An earlobe close-up
// would hide too much of the item on a narrow phone.
export async function womanAccessoryCard(card,part,name) {
  const ctx=card.getContext('2d');
  ctx.clearRect(0,0,card.width,card.height);
  if(name==='source') {
    ctx.strokeStyle='#808b9d';ctx.lineWidth=3;
    ctx.beginPath();ctx.arc(64,52,22,0,2*Math.PI);ctx.stroke();
    ctx.beginPath();ctx.moveTo(49,67);ctx.lineTo(79,37);ctx.stroke();
    return;
  }
  const sheet=await characterTexture('woman-accessories');
  const box=part==='glasses'?frameSamples[name][0]:gemSamples[name];
  const h=part==='glasses'?114*box[3]/box[2]:part==='necklace'?78:name==='pearl'?37:61;
  const w=h*box[2]/box[3];
  ctx.imageSmoothingQuality='high';
  for(const x of part==='earrings'?[36,92]:[64])ctx.drawImage(sheet,...box,x-w/2,52-h/2,w,h);
}

const earPoints=[
  [[210,83],[270,83]],[[263,84]],[[242,82]],[[209,85]],[[212,83],[268,83]]
];
function drawEarrings(ctx,sheet,view,name) {
  const [w,h,offset]={pearl:[4.2,4.2,2.1],hoops:[6.5,10,1.3],drops:[6,14,1.8]}[name];
  for(const [x,y] of earPoints[view]) {
    const width=w*(view===4 ? .76 : view===2 ? 1.06 : 1);
    ctx.save();ctx.translate(x,y);
    if((view===0||view===4) && x<240)ctx.scale(-1,1);
    ctx.drawImage(sheet,...gemSamples[name],-width/2,-offset,width,h);
    ctx.restore();
  }
}

// Paths follow the two sides of the neck. The pendant is hidden behind
// the far shoulder in the three rear views.
const chains=[
  ['M217 116 Q222 136 240 144 Q258 136 263 116',240,144],
  ['M219 119 Q218 131 224 145 Q250 137 264 114',224,145],
  ['M227 142 Q247 120 266 115',227,142],
  ['M217 119 Q242 112 263 115'],
  ['M217 115 Q240 119 263 115']
];
function drawNecklace(ctx,sheet,view,name) {
  const [d,x,y]=chains[view],path=new Path2D(d);
  const gold=name!=='crystal';
  const line=ctx.createLinearGradient(217,118,262,135);
  const colors=gold?['#a26326','#fbe596','#ba7b33','#fff1ad','#ad6c2c']:
    ['#85828d','#fff','#acacb0','#fff','#9b9ba0'];
  colors.forEach((c,i)=>line.addColorStop(i/4,c));
  ctx.save();
  ctx.lineWidth=1.08;ctx.strokeStyle=gold?'#714622':'#57555d';ctx.stroke(path);
  ctx.strokeStyle=line;ctx.lineWidth=.72;ctx.stroke(path);
  ctx.shadowColor='transparent';ctx.strokeStyle='#fff9da';
  ctx.setLineDash([.48,.93]);ctx.lineWidth=.32;ctx.stroke(path);
  ctx.restore();
  if(view>2)return;
  const w=({heart:6.4,crystal:5.2,emerald:4.7})[name]*(view===2 ? .52 : 1);
  const h=({heart:8.6,crystal:8.2,emerald:10.4})[name];
  ctx.drawImage(sheet,...gemSamples[name],x-w/2,y-.8,w,h);
}

// The straight section is sampled from each photographed temple. Follow
// the ear ridge at each angle, then occlude the bend behind the helix.
const earOcclusion=[
  null,
  'M180 45H278V62L274 64Q270.6 59.9 266.1 63.8L262 68V88H180Z',
  'M180 45H257V62L252.6 62.4Q248.6 58.2 243.6 62.3L240 66V88H180Z',
  'M191 48H213V65Q208 59.4 204 66L201 73H191Z'
];
const templeFit={
  // Hinge x and y in each plate, horizontal sample in the side photograph.
  oval:[[242,62.66],[200,61.78],[1155,150,180,13]],
  catEye:[[242,61.14],[200,60.44],[1152,473,192,19]],
  butterfly:[[244,64.14],[198,62.92],[1141,823,180,24]]
};
function drawFrames(ctx,sheet,view,name,hair) {
  if(view===4||view===3&&hair==='bob')return;
  const wide=name==='butterfly';
  if(view===0) {
    ctx.drawImage(sheet,...frameSamples[name][0],...(wide?[203,53,74,30]:[206,55,68,24]));
    return;
  }
  const fit=templeFit[name];
  const [x,y]=view===3?[194,63.9]:fit[view-1];
  if(view<3) {
    const [sx,sy,sw,sh]=frameSamples[name][view];
    const [left,top,w,h]=view===1?(wide?[187,53,81,30]:[189,55,78,24]):
      (wide?[186,52,63,30]:[188,54,60,24]);
    const length=x-left+.25;
    ctx.drawImage(sheet,sx,sy,sw*length/w,sh,left,top,length,h);
  }
  const [tx,ty,tw,th]=fit[2];
  const end=[0,267.4,245.4,205][view],height=th*.125;
  const endY=[0,62.2,60.9,63.5][view]-height*.32;
  ctx.save();
  ctx.clip(new Path2D(earOcclusion[view]));
  // The arms rest on the top of the ears. The downward tip belongs on
  // the far side of the ear, including in the three-quarter view.
  ctx.save();
  ctx.translate(x,y);
  ctx.transform(1,(endY-y)/(end-x),0,1,0,0);
  ctx.drawImage(sheet,tx,ty-th/2,tw,th,-.2,-height/2,end-x+.35,height);
  ctx.restore();
  const tip=new Path2D();
  tip.moveTo(end-.3,endY);
  tip.quadraticCurveTo(end+4,endY-.1,end+5.6,endY+5.8);
  ctx.lineWidth=height*.73;
  ctx.strokeStyle={oval:'#bf9376',catEye:'#541326',butterfly:'#3a1c16'}[name];
  ctx.stroke(tip);
  ctx.shadowColor='transparent';
  ctx.translate(0,-height*.19);
  ctx.lineWidth=height*.18;ctx.strokeStyle='rgba(255,235,213,.43)';ctx.stroke(tip);
  ctx.restore();
}

async function womanDetails(ctx,view,look,closeup) {
  // Composite before mirroring. Shrinking a high-resolution overlay at
  // the last step keeps the fine chains and rims continuous in full view.
  const accessories=look?.glasses||look?.earrings||look?.necklace;
  if(!closeup && !accessories) {
    await womenHair(ctx,view,look);
    return ctx.canvas;
  }
  const detail=womenCanvas(640,640);
  detail.scale(4,4);detail.translate(-160,0);
  detail.imageSmoothingQuality='high';
  if(closeup)detail.drawImage(ctx.canvas,0,0);
  const sheet=accessories?await characterTexture('woman-accessories'):null;
  const layer=draw=>{
    detail.save();
    detail.shadowColor='rgba(25,11,14,.62)';
    detail.shadowOffsetY=2;detail.shadowBlur=3;
    draw();
    detail.restore();
  };
  if(look?.necklace)layer(()=>drawNecklace(detail,sheet,view,look.necklace));
  if(look?.glasses)layer(()=>drawFrames(detail,sheet,view,look.glasses,look.style));
  // Bob strands cover the ears. With short or tied hair earrings hang
  // in front of the hair at the nape.
  const earrings=()=>drawEarrings(detail,sheet,view,look.earrings);
  if(look?.earrings && look.style==='bob')layer(earrings);
  await womenHair(detail,view,look);
  if(look?.earrings && look.style!=='bob')layer(earrings);
  if(closeup)return detail.canvas;
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(detail.canvas,160,0,160,160);
  return ctx.canvas;
}

export async function womanView(frame,look,heat,closeup=false) {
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
  const result=await womanDetails(ctx,view,look,closeup);
  if(frame<=4)return result;
  const mirrored=womenCanvas(result.width,result.height);
  mirrored.translate(result.width,0);mirrored.scale(-1,1);mirrored.drawImage(result,0,0);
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
