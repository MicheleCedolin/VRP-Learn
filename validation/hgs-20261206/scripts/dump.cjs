// Writes the solver input of a VRP-Learn instance as text for the native harness (same matrix as the browser).
// usage: node dump.cjs REPO NAME OUT   -> format: n t Q durationLimit isDur | fleet[t] | per node: x y dem srv | matrix rows
// node order of HGS-MD (0 = depot 0, 1..n customers, n+1.. other depots); for t = 1 this is the order of HGS-CVRP.
const fs = require('fs'), path = require('path');
const [R, name, out] = process.argv.slice(2);
const V = require(path.join(R, 'docs/assets/vrp.js')), H = require(path.join(R, 'docs/assets/hgs-ref.js'));
const kind = fs.existsSync(path.join(R, 'docs/data/mdvrp', name)) ? 'mdvrp' : 'cvrp';
const I = V.parseInstance(fs.readFileSync(path.join(R, 'docs/data', kind, name + (kind === 'cvrp' ? '.vrp' : '')), 'utf8'), name);
const p = H.inputsMD(I);
const L = [[p.n, p.t, p.Q, p.durationLimit, p.isDuration].join(' '), Array.from(p.fl).join(' ')];
for (let i = 0; i < p.N; i++) L.push([p.x[i], p.y[i], p.dem[i], p.srv[i]].join(' '));
for (let i = 0; i < p.N; i++) L.push(Array.from(p.D.subarray(i * p.N, (i + 1) * p.N)).join(' '));
fs.writeFileSync(out, L.join('\n') + '\n');
