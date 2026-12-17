// Список допустимых значений один для редактора, восстановления и рендерера.
export const characterOptions = {
  source: { profile:'Мои замеры', free:'Свободно' },
  faceType: { standard:'01', alternate:'02', strong:'03', mature:'04', neutral:'Базовое' },
  model: { m:'Мужчина', f:'Девушка' },
  build: { slim:'Стройное', regular:'Среднее', fit:'Атлетичное', broad:'Крупное' },
  hair: { wave:'Волны', part:'Пробор', buzz:'Ёжик', crop:'Чёлка', bob:'Каре', pixie:'Пикси',
    bun:'Хвост', long:'Длинные', braid:'Коса', curls:'Кудри', shaved:'Без волос' },
  beard: { none:'Нет', stubble:'Щетина', full:'Борода' },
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
  faceWidth:'Ширина лица', jaw:'Челюсть', chin:'Подбородок',
  eyeSize:'Размер глаз', spacing:'Расстояние между глазами',
  noseWidth:'Ширина носа', noseDepth:'Профиль носа', mouth:'Ширина губ',
};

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
  hips: ['Бёдра', 65, 155, 'см'],
  biceps: ['Бицепс', 17, 60, 'см'],
  forearm: ['Предплечье', 14, 46, 'см'],
  armLength: ['Длина руки', 38, 84, 'см'],
  thigh: ['Бедро', 31, 95, 'см'],
  calf: ['Голень', 22, 65, 'см'],
  inseam: ['Длина ноги', 53, 115, 'см'],
};
const figurePresets = {
  m: {
    slim:    [178,65, 35,45, 91,74,89, 28,24,58, 49,33,83],
    regular: [178,78, 38,49, 99,86,98, 33,27,58, 55,37,83],
    fit:     [180,83, 40,54,110,82,98, 38,30,60, 59,39,84],
    broad:   [178,99, 44,57,119,108,113,41,33,58,66,43,83],
  },
  f: {
    slim:    [166,51, 30,39, 81,62,86, 23,20,53, 46,31,77],
    regular: [166,61, 32,41, 90,73,97, 27,23,53, 54,35,77],
    fit:     [168,62, 33,44, 91,68,95, 29,24,54, 55,36,78],
    broad:   [166,81, 37,47,105,92,114, 34,28,53, 64,40,77],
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
    dimensions:{}, features:{}, likeness:100, faceType:'standard', usePortrait:raw?.usePortrait!==false };
  for (const [key, choices] of Object.entries(characterOptions)) {
    if (typeof raw?.[key] === 'string' && Object.hasOwn(choices, raw[key])) result[key] = raw[key];
  }
  for (const key of Object.keys(characterColors)) {
    if (typeof raw?.[key] === 'string' && /^#[\da-f]{6}$/i.test(raw[key])) result[key] = raw[key].toLowerCase();
  }
  for (const [key,[,lo,hi]] of Object.entries(figureFields)) {
    const n = figureNumber(raw?.dimensions?.[key]);
    if (Number.isFinite(n) && n > 0) result.dimensions[key] = figureClamp(n,lo,hi);
  }
  for (const key of Object.keys(faceFeatures)) {
    const n = figureNumber(raw?.features?.[key]);
    result.features[key] = Number.isFinite(n) ? figureClamp(n,-100,100) : 0;
  }
  const likeness = figureNumber(raw?.likeness);
  if (Number.isFinite(likeness)) result.likeness = figureClamp(likeness,0,100);
  const definition = figureNumber(raw?.definition);
  if (Number.isFinite(definition)) result.definition = figureClamp(definition,0,100);
  return result;
}

export function muscleDefinition(c,sizes) {
  if (Number.isFinite(c.definition)) return c.definition;
  // An optional diary entry controls a visual effect only. Never infer or
  // record a body-fat percentage from the photograph, height or weight.
  if(Number.isFinite(sizes.bodyfat)) {
    const level = sizes.bodyfat - (c.model==='f'?8:0);
    return Math.round(figureClamp((30-level)*4.65,5,100));
  }
  const detail = {slim:39,regular:26,fit:94,broad:14}[c.build];
  const waistRatio = sizes.waist/sizes.height;
  return Math.round(detail * figureClamp(1-(waistRatio-.46)*4,.16,1));
}

// История бывает разреженной. Более свежий замер ноги не отменяет замер руки.
// Рост и вес могут приходить как из профиля, так и из дневника.
export function recentFigureMeasures(settings = {}, rows = [], until = '9999-12-31') {
  const values = {}, dates = {}, skipped = new Map();
  let bodyfat, bodyfatDate='';
  const validDay=date=>typeof date==='string' && /^\d{4}-\d\d-\d\d$/.test(date) &&
    Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10)===date;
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
    if (!row || !validDay(row.date) || row.date>until) continue;
    const fat=figureNumber(row.bodyfat);
    if(fat>0 && fat<100 && row.date>=bodyfatDate) {
      bodyfat=fat;
      bodyfatDate=row.date;
    }
    for (const key of Object.keys(figureFields)) {
      if (row[key]!=null) use(key,row[key],row.date);
    }
  }
  for(const [key,field] of [['height','profileHeightDate'],['weight','profileWeightDate']]) {
    const saved=settings.profileFallback?.[key];
    const raw=saved?.value??settings[key];
    const sourceDate=saved?.date??settings[field];
    const date=validDay(sourceDate)?sourceDate:'';
    // Undated imported profiles may already mirror a later measurement.
    const fromLaterRow=!date && !saved && rows.some(r=>r?.date>until && r[key] && r[key]===raw);
    if(fromLaterRow || date>until || date<(dates[key]||'') || (saved && dates[key]===date)) continue;
    use(key,raw,date);
    if(dates[key]===date) dates[key]='';
  }
  return {values,dates,skipped:Object.keys(figureFields).filter(key=>skipped.has(key)),bodyfat,bodyfatDate};
}

