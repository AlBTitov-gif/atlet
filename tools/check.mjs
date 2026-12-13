import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
function run(file) {
  const result = spawnSync(process.execPath, [file], { cwd: root, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}
for (const name of fs.readdirSync(new URL('../tests/', import.meta.url)).filter(name => name.endsWith('.mjs')).sort()) run('tests/' + name);
if (process.argv.includes('--build')) {
  run('build-standalone.mjs');
  const html = fs.readFileSync(new URL('../atlet.html', import.meta.url), 'utf8');
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  if (!scripts.length) throw new Error('Standalone script missing');
  for (const [, script] of scripts) new vm.Script(script);
  console.log('PASS: standalone syntax');
}
