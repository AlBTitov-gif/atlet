import { state, subscribe, storageStatus, defaultState, replaceState, inspectBackup, exportJSON, recoverFirstInstall } from './store.js';
import { loadPhotos, storePhotos, readImportBackup, saveImportBackup } from './photos.js';
import { ui, sheet, topSheet, refresh, toast, confirmDialog } from './ui.js';
import { presetPrograms } from './templates.js';
import { download } from './utils.js';
import { diaryRecords, recordsToDiary, mergeDiary } from './cloud-records.js';
import { openCloud, fingerprints } from './cloud-transfer.js';
import { LAB_TESTS, checkLab } from './health.js';

const cloudKey = 'atlet.cloud.v1';
let statusText = 'Не подключено', busy = false, changeNumber = 0, pending, controller, conflictInfo;
let lastCheck = -1;
function deviceCode() { try { return localStorage.getItem(cloudKey); } catch { return null; } }
function showStatus(message) {
  statusText = message;
  for (const el of document.querySelectorAll('[data-cloud-status]')) el.textContent = message;
}
function sameMap(a,b) {
  return Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k => a[k] === b[k]);
}
function available() {
  const panel = topSheet();
  return !state.session && !document.querySelector('[data-original-editor]') &&
    (!panel || panel.el.id === 'cloud-panel') && !['program-edit','session'].includes(ui.view);
}

export function startCloud() {
  if (deviceCode()) showStatus('Ожидание сети');
  subscribe(type => {
    if (type !== 'change') return;
    changeNumber++;
    if (!deviceCode()) return;
    clearTimeout(pending);
    pending = setTimeout(() => runCloud(), 1700);
  });
  const resume = () => { if (!document.hidden) runCloud(); };
  window.addEventListener('online',resume);
  document.addEventListener('visibilitychange',resume);
  setInterval(resume,45000);
  recoverFirstInstall().then(changed => {
    if (changed && ui.view === 'progress' && !topSheet()) refresh();
    resume();
  });
}

export function disconnectCloud() {
  controller?.abort();
  try { localStorage.removeItem(cloudKey); } catch {}
  lastCheck = -1;
  conflictInfo = null;
  showStatus('Не подключено');
}

