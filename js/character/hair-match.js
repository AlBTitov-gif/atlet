import { characterBinary } from './assets.js';
import { strandControls,characterOptions } from '../character.js';
import { inferPortrait,paintCrop } from './portrait.js';

// The optional hairstyle match runs only on the selected head. Align the
// eyes horizontally and use the same framing as in the synthetic catalogue.
const gridSide=64;
const imageSide=512;
const framing=2.56;
const eyesAt=.39;

export function hairFrame(frame,points) {
  const x=i=>points[i*3],y=i=>points[i*3+1];
  const d=(a,b)=>Math.hypot(x(a)-x(b),y(a)-y(b));
  const side=framing*(.62*d(234,454)+.38*d(10,152)/1.27);
  const tilt=Math.atan2(y(473)-y(468),x(473)-x(468));
  const cos=Math.cos(frame.angle),sin=Math.sin(frame.angle);
  const offset=side*(.5-eyesAt), mirror=frame.mirror?-1:1;
  const a=mirror*((x(468)+x(473))*.5-.5-Math.sin(tilt)*offset);
  const b=(y(468)+y(473))*.5-.5+Math.cos(tilt)*offset;
  return {
    x:frame.x+(cos*a-sin*b)*frame.side,
    y:frame.y+(sin*a+cos*b)*frame.side,
    angle:frame.angle+mirror*tilt,side:side*frame.side,mirror:frame.mirror,
  };
}

// Reject the hair of neighbouring people. A connected region must touch
// the crown, a temple or one side of this face. Ignore clipped-off areas
// entirely: a cropped photo is not evidence of a shorter cut.
function selectHair(mask,known) {
  const visited=new Uint8Array(mask.length);
  const queue=new Uint16Array(mask.length);
  const retained=new Uint8Array(mask.length);
  const n=gridSide;
  for(let start=0;start<mask.length;start++) {
    if(visited[start] || !known[start] || mask[start]<.29) continue;
    let i=0,count=0,touches=0;
    function add(p) {
      if(!visited[p] && known[p] && mask[p]>.28) {
        visited[p]=1; queue[count++]=p;
      }
    }
    add(start);
    while(i<count) {
      const p=queue[i++],x=p%n,y=Math.floor(p/n);
      const dx=Math.abs((x+.5)/n-.5)*framing,dy=((y+.5)/n-eyesAt)*framing;
      if(dx<.59 && dy>-.86 && dy<-.20 || dx>=.42 && dx<.68 && dy>-.4 && dy<.41) touches++;
      if(x) add(p-1);
      if(x<n-1) add(p+1);
      if(y) add(p-n);
      if(y<n-1) add(p+n);
    }
    if(touches>=4 && count>=7) for(let j=0;j<count;j++) retained[queue[j]]=1;
  }
  for(let i=0;i<mask.length;i++) if(!retained[i]) mask[i]=0;
}

function hairShade(pixels,mask) {
  // Sample well inside the segmented region, not on the scalp or background.
  const channels=[[],[],[]];
  let variation=0,samples=0;
  const lum=i=>pixels[i]*.26+pixels[i+1]*.63+pixels[i+2]*.11;
  for(let row=1;row<gridSide-1;row++) for(let col=1;col<gridSide-1;col++) {
    const index=row*gridSide+col;
    if(mask[index]<.82 || mask[index-1]+mask[index+1]+mask[index-gridSide]+mask[index+gridSide]<2.65) continue;
    const p=((row*8+4)*imageSide+col*8+4)*4;
    for(let j=0;j<3;j++) channels[j].push(pixels[p+j]);
    const x=lum(p-8)-lum(p+8),y=lum(p-imageSide*8)-lum(p+imageSide*8);
    variation+=Math.hypot(x,y)/(lum(p)+48);
    samples++;
  }
  if(samples<18) return {};
  const color='#'+channels.map(values=>{
    values.sort((a,b)=>a-b);
    return values[Math.floor(values.length*.53)].toString(16).padStart(2,'0');
  }).join('');
  return {color,texture:variation/samples};
}

export async function sampleHair(img,box) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=imageSide;
  paintCrop(canvas,img,box);
  const pixels=canvas.getContext('2d').getImageData(0,0,imageSide,imageSide).data;
  const input=new Float32Array(pixels.length);
  // The 4th plane is an empty previous mask for single-image inference.
  for(let i=0;i<input.length;i+=4) {
    input[i]=pixels[i]/255;input[i+1]=pixels[i+1]/255;input[i+2]=pixels[i+2]/255;
  }
  const [scores]=await inferPortrait('hair-mask',input);
  const n=gridSide,mask=new Float32Array(n*n),known=new Uint8Array(n*n);
  const sin=Math.sin(box.angle),cos=Math.cos(box.angle);
  const width=img.naturalWidth||img.width,height=img.naturalHeight||img.height;
  for(let col=0;col<n;col++) for(let row=0;row<n;row++) {
    const a=((col+.5)/n-.5)*box.side*(box.mirror?-1:1);
    const b=((row+.5)/n-.5)*box.side;
    const x=box.x+a*cos-b*sin,y=box.y+a*sin+b*cos;
    const i=row*n+col;
    if(x<0 || y<0 || x>=width || y>=height) continue;
    known[i]=1;
    let sum=0;
    for(let v=row*8;v<row*8+8;v++) for(let u=col*8;u<col*8+8;u++) {
      const k=(v*imageSide+u)*2;
      sum+=1/(1+Math.exp(scores[k]-scores[k+1]));
    }
    mask[i]=sum/64;
  }
  // A tied ponytail may peek out below one ear, with a gap at the ear.
  // Count this cue before discarding any disconnected components.
  const strands=[0,0];
  for(let row=36;row<54;row++) for(let col=16;col<48;col++) {
    if(Math.abs(col-31.5)>5.5) strands[Number(col>=32)]+=mask[row*n+col];
  }
  selectHair(mask,known);
  return {mask,known,strands,...hairShade(pixels,mask)};
}

