/* Step traces of construction heuristics for the Learn page animations (anim.js).  Teaching code only: the Solver
 * does not call this file.
 *   nn(I)        nearest neighbour, the same rule as VRP.nearestNeighbour (tests/construct_trace.cjs checks that both
 *                build identical routes); events {d, c, dist, newRoute, skipped: [nearer customers that do not fit]}
 *   cheapest(I)  cheapest insertion over the routes of all depots (the Solver has no such construction);
 *                events {c, d, route, pos, delta, newRoute, prev, next}
 * Both return {routes: [{d, nodes}], events}.  Capacity and maximum duration are respected; the fleet size is not
 * repaired here (VRP.nearestNeighbour additionally calls repairFleet, which changes nothing when the fleet suffices). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.VRPTrace = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const EPS = 1e-9, INF = Infinity;

  function nearestDepot(I, c) {
    let b = 0, bd = INF;
    for (let d = 0; d < I.t; d++) { const x = I.D[c * I.N + I.n + d]; if (x < bd) { bd = x; b = d; } }
    return b;
  }

  function nn(I) {
    const routes = [], events = [], N = I.N, D = I.D;
    for (let d = 0; d < I.t; d++) {
      const todo = new Set(); for (let c = 0; c < I.n; c++) if (nearestDepot(I, c) === d) todo.add(c);
      const dn = I.n + d;
      while (todo.size) {
        const cur = []; let load = 0, pos = dn, dur = 0;
        for (;;) {
          let b = -1, bd = INF; const skipped = [];
          for (const c of todo) {
            const fits = load + I.dem[c] <= I.Q[d] + EPS && dur + D[pos * N + c] + I.srv[c] + D[c * N + dn] <= I.Dmax[d] + EPS;
            if (!fits) { skipped.push(c); continue; }
            if (D[pos * N + c] < bd) { bd = D[pos * N + c]; b = c; }
          }
          if (b < 0) break;
          events.push({ d, c: b, dist: bd, newRoute: cur.length === 0, from: pos, skipped: skipped.filter(c => D[pos * N + c] < bd) });
          cur.push(b); todo.delete(b); load += I.dem[b]; dur += D[pos * N + b] + I.srv[b]; pos = b;
        }
        if (!cur.length) { const c = todo.values().next().value; todo.delete(c); cur.push(c); events.push({ d, c, dist: D[dn * N + c], newRoute: true, from: dn, skipped: [] }); }
        routes.push({ d, nodes: cur });
      }
    }
    return { routes, events };
  }

  function cheapest(I) {
    const N = I.N, D = I.D, routes = [], events = [], left = new Set();
    for (let c = 0; c < I.n; c++) left.add(c);
    const load = r => r.nodes.reduce((a, c) => a + I.dem[c], 0);
    const dur = (d, nodes) => {
      if (!nodes.length) return 0; const dn = I.n + d; let t = D[dn * N + nodes[0]] + I.srv[nodes[0]];
      for (let k = 1; k < nodes.length; k++) t += D[nodes[k - 1] * N + nodes[k]] + I.srv[nodes[k]];
      return t + D[nodes[nodes.length - 1] * N + dn];
    };
    while (left.size) {
      let best = null;
      for (const c of left) routes.forEach((r, ri) => {
        if (load(r) + I.dem[c] > I.Q[r.d] + EPS) return;
        const dn = I.n + r.d, seq = [dn].concat(r.nodes, [dn]);
        for (let p = 0; p + 1 < seq.length; p++) {
          const a = seq[p], b = seq[p + 1], delta = D[a * N + c] + D[c * N + b] - D[a * N + b];
          if (best && delta >= best.delta - EPS) continue;
          const nodes = r.nodes.slice(0, p).concat([c], r.nodes.slice(p));
          if (dur(r.d, nodes) > I.Dmax[r.d] + EPS) continue;
          best = { c, d: r.d, route: ri, pos: p, delta, newRoute: false, prev: a, next: b };
        }
      });
      if (!best) {                                    // nothing fits: open a new route with the customer farthest from its nearest depot
        let c0 = -1, far = -1;
        for (const c of left) { const d = nearestDepot(I, c), x = D[(I.n + d) * N + c]; if (x > far) { far = x; c0 = c; } }
        const d = nearestDepot(I, c0), dn = I.n + d;
        routes.push({ d, nodes: [] });
        best = { c: c0, d, route: routes.length - 1, pos: 0, delta: 2 * D[dn * N + c0], newRoute: true, prev: dn, next: dn };
      }
      routes[best.route].nodes.splice(best.pos, 0, best.c); left.delete(best.c);
      events.push(best);
    }
    return { routes, events };
  }

  return { nn, cheapest, nearestDepot };
});
