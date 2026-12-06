// HGS card (docs/assets/hgs-ref.js with the WebAssembly builds in docs/assets/hgs/):
//  - HGS-CVRP finds the published optima of small CVRPLIB instances and respects duration limits (CMT6);
//  - every returned solution passes the independent checker of vrp.js and its cost is the cost of vrp.js;
//  - HGS-MD with one depot is HGS-CVRP: same seed and iteration budget give the same solution;
//  - HGS-MD solves Cordeau MDVRP instances feasibly (fleet per depot, duration limit) and finds the optimum of p01;
//  - instances outside the scope of a solver are refused with a reason.
// Runs use an iteration budget (no time limit), so the results do not depend on the speed of the machine.
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = [path.join(__dirname, '..'), path.join(__dirname, '..', '..')].find(r => fs.existsSync(path.join(r, 'docs', 'assets', 'vrp.js')));
const V = require(path.join(root, 'docs', 'assets', 'vrp.js'));
const H = require(path.join(root, 'docs', 'assets', 'hgs-ref.js'));
const rdC = name => V.parseInstance(fs.readFileSync(path.join(root, 'docs', 'data', 'cvrp', name + '.vrp'), 'utf8'), name);
const rdM = name => V.parseInstance(fs.readFileSync(path.join(root, 'docs', 'data', 'mdvrp', name), 'utf8'), name);
let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log('[ ok ] ' + name); };
const load = file => require(path.join(root, 'docs', 'assets', 'hgs', file))({ print: () => {}, printErr: () => {} });
const sameRoutes = (a, b) => JSON.stringify(a.routes) === JSON.stringify(b.routes);

function checked(I, r, J) {
  assert.ok(r.sol, 'a solution');
  const v = V.violations(J || I, r.sol);
  assert.deepStrictEqual(v, [], 'feasible: ' + v.slice(0, 3).join('; '));
  assert.ok(Math.abs(V.solCost(I, r.sol) - r.cost) < 1e-6 * Math.max(1, r.cost), 'cost of HGS = cost of vrp.js');
  return r.cost;
}

(async () => {
  const M = await load('hgs.js'), MD = await load('hgsmd.js');

  await test('trace lines of HGS are parsed', () => {
    const t = H.parseTrace('It   1500    577 | T(s) 8.50 | Feas 27 27591.00 27681.28 | Inf 38 27592.79 27662.30 | Div 0.35 0.27 | Feas 0.90 1.00 | Pen 97.79 0.10');
    assert.deepStrictEqual(t, { iter: 1500, seconds: 8.5, best: 27591 });
    assert.strictEqual(H.parseTrace('It      0      1 | T(s) 0.02 | NO-FEASIBLE | Inf 25 1.0 2.0').best, Infinity);
    assert.strictEqual(H.parseTrace('----- STARTING GENETIC ALGORITHM'), null);
  });

  await test('HGS-CVRP: published optima of E-n22-k4 (375) and A-n32-k5 (784)', () => {
    for (const [name, opt] of [['E-n22-k4', 375], ['A-n32-k5', 784]]) {
      const I = rdC(name), r = H.solve(M, I, { iterations: 2000, seed: 1 });
      assert.strictEqual(checked(I, r), opt, name);
    }
  });

  await test('HGS-CVRP: route-duration limit and service time (CMT6) are respected', () => {
    const I = rdC('CMT6');
    assert.ok(isFinite(I.Dmax[0]) && I.srv[0] > 0);
    const r = H.solve(M, I, { iterations: 300, seed: 2 });
    const c = checked(I, r);
    assert.ok(c < 555.43 * 1.03, 'within 3 % of the optimum 555.43: ' + c);
  });

  await test('HGS-CVRP: a fixed fleet is an upper bound; a too small fleet gives no solution', () => {
    const I = rdC('P-n16-k8'), J = Object.assign({}, I, { fleet: [8] });
    const r = H.solve(M, I, { iterations: 1000, seed: 1, fleet: 8 });
    checked(I, r, J);
    assert.ok(r.sol.routes.length <= 8);
    assert.strictEqual(H.solve(M, I, { iterations: 100, seed: 1, fleet: 2 }).sol, null);
  });

  await test('HGS-MD with one depot gives the same solutions as HGS-CVRP (same seed and budget)', () => {
    for (const [name, seed] of [['E-n33-k4', 3], ['X-n101-k25', 1], ['CMT6', 4]]) {
      const I = rdC(name), a = H.solve(M, I, { iterations: 200, seed }), b = H.solveMD(MD, I, { iterations: 200, seed });
      assert.strictEqual(a.cost, b.cost, name);
      assert.ok(sameRoutes(a.sol, b.sol), name + ': same routes');
    }
  });

  await test('HGS-MD: Cordeau p01 to its proven optimum 576.87; p12 (2 depots) and pr01 (duration limit) feasible', () => {
    const I = rdM('p01'), r = H.solveMD(MD, I, { iterations: 3000, seed: 1 });
    assert.ok(Math.abs(checked(I, r) - 576.87) < 0.01, 'p01: ' + r.cost);
    assert.ok(new Set(r.sol.routes.map(q => q.d)).size === I.t, 'all depots used');
    for (const name of ['p12', 'pr01']) {
      const J = rdM(name), s = H.solveMD(MD, J, { iterations: 500, seed: 1 }), c = checked(J, s);
      assert.ok(c > 0);
    }
  });

  await test('HGS-MD: the fleet of each depot is respected', () => {
    const I = rdM('p01');
    const r = H.solveMD(MD, I, { iterations: 300, seed: 5, fleet: 3 }), J = Object.assign({}, I, { fleet: I.fleet.map(() => 3) });
    checked(I, r, J);
  });

  await test('scope: HGS-CVRP refuses several depots, HGS-MD refuses different capacities per depot', () => {
    const I = rdM('p01');
    assert.match(H.check(I), /single-depot/);
    assert.throws(() => H.solve(M, I, { iterations: 10 }), /single-depot/);
    assert.strictEqual(H.checkMD(I), '');
    const J = Object.assign({}, I, { Q: I.Q.map((q, d) => q + d) });
    assert.match(H.checkMD(J), /same vehicle capacity/);
    assert.strictEqual(H.check(rdC('E-n22-k4')), '');
  });

  console.log(passed + ' HGS tests passed');
})().catch(e => { console.error(e); process.exit(1); });
