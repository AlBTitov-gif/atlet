import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { state, migrate } from '../js/store.js';
import { calibrateOriginalMap } from '../js/character/original-canvas.js';
import { muscleLayers } from '../js/anatomy-regions.js';
import { savedOriginal } from '../js/views/original-figure.js';
import { anatomy360Html } from '../js/anatomy360.js';

const old={source:'free',model:'m',build:'fit'};
assert.deepEqual(savedOriginal(),{model:'m'});
const saved=savedOriginal();
const original=anatomy360Html({},'goal',null,saved);
assert.match(original,/f360-original/);
assert.equal(original.match(/data-goto=/g).length,8);
assert.doesNotMatch(original,/f360-frame__tints/);
assert.match(original,/data-heat/);
assert.doesNotMatch(original,/f360-athlete/);
state.settings.originalMale={...old};
const fit=savedOriginal();
assert.deepEqual(fit,saved);
const html=anatomy360Html({},'goal',null,fit);
delete state.settings.originalMale;
assert.equal(html,original,'one calibrated map before and after the first save');
assert.doesNotMatch(html,/f360-athlete/);
assert.equal(html.match(/data-goto=/g).length,8);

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
assert.deepEqual(savedOriginal(),saved);
assert.equal(JSON.stringify(state),copy);
assert.deepEqual(migrate(JSON.parse(copy)).settings.originalMale,saved);
assert.equal(migrate({settings:{originalMale:[]}}).settings.originalMale,undefined);
state.settings.character.model='f';
assert.deepEqual(savedOriginal(),{model:'f'});
delete state.settings.character;
state.settings.gender='f';
assert.deepEqual(savedOriginal(),{model:'f'});
assert.ok(readFileSync(new URL('../sw.js',import.meta.url),'utf8').includes("'./css/original.css'"));
console.log('PASS: untouched eight male originals, calibrated muscles, fixed proportions and female isolation');
