// Exact solver (docs/assets/exact.js with the bundled HiGHS WebAssembly build in docs/assets/highs/):
//  - the flow model accepts every feasible VRP-Learn solution (all rows satisfied by flowValues) and rejects duration limits;
//  - the .lp and .mps writers produce files that HiGHS reads back into the same optimum;
//  - Gurobi, CPLEX (XML) and HiGHS solution files are read back into the same routes;
//  - LP bound <= optimum; the MIP proves the published optima of small CVRPLIB instances and solves small MDVRPs feasibly.
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = [path.join(__dirname, '..'), path.join(__dirname, '..', '..')].find(r => fs.existsSync(path.join(r, 'docs', 'assets', 'vrp.js')));
const V = require(path.join(root, 'docs', 'assets', 'vrp.js'));
require(path.join(root, 'docs', 'assets', 'methods.js'));
const X = require(path.join(root, 'docs', 'assets', 'exact.js'));
const loadHighs = require(path.join(root, 'docs', 'assets', 'highs', 'highs.js'));
const rd = name => V.parseInstance(fs.readFileSync(path.join(root, 'docs', 'data', 'cvrp', name + '.vrp'), 'utf8'), name);
let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log('[ ok ] ' + name); };

function rowsHold(M, v) {
  for (const r of M.rows) {
    let a = 0; for (let k = 0; k < r.idx.length; k++) a += r.val[k] * v[r.idx[k]];
    if (a < r.lo - 1e-6 || a > r.hi + 1e-6) return r.name + ': ' + a + ' not in [' + r.lo + ', ' + r.hi + ']';
  }
  for (let c = 0; c < M.vars.length; c++) if (v[c] < M.vars[c].lb - 1e-9 || v[c] > M.vars[c].ub + 1e-9) return M.vars[c].name + ' out of bounds';
  return '';
}

