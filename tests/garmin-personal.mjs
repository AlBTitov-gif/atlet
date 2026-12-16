import assert from 'node:assert/strict';
import { personalDays } from '../js/stepsync.js';
const today = '2026-01-03';
const row = (calendarDate,totalSteps=0) => ({calendarDate,totalSteps});
assert.deepEqual([...personalDays([row('2025-12-28',12345),row(today)],today)], [['2025-12-28',12345],[today,0]]);
assert.equal(personalDays([], today).size,0);
for (const rows of [[row('2025-12-27')],[row('2026-01-04')],[row(today),row(today,2)],null])
  assert.throws(()=>personalDays(rows,today));
