import { originalTones } from './original-look.js';
import { plateCurve,profileArmCoverage } from './original.js';

// Lower hair contour in source coordinates. Reuse the same boundary for
// mirror views. The small rises over both ears keep their skin independent.
const hairCuts=[
  [[192,62],[205,62],[209,70],[213,42],[219,38],[224,32],[245,30],[254,31],[260,35],[263,41],[266,70],[270,61],[281,61]],
  [[202,41],[216,43],[220,35],[246,30],[255,32],[260,39],[258,47],[264,57],[265,69],[269,69],[274,61],[281,58],[286,61],[286,76],[278,83],[276,97],[306,99]],
  [[188,32],[211,33],[220,31],[224,35],[225,42],[222,48],[230,55],[232,69],[238,70],[241,65],[251,59],[258,61],[261,67],[262,87],[264,93],[273,96],[308,101]],
  [[196,43],[203,43],[205,53],[210,64],[211,73],[215,73],[217,62],[221,63],[228,76],[232,87],[239,93],[258,98],[296,101]],
  [[192,62],[204,62],[208,65],[214,85],[222,95],[232,96],[241,99],[251,96],[260,95],[265,89],[270,72],[273,63],[285,62]]
];
function toneRamp(a,b,n) {
  const x=Math.max(0,Math.min(1,(n-a)/(b-a)));
  return x*x*(3-2*x);
}
const toneTable=new Map();
export function toneFormula(group,name) {
  if(!name) return null;
  const key=group+':'+name;
  if(toneTable.has(key)) return toneTable.get(key);
  const rgb=k=>originalTones[group][k][1].slice(1).match(/../g).map(x=>parseInt(x,16));
  const target=rgb(name),start=rgb('source');
  const table=start.map((s,i)=>{
    const t=target[i],values=new Float32Array(256);
    for(let v=0;v<256;v++) {
      if(group==='skin') {
        const slope=.62+.38*t/s;
        const lift=toneRamp(.86,.5,t/s);
        const glow=lift*(.035*v+.20*Math.max(0,v-.89*s));
        values[v]=v<s?t*(v/s)**Math.min(1.26,slope*s/t)+glow:
          255-(255-t)*((255-v)/(255-s))**(slope*(255-s)/(255-t))+glow*(255-v)/(255-s);
      } else if(group==='hair') {
        values[v]=t*(v/64)**.78;
      } else values[v]=t*(v/87)**1.08;
    }
    return values;
  });
  toneTable.set(key,table);
  return table;
}
const toneEyes=[
  [[224,59.4,6.2,1.9],[251.6,59.5,6.2,1.95]],
  [[219.3,59.4,4.2,2.1],[240,59,5.4,2]],
  [[209,60.9,4.2,1.9]],[],[]
];
function eyeLight(view,x,y) {
  if(y<55 || y>65) return 1;
  for(const [cx,cy,w,h] of toneEyes[view]) {
    const d=((x-cx)/w)**2+((y-cy)/h)**2;
    if(d<1.6) return .62+.38*toneRamp(.1,1.6,d);
  }
  return 1;
}
function toneHair(view,x,y,r,warm) {
  const line=hairCuts[view];
  let edge=32,inside=false;
  for(let i=1;i<line.length;i++) {
    const [xa,ya]=line[i-1],[xb,yb]=line[i];
    if((x>=xa)!==(x>=xb) && y<ya+(yb-ya)*(x-xa)/(xb-xa)) inside=!inside;
    const dx=xb-xa,dy=yb-ya;
    const t=Math.max(0,Math.min(1,((x-xa)*dx+(y-ya)*dy)/(dx*dx+dy*dy)));
    edge=Math.min(edge,Math.hypot(x-xa-t*dx,y-ya-t*dy));
  }
  const d=inside?edge:-edge;
  const tone=toneRamp(132,68,r)*toneRamp(49,26,warm);
  const edgeLight=toneRamp(22,31,r+Math.max(0,warm)*.95);
  return edgeLight*toneRamp(-2.2,1.8,d)*(tone+(1-tone)*toneRamp(1,6,d));
}

