import assert from 'node:assert/strict';
import {
  applyFigurePreset,bodyComposition,characterAtlas,characterOptions,characterSettings,
  editFigureSize,figureFields,figureHistoryDates,figureMeasurements,reshapeHeight,reshapeWeight,resolvedCharacter,
} from '../js/character.js';

const {offsets,rows}=characterAtlas();
assert.deepEqual(figureHistoryDates({
  weight:77,profileWeightDate:'2025-08-10',
  profileFallback:{height:{date:'2024-12-17',value:178}},
},[
  {date:'2025-08-11',height:177},{date:'2025-08-05',bodyfat:18},
  {date:'2025-01-16',weight:78}, {date:'2025-01-16',waist:'86,6'},
  {date:'2025-05-07',note:'rest'}, {date:'2025-03-03',biceps:530},
  {date:'2025-02-30',waist:75},null,
],'2025-08-10'),['2025-08-10','2025-08-05','2025-01-16','2024-12-17']);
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
    for(let weight=35;weight<=200;weight+=.5) {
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
  const automatic=characterSettings({model,source:'free',followWeight:true});
  const reference=figureMeasurements(automatic);
  for(const id of Object.keys(figureFields)) {
    const isolated=figureMeasurements(editFigureSize(automatic,id,reference[id]+.1));
    for(const k of ['height','weight','waist','chest','biceps','thigh']) {
      if(k!==id) assert.ok(Math.abs(isolated[k]-reference[k])<.25,'small input caused a jump in '+k+' after '+id);
    }
  }
  assert.equal(body({wrist:21}).weight,body({ankle:21}).weight);
  const lower=figureMeasurements(reshapeHeight(automatic,152));
  const higher=figureMeasurements(reshapeHeight(automatic,195));
  assert.equal(lower.weight,reference.weight);
  assert.equal(higher.weight,reference.weight);
  assert.ok(lower.waist>higher.waist);
  assert.ok(lower.armLength<higher.armLength && lower.inseam<higher.inseam);
  const pinned=editFigureSize(editFigureSize(reshapeHeight(automatic,170),'armLength',56),'biceps',30);
  assert.ok(!pinned.estimated.includes('height') && !pinned.estimated.includes('biceps'));
  assert.ok(pinned.estimated.includes('waist') && pinned.estimated.includes('weight'));
  const scaled=editFigureSize(reshapeHeight(pinned,185),'weight',96);
  assert.equal(scaled.dimensions.armLength,56);
  assert.equal(scaled.dimensions.biceps,30);
  assert.equal(scaled.dimensions.weight,96);
  assert.equal(scaled.dimensions.height,185);
  assert.ok(!scaled.estimated.includes('weight') && !scaled.estimated.includes('height'));
  assert.ok(!scaled.estimated.includes('armLength') && scaled.estimated.includes('inseam'));
  assert.ok(!scaled.linked.includes('biceps') && !scaled.linked.includes('weight'));
  assert.equal(applyFigurePreset(scaled,'thin').dimensions.biceps,30);
  assert.deepEqual(reshapeHeight(c,167),c);
  assert.deepEqual(editFigureSize(c,'waist',81),c);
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
  assert.ok(adjusted.estimated.includes('waist') && !adjusted.estimated.includes('weight'));
  assert.ok(!adjusted.estimated.includes('height') && !adjusted.estimated.includes('armLength'));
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
