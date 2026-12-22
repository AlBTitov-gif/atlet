import { state } from '../store.js';
import { addReadingDays } from '../measurements.js';
import { escapeHtml, isoDate, fmt, download } from '../utils.js';
import { sheet, toast, refresh, confirmDialog } from '../ui.js';
import { icon } from '../icons.js';
import {
  BODY_INPUTS, BODY_DERIVED, LAB_TESTS, ageInYear, bodyReadings, bmiBand, screeningGuide,
  labOverview, labStatus, labFromFields, checkedLabs, healthCsv, previewHealthCsv,
} from '../health.js';

const healthDay = date => escapeHtml(date.split('-').reverse().join('.'));
const healthValue = value => typeof value === 'string' ? escapeHtml(value) : fmt(value, 6);
const testTitle = key => LAB_TESTS.find(t => t[0] === key)[1];
const healthButton = (key, text, primary = false) => `<button class="btn btn--sm btn--${primary ? 'primary' : 'soft'}" data-health="${key}">${text}</button>`;

function labCaption(row) {
  const status = labStatus(row);
  const flag = status === 'Ниже' || status === 'Выше';
  const bounds = [row.low != null ? 'от ' + healthValue(row.low) : '', row.high != null ? 'до ' + healthValue(row.high) : ''].filter(Boolean).join(' ');
  return `<span class="${flag ? 'health-flag' : ''}">${status}${bounds ? ' · ' + bounds : ''}</span>`;
}

function healthPlot(points, compact = false) {
  if (points.length < 2) return '';
  const values = points.map(p => p.value);
  const min = Math.min(...values), max = Math.max(...values);
  const start = Date.parse(points[0].date), end = Date.parse(points.at(-1).date);
  const w = compact ? 72 : 300, h = compact ? 28 : 108;
  const coords = points.map(p => {
    const x = 4 + (w - 8) * (Date.parse(p.date) - start) / (end - start || 1);
    const y = max === min ? h / 2 : 5 + (h - 10) * (max - p.value) / (max - min);
    return [x.toFixed(2),y.toFixed(2)];
  });
  const svg = `<svg aria-hidden="true" viewBox="0 0 ${w} ${h}" width="${compact ? 72 : '100%'}" class="health-plot">
    <polyline points="${coords.map(pair => pair.join(',')).join(' ')}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
    ${coords.map(([x,y],i) => i === coords.length - 1 || (!compact && coords.length < 60) ? `<circle cx="${x}" cy="${y}" r="3" fill="currentColor"/>` : '').join('')}</svg>`;
  if (compact) return svg;
  const delta = values.at(-1) - values[0];
  return `<div class="health-trend"><div>Изменение за период <b>${delta > 0 ? '+' : ''}${healthValue(delta)} ${points[0].unit === '%' ? 'п. п.' : points[0].unit}</b></div>
    ${svg}<div class="health-pair"><span>${healthDay(points[0].date)}</span><span>${healthDay(points.at(-1).date)}</span></div></div>`;
}

function healthHistory(title, points, lab) {
  const groups = [...new Set(points.map(p => p.unit))];
  const body = groups.map(unit => {
    const rows = points.filter(p => p.unit === unit);
    return `<div class="health-content">
      ${unit === 'текст' ? '' : rows.length > 1 ? healthPlot(rows) : '<div class="health-note">Для графика нужен ещё один результат в тех же единицах.</div>'}
      ${rows.reverse().map(p => `<${lab ? 'button' : 'div'} class="health-item" ${lab ? `data-lab-date="${p.date}"` : ''}>
        <span>${healthDay(p.date)}<strong>${healthValue(p.value)} ${unit === 'текст' ? '' : unit}</strong>
        ${lab ? labCaption(p) : p.detail || ''}</span>${lab ? icon('edit', 17) : ''}
      </${lab ? 'button' : 'div'}>`).join('')}
    </div>`;
  }).join('');
  const sh = sheet({title, sub:lab ? 'Нажмите на запись для изменения' : 'История за выбранный период', body});
  for (const btn of sh.el.querySelectorAll('[data-lab-date]')) {
    btn.onclick = () => editLab(points.find(p => p.date === btn.dataset.labDate), sh);
  }
}