export function readHairLibrary(buffer) {
  const length=new DataView(buffer).getUint32(0,true);
  const table=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,4,length)));
  const bytes=new Uint8Array(buffer,length+4),n=gridSide*gridSide;
  if(bytes.length!==table.length*n/2) throw new Error('Unknown hair library');
  return table.map(([model,hair,hairVolume,hairLength,hairReveal],index)=>{
    if(!Object.hasOwn(characterOptions.hair,hair)) throw new Error('Unknown hairstyle');
    const mask=new Float32Array(n);
    for(let p=0;p<n;p+=2) {
      const byte=bytes[(index*n+p)/2];
      mask[p]=(byte>>4)/15;
      mask[p+1]=(byte&15)/15;
    }
    return {model,hair,hairVolume,hairLength,hairReveal,mask};
  });
}

// Compare visible coverage rather than hair colour. Slight vertical offsets
// account for head tilt. The two bases are scored independently and the
// result never changes which body or face the person chose.
export function rankHairModels(sample,library,model,tone) {
  const {mask,known,texture}=sample;
  const n=gridSide;
  let area=0,visible=0,possible=0,observed=0;
  const active=[];
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
    const i=y*n+x;
    const px=Math.abs((x+.5)/n-.5)*framing,py=((y+.5)/n-eyesAt)*framing;
    if(px>1.05 || py>1.55) continue;
    const scalp=py<-.20 && py>-.92 && px<.64;
    if(scalp) possible++;
    if(!known[i]) continue;
    if(scalp) visible++;
    area+=mask[i];
    observed+=mask[i]*mask[i];
    active.push(i);
  }
  const shaved={hair:'shaved',hairReveal:86,hairLength:50,hairVolume:50,mirrorHair:false};
  if(area<12) {
    return visible>.88*possible?[shaved]:[];
  }
  if(area<23 || visible<.25*possible && area<100) return [];
  if(area<205 && visible>.7*possible && tone && sample.color && texture<.084) {
    const distance=Math.hypot(...[1,3,5].map(i=>
      parseInt(tone.slice(i,i+2),16)-parseInt(sample.color.slice(i,i+2),16)));
    if(distance<46 || area<92 && texture<.055 && distance<93) {
      return [shaved,{...shaved,hair:'temples'},{...shaved,hair:'crew'}];
    }
  }
  const [left,right]=sample.strands||[0,0];
  const tail=Math.max(left,right)>5 && Math.abs(left-right)>5 && Math.min(left,right)<16 && area<375;
  const best=new Map();
  for(const shape of library) {
    if(shape.model!==model) continue;
    const {hair,hairVolume,hairLength,hairReveal}=shape;
    const mirrors=strandControls(hair).mirror?2:1;
    for(let flip=0;flip<mirrors;flip++) for(let offset=-2;offset<=2;offset++) {
      let cross=0,proposed=0;
      for(let p=0;p<active.length;p++) {
        const i=active[p];
        const index=(flip?i^(n-1):i)+offset*n;
        if(index<0 || index>=mask.length) continue;
        const b=shape.mask[index];
        cross+=mask[i]*b;
        proposed+=b*b;
      }
      let score=2*cross/(observed+proposed+.01)-.009*Math.abs(offset);
      // Strongly textured curls can have the same outline as a smooth cut.
      if(hair==='curls'||hair==='coils') score+=Math.max(-.042,Math.min(.06,((texture||0)-.215)*.65));
      if(hair==='bun' && tail) score+=.15;
      if(hairVolume!==50 || hairLength!==50) score-=.012;
      if(hairReveal!==86) score-=.018;
      if(score<.32 || score<=(best.get(hair)?.score||0)) continue;
      best.set(hair,{score,settings:{hair,hairVolume,hairLength,hairReveal,mirrorHair:!!flip}});
    }
  }
  return [...best.values()].sort((a,b)=>b.score-a.score).slice(0,3).map(x=>x.settings);
}

export async function suggestHair(img,frame,fit,model) {
  const [sample,bytes]=await Promise.all([
    sampleHair(img,hairFrame(frame,fit.points)),characterBinary('hair-refs'),
  ]);
  const choices=rankHairModels(sample,readHairLibrary(bytes),model,fit.tone);
  return {choices,color:choices[0]?.hair==='shaved'?null:sample.color};
}
