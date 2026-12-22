/* ============================================================
   Сборка одностраничной версии (atlet.html)
   Модули склеиваются в один скрипт: топ-уровневые объявления
   переименовываются при конфликтах, импорты разрешаются.
   Запуск: node build-standalone.mjs
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
process.chdir(root);

const read = (p) => fs.readFileSync(p, 'utf8');
const ENTRY = 'js/main.js';

/* ---------- CSS ---------- */
const cssFiles = [
  'css/app.css',
  'css/components.css',
  'css/session.css',
  'css/library.css',
  'css/programs.css',
  'css/journal.css',
  'css/progress.css',
  'css/character.css',
  'css/original.css',
];
const css = cssFiles.map((f) => `/* ${f} */\n` + read(f)).join('\n')
  .replace(/\.\.\/assets\/(calendar-sports|muscle-closeups)\.webp/g, (_, name) =>
    'data:image/webp;base64,' + fs.readFileSync(`assets/${name}.webp`).toString('base64'));

/* ---------- разбор импортов/экспортов ---------- */
const IMPORT_RE = /^import\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"];?[ \t]*$/gm;
const SIDE_EFFECT_RE = /^import\s+['"]([^'"]+)['"];?[ \t]*$/gm;
const EXPORT_LIST_RE = /^export\s*\{([\s\S]*?)\}\s*;?[ \t]*$/gm;
const DECL_RES = [
  /^(?:export\s+)?(?:async\s+)?function\s+([A-Za-z0-9_$]+)/gm,
  /^(?:export\s+)?class\s+([A-Za-z0-9_$]+)/gm,
  /^(?:export\s+)?(?:const|let|var)\s+([A-Za-z0-9_$]+)/gm,
  /^(?:export\s+)?(?:const|let|var)\s+([A-Za-z0-9_$]+(?:\s*,\s*[A-Za-z0-9_$]+)*)\s*=/gm,
];

function parseImports(src) {
  const out = [];
  let m;
  IMPORT_RE.lastIndex = 0;
  while ((m = IMPORT_RE.exec(src))) {
    let spec = m[1].trim().replace(/^type\s+/, '');
    const named = [];
    let def = null;
    const defMatch = spec.match(/^([A-Za-z0-9_$]+)\s*(?:,\s*)?/);
    if (defMatch && !spec.startsWith('{') && !spec.startsWith('*')) {
      def = defMatch[1];
      spec = spec.slice(defMatch[0].length).trim();
    }
    const braces = spec.match(/\{([\s\S]*?)\}/);
    if (braces) {
      for (const part of braces[1].split(',')) {
        const t = part.trim();
        if (!t) continue;
        const [orig, alias] = t.split(/\s+as\s+/).map((s) => s && s.trim());
        named.push({ orig: orig || alias, local: alias || orig });
      }
    }
    out.push({ source: m[2], def, named, raw: m[0] });
  }
  return out;
}

function declaredNames(src) {
  const names = new Set();
  for (const re of DECL_RES) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(src))) names.add(m[1]);
  }
  // пары вида `a, b` после const
  let m;
  const multi = /^(?:export\s+)?(?:const|let|var)\s+([A-Za-z0-9_$]+(?:\s*,\s*[A-Za-z0-9_$]+)*)\s*=/gm;
  while ((m = multi.exec(src))) {
    for (const n of m[1].split(',')) {
      const t = n.trim();
      if (t) names.add(t);
    }
  }
  return names;
}

function exportList(src) {
  const out = new Map(); // exported -> local
  let m;
  EXPORT_LIST_RE.lastIndex = 0;
  while ((m = EXPORT_LIST_RE.exec(src))) {
    for (const part of m[1].split(',')) {
      const t = part.trim();
      if (!t) continue;
      const [local, exported] = t.split(/\s+as\s+/).map((s) => s && s.trim());
      out.set(exported || local, local);
    }
  }
  return out;
}