(async () => {
  const h = await loadHighs();

  await test('flow model: feasible heuristic solutions satisfy every row (CVRP and MDVRP)', () => {
    for (const I of [rd('P-n16-k8'), rd('A-n32-k5'), V.generate(14, 2, 3), V.generate(20, 3, 5, { clustered: true })]) {
      const sol = V.savings(I); assert.deepStrictEqual(V.violations(I, sol), [], I.name);
      const M = X.flowModel(I), v = X.flowValues(I, M, sol);
      assert.ok(v, I.name + ': solution uses an arc that is not in the model');
      assert.strictEqual(rowsHold(M, v), '', I.name);
      let obj = 0; M.vars.forEach((x, c) => { obj += x.cost * v[c]; });
      assert.ok(Math.abs(obj - V.solCost(I, sol)) < 1e-6, I.name + ' objective');
      const back = X.decodeFlow(I, M, v);
      assert.ok(Math.abs(X.costOf(I, back) - V.solCost(I, sol)) < 1e-6);
    }
    const C = V.parseInstance(fs.readFileSync(path.join(root, 'docs', 'data', 'cvrp', 'CMT6.vrp'), 'utf8'), 'CMT6');
    assert.throws(() => X.flowModel(C), /duration/);
  });

  await test('decodeFlow rejects subtours and unvisited customers', () => {
    const I = rd('P-n16-k8'), M = X.flowModel(I), v = new Float64Array(M.vars.length);
    const r0 = M.arcs.find(r => r.a < I.n && r.b < I.n), back = M.arcs.find(r => r.a === r0.b && r.b === r0.a);
    v[r0.col] = 1; v[back.col] = 1;                                // a subtour i -> j -> i and nothing else
    assert.throws(() => X.decodeFlow(I, M, v), /not on a route|ends at/);
  });

  await test('.lp and .mps files are read by HiGHS and give the same optimum', () => {
    const I = rd('P-n16-k8'), M = X.flowModel(I);
    const lp = X.writeLP(M), mps = X.writeMPS(M);
    assert.ok(/^Minimize$/m.test(lp) && /^Binaries$/m.test(lp) && /\bx_d1_c1\b/.test(lp));
    for (const src of [{ format: 'lp', data: lp }, { format: 'mps', data: new TextEncoder().encode(mps) }]) {
      const model = h.createModel(src);
      try {
        assert.strictEqual(model.getNumCol ? model.getNumCol() : M.vars.length, M.vars.length);
        model.options.set({ output_flag: false, time_limit: 60 });
        model.run();
        assert.strictEqual(model.getModelStatus(), h.constants.modelStatus.optimal, src.format);
        assert.ok(Math.abs(model.getObjectiveValue() - 450) < 1e-6, src.format + ': ' + model.getObjectiveValue());
      } finally { model.dispose(); }
    }
  });

  await test('solution files of Gurobi, CPLEX and HiGHS are read back into routes', () => {
    const I = rd('P-n16-k8'), M = X.flowModel(I), sol = V.savings(I), v = X.flowValues(I, M, sol), cost = V.solCost(I, sol);
    const gurobi = '# Objective value = ' + cost + '\n' + M.vars.map((x, c) => x.name + ' ' + v[c]).join('\n') + '\n';
    const cplex = '<?xml version = "1.0" standalone="yes"?>\n<CPLEXSolution version="1.2">\n <variables>\n' +
      M.vars.map((x, c) => '  <variable name="' + x.name + '" index="' + c + '" value="' + (v[c] ? v[c] - 1e-10 : 0) + '"/>').join('\n') + '\n </variables>\n</CPLEXSolution>\n';
    for (const [what, text] of [['gurobi', gurobi], ['cplex', cplex]]) {
      const r = X.solutionFromFile(I, M, text);
      assert.strictEqual(r.unknown, 0, what); assert.deepStrictEqual(V.violations(I, r.sol), [], what);
      assert.ok(Math.abs(X.costOf(I, r.sol) - cost) < 1e-6, what);
    }
    const model = h.createModel({ format: 'lp', data: X.writeLP(M) });   // a real HiGHS solution file
    try {
      model.options.set({ output_flag: false, time_limit: 60 }); model.run();
      const r = X.solutionFromFile(I, M, model.exportSolution(false));
      assert.ok(Math.abs(X.costOf(I, r.sol) - 450) < 1e-6);
    } finally { model.dispose(); }
    assert.throws(() => X.solutionFromFile(I, M, 'nothing here'), /no variable values/);
  });

  await test('LP bound with capacity cuts is valid and the MIP proves the published optima', () => {
    for (const [name, opt] of [['P-n16-k8', 450], ['P-n19-k2', 212], ['E-n22-k4', 375], ['E-n23-k3', 569]]) {
      const I = rd(name), b = X.lpBound(I, h, { seconds: 10 });
      assert.ok(b.lb <= opt + 1e-6 && b.lb > 0.9 * opt, name + ' bound ' + b.lb);
      assert.ok(b.cuts.length > 0, name + ' no cuts');
      const r = X.mipSolve(I, h, { seconds: 60, cuts: b.cuts, start: V.savings(I) });
      assert.strictEqual(r.status, 'optimal', name);
      assert.strictEqual(r.cost, opt, name); assert.deepStrictEqual(V.violations(I, r.sol), [], name);
    }
  });

  await test('a fleet limit enters the model as a row', () => {
    const I = rd('P-n16-k8'); I.fleet = [8];
    const r = X.mipSolve(I, h, { seconds: 60 });
    assert.strictEqual(r.status, 'optimal'); assert.strictEqual(r.cost, 450);
    assert.ok(r.sol.routes.length <= 8);
  });

  await test('MDVRP: the MIP is optimal, feasible, and not worse than a heuristic', () => {
    for (const [n, t, s] of [[12, 2, 1], [14, 3, 2]]) {
      const I = V.generate(n, t, s);
      const heur = V.createJob(I, { construct: 'savings', mode: 'sisr', iters: 3000, seed: 1, ops: V.PRESETS.full, k: 12 });
      let m; do { m = heur.poll(1e9); } while (!m.done);
      const hc = heur.result(false).cost;
      const b = X.lpBound(I, h, { seconds: 10 }), r = X.mipSolve(I, h, { seconds: 60, cuts: b.cuts });
      assert.strictEqual(r.status, 'optimal', I.name);
      assert.deepStrictEqual(V.violations(I, r.sol), [], I.name);
      assert.ok(r.cost <= hc + 1e-6, I.name + ': MIP ' + r.cost + ' > heuristic ' + hc);
      assert.ok(b.lb <= r.cost + 1e-6, I.name + ' bound');
      r.sol.routes.forEach(q => assert.ok(q.d >= 0 && q.d < t));
    }
  });

  console.log(passed + ' passed');
})().catch(e => { console.error(e); process.exit(1); });
