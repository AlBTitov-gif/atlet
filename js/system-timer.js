// Официальный URL-протокол «Команд». Он передаёт длительность,
// но не предоставляет сайту состояние таймера приложения «Часы».
export const DEFAULT_TIMER_SHORTCUT = 'Отдых Атлет';

export function systemTimerUrl(seconds, name = DEFAULT_TIMER_SHORTCUT) {
  const duration = Math.ceil(Number(seconds));
  const shortcut = String(name).trim();
  if (!Number.isFinite(duration) || duration < 1 || duration > 86400) throw new Error('Длительность: от 1 до 86400 секунд');
  if (!shortcut || shortcut.length > 80) throw new Error('Укажите название команды (до 80 символов)');
  // В URL-схеме Apple пробел — %20, а не form-urlencoded '+'.
  return 'shortcuts://run-shortcut?name=' + encodeURIComponent(shortcut) + '&input=text&text=' + duration;
}

export function supportsSystemTimer() {
  return typeof navigator !== 'undefined' &&
    (/iP(hone|ad|od)/.test(navigator.userAgent || '') ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
}

export function preferredRestEngine(saved) {
  if (supportsSystemTimer() && saved?.restEngineExplicit !== true) return 'iphone';
  return saved?.restEngine === 'iphone' ? 'iphone' : 'web';
}

export function launchSystemTimer(seconds, name) {
  if (!supportsSystemTimer()) throw new Error('Системный таймер запускается на iPhone или iPad');
  window.location.assign(systemTimerUrl(seconds, name));
}
