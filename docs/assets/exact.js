/* exact.js - mixed-integer models of the CVRP / MDVRP for an exact solver, model files and solution files.
 *
 * Node convention of vrp.js: customers 0..n-1, depots n..n+t-1.  Names in the model files are 1-based and readable:
 * customer i -> c<i+1>, depot k -> d<k+1>.
 *
 * 1. flowModel(I): compact MIP, solved in the browser with HiGHS and exported for Gurobi / CPLEX / any MIP solver.
 *    Two-index directed vehicle-flow formulation with single-commodity flow constraints (Gavish and Graves 1978; see
 *    Toth and Vigo 2014, ch. 1-2, and Letchford and Salazar-Gonzalez 2006 for the strength of such formulations).
 *    x_{ij} = 1 if a vehicle drives from i to j; f_{ij} = load on board on that arc (delivered at j and later).
 *    Several depots: the arcs are copied per depot (three-index x_{ijk}, Laporte, Nobert and Taillefer 1988) and a
 *    balance row per customer and depot keeps a route on the layer of the depot it leaves, so it returns there.
 *      min  sum c_ij x_ijk
 *      in / out degree of each customer = 1;  layer balance (several depots)
 *      sum_a f_aj - sum_l f_jl = q_j            (load decreases by the demand of j)
 *      q_j x_aj <= f_aj <= (Q - q_a) x_aj        (no flow without an arc; capacity)
 *      sum_j x_dj <= fleet_d;  sum_d,j x_dj >= ceil(sum q / Q)
 *    The flow constraints also forbid subtours, so the model is complete without separation.  A route-duration limit
 *    is not modelled: flowModel refuses such instances (the bound below remains valid for them).
 *
 * 2. boundModel(I) + separateRCC: LP lower bound from the undirected two-index relaxation with rounded capacity
 *    inequalities  y(delta(S)) >= 2 ceil(q(S)/Q),  added in rounds (Laporte, Nobert and Desrochers 1985; separation
 *    heuristics in the spirit of Lysgaard, Letchford and Eglese 2004).  Several depots are merged into one (each
 *    customer-depot edge takes the cheapest depot), which relaxes the MDVRP, so the value stays a valid lower bound.
 *
 * Everything here is plain JavaScript without the solver, so the files can be written without loading WebAssembly.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.VRPExact = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const INF = Infinity, BIG = 1e5;

  const lab = (I, v) => (v < I.n ? 'c' + (v + 1) : 'd' + (v - I.n + 1));
  const sumDem = I => { let s = 0; for (let i = 0; i < I.n; i++) s += I.dem[i]; return s; };
  const qMax = I => Math.max(...Array.from(I.Q));

  /* limits for the browser: the number of arc variables grows with t n^2 */
  const LIMITS = { mipCustomers: 60, mipArcs: 20000, boundCustomers: 400 };

  function checkModelable(I) {
    for (let d = 0; d < I.t; d++) if (isFinite(I.Dmax[d])) return 'the instance has a route-duration limit, which the exact model does not include';
    for (let i = 0; i < I.n; i++) if (!(I.dem[i] <= qMax(I))) return 'customer ' + (i + 1) + ' demands more than any vehicle carries';
    return '';
  }

  /* ------------------------------------------------------------------ flow model (MIP) */
  function flowModel(I) {
    const why = checkModelable(I); if (why) throw new Error(why);
    const n = I.n, t = I.t, N = I.N, D = I.D, q = I.dem, Q = I.Q, QM = qMax(I);
    const vars = [], rows = [], arcs = [];
    const sfx = k => (t > 1 ? '_k' + (k + 1) : '');
    const addVar = (name, cost, lb, ub, type) => { vars.push({ name, cost, lb, ub, type }); return vars.length - 1; };
    const into = Array.from({ length: n }, () => []), outof = Array.from({ length: n }, () => []);   // arc ids
    const fIn = Array.from({ length: n }, () => []), fOut = Array.from({ length: n }, () => []);       // flow var ids
    const flowOf = new Map();                                                                          // "a,j" -> flow var
    const arcsOf = new Map();                                                                          // "a,j" -> arc ids (all layers)
    function arc(a, b, k) {
      const id = arcs.length, col = addVar('x_' + lab(I, a) + '_' + lab(I, b) + (a < n && b < n ? sfx(k) : ''), D[a * N + b], 0, 1, 'B');
      arcs.push({ a, b, k, col });
      if (b < n) into[b].push(id); if (a < n) outof[a].push(id);
      const key = a + ',' + b; if (!arcsOf.has(key)) arcsOf.set(key, []); arcsOf.get(key).push(id);
    }
    for (let k = 0; k < t; k++) {
      const dk = n + k;
      for (let j = 0; j < n; j++) if (q[j] <= Q[k]) { arc(dk, j, k); arc(j, dk, k); }
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j && q[i] + q[j] <= Q[k]) arc(i, j, k);
    }
    for (const [key, ids] of arcsOf) {                          // one flow variable per (tail, customer head), all layers
      const a = arcs[ids[0]].a, b = arcs[ids[0]].b; if (b >= n) continue;
      const qa = a < n ? q[a] : 0, col = addVar('f_' + lab(I, a) + '_' + lab(I, b), 0, 0, QM - qa, 'C');
      flowOf.set(key, col); fIn[b].push(col); if (a < n) fOut[a].push(col);
    }
    const row = (name, idx, val, lo, hi) => rows.push({ name, idx, val, lo, hi });
    for (let j = 0; j < n; j++) {
      row('in_' + lab(I, j), into[j].map(id => arcs[id].col), into[j].map(() => 1), 1, 1);
      row('out_' + lab(I, j), outof[j].map(id => arcs[id].col), outof[j].map(() => 1), 1, 1);
    }
    if (t > 1) for (let j = 0; j < n; j++) for (let k = 0; k < t; k++) {
      const idx = [], val = [];
      into[j].forEach(id => { if (arcs[id].k === k) { idx.push(arcs[id].col); val.push(1); } });
      outof[j].forEach(id => { if (arcs[id].k === k) { idx.push(arcs[id].col); val.push(-1); } });
      if (idx.length) row('bal_' + lab(I, j) + sfx(k), idx, val, 0, 0);
    }
    for (let j = 0; j < n; j++) row('load_' + lab(I, j), fIn[j].concat(fOut[j]), fIn[j].map(() => 1).concat(fOut[j].map(() => -1)), q[j], q[j]);
    for (const [key, ids] of arcsOf) {
      const fc = flowOf.get(key); if (fc === undefined) continue;
      const a = arcs[ids[0]].a, b = arcs[ids[0]].b, qa = a < n ? q[a] : 0, nm = lab(I, a) + '_' + lab(I, b);
      row('fmin_' + nm, [fc].concat(ids.map(id => arcs[id].col)), [1].concat(ids.map(() => -q[b])), 0, INF);
      row('fmax_' + nm, [fc].concat(ids.map(id => arcs[id].col)), [1].concat(ids.map(id => -(Q[arcs[id].k] - qa))), -INF, 0);
    }
    const leave = arcs.filter(r => r.a >= n);
    for (let k = 0; k < t; k++) if (I.fleet[k] < Math.min(BIG, n)) {
      const ids = leave.filter(r => r.k === k);
      row('fleet_' + lab(I, n + k), ids.map(r => r.col), ids.map(() => 1), -INF, I.fleet[k]);
    }
    const kmin = Math.ceil(sumDem(I) / QM - 1e-9);
    row('vehicles', leave.map(r => r.col), leave.map(() => 1), kmin, INF);
    return { kind: 'flow', name: I.name, vars, rows, arcs, flowOf, nArcs: arcs.length,
      comment: ['VRP-Learn exact model: ' + I.name + ' (' + n + ' customers, ' + t + (t > 1 ? ' depots' : ' depot') + ')',
        'Two-index vehicle flow with single-commodity flow constraints (Gavish and Graves 1978)' + (t > 1 ? '; arcs per depot (Laporte, Nobert and Taillefer 1988)' : ''),
        'x_a_b = 1 if a vehicle drives from a to b; c<i> = customer i, d<k> = depot k (numbering of the VRP-Learn solution file)' + (t > 1 ? '; _k<k> = route of depot k' : ''),
        'f_a_b = load on board between a and b. Objective = total distance' + (I.rounded ? ' (CVRPLIB rounding: nearest integer)' : '')] };
  }

  /* rounded capacity cut for a customer set S, written on the arcs of the flow model: x(delta+(S)) >= ceil(q(S)/Q) */
  function flowCutRow(I, M, S) {
    const inS = new Uint8Array(I.n); let qs = 0; for (const i of S) { inS[i] = 1; qs += I.dem[i]; }
    const idx = []; M.arcs.forEach(r => { if (r.a < I.n && inS[r.a] && !(r.b < I.n && inS[r.b])) idx.push(r.col); });
    return { idx, val: idx.map(() => 1), lo: Math.ceil(qs / qMax(I) - 1e-9), hi: INF };
  }

  /* values of all model columns for a VRP-Learn solution (warm start / check of the model) */
  function flowValues(I, M, sol) {
    const v = new Float64Array(M.vars.length), n = I.n;
    const arcCol = new Map(); M.arcs.forEach(r => arcCol.set(r.a + ',' + r.b + ',' + r.k, r.col));
    for (const r of sol.routes) {
      if (!r.nodes.length) continue;
      const path = [n + r.d].concat(r.nodes, [n + r.d]);
      let load = 0; for (const c of r.nodes) load += I.dem[c];
      for (let s = 0; s + 1 < path.length; s++) {
        const a = path[s], b = path[s + 1], col = arcCol.get(a + ',' + b + ',' + r.d);
        if (col === undefined) return null;                    // the solution uses an arc the model does not have
        v[col] = 1;
        if (b < n) { v[M.flowOf.get(a + ',' + b)] = load; load -= I.dem[b]; }
      }
    }
    return v;
  }

  /* routes from 0/1 arc values (by column index); throws when the values do not form routes */
  function decodeFlow(I, M, val) {
    const n = I.n, next = new Int32Array(n).fill(-1), nextK = new Int32Array(n).fill(-1), starts = [];
    for (const r of M.arcs) {
      if (!(val[r.col] > 0.5)) continue;
      if (r.a >= n) starts.push(r);
      else { if (next[r.a] >= 0) throw new Error('customer ' + (r.a + 1) + ' is left twice'); next[r.a] = r.b; nextK[r.a] = r.k; }
    }
    const seen = new Uint8Array(n), routes = [];
    for (const s of starts) {
      const nodes = []; let v = s.b, guard = 0;
      while (v < n) {
        if (seen[v]++) throw new Error('customer ' + (v + 1) + ' is visited twice');
        nodes.push(v); if (++guard > n) throw new Error('a route does not return to a depot');
        v = next[v]; if (v < 0) throw new Error('a route ends at customer ' + (nodes[nodes.length - 1] + 1));
      }
      if (v !== s.a) throw new Error('a route leaves depot ' + (s.a - n + 1) + ' but ends at depot ' + (v - n + 1));
      routes.push({ d: s.a - n, nodes });
    }
    const miss = []; for (let i = 0; i < n; i++) if (!seen[i]) miss.push(i + 1);
    if (miss.length) throw new Error('customers not on a route from a depot (subtour?): ' + miss.slice(0, 10).join(', ') + (miss.length > 10 ? ' …' : ''));
    return { routes };
  }

  /* ------------------------------------------------------------------ bound model (LP + rounded capacity cuts) */
  function boundModel(I) {
    const n = I.n, t = I.t, N = I.N, D = I.D, q = I.dem, QM = qMax(I);
    const vars = [], rows = [], edges = [];                      // edge: {i, j, col}; j = n means the (merged) depot
    const inc = Array.from({ length: n }, () => []);
    for (let i = 0; i < n; i++) {
      let c0 = INF; for (let k = 0; k < t; k++) c0 = Math.min(c0, D[(n + k) * N + i]);
      vars.push({ name: 'y_d_' + lab(I, i), cost: c0, lb: 0, ub: 2, type: 'C' }); edges.push({ i, j: n, col: vars.length - 1 }); inc[i].push(edges.length - 1);
    }
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (q[i] + q[j] <= QM) {
      vars.push({ name: 'y_' + lab(I, i) + '_' + lab(I, j), cost: D[i * N + j], lb: 0, ub: 1, type: 'C' });
      edges.push({ i, j, col: vars.length - 1 }); inc[i].push(edges.length - 1); inc[j].push(edges.length - 1);
    }
    for (let i = 0; i < n; i++) rows.push({ name: 'deg_' + lab(I, i), idx: inc[i].map(e => edges[e].col), val: inc[i].map(() => 1), lo: 2, hi: 2 });
    const dep = edges.slice(0, n).map(e => e.col);
    let fl = 0; for (let k = 0; k < t; k++) fl += I.fleet[k];
    rows.push({ name: 'depot', idx: dep, val: dep.map(() => 1), lo: 2 * Math.ceil(sumDem(I) / QM - 1e-9), hi: fl < BIG ? 2 * fl : INF });
    return { kind: 'bound', name: I.name, vars, rows, edges, inc, QM };
  }
  /* y(delta(S)) >= 2 r(S), or the equivalent y(E(S)) <= |S| - r(S) (degree equations), whichever has fewer nonzeros */
  function boundCutRow(I, B, S) {
    const inS = new Uint8Array(I.n); let qs = 0; for (const i of S) { inS[i] = 1; qs += I.dem[i]; }
    const r = Math.ceil(qs / B.QM - 1e-9), cross = [], inside = [];
    B.edges.forEach(e => { const a = inS[e.i], b = e.j < I.n ? inS[e.j] : 0; if (a !== b) cross.push(e.col); else if (a && b) inside.push(e.col); });
    if (inside.length < cross.length) return { idx: inside, val: inside.map(() => 1), lo: -INF, hi: S.length - r };
    return { idx: cross, val: cross.map(() => 1), lo: 2 * r, hi: INF };
  }

  /* Separation of rounded capacity inequalities for an LP point y (by column).  Heuristics:
   *  (a) connected components of the support graph on the customers (edges with y > eps) and of the graph with y >= 0.5;
   *  (b) greedy growth from every customer: add the customer with the largest y(S:j) while |S| <= n - 1,
   *      keeping every violated set found on the way (Lysgaard, Letchford and Eglese 2004, section 3, "greedy").
   * Returns up to maxCuts violated sets (arrays of customer indices), most violated first. */
  function separateRCC(I, B, y, o) {
    o = o || {};
    const n = I.n, q = I.dem, QM = B.QM, tol = o.tol || 1e-4, maxCuts = o.maxCuts || Math.max(20, 2 * n);
    const W = Array.from({ length: n }, () => new Map()), deg0 = new Float64Array(n);
    for (const e of B.edges) {
      const v = y[e.col]; if (!(v > 1e-7)) continue;
      if (e.j === n) deg0[e.i] += v; else { W[e.i].set(e.j, v); W[e.j].set(e.i, v); }
    }
    const found = new Map();
    const consider = S => {
      if (S.length < 1 || S.length >= n + 1) return;
      let qs = 0; for (const i of S) qs += q[i];
      const need = 2 * Math.ceil(qs / QM - 1e-9);
      let cut = 0; const inS = new Set(S);
      for (const i of S) { cut += deg0[i]; for (const [j, v] of W[i]) if (!inS.has(j)) cut += v; }
      const viol = need - cut;
      if (viol > tol) { const key = S.slice().sort((a, b) => a - b).join(','); if (!found.has(key)) found.set(key, { S: S.slice(), viol: viol / Math.sqrt(S.length) }); }
    };
    const components = thr => {
      const comp = new Int32Array(n).fill(-1); let c = 0;
      for (let s = 0; s < n; s++) {
        if (comp[s] >= 0) continue; const st = [s], S = []; comp[s] = c;
        while (st.length) { const v = st.pop(); S.push(v); for (const [j, w] of W[v]) if (w >= thr && comp[j] < 0) { comp[j] = c; st.push(j); } }
        consider(S); c++;
      }
    };
    components(1e-6); components(0.5);
    for (let s = 0; s < n && found.size < 4 * maxCuts; s++) {          // greedy growth
      const inS = new Uint8Array(n), att = new Float64Array(n), S = [s]; inS[s] = 1;
      let cut = deg0[s]; for (const [j, v] of W[s]) { cut += v; att[j] += v; }
      let qs = q[s];
      while (S.length < n - 1) {
        let bj = -1, bv = -1;
        for (let j = 0; j < n; j++) if (!inS[j] && att[j] > 1e-9 && (att[j] > bv + 1e-12 || (Math.abs(att[j] - bv) <= 1e-12 && q[j] > q[bj]))) { bv = att[j]; bj = j; }
        if (bj < 0) break;
        let dj = deg0[bj]; for (const [, v] of W[bj]) dj += v;              // y(delta(j)) = 2 in a feasible LP point
        cut += dj - 2 * att[bj]; inS[bj] = 1; S.push(bj); qs += q[bj];
        for (const [j, v] of W[bj]) att[j] += v;
        if (2 * Math.ceil(qs / QM - 1e-9) - cut > tol) consider(S);
      }
    }
    return [...found.values()].sort((a, b) => b.viol - a.viol).slice(0, maxCuts).map(f => f.S);
  }

  /* ------------------------------------------------------------------ model files */
  const num = x => { if (Number.isInteger(x)) return String(x); const s = (+x.toPrecision(15)).toString(); return s; };
  function writeLP(M, extraRows) {
    const out = [], rows = M.rows.concat(extraRows || []);
    (M.comment || []).forEach(c => out.push('\\ ' + c));
    out.push('\\ Written by VRP-Learn (https://github.com/MicheleCedolin/VRP-Learn); solve it with any MIP solver, e.g. gurobi_cl ResultFile=model.sol model.lp');
    const terms = (idx, val) => {
      const parts = idx.map((c, k) => (val[k] < 0 ? '- ' : '+ ') + (Math.abs(val[k]) === 1 ? '' : num(Math.abs(val[k])) + ' ') + M.vars[c].name);
      const lines = []; for (let k = 0; k < parts.length; k += 8) lines.push(parts.slice(k, k + 8).join(' '));
      return lines.join('\n   ') || '0 ' + M.vars[0].name;
    };
    out.push('Minimize');
    const oi = [], ov = []; M.vars.forEach((v, c) => { if (v.cost !== 0) { oi.push(c); ov.push(v.cost); } });
    out.push(' obj: ' + terms(oi, ov));
    out.push('Subject To');
    rows.forEach((r, k) => {
      const nm = r.name || 'cut' + (k + 1), body = terms(r.idx, r.val);
      if (r.lo === r.hi) out.push(' ' + nm + ': ' + body + ' = ' + num(r.lo));
      else {
        if (isFinite(r.lo)) out.push(' ' + nm + (isFinite(r.hi) ? '_lo' : '') + ': ' + body + ' >= ' + num(r.lo));
        if (isFinite(r.hi)) out.push(' ' + nm + (isFinite(r.lo) ? '_hi' : '') + ': ' + body + ' <= ' + num(r.hi));
      }
    });
    out.push('Bounds');
    M.vars.forEach(v => { if (v.type !== 'B') out.push(' ' + num(v.lb) + ' <= ' + v.name + ' <= ' + (isFinite(v.ub) ? num(v.ub) : '+inf')); });
    const bin = M.vars.filter(v => v.type === 'B').map(v => v.name);
    if (bin.length) { out.push('Binaries'); for (let k = 0; k < bin.length; k += 10) out.push(' ' + bin.slice(k, k + 10).join(' ')); }
    out.push('End');
    return out.join('\n') + '\n';
  }
  function writeMPS(M, extraRows) {                       // free MPS (names have no spaces)
    const rows = [], out = [];
    M.rows.concat(extraRows || []).forEach((r, k) => {
      const nm = r.name || 'cut' + (k + 1);
      if (r.lo === r.hi) rows.push({ nm, s: 'E', rhs: r.lo, r });
      else {
        if (isFinite(r.lo)) rows.push({ nm: nm + (isFinite(r.hi) ? '_lo' : ''), s: 'G', rhs: r.lo, r });
        if (isFinite(r.hi)) rows.push({ nm: nm + (isFinite(r.lo) ? '_hi' : ''), s: 'L', rhs: r.hi, r });
      }
    });
    const cols = M.vars.map(() => []);
    rows.forEach(R => R.r.idx.forEach((c, k) => cols[c].push([R.nm, R.r.val[k]])));
    (M.comment || []).forEach(c => out.push('* ' + c));
    out.push('NAME ' + String(M.name || 'vrp').replace(/\s+/g, '_'), 'ROWS', ' N obj');
    rows.forEach(R => out.push(' ' + R.s + ' ' + R.nm));
    out.push('COLUMNS');
    let inInt = false;
    M.vars.forEach((v, c) => {
      const isInt = v.type !== 'C';
      if (isInt && !inInt) { out.push(" MARKER 'MARKER' 'INTORG'"); inInt = true; }
      if (!isInt && inInt) { out.push(" MARKER 'MARKER' 'INTEND'"); inInt = false; }
      if (v.cost !== 0) out.push(' ' + v.name + ' obj ' + num(v.cost));
      cols[c].forEach(([r, a]) => out.push(' ' + v.name + ' ' + r + ' ' + num(a)));
      if (v.cost === 0 && !cols[c].length) out.push(' ' + v.name + ' obj 0');
    });
    if (inInt) out.push(" MARKER 'MARKER' 'INTEND'");
    out.push('RHS');
    rows.forEach(R => { if (R.rhs !== 0) out.push(' rhs ' + R.nm + ' ' + num(R.rhs)); });
    out.push('BOUNDS');
    M.vars.forEach(v => {
      if (v.type === 'B') out.push(' BV bnd ' + v.name);
      else { if (v.lb !== 0) out.push(' LO bnd ' + v.name + ' ' + num(v.lb)); if (isFinite(v.ub)) out.push(' UP bnd ' + v.name + ' ' + num(v.ub)); }
    });
    out.push('ENDATA');
    return out.join('\n') + '\n';
  }

  /* ------------------------------------------------------------------ solution files */
  /* Reads variable values from the usual solution files: Gurobi .sol ("name value"), CPLEX .sol (XML <variable name= value=>),
   * HiGHS, SCIP, CBC and GLPK-like listings ("[index] name value ..."). Returns a Map name -> value. */
  function parseSolution(text) {
    const m = new Map();
    if (/<variable\s/i.test(text)) {
      const re = /<variable\b([^>]*)\/?>/gi; let a;
      while ((a = re.exec(text))) {
        const nm = /\bname\s*=\s*"([^"]*)"/i.exec(a[1]), vl = /\bvalue\s*=\s*"([^"]*)"/i.exec(a[1]);
        if (nm && vl && isFinite(+vl[1])) m.set(nm[1], +vl[1]);
      }
      return m;
    }
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.replace(/#.*$/, '').trim(); if (!line) continue;
      const p = line.split(/\s+/);
      let k = 0; if (/^\d+$/.test(p[0]) && p.length >= 3) k = 1;               // CBC / GLPK: index first
      if (p[k] === '**') k++;
      const name = p[k], v = Number(p[k + 1]);
      if (name && /^[xf]_[cd]\d+_[cd]\d+(_k\d+)?$/.test(name) && isFinite(v)) m.set(name, v);
    }
    return m;
  }
  function solutionFromFile(I, M, text) {
    const vals = parseSolution(text);
    if (!vals.size) throw new Error('no variable values of this model were found in the file (expected names such as x_d1_c3)');
    const val = new Float64Array(M.vars.length); let hit = 0, unknown = 0;
    const colOf = new Map(M.vars.map((v, c) => [v.name, c]));
    for (const [k, v] of vals) { const c = colOf.get(k); if (c === undefined) unknown++; else { val[c] = v; hit++; } }
    if (!hit) throw new Error('the variable names in the file do not belong to the model of this instance');
    const sol = decodeFlow(I, M, val);
    return { sol, unknown };
  }

  /* ------------------------------------------------------------------ solver helpers (HiGHS persistent API) */
  function toHighs(M, h) {
    const nr = M.rows.length, starts = new Int32Array(nr + 1); let nz = 0;
    M.rows.forEach((r, k) => { starts[k] = nz; nz += r.idx.length; }); starts[nr] = nz;
    const indices = new Int32Array(nz), values = new Float64Array(nz); let p = 0;
    M.rows.forEach(r => { for (let k = 0; k < r.idx.length; k++) { indices[p] = r.idx[k]; values[p++] = r.val[k]; } });
    const hi = h.infinity, fix = x => (x === INF ? hi : x === -INF ? -hi : x);
    return {
      numCols: M.vars.length, numRows: nr,
      colCost: Float64Array.from(M.vars, v => v.cost), colLower: Float64Array.from(M.vars, v => fix(v.lb)), colUpper: Float64Array.from(M.vars, v => fix(v.ub)),
      rowLower: Float64Array.from(M.rows, r => fix(r.lo)), rowUpper: Float64Array.from(M.rows, r => fix(r.hi)),
      matrix: { format: 'csr', numRows: nr, numCols: M.vars.length, starts, indices, values },
      integrality: Int32Array.from(M.vars, v => (v.type === 'C' ? 0 : 1)),
    };
  }
  function addRows(model, rows, h) {
    for (const r of rows) model.addRow(r.lo === -INF ? -h.infinity : r.lo, r.hi === INF ? h.infinity : r.hi, { indices: Int32Array.from(r.idx), values: Float64Array.from(r.val) });
  }

  /* LP bound by rounds of capacity cuts. report(ev) receives {round, lb, cuts, seconds}. Returns {lb, rounds, cuts (sets), seconds, status}. */
  function lpBound(I, h, o) {
    o = o || {};
    const t0 = Date.now(), limit = (o.seconds || 30) * 1000, B = boundModel(I), model = h.createModel(toHighs(B, h));
    const base = B.rows.length, integral = isIntegral(I), lbOf = v => (integral ? Math.ceil(v - 1e-6) : v);
    let lb = -INF, round = 0, status = 'no violated capacity cut found', sets = [], rows = [], total = 0;
    try {
      model.options.set({ output_flag: false });
      model.options.set('solver', 'simplex');
      for (;;) {
        model.run();
        if (model.getModelStatus() !== h.constants.modelStatus.optimal) { status = 'LP status ' + model.getModelStatus(); break; }
        lb = Math.max(lb, model.getObjectiveValue());
        const sol = model.getSolution(), y = sol.colValue;
        if (o.report) o.report({ round, lb: lbOf(lb), raw: lb, cuts: sets.length, seconds: (Date.now() - t0) / 1000 });
        if (Date.now() - t0 >= limit) { status = 'time limit'; break; }
        if (round >= (o.maxRounds || 1000)) { status = 'round limit'; break; }
        if (o.shouldStop && o.shouldStop()) { status = 'stopped'; break; }
        const S = separateRCC(I, B, y, { maxCuts: Math.max(20, Math.min(I.n, 150)) });
        if (!S.length) break;
        /* keep the LP small: drop the cuts that are slack at the current point (they can be found again later) */
        const drop = [];
        rows.forEach((r, k) => { const a = sol.rowValue[base + k]; if ((isFinite(r.lo) && a > r.lo + 1e-3) || (isFinite(r.hi) && a < r.hi - 1e-3)) drop.push(k); });
        if (drop.length > 50 || (drop.length && rows.length > 4 * I.n)) {
          const keep = new Uint8Array(rows.length).fill(1); drop.forEach(k => { keep[k] = 0; });
          model.deleteRows({ kind: 'set', indices: Int32Array.from(drop, k => base + k) });
          rows = rows.filter((_, k) => keep[k]); sets = sets.filter((_, k) => keep[k]);
        }
        const add = S.map(s => boundCutRow(I, B, s));
        addRows(model, add, h); add.forEach(r => rows.push(r)); S.forEach(s => sets.push(s)); total += S.length; round++;
      }
    } catch (e) {
      status = 'solver stopped (' + (e && e.message ? e.message.slice(0, 60) : 'error') + '); bound of the last LP kept';
      o.crashed = true;
    } finally { try { model.dispose(); } catch (e) { /* the runtime may be gone after an abort */ } }
    return { lb: lbOf(lb), raw: lb, rounds: round, cuts: sets, generated: total, seconds: (Date.now() - t0) / 1000, status, crashed: !!o.crashed };
  }
  /* MIP of the flow model. o: {seconds, start: VRP-Learn solution used as first incumbent, cuts: customer sets (capacity
   * cuts added as rows), report(ev) with {lb, ub, gap, nodes, seconds}, incumbent(sol, cost), shouldStop()}. */
  function mipSolve(I, h, o) {
    o = o || {};
    const M = flowModel(I), extra = (o.cuts || []).map(S => flowCutRow(I, M, S));
    const model = h.createModel(toHighs(M, h)), cb = h.constants.callbackType, t0 = Date.now();
    let lastReport = 0, ub = INF, lbSeen = -INF, best = null;
    const integral = isIntegral(I);
    try {
      if (extra.length) addRows(model, extra, h);
      model.options.set({ output_flag: false, time_limit: o.seconds || 60, mip_rel_gap: o.gap != null ? o.gap : 1e-6 });
      if (integral) model.options.set('mip_abs_gap', 1 - 1e-6);       // integer costs: a gap below 1 proves optimality
      if (o.start) {
        const v = flowValues(I, M, o.start);
        if (v) { try { model.setSolution({ colValue: v }); best = o.start; ub = costOf(I, o.start); if (o.incumbent) o.incumbent(o.start, ub, 'start'); } catch (e) { /* rejected start: solve without it */ } }
      }
      const progress = (d, force) => {
        if (isFinite(d.mip_dual_bound)) lbSeen = Math.max(lbSeen, d.mip_dual_bound);
        if (isFinite(d.mip_primal_bound) && d.mip_primal_bound < 1e20) ub = Math.min(ub, d.mip_primal_bound);
        const now = Date.now();
        if (o.report && (force || now - lastReport > 250)) {
          lastReport = now;
          o.report({ lb: lbSeen, ub, gap: gapOf(ub, lbSeen), nodes: Number(d.mip_node_count || 0), seconds: (now - t0) / 1000 });
        }
      };
      model.run({
        [cb.mipImprovingSolution](ev) {
          const d = ev.data; progress(d, true);
          if (d.mip_solution && o.incumbent) { try { const s = decodeFlow(I, M, d.mip_solution); best = s; o.incumbent(s, costOf(I, s), 'highs'); } catch (e) { /* ignore */ } }
        },
        [cb.mipLogging](ev) { progress(ev.data, false); },
        [cb.mipInterrupt](ev) { progress(ev.data, false); if (o.shouldStop && o.shouldStop()) ev.interrupt(); },
      });
      const st = model.getModelStatus(), S = h.constants.modelStatus;
      let lb = Number(model.info.get('mip_dual_bound'));
      if (!isFinite(lb)) lb = lbSeen;
      let sol = null;
      try { const cv = model.getSolution().colValue; if (cv && cv.length === M.vars.length && model.info.get('primal_solution_status') === 2) sol = decodeFlow(I, M, cv); } catch (e) { sol = null; }
      if (!sol) sol = best;
      const cost = sol ? costOf(I, sol) : INF;
      if (st === S.optimal && sol) lb = Math.max(lb, integral ? cost : lb);
      const proven = st === S.optimal;
      const res = { status: proven ? 'optimal' : st === S.infeasible ? 'infeasible' : st === S.timeLimit ? 'time limit' : st === S.interrupted ? 'stopped' : 'status ' + st,
        proven, sol, cost, lb: proven ? cost : (integral ? Math.ceil(lb - 1e-6) : lb), nodes: Number(model.info.get('mip_node_count') || 0),
        seconds: (Date.now() - t0) / 1000, vars: M.vars.length, rows: M.rows.length + extra.length, cuts: extra.length };
      res.gap = proven ? 0 : gapOf(res.cost, res.lb);
      return res;
    } finally { model.dispose(); }
  }
  const gapOf = (ub, lb) => (isFinite(ub) && isFinite(lb) && ub > 0 ? Math.max(0, (ub - lb) / ub) : INF);
  function costOf(I, s) {
    let c = 0; const N = I.N;
    for (const r of s.routes) { if (!r.nodes.length) continue; const d = I.n + r.d; let p = d; for (const v of r.nodes) { c += I.D[p * N + v]; p = v; } c += I.D[p * N + d]; }
    return c;
  }
  function isIntegral(I) { for (let k = 0; k < I.D.length; k++) if (I.D[k] !== Math.round(I.D[k])) return false; return true; }

  return { LIMITS, checkModelable, flowModel, flowCutRow, flowValues, decodeFlow, boundModel, boundCutRow, separateRCC,
    writeLP, writeMPS, parseSolution, solutionFromFile, toHighs, addRows, lpBound, mipSolve, costOf, gapOf, isIntegral };
});
