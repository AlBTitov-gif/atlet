// Список допустимых значений один для редактора, восстановления и рендерера.
export const characterOptions = {
  source: { profile:'Мои замеры', free:'Свободно' },
  faceType: { standard:'01', alternate:'02', strong:'03', mature:'04', neutral:'Базовое' },
  model: { m:'Мужчина', f:'Девушка' },
  build: { thin:'Худое', slim:'Стройное', regular:'Среднее', fit:'Атлетичное',
    central:'С животом', lower:'С бёдрами', broad:'Крупное', full:'Полное' },
  hair: { wave:'Волны', part:'Пробор', crew:'Ёжик', fade:'Фейд',
    crop:'Пикси', bob:'Боб', pixie:'Каре', shoulder:'До плеч',
    long:'Длинные', bun:'Хвост', braid:'Коса', curls:'Кудри',
    coils:'Завитки', buzz:'Зачёс', temples:'Залысины', shaved:'Без волос' },
  beard: { none:'Нет', stubble:'Щетина', full:'Борода', moustache:'Усы', circle:'Круговая' },
  glasses: { none:'Нет', clear:'Очки', dark:'Тёмные' },
  kit: { sport:'Спорт', tank:'Майка', tee:'Футболка', stripe:'Полоса' },
  bottoms: { shorts:'Шорты', bike:'Велосипедки', tights:'Тайтсы' },
  shoes: { bare:'Босиком', runners:'Белые', dark:'Чёрные', high:'Синие' },
};
export const characterColors = {
  skin: ['#ffdec6','#efc2a4','#dba887','#b97855','#925737','#693f30','#422a22'],
  hairColor: ['#261e20','#573c31','#9a522a','#bc8951','#e0c290','#b6b2ac','#9b3655'],
  eyes: ['#382421','#805835','#829858','#38756c','#477baf','#6f7784','#7866a7'],
  shirt: ['#323643','#c6f24a','#20cbb9','#5194ff','#a37df7','#ff5864','#f1f3fc'],
  shorts: ['#272b38','#505663','#244065','#40544c','#593a51','#a24542','#d2d7e3'],
};
export const faceFeatures = {
  faceWidth:'Ширина лица', cheeks:'Объём щёк', jaw:'Челюсть', chin:'Длина подбородка',
  chinDepth:'Выступ подбородка', eyeSize:'Размер глаз', eyeOpening:'Раскрытие глаз',
  eyeDepth:'Посадка глаз', spacing:'Расстояние между глазами',
  noseWidth:'Ширина носа', noseDepth:'Выступ носа', noseBridge:'Высота переносицы',
  noseTip:'Наклон кончика носа', mouth:'Ширина губ', lipFullness:'Полнота губ', lipDepth:'Выступ губ',
};

// Keep the editor and its offline thumbnail generator in the same order.
export function characterAtlas() {
  let count=0;
  const offsets={};
  for(const key of ['faceType','build','hair','kit','bottoms']) {
    offsets[key]=count;
    count+=Object.keys(characterOptions[key]).length;
  }
  return {offsets,rows:Math.ceil(count/5)};
}

export function strandControls(style) {
  return {
    mirror:['wave','part','fade','crop','bob','pixie','shoulder','braid'].includes(style),
    reveal:['crop','bob','pixie','shoulder','braid'].includes(style),
    length:['bun','long','shoulder','braid','bob','pixie'].includes(style),
    volume:!['shaved','temples','crew'].includes(style),
  };
}

export function faceStyle(model,type) {
  const index = ['standard','alternate','strong','mature'].indexOf(type);
  if(index<0) return null;
  const id=index*2+Number(model==='f');
  const tone=['#dca482','#dfa888','#ac7052','#dfab8c','#d5a187','#935e46','#ce9879','#e4ac8e'][id];
  return {id,tone,hairColor:index===3?'#a6988c':index===0?'#49322a':'#2e2322'};
}

