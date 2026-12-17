import { vertexFloats } from './palette.js';

// The camera is orthographic. Cast one ray through the touched point on the
// current body and interpolate its undeformed coordinates. A hidden upper arm
// cannot intercept a tap on the visible torso in a side or back view.
function regionAt(local,scene) {
  const x=Math.abs(local[0]),h=local[1],arm=local[4];
  const distance=local[3];
  if(arm>.39 && distance>=0) {
    if(distance<.23) return 'shoulders';
    if(distance<.96) return 'biceps';
    if(distance<1.73) return 'forearm';
    return distance<2.14?'wrist':'armLength';
  }
  if(h>.888) return 'height';
  if(h>.835) return 'neck';
  if(h>.78 && x>7.5) return 'shoulders';
  if(h>.5*(scene.transform.joints.size.chest[2]/scene.transform.base+.625)) return 'chest';
  if(h>.605) return 'waist';
  if(h>.548) return 'belly';
  if(h>.45) return 'hips';
  if(h>.303) return 'thigh';
  if(h>.131) return 'calf';
  if(h>.055) return 'ankle';
  return 'inseam';
}

export function pickMeasurement(scene,camera,width,height,x,y) {
  if(!scene || !camera || !(width>0 && height>0) || x<0 || y<0 || x>width || y>height) return null;
  const {attributes:v,indices}=scene.parts[0].mesh;
  const cos=Math.cos(camera.angle*Math.PI/180),sin=Math.sin(camera.angle*Math.PI/180);
  const scale=camera.span/height;
  const qx=(x-width*.5)*scale+(camera.pan||0),qy=camera.center+(.5*height-y)*scale;
  const projected=i=>v[i]*cos-(v[i+2]-camera.pivot)*sin;
  const depth=i=>v[i]*sin+(v[i+2]-camera.pivot)*cos;
  const local=new Float32Array(5);
  let nearest=-Infinity;
  for(let t=0;t<indices.length;t+=3) {
    const a=indices[t]*vertexFloats,b=indices[t+1]*vertexFloats,c=indices[t+2]*vertexFloats;
    const ay=v[a+1]-qy,by=v[b+1]-qy,cy=v[c+1]-qy;
    if((ay<0 && by<0 && cy<0) || (ay>0 && by>0 && cy>0)) continue;
    const ax=projected(a)-qx,bx=projected(b)-qx,cx=projected(c)-qx;
    const area=(bx-ax)*(cy-ay)-(cx-ax)*(by-ay);
    if(Math.abs(area)<1e-8) continue;
    const u=(bx*cy-cx*by)/area, w=(cx*ay-ax*cy)/area, k=1-u-w;
    if(u<-.00001 || w<-.00001 || k<-.00001) continue;
    const z=u*depth(a)+w*depth(b)+k*depth(c);
    if(z<=nearest) continue;
    nearest=z;
    for(let i=0;i<local.length;i++) local[i]=u*v[a+8+i]+w*v[b+8+i]+k*v[c+8+i];
  }
  const hitRegion=point=>({key:regionAt(point,scene),side:point[0]<0?-1:1});
  if(nearest!==-Infinity) return hitRegion(local);
  // A small tolerance helps on narrow wrists, ankles and fingers.
  let distance=(8*scale)**2,hit=-1;
  for(let i=0;i<v.length;i+=vertexFloats) {
    const dy=v[i+1]-qy;
    if(dy*dy>distance) continue;
    const dx=projected(i)-qx;
    if(dx*dx+dy*dy<distance) {hit=i;distance=dx*dx+dy*dy;}
  }
  return hit===-1?null:hitRegion(v.subarray(hit+8,hit+13));
}

// Place the adjustment grip outside the tape, keeping the turn and zoom
// controls usable. It follows the projected endpoint as the body turns.
export function tapeGrip(points,axis,width,height,outer=0) {
  let anchor,sign=1;
  if(!points.length) return null;
  if(axis==='height') {
    anchor=points[0];
    sign=-1;
  } else if(axis==='armLength' || axis==='inseam') {
    anchor=axis==='armLength'?points.at(-1):points[1];
    sign=axis==='armLength'?1:-1;
  } else {
    let left=points[0],right=points[0];
    for(const point of points) {
      if(point[0]<left[0]) left=point;
      if(point[0]>right[0]) right=point;
    }
    // Panning can put the centre of a wrist past the screen centre. Its
    // outside edge and the drag direction still belong to the same arm.
    sign=outer || (right[0]+left[0]<width-.5?-1:1);
    if(sign>0 && right[0]>width-12 && left[0]>=12) sign=-1;
    else if(sign<0 && left[0]<12 && right[0]<=width-12) sign=1;
    anchor=sign<0?left:right;
  }
  if(anchor[1]<-8 || anchor[1]>height+8) return null;
  if((anchor[0]<0 || anchor[0]>width) && !points.some(p=>p[0]>=0 && p[0]<=width)) return null;
  const vertical=['height','armLength','inseam'].includes(axis);
  const side=vertical?(anchor[0]<width*.5?-1:1):sign;
  const y=Math.min(height-26,Math.max(26,anchor[1]));
  const middle=Math.abs(y-height/2)<46;
  const narrow=width<260;
  const minX=y<72?Math.min(width*.5,132):y>height-70?(narrow?70:101):middle?70:23;
  const maxX=width-(y>height-70?(narrow?98:144):y<70 || middle?70:23);
  const gap=['waist','belly','chest','hips','thigh','inseam','neck'].includes(axis)?53:28;
  const left=axis==='height'?anchor[0]-19:anchor[0]+side*gap;
  const x=Math.max(minX,Math.min(maxX,left));
  return {x,y,sign,vertical};
}
