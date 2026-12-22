// The front screen's logic (the markup is index.html, the look is shell.css). Plain page, no engine: it only sends you to solo/ or duel/.
// Contract with the markup: [data-go=solo|practise|friend|code], [data-look=low|mid|ultra], [data-snd], #run, #install.
// Also: registers the service worker (the page works with no internet and updates itself), and downloads one graphics set for offline play.
(() => {
  const $ = s => document.querySelector(s), all = s => [...document.querySelectorAll(s)];
  const get = k => { try { return localStorage.getItem(k) } catch (e) { return null } }, put = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v) } catch (e) { } };
  const LOOKS = ['low', 'mid', 'ultra'];
  // the same guess as src/looks/loader.js (keep the two in step): which look a phone starts in until the player chooses one
  const guess = () => {
    try {
      const gl = document.createElement('canvas').getContext('webgl2'), mem = navigator.deviceMemory, cores = navigator.hardwareConcurrency || 4;
      if (!gl) return 'low'; const big = gl.getParameter(gl.MAX_TEXTURE_SIZE); const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext();
      if (big < 4096 || mem <= 2) return 'low';
      return mem < 4 || (mem && cores < 6) ? 'mid' : 'ultra';
    } catch (e) { return 'low' }
  };
  const look = () => LOOKS.includes(get('sc_look')) ? get('sc_look') : (LOOKS.includes(get('sc_look_auto')) ? get('sc_look_auto') : guess());

  // ---- buttons ----
  const GO = { solo: 'solo/', practise: 'duel/#practise', friend: 'duel/#friend', code: 'solo/#code' };
  all('[data-go]').forEach(b => b.addEventListener('click', () => { const u = GO[b.dataset.go]; if (u) location.href = u }));
  const paintLooks = () => { const c = look(); all('[data-look]').forEach(b => b.classList.toggle('on', b.dataset.look === c)) };
  all('[data-look]').forEach(b => b.addEventListener('click', () => { put('sc_look', b.dataset.look); put('sc_look_auto', null); paintLooks(); tellWorker({ type: 'look', look: b.dataset.look }); if (get('sc_off')) download() }));
  const paintSnd = () => all('[data-snd]').forEach(b => { b.textContent = get('sc_snd') === '0' ? 'SOUND: OFF' : 'SOUND: ON' });
  all('[data-snd]').forEach(b => b.addEventListener('click', () => { put('sc_snd', get('sc_snd') === '0' ? '1' : '0'); paintSnd() }));
  paintLooks(); paintSnd();
  // a run in progress
  try {
    const run = $('#run'), s = JSON.parse(get('sc_save') || 'null');
    if (run) run.innerHTML = s && s.v === 2 && !s.done ? 'Day ' + (s.day > 10 ? 'FINAL BOSS' : s.day + ' of 10') + '<br>Carry on' : 'New run';
  } catch (e) { }

  // ---- offline and updates ----
  const sw = navigator.serviceWorker;
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const slot = $('#install');
  let stat = null, btn = null, deferred = null;
  const ui = () => {
    if (!slot) return;
    if (!stat) { slot.innerHTML = '<div id="offStat"></div><button id="instBtn" style="display:none"></button>'; stat = slot.firstChild; btn = slot.lastChild; btn.addEventListener('click', onBtn) }
    slot.style.display = 'block';
  };
  const mb = n => (n / 1048576).toFixed(0);
  let size = 0, busy = false;
  const text = t => { ui(); stat.textContent = t };
  const state = () => {
    ui();
    const l = get('sc_off');
    if (busy) return;
    if (l === look()) { text('READY FOR PLAY WITH NO INTERNET'); btn.style.display = 'none'; return }
    if (!sw) { slot.style.display = 'none'; return }
    btn.style.display = ''; btn.dataset.m = 'dl'; btn.textContent = 'DOWNLOAD FOR PLAY WITH NO INTERNET' + (size ? ' (' + mb(size) + ' MB)' : '');
    text(l ? 'Your graphics setting changed, so the game needs its new pictures to play with no internet.' : 'Play anywhere, even with no internet.');
  };
  const installable = () => {
    if (standalone) return;
    ui();
    if (deferred) { const b = document.createElement('button'); b.textContent = 'ADD TO HOME SCREEN'; b.addEventListener('click', async () => { deferred.prompt(); await deferred.userChoice.catch(() => { }); deferred = null; b.remove() }); slot.append(b) }
    else if (/iphone|ipad|ipod/i.test(navigator.userAgent)) { const d = document.createElement('div'); d.textContent = 'To install: tap the Share button in Safari, then Add to Home Screen.'; slot.append(d) }
  };
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; installable() });
  const tellWorker = m => { const c = sw && (sw.controller || null); if (c) c.postMessage(m); else if (sw) sw.ready.then(r => r.active && r.active.postMessage(m)) };
  const download = () => { busy = true; text('Downloading… 0%'); if (btn) btn.style.display = 'none'; tellWorker({ type: 'offline', look: look() }) };
  const onBtn = () => { put('sc_off', ''); download() };
  if (sw) {
    sw.addEventListener('message', e => {
      const m = e.data || {};
      if (m.type === 'progress') { busy = true; text('Downloading… ' + Math.round(100 * m.done / m.total) + '%  (' + mb(m.bytes) + ' MB)') }
      if (m.type === 'ready') { busy = false; put('sc_off', m.look); state() }
      if (m.type === 'failed') { busy = false; text('The download stopped. Check your connection and try again.'); state() }
      if (m.type === 'size') { size = m.bytes; if (!busy) state() }
    });
    // when a new version of the game has been fetched, switch to it now: this screen holds nothing that would be lost
    let reloading = false;
    sw.addEventListener('controllerchange', () => { if (reloading || !hadController) return; reloading = true; location.reload() });
    const hadController = !!sw.controller;
    sw.register('sw.js').then(reg => {
      const waiting = w => { if (w && sw.controller) w.postMessage({ type: 'skip' }) };
      waiting(reg.waiting);
      reg.addEventListener('updatefound', () => { const n = reg.installing; if (n) n.addEventListener('statechange', () => { if (n.state === 'installed') waiting(reg.waiting || n) }) });
      reg.update().catch(() => { });
      sw.ready.then(() => { tellWorker({ type: 'look', look: look() }); tellWorker({ type: 'size', look: look() }); if (standalone && !get('sc_off') && get('sc_off_asked') !== '1') { put('sc_off_asked', '1'); download() } });
    }).catch(() => { });
  }
  state(); installable();
  // fixed first-time hint for a phone that cannot run the installed app
  if (!sw) text('');
})();
