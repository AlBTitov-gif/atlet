import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { state, migrate } from '../js/store.js';
import { characterOptions, figureMeasurements, editFigureSize } from '../js/character.js';
import { originalDefinition, originalProportions, originalPixels, originalSurface, originalLocator } from '../js/character/original.js';
import { calibrateOriginalMap } from '../js/character/original-canvas.js';
import { muscleLayers } from '../js/anatomy-regions.js';
import { savedOriginal } from '../js/views/original-figure.js';
import { anatomy360Html } from '../js/anatomy360.js';

const old={source:'free',model:'m',build:'fit'};
const base=figureMeasurements(old);
const {sizes}=savedOriginal();
assert.deepEqual(sizes,base);
const saved=savedOriginal();
const original=anatomy360Html({},'goal',null,saved);
assert.match(original,/f360-original/);
assert.equal(original.match(/data-goto=/g).length,8);
assert.doesNotMatch(original,/f360-frame__tints/);
assert.match(original,/data-heat/);
assert.doesNotMatch(original,/f360-athlete/);
state.settings.originalMale={...old};
const fit=savedOriginal();
assert.deepEqual(fit.sizes,base);
const html=anatomy360Html({},'goal',null,fit);
delete state.settings.originalMale;
assert.equal(html,original,'one calibrated map before and after the first save');
assert.doesNotMatch(html,/f360-athlete/);
assert.equal(html.match(/data-goto=/g).length,8);
assert.equal(originalDefinition(old,base),100);
assert.equal(originalDefinition(old,{...base,biceps:38.1}),100);
assert.equal(originalDefinition({...old,definition:0},base),0);
assert.ok(Object.values(originalProportions(base)).every(x=>x===1));
assert.ok(Object.values(originalProportions({})).every(Number.isFinite));
const builds=Object.keys(characterOptions.build).map(build=>figureMeasurements({...old,build}));
assert.equal(new Set(builds.map(s=>JSON.stringify(originalProportions(s)))).size,8);
const automatic=values=>originalProportions(figureMeasurements({model:'m',source:'profile',autoBuild:true},{values}));
for(const key of ['waist','biceps','thigh','belly','calf']) {
  assert.ok(automatic({height:180,weight:57})[key]<automatic({height:180,weight:117})[key],key);
  assert.ok(automatic({height:165,weight:79})[key]>automatic({height:191,weight:79})[key],key);
}
// Unrealistic combinations should still have continuous contours. Visual
// limits may ease a sharp jump but must never edit the recorded numbers.
const contrasts={...base,shoulders:65,chest:81,neck:27,biceps:21,forearm:38,waist:78,belly:125};
const copyOfContrasts={...contrasts};
const balanced=originalProportions(contrasts);
assert.ok(balanced.shoulders/balanced.chest<1.17);
assert.ok(balanced.waist/balanced.belly>.83);
assert.ok(balanced.forearm/balanced.biceps<1.42);
assert.deepEqual(contrasts,copyOfContrasts);
assert.ok(originalDefinition(old,{...base,waist:78,belly:125})<originalDefinition(old,base)/2);
assert.equal(originalDefinition({...old,definition:73},contrasts),73);
for(const [key,low,high] of [['waist',49,165],['shoulders',31,72],['thigh',31,95],['forearm',14,46]]) {
  let prev=null;
  for(let n=low;n<=high;n+=.2) {
    const current=originalProportions({...base,[key]:n});
    if(prev) {
      assert.ok(current[key]>=prev[key]-1e-8,key+' responds in the right direction');
      for(const field of Object.keys(current)) assert.ok(Math.abs(current[field]-prev[field])<.009,field+' smooth on '+key);
    }
    prev=current;
  }
}
const measured=editFigureSize(old,'biceps',34);
const heavier=editFigureSize({...measured,followWeight:true},'weight',115);
assert.equal(figureMeasurements(heavier).biceps,34);
assert.ok(figureMeasurements(heavier).waist>base.waist);

