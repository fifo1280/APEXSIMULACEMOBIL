// Stav simulace z hlavní stránky (BroadcastChannel + localStorage jako záloha). Audio hraje hlavní stránka.
(function () {
  var cur = null, ts = 0;
  function set(s) { if (s) { cur = s; ts = Date.now(); } }
  try { var bc = new BroadcastChannel('apex_state'); bc.onmessage = function (e) { set(e.data); }; } catch (e) {}
  window.addEventListener('storage', function (e) { if (e.key === 'apex_state' && e.newValue) { try { set(JSON.parse(e.newValue)); } catch (x) {} } });
  try { var v = localStorage.getItem('apex_state'); if (v) set(JSON.parse(v)); } catch (e) {}
  if (window.parent !== window) { try { set(window.parent.APEX_PANEL_STATE && window.parent.APEX_PANEL_STATE()); } catch (e) {} }
  window.getState = function () {
    if (window.parent !== window) { try { var p = window.parent.APEX_PANEL_STATE && window.parent.APEX_PANEL_STATE(); if (p) return Promise.resolve(p); } catch (e) {} }
    if (cur && Date.now() - ts < 4000) return Promise.resolve(cur);
    return Promise.reject(new Error('no state'));
  };
})();
