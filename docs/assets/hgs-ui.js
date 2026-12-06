/* HGS card of the Solver page: HGS-CVRP (Vidal 2022, reference code, single depot) or HGS-MD (our multi-depot extension
 * of it) in a Web Worker (hgs-worker.js, hgs-ref.js).  Uses the hooks of solver.js (window.VRPApp).
 * The result is a point of comparison: it is not added to the runs table, the ranking or the dispersion chart. */
(function () {
  'use strict';
  const App = window.VRPApp, H = window.VRPHgs;
  if (!App) return;
  const $ = id => document.getElementById(id), fmt = App.fmt;
  let I = null, worker = null, busy = false, best = null, hist = [], t0 = 0, timer = 0, solverId = '', lastIter = 0;

  const NAMES = { hgs: 'HGS-CVRP', hgsmd: 'HGS-MD' };
  const dec = () => (I && I.rounded ? 0 : 2);
  const pct = g => (!isFinite(g) ? '–' : Math.abs(g) < 5e-5 ? '0.00 %' : (g > 0 ? '+' : '') + fmt(100 * g, 2) + ' %');
  function status(t) { $('hgStatus').textContent = t; }
  function pick() { return !I ? '' : I.t > 1 ? 'hgsmd' : 'hgs'; }
  function why() {
    if (!I) return 'no instance';
    if (!H) return 'the HGS module did not load';
    return pick() === 'hgsmd' ? H.checkMD(I) : H.check(I);
  }

  function reset() {
    stop(true);
    I = App.instance(); best = null; hist = []; solverId = pick();
    const w = why();
    $('hgRun').disabled = !!w; $('hgRun').title = w;
    $('hgRun').textContent = I ? 'Run ' + NAMES[solverId] : 'Run HGS';
    if (I) status(w ? 'HGS not available: ' + w + '.' :
      'Ready: ' + NAMES[solverId] + (solverId === 'hgs' ? ' (Vidal 2022, reference code)' : ' (our multi-depot extension of HGS-CVRP)') + ' on ' + I.n + ' customers' + (I.t > 1 ? ', ' + I.t + ' depots' : '') + '.');
    draw();
  }

  function bksOf() {
    const e = App.entry();
    return e && e.bks != null && !$('hgFleet').value ? e : null;
  }
  function kpis() {
    $('hgCost').textContent = best ? fmt(best.cost, dec()) : '–';
    $('hgCostLbl').textContent = best ? 'best solution (' + NAMES[solverId] + ', ' + best.routes + ' routes)' : 'best solution';
    const e = bksOf();
    if (best && e) { $('hgBks').textContent = pct((best.cost - e.bks) / e.bks); $('hgBksLbl').textContent = 'gap to the best-known value ' + fmt(e.bks, Number.isInteger(e.bks) ? 0 : 2) + (e.bksStatus === 'verified' ? '' : ' (secondary reference)'); }
    else { $('hgBks').textContent = '–'; $('hgBksLbl').textContent = 'gap to the best-known value'; }
    const h = App.bestHeuristic();
    if (best && h && best.sol) { $('hgHeur').textContent = pct((h.cost - best.cost) / best.cost); $('hgHeurLbl').textContent = 'best heuristic run (' + h.method + ', ' + fmt(h.cost, dec()) + ') vs HGS'; }
    else { $('hgHeur').textContent = '–'; $('hgHeurLbl').textContent = 'best heuristic run vs HGS'; }
  }
  function draw() {
    kpis();
    $('hgDlSol').disabled = !(best && best.sol);
    drawConv();
    const mv = $('hgMap');
    if (best && best.sol && I) { mv.hidden = false; App.drawRoutes(mv, best.sol, 0.85); } else mv.hidden = true;
  }

  function drawConv() {
    const cv = $('hgConv');
    const [g, W, Hh] = App.fit(cv, 0.36), css = App.css;
    g.fillStyle = css('--muted'); g.font = '12px ' + css('--font'); g.textBaseline = 'top';
    const pts = hist.filter(p => isFinite(p.best));
    if (!pts.length) { g.fillText(busy ? 'Starting HGS… (the first feasible solution appears after the initial population)' : 'The best cost over time appears here while HGS runs.', 14, 14); return; }
    const vals = pts.map(p => p.best), e = bksOf();
    if (e) vals.push(e.bks);
    let lo = Math.min(...vals), hi = Math.max(...vals); const pad = (hi - lo || Math.abs(hi) * 0.01 || 1) * 0.08; lo -= pad; hi += pad;
    const tmax = Math.max(1, ...pts.map(p => p.s)), L0 = 64, R0 = 12, T0 = 30, B0 = 26;
    const Xp = s => L0 + (W - L0 - R0) * s / tmax, Yp = v => T0 + (Hh - T0 - B0) * (1 - (v - lo) / (hi - lo));
    g.strokeStyle = css('--line'); g.lineWidth = 1; g.beginPath(); g.moveTo(L0, T0); g.lineTo(L0, Hh - B0); g.lineTo(W - R0, Hh - B0); g.stroke();
    g.textBaseline = 'middle'; g.textAlign = 'right';
    [lo + pad, hi - pad].forEach(v => g.fillText(fmt(v, dec()), L0 - 6, Yp(v)));
    g.textAlign = 'center'; g.textBaseline = 'top'; g.fillText('0 s', L0, Hh - B0 + 6); g.fillText(fmt(tmax, 1) + ' s', W - R0 - 16, Hh - B0 + 6);
    if (e) {
      g.strokeStyle = css('--c2'); g.setLineDash([5, 4]); g.beginPath(); g.moveTo(L0, Yp(e.bks)); g.lineTo(W - R0, Yp(e.bks)); g.stroke(); g.setLineDash([]);
    }
    g.strokeStyle = css('--c1'); g.lineWidth = 1.8; g.beginPath();
    pts.forEach((p, k) => { if (!k) g.moveTo(Xp(p.s), Yp(p.best)); else { g.lineTo(Xp(p.s), Yp(pts[k - 1].best)); g.lineTo(Xp(p.s), Yp(p.best)); } });
    g.lineTo(Xp(tmax), Yp(pts[pts.length - 1].best)); g.stroke();
    g.textAlign = 'left'; g.textBaseline = 'top';
    g.fillStyle = css('--c1'); g.fillText('■ best feasible cost (' + NAMES[solverId] + ')', L0, 8);
    if (e) { g.fillStyle = css('--c2'); g.fillText('- - best-known value', L0 + 230, 8); }
  }

  function setBusy(b) {
    busy = b; $('hgStop').disabled = !b;
    $('hgRun').disabled = b || !!why();
    ['hgSecs', 'hgSeed', 'hgFleet'].forEach(id => { $(id).disabled = b; });
  }
  function stop(silent) {
    if (worker) { worker.terminate(); worker = null; }
    clearInterval(timer);
    if (busy && !silent) status('Stopped after ' + fmt((Date.now() - t0) / 1000, 1) + ' s' + (best ? '; best cost seen ' + fmt(best.cost, dec()) + ' (HGS returns its routes only at the end of a run, so none are drawn).' : '.'));
    setBusy(false);
  }

  function run() {
    if (!I || busy || why()) return;
    const secs = Math.min(3600, Math.max(1, +$('hgSecs').value || 30)), seed = Math.max(0, Math.round(+$('hgSeed').value || 0));
    const k = Math.round(+$('hgFleet').value), fleet = k >= 1 ? k : null;
    solverId = pick(); best = null; hist = []; lastIter = 0; t0 = Date.now();
    try { worker = new Worker('assets/hgs-worker.js'); } catch (e) { status('Could not start HGS: ' + e.message); return; }
    setBusy(true); draw();
    status('Running ' + NAMES[solverId] + ' for ' + secs + ' s (seed ' + seed + ')…');
    worker.onmessage = e => {
      const m = e.data;
      if (m.type === 'trace') {
        lastIter = m.iter;
        if (isFinite(m.best) && (!best || m.best < best.cost - 1e-9)) best = { cost: m.best, sol: null, routes: '–' };
        hist.push({ s: m.seconds, best: best ? best.cost : Infinity });
        status('Running ' + NAMES[solverId] + ': iteration ' + m.iter.toLocaleString('en-US') + ', ' + fmt(m.seconds, 1) + ' s of ' + secs + ' s, best ' + (best ? fmt(best.cost, dec()) : 'no feasible solution yet') + '.');
      } else if (m.type === 'done') {
        worker.terminate(); worker = null; clearInterval(timer);
        if (!m.sol) { best = null; status(NAMES[solverId] + ' found no feasible solution in ' + secs + ' s' + (fleet ? ' with ' + fleet + ' vehicles per depot' : '') + '.'); setBusy(false); draw(); return; }
        const J = fleet ? Object.assign({}, I, { fleet: Array.from(I.fleet, () => fleet) }) : I;
        const v = VRP.violations(J, m.sol), c = VRP.solCost(I, m.sol);
        best = { cost: c, sol: m.sol, routes: m.sol.routes.length, seconds: m.seconds, seed, iterations: m.iterations, solver: solverId, secs };
        hist.push({ s: m.seconds, best: c });
        status(NAMES[solverId] + ': cost ' + fmt(c, dec()) + ', ' + best.routes + ' routes, ' + fmt(m.seconds, 1) + ' s, about ' + (m.iterations || lastIter).toLocaleString('en-US') + ' iterations (seed ' + seed + ').' +
          (Math.abs(c - m.cost) > 1e-6 * Math.max(1, c) ? ' Note: HGS reported ' + fmt(m.cost, 4) + '.' : '') + (v.length ? ' Check: ' + v.slice(0, 3).join('; ') : ' Feasible (checked independently).'));
        setBusy(false);
      } else if (m.type === 'error') {
        status(NAMES[solverId] + ' error: ' + m.message); stop(true);
      }
      draw();
    };
    worker.onerror = e => { status('HGS error: ' + (e.message || 'the worker failed') + '.'); stop(true); draw(); };
    timer = setInterval(() => { if (busy && worker && (Date.now() - t0) / 1000 > secs + 60) { status('HGS did not stop at the time limit; stopped.'); stop(true); draw(); } }, 1000);
    worker.postMessage({ type: 'solve', solver: solverId, I, seconds: secs, seed, fleet });
  }

  $('hgRun').addEventListener('click', run);
  $('hgStop').addEventListener('click', () => { stop(false); draw(); });
  $('hgFleet').addEventListener('change', () => { if (!busy) { best = null; hist = []; draw(); status('Vehicles per depot: ' + ($('hgFleet').value || 'as in the instance') + '.'); } });
  $('hgDlSol').addEventListener('click', () => {
    if (!best || !best.sol) return;
    const lines = best.sol.routes.filter(q => q.nodes.length).map((q, k) => 'Route #' + (k + 1) + (I.t > 1 ? ' (depot ' + (q.d + 1) + ')' : '') + ': ' + q.nodes.map(v => v + 1).join(' '));
    App.download(App.baseName() + '.' + best.solver + '.sol', lines.join('\n') + '\nCost ' + (dec() ? best.cost.toFixed(4) : best.cost) + '\n# ' + NAMES[best.solver] +
      ', time limit ' + best.secs + ' s, seed ' + best.seed + (best.solver === 'hgs' ? ', HGS-CVRP (Vidal 2022), default parameters' : ', HGS-MD (VRP-Learn extension of HGS-CVRP), default parameters') + '\n');
  });

  App.loaded.push(() => reset());
  App.resized.push(() => draw());
  App.redrawn.push(kpis);
  if (App.instance()) reset(); else draw();
})();
