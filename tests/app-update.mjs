import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const workerSource=fs.readFileSync(new URL('../sw.js',import.meta.url),'utf8');
const currentVersion=workerSource.match(/const VERSION = '([^']+)'/)[1];
function worker({fail=false,cached={status:200,kind:'current'}}={}) {
  const handlers=new Map(),calls={skip:0,claim:0,requests:[],deleted:[],fetch:0,put:[]};
  const cache={
    addAll: async reqs=>{calls.requests=reqs;if(fail)throw new Error('partial download');},
    match:async key=>cached,
    put:async (...args)=>calls.put.push(args),
  };
  const context={Request,URL,console,location:{origin:'https://example.test'},
    self:{registration:{scope:'https://example.test/atlet/'},addEventListener:(name,fn)=>handlers.set(name,fn),skipWaiting:async()=>calls.skip++,clients:{claim:async()=>calls.claim++}},
    caches:{open:async()=>cache,keys:async()=>['atlet-v2.9.0',currentVersion,'another-app'],delete:async key=>calls.deleted.push(key),match:()=>{throw new Error('Do not search caches of other versions');}},
    fetch:async()=>{calls.fetch++;return {ok:true,status:200,clone(){return this;}};},
  };
  vm.runInNewContext(workerSource,context);
  const run=async(type,request)=>{
    let response,waiting=[];handlers.get(type)({request,waitUntil:p=>waiting.push(p),respondWith:p=>{response=p;}});
    if(response)await response;await Promise.all(waiting);return response;
  };
  return {calls,run};
}
const fresh=worker();await fresh.run('install');
assert.ok(fresh.calls.requests.length>40);assert.ok(fresh.calls.requests.every(r=>r.cache==='reload'));
assert.ok(fresh.calls.requests.every(r=>r.url.startsWith('https://example.test/atlet/')));assert.equal(fresh.calls.skip,1);
await fresh.run('activate');assert.deepEqual(fresh.calls.deleted,['atlet-v2.9.0']);assert.equal(fresh.calls.claim,1);
const failed=worker({fail:true});await assert.rejects(failed.run('install'));assert.equal(failed.calls.skip,0,'failed download cannot activate a partial release');
await fresh.run('fetch',{method:'GET',mode:'cors',url:'https://example.test/atlet/js/views/session.js'});
assert.equal(fresh.calls.fetch,0,'cached modules are immutable within the installed release');
const missing=worker({cached:null});await missing.run('fetch',{method:'GET',mode:'cors',url:'https://example.test/atlet/assets/body.png'});assert.equal(missing.calls.fetch,1);
await missing.run('fetch',{method:'GET',mode:'navigate',url:'https://example.test/atlet/atlet.html'});
assert.ok(!missing.calls.put.some(([path])=>path==='./index.html'),'standalone cannot overwrite the offline app shell');

const source=fs.readFileSync(new URL('../js/app-update.js',import.meta.url),'utf8');
async function updater(controlled=true,allow=true){
 const handlers=new Map(),calls={reload:0,update:0,options:null,events:[]};
 const registration={update:async()=>{calls.update++;}};
 const context={URL,Event,Date,document:{baseURI:'https://example.test/atlet/',hidden:false,addEventListener(){}},
  navigator:{serviceWorker:{controller:controlled?{}:null,addEventListener:(name,fn)=>handlers.set(name,fn),register:async(url,options)=>{calls.options=options;return registration;}}},
  location:{protocol:'https:',reload:()=>calls.reload++},window:{addEventListener(){},dispatchEvent:event=>{calls.events.push(event.type);return allow;}},
 };
 vm.runInNewContext(source,context);await Promise.resolve();await Promise.resolve();return {handlers,calls};
}
const upgrade=await updater();assert.equal(upgrade.calls.options.updateViaCache,'none');
upgrade.handlers.get('controllerchange')();upgrade.handlers.get('controllerchange')();
assert.equal(upgrade.calls.reload,1);assert.deepEqual(upgrade.calls.events,['atlet-before-update']);
const first=await updater(false);first.handlers.get('controllerchange')();assert.equal(first.calls.reload,0,'first install does not loop/reload');
const blocked=await updater(true,false);blocked.handlers.get('controllerchange')();assert.equal(blocked.calls.reload,0,'failed state save prevents reload');
console.log('PASS: forced fresh release files, failed-install rollback, version-specific cache, scoped cleanup, offline shell integrity, controller reload once and save veto');
