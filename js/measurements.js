import {state,save} from './store.js';
import {isoDate,uid,num} from './utils.js';

const datedFields={height:'profileHeightDate',weight:'profileWeightDate'};

function latest(rows,key) {
  const today=isoDate();
  let last;
  for(const row of rows) {
    if(num(row?.[key])>0 && row.date<=today && (!last || row.date>=last.date)) last=row;
  }
  return last;
}

// Keep the date of an explicit profile edit separate from a diary reading.
// Editing an old circumference or note cannot override a more recent weight.
// Preserve manual values when a mirrored measurement is cleared or deleted.
export function profileWithReadings(settings,before,after) {
  const next={...settings};
  const manual={...settings.profileFallback};
  for(const [key,field] of Object.entries(datedFields)) {
    const a=latest(before,key),b=latest(after,key);
    if(a?.date===b?.date && num(a?.[key])===num(b?.[key])) continue;
    const value=num(settings[key]);
    const date=settings[field]||'';
    if(value && (date || !a || value!==num(a[key]))) manual[key]={value,date};
    const fallback=manual[key];
    if(b && b.date>=(fallback?.date||'')) {
      next[key]=num(b[key]);
      delete next[field];
    } else {
      next[key]=num(fallback?.value);
      if(fallback?.date) next[field]=fallback.date;
      else delete next[field];
      delete manual[key];
    }
  }
  if(Object.keys(manual).length) next.profileFallback=manual;
  else delete next.profileFallback;
  return next;
}

export function saveProfileFields(patch) {
  const prev=state.settings;
  const next={...prev,...patch},manual={...prev.profileFallback};
  for(const [key,field] of Object.entries(datedFields)) {
    if(num(prev[key])===num(next[key])) continue;
    delete manual[key];
    if(num(next[key])>0) next[field]=isoDate();
    else delete next[field];
  }
  if(Object.keys(manual).length) next.profileFallback=manual;
  else delete next.profileFallback;
  state.settings=next;
  if(save({immediate:true})) return true;
  state.settings=prev;
  return false;
}

export function saveMeasureRows(rows, nextLabs=state.labs) {
  const {measurements,settings,labs}=state;
  state.labs=nextLabs;
  state.settings=profileWithReadings(settings,measurements,rows);
  state.measurements=rows;
  if(save({immediate:true})) return true;
  Object.assign(state,{measurements,settings,labs});
  return false;
}

// A partially filled form extends the entry for that day without copying
// measurements from earlier days into it.
export function addReadings(date,values,note='') {
  return addReadingDays([{date,values,note}]);
}

export function addReadingDays(days, nextLabs=state.labs) {
  if (!days.length) return saveMeasureRows(state.measurements, nextLabs);
  const rows=state.measurements.slice();
  const indices=new Map(rows.map((row,i)=>[row.date,i]));
  for(const {date,values,note=''} of days) {
    const i=indices.get(date);
    if(i!=null) rows[i]={...rows[i],...values,note:note||rows[i].note||'',updatedAt:Date.now()};
    else {
      indices.set(date,rows.length);
      rows.push({id:uid('m'),date,...values,note,createdAt:Date.now()});
    }
  }
  return saveMeasureRows(rows.sort((a,b)=>a.date.localeCompare(b.date)), nextLabs);
}
