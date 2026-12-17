import assert from 'node:assert/strict';
import { state, defaultState } from '../js/store.js';
import { isoDate } from '../js/utils.js';
import { parseMeasurements,parseHistoryText,importMeasurements,importReadingDays } from '../js/importer.js';
import { addReadings,saveProfileFields,saveMeasureRows } from '../js/measurements.js';
import { recentFigureMeasures } from '../js/character.js';

globalThis.localStorage={getItem:()=>null,setItem:()=>{}};
Object.assign(state,defaultState());
const current=until=>recentFigureMeasures(state.settings,state.measurements,until);
assert.deepEqual(parseMeasurements('Запястье 17,4\nЖивот 96 см\nЩиколотка 23'),{wrist:17.4,belly:96,ankle:23});
assert.deepEqual(parseMeasurements('Wrist 18\nAbdomen 88.2\nAnkle 25'),{wrist:18,belly:88.2,ankle:25});
const tape=parseMeasurements(`Рост 173,5 см
СПИНА
Вес 73 кг
Ширина   плеч 44
Предплечье 23,5 см
Длина руки 54
Длина ноги 81 см
Бицепс 30
Бёдра 97 см`);
assert.deepEqual(tape,{height:173.5,weight:73,shoulders:44,forearm:23.5,armLength:54,inseam:81,biceps:30,hips:97});
assert.equal(importMeasurements(tape,'2020-05-01'),1);
assert.deepEqual(current().values,tape);
assert.equal(state.settings.height,173.5);
assert.equal(state.settings.weight,73);
assert.ok(addReadings('2020-06-02',{weight:71,waist:78},'утро'));
assert.ok(addReadings('2020-06-02',{calf:39}));
assert.equal(state.measurements.length,2);
assert.equal(state.measurements[1].note,'утро');
assert.equal(state.measurements[1].height,undefined);
assert.equal(current().dates.height,'2020-05-01');
assert.equal(current().values.calf,39);
assert.equal(current().values.waist,78);
assert.ok(addReadings('2020-05-01',{weight:72.4}));
assert.equal(state.settings.weight,71);
assert.equal(current('2020-05-10').values.weight,72.4);
assert.ok(saveProfileFields({height:174,weight:70}));
assert.equal(current().dates.height,'');
assert.equal(current().values.height,174);
assert.equal(current('2020-06-02').values.height,173.5);
assert.equal(current('2020-06-02').values.weight,71);
assert.equal(importMeasurements({height:173,weight:68},'2020-06-25'),1);
assert.equal(current().values.weight,70);
assert.equal(state.settings.height,174);
assert.equal(state.settings.weight,70);
assert.ok(addReadings(isoDate(),{height:175,weight:69}));
assert.equal(current().values.height,175);
assert.equal(current().dates.weight,isoDate());
assert.equal(current('2020-06-25').values.weight,68);
assert.ok(saveMeasureRows(state.measurements.filter(r=>r.date!==isoDate())));
assert.equal(state.settings.height,174);
assert.equal(state.settings.weight,70);
assert.equal(current().values.weight,70);
assert.equal(current().dates.weight,'');

const days=parseHistoryText('20.04.2019\nВес 68\nБицепс 28\n2020-04-14\nВес 72,5\nДлина ноги 85');
assert.equal(days.workouts.length,0);
assert.deepEqual(days.measurementDays,[
  {date:'2019-04-20',values:{weight:68,biceps:28}},
  {date:'2020-04-14',values:{weight:72.5,inseam:85}},
]);
assert.equal(importReadingDays(days.measurementDays),2);
assert.equal(current('2020-04-14').values.weight,72.5);
assert.equal(current('2020-04-14').values.biceps,28);
assert.equal(state.workouts.length,0);
const before=structuredClone({settings:state.settings,measurements:state.measurements});
const {error}=console;
try {
  console.error=()=>{};
  localStorage.setItem=()=>{throw new Error('test quota');};
  assert.equal(addReadings(isoDate(),{height:170,weight:63,calf:33}),false);
  assert.equal(addReadings('2020-05-01',{biceps:42}),false);
  assert.equal(saveProfileFields({height:199}),false);
  assert.deepEqual(state.measurements,before.measurements);
  assert.deepEqual(state.settings,before.settings);
} finally { console.error=error; }
console.log('PASS: independent reading dates, partial entries, profile precedence, deletion and failed saves');
