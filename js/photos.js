import { validSideFit } from './character/profile-fit.js';
// Фото отделены от JSON истории. Старые встроенные фото остаются до успешной записи.
const photoCache = new Map();
const faceFits = new Map();
export function validPortraitFit(fit) {
  if (!fit || typeof fit.tone !== 'string' || !/^#[a-f0-9]{6}$/i.test(fit.tone)) return false;
  if(fit.side!==undefined && !validSideFit(fit.side)) return false;
  const p = fit.points;
  if (!Array.isArray(p) || p.length !== 478*3) return false;
  for(let i=0;i<p.length;i++) {
    if(!Number.isFinite(p[i]) || (i%3===2 ? Math.abs(p[i])>=2 : p[i]<-.15 || p[i]>1.15)) return false;
  }
  return p[454*3]-p[234*3]>.14 && p[152*3+1]-p[10*3+1]>.22 && p[473*3]-p[468*3]>.05;
}

function cachePhoto(p) {
  photoCache.set(p.id,p.data);
  if (validPortraitFit(p.fit)) faceFits.set(p.id,p.fit);
  else faceFits.delete(p.id);
}

export function storedPortrait(metadata) {
  if (!metadata?.id) return null;
  const data = photoSource(metadata);
  return data ? {data,fit:faceFits.get(metadata.id)} : null;
}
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

// A large gallery may still be loading when the editor opens. Read these
// two records directly before taking the editor's original snapshots.
export async function loadSavedPortraits(...metadata) {
  const ids=metadata.map(p=>p?.id).filter(id=>id && !photoCache.has(id));
  if(!ids.length) return;
  const db=await openPhotoDatabase();
  const photos=db.transaction('photos').objectStore('photos');
  await Promise.all(ids.map(id=>new Promise((resolve,reject)=>{
    const request=photos.get(id);
    request.onsuccess=()=>{
      if(request.result) cachePhoto(request.result);
      resolve();
    };
    request.onerror=()=>reject(request.error);
  })));
}

export async function loadPhotos() {
  const db = await openPhotoDatabase();
  await new Promise((resolve, reject) => {
    const request = db.transaction('photos').objectStore('photos').getAll();
    request.onsuccess = () => { for (const p of request.result) cachePhoto(p); resolve(); };
    request.onerror = () => reject(request.error);
  });
}

export async function storePhotos(photos) {
  const fresh = photos.filter(p => p.data);
  if (!fresh.length) return photos;
  const db = await openPhotoDatabase();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('photos', 'readwrite');
    for (const p of fresh) tx.objectStore('photos').put({ id:p.id, data:p.data, fit:p.fit });
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Фото не сохранены'));
  });
  for (const p of fresh) cachePhoto(p);
  return photos.map(({ data, fit, ...metadata }) => metadata);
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
  faceFits.delete(id);
}

export function photosForExport(photos) {
  return photos.map(p => {
    const data = photoSource(p);
    if (!data) throw new Error('Фото недоступно. Повторно откройте приложение перед экспортом.');
    return { ...p, data };
  });
}

export async function saveImportBackup(json, slot = 'before-import') {
  const db = await openPhotoDatabase();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('backups', 'readwrite');
    tx.objectStore('backups').put(json, slot);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Не удалось создать копию перед импортом'));
  });
}

export async function readImportBackup(slot = 'before-import') {
  const db = await openPhotoDatabase();
  return new Promise((resolve, reject) => {
    const req = db.transaction('backups').objectStore('backups').get(slot);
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
  faceFits.clear();
}
