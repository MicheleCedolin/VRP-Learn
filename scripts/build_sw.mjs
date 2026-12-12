// Writes the precache list of docs/sw.js: every file of the site (docs/) with a content hash of the whole site.
// Run `npm run sw` after changing any file in docs/; tests/pwa.cjs fails when the list is out of date.
// Usage: node scripts/build_sw.mjs [--check] [--docs DIR]   (DIR: another copy of the site, default docs/)
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const di = process.argv.indexOf('--docs');
const root = di > 0 ? path.resolve(process.argv[di + 1]) : path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs');
const swPath = path.join(root, 'sw.js');
const SKIP = new Set(['sw.js', 'CNAME', '.nojekyll']);
const SKIP_DIRS = ['media/'];   // guide videos (several MB) load from the network, not at install

export function siteFiles() {
  const out = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith('.')) continue;
      const p = path.join(dir, e.name), rel = path.relative(root, p).split(path.sep).join('/');
      if (e.isDirectory()) walk(p); else if (!SKIP.has(rel) && !SKIP_DIRS.some(d => rel.startsWith(d))) out.push(rel);
    }
  })(root);
  return out.sort();
}

export function block() {
  const files = siteFiles(), h = crypto.createHash('sha256');
  for (const f of files) { h.update(f + '\0'); h.update(fs.readFileSync(path.join(root, f))); h.update('\0'); }
  const vrp = fs.readFileSync(path.join(root, 'assets', 'vrp.js'), 'utf8');
  const version = (vrp.match(/VERSION:\s*'([^']+)'/) || [])[1];
  if (!version) throw new Error('VERSION not found in docs/assets/vrp.js');
  return '// @@PRECACHE-BEGIN\n' +
    `const VERSION = '${version}';\nconst BUILD = '${h.digest('hex').slice(0, 12)}';\n` +
    'const FILES = [\n' + files.map(f => '  ' + JSON.stringify(f)).join(',\n') + '\n];\n' +
    '// @@PRECACHE-END';
}

export function current() {
  const m = fs.readFileSync(swPath, 'utf8').match(/\/\/ @@PRECACHE-BEGIN[\s\S]*?\/\/ @@PRECACHE-END/);
  if (!m) throw new Error('PRECACHE markers not found in docs/sw.js');
  return m[0];
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const want = block();
  if (process.argv.includes('--check')) {
    if (current() !== want) { console.error('docs/sw.js precache list is out of date: run `npm run sw`'); process.exit(1); }
    console.log('docs/sw.js precache list is up to date');
  } else {
    const sw = fs.readFileSync(swPath, 'utf8');
    fs.writeFileSync(swPath, sw.replace(current(), want));
    console.log('docs/sw.js: ' + want.split('\n').slice(1, 3).join(' ') + ' · ' + siteFiles().length + ' files');
  }
}