function guideMarkup(age, gender) {
  const rows = screeningGuide(age,gender);
  return `<details class="health-guide"><summary>Какие анализы обсудить с врачом</summary>
    ${rows.length ? `<div class="health-note">Профилактические обследования в России · 2026 год. Возраст по году рождения. Учитывайте предыдущие обследования и рекомендации врача.</div>
    ${rows.map(([name, text]) => `<p><b>${name}</b><br>${text}</p>`).join('')}
    <div class="health-note">Липидный профиль включает общий холестерин, ЛПНП, ЛПВП, ЛПОНП и триглицериды. Остальные позиции в форме доступны для записи по назначению врача.</div>
    <a target="_blank" rel="noreferrer" href="https://base.garant.ru/401414440/">Приказ № 404н</a> · <a target="_blank" rel="noreferrer" href="https://roszdravnadzor.gov.ru/spec/news/46202">Липиды по ОМС</a>` :
    age == null ? 'Укажите год рождения и проверьте пол в профиле.' : 'Список рассчитан на взрослых от 18 лет.'}
    </details>`;
}

function bodyExplanation() {
  return `<details class="health-guide"><summary>Как считаются показатели</summary>
    <p>ИМТ равен весу в килограммах, делённому на квадрат роста в метрах. Берём последний известный на дату замера рост, при его отсутствии — рост из профиля.</p>
    <p>Для взрослых считаем, на сколько процентов вес превышает ориентир при ИМТ 25. Разницу в килограммах делим на этот ориентир и умножаем на 100. Минимум — 0%. ИМТ не различает мышцы и жир. При беременности этот ориентир неприменим. <a target="_blank" rel="noreferrer" href="https://www.who.int/ru/news-room/fact-sheets/detail/obesity-and-overweight">ВОЗ об ИМТ</a></p>
    <p>Для сравнения по возрасту нужны вес и доля жира за один день. Индекс жировой массы равен ИМТ × доля жира. Для 20–79 лет ищем ближайшую медиану среди возрастных групп того же пола в <a target="_blank" rel="noreferrer" href="https://doi.org/10.1371/journal.pone.0175110">исследовании DXA, табл. 3</a>. Группы сильно перекрываются. По этому сравнению нельзя определить биологический возраст или здоровье.</p>
    <p>Весы могут давать другие результаты, чем DXA. Сравнивайте показания одного прибора. Вода, уровень висцерального жира, костная масса и возраст по весам учитываются отдельно. Костная масса с весов не показывает плотность костей.</p>
  </details>`;
}

