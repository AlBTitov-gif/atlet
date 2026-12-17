import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { characterOptions, characterSettings, figureFields } from '../js/character.js';
import { comparisonCamera, makeAthlete, studioCamera } from '../js/character/scene.js';
import { loadBands } from '../js/character/load-zones.js';
import { studioPalette, vertexFloats } from '../js/character/palette.js';
import { characterBinary, characterGeometry, characterImageUrl } from '../js/character/assets.js';
import { runFaceGraph } from '../js/character/face-network.js';
import { hairFrame,readHairLibrary,rankHairModels } from '../js/character/hair-match.js';
import { chooseFace } from '../js/character/portrait.js';
import { tapeSection } from '../js/character/tape.js';
import { pickMeasurement,tapeGrip } from '../js/character/picking.js';
import { changeLens,defaultLens } from '../js/character/camera-controls.js';
import { validPortraitFit } from '../js/photos.js';
import { MUSCLES } from '../js/muscles.js';
import { muscleHeat } from '../js/anatomy360.js';

// Exercise the real compiled assets and the same scene builder as the browser.
// Only image decoding and the fetch response are stubbed. Never read a profile.
const root = new URL('../',import.meta.url);
globalThis.document = {baseURI:root.href,getElementById:()=>null};
globalThis.fetch = async path=>{
  assert.match(path,/^assets\/character\/[a-z0-9-]+\.bin$/);
  const bytes=readFileSync(new URL(path,root));
  return {ok:true,arrayBuffer:()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)};
};
globalThis.Image=class {
  async decode() {
    assert.ok(this.src.startsWith(new URL('assets/',root).href));
    const file=readFileSync(new URL(this.src));
    assert.equal(file.subarray(8,12).toString(),'WEBP');
  }
};
assert.throws(()=>characterImageUrl('../photo'));
assert.throws(()=>characterBinary('data:image'));

// The three model files must match the shipped inference kernel. A blank
// synthetic input should not be accepted as a face or a patch of hair.
const [boxes,scores]=runFaceGraph(await characterBinary('detector'),new Float32Array(128*128*3));
assert.equal(boxes.length,896*16);
assert.equal(scores.length,896);
assert.equal(chooseFace(boxes,scores,{x:150,y:150,side:300}),null);
const [points,score]=runFaceGraph(await characterBinary('landmarks'),new Float32Array(256*256*3));
assert.equal(points.length,478*3);
assert.ok(points.every(Number.isFinite) && score[0]<0);
const [seg]=runFaceGraph(await characterBinary('hair-mask'),new Float32Array(512*512*4));
assert.equal(seg.length,512*512*2);
for(let i=0;i<seg.length;i+=2) assert.ok(Number.isFinite(seg[i]+seg[i+1]) && seg[i]>seg[i+1]);
const cuts=readHairLibrary(await characterBinary('hair-refs'));
const known=new Uint8Array(64*64).fill(1);
const bare={mask:new Float32Array(64*64),known};
assert.equal(rankHairModels(bare,cuts,'m')[0].hair,'shaved');
assert.deepEqual(rankHairModels({...bare,known:new Uint8Array(known.length)},cuts,'m'),[]);
for(const model of ['m','f']) {
  for(const name of Object.keys(characterOptions.hair)) {
    if(name==='shaved') continue;
    const ref=cuts.find(cut=>cut.model===model && cut.hair===name);
    const match=rankHairModels({known,mask:ref.mask,texture:.21},cuts,model);
    assert.ok(match.some(style=>style.hair===name),model+' '+name);
  }
}
for(let i=0;i<8;i++) {
  const values=Array.from(new Float32Array(await characterBinary('look-'+i)));
  assert.ok(validPortraitFit({points:values,tone:'#a56a45'}));
  const frame={x:256,y:256,angle:0,side:512};
  const normal=hairFrame(frame,values),flipped=hairFrame({...frame,mirror:true},values);
  assert.ok(Math.abs(normal.x+flipped.x-512)<1e-4);
  assert.equal(normal.y,flipped.y);
  assert.equal(normal.side,flipped.side);
}

