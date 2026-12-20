/* ============================================================
   Service worker: офлайн-работа приложения
   ============================================================ */
const VERSION = 'atlet-v2.17.1';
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
  './js/character/camera-controls.js',
  './js/character/crop.js',
  './js/character/detail-map.js',
  './js/character/eyewear.js',
  './js/character/face-material.js',
  './js/character/face-network.js',
  './js/character/face-relief.js',
  './js/character/face-shape.js',
  './js/character/hair-match.js',
  './js/character/hair.js',
  './js/character/load-zones.js',
  './js/character/materials.js',
  './js/character/palette.js',
  './js/character/picking.js',
  './js/character/portrait.js',
  './js/character/profile-fit.js',
  './js/character/scene.js',
  './js/character/sculpt.js',
  './js/character/session.js',
  './js/character/studio-cpu.js',
  './js/character/studio-gl.js',
  './js/character/tape.js',
  './js/character/viewer.js',
  './assets/character/ao-f.bin',
  './assets/character/ao-m.bin',
  './assets/character/bob.bin',
  './assets/character/bob.webp',
  './assets/character/body-f.bin',
  './assets/character/body-m.bin',
  './assets/character/braid.bin',
  './assets/character/braid.webp',
  './assets/character/brow.bin',
  './assets/character/brow.webp',
  './assets/character/bun.bin',
  './assets/character/bun.webp',
  './assets/character/buzz.bin',
  './assets/character/buzz.webp',
  './assets/character/catalog-f.webp',
  './assets/character/catalog-m.webp',
  './assets/character/crop.bin',
  './assets/character/crop.webp',
  './assets/character/curls.bin',
  './assets/character/curls.webp',
  './assets/character/detector.bin',
  './assets/character/eye.bin',
  './assets/character/eye.webp',
  './assets/character/hair-mask.bin',
  './assets/character/hair-refs.bin',
  './assets/character/head-f.bin',
  './assets/character/head-m.bin',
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
  './assets/character/high.webp',
  './assets/character/landmarks.bin',
  './assets/character/lash.bin',
  './assets/character/lash.webp',
  './assets/character/long.bin',
  './assets/character/long.webp',
  './assets/character/look-0.bin',
  './assets/character/look-0.webp',
  './assets/character/look-1.bin',
  './assets/character/look-1.webp',
  './assets/character/look-2.bin',
  './assets/character/look-2.webp',
  './assets/character/look-3.bin',
  './assets/character/look-3.webp',
  './assets/character/look-4.bin',
  './assets/character/look-4.webp',
  './assets/character/look-5.bin',
  './assets/character/look-5.webp',
  './assets/character/look-6.bin',
  './assets/character/look-6.webp',
  './assets/character/look-7.bin',
  './assets/character/look-7.webp',
  './assets/character/natural-f.webp',
  './assets/character/natural-m.webp',
  './assets/character/part.bin',
  './assets/character/part.webp',
  './assets/character/pixie.bin',
  './assets/character/pixie.webp',
  './assets/character/relief-f.webp',
  './assets/character/relief-m.webp',
  './assets/character/runners.bin',
  './assets/character/runners.webp',
  './assets/character/skin-f.webp',
  './assets/character/skin-m.webp',
  './assets/character/surface.bin',
  './assets/character/wave.bin',
  './assets/character/wave.webp',
  './js/views/character-portrait.js',
  './js/views/character-side.js',
  './js/views/character-controls.js',
  './js/views/character.js',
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
  './js/app-update.js?v=2.17.1',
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
  './js/views/muscle-chart.js',
  './js/views/progress.js',
  './js/views/profile.js',
  './js/views/exercises.js',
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

