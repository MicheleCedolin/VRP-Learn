/* ui.js - small accessibility and navigation helpers shared by the Solver and the Learn page:
 *  - segmented buttons (.seg) are announced as toggle buttons: aria-pressed follows the "on" class;
 *  - table rows and legend entries that react to a click can be focused and activated with Enter or Space;
 *  - number fields that the page corrects to their allowed range say so (instead of changing silently);
 *  - a "back to top" button on long pages. */
(function () {
  'use strict';

  /* segmented buttons: role="group" on the container, aria-pressed on every button, kept in step with the "on" class */
  const syncSeg = b => b.setAttribute('aria-pressed', b.classList.contains('on') ? 'true' : 'false');
  function initSeg(root) {
    root.querySelectorAll('.seg').forEach(s => { if (!s.getAttribute('role')) s.setAttribute('role', 'group'); s.querySelectorAll('button').forEach(syncSeg); });
  }
  initSeg(document);
  new MutationObserver(list => list.forEach(m => {
    if (m.type === 'attributes' && m.target.tagName === 'BUTTON' && m.target.parentElement && m.target.parentElement.classList.contains('seg')) syncSeg(m.target);
    else if (m.type === 'childList') m.addedNodes.forEach(n => { if (n.nodeType === 1) { if (n.classList.contains('seg')) initSeg(n.parentElement || n); else initSeg(n); } });
  })).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'], childList: true });

  /* rows and legend entries with tabindex="0" behave like buttons for the keyboard */
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const t = e.target;
    if (!t || t.tagName === 'BUTTON' || t.tagName === 'A' || t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA') return;
    if (t.matches('tr[tabindex], [role="button"][tabindex], [role="option"][tabindex]')) { e.preventDefault(); t.click(); }
  });

  /* number fields: a value outside [min, max] is corrected, and a short note under the field says so */
  document.addEventListener('change', e => {
    const f = e.target;
    if (!f || f.tagName !== 'INPUT' || f.type !== 'number' || f.value === '') return;
    const v = +f.value, lo = f.min !== '' ? +f.min : -Infinity, hi = f.max !== '' ? +f.max : Infinity;
    const noteOf = () => (f.nextElementSibling && f.nextElementSibling.classList.contains('fieldnote') ? f.nextElementSibling : null);
    if (!isFinite(v) || (v >= lo && v <= hi)) { const old = noteOf(); if (old) old.remove(); return; }
    const c = Math.min(hi, Math.max(lo, v));
    f.value = c;
    let n = noteOf();
    if (!n) { n = document.createElement('span'); n.className = 'fieldnote'; n.setAttribute('role', 'status'); f.insertAdjacentElement('afterend', n); }
    n.textContent = v + ' is outside the allowed range ' + (isFinite(lo) ? lo : '') + '–' + (isFinite(hi) ? hi : '') + '; set to ' + c + '.';
    clearTimeout(n._t); n._t = setTimeout(() => n.remove(), 8000);
  }, true);                                         // capture: runs before the page's own handlers, which then see the corrected value

  /* back to top */
  const top = document.createElement('a');
  top.href = '#'; top.className = 'totop'; top.textContent = '↑ Top'; top.title = 'Back to the top of the page'; top.hidden = true;
  top.addEventListener('click', e => { e.preventDefault(); window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); const h = document.querySelector('h1'); if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); } });
  document.body.appendChild(top);
  let ticking = false;
  window.addEventListener('scroll', () => {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => { ticking = false; top.hidden = window.scrollY < 1.5 * window.innerHeight; });
  }, { passive: true });
})();