// Independently calculate a taut tape length. For arms, the sweep plane
// is oblique, so take the length in 3D after projecting for hull ordering.
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
function tapeLength(points) {
  function halfHull(sorted) {
    const hull=[];
    for(const c of sorted) {
      while(hull.length>=2) {
        const [a,b]=hull.slice(-2);
        if((b[0]-a[0])*(c[2]-a[2])>(b[2]-a[2])*(c[0]-a[0])) break;
        hull.pop();
      }
      hull.push(c);
    }
    hull.pop();
    return hull;
  }
  const sorted=[...points].sort((a,b)=>a[0]-b[0] || a[2]-b[2]);
  const hull=[...halfHull(sorted),...halfHull(sorted.reverse())];
  return hull.reduce((sum,p,i)=>sum+distance(p,hull.at(i-1)),0);
}

const haircuts=Object.keys(characterOptions.hair);
const heat=muscleHeat(Object.fromEntries(MUSCLES.map((k,i)=>[k,i*10])),'goal');
function checkMesh(scene) {
  const zones=new Set();
  for(const {piece,mesh:{attributes:v,indices}} of scene.parts) {
    const count=v.length/vertexFloats;
    assert.ok(count>0 && Number.isInteger(count));
    assert.ok(indices.length && indices.length%3===0);
    assert.ok(indices.every(i=>i<count));
    assert.ok(v.every(Number.isFinite));
    for(let i=0;i<v.length;i+=vertexFloats) {
      if(piece || v[i+9]>.815 || v[i+9]<.07 || v[i+11]>1.96) continue;
      const front=v[i+13],rear=v[i+25],depth=v[i+15];
      assert.ok(front>=0 && front<=6 && rear>=0 && rear<=6);
      if(v[i+12]>.8) assert.ok(front>=4 && rear>=4,'torso colour on an arm');
      if(v[i+9]<.21) assert.ok(front<.5 && rear<.5,'calf gap');
      if(depth>.46) zones.add(loadBands[Math.round(front)]);
      if(depth<-.46) zones.add(loadBands[7+Math.round(rear)]);
    }
  }
  assert.deepEqual(zones,new Set(MUSCLES));
  const palette=studioPalette(scene,{heat});
  assert.equal(palette.heat.length,loadBands.length*4);
  for(const [index,muscle] of loadBands.entries()) {
    const tone=heat[muscle];
    assert.deepEqual(palette.heat.slice(4*index,4*index+4),[
      ...tone.color.match(/\d+/g).map(x=>Number(x)/255),Number(tone.opacity)]);
  }
  assert.ok(palette.heat.every(Number.isFinite));
  assert.equal(studioPalette(scene,{}).heat,null);
  for(const zoom of ['body','torso','face']) {
    for(let angle=0;angle<360;angle+=45) {
      const cam=studioCamera({width:384,height:540},scene,{angle,zoom});
      assert.equal(cam.angle,angle);
      assert.ok(cam.span>0 && Number.isFinite(cam.center) && Number.isFinite(cam.pivot));
      if(zoom==='body') assert.ok(cam.span>=scene.sizes.height);
    }
  }
}

// Compare the actual volume enclosed by the triangulated body. This is a
// geometry regression check, not a way to infer body mass or composition.
function meshVolume(scene) {
  const {indices,attributes:v}=scene.parts[0].mesh;
  let total=0;
  for(let k=0;k<indices.length;k+=3) {
    const a=indices[k]*vertexFloats,b=indices[k+1]*vertexFloats,c=indices[k+2]*vertexFloats;
    total+=v[a]*(v[b+1]*v[c+2]-v[b+2]*v[c+1])+
      v[a+1]*(v[b+2]*v[c]-v[b]*v[c+2])+v[a+2]*(v[b]*v[c+1]-v[b+1]*v[c]);
  }
  return Math.abs(total)/6;
}

function checkTape(scene) {
  const {sizes}=scene;
  assert.deepEqual(scene.transform.limits,[]);
  const v=scene.parts[0].mesh.attributes;
  const [a,b,c]=tapeSection(scene,'armLength').points;
  let min=Infinity,top=-Infinity,crotch=Infinity,shoulder=0;
  for(let i=0;i<v.length;i+=vertexFloats) {
    const x=v[i],y=v[i+1];
    min=Math.min(min,y);
    top=Math.max(top,y);
    if(Math.abs(x)<.5 && v[i+12]<.1) crotch=Math.min(crotch,y);
    if(Math.abs(y-a[1])<.9) shoulder=Math.max(shoulder,2*Math.abs(x));
  }
  const actual={height:top-min,shoulders:shoulder,inseam:crotch,armLength:distance(a,b)+distance(b,c)};
  for(const id of Object.keys(figureFields)) {
    if(id==='weight') continue;
    if(!(id in actual)) {
      const tape=tapeSection(scene,id);
      assert.ok(tape.closed && tape.points.length>=8,id);
      actual[id]=tapeLength(tape.points);
    }
    const error=Math.abs(actual[id]-sizes[id]);
    const tolerance=id==='shoulders'?1.5:.85;
    assert.ok(error<tolerance,`${scene.c.model} ${scene.c.build} ${id}: ${actual[id]} vs ${sizes[id]}`);
  }
}

