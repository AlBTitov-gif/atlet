/* ============================================================
   Service worker: офлайн-работа приложения
   ============================================================ */
const VERSION = 'atlet-v2.17.12';
const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './css/components.css',
  './css/session.css',
  './css/library.css',
  './css/programs.css',
  './css/journal.css',
  './assets/calendar-sports.webp',
  './assets/muscle-closeups.webp',
  './css/progress.css',
  './css/character.css',
  './css/original.css',
  './assets/licenses/Apache-2.0.txt',
  './assets/licenses/CC0-1.0.txt',
  './js/character.js',
  './js/cloud-records.js',
  './js/cloud-transfer.js',
  './js/cloud-sync.js',
  './js/measurements.js',
  './js/health.js',
  './js/views/health.js',
  './js/character/assets.js',
  './js/character/profile-fit.js',
  './assets/character/grooming.webp',
  './assets/character/headwear.webp',
  './assets/character/woman-tanga-0.webp',
  './assets/character/woman-tanga-1.webp',
  './assets/character/woman-tanga-2.webp',
  './assets/character/woman-tanga-3.webp',
  './assets/character/woman-tanga-4.webp',
  './assets/character/woman-hair.webp',
  './assets/character/woman-accessories.webp',
  './assets/character/woman-tanga-zones-0.webp',
  './assets/character/woman-tanga-zones-1.webp',
  './assets/character/woman-tanga-zones-2.webp',
  './assets/character/woman-tanga-zones-3.webp',
  './assets/character/woman-tanga-zones-4.webp',
  './js/views/original-figure.js',
  './js/character/original-look.js',
  './js/character/women.js',
  './js/character/original.js',
  './js/character/original-editor.js',
  './js/character/original-contours.js',
  './js/character/original-colors.js',
  './js/character/original-style.js',
  './js/character/original-canvas.js',
  './js/character/original-gestures.js',
  './js/main.js',
  './js/app-update.js?v=2.17.12',
  './js/utils.js',
  './js/store.js',
  './js/photos.js',
  './js/activity.js',
  './js/periods.js',
  './js/anatomy-regions.js',
  './js/icons.js',
  './js/muscles.js',
  './js/steps.js',
  './js/stepsync.js',
  './js/lockscreen.js',
  './js/system-timer.js',
  './js/views/system-timer.js',
  './js/analytics.js',
  './js/exercises.js',
  './js/templates.js',
  './js/timer.js',
  './js/exercise-rest.js',
  './js/views/exercise-rest.js',
  './js/session.js',
  './js/ui.js',
  './js/importer.js',
  './js/sports.js',
  './js/body-map.js',
  './js/anatomy.js',
  './js/anatomy360.js',
  './js/views/sport.js',
  './js/seed.js',
  './js/views/today.js',
  './js/views/session.js',
  './js/views/summary.js',
  './js/views/programs.js',
  './js/views/journal.js',
  './js/views/calendar-activity.js',
  './js/views/muscle-chart.js',
  './js/views/progress.js',
  './js/views/profile.js',
  './js/views/exercises.js',
  './js/views/exercise-muscles.js',
  './js/views/picker.js',
  './js/views/group-picker.js',
  './js/views/measure.js',
  './js/views/import.js',
  './icons/icon.svg',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
];

// The original eight anatomy views remain available offline, including each
// independent muscle mask.
for (let i=0;i<8;i++) {
  const angle=String(i*45).padStart(3,'0');
  for(const name of ['body.webp','arms_lo.png','arms_up.png','legs_lo.png','legs_up.png',
    'shoulders.png','back.png','chest.png','glutes.png','core.png']) {
    CORE.push(`./assets/anatomy/${angle}-${name}`);
  }
}

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(VERSION)
      // Новый набор не должен наследовать старые ответы из HTTP-кэша.
      .then((c) => c.addAll(CORE.map(path => new Request(new URL(path, self.registration.scope), { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('atlet-v') && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // навигация: сеть, при офлайне — кэш
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then((res) => {
          if (!res.ok) throw new Error('Navigation ' + res.status);
          const copy = res.clone();
          // Отдельный standalone-файл не подменяет офлайн-страницу приложения.
          if (url.pathname === new URL('./', self.registration.scope).pathname || url.pathname === new URL('./index.html', self.registration.scope).pathname) {
            e.waitUntil(caches.open(VERSION).then((c) => c.put('./index.html', copy)));
          }
          return res;
        })
        .catch(() => caches.open(VERSION).then(async c => await c.match('./index.html') || await c.match('./')))
    );
    return;
  }

  // Все модули берутся из одного установленного набора. Фоновая замена
  // отдельных JS-файлов раньше смешивала экраны разных версий.
  e.respondWith(
    caches.open(VERSION).then(async c => {
      const cached = await c.match(req);
      if (cached) return cached;
      const res = await fetch(req, { cache: 'no-cache' });
      if (res.ok) e.waitUntil(c.put(req, res.clone()));
      return res;
    })
  );
});

