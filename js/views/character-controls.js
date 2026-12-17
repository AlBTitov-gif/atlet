import { characterOptions, characterColors, faceFeatures, figureFields, figureMeasurements, muscleDefinition, resolvedCharacter } from '../character.js';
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
const catalogue = {faceType:0, build:5, hair:10,kit:21,bottoms:25};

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
  const count=key==='hair'?4:entries.length;
  return `<fieldset class="look-options look-${key}"><legend>${title}</legend>
    ${key==='build' && c.source==='profile'?`<button class="look-link" data-auto-build aria-pressed="${c.autoBuild}">${c.autoBuild?'✓ Авто':'Авто'}</button>`:''}
    <div class="look-choices ${first!=null?'with-pictures':''}" style="--count:${count}">
    ${entries.map(([value,label],i)=>{
      const index=i+first;
      const selected=!customPortrait && c[key]===value;
      const text=key==='kit' && value==='sport' ? c.model==='f'?'Топ':'Без майки':label;
      const thumb=first==null?'':`<span class="look-pic" aria-hidden="true"
        style="background-position:${(index%5)*25}% ${Math.floor(index/5)*20}%"></span>`;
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

function currentSizes(c,profile,dates,until) {
  const sizes=figureMeasurements(c,profile);
  const known=Object.keys(profile.values).length;
  return `<div class="look-measure-actions">
      <button class="btn btn--soft" data-profile>${icon('edit',16)} Рост и вес</button>
      <button class="btn btn--soft" data-measure>${icon('plus',17)} Новый замер</button>
    </div>
    <p>${known?`Учтено ${known} из ${Object.keys(figureFields).length} параметров.`:'Замеров пока нет.'} Недостающие размеры оценены по телосложению. Нажмите на размер, чтобы увидеть его на модели. Записи в профиле и дневнике сохраняются отдельно.</p>
    ${dates.length>1?`<label class="look-date">Сравнить по дате
      <select data-until><option value="">Сейчас</option>
      ${dates.slice(1).map(d=>`<option value="${d}" ${d===until?'selected':''}>${fmtDate(d)} ${d.slice(0,4)}</option>`).join('')}
      </select></label>`:''}
    ${until?'<p class="look-note">Просмотр прошлых замеров. После сохранения используется текущая фигура.</p>':''}
    <div class="look-metrics">${Object.entries(figureFields).map(([id,[label,,,unit]])=>{
      const date=profile.dates[id];
      const origin=date==null?'Оценка':date?fmtDateShort(date)+'.'+date.slice(2,4):'Профиль';
      return `<button class="look-metric" data-mark="${id}" data-known="${date!=null}">
        <span>${label}</span><b>${fmt(sizes[id])} ${unit}</b><small>${origin}</small></button>`;
    }).join('')}</div>
    ${profile.skipped.length?`<p>Некоторые значения выходят за пределы модели. Проверьте поля «${profile.skipped.map(key=>figureFields[key][0]).join('», «')}».</p>`:''}
    <button class="look-row" data-copy-build>${icon('ruler',16)}
      <span>Перенести фигуру в «Свободно»</span>${icon('chevronRight',15)}</button>
    ${measureHelp}`;
}

function freeSizes(c) {
  const sizes=figureMeasurements(c);
  return `<p>Настраивайте фигуру независимо от профиля. Вес влияет на расчёт тех обхватов, которые вы не указали вручную.</p>
    <button class="look-link" data-reset-sizes>Вернуть размеры выбранного телосложения</button>
    ${Object.entries(figureFields).map(([id,[label,min,max,unit]])=>{
      const value=sizes[id];
      return `<div class="look-dimension" data-dimension="${id}">
        <label for="dimension-${id}">${label}, ${unit}</label>
        <input type="number" inputmode="decimal" min="${min}" max="${max}" step=".1" value="${value}" id="dimension-${id}" data-size="${id}">
        <input type="range" min="${min}" max="${max}" step=".1" value="${value}" aria-label="${label}, ${unit}" data-adjust="${id}">
        <button data-auto="${id}" ${id in c.dimensions?'':'disabled'}>Авто</button>
      </div>`;
    }).join('')}`;
}

function studioPhoto({c,record,hasMetadata,hasPhotos}) {
  const ready=!!record?.data;
  return `<div class="look-photo">
    ${ready?`<div class="look-portrait">
      <img src="${record.data}" alt="Фрагмент портрета">
      <div><b>${c.usePortrait?'Лицо с фото':'Портрет отключён'}</b>
      <button class="look-link" data-switch-face>${c.usePortrait?'Показать базовое лицо':'Применить лицо'}</button></div>
      <button class="btn btn--icon btn--soft" data-clear-face aria-label="Удалить портрет">${icon('trash',18)}</button>
    </div>`:hasMetadata?'Сохранённый портрет недоступен. <button class="look-link" data-clear-face>Убрать портрет</button>':''}
    ${ready && c.usePortrait?studioRange('likeness','Сходство с фото',c.likeness):''}
    <button class="btn btn--primary btn--block" data-file>${icon('camera',18)} ${ready?'Заменить фото':'Создать лицо по фото'}</button>
    ${hasPhotos?`<button class="btn btn--soft btn--block" data-gallery>${icon('image',18)} Из фото прогресса</button>`:''}
    <p>Выберите портрет анфас при ровном свете, без очков и фильтров. Снимок поможет передать черты и оттенки. Профиль головы достраивается приблизительно.</p>
    <p>${icon('lock',14)} Фото обрабатывается на устройстве. После сохранения фрагмент лица и его точки остаются здесь и попадают в экспорт дневника. Исходный снимок из галереи не копируется.</p>
  </div>`;
}

export function studioControls(options) {
  const {tab,profile,dates,until,record}=options;
  const c=resolvedCharacter(options.c,profile);
  const free=c.source==='free', face=!!record && c.usePortrait;
  const sizes=figureMeasurements(c,profile);
  if(tab==='photo') return studioPhoto(options);
  if(tab==='sizes') return free?freeSizes(c):currentSizes(c,profile,dates,until);
  if(tab==='hair') return swatches('hairColor',c)+choices('hair',c)+choices('beard',c);
  if(tab==='outfit') return choices('kit',c)+(c.model==='m' && c.kit==='sport'?'':swatches('shirt',c))
    +choices('bottoms',c)+swatches('shorts',c)+choices('shoes',c);
  if(tab==='face') return `<button class="look-row" data-character-tab="photo">${icon('camera',17)}
      <span>${face?'Настроить лицо с фото':'Создать лицо по фото'}</span>${icon('chevronRight',15)}</button>
    ${choices('faceType',c,face)}${swatches('eyes',c)}${choices('glasses',c)}
    <div class="look-subheading"><b>Черты лица</b><button class="look-link" data-reset-features>Сбросить</button></div>
    ${Object.entries(faceFeatures).map(([key,title])=>studioRange(key,title,c.features[key],-100)).join('')}`;
  return `${choices('model',c)}${choices('build',c)}
    <button class="look-row" data-character-tab="sizes">
      ${icon('ruler',18)}<span>${free?'Свои размеры':'Замеры профиля'}</span>
      <small>${fmt(sizes.height)} см · ${fmt(sizes.weight)} кг</small>${icon('chevronRight',15)}
    </button>
    <p>${free?'Отдельный образ со своими размерами и портретом. Данные профиля не меняются.':
      c.autoBuild?'Телосложение подбирается по вашим замерам. Можно выбрать другой вариант вручную.':
      'Модель учитывает замеры. Выбранное телосложение задаёт рельеф и недостающие размеры.'}</p>
    ${swatches('skin',c)}
    ${studioRange('definition','Рельеф мышц',muscleDefinition(c,sizes),0,100,true)}
    ${sizes.bodyfat && c.definition==null?`<p>Для рельефа учтён процент жира из замера от ${fmtDate(profile.bodyfatDate)}.</p>`:''}
    <button class="look-row" data-character-tab="photo">${icon('camera',17)}<span>${face?'Лицо с фото':'Создать лицо по фото'}</span>${icon('chevronRight',15)}</button>`;
}
