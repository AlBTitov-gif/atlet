import assert from 'node:assert/strict';
const memory = new Map();
globalThis.localStorage = { getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, String(v)), removeItem: k => memory.delete(k) };
class Element {
  innerHTML=''; dataset={}; classList={add(){},remove(){},toggle(){}};
  addEventListener(){} setAttribute(){} append(){} remove(){} querySelector(){return new Element();} querySelectorAll(){return [];}
}
let selectPeriod;
globalThis.document = { querySelector:()=>null, querySelectorAll:q=>q==='[data-period]'?[{dataset:{period:selectPeriod},addEventListener:(_,fn)=>fn()}]:[], getElementById:()=>new Element(),createElement:()=>new Element(),documentElement:new Element(),body:new Element() };
globalThis.window={scrollTo(){}};
const {state,defaultState}=await import('../js/store.js');
const {isoDate,addDays,fmt}=await import('../js/utils.js');
const {MUSCLES,MUSCLE_LABEL,exerciseMuscles,zoneValue}=await import('../js/muscles.js');
const {muscleLayers,muscleClipPath,muscleMaskStyle}=await import('../js/anatomy-regions.js');
const {anatomy360Html}=await import('../js/anatomy360.js');
const {progressRange,periodBins}=await import('../js/periods.js');
const {muscleTarget,topRecords,exerciseById}=await import('../js/analytics.js');
const {stepsInRange}=await import('../js/steps.js');
const {default:renderProgress,openMuscleSheet}=await import('../js/views/progress.js');
Object.assign(state,defaultState());state.settings.stepsSync={enabled:false};
const ago=n=>isoDate(addDays(new Date(),-n));
state.firstInstallDate = ago(120);
state.workouts=[['curl',2],['leg-ext',20],['pushdown',50],['bench-press',120]].map(([exerciseId,age],i)=>({id:'w'+i,date:ago(age),name:'Fixture',startedAt:Date.now()-age*86400000,finishedAt:Date.now()-age*86400000+1,items:[{exerciseId,sets:Array.from({length:3},()=>({weight:10,reps:10,done:true}))}]}));
state.steps={[ago(0)]:1000,[ago(20)]:2000,[ago(50)]:4000,[ago(120)]:8000,[ago(121)]:99999};
state.workouts.push({ ...state.workouts[0], id:'before', date:ago(121), items:[{exerciseId:'squat',sets:[{done:true,weight:250,reps:5}]}] });
for(const [id,count,total] of [['week',1,1000],['month',2,3000],['quarter',3,7000],['all',4,15000]]){
  selectPeriod=id;renderProgress().mount();
  const html=renderProgress().html;
  const range=progressRange(id);
  if (id === 'all') {
    assert.equal(range.from, ago(120));
    assert.equal(range.days, 121);
    assert.ok(html.includes('С первой установки'));
    assert.ok(!html.includes('data-id="squat"'));
  }
  assert.equal(stepsInRange(range.from,range.to).total,total);
  assert.ok(html.includes('>'+total.toLocaleString('ru-RU')+'</span>'),id+' steps total');
  assert.ok(!html.includes('data-mperiod'));
  const rows = [...html.matchAll(/<button class="bm-row[^"]*" data-muscle="(\w+)">([\s\S]*?)<\/button>/g)];
  assert.equal(rows.length, MUSCLES.length);
  assert.deepEqual(new Set(rows.map(row => row[1])), new Set(MUSCLES));
  for (const [, key, row] of rows) {
    assert.ok(row.includes(`aria-label="${MUSCLE_LABEL[key]}"`));
    assert.ok(row.includes(`data-muscle-zone="${key}"`));
    assert.ok(row.includes('bm-count') && row.includes('bm-pct') && row.includes('bm-track'));
  }
  const detail=openMuscleSheet('biceps').el.innerHTML;
  assert.match(detail, /data-trend-photo[^>]*><span class="muscle-photos"[^>]*><span class="muscle-photo" data-muscle-zone="biceps"/);
  assert.ok(detail.includes('из '+fmt(muscleTarget(id,range.days),2)+' тренировок'),id+' goal in detail');
  assert.ok(html.includes('ИТОГО ЗА ВЫБРАННЫЙ ПЕРИОД'));
  const bins=periodBins(range.from,range.to);
  assert.equal(bins[0].from,range.from);assert.equal(bins.at(-1).to,range.to);assert.ok(bins.length<=12);
  for(let i=1;i<bins.length;i++)assert.equal(isoDate(addDays(bins[i-1].to+'T12:00:00',1)),bins[i].from);
  assert.equal(topRecords(20,range.from,range.to).length,count);
}
assert.equal(muscleTarget('quarter'),12);
assert.ok(!exerciseMuscles(exerciseById('curl')).triceps);
assert.ok(!exerciseMuscles(exerciseById('pushdown')).biceps);
for(const muscle of MUSCLES){
  const html=anatomy360Html({[muscle]:100});
  for(const [,zone,value] of html.matchAll(/data-zone="([^"]+)" data-pct="([^"]+)"/g))assert.equal(Number(value),zone===muscle?100:0,muscle+' changed '+zone);
}
for(let angle=0;angle<360;angle+=45){
  const layers=muscleLayers(angle);
  assert.equal(new Set(layers.map(l=>l.muscle)).size,layers.length);
  for(const layer of layers){
    assert.ok(MUSCLES.includes(layer.muscle));
    assert.equal(zoneValue(layer.muscle,angle,{[layer.muscle]:37}),37);
    if(layer.contour){assert.ok(muscleClipPath(layer).includes('M'));const partner=layers.find(l=>l.mask===layer.mask&&l.muscle!==layer.muscle);assert.ok(partner&&partner.inverse!==layer.inverse);assert.equal(partner.contour,layer.contour);}
    assert.ok(muscleMaskStyle(angle,layer).includes('mask-composite:'));
  }
  if(angle===90||angle===270){for(const id of ['biceps','triceps','quads','hamstrings'])assert.ok(layers.some(l=>l.muscle===id));}
}
console.log('PASS: shared 7/30/90/all ranges, step totals, record filters, period goals/details, chart bins; independent colors for all 11 muscles and 8 views; paired clips and mask subtraction');
process.exit(0);
