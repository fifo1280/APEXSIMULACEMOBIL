'use strict';
(function (G) {
  const ITER = 200000, KEY = 'apex_drivers';
  const hex = b => Array.from(new Uint8Array(b)).map(x => x.toString(16).padStart(2, '0')).join('');
  const unhex = h => new Uint8Array(h.match(/../g).map(x => parseInt(x, 16)));
  async function hash(pw, saltHex) {
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
    return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unhex(saltHex), iterations: ITER }, k, 256));
  }
  let drivers = [], ok = false;
  try { drivers = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) {}
  async function refresh() {
    const url = (G.APEX_CFG || {}).remote; if (!url) return false;
    try {
      const r = await fetch(url, { cache: 'no-store' }), d = JSON.parse(await r.text());
      drivers = (d.drivers || []).map(x => ({ kod: String(x.kod), jmeno: String(x.jmeno || ''), salt: String(x.salt), hash: String(x.hash) }));
      ok = true; try { localStorage.setItem(KEY, JSON.stringify(drivers)); } catch (e) {}
      return true;
    } catch (e) { ok = false; return false; }
  }
  async function auth(kod, heslo) {
    const find = () => drivers.find(d => d.kod === kod);
    let d = find();
    if (d && await hash(heslo, d.salt) === d.hash) return { kod: d.kod, jmeno: d.jmeno };
    if (await refresh()) { d = find(); if (d && await hash(heslo, d.salt) === d.hash) return { kod: d.kod, jmeno: d.jmeno }; }
    return null;
  }
  G.ApexUsers = { auth, refresh, count: () => drivers.length, online: () => ok };
  refresh();
})(window);
