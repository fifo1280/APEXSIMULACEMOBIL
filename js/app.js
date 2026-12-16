'use strict';
(async function () {
  const $ = id => document.getElementById(id), cv = $('cv');
  const audio = new ApexAudio();
  let D, AM;
  try {
    [D, AM] = await Promise.all([fetch('data/data.json').then(r => r.json()), fetch('data/audio.json').then(r => r.json())]);
  } catch (e) { $('loading').textContent = 'Nepodařilo se načíst data. Otevřete stránku přes web (GitHub Pages), ne jako soubor.'; return; }
  try { await Promise.all(['400 20px DVSans', '700 20px DVSans', '400 20px LibSerif'].map(f => document.fonts.load(f))); } catch (e) {}
  const eng = new ApexEngine.Engine(D, AM, (file) => audio.play(file));
  audio.echo = eng.echo;
  const disp = new ApexDisplay(cv, eng, audio);
  window.APEX_ENGINE = eng; window.APEX_DISPLAY = disp;
  $('loading').remove();
  if (eng.autoLogin && disp.lastDrv()) { disp.login(eng.evc, disp.lastDrv(), true); disp.flash('Automaticky přihlášen: ' + disp.lastDrv().jmeno, 3); }
  // ---------- velikost plátna
  function fit() {
    const wrap = $('stage'), bw = wrap.clientWidth, bh = wrap.clientHeight;
    const s = Math.min(bw / 800, bh / 450), cw = Math.floor(800 * s), ch = Math.floor(450 * s), dpr = Math.min(window.devicePixelRatio || 1, 3);
    cv.style.width = cw + 'px'; cv.style.height = ch + 'px';
    cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr);
    disp.ctx.setTransform(cv.width / 800, 0, 0, cv.height / 450, 0, 0); disp.dirty = true;
  }
  new ResizeObserver(fit).observe($('stage')); fit();
  // ---------- vstup
  function pos(ev) {
    const r = cv.getBoundingClientRect(), cw = cv.offsetWidth, ch = cv.offsetHeight;
    if (!window.APEX_ROT) return [(ev.clientX - r.left) * 800 / r.width, (ev.clientY - r.top) * 450 / r.height];
    const dx = ev.clientX - (r.left + r.width / 2), dy = ev.clientY - (r.top + r.height / 2);
    return [(dy + cw / 2) * 800 / cw, (-dx + ch / 2) * 450 / ch];
  }
  cv.addEventListener('pointerdown', ev => { ev.preventDefault(); audio.unlock(); const [x, y] = pos(ev); disp.click(x, y); });
  window.addEventListener('keydown', ev => { if (!document.getElementById('panelLayer').hidden) { if (ev.key === 'Escape') closePanel(); return; } disp.key(ev); });
  // ---------- panely
  const layer = $('panelLayer'), fr = $('panelFrame');
  window.APEX_PANEL_STATE = () => eng.panelState();
  function openUrl(u) { fr.src = u; layer.hidden = false; $('bAnn').hidden = !/^panel\//.test(u); $('bClose').hidden = false; audio.unlock(); }
  window.APEX_OPEN = openUrl; window.APEX_CLOSE = () => closePanel(); window.APEX_AUDIO = audio;
  function openPanel(n) { openUrl('panel/' + (n === 2 ? 'panel2' : 'panel') + '.html'); }
  function closePanel() { layer.hidden = true; $('bAnn').hidden = true; $('bClose').hidden = true; fr.src = 'about:blank'; }
  $('bClose').onclick = closePanel; $('bMenu').onclick = () => openUrl('web/menu.html');
  // plovoucí tlačítko Vyhlásit: jde přetáhnout, poloha se pamatuje
  (function () {
    const b = $('bAnn'); let pos0 = null; try { pos0 = JSON.parse(localStorage.getItem('apex_annpos')); } catch (e) {}
    const root = $('root');
    const toRoot = ev => window.APEX_ROT ? [ev.clientY, window.innerWidth - ev.clientX] : [ev.clientX, ev.clientY];
    function place(x, y) {
      const W = root.clientWidth, H = root.clientHeight, w = b.offsetWidth || 130, h = b.offsetHeight || 46;
      x = Math.max(6, Math.min(W - w - 6, x)); y = Math.max(6, Math.min(H - h - 6, y));
      b.style.left = x + 'px'; b.style.top = y + 'px'; return [x, y];
    }
    function home() { const W = root.clientWidth, H = root.clientHeight, w = b.offsetWidth || 130, h = b.offsetHeight || 46; if (pos0 && pos0.fx != null) place(pos0.fx * W - w / 2, pos0.fy * H - h / 2); else place(W - w - 14, H - h - 14); }
    let drag = null;
    b.addEventListener('pointerdown', ev => { const [x, y] = toRoot(ev); drag = { x, y, l: b.offsetLeft, t: b.offsetTop, moved: false }; b.setPointerCapture(ev.pointerId); });
    b.addEventListener('pointermove', ev => { if (!drag) return; const [x, y] = toRoot(ev); if (Math.abs(x - drag.x) + Math.abs(y - drag.y) > 8) { drag.moved = true; b.classList.add('drag'); } if (drag.moved) place(drag.l + x - drag.x, drag.t + y - drag.y); });
    const end = ev => { if (!drag) return; const d = drag; drag = null; b.classList.remove('drag');
      if (d.moved) { const W = root.clientWidth, H = root.clientHeight; pos0 = { fx: (b.offsetLeft + b.offsetWidth / 2) / W, fy: (b.offsetTop + b.offsetHeight / 2) / H }; try { localStorage.setItem('apex_annpos', JSON.stringify(pos0)); } catch (e) {} }
      else if (ev.type === 'pointerup') { audio.unlock(); disp.act(['announce']); } };
    b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end);
    window.addEventListener('apexlay', home); window.addEventListener('resize', home); b.addEventListener('transitionend', home);
    new MutationObserver(home).observe(b, { attributes: true, attributeFilter: ['hidden'] }); home();
  })();
  window.APEX_PDF = () => openUrl('web/menu.html');
  $('bFs').onclick = () => { const el = document.documentElement; (document.fullscreenElement ? document.exitFullscreen() : (el.requestFullscreen || el.webkitRequestFullscreen).call(el)).catch(() => {}); };
  let bc = null; try { bc = new BroadcastChannel('apex_state'); } catch (e) {}
  // ---------- wake lock
  let wl = null; async function lock() { try { if ('wakeLock' in navigator) wl = await navigator.wakeLock.request('screen'); } catch (e) {} }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') lock(); }); lock();
  // ---------- smyčka
  let last = performance.now(), lastDraw = 0, ringOn = false, lastPub = 0;
  function loop(ts) {
    const dt = Math.min(1, (ts - last) / 1000); last = ts;
    eng.tick(dt);
    if (eng.ring && !ringOn) { ringOn = true; if (!layer.hidden) closePanel(); audio.startRing(); } else if (!eng.ring && ringOn) { ringOn = false; audio.stopRing(); }
    if (ts - lastDraw > 90) { lastDraw = ts; disp.render(); }
    if (ts - lastPub > 200) {
      lastPub = ts; const st = eng.panelState();
      try { if (bc) bc.postMessage(st); localStorage.setItem('apex_state', JSON.stringify(st)); } catch (e) {}
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
