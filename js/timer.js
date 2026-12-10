/* ============================================================
   Таймер отдыха: фон, звук, вибрация, уведомление, экран не гаснет
   ============================================================ */
import { lockScreenStart, lockScreenStop } from './lockscreen.js';
import { DEFAULT_TIMER_SHORTCUT, launchSystemTimer } from './system-timer.js';
import { fmtDuration, haptic } from './utils.js';

const TKEY = 'atlet.timer.v1';

class RestTimer {
  constructor() {
    this.total = 90;
    this.remaining = 90;
    this.running = false;
    this.startedAt = 0;
    this.endsAt = 0;
    this.pausedLeft = 0;
    this.listeners = new Set();
    this._raf = null;
    this._lastShown = -1;
    this._done = false;
    this._audioCtx = null;
    this._wake = null;
    this.external = false;
    this._pendingStart = null;
  }

  on(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(type) {
    for (const fn of [...this.listeners]) {
      try {
        fn(type, this);
      } catch (e) {
        console.error(e);
      }
    }
  }

  start(seconds, opts = {}) {
    if (!Number.isFinite(Number(seconds))) return false;
    if (this.external) {
      this._pendingStart = { seconds, opts };
      this.emit('system-active'); return false;
    }
    if (settings.engine === 'iphone' && !settings.shortcutReady) {
      this.emit('setup-required'); return false;
    }
    this.stopLoop();
    this._pendingStart = null;
    this.total = Math.max(5, Math.round(seconds));
    this.remaining = this.total;
    this.startedAt = Date.now();
    this.endsAt = this.startedAt + this.total * 1000;
    this.running = true;
    this._done = false;
    this._lastShown = -1;
    this.label = opts.label || '';
    this.title = opts.title || '';
    this.pausedLeft = 0;
    this.external = settings.engine === 'iphone';
    if (this.external) {
      try { launchSystemTimer(this.total, settings.shortcutName); }
      catch (error) {
        this.external = false; this.running = false; this.remaining = 0;
        this.clearSaved(); this.emit('setup-required'); return false;
      }
      this.releaseWake();
      this.save(); this.emit('start'); return this;
    }
    this.save();
    this.requestWake();
    // Разрешаем будущий короткий сигнал в пользовательском жесте.
    // При старте нет звука, тихой дорожки или карточки медиаплеера.
    if (settings.sound) this.audioCtx();
    this.startLoop();
    try {
      lockScreenStart({
        allowNotify: !!settings.notify,
        total: this.total,
        endsAt: this.endsAt,
        label: this.label,
        getRemaining: () => (this.running ? Math.max(0, (this.endsAt - Date.now()) / 1000) : this.remaining),
      });
    } catch (e) { console.error(e); }
    this.emit('start');
    return this;
  }

  pause() {
    if (this.external) { this.emit('system-active'); return false; }
    if (!this.running) return;
    this.pausedLeft = Math.max(0, (this.endsAt - Date.now()) / 1000);
    if (this.pausedLeft <= 0) return this.finish();
    this.remaining = this.pausedLeft;
    this.running = false;
    this.save();
    this.stopLoop();
    this.releaseWake();
    try { lockScreenStop(false); } catch {}
    this.emit('pause');
  }

  resume() {
    if (this.external) { this.emit('system-active'); return false; }
    if (this.running || this.remaining <= 0) return;
    if (settings.engine === 'iphone') return this.start(this.remaining, { label: this.label, title: this.title });
    this.endsAt = Date.now() + this.remaining * 1000;
    this.running = true;
    this.pausedLeft = 0;
    this._done = false;
    this.save();
    this.requestWake();
    if (settings.sound) this.audioCtx();
    lockScreenStart({ allowNotify: settings.notify, endsAt: this.endsAt, label: this.label });
    this.startLoop();
    this.emit('resume');
  }

  add(seconds) {
    if (this.external) { this.emit('system-active'); return false; }
    const current = this.running ? Math.max(0, (this.endsAt - Date.now()) / 1000) : this.remaining;
    const next = Math.max(0, current + seconds);
    this.remaining = next;
    this.total = Math.max(this.total, next);
    if (this.running) {
      this.endsAt = Date.now() + next * 1000;
      if (next <= 0) this.finish();
    } else {
      this.pausedLeft = next;
    }
    this.save();
    this.emit('tick');
  }

  skip() {
    if (this.external) { this.emit('system-active'); return false; }
    try { lockScreenStop(false); } catch {}
    this.running = false;
    this._done = true;
    this.remaining = 0;
    this.pausedLeft = 0;
    this.stopLoop();
    this.releaseWake();
    this.clearSaved();
    this.emit('stop');
    return true;
  }

  // Вызывается только после подтверждения пользователя. Сайт не может
  // отменить системный таймер или узнать, поставлен ли он на паузу.
  acknowledgeSystemTimerStopped() {
    if (!this.external) return false;
    const pending = this._pendingStart;
    this._pendingStart = null;
    this.external = false;
    this.skip();
    return pending ? this.start(pending.seconds, pending.opts) : true;
  }

  finish() {
    if (this.external || this._done) return;
    this._done = true;
    try { lockScreenStop(true, !!settings.notify); } catch (e) { console.error(e); }
    this.running = false;
    this.remaining = 0;
    this.pausedLeft = 0;
    this.stopLoop();
    this.save();
    this.releaseWake();
    this.alert();
    this.emit('finish');
    setTimeout(() => {
      if (!this.running) this.emit('idle');
    }, 2600);
  }

  restart() {
    this.start(this.total, { label: this.label, title: this.title });
  }

  startLoop() {
    this.stopLoop();
    if (this.external) return;
    this._raf = setInterval(() => this.tick(), 250);
    this.tick();
  }
  stopLoop() {
    if (this._raf) clearInterval(this._raf);
    this._raf = null;
  }

  tick() {
    if (this.external || !this.running) return;
    const left = Math.max(0, (this.endsAt - Date.now()) / 1000);
    this.remaining = left;
    if (left <= 0) {
      this.finish();
      return;
    }
    this.emit('tick');
  }

  get display() {
    if (this.external) return 'Часы';
    return fmtDuration(Math.ceil(this.remaining));
  }

  /* ---------- звук ---------- */
  audioCtx() {
    try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch {}
    if (!this._audioCtx) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      try {
        this._audioCtx = new C();
      } catch {
        return null;
      }
    }
    if (this._audioCtx.state === 'suspended') this._audioCtx.resume().catch(() => {});
    return this._audioCtx;
  }

