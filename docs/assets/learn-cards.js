/* Topic cards of learn.html.  The page is written as eight plain <section class="topic"> blocks; this script turns them
 * into a card grid where one topic is open at a time, and turns the sub-sections (div.subtab) of the long topics into
 * tabs.  Without JavaScript, and when printing, every section is shown in full.
 * Links: any in-page link (#r6, #m-ils, #exact-model, learn.html#ref-x from the Solver) opens the topic and the tab that
 * contain its target, then scrolls to it.  "Open all topics" shows the whole page (for Ctrl+F). */
(function () {
  'use strict';
  const topics = [...document.querySelectorAll('section.topic')], cards = [...document.querySelectorAll('.tcard')];
  const allBtn = document.getElementById('topic-all');
  if (!topics.length || !cards.length) return;
  const body = document.body;
  body.classList.add('cards-on');
  const byName = n => topics.find(t => t.dataset.topic === n);

  /* tabs for the sub-sections */
  topics.forEach(t => {
    const subs = [...t.querySelectorAll(':scope > .subtab')];
    if (subs.length < 2) return;
    const bar = document.createElement('div');
    bar.className = 'subtabs'; bar.setAttribute('role', 'tablist');
    subs.forEach((s, i) => {
      const h = s.querySelector('h3'), b = document.createElement('button'), pid = (t.dataset.topic || 'topic') + '-part-' + (i + 1);
      b.type = 'button'; b.setAttribute('role', 'tab'); b.textContent = h ? h.textContent : 'Part ' + (i + 1);
      b.id = pid + '-tab'; if (!s.id) s.id = pid;
      b.setAttribute('aria-controls', s.id); s.setAttribute('role', 'tabpanel'); s.setAttribute('aria-labelledby', b.id);
      b.addEventListener('click', () => { showTab(t, i); (h || s).scrollIntoView({ block: 'start' }); });
      bar.appendChild(b);
    });
    /* keyboard pattern of the WAI-ARIA tabs: arrows move between the tabs (and show the part), Home / End jump to the ends */
    bar.addEventListener('keydown', e => {
      const btns = [...bar.children], i = btns.indexOf(document.activeElement);
      if (i < 0) return;
      const j = e.key === 'ArrowRight' ? (i + 1) % btns.length : e.key === 'ArrowLeft' ? (i - 1 + btns.length) % btns.length
        : e.key === 'Home' ? 0 : e.key === 'End' ? btns.length - 1 : -1;
      if (j < 0) return;
      e.preventDefault(); showTab(t, j); btns[j].focus();
    });
    subs[0].before(bar);
    showTab(t, 0);
  });
  function showTab(t, i) {
    const subs = [...t.querySelectorAll(':scope > .subtab')], btns = [...t.querySelectorAll('.subtabs > button')];
    subs.forEach((s, k) => s.classList.toggle('on', k === i));
    btns.forEach((b, k) => { b.setAttribute('aria-selected', k === i ? 'true' : 'false'); b.tabIndex = k === i ? 0 : -1; b.classList.toggle('on', k === i); });
  }

  function open(t) {
    body.classList.remove('all-open'); if (allBtn) allBtn.textContent = 'Open all topics';
    topics.forEach(x => x.classList.toggle('open', x === t));
    cards.forEach(c => { const on = !!t && c.dataset.topic === t.dataset.topic; c.classList.toggle('on', on); c.setAttribute('aria-expanded', on ? 'true' : 'false'); });
  }
  /* open whatever contains element id; returns the element to scroll to */
  function reveal(id) {
    const el = id && document.getElementById(id);
    if (!el) return null;
    const t = el.closest('section.topic');
    if (t && !body.classList.contains('all-open')) open(t);
    const s = el.closest('.subtab');
    if (s) { const t2 = s.parentElement, i = [...t2.querySelectorAll(':scope > .subtab')].indexOf(s); showTab(t2, i); }
    return el;
  }
  const go = (id, push) => {
    const el = reveal(id); if (!el) return false;
    if (push) history.pushState(null, '', '#' + id);
    requestAnimationFrame(() => el.scrollIntoView({ block: 'start' }));
    return true;
  };

  cards.forEach(c => c.addEventListener('click', e => {
    e.preventDefault();
    const t = byName(c.dataset.topic);
    if (t.classList.contains('open') && !body.classList.contains('all-open')) { open(null); history.pushState(null, '', location.pathname + location.search); return; }
    go(t.querySelector('h2').id, true);
  }));
  topics.forEach(t => t.querySelector('.topic-close').addEventListener('click', () => {
    open(null); history.pushState(null, '', location.pathname + location.search);
    document.querySelector('.topic-grid').scrollIntoView({ block: 'start' });
  }));
  if (allBtn) allBtn.addEventListener('click', () => {
    if (body.classList.contains('all-open')) { open(null); return; }
    open(null); body.classList.add('all-open'); allBtn.textContent = 'Back to cards';
  });
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || a.classList.contains('tcard')) return;
    const id = decodeURIComponent(a.getAttribute('href').slice(1));
    if (go(id, true)) e.preventDefault();
  });
  const fromHash = () => { const id = decodeURIComponent(location.hash.slice(1)); if (!id || !go(id, false)) open(null); };
  window.addEventListener('popstate', fromHash);
  window.addEventListener('beforeprint', () => body.classList.add('printing'));
  window.addEventListener('afterprint', () => body.classList.remove('printing'));
  fromHash();
})();
