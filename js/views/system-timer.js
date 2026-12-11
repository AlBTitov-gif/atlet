import { state, setSettings, save } from '../store.js';
import { restTimer, applySettings } from '../timer.js';
import { DEFAULT_TIMER_SHORTCUT, launchSystemTimer, supportsSystemTimer, systemTimerUrl } from '../system-timer.js';
import { escapeHtml } from '../utils.js';
import { sheet, toast, refresh } from '../ui.js';

export function openSystemTimerSetup({ transfer = false } = {}) {
  const s = state.settings, ios = supportsSystemTimer();
  const sh = sheet({
    title: 'Таймер отдыха на iPhone',
    body: `<label class="field"><span class="field__label">Где запускать отдых</span>
      <select class="input" data-timer-engine>
        <option value="web" ${s.restEngine !== 'iphone' && !(transfer && ios) ? 'selected' : ''}>В «Атлете»</option>
        <option value="iphone" ${s.restEngine === 'iphone' || transfer && ios ? 'selected' : ''}>В системных «Часах» iPhone</option>
      </select></label>
      <p>«Часы» показывают отсчёт на экране блокировки и подают сигнал, даже когда «Атлет» свёрнут.</p>
      <details open style="margin:14px 0"><summary>Настроить один раз в «Командах»</summary>
        <ol style="padding-left:20px;line-height:1.6">
          <li>Создайте команду с названием <b>Отдых Атлет</b>.</li>
          <li>Добавьте <b>«Получить числа из входных данных»</b>. Вход — <b>«Входные данные быстрой команды»</b>.</li>
          <li>Добавьте <b>«Запустить таймер»</b>. Длительность — переменная <b>«Числа»</b>, единица — <b>секунды</b>.</li>
          <li>В «Часах» → «Таймеры» → «По окончании» выберите слышимый звук, например «Радар», вместо «Остановить воспроизведение».</li>
        </ol>
      </details>
      <label class="field"><span class="field__label">Название созданной команды</span>
        <input class="input" data-timer-shortcut maxlength="80" value="${escapeHtml(s.restShortcutName || DEFAULT_TIMER_SHORTCUT)}"></label>
      <button class="btn btn--soft btn--block" data-test-system style="margin:12px 0" ${ios ? '' : 'disabled'}>Проверить системный таймер — 5 секунд</button>
      <label class="row" style="gap:10px"><input type="checkbox" data-timer-ready ${s.restShortcutReady ? 'checked' : ''}>Команда создана, тестовый таймер прозвучал</label>
      <p class="tiny">При запуске кратко откроются «Команды». Вернитесь в «Атлет» переключением приложений. Пауза, отмена и изменение системного таймера выполняются в «Часах». После каждого выполненного подхода сразу запускается новый таймер, независимо от предыдущего. «Команды» открываются при каждом запуске; полностью фоновый запуск через этот способ недоступен.</p>
      <p class="tiny">Веб-таймер не создаёт медиадорожку и сохраняет время окончания. Если iPhone приостановит страницу, точный фоновый сигнал и отсчёт на блокировке обеспечивает режим «Часы».</p>
      ${ios ? '' : '<p class="tiny">Завершите настройку и проверьте сигнал на iPhone или iPad.</p>'}`,
    foot: '<button class="btn btn--soft" data-close>Закрыть</button><button class="btn btn--primary" data-save-system>Сохранить</button>',
  });
  const input = sh.el.querySelector('[data-timer-shortcut]'), ready = sh.el.querySelector('[data-timer-ready]');
  const engineSelect = sh.el.querySelector('[data-timer-engine]');
  const saveButton = sh.el.querySelector('[data-save-system]');
  const updateSaveLabel = () => { saveButton.textContent = engineSelect.value === 'iphone' ? 'Включить таймер iPhone' : 'Сохранить веб-таймер'; };
  engineSelect.addEventListener('change', updateSaveLabel);
  ready.addEventListener('change', () => { if (ready.checked && ios) engineSelect.value = 'iphone'; updateSaveLabel(); });
  updateSaveLabel();
  input.addEventListener('input', () => { ready.checked = false; });
  sh.el.querySelector('[data-test-system]').addEventListener('click', () => {
    try {
      systemTimerUrl(5, input.value.trim());
      if (!ios) throw new Error('Проверьте команду на iPhone');
      engineSelect.value = 'iphone'; updateSaveLabel();
      // PWA может выгрузиться при переходе в «Команды»: сохраняем выбор до перехода.
      setSettings({ restEngine: 'iphone', restEngineExplicit: true, restShortcutName: input.value.trim(), restShortcutReady: false });
      if (!save({ immediate: true })) return;
      applySettings(state.settings);
      launchSystemTimer(5, input.value.trim());
    } catch (error) { toast(error.message, 'danger'); }
  });
  sh.el.querySelector('[data-save-system]').addEventListener('click', () => {
    const engine = sh.el.querySelector('[data-timer-engine]').value, name = input.value.trim();
    try { systemTimerUrl(5, name); } catch (error) { toast(error.message, 'danger'); return; }
    if (engine === 'iphone' && (!ios || !ready.checked)) {
      toast(ios ? 'Проверьте 5-секундный таймер и подтвердите сигнал' : 'Завершите настройку на iPhone', 'info'); return;
    }
    setSettings({ restEngine: engine, restEngineExplicit: true, restShortcutName: name, restShortcutReady: ready.checked });
    if (!save({ immediate: true })) return;
    applySettings(state.settings);
    sh.close('save'); refresh();
    if (transfer && engine === 'iphone' && !restTimer.external) {
      const left = restTimer.running ? (restTimer.endsAt - Date.now()) / 1000 : restTimer.remaining;
      if (left > 0) restTimer.start(Math.ceil(left), { label: restTimer.label, title: restTimer.title });
    }
    toast(engine === 'iphone' ? 'Отдых будет запускаться в «Часах»' : 'Включён таймер в «Атлете»');
  });
  return sh;
}
