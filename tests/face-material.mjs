import assert from 'node:assert/strict';
import { balanceFace, faceLighting } from '../js/character/face-material.js';

// Artificial tilted light, a small dark mark, and two iris samples. No photos.
const side=56;
const points=new Float32Array(478*3);
for(const [id,x,y] of [[468,18,19],[473,38,19],[33,14,19],[133,22,19],[263,42,19],
  [362,34,19],[61,22,38],[291,34,38],[13,28,38]]) {
  points[id*3]=(x+.5)/side;
  points[id*3+1]=(y+.5)/side;
}
const index=(x,y)=>(y*side+x)*4;
const tone=[176,121,96];
const source=new Uint8ClampedArray(side*side*4);
for(let x=0;x<side;x++) for(let y=0;y<side;y++) {
  const scale=.62+x*.76/side;
  source.set([...tone.map((v,c)=>v*scale+(c-1)*(x-28)*.47),255],index(x,y));
}
source.set([24,66,72,255],index(18,19));
source.set([27,60,78,255],index(38,19));
source.set([66,42,30,255],index(29,31));
const at=(pixels,x,y)=>pixels.slice(index(x,y),index(x,y)+4);
const light=faceLighting(source,side,.7,tone);
assert.ok(light.every(x=>Number.isFinite(x) && x>0));
for(const target of [[98,64,43],tone,[243,198,170]]) {
  const result=source.slice();
  balanceFace(result,side,side,points,tone,target,light,side);
  for(const x of [18,38]) assert.deepEqual(at(result,x,19),at(source,x,19));
  const l=at(result,11,26),r=at(result,45,26);
  for(let k=0;k<3;k++) {
    assert.ok(Math.abs(l[k]-r[k])<.17*target[k], 'uneven light after matching');
    assert.ok(Math.abs((l[k]+r[k])*.5-target[k])<.08*target[k], 'skin colour mismatch');
  }
  assert.ok(at(result,29,31)[0]<at(result,30,31)[0]*.63,'lost local contrast');
  assert.ok(result.every((v,k)=>k%4!==3 || v===255));
}
console.log('PASS: portrait lighting, colour cast, skin matching, iris and detail retention');
