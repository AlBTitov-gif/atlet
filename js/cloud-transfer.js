const encoder = new TextEncoder();
const decoder = new TextDecoder();
function hex(bytes) { return Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2,'0')).join(''); }
async function digest(text) {
  return hex(await crypto.subtle.digest('SHA-256',encoder.encode(text)));
}
export async function fingerprints(rows) {
  const values = Object.entries(rows);
  const out = Object.create(null);
  for (let i=0;i<values.length;i+=64) {
    await Promise.all(values.slice(i,i+64).map(async ([name,row]) => {
      out[name] = await digest(JSON.stringify(row));
    }));
  }
  return out;
}

export async function openCloud(code, signal) {
  const match = /^([a-z0-9-]+\.[a-z0-9-]+\.workers\.dev)#([a-f0-9]{64})$/.exec(code);
  if (!match) throw new Error('Проверьте код подключения');
  const raw = Uint8Array.from(match[2].match(/../g), s=>parseInt(s,16));
  const key = await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
  const access = await digest('atlet-access-v1:' + match[2]);
  async function request(path, body, revision) {
    const headers = {Authorization:'Bearer ' + access};
    if (revision !== undefined) headers['If-Match'] = String(revision);
    const res = await fetch('https://' + match[1] + '/' + path, {
      method:body ? 'PUT':'GET', headers, body, signal, cache:'no-store', credentials:'omit', redirect:'error',
    });
    if (res.status === 403) throw new Error('Код доступа отклонён');
    if (res.status === 409) throw new Error('Дневник изменился на другом устройстве. Повторим автоматически.');
    if (!res.ok) throw new Error('Облако недоступно (' + res.status + ')');
    return res;
  }
  // The head starts with an encrypted directory. The directory authenticates
  // the exact order of the remaining blocks, including reused photos.
  async function upload(value) {
    const data = encoder.encode(JSON.stringify(value)), ids = [];
    for (let i=0; i<data.length; i+=768000) {
      const id = hex(crypto.getRandomValues(new Uint8Array(16)));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const cipher = await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(id)},key,data.subarray(i,i+768000));
      await request('block/'+id,new Blob([iv,cipher]));
      ids.push(id);
    }
    return ids;
  }
  async function download(ids) {
    const parts = [];
    for (const id of ids) {
      if (!/^[a-f0-9]{32}$/.test(id)) throw new Error('Некорректный блок');
      const buf = new Uint8Array(await (await request('block/'+id)).arrayBuffer());
      parts.push(await crypto.subtle.decrypt({name:'AES-GCM',iv:buf.slice(0,12),additionalData:encoder.encode(id)},key,buf.subarray(12)));
    }
    return JSON.parse(decoder.decode(await new Blob(parts).arrayBuffer()));
  }
  return {
    identity: await digest('atlet-device-v1:' + code),
    async head() { return (await request('head')).json(); },
    async read(head) {
      if (head.revision === 0) return {rows:{},media:{}};
      const index = await download([head.ids[0]]);
      if (index.version !== 1 || index.revision !== head.revision) throw new Error('Проверьте версию Атлета');
      return {rows:await download(index.rows), media:index.media};
    },
    download,
    async write(revision, rows, known) {
      const data = {...rows}, media = {};
      for (const [name,value] of Object.entries(rows)) {
        if (name.startsWith('photos/') || name==='portrait' || name==='freePortrait') {
          media[name] = known[name] || await upload(value);
          delete data[name];
        }
      }
      const blocks = await upload(data);
      const index = await upload({version:1,revision:revision+1,rows:blocks,media});
      if (index.length !== 1) throw new Error('Слишком много фотографий');
      const list = [...index,...blocks,...Object.values(media).flat()];
      if (list.length > 4000) throw new Error('Достигнут лимит облачного дневника');
      const updated = await request('head',JSON.stringify(list),revision);
      return {revision:Number(await updated.text()),media};
    },
  };
}
