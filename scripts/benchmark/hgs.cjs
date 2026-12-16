// node scripts/benchmark/hgs.cjs <instance-name> [seconds] [seed]  -> one JSON line
// HGS-CVRP (Vidal 2022), compiled to WebAssembly, as the page's "HGS solver" card runs it, with a time limit.
const path = require('path'), fs = require('fs'), vm = require('vm'), D = path.join(__dirname, '..', '..', 'docs');
const V = require(path.join(D, 'assets/vrp.js'));
const ctx = { window: {} }; vm.runInNewContext(fs.readFileSync(path.join(D, 'assets/instances.js'), 'utf8'), ctx);
const [name, T, seed] = [process.argv[2], +(process.argv[3] || 6), +(process.argv[4] || 1)]; const meta = ctx.window.VRP_INSTANCES.find(o => o.name === name);
const I = V.parseInstance(fs.readFileSync(path.join(D, 'data/cvrp', name + '.vrp'), 'utf8'), name);
(async () => {
  const H = require(path.join(D, 'assets/hgs-ref.js')), M = await require(path.join(D, 'assets/hgs/hgs.js'))({ print() {}, printErr() {} }), t = Date.now();
  const r = H.solve(M, I, { seconds: T, seed });
  console.log(JSON.stringify({ app: 'VRP', mode: 'hgs', inst: name, n: meta.n, bks: meta.bks, seed, T, cost: r.cost, secs: (Date.now() - t) / 1000, gap: 100 * (r.cost - meta.bks) / meta.bks }));
})();