// Choose a visual starting mesh by comparing only the known dimensions
// with each scaled preset. Never write these estimates into the diary.
const referenceWeights = {
  weight:1.75, neck:.35, shoulders:.65, chest:1, waist:1.8, hips:.9,
  biceps:1.4, forearm:.55, thigh:.7, calf:.5,
};
export function resolvedCharacter(character,profile={}) {
  const c=characterSettings(character);
  if(!c.autoBuild || !profile.values) return c;
  const known=Object.keys(referenceWeights).filter(id=>profile.values[id]>0);
  if(!known.length) return c;
  const fields=Object.keys(figureFields);
  let best=Infinity;
  for(const [build,preset] of Object.entries(figurePresets[c.model])) {
    const height=profile.values.height||preset[0];
    let score=0;
    for(const id of known) {
      const expected=preset[fields.indexOf(id)]*(height/preset[0])**(id==='weight'?2:.64);
      const delta=Math.min(.38,Math.abs(Math.log(profile.values[id]/expected)));
      score+=referenceWeights[id]*delta**2;
    }
    if(score<best) { best=score; c.build=build; }
  }
  return c;
}

export function figureMeasurements(character, profile = {}) {
  const c = resolvedCharacter(character,profile);
  const external = c.source === 'profile' ? profile.values || {} : c.dimensions;
  const preset = figurePresets[c.model][c.build];
  const base = Object.fromEntries(Object.keys(figureFields).map((key,i)=>[key,preset[i]]));
  const height = external.height || base.height;
  const scale = height / base.height;
  const weight = figureClamp(external.weight || base.weight * scale**2,figureFields.weight[1],figureFields.weight[2]);
  const mass = figureClamp(Math.sqrt(weight / base.weight) / scale,.72,1.56);
  const sizes = {height,weight};
  if(c.source==='profile' && profile.bodyfat) sizes.bodyfat=profile.bodyfat;
  const influence = {neck:.55,shoulders:.33,chest:.72,waist:1.04,hips:.67,biceps:.74,forearm:.52,thigh:.70,calf:.48};
  for (const [id,[,lo,hi]] of Object.entries(figureFields)) {
    if (id in sizes) continue;
    const estimated = id in influence ? base[id] * scale**.64 * (1+(mass-1)*influence[id]) : base[id]*scale;
    sizes[id] = figureClamp(external[id] || estimated,lo,hi);
  }
  for (const id of Object.keys(sizes)) sizes[id] = Math.round(sizes[id]*10)/10;
  return sizes;
}
