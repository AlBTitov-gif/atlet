import { characterSettings,figureFields,figureMeasurements,editFigureSize } from '../character.js';

const originalKeys=Object.keys(figureFields);

// The free figure can stay in memory while new diary entries drive the map.
// Keep only the male measurements and the controls this editor actually uses.
function manualOriginal(raw) {
  const c=characterSettings({...raw,model:'m',source:'free'});
  const {build,dimensions,linked}=c;
  const free={model:'m',source:'free',build,dimensions,linked};
  if(c.definition!=null) free.definition=c.definition;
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
  if(raw?.source!=='profile') return freeOriginal(raw);
  const measured={model:'m',source:'profile',autoBuild:true};
  if(raw.free?.source==='free') measured.free=freeOriginal(raw.free);
  return measured;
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

// Only a dependent measurement that is still an estimate can follow its
// neighbour. Both numbers stay independent once the user specifies them.
const originalPairs=[
  ['belly','waist',.98],['waist','belly',.93],['wrist','forearm',.33],['ankle','calf',.36]
];

export function editOriginalSize(raw,key,value) {
  const free=freeOriginal(raw);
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
    return editOriginalSize(manual,key,value);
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
  const sizes=scaledOriginal(origin,fixed.height||origin.height,fixed.weight||origin.weight);
  for(const [name,related,factor] of originalPairs) {
    if(!fixed[name] && fixed[related]) sizes[name]+=factor*(fixed[related]-sizes[related]);
  }
  const dimensions=figureMeasurements({model:'m',source:'free',dimensions:{...sizes,...fixed}});
  return {...free,origin,dimensions,linked:originalKeys.filter(k=>!fixed[k])};
}
