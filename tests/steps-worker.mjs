import assert from 'node:assert/strict';
import fs from 'node:fs';
const originalNow=Date.now;
let now=originalNow();
Date.now=()=>++now;
const values=new Map(),metadata=new Map();let reads=0,writes=0,pages=0;
const STEPS={
  async get(k){reads++;return values.get(k)??null;},
  async put(k,v,opts){writes++;values.set(k,v);if(opts?.metadata)metadata.set(k,opts.metadata);},
  async list({prefix,cursor}){pages++;const keys=[...values.keys()].filter(k=>k.startsWith(prefix)).sort();const i=Number(cursor||0),part=keys.slice(i,i+2);return {keys:part.map(name=>({name,metadata:metadata.get(name)})),list_complete:i+2>=keys.length,cursor:i+2<keys.length?String(i+2):undefined};},
};
const source=fs.readFileSync('docs/steps-worker.js','utf8');
const {default: worker}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
async function req(q='',body,method=body===undefined?'GET':'POST'){
 const r=await worker.fetch(new Request('https://example.test/steps?token=test'+q,{method,body:body===undefined?undefined:JSON.stringify(body)}),{STEPS});return {status:r.status,data:await r.json()};
}
values.set('test:2026-12-03','5813');values.set('test:2026-12-07','182');
const history=Object.fromEntries(Array.from({length:1418},(_,i)=>[new Date(Date.UTC(2023,0,20+i)).toISOString().slice(0,10),100+i]));
assert.equal((await req('&import=history',{steps:history})).data.days,1418);
assert.equal(writes,1,'full history uses a single KV write');
reads=0;pages=0;const all=await req('&from=1970-01-01');assert.equal(all.status,200);assert.deepEqual(all.data,history);assert.equal(reads,1);assert.ok(pages>1,'all KV pages were traversed');
assert.equal((await req('&date=2026-12-07&steps=9000',null)).status,200);
assert.equal((await req()).data['2026-12-07'],9000,'new daily update wins over snapshot');
assert.equal((await req('&date=2026-12-07&steps=0',null)).status,200);assert.equal((await req()).data['2026-12-07'],0);
await req('&import=history',{steps:{'2026-12-04':5000}});assert.equal((await req()).data['2026-12-07'],0,'reimport of other days preserves a newer daily upload');
const before=writes;assert.equal((await req('&import=history',{steps:{'2026-12-03':123,'2026-02-30':1}})).status,400);assert.equal(writes,before);assert.equal((await req('&date=2026-12-07',null)).status,400);assert.equal((await req('&date=2026-12-07&steps=-1',null)).status,400);assert.equal((await req('&from=2026-02-30')).status,400);
const subset=(await req('&from=2026-12-01')).data;assert.ok(Object.keys(subset).every(d=>d>='2026-12-01'));
const week=Object.fromEntries(Array.from({length:7},(_,i)=>['2026-12-0'+(i+1),4000+i*500]));
for(const [date,steps] of Object.entries(week))assert.equal((await req('&date='+date+'&steps='+steps,null)).status,200);
for(const [date,steps] of Object.entries(week))assert.equal((await req()).data[date],steps);
for(const [date,steps] of Object.entries(week))await req('&date='+date+'&steps='+(steps+100),null);
for(const [date,steps] of Object.entries(week))assert.equal((await req()).data[date],steps+100,'repeat replaces, does not add');
console.log('PASS: 1418-day history, single KV write, pagination, old/new totals, zero, atomic validation and date filtering');
Date.now=originalNow;
