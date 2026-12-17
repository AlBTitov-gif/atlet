// Fit landmarks in the same camera as the neutral head. The image coordinates
// stay attached to the vertices as they turn. Geometry outside the visible
// face (ears, hair and back of the head) is inherited from the base mesh.
import { characterBinary, characterTexture } from './assets.js';
import { validSideFit } from './profile-fit.js';
import { portraitField,refineProfile } from './face-relief.js';
import { faceStyle } from '../character.js';

export const faceOutline = [10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109];
const contourAnchors = [
  ...faceOutline,
  33,133,159,145,160,144,157,153,263,362,386,374,385,380,387,373,468,473,
  70,63,105,66,107,300,293,334,296,336,9,151,
  168,6,197,195,5,4,1,2,98,327,129,358,64,294,94,164,0,
  61,291,13,14,17,37,267,39,269,84,314,78,308,199,175,18,
  50,280,123,352,205,425,117,346,187,411,116,345,101,330,
];

const faceSaturate = x=>Math.max(0,Math.min(1,x));
function soft(a,b,x) {
  const t=faceSaturate((x-a)/(b-a));
  return t*t*(3-2*t);
}
const signedLimit = (x,k)=>Math.max(-k, Math.min(k,x));
const pointX = (v,k)=>v[k*3];
const pointY = (v,k)=>v[k*3+1];
const pointZ = (v,k)=>v[k*3+2];
const pointDist = (v,a,b)=>Math.hypot(pointX(v,a)-pointX(v,b),pointY(v,a)-pointY(v,b));

export async function presetFace(c) {
  const {id:index,tone}=faceStyle(c.model,c.faceType);
  const [coords,image]=await Promise.all([characterBinary('look-'+index),characterTexture('look-'+index)]);
  return {points:new Float32Array(coords),image,tone,preset:true};
}

// Compare dimensions in a head-centred, roll-corrected coordinate frame.
function alignFace(source,ref) {
  const tilt=Math.atan2(pointY(source,473)-pointY(source,468),pointX(source,473)-pointX(source,468));
  const cos=Math.cos(tilt),sin=Math.sin(tilt);
  const ox=(pointX(source,468)+pointX(source,473))*.5;
  const oy=(pointY(source,468)+pointY(source,473))*.5;
  const oz=(pointZ(source,468)+pointZ(source,473))*.5;
  const span=pointDist(source,234,454);
  const unit=(pointDist(ref,234,454)/span*.56 + pointDist(ref,10,152)/pointDist(source,10,152)*.44);
  const yaw=signedLimit((pointZ(source,454)-pointZ(source,234))/span,.36);
  const pitch=signedLimit(((pointZ(source,152)-pointZ(source,10))*unit+
    (pointZ(ref,152)-pointZ(ref,10)))/pointDist(ref,10,152),.32);
  const landmarks=contourAnchors.map(id=>{
    const a=pointX(source,id)-ox,b=pointY(source,id)-oy;
    const x=(a*cos+b*sin)*unit, y=(a*sin-b*cos)*unit, z=-(pointZ(source,id)-oz)*unit;
    const rx=pointX(ref,id),ry=pointY(ref,id),rz=pointZ(ref,id);
    return {
      x:rx, y:ry, u:x-rx, v:y-ry,
      dx:signedLimit(x-z*yaw-rx,1.55),
      dy:signedLimit(y+z*pitch-ry,1.65),
      dz:signedLimit(z+x*yaw-y*pitch-rz,1.45),
    };
  });
  return {landmarks,unit,cos,sin,ox,oy};
}

