/* teach.js - the "Learn by doing" card of the Solver: three short exercises on the loaded instance.
 *   1. Starting solution: build only the construction heuristic chosen in panel 2 and compare its cost with the search result.
 *   2. Savings step by step: the Clarke-Wright savings list of the instance, one link at a time, with the arithmetic of each
 *      saving and the reason a link is accepted or rejected (single depot only).
 *   3. Draw your own routes: click the customers in visiting order, then compare the total distance with the heuristics,
 *      the best search run and the best-known value (single depot only).
 * Uses the hooks of solver.js (window.VRPApp) and the functions of vrp.js; draws its own SVG map so customers can be clicked. */
(function () {
  'use strict';
  const App = window.VRPApp, V = window.VRP;
  if (!App || !V || !document.getElementById('teachCard')) return;
  const $ = id => document.getElementById(id), fmt = App.fmt;
  const NS = 'http://www.w3.org/2000/svg', W = 900, H = 600, PAD = 34;
  const SAVINGS_MAX_N = 60, DRAW_MAX_N = 120;
  const CONSTRUCT = { savings: ['Clarke & Wright savings', V.savings], sweep: ['Sweep', V.sweep], nn: ['Nearest neighbour', V.nearestNeighbour] };
  const name = c => String(c + 1);                       // customers are numbered 1..n, as in the solution files
  const col = k => 'var(--c' + (k % 7 + 1) + ')';
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);

  let I = null, tab = 'start', P = null;                // P: screen position of every node of the loaded instance
  const st = { start: null, sav: null, draw: null };    // state of each exercise

  /* ---------------------------------------------------------------- geometry and drawing */
  function project() {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let v = 0; v < I.N; v++) { x0 = Math.min(x0, I.x[v]); x1 = Math.max(x1, I.x[v]); y0 = Math.min(y0, I.y[v]); y1 = Math.max(y1, I.y[v]); }
    const sc = Math.min((W - 2 * PAD) / (x1 - x0 || 1), (H - 2 * PAD) / (y1 - y0 || 1));
    const ox = (W - sc * (x1 - x0)) / 2, oy = (H - sc * (y1 - y0)) / 2;
    P = Array.from({ length: I.N }, (_, v) => [ox + (I.x[v] - x0) * sc, H - oy - (I.y[v] - y0) * sc]);
  }
  const depotOf = d => I.n + d;
  const pts = (d, nodes) => [depotOf(d)].concat(nodes, [depotOf(d)]).map(v => P[v].map(z => z.toFixed(1)).join(',')).join(' ');
  const routeLoad = nodes => nodes.reduce((a, c) => a + I.dem[c], 0);
  const dist = (a, b) => I.D[a * I.N + b];

  /* draws routes, spokes (customers on their own), optional highlighted link and clickable customers */
  function drawMap(o) {
    const svg = $('teachMap'); svg.textContent = '';
    let s = '';
    (o.spokes || []).forEach(c => { s += '<line x1="' + P[depotOf(0)][0] + '" y1="' + P[depotOf(0)][1] + '" x2="' + P[c][0] + '" y2="' + P[c][1] + '" style="stroke:var(--muted);stroke-width:1;opacity:.55"/>'; });
    (o.routes || []).forEach((r, k) => {
      if (!r.nodes.length) return;
      s += '<polyline points="' + pts(r.d, r.nodes) + '" fill="none" style="stroke:' + (r.color || col(k)) + ';stroke-width:2.4;stroke-linejoin:round' + (r.dash ? ';stroke-dasharray:6 4' : '') + '"/>';
    });
    if (o.open && o.open.length) {
      const p = [depotOf(0)].concat(o.open).map(v => P[v].map(z => z.toFixed(1)).join(',')).join(' ');
      s += '<polyline points="' + p + '" fill="none" style="stroke:var(--accent);stroke-width:3"/>';
    }
    if (o.link) s += '<line x1="' + P[o.link.i][0] + '" y1="' + P[o.link.i][1] + '" x2="' + P[o.link.j][0] + '" y2="' + P[o.link.j][1] + '" style="stroke:' +
      (o.link.ok ? 'var(--ok);stroke-width:5;opacity:.6' : 'var(--bad);stroke-width:2.6;stroke-dasharray:6 4') + '"/>';
    const r = I.n > 80 ? 4 : 6, label = I.n <= 60;
    for (let c = 0; c < I.n; c++) {
      const done = o.served && o.served[c];
      s += '<g class="tnode' + (o.click ? ' pick' : '') + (done ? ' done' : '') + '" data-c="' + c + '"' + (o.click ? ' tabindex="0" role="button" aria-label="customer ' + name(c) + ', demand ' + I.dem[c] + (done ? ', already on a route' : '') + '"' : '') + '>' +
        (o.click ? '<circle cx="' + P[c][0] + '" cy="' + P[c][1] + '" r="' + (r + 7) + '" fill="transparent"/>' : '') +
        '<circle cx="' + P[c][0] + '" cy="' + P[c][1] + '" r="' + r + '" style="fill:' + (done ? 'var(--muted)' : 'var(--ink)') + '"/>' +
        (label ? '<text x="' + (P[c][0] + r + 2) + '" y="' + (P[c][1] - r - 1) + '" style="font-size:12px;fill:var(--ink)">' + name(c) + (o.dem ? ' (' + I.dem[c] + ')' : '') + '</text>' : '') + '</g>';
      if (o.ring && o.ring.includes(c)) s += '<circle cx="' + P[c][0] + '" cy="' + P[c][1] + '" r="' + (r + 5) + '" fill="none" style="stroke:' + (o.ringOk ? 'var(--ok)' : 'var(--bad)') + ';stroke-width:2"/>';
    }
    for (let d = 0; d < I.t; d++) {
      const [x, y] = P[depotOf(d)];
      s += '<g class="tdepot' + (o.click ? ' pick' : '') + '" data-d="' + d + '"' + (o.click ? ' tabindex="0" role="button" aria-label="depot: close the current route"' : '') + '>' +
        '<rect x="' + (x - 8) + '" y="' + (y - 8) + '" width="16" height="16" style="fill:var(--ink)"/><rect x="' + (x - 5) + '" y="' + (y - 5) + '" width="10" height="10" style="fill:var(--c1)"/></g>';
    }
    svg.innerHTML = s;
    svg.setAttribute('aria-label', o.alt || 'Map of the loaded instance');
  }
  const caption = html => { $('teachCap').innerHTML = html; };
  const controls = html => { $('teachCtl').innerHTML = html; };
  const table = html => { $('teachTable').innerHTML = html; };
  const intro = html => { $('teachIntro').innerHTML = html; };

  /* ---------------------------------------------------------------- 1. starting solution only */
  function viewStart() {
    const key = $('construct').value, [label, fn] = CONSTRUCT[key] || CONSTRUCT.savings;
    intro('A <b>construction heuristic</b> builds a first set of routes in one pass. The search method then improves it step by step. ' +
      'Build only the starting solution (<b>' + esc(label) + '</b>, chosen under “Starting solution” in panel 2) and compare it with the best result of Solve.');
    controls('<button type="button" id="tBuild">Build the starting solution</button>');
    $('tBuild').addEventListener('click', () => {
      const sol = fn(I), cost = V.solCost(I, sol), vio = V.violations(I, sol);
      st.start = { key, label, sol, cost, vio };
      showStart();
    });
    showStart();
  }
  function showStart() {
    const S = st.start && st.start.key === $('construct').value ? st.start : null;
    if (!S) { drawMap({ spokes: I.t === 1 ? [...Array(I.n).keys()] : [], alt: 'Customers of ' + I.name + ', no routes yet' }); caption('No routes yet. Press the button to build them.'); table(''); return; }
    drawMap({ routes: S.sol.routes, alt: S.label + ' starting solution of ' + I.name });
    const nr = S.sol.routes.filter(r => r.nodes.length).length;
    let html = '<b>' + esc(S.label) + '</b>: ' + nr + ' routes, total distance <b>' + fmt(S.cost, 1) + '</b>.';
    if (S.vio.length) html += ' It breaks a limit of the instance (' + esc(S.vio[0]) + (S.vio.length > 1 ? ', …' : '') + '); the Solver repairs it before the search starts.';
    const h = App.bestHeuristic();
    if (h) {
      const imp = 100 * (S.cost - h.cost) / S.cost;
      html += ' The best search run reached <b>' + fmt(h.cost, 1) + '</b>, ' + fmt(imp, 1) + ' % shorter: this is what the improvement phase adds.';
    } else html += ' Press <b>Solve</b> to see how much the search method improves it.';
    const e = App.entry();
    if (e && e.bks != null && e.bksStatus === 'verified') html += ' Best-known value: ' + fmt(e.bks, Number.isInteger(e.bks) ? 0 : 1) + ' (starting solution ' + fmt(100 * (S.cost - e.bks) / e.bks, 1) + ' % above it).';
    caption(html);
    table('');
  }

  /* ---------------------------------------------------------------- 2. savings step by step */
  function viewSavings() {
    intro('The <b>savings</b> of linking customers <i>i</i> and <i>j</i> is <i>s<sub>ij</sub></i> = <i>c</i><sub>0<i>i</i></sub> + <i>c</i><sub>0<i>j</i></sub> − <i>c<sub>ij</sub></i>: the distance saved when one vehicle serves both instead of two round trips. ' +
      'The algorithm takes the links from the largest saving down and joins two routes when both customers are at an end of their routes and the merged load fits the capacity Q = ' + I.Q[0] + '. ' +
      '<a href="learn.html#construction">More in Learn, section 4.A</a>.');
    if (I.t !== 1 || I.n > SAVINGS_MAX_N) {
      controls(''); table(''); drawMap({ alt: 'Map of ' + I.name });
      caption(I.t !== 1 ? 'This exercise uses a single-depot instance. Load one in panel 1, for example A-n32-k5 (“Try an example” loads it).'
        : 'This instance has ' + I.n + ' customers; the step-by-step table is limited to ' + SAVINGS_MAX_N + '. Load a smaller one in panel 1, for example A-n32-k5.');
      return;
    }
    if (!st.sav) { const tr = []; V.savings(I, tr); st.sav = { tr, k: 0 }; }
    controls('<button type="button" id="tStep">Next link</button><button type="button" id="tMerge" class="secondary">Next merge</button>' +
      '<button type="button" id="tEnd" class="secondary">Run to the end</button><button type="button" id="tReset" class="secondary">Start over</button>');
    $('tStep').addEventListener('click', () => { st.sav.k = Math.min(st.sav.tr.length, st.sav.k + 1); showSavings(); });
    $('tMerge').addEventListener('click', () => { const T = st.sav.tr; let k = st.sav.k; while (k < T.length && !T[k].ok) k++; st.sav.k = Math.min(T.length, k + 1); showSavings(); });
    $('tEnd').addEventListener('click', () => { st.sav.k = st.sav.tr.length; showSavings(); });
    $('tReset').addEventListener('click', () => { st.sav.k = 0; showSavings(); });
    showSavings();
  }
  function savingsRoutes(k) {
    const T = st.sav.tr, of = new Map(); for (let c = 0; c < I.n; c++) of.set(c, [c]);
    for (let q = 0; q < k; q++) if (T[q].ok) T[q].M.forEach(c => of.set(c, T[q].M));
    return [...new Set(of.values())];
  }
  const why = e => e.ok ? 'merged (load ' + routeLoad(e.M) + ' ≤ ' + I.Q[0] + ')'
    : e.why === 'limit' ? 'rejected: load ' + routeLoad(e.M) + ' > ' + I.Q[0] + (isFinite(I.Dmax[0]) ? ' or duration over the limit' : '')
    : e.why === 'ends' ? 'skipped: a customer is inside a route, not at an end' : 'skipped: already on the same route';
  function showSavings() {
    const T = st.sav.tr, k = st.sav.k, rs = savingsRoutes(k), multi = rs.filter(r => r.length > 1), single = rs.filter(r => r.length === 1).map(r => r[0]);
    const e = k ? T[k - 1] : null, cost = rs.reduce((a, r) => a + V.rCost(I, 0, r), 0);
    drawMap({ routes: multi.map(r => ({ d: 0, nodes: r })), spokes: single, link: e ? { i: e.i, j: e.j, ok: e.ok } : null, ring: e ? [e.i, e.j] : null, ringOk: e && e.ok, dem: I.n <= 35,
      alt: 'Savings construction on ' + I.name + ' after ' + k + ' links: ' + rs.length + ' routes' });
    let html;
    if (!e) html = 'Start: every customer has its own round trip from the depot (grey spokes), ' + I.n + ' routes, total distance <b>' + fmt(cost, 1) + '</b>. ' + T.length + ' links have a positive saving. Press <b>Next link</b>.';
    else {
      const a = name(e.i), b = name(e.j), d0 = depotOf(0);
      html = 'Link ' + k + ' of ' + T.length + ': <i>s</i>(' + a + ',' + b + ') = ' + fmt(dist(d0, e.i), 1) + ' + ' + fmt(dist(d0, e.j), 1) + ' − ' + fmt(dist(e.i, e.j), 1) + ' = <b>' + fmt(e.s, 1) + '</b>, ' + esc(why(e)) + '. ' +
        'Now ' + rs.length + ' routes, total distance <b>' + fmt(cost, 1) + '</b>.';
      if (k === T.length) html += ' All positive savings are used: this is the savings starting solution.';
    }
    caption(html);
    const from = Math.max(0, k - 12);
    let rows = '';
    for (let q = k - 1; q >= from; q--) {
      const x = T[q];
      rows += '<tr' + (q === k - 1 ? ' class="on"' : '') + '><td class="num">' + (q + 1) + '</td><td>(' + name(x.i) + ', ' + name(x.j) + ')</td><td class="num">' + fmt(x.s, 1) + '</td><td class="' + (x.ok ? 'feas-ok' : 'feas-bad') + '">' + esc(why(x)) + '</td></tr>';
    }
    table(k ? '<table class="teachtab"><thead><tr><th class="num">#</th><th>link</th><th class="num">saving</th><th>decision</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      (from > 0 ? '<p class="small">The table shows the last 12 links; ' + from + ' earlier ones are hidden.</p>' : '') : '');
  }

  /* ---------------------------------------------------------------- 3. draw your own routes */
  function viewDraw() {
    intro('Plan the routes yourself. Click the customers in the order a vehicle should visit them; click the depot (or <b>Close route</b>) to send the vehicle back and start the next route. ' +
      'Numbers in brackets are demands; each route may carry at most Q = ' + I.Q[0] + '. When every customer is served, compare your plan with the heuristics and the best-known value.');
    if (I.t !== 1 || I.n > DRAW_MAX_N) {
      controls(''); table(''); drawMap({ alt: 'Map of ' + I.name });
      caption(I.t !== 1 ? 'This exercise uses a single-depot instance. Load one in panel 1, for example A-n32-k5.' : 'With ' + I.n + ' customers the map is too dense to click. Load a smaller instance in panel 1, for example A-n32-k5.');
      return;
    }
    if (!st.draw) st.draw = { routes: [], open: [] };
    controls('<button type="button" id="tClose">Close route</button><button type="button" id="tUndo" class="secondary">Undo</button><button type="button" id="tClear" class="secondary">Clear all</button>');
    $('tClose').addEventListener('click', closeRoute);
    $('tUndo').addEventListener('click', () => {
      const D = st.draw;
      if (D.open.length) D.open.pop(); else if (D.routes.length) D.open = D.routes.pop().nodes.slice();
      showDraw();
    });
    $('tClear').addEventListener('click', () => { st.draw = { routes: [], open: [] }; showDraw(); });
    showDraw();
  }
  function closeRoute() { const D = st.draw; if (D.open.length) { D.routes.push({ d: 0, nodes: D.open }); D.open = []; } showDraw(); }
  function served() { const s = new Uint8Array(I.n); st.draw.routes.forEach(r => r.nodes.forEach(c => { s[c] = 1; })); st.draw.open.forEach(c => { s[c] = 1; }); return s; }
  function pick(c) {
    const D = st.draw, s = served();
    if (s[c]) { caption('Customer ' + name(c) + ' is already on a route. Use <b>Undo</b> to take it off.'); return; }
    D.open.push(c); showDraw(c);
  }
  function showDraw(focusC) {
    const D = st.draw, s = served(), all = D.routes.concat(D.open.length ? [{ d: 0, nodes: D.open, open: true }] : []);
    drawMap({ routes: D.routes, open: D.open, served: s, click: true, dem: I.n <= 60, alt: 'Your routes on ' + I.name + ': ' + D.routes.length + ' closed, ' + s.reduce((a, b) => a + b, 0) + ' of ' + I.n + ' customers placed' });
    const cost = all.reduce((a, r) => a + V.rCost(I, 0, r.nodes), 0), nServed = s.reduce((a, b) => a + b, 0);
    const over = all.filter(r => routeLoad(r.nodes) > I.Q[0] + 1e-9);
    let html = nServed + ' of ' + I.n + ' customers placed · ' + all.length + ' route' + (all.length === 1 ? '' : 's') + ' · total distance <b>' + fmt(cost, 1) + '</b>' + (D.open.length ? ' (the open route counted with its way back)' : '') + '.';
    if (over.length) html += ' <span class="feas-bad">' + over.length + ' route' + (over.length === 1 ? ' is' : 's are') + ' over the capacity.</span>';
    if (nServed === I.n && !D.open.length) {
      const sol = { routes: D.routes }, vio = V.violations(I, sol);
      if (vio.length) html += ' <span class="feas-bad">Your plan breaks a limit (' + esc(vio[0]) + ').</span> Undo and rearrange the routes.';
      else {
        const sv = V.solCost(I, V.savings(I)), nn = V.solCost(I, V.nearestNeighbour(I));
        html += ' <span class="feas-ok">All customers served within the capacity.</span> Your plan: <b>' + fmt(cost, 1) + '</b>. ' +
          'Savings heuristic ' + fmt(sv, 1) + ', nearest neighbour ' + fmt(nn, 1);
        const h = App.bestHeuristic(), e = App.entry();
        if (h) html += ', best search run ' + fmt(h.cost, 1);
        if (e && e.bks != null && e.bksStatus === 'verified') html += ', best-known value ' + fmt(e.bks, Number.isInteger(e.bks) ? 0 : 1) + ' (yours is ' + fmt(100 * (cost - e.bks) / e.bks, 1) + ' % above it)';
        html += '.' + (h ? '' : ' Press <b>Solve</b> to add the best search run to the comparison.');
      }
    }
    caption(html);
    table(all.length ? '<table class="teachtab"><thead><tr><th>route</th><th>customers in order</th><th class="num">load / Q</th><th class="num">distance</th></tr></thead><tbody>' +
      all.map((r, k) => { const L = routeLoad(r.nodes); return '<tr><td>' + (k + 1) + (r.open ? ' (open)' : '') + '</td><td>' + r.nodes.map(name).join(' → ') + '</td><td class="num ' + (L > I.Q[0] ? 'feas-bad' : '') + '">' + L + ' / ' + I.Q[0] + '</td><td class="num">' + fmt(V.rCost(I, 0, r.nodes), 1) + '</td></tr>'; }).join('') +
      '</tbody></table>' : '');
    if (focusC != null) { const g = $('teachMap').querySelector('[data-c="' + focusC + '"]'); if (g) g.focus(); }
  }
  /* clicks and keys on the map (only active in exercise 3) */
  function onPick(ev) {
    if (tab !== 'draw' || !st.draw) return;
    const g = ev.target.closest('.pick'); if (!g) return;
    if (ev.type === 'keydown' && ev.key !== 'Enter' && ev.key !== ' ') return;
    ev.preventDefault(); ev.stopPropagation();       // the page-wide key handler of ui.js would try to click() the SVG group
    if (g.dataset.c != null) pick(+g.dataset.c); else closeRoute();
  }
  $('teachMap').addEventListener('click', onPick);
  $('teachMap').addEventListener('keydown', onPick);

  /* ---------------------------------------------------------------- tabs */
  function show(t) {
    tab = t;
    document.querySelectorAll('#teachSeg [data-t]').forEach(b => { const on = b.dataset.t === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); b.tabIndex = on ? 0 : -1; });
    if (!I) { intro(''); controls(''); table(''); caption('Load an instance in panel 1 first.'); $('teachMap').textContent = ''; return; }
    if (t === 'start') viewStart(); else if (t === 'savings') viewSavings(); else viewDraw();
  }
  document.querySelectorAll('#teachSeg [data-t]').forEach(b => b.addEventListener('click', () => show(b.dataset.t)));
  $('teachSeg').addEventListener('keydown', e => {
    const bs = [...document.querySelectorAll('#teachSeg [data-t]')], i = bs.indexOf(document.activeElement);
    if (i < 0) return;
    const j = e.key === 'ArrowRight' ? (i + 1) % bs.length : e.key === 'ArrowLeft' ? (i - 1 + bs.length) % bs.length : e.key === 'Home' ? 0 : e.key === 'End' ? bs.length - 1 : -1;
    if (j < 0) return;
    e.preventDefault(); show(bs[j].dataset.t); bs[j].focus();
  });
  $('construct').addEventListener('change', () => { if (tab === 'start' && I) viewStart(); });

  function reset() {
    I = App.instance(); st.start = null; st.sav = null; st.draw = null;
    if (I) project();
    show(tab);
  }
  App.loaded.push(reset);
  /* after a solve, refresh the comparison lines of the open exercise (not while the visitor is clicking routes) */
  let lastBest = null;
  App.redrawn.push(() => {
    const h = App.bestHeuristic(), b = h ? h.cost : null;
    if (b === lastBest || !I) return; lastBest = b;
    if (tab === 'start') showStart(); else if (tab === 'draw' && st.draw) showDraw();
  });
  window.VRPTeach = { reset, show };
  if (App.instance()) reset(); else show(tab);
})();
