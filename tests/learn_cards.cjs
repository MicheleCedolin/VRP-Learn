// Learn page cards and construction animations:
//  - construct-trace.js: the nearest-neighbour replay builds the same routes as VRP.nearestNeighbour, and both traces
//    (nearest neighbour, cheapest insertion) give feasible solutions whose events reproduce the routes;
//  - learn.html: one card per topic section, every section has an h2 with an id and a close button, every
//    data-anim of anim.js is present, and the scripts load in dependency order.
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = [path.join(__dirname, '..'), path.join(__dirname, '..', '..')].find(r => fs.existsSync(path.join(r, 'docs', 'assets', 'vrp.js')));
const V = require(path.join(root, 'docs', 'assets', 'vrp.js'));
const T = require(path.join(root, 'docs', 'assets', 'construct-trace.js'));
const html = fs.readFileSync(path.join(root, 'docs', 'learn.html'), 'utf8');
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('[ ok ] ' + name); };
const key = s => JSON.stringify(s.routes.map(r => [r.d, r.nodes]));
const CASES = [[12, 1, 7, { grid: 100, capacity: 60 }], [16, 2, 3, { grid: 100, capacity: 60 }], [50, 3, 5, {}], [80, 1, 9, { clustered: true }], [60, 2, 11, { maxDuration: 2500 }]];

test('nearest-neighbour trace builds the same routes as VRP.nearestNeighbour', () => {
  for (const [n, t, s, o] of CASES) {
    const I = V.generate(n, t, s, o);
    assert.strictEqual(key(T.nn(I)), key(V.nearestNeighbour(I)), 'n=' + n + ' t=' + t);
  }
});

test('traces are feasible and their events replay the routes', () => {
  for (const [n, t, s, o] of CASES) {
    const I = V.generate(n, t, s, o);
    const a = T.nn(I);
    assert.deepStrictEqual(V.violations(I, a), []);
    assert.strictEqual(a.events.length, I.n);
    const rs = []; a.events.forEach(e => { if (e.newRoute) rs.push({ d: e.d, nodes: [] }); rs[rs.length - 1].nodes.push(e.c); });
    assert.strictEqual(key({ routes: rs }), key(a));
    const b = T.cheapest(I);
    assert.deepStrictEqual(V.violations(I, b), []);
    assert.strictEqual(b.events.length, I.n);
    const rb = []; b.events.forEach(e => { if (e.newRoute) rb.push({ d: e.d, nodes: [] }); rb[e.route].nodes.splice(e.pos, 0, e.c); });
    assert.strictEqual(key({ routes: rb }), key(b));
    b.events.filter(e => !e.newRoute).forEach(e => {
      const D = I.D, N = I.N; assert.ok(Math.abs(D[e.prev * N + e.c] + D[e.c * N + e.next] - D[e.prev * N + e.next] - e.delta) < 1e-9);
    });
  }
});

test('multi-terminal sweep toy instance has two depots and a full trace', () => {
  const I = V.generate(16, 2, 3, { grid: 100, capacity: 60 }), tr = {};
  V.sweep(I, tr);
  assert.strictEqual(I.t, 2);
  assert.strictEqual(tr.events.length, 16);
  assert.deepStrictEqual([...new Set(tr.events.map(e => e.d))].sort(), [0, 1]);
});

test('one card per topic, each topic has an h2 id and a close button', () => {
  const secs = [...html.matchAll(/<section class="topic" data-topic="([a-z]+)">\s*<button[^>]*class="topic-close[^"]*"[^>]*>[^<]*<\/button>\s*<h2 id="([a-z]+)">/g)];
  assert.strictEqual(secs.length, 8);
  assert.strictEqual((html.match(/<section class="topic"/g) || []).length, 8);
  secs.forEach(m => assert.strictEqual(m[1], m[2]));
  const cards = [...html.matchAll(/<a role="listitem" class="tcard" href="#([a-z]+)" data-topic="([a-z]+)">/g)];
  assert.deepStrictEqual(cards.map(c => c[2]), secs.map(m => m[1]));
  cards.forEach(c => assert.strictEqual(c[1], c[2]));
  assert.ok(html.includes('id="topic-all"'));
});

test('every animation of anim.js is on the page; scripts load in order', () => {
  for (const a of ['savings', 'sweep', 'mtsweep', 'nn', 'cheapest', 'rr']) assert.ok(html.includes('data-anim="' + a + '"'), a);
  const pos = f => html.indexOf('src="assets/' + f + '"');
  for (const f of ['vrp.js', 'viz.js', 'construct-trace.js', 'anim.js', 'catalogue.js', 'learn-cards.js']) assert.ok(pos(f) > 0, f);
  assert.ok(pos('vrp.js') < pos('construct-trace.js') && pos('construct-trace.js') < pos('anim.js'));
  assert.ok(pos('catalogue.js') < pos('learn-cards.js'));
});

console.log(passed + ' learn-card tests passed');