// Диапазоны настройки визуальной модели, не медицинские нормативы.
// Вес влияет только на оценку недостающих обхватов.
export const figureFields = {
  height: ['Рост', 130, 225, 'см'],
  weight: ['Вес', 35, 200, 'кг'],
  neck: ['Шея', 24, 58, 'см'],
  shoulders: ['Ширина плеч', 31, 72, 'см'],
  chest: ['Грудь', 64, 158, 'см'],
  waist: ['Талия', 48, 165, 'см'],
  belly: ['Живот', 48, 175, 'см'],
  hips: ['Бёдра', 65, 155, 'см'],
  biceps: ['Бицепс', 17, 60, 'см'],
  forearm: ['Предплечье', 14, 46, 'см'],
  wrist: ['Запястье', 11, 30, 'см'],
  armLength: ['Длина руки', 38, 84, 'см'],
  thigh: ['Бедро', 31, 95, 'см'],
  calf: ['Голень', 22, 65, 'см'],
  ankle: ['Щиколотка', 14, 41, 'см'],
  inseam: ['Длина ноги', 53, 115, 'см'],
};
// Artist-defined control points in the order of figureFields. The continuous
// weight curve passes through thin, slim, regular, broad and full. A trained
// torso, a fuller abdomen or wider hips need extra evidence beyond weight.
const figurePresets = {
  m: {
    thin:    [178, 53, 31,41, 81, 65, 68, 82, 23,20,14,58, 41,29,19,83],
    slim:    [178, 65, 35,45, 91, 74, 77, 89, 28,24,16,58, 49,33,21,83],
    regular: [178, 78, 38,49, 99, 86, 90, 98, 33,27,17,58, 55,37,23,83],
    fit:     [180, 83, 40,54,110, 82, 85, 98, 38,30,18,60, 59,39,23,84],
    central: [178, 86, 39,47,101, 99,107, 99, 30,25,17,58, 52,35,22,83],
    lower:   [178, 84, 37,47, 98, 85, 90,112, 31,26,17,58, 65,41,23,83],
    broad:   [178, 99, 43,54,115,105,110,113, 39,32,19,58, 65,43,26,83],
    full:    [178,128, 48,57,130,130,138,130, 43,35,21,58, 74,48,29,83],
  },
  f: {
    thin:    [166, 43, 28,36, 75, 56, 61, 79, 20,17,12,53, 39,27,16,77],
    slim:    [166, 51, 30,39, 81, 62, 68, 86, 23,20,14,53, 46,31,19,77],
    regular: [166, 61, 32,41, 90, 73, 79, 97, 27,23,15,53, 54,35,21,77],
    fit:     [168, 62, 33,44, 91, 68, 73, 95, 29,24,15,54, 55,36,20,78],
    central: [166, 69, 34,42, 94, 88, 98, 98, 26,22,15,53, 53,34,21,77],
    lower:   [166, 70, 32,40, 89, 73, 81,113, 27,23,15,53, 65,39,22,77],
    broad:   [166, 81, 37,47,105, 92,100,114, 34,28,17,53, 64,40,23,77],
    full:    [166,107, 41,51,119,112,122,131, 39,31,19,53, 74,45,27,77],
  },
};

function figureNumber(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return NaN;
  return Number(String(value).replace(',','.'));
}

function figureClamp(n, low, high) {
  return Math.min(high,Math.max(low,n));
}

