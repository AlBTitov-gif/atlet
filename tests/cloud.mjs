import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes } from 'node:crypto';
import { defaultState } from '../js/store.js';
import { mergeDiary, diaryRecords, recordsToDiary } from '../js/cloud-records.js';
import { fingerprints,openCloud } from '../js/cloud-transfer.js';
import worker,{Diary} from '../cloud/worker.js';

const key = randomBytes(32).toString('hex');
const code = 'atlet-diary.example.workers.dev#'+key;
const db = new DatabaseSync(':memory:');
const backend = new Diary({storage:{
  sql:{exec(sql,...params) {
    const rows = db.prepare(sql).all(...params);
    return {toArray:()=>rows};
  }},
  transactionSync(fn){db.exec('BEGIN');try { const out = fn(); db.exec('COMMIT'); return out; } catch(err){db.exec('ROLLBACK');throw err;}}
}});
const env = {ACCESS:createHash('sha256').update('atlet-access-v1:'+key).digest('hex'),
  DIARY:{idFromName:s=>s,get:()=>backend}};
globalThis.fetch = (url,options) => worker.fetch(new Request(url,options),env);
const cloud = await openCloud(code);
await assert.rejects((await openCloud(code.slice(0,-64)+'f'.repeat(64))).head(),/отклонён/);
assert.equal((await cloud.head()).revision,0);
const sample = defaultState();
sample.settings.name = 'Синтетический профиль';
sample.settings.stepsSync = {token:'secret'};
sample.session = {workout:{items:[]}};
sample.steps = {'2026-01-02':12000,'2026-01-03':0};
sample.measurements = [{id:'m1',date:'2026-01-02',weight:80,water:55,bodyfat:22,bone:3.1,visceral:6,scaleAge:38}];
sample.labs = [{date:'2026-01-02',key:'glucose',value:5.2,unit:'ммоль/л',low:null,high:null}];
sample.photos = [{id:'ph1',date:'2026-01-02',data:'data:image/png;base64,'+'a'.repeat(900000)}];
sample.portrait = {id:'face_1',data:'data:image/jpeg;base64,AAAA'};
sample.freePortrait = {id:'face_2',data:'data:image/jpeg;base64,BBBB'};
sample.workouts = [{id:'w1',date:'2026-01-02',items:[{exerciseId:'squat',sets:[{weight:50,reps:15,done:true}]}]}];
const rows = diaryRecords(sample);
assert(!JSON.stringify(rows).includes('secret'));
assert(!Object.hasOwn(rows,'session'));
const glucoseKey = 'labs/2026-01-02/glucose';
assert.deepEqual(rows[glucoseKey],sample.labs[0]);
const initial = await cloud.write(0,rows,{});
assert.equal(initial.revision,1);
assert.equal(initial.media['photos/ph1'].length,2);
assert(!db.prepare('SELECT bytes FROM blocks').all().some(row=>Buffer.from(row.bytes).includes('Синтетический')));
assert(!db.prepare('SELECT bytes FROM blocks').all().some(row=>Buffer.from(row.bytes).includes('glucose')));
const snapshot = await cloud.read(await cloud.head());
for (const [k,v] of Object.entries(snapshot.media)) snapshot.rows[k] = await cloud.download(v);
assert.deepEqual(snapshot.rows,{...rows});
const restored = recordsToDiary(defaultState(),snapshot.rows);
assert.equal(restored.session,null);
assert.deepEqual(restored.photos,sample.photos);
assert.deepEqual(restored.workouts,sample.workouts);
assert.deepEqual(restored.steps,sample.steps);
assert.deepEqual(restored.measurements,sample.measurements);
assert.deepEqual(restored.labs,sample.labs);
assert.deepEqual(recordsToDiary(sample,snapshot.rows).labs,sample.labs);
assert.equal(restored.settings.restEngine,'web');
const hashes = await fingerprints(rows);
// Дата первой установки не зависит от того, какое устройство синхронизируется первым.
const early = diaryRecords({ ...sample, firstInstallDate:'2020-06-11' });
const later = diaryRecords({ ...sample, firstInstallDate:'2020-06-17' });
const oldClient = { ...early };
delete oldClient['install/2020-06-11'];
for (const [left, right] of [[early,later],[later,early],[early,oldClient],[oldClient,early]]) {
  for (const previous of [null, await fingerprints(oldClient), await fingerprints(later)]) {
    const { merged, conflicts } = mergeDiary(previous, await fingerprints(left), await fingerprints(right), {});
    assert.deepEqual(conflicts, []);
    assert.deepEqual(merged, await fingerprints(early));
    const next = Object.fromEntries(Object.keys(merged).map(k => [k, left[k] ?? right[k]]));
    assert.equal(recordsToDiary(sample, next).firstInstallDate, '2020-06-11');
  }
}
// A paired 2.14 client has sync metadata but no lab keys. The first
// exchange preserves unsynced results on both devices and deduplicates.
const old = Object.assign(Object.create(null),hashes);
delete old[glucoseKey];
const result = sample.labs[0];
const note = {date:result.date,key:'pap',value:'NILM',unit:'текст',low:null,high:null};
const noteKey = 'labs/2026-01-02/pap';
const pcRows = diaryRecords({...sample,labs:[note]});
const pc = await fingerprints(pcRows);
const together = mergeDiary(old,hashes,pc,{});
assert.deepEqual(together.conflicts,[]);
assert.equal(together.merged[glucoseKey],hashes[glucoseKey]);
assert.equal(together.merged[noteKey],pc[noteKey]);
assert.deepEqual(mergeDiary(old,hashes,hashes,{}).merged,hashes);
assert.deepEqual(recordsToDiary(sample,{...rows,...pcRows}).labs,[result,note]);
assert.deepEqual(recordsToDiary(sample,pcRows).labs,[note]);
assert.deepEqual(recordsToDiary(sample,{}).labs,[]);
assert.throws(()=>recordsToDiary(sample,{[noteKey]:result}),/не совпадает/);
assert.throws(()=>recordsToDiary(sample,{[glucoseKey]:{...result,low:6,high:4}}),/граница/);
assert.throws(()=>diaryRecords({...sample,labs:[result,result]}),/Повтор/);
assert.deepEqual(diaryRecords({...sample,labs:undefined}),diaryRecords({...sample,labs:[]}));
const nextDay = {...result,date:'2026-01-03'};
const editedRows = diaryRecords({...sample,labs:[nextDay,{...result,value:5.9,low:3.4,high:5.6}]});
const edited = await fingerprints(editedRows);
const changed = mergeDiary(hashes,hashes,edited,{});
assert.deepEqual(changed.merged,edited);
assert.deepEqual(mergeDiary(hashes,hashes,old,{}).merged,old);
assert.deepEqual(mergeDiary(hashes,old,edited,{}).conflicts,[glucoseKey]);
assert.deepEqual(mergeDiary(old,hashes,edited,{}).conflicts,[glucoseKey]);
assert.deepEqual(mergeDiary(null,hashes,edited,{}).conflicts,[glucoseKey]);
const localEdit = {...edited,[noteKey]:'changed note'};
const cloudEdit = {...hashes,[noteKey]:'other note'};
const mixed = mergeDiary(old,localEdit,cloudEdit,{},new Map([[glucoseKey,'cloud'],[noteKey,'local']]));
assert.deepEqual(mixed.conflicts,[]);
assert.equal(mixed.merged[glucoseKey],hashes[glucoseKey]);
assert.equal(mixed.merged[noteKey],'changed note');
assert.equal(mixed.merged['labs/2026-01-03/glucose'],edited['labs/2026-01-03/glucose']);
assert.equal(mergeDiary(hashes,old,edited,{},new Map([[glucoseKey,'local']])).merged[glucoseKey],undefined);
assert.deepEqual(mergeDiary(null,hashes,{},hashes).merged,hashes);
const left = {...hashes,'steps/2026-01-02':'updated'};
delete left['photos/ph1'];
const right = {...hashes,'workouts/w1':'actual'};
const combined = mergeDiary(hashes,left,right,{});
assert.equal(combined.merged['workouts/w1'],'actual');
assert.equal(combined.merged['steps/2026-01-02'],'updated');
assert(!combined.merged['photos/ph1']);
left['workouts/w1']='another';
assert.deepEqual(mergeDiary(hashes,left,right,{}).conflicts,['workouts/w1']);
assert.equal(mergeDiary(hashes,left,right,{},'local').merged['workouts/w1'],'another');
await assert.rejects(cloud.write(0,rows,initial.media),/изменился/);
assert.equal((await cloud.head()).revision,1);
const saved = await cloud.write(1,rows,initial.media);
assert.deepEqual(saved.media,initial.media);
db.prepare('UPDATE blocks SET bytes=zeroblob(50) WHERE id=?').run(initial.media.portrait[0]);
await assert.rejects(cloud.download(initial.media.portrait));
db.close();
console.log('PASS: encrypted cloud, isolated credentials, lab history migration, edits, deletion, mixed conflicts, validation, stale writes, workouts, photos and corrupt blocks');