export function renderHealth({from, to, steps, endurance, total, progressPanels}) {
  const {settings, measurements, labs} = state;
  const age = ageInYear(settings, to);
  const profile = `<button class="link health-profile" data-action="edit-profile">${age == null ? 'Указать год рождения и пол' : (settings.gender === 'f' ? 'Женщина' : 'Мужчина') + ' · ' + settings.birthYear + ' г. р.'} ${icon('edit', 14)}</button>`;
  const days = bodyReadings(measurements, settings, from, to);
  const bmi = days.findLast(p => p.bmi);
  const match = days.findLast(p => p.comparison);
  const {series, latest, flagged, checked} = labOverview(labs,from,to);
  const panels = (id, title, caption, body) => `<details class="card activity-panel health-panel" data-progress-panel="${id}" ${progressPanels.has(id) ? 'open' : ''}>
    <summary><span class="activity-panel__label">${title}</span><span class="activity-panel__pct ${id === 'health' && flagged.length ? 'health-flag' : ''}">${caption}</span></summary>
    <div class="activity-panel__body health-content">${body}</div></details>`;
  const bodySeries = new Map();
  const tiles = [...BODY_DERIVED.slice(0,2), ...BODY_INPUTS, ...BODY_DERIVED.slice(2)].map(([key,label,unit]) => {
    const points = days.filter(p => p[key] != null).map(p => ({
      date:p.date, value:Number(p[key].toFixed(BODY_DERIVED.some(d => d[0] === key) ? 2 : 6)), unit,
      detail:key === 'fmi' && p.comparison ? 'Ближайшая группа · ' + p.comparison.groups + ' лет ' + p.comparison.outside :
        key === 'bmi' ? `${fmt(p.weight,2)} кг · ${fmt(p.cm,2)} см` : '',
    }));
    if (!points.length && ['scaleAge','extraKg','fmi','waist','height','weight'].includes(key)) return '';
    bodySeries.set(key,{label,points});
    const last = points.at(-1);
    return `<button class="health-tile" ${last ? `data-body-key="${key}"` : 'data-action="open-measure"'}>
      <span>${label}</span><strong>${last ? fmt(last.value,2) : '—'} <small>${unit}</small></strong>
      ${last ? healthDay(last.date) : 'Добавить замер'}${healthPlot(points,true)}</button>`;
  }).join('');
  const ageText = match ? `<strong>${match.comparison.groups} лет</strong>Ближайшая группа по индексу жировой массы · ${healthDay(match.date)}
    ${match.comparison.outside ? `<div>${match.comparison.outside} возрастных групп</div>` : ''}` :
    age == null ? 'Укажите год рождения в профиле.' : age < 20 || age > 79 ? 'Сравнение доступно для 20–79 лет.' : 'Добавьте рост, а также вес и долю жира за один день.';
  const actions = `<div class="health-actions">${healthButton('file','Загрузить CSV')}${healthButton('template','Шаблон CSV')}</div>`;
  const bodyPanel = panels('composition','Оценка тела',bmi ? 'ИМТ ' + fmt(bmi.bmi, 1) : 'Замеры',`
    ${profile}<div class="health-actions"><button class="btn btn--sm btn--primary" data-action="open-measure">+ Замер</button>
    <button class="btn btn--sm btn--soft" data-action="measure-history">Все замеры</button></div>
    ${!bmi ? '<div class="health-note">Для ИМТ нужны рост и вес. Проверьте период, если замер был давно.</div>' : ''}
    <div class="health-callout">Возраст тела · сравнение групп<div>${ageText}</div><div class="health-note">Сравнение по составу тела не определяет биологический возраст.</div></div>
    ${bmi?.extraKg != null ? `<div class="health-note">${bmiBand(bmi)} · при росте ${fmt(bmi.cm)} см ориентир по ИМТ 25 составляет ${fmt(25 * (bmi.cm / 100) ** 2,2)} кг. Превышение рассчитано от этого веса.</div>` : ''}
    <div class="health-grid">${tiles}</div>
    ${bodyExplanation()}${actions}`);
  const resultRows = latest.sort((a,b) => Number(flagged.includes(b)) - Number(flagged.includes(a)) || b.date.localeCompare(a.date)).map(row => {
    const points = series.get(row.key).filter(p => p.unit === row.unit);
    return `<button class="health-item" data-lab-key="${row.key}"><span>${testTitle(row.key)} · ${healthDay(row.date)}
      <strong>${healthValue(row.value)} ${row.unit === 'текст' ? '' : row.unit}</strong>${labCaption(row)}</span>
      ${row.unit === 'текст' ? '' : healthPlot(points, true)}${icon('chevronRight',15)}</button>`;
  }).join('');
  const summary = checked.length ? `Вне границ бланка · ${flagged.length} из ${checked.length}` : 'Нет результатов с границами';
  const activity = steps.pct >= 100
    ? (endurance.rawPct >= 100 ? 'Обе цели активности выполнены.' : 'Цель по шагам выполнена. Кардио ниже цели.')
    : (endurance.rawPct >= 100 ? 'Цель по кардио выполнена. Шагов меньше цели.' : 'Обе цели активности пока не достигнуты.');
  const labPanel = panels('health','Оценка здоровья', flagged.length ? `Вне границ · ${flagged.length}` : latest.length ? `Анализы · ${latest.length}` : 'Анализы',`
    ${profile}
    <div class="health-callout ${flagged.length ? 'has-flags' : ''}"><b>${summary}</b>
      ${flagged.length ? `<div>${flagged.map(r => testTitle(r.key) + ' — ' + labStatus(r).toLowerCase()).join(', ')}. Обсудите результат с врачом.</div>` : ''}
      <div class="health-note">Учитываем последнее значение каждого анализа за период.</div>
      ${latest.length > checked.length ? `<div>Без оценки · ${latest.length - checked.length} (заключения или нет границ)</div>` : ''}
    </div>
    <div class="health-facts">
      <p>${bmiBand(bmi) ? bmiBand(bmi) + '. ' : ''}${activity}</p>
      <div>ИМТ <b>${bmi ? fmt(bmi.bmi) + ' · ' + healthDay(bmi.date) : 'Нет замера'}</b></div>
      <div>Шаги в день <b>${fmt(steps.avg)} · ${fmt(steps.pct,0)}% цели</b></div>
      <div>Спорт и кардио <b>${endurance.actualMinutes} мин · ${fmt(endurance.rawPct,0)}% цели*</b></div>
      <div>Все тренировки <b>${total.workouts}</b></div>
    </div>
    <div class="health-note">* Доля цели по зачётным минутам. Активность по записям дневника. Дни без записей дают 0. Выполнение целей не исключает отклонений в анализах.</div>
    ${guideMarkup(age, settings.gender)}
    ${healthButton('new','+ Добавить анализ',true)}
    ${resultRows || '<div class="health-note">За выбранный период анализов нет.</div>'}
    <div class="health-note">Сравнение по границам бланка не является диагнозом. Для динамики лучше использовать одну лабораторию. При подключении личного облака анализы и замеры синхронизируются, включая изменения и удаления. Они также входят в резервную копию.</div>
    <button class="link" data-action="cloud-sync">Синхронизация с личным облаком</button>
    ${actions}${healthButton('export','Скачать замеры и анализы за период')}`);
  return {html:bodyPanel + labPanel, mount() {
    for (const btn of document.querySelectorAll('[data-body-key]')) btn.onclick = () => {
      const {label,points} = bodySeries.get(btn.dataset.bodyKey);
      healthHistory(label,points,false);
    };
    for (const btn of document.querySelectorAll('[data-lab-key]')) btn.onclick = () => {
      const key = btn.dataset.labKey;
      healthHistory(testTitle(key),series.get(key),true);
    };
    for (const btn of document.querySelectorAll('[data-health]')) btn.onclick = () => {
      switch (btn.dataset.health) {
        case 'new': return editLab();
        case 'file': return importHealthSheet(from);
        case 'template': return download('atlet-template.csv', healthCsv([],[],true),'text/csv;charset=utf-8');
        case 'export': {
          const inPeriod = r => r.date >= from && r.date <= to;
          return download('atlet-health-' + to + '.csv',healthCsv(days,labs.filter(inPeriod)),'text/csv;charset=utf-8');
        }
      }
    };
  }};
}