  beep(freq = 880, dur = 0.13, when = 0, vol = 0.16, type = 'sine') {
    const ctx = this.audioCtx();
    if (!ctx) return;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  /* характерный сигнал окончания отдыха: три ноты вверх + повтор */
  chime() {
    if (!settings.sound) return;
    try {
      for (const delay of [0, 0.85]) {
        this.beep(784, 0.16, delay, 0.2, 'triangle');
        this.beep(988, 0.16, delay + 0.17, 0.2, 'triangle');
        this.beep(1319, 0.42, delay + 0.34, 0.24, 'triangle');
        this.beep(1319, 0.42, delay + 0.34, 0.12, 'sine');
      }
    } catch {}
  }

  alert() {
    const s = settings;
    if (s.vibrate) {
      try {
        if (navigator.vibrate) navigator.vibrate([160, 90, 160, 90, 240]);
      } catch {}
    }
    haptic('heavy');
    if (s.sound) {
      try {
        this.chime();
      } catch {}
    }
  }

  /* ---------- wake lock ---------- */
  async requestWake() {
    if (this.external || !settings.keepAwake) return;
    try {
      if ('wakeLock' in navigator && !this._wake) {
        this._wake = await navigator.wakeLock.request('screen');
        this._wake.addEventListener?.('release', () => {
          this._wake = null;
        });
      }
    } catch {}
  }
  releaseWake() {
    try {
      this._wake?.release?.();
    } catch {}
    this._wake = null;
  }

  /* ---------- сохранение ---------- */
  save() {
    try {
      localStorage.setItem(
        TKEY,
        JSON.stringify({
          total: this.total,
          running: this.running,
          external: this.external,
          endsAt: this.endsAt,
          paused: this.pausedLeft,
          label: this.label || '',
          title: this.title || '',
          at: Date.now(),
        })
      );
    } catch {}
  }
  clearSaved() {
    try {
      localStorage.removeItem(TKEY);
    } catch {}
  }
  restore() {
    try {
      const raw = localStorage.getItem(TKEY);
      if (!raw) return false;
      const d = JSON.parse(raw);
      this.total = d.total || 90;
      this.label = d.label || '';
      this.title = d.title || '';
      this._done = false;
      this.external = !!d.external;
      if (d.external) {
        this.external = true; this.running = true;
        this.remaining = this.total;
        this.stopLoop(); this.emit('start'); return true;
      }
      if (d.running && d.endsAt) {
        const left = (d.endsAt - Date.now()) / 1000;
        if (left > 0) {
          this.endsAt = d.endsAt;
          this.remaining = left;
          this.running = true;
          this.startLoop();
          this.requestWake();
          return true;
        }
      }
      // истёк в фоне — покажем «готово»
      if (d.running) {
        this.remaining = 0;
        this.running = false;
        this._done = true;
        this.emit('finish');
        this.clearSaved();
        return false;
      }
      this.external = false;
      this.running = false;
      this.pausedLeft = Math.max(0, Number(d.paused) || 0);
      this.remaining = this.pausedLeft;
      this.emit('tick');
      return this.remaining > 0;
    } catch {}
    return false;
  }
}

/* доступ к настройкам без циклического импорта */
export const settings = { sound: true, vibrate: true, notify: false, keepAwake: true, autoTimer: true,
  engine: 'web', shortcutName: DEFAULT_TIMER_SHORTCUT, shortcutReady: false, restSec: 90 };
export function applySettings(s) {
  if (!s) return;
  settings.sound = s.sound !== false;
  settings.vibrate = s.vibrate !== false;
  settings.notify = !!s.notify;
  settings.keepAwake = s.keepAwake !== false;
  settings.autoTimer = s.autoTimer !== false;
  settings.restSec = Math.max(5, Math.round(Number(s.restSec) || 90));
  settings.engine = s.restEngine === 'iphone' ? 'iphone' : 'web';
  settings.shortcutName = s.restShortcutName || DEFAULT_TIMER_SHORTCUT;
  settings.shortcutReady = s.restShortcutReady === true;
}

export const restTimer = new RestTimer();

/* при возврате на вкладку — пересчитываем */
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    restTimer.tick();
    if (restTimer.running) restTimer.requestWake();
  }
});
