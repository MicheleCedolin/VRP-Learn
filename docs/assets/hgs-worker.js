/* Web Worker for the HGS card of the Solver page (see hgs-ref.js). Nothing leaves the browser.
 *  - HGS-CVRP (Vidal 2022, MIT licence), compiled unchanged: reference solver for single-depot instances;
 *  - HGS-MD: our multi-depot extension of the HGS-CVRP code (src/hgs-md/).
 *   page -> worker  {type: 'solve', solver: 'hgs' | 'hgsmd', I, seconds, seed, fleet}
 *   worker -> page  {type: 'trace', iter, seconds, best} (best feasible cost so far, every 100 iterations)
 *                   {type: 'done', sol, cost, seconds, iterations, vehicles} | {type: 'error', message}
 * Stop: the page terminates the worker (HGS returns its routes only at the end of a run). */
'use strict';
importScripts('hgs-ref.js');

let last = null, errLine = '';
const onLine = line => {
  const t = VRPHgs.parseTrace(line);
  if (t) { last = t; self.postMessage(Object.assign({ type: 'trace' }, t)); }
  else if (/^EXCEPTION/.test(line)) errLine = line.replace(/^EXCEPTION \| /, '');
};
const mods = {};
function getModule(kind) {
  if (!mods[kind]) {
    importScripts(kind === 'hgsmd' ? 'hgs/hgsmd.js' : 'hgs/hgs.js');
    const factory = kind === 'hgsmd' ? self.HGSMDModule : self.HGSModule;
    mods[kind] = factory({ locateFile: f => 'hgs/' + f, print: onLine, printErr: () => {} });
  }
  return mods[kind];
}

self.onmessage = async e => {
  const m = e.data;
  try {
    const M = await getModule(m.solver);
    last = null; errLine = '';
    const opts = { seconds: m.seconds, seed: m.seed, fleet: m.fleet };
    const r = m.solver === 'hgsmd' ? VRPHgs.solveMD(M, m.I, opts) : VRPHgs.solve(M, m.I, opts);
    if (!r.sol && errLine) throw new Error(errLine);
    self.postMessage(Object.assign({ type: 'done', iterations: last ? last.iter : 0 }, r));
  } catch (err) {
    self.postMessage({ type: 'error', message: errLine || String(err && err.message || err) });
  }
};