export function characterSettings(raw, gender = 'm') {
  const model = raw?.model === 'm' || raw?.model === 'f' ? raw.model : gender === 'f' ? 'f' : 'm';
  const result = { model, source:'profile', build:'fit', hair:model === 'f'?'bun':'wave',
    beard:'none', glasses:'none', kit:'sport', bottoms:'shorts', shoes:'bare',skin:'#dba887',
    hairColor:'#49322a', eyes:'#38756c', shirt:'#324762', shorts:'#454e5f',
    tintEyes:raw?.tintEyes===true, autoBuild:raw?.source!=='free' && raw?.autoBuild===true,
    followWeight:raw?.source==='free' && raw?.followWeight===true,
    hairVolume:50,hairLength:50,hairReveal:86,mirrorHair:raw?.mirrorHair===true,
    dimensions:{}, linked:[], estimated:[], features:{}, likeness:100, shapeOnly:raw?.shapeOnly===true, faceType:'standard', usePortrait:raw?.usePortrait!==false };
  for (const [key, choices] of Object.entries(characterOptions)) {
    if (typeof raw?.[key] === 'string' && Object.hasOwn(choices, raw[key])) result[key] = raw[key];
  }
  for (const key of Object.keys(characterColors)) {
    if (typeof raw?.[key] === 'string' && /^#[\da-f]{6}$/i.test(raw[key])) result[key] = raw[key].toLowerCase();
  }
  for (const [key,[,lo,hi]] of Object.entries(figureFields)) {
    const n = figureNumber(raw?.dimensions?.[key]);
    if (Number.isFinite(n) && n > 0) {
      result.dimensions[key] = figureClamp(n,lo,hi);
      if(result.source==='free' && Array.isArray(raw.linked) && raw.linked.includes(key)) result.linked.push(key);
      if(result.source==='free' && Array.isArray(raw.estimated) && raw.estimated.includes(key)) result.estimated.push(key);
    }
  }
  for (const key of Object.keys(faceFeatures)) {
    const n = figureNumber(raw?.features?.[key]);
    result.features[key] = Number.isFinite(n) ? figureClamp(n,-100,100) : 0;
  }
  const likeness = figureNumber(raw?.likeness);
  if (Number.isFinite(likeness)) result.likeness = figureClamp(likeness,0,100);
  for(const key of ['definition','muscularity','bellyCurve','hairVolume','hairLength','hairReveal']) {
    const n=figureNumber(raw?.[key]);
    if(Number.isFinite(n)) result[key]=figureClamp(n,0,100);
  }
  return result;
}

// Shape and surface detail are separate. A small waist alone does not imply
// visible abs, nor does more body mass imply large shoulder muscles.
function proportionStep(start,end,value) {
  const x=figureClamp((value-start)/(end-start),0,1);
  return x*x*(3-2*x);
}

export function bodyComposition(c,sizes) {
  const m=c.model==='m', r=(m?178:166)/sizes.height;
  const scale=r**.64;
  const mass=sizes.weight*r*r;
  const waist=sizes.waist*scale, abdomen=sizes.belly*scale;
  const width=sizes.shoulders*scale;
  const arm=sizes.biceps*scale, thigh=sizes.thigh*scale;
  const taper=(sizes.chest-sizes.waist)*scale;
  const upper=proportionStep(m?24:19,m?38:29,arm)*.56 +
    proportionStep(m?42:36,m?54:44,width)*.29 +
    proportionStep(m?44:40,m?59:55,thigh)*.15;
  const lean=proportionStep(m?103:84,m?81:67,waist);
  const contrast=proportionStep(m?5:12,m?28:23,taper);
  let volume=upper*(.08+.92*lean*contrast);
  const hasFat=Number.isFinite(sizes.bodyfat);
  const surface=hasFat?proportionStep(m?30:38,m?9:17,sizes.bodyfat):lean;
  if(hasFat) volume=upper*(.07+.93*surface*(.53+.47*contrast));
  const muscularity=c.muscularity??Math.round(volume*100);
  const round=proportionStep(m?75:63,m?128:110,.4*waist+.6*abdomen);
  const out=proportionStep(m?2:5,m?10:12,abdomen-waist);
  const bellyCurve=c.bellyCurve??Math.round(10+round*55+out*27+8*(1-muscularity/100));
  const natural=hasFat?surface*(.32+.68*muscularity/100):
    (.045+.92*muscularity/100)*(.11+.89*lean);
  const definition=c.definition??Math.round(100*natural);
  const jawLine=proportionStep(m?31:28,m?49:42,sizes.neck*scale);
  const faceVolume=figureClamp(.72*round+.34*jawLine-.12*muscularity/100-.09,-.18,1);
  return {mass,muscularity,bellyCurve,definition,faceVolume};
}

export function muscleDefinition(c,sizes) {
  return bodyComposition(c,sizes).definition;
}

const figureProfileDates={height:'profileHeightDate',weight:'profileWeightDate'};
function validFigureDay(date) {
  return typeof date==='string' && /^\d{4}-\d\d-\d\d$/.test(date) &&
    Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10)===date;
}

