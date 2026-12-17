import { isoDate, parseDate, num } from './utils.js';

export const BODY_INPUTS = [
  ['height', 'Рост', 'см', 300], ['weight', 'Вес', 'кг', 999],
  ['bodyfat', 'Жир', '%', 100], ['water', 'Вода', '%', 100],
  ['visceral', 'Висцеральный жир', 'ур.', 999], ['bone', 'Костная масса', 'кг', 999],
  ['scaleAge', 'Возраст по весам', 'лет', 130], ['waist', 'Талия', 'см', 999],
];
export const BODY_DERIVED = [
  ['bmi', 'ИМТ', 'кг/м²'], ['excess', 'Превышение веса', '%'],
  ['extraKg', 'Вес сверх ориентира', 'кг'], ['fmi', 'Индекс жировой массы', 'кг/м²'],
];
export const LAB_TESTS = [
  ['glucose', 'Глюкоза натощак', 'ммоль/л', 'мг/дл'],
  ['chol', 'Общий холестерин', 'ммоль/л', 'мг/дл'],
  ['ldl', 'Холестерин ЛПНП', 'ммоль/л', 'мг/дл'],
  ['hdl', 'Холестерин ЛПВП', 'ммоль/л', 'мг/дл'],
  ['vldl', 'Холестерин ЛПОНП', 'ммоль/л', 'мг/дл'],
  ['tg', 'Триглицериды', 'ммоль/л', 'мг/дл'],
  ['lpa', 'Липопротеин (а)', 'мг/дл', 'нмоль/л'],
  ['hb', 'Гемоглобин', 'г/л', 'г/дл'],
  ['wbc', 'Лейкоциты', '10⁹/л'],
  ['esr', 'СОЭ', 'мм/ч'],
  ['psa', 'ПСА общий', 'нг/мл'],
  ['hcv', 'Антитела к гепатиту C', 'текст'],
  ['fit', 'Кал на скрытую кровь', 'текст', 'мкг/г'],
  ['pap', 'Цитология шейки матки', 'текст'],
  ['hpv', 'ВПЧ', 'текст'],
  ['a1c', 'Гликированный гемоглобин', '%', 'ммоль/моль'],
  ['ferritin', 'Ферритин', 'нг/мл', 'мкг/л'],
  ['creatinine', 'Креатинин', 'мкмоль/л', 'мг/дл'],
  ['alt', 'АЛТ', 'Ед/л'], ['ast', 'АСТ', 'Ед/л'], ['tsh', 'ТТГ', 'мМЕ/л'],
];

export function ageInYear(settings, date) {
  const age = Number(date.slice(0, 4)) - settings.birthYear;
  return Number.isInteger(age) && age >= 0 && age <= 125 ? age : null;
}

export function bmiBand(point) {
  if (point?.excess == null) return '';
  if (point.bmi < 18.5) return 'По ИМТ вес ниже нормы';
  if (point.bmi < 25) return 'По ИМТ вес в пределах нормы';
  return point.bmi < 30 ? 'По ИМТ вес избыточный' : 'ИМТ в диапазоне ожирения';
}

// РФ, выборка из приказа 404н и программы госгарантий на 2026 год.
export function screeningGuide(age, gender) {
  if (age == null || age < 18) return [];
  const guide = [
    ['Глюкоза натощак и общий холестерин', 'ежегодно'],
    ['Липидный профиль', age < 40 ? 'раз в 6 лет' : 'раз в 3 года'],
  ];
  if (age <= 40) guide.push(['Липопротеин (а)', 'однократно в 18–40 лет']);
  if (age >= 25) guide.push(['Антитела к гепатиту C', 'с 25 лет раз в 10 лет']);
  if (age >= 40) guide.push(['Общий анализ крови', 'ежегодно • гемоглобин, лейкоциты, СОЭ']);
  if (age >= 40 && age <= 75) guide.push(['Кал на скрытую кровь', age < 65 ? 'иммунохимический тест раз в 2 года' : 'иммунохимический тест ежегодно']);
  if (gender === 'f' && age <= 64) guide.push(['Цитология шейки матки', 'в 18–64 года раз в 3 года при наличии шейки матки']);
  if (gender === 'm' && age <= 64) guide.push(['ПСА общий', [45, 50, 55, 60, 64].includes(age) ? 'предусмотрен в этом году' : 'только в 45, 50, 55, 60 и 64 года по программе']);
  return guide;
}

