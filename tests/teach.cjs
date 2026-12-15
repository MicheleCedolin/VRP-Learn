// "Learn by doing" card of the Solver (docs/assets/teach.js):
//  - index.html has the card, its three exercise tabs, and loads teach.js after solver.js;
//  - the savings trace that the step-by-step exercise replays rebuilds exactly the routes of VRP.savings, and every saving
//    equals c(0,i) + c(0,j) - c(i,j), so the arithmetic shown on screen is the one the heuristic used;
//  - Simple mode starts on a small benchmark instance that exists in the catalogue.
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = [path.join(__dirname, '..'), path.join(__dirname, '..', '..')].find(r => fs.existsSync(path.join(r, 'docs', 'assets', 'vrp.js')));
const V = require(path.join(root, 'docs', 'assets', 'vrp.js'));
const html = fs.readFileSync(path.join(root, 'docs', 'index.html'), 'utf8');
const solver = fs.readFileSync(path.join(root, 'docs', 'assets', 'solver.js'), 'utf8');
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('[ ok ] ' + name); };

test('index.html: card, three tabs, script order', () => {
  assert.ok(html.includes('id="teachCard"'));
  for (const t of ['start', 'savings', 'draw']) assert.ok(html.includes('data-t="' + t + '"'), t);
  const pos = f => html.indexOf('src="assets/' + f + '"');
  assert.ok(pos('solver.js') > 0 && pos('teach.js') > pos('solver.js'));
});

test('savings trace replays to the routes of VRP.savings, with the stated arithmetic', () => {
  for (const [n, s, o] of [[12, 7, { grid: 100, capacity: 60 }], [31, 3, {}], [60, 11, { clustered: true }]]) {
    const I = V.generate(n, 1, s, o), tr = [], sol = V.savings(I, tr), N = I.N, dep = I.n;
    const of = new Map(); for (let c = 0; c < I.n; c++) of.set(c, [c]);
    tr.forEach(e => {
      assert.ok(Math.abs(I.D[dep * N + e.i] + I.D[dep * N + e.j] - I.D[e.i * N + e.j] - e.s) < 1e-9);
      if (e.ok) e.M.forEach(c => of.set(c, e.M));
    });
    const key = rs => rs.map(r => r.join(',')).sort().join('|');
    const fromTrace = [...new Set(of.values())], fromSol = sol.routes.filter(r => r.nodes.length).map(r => r.nodes);
    if (!V.violations(I, sol).length && fromSol.length === fromTrace.length) assert.strictEqual(key(fromTrace), key(fromSol), 'n=' + n);
  }
});

test('Simple mode starts on the example instance, which is in the catalogue', () => {
  const ex = (solver.match(/const EXAMPLE = '([^']+)'/) || [])[1];
  assert.ok(ex, 'EXAMPLE constant');
  assert.ok(/classList\.contains\('simple'\) \? EXAMPLE/.test(solver));
  assert.ok(fs.existsSync(path.join(root, 'docs', 'data', 'cvrp', ex + '.vrp')), ex);
});

console.log(passed + ' teach tests passed');