// A source with nonzero channels makes out-of-bounds / NaN sampling visible.
// The original build must bypass ALL processing and never modify its source.
const pixels=new Uint8ClampedArray(480*800*4);
for(let i=0;i<pixels.length;i+=4) {
  pixels[i]=124+i/4%127; pixels[i+1]=84+Math.floor(i/1920)%120;
  pixels[i+2]=36; pixels[i+3]=255;
}
const before=pixels.slice();
for(let frame=0;frame<8;frame++) {
  const locate=originalLocator(pixels,base,frame);
  assert.equal(locate(176,197),197*480+176);
  assert.equal(locate(480,197),-1);
  assert.equal(locate(NaN,100),-1);
  assert.equal(originalSurface(pixels,base,frame,old),pixels);
  assert.equal(originalPixels(pixels,base,frame),pixels);
  const test=builds[frame===2?0:frame===6?7:frame];
  const out=originalPixels(pixels,{...test,armLength:frame%2?47:76,inseam:frame%2?104:68},frame);
  assert.notEqual(out,pixels);
  assert.equal(out.length,pixels.length);
  assert.equal(out.includes(0),false,'invalid sample at '+45*frame);
  assert.deepEqual(out.subarray(0,115*480*4),pixels.subarray(0,115*480*4));
}
assert.deepEqual(originalPixels(pixels,{...base,biceps:43},0).slice(470*480*4),pixels.slice(470*480*4));
assert.deepEqual(pixels,before);

// The lean rear shoulders used to skip four source rows where the
// deltoid first separated from the torso. Test both sides of the back.
const leanBack=originalLocator(pixels,figureMeasurements({...old,build:'thin'}),4);
for(let y=141;y<=179;y++) for(let x=149;x<177;x++) {
  for(const col of [x,479-x]) {
    const dy=Math.floor(leanBack(col,y)/480)-Math.floor(leanBack(col,y-1)/480);
    assert.ok(dy>=0 && dy<=2,'continuous shoulder at '+col+', '+y);
  }
}

// A long reach and high inseam pull the armpit in opposite directions.
// Adjacent samples must not fold back over one another on the torso or arm.
for(const frame of [0,1,3,4,5,7]) {
  const at=originalLocator(pixels,{...base,armLength:73,inseam:104},frame);
  for(let y=176;y<=236;y++) {
    let last=at(132,y)%480;
    for(let x=133;x<=350;x++) {
      const col=at(x,y)%480;
      assert.ok(col>=last,'arm seam folds at '+frame*45+'°, '+x+', '+y);
      last=col;
    }
  }
}

// A change in the upper part of the weight curve must be visible from
// both the front and the side. Use a simple torso, with no external assets.
for(const frame of [0,2]) {
  const shape=new Uint8ClampedArray(pixels.length);
  const xStart=frame===2?200:174,xEnd=frame===2?293:302;
  for(let y=135;y<402;y++) for(let x=xStart;x<=xEnd;x++) {
    shape.set([175,155,105,255],(y*480+x)*4);
  }
  const widths=[53,70,83,98,118,144].map(weight=>{
    const values={height:180,weight};
    const sizes=figureMeasurements({source:'profile',model:'m',autoBuild:true},{values});
    const result=originalPixels(shape,sizes,frame);
    let span=0;
    for(let x=0;x<480;x++) if(result[(302*480+x)*4]>80) span++;
    return span;
  });
  for(let i=1;i<widths.length;i++) assert.ok(widths[i]>widths[i-1]+6);
  assert.ok(widths.at(-1)>1.11*widths.at(-2));
}

// A wider waist used to squeeze the near half of the forearm. Check the
// visible span on the actual curved projection, not just its input ratio.
const stripe=new Uint8ClampedArray(pixels.length);
for(let y=258;y<=337;y++) for(let x=74;x<=125;x++) stripe[(480*y+x)*4]=200;
let lastArea=0;
for(const weight of [53,70,83,98,118,144]) {
  const sizes=figureMeasurements({source:'profile',model:'m',autoBuild:true},{values:{height:180,weight}});
  const out=originalPixels(stripe,sizes,0);
  const locate=originalLocator(stripe,sizes,0);
  let area=0;
  for(let y=293;y<=306;y++) for(let x=0;x<180;x++) {
    const red=out[(480*y+x)*4];
    if(red>96) area++;
    if(red>180 || red<20) assert.equal(stripe[locate(x,y)*4]>96,red>96);
  }
  assert.ok(area>lastArea+14,'forearm gets wider at '+weight+' kg');
  lastArea=area;
}

