/**
 * Cloudflare Worker, KV binding: STEPS. Existing daily keys are preserved.
 * POST ?token=..&date=YYYY-MM-DD&steps=8500: daily total.
 * POST ?token=..&import=history, JSON {steps:{'YYYY-MM-DD':8500}}: history.
 * GET ?token=..&from=YYYY-MM-DD: merged history and newer daily uploads.
 */
export default {
  fetch(request, env) { return handle(request, env.STEPS); },
};
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Cache-Control': 'no-store',
};
async function handle(request, STEPS) {
  if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });
  const url = new URL(request.url);
  const token = url.searchParams.get('token') || '';
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(token)) return json({ error: 'token required' }, 400);
  const archiveKey = token + ':history';
  try {
    if (request.method === 'POST') {
      if (url.searchParams.get('import') === 'history') {
        const text = await request.text();
        if (text.length > 2_000_000) return json({ error: 'history too large' }, 413);
        let data;
        try { data = JSON.parse(text); } catch { return json({ error: 'invalid JSON' }, 400); }
        const entries = data?.steps;
        if (!entries || typeof entries !== 'object' || Array.isArray(entries) || !Object.keys(entries).length) {
          return json({ error: 'steps by date required' }, 400);
        }
        // Validate the complete batch before any writes. Missing is not zero.
        for (const [date, count] of Object.entries(entries)) {
          if (!validDate(date) || date > todayMsk() || !validCount(count)) return json({ error: 'invalid history row', date }, 400);
        }
        const archive = await readArchive(archiveKey, STEPS);
        const updatedAt = Date.now();
        for (const [date, steps] of Object.entries(entries)) archive[date] = { steps, updatedAt };
        // One KV write, avoiding the daily write quota for a multi-year import.
        await STEPS.put(archiveKey, JSON.stringify(archive));
        return json({ ok: true, days: Object.keys(entries).length });
      }
      const date = url.searchParams.get('date');
      const value = url.searchParams.get('steps');
      if (!validDate(date) || date > todayMsk() || value === null || !/^\d+$/.test(value) || !validCount(Number(value))) {
        return json({ error: 'date and steps required' }, 400);
      }
      const steps = Number(value);
      await STEPS.put(token + ':' + date, String(steps), { metadata: { updatedAt: Date.now() } });
      return json({ ok: true, date, steps });
    }
    if (request.method !== 'GET') return json({ error: 'method not allowed' }, 405);
    const from = url.searchParams.get('from') || '1970-01-01';
    if (!validDate(from)) return json({ error: 'invalid from date' }, 400);
    const archive = await readArchive(archiveKey, STEPS);
    const out = {};
    for (const [date, row] of Object.entries(archive)) {
      if (validDate(date) && date >= from && validCount(row.steps)) out[date] = row.steps;
    }
    const prefix = token + ':';
    let cursor;
    do {
      const page = await STEPS.list({ prefix, limit: 1000, ...(cursor ? { cursor } : {}) });
      const keys = page.keys.filter(k => {
        const date = k.name.slice(prefix.length);
        return validDate(date) && date >= from &&
          (!archive[date] || (k.metadata?.updatedAt || 0) >= archive[date].updatedAt);
      });
      for (let i = 0; i < keys.length; i += 32) {
        await Promise.all(keys.slice(i, i + 32).map(async k => {
          const value = await STEPS.get(k.name);
          if (value !== null && /^\d+$/.test(value) && validCount(Number(value))) out[k.name.slice(prefix.length)] = Number(value);
        }));
      }
      cursor = page.list_complete ? undefined : page.cursor;
      if (!page.list_complete && !cursor) throw new Error('Incomplete KV page');
    } while (cursor);
    return json(out);
  } catch {
    return json({ error: 'storage unavailable' }, 503);
  }
}
async function readArchive(key, STEPS) {
  const value = await STEPS.get(key);
  return value ? JSON.parse(value) : {};
}
function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + 'T00:00:00.000Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value;
}
function validCount(value) { return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100000; }
function todayMsk() { return new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10); }
function json(value, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });
}