function editLab(original, history) {
  const sh = sheet({
    title:original ? 'Изменить анализ' : 'Новый анализ',
    sub:'Один результат каждого вида на дату',
    body:`<div class="health-content">
      <label>Дата исследования<input class="input" type="date" data-date value="${original?.date || isoDate()}" max="${isoDate()}"></label>
      <label>Показатель<select class="input" data-test>${LAB_TESTS.map(([key,label]) => `<option value="${key}" ${original?.key === key ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
      <label>Единица из бланка<select class="input" data-unit></select></label>
      <label>Результат<input class="input" data-result maxlength="200" value="${escapeHtml(original?.value)}"></label>
      <div data-bounds><div class="health-grid">
        <label>От<input class="input" inputmode="decimal" data-low value="${escapeHtml(original?.low)}"></label>
        <label>До<input class="input" inputmode="decimal" data-high value="${escapeHtml(original?.high)}"></label>
      </div>
      <div class="health-note">Перенесите границы из вашего бланка в тех же единицах. Границы включаются в интервал. Если их нет или указано строгое неравенство, оставьте поля пустыми.</div></div>
      <div class="health-note">Проверьте единицы. При смене показателя или единицы поля результата очищаются.</div>
    </div>`,
    foot:`${original ? '<button class="btn btn--danger" data-delete-lab>Удалить</button>' : ''}<button class="btn btn--primary" data-save-lab>Сохранить</button>`,
  });
  const el = key => sh.el.querySelector('[data-' + key + ']');
  function setUnits(unit) {
    const test = LAB_TESTS.find(t => t[0] === el('test').value);
    el('unit').innerHTML = test.slice(2).map(u => `<option ${unit === u ? 'selected' : ''}>${u}</option>`).join('');
  }
  function setFields(clear) {
    const text = el('unit').value === 'текст';
    el('bounds').hidden = text;
    el('result').inputMode = text ? 'text' : 'decimal';
    el('result').placeholder = text ? 'Заключение из бланка' : 'Значение из бланка';
    if (clear) for (const key of ['result','low','high']) el(key).value = '';
  }
  setUnits(original?.unit);
  setFields(false);
  el('test').onchange = () => { setUnits(); setFields(true); };
  el('unit').onchange = () => setFields(true);
  function commit(row) {
    const next = state.labs.filter(r => r !== original);
    if (row) next.push(row);
    if (!addReadingDays([],checkedLabs(next))) return;
    sh.close();
    history?.close();
    refresh();
    toast(row ? 'Результат сохранён' : 'Результат удалён');
  }
  el('save-lab').onclick = () => {
    try {
      const field = key => el(key).value.trim();
      commit(labFromFields({ date:field('date'), key:field('test'), unit:field('unit'),
        value:field('result'), low:field('low'), high:field('high') }));
    } catch (e) { toast(e.message,'danger',4200); }
  };
  if (original) el('delete-lab').onclick = async () => {
    if (await confirmDialog({ title:'Удалить результат?', text:testTitle(original.key) + ' · ' + original.date })) commit(null);
  };
}

function importHealthSheet(from) {
  const sh = sheet({
    title:'Загрузка замеров и анализов',
    sub:'CSV · UTF-8 · до 2 МБ',
    body:`<div class="health-content"><div class="health-note">Заполните нужные строки шаблона. Для нескольких дат скопируйте строки. Укажите дату в формате ДД.ММ.ГГГГ или ГГГГ-ММ-ДД. Сохраните CSV с разделителем «точка с запятой».</div>
    <div class="health-note">Дробные числа можно записывать через запятую или точку. Для анализов границы включительны и необязательны. Для замеров и заключений оставьте их пустыми. Единицы должны совпадать с формой ввода. Висцеральный жир вносится как уровень прибора.</div>
    <input type="file" accept=".csv,text/csv" class="input" aria-label="Выбрать CSV" data-csv>
    <div data-preview aria-live="polite"></div></div>`,
    foot:'<button class="btn btn--soft" data-close>Отмена</button><button class="btn btn--primary" data-apply disabled>Загрузить</button>',
  });
  const file = sh.el.querySelector('[data-csv]');
  const preview = sh.el.querySelector('[data-preview]');
  const apply = sh.el.querySelector('[data-apply]');
  let source;
  const parse = () => previewHealthCsv(source, state.measurements, state.labs);
  file.onchange = async () => {
    apply.disabled = true;
    preview.textContent = '';
    const selected = file.files[0];
    if (!selected) return;
    try {
      if (selected.size > 2 * 1024 * 1024) throw new Error('Файл больше 2 МБ');
      const text = await selected.text();
      if (file.files[0] !== selected) return;
      source = text;
      const batch = parse();
      preview.innerHTML = `<b>Новых значений · ${batch.preview.length}</b> · повторов · ${batch.duplicates}
        ${batch.preview.some(r => r.date < from) ? '<p>Часть записей датирована раньше выбранного периода. Они сохранятся в дневнике.</p>' : ''}
        ${batch.preview.slice(0,30).map(r => `<p>${healthDay(r.date)} · ${r.label}<br><b>${healthValue(r.value)} ${r.unit === 'текст' ? '' : r.unit}</b> ${r.low != null || r.high != null ? labCaption(r) : ''}</p>`).join('')}
        ${batch.preview.length > 30 ? 'Показаны первые 30 значений' : ''}`;
      apply.disabled = !batch.preview.length;
    } catch (e) { preview.textContent = e.message; }
  };
  apply.onclick = () => {
    try {
      const batch = parse();
      if (!addReadingDays(batch.days, [...state.labs,...batch.added])) return;
      sh.close();
      refresh();
      toast('Загружено значений · ' + batch.preview.length);
    } catch (e) { toast(e.message,'danger',4500); }
  };
}
