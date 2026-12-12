/* VRP-Learn as an installable, offline web app (PWA): registers the service worker (../sw.js), shows an
 * "Install app" button where the browser supports installation, a one-time "ready offline" note, and an update
 * notice when a new release has been downloaded in the background. Does not touch the solver. */
(function () {
  'use strict';
  const ZIP = 'https://github.com/MicheleCedolin/VRP-Learn/releases/latest/download/VRP-Learn-offline.zip';
  const nav = document.querySelector('nav');
  const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  /* ---- notice (bottom of the page, one at a time) */
  let box = null;
  function notice(html, actions, sticky) {
    if (box) box.remove();
    box = document.createElement('div'); box.className = 'pwanote'; box.setAttribute('role', 'status');
    const p = document.createElement('span'); p.innerHTML = html; box.appendChild(p);
    (actions || []).forEach(a => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = a.label;
      if (a.secondary) b.className = 'secondary';
      b.addEventListener('click', () => { if (a.run) a.run(); if (!a.keep) close(); }); box.appendChild(b);
    });
    const x = document.createElement('button'); x.type = 'button'; x.className = 'secondary'; x.textContent = '×';
    x.title = 'Close'; x.setAttribute('aria-label', 'Close'); x.addEventListener('click', close); box.appendChild(x);
    document.body.appendChild(box);
    if (!sticky) { const me = box; setTimeout(() => { if (box === me) close(); }, 12000); }
  }
  function close() { if (box) { box.remove(); box = null; } }

  /* ---- nav: Install app + offline download */
  let deferred = null;
  const inst = document.createElement('button');
  inst.type = 'button'; inst.className = 'navbtn'; inst.id = 'installApp'; inst.hidden = true;
  inst.textContent = 'Install app';
  inst.title = 'Install VRP Solver as an app on this device; it then opens in its own window and works without internet';
  const dl = document.createElement('a');
  dl.href = ZIP; dl.className = 'navdl'; dl.textContent = 'Download offline';
  dl.title = 'Zip of the whole site for computers where apps cannot be installed; unzip and double-click the start file (see the README inside)';
  if (nav) { nav.appendChild(inst); nav.appendChild(dl); }

  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; inst.hidden = standalone(); });
  window.addEventListener('appinstalled', () => { deferred = null; inst.hidden = true; notice('VRP Solver is installed. Open it from your apps; it also works offline.'); });
  if (ios && !standalone()) inst.hidden = false;      // Safari on iPhone/iPad: no prompt API, show how to do it
  inst.addEventListener('click', async () => {
    if (deferred) {
      deferred.prompt();
      const r = await deferred.userChoice.catch(() => null);
      deferred = null; if (r && r.outcome === 'accepted') inst.hidden = true;
    } else if (ios) {
      notice('To install on iPhone or iPad: tap <b>Share</b> <span aria-hidden="true">⬆︎</span>, then <b>Add to Home Screen</b>.', [], true);
    }
  });

  /* ---- service worker */
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloading) location.reload(); });

  function offerUpdate(w) {
    notice('A new version of VRP Solver is ready.', [
      { label: 'Reload', run: () => { reloading = true; w.postMessage({ type: 'skip-waiting' }); } },
      { label: 'Later', secondary: true }], true);
  }
  function firstTime() {                                                // the "works offline" note is shown once per device
    try { if (localStorage.getItem('vrpl-offline-ready')) return false; localStorage.setItem('vrpl-offline-ready', '1'); } catch (e) { /* storage blocked */ }
    return true;
  }
  function watch(w) {
    w.addEventListener('statechange', () => {
      if (w.state !== 'installed') return;
      if (navigator.serviceWorker.controller) offerUpdate(w);           // an older build controls this page
      else if (firstTime()) {
        notice('VRP Solver is now saved on this device and works offline' + (deferred || (ios && !standalone()) ? '; you can also install it as an app.' : '.'));
      }
    });
  }
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
      if (reg.waiting && navigator.serviceWorker.controller) offerUpdate(reg.waiting);
      if (reg.installing) watch(reg.installing);
      reg.addEventListener('updatefound', () => watch(reg.installing));
      // long-lived windows (installed app): look for a new release every hour
      setInterval(() => reg.update().catch(() => {}), 3600e3);
    }).catch(() => {});
  });
})();