/* ---------- граф модулей (топологический порядок) ---------- */
const visited = new Set();
const order = [];
function resolveDep(fromFile, spec) {
  if (!spec.startsWith('.')) return null;
  return path.resolve(path.dirname(fromFile), spec);
}
function visit(file) {
  file = path.resolve(file);
  if (visited.has(file)) return;
  visited.add(file);
  const src = read(file);
  const deps = [];
  let m;
  IMPORT_RE.lastIndex = 0;
  while ((m = IMPORT_RE.exec(src))) {
    const d = resolveDep(file, m[2]);
    if (d) deps.push(d);
  }
  SIDE_EFFECT_RE.lastIndex = 0;
  while ((m = SIDE_EFFECT_RE.exec(src))) {
    const d = resolveDep(file, m[1]);
    if (d) deps.push(d);
  }
  for (const d of deps) visit(d);
  order.push(file);
}
visit(ENTRY);

/* ---------- разрешение имён ---------- */
let uid = 0;
const usedGlobal = new Set();
function freshName(base) {
  let n = base.replace(/[^A-Za-z0-9_$]/g, '_') + '$' + ++uid;
  while (usedGlobal.has(n)) n = base + '$' + ++uid;
  usedGlobal.add(n);
  return n;
}

/** метаданные модулей */
const meta = new Map(); // file -> { src, imports, decls, finals:Map(orig->final), exports:Map(exported->final), defaultName }
for (const file of order) {
  const src = read(file);
  meta.set(file, {
    file,
    src,
    imports: parseImports(src),
    decls: declaredNames(src),
    finals: new Map(),
    exports: new Map(),
    defaultName: null,
  });
}

// проходим в топологическом порядке
for (const file of order) {
  const mod = meta.get(file);
  // 1) фиксируем имена объявлений
  for (const name of mod.decls) {
    if (usedGlobal.has(name)) {
      const nn = freshName(name);
      mod.finals.set(name, nn);
    } else {
      mod.finals.set(name, name);
      usedGlobal.add(name);
    }
  }
  // 2) default export
  const defRe = /^export\s+default\s+(?:async\s+)?(function|class)\s*([A-Za-z0-9_$]*)/m;
  const dm = mod.src.match(defRe);
  if (dm) {
    mod.defaultName = dm[2] || null;
    if (!mod.defaultName) {
      mod.defaultName = freshName('default');
      mod.src = mod.src.replace(defRe, `export default $1 ${mod.defaultName}`);
      mod.finals.set(mod.defaultName, mod.defaultName);
    } else if (mod.finals.has(mod.defaultName)) {
      // имя уже разрешено
    } else {
      // объявление без слова export function, но default
      mod.finals.set(mod.defaultName, mod.defaultName);
      usedGlobal.add(mod.defaultName);
    }
  }
  // 3) экспорты
  const list = exportList(mod.src);
  for (const [exported, local] of list) {
    mod.exports.set(exported, mod.finals.get(local) || local);
  }
  if (mod.defaultName) mod.exports.set('default', mod.finals.get(mod.defaultName) || mod.defaultName);
  // именованные export function/const
  const namedExportRe = /^export\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z0-9_$]+)/gm;
  let nm;
  while ((nm = namedExportRe.exec(mod.src))) {
    mod.exports.set(nm[1], mod.finals.get(nm[1]) || nm[1]);
  }
}

