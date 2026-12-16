import assert from 'node:assert/strict';
import worker from '../docs/steps-worker.js';
import { state, defaultState } from '../js/store.js';
import { setSyncConfig, autoSyncSteps, stepsSyncStatus } from '../js/stepsync.js';
import { isoDate } from '../js/utils.js';
globalThis.localStorage = { getItem:()=>null, setItem(){}, removeItem(){} };
Object.assign(state,defaultState());
const rows=new Map();
const STEPS={
 async get(k){return rows.get(k)??null;},
 async put(k,v){rows.set(k,v);},
 async list({prefix}){return {keys:[...rows.keys()].filter(k=>k.startsWith(prefix)).map(name=>({name})),list_complete:true};}
};
let calls=0;
globalThis.fetch=async url=>{
  calls++;
  assert.equal(new URL(url).hostname,'synthetic.invalid');
  return worker.fetch(new Request(url),{STEPS});
};
const today=isoDate();
const upload=async steps=>{
  const req=new Request('https://synthetic.invalid/steps?token=sampleAtlet&import=history',
    {method:'POST',body:JSON.stringify({steps})});
  const result=await worker.fetch(req,{STEPS});
  assert.equal((await result.json()).days,Object.keys(steps).length);
};
const c=setSyncConfig({source:'garmin',url:'https://synthetic.invalid/steps',enabled:true});
c.token='sampleAtlet';
assert.match(stepsSyncStatus(),/модуля/);
await upload({[today]:12400,'2024-01-01':0});
await autoSyncSteps({force:true});
assert.equal(state.steps[today],12400);
assert.equal(state.steps['2024-01-01'],0);
c.lastAttempt=Date.now()-60000*5;
await autoSyncSteps();
assert.equal(calls,1);
await upload({[today]:12400});
await autoSyncSteps({force:true});
assert.equal(state.steps[today],12400);
await upload({[today]:12500});
c.lastAttempt=Date.now()-60000*16;
await autoSyncSteps();
assert.equal(state.steps[today],12500);
assert.equal(calls,3);
console.log('PASS: Android packet → isolated Worker → PWA, polling, zero, duplicates');
