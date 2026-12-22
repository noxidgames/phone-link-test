// A small HOME chip for the solo and duel pages, shown only while no HOME button of the page's own screens is on view (and never in a fight).
(() => {
  const chip = document.createElement('button');
  chip.textContent = 'HOME'; chip.style.cssText = 'position:fixed;left:8px;top:calc(max(8px,env(safe-area-inset-top)) + 2px);z-index:40;display:none;font:700 9px Orbitron,system-ui;color:#fff;background:rgba(20,14,10,.8);border:2px solid #000;padding:6px 8px;min-height:0';
  chip.addEventListener('click', () => { const s = window.__sc; if (s && s.A && s.A.home) s.A.home(); else location.href = '../' });
  document.body.append(chip);
  const on = id => { const e = document.getElementById(id); return e && (e.classList.contains('on') || getComputedStyle(e).display === 'block') };
  setInterval(() => {
    const s = window.__sc; let show = !!s;
    if (show && (on('s-hud') || on('s-dhud') || on('modal') || on('how') || document.getElementById('intro').style.display === 'block')) show = false;
    if (show && [...document.querySelectorAll('[data-act=home]')].some(b => b.offsetParent)) show = false;
    chip.style.display = show ? 'block' : 'none';
  }, 400);
})();
