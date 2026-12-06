// Installable / offline web app: the service worker precaches every file of the site, its list and hash are up to
// date, the manifest and its icons exist, both pages link them, and the versions agree.
const fs = require('fs'), path = require('path'), assert = require('assert');
const docs = path.join(__dirname, '..', 'docs');
(async () => {
  const b = await import(path.join(__dirname, '..', 'scripts', 'build_sw.mjs'));
  assert.strictEqual(b.current(), b.block(), 'docs/sw.js precache list is out of date: run `npm run sw`');
  const sw = fs.readFileSync(path.join(docs, 'sw.js'), 'utf8');
  const files = JSON.parse('[' + sw.match(/const FILES = \[([\s\S]*?)\];/)[1] + ']');
  for (const f of files) assert.ok(fs.existsSync(path.join(docs, f)), 'precached file missing: ' + f);
  for (const must of ['index.html', 'learn.html', 'manifest.webmanifest', 'assets/worker.js', 'assets/exact-worker.js',
    'assets/highs/highs.js', 'assets/highs/highs.wasm', 'data/custom-method-template.js', 'assets/pwa.js'])
    assert.ok(files.includes(must), 'not precached: ' + must);
  // every bundled instance is precached, so the example library works offline
  const src = fs.readFileSync(path.join(docs, 'assets', 'instances.js'), 'utf8');
  const urls = [...src.matchAll(/"url":\s*"([^"]+)"/g)].map(m => m[1]);
  assert.ok(urls.length > 100, 'instance catalogue looks empty');
  for (const u of urls) assert.ok(files.includes(u), 'instance not precached: ' + u);
  // manifest and icons
  const man = JSON.parse(fs.readFileSync(path.join(docs, 'manifest.webmanifest'), 'utf8'));
  assert.strictEqual(man.display, 'standalone');
  assert.ok(man.icons.some(i => i.sizes === '192x192') && man.icons.some(i => i.sizes === '512x512'), 'manifest needs 192 and 512 px icons');
  assert.ok(man.icons.some(i => i.purpose === 'maskable'), 'manifest needs a maskable icon');
  for (const i of man.icons) assert.ok(fs.existsSync(path.join(docs, i.src)), 'icon missing: ' + i.src);
  // store listing (PWABuilder / Microsoft Store): screenshots exist, include a wide one, and are precached; privacy page exists
  assert.ok((man.screenshots || []).some(s => s.form_factor === 'wide'), 'manifest needs a wide screenshot');
  for (const s of man.screenshots) { assert.ok(fs.existsSync(path.join(docs, s.src)), 'screenshot missing: ' + s.src); assert.ok(files.includes(s.src), 'screenshot not precached: ' + s.src); }
  assert.ok(files.includes('privacy.html'), 'privacy.html missing or not precached');
  // pages
  const version = sw.match(/const VERSION = '([^']+)'/)[1];
  for (const p of ['index.html', 'learn.html']) {
    const h = fs.readFileSync(path.join(docs, p), 'utf8');
    assert.ok(h.includes('<link rel="manifest" href="manifest.webmanifest">'), p + ' does not link the manifest');
    assert.ok(h.includes('<script src="assets/pwa.js"></script>'), p + ' does not load pwa.js');
    assert.ok(h.includes('<span class="appver">' + version + '</span>'), p + ' shows a version other than ' + version);
  }
  const cff = fs.readFileSync(path.join(__dirname, '..', 'CITATION.cff'), 'utf8');
  assert.ok(cff.includes('\nversion: ' + version + '\n'), 'CITATION.cff version differs from ' + version);
  console.log('pwa: ' + files.length + ' files precached (' + urls.length + ' instances), version ' + version + ' OK');
})().catch(e => { console.error(e.message || e); process.exit(1); });