function faceMask(x,y,z,outline) {
  // A soft anatomical boundary prevents the source background, hairline
  // and collar from appearing on the cheeks or the back of the neck.
  if (z < -6 || y>8 || y< -14 || Math.abs(x)>8.4) return 0;
  let d=50;
  for (let i=0; i<faceOutline.length; i++) {
    const a=outline[i], b=outline[(i+1)%faceOutline.length];
    const dx=b.x-a.x,dy=b.y-a.y;
    d=Math.min(d,((x-a.x)*dy-(y-a.y)*dx)/Math.max(.001,Math.sqrt(dx*dx+dy*dy)));
  }
  // Spread the join over the temples, forehead and jaw. Retain the actual
  // eyebrows, eyes, nose and lips instead of fading their outer corners.
  const ax=Math.abs(x);
  const eyes=soft(1.22,.81,Math.hypot((ax-3.1)/2.3,(y-.65)/2.18));
  const mouth=soft(1.28,.8,Math.hypot(x/3.2,(y+6.9)/2.25));
  const nose=soft(1.25,.84,Math.hypot(x/2.1,(y+3.45)/3.43));
  const chin=soft(1.25,.78,Math.hypot(x/3.09,(y+8.8)/2.39));
  const feature=Math.max(eyes,mouth,nose,chin*.72);
  const skin=soft(.08,3.63,d)*soft(-5.4,-1.15,z);
  const detail=soft(.06,1.27,d)*soft(-5,-1.9,z);
  return skin*.89*(1-feature)+detail*feature;
}

