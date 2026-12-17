// A measuring tape follows a cross-section of the actual deformed surface.
// Intersect the reference-height plane (arm axis for arm circumferences) with
// each triangle once. Keep the 3D intersections so rotations need only project.
import { vertexFloats } from './palette.js';
import { tapeGrip } from './picking.js';

const tapeCache=new WeakMap();

function figureJoint(transform,point) {
  const pos=[];
  transform.apply(...point,1,0,pos,0,[]);
  return pos;
}

export function tapeSection(scene,key) {
  if(tapeCache.get(scene)?.key===key) return tapeCache.get(scene);
  const {transform}=scene,{joints,base,height}=transform;
  const arm=['biceps','forearm','wrist'].includes(key);
  const single=arm || ['thigh','calf','ankle','armLength'].includes(key);
  const points=[];
  let closed=false;
  if(key==='armLength') {
    for(const k of ['shoulder','elbow','wrist']) points.push(figureJoint(transform,joints[k]));
  } else if(key==='shoulders') {
    const [x,y,z]=figureJoint(transform,joints.shoulder);
    const radius=(joints.size.shoulders*.5-joints.shoulder[0])*height/base;
    const edge=transform.limits.includes(key)?x+radius:scene.sizes.shoulders/2;
    points.push([-edge,y,z],[edge,y,z]);
  } else if(key==='inseam') {
    const top=[];
    transform.apply(0,joints.size.inseam,0,0,0,top,0,[]);
    points.push([0,0,0],top);
  } else if(key!=='height' && key!=='weight' && Array.isArray(joints.size[key])) {
    const {attributes:v,indices}=scene.parts[0].mesh;
    const at=arm?{biceps:.5,forearm:1.23,wrist:1.93}[key]:joints.size[key][2]/base;
    const axis=arm?11:9;
    let cx=0,cy=0,cz=0;
    for(let i=0;i<indices.length;i+=3) {
      for(let j=0;j<3;j++) {
        const a=indices[i+j]*vertexFloats,b=indices[i+(j+1)%3]*vertexFloats;
        const lo=v[a+axis],hi=v[b+axis];
        if(lo>at || hi<=at || (single && v[a]<0)) continue;
        if(arm?Math.min(v[a+12],v[b+12])<.42:Math.max(v[a+12],v[b+12])>.5) continue;
        const t=(at-lo)/(hi-lo);
        const x=v[a]+t*(v[b]-v[a]),y=v[a+1]+t*(v[b+1]-v[a+1]),z=v[a+2]+t*(v[b+2]-v[a+2]);
        cx+=x; cy+=y; cz+=z;
        points.push([x,y,z]);
      }
    }
    if(points.length>2) {
      cx/=points.length;cy/=points.length;cz/=points.length;
      const tilt=arm?.45:0;
      const phase=p=>Math.atan2(p[2]-cz,p[0]-cx+tilt*(p[1]-cy));
      points.sort((a,b)=>phase(a)-phase(b));
      closed=true;
    }
  }
  const tape={key,points,closed,single};
  tapeCache.set(scene,tape);
  return tape;
}

export function paintMeasurement(canvas,scene,camera,pixel=canvas.width/canvas.clientWidth) {
  const {measure:key,span,pivot,center,angle,pan=0}=camera;
  if(!key || key==='weight') return;
  const {width:w,height:h}=canvas;
  const ctx=canvas.getContext('2d');
  const sin=Math.sin(angle*Math.PI/180),cos=Math.cos(angle*Math.PI/180),scale=h/span;
  const yScreen=y=>h/2-(y-center)*scale;
  const lime='#d9ff6e';
  let handle;
  ctx.save();
  ctx.scale(pixel,pixel);
  ctx.lineCap=ctx.lineJoin='round';
  ctx.shadowBlur=3*pixel;
  ctx.shadowColor='#17202bd9';
  if(key==='height') {
    // The title and the date occupy the upper left corner. Keep labels on
    // the opposite side, with room for the rotate and zoom buttons.
    const x=camera.paired?w/pixel-14:canvas.clientWidth-Math.max(84,canvas.clientWidth*.155);
    const floor=yScreen(0)/pixel,top=yScreen(scene.sizes.height)/pixel;
    if(!camera.paired) handle=tapeGrip([[x,top]],key,canvas.clientWidth,canvas.clientHeight);
    ctx.beginPath();
    ctx.strokeStyle='#e6edfe66';
    ctx.lineWidth=1;
    ctx.font='10px sans-serif';
    ctx.textAlign='left';
    ctx.fillStyle='#e3edfa';
    for(let cm=0;cm<=220;cm+=10) {
      const y=yScreen(cm)/pixel;
      ctx.moveTo(x,y);ctx.lineTo(x+(cm%50===0?10:4),y);
      if(!camera.paired && cm%50===0 && cm && y>10 && y<canvas.clientHeight-9) ctx.fillText(cm,x+12,y+3);
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.strokeStyle=lime;
    ctx.lineWidth=1.6;
    ctx.moveTo(x-2,top);ctx.lineTo(x-2,floor);
    ctx.moveTo(x+3,top);ctx.lineTo(x-14,top);
    ctx.moveTo(x+3,floor);ctx.lineTo(x-14,floor);
    ctx.stroke();
    ctx.setLineDash([3,5]);
    ctx.strokeStyle='#d9ff6eb0';
    ctx.lineWidth=1;
    ctx.beginPath();
    ctx.moveTo(x-14,top);ctx.lineTo((w/2-pan*scale)/pixel,top);
    ctx.stroke();
  } else {
    const {points,single,closed}=tapeSection(scene,key);
    // Follow the limb the user tapped. At a side view keep the tape in
    // front of the torso, on the nearer of the two symmetric limbs.
    const sign=!single?1:camera.side && Math.abs(sin)<.64?camera.side:sin<0?-1:1;
    const projected=points.map(([x,y,z])=>[(w/2+(x*sign*cos-(z-pivot)*sin-pan)*scale)/pixel,
      yScreen(y)/pixel,x*sign*sin+(z-pivot)*cos]);
    const outer=single && Math.abs(cos)>.3?sign*Math.sign(cos):0;
    if(!camera.paired) handle=tapeGrip(projected,key,canvas.clientWidth,canvas.clientHeight,outer);
    const depth=projected.reduce((sum,p)=>sum+p[2],0)/projected.length;
    for(const front of (closed?[false,true]:[true])) {
      ctx.setLineDash(front?[]:[2,3]);
      ctx.strokeStyle=front?lime:'#e9ffc7a6';
      ctx.lineWidth=front?2.45:1.2;
      ctx.beginPath();
      for(let i=0;i<projected.length-(closed?0:1);i++) {
        const a=projected[i],b=projected[(i+1)%projected.length];
        if(closed && ((a[2]+b[2])/2>=depth)!==front) continue;
        ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);
      }
      ctx.stroke();
    }
    if(!closed) {
      ctx.fillStyle=lime;
      for(const [x,y] of projected) {
        ctx.beginPath();ctx.arc(x,y,3.35,0,Math.PI*2);ctx.fill();
      }
    }
  }
  ctx.restore();
  return handle;
}
