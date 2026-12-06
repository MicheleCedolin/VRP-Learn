/* hgs-ref.js - the HGS solvers of the Solver page on VRP-Learn instances (WebAssembly in docs/assets/hgs/, built by
 * scripts/build_hgs.sh).  This file only translates an instance into the arrays of their C interfaces and the result back
 * into routes.
 *
 *  - HGS-CVRP (Vidal 2022, MIT licence, https://github.com/vidalt/HGS-CVRP), compiled unchanged: the reference solver
 *    for single-depot instances (solve_cvrp_dist_mtx).  It is a reference point (an anchor), not one of the methods of
 *    the study: the page shows it apart from the runs table, the ranking and the dispersion chart.
 *  - HGS-MD: our multi-depot extension of the HGS-CVRP code (src/hgs-md/, solve_mdvrp): a Split with a depot choice per
 *    route, route slots per depot and depot-aware moves.  It is an implementation of this project, not a published
 *    reference code, and the page labels it so.
 *
 * Node convention of vrp.js: customers 0..n-1, depot n.  HGS-CVRP: node 0 is the depot, customers 1..n.
 * The distance matrix of the page is passed as it is, so rounded and real distances, a distance-matrix upload and the
 * cost of a route are exactly those of the rest of the app.  Supported: one depot, capacity, route-duration limit with
 * service times, a fixed fleet as an upper bound on the number of routes.  Not supported: several depots (MDVRP).
 *
 * Time: HGS-CVRP stops on its own CPU clock (clock()); in a browser this is the elapsed time of the worker.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.VRPHgs = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const BIG = 1e5;                       // a fleet at least this large counts as unlimited (vrp.js uses 1e6)
  const INT_MAX = 2147483647;            // HGS-CVRP: "number of vehicles not given" -> ceil(1.3 * total demand / Q) + 3

  /* Default parameters of HGS-CVRP (AlgorithmParameters.cpp of the pinned commit), as in Vidal (2022), Table 3. */
  const DEFAULTS = {
    nbGranular: 20, mu: 25, lambda: 40, nbElite: 4, nbClose: 5,
    nbIterPenaltyManagement: 100, targetFeasible: 0.2, penaltyDecrease: 0.85, penaltyIncrease: 1.2,
    seed: 0, nbIter: 20000, nbIterTraces: 500, timeLimit: 0, useSwapStar: 1,
  };

  /* stopping rule: a time limit (default), or opts.iterations iterations without improvement and no time limit
   * (deterministic for a given seed; used by the tests) */
  function budget(opts) {
    const b = { seed: opts.seed | 0, nbIterTraces: opts.traceEvery || 100 };
    if (opts.iterations > 0) { b.timeLimit = 0; b.nbIter = Math.round(opts.iterations); }
    else b.timeLimit = Math.max(0.1, +opts.seconds || 10);
    return b;
  }

  /* '' if the instance can be solved, otherwise the reason */
  function check(I) {
    if (!I) return 'no instance';
    if (I.t !== 1) return 'HGS-CVRP solves single-depot instances only (this instance has ' + I.t + ' depots)';
    if (I.n < 2) return 'at least two customers are needed';
    for (let c = 0; c < I.n; c++) if (I.dem[c] > I.Q[0] + 1e-9) return 'customer ' + (c + 1) + ' has a demand larger than the vehicle capacity';
    return '';
  }

  /* number of routes HGS-CVRP may use: the fleet of the instance, or its own default when the fleet is unlimited.
   * (Passing a very large number is correct but slows HGS-CVRP down: its local search visits every empty route.) */
  function vehicles(I, fleet) {
    const f = fleet != null && fleet >= 1 ? Math.round(fleet) : I.fleet[0];
    return f >= BIG ? INT_MAX : Math.min(f, I.n);
  }

  /* the inputs of solve_cvrp_dist_mtx, indexed 0 = depot, 1..n = customers */
  function inputs(I) {
    const n = I.n, N = n + 1, dep = n, ix = k => (k === 0 ? dep : k - 1);
    const x = new Float64Array(N), y = new Float64Array(N), dem = new Float64Array(N), srv = new Float64Array(N), D = new Float64Array(N * N);
    for (let i = 0; i < N; i++) {
      const a = ix(i);
      x[i] = I.x[a]; y[i] = I.y[a];
      if (i) { dem[i] = I.dem[a]; srv[i] = I.srv[a]; }
      for (let j = 0; j < N; j++) D[i * N + j] = i === j ? 0 : I.D[a * I.N + ix(j)];
    }
    const lim = I.Dmax[0], dur = isFinite(lim) && lim < 1e15;
    return { N, x, y, dem, srv, D, Q: I.Q[0], durationLimit: dur ? lim : 1e30, isDuration: dur ? 1 : 0 };
  }

  /* one line of HGS-CVRP's trace: "It <iter> <noImpr> | T(s) <t> | Feas <count> <best> <avg> | ..." or "| NO-FEASIBLE" */
  function parseTrace(line) {
    const m = /^It\s+(\d+)\s+(\d+)\s+\|\s+T\(s\)\s+([\d.]+)\s+\|\s+(?:Feas\s+\d+\s+([\d.eE+-]+)|NO-FEASIBLE)/.exec(line);
    return m ? { iter: +m[1], seconds: +m[3], best: m[4] !== undefined ? +m[4] : Infinity } : null;
  }

  /* writes the AlgorithmParameters struct (wasm32 layout: ints 4 bytes, doubles 8-byte aligned) */
  function writeParams(M, p) {
    const fields = [['nbGranular', 'i32'], ['mu', 'i32'], ['lambda', 'i32'], ['nbElite', 'i32'], ['nbClose', 'i32'],
      ['nbIterPenaltyManagement', 'i32'], ['targetFeasible', 'double'], ['penaltyDecrease', 'double'], ['penaltyIncrease', 'double'],
      ['seed', 'i32'], ['nbIter', 'i32'], ['nbIterTraces', 'i32'], ['timeLimit', 'double'], ['useSwapStar', 'i32']];
    const ptr = M._malloc(96);
    let o = 0;
    for (const [k, t] of fields) {
      if (t === 'double') { o = (o + 7) & ~7; M.setValue(ptr + o, p[k], 'double'); o += 8; } else { M.setValue(ptr + o, p[k] | 0, 'i32'); o += 4; }
    }
    return ptr;
  }

  /* Solves I with the WebAssembly module M (from hgs.js).  opts: {seconds, seed, fleet, params}; the module's print hook
   * must forward HGS-CVRP's trace lines to opts.trace (see loadModule).  Returns {sol, cost, seconds, iterations, vehicles}
   * or {sol: null} when no feasible solution was found. */
  function solve(M, I, opts) {
    opts = opts || {};
    const why = check(I); if (why) throw new Error(why);
    const inp = inputs(I), nv = vehicles(I, opts.fleet);
    const p = Object.assign({}, DEFAULTS, opts.params || {}, budget(opts));
    const ptrs = [];
    const arr = a => { const q = M._malloc(8 * a.length); M.HEAPF64.set(a, q / 8); ptrs.push(q); return q; };
    const ap = writeParams(M, p); ptrs.push(ap);
    let sp = 0;
    try {
      sp = M._solve_cvrp_dist_mtx(inp.N, arr(inp.x), arr(inp.y), arr(inp.D), arr(inp.srv), arr(inp.dem),
        inp.Q, inp.durationLimit, inp.isDuration, nv, ap, 1);
      if (!sp) throw new Error('HGS-CVRP returned no solution');
      const cost = M.getValue(sp, 'double'), seconds = M.getValue(sp + 8, 'double'), nr = M.getValue(sp + 16, 'i32'), rp = M.getValue(sp + 20, 'i32');
      if (!nr) return { sol: null, cost: Infinity, seconds, vehicles: nv };
      const routes = [];
      for (let k = 0; k < nr; k++) {
        const len = M.getValue(rp + 8 * k, 'i32'), path = M.getValue(rp + 8 * k + 4, 'i32'), nodes = [];
        for (let j = 0; j < len; j++) nodes.push(M.getValue(path + 4 * j, 'i32') - 1);
        if (nodes.length) routes.push({ d: 0, nodes });
      }
      return { sol: { routes }, cost, seconds, vehicles: nv };
    } finally {
      if (sp) M._delete_solution(sp);
      ptrs.forEach(q => M._free(q));
    }
  }

  /* routes in the CVRPLIB solution format ("Route #k: customers", then "Cost c"), customers numbered 1..n */
  function writeSol(sol, cost, comment) {
    return sol.routes.filter(r => r.nodes.length).map((r, k) => 'Route #' + (k + 1) + ': ' + r.nodes.map(v => v + 1).join(' ')).join('\n') +
      '\nCost ' + (Number.isInteger(cost) ? cost : cost.toFixed(4)) + '\n' + (comment ? '# ' + comment + '\n' : '');
  }

  /* ------------------------------------------------------------------ HGS-MD (several depots; also accepts one depot) */
  function checkMD(I) {
    if (!I) return 'no instance';
    if (I.n < 2) return 'at least two customers are needed';
    for (let d = 1; d < I.t; d++) {
      if (I.Q[d] !== I.Q[0]) return 'HGS-MD needs the same vehicle capacity at every depot';
      if (I.Dmax[d] !== I.Dmax[0]) return 'HGS-MD needs the same route-duration limit at every depot';
    }
    for (let c = 0; c < I.n; c++) if (I.dem[c] > I.Q[0] + 1e-9) return 'customer ' + (c + 1) + ' has a demand larger than the vehicle capacity';
    return '';
  }

  /* nodes of HGS-MD: 0 = depot 0, 1..n = customers, n+1..n+t-1 = depots 1..t-1 */
  function inputsMD(I, fleet) {
    const n = I.n, t = I.t, N = n + t, ix = k => (k === 0 ? n : k <= n ? k - 1 : k);
    const x = new Float64Array(N), y = new Float64Array(N), dem = new Float64Array(N), srv = new Float64Array(N), D = new Float64Array(N * N);
    for (let i = 0; i < N; i++) {
      const a = ix(i);
      x[i] = I.x[a]; y[i] = I.y[a];
      if (i >= 1 && i <= n) { dem[i] = I.dem[a]; srv[i] = I.srv[a]; }
      for (let j = 0; j < N; j++) D[i * N + j] = i === j ? 0 : I.D[a * I.N + ix(j)];
    }
    const fl = new Int32Array(t);
    for (let d = 0; d < t; d++) { const f = fleet != null && fleet >= 1 ? Math.round(fleet) : I.fleet[d]; fl[d] = f >= BIG ? INT_MAX : Math.min(f, n); }
    const lim = I.Dmax[0], dur = isFinite(lim) && lim < 1e15;
    return { n, t, N, x, y, dem, srv, D, fl, Q: I.Q[0], durationLimit: dur ? lim : 1e30, isDuration: dur ? 1 : 0 };
  }

  /* Solves I with the HGS-MD module M (from hgsmd.js); opts as in solve (fleet = vehicles per depot) */
  function solveMD(M, I, opts) {
    opts = opts || {};
    const why = checkMD(I); if (why) throw new Error(why);
    const inp = inputsMD(I, opts.fleet);
    const p = Object.assign({}, DEFAULTS, opts.params || {}, budget(opts));
    const ptrs = [];
    const arr = a => { const q = M._malloc(8 * a.length); M.HEAPF64.set(a, q / 8); ptrs.push(q); return q; };
    const iarr = a => { const q = M._malloc(4 * a.length); M.HEAP32.set(a, q / 4); ptrs.push(q); return q; };
    const ap = writeParams(M, p); ptrs.push(ap);
    let sp = 0;
    try {
      sp = M._solve_mdvrp(inp.n, inp.t, arr(inp.x), arr(inp.y), arr(inp.D), arr(inp.srv), arr(inp.dem),
        inp.Q, inp.durationLimit, inp.isDuration, iarr(inp.fl), ap, 1);
      if (!sp) throw new Error('HGS-MD stopped with an error (see the trace)');
      const cost = M.getValue(sp, 'double'), seconds = M.getValue(sp + 8, 'double'), nr = M.getValue(sp + 16, 'i32'), rp = M.getValue(sp + 20, 'i32');
      if (!nr) return { sol: null, cost: Infinity, seconds, vehicles: Array.from(inp.fl) };
      const routes = [];
      for (let k = 0; k < nr; k++) {            // struct MDRoute {int depot; int length; int *path;}  (12 bytes)
        const b = rp + 12 * k, d = M.getValue(b, 'i32'), len = M.getValue(b + 4, 'i32'), path = M.getValue(b + 8, 'i32'), nodes = [];
        for (let j = 0; j < len; j++) nodes.push(M.getValue(path + 4 * j, 'i32') - 1);
        if (nodes.length) routes.push({ d, nodes });
      }
      return { sol: { routes }, cost, seconds, vehicles: Array.from(inp.fl) };
    } finally {
      if (sp) M._delete_md_solution(sp);
      ptrs.forEach(q => M._free(q));
    }
  }

  return { DEFAULTS, check, vehicles, inputs, parseTrace, solve, writeSol, checkMD, inputsMD, solveMD };
});
