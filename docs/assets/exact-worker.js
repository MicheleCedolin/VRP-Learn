/* Web Worker for the exact solver: HiGHS (WebAssembly, MIT licence, https://highs.dev, highs-js by Ophir Lovasoa) runs
 * here so that the page stays responsive. Nothing leaves the browser: the solver and the model are local.
 *   page -> worker  {type: 'bound', I, seconds}                       LP bound with rounded capacity cuts
 *                   {type: 'mip', I, seconds, start, boundSeconds}    bound first (its cuts strengthen the MIP), then the MIP
 *   worker -> page  {type: 'bound-progress', round, lb, cuts, seconds} | {type: 'bound-done', ...}
 *                   {type: 'progress', lb, ub, gap, nodes, seconds} | {type: 'incumbent', sol, cost, source} | {type: 'done', ...}
 *                   {type: 'error', message}
 * Stop: the page terminates the worker; it keeps the last incumbent and bound it received. */
'use strict';
importScripts('highs/highs.js', 'exact.js');

let highsP = null;
const getHighs = () => (highsP = highsP || Module({ locateFile: f => 'highs/' + f }));

self.onmessage = async e => {
  const m = e.data;
  try {
    const h = await getHighs();
    if (m.type === 'bound') {
      const r = VRPExact.lpBound(m.I, h, { seconds: m.seconds, report: ev => self.postMessage(Object.assign({ type: 'bound-progress' }, ev)) });
      self.postMessage({ type: 'bound-done', lb: r.lb, raw: r.raw, rounds: r.rounds, cuts: r.cuts.length, seconds: r.seconds, status: r.status });
    } else if (m.type === 'mip') {
      const t0 = Date.now();
      const b = VRPExact.lpBound(m.I, h, { seconds: m.boundSeconds, report: ev => self.postMessage(Object.assign({ type: 'bound-progress' }, ev)) });
      self.postMessage({ type: 'bound-done', lb: b.lb, raw: b.raw, rounds: b.rounds, cuts: b.cuts.length, seconds: b.seconds, status: b.status });
      const left = Math.max(1, m.seconds - (Date.now() - t0) / 1000);
      const r = VRPExact.mipSolve(m.I, h, {
        seconds: left, cuts: b.cuts, start: m.start,
        report: ev => self.postMessage(Object.assign({ type: 'progress' }, ev, { lb: Math.max(ev.lb, b.lb), seconds: ev.seconds + b.seconds })),
        incumbent: (sol, cost, source) => self.postMessage({ type: 'incumbent', sol, cost, source }),
      });
      r.lb = Math.max(r.lb, b.lb); if (!r.proven) r.gap = VRPExact.gapOf(r.cost, r.lb);
      r.seconds += b.seconds; r.boundLb = b.lb;
      self.postMessage(Object.assign({ type: 'done' }, r));
    }
  } catch (err) {
    self.postMessage({ type: 'error', message: String(err && err.message || err) });
  }
};
