// One private diary per deployment. Only opaque encrypted chunks reach storage.
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, If-Match',
  'Cache-Control': 'no-store',
};
function reply(status, body = null) { return new Response(body, { status, headers: cors }); }
export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return reply(204);
    if (!env.ACCESS || req.headers.get('Authorization') !== 'Bearer ' + env.ACCESS) return reply(403);
    const id = env.DIARY.idFromName('private-diary');
    return env.DIARY.get(id).fetch(req);
  },
};

export class Diary {
  constructor(ctx) {
    this.storage = ctx.storage;
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS blocks (id TEXT PRIMARY KEY, bytes BLOB NOT NULL, stamp INTEGER)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS info (id INTEGER PRIMARY KEY, revision INTEGER, manifest TEXT)');
  }
  head() {
    return this.sql.exec('SELECT * FROM info WHERE id=1').toArray()[0] || {revision:0,manifest:'[]'};
  }
  async fetch(req) {
    const path = new URL(req.url).pathname;
    const block = /^\/block\/([a-f0-9]{32})$/.exec(path)?.[1];
    if (req.method === 'GET') {
      if (path === '/head') {
        const {revision,manifest} = this.head();
        return reply(200, JSON.stringify({revision, ids:JSON.parse(manifest)}));
      }
      if (!block) return reply(404);
      const row = this.sql.exec('SELECT bytes FROM blocks WHERE id=?', block).toArray()[0];
      return row ? reply(200, row.bytes) : reply(404);
    }
    if (req.method !== 'PUT') return reply(405);
    if (Number(req.headers.get('content-length')) > 900000) return reply(413);
    const data = await req.arrayBuffer();
    if (data.byteLength > 900000) return reply(413);
    if (block) {
      if (data.byteLength < 28) return reply(400);
      this.sql.exec('INSERT OR IGNORE INTO blocks VALUES(?,?,?)',block,data,Date.now());
      return reply(204);
    }
    if (path !== '/head') return reply(404);
    const ids = JSON.parse(new TextDecoder().decode(data));
    if (!Array.isArray(ids) || !ids.length || ids.length>4000 || ids.some(id => !/^[a-f0-9]{32}$/.test(id))) return reply(400);
    return this.storage.transactionSync(() => {
      const current = this.head();
      if (String(current.revision) !== req.headers.get('If-Match')) return reply(409);
      const manifest = JSON.stringify(ids);
      const missing = this.sql.exec('SELECT value FROM json_each(?) WHERE value NOT IN (SELECT id FROM blocks) LIMIT 1',manifest).toArray();
      if (missing.length) return reply(409);
      this.sql.exec('INSERT OR REPLACE INTO info VALUES(1,?,?)',current.revision+1,manifest);
      // Keep concurrent uploads for a day; a stale writer must retry with a new head.
      this.sql.exec('DELETE FROM blocks WHERE stamp < ? AND id NOT IN (SELECT value FROM json_each(?))',Date.now()-86400000,manifest);
      return reply(200, String(current.revision+1));
    });
  }
}