// Table 3, 50th percentile, DXA. https://doi.org/10.1371/journal.pone.0175110
// Closest cohort is a descriptive comparison, not a validated age estimator.
const fmiMedians = { m: [5, 6.8, 8, 8.7, 8.5, 7.9], f: [6.6, 8.9, 9.7, 11.3, 11.2, 10.5] };
export function ageComparison(fmi, gender, age) {
  if (!['f', 'm'].includes(gender) || !Number.isInteger(age) || age < 20 || age > 79 || !Number.isFinite(fmi)) return null;
  const medians = fmiMedians[gender];
  const distances = medians.map(x => Math.abs(x - fmi));
  const nearest = Math.min(...distances);
  const groups = medians.flatMap((x, i) => Math.abs(distances[i] - nearest) < 1e-8 ? [`${20 + 10*i}–${29 + 10*i}`] : []);
  const outside = fmi < Math.min(...medians) - 1e-8 ? 'Ниже всех медиан' :
    fmi > Math.max(...medians) + 1e-8 ? 'Выше всех медиан' : '';
  return { groups: groups.join(' / '), outside };
}

export function bodyReadings(rows, settings, from, to) {
  const byDay = new Map();
  for (const row of rows) {
    if (row.date <= to) byDay.set(row.date, { ...byDay.get(row.date), ...row });
  }
  // Manual profile edits have their own date. Never backfill an earlier weight.
  for (const key of ['height', 'weight']) {
    const date = settings[key === 'height' ? 'profileHeightDate' : 'profileWeightDate'];
    const manual = date ? { date, value: settings[key] } : settings.profileFallback?.[key];
    if (manual?.date && manual.date <= to && num(manual.value) > 0) {
      const current = byDay.get(manual.date) || {date:manual.date};
      if (date || !current[key]) current[key] = manual.value;
      byDay.set(manual.date,current);
    }
  }
  const result = [];
  let height = 0;
  for (const date of [...byDay.keys()].sort()) {
    const row = byDay.get(date);
    const point = { date };
    for (const [key,,,max] of BODY_INPUTS) {
      const v = num(row[key]);
      if (v > 0 && v <= max) point[key] = v;
    }
    if (point.height) height = point.height;
    if (date < from) continue;
    const cm = height || num(settings.height);
    if (point.weight && cm >= 50 && cm <= 300) {
      point.cm = cm;
      point.bmi = point.weight / ((cm / 100) ** 2);
      const age = ageInYear(settings, date);
      if (age >= 18) {
        const base = 25 * ((cm / 100) ** 2);
        point.extraKg = Math.max(0, point.weight - base);
        point.excess = 100 * point.extraKg / base;
      }
      if (point.bodyfat) {
        point.fmi = point.bmi * point.bodyfat / 100;
        point.comparison = ageComparison(point.fmi, settings.gender, age);
      }
    }
    result.push(point);
  }
  return result;
}

export function labStatus({ value, low, high, unit }) {
  if (unit === 'текст') return 'Заключение';
  if (low == null && high == null) return 'Без границ';
  if (low != null && value < low) return 'Ниже';
  if (high != null && value > high) return 'Выше';
  return 'В границах';
}

export function labOverview(rows, from, to) {
  const series = new Map();
  for (const row of rows.filter(r => r.date >= from && r.date <= to).sort((a,b) => a.date.localeCompare(b.date))) {
    if (!series.has(row.key)) series.set(row.key, []);
    series.get(row.key).push(row);
  }
  const latest = [...series.values()].map(s => s.at(-1));
  const flagged = latest.filter(r => ['Выше', 'Ниже'].includes(labStatus(r)));
  const checked = latest.filter(r => r.low != null || r.high != null);
  return { series, latest, flagged, checked };
}

function checkHealthDate(date, today) {
  if (typeof date !== 'string' || !/^(19|20)\d\d-\d\d-\d\d$/.test(date) || isoDate(parseDate(date)) !== date || date > today)
    throw new Error('Проверьте дату исследования');
}

function checkHealthNumber(n) {
  if (!Number.isFinite(n) || n < 0 || n > 1e9) throw new Error('Проверьте число и единицы');
}

export function checkLab(row, today = isoDate()) {
  checkHealthDate(row?.date, today);
  const { key, unit, value, low, high } = row;
  const test = LAB_TESTS.find(t => t[0] === key);
  if (!test || !test.slice(2).includes(unit)) throw new Error('Проверьте показатель и единицы');
  if (unit === 'текст') {
    if (typeof value !== 'string' || !value.trim() || value.length > 200 || /[\r\n;]/.test(value) || /^[=+@-]/.test(value.trim()) || low != null || high != null)
      throw new Error('Укажите заключение одной строкой до 200 знаков без границ и точки с запятой');
  } else {
    checkHealthNumber(value);
    if (low != null) checkHealthNumber(low);
    if (high != null) checkHealthNumber(high);
    if (low != null && high != null && high < low) throw new Error('Нижняя граница больше верхней');
  }
  return { date:row.date, key, unit, value, low:low ?? null, high:high ?? null };
}

