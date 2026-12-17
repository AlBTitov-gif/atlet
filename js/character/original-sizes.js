import { characterSettings,figureFields,figureMeasurements,editFigureSize } from '../character.js';

// Original names are omitted when saved. Each choice affects colour only.
// Lighting, silhouette, folds in the shorts and the original hairline remain
// those of the eight plates. No user photo or 3D asset is involved.
export const originalTones={
  skin:{light:['Светлый','#dfbca7'],source:['Исходный','#bd9780'],gold:['Золотистый','#c78f63'],
    tan:['Смуглый','#a16e50'],brown:['Коричневый','#7e5139'],deep:['Тёмный','#673f2e']},
  hair:{black:['Чёрные','#201e20'],source:['Исходные','#382d27'],chestnut:['Каштановые','#543323'],
    copper:['Рыжие','#84452b'],wheat:['Русые','#8d7355'],ash:['Седые','#818081']},
  shorts:{black:['Чёрные','#26282e'],source:['Исходные','#575659'],navy:['Тёмно-синие','#273b5d'],
    blue:['Синие','#225c98'],green:['Зелёные','#2c625b'],wine:['Бордовые','#782d40']}
};
export function originalLook(raw) {
  if(!raw || typeof raw!=='object') return undefined;
  const look={};
  for(const [part,colors] of Object.entries(originalTones)) {
    const name=Object.hasOwn(raw,part)?raw[part]:undefined;
    if(typeof name==='string' && name!=='source' && Object.hasOwn(colors,name)) look[part]=name;
  }
  return Object.keys(look).length?look:undefined;
}

function withOriginalOptions(settings,raw) {
  const look=originalLook(raw?.look);
  if(raw?.keepSize===true) settings.keepSize=true;
  if(look) settings.look=look;
  return settings;
}

const originalKeys=Object.keys(figureFields);

// The free figure can stay in memory while new diary entries drive the map.
// Keep only the male measurements and the controls this editor actually uses.
function manualOriginal(raw) {
  const c=characterSettings({...raw,model:'m',source:'free'});
  const {build,dimensions,linked}=c;
  const free={model:'m',source:'free',build,dimensions,linked};
  if(c.definition!=null) free.definition=c.definition;
  if(raw?.fitted===true) free.fitted=true;
  const origin=characterSettings({dimensions:raw?.origin}).dimensions;
  if(originalKeys.every(k=>origin[k])) free.origin=origin;
  else if(linked.length && originalKeys.every(k=>dimensions[k])) {
    // A free snapshot saved before the reference was stored separately.
    free.origin={...dimensions};
  }
  return free;
}

// In "Рост и вес" the neutral curve gets only two inputs. Even if a
// restored file also contains a chest, waist or limb size, it cannot bias
// this estimate. Keep the previous manual draft separately and only once.
function freeOriginal(raw) {
  if(raw?.followWeight!==true) return manualOriginal(raw);
  const manual=manualOriginal(raw.manual);
  const base=figureMeasurements(manual);
  const c=characterSettings({source:'free',model:'m',dimensions:raw.dimensions,definition:raw.definition});
  const {height=base.height,weight=base.weight}=c.dimensions;
  const auto={model:'m',source:'free',build:'regular',followWeight:true,manual,
    dimensions:{height,weight},linked:[]};
  if(c.definition!=null) auto.definition=c.definition;
  return auto;
}

export function originalSettings(raw) {
  const profile=raw?.source==='profile';
  const c=profile?{model:'m',source:'profile',autoBuild:true}:freeOriginal(raw);
  if(profile && raw.free?.source==='free') c.free=freeOriginal(raw.free);
  return withOriginalOptions(c,raw);
}

// Fitting a template to a pair of numbers must preserve its own distribution
// of mass. Only "Рост и вес" follows the neutral weight curve. In particular,
// two different presets at the same height and weight should stay distinct.
function fittedMeasurements(build,height,weight) {
  const template={model:'m',source:'free',build};
  const sizes=figureMeasurements({...template,dimensions:{height,weight}});
  if(build==='thin') {
    // At higher weights the generic preset scale almost erases the
    // narrower upper frame. Keep part of that difference, without
    // changing the template at its own weight or any actual tape reading.
    const start=figureMeasurements({...template,dimensions:{height}});
    for(const [key,limit] of [['shoulders',1.8],['chest',6]]) {
      const gain=Math.max(0,sizes[key]-start[key]);
      sizes[key]=Math.round(10*(sizes[key]-Math.min(limit,.31*gain)))/10;
    }
  }
  return sizes;
}

