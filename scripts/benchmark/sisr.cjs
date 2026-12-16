// node scripts/benchmark/sisr.cjs <instance-name> [seconds] [runs]  -> one JSON line per run
// The solver page's default setting: SISR from the Clarke & Wright savings start, Full operators, k = 12, the
// Standard effort (iteration budget sized with VRP.calibrate to about 6 s of compute on this machine), 5 runs with seeds 1 to 5.
const path = require('path'), fs = require('fs'), vm = require('vm'), D = path.join(__dirname, '..', '..', 'docs');
const V = require(path.join(D, 'assets/vrp.js')); require(path.join(D, 'assets/methods.js'));
const ctx = { window: {} }; vm.runInNewContext(fs.readFileSync(path.join(D, 'assets/instances.js'), 'utf8'), ctx);
const [name, T, NR] = [process.argv[2], +(process.argv[3] || 6), +(process.argv[4] || 5)];
const meta = ctx.window.VRP_INSTANCES.find(o => o.name === name); if (!meta) { console.error('unknown instance ' + name); process.exit(1); }
const I = V.parseInstance(fs.readFileSync(path.join(D, 'data/cvrp', name + '.vrp'), 'utf8'), name);
const base = { construct: 'savings', ops: V.PRESETS.full, k: 12 };
const iters = V.calibrate(I, 'sisr', T, { ops: base.ops, k: base.k });
for (let s = 1; s <= NR; s++) {
  const t = Date.now(), job = V.createJob(I, Object.assign({}, base, { mode: 'sisr', iters, seed: s }));
  while (!job.poll(200).done);
  const r = job.result(false);
  console.log(JSON.stringify({ app: 'VRP', mode: 'sisr', inst: name, n: meta.n, bks: meta.bks, seed: s, T, iters, cost: r.cost, feasible: r.violations.length === 0,
    secs: (Date.now() - t) / 1000, gap: 100 * (r.cost - meta.bks) / meta.bks }));
}