// Synthetic hand markers on both sides of the source. A short arm and
// shorter inseam used to expose a second set of fingers below each palm.
const short={...base,armLength:47,inseam:67};
const markers=new Uint8ClampedArray(pixels.length);
for(let y=392;y<=432;y++) for(let x=20;x<=92;x++) {
  for(const col of [x,479-x]) markers[(y*480+col)*4]=255;
}
for(const frame of [0,1,3,4,5,7]) {
  const image=originalPixels(markers,short,frame);
  const rows=[];
  for(let y=330;y<500;y++) {
    const row=image.subarray(y*480*4,(y+1)*480*4);
    if(row.some((v,k)=>k%4===0 && v>128)) rows.push(y);
  }
  assert.ok(rows.length>=39 && rows.length<=43,'one set of fingertips in frame '+frame);
  assert.ok(rows.at(-1)<=415 && rows.at(-1)-rows[0]===rows.length-1);
}

// Trace the near forearm with a separate colour. No background garment
// may cut across this marker where a short arm passes over a low waist.
for(const frame of [2,6]) {
  const at=(x,y)=>(480*y+(frame===6?479-x:x))*4;
  const side=new Uint8ClampedArray(pixels.length);
  for(let y=214;y<420;y++) for(let x=180;x<306;x++) {
    const k=at(x,y);
    side[k]=y>311?55:165;
    side[k+1]=x>241 && x<265 && y<=352 ? 232:35;
  }
  const out=originalPixels(side,short,frame);
  for(let y=272;y<=325;y++) {
    assert.ok(out[at(252,y)+1]>192,'forearm interrupted at row '+y+' in frame '+frame);
  }
  // With the hand lifted well above the hem, no trace of the original
  // thumb should be left on the cloth. Use grey fabric and a red thumb.
  side.fill(0);
  for(let y=230;y<470;y++) for(let x=200;x<302;x++) side.set([101,101,101,255],at(x,y));
  for(let y=377;y<387;y++) for(let x=207;x<219;x++) side[at(x,y)]=255;
  const hand=originalPixels(side,short,frame);
  const locate=originalLocator(side,short,frame);
  let count=0;
  for(let y=300;y<490;y++) for(let x=160;x<322;x++) {
    const k=at(x,y);
    const pixel=locate(frame===6?479-x:x,y);
    if(hand[k]-hand[k+1]>130) assert.equal(side[pixel*4],255,'pick the thumb in its new position');
    if(y>=410 && y<=433) assert.notEqual(side[pixel*4],255,'the original thumb is covered by the shorts');
    if(hand[k]-hand[k+1]<=8) continue;
    assert.ok(y>=350 && y<=370,'stray thumb on shorts at '+x+', '+y);
    count++;
  }
  assert.ok(count>50,'the lifted thumb is still visible');
}

