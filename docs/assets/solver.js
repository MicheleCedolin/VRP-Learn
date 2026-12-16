/* Solver page: instance selection, several independent runs (Web Workers, with an in-page fallback), live and final
 * charts (routes of the best / selected run, convergence of every run with mean ± sd, final-cost dispersion). */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const fmt = (x, d = 1) => (isFinite(x) ? x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) : '–');
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const OPNAMES = {
    relocate: 'Relocate (1 node, also opens new routes)', oropt: 'Or-opt (segments of 2–3)', swap: 'Swap (1–1)', swap2: 'Segment swap (1–2, 2–1, 2–2)',
    twoopt: '2-opt (intra-route)', twooptstar: '2-opt* (route tails)', swapstar: 'SWAP* (swap, each at its best position)', routedepot: 'Route → other depot', depotswap: 'Depot swap (2 routes)',
  };
  const EFFORT_S = { quick: 2, standard: 6, long: 25 };             // compute seconds per run; the iteration budget is calibrated to it (VRP.calibrate)
  /* the visitor's own method: listed like the built-in ones, but its code runs only in sandboxed workers (see sandboxWorker) */
  VRP.METHODS.custom = { group: 'X', label: 'Custom (your code)', unit: 'one call of your step function', params: 'none', refs: [],
    desc: 'Your own JavaScript method from the box “Your own method” below. The Solver checks every solution it reports and keeps the best feasible one.' };
  VRP.METHOD_GROUPS.X = 'Your own method';
  const GROUPS = ['A', 'B', 'C', 'D', 'E', 'X'], CORE = ['sisr', 'sa', 'tabu', 'vns', 'alns', 'ga'], MIDS = Object.keys(VRP.METHODS), REF = VRP.REF_SHORT || {};
  /* compact / upgraded twins (ils and ils-f, ...) and the 19 methods of the accompanying study */
  const STUDY = VRP.STUDY_METHODS || [], UPG = MIDS.filter(id => /-f$/.test(id) && VRP.METHODS[id.slice(0, -2)]);
  const twinOf = id => (/-f$/.test(id) ? (VRP.METHODS[id.slice(0, -2)] ? id.slice(0, -2) : null) : VRP.METHODS[id + '-f'] ? id + '-f' : null);
  const PAIRS = [].concat(...UPG.map(id => [id.slice(0, -2), id]));
  const COMPARE_SETS = { all: () => MIDS.filter(id => id !== 'custom'), core: () => CORE, study: () => STUDY, pairs: () => PAIRS };
  const optLabel = id => (id === 'custom' ? VRP.METHODS[id].label : id + ' · ' + VRP.METHODS[id].label);
  /* plain-language names for the short list of Simple mode (the ids stay visible, so they match the Learn page) */
  const SIMPLE_LABEL = {
    sisr: 'sisr · Ruin and recreate (recommended)', sa: 'sa · Simulated annealing', tabu: 'tabu · Tabu search',
    vns: 'vns · Variable neighbourhood search', alns: 'alns · Adaptive large neighbourhood search', ga: 'ga · Genetic algorithm',
  };
  /* colour and dash of the i-th compared method: the Okabe-Ito palette (7 hues, readable with colour-vision deficiencies) and
   * 4 dash patterns, so even the first methods differ in two ways. With more than FOCUS_N methods only the TOP_N best are coloured. */
  const MCOL = i => css('--c' + (i % 7 + 1)), MDASH = [[], [7, 3], [2, 3], [9, 3, 2, 3]], FOCUS_N = 8, TOP_N = 5;
  const catalogue = window.VRP_INSTANCES || [];

  let I = null, entry = null;                       // loaded instance and its catalogue entry (for the reference value)
  let runs = [], viewIdx = -1, runner = null, solving = false, tStart = 0, axis = 'iter', src = 'bench', raf = 0;
  let sessCfg = null;                              // settings of the current / last solve (written to the CSV files)
  let cmpMode = false, cmpIds = [], hiMethod = null, session = 0, calW = null, calReq = 0, calSent = null;     // compare mode: methods of the current session, highlighted method, calibration worker

  /* ------------------------------------------------------------------ controls */
  const opsBox = $('ops');
  Object.keys(OPNAMES).forEach(k => {
    const l = document.createElement('label');
    l.innerHTML = '<input type="checkbox" data-op="' + k + '"> ' + OPNAMES[k];
    opsBox.appendChild(l);
  });
  const opChecks = () => [...opsBox.querySelectorAll('input')];
  function applyPreset() {
    const p = $('preset').value; if (p === 'custom') return;
    const set = new Set(VRP.PRESETS[p]); opChecks().forEach(c => { c.checked = set.has(c.dataset.op); });
  }
  const selectedOps = () => { const o = opChecks().filter(c => c.checked).map(c => c.dataset.op); return o.length ? o : VRP.PRESETS.standard; };
  $('preset').addEventListener('change', applyPreset);
  opsBox.addEventListener('change', () => { $('preset').value = 'custom'; });
  applyPreset();

  /* ---- methods: grouped list, description, compare mode */
  /* Simple mode lists only the six core methods (one per family, the default first); Expert mode lists all of them, grouped.
   * The list is rebuilt rather than hidden option by option, because some mobile browsers show hidden options. */
  let methodsSimple = null;                        // which list the select holds now
  function fillMethods(simple) {
    methodsSimple = simple;
    const sel = $('method'), keep = sel.value;
    sel.textContent = '';
    if (simple) CORE.forEach(id => { const o = document.createElement('option'); o.value = id; o.textContent = SIMPLE_LABEL[id] || optLabel(id); sel.appendChild(o); });
    else GROUPS.forEach(g => {
      const og = document.createElement('optgroup'); og.label = VRP.METHOD_GROUPS[g];
      MIDS.filter(id => VRP.METHODS[id].group === g).forEach(id => { const o = document.createElement('option'); o.value = id; o.textContent = optLabel(id); og.appendChild(o); });
      sel.appendChild(og);
    });
    sel.value = keep && [...sel.options].some(o => o.value === keep) ? keep : 'sisr';
  }
  fillMethods(false);
  GROUPS.forEach(g => {
    const box = document.createElement('div'); box.className = 'cmpgrp'; box.innerHTML = '<b>' + VRP.METHOD_GROUPS[g] + '</b>';
    MIDS.filter(id => VRP.METHODS[id].group === g).forEach(id => {
      const l = document.createElement('label'); l.className = 'chk'; l.innerHTML = '<input type="checkbox" data-m="' + id + '"> ' + optLabel(id); box.appendChild(l);
    });
    $('cmpList').appendChild(box);
  });
  const cmpChecks = () => [...$('cmpList').querySelectorAll('input')];
  const cmpSelected = () => MIDS.filter(id => cmpChecks().some(c => c.dataset.m === id && c.checked));
  const setCmp = ids => { const set = new Set(ids); cmpChecks().forEach(c => { c.checked = set.has(c.dataset.m); }); updateEst(); };
  function describeMethod() {
    const id = $('method').value, m = VRP.METHODS[id], tw = twinOf(id);
    const refs = m.refs.map(k => '<a href="learn.html#ref-' + k + '">' + (REF[k] || k) + '</a>').join('; ');
    const pick = x => '<a href="#" data-pick="' + x + '"><b>' + x + '</b></a>';
    let rel = '';
    if (tw && /-f$/.test(id)) rel = 'Upgraded variant, used in the accompanying study. Compact teaching variant: ' + pick(tw) + '.';
    else if (tw) rel = 'Compact teaching variant. The accompanying study uses the upgraded variant ' + pick(tw) + '.';
    else if (STUDY.includes(id)) rel = 'One of the 19 methods of the accompanying study.';
    if (tw) rel += ' <a href="#" data-pair="' + (/-f$/.test(id) ? tw + ',' + id : id + ',' + tw) + '">Compare the two</a>.';
    $('methodDesc').innerHTML = (rel ? '<span class="rel">' + rel + '</span> ' : '') + m.desc + ' <i>One iteration = ' + m.unit + '.</i> Parameters: ' + m.params + '. ' +
      (refs ? '<span class="refs">' + refs + '</span>' : id === 'custom' ? '' : '<span class="refs">Control baseline, not a published method.</span>') +
      (id === 'custom' ? '' : '<span class="refs"><a href="learn.html#m-' + id + '">More in the Learn catalogue</a></span>');
  }
  $('methodDesc').addEventListener('click', e => {
    const a = e.target.closest('a[data-pick], a[data-pair]'); if (!a) return;
    e.preventDefault();
    if (a.dataset.pick) { $('method').value = a.dataset.pick; describeMethod(); $('method').dispatchEvent(new Event('change')); }
    else { $('compare').checked = true; setMode(); setCmp(a.dataset.pair.split(',')); $('compare').dispatchEvent(new Event('change')); }
  });
  function updateEst() {
    const cmp = $('compare').checked, ms = cmp ? cmpSelected().length : 1, R = clamp(Math.round(+$('runs').value) || 1, 1, 50), W = clamp(Math.round(+$('workers').value) || 1, 1, 16), secs = EFFORT_S[$('effort').value];
    const jobs = ms * R, conc = Math.min(W, Math.max(1, jobs));
    if (!secs || !ms) { $('est').textContent = ''; return; }
    const total = jobs * secs / conc + ms * 1.0;                       // about 1 s per method to time the search before the runs start
    $('est').textContent = 'Expected: ' + jobs + (jobs === 1 ? ' run' : ' runs') + ' of about ' + secs + ' s on ' + conc + (conc === 1 ? ' worker' : ' workers') + ', roughly ' + (total < 90 ? Math.round(total) + ' s' : fmt(total / 60, 1) + ' min') + ' in total' + (conc > 1 ? ' (parallel runs share the CPU, so real times can be longer)' : '') + '.';
  }
  function setMode() {
    const cmp = $('compare').checked;
    $('cmpBox').hidden = !cmp; $('method').disabled = cmp; $('methodDesc').hidden = cmp;
    $('effort').querySelector('option[value=custom]').disabled = cmp;
    if (cmp && $('effort').value === 'custom') $('effort').value = 'standard';
    $('iters').disabled = cmp; $('itersNote').textContent = cmp ? '(set per method)' : '';
    if (cmp && !cmpSelected().length) setCmp(CORE);
    updateEst();
  }
  $('method').addEventListener('change', describeMethod);
  $('compare').addEventListener('change', setMode);
  document.querySelectorAll('#cmpBox [data-set]').forEach(b => b.addEventListener('click', () => setCmp(COMPARE_SETS[b.dataset.set]())));
  $('cmpNone').addEventListener('click', () => setCmp([]));
  $('cmpList').addEventListener('change', updateEst);
  $('effort').addEventListener('change', updateEst);
  $('runs').addEventListener('input', updateEst);
  $('workers').addEventListener('input', updateEst);
  $('iters').addEventListener('input', () => { $('effort').value = 'custom'; updateEst(); });
  describeMethod();
  $('workers').value = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));

  /* benchmark picker: one card per benchmark set; a card opens the table of its instances (filter, sort, size bands for X);
   * choosing a row loads the instance at once. The hidden <select id="bench"> keeps the chosen name for the rest of the page. */
  const SETS = [
    { id: 'small', title: 'Small (A, E, P)', cite: 'Augerat et al. 1995; Christofides and Eilon 1969', pick: e => e.set === 'small', note: 'small enough for the exact solver' },
    { id: 'x', title: 'X', cite: 'Uchoa et al. 2017', pick: e => e.set === 'x', sizes: [[100, 199], [200, 299], [300, 499], [500, 1000]] },
    { id: 'cmt', title: 'CMT', cite: 'Christofides, Mingozzi and Toth 1979', pick: e => e.set === 'cmt' },
    { id: 'golden', title: 'Golden', cite: 'Golden et al. 1998', pick: e => e.set === 'golden' },
    { id: 'cordeau', title: 'Cordeau MDVRP', cite: 'Cordeau et al. 1997', pick: e => e.kind === 'mdvrp' },
    { id: 'other', title: 'Other', cite: '', pick: e => e.kind !== 'mdvrp' && !['x', 'cmt', 'golden', 'small'].includes(e.set) },
  ].map(S => Object.assign(S, { list: catalogue.filter(S.pick) })).filter(S => S.list.length);
  const setOfName = name => SETS.find(S => S.list.some(e => e.name === name));
  const bksText = e => (e.bks == null ? '–' : fmt(e.bks, Number.isInteger(e.bks) ? 0 : 2));
  let openSet = null, sortKey = 'name', sortDir = 1, sizeBand = -1;
  catalogue.forEach(e => { const o = document.createElement('option'); o.value = e.name; o.textContent = e.name; $('bench').appendChild(o); });
  $('setCards').innerHTML = SETS.map(S => {
    const ns = S.list.map(e => e.n), ds = S.list.map(e => e.depots), lim = S.list.filter(e => e.limit).length;
    const dep = Math.max(...ds) === 1 ? '1 depot' : Math.min(...ds) + '–' + Math.max(...ds) + ' depots';
    S.desc = S.list.length + ' instances, ' + Math.min(...ns) + ' to ' + Math.max(...ns) + ' customers, ' + dep + (lim ? ', ' + lim + ' with a route-duration limit' : '') + (S.note ? '; ' + S.note : '');
    return '<button type="button" class="setcard" data-set="' + S.id + '" aria-pressed="false" aria-controls="setTable" title="' + (S.cite ? S.cite + ': ' : '') + S.desc + '">' +
      '<b>' + S.title + ' <span class="cnt">' + S.list.length + '</span></b>' +
      '<span class="meta">n ' + Math.min(...ns) + '–' + Math.max(...ns) + ' · ' + dep + '</span></button>';
  }).join('');
  const naturalCmp = (a, b) => a.localeCompare(b, 'en', { numeric: true });
  const INST_PAGE = 20; let instPage = 0;
  function renderSetTable() {
    const S = SETS.find(x => x.id === openSet);
    document.querySelectorAll('#setCards .setcard').forEach(c => { const on = c.dataset.set === openSet; c.classList.toggle('on', on); c.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    $('setTable').hidden = !S; if (!S) return;
    $('setTitle').innerHTML = S.title + (S.cite ? ' <span class="small">(' + S.cite + ')</span>' : '');
    const seg = $('sizeSeg');
    seg.hidden = !S.sizes;
    if (S.sizes) {
      seg.innerHTML = '<button type="button" data-band="-1">all</button>' + S.sizes.map((r, i) => '<button type="button" data-band="' + i + '">' + r[0] + '–' + r[1] + '</button>').join('');
      seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.band === sizeBand));
    }
    const q = $('setFilter').value.trim().toLowerCase(), band = S.sizes && sizeBand >= 0 ? S.sizes[sizeBand] : null;
    const rows = S.list.filter(e => (!q || e.name.toLowerCase().includes(q)) && (!band || (e.n >= band[0] && e.n <= band[1])))
      .sort((a, b) => sortDir * (sortKey === 'name' ? naturalCmp(a.name, b.name) : ((a[sortKey] == null ? Infinity : a[sortKey]) - (b[sortKey] == null ? Infinity : b[sortKey])) || naturalCmp(a.name, b.name)));
    $('instTable').classList.toggle('md', S.id === 'cordeau');
    $('instTable').querySelectorAll('th[data-sort]').forEach(th => { if (th.dataset.sort === sortKey) th.setAttribute('aria-sort', sortDir > 0 ? 'ascending' : 'descending'); else th.removeAttribute('aria-sort'); });
    const cur = $('bench').value;
    // long sets (X has 100 instances) are shown in pages of INST_PAGE rows, so the table never needs a long scroll
    const pages = Math.max(1, Math.ceil(rows.length / INST_PAGE));
    if (instPage === 'sel') { const k = rows.findIndex(e => e.name === cur); instPage = k < 0 ? 0 : Math.floor(k / INST_PAGE); }
    instPage = Math.min(Math.max(0, instPage), pages - 1);
    const shown = rows.slice(instPage * INST_PAGE, (instPage + 1) * INST_PAGE);
    const pg = $('instPager'); pg.hidden = pages < 2;
    if (pages > 1) pg.innerHTML = '<button type="button" class="small" data-page="' + (instPage - 1) + '"' + (instPage === 0 ? ' disabled' : '') + '>‹ Previous</button>' +
      '<span class="small" aria-live="polite">' + (instPage * INST_PAGE + 1) + '–' + (instPage * INST_PAGE + shown.length) + ' of ' + rows.length + '</span>' +
      '<button type="button" class="small" data-page="' + (instPage + 1) + '"' + (instPage === pages - 1 ? ' disabled' : '') + '>Next ›</button>';
    $('instTable').tBodies[0].innerHTML = shown.map(e => '<tr tabindex="0" data-name="' + e.name + '" aria-selected="' + (e.name === cur) + '"' + (e.name === cur ? ' class="sel"' : '') + '>' +
      '<td>' + e.name + (e.limit ? ' <span title="route-duration limit">⏱</span>' : '') + '</td>' + tdc(e.n, 'num') + tdc(e.depots, 'num dcol') +
      '<td class="num' + (e.bksStatus === 'verified' ? '' : ' muted') + '" title="' + (e.bksNote || '').replace(/"/g, '&quot;') + '">' + bksText(e) + (e.bksStatus === 'verified' || e.bks == null ? '' : '*') + '</td></tr>').join('') ||
      '<tr><td colspan="4" class="small">No instance matches the filter.</td></tr>';
    $('setNote').textContent = S.desc.charAt(0).toUpperCase() + S.desc.slice(1) + '. ' + (rows.length === S.list.length ? 'All ' + rows.length + ' instances' : rows.length + ' of ' + S.list.length + ' instances match') + (pages > 1 ? ', ' + INST_PAGE + ' per page' : '') + '. BKS = best-known value' + (S.list.some(e => e.bks != null && e.bksStatus !== 'verified') ? '; * = secondary reference, not verified against a published table' : ' (verified)') + '. Click a row, or press Enter on it, to load the instance.';
  }
  function scrollToSelected() {
    const wrap = $('instTable').parentElement, tr = $('instTable').querySelector('tr.sel');
    if (tr) wrap.scrollTop = Math.max(0, tr.offsetTop - wrap.clientHeight / 2);
  }
  function openSetTable(id, keepScroll) {
    if (openSet !== id) { $('setFilter').value = ''; sizeBand = -1; }
    if (!keepScroll) instPage = 'sel';
    openSet = id; renderSetTable(); if (!keepScroll) scrollToSelected();
  }
  $('setCards').addEventListener('click', e => {
    const c = e.target.closest('.setcard'); if (!c) return;
    if (openSet === c.dataset.set) { openSet = null; renderSetTable(); } else openSetTable(c.dataset.set);
  });
  $('setFilter').addEventListener('input', () => { instPage = 0; renderSetTable(); });
  $('sizeSeg').addEventListener('click', e => { const b = e.target.closest('[data-band]'); if (!b) return; sizeBand = +b.dataset.band; instPage = 0; renderSetTable(); });
  $('instPager').addEventListener('click', e => { const b = e.target.closest('[data-page]'); if (!b || b.disabled) return; instPage = +b.dataset.page; renderSetTable(); $('instTable').parentElement.scrollTop = 0; });
  $('instTable').tHead.addEventListener('click', e => {
    const th = e.target.closest('th[data-sort]'); if (!th) return;
    if (sortKey === th.dataset.sort) sortDir = -sortDir; else { sortKey = th.dataset.sort; sortDir = 1; }
    instPage = 0; renderSetTable();
  });
  $('instTable').tBodies[0].addEventListener('click', e => {
    const tr = e.target.closest('tr[data-name]'); if (!tr) return;
    if ($('bench').value === tr.dataset.name && I && entry && entry.name === tr.dataset.name && !stale) return;
    $('bench').value = tr.dataset.name;
    $('instTable').querySelectorAll('tbody tr[data-name]').forEach(r => { const on = r === tr; r.classList.toggle('sel', on); r.setAttribute('aria-selected', on ? 'true' : 'false'); });
    $('bench').dispatchEvent(new Event('change', { bubbles: true }));            // loads the instance (and updates the address bar)
  });

  /* preview of the loaded instance: depots (squares) and customers (dots), for every source */
  function drawPreview() {
    if (!I) { $('previewFig').hidden = true; return; }
    $('previewFig').hidden = false;
    drawRoutes($('preview'), null, 0.62);
    const cap = I.name + ': ' + I.n + ' customers (●), ' + I.t + (I.t === 1 ? ' depot' : ' depots') + ' (■)' + (I.meta && I.meta.layout === 'computed' ? '; positions computed from the distances' : '');
    $('previewCap').textContent = cap; $('preview').setAttribute('aria-label', 'Preview of ' + cap);
  }

  /* the source tabs and every instance control load the new instance at once (a stale instance is never solved by mistake) */
  function selectSrc(s, load) {
    src = s;
    document.querySelectorAll('.seg [data-src]').forEach(x => x.classList.toggle('on', x.dataset.src === s));
    $('boxBench').hidden = src !== 'bench'; $('boxRandom').hidden = src !== 'random'; $('boxFile').hidden = src !== 'file';
    if (!load) return;
    if (src === 'file' && !$('file').files[0]) setStale('Choose a file: it is loaded as soon as you pick it.', false);
    else loadInstance();
  }
  document.querySelectorAll('.seg [data-src]').forEach(b => b.addEventListener('click', () => selectSrc(b.dataset.src, true)));
  document.querySelectorAll('#axisSeg [data-axis]').forEach(b => b.addEventListener('click', () => {
    axis = b.dataset.axis;
    document.querySelectorAll('#axisSeg [data-axis]').forEach(x => x.classList.toggle('on', x === b)); drawConv();
  }));
  $('zoom').addEventListener('change', drawConv);

  const status = msg => { $('status').textContent = msg; };
  /* the instance on screen is not the selected one (a load failed or is pending): Solve is disabled and the results are dimmed */
  let stale = false;
  function setStale(msg, isError) {
    stale = true; $('solve').disabled = true;
    $('loadMsg').textContent = msg; $('loadMsg').hidden = !msg; $('loadMsg').classList.toggle('err', !!isError);
    document.querySelector('.results').classList.toggle('stale', !!I);
  }
  function clearStale() { stale = false; $('loadMsg').hidden = true; $('loadMsg').textContent = ''; $('loadMsg').classList.remove('err'); document.querySelector('.results').classList.remove('stale'); }

  /* ------------------------------------------------------------------ instance */
  let loadSeq = 0;
  async function loadInstance() {
    stopSolve(true);
    const my = ++loadSeq;
    try {
      status('Loading…'); setStale('', false);
      if (src === 'bench') {
        const e = catalogue.find(x => x.name === $('bench').value);
        const r = await fetch(e.url); if (!r.ok) throw new Error('HTTP ' + r.status + ' from ' + new URL(e.url, location.href).host);
        const text = await r.text(); if (my !== loadSeq) return;
        I = VRP.parseInstance(text, e.name); entry = e;
      } else if (src === 'file') {
        const f = $('file').files[0]; if (!f) { status(''); setStale('Choose a file first.', false); return; }
        const mf = $('matrix').files[0], mtext = mf ? await mf.text() : '', ftext = await f.text(); if (my !== loadSeq) return;
        const J = VRP.parseInstance(ftext, f.name, { capacity: +$('csvQ').value, matrix: mtext });
        if (mf && !(J.meta && J.meta.csv)) throw new Error('a separate distance matrix can only be combined with a CSV table (a .vrp file carries its own distances)');
        I = J; entry = null;
      } else {
        const t = Math.max(1, +$('t').value);
        I = VRP.generate(clamp(+$('n').value, 10, 400), t, +$('gseed').value, { routeSize: +$('rs').value, clustered: $('clustered').checked }); entry = null;
      }
      runs = []; viewIdx = -1; cmpMode = false; hiMethod = null; clearStale(); setTableMode(); showInfo(); drawAll(); $('solve').disabled = false;
      drawPreview(); if (src === 'bench' && openSet) renderSetTable();
      App.loaded.forEach(f => f(I, entry));
      status('Loaded ' + I.name + ' (' + I.n + ' customers, ' + I.t + (I.t === 1 ? ' depot' : ' depots') + (I.meta && I.meta.autoCapacity ? ', vehicle capacity set automatically to ' + I.Q[0] : '') + (I.meta && I.meta.matrix ? ', distances from the matrix' : I.meta && I.meta.geo ? ', great-circle distances in km' : '') + '). Press Solve.' +
        (I.meta && I.meta.layout === 'computed' ? ' The map positions are computed from the distances and are approximate.' : '') +
        (I.n > 500 ? ' Large instance: the browser engine is slow beyond about 500 customers, so start with the quick effort.' : ''));
    } catch (e) {
      if (my !== loadSeq) return;
      const msg = 'Could not load the instance: ' + e.message + (src === 'bench' ? ' (examples need the page to be opened from the website, not from a saved file)' : src === 'file' ? '. Check the file against the template.' : '');
      status(msg); setStale(msg + (I ? ' The results below belong to ' + I.name + ', the last instance that loaded.' : ''), true);
    }
  }
  $('load').addEventListener('click', loadInstance);
  $('bench').addEventListener('change', loadInstance);
  ['file', 'matrix', 'csvQ'].forEach(id => $(id).addEventListener('change', () => { if ($('file').files[0]) loadInstance(); else setStale('Choose a file first.', false); }));
  ['n', 't', 'gseed', 'rs', 'clustered'].forEach(id => $(id).addEventListener('change', loadInstance));

  function showInfo() {
    const n = I.n; let dem = 0; for (let c = 0; c < n; c++) dem += I.dem[c];
    const same = a => Array.from(a).every(v => v === a[0]);
    const Q = same(I.Q) ? fmt(I.Q[0], 0) : 'varies by depot';
    const fleet = same(I.fleet) ? (I.fleet[0] >= 1e5 ? 'unlimited' : I.fleet[0]) : 'varies by depot';
    const dm = same(I.Dmax) ? (isFinite(I.Dmax[0]) ? fmt(I.Dmax[0], 0) : 'none') : 'varies by depot';
    const lb = Math.ceil(dem / Math.max(...I.Q) - 1e-9);
    let ref = '–';
    if (entry && entry.bks != null) {
      ref = fmt(entry.bks, Number.isInteger(entry.bks) ? 0 : 2) + ' <span class="badge ' + entry.bksStatus + '" title="' + entry.bksNote.replace(/"/g, '&quot;') + '">' +
        (entry.bksStatus === 'verified' ? 'verified' : 'secondary, sanity reference only') + '</span>';
    } else if (entry) ref = 'not verified here <span class="small">(see CVRPLib / NEO)</span>';
    const rows = [['Customers', n], ['Depots', I.t], ['Capacity Q', Q], ['Vehicles / depot', fleet], ['Max. route duration', dm], ['Distances', I.meta && I.meta.matrix ? 'from the matrix' : I.meta && I.meta.geo ? 'great circle (km)' : I.rounded ? 'straight line, rounded' : 'straight line'], ['LB #routes ⌈Σq/Q⌉', lb], ['Best known value', ref]];
    $('info').innerHTML = rows.map(r => '<dt>' + r[0] + '</dt><dd>' + r[1] + '</dd>').join('');
  }

  /* ------------------------------------------------------------------ runs */
  /* y padding of a chart: a share of the range, or a visible band when all values are (nearly) equal */
  const padOf = (lo, hi, share) => (hi - lo > Math.max(Math.abs(lo), Math.abs(hi)) * 1e-6 ? (hi - lo) * share : Math.max(1, Math.abs(hi) * 0.001));
  const fmtGap = g => fmt(Math.abs(g) < 0.005 ? 0 : g, 2);          // no "-0.00"
  const refGap = cost => (entry && entry.bks != null && entry.bksStatus !== 'unverified' ? RunStats.gapPct(cost, entry.bks) : NaN);
  const finalStatus = r => r.status === 'done' || r.status === 'stopped' || r.status === 'skipped' || r.status === 'error';
  const nRoutes = r => (r.sol ? r.sol.routes.filter(q => q.nodes.length).length : 0);
  const isFeasible = r => !!r.violations && r.violations.length === 0;
  const finished = () => runs.filter(r => (r.status === 'done' || r.status === 'stopped') && r.sol);
  const statRuns = () => { const f = finished(), full = f.filter(r => r.status === 'done'); return full.length ? full : f; };
  function bestRun(list) {
    let b = null;
    for (const r of list) {
      if (!r.sol || !isFinite(r.cost)) continue;
      if (!b || (isFeasible(r) && !isFeasible(b)) || (isFeasible(r) === isFeasible(b) && r.cost < b.cost - 1e-9)) b = r;
    }
    return b;
  }
  const shownRun = () => (viewIdx >= 0 && runs[viewIdx] && runs[viewIdx].sol ? runs[viewIdx] : bestRun(solving ? runs : statRuns()));

  /* iterations whose run takes about `secs` of compute: a short timing run of the method itself, in a worker (inline when workers are unavailable) */
  /* A worker for sessions that contain custom code. It is started from a Blob, so it inherits the Content-Security-Policy of
   * this page (connect-src 'self': the code cannot send data to another host), and worker.js removes the network interfaces
   * before compiling the code. Custom code never runs in the page itself. */
  function sandboxWorker() {
    const base = new URL('assets/', location.href).href;
    const src = 'importScripts(' + ['vrp.js', 'methods.js', 'worker.js'].map(f => JSON.stringify(base + f)).join(', ') + ');';
    const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
    const w = new Worker(url); setTimeout(() => URL.revokeObjectURL(url), 10000); return w;
  }
  let startRepaired = false;                        // set when a run reports that the constructed start had to be repaired
  const CUSTOM_SILENCE_MS = 15000;                  // a custom method that does not answer for this long is stopped
  function calibrate(id, secs, base) {
    const custom = id === 'custom';
    return new Promise((resolve, reject) => {
      const inline = () => { if (custom) { reject(new Error('custom methods need Web Workers, which are not available here')); return; }
        try { resolve(VRP.calibrate(I, id, secs, { ops: base.ops, k: base.k })); } catch (e) { reject(e); } };
      if (calW === null) { try { calW = base.code ? sandboxWorker() : new Worker('assets/worker.js'); } catch (e) { calW = false; } }
      if (!calW) { setTimeout(inline, 0); return; }
      const reqId = ++calReq, w = calW;
      const guard = custom ? setTimeout(() => { try { w.terminate(); } catch (e) { /* ignore */ } if (calW === w) { calW = null; calSent = null; }
        reject(new Error('the custom method did not answer for ' + CUSTOM_SILENCE_MS / 1000 + ' s (endless loop, or one iteration takes too long)')); }, CUSTOM_SILENCE_MS) : 0;
      w.onmessage = ev => { const m = ev.data; if (m.reqId !== reqId) return; clearTimeout(guard); if (m.type === 'calibrated') resolve(m.iters); else reject(new Error(m.message)); };
      w.onerror = ev => { if (ev.preventDefault) ev.preventDefault(); clearTimeout(guard); try { w.terminate(); } catch (e) { /* ignore */ } if (calW === w) calW = false; inline(); };
      w.postMessage({ type: 'calibrate', reqId, I: calSent === w ? undefined : I, mode: id, seconds: secs, ops: base.ops, k: base.k, code: custom ? base.code : undefined }); calSent = w;     // the instance travels once per worker
    });
  }
  function dropCalWorker() { if (calW) { try { calW.terminate(); } catch (e) { /* ignore */ } } calW = null; calSent = null; }
  const setTableMode = () => { $('runsCard').style.gridColumn = cmpMode ? '1 / -1' : ''; $('runTable').classList.toggle('single', !cmpMode); $('rankCard').hidden = !cmpMode; $('axisSeg').hidden = cmpMode; };

  async function solve() {
    if (!I || solving || stale) return;
    const R = clamp(Math.round(+$('runs').value) || 1, 1, 50), seed0 = Math.round(+$('seed').value) || 0;
    const cmp = $('compare').checked, methods = cmp ? cmpSelected() : [$('method').value];
    if (!methods.length) { status('Select at least one method to compare.'); return; }
    const code = methods.includes('custom') ? $('customCode').value : '';
    if (methods.includes('custom') && !code.trim()) { $('customBox').open = true; status('The custom method is empty: paste your code into “Your own method” (or press “Load the example”) first.'); return; }
    const effort = $('effort').value, base = { construct: $('construct').value, ops: selectedOps(), k: clamp(+$('k').value || 12, 3, 40) };
    track('solve-vrp');
    sessCfg = { instance: I.name, effort, secs: effort === 'custom' ? null : EFFORT_S[effort] || EFFORT_S.standard, construct: base.construct, ops: base.ops.slice(), k: base.k };
    const calBase = Object.assign({ code }, base);
    dropCalWorker();
    const my = ++session;
    solving = true; cmpMode = methods.length > 1; cmpIds = methods.slice(); hiMethod = null; runs = []; viewIdx = -1; tStart = performance.now();
    $('solve').disabled = true; $('stop').disabled = false; $('prog').hidden = true;
    ['dlSol', 'dlCsv', 'dlPdf', 'dlMap', 'dlConv', 'dlConvCsv'].forEach(id => { $(id).disabled = true; });
    if (cmpMode) $('zoom').checked = true;                      // compare curves are easier to read zoomed on the converged part (can be switched off)
    setTableMode(); schedule();
    const iters = {};
    try {
      if (effort === 'custom') iters[methods[0]] = Math.max(50, Math.round(+$('iters').value) || 50);
      else {
        const secs = EFFORT_S[effort] || EFFORT_S.standard;
        for (let i = 0; i < methods.length; i++) {
          status('Sizing the budget of ' + methods[i] + ' to about ' + secs + ' s per run (' + (i + 1) + '/' + methods.length + ')…');
          iters[methods[i]] = await calibrate(methods[i], secs, calBase);
          if (my !== session) return;
        }
        if (!cmpMode) $('iters').value = iters[methods[0]];
      }
    } catch (e) {
      if (my === session) { solving = false; $('solve').disabled = !I || stale; $('stop').disabled = true; status('Could not size the budget: ' + e.message); }
      return;
    }
    if (my !== session) return;
    dropCalWorker();
    let idx = 0;
    methods.forEach(m => { for (let i = 0; i < R; i++) runs.push({ idx: idx++, k: i + 1, method: m, seed: seed0 + i, status: 'queued', hist: [], iter: 0, total: iters[m], iters: iters[m], cost: NaN, sol: null, seconds: 0 }); });
    const total = runs.length;
    $('prog').hidden = false; $('prog').max = total; $('prog').value = 0;
    const jobs = runs.slice().sort((a, b) => a.k - b.k || a.idx - b.idx).map(r => ({ id: r.idx, cfg: Object.assign({}, base, { mode: r.method, iters: r.iters, seed: r.seed }, r.method === 'custom' ? { code } : {}) }));   // run 1 of every method first, so a stopped session still compares all methods
    const conc = clamp(Math.round(+$('workers').value) || 1, 1, Math.min(16, total));
    startRepaired = false;
    runner = startRunner(I, jobs, conc, !!code, {
      onStart: id => { runs[id].status = 'running'; schedule(); },
      onProgress: (id, m) => {
        const r = runs[id]; r.status = 'running'; r.hist = r.hist.concat(m.hist); r.iter = m.iter; r.total = m.total; r.seconds = m.seconds; r.cost = m.cost; r.initCost = m.initCost;
        if (m.sol) r.sol = m.sol; schedule();
      },
      onDone: (id, m) => {
        if (m.startRepaired) startRepaired = true;
        const r = runs[id]; r.status = m.stopped ? 'stopped' : 'done'; r.sol = m.sol; r.cost = m.cost; r.violations = m.violations; r.iter = m.iter; r.total = m.total;
        if (r.method === 'custom') { r.cost = VRP.solCost(I, m.sol); r.violations = VRP.violations(I, m.sol); }      // custom results are checked again in the page
        r.seconds = m.seconds; r.hist = m.hist; r.stats = m.stats; r.initCost = m.initCost; r.toBest = m.hist[m.hist.length - 1][2] / 1000; checkAllDone(); schedule();
      },
      onError: (id, msg) => { runs[id].status = 'error'; runs[id].error = msg; checkAllDone(); schedule(); },
    });
    status('Running ' + total + (total === 1 ? ' run' : ' runs') + (cmpMode ? ' (' + methods.length + ' methods × ' + R + ')' : '') + ' on ' + conc + (conc === 1 ? ' worker…' : ' workers…'));
    if (window.matchMedia && window.matchMedia('(max-width: 900px)').matches) $('kpis').scrollIntoView({ behavior: 'smooth', block: 'start' });   // single column: show the results
    schedule();
  }
  function checkAllDone() {
    $('prog').value = runs.filter(finalStatus).length;
    if (!runs.every(finalStatus)) return;
    solving = false; $('solve').disabled = !I || stale; $('stop').disabled = true; $('prog').hidden = true;
    if (runner) { runner.terminate(); runner = null; }
    const f = statRuns(); const el = (performance.now() - tStart) / 1000;
    const cut = runs.some(r => r.status === 'stopped' || r.status === 'skipped');
    const what = f.length + (f.length === 1 ? ' run' : ' runs') + (cmpMode ? ' of ' + new Set(f.map(r => r.method)).size + ' methods' : '');
    status(f.length ? (cut ? 'Stopped after ' + fmt(el, 1) + ' s; ' + what + ' reported (stopped runs are partial and left out of the mean ± sd when complete runs exist).' : 'Done: ' + what + ' in ' + fmt(el, 1) + ' s wall time.' + (cmpMode ? ' Ranking and charts below.' : '') +
      (startRepaired ? ' The constructed start used more vehicles than a depot has, so all runs started from a repaired, feasible solution.' : '')) : 'No run finished.');
    if (f.length && !cut) track('solved-vrp');
    $('dlSol').disabled = !f.length; $('dlCsv').disabled = !f.length; $('dlPdf').disabled = !f.length; $('dlMap').disabled = !f.length; $('dlConv').disabled = !f.length; $('dlConvCsv').disabled = !f.length;
  }
  function stopSolve(silent) {
    if (!solving) return;
    session++; dropCalWorker();
    if (runner) runner.stop();
    runs.forEach(r => { if (r.status === 'queued') r.status = 'skipped'; });
    if (!silent) status('Stopping…');
    if (silent || !runner) {
      if (runner) runner.terminate();
      runner = null; solving = false; $('solve').disabled = !I || stale; $('stop').disabled = true; $('prog').hidden = true;
      if (!silent) { status(runs.some(r => r.sol) ? 'Stopped.' : 'Stopped before the runs started.'); schedule(); }
    } else checkAllDone();
  }
  $('solve').addEventListener('click', solve);
  $('stop').addEventListener('click', () => stopSolve(false));

  /* ------------------------------------------------------------------ runner: Web Workers, or in-page time slices */
  function startRunner(I, jobs, conc, sandbox, h) {
    let pending = jobs.slice(), alive = true, workers = [], inline = false, cur = null, watch = 0;
    const isCustom = j => j && j.cfg.mode === 'custom';
    const inflight = new Map(), seen = new Set();
    function runInline() {
      inline = true; workers.forEach(w => w.terminate()); workers = [];
      pending = Array.from(inflight.values()).concat(pending); inflight.clear();
      const tick = () => {
        if (!alive) return;
        if (!cur) {
          const j = pending.shift(); if (!j) return;
          if (isCustom(j)) { h.onStart(j.id); h.onError(j.id, 'custom methods need Web Workers, which are not available here'); setTimeout(tick, 0); return; }   // never in the page
          cur = { id: j.id, job: VRP.createJob(I, j.cfg) }; h.onStart(j.id);
        }
        const m = cur.job.poll(40);
        if (m.done) { const id = cur.id, res = cur.job.result(false); cur = null; h.onDone(id, res); } else h.onProgress(cur.id, m);
        setTimeout(tick, 0);
      };
      tick();
    }
    function feed(w) {
      if (!alive) { w.terminate(); workers = workers.filter(x => x !== w); return; }
      const j = pending.shift();
      if (!j) { w.terminate(); workers = workers.filter(x => x !== w); return; }
      inflight.set(j.id, j); h.onStart(j.id); w.job = j; w.last = performance.now();
      w.postMessage({ type: 'job', jobId: j.id, I, cfg: j.cfg });
    }
    function spawn() {
      let w; try { w = sandbox ? sandboxWorker() : new Worker('assets/worker.js'); } catch (e) { return false; }
      w.onmessage = ev => {
        const m = ev.data; seen.add(m.jobId); w.last = performance.now();
        if (m.type !== 'progress') w.job = null;
        if (m.type === 'progress') h.onProgress(m.jobId, m);
        else if (m.type === 'done') { inflight.delete(m.jobId); h.onDone(m.jobId, m); feed(w); }
        else if (m.type === 'error') { inflight.delete(m.jobId); h.onError(m.jobId, m.message); feed(w); }
      };
      w.onerror = ev => { if (ev.preventDefault) ev.preventDefault(); if (!inline && !seen.size && alive) runInline(); };
      workers.push(w); return true;
    }
    for (let i = 0; i < conc; i++) { if (!spawn()) break; }
    if (!workers.length) runInline(); else workers.slice().forEach(feed);
    if (sandbox) watch = setInterval(() => {                       // a custom method that hangs is stopped and its worker replaced
      if (inline) return;
      workers.slice().forEach(w => {
        if (!isCustom(w.job) || performance.now() - w.last < CUSTOM_SILENCE_MS) return;
        const j = w.job; w.terminate(); workers = workers.filter(x => x !== w); inflight.delete(j.id);
        h.onError(j.id, 'the custom method did not answer for ' + CUSTOM_SILENCE_MS / 1000 + ' s (endless loop, or one iteration takes too long)');
        if (alive && spawn()) feed(workers[workers.length - 1]);
      });
    }, 1000);
    return {
      stop() {
        alive = false; pending = [];
        workers.forEach(w => w.postMessage({ type: 'stop' }));
        if (inline && cur) { const id = cur.id, res = cur.job.result(true); cur = null; h.onDone(id, res); }
      },
      terminate() { alive = false; clearInterval(watch); workers.forEach(w => w.terminate()); workers = []; },
    };
  }

  const tdc = (v, c) => '<td' + (c ? ' class="' + c + '"' : '') + '>' + v + '</td>';

  /* ------------------------------------------------------------------ drawing */
  function schedule() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; drawAll(); }); }
  function fit(canvas, ratio) {
    const dpr = window.devicePixelRatio || 1, w = canvas.clientWidth || 600, h = Math.round(w * ratio);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    canvas.style.height = h + 'px';
    const g = canvas.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h); return [g, w, h];
  }
  function plot(cv, ratio, xr, yr, xt, yt, xlabel) {
    const [g, W, H] = fit(cv, ratio), L = 64, Rr = 14, T = 12, B = 38, w = W - L - Rr, h = H - T - B;
    const X = x => L + w * (x - xr[0]) / ((xr[1] - xr[0]) || 1), Y = y => T + h * (1 - (y - yr[0]) / ((yr[1] - yr[0]) || 1));
    g.font = '11px ' + css('--font'); g.lineWidth = 1;
    g.strokeStyle = css('--line'); g.fillStyle = css('--muted');
    g.textAlign = 'right'; g.textBaseline = 'middle';
    const dy = yt.length > 1 ? Math.abs(yt[1] - yt[0]) : 1, yd = dy >= 1 ? (Math.abs(yt[0]) < 100 ? 1 : 0) : Math.min(4, Math.ceil(-Math.log10(dy) - 1e-9));   // enough decimals to tell the ticks apart
    yt.forEach(v => { const y = Math.round(Y(v)) + .5; g.beginPath(); g.moveTo(L, y); g.lineTo(L + w, y); g.stroke(); g.fillText(fmt(v, yd), L - 6, y); });
    g.textAlign = 'center'; g.textBaseline = 'top';
    const dx = xt && xt.length > 1 ? Math.abs(xt[1] - xt[0]) : 1000, kd = dx >= 1000 ? 0 : Math.min(3, Math.ceil(-Math.log10(dx / 1000) - 1e-9));   // "1.5k", never "2k, 2k"
    (xt || []).forEach(v => { const x = Math.round(X(v)) + .5; g.beginPath(); g.moveTo(x, T + h); g.lineTo(x, T + h + 4); g.stroke(); g.fillText(v >= 1000 ? fmt(v / 1000, kd) + 'k' : String(+v.toPrecision(4)), x, T + h + 6); });
    g.strokeRect(L + .5, T + .5, w, h);
    if (xlabel) { g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText(xlabel, L + w / 2, H - 4); }
    g.save(); g.beginPath(); g.rect(L, T, w, h); g.clip();
    return { g, X, Y, L, T, w, h, W, H, end() { g.restore(); } };
  }
  function note(cv, ratio, text) {
    cv.setAttribute('aria-label', text);
    const [g, W] = fit(cv, ratio); g.fillStyle = css('--muted'); g.font = '13px ' + css('--font'); g.textBaseline = 'top';
    const words = text.split(' '); let line = '', y = 14;
    words.forEach(wd => { const t = line ? line + ' ' + wd : wd; if (g.measureText(t).width > W - 28 && line) { g.fillText(line, 14, y); y += 18; line = wd; } else line = t; });
    g.fillText(line, 14, y);
  }

  function drawAll() { $('actionBar').classList.toggle('running', solving); drawMap(); drawConv(); drawDisp(); updateTable(); updateRank(); updateKpis(); if (window.VRPApp) window.VRPApp.redrawn.forEach(f => f()); }

  const depotColor = d => css('--c' + (d % 7 + 1));
  function drawMap() {
    const cv = $('map');
    if (!I) { note(cv, 0.85, 'Load an instance to see it here.'); return; }
    const run = shownRun(), sol = run && run.sol;
    syncPlayer(run);
    const f = player && !solving && run && player.timeline && player.t < player.timeline.end - 1e-9 ? RoutePlayer.frame(player.timeline, player.t) : null;
    drawRoutes(cv, sol, 0.85, f);
    $('map').setAttribute('aria-label', run ? 'Routes of ' + (cmpMode ? run.method + ' ' : '') + 'run ' + run.k + ' on ' + I.name + ': cost ' + fmt(run.cost, 1) + ', ' + nRoutes(run) + ' routes' + (run.violations ? (run.violations.length ? ', infeasible' : ', feasible') : '') + '.' :
      'Map of ' + I.name + ': ' + I.n + ' customers and ' + I.t + (I.t === 1 ? ' depot' : ' depots') + ', not solved yet.');
    $('mapCap').textContent = run ? '· ' + (cmpMode ? run.method + ' ' : '') + 'run ' + run.k + (run === bestRun(solving ? runs : statRuns()) ? (solving ? ' (best so far)' : ' (best)') : '') + ' · cost ' + fmt(run.cost, 1) : '· ' + I.name;
    $('mapLegend').innerHTML = I.t === 1 ? '<span>depot ■, customers ●, one colour per route</span>' :
      Array.from({ length: I.t }, (_, d) => '<span><i style="background:' + depotColor(d) + '"></i>depot ' + (d + 1) + '</span>').join('');
  }
  /* customers, depots and the routes of `sol` (or none) on a canvas; also used by the exact-solution card (exact-ui.js) */
  /* with `frame` (route replay, route-player.js) only the part of every route driven so far is drawn */
  function drawRoutes(cv, sol, ratio, frame) {
    const [g, W, H] = fit(cv, ratio), pad = 20, xs = I.x, ys = I.y;
    let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
    for (let i = 0; i < I.N; i++) { minx = Math.min(minx, xs[i]); maxx = Math.max(maxx, xs[i]); miny = Math.min(miny, ys[i]); maxy = Math.max(maxy, ys[i]); }
    const sc = Math.min((W - 2 * pad) / (maxx - minx || 1), (H - 2 * pad) / (maxy - miny || 1));
    const ox = (W - sc * (maxx - minx)) / 2, oy = (H - sc * (maxy - miny)) / 2;
    const X = v => ox + (xs[v] - minx) * sc, Y = v => H - oy - (ys[v] - miny) * sc;
    if (frame) {
      const rad = I.n > 200 ? 2.2 : 3;
      g.fillStyle = css('--muted'); g.globalAlpha = 0.45;
      for (let c = 0; c < I.n; c++) { g.beginPath(); g.arc(X(c), Y(c), rad, 0, 6.2832); g.fill(); }
      g.globalAlpha = 1;
      RoutePlayer.drawCanvas(g, frame, x => ox + (x - minx) * sc, y => H - oy - (y - miny) * sc, { dot: rad + 0.6, halo: css('--panel') || '#fff' });
      for (let d = 0; d < I.t; d++) { const v = I.n + d; g.fillStyle = css('--ink'); g.fillRect(X(v) - 6, Y(v) - 6, 12, 12); g.fillStyle = depotColor(d); g.fillRect(X(v) - 4, Y(v) - 4, 8, 8); }
      return;
    }
    if (sol) {
      const per = new Array(I.t).fill(0);
      sol.routes.forEach((r, k) => {
        if (!r.nodes.length) return;
        const idx = per[r.d]++;
        g.strokeStyle = I.t === 1 ? css('--c' + (k % 7 + 1)) : depotColor(r.d);
        g.globalAlpha = I.t === 1 ? 1 : 0.95 - 0.35 * ((idx % 4) / 3);
        g.lineWidth = 1.6; g.beginPath(); g.moveTo(X(I.n + r.d), Y(I.n + r.d));
        r.nodes.forEach(c => g.lineTo(X(c), Y(c))); g.lineTo(X(I.n + r.d), Y(I.n + r.d)); g.stroke();
      });
      g.globalAlpha = 1;
    }
    const owner = new Int32Array(I.n).fill(-1);
    if (sol) sol.routes.forEach(r => r.nodes.forEach(c => { owner[c] = r.d; }));
    const rad = I.n > 200 ? 2.2 : 3;
    for (let c = 0; c < I.n; c++) { g.fillStyle = owner[c] >= 0 && I.t > 1 ? depotColor(owner[c]) : css('--muted'); g.beginPath(); g.arc(X(c), Y(c), rad, 0, 6.2832); g.fill(); }
    for (let d = 0; d < I.t; d++) { const v = I.n + d; g.fillStyle = css('--ink'); g.fillRect(X(v) - 6, Y(v) - 6, 12, 12); g.fillStyle = depotColor(d); g.fillRect(X(v) - 4, Y(v) - 4, 8, 8); }
  }

  /* ---- route replay under the map (route-player.js): every vehicle leaves its depot at the same moment and drives at the same
   * speed, so the clock is the distance each vehicle has driven. The clock therefore ends at the longest route, not at the
   * solution's cost; the caption shows both the clock and the total distance driven by all vehicles so far. */
  const rpNum = v => (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1));
  function replayCaption(f, tl) {
    const total = tl.routes.reduce((s, r) => s + Math.min(f.t, r.times[r.times.length - 1]), 0);
    let s = f.served + ' of ' + tl.customers + ' customers served · time ' + rpNum(f.t) + (f.atEnd ? ' (longest route)' : '') + ' · total distance ' + rpNum(total);
    if (f.last && !f.atEnd) {
      const e = f.last, R = e.route;
      s += ' · ' + (e.kind === 'return' ? R.label + ' back at its depot' : R.ids ? 'customer ' + R.ids[e.i] + ' reached by ' + R.label : R.label + ' at stop ' + e.i + ' of ' + R.k);
    }
    return s;
  }
  const player = window.RoutePlayer ? RoutePlayer.controls($('mapPlay'), { onFrame: () => drawMap(), caption: replayCaption }) : null;
  let playerKey = '', autoplayNext = false;
  function routeTimeline(sol) {
    const N = I.N;
    return RoutePlayer.timeline(sol.routes.map((r, k) => {
      if (!r.nodes.length) return null;
      const dep = I.n + r.d, nodes = [dep].concat(r.nodes, [dep]), times = [0];
      for (let i = 1; i < nodes.length; i++) times.push(times[i - 1] + I.D[nodes[i - 1] * N + nodes[i]]);
      return { pts: nodes.slice(0, -1).map(v => [I.x[v], I.y[v]]), times, close: true, label: 'route ' + (k + 1), color: I.t === 1 ? css('--c' + (k % 7 + 1)) : depotColor(r.d) };
    }));
  }
  function syncPlayer(run) {
    if (!player) return;
    const key = solving || !run || !run.sol ? '' : I.name + '|' + run.idx + '|' + run.cost;
    if (key === playerKey) return;
    playerKey = key;
    if (!key) { player.load(null); return; }
    const tl = routeTimeline(run.sol);
    if (autoplayNext) { autoplayNext = false; player.load(tl, 0); setTimeout(() => player.play(true), 300); } else player.load(tl);
  }

  /* "Try an example": a small benchmark, three quick runs, then the replay of the best routes */
  const EXAMPLE = 'A-n32-k5';
  $('tryEx').addEventListener('click', async () => {
    if (solving || !catalogue.some(e => e.name === EXAMPLE)) return;
    track('example-vrp');
    $('tryEx').disabled = true;
    try {
      if ($('compare').checked) { $('compare').checked = false; setMode(); }
      if ($('method').value === 'custom') $('method').value = 'sisr';
      $('effort').value = 'quick'; $('runs').value = '3'; updateEst();
      selectSrc('bench', false); $('bench').value = EXAMPLE;
      await loadInstance();
      if (!I || I.name !== EXAMPLE || stale) return;
      const S = setOfName(EXAMPLE); if (S) openSetTable(S.id); else if (openSet) renderSetTable();
      autoplayNext = true; syncUrl();
      await solve();
      if (!solving) autoplayNext = false;
      $('map').scrollIntoView({ behavior: 'smooth', block: 'center' });
    } finally { $('tryEx').disabled = false; }
  });

  function drawConv() { if (cmpMode) drawConvCompare(); else drawConvSingle(); }
  function drawConvSingle() {
    const cv = $('conv'), withHist = runs.filter(r => r.hist.length);
    if (!withHist.length) { note(cv, 0.58, I ? 'Press Solve: the best cost so far of every run appears here.' : 'Load an instance first.'); $('convLegend').innerHTML = ''; return; }
    const xi = axis === 'time' ? 2 : 0, sx = axis === 'time' ? 1 / 1000 : 1;
    const xmax = Math.max(...withHist.map(r => (axis === 'time' ? Math.max(r.hist[r.hist.length - 1][2], r.seconds * 1000) : r.iter) || r.hist[r.hist.length - 1][xi]), 1);
    let lo = Infinity, hi = -Infinity;
    withHist.forEach(r => { lo = Math.min(lo, r.hist[r.hist.length - 1][1]); hi = Math.max(hi, r.hist[0][1]); });
    const showRef = entry && entry.bks != null && entry.bksStatus !== 'unverified';
    if (showRef) lo = Math.min(lo, entry.bks);
    if ($('zoom').checked) { let h2 = -Infinity; withHist.forEach(r => { h2 = Math.max(h2, RunStats.valueAt(r.hist, xi, xmax * 0.08)); }); hi = Math.max(lo + 1e-6, Math.min(hi, h2)); }
    const padY = padOf(lo, hi, 0.05); const yr = [lo - padY, hi + padY];
    const P = plot(cv, 0.58, [0, xmax * sx], yr, RunStats.ticks(0, xmax * sx, 5), RunStats.ticks(yr[0], yr[1], 5), axis === 'time' ? 'time (s of compute per run)' : 'iterations');
    const g = P.g, best = bestRun(solving ? runs : statRuns());
    const line = (r, color, w, alpha) => {
      g.strokeStyle = color; g.lineWidth = w; g.globalAlpha = alpha; g.beginPath();
      let prev = null;
      r.hist.forEach((p, i) => { const x = P.X(p[xi] * sx), y = P.Y(p[1]); if (i === 0) g.moveTo(x, y); else { g.lineTo(x, prev); g.lineTo(x, y); } prev = y; });
      const endX = P.X((axis === 'time' ? (r.status === 'running' ? r.seconds * 1000 : Math.max(r.seconds * 1000, r.hist[r.hist.length - 1][2])) : r.iter) * sx);
      g.lineTo(Math.max(endX, P.X(r.hist[r.hist.length - 1][xi] * sx)), prev); g.stroke(); g.globalAlpha = 1;
    };
    const done = runs.filter(r => (r.status === 'done') && r.hist.length);
    const bandOk = !solving && done.length >= 2;
    if (bandOk) {
      const c = RunStats.curves(done, axis, 160, axis === 'time' ? xmax : xmax);
      g.fillStyle = css('--c2'); g.globalAlpha = 0.18; g.beginPath();
      c.grid.forEach((x, k) => { const px = P.X(x * sx), py = P.Y(c.mean[k] + c.sd[k]); if (k) g.lineTo(px, py); else g.moveTo(px, py); });
      for (let k = c.grid.length - 1; k >= 0; k--) g.lineTo(P.X(c.grid[k] * sx), P.Y(c.mean[k] - c.sd[k]));
      g.closePath(); g.fill(); g.globalAlpha = 1;
    }
    runs.forEach(r => { if (r.hist.length && r !== best) line(r, (css('--data') || css('--accent')), 1, runs.length > 12 ? 0.25 : 0.4); });
    if (bandOk) {
      const c = RunStats.curves(done, axis, 160, xmax);
      g.strokeStyle = css('--c2'); g.lineWidth = 2; g.beginPath(); c.grid.forEach((x, k) => { const px = P.X(x * sx), py = P.Y(c.mean[k]); if (k) g.lineTo(px, py); else g.moveTo(px, py); }); g.stroke();
    }
    if (best && best.hist.length) line(best, (css('--data') || css('--accent')), 2.2, 1);
    if (showRef) { const y = P.Y(entry.bks); g.strokeStyle = css('--ok'); g.lineWidth = 1.2; g.setLineDash([6, 4]); g.beginPath(); g.moveTo(P.L, y); g.lineTo(P.L + P.w, y); g.stroke(); g.setLineDash([]); }
    P.end();
    $('conv').setAttribute('aria-label', 'Convergence chart: best cost so far of ' + withHist.length + (withHist.length === 1 ? ' run' : ' runs') + ' over ' + (axis === 'time' ? 'compute time' : 'iterations') + (best ? '; best final cost ' + fmt(best.cost, 1) : '') + (showRef ? '; reference ' + fmt(entry.bks, Number.isInteger(entry.bks) ? 0 : 2) : '') + '.');
    $('convLegend').innerHTML = '<span><i style="background:' + (css('--data') || css('--accent')) + '"></i>runs (thick: best)</span>' +
      (bandOk ? '<span><i style="background:' + css('--c2') + '"></i>mean ± sd over ' + done.length + ' runs</span>' : (runs.length > 1 ? '<span class="small">mean ± sd appears when all runs have finished</span>' : '')) +
      (showRef ? '<span><i style="background:' + css('--ok') + '"></i>' + (entry.bksStatus === 'verified' ? 'best known' : 'reference') + ' ' + fmt(entry.bks, Number.isInteger(entry.bks) ? 0 : 2) + '</span>' : '');
  }

  function drawDisp() { if (cmpMode) drawDispCompare(); else drawDispSingle(); }
  function drawDispSingle() {
    const cv = $('disp'), rs = statRuns();
    if (!rs.length) { note(cv, 0.58, solving ? 'Final costs appear as runs finish.' : 'Final cost of every run, with the mean and ± one standard deviation.'); $('dispNote').textContent = ''; return; }
    const vals = rs.map(r => r.cost), S = RunStats.summary(vals), n = rs.length;
    const showRef = entry && entry.bks != null && entry.bksStatus !== 'unverified';
    let lo = Math.min(...vals, S.mean - S.sd), hi = Math.max(...vals, S.mean + S.sd);
    if (showRef) { lo = Math.min(lo, entry.bks); hi = Math.max(hi, entry.bks); }
    const padY = padOf(lo, hi, 0.12); const yr = [lo - padY, hi + padY];
    const xr = [0, n + 2.6], P = plot(cv, 0.58, xr, yr, [], RunStats.ticks(yr[0], yr[1], 5), '');
    const g = P.g;
    g.fillStyle = css('--c2'); g.globalAlpha = 0.14; g.fillRect(P.X(0), P.Y(S.mean + S.sd), P.X(n + 0.5) - P.X(0), P.Y(S.mean - S.sd) - P.Y(S.mean + S.sd)); g.globalAlpha = 1;
    g.strokeStyle = css('--c2'); g.lineWidth = 1.5; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(P.X(0), P.Y(S.mean)); g.lineTo(P.X(n + 0.5), P.Y(S.mean)); g.stroke(); g.setLineDash([]);
    if (showRef) { const y = P.Y(entry.bks); g.strokeStyle = css('--ok'); g.lineWidth = 1.2; g.setLineDash([6, 4]); g.beginPath(); g.moveTo(P.L, y); g.lineTo(P.L + P.w, y); g.stroke(); g.setLineDash([]); }
    const bst = bestRun(rs);
    rs.forEach((r, i) => { g.fillStyle = r === bst ? css('--ok') : (css('--data') || css('--accent')); g.beginPath(); g.arc(P.X(i + 1), P.Y(r.cost), r === bst ? 5 : 3.5, 0, 6.2832); g.fill(); });
    const mx = P.X(n + 1.7); g.strokeStyle = css('--c2'); g.fillStyle = css('--c2'); g.lineWidth = 2;
    g.beginPath(); g.moveTo(mx, P.Y(S.mean + S.sd)); g.lineTo(mx, P.Y(S.mean - S.sd)); g.moveTo(mx - 6, P.Y(S.mean + S.sd)); g.lineTo(mx + 6, P.Y(S.mean + S.sd)); g.moveTo(mx - 6, P.Y(S.mean - S.sd)); g.lineTo(mx + 6, P.Y(S.mean - S.sd)); g.stroke();
    g.beginPath(); g.arc(mx, P.Y(S.mean), 5, 0, 6.2832); g.fill();
    P.end();
    const gg = P.g; gg.fillStyle = css('--muted'); gg.font = '11px ' + css('--font'); gg.textAlign = 'center'; gg.textBaseline = 'top';
    const stepL = Math.max(1, Math.ceil(n / 12));
    rs.forEach((r, i) => { if (i % stepL === 0) gg.fillText(String(r.idx + 1), P.X(i + 1), P.T + P.h + 6); });
    gg.fillText('mean ± sd', mx, P.T + P.h + 6); gg.textBaseline = 'alphabetic'; gg.fillText('run #', P.L + P.w * (n / 2 + 0.5) / xr[1], P.H - 4);
    $('dispNote').textContent = 'n = ' + n + (n === 1 ? ' run' : ' runs') + ': mean ' + fmt(S.mean, 1) + (n > 1 ? ', sd ' + fmt(S.sd, 1) + ' (' + fmt(100 * S.sd / S.mean, 2) + ' % of the mean)' : '') +
      ', best ' + fmt(S.min, 1) + ', worst ' + fmt(S.max, 1) + (n > 1 ? ', median ' + fmt(S.median, 1) : '') + '.' + (n === 1 ? ' Run at least two seeds to see a spread.' : '');
    $('disp').setAttribute('aria-label', 'Final cost per run. ' + $('dispNote').textContent);
  }


  /* ------------------------------------------------------------------ compare mode: several methods, same seeds */
  function methodGroups() {
    return cmpIds.map((id, ci) => {
      const all = runs.filter(r => r.method === id), full = all.filter(r => r.status === 'done' && r.sol), part = all.filter(r => r.status === 'stopped' && r.sol), use = full.length ? full : part;
      return { id, ci, all, runs: use, S: use.length ? RunStats.summary(use.map(r => r.cost)) : null, best: bestRun(use), complete: all.length > 0 && all.every(r => r.status === 'done') };
    });
  }
  /* style of every compared method; with many methods, the TOP_N best (by mean final cost, or best cost so far while
   * running) keep a colour and the others are drawn in grey */
  function methodStyles(gs) {
    const st = new Map();
    if (cmpIds.length <= FOCUS_N) { cmpIds.forEach((id, ci) => st.set(id, { color: MCOL(ci), dash: MDASH[ci % 4], top: true, order: ci })); return st; }
    const score = g => (g.S ? g.S.mean : g.all.reduce((b, r) => (r.sol && isFinite(r.cost) ? Math.min(b, r.cost) : b), Infinity));
    const ranked = (gs || methodGroups()).map(g => ({ id: g.id, ci: g.ci, sc: score(g) })).sort((a, b) => a.sc - b.sc || a.ci - b.ci);
    ranked.forEach((r, k) => {
      const top = k < TOP_N && isFinite(r.sc);
      st.set(r.id, top ? { color: MCOL(k), dash: MDASH[k % 4], top, order: k } : { color: css('--muted'), dash: [], top: false, order: k });
    });
    return st;
  }
  function drawConvCompare() {
    const cv = $('conv'), gs = methodGroups().filter(g => g.all.some(r => r.hist.length));
    if (!gs.length) { note(cv, 0.58, I ? 'Press Solve: the mean best-so-far curve of every method appears here.' : 'Load an instance first.'); $('convLegend').innerHTML = ''; return; }
    const withH = runs.filter(r => r.hist.length);
    const xmax = Math.max(...withH.map(r => Math.max(r.hist[r.hist.length - 1][2], r.seconds * 1000)), 1);
    let lo = Infinity, hi = -Infinity;
    withH.forEach(r => { lo = Math.min(lo, r.hist[r.hist.length - 1][1]); hi = Math.max(hi, r.hist[0][1]); });
    const showRef = entry && entry.bks != null && entry.bksStatus !== 'unverified';
    if (showRef) lo = Math.min(lo, entry.bks);
    if ($('zoom').checked) { let h2 = -Infinity; withH.forEach(r => { h2 = Math.max(h2, RunStats.valueAt(r.hist, 2, xmax * 0.08)); }); hi = Math.max(lo + 1e-6, Math.min(hi, h2)); }
    const padY = padOf(lo, hi, 0.05), yr = [lo - padY, hi + padY];
    const P = plot(cv, 0.58, [0, xmax / 1000], yr, RunStats.ticks(0, xmax / 1000, 5), RunStats.ticks(yr[0], yr[1], 5), 'compute time per run (s)'), g = P.g;
    const ST = methodStyles(), focus = cmpIds.length > FOCUS_N;
    const style = (m, alpha, w) => {
      const t = ST.get(m.id), hot = m.id === hiMethod;
      g.strokeStyle = hot && !t.top ? css('--ink') : t.color; g.setLineDash(t.dash);
      g.lineWidth = t.top || hot ? w : 1; g.globalAlpha = hiMethod && !hot ? Math.min(alpha, 0.18) : t.top || hot ? alpha : Math.min(alpha, 0.35);
    };
    const layer = m => (m.id === hiMethod ? 2 : ST.get(m.id).top ? 1 : 0);
    gs.slice().sort((a, b) => layer(a) - layer(b)).forEach(m => {
      const done = m.runs.filter(r => r.hist.length && r.status === 'done');
      if (m.complete && done.length) {
        const c = RunStats.curves(done, 'time', 140, xmax);
        if (done.length >= 2 && m.id === hiMethod) {
          g.setLineDash([]); g.fillStyle = ST.get(m.id).top ? ST.get(m.id).color : css('--ink'); g.globalAlpha = 0.18; g.beginPath();
          c.grid.forEach((x, k) => { const px = P.X(x / 1000), py = P.Y(c.mean[k] + c.sd[k]); if (k) g.lineTo(px, py); else g.moveTo(px, py); });
          for (let k = c.grid.length - 1; k >= 0; k--) g.lineTo(P.X(c.grid[k] / 1000), P.Y(c.mean[k] - c.sd[k]));
          g.closePath(); g.fill();
        }
        style(m, 1, m.id === hiMethod ? 2.8 : 1.8); g.beginPath();
        c.grid.forEach((x, k) => { const px = P.X(x / 1000), py = P.Y(c.mean[k]); if (k) g.lineTo(px, py); else g.moveTo(px, py); }); g.stroke();
      } else {
        m.all.filter(r => r.hist.length).forEach(r => {
          style(m, 0.55, 1.2); g.beginPath(); let prev = null;
          r.hist.forEach((p, i) => { const x = P.X(p[2] / 1000), y = P.Y(p[1]); if (i === 0) g.moveTo(x, y); else { g.lineTo(x, prev); g.lineTo(x, y); } prev = y; });
          g.lineTo(P.X((r.status === 'running' ? r.seconds * 1000 : Math.max(r.seconds * 1000, r.hist[r.hist.length - 1][2])) / 1000), prev); g.stroke();
        });
      }
      g.setLineDash([]); g.globalAlpha = 1;
    });
    if (showRef) { const y = P.Y(entry.bks); g.strokeStyle = css('--ok'); g.lineWidth = 1.2; g.setLineDash([6, 4]); g.beginPath(); g.moveTo(P.L, y); g.lineTo(P.L + P.w, y); g.stroke(); g.setLineDash([]); }
    P.end();
    const legendItem = id => { const t = ST.get(id), dash = t.dash.join(',');
      return '<span class="lg' + (hiMethod === id ? ' on' : '') + (t.top ? '' : ' grey') + '" data-m="' + id + '" role="button" tabindex="0" aria-pressed="' + (hiMethod === id) + '" title="' + VRP.METHODS[id].label + '"><svg width="24" height="8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="' + t.color + '" stroke-width="2.6"' + (dash ? ' stroke-dasharray="' + dash + '"' : '') + '/></svg>' + id + '</span>'; };
    const order = cmpIds.slice().sort((a, b) => ST.get(a).order - ST.get(b).order), tops = order.filter(id => ST.get(id).top), rest = order.filter(id => !ST.get(id).top);
    const fid = document.activeElement && $('convLegend').contains(document.activeElement) ? document.activeElement.dataset.m : null;
    $('convLegend').innerHTML = (focus ? '<span class="small">best ' + tops.length + ':</span>' : '') + tops.map(legendItem).join('') +
      (rest.length ? '<span class="small">others (grey):</span>' + rest.map(legendItem).join('') : '') +
      (showRef ? '<span><i style="background:' + css('--ok') + '"></i>' + (entry.bksStatus === 'verified' ? 'best known' : 'reference') + ' ' + fmt(entry.bks, Number.isInteger(entry.bks) ? 0 : 2) + '</span>' : '') +
      '<span class="small">' + (solving ? 'thin lines: runs so far; ' : 'lines: mean over runs; ') + (focus ? 'with more than ' + FOCUS_N + ' methods only the ' + TOP_N + ' best are coloured; ' : '') + 'click a method (or press Enter on it) to highlight it with its sd band and draw its best run</span>';
    if (fid) { const el = $('convLegend').querySelector('[data-m="' + fid + '"]'); if (el) el.focus({ preventScroll: true }); }
    const lead = order[0], lg = methodGroups().find(x => x.id === lead);
    $('conv').setAttribute('aria-label', 'Convergence chart: mean best-so-far cost over compute time for ' + cmpIds.length + ' methods' + (lg && lg.S ? '; lowest mean final cost: ' + lead + ' (' + fmt(lg.S.mean, 1) + ')' : '') + '.');
  }
  function drawDispCompare() {
    const cv = $('disp'), gs = methodGroups().filter(g => g.S).sort((a, b) => a.S.mean - b.S.mean);
    if (!gs.length) { note(cv, 0.58, solving ? 'Final costs appear as runs finish.' : 'Final cost of every run of every method, with mean ± sd.'); $('dispNote').textContent = ''; return; }
    let lo = Infinity, hi = -Infinity;
    gs.forEach(g => { g.runs.forEach(r => { lo = Math.min(lo, r.cost); hi = Math.max(hi, r.cost); }); lo = Math.min(lo, g.S.mean - g.S.sd); hi = Math.max(hi, g.S.mean + g.S.sd); });
    const showRef = entry && entry.bks != null && entry.bksStatus !== 'unverified';
    if (showRef) { lo = Math.min(lo, entry.bks); hi = Math.max(hi, entry.bks); }
    if (gs.length > FOCUS_N) { drawDispCompareH(cv, gs, lo, hi, showRef); return; }
    const ST = methodStyles(gs);
    const padY = padOf(lo, hi, 0.1), yr = [lo - padY, hi + padY], n = gs.length;
    const P = plot(cv, 0.58, [0.4, n + 0.6], yr, [], RunStats.ticks(yr[0], yr[1], 5), ''), g = P.g;
    if (showRef) { const y = P.Y(entry.bks); g.strokeStyle = css('--ok'); g.lineWidth = 1.2; g.setLineDash([6, 4]); g.beginPath(); g.moveTo(P.L, y); g.lineTo(P.L + P.w, y); g.stroke(); g.setLineDash([]); }
    gs.forEach((m, i) => {
      const x0 = P.X(i + 1), k = m.runs.length, hot = m.id === hiMethod;
      g.globalAlpha = hiMethod && !hot ? 0.35 : 1; g.fillStyle = ST.get(m.id).color;
      m.runs.forEach((r, j) => { const dx = k > 1 ? (j / (k - 1) - 0.5) * 0.5 * (P.X(2) - P.X(1)) : 0; g.beginPath(); g.arc(x0 + dx, P.Y(r.cost), hot ? 4 : 3, 0, 6.2832); g.fill(); });
      const a = P.Y(m.S.mean + m.S.sd), b = P.Y(m.S.mean - m.S.sd);
      g.strokeStyle = css('--ink'); g.fillStyle = css('--ink'); g.lineWidth = 2;
      g.beginPath(); g.moveTo(x0, a); g.lineTo(x0, b); g.moveTo(x0 - 5, a); g.lineTo(x0 + 5, a); g.moveTo(x0 - 5, b); g.lineTo(x0 + 5, b); g.stroke();
      g.fillRect(x0 - 6, P.Y(m.S.mean) - 1.5, 12, 3); g.globalAlpha = 1;
    });
    P.end();
    g.fillStyle = css('--muted'); g.font = '11px ' + css('--font'); g.textAlign = 'center'; g.textBaseline = 'top';
    gs.forEach((m, i) => g.fillText(m.id, P.X(i + 1), P.T + P.h + 6 + (n > 9 && i % 2 ? 12 : 0)));
    dispCompareNote(gs);
  }
  function dispCompareNote(gs) {
    const w = gs[0];
    $('dispNote').textContent = 'Methods sorted by mean final cost; each dot is one run, the bar is the mean ± one sample sd. Best mean: ' + w.id + ' (' + fmt(w.S.mean, 1) + (w.S.n > 1 ? ' ± ' + fmt(w.S.sd, 1) : '') + ', n = ' + w.S.n + ').';
    $('disp').setAttribute('aria-label', 'Final cost per run of ' + gs.length + ' methods, sorted by mean. ' + gs.slice(0, 5).map((m, i) => (i + 1) + '. ' + m.id + ' ' + fmt(m.S.mean, 1)).join(', ') + (gs.length > 5 ? ', …' : '') + '.');
  }
  /* many methods: one row per method (sorted by mean, best on top), cost on the horizontal axis, so that every label is readable */
  function drawDispCompareH(cv, gs, lo, hi, showRef) {
    const ST = methodStyles(gs), n = gs.length, rowH = 20, T = 8, B = 36, Rr = 16;
    const W0 = cv.clientWidth || 600, [g, W, H] = fit(cv, (T + B + rowH * n) / W0);
    g.font = '11px ' + css('--font');
    const L = Math.ceil(Math.max(...gs.map(m => g.measureText(m.id).width))) + 16, w = W - L - Rr, h = H - T - B;
    const pad = padOf(lo, hi, 0.06), xr = [lo - pad, hi + pad], xt = RunStats.ticks(xr[0], xr[1], 5);
    const X = v => L + w * (v - xr[0]) / ((xr[1] - xr[0]) || 1), Y = i => T + rowH * (i + 0.5);
    const dx = xt.length > 1 ? Math.abs(xt[1] - xt[0]) : 1, xd = dx >= 1 ? (Math.abs(xt[0]) < 100 ? 1 : 0) : Math.min(4, Math.ceil(-Math.log10(dx) - 1e-9));
    g.lineWidth = 1; g.strokeStyle = css('--line'); g.fillStyle = css('--muted'); g.textAlign = 'center'; g.textBaseline = 'top';
    xt.forEach(v => { const x = Math.round(X(v)) + .5; g.beginPath(); g.moveTo(x, T); g.lineTo(x, T + h + 4); g.stroke(); g.fillText(fmt(v, xd), x, T + h + 6); });
    g.textBaseline = 'alphabetic'; g.fillText('final cost', L + w / 2, H - 4);
    g.strokeRect(L + .5, T + .5, w, h);
    gs.forEach((m, i) => {
      const y = Y(i), hot = m.id === hiMethod, t = ST.get(m.id);
      if (hot) { g.fillStyle = css('--code'); g.fillRect(L + 1, y - rowH / 2, w - 1, rowH); }
      g.fillStyle = hot || t.top ? css('--ink') : css('--muted'); g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillText(m.id, L - 6, y);
      g.globalAlpha = hiMethod && !hot ? 0.35 : 1; g.fillStyle = t.top ? t.color : hot ? css('--ink') : css('--muted');
      const k = m.runs.length;
      m.runs.forEach((r, j) => { const dy = k > 1 ? (j / (k - 1) - 0.5) * 0.5 * rowH : 0; g.beginPath(); g.arc(X(r.cost), y + dy, hot ? 3.5 : 2.6, 0, 6.2832); g.fill(); });
      const a = X(m.S.mean - m.S.sd), b = X(m.S.mean + m.S.sd);
      g.strokeStyle = css('--ink'); g.fillStyle = css('--ink'); g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(a, y); g.lineTo(b, y); g.moveTo(a, y - 4); g.lineTo(a, y + 4); g.moveTo(b, y - 4); g.lineTo(b, y + 4); g.stroke();
      g.fillRect(X(m.S.mean) - 1.5, y - 6, 3, 12); g.globalAlpha = 1;
    });
    if (showRef) { const x = X(entry.bks); g.strokeStyle = css('--ok'); g.lineWidth = 1.2; g.setLineDash([6, 4]); g.beginPath(); g.moveTo(x, T); g.lineTo(x, T + h); g.stroke(); g.setLineDash([]); }
    dispCompareNote(gs);
  }
  function updateRank() {
    if (!cmpMode) return;
    const gs = methodGroups().filter(g => g.S).sort((a, b) => a.S.mean - b.S.mean), tb = $('rankTable').tBodies[0];
    const target = sessCfg && sessCfg.secs, ST = methodStyles(gs); let off = 0;
    const fm = document.activeElement && tb.contains(document.activeElement) ? document.activeElement.dataset.m : null;
    tb.innerHTML = gs.map((m, i) => {
      const gap = refGap(m.S.mean), tm = RunStats.mean(m.runs.map(r => r.seconds)), bad = target && m.complete && Math.abs(tm / target - 1) > 0.25;
      if (bad) off++;
      const tcell = bad ? '<td class="num warn" title="mean run time is ' + fmt(100 * (tm / target - 1), 0) + ' % off the target of ' + target + ' s">' + fmt(tm, 2) + ' ⚠</td>' : tdc(fmt(tm, 2), 'num');
      const sw = ST.get(m.id), dash = sw.dash.join(',');
      return '<tr tabindex="0" data-m="' + m.id + '" aria-selected="' + (m.id === hiMethod) + '" class="' + (i === 0 ? 'best ' : '') + (m.id === hiMethod ? 'sel' : '') + '">' + tdc(i + 1, 'num') +
        '<td title="' + VRP.METHODS[m.id].label + '"><svg class="sw" width="18" height="8" aria-hidden="true"><line x1="0" y1="4" x2="18" y2="4" stroke="' + sw.color + '" stroke-width="2.6"' + (dash ? ' stroke-dasharray="' + dash + '"' : '') + '/></svg><b>' + m.id + '</b> <span class="small">' + VRP.METHODS[m.id].label + '</span></td>' + tdc(fmt(m.S.mean, 1), 'num') + tdc(m.S.n > 1 ? fmt(m.S.sd, 1) : '–', 'num') + tdc(fmt(m.S.min, 1), 'num') +
        tdc(isNaN(gap) ? '–' : fmtGap(gap), 'num') + tcell + tdc(m.runs[0].iters.toLocaleString('en-US'), 'num') + tdc(m.S.n + (m.complete ? '' : ' (' + m.all.length + ')'), 'num') + '</tr>';
    }).join('');
    if (fm) { const el = tb.querySelector('tr[data-m="' + fm + '"]'); if (el) el.focus({ preventScroll: true }); }
    $('rankNote').textContent = 'Ranked by the mean final cost over runs that use the same seeds. sd is the sample standard deviation. With few runs the ranking is only indicative: a difference of means below about one sd is no evidence that one method is better. Iterations were sized so that one run takes about the same compute time; check the time column.' +
      (off ? ' ⚠ marks ' + off + (off === 1 ? ' method whose' : ' methods whose') + ' mean run time is more than 25 % off the target of ' + target + ' s: for ' + (off === 1 ? 'it' : 'them') + ' the comparison at equal time is only approximate (the timing probe is short; parallel workers share the CPU).' : '');
  }
  $('rankTable').tBodies[0].addEventListener('click', e => {
    const tr = e.target.closest('tr'); if (!tr) return;
    hiMethod = tr.dataset.m; const g = methodGroups().find(x => x.id === hiMethod); if (g && g.best) viewIdx = g.best.idx; schedule();
  });
  $('convLegend').addEventListener('click', e => {
    const sp = e.target.closest('[data-m]'); if (!sp || !cmpMode) return;
    hiMethod = hiMethod === sp.dataset.m ? null : sp.dataset.m;
    const g = methodGroups().find(x => x.id === hiMethod); viewIdx = g && g.best ? g.best.idx : -1; schedule();
  });

  function updateTable() {
    const tb = $('runTable').tBodies[0], best = bestRun(solving ? runs : statRuns()), shown = shownRun();
    const td = tdc, fi = document.activeElement && tb.contains(document.activeElement) ? document.activeElement.dataset.i : null;
    tb.innerHTML = runs.map(r => {
      const fin = r.status === 'done' || r.status === 'stopped', cls = (r === best ? 'best ' : '') + (r === shown ? 'sel' : '');
      let cells;
      if (!fin) {
        const pct = r.total ? Math.round(100 * r.iter / r.total) : 0;
        cells = td(r.method, 'mcol') + td(r.k) + td(r.seed) + td(r.sol ? fmt(r.cost, 1) : '–', 'num') + td('–', 'num') + td('–', 'num') + td(r.seconds ? fmt(r.seconds, 2) : '–', 'num') + td('–', 'num') +
          td(r.status === 'running' ? pct + ' %' : r.status);
      } else {
        const gap = refGap(r.cost), ok = isFeasible(r);
        cells = td(r.method, 'mcol') + td(r.k) + td(r.seed) + td(fmt(r.cost, 1), 'num') + td(isNaN(gap) ? '–' : fmtGap(gap), 'num') + td(nRoutes(r), 'num') + td(fmt(r.seconds, 2), 'num') + td(fmt(r.toBest, 2), 'num') +
          '<td class="' + (ok ? 'feas-ok' : 'feas-bad') + '" title="' + (r.violations || []).slice(0, 5).join(' / ').replace(/"/g, '') + '">' + (ok ? '✓' : '✗') +
          (r.status === 'stopped' ? ' <span class="small">stopped at ' + fmt(100 * r.iter / r.total, 0) + ' %</span>' : '') + '</td>';
      }
      return '<tr' + (r.sol ? ' tabindex="0"' : '') + ' data-i="' + r.idx + '" aria-selected="' + (r === shown) + '" class="' + cls + '">' + cells + '</tr>';
    }).join('');
    if (fi != null) { const el = tb.querySelector('tr[data-i="' + fi + '"]'); if (el) el.focus({ preventScroll: true }); }
  }
  $('runTable').tBodies[0].addEventListener('click', e => {
    const tr = e.target.closest('tr'); if (!tr) return;
    const r = runs[+tr.dataset.i]; if (r && r.sol) { viewIdx = r.idx; if (cmpMode) hiMethod = r.method; schedule(); }
  });

  function updateKpis() {
    const rs = statRuns(), live = solving ? bestRun(runs) : null, best = live || bestRun(rs), shown = shownRun();
    $('kBest').textContent = best ? fmt(best.cost, 1) : '–';
    const gap = best ? refGap(best.cost) : NaN;
    $('kGap').textContent = isNaN(gap) ? '–' : fmtGap(gap) + ' %';
    $('kGapLbl').textContent = !entry ? 'gap (no reference for this instance)' : entry.bksStatus === 'verified' ? 'gap to best known (verified)' : entry.bksStatus === 'secondary' ? 'gap to reference (secondary)' : 'gap (no verified reference)';
    $('kBest').title = best && cmpMode ? 'found by ' + best.method : '';
    if (rs.length) {
      let S, lbl = 'mean ± sd over runs';
      if (cmpMode) { const g0 = methodGroups().filter(g => g.S).sort((a, b) => a.S.mean - b.S.mean)[0]; S = g0.S; lbl = 'mean ± sd of the best-mean method (' + g0.id + ')'; } else S = RunStats.summary(rs.map(r => r.cost));
      $('kMeanLbl').textContent = lbl;
      $('kMean').textContent = S.n > 1 ? fmt(S.mean, 1) + ' ± ' + fmt(S.sd, 1) : fmt(S.mean, 1);
      $('kTime').textContent = fmt(RunStats.mean(rs.map(r => r.seconds)), 2) + ' s';
    } else { $('kMean').textContent = '–'; $('kTime').textContent = solving ? '…' : '–'; }
    if (shown && shown.sol) {
      const per = new Array(I.t).fill(0); shown.sol.routes.forEach(r => { if (r.nodes.length) per[r.d]++; });
      $('kRoutes').textContent = per.reduce((a, b) => a + b, 0) + (I.t > 1 ? ' (' + per.join('/') + ')' : '');
    } else $('kRoutes').textContent = '–';
    const f = $('kFeas');
    if (shown && shown.violations) { f.textContent = shown.violations.length ? 'violated' : 'feasible'; f.className = shown.violations.length ? 'feas-bad' : 'feas-ok'; f.title = shown.violations.slice(0, 5).join('\n'); }
    else { f.textContent = shown && solving ? 'running' : '–'; f.className = ''; f.title = ''; }
  }

  /* ------------------------------------------------------------------ downloads */
  function track(name) { try { if (window.famCount) window.famCount(name); } catch (e) { /* counting is optional */ } }
  function download(name, text, type) {
    track('download-vrp-' + (String(name).split('.').pop() || 'file').toLowerCase());
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type || 'text/plain' })); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  $('dlSol').addEventListener('click', () => {
    const r = bestRun(statRuns()); if (!r) return;
    const lines = r.sol.routes.filter(q => q.nodes.length).map((q, k) => 'Route #' + (k + 1) + ' (depot ' + (q.d + 1) + '): ' + q.nodes.map(v => v + 1).join(' '));
    download(I.name.replace(/[^\w.-]+/g, '_') + '.best.sol', lines.join('\n') + '\nCost ' + r.cost.toFixed(4) + '\n');
  });
  $('dlCsv').addEventListener('click', () => {
    const c = sessCfg || {}, when = new Date().toISOString(), q = v => (/[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : v);
    const rows = ['instance,method,run,seed,cost,gap_pct,routes,seconds,seconds_to_best,iterations,feasible,status,target_s,construct,operators,k,param_set,app_version,exported_at'];
    runs.filter(r => r.sol).forEach(r => rows.push([q(c.instance || I.name), r.method, r.k, r.seed, r.cost, isNaN(refGap(r.cost)) ? '' : refGap(r.cost).toFixed(4), nRoutes(r), r.seconds.toFixed(3), (r.toBest || 0).toFixed(3), r.iter, isFeasible(r), r.status,
      c.secs || '', c.construct || '', (c.ops || []).join(' '), c.k || '', r.method === 'custom' ? 'custom' : (VRP.STUDY_CONFIG || {})[r.method] || 'literature', VRP.VERSION || '', when].join(',')));
    download(I.name.replace(/[^\w.-]+/g, '_') + '.runs.csv', rows.join('\n') + '\n', 'text/csv');
  });
  $('dlConvCsv').addEventListener('click', () => {                    // the best-so-far trace of every run: the data behind the convergence chart
    const rows = ['method,run,seed,iteration,seconds,best_cost'];
    runs.filter(r => r.sol && r.hist.length).forEach(r => r.hist.forEach(p => rows.push([r.method, r.k, r.seed, p[0], (p[2] / 1000).toFixed(3), p[1]].join(','))));
    download(baseName() + '.convergence.csv', rows.join('\n') + '\n', 'text/csv');
  });

  /* One-page PDF report (report-pdf.js): settings, best routes, convergence, runs, exact result, how to repeat and cite.
   * The page build is the hash in the name of the offline cache (sw.js); empty when the page runs without it. */
  const pageBuild = async () => { try { const k = (await caches.keys()).map(n => /^vrp-learn-[\w.]+-([0-9a-f]{12})$/.exec(n)).filter(Boolean); return k.length === 1 ? k[0][1] : ''; } catch (e) { return ''; } };
  let citeJson = null;
  async function buildReport() {
    const P = window.ReportPDF, c = sessCfg || {}, R = runs.filter(r => r.sol), F = statRuns(), best = bestRun(F), ids = [...new Set(R.map(r => r.method))];
    const bks = entry && entry.bks != null && entry.bksStatus !== 'unverified' ? entry.bks : null, gap = v => (isNaN(refGap(v)) ? '–' : fmtGap(refGap(v)) + ' %');
    const mlabel = id => (VRP.METHODS[id] && VRP.METHODS[id].label) || id, d = Number.isInteger(entry && entry.bks) ? 0 : 2;
    if (citeJson === null) { try { citeJson = await fetch('data/cite.json').then(r => r.json()); } catch (e) { citeJson = {}; } }
    const build = await pageBuild(), sd = [...new Set(R.map(r => r.seed))].sort((a, b) => a - b);
    const opt = id => { const o = $(id).selectedOptions && $(id).selectedOptions[0]; return o ? o.textContent : ''; };
    const effort = c.effort === 'custom' ? 'custom: ' + fmt(best ? best.iters : +$('iters').value, 0) + ' iterations per run' : (c.secs ? c.secs + ' s per run (iterations sized on this device)' : opt('effort'));
    const meta = [['Instance', I.name], ['Problem', I.t === 1 ? 'CVRP, one depot' : 'MDVRP, ' + I.t + ' depots'], ['Customers', String(I.n)], ['Vehicle capacity', Array.isArray(I.Q) ? (I.Q.every(q => q === I.Q[0]) ? String(I.Q[0]) : I.Q.join(' / ')) : String(I.Q)],
      ['Reference value', entry && entry.bks != null ? fmt(entry.bks, d) + (entry.bksStatus === 'verified' ? '' : ' (' + entry.bksStatus + (entry.bksStatus === 'secondary' ? ' source' : '') + ')') : 'none given'],
      [ids.length > 1 ? 'Methods' : 'Method', ids.length > 1 ? ids.length + ' compared (see below)' : mlabel(ids[0])], ['Starting solution', ({ savings: 'Clarke & Wright savings', sweep: 'Sweep (12 rotations)', nn: 'Nearest neighbour' })[c.construct] || c.construct || '–'],
      ['Time per run', effort], ['Seeds', sd.length > 1 ? sd[0] + '–' + sd[sd.length - 1] + ' (' + sd.length + ' per method)' : String(sd[0])], ['App version', (VRP.VERSION || '–') + (build ? ' · page build ' + build : '')]];
    let summary = 'No run finished.';
    if (best) { const cs = F.filter(r => r.method === best.method).map(r => r.cost), m = cs.reduce((a, b) => a + b, 0) / cs.length, s2 = cs.length > 1 ? Math.sqrt(cs.reduce((a, b) => a + (b - m) * (b - m), 0) / (cs.length - 1)) : 0;
      summary = 'Best ' + fmt(best.cost, 2) + (bks != null ? ' (gap ' + gap(best.cost) + ')' : '') + (ids.length > 1 ? ' by ' + best.method + ' (seed ' + best.seed + ')' : ' · mean ' + fmt(m, 2) + ' ± ' + fmt(s2, 2) + ' (sd) over ' + cs.length + ' runs') + (isFeasible(best) ? '' : ' · NOT feasible'); }
    const rep = { title: 'VRP Solver – run report', subtitle: 'Made on ' + P.stamp() + ' · ' + (citeJson.url || location.href.split(/[?#]/)[0]).replace(/^https?:\/\//, ''), meta, summary,
      author: 'Michele Cedolin', creator: 'VRP Solver', cite: P.citeFrom(citeJson.show ? citeJson : null),
      footer: 'Made in your browser by VRP Solver; the instance and the settings did not leave this device.' };
    if (best) {
      const live = best.sol.routes.filter(q => q.nodes.length), dcol = k => P.PALETTE[k % P.PALETTE.length];
      rep.map = { title: 'Routes of the best run (' + (ids.length > 1 ? best.method + ', ' : '') + 'seed ' + best.seed + ')', caption: live.length + ' route(s), ' + (I.t === 1 ? 'one colour each.' : 'one colour per depot (squares).'),
        customers: Array.from({ length: I.n }, (_, i) => [I.x[i], I.y[i]]), depots: Array.from({ length: I.t }, (_, k) => ({ x: I.x[I.n + k], y: I.y[I.n + k], open: true, color: I.t > 1 ? dcol(k) : undefined })),
        routes: live.map((q, k) => ({ pts: [I.n + q.d].concat(q.nodes, [I.n + q.d]).map(v => [I.x[v], I.y[v]]), color: I.t === 1 ? dcol(k) : dcol(q.d) })) };
    }
    const tr = R.filter(r => r.hist.length);
    if (tr.length) {
      const T = Math.max(...tr.map(r => r.seconds || r.hist[r.hist.length - 1][2] / 1000)), mc = id => P.PALETTE[ids.indexOf(id) % P.PALETTE.length];
      const ser = (r, color, width) => { let m = Infinity; return { pts: r.hist.map(p => [p[2] / 1000, (m = Math.min(m, p[1]))]), color, width, extendTo: r.seconds || undefined }; };
      rep.chart = { title: 'Convergence', xLabel: 'time (s)', yLabel: 'best cost so far', hline: bks != null ? { y: bks, label: 'reference' } : null, xmax: T,
        caption: (ids.length > 1 ? 'Best cost so far in each run, one colour per method.' : tr.length > 1 ? 'Best cost so far in each run; seed ' + best.seed + ' in colour.' : 'Best cost so far.') + (bks != null ? ' Dashed: reference value.' : ''),
        series: ids.length > 1 ? tr.map(r => ser(r, mc(r.method), r === best ? 1.3 : 0.6)) : tr.filter(r => r !== best).map(r => ser(r, '#A9A9A9', 0.6)).concat(tr.includes(best) ? [ser(best, '#8A1C2B', 1.4)] : []),
        legend: ids.length > 1 ? ids.map(id => ({ label: id, color: mc(id) })) : null };
    }
    const cmp = ids.length > 1, rows = R.slice().sort((a, b) => a.k - b.k || ids.indexOf(a.method) - ids.indexOf(b.method));
    rep.table = { title: 'Runs', head: (cmp ? ['Method'] : []).concat(['Run', 'Seed', 'Cost', 'Gap', 'Routes', 'Time', 'Found at', 'Iterations', 'Feasible']),
      align: (cmp ? ['l'] : []).concat(['r', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'l']), widths: (cmp ? [1.4] : []).concat([0.6, 0.7, 1.4, 1, 0.8, 0.9, 1, 1.3, 1]), best: rows.indexOf(best),
      rows: rows.map(r => (cmp ? [r.method] : []).concat([r.k, r.seed, fmt(r.cost, 2), gap(r.cost), nRoutes(r), fmt(r.seconds, 2) + ' s', fmt(r.toBest || 0, 2) + ' s', fmt(r.iter, 0), isFeasible(r) ? 'yes' : 'no'])) };
    rep.blocks = [];
    if (cmp) { const L = ids.map(id => { const cs = F.filter(r => r.method === id).map(r => r.cost); if (!cs.length) return id + ' (' + mlabel(id) + '): no finished run.';
      const m = cs.reduce((a, b) => a + b, 0) / cs.length, s2 = cs.length > 1 ? Math.sqrt(cs.reduce((a, b) => a + (b - m) * (b - m), 0) / (cs.length - 1)) : 0;
      return id + ' (' + mlabel(id) + '): best ' + fmt(Math.min(...cs), 2) + ', mean ' + fmt(m, 2) + ' ± ' + fmt(s2, 2) + ' (sd) over ' + cs.length + ' runs.'; });
      rep.blocks.push({ title: 'Methods compared', max: 9, lines: L.length > 9 ? L.slice(0, 8).concat([(L.length - 8) + ' more method(s) are in the CSV file.']) : L }); }
    const ex = window.VRPExactState ? window.VRPExactState() : null;
    if (ex && ex.instance === I.name && !ex.running) {
      const line = ex.kind === 'bound' ? 'Lower bound ' + fmt(ex.lb, 2) + ': every solution costs at least this much.'
        : ex.kind === 'mip' ? (ex.proven ? 'Optimal cost ' + fmt(ex.best, 2) + ', proven in ' + fmt(ex.seconds, 1) + ' s (' + ex.nodes + ' branch-and-bound nodes).' : ex.best !== null ? 'Best ' + fmt(ex.best, 2) + ', lower bound ' + (ex.lb !== null ? fmt(ex.lb, 2) : '–') + (ex.lb ? ', gap ' + fmt(100 * (ex.best - ex.lb) / ex.best, 2) + ' %' : '') + ' (stopped at the ' + ex.status + ', ' + fmt(ex.seconds, 1) + ' s).' : 'No solution found (' + ex.status + ').')
        : ex.best !== null ? 'Solution read from a file: cost ' + fmt(ex.best, 2) + '.' : '';
      if (line) rep.blocks.push({ title: 'Exact solution (HiGHS in the browser)', lines: [line + (ex.fleet ? ' Vehicles per depot: ' + ex.fleet + '.' : '')] });
    }
    rep.blocks.push({ title: 'Settings', lines: ['Operators: ' + ((c.ops || []).join(', ') || 'none') + '; neighbour list k = ' + (c.k || '–') + '.' + (ids.includes('custom') ? ' Custom is your own code; it is not stored in this report.' : '')] });
    rep.blocks.push({ title: 'Repeat this run', lines: [c.effort === 'custom' ? 'The same instance, method, starting solution, operators, k, iterations and seeds give the same costs again.'
      : 'The iterations of each run were sized on this device to the time per run (see the table). Choose Time per run: Custom with those iterations and the same method, starting solution, operators, k and seed to get the same cost on any device.'] });
    return rep;
  }
  $('dlPdf').addEventListener('click', async () => {
    if (!I || !runs.some(r => r.sol) || !window.ReportPDF) return;
    const rep = await buildReport(); download(baseName() + '.report.pdf', window.ReportPDF.build(rep), 'application/pdf');
  });

  /* PNG of a chart canvas on the page background (the canvases themselves are transparent) */
  function downloadPng(canvas, name) {
    track('download-vrp-png');
    const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height;
    const g = c.getContext('2d'); g.fillStyle = css('--panel') || '#ffffff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(canvas, 0, 0);
    c.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }, 'image/png');
  }
  const baseName = () => (I ? I.name.replace(/[^\w.-]+/g, '_') : 'vrp');
  $('dlMap').addEventListener('click', () => downloadPng($('map'), baseName() + '.routes.png'));
  $('dlConv').addEventListener('click', () => downloadPng($('conv'), baseName() + '.convergence.png'));
  $('dlTemplate').addEventListener('click', ev => {
    ev.preventDefault();
    download('vrp-template.csv', 'name,x,y,demand\nDepot,50,50,0\nCustomer 1,20,70,4\nCustomer 2,35,90,7\nCustomer 3,80,75,3\nCustomer 4,90,40,6\nCustomer 5,65,15,5\nCustomer 6,30,20,2\nCustomer 7,10,45,8\nCustomer 8,55,80,4\n', 'text/csv');
  });

  $('dlMatrix').addEventListener('click', ev => {                       // distances of the template table, same row order
    ev.preventDefault();
    const names = ['Depot'].concat(Array.from({ length: 8 }, (_, i) => 'Customer ' + (i + 1)));
    const p = [[50, 50], [20, 70], [35, 90], [80, 75], [90, 40], [65, 15], [30, 20], [10, 45], [55, 80]];
    download('vrp-matrix-template.csv', ',' + names.join(',') + '\n' + p.map((a, i) => names[i] + ',' + p.map(b => (Math.round(Math.hypot(a[0] - b[0], a[1] - b[1]) * 10) / 10)).join(',')).join('\n') + '\n', 'text/csv');
  });

  /* custom method box: example, file, and a reminder that the code runs locally */
  $('customExample').addEventListener('click', async () => {
    try { const r = await fetch('data/custom-method-template.js'); if (!r.ok) throw new Error('HTTP ' + r.status); $('customCode').value = await r.text(); status('Example loaded into “Your own method”. Choose “Custom (your code)” as the method and press Solve.'); }
    catch (e) { status('Could not load the example: ' + e.message); }
  });
  $('customFile').addEventListener('change', async () => {
    const f = $('customFile').files[0]; if (!f) return;
    if (f.size > 200000) { status('The file is larger than 200 KB; a custom method should be a short script.'); return; }
    $('customCode').value = await f.text(); status('Loaded ' + f.name + ' into “Your own method”.');
  });

  /* Simple / Expert: Simple hides the settings a first-time user does not need (class "adv"); the hidden controls keep their defaults. */
  function setUiMode(m) {
    document.body.classList.toggle('simple', m !== 'expert');
    if (methodsSimple !== (m !== 'expert')) { fillMethods(m !== 'expert'); describeMethod(); }
    document.querySelectorAll('#modeSeg [data-mode]').forEach(x => x.classList.toggle('on', x.dataset.mode === (m === 'expert' ? 'expert' : 'simple')));
    if (m !== 'expert' && !solving) {
      if ($('compare').checked) { $('compare').checked = false; setMode(); }
      if ($('effort').value === 'custom') { $('effort').value = 'standard'; updateEst(); }
    }
    try { localStorage.setItem('vrp-ui-mode', m); } catch (e) { /* private browsing */ }
  }
  document.querySelectorAll('#modeSeg [data-mode]').forEach(b => b.addEventListener('click', () => setUiMode(b.dataset.mode)));
  let guideSkip = false;                          // the toggle event of the page's own start-up choice is not a visitor's choice
  $('guide').addEventListener('toggle', () => { if (guideSkip) { guideSkip = false; return; } try { localStorage.setItem('vrp-guide', $('guide').open ? 'open' : 'closed'); } catch (e) { /* ignore */ } });

  window.addEventListener('resize', () => { schedule(); drawPreview(); });

  /* hooks for the exact-solution card (exact-ui.js): the loaded instance, the best feasible heuristic run, drawing and files */
  const App = window.VRPApp = {
    loaded: [], resized: [], redrawn: [],
    instance: () => I, entry: () => entry,
    bestHeuristic: () => { const r = solving ? null : bestRun(statRuns()); return r && isFeasible(r) ? { sol: r.sol, cost: r.cost, method: r.method } : null; },
    drawRoutes: (cv, sol, ratio) => { if (I) drawRoutes(cv, sol, ratio); },
    fit, css, fmt, download, downloadPng, baseName: () => baseName(), buildReport,
  };
  window.addEventListener('resize', () => App.resized.forEach(f => f()));

  /* ------------------------------------------------------------------ the address bar mirrors the settings, so a set-up can be shared or
   * bookmarked (read back by init below). Uploaded files and the code of a custom method are not part of the link. */
  let urlReady = false;
  function settingsQuery() {
    const q = new URLSearchParams(), expert = !document.body.classList.contains('simple');
    q.set('mode', expert ? 'expert' : 'simple');
    if (src === 'bench' && $('bench').value) q.set('inst', $('bench').value);
    else if (src === 'random') q.set('rnd', [$('n').value, $('t').value, $('gseed').value, $('rs').value, $('clustered').checked ? 1 : 0].join(','));
    if (expert && $('compare').checked) {
      const sel = cmpSelected().filter(id => id !== 'custom'), key = sel.slice().sort().join(',');
      const named = Object.keys(COMPARE_SETS).find(k => COMPARE_SETS[k]().slice().sort().join(',') === key);
      if (sel.length) q.set('compare', named || sel.join(','));
    } else if ($('method').value !== 'custom' && $('method').value !== 'sisr') q.set('method', $('method').value);
    if ($('effort').value === 'custom') q.set('iters', $('iters').value); else if ($('effort').value !== 'standard') q.set('effort', $('effort').value);
    if ($('runs').value !== '5') q.set('runs', $('runs').value);
    if ($('construct').value !== 'savings') q.set('construct', $('construct').value);
    if (expert) {
      if ($('seed').value !== '1') q.set('seed', $('seed').value);
      if ($('preset').value === 'custom') q.set('ops', selectedOps().join(',')); else if ($('preset').value !== 'full') q.set('ops', $('preset').value);
      if ($('k').value !== '12') q.set('k', $('k').value);
    }
    return q;
  }
  function syncUrl() {
    if (!urlReady || !window.history || !history.replaceState) return;
    try { history.replaceState(null, '', location.pathname + '?' + settingsQuery().toString() + location.hash); } catch (e) { /* file:// pages */ }
  }
  ['change', 'input'].forEach(ev => document.querySelector('.controls').addEventListener(ev, () => setTimeout(syncUrl, 0)));
  document.querySelector('.controls').addEventListener('click', e => { if (e.target.closest('button')) setTimeout(syncUrl, 0); });
  document.querySelectorAll('#modeSeg [data-mode]').forEach(b => b.addEventListener('click', () => setTimeout(syncUrl, 0)));
  $('copyLink').addEventListener('click', async e => {
    e.preventDefault(); urlReady = true; syncUrl();
    const extra = src === 'file' ? ' Your file is not part of the link: whoever opens it chooses the same file again.' : '';
    try { await navigator.clipboard.writeText(location.href); $('copyNote').textContent = 'Copied.' + extra; }
    catch (err) { $('copyNote').textContent = 'Copy this address: ' + location.href + extra; }
    setTimeout(() => { $('copyNote').textContent = ''; }, 8000);
  });

  /* ------------------------------------------------------------------ start-up; optional URL parameters:
   * ?mode=simple|expert &inst=p01 (benchmark) | &rnd=n,depots,seed[,customers per route,clustered 0|1] &method=<id> &effort=quick|standard|long &iters=N (custom)
   * &compare=all|core|study|pairs|id,id,… &runs=N &seed=N &construct=savings|sweep|nn &ops=basic|standard|full|op,op,… &k=N &workers=N &solve=1
   * (all but workers and solve are also written back to the address bar by syncUrl) */
  (async function init() {
    const q = new URLSearchParams(location.search);
    const expertParams = ['iters', 'compare', 'seed', 'workers'].some(k => q.get(k)) || (q.get('method') && !CORE.includes(q.get('method')));
    let savedMode = null, savedGuide = null;
    try { savedMode = localStorage.getItem('vrp-ui-mode'); savedGuide = localStorage.getItem('vrp-guide'); } catch (e) { /* ignore */ }
    setUiMode(q.get('mode') === 'expert' || q.get('mode') === 'simple' ? q.get('mode') : expertParams ? 'expert' : savedMode || 'simple');
    let visited = null; try { visited = localStorage.getItem('vrp-visited'); localStorage.setItem('vrp-visited', '1'); } catch (e) { /* ignore */ }
    const gOpen = savedGuide ? savedGuide === 'open' : !visited; guideSkip = gOpen !== $('guide').open; $('guide').open = gOpen;          // open on the first visit, then as the visitor left it
    if (q.get('method') && VRP.METHODS[q.get('method')]) $('method').value = q.get('method');
    describeMethod();
    if (['quick', 'standard', 'long'].includes(q.get('effort'))) $('effort').value = q.get('effort');
    if (q.get('iters')) { $('iters').value = q.get('iters'); $('effort').value = 'custom'; }
    if (q.get('compare')) {
      const c = q.get('compare'); $('compare').checked = true; setMode();
      setCmp(COMPARE_SETS[c] ? COMPARE_SETS[c]() : c === '1' ? CORE : c.split(',').filter(x => VRP.METHODS[x]));
    }
    if (['savings', 'sweep', 'nn'].includes(q.get('construct'))) $('construct').value = q.get('construct');
    if (q.get('ops')) {
      const o = q.get('ops');
      if (VRP.PRESETS[o] && ['basic', 'standard', 'full'].includes(o)) { $('preset').value = o; applyPreset(); }
      else { const set = new Set(o.split(',')); $('preset').value = 'custom'; opChecks().forEach(c => { c.checked = set.has(c.dataset.op); }); }
    }
    if (q.get('k')) $('k').value = clamp(Math.round(+q.get('k')) || 12, 3, 40);
    if (q.get('runs')) $('runs').value = q.get('runs');
    if (q.get('seed')) $('seed').value = q.get('seed');
    if (q.get('workers')) $('workers').value = q.get('workers');
    updateEst();
    const want = q.get('inst') && catalogue.some(e => e.name === q.get('inst')) ? q.get('inst')
      : document.body.classList.contains('simple') ? EXAMPLE : 'X-n101-k25';   // Simple mode starts on a 31-customer instance
    if (catalogue.length) $('bench').value = want;
    if (catalogue.length) { const S0 = setOfName(want); if (S0) openSetTable(S0.id); }
    const rnd = (q.get('rnd') || '').split(',').map(Number);
    if (q.get('rnd') && rnd.length >= 3 && rnd.every(isFinite)) {
      selectSrc('random', false); $('n').value = rnd[0]; $('t').value = rnd[1]; $('gseed').value = rnd[2];
      if (rnd.length > 3) $('rs').value = rnd[3]; $('clustered').checked = rnd[4] === 1;
    }
    drawAll();
    await loadInstance();
    scrollToSelected();
    if (!I) {                                         // offline: fall back to a generated instance
      selectSrc('random', false); await loadInstance();
      status('Benchmark download failed; using a random instance instead. ' + $('status').textContent);
    }
    urlReady = true; syncUrl();
    if (q.get('solve') === '1' && I) solve();
  })();
})();
