// Coordinates are in centimetres. X across the shoulders, Y from the floor up,
// Z toward the camera. All accessories pass through the same head transform.
import { bodyComposition } from '../character.js';

const bounded = (x,lo,hi) => Math.min(hi,Math.max(lo,x));
function ramp(a,b,x) {
  const t = bounded((x-a)/(b-a),0,1);
  return t*t*(3-2*t);
}
const mixSize = (a,b,t) => a+(b-a)*t;

export function surfaceNormals(positions, mesh) {
  const normals = new Float32Array(positions.length);
  const {tri,vertex} = mesh;
  for (let t=0;t<tri.length;t+=3) {
    const a=vertex[tri[t]]*3, b=vertex[tri[t+1]]*3, c=vertex[tri[t+2]]*3;
    const dx=positions[b]-positions[a], dy=positions[b+1]-positions[a+1], dz=positions[b+2]-positions[a+2];
    const ex=positions[c]-positions[a], ey=positions[c+1]-positions[a+1], ez=positions[c+2]-positions[a+2];
    const x=dy*ez-dz*ey, y=dz*ex-dx*ez, z=dx*ey-dy*ex;
    normals[a]+=x; normals[a+1]+=y; normals[a+2]+=z;
    normals[b]+=x; normals[b+1]+=y; normals[b+2]+=z;
    normals[c]+=x; normals[c+1]+=y; normals[c+2]+=z;
  }
  for (let i=0;i<normals.length;i+=3) {
    const x=normals[i],y=normals[i+1],z=normals[i+2];
    const len=Math.sqrt(x*x+y*y+z*z)||1;
    normals[i]/=len; normals[i+1]/=len; normals[i+2]/=len;
  }
  return normals;
}

function armAxis(a,b) {
  const x=b[0]-a[0], y=b[1]-a[1], z=b[2]-a[2];
  return {x,y,z,inv:1/(x*x+y*y+z*z)};
}

// Interpolate the body, landmarks, garment anchors and tape sections with
// the same weights. Visual changes stay continuous across build labels.
function anatomyMix(c,composition) {
  const {mass,muscularity}=composition;
  const anchors=c.model==='m'?[51,65,78,97,125]:[42,51,61,79,105];
  const targets=['thin','slim','relaxed','broad','full'];
  let i=1;
  while(i<4 && mass>anchors[i]) i++;
  const t=ramp(anchors[i-1],anchors[i],mass), strength=muscularity/100;
  const result={};
  result[targets[i-1]]=(1-t)*(1-strength);
  result[targets[i]]=t*(1-strength);
  result.fit=strength**1.5;
  result.regular=strength-result.fit;
  return Object.entries(result).filter(([,n])=>n>0);
}

function anatomyReference(body,blend) {
  const sum=fn=>blend.reduce((n,[key,weight])=>n+fn(body.info[key])*weight,0);
  const joints={size:{}};
  for(const [key,value] of Object.entries(body.info.regular)) {
    // The eye is registered to the same point in all packed morphs.
    // Keep that fixed frame exact while weights vary under the pointer.
    if(key==='eye') joints.eye=value.slice();
    else if(key!=='size') joints[key]=value.map((_,i)=>sum(s=>s[key][i]));
  }
  for(const [key,value] of Object.entries(body.info.regular.size)) {
    joints.size[key]=Array.isArray(value)?value.map((_,i)=>sum(s=>s.size[key][i])):sum(s=>s.size[key]);
  }
  return joints;
}

