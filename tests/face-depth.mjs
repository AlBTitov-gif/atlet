import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { portraitField,registerPortrait } from '../js/character/face-relief.js';
import { traceSide,measureSide,validSideFit } from '../js/character/profile-fit.js';

for(const model of ['m','f']) {
  const data=readFileSync(new URL('../assets/character/head-'+model+'.bin',import.meta.url));
  const ref=new Float32Array(data.buffer,data.byteOffset,data.length/4);
  // Project a known head through an orthographic camera with roll, tilt,
  // translation and scale. The fitted geometry must remove the pose.
  function photograph(points) {
    const out=[];
    const turn=(a,b,t)=>[a*Math.cos(t)-b*Math.sin(t),a*Math.sin(t)+b*Math.cos(t)];
    for(let i=0;i<points.length;i+=3) {
      let [x,y,z]=points.slice(i,i+3);
      [y,z]=turn(y,z,.17);
      [x,z]=turn(x,z,-.19);
      [x,y]=turn(x,y,.23);
      out.push(.49+x/30,.38-y/30,.1-z/30);
    }
    return out;
  }
  const aligned=registerPortrait(photograph(ref),ref);
  for(let i=0;i<aligned.length;i++) {
    for(let k=0;k<3;k++) assert.ok(Math.abs(aligned[i][k]-ref[i*3+k])<1e-5);
  }
  // With the material completely absent, exercise local geometry changes
  // separately from translations or scaling of the whole face.
  for(const [id,axis] of [[4,2],[6,2],[159,1],[17,2],[199,2],[98,0]]) {
    const cloud=ref.slice();
    const [x,y,z]=ref.slice(3*id,3*id+3);
    for(let i=0;i<cloud.length;i+=3) {
      const r=Math.hypot(cloud[i]-x,cloud[i+1]-y);
      cloud[i+axis]+=.5*Math.exp(-r*r);
    }
    const field=portraitField(photograph(cloud),ref);
    assert.ok(field(x,y,z)[axis]>.15,model+' feature '+id);
    assert.ok(Math.abs(field(-5,3,-2)[axis])<.09);
  }
}

// A high-contrast synthetic silhouette with a raised bridge and two lips.
// Reverse it to exercise both camera directions, keeping distances invariant.
const shape=[[0,21],[30,12],[54,29],[78,40],[96,20],[108,27],[116,19],[126,23],[138,13],[156,18],[180,11]];
for(const dir of [-1,1]) {
  const width=220,height=180,data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++) {
    const k=shape.findIndex(([row])=>row>y);
    const [y0,z0]=shape[k-1],[y1,z1]=shape[k];
    const z=z0+(z1-z0)*(y-y0)/(y1-y0);
    for(let x=0;x<width;x++) if((x-110)*dir<=z) data.fill(200,4*(width*y+x),4*(width*y+x)+3);
  }
  const marks=[[0,30],[40,78],[18,156]].map(([x,y])=>({x:110+dir*x,y}));
  const contour=traceSide({width,height,data},marks);
  const fit=measureSide(contour);
  assert.ok(validSideFit(fit));
  for(const [i,target] of [12,29,40,27,23,18].entries()) assert.ok(Math.abs(fit[i]*126-target)<3.5);
  assert.equal(measureSide([...marks,...contour.slice(3,5),contour[6],contour[5]]),null);
  assert.equal(traceSide({width,height,data},[marks[0],marks[0],marks[2]]),null);
}
assert.equal(validSideFit(new Array(8)),false);
assert.equal(validSideFit([.12,.21,.33,1,.13,.06,.36,.72]),false);
console.log('PASS: rigid 3D registration, local eye, lip, chin and nose mesh changes, left and right profile tracing');
