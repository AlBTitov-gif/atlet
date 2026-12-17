import assert from 'node:assert/strict';
import {
  applyFigurePreset,bodyComposition,characterAtlas,characterOptions,characterSettings,
  figureFields,figureMeasurements,reshapeWeight,resolvedCharacter,
} from '../js/character.js';

const {offsets,rows}=characterAtlas();
const cells=new Set();
for(const [key,start] of Object.entries(offsets)) {
  for(const i of Object.keys(characterOptions[key]).keys()) {
    assert.ok(start+i<rows*5 && !cells.has(start+i));
    cells.add(start+i);
  }
}

for(const model of ['m','f']) {
  const c=characterSettings({model,autoBuild:true});
  const body=values=>figureMeasurements(c,{values});
  const height=model==='m'?178:166;
  // Identical mass at different statures and the reverse. The illustrated
  // silhouette should evolve smoothly and cannot assume a trained physique.
  const girths=['neck','shoulders','chest','waist','belly','hips','biceps','forearm','wrist','thigh','calf','ankle'];
  for(const stature of [150,height,195]) {
    let prev;
    for(let weight=37;weight<=173;weight+=.5) {
      const values={height:stature,weight};
      const now=body(values);
      assert.notEqual(resolvedCharacter(c,{values}).build,'fit');
      assert.equal(now.height,stature);
      assert.equal(now.weight,weight);
      for(const key of girths) {
        const [,lo,hi]=figureFields[key];
        assert.ok(now[key]>=lo && now[key]<=hi);
        if(prev) assert.ok(now[key]>=prev[key] && now[key]-prev[key]<1,model+' '+key+' '+weight);
      }
      prev=now;
    }
  }
  const short=body({height:154,weight:82}), tall=body({height:194,weight:82});
  for(const key of ['chest','waist','belly','biceps','thigh']) {
    assert.ok(short[key]/154>tall[key]/194);
  }
  assert.ok(short.waist>tall.waist);
  const athletic=figureMeasurements({model,build:'fit'});
  const relaxed=figureMeasurements({model,build:'central'});
  const shared={height,weight:relaxed.weight};
  const trained=body({...shared,waist:athletic.waist,chest:athletic.chest,biceps:athletic.biceps,shoulders:athletic.shoulders});
  const soft=body({...shared,waist:relaxed.waist,chest:relaxed.chest,biceps:relaxed.biceps,shoulders:relaxed.shoulders});
  assert.ok(trained.belly<soft.belly && trained.biceps>soft.biceps);
  assert.ok(bodyComposition(c,trained).muscularity>bodyComposition(c,soft).muscularity);
  assert.ok(bodyComposition(c,trained).bellyCurve<bodyComposition(c,soft).bellyCurve);
  const read={height,weight:78,waist:75,belly:88,ankle:24,wrist:18,inseam:79,armLength:55};
  const mapped=body(read);
  for(const [key,n] of Object.entries(read)) assert.equal(mapped[key],n);
  assert.deepEqual(reshapeWeight(c,93),c);
  const free=characterSettings({model,source:'free',dimensions:mapped,followWeight:true});
  assert.deepEqual(figureMeasurements(free,{values:short}),mapped);
  const start=JSON.stringify(free);
  const adjusted=reshapeWeight(free,105);
  assert.equal(JSON.stringify(free),start);
  const after=figureMeasurements(adjusted);
  assert.equal(after.weight,105);
  for(const key of ['height','armLength','inseam']) assert.equal(after[key],mapped[key]);
  for(const key of girths) assert.ok(after[key]>mapped[key]);
  assert.deepEqual(reshapeWeight(free,78),free);
  const thin=applyFigurePreset(adjusted,'thin');
  assert.deepEqual(thin.dimensions,{height,armLength:55,inseam:79});
  assert.deepEqual(applyFigurePreset(free,'slim').dimensions,free.dimensions);
  const edited={...adjusted,linked:adjusted.linked.filter(k=>k!=='waist')};
  assert.equal(applyFigurePreset(edited,'lower').dimensions.waist,after.waist);
  assert.equal(thin.followWeight,false);
  assert.ok(figureMeasurements(thin).weight<78);
  const hand=applyFigurePreset(c,'thin');
  assert.equal(hand.autoBuild,false);
  for(const [key,n] of Object.entries(read)) assert.equal(figureMeasurements(hand,{values:read})[key],n);
}

console.log('PASS: proportional weight curve, body composition, continuous girths and independent figure controls');