async function runCloud(choice, expected) {
  const code = deviceCode();
  if (!code || busy || (conflictInfo && !choice)) return;
  if (!available()) { showStatus('После завершения ввода или тренировки'); return; }
  busy = true;
  controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 180000);
  try {
    if (storageStatus.error || navigator.onLine === false) throw new Error('Ожидание сохранения или сети');
    const signal = controller.signal;
    const remote = await openCloud(code,signal);
    const head = await remote.head();
    const meta = await readImportBackup('cloud-meta');
    const base = meta?.identity === remote.identity ? meta : null;
    if (base && head.revision < base.revision) throw new Error('В облаке более старая версия. Обмен остановлен.');
    if (expected && (expected.revision !== head.revision || expected.number !== changeNumber)) {
      conflictInfo = null;
      throw new Error('Записи изменились. Повторите проверку.');
    }
    const number = changeNumber;
    if (base && head.revision === base.revision && lastCheck === number) {
      showStatus('Проверено в ' + new Date().toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}));
      return;
    }
    const check = () => {
      if (number !== changeNumber || signal.aborted || deviceCode() !== code || !available())
        throw new Error('Изменения в процессе. Повторим автоматически.');
    };
    await loadPhotos();
    check();
    const raw = exportJSON();
    const local = inspectBackup(raw);
    const here = diaryRecords(local);
    const localHash = await fingerprints(here);
    const unchanged = base && base.revision === head.revision;
    const other = unchanged ? {rows:{},media:base.media} : await remote.read(head);
    const known = {...other.media};
    if (!unchanged) {
      for (const [k,ids] of Object.entries(other.media)) {
        const reusable = base && base.hash[k] === localHash[k] && localHash[k] && JSON.stringify(base.media[k]) === JSON.stringify(ids);
        other.rows[k] = reusable ? here[k] : await remote.download(ids);
      }
    }
    const thereHash = unchanged ? base.hash : await fingerprints(other.rows);
    const defaults = base ? {} : await fingerprints(diaryRecords({...defaultState(),programs:presetPrograms()}));
    const {merged,conflicts} = mergeDiary(base?.hash,localHash,thereHash,defaults,choice);
    check();
    if (conflicts.length) {
      // Retain only what is needed for the local comparison, never the entire
      // diary or photo archive. A changed revision invalidates these choices.
      const labs = conflicts.filter(key => key.startsWith('labs/')).map(key => ({
        key, local:here[key], cloud:other.rows[key] && checkLab(other.rows[key]),
      }));
      conflictInfo = {revision:head.revision, number, conflicts, labs};
      showStatus('Нужен выбор версии · ' + conflicts.length);
      if (topSheet()?.el.id === 'cloud-panel') { topSheet().close(); cloudSheet(); }
      else toast('Выберите версию в разделе «Синхронизация»','info',5000);
      return;
    }
    conflictInfo = null;
    const rows = Object.create(null);
    for (const [k,h] of Object.entries(merged)) {
      rows[k] = localHash[k] === h ? here[k] : other.rows[k];
      if (thereHash[k] !== h) delete known[k];
    }
    const pull = !sameMap(localHash,merged);
    const push = !sameMap(thereHash,merged);
    let next;
    if (pull) {
      next = inspectBackup(JSON.stringify(recordsToDiary(local,rows)));
      // A separate snapshot is retained before resolving divergent versions.
      if (choice || !base) await saveImportBackup(raw,'before-cloud');
    }
    let revision = head.revision, media = other.media;
    if (push) {
      check();
      showStatus('Отправка изменений…');
      ({revision,media} = await remote.write(head.revision,rows,known));
    }
    if (pull) {
      check();
      const portraits = ['portrait','freePortrait'].filter(key=>next[key]);
      const images = next.photos.concat(portraits.map(key => next[key]));
      const metadata = await storePhotos(images.filter(p=>!localHash['photos/'+p.id] || merged['photos/'+p.id] !== localHash['photos/'+p.id]));
      const stored = new Map(metadata.map(p=>[p.id,p]));
      next.photos = next.photos.map(p=>stored.get(p.id) || state.photos.find(item=>item.id===p.id));
      for (const k of portraits) next[k] = {id:next[k].id};
      check();
      delete next.app;
      delete next.exportedAt;
      const y = window.scrollY;
      replaceState(next);
      refresh();
      window.scrollTo(0,y);
    }
    const settled = pull ? changeNumber : number;
    if (push || pull || !base || !unchanged) await saveImportBackup({identity:remote.identity,hash:merged,media,revision},'cloud-meta');
    lastCheck = settled;
    showStatus('Проверено в ' + new Date().toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}));
  } catch (error) {
    if (deviceCode() === code) showStatus(error.name === 'TypeError' || error.name === 'AbortError' ? 'Нет связи. Повторим автоматически.' : error.message);
  } finally { clearTimeout(timeout); busy = false; }
}

function labChoiceText(row) {
  if (!row) return 'удалено';
  if (row.unit === 'текст') return row.value;
  const number = n => String(n).replace('.', ',');
  const bounds = [row.low == null ? '' : 'от ' + number(row.low), row.high == null ? '' : 'до ' + number(row.high)].filter(Boolean);
  return number(row.value) + ' ' + row.unit + ' · ' + (bounds.join(' ') || 'без границ');
}

function showLabChoices(container, conflict, apply) {
  const choices = new Map();
  apply.disabled = true;
  function group(title, keys, local, cloud) {
    const box = document.createElement('fieldset');
    box.style.cssText = 'min-width:0;margin:10px 0;padding:10px;border:1px solid var(--line);border-radius:12px;overflow-wrap:anywhere';
    const heading = document.createElement('legend');
    heading.textContent = title;
    box.append(heading);
    const name = 'version-' + container.childElementCount;
    for (const [source, text] of [['local',local],['cloud',cloud]]) {
      const label = document.createElement('label');
      label.style.cssText = 'display:flex;gap:10px;align-items:center;min-height:44px';
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = name;
      radio.value = source;
      radio.style.cssText = 'appearance:auto;accent-color:var(--accent);flex:none;width:18px;height:18px';
      radio.onchange = () => {
        for (const key of keys) choices.set(key,source);
        apply.disabled = choices.size !== conflict.conflicts.length;
      };
      label.append(radio,document.createTextNode(text));
      box.append(label);
    }
    container.append(box);
  }
  for (const {key,local,cloud} of conflict.labs) {
    const row = local || cloud;
    const title = LAB_TESTS.find(t => t[0] === row.key)[1] + ' · ' + row.date.split('-').reverse().join('.');
    group(title, [key], 'Здесь — ' + labChoiceText(local), 'В облаке — ' + labChoiceText(cloud));
  }
  const other = conflict.conflicts.filter(key => !key.startsWith('labs/'));
  if (other.length) group('Остальные спорные записи', other, 'С этого устройства', 'Из облака');
  return choices;
}

