import assert from 'node:assert/strict';
const memory = new Map();
globalThis.localStorage = { getItem: k => memory.get(k) ?? null, setItem: (k,v) => memory.set(k,String(v)), removeItem: k => memory.delete(k) };
globalThis.document = { hidden: false, addEventListener() {}, querySelectorAll: () => [], querySelector: () => null, getElementById: () => null };
const launches = [];
globalThis.window = { location: { assign: url => launches.push(url) } };
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'iPhone' } });
const { state, defaultState, save, load } = await import('../js/store.js');
const analytics = await import('../js/analytics.js');
const session = await import('../js/session.js');
const { restTimer, applySettings } = await import('../js/timer.js');
assert.equal(restTimer.remaining,0,'no phantom paused timer before the first rest');
const { preferredRestEngine } = await import('../js/system-timer.js');
assert.equal(preferredRestEngine({restEngine:'web'}),'iphone','legacy default is not an explicit web-mode choice on iPhone');
assert.equal(preferredRestEngine({restEngine:'web',restEngineExplicit:true}),'web','an explicit choice remains available');
const { default: renderSession, openRestSheet } = await import('../js/views/session.js');
const sets = (weight, reps, count = 4) => Array.from({length:count}, () => ({weight,reps,done:true}));
const workout = (id,date,startedAt,values,exerciseId='bench-db',extra={}) => ({id,date,startedAt,finishedAt:startedAt+1000,items:[{exerciseId,targetSets:4,targetReps:'8-12',sets:values,...extra}]});
const reset = () => { restTimer.external=false; restTimer.skip(); Object.assign(state,defaultState()); };
const plan = () => analytics.suggestionFor('bench-db','8-12',4);
reset();
const old = workout('old','2026-12-08',800,sets(65,8));
const newest = workout('new','2026-12-09',900,sets(15,10));
const sameDayEarly = workout('early','2026-12-09',850,sets(12.5,12));
const unfinished = {...workout('draft','2026-12-10',999,sets(99,12)),finishedAt:null};
const empty = workout('empty','2026-12-10',998,sets(99,12).map(st=>({...st,done:false})));
state.workouts=[old,newest,sameDayEarly,unfinished,empty];
assert.equal(analytics.lastPerformance('bench-db').workoutId,'new');
assert.deepEqual(plan().sets.map(st=>[st.weight,st.reps]),Array(4).fill([15,10]));
assert.deepEqual(plan().sets.map(st=>[st.goal.weight,st.goal.reps]),[[15,10],[15,10],[15,10],[17.5,8]]);
const day={name:'Test',items:[{exerciseId:'bench-db',sets:4,reps:'8-12'}]};
session.startFromProgramDay({id:'p',days:[day]},day);
let item=state.session.workout.items[0];
assert.equal(item.plan.sourceWorkoutId,'new');
assert.ok(item.sets.every(st=>!st.done));
assert.equal(item.sets[3].weight,15); assert.equal(item.sets[3].goal.weight,17.5);
delete item.plan;
assert.ok(renderSession().html.includes('Подтянуть последние результаты'),'legacy active workouts offer an explicit repair');
item.sets[0].done=true; item.sets[0].weight=16;
assert.equal(session.fillFromLast(item.id),true);assert.equal(item.sets[0].weight,16);assert.equal(item.sets[0].done,true);
item.sets[0].done=false;
const html=renderSession().html;
assert.ok(html.includes('>Цель</div>')); assert.ok(html.includes('17.5×8'));
assert.ok(html.includes('Прошлый раз')); assert.ok(!html.includes('placeholder="65"'));
session.updateSet(item.id,item.sets[0].id,{weight:16,reps:9}); renderSession();
assert.equal(item.sets[0].weight,16,'render never overwrites an edit');
save({immediate:true});
const loaded=load(); assert.equal(loaded.session.workout.items[0].sets[3].goal.weight,17.5);
// load rebinds the store; finish the remaining tests against the current binding.
const store=await import('../js/store.js');
const current=store.state;
current.workouts=[newest]; session.repeatWorkout(old);
assert.equal(current.session.workout.items[0].sets[0].weight,15,'repeat of an older workout uses latest exercise performance');
session.startEmpty(); const added=session.addExercise('bench-db',{sets:4});
assert.equal(added.sets[0].weight,15);
current.workouts=[workout('bar','2026-12-09',1000,sets(65,10),'bench-press')];
session.replaceExercise(added.id,'bench-press');
assert.equal(added.sets[0].weight,65,'replacement uses the replacement exercise history');
assert.equal(added.sets[3].goal.weight,67.5);
// A single best set cannot trigger an increase when the other sets missed their goal.
current.workouts=[workout('miss','2026-12-09',1000,[...sets(15,10,3),{weight:15,reps:6,done:true}])];
assert.equal(plan().increase,0); assert.equal(plan().sets[3].goal.reps,8);
current.workouts=[workout('partial','2026-12-09',1000,sets(15,10,3), 'bench-db',{plannedSets:4})];
assert.equal(plan().increase,0);
// A failed weight increase is retained with its original, lower repetition target.
current.workouts=[workout('unmet','2026-12-09',1000,sets(15,10).map((st,i)=>({...st,goal:{weight:i===3?17.5:15,reps:i===3?8:10,progressReps:10}})))];
assert.equal(plan().increase,0); assert.deepEqual([plan().sets[3].goal.weight,plan().sets[3].goal.reps],[17.5,8]);
// After 17.5x8: add repetitions first, not another 2.5 kg immediately.
current.workouts=[workout('met','2026-12-09',1000,sets(15,10).map((st,i)=>({...st,weight:i===3?17.5:15,reps:i===3?8:10,goal:{weight:i===3?17.5:15,reps:i===3?8:10,progressReps:10}})))];
assert.equal(plan().increase,0); assert.deepEqual([plan().sets[3].goal.weight,plan().sets[3].goal.reps],[17.5,9]);
for(const weight of [10,12.5,15,17.5,20]){
 current.workouts=[workout('grid','2026-12-09',1000,sets(weight,10))];
 assert.equal(plan().sets[3].goal.weight,weight+2.5);
}
// Preserve the planned count before completed sets are filtered on finishing.
current.workouts=[]; session.startSession({items:[{exerciseId:'bench-db',sets:4,reps:'10'}]});
item=current.session.workout.items[0]; for(const st of item.sets.slice(0,3)){st.weight=15;st.reps=10;st.done=true;}
const finished=session.finishSession(); assert.equal(finished.items[0].plannedSets,4); assert.equal(plan().increase,0);
// Timed and sport fields copy their own units/distance, with no strength progression.
current.workouts=[workout('run','2026-12-09',1000,[{duration:35,distance:6,done:true}], 'sport-running',{targetSets:1})];
session.startSession({items:[{exerciseId:'sport-running',sets:1,reps:'20'}]});
item=current.session.workout.items[0];assert.equal(item.sets[0].duration,35);assert.equal(item.sets[0].distance,6);
// The actual complete-set path respects the saved native mode and does not report a web rest on setup failure.
current.workouts=[];session.startSession({items:[{exerciseId:'bench-press',sets:2,reps:'10'}]});
item=current.session.workout.items[0];
applySettings({restEngine:'iphone',restShortcutReady:false,autoTimer:true});
assert.equal(session.completeSet(item.id,item.sets[0].id).restStarted,false);assert.equal(launches.length,0);
applySettings({restEngine:'iphone',restShortcutReady:true,restShortcutName:'Отдых Атлет',autoTimer:true,restSec:120});
assert.equal(session.completeSet(item.id,item.sets[0].id).restStarted,true);
assert.equal(restTimer.external,true);assert.equal(new URL(launches[0]).searchParams.get('text'),'120');
assert.equal(openRestSheet(),null,'system handoff never opens a confirmation sheet');
assert.equal(session.completeSet(item.id,item.sets[1].id).restStarted,true);
assert.equal(launches.length,2,'next completed set starts a system timer immediately');
assert.equal(openRestSheet(),null);
restTimer.external=false;restTimer.skip();
console.log('PASS: latest/date ties, per-set actual prefill, separate goals, available weights, full-plan progression, failed goals, reps before another increase, repeat/add/replace, persistence, unfinished sets, timed fields and native timer from completeSet');
process.exit(0);
