/* Загружается отдельно от модулей: исправляет обновление даже тогда,
 * когда старый service worker ещё отдаёт прежний main.js. */
(() => {
  if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;
  let hadController = !!navigator.serviceWorker.controller;
  let reloading = false, registration = null, lastCheck = 0;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) { hadController = true; return; }
    if (reloading) return;
    // Активная тренировка и текущий ввод сохраняются до перезагрузки.
    const event = new Event('atlet-before-update', { cancelable: true });
    if (!window.dispatchEvent(event)) return;
    reloading = true;
    location.reload();
  });
  const check = () => {
    if (!registration || document.hidden || Date.now() - lastCheck < 60000) return;
    lastCheck = Date.now();
    registration.update().catch(() => {});
  };
  navigator.serviceWorker.register(new URL('./sw.js', document.baseURI), { updateViaCache: 'none' })
    .then(value => { registration = value; check(); })
    .catch(() => {});
  window.addEventListener('pageshow', check);
  document.addEventListener('visibilitychange', check);
})();
