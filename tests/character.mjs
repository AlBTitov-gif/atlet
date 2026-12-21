import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
  characterSettings, characterOptions, recentFigureMeasures, figureMeasurements, muscleDefinition, resolvedCharacter,
} from '../js/character.js';
import { characterSession, randomLook } from '../js/character/session.js';
import { MUSCLES } from '../js/muscles.js';
import { anatomy360Html, heatColor, muscleHeat } from '../js/anatomy360.js';
import { defaultState, migrate, inspectBackup, exportJSON, state, save, load } from '../js/store.js';
import { validPortraitFit } from '../js/photos.js';

const root = new URL('../',import.meta.url);
const read = file=>readFileSync(new URL(file,root),'utf8');
const worker = read('sw.js');
const visited = new Set();
function checkOffline(url) {
  if (visited.has(url.href)) return;
  visited.add(url.href);
  const file = url.href.slice(root.href.length);
  assert.ok(worker.includes(`'./${file}'`), 'Missing offline dependency: '+file);
  const src = readFileSync(url,'utf8');
  for (const [,dep] of src.matchAll(/^import\s+(?:[^;'"]+?\s+from\s+)?['"](\.[^'"]+)['"]/gm)) checkOffline(new URL(dep,url));
}
checkOffline(new URL('js/main.js',root));
assert.ok(worker.includes("'./css/character.css'"));
for(const name of ['js/views/character.js','js/character/viewer.js','js/character/scene.js']) {
  assert.ok(!visited.has(new URL(name,root).href),name);
  assert.ok(!worker.includes("'./"+name+"'"),name);
}
for(const name of readdirSync(new URL('assets/character/',root))) {
  const used=/^(?:grooming|headwear|woman-[a-z0-9-]+)\.webp$/.test(name);
  assert.equal(worker.includes(`'./assets/character/${name}'`),used,name);
}
for(const name of ['CC0-1.0','Apache-2.0']) {
  const license='assets/licenses/'+name+'.txt';
  assert.ok(worker.includes(`'./${license}'`));
  assert.ok(read(license).length>6000);
  assert.doesNotMatch(read(license),/<\/script/i);
}
const version = worker.match(/const VERSION = 'atlet-v([\d.]+)'/)[1];
assert.ok(read('index.html').includes('js/app-update.js?v='+version));
assert.ok(read('js/views/profile.js').includes('Версия '+version));

const memory = new Map();
globalThis.localStorage = {getItem: k => memory.get(k) ?? null, setItem: (k,v) => memory.set(k,v)};
const initial = defaultState();
assert.equal(migrate(initial).settings.character, undefined);
const old={...initial,settings:{character:{model:'f',build:'regular',hair:'bob',kit:'stripe',eyes:'#477baf'}}};
const legacy=migrate(old).settings.character;
assert.equal(legacy.source,'profile');
assert.equal(legacy.tintEyes,true);
assert.equal(legacy.eyes,'#477baf');
assert.equal(legacy.hair,'bob');
assert.equal(migrate({...old,portrait:{id:'face_legacy'}}).settings.character.tintEyes,false);
assert.equal(migrate({...old,settings:{character:{...legacy,tintEyes:false}}}).settings.character.tintEyes,false);
assert.equal(characterSettings(undefined, 'f').model, 'f');
assert.equal(characterSettings({model:'m'}, 'f').model, 'm');
const bad = {model:'bad', build:'constructor', hair:'__proto__', skin:'red" onload="bad', shirt:'url(//test)',
  features:{jaw:true},dimensions:{height:[157],weight:'Infinity'},extra:1};
assert.deepEqual(characterSettings(bad),characterSettings());
const clean=characterSettings({source:'free',model:'f',features:{jaw:-165,spacing:122},likeness:110,
  dimensions:{height:'165,5',weight:0,biceps:80,missing:1},skin:'#C0856F'});
assert.equal(clean.skin,'#c0856f');
assert.deepEqual(clean.dimensions,{height:165.5,biceps:60});
assert.equal(clean.features.jaw,-100);
assert.equal(clean.features.spacing,100);
assert.equal(clean.likeness,100);
const manual = characterSettings({model:'f',source:'free',dimensions:{height:173,waist:70},shoes:'high'});
const rows = [
  {date:'2025-03-01',biceps:'34,5',forearm:26,weight:77,thigh:0,bodyfat:19},
  {date:'2025-04-04',waist:81,calf:9,biceps:0,bodyfat:0},
  {date:'2025-01-02',weight:72,calf:35.5,thigh:52,biceps:30,bodyfat:11},
  {date:'2025-05-01',waist:79,weight:83,height:184,forearm:25},
  {date:'not-a-date',waist:55}, null,
];
const settings = {height:183,weight:78,profileWeightDate:'2025-04-02'};
const profile=recentFigureMeasures(settings,rows,'2025-04-10');
assert.deepEqual(profile.values,{height:183,weight:78,waist:81,calf:35.5,biceps:34.5,forearm:26,thigh:52});
assert.equal(profile.bodyfat,19);
assert.equal(profile.dates.weight,'');
assert.equal(profile.dates.thigh,'2025-01-02');
assert.equal(recentFigureMeasures(settings,rows,'2025-03-04').values.weight,77);
assert.equal(recentFigureMeasures(settings,rows).values.weight,83);
assert.equal(recentFigureMeasures(settings,rows).values.height,184);
assert.equal(recentFigureMeasures({...settings,profileHeightDate:'2025-05-02'},rows).values.height,183);
assert.deepEqual(recentFigureMeasures(settings,rows,'2025-04-10').skipped,['calf']);
assert.equal(recentFigureMeasures({weight:83},rows,'2024-12-01').values.weight,undefined);
assert.deepEqual(recentFigureMeasures({height:300},[{date:'2025-01-01',waist:410}]).skipped,['height','waist']);
const owner=characterSettings({dimensions:{waist:62}});
const sizes=figureMeasurements(owner,profile);
assert.equal(sizes.waist,81);
assert.equal(sizes.height,183);
assert.equal(sizes.bodyfat,19);
assert.equal(sizes.biceps,34.5);
assert.ok(sizes.chest>0);
assert.ok(figureMeasurements(owner,{values:{...profile.values,weight:96}}).chest>sizes.chest);
assert.equal(figureMeasurements(owner,{values:{...profile.values,weight:96}}).waist,81);
assert.ok(muscleDefinition(owner,sizes)>muscleDefinition(owner,{...sizes,bodyfat:30}));
assert.equal(muscleDefinition({...owner,definition:0},sizes),0);
assert.deepEqual(figureMeasurements(manual,profile),figureMeasurements(manual));
assert.equal(figureMeasurements(manual,profile).waist,70);
assert.equal(figureMeasurements(manual,profile).bodyfat,undefined);
assert.equal(figureMeasurements(owner,profile).armLength,61);
assert.ok(rows[0].biceps==='34,5');
for (const model of ['m','f']) for(const build of Object.keys(characterOptions.build)) {
  const baseline=figureMeasurements({model,build});
  const c=characterSettings({model,autoBuild:true});
  assert.equal(resolvedCharacter(c,{values:baseline}).build,build);
  assert.deepEqual(figureMeasurements(c,{values:baseline}),baseline);
  assert.equal(resolvedCharacter({...c,build:'slim',autoBuild:false},{values:baseline}).build,'slim');
  assert.equal(resolvedCharacter({...c,source:'free'},{values:baseline}).autoBuild,false);
}

const colors = Object.fromEntries(MUSCLES.map((name,i)=>[name,i*10]));
const map = anatomy360Html(colors,'goal',manual);
assert.match(map,/class="f360-original"/);
assert.doesNotMatch(map,/f360-athlete|f360--model/);
assert.equal(map.match(/data-goto=/g).length,8);
assert.ok(map.includes('data-heat'));
assert.doesNotMatch(map,/onload|data:image/);
for (const zone of MUSCLES) {
  assert.deepEqual(muscleHeat(colors,'goal')[zone],{value:colors[zone],color:heatColor(colors[zone]),opacity:'0.86'});
}
assert.deepEqual(muscleHeat({},'share'),{});
assert.equal(anatomy360Html(colors).match(/class="f360-frame__body"/g).length,8);

Object.assign(state,initial);
state.settings.character=owner;
state.settings.classicMap=true;
assert.ok(save({immediate:true}));
load();
assert.equal(state.settings.gender,'m');
assert.deepEqual(state.settings.character,owner);
assert.equal(state.settings.classicMap,true);
const first=characterSession();
const {profile:me,free}=first.drafts;
first.remember(me);
me.c.hair='part';
first.remember(free);
free.c=manual;
first.travel(me,true);
assert.equal(me.c.hair,owner.hair);
assert.deepEqual(free.c,manual);
first.travel(me,false);
assert.equal(me.c.hair,'part');
assert.deepEqual(state.settings.character,owner);
assert.equal(await first.commit('free',()=>false),false);
assert.deepEqual(state.settings.character,owner);
assert.ok(await first.commit('free'));
load();
assert.deepEqual(state.settings.character,manual);
assert.equal(state.settings.altCharacter.hair,'part');
assert.equal(state.settings.classicMap,false);
assert.equal(state.settings.gender,'m');
assert.equal(state.settings.height,initial.settings.height);
assert.equal(state.measurements.length,0);
const second=characterSession();
assert.equal(second.active,'free');
assert.deepEqual(second.drafts.free.c,manual);
second.copyBuild(profile);
const copied=second.drafts.free.c;
assert.equal(copied.source,'free');
assert.equal(copied.model,owner.model);
assert.equal(copied.shoes,manual.shoes);
assert.equal(copied.definition,muscleDefinition(owner,sizes));
assert.equal(figureMeasurements(copied,{values:{waist:95}}).waist,81);
assert.ok(!copied.estimated.includes('waist') && copied.estimated.includes('ankle'));
assert.ok(!copied.estimated.includes('bodyfat'));
assert.ok(!('bodyfat' in copied.dimensions));
second.travel(second.drafts.free,true);
assert.deepEqual(second.drafts.free.c,manual);
const variant=characterSession();
const reference=variant.captureFree();
variant.drafts.free.c.dimensions.waist=116;
variant.drafts.free.c.hair='coils';
variant.drafts.free.clear=true;
assert.deepEqual(reference.c,manual);
variant.restoreFree(reference);
assert.deepEqual(variant.drafts.free.c,manual);
assert.equal(variant.drafts.free.clear,false);
variant.travel(variant.drafts.free,true);
assert.equal(variant.drafts.free.c.dimensions.waist,116);
assert.equal(variant.drafts.free.c.hair,'coils');
assert.equal(variant.drafts.free.clear,true);
assert.deepEqual(state.settings.character,manual);
const changed=randomLook(manual,false,()=>.83);
assert.equal(changed.model,manual.model);
assert.deepEqual(changed.dimensions,manual.dimensions);
for (const [name,choices] of Object.entries(characterOptions)) assert.ok(Object.hasOwn(choices,changed[name]));
const previous=state.settings;
const {setItem}=localStorage, {error}=console;
try {
  console.error=()=>{};
  localStorage.setItem=()=>{throw new Error('test quota');};
  second.drafts.profile.c.kit='tee';
  assert.equal(await second.commit('profile'),false);
  assert.equal(state.settings,previous);
} finally {
  localStorage.setItem=setItem;
  console.error=error;
}

const backup = inspectBackup(exportJSON());
assert.deepEqual(migrate(backup).settings.character,manual);
assert.equal(backup.photos.length,0);
const face='data:image/jpeg;base64,QUJD';
const input=readFileSync(new URL('assets/character/look-1.bin',root));
const fit={points:Array.from(new Float32Array(input.buffer.slice(input.byteOffset,input.byteOffset+input.length))),tone:'#efb080'};
assert.equal(validPortraitFit(fit),true);
assert.equal(validPortraitFit({...fit,side:[.1,.22,.33,.15,.13,.07,.39,.69]}),true);
assert.equal(validPortraitFit({...fit,side:[.1,.22,.33,.15,.13,NaN,.39,.69]}),false);
assert.equal(validPortraitFit({...fit,tone:['#888888']}),false);
assert.equal(validPortraitFit({...fit,points:new Array(1434)}),false);
for (const slot of ['portrait','freePortrait']) {
  backup[slot]={id:'face_1',data:face};
  assert.deepEqual(migrate(inspectBackup(JSON.stringify(backup)))[slot],{id:'face_1'});
  backup[slot].fit=fit;
  assert.deepEqual(migrate(inspectBackup(JSON.stringify(backup)))[slot],{id:'face_1'});
  for(const item of [{data:'https://invalid.example/photo'},{data:'data:image/svg+xml;base64,PHN2Zy8+'},
      {fit:{...fit,side:'.2'}},{fit:{...fit,points:[0,1]}},{fit:{...fit,tone:'bad'}},{fit:{...fit,points:fit.points.with(25,2)}}]) {
    assert.throws(()=>inspectBackup(JSON.stringify({...backup,[slot]:{...backup[slot],...item}})),/портрет/);
  }
  backup[slot]=null;
}
console.log('PASS: offline character assets, dated measurements, free and profile drafts, rollback, backup and muscle colours');