export function originalPreset(build,sizes) {
  const c=manualOriginal({build});
  if(!sizes) return c;
  const {height,weight}=sizes;
  const origin=fittedMeasurements(c.build,height,weight);
  return {...c,fitted:true,origin,dimensions:{...origin},linked:[...originalKeys]};
}

export function copyOriginalMeasurements(sizes,profile,definition) {
  const linked=originalKeys.filter(k=>!profile.values?.[k]);
  return freeOriginal({dimensions:sizes,origin:sizes,linked,definition});
}

// Always scale from the same proportions. This also handles the keyboard,
// repeated nudges and reopening a saved figure after a weight change.
// Feeding rounded values from the last event back into the next event
// would make an arm grow differently on each route to the same weight.
function scaledOriginal(origin,height,weight) {
  let start={model:'m',source:'free',dimensions:origin,linked:originalKeys};
  if(height!==origin.height) start=editFigureSize(start,'height',height);
  if(weight!==origin.weight) start=editFigureSize(start,'weight',weight);
  return {...start.dimensions};
}

// Compare the dimensions used to paint each figure. Round the difference
// once in tenths, so equal fields never show a negative zero.
export function originalSizeChanges(before,after,left=null,right=null) {
  const changes=[];
  for(const key of originalKeys) {
    const a=before[key],b=after[key];
    const delta=Math.round((b-a)*10)/10;
    if(!Number.isFinite(delta) || !delta) continue;
    changes.push({key,a,b,delta,estimatedA:!!left && !left[key],estimatedB:!!right && !right[key]});
  }
  return changes;
}

// Only a dependent measurement that is still an estimate can follow its
// neighbour. Both numbers stay independent once the user specifies them.
const originalPairs=[
  ['belly','waist',.98],['waist','belly',.93],['wrist','forearm',.33],['ankle','calf',.36]
];

export function editOriginalSize(raw,key,value) {
  const free=withOriginalOptions(freeOriginal(raw),raw);
  const release=value===null;
  if(!release && !Number.isFinite(value)) return free;
  if(key==='definition') {
    if(release) delete free.definition;
    else free.definition=Math.round(Math.max(0,Math.min(100,value)));
    return free;
  }
  if(!Object.hasOwn(figureFields,key)) return free;
  if(free.followWeight) {
    if(key==='height' || key==='weight') {
      const [,lo,hi]=figureFields[key];
      free.dimensions[key]=release?figureMeasurements(free.manual)[key]:
        Math.round(10*Math.max(lo,Math.min(hi,value)))/10;
      return free;
    }
    if(release) return free;
    // Touching a local measurement starts from the actual displayed
    // estimate. A wrist edit must never reset the rest to a preset.
    const manual=copyOriginalMeasurements(figureMeasurements(free),{values:free.dimensions},free.definition);
    return editOriginalSize(withOriginalOptions(manual,raw),key,value);
  }
  const origin=free.origin || figureMeasurements({model:'m',source:'free',build:free.build});
  const fixed={};
  for(const [name,n] of Object.entries(free.dimensions)) {
    if(!free.linked.includes(name)) fixed[name]=n;
  }
  if(release) delete fixed[key];
  else {
    const [,lo,hi]=figureFields[key];
    fixed[key]=Math.round(10*Math.max(lo,Math.min(hi,value)))/10;
  }
  const height=fixed.height||origin.height,weight=fixed.weight||origin.weight;
  const sizes=free.fitted?fittedMeasurements(free.build,height,weight):scaledOriginal(origin,height,weight);
  for(const [name,related,factor] of originalPairs) {
    if(!fixed[name] && fixed[related]) sizes[name]+=factor*(fixed[related]-sizes[related]);
  }
  const dimensions=figureMeasurements({model:'m',source:'free',dimensions:{...sizes,...fixed}});
  return {...free,origin,dimensions,linked:originalKeys.filter(k=>!fixed[k])};
}
