import assert from 'node:assert/strict';
const memory = new Map(), intervals = new Map(), events = new Map();
let now = Date.UTC(2026, 11, 10, 9), nextId = 0, sounds = 0, contexts = 0;
const audioTypes = [], launches = [], notifications = [];
Date.now = () => now;
globalThis.localStorage = { getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, String(v)), removeItem: k => memory.delete(k) };
globalThis.setInterval = fn => { const id = ++nextId; intervals.set(id, fn); return id; };
globalThis.clearInterval = id => intervals.delete(id);
globalThis.setTimeout = () => ++nextId;
globalThis.document = { hidden: false, addEventListener: (name, fn) => events.set(name, fn) };
globalThis.Audio = class { constructor() { throw new Error('Timer must never create a media track'); } };
const audioSession = { set type(value) { audioTypes.push(value); } };
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
  userAgent: 'iPhone', audioSession,
  get mediaSession() { throw new Error('Timer must not touch the media player'); },
  serviceWorker: { getRegistration: async () => ({ showNotification: async (...args) => notifications.push(args) }) },
} });
class Context {
  constructor() { contexts++; this.state = 'running'; this.currentTime = 0; this.destination = {}; }
  createOscillator() { return { type: '', frequency: { setValueAtTime() {} }, connect(g) { return g; }, start() { sounds++; }, stop() {} }; }
  createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; }
}
globalThis.Notification = class { static permission = 'granted'; constructor() { throw new Error('Use the service worker on iPhone'); } };
globalThis.window = { AudioContext: Context, Notification, location: { assign: url => launches.push(url) } };
const { restTimer: timer, applySettings } = await import('../js/timer.js');
const { systemTimerUrl } = await import('../js/system-timer.js');
const Timer = timer.constructor;
applySettings({ sound: true, vibrate: false, notify: false, keepAwake: false, audioMode: 'lockscreen' });
timer.start(90, { label: 'Жим' });
assert.equal(sounds, 0, 'starting rest does not play audio');
assert.equal(contexts, 1);
now += 10500; timer.tick(); assert.equal(timer.remaining, 79.5);
now += 250; timer.pause(); assert.equal(timer.remaining, 79.25, 'pause samples the wall clock');
const paused = new Timer(); assert.equal(paused.restore(), true); assert.equal(paused.remaining, 79.25);
now += 5000; paused.resume(); now += 2250; paused.add(15);
assert.equal(paused.remaining, 92, '+15 uses the current deadline, not a stale UI tick');
paused.save(); paused.stopLoop(); timer.stopLoop();
const restored = new Timer(); assert.equal(restored.restore(), true); assert.equal(restored.remaining, 92);
let finishes = 0; restored.on(type => { if (type === 'finish') finishes++; });
document.hidden = true; applySettings({ sound: true, vibrate: false, notify: true, keepAwake: false });
now += 100000; restored.tick(); restored.finish(); restored.tick();
await Promise.resolve(); await Promise.resolve();
assert.equal(finishes, 1); assert.equal(sounds, 8, 'completion chime plays exactly once');
assert.equal(notifications.length, 1, 'completion notification is not duplicated');
assert.ok(audioTypes.every(x => x === 'ambient'));
assert.equal(restored.remaining, 0);
const afterFinish = new Timer(); assert.equal(afterFinish.restore(), false); assert.equal(afterFinish.remaining, 0);
document.hidden = false; restored.start(30); restored.skip(); now += 60000; restored.tick();
assert.equal(sounds, 8, 'cancelled timer never chimes later');
// An expired timer is restored as done, without a late background alarm.
memory.set('atlet.timer.v1', JSON.stringify({ total: 10, running: true, endsAt: now - 1 }));
assert.equal(new Timer().restore(), false); assert.equal(memory.has('atlet.timer.v1'), false);

const native = new Timer(); let setup = 0;
native.on(type => { if (type === 'setup-required') setup++; });
applySettings({ restEngine: 'iphone', restShortcutReady: false });
assert.equal(native.start(90), false); assert.equal(setup, 1); assert.equal(launches.length, 0);
applySettings({ restEngine: 'iphone', restShortcutReady: true, restShortcutName: 'Отдых & Атлет', sound: true });
const contextCount = contexts;
native.start(90); const url = new URL(launches[0]);
assert.equal(url.protocol, 'shortcuts:'); assert.equal(url.searchParams.get('name'), 'Отдых & Атлет');
assert.ok(launches[0].includes('%20') && !launches[0].includes('+'), 'Apple shortcut name uses encoded spaces');
assert.equal(url.searchParams.get('input'), 'text'); assert.equal(url.searchParams.get('text'), '90');
assert.equal(contexts, contextCount, 'system mode does not start an audio context');
assert.equal(native.display, 'Часы');
assert.equal(native.running, false); assert.equal(native.remaining, 0);
assert.equal(memory.has('atlet.timer.v1'), false);
const systemRestored = new Timer(); assert.equal(systemRestored.restore(), false);
assert.equal(launches.length, 1, 'reload must not relaunch the system timer');
now += 1000; native.start(60); native.start(120);
assert.equal(launches.length, 3, 'each new rest starts immediately without acknowledging the old timer');
assert.equal(new URL(launches[1]).searchParams.get('text'),'60');
assert.equal(new URL(launches[2]).searchParams.get('text'),'120');
assert.equal(contexts, contextCount);
native.skip(); assert.equal(launches.length, 3, 'local cleanup never cancels a Clock timer');
memory.set('atlet.timer.v1', JSON.stringify({ external:true, running:true, total:90 }));
assert.equal(new Timer().restore(),false); assert.equal(memory.has('atlet.timer.v1'),false);
assert.throws(() => systemTimerUrl(NaN)); assert.throws(() => systemTimerUrl(0));
assert.throws(() => systemTimerUrl(90, '')); assert.equal(new URL(systemTimerUrl(5.2)).searchParams.get('text'), '6');
console.log('PASS: no media track/session, ambient-only chime, exact deadlines, pause/resume/add/restore/cancel, one completion, iPhone handoff, setup guard and unblocked consecutive system timer starts');
