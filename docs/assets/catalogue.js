/* catalogue.js - renders the table of the search methods of the Solver (compact methods and the upgraded -f variants of the study) on the Learn page.
 * Source of truth: VRP.METHODS / VRP.METHOD_GROUPS / VRP.REF_SHORT (methods.js), so the Learn page and the
 * Solver can never disagree.  Reference links point to the entries with id="ref-<key>" in learn.html. */
(function () {
  'use strict';
  const V = window.VRP, host = document.getElementById('method-catalogue');
  if (!host || !V || !V.METHODS) return;
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const REF = V.REF_SHORT || {};
  const groups = Object.keys(V.METHOD_GROUPS);
  const twin = id => (/-f$/.test(id) ? (V.METHODS[id.slice(0, -2)] ? id.slice(0, -2) : null) : V.METHODS[id + '-f'] ? id + '-f' : null);
  const pair = id => (/-f$/.test(id) ? twin(id) + ',' + id : id + ',' + twin(id));
  let html = '';
  groups.forEach((g, gi) => {
    const rows = Object.values(V.METHODS).filter(m => m.group === g);
    if (!rows.length) return;
    html += '<h4>E.' + (gi + 1) + ' ' + esc(V.METHOD_GROUPS[g]) + '</h4>';
    html += '<table class="mtable"><thead><tr><th>Method</th><th>One step</th><th>How it works here</th><th>Parameters</th><th>Literature</th></tr></thead><tbody>';
    rows.forEach(m => {
      const refs = m.refs.length
        ? m.refs.map(k => '<a href="#ref-' + esc(k) + '">' + esc(REF[k] || k) + '</a>').join('; ')
        : '<span class="small">none: control baseline</span>';
      const tw = twin(m.id), study = (V.STUDY_METHODS || []).includes(m.id);
      const tries = '<a href="index.html?method=' + esc(m.id) + '">Run in the Solver</a>' +
        (tw ? ' · <a href="index.html?compare=' + esc(pair(m.id)) + '">compare with ' + esc(tw) + '</a>' : '');
      html += '<tr id="m-' + esc(m.id) + '"><td><b>' + esc(m.label) + '</b><span class="mid">' + esc(m.id) + '</span>' +
        (study ? '<span class="tag study" title="one of the 19 methods of the accompanying study">study</span>' : '') +
        '<span class="try">' + tries + '</span></td><td data-label="One step">' + esc(m.unit) + '</td><td data-label="How it works here">' + esc(m.desc) + '</td><td data-label="Parameters">' +
        esc(m.params) + '</td><td data-label="Literature">' + refs + '</td></tr>';
    });
    html += '</tbody></table>';
  });
  host.innerHTML = html;

  /* the 11 compact / upgraded pairs, side by side (section 4.E, "Compact and upgraded variants") */
  const pairsHost = document.getElementById('pairs-table');
  if (pairsHost) {
    const up = Object.keys(V.METHODS).filter(id => /-f$/.test(id) && twin(id));
    pairsHost.innerHTML = '<table class="mtable ptable"><thead><tr><th>Compact teaching variant</th><th>Upgraded variant (used in the study)</th><th>Try it</th></tr></thead><tbody>' +
      up.map(id => { const c = twin(id); return '<tr><td><a href="#m-' + esc(c) + '"><b>' + esc(c) + '</b></a> · ' + esc(V.METHODS[c].label) + '</td><td><a href="#m-' + esc(id) + '"><b>' + esc(id) + '</b></a> · ' +
        esc(V.METHODS[id].label.replace(/ \(upgraded\)$/, '')) + '</td><td><a href="index.html?compare=' + esc(c + ',' + id) + '">compare in the Solver</a></td></tr>'; }).join('') +
      '</tbody></table><p class="small"><a href="index.html?effort=quick&amp;compare=' + esc([].concat(...up.map(id => [twin(id), id])).join(',')) + '">Compare all ' + (2 * up.length) + ' in the Solver</a> (takes a few minutes at the quick setting).</p>';
  }
})();