export function bodyTransform(c,sizes,body,referencePose=false) {
  const male = c.model === 'm', base = male ? 178 : 166;
  const composition=bodyComposition(c,sizes);
  const blend=anatomyMix(c,composition);
  const joints=anatomyReference(body,blend), ref=joints.size;
  const {shoulder,elbow,wrist} = joints;
  const upper = armAxis(shoulder,elbow), lower = armAxis(elbow,wrist);
  const limits = [];
  function limit(key,n,lo,hi) {
    if (n<lo || n>hi) limits.push(key);
    return bounded(n,lo,hi);
  }
  // Restrict impossible combinations visually, without editing the user's tape readings.
  const height = sizes.height;
  const scale = height/base;
  const ratio = (key,lo,hi)=>limit(key,sizes[key]/ref[key][0],lo*scale,hi*scale);
  // The two meshes have different starting sections. In particular the
  // fuller female reference has a narrower neck and rib cage. Allow those
  // sections to grow with the surrounding tissue at higher body mass.
  const broadTorso=ramp(male?100:80,male?155:127,composition.mass);
  const neck=ratio('neck',.72,1.35+broadTorso*(male?.1:.22));
  const chest=ratio('chest',.74,1.42+broadTorso*(male?.1:.22));
  const waist=ratio('waist',.66,1.92), hips=ratio('hips',.74,1.5);
  const abdomen=ratio('belly',.65,1.9);
  const thigh=ratio('thigh',.68,1.54), calf=ratio('calf',.68,1.47);
  const biceps=ratio('biceps',.67,1.6), forearm=ratio('forearm',.67,1.57);
  const cuff=ratio('wrist',.63,1.63), sock=ratio('ankle',.64,1.54);
  const headScale = 1 + .35*(scale-1);
  const shoulderSpan = limit('shoulders',sizes.shoulders/ref.shoulders,.70*scale,1.32*scale);
  const length = limit('armLength',sizes.armLength/ref.armLength,.87*scale,1.38*scale);
  const leg = limit('inseam',sizes.inseam/height,.392,.535)*height;
  const crotch = ref.inseam, legScale=leg/crotch;
  const top = base*.865;
  const torsoScale = (height-headScale*(base-top)-leg)/(top-crotch);
  const extraHip = (hips-scale)*ref.hips[0]*.15;
  const shoulderY = leg+(shoulder[1]-crotch)*torsoScale;
  const shoulderZ = shoulder[2]*scale;
  // Width is measured between the outer deltoids. Subtract their radii before
  // placing the shoulder joints, so bigger arms do not also widen the torso.
  const shoulderRadius=(ref.shoulders*.5-shoulder[0])*mixSize(scale,biceps,.45)+
    (referencePose?0:ramp(.6,.79,sizes.chest/height)*scale*.52);
  const span=(shoulderSpan*ref.shoulders*.5-shoulderRadius)/shoulder[0];
  const width = Math.max(span, chest*.75);
  if (width>span+.01 && !limits.includes('shoulders')) limits.push('shoulders');
  const ribDepth=ramp(1.075,1.44,chest/scale)*(male?.04:.09);
  const neckOffset=Math.max(0,neck-scale)*(male?2.36:2.88);
  const fullness=(composition.bellyCurve-15)/85;
  const softness=Math.max(0,fullness)**1.45;
  const narrowRibs=ramp(male?69:55,male?52:41,composition.mass);
  const upperShift = (width-scale)*shoulder[0];
  const clearance = Math.max((chest*ref.chest[0]*.17*(1-ribDepth) + biceps*ref.biceps[0]*.155 + .1)
    - (shoulder[0]*width+.50*length*upper.x), (waist*ref.waist[0]*.17 + forearm*ref.forearm[0]*.17 + .6)
    - (shoulder[0]*width+length*upper.x));
  const turn=referencePose?0:bounded(clearance/(-upper.y*length),-.125,.208);
  const foreTurn=referencePose?0:-.214+.42*turn;
  const ca=Math.cos(turn), sa=Math.sin(turn);
  const cb=Math.cos(foreTurn), sb=Math.sin(foreTurn);
  function head(x,y,z,out,i) {
    out[i]=x*headScale;
    out[i+1]=height+(y-base)*headScale;
    out[i+2]=(z-joints.eye[2])*headScale+joints.eye[2]*scale;
  }

  function apply(x,y,z,arm,foot,out,i,attributes) {
    const h=y/base, sign=x<0?-1:1, u=Math.abs(x);
    let X=u*scale, Y=y<crotch ? y*legScale : leg+(y-crotch)*torsoScale, Z=z*scale;
    let distance=-1;

    if (h>=.895) {
      head(x,y,z,out,i);
    } else {
      if (h<.49) {
        const join = ramp(.424,crotch/base,h);
        let factor, centerX, centerZ;
        const kneeRadius=mixSize(scale,(calf+thigh)*.50,.36);
        if (h<.30) {
          const ankle=ramp(.087,.20,h);
          const footJoin=ramp(.045,.087,h);
          factor=mixSize(mixSize(scale,sock,footJoin),calf,ankle);
          factor=mixSize(factor,kneeRadius,ramp(.21,.30,h));
          centerX=mixSize(mixSize(joints.ankle[0],ref.ankle[1],footJoin),ref.calf[1],ankle);
          centerZ=mixSize(mixSize(joints.ankle[2],ref.ankle[3],footJoin),ref.calf[3],ankle);
          const k=ramp(.218,.30,h);
          centerX=mixSize(centerX,joints.knee[0],k);
          centerZ=mixSize(centerZ,joints.knee[2],k);
        } else {
          const k=ramp(.30,.415,h);
          factor=mixSize(kneeRadius,thigh,k);
          centerX=mixSize(joints.knee[0],ref.thigh[1],k);
          centerZ=mixSize(joints.knee[2],ref.thigh[3],k);
        }
        // Move the leg axes apart as the inner thighs grow. Keep the soles level.
        const gap=Math.max(extraHip*.57,(thigh-scale)*ref.thigh[0]*.16);
        const offset=mixSize(gap*.45,gap,ramp(.1,.40,h));
        X=mixSize(u*scale+(u-centerX)*(factor-scale)+offset,u*hips,join);
        Z=mixSize(z*scale+(z-centerZ)*(factor-scale),z*scale+(z-ref.hips[3])*(hips-scale),join);
        Y=mixSize(Y,y*scale,foot);
      } else {
        const chestH=ref.chest[2]/base;
        let size, center;
        if (h<.59) {
          const t=ramp(.49,.59,h);
          size=mixSize(hips,abdomen,t);
          center=mixSize(ref.hips[3],ref.belly[3],t);
        } else if (h<.625) {
          const t=ramp(.59,.625,h);
          size=mixSize(abdomen,waist,t);
          center=mixSize(ref.belly[3],ref.waist[3],t);
        } else if (h<chestH) {
          const t=ramp(.625,chestH,h);
          size=mixSize(waist,chest,t);
          center=mixSize(ref.waist[3],ref.chest[3],t);
        } else {
          const t=ramp(chestH,.815,h);
          size=mixSize(chest,width,t);
          center=mixSize(ref.chest[3],shoulder[2],t);
          const collar=ramp(.818,.864,h);
          size=mixSize(size,neck,collar);
          center=mixSize(center,ref.neck[3],collar);
        }
        X=u*size;
        Z=z*scale+(z-center)*(size-scale);
        if(ribDepth && h>.625 && h<.815) {
          // A larger rib cage expands in depth rather than forcing the
          // upper arms apart. Compensate for the circumference of this cut.
          const d=ribDepth*ramp(.625,chestH,h)*ramp(.815,chestH,h);
          const fix=1/(1+d*(ref.chest[4]+d*ref.chest[5]));
          X*=(1-d)*fix;
          Z+=(z-center)*size*((1+d)*fix-1);
        }
        if (h<chestH && h>.49) {
          // Change depth and width together. The tangent distribution of
          // each tape section compensates for the change in perimeter.
          const belly=fullness*ramp(.503,.596,h)*ramp(chestH,.634,h);
          // A large circumference gains volume on both flanks as well as
          // the front. Keep the requested perimeter when redistributing it.
          const depth=belly*(.107-broadTorso*(male?.046:.074));
          const t=ramp(.59,.625,h);
          const slope=mixSize(ref.belly[4],ref.waist[4],t);
          const bend=mixSize(ref.belly[5],ref.waist[5],t);
          const correction=1/(1+depth*(slope+depth*bend));
          const trim=narrowRibs*ramp(.625,.66,h)*ramp(chestH,.67,h)*.043;
          X*=(1-depth)*correction-trim;
          Z+=belly*(2.62-.62*broadTorso)*scale+(z-center)*size*((1+depth)*correction-1-trim);
          // Soften the transition into the waistband. Most of the extra
          // projection is below the navel. Keep this adjustment on the
          // anterior surface, clear of the hip and waist planes.
          const lowerBelly=ramp(.504,.562,h)*ramp(.595,.551,h);
          const curve=lowerBelly*(male?2.43:1.64)*ramp(0,ref.belly[0]*.112,z-center);
          // Shift the waist plane without changing its perimeter.
          const upperBelly=ramp(.581,.62,h)*ramp(chestH,.645,h);
          Z+=softness*scale*(curve+upperBelly*(male?.84:.37));
        }
        // The chin and throat share several height rows. Use depth as well
        // so a large neck cannot pull the front of the jaw out into a point.
        Z-=neckOffset*ramp(.814,.866,h);
        const chin=ramp(-4.1,-.38,z-joints.eye[2]+.17*u)*ramp(.858,.871,h);
        const faceJoin=Math.max(ramp(.866,.895,h),chin);
        X=mixSize(X,u*headScale,faceJoin);
        Y=mixSize(Y,height+(y-base)*headScale,faceJoin);
        Z=mixSize(Z,(z-joints.eye[2])*headScale+joints.eye[2]*scale,faceJoin);
      }
      if (arm>0) {
        // Work in the cross-section perpendicular to each bone, not horizontal slices.
        const ta=((u-shoulder[0])*upper.x+(y-shoulder[1])*upper.y+(z-shoulder[2])*upper.z)*upper.inv;
        const tb=((u-elbow[0])*lower.x+(y-elbow[1])*lower.y+(z-elbow[2])*lower.z)*lower.inv;
        const joint=ramp(.84,1.16,ta);
        distance=mixSize(ta,1+tb,joint);
        const tx=mixSize(ta*upper.x,upper.x+tb*lower.x,joint);
        const ty=mixSize(ta*upper.y,upper.y+tb*lower.y,joint);
        const tz=mixSize(ta*upper.z,upper.z+tb*lower.z,joint);
        const elbowScale=mixSize(scale,(biceps+forearm)*.5,.40);
        let radius=mixSize(mixSize(scale,biceps,.45),biceps,ramp(.05,.44,distance));
        radius=mixSize(radius,elbowScale,ramp(.56,.96,distance));
        radius=mixSize(radius,forearm,ramp(.96,1.23,distance));
        radius=mixSize(radius,cuff,ramp(1.30,1.93,distance));
        radius=mixSize(radius,scale,ramp(1.93,2.24,distance));
        const hand=scale*(.86+.14*bounded(sizes.wrist/(male?17:15)/scale,.75,1.18));
        const bone=mixSize(length,hand,ramp(1.98,2.4,distance));
        const tail=Math.max(0,tb-1)*(bone-length);
        const rx=tx*length+tail*lower.x+(u-shoulder[0]-tx)*radius;
        const ry=ty*length+tail*lower.y+(y-shoulder[1]-ty)*radius;
        // A relaxed forearm lies closer to the body than the upper arm.
        // Rotate it around the posed elbow so the joint lengths stay fixed.
        const ex=rx-upper.x*length,ey=ry-upper.y*length;
        const xa=shoulder[0]*scale+upperShift+rx*ca-ry*sa+joint*(ex*(cb-ca)-ey*(sb-sa));
        const ya=shoulderY+ry*ca+rx*sa+joint*(ey*(cb-ca)+ex*(sb-sa));
        const za=shoulderZ+tz*length+tail*lower.z+(z-shoulder[2]-tz)*radius;
        const blend=ramp(.025+.14*ramp(.795,.756,h),.96,arm);
        X=mixSize(X,xa,blend); Y=mixSize(Y,ya,blend); Z=mixSize(Z,za,blend);
      }
      out[i]=sign*X; out[i+1]=Y; out[i+2]=Z;
    }
    const a=i/3*4;
    attributes[a]=x;
    attributes[a+1]=h;
    attributes[a+2]=z;
    attributes[a+3]=distance;
  }
  const shoulderEdge=shoulder[0]*width+shoulderRadius;
  return {apply,head,base,height,joints,shoulderY,shoulderEdge,headScale,limits,composition,blend};
}