export function checkedLabs(rows, today = isoDate()) {
  if (!Array.isArray(rows)) throw new Error('Повреждён список анализов');
  const seen = new Set();
  return rows.map(raw => {
    const row = checkLab(raw, today);
    const id = row.date + row.key;
    if (seen.has(id)) throw new Error('Повтор показателя за одну дату');
    seen.add(id);
    return row;
  });
}

function healthNumber(raw) {
  if (!/^\d+(?:[.,]\d{1,6})?$/.test(raw)) throw new Error('Введите число с точностью до 6 знаков после запятой');
  return Number(raw.replace(',', '.'));
}

export function labFromFields({ date, key, unit, value, low, high }, today = isoDate()) {
  return checkLab({ date, key, unit, value:unit === 'текст' ? value : healthNumber(value),
    low:low ? healthNumber(low) : null, high:high ? healthNumber(high) : null }, today);
}

const healthHeader = 'Дата;Показатель;Единица;Значение;От;До';
const healthCatalog = [...BODY_INPUTS, ...LAB_TESTS];

export function healthCsv(measures, labs, template = false) {
  const lines = [healthHeader];
  const cell = v => typeof v === 'number' ? v.toLocaleString('ru-RU', {useGrouping:false,maximumFractionDigits: 10}) :
    String(v ?? '').includes('"') ? '"' + v.replaceAll('"','""') + '"' : v ?? '';
  const add = fields => lines.push(fields.map(cell).join(';'));
  if (template) {
    for (const [,label,unit] of healthCatalog) add(['',label,unit,'','','']);
  } else {
    for (const row of measures) {
      for (const [key,label,unit] of BODY_INPUTS) {
        if (num(row[key]) > 0) add([row.date,label,unit,num(row[key]),'','']);
      }
    }
    for (const row of labs) {
      const label = LAB_TESTS.find(t => t[0] === row.key)[1];
      add([row.date,label,row.unit,row.value,row.low,row.high]);
    }
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

// One value per day per indicator. A conflict never replaces a saved reading.
export function previewHealthCsv(text, measures, labs, today = isoDate()) {
  const lines = text.trim().split(/\r?\n/);
  const fields = line => line.split(';').map(s => s.trim().replace(/^"(.*)"$/, '$1').replaceAll('""','"').trim());
  if (fields(lines.shift()).join(';').toLowerCase() !== healthHeader.toLowerCase()) throw new Error('Нужен CSV по шаблону Атлета с разделителем «точка с запятой»');
  const existing = new Map(labs.map(r => [r.date + r.key, r]));
  for (const row of measures) {
    for (const [key] of BODY_INPUTS) if (num(row[key]) > 0) existing.set(row.date + key, {value:num(row[key])});
  }
  const days = new Map(), added = [], preview = [];
  let duplicates = 0;
  lines.forEach((line,i) => {
    if (!line.trim()) return;
    try {
      const parts = fields(line);
      if (parts.length !== 6) throw new Error('Ожидается 6 столбцов');
      const [rawDate, name, unit, value, low, high] = parts;
      if (!value && !low && !high && !rawDate) return;
      const date = rawDate.replace(/^(\d\d)\.(\d\d)\.(\d{4})$/, '$3-$2-$1');
      checkHealthDate(date, today);
      const item = healthCatalog.find(([id,label]) => [id, label.toLowerCase()].includes(name.toLowerCase()));
      if (!item) throw new Error('Неизвестный показатель');
      const [key,label] = item;
      const body = BODY_INPUTS.includes(item);
      const row = body ? {date, key, unit, value:healthNumber(value)} : labFromFields({date,key,unit,value,low,high},today);
      if (body && (low || high || unit !== item[2] || row.value <= 0 || row.value > item[3])) throw new Error('Проверьте замер, единицу и пустые границы');
      const id = date + key, prior = existing.get(id);
      if (prior) {
        if (prior.value !== row.value || (!body && (prior.unit !== unit || prior.low !== row.low || prior.high !== row.high)))
          throw new Error('Уже есть другое значение или границы за эту дату. Исправьте вручную');
        duplicates++;
        return;
      }
      existing.set(id, row);
      if (body) {
        if (!days.has(date)) days.set(date, { date, values:{} });
        days.get(date).values[key] = row.value;
      } else added.push(row);
      preview.push({...row, label});
    } catch (e) { throw new Error(`Строка ${i+2}. ${e.message}`); }
  });
  return { days:[...days.values()], added, preview, duplicates };
}
