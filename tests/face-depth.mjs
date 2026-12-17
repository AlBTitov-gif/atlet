import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { portraitField,registerPortrait } from '../js/character/face-relief.js';
import { traceSide,measureSide,validSideFit,sideGuides } from '../js/character/profile-fit.js';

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
  // Predict slightly recessed landmarks in a mirrored network crop.
  // The automatic pass should reach the silhouette without any fixed taps.
  const frame={x:width/2,y:height/2,side:256,mirror:dir===1};
  const coords=new Float32Array(478*3);
  const mark=(id,depth,y)=>{
    coords[3*id]=128-depth;
    coords[3*id+1]=128+y-frame.y;
  };
  mark(468,21,32);mark(473,-5,32);
  mark(4,32,74);mark(1,32,83);mark(199,12,155);
  mark(168,14,30);mark(195,22,54);mark(0,22,108);mark(17,19,126);
  mark(234,21,50);mark(454,-24,50);
  assert.equal(sideGuides(coords,frame,width,height),null,'reject frontal camera');
  coords[3*234+2]=72;coords[3*454+2]=-54;
  const guides=sideGuides(coords,frame,width,height);
  assert.equal(guides.length,7);
  const auto=traceSide({width,height,data},guides);
  assert.ok(measureSide(auto));
  for(const [i,target] of [0,40,18,12,29,27,23].entries()) {
    assert.ok(Math.abs((auto[i].x-110)*dir-target)<4,'auto point '+i+' '+JSON.stringify(auto[i]));
  }
  // A proposal at the base of the nose should still find the upper lip.
  const underNose=guides.map(p=>({...p}));
  underNose[5].y=93;
  const corrected=traceSide({width,height,data},underNose);
  assert.ok(Math.abs(corrected[5].y-108)<5 && corrected[5].y<corrected[6].y);
  assert.equal(sideGuides(coords,frame,width,80),null,'reject truncated face');
  assert.equal(sideGuides(coords.fill(NaN),frame,width,height),null);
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