// Waist and hem of the original shorts. The hand in the side view
// interrupts both seams, including a narrow gap under the thumb.
const clothSeams=[
  [[[172,319],[195,326],[214,330.9],[237,333.1],[258,331.4],[276,328],[303,319]],
   [[149,422.6],[174,427.9],[200,431.1],[237,434],[276,431.2],[299,427.7],[323,423.3]]],
  [[[187,322],[198,326.6],[216,330.4],[229,331.3],[250,329.4],[279,322.7],[307,314]],
   [[168,423],[185,427],[203,429],[239,430.9],[258,430],[293,424.3],[320,418.4]]],
  [[[198,334],[214,326.7],[232,322.3],[282,312.2]],
   [[199,431.2],[218,427.6],[249,425.9],[270,426.7],[292,428.6]]],
  [[[183,321.8],[205,317.9],[231,314.6],[261,315.7],[285,315.7],[301,313]],
   [[163,425.1],[184,426.7],[216,431],[244,434.8],[255,437.6],[280,435.3],[316,428.8]]],
  [[[175,319.8],[202,319.5],[240,320],[278,319.5],[305,319.8]],
   [[151,426.8],[184,433.1],[214,436.3],[240,437.9],[266,436.3],[296,433.1],[329,426.8]]]
];
function toneCloth(view,x,y,warm,r) {
  if((view===1||view===3)&&x<164) return 0;
  const [belt,hem]=clothSeams[view];
  const d=Math.min(y-plateCurve(x,belt),plateCurve(x,hem)-y);
  const neutral=toneRamp(40,2,warm);
  // Fade out at the last warm texels of the waist and hand. In these
  // antialiased pixels a geometric boundary alone can tint a fingertip.
  const band=toneRamp(-1.25,1.25,d+.74*(neutral-.5))*toneRamp(41,15,warm);
  if(view!==2 || !band || x<205 || x>285) return band;
  const hand=profileArmCoverage(x,y);
  const a=neutral*(1-toneRamp(125,170,r));
  return band*(.35*(1-hand)+.65*a);
}

// Trace the two small regions once per plate. A single byte encodes the
// fraction of hair or fabric vs skin. The original lighting and pose drive
// this mask, even after changing skin tone or muscle heat.
const toneMasks=new WeakMap();
function toneMask(reference,frame) {
  const known=toneMasks.get(reference);
  if(known && known.frame===frame) return known;
  const view=Math.min(frame,8-frame);
  const mask=new Uint8Array(480*442);
  for(const [x0,y0,x1,y1] of [[188,0,309,107],[148,308,336,442]]) {
    for(let y=y0;y<y1;y++) for(let x=x0;x<x1;x++) {
      const i=y*480+(frame>4?479-x:x);
      const r=reference[i*4],warm=r-reference[i*4+2];
      if(r<=16) continue;
      mask[i]=Math.round(255*(y<107?toneHair(view,x,y,r,warm):toneCloth(view,x,y,warm,r)));
    }
  }
  const info={frame,view,mask};
  toneMasks.set(reference,info);
  return info;
}

// Blend both layers by the same amount at a partially exposed kneecap.
// A strong skin-tone change should not look like a patch in the heat map.
export function originalInk(i,opacity,customSkin) {
  return customSkin && opacity && i>=500*480 && i<561*480?255-(255-opacity)*.37:opacity;
}

export function originalAppearance(image,reference,frame,look,map,heat) {
  if(!look?.skin && !look?.hair && !look?.shorts) return image;
  const skin=toneFormula('skin',look.skin),cloth=toneFormula('shorts',look.shorts);
  const hair=toneFormula('hair',look.hair);
  const out=new Uint8ClampedArray(image);
  const {mask,view}=toneMask(reference,frame);
  const painted=map?.keys.map(key=>!!heat?.[key]);
  const start=skin||hair?0:308*480;
  const end=skin?reference.length/4:cloth?442*480:107*480;
  for(let i=start,k=4*start;i<end;i++,k+=4) {
    const r=reference[k];
    if(r<=16) continue;
    const material=i<mask.length?mask[i]:0;
    const lit=painted && painted[map.zone[i]]?originalInk(i,map.opacity[i],skin):0;
    if(!material && (!skin || lit===255)) continue;
    const y=Math.floor(i/480);
    if(!material && !lit && r>=48 && (y<55 || y>65)) {
      out[k]=skin[0][image[k]];
      out[k+1]=skin[1][image[k+1]];
      out[k+2]=skin[2][image[k+2]];
      continue;
    }
    const part=y<107?hair:cloth;
    const exposed=1-lit/255;
    const skinWeight=skin?exposed*(1-material/255)*eyeLight(view,frame>4?479-i%480:i%480,y):0;
    const tint=part?material/255:0;
    if(!skinWeight && !tint) continue;
    const visible=y<107 && material?toneRamp(15,26,r):toneRamp(24,48,r);
    const lum=Math.round(.30*image[k]+.59*image[k+1]+.11*image[k+2]);
    for(let j=0;j<3;j++) {
      const v=image[k+j];
      let delta=skinWeight?skinWeight*(skin[j][v]-v):0;
      if(tint && y<107) delta+=tint*(1-.38*toneRamp(65,97,y))*(hair[j][Math.min(99,lum)]-v);
      else if(tint) delta+=tint*(cloth[j][lum]-v);
      out[k+j]=v+delta*visible;
    }
  }
  return out;
}