export function cloudSheet() {
  const paired = !!deviceCode();
  const conflict = conflictInfo;
  const panel = sheet({id:'cloud-panel',title:'Синхронизация',body:`
    <div style="display:grid;gap:14px;line-height:1.45">
      <strong data-cloud-status role="status" style="overflow-wrap:anywhere"></strong>
      <p class="sub">Дневник, программы, замеры тела, результаты анализов, шаги, цели, профиль и фото с портретами передаются в зашифрованном виде. При подключении объединится и прежняя история анализов. Изменения и удаления передаются между устройствами. Таймер и текущая тренировка остаются на устройстве.</p>
      ${!paired ? `<label>Код подключения<input type="password" class="input" style="margin-top:8px;width:100%" autocomplete="off" autocapitalize="off" spellcheck="false" data-code></label>
        <p class="tiny">Используйте код из настройки личного облака на обоих устройствах. Не передавайте код другим людям.</p>
        <button class="btn btn--primary" data-connect>Подключить и объединить данные</button>` :
        `${conflict ? `<p>Выберите, какие версии спорных записей сохранить. Остальные изменения объединятся. Сохраним копию этого устройства перед заменой.</p>
        <div class="sub" data-conflicts></div>
        ${conflict.labs.length ? '<div data-lab-choices></div><button class="btn btn--primary" data-resolve>Применить выбор</button>' :
          '<button class="btn btn--primary" data-choice="cloud">Взять из облака</button><button class="btn btn--soft" data-choice="local">Оставить с этого устройства</button>'}` :
        '<button class="btn btn--primary" data-now>Синхронизировать сейчас</button>'}
        <button class="btn btn--outline" data-disconnect>Отключить на этом устройстве</button>`}
      <button class="link" data-recovery hidden>Скачать копию до объединения</button>
    </div>`});
  const get = selector => panel.el.querySelector(selector);
  showStatus(statusText);
  readImportBackup('before-cloud').then(text => {
    if (!text || !panel.el.isConnected) return;
    const recovery = get('[data-recovery]');
    recovery.hidden = false;
    recovery.onclick = () => download('atlet-before-cloud.json',text);
  }).catch(()=>{});
  if (!paired) {
    get('[data-connect]').onclick = async () => {
      const code = get('[data-code]').value.trim();
      try {
        showStatus('Проверка кода…');
        const cloud = await openCloud(code,AbortSignal.timeout(20000));
        await cloud.head();
        if (!panel.el.isConnected) return;
        localStorage.setItem(cloudKey,code);
        panel.close(); cloudSheet(); runCloud();
      } catch { showStatus('Не удалось подключиться. Проверьте код и интернет.'); }
    };
  } else {
    if (conflict) {
      const labels = {workouts:'Тренировки',measurements:'Замеры',settings:'Профиль и цели',photos:'Фото',steps:'Шаги',programs:'Программы',customExercises:'Упражнения',active:'Выбор программы',portrait:'Портрет',freePortrait:'Свободный портрет'};
      labels.labs = 'Результаты анализов';
      get('[data-conflicts]').textContent = [...new Set(conflict.conflicts.map(k=>labels[k.split('/')[0]]))].join(', ');
      const resolve = async choice => {
        if (!await confirmDialog({title:'Применить выбранную версию?',text:'Изменятся спорные записи на всех подключённых устройствах.',ok:'Применить'})) return;
        panel.close();
        await runCloud(choice,conflict);
        cloudSheet();
      };
      if (conflict.labs.length) {
        const apply = get('[data-resolve]');
        const choices = showLabChoices(get('[data-lab-choices]'),conflict,apply);
        apply.onclick = () => resolve(choices);
      } else {
        for (const b of panel.el.querySelectorAll('[data-choice]')) b.onclick = () => resolve(b.dataset.choice);
      }
    } else get('[data-now]').onclick = () => runCloud();
    get('[data-disconnect]').onclick = () => { disconnectCloud(); panel.close(); refresh(); };
  }
}
export function refreshCloudLabel() { showStatus(statusText); }
