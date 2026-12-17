import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { characterOptions,figureMeasurements,figureFields } from '../js/character.js';
import { originalSettings,originalPreset,originalSizeChanges,copyOriginalMeasurements,editOriginalSize } from '../js/character/original-sizes.js';
import { migrate } from '../js/store.js';

const edit=editOriginalSize;
const read=figureMeasurements;
const base=originalSettings();
const origin=read(base);
const restore=c=>migrate(JSON.parse(JSON.stringify({settings:{originalMale:c}}))).settings.originalMale;
for(const build of Object.keys(characterOptions.build)) {
  const c=originalSettings({build});
  const initial=read(c);
  for(const key of ['weight','height']) {
    // Returning the pointer to its starting value must not switch to the
    // neutral or default preset, even when the preset height differs.
    assert.deepEqual(read(edit(c,key,initial[key])),initial);
    const target=key==='height'?196.5:118.3;
    const moved=edit(c,key,target);
    assert.deepEqual(read(edit(restore(moved),key,initial[key])),initial);
    assert.deepEqual(read(edit(restore(moved),key,null)),initial);
    assert.deepEqual(read(edit(moved,key,target)),read(moved));
  }
  const first=edit(edit(c,'height',183.5),'weight',102.5);
  const other=edit(edit(c,'weight',102.5),'height',183.5);
  assert.deepEqual(read(first),read(other));
  for(const [key,[,lo,hi]] of Object.entries(figureFields)) {
    const moved=edit(c,key,hi+200);
    assert.equal(read(moved)[key],hi);
    const small=edit(moved,key,lo-5);
    assert.equal(read(small)[key],lo);
    assert.deepEqual(read(edit(small,key,null)),initial);
  }
}

for(const [key,target] of [['weight',120],['height',216]]) {
  let step=base;
  const count=Math.round((target-origin[key])*10);
  for(let n=1;n<=count;n++) step=edit(step,key,origin[key]+n/10);
  assert.deepEqual(read(step),read(edit(base,key,target)),'keyboard and direct entry must give the same figure');
}
// The fixed height and weight are inputs to eight separate templates.
// A local correction and a save/load cycle must not replace the rest
// with neutral estimates or pull measurements out of the diary.
for(const [height,weight] of [[180,84],[184.5,102.2],[165,65.5]]) {
  const variants=[];
  for(const name of Object.keys(characterOptions.build)) {
    assert.deepEqual(originalPreset(name),originalSettings({build:name}));
    const c=originalPreset(name,{height,weight,waist:160,biceps:60,bodyfat:42});
    const v=read(c);
    assert.equal(v.weight,weight);
    assert.equal(v.height,height);
    const plain=read({...originalPreset(name),dimensions:{height,weight}});
    if(name==='thin') {
      assert.ok(v.chest<plain.chest && v.shoulders<plain.shoulders);
      assert.deepEqual({...v,chest:plain.chest,shoulders:plain.shoulders},plain);
    } else assert.deepEqual(v,plain);
    assert.deepEqual(read(restore(c)),v);
    const saved=restore({...c,keepSize:true});
    assert.equal(saved.keepSize,true);
    const changed=edit(saved,'calf',32.2);
    assert.equal(changed.keepSize,true);
    assert.deepEqual(read(changed),{...v,calf:32.2,ankle:read(changed).ankle});
    const heavier=edit(restore(changed),'weight',weight+10);
    assert.equal(read(heavier).calf,32.2);
    const released=edit(heavier,'calf',null);
    assert.deepEqual(read(released),read(originalPreset(name,{height,weight:weight+10})));
    assert.deepEqual(read(edit(restore(released),'weight',null)),v);
    variants.push([v.chest,v.biceps,v.waist,v.hips,v.thigh].join('/'));
  }
  assert.equal(new Set(variants).size,8);
}
const narrow=originalPreset('thin',{height:180,weight:84});
const slim=originalPreset('slim',{height:180,weight:84});
assert.ok(read(slim).chest-read(narrow).chest>=7);
assert.ok(read(slim).shoulders-read(narrow).shoulders>=3);
assert.equal(read(edit(edit(narrow,'chest',101),'weight',98)).chest,101);
assert.deepEqual(read(originalPreset('thin',{height:178,weight:53})),read(originalPreset('thin')));
assert.equal(restore({source:'profile',keepSize:true}).keepSize,true);
assert.equal(restore({keepSize:'no',fitted:'false'}).keepSize,undefined);
assert.equal(restore({fitted:1}).fitted,undefined);

const oldSizes={...origin,weight:104.4,calf:42.6,waist:88.6};
const newSizes={...origin,weight:104.3,calf:42.6,waist:89.1};
assert.deepEqual(originalSizeChanges(oldSizes,newSizes,{weight:104.4},{waist:89.1}),[
  {key:'weight',a:104.4,b:104.3,delta:-.1,estimatedA:false,estimatedB:true},
  {key:'waist',a:88.6,b:89.1,delta:.5,estimatedA:true,estimatedB:false},
]);
assert.deepEqual(originalSizeChanges(origin,{...origin,bodyfat:20,weight:origin.weight-1e-10}),[]);
assert.equal(originalSizeChanges(newSizes,oldSizes)[0].delta,.1);
assert.deepEqual(originalSizeChanges({height:180},{weight:90}),[]);

