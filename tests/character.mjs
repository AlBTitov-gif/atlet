import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { characterSettings, characterOptions, portraitColors } from '../js/character.js';
import { characterSvg } from '../js/character-svg.js';
import { MUSCLES } from '../js/muscles.js';
import { anatomy360Html, heatColor } from '../js/anatomy360.js';
import { defaultState, migrate, inspectBackup, exportJSON, state, save, load } from '../js/store.js';

const memory = new Map();
const worker = readFileSync(new URL('../sw.js',import.meta.url),'utf8');
const visited = new Set();
function checkOffline(url) {
  if (visited.has(url.href)) return;
  visited.add(url.href);
  const file = url.href.slice(new URL('../',import.meta.url).href.length);
  assert.ok(worker.includes(`'./${file}'`), 'Missing offline dependency: '+file);
  const src = readFileSync(url,'utf8');
  for (const [,dep] of src.matchAll(/^import\s+(?:[^;'"]+?\s+from\s+)?['"](\.[^'"]+)['"]/gm)) checkOffline(new URL(dep,url));
}
checkOffline(new URL('../js/main.js',import.meta.url));
assert.ok(worker.includes("'./css/character.css'"));
globalThis.localStorage = {getItem: k => memory.get(k) ?? null, setItem: (k,v) => memory.set(k,v)};
const initial = defaultState();
assert.equal(migrate(initial).settings.character, undefined);
assert.equal(characterSettings(undefined, 'f').model, 'f');
assert.equal(characterSettings({model:'m'}, 'f').model, 'm');
const bad = {model:'bad', build:'constructor', hair:'__proto__', skin:'red" onload="bad', shirt:'url(//test)', extra:1};
assert.deepEqual(characterSettings(bad),characterSettings());
assert.doesNotMatch(characterSvg(bad,{face:'" onload="bad'}),/onload|<image/);

for (const model of ['m','f']) for (const build of Object.keys(characterOptions.build)) {
  const designs = new Set();
  for (const hair of Object.keys(characterOptions.hair)) {
    const character = characterSettings({model,build,hair});
    const frames = Array.from({length:8},(_,frame)=>characterSvg(character,{frame}).replace(/athlete-\d+/g,'figure'));
    assert.equal(new Set(frames).size,8);
    assert.doesNotMatch(frames.join(''),/NaN|undefined|Infinity/);
    designs.add(frames[0]);
  }
  assert.equal(designs.size,7);
}
const c = characterSettings({model:'f',build:'broad',hair:'long',skin:'#4F371D',kit:'tee',glasses:'dark'});
const face = 'data:image/jpeg;base64,QUJD';
const colors = Object.fromEntries(MUSCLES.map((name,i)=>[name,i*10]));
const map = anatomy360Html(colors,'goal',c,face);
assert.equal(map.match(/class="athlete-svg"/g).length,8);
assert.equal(map.match(/<image /g).length,1);
assert.ok(map.includes(face));
for (const zone of MUSCLES) {
  const paths = [...map.matchAll(/<path [^>]+data-zone="([^"]+)" data-pct="([^"]+)"/g)].filter(m=>m[1]===zone);
  assert.ok(paths.length,zone);
  for (const [path,,value] of paths) {
    assert.equal(Number(value),colors[zone]);
    assert.ok(path.includes(heatColor(colors[zone])));
  }
}
assert.ok(!anatomy360Html({},'share',c).includes('data-zone='));
assert.equal(anatomy360Html(colors).match(/class="f360-frame__body"/g).length,8);
const pixels = new Uint8ClampedArray(320*320*4);
assert.deepEqual(portraitColors(pixels),{skin:null,hairColor:null});
for (let i=0;i<320*320;i++) pixels.set(i<320*88?[23,32,49,255]:[203,151,120,255],i*4);
pixels.set([255,255,255,255],(183*320+110)*4);
assert.deepEqual(portraitColors(pixels),{skin:'#cb9778',hairColor:'#172031'});

Object.assign(state,initial);
state.settings.character = c;
state.settings.classicMap = true;
assert.ok(save({immediate:true}));
load();
assert.equal(state.settings.gender,'m');
assert.deepEqual(state.settings.character,c);
assert.equal(state.settings.classicMap,true);
const backup = inspectBackup(exportJSON());
assert.deepEqual(migrate(backup).settings.character,c);
assert.equal(backup.photos.length,0);
backup.portrait = {id:'face_1',data:face};
assert.deepEqual(migrate(inspectBackup(JSON.stringify(backup))).portrait,{id:'face_1'});
backup.portrait.data='https://invalid.example/photo';
assert.throws(()=>inspectBackup(JSON.stringify(backup)),/портрет/);
console.log('PASS: character options, eight views, independent heat colors, portrait sampling, safe imports and saved preferences');
