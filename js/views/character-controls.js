import { validSideFit } from '../character/profile-fit.js';
import { characterOptions, characterAtlas, characterColors, faceFeatures, figureFields, figureMeasurements, bodyComposition, resolvedCharacter, strandControls } from '../character.js';
import { icon } from '../icons.js';
import { fmt,fmtDate,fmtDateShort } from '../utils.js';
import { measureHelp } from './measure.js';

export const studioTabs = {
  body:'Фигура', sizes:'Замеры', face:'Лицо', hair:'Волосы', outfit:'Форма', photo:'Фото',
};
const fieldNames = {
  model:'Модель', build:'Телосложение', skin:'Цвет кожи', hair:'Причёска', faceType:'Лицо',
  hairColor:'Цвет волос', eyes:'Цвет глаз', beard:'Борода', glasses:'Очки',
  kit:'Верх', bottoms:'Низ', shirt:'Цвет верха', shorts:'Цвет низа', shoes:'Кроссовки',
};
const {offsets:catalogue,rows:atlasRows}=characterAtlas();

export function sizeLabel(sizes,key,c,profile) {
  const known=c.source==='free'?c.dimensions:profile.values;
  const approximate=!known?.[key] || c.source==='free' && c.estimated.includes(key);
  return `${approximate?'≈':''}${fmt(sizes[key])} ${figureFields[key][3]}`;
}

export function sizeCaption(sizes,c,profile) {
  return `${sizeLabel(sizes,'height',c,profile)} · ${sizeLabel(sizes,'weight',c,profile)}`;
}

function swatches(key,c) {
  const name=fieldNames[key], colors=characterColors[key];
  const natural=key==='eyes' && !c.tintEyes;
  const sample=natural?'':c[key];
  return `<fieldset class="look-options"><legend>${name}</legend>
    ${key==='eyes'?`<button class="look-link" data-natural-eyes aria-pressed="${natural}">${natural?'✓ ':''}Исходный</button>`:''}
    <div class="look-colors">${colors.map((value,i)=>`<button data-key="${key}" data-choice="${value}"
      aria-pressed="${value===sample}" aria-label="${name}, оттенок ${i+1}" style="--swatch:${value}"></button>`).join('')}
      <label class="look-custom" style="--custom:${c[key]}" data-active="${!natural && !colors.includes(sample)}">
        <input type="color" data-color="${key}" aria-label="Свой оттенок — ${name}" value="${c[key]}">
      </label>
    </div></fieldset>`;
}

function choices(key,c,customPortrait=false) {
  const title=fieldNames[key], first=catalogue[key];
  const entries=Object.entries(characterOptions[key]);
  const count=['hair','build'].includes(key)?4:key==='beard'?3:entries.length;
  const automatic=c.autoBuild||c.followWeight;
  return `<fieldset class="look-options look-${key}"><legend>${title}</legend>
    ${key==='build'?`<button class="look-link" data-auto-build aria-pressed="${automatic}">${automatic?'✓ Авто':'Авто'}</button>`:''}
    <div class="look-choices ${first!=null?'with-pictures':''}" style="--count:${count};--atlas-height:${atlasRows*100}%">
    ${entries.map(([value,label],i)=>{
      const index=i+first;
      const selected=!customPortrait && c[key]===value;
      const text=key==='kit' && value==='sport' ? c.model==='f'?'Топ':'Без майки':label;
      const thumb=first==null?'':`<span class="look-pic" aria-hidden="true"
        style="background-position:${(index%5)*25}% ${Math.floor(index/5)*100/(atlasRows-1)}%"></span>`;
      return `<button data-key="${key}" data-choice="${value}" aria-pressed="${selected}" aria-label="${title} · ${text}">${thumb}<span>${text}</span></button>`;
    }).join('')}
    </div></fieldset>`;
}

function studioRange(key,label,value,min=0,max=100,reset=false) {
  return `<div class="look-range">
    <label><span>${label}</span>
      <input type="range" min="${min}" max="${max}" step="1" value="${value}" data-tune="${key}">
    </label>
    <output data-value="${key}">${value}${min===0?'%':''}</output>
    ${reset?`<button data-auto="${key}" class="look-link">Авто</button>`:''}
  </div>`;
}

