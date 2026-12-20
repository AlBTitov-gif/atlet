import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { originalSettings,originalLook,originalTones,originalStyles,originalFabric } from '../js/character/original-look.js';
import { state,migrate } from '../js/store.js';
import { savedOriginal } from '../js/views/original-figure.js';

const look={style:'crew',hair:'ash',hat:'cap',fabric:'pine',glasses:'sport',skin:'tan',shorts:'ice',beard:'trim'};
const measurements=[{id:'size',date:'2025-04-01',weight:90,waist:99}];
const before=structuredClone(measurements);
for(const legacy of [
  {build:'thin',source:'free',definition:15,keepSize:true,dimensions:{waist:62}},
  {model:'m',source:'profile',autoBuild:true,free:{build:'full',source:'free'}},
  {followWeight:true,manual:{build:'regular'},dimensions:{weight:128}}
]) {
  const next=migrate({settings:{gender:'m',weight:90,originalMale:{...legacy,look}},measurements});
  assert.deepEqual(next.settings.originalMale,{model:'m',look});
  assert.deepEqual(next.measurements,before);
  state.settings=next.settings;
  for(const weight of [53,83,144]) {
    state.settings.weight=weight;
    assert.deepEqual(savedOriginal(),{model:'m',look});
  }
  assert.deepEqual(originalSettings(legacy),{model:'m'});
}
assert.deepEqual(measurements,before);
for(const [part,options] of Object.entries({...originalTones,...originalStyles,fabric:originalFabric})) {
  for(const option of Object.keys(options)) {
    const value=originalLook({[part]:option});
    assert.deepEqual(value,option==='source'?undefined:{[part]:option});
  }
  for(const invalid of ['constructor','__proto__',null,false,[],{},['cap'],'<img>']) {
    assert.equal(originalLook({[part]:invalid}),undefined);
  }
}
assert.equal(originalLook(Object.create(look)),undefined);
assert.equal(originalLook({photo:'ignore',weight:90,build:'full'}),undefined);
const female={model:'f',source:'free',dimensions:{weight:90}};
state.settings.character=female;
assert.deepEqual(savedOriginal(),{model:'f'});
state.settings.useOriginalMale=true;
assert.deepEqual(savedOriginal(),{model:'m',look});
assert.equal(state.settings.character,female);
const sw=readFileSync(new URL('../sw.js',import.meta.url),'utf8');
for(const file of ['original-look','original-style','original-canvas','original-editor']) {
  assert.ok(sw.includes("'./js/character/"+file+".js'"));
}
console.log('PASS: older male builds migrate to a single appearance without editing the diary or female character');
