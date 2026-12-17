import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { originalSettings,originalLook,originalTones,editOriginalSize } from '../js/character/original-sizes.js';
import { originalAppearance,originalInk } from '../js/character/original-colors.js';
import { figureMeasurements } from '../js/character.js';
import { migrate } from '../js/store.js';

const look={skin:'tan',hair:'wheat',shorts:'navy'};
const profile={source:'profile',model:'m',autoBuild:true};
const auto=originalSettings({source:'free',followWeight:true,dimensions:{weight:110,height:180}});
const restore=value=>migrate(JSON.parse(JSON.stringify({settings:{originalMale:value}}))).settings.originalMale;
assert.equal(originalLook(null),undefined);
assert.equal(originalLook({skin:'source',hair:'source',shorts:'source'}),undefined);
assert.equal(originalLook({skin:'constructor',shorts:'__proto__',hair:['black']}),undefined);
assert.deepEqual(originalLook({...look,photo:'discard',skin:'red'}),{hair:'wheat',shorts:'navy'});
for(const setting of [originalSettings(),auto,{...profile,free:auto}]) {
  const c=restore({...setting,look:{...look,portrait:'ignored'}});
  assert.deepEqual(c,{...setting,look});
  assert.deepEqual(figureMeasurements(c),figureMeasurements(setting));
  assert.deepEqual(restore({...c,look:{skin:'source'}}),setting);
  if(setting.source==='free') {
    for(const key of ['weight','biceps','definition']) {
      assert.deepEqual(restore(editOriginalSize(c,key,35)).look,look);
    }
  }
}
assert.deepEqual(restore({...profile,look,free:{...auto,look}}),{...profile,look,free:auto});

// A fictional neutral image with a hair sample, two skin samples,
// a training short, its seam and a black background. No external files.
const area=480*800;
const source=new Uint8ClampedArray(area*4);
const index=(x,y)=>y*480+x;
const at=(pixels,i)=>Array.from(pixels.subarray(i*4,i*4+4));
const samples={hair:index(238,18),skin:index(218,175),shorts:index(201,368)};
const bright=index(222,198),dark=index(220,192),hand=index(53,380),knee=index(289,533);
source.set([62,51,43,255],samples.hair*4);
source.set([189,151,128,255],samples.skin*4);
source.set([87,86,89,255],samples.shorts*4);
source.set([213,174,157,255],bright*4);
source.set([148,118,99,255],dark*4);
source.set([189,151,128,255],hand*4);
source.set([174,146,112,255],knee*4);
source.set([10,13,17,255],0);
const before=source.slice();
const apply=(colors,frame=0,map=null,heat=null)=>originalAppearance(source,source,frame,originalLook(colors),map,heat);
assert.equal(apply({}),source);
for(const [part,palette] of Object.entries(originalTones)) {
  const values=new Set();
  for(const name of Object.keys(palette)) {
    const result=apply({[part]:name});
    values.add(at(result,samples[part]).join(','));
    for(const [other,i] of Object.entries(samples)) {
      if(other!==part || name==='source') assert.deepEqual(at(result,i),at(source,i));
      else assert.notDeepEqual(at(result,i),at(source,i));
      assert.equal(result[i*4+3],255);
    }
    assert.deepEqual(at(result,0),[10,13,17,255]);
    if(part!=='skin') assert.deepEqual(at(result,hand),at(source,hand));
    for(let c=0;c<3;c++) assert.ok(result[bright*4+c]>result[dark*4+c]);
  }
  assert.equal(values.size,Object.keys(palette).length);
}

const zone=new Uint8Array(area),opacity=new Uint8Array(area);
const map={zone,opacity,keys:['','chest','quads']};
zone[samples.skin]=1;opacity[samples.skin]=255;
zone[knee]=2;opacity[knee]=94;
const bare=apply(look);
const lit=apply(look,0,map,{chest:{},quads:{}});
assert.deepEqual(at(lit,samples.skin),at(source,samples.skin));
assert.deepEqual(at(lit,samples.shorts),at(bare,samples.shorts));
assert.deepEqual(at(lit,hand),at(bare,hand));
assert.equal(originalInk(knee,94,false),94);
assert.ok(originalInk(knee,94,true)>94 && originalInk(knee,94,true)<255);
assert.ok(lit[4*knee]>bare[4*knee] && lit[4*knee]<source[4*knee]);
assert.deepEqual(at(apply(look,0,map,{quads:{}}),samples.skin),at(bare,samples.skin));
assert.deepEqual(source,before);

// The close hand lies over the shorts in either profile.
for(const frame of [2,6]) {
  const side=new Uint8ClampedArray(area*4);
  const marker=(x,y)=>index(frame===2?x:479-x,y);
  const palm=marker(237,372),fabric=marker(278,372);
  side.set([210,171,150,255],palm*4);
  side.set([91,91,93,255],fabric*4);
  const clothes=originalAppearance(side,side,frame,{shorts:'blue'});
  assert.deepEqual(at(clothes,palm),at(side,palm));
  assert.ok(clothes[fabric*4+2]>clothes[fabric*4]);
  const skin=originalAppearance(side,side,frame,{skin:'deep'});
  assert.deepEqual(at(skin,fabric),at(side,fabric));
  assert.ok(skin[palm*4]<side[palm*4]);
}
assert.ok(readFileSync(new URL('../sw.js',import.meta.url),'utf8').includes("'./js/character/original-colors.js'"));
console.log('PASS: independent skin, hair and shorts, profile occlusion, load colours, selection and backup');