function studioHair(c) {
  const can=strandControls(c.hair);
  const adjust=Object.values(can).some(Boolean);
  return swatches('hairColor',c)+choices('hair',c)+(adjust?`
    <div class="look-subheading"><b>Укладка</b><button class="look-link" data-reset-hair>Сбросить</button></div>
    ${can.mirror?`<button class="look-row" data-mirror-hair aria-pressed="${c.mirrorHair}">
      <span>Пробор с другой стороны</span>${c.mirrorHair?icon('check',18):'↔'}</button>`:''}
    ${can.reveal?studioRange('hairReveal','Открыть лицо',c.hairReveal):''}
    ${can.volume?studioRange('hairVolume','Объём волос',c.hairVolume):''}
    ${can.length?studioRange('hairLength','Длина волос',c.hairLength):''}
    `:'')+choices('beard',c);
}

function currentSizes(c,profile,dates,until,current,paired) {
  const sizes=figureMeasurements(c,profile);
  const known=Object.keys(profile.values).length;
  return `<div class="look-measure-actions">
      <button class="btn btn--soft" data-profile>${icon('edit',16)} Рост и вес</button>
      <button class="btn btn--soft" data-measure>${icon('plus',17)} Новый замер</button>
    </div>
    <p>${known?`Учтено ${known} из ${Object.keys(figureFields).length} параметров.`:'Замеров пока нет.'} Недостающие размеры оценены по телосложению. Коснитесь нужного места на фигуре или выберите замер ниже. Записи в профиле и дневнике сохраняются отдельно.</p>
    ${dates.length>1?`<label class="look-date">Сравнить по дате
      <select data-until><option value="">Сейчас</option>
      ${dates.slice(1).map(d=>`<option value="${d}" ${d===until?'selected':''}>${fmtDate(d)} ${d.slice(0,4)}</option>`).join('')}
      </select></label>`:''}
    ${until?`<button class="look-row look-compare" data-compare aria-pressed="${paired}">
      <span>Две фигуры в одном масштабе</span>${paired?icon('check',17):'↔'}</button>
      <p>Изменения указаны от выбранной даты до сегодняшнего дня. При сохранении используются актуальные размеры.</p>`:''}
    <div class="look-metrics">${Object.entries(figureFields).map(([id,[label,,,unit]])=>{
      const date=profile.dates[id];
      const origin=date==null?'Оценка':date?fmtDateShort(date)+'.'+date.slice(2,4):'Профиль';
      const now=current?.values?.[id], past=profile.values[id];
      const change=until && now && past?Math.round(now*10)-Math.round(past*10):0;
      return `<button class="look-metric" data-mark="${id}" data-known="${date!=null}">
        <span>${label}</span><b>${fmt(sizes[id])} ${unit}</b><small>${origin}</small>
        ${change?`<span class="look-change">Сейчас ${fmt(now)} ${unit} · ${change>0?'+':'−'}${fmt(Math.abs(change)/10)}</span>`:''}</button>`;
    }).join('')}</div>
    ${profile.skipped.length?`<p>Некоторые значения выходят за пределы модели. Проверьте поля «${profile.skipped.map(key=>figureFields[key][0]).join('», «')}».</p>`:''}
    <button class="look-row" data-copy-build>${icon('ruler',16)}
      <span>Перенести фигуру в «Свободно»</span>${icon('chevronRight',15)}</button>
    ${measureHelp}`;
}

function comparisonButton(paired) {
  return `<button class="look-row look-free-compare${paired?' is-pinned':''}" data-compare-free
      aria-label="${paired?'Вернуть исходную фигуру':'Сравнить варианты фигуры'}">
    ${icon(paired?'history':'split',17)}<span>${paired?'К исходной':'Сравнить'}</span></button>`;
}