// A direct profile edit may be newer than the last journal entry. In that
// case the last journal entry is a separate historical state as well.
export function figureHistoryDates(settings={},rows=[],until='9999-12-31') {
  const dates=new Set();
  function usable(id,raw) {
    const [,lo,hi]=figureFields[id], n=figureNumber(raw);
    return n>=lo && n<=hi;
  }
  for(const row of rows) {
    if(!validFigureDay(row?.date) || row.date>until) continue;
    const fat=figureNumber(row.bodyfat);
    if((fat>0 && fat<100) || Object.keys(figureFields).some(id=>usable(id,row[id]))) dates.add(row.date);
  }
  for(const [id,key] of Object.entries(figureProfileDates)) {
    const saved=settings.profileFallback?.[id];
    const date=saved?.date??settings[key];
    if(validFigureDay(date) && date<=until && usable(id,saved?.value??settings[id])) dates.add(date);
  }
  return Array.from(dates).sort().reverse();
}

// История бывает разреженной. Более свежий замер ноги не отменяет замер руки.
// Рост и вес могут приходить как из профиля, так и из дневника.
export function recentFigureMeasures(settings = {}, rows = [], until = '9999-12-31') {
  const values = {}, dates = {}, skipped = new Map();
  let bodyfat, bodyfatDate='';
  function use(key, raw, date) {
    const n = figureNumber(raw);
    if (!Number.isFinite(n) || n <= 0 || (dates[key] && date < dates[key])) return;
    const [,lo,hi] = figureFields[key];
    if (n < lo || n > hi) {
      if(!skipped.has(key) || date>skipped.get(key)) skipped.set(key,date);
      return;
    }
    values[key] = n;
    dates[key] = date;
    if(skipped.get(key)<=date) skipped.delete(key);
  }
  for (const row of rows) {
    if (!row || !validFigureDay(row.date) || row.date>until) continue;
    const fat=figureNumber(row.bodyfat);
    if(fat>0 && fat<100 && row.date>=bodyfatDate) {
      bodyfat=fat;
      bodyfatDate=row.date;
    }
    for (const key of Object.keys(figureFields)) {
      if (row[key]!=null) use(key,row[key],row.date);
    }
  }
  for(const [key,field] of Object.entries(figureProfileDates)) {
    const saved=settings.profileFallback?.[key];
    const raw=saved?.value??settings[key];
    const sourceDate=saved?.date??settings[field];
    const date=validFigureDay(sourceDate)?sourceDate:'';
    // Undated imported profiles may already mirror a later measurement.
    const fromLaterRow=!date && !saved && rows.some(r=>r?.date>until && r[key] && r[key]===raw);
    if(fromLaterRow || date>until || date<(dates[key]||'') || (saved && dates[key]===date)) continue;
    use(key,raw,date);
    if(dates[key]===date) dates[key]='';
  }
  return {values,dates,skipped:Object.keys(figureFields).filter(key=>skipped.has(key)),bodyfat,bodyfatDate};
}

// Only supplied data is evidence. Scale the reference weight by height².
// Adjacent neutral anchors form a continuous curve at the requested height.
// Extra measurements allow the upper, lower or central volume to move away
// from that curve. These visual estimates never become diary readings.
const neutralBuilds=['thin','slim','regular','broad','full'];
const otherBuilds=['fit','central','lower'];
const sizeInfluence={neck:.55,shoulders:.33,chest:.72,waist:1.04,belly:1.07,hips:.67,
  biceps:.74,forearm:.52,wrist:.27,thigh:.70,calf:.48,ankle:.28};
const shapeWeights={neck:.3,shoulders:.75,chest:.88,waist:1.5,belly:1.2,hips:1.04,
  biceps:1.32,forearm:.54,wrist:.19,thigh:.85,calf:.47,ankle:.17};
const shapeKeys=Object.keys(figureFields);

function presetSize(model,name,height,weight) {
  const raw=figurePresets[model][name];
  const scale=(height||raw[0])/raw[0];
  const refWeight=raw[1]*scale**2;
  const mass=figureClamp(Math.sqrt((weight||refWeight)/refWeight),.62,1.64);
  const sizes={height:height||raw[0],weight:weight||refWeight};
  for(let i=2;i<shapeKeys.length;i++) {
    const key=shapeKeys[i], k=sizeInfluence[key];
    sizes[key]=k?raw[i]*scale**.64*(1+(mass-1)*k):raw[i]*scale;
  }
  return sizes;
}

function massInterval(rows,key,n) {
  let index=1;
  while(index<rows.length-1 && n>rows[index][key]) index++;
  const a=rows[index-1],b=rows[index];
  return {a,b,t:figureClamp((n-a[key])/(b[key]-a[key]),0,1),index};
}

