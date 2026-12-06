// WebAssembly run in Node (the code the browser runs): node wasm.cjs REPO hgs|hgsmd NAME SECONDS SEED
// prints "RESULT cost seconds iterations feasible"; cost is recomputed and the solution checked with vrp.js.
const fs = require('fs'), path = require('path');
const [R, solver, name, secs, seed] = process.argv.slice(2);
const V = require(path.join(R, 'docs/assets/vrp.js')), H = require(path.join(R, 'docs/assets/hgs-ref.js'));
const kind = fs.existsSync(path.join(R, 'docs/data/mdvrp', name)) ? 'mdvrp' : 'cvrp';
const I = V.parseInstance(fs.readFileSync(path.join(R, 'docs/data', kind, name + (kind === 'cvrp' ? '.vrp' : '')), 'utf8'), name);
let iter = 0;
require(path.join(R, 'docs/assets/hgs', solver + '.js'))({ print: l => { const m = /FINISHED AFTER (\d+)/.exec(l); if (m) iter = +m[1]; }, printErr: () => {} }).then(M => {
  const r = (solver === 'hgsmd' ? H.solveMD : H.solve)(M, I, { seconds: +secs, seed: +seed });
  const ok = r.sol && !V.violations(I, r.sol).length;
  console.log('RESULT ' + (r.sol ? V.solCost(I, r.sol).toFixed(6) : 'nan') + ' ' + r.seconds.toFixed(3) + ' ' + iter + ' ' + (ok ? 1 : 0));
});
