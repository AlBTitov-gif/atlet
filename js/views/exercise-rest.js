import { state, save } from '../store.js';
import { restFor, restValue } from '../exercise-rest.js';
import { exerciseName } from '../analytics.js';
import { icon } from '../icons.js';
import { fmtDuration, escapeHtml } from '../utils.js';
import { sheet, ui } from '../ui.js';

function restLabel(value) {
  return value === 'off' ? 'Выкл.' : fmtDuration(value);
}

export function restButton(item, scope, position = '') {
  const name = escapeHtml(exerciseName(item.exerciseId));
  const value = restLabel(restFor(item, state.settings));
  return `<button class="chip exercise-rest" data-action="exercise-rest" data-scope="${scope}"
    data-position="${escapeHtml(position)}" aria-label="Таймер отдыха · ${name} · ${value}">
    ${icon('timer', 15)} ${scope === 'exercise' ? 'Таймер отдыха' : 'Отдых'} <strong>${value}</strong>
  </button>`;
}

export function editExerciseRest(button) {
  const { scope, position } = button.dataset;
  const [di, ii] = position.split(':').map(Number);
  const item = scope === 'session'
    ? state.session?.workout.items.find(it => it.id === position)
    : scope === 'program'
      ? state.programs.find(p => p.id === ui.params.id)?.days[di]?.items[ii]
      : { exerciseId: ui.params.id };
  if (!item) return;
  const profile = state.settings;
  const id = item.exerciseId;
  const library = scope === 'exercise';
  const field = scope === 'session' ? 'sessionRest' : 'rest';
  const current = restValue(library ? profile.exerciseRest?.[id] : item[field]);
  const inherited = library ? restFor(item, { restSec: profile.restSec })
    : restFor({ ...item, [field]: null }, profile);
  const source = library ? 'Как в профиле'
    : scope === 'session' && restValue(item.rest) !== null ? 'Как в программе' : 'Как в упражнении';
  const hint = {
    exercise: 'Для свободных тренировок и программ, где выбран отдых «Как в упражнении».',
    program: 'Только для этого упражнения в выбранном дне программы.',
    session: 'Только в текущей тренировке, начиная со следующего подхода.',
  }[scope];
  const presets = [30, 45, 60, 90, 120, 180];
  const active = restFor(item, profile);
  const dialog = sheet({
    title: 'Таймер отдыха',
    sub: exerciseName(id),
    body: `<p class="sub">${hint}</p>
      ${profile.autoTimer === false ? '<p class="hint-box">Автостарт таймера выключен в профиле.</p>' : ''}
      <div class="rest-options">
        ${presets.map(sec => `<button class="chip" data-rest-choice="${sec}">${fmtDuration(sec)}</button>`).join('')}
      </div>
      <label class="field"><span class="field__label">Своё время, от 10 до 900 секунд</span>
        <input class="input" type="number" inputmode="numeric" min="10" max="900" step="1"
          data-rest-seconds value="${active === 'off' ? '' : active}"></label>
      <div class="chip-row rest-modes">
        <button class="chip" data-rest-choice="inherit">${source} · ${restLabel(inherited)}</button>
        <button class="chip" data-rest-choice="off">Без таймера</button>
      </div>`,
    foot: '<button class="btn btn--soft" data-close>Отмена</button><button class="btn btn--primary" data-save-rest>Сохранить</button>',
  });
  const input = dialog.el.querySelector('[data-rest-seconds]');
  const choices = dialog.el.querySelectorAll('[data-rest-choice]');
  let selected;
  function selectRest(choice) {
    selected = choice;
    for (const chip of choices) {
      const on = chip.dataset.restChoice === choice;
      chip.classList.toggle('is-on', on);
      chip.setAttribute('aria-pressed', String(on));
    }
  }
  selectRest(String(current ?? 'inherit'));
  for (const chip of choices) chip.addEventListener('click', () => {
    const choice = chip.dataset.restChoice;
    selectRest(choice);
    const value = choice === 'inherit' ? inherited : choice;
    input.value = value === 'off' ? '' : value;
  });
  input.addEventListener('input', () => selectRest(input.value));
  dialog.el.querySelector('[data-save-rest]').addEventListener('click', () => {
    const value = selected === 'inherit' ? null : selected === 'off' ? 'off' : input.valueAsNumber;
    if (typeof value === 'number' && (!Number.isInteger(value) || value < 10 || value > 900)) {
      input.required = true;
      input.reportValidity();
      return;
    }
    const previous = profile.exerciseRest;
    if (library) {
      profile.exerciseRest = { ...previous, [id]: value };
      if (value === null) delete profile.exerciseRest[id];
    } else item[field] = value;
    if (!save({ immediate: true })) {
      if (library) profile.exerciseRest = previous;
      else item[field] = current;
      return;
    }
    dialog.close('save');
    button.outerHTML = restButton(item, scope, position);
  });
}
