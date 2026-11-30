/* ============================================================
   Экран блокировки для таймера отдыха.
   iOS не даёт сайту рисовать «живой» виджет на локскрине, поэтому:
   1) показываем уведомление с временем окончания;
   2) играем тишину — это держит приложение живым в фоне (иначе
      таймер замирает), и заодно даёт карточку «Сейчас играет»
      с обратным отсчётом на экране блокировки.
   ============================================================ */

const SILENT_WAV =
  'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';

let audio = null;
let tickHandler = null;

function fmtLeft(sec) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function fmtClock(ts) {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function ensureAudio() {
  if (audio) return audio;
  try {
    audio = new Audio(SILENT_WAV);
    audio.loop = true;
    audio.volume = 0.01;
    audio.setAttribute('playsinline', '');
    audio.preload = 'auto';
  } catch {
    audio = null;
  }
  return audio;
}

export function lockScreenSupported() {
  return typeof navigator !== 'undefined' && 'mediaSession' in navigator;
}

/** Запрос разрешения на уведомления (нужен жест пользователя) */
export async function askNotifyPermission() {
  try {
    if (!('Notification' in window)) return false;
    if (Notification.permission === 'granted') return true;
    if (Notification.permission === 'denied') return false;
    const res = await Notification.requestPermission();
    return res === 'granted';
  } catch {
    return false;
  }
}

function notify(title, body, tag = 'atlet-rest') {
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted') return null;
    const n = new Notification(title, { body, tag, silent: true, badge: 'icons/icon-192.png' });
    n.onclick = () => {
      try {
        window.focus();
      } catch {}
    };
    return n;
  } catch {
    return null;
  }
}

/**
 * Включает «экран блокировки» на время отдыха.
 * @param {{total:number, endsAt:number, label?:string, getRemaining:()=>number}} opts
 */
export function lockScreenStart(opts) {
  const { total, endsAt, label, getRemaining } = opts;
  // уведомление со временем окончания
  const titleTxt = label ? `Отдых · ${label}` : 'Отдых';
  if (opts.allowNotify !== false) {
    notify(`${titleTxt} — ${fmtLeft(total)}`, `Закончится в ${fmtClock(endsAt)}`, 'atlet-rest-start');
  }

  // тишина в фоне + карточка на локскрине
  const a = ensureAudio();
  if (a) {
    a.play().catch(() => {});
  }
  updateLockScreen(total, endsAt, getRemaining);
  if (tickHandler) clearInterval(tickHandler);
  tickHandler = setInterval(() => updateLockScreen(total, endsAt, getRemaining), 1000);
}

function updateLockScreen(total, endsAt, getRemaining) {
  try {
    if (!('mediaSession' in navigator)) return;
    const left = getRemaining();
    const title = `Отдых ${fmtLeft(left)}`;
    if (!navigator.mediaSession.metadata) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title,
        artist: `до ${fmtClock(endsAt)}`,
        album: 'Атлет',
        artwork: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
      });
    } else {
      navigator.mediaSession.metadata.title = title;
      navigator.mediaSession.metadata.artist = `до ${fmtClock(endsAt)}`;
    }
    if (navigator.mediaSession.setPositionState) {
      navigator.mediaSession.setPositionState({
        duration: Math.max(1, total),
        playbackRate: 1,
        position: Math.max(0, Math.min(total, total - left)),
      });
    }
    // кнопки на локскрине
    if (!navigator.mediaSession._atletHooked) {
      navigator.mediaSession._atletHooked = true;
      navigator.mediaSession.setActionHandler?.('pause', () => document.dispatchEvent(new CustomEvent('rest:pause')));
      navigator.mediaSession.setActionHandler?.('play', () => document.dispatchEvent(new CustomEvent('rest:resume')));
    }
  } catch {}
}

export function lockScreenStop(finished = false, allowNotify = true) {
  if (tickHandler) clearInterval(tickHandler);
  tickHandler = null;
  try {
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.playbackState = 'none';
    }
  } catch {}
  try {
    audio?.pause();
    if (audio) audio.currentTime = 0;
  } catch {}
  if (finished && allowNotify) notify('Отдых закончен 💪', 'Пора делать следующий подход', 'atlet-rest-done');
}
