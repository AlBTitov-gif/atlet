import { resolvedCharacter, figureMeasurements } from '../character.js';
import { characterGeometry, characterTexture, characterBinary } from './assets.js';
import { meshBuffers, drawAthlete } from './studio-gl.js';
import { buildBody } from './sculpt.js';
import { presetFace, prepareHead } from './face-shape.js';
import { makeEyewear } from './eyewear.js';
import { muscleZones } from './load-zones.js';
import { detailCoordinates, naturalCoordinates } from './detail-map.js';

export async function makeAthlete(raw, profile, portrait) {
  const c=resolvedCharacter(raw,profile);
  const sizes=figureMeasurements(c,profile);
  const extras=['eye','brow','lash'];
  if (c.hair!=='shaved') extras.push(c.hair);
  const [surface,body,skin,ao,assets,detail,facialHair,natural,shoes]=await Promise.all([
    characterGeometry('surface'), characterGeometry('body-'+c.model),characterTexture('skin-'+c.model),
    characterBinary('ao-'+c.model),Promise.all(extras.map(name=>Promise.all([characterGeometry(name),characterTexture(name)]))),
    characterTexture('relief-'+c.model),characterTexture('look-4'),
    characterTexture('natural-'+c.model),
    c.shoes==='bare'?null:Promise.all([characterGeometry('runners'),characterTexture(c.shoes==='high'?'high':'runners')]),
  ]);
  const {positions,local,transform}=buildBody(c,sizes,body,surface);
  const face=portrait || (c.faceType==='neutral'?null:await presetFace(c));
  const head=await prepareHead(c,face,transform);
  const photo=head.applyHead(positions,0);
  const zones=muscleZones(surface,local,transform);
  const detailUV=detailCoordinates(c.model,body,surface);
  const naturalUV=naturalCoordinates(c.model,body,surface);
  const parts=[{piece:0,image:skin,mesh:meshBuffers(surface,positions,local,new Uint8Array(ao),photo,zones,detailUV,naturalUV)}];
  for(let k=0;k<assets.length;k++) {
    const [mesh,image]=assets[k];
    const coords=mesh[c.model];
    const pos=new Float32Array(coords.length);
    for(let i=0;i<pos.length;i+=3) {
      transform.head(coords[i]/160,coords[i+1]/160,coords[i+2]/160,pos,i);
    }
    const projection=head.applyHead(pos,k+1);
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
  let radius=0;
  for(let i=0;i<positions.length;i+=3) radius=Math.max(radius,Math.hypot(positions[i],positions[i+2]-3));
  return {c,parts,transform,sizes,face,amount:head.amount,detail,natural,facialHair,radius};
}

export function studioCamera(target, scene, {angle=0,zoom='body',heat=null,measure=''}={}) {
  const {height,headScale,base,joints}=scene.transform;
  const close=zoom==='face';
  const faceHeight=height+(joints.eye[1]-base)*headScale;
  const pivot=close?joints.eye[2]*height/base-7*headScale:3;
  const aspect=target.height/target.width;
  let span=close?Math.max(33.6,26*aspect)*headScale:
    zoom==='torso'?Math.max(height*.54,scene.sizes.shoulders*1.32*aspect):
    Math.max(height*1.065,scene.radius*2.08*aspect);
  let center=close?faceHeight-3*headScale:height*(zoom==='torso'?.748:.505);
  if(measure==='height' && zoom==='body') {
    // Keep the floor and scale fixed while changing height.
    span=Math.max(237,span);
    center=span*.465;
  }
  return {angle,heat,span,center,pivot,measure:zoom==='body'?measure:''};
}

export function paintAthlete(target,scene,view={}) {
  return drawAthlete(target,scene,studioCamera(target,scene,view));
}