/* ---------- генерация кода ---------- */
function rewriteModule(mod) {
  let src = mod.src;

  // 1) удалить import-строки
  src = src.replace(IMPORT_RE, '').replace(SIDE_EFFECT_RE, '');

  // 2) заменить локальные ссылки на импортированные имена
  const importMap = new Map(); // local -> final
  for (const imp of mod.imports) {
    const target = resolveDep(mod.file, imp.source);
    if (!target || !meta.has(target)) continue;
    const tmod = meta.get(target);
    if (imp.def) {
      const exported = tmod.exports.get('default') || tmod.defaultName;
      if (exported) importMap.set(imp.def, exported);
    }
    for (const n of imp.named) {
      const exported = tmod.exports.get(n.orig) || n.orig;
      importMap.set(n.local, exported);
    }
  }
  // 3) переименование собственных объявлений
  const renameMap = new Map();
  for (const [orig, fin] of mod.finals) if (orig !== fin) renameMap.set(orig, fin);
  for (const [local, fin] of importMap) if (local !== fin) renameMap.set(local, fin);

  // 4) снять export-префиксы
  src = src.replace(/^export\s+default\s+function\s+([A-Za-z0-9_$]*)/gm, 'function $1');
  src = src.replace(/^export\s+default\s+class\s+([A-Za-z0-9_$]*)/gm, 'class $1');
  src = src.replace(/^export\s+default\s+/gm, '');
  src = src.replace(/^export\s+(async\s+function|function|const|let|var|class)\s+/gm, '$1 ');
  src = src.replace(/^export\s*\{[\s\S]*?\}\s*;?[ \t]*$/gm, '');

  // 5) применить переименования (по границам слов)
  for (const [from, to] of renameMap) {
    if (from === to) continue;
    const re = new RegExp(`(?<![A-Za-z0-9_$.])${from.replace(/\$/g, '\\$')}(?![A-Za-z0-9_$])`, 'g');
    src = src.replace(re, to);
  }

  // 6) service worker в single-file не нужен
  src = src.replace(/if \('serviceWorker' in navigator[\s\S]*?\n\}\n?/m, '');

  return `/* ===== ${path.relative(root, mod.file)} ===== */\n${src}\n`;
}

let bundle = '';
for (const file of order) bundle += rewriteModule(meta.get(file));

/* ---------- HTML ---------- */
// The standalone editor must also work as a local file, without fetch or an
// external model host. Embed only versioned render assets, never device data.
const assets = fs.readdirSync('assets/character').filter(name=>/^(?:grooming|headwear|woman-[a-z0-9-]+)\.webp$/.test(name))
  .sort().map(name=>'assets/character/'+name);
const atlas=fs.readdirSync('assets/anatomy').sort();
for(const name of atlas.filter(name=>/^\d{3}-body\.webp$/.test(name))) assets.push('assets/anatomy/'+name);
const classicMasks=atlas.filter(name=>/^\d{3}-(arms_lo|arms_up|legs_lo|legs_up|shoulders|back|chest|glutes|core)\.png$/.test(name))
  .map(name=>`--anatomy-${path.basename(name,'.png')}:url(data:image/png;base64,${fs.readFileSync('assets/anatomy/'+name).toString('base64')});`).join('\n');
const licenses=['Apache-2.0','CC0-1.0'].map(name=>
  `<script type="text/plain" id="license-${name}">${read('assets/licenses/'+name+'.txt')}</script>`
).join('\n');
const inlineCharacter = assets.map(filename=>{
  const data = fs.readFileSync(filename).toString('base64');
  return `<script type="application/octet-stream" id="character-asset-${path.basename(filename)}">${data}</script>`;
}).join('\n');
let html = read('index.html');
html = html
  .replace(/<link rel="stylesheet"[^>]*>\s*/g, '')
  .replace(/<link rel="manifest"[^>]*>\s*/g, '')
  .replace(/<script type="module" src="js\/main\.js"><\/script>/, '')
  .replace(/<script src="js\/app-update\.js[^\"]*"><\/script>/, '')
  .replace('</head>', () => `<style>\n${css}\n:root {\n${classicMasks}\n}\n</style>\n</head>`)
  .replace('</body>', () => `${licenses}\n${inlineCharacter}\n<script>\n${bundle}\n</script>\n</body>`);

const iconB64 = fs.readFileSync('icons/icon-180.png').toString('base64');
const iconData = `data:image/png;base64,${iconB64}`;
html = html
  .replace(/<link rel="apple-touch-icon"[^>]*>/, () => `<link rel="apple-touch-icon" href="${iconData}">`)
  .replace(/<link rel="icon"[^>]*>/, () => `<link rel="icon" href="${iconData}">`);

fs.writeFileSync('atlet.html', html);
console.log(`atlet.html: ${(html.length / 1024).toFixed(0)} КБ, модулей: ${order.length}`);
console.log('порядок:', order.map((f) => path.basename(f)).join(' -> '));

