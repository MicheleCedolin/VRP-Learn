// node scripts/benchmark/exact.cjs <instance-name> <seconds>  -> one JSON line
// The page's "Solve exactly" model: LP bound with cuts (at most 10 s), then the MIP with HiGHS from the savings solution.
const path = require('path'), fs = require('fs'), vm = require('vm'), D = path.join(__dirname, '..', '..', 'docs');
const V = require(path.join(D, 'assets/vrp.js'));
const ctx = { window: {} }; vm.runInNewContext(fs.readFileSync(path.join(D, 'assets/instances.js'), 'utf8'), ctx);
const [name, T] = [process.argv[2], +process.argv[3]]; const meta = ctx.window.VRP_INSTANCES.find(o => o.name === name);
const I = V.parseInstance(fs.readFileSync(path.join(D, 'data/cvrp', name + '.vrp'), 'utf8'), name);
(async () => {
  const X = require(path.join(D, 'assets/exact.js')), h = await require(path.join(D, 'assets/highs/highs.js'))(), t = Date.now();
  const b = X.lpBound(I, h, { seconds: Math.min(10, T) }); const r = X.mipSolve(I, h, { seconds: T, cuts: b.cuts, start: V.savings(I) });
  console.log(JSON.stringify({ app: 'VRP', mode: 'exact', inst: name, n: meta.n, bks: meta.bks, limit: T, status: r.status, cost: r.cost, lb: r.lb, mipgap: r.gap,
    secs: (Date.now() - t) / 1000, gap: 100 * (r.cost - meta.bks) / meta.bks }));
})();
