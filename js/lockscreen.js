/* Уведомления веб-таймера. Никаких аудиодорожек и Media Session.
 * Страница не умеет планировать системный сигнал после её приостановки.
 * Надёжный отсчёт на экране блокировки передаётся приложению «Часы».
 */
export async function askNotifyPermission() {
  try {
    if (!('Notification' in window)) return false;
    if (Notification.permission === 'granted') return true;
    if (Notification.permission === 'denied') return false;
    return await Notification.requestPermission() === 'granted';
  } catch { return false; }
}

async function notify(title, body, tag, silent) {
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const registration = await navigator.serviceWorker?.getRegistration?.();
    if (registration?.showNotification) {
      await registration.showNotification(title, { body, tag, silent, icon: './icons/icon-192.png' });
    } else {
      // Desktop fallback. На iPhone уведомления выводит service worker.
      const n = new Notification(title, { body, tag, silent });
      n.onclick = () => window.focus();
    }
  } catch { /* Запрет уведомлений не должен останавливать отсчёт. */ }
}

// Веб-страница не создаёт ложную карточку «Сейчас играет» или
// статичное уведомление, выдаваемое за живой обратный отсчёт.
export function lockScreenStart() {}

export function lockScreenStop(finished = false, allowNotify = false) {
  if (finished && allowNotify && document.hidden) return notify('Отдых закончен 💪', 'Пора делать следующий подход', 'atlet-rest-done', false);
}
