/**
 * Приёмник шагов для приложения «Атлет» (классический формат Worker).
 * POST /steps?token=..&date=YYYY-MM-DD&steps=8500  — записать шаги за день
 * GET  /steps?token=..&from=YYYY-MM-DD            — отдать все дни начиная с даты
 */

addEventListener('fetch', (event) => {
  event.respondWith(handle(event.request));
});

async function handle(request) {
  const url = new URL(request.url);
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'content-type',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  };
  if (request.method === 'OPTIONS') return new Response(null, { headers: cors });

  const token = (url.searchParams.get('token') || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (!token) return json({ error: 'token required' }, 400, cors);

  if (request.method === 'POST') {
    const date = normDate(url.searchParams.get('date'));
    const steps = parseInt(url.searchParams.get('steps') || '0', 10);
    if (!date || !(steps >= 0)) return json({ error: 'date and steps required' }, 400, cors);
    await STEPS.put(token + ':' + date, String(steps));
    return json({ ok: true, date: date, steps: steps }, 200, cors);
  }

  const from = normDate(url.searchParams.get('from')) || '1970-01-01';
  const prefix = token + ':';
  const list = await STEPS.list({ prefix: prefix, limit: 1000 });
  const out = {};
  for (const k of list.keys) {
    const date = k.name.slice(prefix.length);
    if (date >= from) {
      const v = await STEPS.get(k.name);
      out[date] = parseInt(v || '0', 10);
    }
  }
  return json(out, 200, cors);
}

function normDate(v) {
  if (!v) return '';
  const m = String(v).match(/(\d{4})-(\d{2})-(\d{2})/);
  return m ? m[1] + '-' + m[2] + '-' + m[3] : '';
}

function json(obj, status, headers) {
  const h = Object.assign({ 'content-type': 'application/json; charset=utf-8' }, headers);
  return new Response(JSON.stringify(obj), { status: status, headers: h });
}