function automaticFigure(c,external) {
  const model=c.model;
  const h=external.height||figurePresets[model].regular[0];
  const known=Object.keys(shapeWeights).filter(id=>external[id]>0);
  const curve=neutralBuilds.map(name=>presetSize(model,name,h));
  let weight=external.weight;
  if(!weight) {
    // When weight is unknown use the measured sections only. Interpolate
    // each on the neutral curve before considering other fat distributions.
    let sum=0,total=0;
    for(const key of known) {
      if(key==='ankle' || key==='wrist') continue;
      const {a,b,t}=massInterval(curve,key,external[key]);
      sum+=shapeWeights[key]*(a.weight+t*(b.weight-a.weight));
      total+=shapeWeights[key];
    }
    weight=total?sum/total:curve[2].weight;
  }
  const {a,b,t,index}=massInterval(curve,'weight',weight);
  let build=neutralBuilds[t<.5?index-1:index];
  const sizes={};
  if(weight<a.weight || weight>b.weight) Object.assign(sizes,presetSize(model,build,h,weight));
  else for(const key of shapeKeys) sizes[key]=a[key]+t*(b[key]-a[key]);
  if(!known.length) return {build,sizes};
  function distance(shape) {
    let squared=0;
    for(const id of known) {
      const delta=figureClamp(Math.log(external[id]/shape[id]),-.49,.49);
      squared+=shapeWeights[id]*delta*delta;
    }
    return squared;
  }
  const neutralError=distance(sizes);
  let closest=neutralError,total=1;
  for(const name of otherBuilds) {
    // Avoid inventing an unusual distribution in an unmeasured area.
    if(name==='lower' && !external.hips && !external.thigh) continue;
    if(name==='central' && !external.waist && !external.belly) continue;
    if(name==='fit' && !external.biceps && !external.shoulders && !external.chest) continue;
    const anchor=presetSize(model,name,h);
    const target=external.weight?presetSize(model,name,h,weight):anchor;
    const deviation=external.weight?Math.log(anchor.weight/weight):0;
    const error=distance(target)+.24*deviation**2+.002*Math.max(0,3-known.length);
    if(error<closest) { closest=error;build=name; }
    const influence=Math.min(1e6,(neutralError/Math.max(1e-8,error))**2);
    total+=influence;
    for(const key of shapeKeys) sizes[key]+=(target[key]-sizes[key])*influence/total;
  }
  return {build,sizes};
}

function figureSource(c,profile) {
  return c.source==='profile'?profile.values||{}:c.dimensions;
}

function useWeightCurve(c,external) {
  // An isolated free edit starts from the current template. A tap on an
  // arm cannot become a new estimate of height or total body weight.
  return c.source==='free'?c.followWeight && !!(external.height || external.weight):
    c.autoBuild && Object.keys(external).length>0;
}

export function resolvedCharacter(character,profile={}) {
  const c=characterSettings(character);
  const external=figureSource(c,profile);
  if(useWeightCurve(c,external)) {
    c.build=automaticFigure(c,external).build;
  }
  return c;
}

export function figureMeasurements(character, profile = {}) {
  const c=characterSettings(character);
  const external=figureSource(c,profile);
  const sizes=useWeightCurve(c,external)?
    automaticFigure(c,external).sizes:presetSize(c.model,c.build,external.height,external.weight);
  // A missing neighbouring circumference should track its local segment.
  // Never infer an overall change of weight from a single wrist correction.
  for(const [key,related,fraction] of [['belly','waist',.98],['waist','belly',.93],
    ['wrist','forearm',.33],['ankle','calf',.36]]) {
    if(external[related] && !external[key]) sizes[key]+=fraction*(external[related]-sizes[related]);
  }
  for(const [key,[,lo,hi]] of Object.entries(figureFields)) {
    sizes[key]=Math.round(figureClamp(external[key]||sizes[key],lo,hi)*10)/10;
  }
  if(c.source==='profile' && profile.bodyfat) sizes.bodyfat=profile.bodyfat;
  return sizes;
}