// Deliberately leave holes in a synthetic muscle surrounded by a dark
// background. Colour can spread through skin, but not through the shorts,
// fingertips, face or foot. Use both near-arm occlusion directions.
for(let angle=0;angle<360;angle+=45) {
  const n=480*800;
  const skin=new Uint8ClampedArray(n*4);
  const zone=new Uint8Array(n),opacity=new Uint8Array(n);
  const keys=['',...muscleLayers(angle).map(l=>l.muscle)];
  const at=(x,y)=>y*480+(angle>180?479-x:x);
  const seed=(x,y,muscle)=>{
    const j=at(x,y);
    skin.set([186,150,120,255],j*4);
    if(muscle) {zone[j]=keys.indexOf(muscle);opacity[j]=255;}
  };
  const side=angle===90 || angle===270;
  seed(240,80,'core');seed(230,711,'calves');seed(side?238:70,398,'forearms');
  const trunk=angle>=135 && angle<=225?'back':'core';
  for(let x=225;x<240;x++) seed(x,281,x===225?trunk:null);
  skin.set([105,105,105,255],4*at(240,281));
  if(!side) seed(241,281);
  if(side) {
    seed(249,323,'core');seed(220,185,'core');seed(256,239,'core');
    seed(255,259,'core');seed(280,259,'core');seed(250,190,'core');
    seed(278,239,'core');seed(228,431,'quads');
  }
  if(!angle) for(let x=182;x<=205;x++) seed(x,529,'quads');
  // Curved edges must wrap around both the elbow and kneecap.
  // Choose points on the same scanline so a straight cut cannot pass.
  const boundaries=[
    [[113,265,'biceps'],[98,265,'forearms'],[183,553,'quads'],[163,553,'calves'],
     [152,195,'shoulders'],[186,195,'chest'],[188,225,'core'],[237,142,'']],
    [[159,259,'biceps'],[144,259,'forearms'],[207,553,'quads'],[220,553,'calves'],
     [343,259,'biceps'],[360,259,'triceps'],[367,259,'forearms'],[233,144,'']],
    [[244,551,'quads'],[270,551,'calves'],[268,530,'hamstrings'],[231,131,'']],
    [[167,268,'triceps'],[147,268,'forearms'],[182,545,'quads'],[205,545,'calves']],
    [[116,271,'triceps'],[98,271,'forearms'],[204,540,'hamstrings'],[188,540,'calves'],
     [130,171,'shoulders'],[203,171,'back'],[239,116,'']]
  ][Math.min(angle,360-angle)/45];
  for(const [x,y] of boundaries) seed(x,y,y>480?'calves':'core');
  const originalSkin=skin.slice();
  calibrateOriginalMap(skin,{zone,opacity,keys},angle);
  const group=(x,y)=>keys[zone[at(x,y)]];
  const alpha=(x,y)=>opacity[at(x,y)];
  assert.deepEqual(skin,originalSkin);
  for(const [x,y,name] of boundaries) {
    assert.equal(group(x,y),name,angle+'° at '+x+', '+y);
    if(!name) assert.equal(alpha(x,y),0);
  }
  for(const [x,y] of [[240,80],[230,711],[side?238:70,398],[240,281]]) assert.equal(group(x,y),'');
  assert.equal(group(239,281),trunk);
  assert.equal(alpha(239,281),255);
  if(!side) assert.equal(group(241,281),'');
  if(side) {
    assert.equal(group(249,323),'forearms');
    assert.equal(group(255,259),'forearms');
    assert.equal(group(280,259),'triceps');
    assert.equal(group(250,190),'shoulders');
    assert.equal(group(220,185),'chest');
    assert.equal(group(256,239),'biceps');
    assert.equal(group(278,239),'triceps');
    assert.equal(group(228,431),'');
  }
  if(!angle) {
    assert.ok(alpha(182,529)>0 && alpha(182,529)<alpha(192,529));
    assert.equal(alpha(205,529),255);
  }
}

state.settings.character={model:'m',source:'free',build:'slim'};
state.settings.originalMale={model:'m',source:'profile',autoBuild:true};
state.measurements=[{date:'2024-02-01',biceps:36,waist:90},{date:'2024-03-01',waist:83}];
const copy=JSON.stringify(state);
assert.equal(savedOriginal().sizes.biceps,36);
assert.equal(savedOriginal().sizes.waist,83);
assert.equal(JSON.stringify(state),copy);
assert.equal(migrate(JSON.parse(copy)).settings.originalMale.autoBuild,true);
assert.equal(migrate({settings:{originalMale:[]}}).settings.originalMale,undefined);
state.settings.character.model='f';
assert.equal(savedOriginal(),null);
delete state.settings.character;
state.settings.gender='f';
assert.equal(savedOriginal(),null);
assert.ok(readFileSync(new URL('../sw.js',import.meta.url),'utf8').includes("'./css/original.css'"));
console.log('PASS: untouched eight male originals, responsive proportions, intact sampling, separate free and measured builds and female isolation');
