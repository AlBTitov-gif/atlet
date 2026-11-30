/**
 * Приёмник шагов для приложения «Атлет»
 * --------------------------------------
 * Зачем: iPhone не даёт сайтам читать «Здоровье». Поэтому Команда
 * отправляет шаги сюда, а приложение забирает их отсюда.
 *
 * Как развернуть (бесплатно, 5 минут):
 * 1. Зарегистрируйтесь на https://dash.cloudflare.com (бесплатный план).
 * 2. Workers & Pages → Create → Worker → назовите, например, atlet-steps.
 * 3. Нажмите Edit code, вставьте этот файл целиком, Deploy.
 * 4. Создайте KV-хранилище: Workers & Pages → KV → Create namespace
 *    (имя: ATLET_STEPS). Затем в настройках воркера:
 *    Settings → Variables → KV Namespace Bindings → Variable name: STEPS,
 *    выбрать созданное хранилище. Deploy.
 * 5. Адрес воркера будет вида: https://atlet-steps.ВАШ.workers.dev
 *    Этот адрес вставьте в приложении: Профиль → Автоматические шаги.
 *
 * Как отправлять шаги с iPhone (Команды → Автоматизация, 23:00):
 *  1) «Получить образцы здоровья» → Шаги → за сегодня
 *  2) «Вычислить статистику» → Сумма
 *  3) «Получить содержимое URL»:
 *       URL:    https://atlet-steps.ВАШ.workers.dev/steps?token=ВАШ_КЛЮЧ&date=[Текущая дата]&steps=[Статистика]
 *       Метод:  POST
 *  4) Отключить «Спрашивать до запуска».
 *
 * Приложение при открытии само запросит: GET /steps?token=...&from=2026-11-01
 */

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'content-type',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    };
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });

    const token = (url.searchParams.get('token') || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!token) return json({ error: 'token required' }, 400, cors);

    // POST /steps?token=..&date=..&steps=..
    if (request.method === 'POST') {
      const date = normDate(url.searchParams.get('date'));
      const steps = parseInt(url.searchParams.get('steps') || '0', 10);
      if (!date || !(steps >= 0)) return json({ error: 'date/steps required' }, 400, cors);
      await env.STEPS.put(`${token}:${date}`, String(steps));
      return json({ ok: true, date, steps }, 200, cors);
    }

    // GET /steps?token=..&from=YYYY-MM-DD
    const from = normDate(url.searchParams.get('from')) || '1970-01-01';
    const prefix = `${token}:`;
    const list = await env.STEPS.list({ prefix });
    const out = {};
    for (const k of list.keys) {
      const date = k.name.slice(prefix.length);
      if (date >= from) {
        const v = await env.STEPS.get(k.name);
        out[date] = parseInt(v || '0', 10);
      }
    }
    return json(out, 200, cors);
  },
};

function normDate(v) {
  if (!v) return '';
  const m = String(v).match(/(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : '';
}

function json(obj, status, headers) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
  });
}