function freeSizes(c,paired) {
  const sizes=figureMeasurements(c);
  return `<p>${paired?'Слева исходная фигура. Коснитесь нужной мерки и измените её ниже для фигуры справа. Чтобы править стрелкой на теле, выберите «Одна фигура».':
    'Коснитесь нужного места на фигуре и потяните за стрелку или введите размер ниже. Знак ≈ означает расчётный размер. Профиль не меняется.'}</p>
    ${comparisonButton(paired)}
    <button class="look-link" data-reset-sizes>Вернуть размеры выбранного телосложения</button>
    ${Object.entries(figureFields).map(([id,[label,min,max,unit]])=>{
      const value=sizes[id];
      return `<div class="look-dimension" data-dimension="${id}">
        <label for="dimension-${id}">${label}, ${unit} <span data-estimate ${c.dimensions[id] && !c.estimated.includes(id)?'hidden':''} aria-label="Расчётный размер">≈</span></label>
        <input type="number" inputmode="decimal" min="${min}" max="${max}" step=".1" value="${value}" id="dimension-${id}" data-size="${id}">
        <input type="range" min="${min}" max="${max}" step=".1" value="${value}" aria-label="${label}, ${unit}" data-adjust="${id}">
        <button data-auto="${id}" ${id in c.dimensions?'':'disabled'}>Авто</button>
      </div>`;
    }).join('')}`;
}

function faceAngles() {
  return `<div class="portrait-tools" role="group" aria-label="Ракурс лица">
    <button data-face-angle="0">Анфас</button><button data-face-angle="45">Три четверти</button>
    <button data-face-angle="90">Профиль</button>
  </div>`;
}

function studioPhoto({c,record,hasMetadata,hasPhotos}) {
  const ready=!!record?.data, calibrated=validSideFit(record?.fit?.side);
  return `<div class="look-photo">
    ${ready?`<div class="look-portrait">
      <img src="${record.data}" alt="Фрагмент портрета">
      <div><b>${c.usePortrait?'Лицо с фото':'Портрет отключён'}</b>
      <button class="look-link" data-switch-face>${c.usePortrait?'Показать базовое лицо':'Применить лицо'}</button></div>
      <button class="btn btn--icon btn--soft" data-clear-face aria-label="Удалить портрет">${icon('trash',18)}</button>
    </div>`:hasMetadata?'Сохранённый портрет недоступен. <button class="look-link" data-clear-face>Убрать портрет</button>':''}
    ${ready && c.usePortrait?`
      ${faceAngles()}
      <button class="look-shape" data-shape-only aria-pressed="${c.shapeOnly}"><i>${icon('check',15)}</i> Только 3D-форма без фото</button>
      <div class="look-side-fit">
        <button class="btn btn--soft btn--block" data-side-file>${icon('camera',18)} ${calibrated?'Заменить фото в профиль':'Добавить фото в профиль'}</button>
        ${calibrated?`<p>Профиль уточнён по второму снимку.</p>
          <button class="look-link" data-clear-side>Вернуть расчёт по одному фото</button>`:
          '<p>По фото анфас глубина лица приблизительная. Загрузите фото строго сбоку. Точки появятся автоматически, их можно поправить пальцем.</p>'}
      </div>
      ${studioRange('likeness','Сходство с фото',c.likeness)}`:''}
    <button class="btn btn--primary btn--block" data-file>${icon('camera',18)} ${ready?'Заменить фото':'Создать лицо по фото'}</button>
    <button class="btn btn--soft btn--block" data-camera>${icon('camera',18)} Сделать селфи</button>
    ${hasPhotos?`<button class="btn btn--soft btn--block" data-gallery>${icon('image',18)} Из фото прогресса</button>`:''}
    <p>Выберите портрет анфас при ровном свете, без очков и фильтров. По лицу на фото меняются форма головы, глаза, нос, губы и подбородок.</p>
    <p>${icon('lock',14)} Фото обрабатывается на устройстве. После сохранения фрагмент лица и его точки остаются здесь и попадают в экспорт дневника. От снимка сбоку сохраняются только пропорции.</p>
  </div>`;
}

