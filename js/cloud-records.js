import { checkedLabs, checkLab } from './health.js';
import { earliestInstallDate, validInstallDate } from './utils.js';

// Only diary fields cross devices. Timer, active session and connection
// credentials are properties of the current device.
const recordLists = ['workouts','measurements','photos','programs','customExercises'];
const sharedFields = [
  'name','height','weight','gender','birthYear','unit','weeklyGoal','stepsGoal',
  'enduranceGoal','muscleWeeklyGoal','muscleMonthlyGoal','character','altCharacter',
  'profileHeightDate','profileWeightDate','profileFallback','e1rmFormula','classicMap','earlierInstallDate',
];

// Same identity as manual entry and CSV. Units and ranges belong to the
// result, so editing either on two devices must not produce duplicate tests.
function labRecordKey(row) {
  return 'labs/' + row.date + '/' + row.key;
}

export function diaryRecords(data) {
  const out = Object.create(null);
  if (validInstallDate(data.firstInstallDate)) out['install/' + data.firstInstallDate] = true;
  for (const list of recordLists) for (const item of data[list]) {
    const key = list + '/' + item.id;
    if (out[key]) throw new Error('В дневнике повторяется идентификатор записи. Сделайте резервную копию.');
    out[key] = {...item};
    if (list === 'programs' && item.preset) delete out[key].createdAt;
  }
  for (const field of sharedFields) if (data.settings[field] !== undefined) out['settings/' + field] = data.settings[field];
  for (const row of checkedLabs(data.labs ?? [])) out[labRecordKey(row)] = row;
  for (const [date, count] of Object.entries(data.steps || {})) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isInteger(count) || count < 0) throw new Error('Проверьте шаги в дневнике');
    out['steps/' + date] = count;
  }
  for (const field of ['portrait','freePortrait']) if (data[field]) out[field] = data[field];
  if (data.activeProgramId) out.active = [data.activeProgramId, data.programStart];
  return out;
}

export function recordsToDiary(local, rows) {
  const data = {...local, settings:{...local.settings}, steps:{}, labs:[], activeProgramId:null, programStart:null, portrait:null, freePortrait:null};
  for (const field of sharedFields) delete data.settings[field];
  for (const list of recordLists) data[list] = [];
  for (const [key,value] of Object.entries(rows)) {
    const [list,id] = key.split('/');
    if (recordLists.includes(list) && value.id === id) data[list].push(value);
    else if (list === 'labs') {
      const lab = checkLab(value);
      if (key !== labRecordKey(lab)) throw new Error('Дата или показатель анализа не совпадает с записью в облаке.');
      data.labs.push(lab);
    }
    else if (list === 'steps' && /^\d{4}-\d{2}-\d{2}$/.test(id) && Number.isInteger(value) && value >= 0) data.steps[id] = value;
    else if (list === 'settings' && sharedFields.includes(id)) data.settings[id] = value;
    else if (key === 'portrait' || key === 'freePortrait') data[key] = value;
    else if (list === 'install' && key === 'install/' + id && value === true && validInstallDate(id)) {
      data.firstInstallDate = earliestInstallDate(data.firstInstallDate, id);
    }
    else if (key === 'active') [data.activeProgramId,data.programStart] = value;
    else throw new Error('Неизвестный формат дневника. Обновите Атлет.');
  }
  data.measurements.sort((a,b) => a.date.localeCompare(b.date));
  data.labs.sort((a,b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
  return data;
}

// Three-way merge by record. Absence after a previous sync is a deletion.
// On first pairing only, two different non-default versions require a choice.
export function mergeDiary(base, local, remote, defaults, choice) {
  const merged = Object.create(null), conflicts = [];
  // Дата входит в ключ, поэтому можно выбрать раннюю даже при обмене только отпечатками.
  let firstInstall;
  for (const key of new Set([...Object.keys(local), ...Object.keys(remote), ...Object.keys(base || {})])) {
    const a = local[key], b = remote[key], previous = base?.[key];
    if (key.startsWith('install/') && validInstallDate(key.slice(8))) {
      if ((a || b) && (!firstInstall || key < firstInstall)) firstInstall = key;
      continue;
    }
    let take;
    if (a === b) take = a;
    else if (base && a === previous) take = b;
    else if (base && b === previous) take = a;
    else if (!base && !a) take = b;
    else if (!base && !b) take = a;
    else if (!base && a === defaults[key]) take = b;
    else if (!base && b === defaults[key]) take = a;
    else {
      const source = choice instanceof Map ? choice.get(key) : choice;
      if (source === 'local') take = a;
      else if (source === 'cloud') take = b;
      else conflicts.push(key);
    }
    if (take) merged[key] = take;
  }
  if (firstInstall) merged[firstInstall] = local[firstInstall] || remote[firstInstall];
  return {merged, conflicts};
}