// A deliberate, reversible edit of a free character. Move all the girths
// together along the neutral curve, keeping some of the original proportions.
// Always evaluate against the start of the drag to prevent cumulative drift.
export function reshapeWeight(original,target) {
  return adjustBuildScale(original,'weight',target,false);
}

// In the stature preview the number on the scale stays the same. Limb
// lengths grow with height, except where the user set them individually.
export function reshapeHeight(original,target) {
  return adjustBuildScale(original,'height',target,true);
}

function adjustBuildScale(original,key,target,pinIndividual) {
  const c=characterSettings(original);
  if(c.source!=='free' || !Number.isFinite(target)) return c;
  const current=figureMeasurements(c);
  const {height,weight}=current;
  const next=figureClamp(target,figureFields[key][1],figureFields[key][2]);
  if(next===current[key]) return c;
  const sizes={...current,[key]:next};
  const before=automaticFigure(c,{height,weight}).sizes;
  const after=automaticFigure(c,{height:sizes.height,weight:sizes.weight}).sizes;
  const preserve=Math.exp(-.84*Math.abs(Math.log(sizes.weight/weight*(height/sizes.height)**2)));
  const locked=new Set(Object.keys(c.dimensions).filter(id=>!c.linked.includes(id) && id!==key &&
    (pinIndividual || id==='height' || id==='armLength' || id==='inseam')));
  for(const id of Object.keys(sizeInfluence)) {
    if(locked.has(id)) continue;
    const relative=current[id]/before[id];
    sizes[id]=Math.round(10*after[id]*(1+preserve*(relative-1)))/10;
  }
  if(key==='height') {
    for(const id of ['armLength','inseam']) {
      if(!locked.has(id)) sizes[id]=Math.round(10*current[id]*next/height)/10;
    }
  }
  // A numeric snapshot can include both measurements and estimates. Keep
  // the provenance of unchanged fields. A bulk edit estimates new girths
  // even where the previous character had a manually entered value.
  const estimated=shapeKeys.filter(id=>{
    if(id===key) return false;
    if(!locked.has(id) && (sizeInfluence[id] || key==='height' && (id==='inseam'||id==='armLength'))) return true;
    return !c.dimensions[id] || c.estimated.includes(id);
  });
  const result=characterSettings({...c,dimensions:sizes,estimated,linked:shapeKeys.filter(id=>!locked.has(id)),followWeight:true});
  const shape=bodyComposition({model:c.model},figureMeasurements(result));
  for(const key of ['definition','muscularity','bellyCurve']) {
    if(c[key]!=null) result[key]=Math.round(shape[key]+(c[key]-shape[key])*preserve**3);
  }
  return result;
}

// A numeric edit in Sizes pins just that field. Fields entered one by one
// always win over those calculated by a bulk slider or a copied snapshot.
export function editFigureSize(raw,key,value) {
  const c=characterSettings(raw);
  if(c.source!=='free' || !Object.hasOwn(figureFields,key) || !Number.isFinite(value)) return c;
  const scale=(c.followWeight || c.linked.length) && (key==='height'||key==='weight');
  const result=scale?adjustBuildScale(c,key,value,true):c;
  result.dimensions[key]=figureClamp(value,figureFields[key][1],figureFields[key][2]);
  result.linked=result.linked.filter(id=>id!==key);
  result.estimated=result.estimated.filter(id=>id!==key);
  return result;
}

export function applyFigurePreset(raw,build) {
  const c=characterSettings(raw);
  if(!Object.hasOwn(characterOptions.build,build)) return c;
  c.build=build;
  c.autoBuild=c.followWeight=false;
  if(c.source==='free') {
    // A bulk copy or weight change is a starting shape. Preserve individual
    // overrides entered in Sizes, as well as the skeleton lengths.
    for(const key of c.linked) {
      if(!['height','armLength','inseam'].includes(key)) delete c.dimensions[key];
    }
    c.linked=[];
    c.estimated=c.estimated.filter(id=>id in c.dimensions);
    for(const key of ['definition','muscularity','bellyCurve']) delete c[key];
  } else {
    // Override the style even if every circumference is already supplied.
    // Tape readings and settings outside this editor are never overwritten.
    const shape=bodyComposition({model:c.model},presetSize(c.model,build));
    for(const key of ['definition','muscularity','bellyCurve']) c[key]=shape[key];
  }
  return c;
}
