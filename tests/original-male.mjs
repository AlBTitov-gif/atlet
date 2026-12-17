import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { state, migrate } from '../js/store.js';
import { characterOptions, figureMeasurements, editFigureSize } from '../js/character.js';
import { originalDefinition, originalProportions, originalPixels, originalSurface } from '../js/character/original.js';
import { savedOriginal } from '../js/views/original-figure.js';
import { anatomy360Html } from '../js/anatomy360.js';

const old={source:'free',model:'m',build:'fit'};
const base=figureMeasurements(old);
const {sizes}=savedOriginal();
assert.deepEqual(sizes,base);
const saved=savedOriginal();
assert.equal(saved.native,true);
const original=anatomy360Html({},'goal',null,saved);
assert.equal(original.match(/class="f360-frame__body"/g).length,8);
assert.match(original,/data-heat/);
assert.doesNotMatch(original,/f360-athlete/);
const html=anatomy360Html({},'goal',null,{...saved,native:false});
assert.match(html,/f360-original/);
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
  assert.equal(originalSurface(pixels,base,frame,old),pixels);
  assert.equal(originalPixels(pixels,base,frame),pixels);
  const test=builds[frame===2?0:frame===6?7:frame];
  const out=originalPixels(pixels,{...test,armLength:frame%2?47:76,inseam:frame%2?104:68},frame);
  assert.notEqual(out,pixels);
  assert.equal(out.length,pixels.length);
  assert.equal(out.includes(0),false,'invalid sample at '+45*frame);
  assert.deepEqual(out.subarray(0,80*480*4),pixels.subarray(0,80*480*4));
}
assert.deepEqual(originalPixels(pixels,{...base,biceps:43},0).slice(470*480*4),pixels.slice(470*480*4));
assert.deepEqual(pixels,before);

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