export function studioControls(options) {
  const {tab,profile,dates,until,record}=options;
  const c=resolvedCharacter(options.c,profile);
  const free=c.source==='free', face=!!record && c.usePortrait;
  const sizes=figureMeasurements(c,profile);
  const shape=bodyComposition(c,sizes);
  if(tab==='photo') return studioPhoto(options);
  if(tab==='sizes') return free?freeSizes(c,options.paired):currentSizes(c,profile,dates,until,options.current,options.paired);
  if(tab==='hair') return studioHair(c);
  if(tab==='outfit') return choices('kit',c)+(c.model==='m' && c.kit==='sport'?'':swatches('shirt',c))
    +choices('bottoms',c)+swatches('shorts',c)+choices('shoes',c);
  if(tab==='face') return `<button class="look-row" data-character-tab="photo">${icon('camera',17)}
      <span>${face?'Настроить лицо с фото':'Создать лицо по фото'}</span>${icon('chevronRight',15)}</button>
    ${faceAngles()}${choices('faceType',c,face)}${swatches('eyes',c)}${choices('glasses',c)}
    <div class="look-subheading"><b>Черты лица</b><button class="look-link" data-reset-features>Сбросить</button></div>
    ${Object.entries(faceFeatures).map(([key,title])=>studioRange(key,title,c.features[key],-100)).join('')}`;
  const hasMeasurements=free || Object.keys(profile.values).length>0;
  return `${choices('model',c)}
    ${free?`<div class="look-free-actions">
      <button class="look-row" data-character-tab="sizes">
        ${icon('ruler',18)}<span>Свои размеры<small data-sizes-caption>${sizeCaption(sizes,c,profile)}</small></span>${icon('chevronRight',15)}
      </button>${comparisonButton(options.paired)}
    </div>`:`<button class="look-row" data-character-tab="sizes">
      ${icon('ruler',18)}<span>${hasMeasurements?'Замеры профиля':'Добавить замеры'}</span>
      <small data-sizes-caption>${hasMeasurements?sizeCaption(sizes,c,profile):'Рост и вес'}</small>${icon('chevronRight',15)}
    </button>`}
    ${free?`<div class="look-weight">
      <label for="look-height">Рост при том же весе</label><output data-height-reading>${fmt(sizes.height)} см</output>
      <input id="look-height" type="range" min="${figureFields.height[1]}" max="${figureFields.height[2]}" step=".1"
        value="${sizes.height}" data-stature aria-valuetext="${fmt(sizes.height)} см">
      <label for="look-weight">Вес и обхваты</label><output data-weight-reading>${fmt(sizes.weight)} кг</output>
      <input id="look-weight" type="range" min="${figureFields.weight[1]}" max="${figureFields.weight[2]}" step=".1" value="${sizes.weight}" data-reshape
        aria-valuetext="${fmt(sizes.weight)} кг">
      <small>Худее</small><small>Полнее</small>
    </div>`:''}
    ${choices('build',c)}
    <p>${free?'Первый ползунок меняет рост и пропорции при том же весе. Второй меняет вес и обхваты вместе. При выборе телосложения сохраняются рост, длина рук и ног и отдельно введённые мерки.':
      c.autoBuild?(hasMeasurements?'Режим «Авто» плавно меняет фигуру по росту и весу. Обхваты уточняют форму отдельных частей тела.':
      'Сейчас показан пример. Укажите рост и вес для подбора фигуры. Другие замеры уточнят её форму.'):
      'Выбранная основа задаёт недостающие размеры. Введённые мерки сохраняют приоритет.'}
      ${free?' Для изменения одной мерки откройте «Свои размеры». Нажмите «Сравнить», чтобы оставить исходную фигуру слева и менять правую. Сохранится выбранный вариант справа.':''}</p>
    ${swatches('skin',c)}
    ${studioRange('muscularity','Развитость мышц',shape.muscularity,0,100,true)}
    ${studioRange('bellyCurve','Выступ живота',shape.bellyCurve,0,100,true)}
    ${studioRange('definition','Рельеф мышц',shape.definition,0,100,true)}
    <p>Эти настройки меняют вид тела при заданных обхватах. Выступ живота лучше виден сбоку.</p>
    ${sizes.bodyfat && c.muscularity==null?`<p>Учтён процент жира из замера от ${fmtDate(profile.bodyfatDate)}.</p>`:''}
    <button class="look-row" data-character-tab="photo">${icon('camera',17)}<span>${face?'Лицо с фото':'Создать лицо по фото'}</span>${icon('chevronRight',15)}</button>`;
}
