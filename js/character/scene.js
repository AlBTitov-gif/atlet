import { resolvedCharacter, figureMeasurements } from '../character.js';
import { characterGeometry, characterTexture, characterBinary } from './assets.js';
import { meshBuffers, drawAthlete } from './studio-gl.js';
import { buildBody } from './sculpt.js';
import { presetFace, prepareHead } from './face-shape.js';
import { makeEyewear } from './eyewear.js';
import { hairAsset, fitStrands } from './hair.js';
import { muscleZones } from './load-zones.js';
import { detailCoordinates, naturalCoordinates } from './detail-map.js';

export async function makeAthlete(raw, profile, portrait, faceMemo) {
  const c=resolvedCharacter(raw,profile);
  const sizes=figureMeasurements(c,profile);
  const extras=['eye','brow','lash'];
  if (c.hair!=='shaved') extras.push(hairAsset(c.hair));
  const [surface,body,skin,ao,assets,detail,facialHair,natural,shoes]=await Promise.all([
    characterGeometry('surface'), characterGeometry('body-'+c.model),characterTexture('skin-'+c.model),
    characterBinary('ao-'+c.model),Promise.all(extras.map(name=>Promise.all([characterGeometry(name),characterTexture(name)]))),
    characterTexture('relief-'+c.model),characterTexture('look-4'),
    characterTexture('natural-'+c.model),
    c.shoes==='bare'?null:Promise.all([characterGeometry('runners'),characterTexture(c.shoes==='high'?'high':'runners')]),
  ]);
  const {positions,local,transform}=buildBody(c,sizes,body,surface);
  const face=portrait || (c.faceType==='neutral'?null:await presetFace(c));
  const head=await prepareHead(c,face,transform,faceMemo);
  const photo=head.applyHead(positions,0);
  const zones=muscleZones(surface,local,transform);
  const detailUV=detailCoordinates(c.model,body,surface);
  const naturalUV=naturalCoordinates(c.model,body,surface);
  const parts=[{piece:0,image:skin,mesh:meshBuffers(surface,positions,local,new Uint8Array(ao),photo,zones,detailUV,naturalUV)}];
  let crown=transform.height;
  for(let k=0;k<assets.length;k++) {
    const [mesh,image]=assets[k];
    const coords=mesh[c.model];
    const pos=new Float32Array(coords.length);
    for(let i=0;i<pos.length;i+=3) {
      transform.head(coords[i]/160,coords[i+1]/160,coords[i+2]/160,pos,i);
    }
    const projection=head.applyHead(pos,k+1);
    if(k===3) {
      fitStrands(c,transform,pos,projection);
      for(let i=1;i<pos.length;i+=3) crown=Math.max(crown,pos[i]);
    }
    parts.push({piece:k+1,image,mesh:meshBuffers(mesh,pos,null,null,projection)});
  }
  if(c.glasses!=='none') makeEyewear(c,transform).forEach((mesh,i)=>{
    parts.push({piece:i+5,image:null,mesh:meshBuffers(mesh,mesh.positions)});
  });
  if(shoes) {
    const [mesh,image]=shoes;
    const coords=new Float32Array(mesh[c.model].length);
    for(const [style,weight] of transform.blend) {
      const source=mesh[style==='regular'?c.model:c.model+'_'+style];
      for(let i=0;i<coords.length;i++) coords[i]+=weight*source[i];
    }
    const pos=new Float32Array(coords.length);
    const garment=new Float32Array(coords.length/3*4);
    for(let i=0;i<pos.length;i+=3) {
      const y=coords[i+1]/160;
      const foot=Math.min(1,Math.max(0,(14-y)/6));
      transform.apply(coords[i]/160,y,coords[i+2]/160,0,foot,pos,i,garment);
    }
    parts.push({piece:7,image,mesh:meshBuffers(mesh,pos)});
  }
  let outer=0;
  for(let i=0;i<positions.length;i+=3) {
    const x=positions[i],z=positions[i+2]-3;
    outer=Math.max(outer,x*x+z*z);
  }
  const radius=Math.sqrt(outer);
  return {c,parts,transform,sizes,face,amount:head.amount,detail,natural,facialHair,radius,crown};
}

export function studioCamera(target, scene, {angle=0,zoom='body',heat=null,measure='',side=0,lens}={}) {
  const {height,headScale,base,joints}=scene.transform;
  const close=zoom==='face';
  const faceHeight=height+(joints.eye[1]-base)*headScale;
  const pivot=close?joints.eye[2]*height/base-7*headScale:3;
  const aspect=target.height/target.width;
  const topRoom=Math.max(0,((scene.crown||height)-faceHeight)/headScale-12.15);
  let span=close?Math.max(33.6+topRoom,26*aspect)*headScale:
    zoom==='torso'?Math.max(height*.54,scene.sizes.shoulders*1.32*aspect):
    Math.max(height*1.065,scene.radius*2.08*aspect);
  let center=close?faceHeight-(3-topRoom*.5)*headScale:height*(zoom==='torso'?.748:.505);
  if(measure==='height' && zoom==='body') {
    // Keep the floor and scale fixed while changing height.
    span=Math.max(237,span);
    center=span*.465;
  }
  let pan=0;
  if(lens && lens.scale>1) {
    pan=span*(lens.x-.5)/aspect;
    center+=span*(.5-lens.y);
    span/=lens.scale;
  }
  return {angle,heat,span,center,pivot,pan,side,measure:close || zoom==='torso' && measure==='height'?'':measure};
}

// Both figures share the scale in cm, the camera rotation, and the ground
// plane. Fitting each separately would hide changes in height and width.
export function comparisonCamera(canvas,first,second,view) {
  // Leave room to move both free sliders. Otherwise a taller or wider
  // variant would continually resize the fixed reference on narrow screens.
  const height=Math.max(first.crown,second.crown,view.previewPair?201:0);
  const radius=Math.max(first.radius,second.radius,view.previewPair?56:0);
  const span=Math.max(height*1.05,radius*2.17*canvas.height/canvas.width);
  const center=Math.min(span*.47,height*.5);
  return {angle:view.angle,pivot:3,center,span,measure:view.measure,side:view.side,paired:true};
}

export function paintAthlete(target,scene,view={},camera=studioCamera(target,scene,view)) {
  if(scene.c.shapeOnly && scene.face && !scene.face.preset) {
    return drawAthlete(target,{...scene,face:null,amount:0},camera);
  }
  return drawAthlete(target,scene,camera);
}