const cases=[
  {build:'fit',values:{height:188,weight:92,shoulders:53,chest:112,waist:86,biceps:41,forearm:30,
    neck:42,thigh:60,calf:42,inseam:89,armLength:62}},
  {build:'regular',values:{height:159,weight:55,shoulders:41,chest:84,waist:64,hips:89,biceps:25,
    forearm:22,neck:31,thigh:50,calf:32,inseam:71,armLength:52}},
  {build:'regular',values:{height:174,weight:115,waist:132,hips:124}},
  {build:'fit',values:{height:193,weight:70,chest:92,waist:78,calf:35}},
];
for(const model of ['m','f']) {
  const body=await characterGeometry('body-'+model);
  for(const shape of Object.values(body.info)) assert.deepEqual(shape.eye,body.info.regular.eye);
  const scenarios=[...Object.keys(characterOptions.build).map(build=>({build})),...cases];
  for(let i=0;i<Math.max(haircuts.length,scenarios.length);i++) {
    const {build,values}=scenarios[i]||{build:'regular'};
    const c=characterSettings({model,build,hair:haircuts[i%haircuts.length],faceType:Object.keys(characterOptions.faceType)[i%5],
      glasses:Object.keys(characterOptions.glasses)[i%3],shoes:Object.keys(characterOptions.shoes)[i%4]});
    const scene=await makeAthlete(c,{values});
    checkMesh(scene);
    assert.equal(scene.parts.some(p=>p.piece===4),c.hair!=='shaved');
    assert.equal(scene.parts.some(p=>p.piece===7),c.shoes!=='bare');
    if(i<scenarios.length) checkTape(scene);
  }

  const limited=await makeAthlete({model,source:'free',dimensions:{height:150,armLength:84,calf:65,waist:164}});
  checkMesh(limited);
  assert.ok(limited.transform.limits.includes('armLength'));
  assert.ok(limited.transform.limits.includes('calf'));

  const fixed={model,autoBuild:true};
  const height=model==='m'?178:166;
  const weight=model==='m'?83:66;
  const near=await makeAthlete({...fixed,bellyCurve:0},{values:{height,weight}});
  const far=await makeAthlete({...fixed,bellyCurve:100},{values:{height,weight}});
  const view={width:400,height:574};
  const from={radius:50,x:.38,y:.52},to={radius:130,x:.42,y:.30};
  const lens=changeLens(defaultLens,from,to);
  const normal=studioCamera(view,near,{});
  const zoom=studioCamera(view,near,{lens});
  assert.ok(Math.abs(normal.span-zoom.span*2.6)<1e-8);
  const screenCoordinate=(p,camera)=>[
    camera.pan+(p.x-.5)*camera.span*view.width/view.height,
    camera.center+(.5-p.y)*camera.span,
  ];
  assert.ok(distance([...screenCoordinate(from,normal),0],[...screenCoordinate(to,zoom),0])<1e-6);
  assert.deepEqual(changeLens(lens,to,from),defaultLens);
  const maximum=changeLens(defaultLens,from,{radius:1400,x:-.7,y:1.55});
  assert.equal(maximum.scale,4);
  assert.ok(maximum.x<=.875 && maximum.y>=.125);
  const front=scene=>Math.max(...tapeSection(scene,'belly').points.map(p=>p[2]));
  checkTape(near);
  checkTape(far);
  assert.deepEqual(near.sizes,far.sizes);
  assert.ok(front(far)-front(near)>3);
  const shapes=await Promise.all([.68,1,1.48].map(r=>makeAthlete(fixed,{values:{height,weight:r*weight}})));
  const larger=await makeAthlete(fixed,{values:{height,weight:model==='m'?180:165}});
  const shorter=await makeAthlete(fixed,{values:{height:height-15,weight:135}});
  for(const scene of [larger,shorter]) {
    checkTape(scene);
    checkMesh(scene);
    assert.ok(Math.abs(2*scene.transform.shoulderEdge-scene.sizes.shoulders)<.01);
  }
  const volumes=[...shapes,larger].map(meshVolume);
  assert.ok(volumes.every((v,i)=>v>0 && (!i || v>volumes[i-1]*1.18)));
  const extreme=await makeAthlete(fixed,{values:{height:150,weight:200}});
  assert.equal(extreme.sizes.weight,200);
  assert.ok(extreme.transform.limits.length>0);
  checkMesh(extreme);
  for(const canvas of [{width:155,height:262},{width:230,height:611}]) {
    const cam=comparisonCamera(canvas,shapes[0],shapes[2],{angle:56,measure:'waist'});
    const preview={angle:28,measure:'hips',previewPair:true};
    assert.deepEqual(comparisonCamera(canvas,shapes[0],shapes[2],preview),
      comparisonCamera(canvas,shapes[0],shapes[1],preview));
    assert.deepEqual(cam,comparisonCamera(canvas,shapes[2],shapes[0],{angle:56,measure:'waist'}));
    for(const figure of [shapes[0],shapes[2]]) {
      assert.ok(figure.crown<cam.span*.5+cam.center);
      assert.ok(figure.radius*2*canvas.height<cam.span*canvas.width);
    }
  }
  for(const scene of shapes) checkTape(scene);
  for(const scene of shapes) {
    const w=390,h=640;
    for(const angle of [0,180]) {
      const camera=studioCamera({width:w,height:h},scene,{angle});
      assert.equal(pickMeasurement(scene,camera,w,h,-1,0),null);
      assert.equal(pickMeasurement(scene,camera,w,h,4,5),null);
      for(const field of ['neck','chest','waist','belly','hips','biceps','forearm','wrist','thigh','calf','ankle']) {
        const {points}=tapeSection(scene,field);
        const middle=i=>(Math.min(...points.map(p=>p[i]))+Math.max(...points.map(p=>p[i])))/2;
        const x=w*.5+(angle===180?-1:1)*middle(0)*h/camera.span;
        const y=h*.5+(camera.center-middle(1))*h/camera.span;
        const hit=pickMeasurement(scene,camera,w,h,x,y);
        assert.equal(hit?.key,field,model+' '+angle+'° '+field);
        if(tapeSection(scene,field).single) {
          assert.equal(hit.side,1);
          assert.deepEqual(pickMeasurement(scene,camera,w,h,w-x,y),{key:field,side:-1});
        }
      }
    }
  }
  assert.equal(tapeGrip([[100,240],[187,240]],'waist',330,500).sign,-1);
  assert.equal(tapeGrip([[120,240],[217,240]],'waist',330,500).sign,1);
  assert.equal(tapeGrip([[120,240],[95,245]],'armLength',330,500).vertical,true);
  assert.equal(tapeGrip([[210,206],[243,214]],'biceps',330,500,-1).sign,-1);
  assert.equal(tapeGrip([[100,240],[355,240]],'waist',330,500).sign,-1);
  assert.equal(tapeGrip([[-100,240],[-10,240]],'waist',330,500),null);
  assert.equal(studioCamera(view,near,{zoom:'torso',measure:'chest'}).measure,'chest');
  for(const key of ['waist','belly','biceps','thigh','calf','wrist','ankle']) {
    const [low,mid,high]=shapes.map(scene=>tapeLength(tapeSection(scene,key).points));
    assert.ok(low<mid && mid<high,key);
  }
  const ordinary=await makeAthlete({...fixed,muscularity:0},{values:{height,weight}});
  const trained=await makeAthlete({...fixed,muscularity:100},{values:{height,weight}});
  assert.deepEqual(ordinary.sizes,trained.sizes);
  checkTape(ordinary);
  checkTape(trained);
  assert.notDeepEqual(ordinary.transform.blend,trained.transform.blend);

  // Fitting a portrait must affect depth as well as texture coordinates.
  const pose={model,faceType:'neutral'};
  const neutral=await makeAthlete(pose);
  const portrait={points:Array.from(new Float32Array(await characterBinary('look-'+Number(model==='f')))),tone:'#a66146'};
  const replica=await makeAthlete(pose,{},portrait);
  const customized=await makeAthlete({...pose,features:{noseDepth:90,jaw:-25,chin:80}});
  const base=neutral.parts[0].mesh.attributes;
  for(const scene of [replica,customized]) {
    const fit=scene.parts[0].mesh.attributes;
    let changed=0;
    for(let i=0;i<fit.length;i+=vertexFloats) {
      if(Math.abs(base[i+2]-fit[i+2])>.002) {
        assert.ok(base[i+1]>scene.sizes.height*.8);
        changed++;
      }
    }
    assert.ok(changed>40);
  }
  const noTransfer=await makeAthlete({...pose,likeness:0},{},portrait);
  assert.equal(noTransfer.amount,0);
  // Sample the real skin mesh along the profile. A side reference must
  // displace nose, lips and chin even with the photographic layer hidden.
  const side=[.12,.235,.41,.26,.23,.176,.39,.715];
  const calibrated=await makeAthlete({...pose,shapeOnly:true},{},{...portrait,side});
  const hidden=await makeAthlete({...pose,likeness:0},{},{...portrait,side});
  const verts=s=>s.parts[0].mesh.attributes;
  const {height:stature,base:bh,headScale:h,joints}=neutral.transform;
  const cy=stature+(joints.eye[1]-bh)*h;
  const zones=model==='m'?[4,6.49,7.81,9.92]:[2.83,5.46,6.83,8.75];
  const change=[0,0,0,0];
  const highlights=verts(calibrated),unfit=verts(replica);
  for(let i=0;i<base.length;i+=vertexFloats) {
    const y=(cy-base[i+1])/h,x=base[i]/h;
    for(let k=0;k<3;k++) {
      assert.equal(verts(hidden)[i+k],verts(noTransfer)[i+k]);
      if(y>15 || Math.abs(x)>5) assert.equal(highlights[i+k],unfit[i+k]);
    }
    const j=zones.findIndex(v=>Math.abs(y-v)<.22);
    if(Math.abs(x)<.7 && j!==-1) change[j]=Math.max(change[j],(highlights[i+2]-unfit[i+2])/h);
  }
  for(const d of change) assert.ok(d>.21,model+' depth differences '+change);
  // The editor may reuse a face projection. Compare actual vertex and UV
  // buffers after edits against an independent reconstruction of each look.
  const memo={};
  const other={...portrait,points:Array.from(new Float32Array(await characterBinary('look-'+(model==='m'?6:7))))};
  for(const [options,values,photo] of [
    [fixed,{height,weight},portrait],
    [fixed,{height,weight},{...portrait,side:[.1,.23,.38,.2,.19,.09,.38,.69]}],
    [fixed,{height,weight},portrait],
    [{...fixed,features:{cheeks:26,chin:45,faceWidth:21}},{height,weight:weight+23},portrait],
    [{...fixed,likeness:32},{height,weight},portrait],
    [{...fixed,likeness:32},{height,weight},other],
    [{...fixed,likeness:32,model:model==='m'?'f':'m'},{height,weight},other],
    [fixed,{height:height+12,weight},null],
    [fixed,{height,weight},null],
  ]) {
    const warm=await makeAthlete(options,{values},photo,memo);
    const cold=await makeAthlete(options,{values},photo);
    const bytes=s=>Buffer.from(s.parts[0].mesh.attributes.buffer);
    assert.ok(bytes(warm).equals(bytes(cold)),'edited face differs from a fresh build');
  }
  const bob={...pose,hair:'shoulder',hairReveal:85,hairVolume:70,hairLength:64};
  const haircut=async patch=>(await makeAthlete({...bob,...patch})).parts[4].mesh.attributes;
  const left=await haircut({}),right=await haircut({mirrorHair:true}),short=await haircut({hairLength:0});
  let shortened=0;
  for(let i=0;i<left.length;i+=vertexFloats) {
    assert.equal(left[i],-right[i]);
    assert.equal(left[i+1],right[i+1]);
    assert.equal(left[i+2],right[i+2]);
    if(left[i+1]+.3<short[i+1]) shortened++;
  }
  assert.ok(shortened>20);
}
console.log('PASS: fixed networks, two 3D bodies, tape dimensions, hair, eyewear, footwear, head depth and heat coverage');
