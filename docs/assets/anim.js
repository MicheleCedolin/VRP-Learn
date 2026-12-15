/* Algorithm animations for learn.html.  All three run the real code of vrp.js (the browser solver) on small toy
 * instances; they illustrate how the algorithms work and are not benchmark results.
 *   [data-anim=savings]  Clarke-Wright savings, replayed from VRP.savings(I, trace)
 *   [data-anim=sweep]    sweep construction, replayed from VRP.sweep(I, trace)
 *   [data-anim=mtsweep]  multi-terminal sweep (2 depots), replayed from VRP.sweep(I, trace) on a two-depot instance
 *   [data-anim=nn]       nearest neighbour, replayed from VRPTrace.nn (same routes as VRP.nearestNeighbour)
 *   [data-anim=cheapest] cheapest insertion, replayed from VRPTrace.cheapest (illustration only; not a Solver option)
 *   [data-anim=rr]       ruin & recreate + simulated annealing, stepped live with VRP.createSearch(..., {trace:true}) */
(function () {
  'use strict';
  const V = window.VRP, Z = window.VRPViz;
  if (!V || !Z) return;
  const W = 360, H = 300;

  function geom(I, pad) {
    const xs = [], ys = []; for (let i = 0; i < I.N; i++) { xs.push(I.x[i]); ys.push(I.y[i]); }
    const f = Z.fitter(xs, ys, W, H, pad || 22);
    const P = new Array(I.N); for (let i = 0; i < I.N; i++) P[i] = [f.X(I.x[i]), f.Y(I.y[i])];
    return { f, P };
  }
  const load = (I, nodes) => nodes.reduce((a, c) => a + I.dem[c], 0);
  const cost = (I, rs) => rs.reduce((a, r) => a + V.rCost(I, 0, r), 0);

  /* ---------------------------------------------------------------- savings */
  function savingsDemo(root) {
    const I = V.generate(12, 1, 7, { grid: 100, capacity: 60 }), Q = I.Q[0], g = geom(I), dep = g.P[I.n];
    const tr = []; V.savings(I, tr);
    /* accepted merges, and before each merge the first rejected link of each kind: capacity ('limit') and a customer that is
       no longer at an end of its route ('ends', so the two routes cannot be joined through it) */
    const frames = []; let gap = [];
    const flush = () => {
      const kinds = [];
      gap.forEach(e => { if (!kinds.includes(e.why)) kinds.push(e.why); });
      kinds.forEach(w => { const of = gap.filter(e => e.why === w); frames.push({ type: w === 'limit' ? 'rej' : 'inner', e: of[0], more: of.length - 1 }); });
      gap = [];
    };
    for (const e of tr) {
      if (e.ok) { flush(); frames.push({ type: 'merge', e }); }
      else if (e.why === 'limit' || e.why === 'ends') gap.push(e);
    }
    flush();
    const key = r => r.join(',');
    const routesAt = k => {
      let rs = []; for (let c = 0; c < I.n; c++) rs.push([c]);
      for (let q = 0; q < k; q++) {
        const f = frames[q]; if (f.type !== 'merge') continue;
        const a = key(f.e.A), b = key(f.e.B);
        rs = rs.filter(r => { const s = key(r); return s !== a && s !== b; }); rs.push(f.e.M.slice());
      }
      return rs;
    };
    const nm = c => String(c + 1);
    function frame(k) {
      const rs = routesAt(k), f = k ? frames[k - 1] : null;
      const multi = rs.filter(r => r.length > 1).sort((a, b) => Math.min.apply(null, a) - Math.min.apply(null, b));
      const cen = multi.map(r => [r.reduce((a, c) => a + g.P[c][0], 0) / r.length, r.reduce((a, c) => a + g.P[c][1], 0) / r.length]);
      const rank = Z.colourRank(cen, dep[0], dep[1]);
      let s = '';
      rs.filter(r => r.length === 1).forEach(r => { s += Z.seg(dep, g.P[r[0]], 'stroke:var(--muted);stroke-width:1;opacity:.7'); });
      multi.forEach((r, q) => { s += Z.poly([dep].concat(r.map(c => g.P[c]), [dep]), 'stroke:' + Z.col(rank[q]) + ';stroke-width:2.2'); });
      if (f && f.type === 'merge') s += Z.seg(g.P[f.e.i], g.P[f.e.j], 'stroke:var(--ok);stroke-width:4;opacity:.55');
      if (f && (f.type === 'rej' || f.type === 'inner')) s += Z.seg(g.P[f.e.i], g.P[f.e.j], 'stroke:var(--bad);stroke-width:2.4;stroke-dasharray:5 4');
      for (let c = 0; c < I.n; c++) s += Z.dot(g.P[c], 5.5) + Z.label(g.P[c], nm(c) + ' (' + I.dem[c] + ')', 7, -7, 'fill:var(--ink)');
      if (f) [f.e.i, f.e.j].forEach(c => { s += Z.ring(g.P[c], 9, f.type === 'merge' ? 'var(--ok)' : 'var(--bad)'); });
      s += Z.depotMark(dep, 6, 'depot');
      let cap;
      if (!f) cap = 'Start: every customer has its own round trip from the depot (grey spokes). Numbers show customer (demand); capacity Q = ' + Q + '. Press Play or Step.';
      else {
        const sav = f.e.s.toFixed(1), ij = nm(f.e.i) + ',' + nm(f.e.j);
        if (f.type === 'merge') cap = 'Link (' + ij + ') has the largest remaining saving s = c(0,' + nm(f.e.i) + ') + c(0,' + nm(f.e.j) + ') − c(' + ij + ') = ' + sav +
          '. The two routes can be joined at their ends; merged load ' + load(I, f.e.M) + ' ≤ ' + Q + ', so the link is accepted.';
        else if (f.type === 'rej') cap = 'Link (' + ij + ') saves ' + sav + ' but the merged route would carry ' + load(I, f.e.M) + ' > ' + Q + ', so it is rejected' +
          (f.more ? (f.more === 1 ? ' (as is 1 more link' : ' (as are ' + f.more + ' more links') + ' for the same reason before the next merge).' : '.');
        else {
          const inner = [f.e.i, f.e.j].filter(c => { const r = rs.find(x => x.includes(c)); return r && r.length > 2 && r[0] !== c && r[r.length - 1] !== c; });
          cap = 'Link (' + ij + ') saves ' + sav + ' but customer ' + (inner.length ? inner.map(nm).join(' and ') : nm(f.e.i)) +
            ' is already inside a route, not next to the depot. Routes can only be joined at their ends, so the link is skipped' +
            (f.more ? (f.more === 1 ? ' (as is 1 more link' : ' (as are ' + f.more + ' more links') + ' for the same reason before the next merge).' : '.');
        }
      }
      return { svg: s, cap, stat: 'routes ' + rs.length + ' · total distance ' + cost(I, rs).toFixed(1) + (k === frames.length ? ' · no feasible link left, construction finished' : '') };
    }
    Z.player(root, { n: frames.length, W, H, ms: 850, alt: 'Clarke–Wright savings algorithm on a 12-customer toy instance', label: 'Savings step', frame });
  }

  /* ---------------------------------------------------------------- sweep */
  function sweepDemo(root) {
    const I = V.generate(12, 1, 7, { grid: 100, capacity: 60 }), Q = I.Q[0], g = geom(I), dep = g.P[I.n];
    const tr = {}; V.sweep(I, tr);
    const ev = tr.events, start = tr.start, R = 70 * 1.0;
    const nm = c => String(c + 1);
    function frame(k) {
      const groups = [];
      for (let q = 0; q < k; q++) { if (ev[q].newRoute) groups.push([]); groups[groups.length - 1].push(ev[q].c); }
      const theta = start + (k ? ev[k - 1].ang : 0);
      const tip = [g.f.X(I.x[I.n] + R * Math.cos(theta)), g.f.Y(I.y[I.n] + R * Math.sin(theta))];
      const swept = new Map(); groups.forEach((r, q) => r.forEach(c => swept.set(c, q)));
      let s = Z.seg(dep, tip, 'stroke:var(--accent);stroke-width:1.6;stroke-dasharray:6 4');
      groups.forEach((r, q) => {
        const open = q === groups.length - 1 && k < ev.length;
        s += Z.poly([dep].concat(r.map(c => g.P[c]), open ? [] : [dep]), 'stroke:' + Z.col(q) + ';stroke-width:2.2');
        if (open) s += Z.seg(g.P[r[r.length - 1]], dep, 'stroke:' + Z.col(q) + ';stroke-width:1.2;stroke-dasharray:3 4;opacity:.7');
      });
      for (let c = 0; c < I.n; c++) {
        const q = swept.get(c);
        s += Z.dot(g.P[c], 5.5, q === undefined ? 'var(--panel)' : Z.col(q)) + Z.label(g.P[c], nm(c) + ' (' + I.dem[c] + ')', 7, -7, 'fill:var(--ink)');
      }
      if (k) s += Z.ring(g.P[ev[k - 1].c], 9, 'var(--accent)');
      s += Z.depotMark(dep, 6, 'depot');
      const deg = a => Math.round(a * 180 / Math.PI);
      let cap;
      if (!k) cap = 'Start: a ray from the depot at the starting angle (' + deg(start) + '°, measured counter-clockwise from east). The ray turns counter-clockwise; customers are visited in the order it meets them, and a route is closed when the next customer no longer fits (Q = ' + Q + ').';
      else {
        const e = ev[k - 1], last = groups[groups.length - 1], prev = groups[groups.length - 2];
        cap = 'Customer ' + nm(e.c) + ' at ' + deg(e.ang) + '° from the start: ' + (e.newRoute
          ? (k === 1 ? 'first route opened.' : 'adding it to route ' + (groups.length - 1) + ' would exceed Q (load ' + load(I, prev) + ' + ' + I.dem[e.c] + ' > ' + Q + '), so that route is closed and a new one is opened.')
          : 'added to the current route (load ' + load(I, last) + ' ≤ ' + Q + ').');
      }
      return { svg: s, cap, stat: groups.length + ' route' + (groups.length === 1 ? '' : 's') + ' so far' + (k === ev.length ? ' · all customers swept; the solver tries 12 start angles and keeps the cheapest result' : '') };
    }
    Z.player(root, { n: ev.length, W, H, ms: 700, alt: 'Sweep construction on a 12-customer toy instance', label: 'Sweep step', frame });
  }

  /* ---------------------------------------------------------------- multi-terminal sweep */
  function mtSweepDemo(root) {
    const I = V.generate(16, 2, 3, { grid: 100, capacity: 60 }), Q = I.Q[0], g = geom(I);
    const tr = {}; V.sweep(I, tr);
    const ev = tr.events, start = tr.start, R = 45;
    const nm = c => String(c + 1), dname = d => 'D' + (d + 1), DP = d => g.P[I.n + d];
    const home = []; for (let c = 0; c < I.n; c++) home.push(V.internals.nearestDepot(I, c));
    const tint = d => d === 0 ? 'var(--c7)' : 'var(--c4)';
    function frame(k) {
      let s = '';
      if (k >= 1) for (let c = 0; c < I.n; c++) if (k === 1) s += Z.seg(g.P[c], DP(home[c]), 'stroke:' + tint(home[c]) + ';stroke-width:1.2;stroke-dasharray:3 3;opacity:.8');
      const groups = [];                                      // [{d, nodes}]
      for (let q = 0; q < k - 1; q++) { if (ev[q].newRoute) groups.push({ d: ev[q].d, nodes: [] }); groups[groups.length - 1].nodes.push(ev[q].c); }
      const e = k >= 2 ? ev[k - 2] : null;
      if (e) {
        const theta = start + e.ang, dp = I.n + e.d;
        const tip = [g.f.X(I.x[dp] + R * Math.cos(theta)), g.f.Y(I.y[dp] + R * Math.sin(theta))];
        s += Z.seg(DP(e.d), tip, 'stroke:var(--accent);stroke-width:1.6;stroke-dasharray:6 4');
      }
      const swept = new Map();
      groups.forEach((r, q) => {
        r.nodes.forEach(c => swept.set(c, q));
        const open = q === groups.length - 1 && k - 1 < ev.length && e && e.d === r.d;
        s += Z.poly([DP(r.d)].concat(r.nodes.map(c => g.P[c]), open ? [] : [DP(r.d)]), 'stroke:' + Z.col(q) + ';stroke-width:2.2');
        if (open) s += Z.seg(g.P[r.nodes[r.nodes.length - 1]], DP(r.d), 'stroke:' + Z.col(q) + ';stroke-width:1.2;stroke-dasharray:3 4;opacity:.7');
      });
      for (let c = 0; c < I.n; c++) {
        const q = swept.get(c);
        s += Z.dot(g.P[c], 5.5, q === undefined ? 'var(--panel)' : Z.col(q)) + Z.label(g.P[c], nm(c) + ' (' + I.dem[c] + ')', 7, -7, 'fill:var(--ink)');
        if (k >= 1 && q === undefined) s += Z.ring(g.P[c], 7.5, tint(home[c]), 1.4);
      }
      if (e) s += Z.ring(g.P[e.c], 10, 'var(--accent)');
      for (let d = 0; d < I.t; d++) s += Z.depotMark(DP(d), 6, dname(d));
      const deg = a => Math.round(a * 180 / Math.PI);
      let cap;
      if (k === 0) cap = 'Start: two depots (D1, D2), 16 customers, capacity Q = ' + Q + ' per vehicle. Numbers show customer (demand). The method works in two phases: assign, then sweep.';
      else if (k === 1) cap = 'Phase 1, assignment: every customer is given to its nearest depot (dashed lines; ring colour = depot). D1 serves ' + home.filter(d => d === 0).length + ' customers and D2 serves ' + home.filter(d => d === 1).length + '. From now on each depot is a separate single-depot problem.';
      else {
        const last = groups[groups.length - 1], prev = groups.length > 1 ? groups[groups.length - 2] : null;
        const first = k === 2 || ev[k - 3].d !== e.d;
        cap = 'Phase 2, sweep around ' + dname(e.d) + ': customer ' + nm(e.c) + ' at ' + deg(e.ang) + '° from the start ray. ' + (e.newRoute
          ? (first ? 'First route of ' + dname(e.d) + ' opened.' : 'Adding it would exceed Q (load ' + (prev ? load(I, prev.nodes) : 0) + ' + ' + I.dem[e.c] + ' > ' + Q + '), so that route is closed and a new one is opened.')
          : 'Added to the current route (load ' + load(I, last.nodes) + ' ≤ ' + Q + ').');
      }
      const done = k === ev.length + 1;
      const tot = groups.reduce((a, r) => a + V.rCost(I, r.d, r.nodes), 0);
      return { svg: s, cap, stat: groups.length + ' route' + (groups.length === 1 ? '' : 's') + (done ? ' · total distance ' + tot.toFixed(1) + ' · both depots swept; the solver tries 12 start angles and keeps the cheapest result (shown)' : '') };
    }
    Z.player(root, { n: ev.length + 1, W, H, ms: 750, alt: 'Multi-terminal sweep on a two-depot, 16-customer toy instance', label: 'Multi-terminal sweep step', frame });
  }

  /* ---------------------------------------------------------------- nearest neighbour */
  function nnDemo(root) {
    const T = window.VRPTrace; if (!T) return;
    const I = V.generate(12, 1, 7, { grid: 100, capacity: 60 }), Q = I.Q[0], g = geom(I), dep = g.P[I.n];
    const ev = T.nn(I).events, nm = c => String(c + 1);
    function frame(k) {
      const groups = [];
      for (let q = 0; q < k; q++) { if (ev[q].newRoute) groups.push([]); groups[groups.length - 1].push(ev[q].c); }
      const seen = new Map(); groups.forEach((r, q) => r.forEach(c => seen.set(c, q)));
      const e = k ? ev[k - 1] : null;
      let s = '';
      groups.forEach((r, q) => {
        const open = q === groups.length - 1 && k < ev.length && !(ev[k] && ev[k].newRoute);
        s += Z.poly([dep].concat(r.map(c => g.P[c]), open ? [] : [dep]), 'stroke:' + Z.col(q) + ';stroke-width:2.2');
      });
      if (e) {
        e.skipped.forEach(c => { s += Z.seg(e.from === I.n ? dep : g.P[e.from], g.P[c], 'stroke:var(--bad);stroke-width:1.6;stroke-dasharray:4 4;opacity:.8'); });
        s += Z.seg(e.from === I.n ? dep : g.P[e.from], g.P[e.c], 'stroke:var(--ok);stroke-width:4;opacity:.5');
      }
      for (let c = 0; c < I.n; c++) {
        const q = seen.get(c);
        s += Z.dot(g.P[c], 5.5, q === undefined ? 'var(--panel)' : Z.col(q)) + Z.label(g.P[c], nm(c) + ' (' + I.dem[c] + ')', 7, -7, 'fill:var(--ink)');
      }
      if (e) { s += Z.ring(g.P[e.c], 9, 'var(--ok)'); e.skipped.forEach(c => { s += Z.ring(g.P[c], 9, 'var(--bad)'); }); }
      s += Z.depotMark(dep, 6, 'depot');
      let cap;
      if (!e) cap = 'Start: one vehicle leaves the depot with capacity Q = ' + Q + '. Numbers show customer (demand). At every step it drives to the closest customer that still fits.';
      else {
        const last = groups[groups.length - 1], where = e.from === I.n ? 'the depot' : 'customer ' + nm(e.from);
        cap = (e.newRoute ? (k === 1 ? 'Route 1 starts' : 'No remaining customer fits the previous vehicle, so it returns to the depot. Route ' + groups.length + ' starts') + ': from the depot'
          : 'From ' + where) + ' the nearest feasible customer is ' + nm(e.c) + ' (distance ' + e.dist.toFixed(1) + '); load now ' + load(I, last) + ' / ' + Q + '.' +
          (e.skipped.length ? ' Closer customer' + (e.skipped.length > 1 ? 's ' : ' ') + e.skipped.map(nm).join(', ') + (e.skipped.length > 1 ? ' do' : ' does') + ' not fit (red).' : '');
      }
      const done = k === ev.length, tot = groups.reduce((a, r) => a + V.rCost(I, 0, r), 0);
      return { svg: s, cap, stat: groups.length + ' route' + (groups.length === 1 ? '' : 's') + ' · distance so far ' + tot.toFixed(1) + (done ? ' · all customers served; greedy choices leave long return legs' : '') };
    }
    Z.player(root, { n: ev.length, W, H, ms: 800, alt: 'Nearest neighbour construction on a 12-customer toy instance', label: 'Nearest neighbour step', frame });
  }

  /* ---------------------------------------------------------------- cheapest insertion */
  function cheapestDemo(root) {
    const T = window.VRPTrace; if (!T) return;
    const I = V.generate(12, 1, 7, { grid: 100, capacity: 60 }), Q = I.Q[0], g = geom(I), dep = g.P[I.n];
    const ev = T.cheapest(I).events, nm = c => String(c + 1), P = v => (v >= I.n ? dep : g.P[v]);
    function frame(k) {
      const rs = [];
      for (let q = 0; q < k; q++) { const e = ev[q]; if (e.newRoute) rs.push([]); rs[e.route].splice(e.pos, 0, e.c); }
      const inr = new Map(); rs.forEach((r, q) => r.forEach(c => inr.set(c, q)));
      const e = k ? ev[k - 1] : null;
      let s = '';
      rs.forEach((r, q) => { s += Z.poly([dep].concat(r.map(c => g.P[c]), [dep]), 'stroke:' + Z.col(q) + ';stroke-width:2.2'); });
      if (e && !e.newRoute) {
        s += Z.seg(P(e.prev), P(e.next), 'stroke:var(--bad);stroke-width:2;stroke-dasharray:5 4;opacity:.9');
        s += Z.seg(P(e.prev), g.P[e.c], 'stroke:var(--ok);stroke-width:4;opacity:.5') + Z.seg(g.P[e.c], P(e.next), 'stroke:var(--ok);stroke-width:4;opacity:.5');
      }
      for (let c = 0; c < I.n; c++) {
        const q = inr.get(c);
        s += Z.dot(g.P[c], 5.5, q === undefined ? 'var(--panel)' : Z.col(q)) + Z.label(g.P[c], nm(c) + ' (' + I.dem[c] + ')', 7, -7, 'fill:var(--ink)');
      }
      if (e) s += Z.ring(g.P[e.c], 9, e.newRoute ? 'var(--accent)' : 'var(--ok)');
      s += Z.depotMark(dep, 6, 'depot');
      let cap;
      if (!e) cap = 'Start: no routes yet, capacity Q = ' + Q + '. At every step the algorithm checks every unrouted customer at every position of every route and makes the single insertion that adds the least distance.';
      else if (e.newRoute) cap = (k === 1 ? 'There is no route yet' : 'No unrouted customer fits into any open route') + ', so a new route is opened with the customer farthest from the depot: ' + nm(e.c) + ' (round trip ' + e.delta.toFixed(1) + ').';
      else {
        const a = e.prev >= I.n ? 'depot' : nm(e.prev), b = e.next >= I.n ? 'depot' : nm(e.next);
        cap = 'Cheapest insertion: customer ' + nm(e.c) + ' between ' + a + ' and ' + b + ' of route ' + (e.route + 1) + '. Extra distance c(' + a + ',' + nm(e.c) + ') + c(' + nm(e.c) + ',' + b + ') − c(' + a + ',' + b + ') = ' + e.delta.toFixed(1) +
          '; load ' + load(I, rs[e.route]) + ' ≤ ' + Q + '. The red dashed edge is replaced by the two green ones.';
      }
      const done = k === ev.length, tot = rs.reduce((a, r) => a + V.rCost(I, 0, r), 0);
      return { svg: s, cap, stat: rs.length + ' route' + (rs.length === 1 ? '' : 's') + ' · ' + inr.size + ' / ' + I.n + ' customers routed · distance ' + tot.toFixed(1) + (done ? ' · finished' : '') };
    }
    Z.player(root, { n: ev.length, W, H, ms: 850, alt: 'Cheapest insertion construction on a 12-customer toy instance', label: 'Cheapest insertion step', frame });
  }

  /* ---------------------------------------------------------------- live ruin & recreate */
  function rrDemo(root) {
    const I = V.generate(32, 1, 5, { grid: 100, routeSize: 6 }), g = geom(I, 18), dep = g.P[I.n];
    const init = V.savings(I), ITERS = 4000;
    root.classList.add('anim');
    root.innerHTML = '<div class="figctl animctl"><button type="button" class="secondary" data-a="reset">↺ Reset</button><button type="button" class="secondary" data-a="step">Step ▸</button>' +
      '<button type="button" data-a="play">▶ Play</button><label class="small">speed <select data-a="speed" aria-label="Speed"><option value="slow">slow</option><option value="normal" selected>normal</option><option value="fast">fast</option><option value="turbo">turbo</option></select></label></div>' +
      '<svg class="main" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Live ruin and recreate on a 32-customer toy instance"></svg>' +
      '<p class="animcap"></p><svg class="spark" viewBox="0 0 ' + W + ' 80" role="img" aria-label="Current and best cost per iteration"></svg><p class="animstat small"></p>';
    const svg = root.querySelector('svg.main'), spark = root.querySelector('svg.spark'), cap = root.querySelector('.animcap'), stat = root.querySelector('.animstat'),
      play = root.querySelector('[data-a=play]'), speed = root.querySelector('[data-a=speed]');
    let S, cur, best, phase, before, mv, timer = null;

    function reset() {
      pause(); S = V.createSearch(I, init, { mode: 'sisr', iters: ITERS, seed: 3, trace: true });
      const c0 = V.solCost(I, init); cur = [c0]; best = [c0]; phase = 'start'; before = null; mv = null; draw();
    }
    function iterate() {
      before = V.copySol(S.current); const c0 = V.solCost(I, before); S.step(1); mv = S.lastMove; mv.c0 = c0;
      cur.push(V.solCost(I, S.current)); best.push(S.bestCost);
    }
    function routesSvg(routes, gone, ringCol, dashed) {
      const cen = routes.map(r => [r.nodes.reduce((a, c) => a + g.P[c][0], 0) / r.nodes.length, r.nodes.reduce((a, c) => a + g.P[c][1], 0) / r.nodes.length]);
      const rank = Z.colourRank(cen, dep[0], dep[1]);
      let s = '';
      routes.forEach((r, q) => {
        const seq = [I.n].concat(r.nodes, [I.n]);
        for (let a = 0; a + 1 < seq.length; a++) {
          const bad = dashed && gone && (gone.has(seq[a]) || gone.has(seq[a + 1]));
          s += Z.seg(g.P[seq[a]], g.P[seq[a + 1]], bad ? 'stroke:var(--bad);stroke-width:1.4;stroke-dasharray:4 3;opacity:.85' : 'stroke:' + Z.col(rank[q]) + ';stroke-width:2');
        }
      });
      for (let c = 0; c < I.n; c++) s += Z.dot(g.P[c], 3.6);
      if (gone) gone.forEach(c => { s += Z.ring(g.P[c], 7.5, ringCol); });
      return s + Z.depotMark(dep, 5.5);
    }
    function sparkSvg() {
      const n = cur.length, all = cur.concat(best), lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), pad = 8, h = 80, w = W;
      const X = i => pad + (w - 2 * pad) * i / ITERS, Y = v => h - pad - (h - 2 * pad) * (v - lo) / Math.max(1e-9, hi - lo);
      const stepN = Math.max(1, Math.floor(n / 360)), pc = [], pb = [];
      for (let i = 0; i < n; i += stepN) { pc.push([X(i), Y(cur[i])]); pb.push([X(i), Y(best[i])]); }
      pc.push([X(n - 1), Y(cur[n - 1])]); pb.push([X(n - 1), Y(best[n - 1])]);
      return '<line x1="' + pad + '" y1="' + (h - pad) + '" x2="' + (w - pad) + '" y2="' + (h - pad) + '" style="stroke:var(--line)"/>' +
        Z.poly(pc, 'stroke:var(--muted);stroke-width:1;opacity:.7') + Z.poly(pb, 'stroke:var(--accent);stroke-width:2') +
        '<text x="' + pad + '" y="11" style="font-size:9.5px;fill:var(--muted)">cost per iteration: current (grey), best (blue); axis = 0…' + ITERS + ' iterations</text>';
    }
    function draw() {
      const done = S.iter >= ITERS;
      let s, c;
      if (phase === 'start') { s = routesSvg(S.current.routes); c = 'Start: the savings solution. Each iteration (1) removes several strings of adjacent customers (ruin), (2) greedily reinserts them with random "blinks" (recreate) and (3) accepts the result by a simulated-annealing rule. Toy instance, 32 customers; this is an illustration, not a benchmark.'; }
      else if (phase === 'ruin') { s = routesSvg(before.routes, new Set(mv.removed), 'var(--bad)', true); c = 'Iteration ' + mv.iter + ' · ruin: ' + mv.removed.length + ' customers (red rings) are removed; their edges are shown dashed.'; }
      else if (phase === 'recreate') {
        const d = mv.candCost - mv.c0;
        s = routesSvg(mv.cand, new Set(mv.removed), mv.accepted ? 'var(--ok)' : 'var(--bad)', false);
        c = 'Iteration ' + mv.iter + ' · recreate: the removed customers are reinserted (ringed). Candidate ' + mv.candCost.toFixed(1) + ' vs current ' + mv.c0.toFixed(1) + ' (Δ = ' + (d >= 0 ? '+' : '−') + Math.abs(d).toFixed(1) + ') → ' +
          (mv.accepted ? 'accepted' : 'rejected') + ' (temperature ' + mv.T.toFixed(2) + (mv.accepted && d > 0 ? '; a worse solution can be accepted while T is high' : '') + ').';
      } else { s = routesSvg(S.current.routes); c = 'Fast mode: only the current solution is drawn.'; }
      svg.innerHTML = s; cap.textContent = done ? 'Iteration budget (' + ITERS + ') used up. Press Reset to start again.' : c; spark.innerHTML = sparkSvg();
      stat.textContent = 'iteration ' + S.iter + ' / ' + ITERS + ' · current ' + cur[cur.length - 1].toFixed(1) + ' · best ' + best[best.length - 1].toFixed(1);
      play.textContent = timer ? '❚❚ Pause' : '▶ Play';
    }
    function advance() {                                     // one visual phase; returns the delay before the next one
      const sp = speed.value;
      if (S.iter >= ITERS) { pause(); return 0; }
      if (sp === 'turbo') { for (let q = 0; q < 25 && S.iter < ITERS; q++) iterate(); phase = 'plain'; draw(); return 60; }
      if (sp === 'fast') { iterate(); phase = 'recreate'; draw(); return 140; }
      if (phase === 'ruin') { phase = 'recreate'; draw(); return sp === 'slow' ? 1300 : 700; }
      iterate(); phase = 'ruin'; draw(); return sp === 'slow' ? 1300 : 700;
    }
    function loop() { const d = advance(); if (timer && d) timer = setTimeout(loop, d); }
    function pause() { if (timer) { clearTimeout(timer); timer = null; } play.textContent = '▶ Play'; }
    play.addEventListener('click', () => { if (timer) { pause(); return; } if (S.iter >= ITERS) reset(); timer = setTimeout(loop, 0); play.textContent = '❚❚ Pause'; });
    root.querySelector('[data-a=step]').addEventListener('click', () => { pause(); if (S.iter >= ITERS) reset(); if (phase === 'ruin') { phase = 'recreate'; draw(); } else { iterate(); phase = 'ruin'; draw(); } });
    root.querySelector('[data-a=reset]').addEventListener('click', reset);
    reset();
    root._demo = { reset, pause, get S() { return S; }, get phase() { return phase; } };
  }

  document.querySelectorAll('[data-anim]').forEach(el => {
    const t = el.dataset.anim;
    if (t === 'savings') savingsDemo(el); else if (t === 'sweep') sweepDemo(el); else if (t === 'mtsweep') mtSweepDemo(el);
    else if (t === 'nn') nnDemo(el); else if (t === 'cheapest') cheapestDemo(el); else if (t === 'rr') rrDemo(el);
  });
})();