const heavier=edit(base,'weight',99);
const before=read(heavier);
for(const [key,partner] of [['waist','belly'],['belly','waist'],['forearm','wrist'],['calf','ankle']]) {
  const one=edit(heavier,key,before[key]+10);
  assert.ok(read(one)[partner]>before[partner]);
  const two=edit(one,partner,before[partner]-5);
  const different=edit(edit(two,key,before[key]+7),'weight',122);
  assert.equal(read(different)[key],before[key]+7);
  assert.equal(read(different)[partner],before[partner]-5);
  assert.deepEqual(read(edit(restore(two),partner,null)),read(one));
  assert.deepEqual(read(edit(one,key,null)),before);
}
const definition=edit(heavier,'definition',36);
assert.equal(edit(restore(definition),'weight',64).definition,36);
assert.equal(edit(definition,'definition',null).definition,undefined);
assert.deepEqual(read(heavier),before,'draft is immutable');

const profile={values:{height:182,weight:84.5,waist:86,armLength:64,calf:38,biceps:36},bodyfat:19};
const diary=originalSettings({source:'profile'});
const data=read(diary,profile);
const snapshot=copyOriginalMeasurements(data,profile,51);
assert.deepEqual(read(snapshot),Object.fromEntries(Object.entries(data).filter(([k])=>k!=='bodyfat')));
assert.equal(read(snapshot).wrist,data.wrist);
const manual=edit(edit(snapshot,'weight',103),'height',190);
const changed=read(manual);
assert.equal(changed.calf,38);
assert.equal(changed.biceps,36);
assert.equal(changed.armLength,64);
assert.equal(changed.waist,86);
assert.notEqual(changed.inseam,data.inseam);
assert.notEqual(changed.thigh,data.thigh);
assert.deepEqual(read(restore({...diary,free:manual}).free),changed);
assert.deepEqual(read(restore({...diary,free:manual}),profile),data);
const unpinned=edit(manual,'biceps',null);
assert.ok(unpinned.linked.includes('biceps'));
assert.notEqual(read(edit(unpinned,'weight',135)).biceps,36);
// A size estimate is reproducible with just height and weight. Ignore
// unrelated body measurements on import and remember the manual variant.
const makeAuto=(height,weight)=>originalSettings({source:'free',model:'m',followWeight:true,
  dimensions:{height,weight,waist:142,calf:42},manual});
for(const height of [160,170,180,185.5,190,200]) {
  for(const weight of [53,70,83,98,118,144]) {
    const auto=makeAuto(height,weight);
    const expected=read(diary,{values:{height,weight}});
    assert.deepEqual(auto.dimensions,{height,weight});
    assert.deepEqual(read(auto),expected);
    assert.deepEqual(read(restore(auto)),expected);
    assert.deepEqual(read(restore(auto).manual),read(manual));
    assert.deepEqual(read(restore({...diary,free:auto}).free),expected);
    assert.deepEqual(read(edit(edit(makeAuto(175,78),'height',height),'weight',weight)),expected);
    assert.deepEqual(read(edit(edit(makeAuto(175,78),'weight',weight),'height',height)),expected);
  }
}
const auto=makeAuto(170,73.6);
const relief=edit(restore(auto),'definition',31);
assert.equal(relief.followWeight,true);
assert.equal(restore(relief).definition,31);
assert.equal(edit(restore(relief),'definition',null).definition,undefined);
assert.deepEqual(read(restore(relief)),read(auto));
assert.equal(read(edit(auto,'height',null)).height,read(manual).height);
assert.equal(read(edit(auto,'weight',null)).weight,read(manual).weight);
const snapshotAuto=edit(restore(relief),'biceps',37.4);
assert.ok(!snapshotAuto.followWeight);
assert.equal(snapshotAuto.definition,31);
assert.deepEqual(read(snapshotAuto),{...read(auto),biceps:37.4});
assert.deepEqual(read(edit(restore(snapshotAuto),'biceps',null)),read(auto));
assert.equal(read(edit(restore(snapshotAuto),'weight',92)).biceps,37.4);
assert.equal(edit(auto,'weight',300).dimensions.weight,200);
assert.equal(edit(auto,'weight',45.54).dimensions.weight,45.5);
assert.deepEqual(auto.dimensions,{height:170,weight:73.6});
const malicious={source:'free',model:'f',followWeight:true,manual:auto,dimensions:{weight:'??',height:-20}};
const safe=originalSettings(malicious);
assert.equal(safe.model,'m');
assert.equal(safe.manual.model,'m');
assert.equal(safe.manual.manual,undefined);
assert.ok(read(safe).height>0 && read(safe).weight>0);
assert.equal(profile.values.weight,84.5);
assert.equal(profile.values.height,182);
assert.equal(originalSettings({source:'profile',free:{source:'profile'}}).free,undefined);
assert.equal(originalSettings({origin:{height:178}}).origin,undefined);
assert.equal(originalSettings({model:'f',build:'???'}).build,'fit');
assert.equal(originalSettings({model:'f'}).model,'m');
assert.ok(readFileSync(new URL('../sw.js',import.meta.url),'utf8').includes("'./js/character/original-sizes.js'"));
console.log('PASS: original male templates, independent height and weight estimates, fixed sizes, linked diary and saved alternatives');