// An angled arm intersects the horizontal shoulder plane obliquely. The
// extra width varies with both its angle and thickness. Fit the outer cap
// after posing without moving any joints or the biceps tape (distance .5).
function fitDeltoids(positions,local,transform) {
  const {limits,shoulderY,height}=transform;
  const unit=height/172;
  let radius=0;
  for(let i=0;i<positions.length;i+=3) {
    const dy=Math.abs(positions[i+1]-shoulderY);
    if(dy>3*unit) continue;
    const distance=Math.max(0,dy-.65*unit);
    radius=Math.max(radius,Math.abs(positions[i])-2*distance*distance/unit);
  }
  const requested=transform.shoulderEdge-radius;
  const difference=bounded(requested,-2.6*unit,2.6*unit);
  if(requested!==difference) {
    if(!limits.includes('shoulders')) limits.push('shoulders');
    transform.shoulderEdge=radius+difference;
  }
  for(let i=0,j=0;i<positions.length;i+=3,j+=4) {
    const x=positions[i],dy=Math.abs(positions[i+1]-shoulderY);
    if(dy>10*unit || Math.abs(x)<.59*radius) continue;
    const cap=ramp(.59,.98,Math.abs(x)/radius)*ramp(10,1,dy/unit)*ramp(.49,.29,local[j+3]);
    positions[i]+=Math.sign(x)*difference*cap;
  }
}

export function buildBody(c,sizes,body,surface,referencePose=false) {
  const transform=bodyTransform(c,sizes,body,referencePose);
  const positions=new Float32Array(body.regular.length);
  const local=new Float32Array(surface.parts.length);
  const deltas=transform.blend.filter(([name])=>name!=='regular')
    .map(([name,n])=>[body[name],n/body.info[name].precision]);
  function source(index) {
    let value=body.regular[index]/160;
    for(let i=0;i<deltas.length;i++) value+=deltas[i][0][index]*deltas[i][1];
    return value;
  }
  for (let i=0,j=0;i<positions.length;i+=3,j+=4) {
    transform.apply(source(i),source(i+1),source(i+2),surface.parts[j]/255,surface.parts[j+3]/255,positions,i,local);
  }
  if(!referencePose) fitDeltoids(positions,local,transform);
  return {positions,local,transform};
}
