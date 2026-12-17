// Coordinates are in centimetres. X across the shoulders, Y from the floor up,
// Z toward the camera. All accessories pass through the same head transform.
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

export function bodyTransform(c,sizes,body) {
  const male = c.model === 'm', base = male ? 178 : 166;
  const joints = body.info[c.build], ref = joints.size;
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
  const neck=ratio('neck',.72,1.35), chest=ratio('chest',.74,1.42);
  const waist=ratio('waist',.66,1.92), hips=ratio('hips',.74,1.5);
  const thigh=ratio('thigh',.68,1.54), calf=ratio('calf',.68,1.47);
  const biceps=ratio('biceps',.67,1.6), forearm=ratio('forearm',.67,1.57);
  const headScale = 1 + .35*(scale-1);
  const shoulderSpan = limit('shoulders',sizes.shoulders/ref.shoulders,.73*scale,1.28*scale);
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
  const shoulderRadius=(ref.shoulders*.5-shoulder[0])*mixSize(scale,biceps,.45);
  const span=(shoulderSpan*ref.shoulders*.5-shoulderRadius)/shoulder[0];
  const width = Math.max(span, chest*.75);
  if (width>span+.01 && !limits.includes('shoulders')) limits.push('shoulders');
  // The male chest section meets the soft arm blend at the armpit. Correct
  // for the portion drawn toward the shoulder instead of the rib cage.
  const ribSize=chest+(male?bounded(.061*(chest-width),-.02,.022):0);
  const fullness=ramp(.463,.70,sizes.waist/height);
  const upperShift = (width-scale)*shoulder[0];
  const clearance = Math.max(0, (chest*ref.chest[0]*.17 + biceps*ref.biceps[0]*.16 + .6)
    - (shoulder[0]*width+.50*length*upper.x), (waist*ref.waist[0]*.17 + forearm*ref.forearm[0]*.17 + .6)
    - (shoulder[0]*width+length*upper.x));
  const turn = Math.min(.50,clearance/(-upper.y*length));
  const ca=Math.cos(turn), sa=Math.sin(turn);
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
        const join = ramp(.428,.49,h);
        let factor, centerX, centerZ;
        const kneeRadius=mixSize(scale,(calf+thigh)*.50,.36);
        if (h<.30) {
          const ankle=ramp(.048,.19,h);
          factor=mixSize(scale,calf,ankle);
          factor=mixSize(factor,kneeRadius,ramp(.21,.30,h));
          centerX=mixSize(joints.ankle[0],ref.calf[1],ankle);
          centerZ=mixSize(joints.ankle[2],ref.calf[3],ankle);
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
        if (h<.625) {
          const t=ramp(.49,.625,h);
          size=mixSize(hips,waist,t);
          center=mixSize(ref.hips[3],ref.waist[3],t);
        } else if (h<chestH) {
          const t=ramp(.625,chestH,h);
          size=mixSize(waist,ribSize,t);
          center=mixSize(ref.waist[3],ref.chest[3],t);
        } else {
          const t=ramp(chestH,.815,h);
          size=mixSize(ribSize,width,t);
          center=mixSize(ref.chest[3],shoulder[2],t);
          const collar=ramp(.818,.864,h);
          size=mixSize(size,neck,collar);
          center=mixSize(center,ref.neck[3],collar);
        }
        X=u*size;
        Z=z*scale+(z-center)*(size-scale);
        if (fullness>0 && h<chestH) {
          // A fuller abdomen gains more depth than width. Balance the two axes
          // at the waist section and let the forward offset taper into the ribs.
          const belly=fullness*ramp(.496,.602,h)*ramp(chestH,.628,h);
          X*=1-.065*belly;
          Z+=belly*(1.9*scale+(z-center)*size*.105);
        }
        const faceJoin=ramp(.866,.895,h);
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
        radius=mixSize(radius,scale,ramp(1.30,1.96,distance));
        const bone=mixSize(length,scale,ramp(1.98,2.4,distance));
        const tail=Math.max(0,tb-1)*(bone-length);
        const rx=tx*length+tail*lower.x+(u-shoulder[0]-tx)*radius;
        const ry=ty*length+tail*lower.y+(y-shoulder[1]-ty)*radius;
        const xa=shoulder[0]*scale+upperShift+rx*ca-ry*sa;
        const ya=shoulderY+ry*ca+rx*sa;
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
  return {apply,head,base,height,joints,headScale,limits};
}

export function buildBody(c,sizes,body,surface) {
  const transform=bodyTransform(c,sizes,body);
  const positions=new Float32Array(body.regular.length);
  const local=new Float32Array(surface.parts.length);
  const delta=c.build==='regular'?null:body[c.build];
  const source = index=>body.regular[index]/160+(delta?delta[index]/36:0);
  for (let i=0,j=0;i<positions.length;i+=3,j+=4) {
    transform.apply(source(i),source(i+1),source(i+2),surface.parts[j]/255,surface.parts[j+3]/255,positions,i,local);
  }
  return {positions,local,transform};
}
