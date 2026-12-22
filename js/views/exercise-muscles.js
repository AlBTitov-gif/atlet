import { exerciseMuscles, MUSCLE_LABEL } from '../muscles.js';
import { anatomyImage } from '../anatomy-regions.js';
import { escapeHtml } from '../utils.js';

// Контуры в координатах двух фотографий 480 × 800. Левая и правая
// стороны позы немного отличаются, поэтому обводим их отдельно.
const projections = {
  front: {
    shoulders: `M127 201 C124 177 138 147 165 144 Q180 141 189 150
      C173 159 168 177 162 194 Q142 195 128 207 Z
      M348 201 C350 177 337 149 311 145 Q296 141 287 150
      C302 159 307 177 312 194 Q332 195 347 207 Z`,
    chest: `M167 192 C170 175 176 161 191 152 Q211 143 234 155
      C238 163 237 186 235 196 C232 213 211 221 192 219
      Q174 217 167 192 Z
      M308 192 C305 175 300 161 285 152 Q265 143 242 155
      C238 163 239 186 241 196 C244 213 265 221 284 219
      Q302 217 308 192 Z`,
    biceps: `M159 197 C168 214 155 245 137 261 Q126 270 116 256
      C111 248 116 230 123 217 Q134 200 159 197 Z
      M315 197 C306 214 319 245 337 261 Q348 270 358 256
      C363 248 358 230 351 217 Q340 200 315 197 Z`,
    forearms: `M110 248 Q118 272 137 266 C133 284 128 302 114 319
      C99 334 89 347 79 363 Q69 362 57 352 C72 329 77 304 83 286
      Q91 265 110 248 Z
      M364 248 Q356 272 337 266 C342 285 347 304 360 319
      C375 334 385 347 395 363 Q405 362 417 352 C402 329 397 304 390 286
      Q383 265 364 248 Z`,
    core: `M169 210 C185 230 222 221 238 206 C254 221 291 230 306 210
      C312 233 295 251 295 273 C295 291 301 302 296 319
      Q239 344 180 319 C177 302 180 291 180 273 C180 251 163 233 169 210 Z`,
    quads: `M155 425 Q192 432 233 435 C226 462 217 473 215 493
      C208 523 197 520 191 504 C184 485 173 483 165 495
      C158 483 153 448 155 425 Z
      M242 435 Q283 432 319 425 C321 448 316 483 309 495
      C301 483 290 485 283 504 C277 520 266 523 259 493
      C255 473 246 462 242 435 Z`,
  },
  back: {
    back: `M215 117 Q240 122 265 117 C278 133 303 136 313 151
      Q320 167 314 191 C319 234 295 249 298 282
      Q301 305 298 317 Q240 320 182 317 Q179 305 182 282
      C185 249 163 234 167 191 Q160 167 167 151
      C177 136 202 133 215 117 Z`,
    triceps: `M130 200 Q144 192 161 196 C171 221 154 243 139 264
      Q123 277 112 248 C117 231 117 218 130 200 Z
      M350 200 Q336 192 319 196 C309 221 326 243 341 264
      Q357 277 368 248 C363 231 363 218 350 200 Z`,
    glutes: `M183 337 C200 331 231 330 237 346 L238 390
      C238 412 201 416 178 405 C159 395 174 351 183 337 Z
      M297 337 C280 331 249 330 243 346 L242 390
      C242 412 279 416 302 405 C321 395 306 351 297 337 Z`,
    hamstrings: `M158 430 Q195 438 235 439 C229 462 222 473 217 501
      Q211 531 204 515 C194 496 177 496 168 510 C164 485 154 464 158 430 Z
      M322 430 Q285 438 245 439 C252 462 260 473 263 501
      Q269 531 276 515 C286 496 303 496 312 510 C316 485 326 464 322 430 Z`,
    calves: `M159 555 Q166 535 182 551 Q200 534 199 568
      C203 597 205 607 191 625 C179 642 179 670 168 679
      C156 667 155 637 150 616 Q143 588 159 555 Z
      M321 555 Q314 535 298 551 Q280 534 281 568
      C277 597 275 607 289 625 C301 642 301 670 312 679
      C324 667 325 637 330 616 Q337 588 321 555 Z`,
  },
};

if (typeof document !== 'undefined' && document.documentElement?.style) {
  for (const [view, file] of [['front', '000-body.webp'], ['back', '180-body.webp']]) {
    document.documentElement.style.setProperty('--muscle-' + view, `url("${new URL(anatomyImage(file), document.baseURI).href}")`);
  }
}

export function muscleGroups(ex) {
  const entries = Object.entries(exerciseMuscles(ex)).filter(([key, weight]) => (projections.front[key] || projections.back[key]) && weight > 0);
  entries.sort((a, b) => b[1] - a[1]);
  const main = [], extra = [];
  for (const [key, weight] of entries) (weight === entries[0][1] ? main : extra).push(key);
  return { main, extra };
}

function muscleNames(keys) {
  return keys.map(key => MUSCLE_LABEL[key]).join(', ');
}

function figures(main, extra = []) {
  return ['front', 'back'].map(view => {
    const layers = [...main, ...extra].map(key => {
      const path = projections[view][key];
      if (!path) return '';
      return `<path class="muscle-zone ${main.includes(key) ? 'is-main' : 'is-extra'}" data-muscle-zone="${key}" d="${path}"/>`;
    }).join('');
    return layers ? `<span class="muscle-figure muscle-figure--${view}"><svg viewBox="0 0 480 800" preserveAspectRatio="none">${layers}</svg></span>` : '';
  }).join('');
}

// Порядок крупных планов в muscle-closeups.webp, четыре столбца и три ряда.
const musclePhotos = [
  'biceps', 'triceps', 'forearms', 'shoulders',
  'chest', 'back', 'core', 'glutes',
  'quads', 'hamstrings', 'calves', 'equipment',
];

export function musclePicture(keys) {
  const photos = keys.map(key => {
    const index = musclePhotos.indexOf(key);
    if (index < 0) return '';
    const x = (index % 4) * 100 / 3;
    const y = Math.floor(index / 4) * 50;
    const attr = key === 'equipment' ? 'data-equipment' : `data-muscle-zone="${key}"`;
    return `<span class="muscle-photo" ${attr} style="background-position:${x}% ${y}%"></span>`;
  });
  return `<span class="muscle-photos" data-count="${keys.length}">${photos.join('')}</span>`;
}

export function muscleThumb(ex, interactive = false) {
  const { main } = muscleGroups(ex);
  if (!main.length) return '';
  const label = 'Основная нагрузка — ' + muscleNames(main);
  const image = `<span class="muscle-thumb" role="img" aria-label="${label}">${musclePicture(main)}</span>`;
  if (!interactive) return image;
  return `<button type="button" class="muscle-open" data-action="exercise-muscles" data-id="${escapeHtml(ex.id)}"
    aria-label="Показать мышцы · ${escapeHtml(ex.name)} · ${label}">${image}</button>`;
}

export function musclePanel(ex) {
  const { main, extra } = muscleGroups(ex);
  if (!main.length) return '';
  return `<div class="muscle-panel">
    <div class="muscle-figures" aria-hidden="true">${figures(main, extra)}</div>
    <div class="muscle-legend">
      <div class="is-main"><span>Основная нагрузка</span>${muscleNames(main)}</div>
      ${extra.length ? `<div class="is-extra"><span>Также работают</span>${muscleNames(extra)}</div>` : ''}
      ${ex.custom || ex.id === 'sport-other' ? '<small>Примерная схема по выбранной группе</small>' : ''}
    </div>
  </div>`;
}
