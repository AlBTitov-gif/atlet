// Static asset access for both the PWA and file:// standalone build.
// Only fixed filenames from the renderer are accepted. User photos never use this path.
const characterAssets = new Map();

export function characterImageUrl(name) {
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error('Недопустимая текстура');
  const inline=document.getElementById('character-asset-'+name+'.webp');
  if(inline) return 'data:image/webp;base64,'+inline.textContent;
  return new URL('assets/character/'+name+'.webp',document.baseURI).href;
}

function characterAsset(name, binary) {
  if (!/^[a-z0-9-]+\.(bin|webp)$/.test(name)) throw new Error('Недопустимый ресурс персонажа');
  if (characterAssets.has(name)) return characterAssets.get(name);
  const promise = (async () => {
    if (binary) {
      const inline = document.getElementById('character-asset-' + name);
      if (inline) {
        const bytes = atob(inline.textContent);
        const data = new Uint8Array(bytes.length);
        for (let i = 0; i < bytes.length; i++) data[i] = bytes.charCodeAt(i);
        return data.buffer;
      }
      const response = await fetch('assets/character/' + name);
      if (!response.ok) throw new Error('Не загружены данные 3D-модели');
      return response.arrayBuffer();
    }
    const image = new Image();
    image.src = characterImageUrl(name.slice(0,-5));
    await image.decode();
    return image;
  })();
  promise.catch(() => characterAssets.delete(name));
  characterAssets.set(name, promise);
  return promise;
}

export function characterBinary(name) { return characterAsset(name + '.bin', true); }
export function characterTexture(name) { return characterAsset(name + '.webp', false); }

export function readGeometry(buffer) {
  const size = new DataView(buffer).getUint32(0, true);
  const {info, fields} = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,4,size)));
  const types = {uint16:Uint16Array, int16:Int16Array, uint8:Uint8Array, int8:Int8Array};
  const geometry = {info};
  let offset = (size + 7) & ~3;
  for (const [key,[type,length]] of Object.entries(fields)) {
    const values = new types[type](buffer,offset,length);
    geometry[key] = values;
    offset += (values.byteLength + 3) & ~3;
  }
  return geometry;
}

const geometryCache = new WeakMap();
export async function characterGeometry(name) {
  const bytes = await characterBinary(name);
  if (!geometryCache.has(bytes)) geometryCache.set(bytes,readGeometry(bytes));
  return geometryCache.get(bytes);
}
