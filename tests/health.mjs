import assert from 'node:assert/strict';
import { isoDate } from '../js/utils.js';
import { bodyReadings, ageComparison, bmiBand, screeningGuide, labFromFields, labStatus, labOverview,
  checkedLabs, previewHealthCsv, healthCsv, LAB_TESTS } from '../js/health.js';
import { state, migrate, inspectBackup, exportJSON } from '../js/store.js';
import { addReadingDays } from '../js/measurements.js';
import { progressRange } from '../js/periods.js';

const from = '2021-06-02', to = '2021-06-03';
const settings = { height:180, birthYear:1981, gender:'m' };
const rows = [{date:to, weight:81}, {date:'2020-03-11',height:200},
  {date:from,weight:110,bodyfat:20,water:52,bone:3.32,visceral:6}];
const [a,b] = bodyReadings(rows,settings,from,to);
assert.equal(a.bmi,27.5);
assert.equal(a.excess,10);
assert.equal(a.extraKg,10);
assert.equal(a.fmi,5.5);
assert.equal(a.water,52);
assert.equal(a.bone,3.32);
assert.equal(a.visceral,6);
assert.equal(b.excess,0);
assert.equal(b.fmi,undefined);
assert.equal(b.bodyfat,undefined);
assert.equal(b.comparison,undefined);
assert.equal(ageComparison(6.8,'m',40).groups,'30–39');
assert.equal(ageComparison(6.8,'f',40).groups,'20–29');
assert.equal(ageComparison(8.6,'m',40).groups,'50–59 / 60–69');
assert.ok(ageComparison(15,'f',55).outside);
assert.equal(ageComparison(8,'m',19),null);
assert.equal(ageComparison(8,'m',80),null);
assert.equal(bodyReadings(rows,{...settings,birthYear:2007},from,to)[0].excess,undefined);
assert.equal(bodyReadings(rows,{},from,to)[0].excess,undefined);
assert.equal(bodyReadings([{date:to,weight:71}],{},from,to)[0].bmi,undefined);
assert.equal(bodyReadings([],{...settings,weight:81,profileWeightDate:to},from,to)[0].bmi,25);
assert.equal(bodyReadings([],{...settings,weight:81,profileWeightDate:from},to,to).length,0);
assert.notEqual(bmiBand(a),bmiBand(b));
assert.deepEqual(screeningGuide(null,'m'),[]);
assert.deepEqual(screeningGuide(17,'f'),[]);
assert.match(screeningGuide(45,'m').flat().join(' '),/ПСА общий предусмотрен/);
assert.match(screeningGuide(45,'f').flat().join(' '),/Цитология/);
assert.doesNotMatch(screeningGuide(45,'f').flat().join(' '),/ПСА/);
assert.doesNotMatch(screeningGuide(65,'f').flat().join(' '),/Цитология/);
assert.doesNotMatch(screeningGuide(39,'f').flat().join(' '),/СОЭ/);
assert.match(screeningGuide(40,'f').flat().join(' '),/СОЭ/);

const glucose = {key:'glucose',unit:'ммоль/л',date:from,value:'5,60',low:'3.2',high:'5.6'};
const normal = labFromFields(glucose,to);
assert.equal(labStatus(normal),'В границах');
assert.equal(labStatus({...normal,value:3.2}),'В границах');
assert.equal(labStatus({...normal,value:0,high:null}),'Ниже');
const high = labFromFields({...glucose,date:to,value:'6.1',low:''},to);
assert.equal(labStatus(high),'Выше');
assert.throws(()=>labFromFields({...glucose,high:'2'},to));
for (const value of ['','-1','6..1','<0,1','Infinity','1e30']) assert.throws(()=>labFromFields({...glucose,value},to));
for (const date of ['2021-02-29','2021-06-04','2021-00-12']) assert.throws(()=>labFromFields({...glucose,date},to));
assert.throws(()=>checkedLabs([high,high],to));
const text = labFromFields({key:'pap',unit:'текст',value:'NILM "тест"',date:to},to);
const unscored = labFromFields({key:'chol',unit:'мг/дл',value:'150',date:from},to);
assert.equal(labStatus(unscored),'Без границ');
const labs = [high,normal,unscored,text];
const stat = labOverview(labs,from,to);
assert.deepEqual(stat.flagged,[high]);
assert.equal(stat.latest.length,3);
assert.equal(stat.checked.length,1);
assert.deepEqual(labOverview(labs,from,from).flagged,[]);
assert.deepEqual(labOverview(labs,to,to).series.get('glucose'),[high]);
assert.throws(()=>labFromFields({...glucose,unit:'г/л'},to));
assert.throws(()=>labFromFields({...text,value:'=cmd'},to));

const csv = healthCsv(rows,labs);
const data = previewHealthCsv(csv.replaceAll(from,'02.06.2021'),[],[],to);
assert.deepEqual(data.added,labs);
assert.equal(data.days.length,3);
assert.equal(previewHealthCsv(healthCsv([],[],true),[],[],to).preview.length,0);
assert.equal(previewHealthCsv(csv,rows,labs,to).duplicates,data.preview.length);
assert.throws(()=>previewHealthCsv(csv.replace('5,6','5,7'),rows,labs,to),/Строка/);
assert.throws(()=>previewHealthCsv(csv.replace('Вода;%','Вода;кг'),[],[],to),/Строка/);
assert.throws(()=>previewHealthCsv(csv.replace('Вода;%;52','Вода;%;101'),[],[],to),/Строка/);
assert.throws(()=>previewHealthCsv(csv.replace('Глюкоза натощак','__proto__'),[],[],to),/Строка/);
for (const [key,,unit] of LAB_TESTS) {
  const value = unit === 'текст' ? 'Не обнаружено' : '0';
  const record = labFromFields({date:to,key,unit,value},to);
  assert.deepEqual(previewHealthCsv(healthCsv([],[record]),[],[],to).added,[record]);
}

globalThis.localStorage = {getItem:()=>null,setItem:()=>{}};
assert.equal(addReadingDays(data.days,data.added),true);
assert.equal(state.settings.weight,81);
assert.equal(state.settings.height,200);
assert.deepEqual(inspectBackup(exportJSON()).labs,labs);
const old = JSON.parse(exportJSON());
delete old.labs;
assert.deepEqual(inspectBackup(JSON.stringify(old)).labs,[]);
assert.deepEqual(migrate(old).labs,[]);
assert.throws(()=>inspectBackup(JSON.stringify({...old,labs:[{...high,value:'bad'}]})));
state.labs.push({...normal,date:'2015-03-02'});
state.firstInstallDate = '2021-06-02';
assert.equal(progressRange('all',isoDate()).from,'2021-06-02');
assert.ok(state.labs.some(row => row.date === '2015-03-02'));
const before = structuredClone([state.measurements,state.settings,state.labs]);
const logger = console.error;
try {
  console.error = ()=>{};
  localStorage.setItem = ()=>{throw Error('quota')};
  assert.equal(addReadingDays([{date:to,values:{weight:99}}],[]),false);
  assert.deepEqual([state.measurements,state.settings,state.labs],before);
} finally { console.error=logger; }
console.log('PASS: body composition, age cohorts, screening, lab ranges and units, CSV, period filtering, backup and atomic rollback');