export async function prepareHead(c,face,transform,memo) {
  const ref = new Float32Array(await characterBinary('head-'+c.model));
  const projection = face && alignFace(face.points,ref);
  const amount=face?.preset ? .89 : c.likeness/100;
  const fieldForPhoto=face && !face.preset ? portraitField(face.points,ref) : null;
  const fitted=fieldForPhoto && validSideFit(face.side) ? refineProfile(fieldForPhoto,c.model,face.side) : fieldForPhoto;
  const strength=face?.preset ? .82 : amount;
  const f=c.features;
  const {headScale,joints,height,base}=transform;
  // Keep the contour obtained from a personal portrait. Only a small part
  // of the estimated volume is applied to an already measured face.
  const volume=transform.composition.faceVolume*(face && !face.preset ? 1-.85*amount : 1);
  const centerY=height+(joints.eye[1]-base)*headScale;
  const centerZ=joints.eye[2]*height/base;

  // The editor reuses the same portrait during a drag. The weighted
  // projection for a vertex only depends on its head-local coordinates,
  // the reference mesh, the source landmarks, side proportions and likeness.
  // Store those three coordinates plus UV, mask and XYZ displacement.
  // Cheek volume and every manual face control still run on each frame.
  function projectionBuffer(length) {
    if(!memo || !projection) return null;
    const points=face.preset?face.points.buffer:face.points;
    if(memo.points!==points || memo.side!==face.side || memo.model!==c.model || memo.strength!==strength || memo.field?.length!==length*3) {
      memo.points=points;
      memo.side=face.side;
      memo.model=c.model;
      memo.strength=strength;
      if(memo.field?.length!==length*3) memo.field=new Float64Array(length*3);
      memo.field.fill(NaN);
    }
    return memo.field;
  }
  function applyHead(positions,part) {
    const photo=new Float32Array(positions.length);
    const field=part===0?projectionBuffer(positions.length):null;
    for(let i=0;i<positions.length;i+=3) {
      const y=(positions[i+1]-centerY)/headScale;
      if(y < -15 || y>10.9) continue;
      const x=positions[i]/headScale, z=(positions[i+2]-centerZ)/headScale;
      if(z < -8.5) continue;
      const ax=Math.abs(x);
      const front=soft(-8,-2.5,z)*soft(-15,-10,y)*soft(10.5,5.6,y);
      const sign=x<0?-1:1;
      const eye=soft(2.62,1.24,Math.hypot(ax-3.1,y*1.52))*soft(-2.,0.,z);
      const jaw=soft(-3.2,-8.5,y)*soft(-14.,-10.,y);
      const nose=soft(2.9,1.23,ax)*soft(1.,-2.,y)*soft(-6.3,-4.4,y)*soft(-1.,1.,z);
      const lips=soft(4.5,2.4,ax)*soft(2.1,1.1,Math.abs(y+7))*soft(-2.,.5,z);
      const tipY=c.model==='m'?-3.94:-2.93, lipY=c.model==='m'?-7.15:-6.24;
      const central=soft(2.5,1.1,ax)*soft(-.45,1.85,z);
      const tip=central*soft(2.36,.42,Math.abs(y-tipY));
      const bridge=central*soft(2.85,.54,Math.abs(y-tipY*.31));
      const mouth=soft(3.55,1.48,ax)*soft(2.04,.83,Math.abs(y-lipY))*soft(-1.3,1.75,z);
      let dx=x*f.faceWidth*.00105 + x*jaw*f.jaw*.0018;
      dx+=eye*(sign*f.spacing*.0062+(x-sign*3.1)*f.eyeSize*.00175);
      dx+=x*(nose*f.noseWidth*.0026+lips*f.mouth*.00184);
      let dy=y*eye*f.eyeSize*.0023-f.chin*.008*soft(-7.3,-11.6,y);
      let dz=nose*f.noseDepth*.0089+soft(-7.6,-10.75,y)*f.chin*.004;
      dy+=eye*y*f.eyeOpening*.0032+tip*f.noseTip*.0054;
      dy+=mouth*(y-lipY)*f.lipFullness*.003;
      dz+=bridge*f.noseBridge*.0055+mouth*(f.lipDepth*.0062+f.lipFullness*.002);
      dz+=eye*f.eyeDepth*.0046+soft(-7.3,-10.05,y)*soft(5,2,ax)*f.chinDepth*.0089;
      if(part===0 && y<1 && y>-13.5) {
        const h=y-(c.model==='m'?0:1.28);
        const cheek=soft(1,-4,h)*soft(-12.7,-7.3,h)*soft(.6,4.1,ax);
        const round=cheek*(volume+f.cheeks*.0075);
        const underChin=soft(-6,-10,h)*soft(-13.3,-11,h)*volume;
        dx+=x*(round*.16+underChin*.045);
        dy-=round*.38+underChin*.36;
        dz+=round*.48-underChin*.09;
      }
      const q=i*3;
      if (field && field[q]===x && field[q+1]===y && field[q+2]===z) {
        photo[i]=field[q+3];
        photo[i+1]=field[q+4];
        photo[i+2]=field[q+5];
        dx+=field[q+6];
        dy+=field[q+7];
        dz+=field[q+8];
      } else if (projection && front>.001 && ax<8.5) {
        const {landmarks,unit,cos,sin,ox,oy}=projection;
        let du=0,dv=0,uWeight=0,gx=0,gy=0,gz=0,gWeight=0;
        // Keep the original material registration and stock face presets.
        // Personal geometry uses the denser, pose-corrected field instead.
        for(let l=0;l<landmarks.length;l++) {
          const pt=landmarks[l];
          const a=x-pt.x,b=y-pt.y,r=a*a+b*b;
          if(r>30) continue;
          const weight=1/((r+.19)*(r+.19));
          du+=pt.u*weight; dv+=pt.v*weight; uWeight+=weight;
          if(!fitted) {
            const geometry=1/((r+1.05)*(r+1.05));
            gx+=pt.dx*geometry; gy+=pt.dy*geometry; gz+=pt.dz*geometry; gWeight+=geometry;
          }
        }
        if(uWeight>0) {
          const u=(x+du/uWeight)/unit, v=(y+dv/uWeight)/unit;
          photo[i]=ox+u*cos+v*sin;
          photo[i+1]=oy+u*sin-v*cos;
          photo[i+2]=faceMask(x,y,z,landmarks);
          const effect=strength*(fitted?1:soft(-7.5,-2,z));
          const move=fitted?fitted(x,y,z):[gx/gWeight,gy/gWeight,.57*gz/gWeight];
          const fx=effect*move[0], fy=effect*move[1], fz=effect*move[2];
          if(field) {
            field[q]=x; field[q+1]=y; field[q+2]=z;
            field[q+3]=photo[i]; field[q+4]=photo[i+1]; field[q+5]=photo[i+2];
            field[q+6]=fx; field[q+7]=fy; field[q+8]=fz;
          }
          dx+=fx;
          dy+=fy;
          dz+=fz;
        }
      }
      const k=headScale*front*(part===4?.58:1);
      if(part===4 && y>1.5 && z>-5.5) {
        dz+=.37*soft(1.5,4.7,y);
        dx+=sign*.19*soft(3.,6.,ax);
      }
      positions[i]+=dx*k;
      positions[i+1]+=dy*k;
      positions[i+2]+=dz*k;
    }
    return photo;
  }
  return {applyHead,amount};
}
