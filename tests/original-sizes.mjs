import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { characterOptions,figureMeasurements,figureFields } from '../js/character.js';
import { originalSettings,copyOriginalMeasurements,editOriginalSize } from '../js/character/original-sizes.js';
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
assert.equal(profile.values.weight,84.5);
assert.equal(profile.values.height,182);
assert.equal(originalSettings({source:'profile',free:{source:'profile'}}).free,undefined);
assert.equal(originalSettings({origin:{height:178}}).origin,undefined);
assert.equal(originalSettings({model:'f',build:'???'}).build,'fit');
assert.equal(originalSettings({model:'f'}).model,'m');
assert.ok(readFileSync(new URL('../sw.js',import.meta.url),'utf8').includes("'./js/character/original-sizes.js'"));
console.log('PASS: original figure reversible edits, local estimates, independent pins, gradual scale and saved free alternative');
