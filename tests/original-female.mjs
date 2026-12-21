import assert from 'node:assert/strict';
import { readFileSync,readdirSync } from 'node:fs';
import { state,migrate } from '../js/store.js';
import { originalSettings,originalLook,womenStyles,womenTones } from '../js/character/original-look.js';
import { savedOriginal } from '../js/views/original-figure.js';

const look={style:'pony',glasses:'oval',earrings:'hoops',necklace:'crystal',top:'mint',shorts:'plum',hair:'copper',lips:'rose',skin:'tan'};
const measurements=[{date:'2025-01-30',weight:60,waist:74}];
const male={model:'m',look:{style:'crew',beard:'trim'}};
const female={model:'f',look};
for(const [old,current] of Object.entries({clear:'oval',sport:'catEye',sun:'butterfly'})) {
  const prior={glasses:old,style:'bob',hat:'cap',fabric:'ruby'};
  const previous={settings:{originalMale:{look:prior},originalFemale:{look:prior}}};
  const {settings}=migrate(previous);
  assert.deepEqual(settings.originalFemale.look,{style:'bob',glasses:current});
  assert.deepEqual(settings.originalMale.look,{glasses:old,hat:'cap',fabric:'ruby'});
}
assert.equal(originalLook({hat:'band',fabric:'navy'},'f'),undefined);
assert.equal(originalLook({earrings:'pearl',necklace:'heart',glasses:'catEye'},'m'),undefined);
for(const [part,options] of Object.entries({...womenStyles,...womenTones})) {
  for(const name of Object.keys(options)) {
    assert.deepEqual(originalLook({[part]:name},'f'),name==='source'?undefined:{[part]:name});
  }
  for(const value of [false,null,{},'constructor','__proto__','<html>',['cap']]) {
    assert.equal(originalLook({[part]:value},'f'),undefined);
  }
}
assert.deepEqual(originalSettings({look:{...look,beard:'trim',photo:'ignored'}},'f'),female);
assert.deepEqual(originalSettings({look:{style:'bob',lips:'rose',top:'mint'}}),{model:'m'});
assert.equal(migrate({settings:{originalFemale:[]}}).settings.originalFemale,undefined);
for(const gender of ['m','f']) {
  const snapshot={settings:{originalMale:male,originalFemale:female,gender,figureMode:'female'},measurements};
  const data=migrate(JSON.parse(JSON.stringify(snapshot)));
  state.settings=data.settings;
  assert.deepEqual(savedOriginal(),female);
  state.settings.useOriginalMale=true;
  assert.deepEqual(savedOriginal(),male);
  assert.deepEqual(data.measurements,measurements);
  assert.equal(state.settings.gender,gender);
  assert.deepEqual(state.settings.originalFemale,female);
}
state.settings={gender:'f'};
assert.deepEqual(savedOriginal(),{model:'f'});
state.settings.character={model:'f'};
state.settings.figureMode='studio';
assert.deepEqual(savedOriginal(),{model:'f'});
for(const classicMap of [false,true]) {
  const previous={settings:{gender:'m',figureMode:'studio',classicMap,useOriginalMale:false,
    character:{model:'f',source:'free',dimensions:{waist:74}},originalFemale:female,originalMale:male},
    measurements,freePortrait:{id:'face_legacy'}};
  const data=migrate(previous);
  state.settings=data.settings;
  assert.equal(data.settings.figureMode,'female');
  assert.deepEqual(savedOriginal(),female);
  assert.equal(data.settings.gender,'m');
  assert.deepEqual(data.measurements,measurements);
  assert.deepEqual(data.settings.character.dimensions,{waist:74});
  assert.deepEqual(data.freePortrait,previous.freePortrait);
  assert.deepEqual(data.settings.originalMale,male);
  assert.deepEqual(migrate(data).settings,data.settings);
  assert.equal(migrate({settings:{...previous.settings,useOriginalMale:true}}).settings.figureMode,'male');
}
const sw=readFileSync(new URL('../sw.js',import.meta.url),'utf8');
assert.ok(sw.includes('./js/character/women.js'));
// Older offline previews used the same URL for several different cuts.
// Both the plain figure and the heat map must use the current plates.
const cuts=[0,1,2,3,4].flatMap(v=>['tanga-'+v,'tanga-zones-'+v]);
const files=readdirSync(new URL('../assets/character/',import.meta.url));
const legacy=/^woman-(zones-)?\d+\.webp$/;
assert.deepEqual(files.filter(name=>legacy.test(name)),[]);
assert.doesNotMatch(sw,/woman-(zones-)?\d+\.webp/);
for(const name of ['hair','accessories',...cuts]) {
  const file='./assets/character/woman-'+name+'.webp';
  assert.ok(sw.includes(file),file);
  const bytes=readFileSync(new URL('.'+file,import.meta.url));
  assert.equal(bytes.toString('ascii',8,12),'WEBP');
  if(name.startsWith('tanga-zones-'))assert.equal(bytes.toString('ascii',12,16),'VP8L');
}
console.log('PASS: independent female and male looks, legacy studio fallback, preserved measurements and portraits, offline plate indexes');
