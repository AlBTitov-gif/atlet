import { loadBands } from './load-zones.js';
import { muscleDefinition } from '../character.js';
import { hairAsset } from './hair.js';

export const vertexFloats=26;
const hairLight = { crop:.22,wave:.108,bob:.134,bun:.246,long:.14,curls:.034,part:.25,
  pixie:.60,braid:.092,buzz:.154 };
function rgbFloat(hex) {
  return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
}
function trainingTint(tint) {
  return tint?[...tint.color.match(/\d+/g).map(x=>Number(x)/255),Number(tint.opacity)]:[0,0,0,0];
}

// Keep both renderers in the same colour space, with matching garment cuts,
// muscle keys, photo transfer, iris centres and limits.
export function studioPalette(scene,view) {
  const {c,face,sizes}=scene;
  function iris(id) {
    if(!face) return [0,0,.001];
    const points=face.points,x=points[id*3],y=points[id*3+1];
    let r=0;
    for(let i=1;i<=4;i++) r+=Math.hypot(points[(id+i)*3]-x,points[(id+i)*3+1]-y);
    return [x,y,Math.max(.001,r*.25)];
  }
  const definition=muscleDefinition(c,sizes)/100;
  return {
    female:Number(c.model==='f'),tone:hairLight[hairAsset(c.hair)]||.2,
    definition:view.heat ? .45+.55*definition : definition,
    hem:{shorts:.435,bike:.345,tights:.068}[c.bottoms],
    kit:{sport:0,tank:1,tee:2,stripe:3}[c.kit],
    beard:{none:0,stubble:1,full:2,moustache:3,circle:4}[c.beard],
    sunglasses:Number(c.glasses==='dark'),eyeTint:Number(c.tintEyes),
    shoes:c.shoes==='bare'?0:c.shoes==='dark'?2:1,
    leftIris:iris(468),rightIris:iris(473),
    skin:rgbFloat(c.skin),hair:rgbFloat(c.hairColor),iris:rgbFloat(c.eyes),
    shirt:rgbFloat(c.shirt),shortsColor:rgbFloat(c.shorts),
    likeness:face?scene.amount:0,
    heat:view.heat?loadBands.flatMap(id=>trainingTint(view.heat[id])):null,
  };
}
