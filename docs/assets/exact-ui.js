/* Exact-solution card of the Solver page: HiGHS in a Web Worker (exact-worker.js), model files for the visitor's own
 * solver and reading their solution files. Uses the hooks of solver.js (window.VRPApp) and the models of exact.js. */
(function () {
  'use strict';
  const App = window.VRPApp, X = window.VRPExact;
  if (!App || !X) return;
  const $ = id => document.getElementById(id), fmt = App.fmt, L = X.LIMITS;
  let I = null, worker = null, busy = false, best = null, lb = -Infinity, hist = [], t0 = 0, mode = '', result = null, timer = 0;

  const pct = g => (isFinite(g) ? fmt(100 * g, 2) + ' %' : '–');
  const dec = v => (I && X.isIntegral(I) ? 0 : 2);
  function status(t) { $('exStatus').textContent = t; }

  /* the instance as the model sees it: the vehicles-per-depot field overrides the fleet of the instance */
  function modelInstance() {
    const J = Object.assign({}, I), k = Math.round(+$('exFleet').value);
    J.fleet = Array.from(I.fleet, f => (k >= 1 ? k : f));
    return J;
  }
  function arcsOf(n, t) { return t * (n * (n - 1) + 2 * n); }
  function canMip() {
    if (!I) return 'no instance';
    const why = X.checkModelable(I); if (why) return why;
    if (I.n > L.mipCustomers || arcsOf(I.n, I.t) > L.mipArcs) return 'the instance is too large for the exact solver in the browser (at most ' + L.mipCustomers + ' customers and ' + L.mipArcs.toLocaleString('en-US') + ' arc variables); use “Lower bound only” or download the model';
    return '';
  }
  function canExport() { return !I ? 'no instance' : X.checkModelable(I) || (arcsOf(I.n, I.t) > 250000 ? 'the model would have more than 250,000 arc variables' : ''); }

  function reset() {
    stop(true);
    I = App.instance(); best = null; lb = -Infinity; hist = []; result = null; mode = '';
    if (!I) return;
    $('exFleet').value = I.fleet.every(f => f === I.fleet[0]) && I.fleet[0] < 1e5 ? I.fleet[0] : '';
    const m = canMip(), e = canExport();
    $('exSolve').disabled = !!m; $('exSolve').title = m;
    $('exBound').disabled = I.n > L.boundCustomers; $('exBound').title = I.n > L.boundCustomers ? 'at most ' + L.boundCustomers + ' customers' : '';
    $('exDlLp').disabled = $('exDlMps').disabled = !!e; $('exDlLp').title = $('exDlMps').title = e;
    $('exSolFile').disabled = !!e;
    status(m ? (I.n > L.mipCustomers ? 'Exact solution: ' + m + '.' : 'Exact solution not available: ' + m + '.') : 'Ready: ' + I.n + ' customers, ' + I.t + (I.t > 1 ? ' depots' : ' depot') + '.');
    draw();
  }

  function heurKpi() {
    const h = App.bestHeuristic();
    if (h && isFinite(lb)) { $('exHeur').textContent = pct(X.gapOf(h.cost, lb)); $('exHeurLbl').textContent = 'gap of the best heuristic run (' + h.method + ', ' + fmt(h.cost, dec()) + ') to the bound'; }
    else { $('exHeur').textContent = '–'; $('exHeurLbl').textContent = 'best heuristic run vs bound'; }
  }
  function draw() {
    $('exUb').textContent = best ? fmt(best.cost, dec()) : '–';
    $('exLb').textContent = isFinite(lb) ? fmt(lb, dec()) : '–';
    const e = App.entry(), bks = e && e.bks != null && e.bksStatus === 'verified' && !$('exFleet').value ? e.bks : null;
    if (best || bks == null || !isFinite(lb)) { $('exGap').textContent = best && isFinite(lb) ? (result && result.proven ? '0 % (optimal)' : pct(X.gapOf(best.cost, lb))) : '–'; $('exGapLbl').textContent = 'gap'; }
    else { $('exGap').textContent = pct(X.gapOf(bks, lb)); $('exGapLbl').textContent = 'gap of the best-known value (' + fmt(bks, dec()) + ') to the bound'; }
    heurKpi();
    $('exDlSol').disabled = !best;
    drawConv();
    const mv = $('exMap');
    if (best && I) { mv.hidden = false; App.drawRoutes(mv, best.sol, 0.85); } else mv.hidden = true;
  }

  function drawConv() {
    const cv = $('exConv');
    const [g, W, H] = App.fit(cv, 0.42), css = App.css;
    g.fillStyle = css('--muted'); g.font = '12px ' + css('--font'); g.textBaseline = 'top';
    const pts = hist.filter(p => isFinite(p.ub) || isFinite(p.lb));
    if (!pts.length) { g.fillText(busy ? 'Starting the solver…' : 'Bounds over time appear here while the exact solver runs.', 14, 14); return; }
    const vals = []; pts.forEach(p => { if (isFinite(p.ub)) vals.push(p.ub); if (isFinite(p.lb)) vals.push(p.lb); });
    let lo = Math.min(...vals), hi = Math.max(...vals); const pad = (hi - lo || Math.abs(hi) * 0.01 || 1) * 0.08; lo -= pad; hi += pad;
    const tmax = Math.max(1, ...pts.map(p => p.s)), L0 = 56, R0 = 12, T0 = 30, B0 = 26;
    const Xp = s => L0 + (W - L0 - R0) * s / tmax, Yp = v => T0 + (H - T0 - B0) * (1 - (v - lo) / (hi - lo));
    g.strokeStyle = css('--line'); g.lineWidth = 1; g.beginPath(); g.moveTo(L0, T0); g.lineTo(L0, H - B0); g.lineTo(W - R0, H - B0); g.stroke();
    g.textBaseline = 'middle'; g.textAlign = 'right';
    [lo + pad, hi - pad].forEach(v => g.fillText(fmt(v, dec()), L0 - 6, Yp(v)));
    g.textAlign = 'center'; g.textBaseline = 'top'; g.fillText('0 s', L0, H - B0 + 6); g.fillText(fmt(tmax, 1) + ' s', W - R0 - 16, H - B0 + 6);
    const line = (key, col) => {
      g.strokeStyle = col; g.lineWidth = 1.8; g.beginPath(); let prev = null;
      pts.forEach(p => { const v = p[key]; if (!isFinite(v)) return; if (prev === null) g.moveTo(Xp(p.s), Yp(v)); else { g.lineTo(Xp(p.s), Yp(prev)); g.lineTo(Xp(p.s), Yp(v)); } prev = v; });
      if (prev !== null) g.lineTo(Xp(pts[pts.length - 1].s), Yp(prev)); g.stroke();
    };
    line('ub', css('--c1')); line('lb', css('--c2'));
    g.textAlign = 'left'; g.textBaseline = 'top';
    g.fillStyle = css('--c1'); g.fillText('■ best solution (upper bound)', L0, 8);
    g.fillStyle = css('--c2'); g.fillText('■ lower bound', L0 + 190, 8);
  }

  function setBusy(b) {
    busy = b; $('exStop').disabled = !b;
    if (b) { $('exSolve').disabled = $('exBound').disabled = true; $('exSolFile').disabled = true; }
    else { const m = I ? canMip() : 'x'; $('exSolve').disabled = !!m; $('exBound').disabled = !I || I.n > L.boundCustomers; $('exSolFile').disabled = !!(I && canExport()); }
  }
  function stop(silent) {
    if (worker) { worker.terminate(); worker = null; }
    clearInterval(timer);
    if (busy && !silent) {
      status('Stopped after ' + fmt((Date.now() - t0) / 1000, 1) + ' s. ' + (best ? 'Best solution ' + fmt(best.cost, dec()) + ', lower bound ' + (isFinite(lb) ? fmt(lb, dec()) : '–') + '.' : ''));
    }
    setBusy(false);
  }
  function push(p) { hist.push(Object.assign({ s: (Date.now() - t0) / 1000, ub: best ? best.cost : Infinity, lb }, p)); }

  function start(kind) {
    if (!I || busy) return;
    const J = modelInstance(), secs = Math.min(3600, Math.max(5, +$('exSecs').value || 60));
    best = null; lb = -Infinity; hist = []; result = null; mode = kind; t0 = Date.now();
    try { worker = new Worker('assets/exact-worker.js'); } catch (e) { status('Could not start the exact solver: ' + e.message); return; }
    setBusy(true); draw();
    status(kind === 'mip' ? 'Loading HiGHS (about 4 MB, once per visit) and building the model…' : 'Loading HiGHS and computing the lower bound…');
    const h = App.bestHeuristic();
    let startSol = null;
    if (kind === 'mip' && $('exWarm').checked && h && !VRP.violations(J, h.sol).length) startSol = h.sol;
    worker.onmessage = e => {
      const m = e.data;
      if (m.type === 'bound-progress') {
        lb = Math.max(lb, m.lb); push({});
        status('Lower bound: round ' + m.round + ' of capacity cuts, ' + m.cuts + ' cuts, bound ' + fmt(m.lb, dec()) + ' (' + fmt(m.seconds, 1) + ' s).');
      } else if (m.type === 'bound-done') {
        lb = Math.max(lb, m.lb); push({});
        if (kind === 'bound') {
          result = { status: m.status, lb: m.lb };
          status('Lower bound ' + fmt(m.lb, dec()) + ' after ' + m.rounds + ' rounds (' + m.cuts + ' capacity cuts, ' + fmt(m.seconds, 1) + ' s; ' + m.status + '). Every solution costs at least this much.' +
            (I.t > 1 ? ' With several depots the bound merges the depots, so it is weaker.' : '') + (X.checkModelable(I) ? ' Route-duration limits are ignored by the bound, which keeps it valid.' : ''));
          worker.terminate(); worker = null; clearInterval(timer); setBusy(false);
        } else status('Lower bound ' + fmt(m.lb, dec()) + ' from the LP with ' + m.cuts + ' capacity cuts; now solving the mixed-integer model…');
      } else if (m.type === 'incumbent') {
        if (!best || m.cost < best.cost - 1e-9) { best = { sol: m.sol, cost: m.cost, source: m.source }; push({}); }
      } else if (m.type === 'progress') {
        if (isFinite(m.lb)) lb = Math.max(lb, m.lb);
        push({});
        status('Solving: best ' + (best ? fmt(best.cost, dec()) : '–') + ', bound ' + (isFinite(lb) ? fmt(lb, dec()) : '–') + ', gap ' + (best && isFinite(lb) ? pct(X.gapOf(best.cost, lb)) : '–') + ', ' + m.nodes + ' nodes, ' + fmt((Date.now() - t0) / 1000, 1) + ' s of ' + secs + ' s.');
      } else if (m.type === 'done') {
        result = m;
        if (m.sol && (!best || m.cost < best.cost - 1e-9)) best = { sol: m.sol, cost: m.cost, source: 'highs' };
        lb = m.proven && best ? best.cost : Math.max(lb, m.lb); push({});
        const v = best ? VRP.violations(J, best.sol) : [];
        status((m.proven ? 'Optimal: ' + fmt(best.cost, dec()) + ' (proven by HiGHS)' : m.status === 'infeasible' ? 'The model is infeasible (check the number of vehicles)' : 'Stopped at the ' + m.status + ': best ' + (best ? fmt(best.cost, dec()) : '–') + ', lower bound ' + fmt(lb, dec()) + ', gap ' + (best ? pct(X.gapOf(best.cost, lb)) : '–')) +
          '. ' + fmt(m.seconds, 1) + ' s, ' + m.nodes + ' branch-and-bound nodes, ' + m.vars.toLocaleString('en-US') + ' variables, ' + m.cuts + ' capacity cuts added.' +
          (best && best.source === 'start' && !m.proven ? ' The best solution is still the heuristic start.' : '') + (v.length ? ' Check: ' + v.slice(0, 3).join('; ') : ''));
        worker.terminate(); worker = null; clearInterval(timer); setBusy(false);
      } else if (m.type === 'error') {
        status('Exact solver error: ' + m.message); stop(true);
      }
      draw();
    };
    worker.onerror = e => { status('Exact solver error: ' + (e.message || 'the worker failed') + '.'); stop(true); draw(); };
    timer = setInterval(() => { if (busy && worker && (Date.now() - t0) / 1000 > secs + 30) { status('The solver did not stop at the time limit; stopped.'); stop(true); draw(); } }, 1000);
    try { if (window.famCount) window.famCount(kind === 'mip' ? 'exact-vrp' : 'bound-vrp'); } catch (e) { /* counting is optional */ }
    if (kind === 'mip') worker.postMessage({ type: 'mip', I: J, seconds: secs, boundSeconds: Math.min(10, secs * 0.2), start: startSol });
    else worker.postMessage({ type: 'bound', I: J, seconds: secs });
  }

  $('exSolve').addEventListener('click', () => start('mip'));
  $('exBound').addEventListener('click', () => start('bound'));
  $('exStop').addEventListener('click', () => stop(false));
  $('exFleet').addEventListener('change', () => { if (!busy) { best = null; lb = -Infinity; hist = []; result = null; draw(); status('Vehicles per depot: ' + ($('exFleet').value || 'as in the instance') + '.'); } });

  const base = () => App.baseName() + ($('exFleet').value ? '.k' + $('exFleet').value : '');
  function exportModel(fmtName) {
    const e = canExport(); if (e) { status('No model file: ' + e + '.'); return; }
    try {
      const M = X.flowModel(modelInstance());
      App.download(base() + (fmtName === 'lp' ? '.lp' : '.mps'), fmtName === 'lp' ? X.writeLP(M) : X.writeMPS(M));
      status('Model written: ' + M.vars.length.toLocaleString('en-US') + ' variables, ' + M.rows.length.toLocaleString('en-US') + ' constraints. Solve it with your own solver and load the solution file below.');
    } catch (err) { status('No model file: ' + err.message); }
  }
  $('exDlLp').addEventListener('click', () => exportModel('lp'));
  $('exDlMps').addEventListener('click', () => exportModel('mps'));
  $('exDlSol').addEventListener('click', () => {
    if (!best) return;
    const lines = best.sol.routes.filter(q => q.nodes.length).map((q, k) => 'Route #' + (k + 1) + ' (depot ' + (q.d + 1) + '): ' + q.nodes.map(v => v + 1).join(' '));
    const tag = result && result.proven ? 'optimal (proven by HiGHS)' : 'best found; lower bound ' + (isFinite(lb) ? lb : '-');
    App.download(base() + '.exact.sol', lines.join('\n') + '\nCost ' + best.cost.toFixed(4) + '\n# ' + tag + '\n');
  });
  $('exSolFile').addEventListener('change', async () => {
    const f = $('exSolFile').files[0]; if (!f || !I) return;
    try {
      const J = modelInstance(), M = X.flowModel(J), r = X.solutionFromFile(J, M, await f.text()), v = VRP.violations(J, r.sol);
      stop(true); best = { sol: r.sol, cost: X.costOf(J, r.sol), source: 'file' }; result = null; hist = []; lb = -Infinity;
      status('Solution file ' + f.name + ': ' + r.sol.routes.length + ' routes, cost ' + fmt(best.cost, dec()) + (v.length ? '; NOT feasible here: ' + v.slice(0, 3).join('; ') : '; feasible') + '.' +
        (r.unknown ? ' ' + r.unknown + ' values did not match a variable of the model (different instance or settings?).' : ''));
    } catch (err) { status('Could not read the solution file: ' + err.message + '.'); }
    $('exSolFile').value = '';
    draw();
  });

  App.loaded.push(() => reset());
  App.resized.push(() => draw());
  App.redrawn.push(heurKpi);
  if (App.instance()) reset(); else draw();
  /* read by the PDF report (solver.js): what this card shows now, or null before any exact run */
  window.VRPExactState = () => (best || isFinite(lb) ? { instance: I && I.name, best: best ? best.cost : null, lb: isFinite(lb) ? lb : null, proven: !!(result && result.proven),
    kind: busy ? 'running' : mode || 'file', status: result ? result.status : '', seconds: result ? result.seconds : null, nodes: result ? result.nodes : null, fleet: $('exFleet').value || '', running: busy } : null);
})();
