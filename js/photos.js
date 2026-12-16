// Фото отделены от JSON истории. Старые встроенные фото остаются до успешной записи.
const photoCache = new Map();
let photoDatabase;

function openPhotoDatabase() {
  if (!photoDatabase) photoDatabase = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('Хранилище фото недоступно'));
    const request = indexedDB.open('atlet.photos.v1', 2);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains('photos')) request.result.createObjectStore('photos', { keyPath: 'id' });
      if (!request.result.objectStoreNames.contains('backups')) request.result.createObjectStore('backups');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Закройте другие окна Атлета и повторите'));
  }).catch(error => { photoDatabase = null; throw error; });
  return photoDatabase;
}

export async function loadPhotos() {
  const db = await openPhotoDatabase();
  await new Promise((resolve, reject) => {
    const request = db.transaction('photos').objectStore('photos').getAll();
    request.onsuccess = () => { for (const p of request.result) photoCache.set(p.id, p.data); resolve(); };
    request.onerror = () => reject(request.error);
  });
}

export async function storePhotos(photos) {
  const fresh = photos.filter(p => p.data);
  if (!fresh.length) return photos;
  const db = await openPhotoDatabase();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('photos', 'readwrite');
    for (const p of fresh) tx.objectStore('photos').put({ id: p.id, data: p.data });
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Фото не сохранены'));
  });
  for (const p of fresh) photoCache.set(p.id, p.data);
  return photos.map(({ data, ...metadata }) => metadata);
}

export function photoSource(photo) {
  const src = photo.data || photoCache.get(photo.id) || '';
  return /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=\r\n]+$/.test(src) ? src : '';
}

// Убираем только фрагмент лица. Фотографии прогресса хранятся независимо.
export async function discardPortrait(id) {
  if (!/^face_[a-z0-9_-]+$/i.test(id)) return;
  const db = await openPhotoDatabase();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('photos', 'readwrite');
    tx.objectStore('photos').delete(id);
    tx.oncomplete = resolve;
    tx.onabort = tx.onerror = () => reject(tx.error);
  });
  photoCache.delete(id);
}

export function photosForExport(photos) {
  return photos.map(p => {
    const data = photoSource(p);
    if (!data) throw new Error('Фото недоступно. Повторно откройте приложение перед экспортом.');
    return { ...p, data };
  });
}

export async function saveImportBackup(json) {
  const db = await openPhotoDatabase();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('backups', 'readwrite');
    tx.objectStore('backups').put(json, 'before-import');
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Не удалось создать копию перед импортом'));
  });
}

export async function readImportBackup() {
  const db = await openPhotoDatabase();
  return new Promise((resolve, reject) => {
    const req = db.transaction('backups').objectStore('backups').get('before-import');
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

export async function clearPhotoStorage() {
  const db = await openPhotoDatabase();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(['photos', 'backups'], 'readwrite');
    tx.objectStore('photos').clear();
    tx.objectStore('backups').clear();
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Не удалось очистить хранилище фото'));
  });
  photoCache.clear();
}
