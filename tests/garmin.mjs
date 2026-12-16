import assert from 'node:assert/strict';
import { parseGarminDays } from '../js/steps.js';
const day = {calendarDate:'2024-02-29',totalSteps:12000};
assert.deepEqual([...parseGarminDays([day,day,{calendarDate:'2024-03-01',totalSteps:0}])], [['2024-02-29',12000],['2024-03-01',0]]);
for(const value of [null, [], [{}], [day,{...day,totalSteps:1}], [{...day,calendarDate:'2025-02-29'}], ...[-1,1.5,'100',null].map(totalSteps=>[{...day,totalSteps}])]) assert.throws(()=>parseGarminDays(value));
