/* APEX mobil – vykreslení displeje (Canvas 2D, logických 800×450) a ovládání dotykem. */
'use strict';
(function (G) {
  const W = 800, H = 450;
  const GREY_BG = [140, 142, 140], LIGHT = [200, 200, 198], WHITE = [246, 246, 244], FIELD = [240, 240, 238];
  const RED = [232, 40, 32], ORANGE = [246, 150, 30], GREEN = [30, 220, 40], YELLOW = [236, 226, 0], DARK = [30, 30, 34], BTN = [226, 226, 224];
  const PHONES = ['POLICIE CR            - 158', 'ZACHRANNA SLUZBA - 155', 'HASICI                    - 150', 'MESTSKA POLICIE   - 156',
    'DISPECINK TRAM     - 485 344 192', 'DISPECINK BUS       - 485 344 193', 'INFOCENTRUM         - 485 344 183'];
  // noční zobrazení jako na skutečném APEXu: černé pozadí, jantarové písmo a ikony
  const N_BG = [6, 6, 6], N_FIELD = [22, 20, 18], N_AMB = [255, 168, 66], N_LINE = [120, 72, 24];
  const SANS = '"DVSans","DejaVu Sans",Verdana,sans-serif', SERIF = '"LibSerif","Liberation Serif","Times New Roman",serif';

  class Display {
    constructor(canvas, eng, audio) {
      this.cv = canvas; this.ctx = canvas.getContext('2d'); this.e = eng; this.audio = audio;
      this.screen = 'main'; this.night = false; this.brightness = 1; this.buttons = []; this.cx = null;
      this.msg = null; this.msgUntil = 0; this.dirty = true; this.scroll = { phone: 0, skip: 0 };
      this.lf = { evc: eng.evc, heslo: '', kod: '' }; this.loginSel = 1;
      this.fields = { sluzba: '', typ: '1' }; this.fieldSel = 0; this.cursor = 0;
      this.tbuf = ['', '', '']; this.tsel = 0; this.abuf = ['', '']; this.asel = 0; this.evcbuf = ''; this.evcFresh = false;
      this.sf = { linka: '', kod: '' }; this.sSel = 0; this.annMode = 'den';
      try { this.night = localStorage.getItem('apex_night') === '1'; } catch (e) {}
    }
    flash(t, s) { this.msg = t; this.msgUntil = Date.now() + (s || 2) * 1000; }
    // ---------------------------------------------------------------- primitiva
    col(c, text, line) {
      if (c == null) return null;
      if (typeof c === 'string') return c;
      let [r, g, b] = c;
      if (this.night && this.cx !== 'raw') {
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b), L = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        if (this.cx === 'dim' || (mx && (mx - mn) / mx > 0.30)) [r, g, b] = [r * .8, g * .8, b * .8];
        else if (this.cx === 'amber') [r, g, b] = L < .5 ? N_AMB : N_BG;
        else if (text) [r, g, b] = N_AMB;
        else if (line && L >= .32) [r, g, b] = N_LINE;
        else if (L >= .85) [r, g, b] = N_FIELD;
        else if (L >= .32) [r, g, b] = N_BG;
      }
      return `rgb(${r | 0},${g | 0},${b | 0})`;
    }
    noLine(fill, outline) { return this.night && outline && fill && typeof fill !== 'string' && this.cx !== 'raw' && this.col(fill) === 'rgb(22,20,18)'; }
    rect(x0, y0, x1, y1, fill, outline, lw) {
      const c = this.ctx;
      if (this.noLine(fill, outline)) outline = null;
      if (fill) { c.fillStyle = this.col(fill); c.fillRect(x0, y0, x1 - x0, y1 - y0); }
      if (outline) { lw = lw || 1; c.strokeStyle = this.col(outline, false, true); c.lineWidth = lw; c.strokeRect(x0 + lw / 2, y0 + lw / 2, x1 - x0 - lw, y1 - y0 - lw); }
    }
    rrect(x0, y0, x1, y1, r, fill, outline, lw) {
      const c = this.ctx; if (this.noLine(fill, outline)) outline = null;
      c.beginPath(); c.roundRect(x0, y0, x1 - x0, y1 - y0, r);
      if (fill) { c.fillStyle = this.col(fill); c.fill(); }
      if (outline) { c.strokeStyle = this.col(outline, false, true); c.lineWidth = lw || 1; c.stroke(); }
    }
    ellipse(x0, y0, x1, y1, fill, outline, lw) {
      const c = this.ctx; c.beginPath(); c.ellipse((x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2, 0, 0, 7);
      if (fill) { c.fillStyle = this.col(fill); c.fill(); }
      if (outline) { c.strokeStyle = this.col(outline, false, true); c.lineWidth = lw || 1; c.stroke(); }
    }
    line(x0, y0, x1, y1, color, w) {
      const c = this.ctx; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.strokeStyle = this.col(color, false, true); c.lineWidth = w || 1; c.lineCap = 'butt'; c.stroke();
    }
    poly(pts, fill) { const c = this.ctx; c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.closePath(); c.fillStyle = this.col(fill); c.fill(); }
    seg(pts, color, w) {
      const c = this.ctx; c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]));
      c.strokeStyle = this.col(color, false, true); c.lineWidth = w; c.lineJoin = 'round'; c.lineCap = 'round'; c.stroke(); c.lineCap = 'butt';
    }
    font(size, bold, serif) { return (bold ? 'bold ' : '') + size + 'px ' + (serif ? SERIF : SANS); }
    text(str, x, y, o) {
      o = o || {}; const c = this.ctx; c.font = this.font(o.size || 20, o.bold, o.serif);
      c.fillStyle = this.col(o.fill || DARK, true); c.textAlign = o.align || 'left'; c.textBaseline = o.base || 'middle';
      c.fillText(str, x, y);
    }
    tw(str, size, bold, serif) { this.ctx.font = this.font(size, bold, serif); return this.ctx.measureText(str).width; }
    bevel(x0, y0, x1, y1, fill, r) {
      const c = this.ctx, f = this.col(fill), w = x1 - x0, h = y1 - y0; r = r == null ? 4 : r;
      c.beginPath(); c.roundRect(x0, y0 + 2.2, w, h, r); c.fillStyle = this.night ? '#000' : 'rgb(105,107,105)'; c.fill();
      const g = c.createLinearGradient(0, y0, 0, y1), m = f.match(/\d+/g).map(Number);
      const mk = (k, a) => `rgb(${Math.min(255, m[0] * k + a) | 0},${Math.min(255, m[1] * k + a) | 0},${Math.min(255, m[2] * k + a) | 0})`;
      g.addColorStop(0, mk(1.04, 16)); g.addColorStop(1, mk(.89, -4));
      c.beginPath(); c.roundRect(x0, y0, w, h, r); c.fillStyle = g; c.fill();
      c.save(); c.beginPath(); c.roundRect(x0, y0, w, h, r); c.clip();
      c.strokeStyle = this.night ? mk(1.8, 40) : mk(.3, 255 * .7); c.lineWidth = 3.2; c.beginPath(); c.moveTo(x0, y1); c.lineTo(x0, y0); c.lineTo(x1, y0); c.stroke();
      c.strokeStyle = mk(.4, 0); c.beginPath(); c.moveTo(x1, y0); c.lineTo(x1, y1); c.lineTo(x0, y1); c.stroke();
      c.restore();
      c.beginPath(); c.roundRect(x0 + .5, y0 + .5, w - 1, h - 1, r); c.strokeStyle = (this.night && f === 'rgb(22,20,18)') ? `rgb(${N_LINE})` : mk(.4, 0); c.lineWidth = 1; c.stroke();
    }
    // ---------------------------------------------------------------- prvky
    btn(rect, label, o) {
      o = o || {}; const [x0, y0, x1, y1] = rect, fill = o.fill || BTN, fg = o.fg || DARK;
      const mx = Math.max(...fill), mn = Math.min(...fill);
      this.cx = (mx && (mx - mn) / mx > 0.30) ? 'dim' : null;
      if (o.flat) this.rect(x0, y0, x1, y1, fill, [110, 110, 110], 2); else this.bevel(x0, y0, x1, y1, fill, 4);
      const cy = (y0 + y1) / 2;
      if (o.icon === 'door') {
        const ih = Math.min(y1 - y0 - 18, 40), ix = x0 + 12;
        this.doorIcon(ix, cy - ih / 2, ih);
        if (label) this.text(label, ix + ih * .95 + 8, cy, { size: o.size || 20, fill: fg });
      } else if (label) this.text(label, (x0 + x1) / 2, cy, { size: o.size || 24, bold: o.bold, fill: fg, align: 'center' });
      this.cx = null;
      if (o.action) this.buttons.push([rect, o.action]);
    }
    doorIcon(x, y, h) {
      const fr = [150, 152, 154];
      this.rect(x, y, x + h * .42, y + h, [196, 198, 200], fr, 2);
      this.poly([[x + h * .06, y + h * .08], [x + h * .30, y + h * .16], [x + h * .30, y + h * .94], [x + h * .06, y + h * .92]], [104, 106, 108]);
      this.line(x - 1, y + h, x + h * .5, y + h, fr, 2);
      const cy = y + h * .5;
      this.line(x + h * .92, cy, x + h * .36, cy, RED, 3);
      this.poly([[x + h * .26, cy], [x + h * .46, cy - h * .15], [x + h * .46, cy + h * .15]], RED);
    }
    escBtn(rect) { this.btn(rect, 'esc', { fill: YELLOW, fg: [170, 80, 10], action: ['esc'], icon: 'door', size: 20 }); }
    tri(rect, dir, fg, onColor) {
      let [x0, y0, x1, y1] = rect; fg = fg || DARK;
      if (this.night && !onColor) { fg = N_AMB; this.cx = 'raw'; }
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, s = Math.min(x1 - x0, y1 - y0) * .28;
      const P = { l: [[cx + s, cy - s * 1.2], [cx + s, cy + s * 1.2], [cx - s, cy]], r: [[cx - s, cy - s * 1.2], [cx - s, cy + s * 1.2], [cx + s, cy]],
        u: [[cx - s * 1.2, cy + s], [cx + s * 1.2, cy + s], [cx, cy - s]], d: [[cx - s * 1.2, cy - s], [cx + s * 1.2, cy - s], [cx, cy + s]] };
      this.poly(P[dir], fg); if (this.cx === 'raw') this.cx = null;
    }
    chev(rect, dir) {
      const [x0, y0, x1, y1] = rect, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, w = 17, h = 8;
      const fg = this.night ? N_AMB : [30, 30, 34]; if (this.night) this.cx = 'raw';
      const p = dir === 'u' ? [[cx - w, cy + h / 2], [cx, cy - h / 2], [cx + w, cy + h / 2]] : [[cx - w, cy - h / 2], [cx, cy + h / 2], [cx + w, cy - h / 2]];
      this.seg(p, fg, 3); this.cx = null;
    }
    field(rect, text, size, o) {
      o = o || {}; const [x0, y0, x1, y1] = rect;
      this.rect(x0, y0, x1, y1, o.fill || FIELD, [120, 120, 120], 2);
      const maxw = (x1 - x0) - 20; text = String(text || '');
      if (o.clip) { while (text && this.tw(text, size) > maxw) text = text.slice(0, -1); }
      else while (size > 18 && this.tw(text, size) > maxw) size--;
      if (o.align === 'center') this.text(text, (x0 + x1) / 2, (y0 + y1) / 2, { size, fill: o.fg || DARK, align: 'center' });
      else this.text(text, x0 + 10, (y0 + y1) / 2, { size, fill: o.fg || DARK });
    }
    framed(rect, fill, action) {
      const [x0, y0, x1, y1] = rect;
      this.cx = 'raw'; if (this.night) this.rect(x0, y0, x1, y1, N_LINE, N_LINE, 1); else this.rect(x0, y0, x1, y1, [255, 255, 255], [235, 235, 235], 1);
      this.cx = 'dim'; this.rrect(x0 + 4, y0 + 4, x1 - 4, y1 - 4, 2, fill); this.cx = null;
      if (action) this.buttons.push([rect, action]);
    }
    menuIcon(ix, iy, fg) {
      this.cx = 'raw';
      this.rect(ix, iy + 2, ix + 38, iy + 32, [246, 248, 250], [176, 184, 196], 1.6);
      this.rect(ix + 1, iy + 3, ix + 37, iy + 9, [198, 208, 224]);
      this.line(ix + 3, iy + 12, ix + 30, iy + 12, [220, 226, 234], 1);
      this.poly([[ix + 25, iy + 36], [ix + 33, iy + 36], [ix + 33, iy + 29], [ix + 37, iy + 29], [ix + 29, iy + 20], [ix + 21, iy + 29], [ix + 25, iy + 29]], [110, 200, 60]);
      this.cx = null;
    }
    speaker(ix, cy, fg) {
      const W_ = 35, H_ = 41, ox = ix + 1, oy = cy - H_ / 2, P = (u, v) => [ox + u * W_, oy + v * H_];
      this.seg([P(.33, .29), P(0, .29), P(0, .69), P(.33, .69)], fg, 2.4);
      this.seg([P(.33, .27), P(.33, .71)], fg, 4.8);
      this.seg([P(.33, .32), P(.84, .01)], fg, 2.3);
      this.seg([P(.33, .68), P(.84, .99)], fg, 2.3);
      const el = []; for (let i = 0; i <= 40; i++) { const t = i * 2 * Math.PI / 40; el.push(P(.83 + .18 * Math.cos(t), .5 + .5 * Math.sin(t))); }
      this.seg(el, fg, 2.3);
      const dot = []; for (let i = 0; i <= 12; i++) { const t = i * 2 * Math.PI / 12; dot.push(P(.73 + .035 * Math.cos(t), .5 + .03 * Math.sin(t))); }
      this.seg(dot, fg, 1.8);
      [-68, -34, 0, 34, 68].forEach(dg => {
        const t = dg * Math.PI / 180, [px, py] = P(.83 + .18 * Math.cos(t), .5 + .5 * Math.sin(t));
        let nx = Math.cos(t) / (.18 * W_), ny = Math.sin(t) / (.5 * H_); const nl = Math.hypot(nx, ny); nx /= nl; ny /= nl;
        this.line(px + nx * 5, py + ny * 5, px + nx * 12, py + ny * 12, fg, 2.2);
      });
    }
    btnContent(rect, label, fg, icon) {
      const [x0, y0, x1, y1] = rect, cy = (y0 + y1) / 2, ix = x0 + 18;
      if (icon === 'menu') this.menuIcon(ix, cy - 17, fg); else this.speaker(ix, cy, fg);
      this.text(label, x0 + 124, cy, { size: 25, bold: true, fill: fg, align: 'center' });
    }
    // ---------------------------------------------------------------- obrazovky
    main() {
      const e = this.e, info = e.info(), lab = { size: 19, fill: [40, 40, 40] };
      this.text('Cílová zastávka', 8, 17, lab); this.text('Příští zastávka', 8, 131, lab);
      let tgt = info.target, nxt = info.next_stop;
      if (!e.driver) { tgt = 'Odpočet uzavřen'; nxt = 'Nepřihlášen'; }
      this.field([6, 31, 416, 106], tgt, 42, { clip: true }); this.field([6, 144, 417, 218], nxt, 42, { clip: true });
      this.cx = 'amber';
      const ic = [52, 52, 54];
      for (let i = 0; i < 5; i++) { const h_ = 6 + i * 5.5; this.rrect(447 + i * 6.6, 36 - h_, 451.4 + i * 6.6, 36, 1.2, ic); }
      const gk = [30, 30, 30];
      this.ellipse(494.5, 9.5, 511.5, 26.5, null, gk, 3); this.poly([[495, 22], [511, 22], [503, 36]], gk); this.ellipse(499, 13, 507, 21, GREY_BG);
      this.cx = this.night ? 'amber' : 'raw';
      const dk = [22, 22, 24];
      this.line(458, 56, 463, 60, dk, 2); this.line(463, 60, 466, 60, dk, 2);
      this.poly([[456, 62], [490, 62], [493, 80], [453, 80]], dk); this.poly([[457.5, 64], [488.5, 64], [490.5, 78], [455.5, 78]], [205, 206, 204]);
      for (let n = 0; n < 4; n++) this.rect(464 + n * 7.5, 64, 466 + n * 7.5, 78, dk);
      this.rect(454, 80, 492, 82.5, [250, 250, 250]); this.rrect(453, 82.5, 493, 88, 2, [214, 30, 40]);
      this.cx = null;
      this.rect(527, 12, 798, 87, WHITE, [100, 100, 100], 1);
      this.text(info.clock, 662, 50, { size: 62, serif: true, fill: [20, 20, 20], align: 'center' });
      if (e.alarm) { this.cx = 'amber'; this.alarmIcon(543, 117, 14, { body: [255, 255, 252], rim: [58, 60, 62], face: [255, 255, 252], bell: [58, 60, 62] }); this.cx = null; }
      this.text(info.date, 665, 106, { size: 32, serif: true, fill: [40, 40, 50], align: 'center' });
      this.text('Odjezd', 436, 133, lab); this.text('Služba/linka', 606, 133, lab); this.text('Odchylka', 436, 237, lab); this.text('Ev. číslo', 606, 237, lab);
      this.field([434, 145, 592, 218], info.dep, 45, { align: 'center' }); this.field([604, 145, 782, 218], info.line_txt, 41, { align: 'center' });
      this.field([434, 248, 592, 320], info.dev != null ? devText(info.dev) : '', 45, { align: 'center' }); this.field([605, 248, 783, 320], e.evc, 45, { align: 'center' });
      const grey = this.night ? [190, 112, 40] : [206, 208, 204];
      this.framed([10, 342, 197, 424], grey, ['goto', 'menu']); this.btnContent([10, 342, 197, 424], 'Menu', this.night ? [40, 22, 6] : [50, 50, 50], 'menu');
      this.btn([220, 342, 317, 424], '', { fill: RED, action: ['step', -1], flat: true }); this.tri([220, 342, 317, 424], 'l', [88, 26, 28], true);
      this.btn([345, 342, 443, 424], '', { fill: e.skipmode ? ORANGE : RED, action: e.skipmode ? ['skipoff'] : ['noop'], flat: true }); this.tri([345, 342, 443, 424], 'u', [88, 26, 28], true);
      this.btn([470, 342, 567, 424], '', { fill: RED, action: ['step', 1], flat: true }); this.tri([470, 342, 567, 424], 'r', [88, 26, 28], true);
      this.framed([596, 342, 783, 424], e.annFlash > 0 ? WHITE : GREEN, ['announce']); this.btnContent([596, 342, 783, 424], 'Vyhlaš', [30, 80, 30], 'speaker');
    }
    panelBox(x0, y0, x1, y1, title, sub) {
      this.rect(x0, y0, x1, y1, [176, 178, 176], [90, 90, 90], 3);
      this.text(title, 400, 61, { size: 26, fill: [30, 30, 30], align: 'center' });
    }
    menu() {
      this.panelBox(95, 40, 705, 410, 'Menu');
      const e = this.e;
      [['Služba/Typ JŘ', ['goto', 'params']], ['Uzavření odpočtu', ['close']], ['Otevření odpočtu', ['open']]].forEach((m, i) =>
        this.btn([115, 95 + i * 78, 395, 160 + i * 78], m[0], { fill: i === 2 && !e.driver ? [196, 236, 196] : BTN, action: m[1] }));
      this.escBtn([115, 95 + 3 * 78, 395, 160 + 3 * 78]);
      [['Telefon', ['goto', 'phone']], ['Budík', ['goto', 'alarm']], ['Další ...', ['goto', 'menu2']]].forEach((m, i) =>
        this.btn([410, 95 + i * 78, 690, 160 + i * 78], m[0], { action: m[1] }));
    }
    menu2() {
      this.panelBox(95, 40, 705, 410, 'Menu 2');
      [['Verze prog. a dat', ['goto', 'version']], ['Služební text', ['goto', 'service_text']], ['Hlásič', ['goto', 'announcer']]].forEach((m, i) => this.btn([115, 95 + i * 78, 395, 160 + i * 78], m[0], { action: m[1], size: 24 }));
      [['Vynechání zastávek', ['skipmode']], ['Noční zobrazení', ['night']], ['Nastavení jasu', ['goto', 'bright']]].forEach((m, i) => this.btn([410, 95 + i * 78, 690, 160 + i * 78], m[0], { action: m[1], size: 24 }));
      this.escBtn([115, 95 + 3 * 78, 395, 160 + 3 * 78]);
    }
    settings() {
      const e = this.e; this.panelBox(95, 40, 705, 410, 'Nastavení simulace');
      const L = [['Čas simulace', ['goto', 'timeset']], ['Automatické přihlášení: ' + (e.autoLogin ? 'ZAPNUTO' : 'VYPNUTO'), ['autologin']],
        ['Evidenční číslo vozu: ' + e.evc, ['goto', 'evcset']], ['Ozvěna hlášení: ' + (e.echo ? 'LEHKÁ' : 'VYPNUTO'), ['echo']]];
      L.forEach((m, i) => this.btn([115, 92 + i * 62, 690, 144 + i * 62], m[0], { fill: (i === 1 && e.autoLogin) || (i === 3 && e.echo) ? GREEN : BTN, action: m[1], size: 22 }));
      this.escBtn([115, 92 + 4 * 62, 395, 144 + 4 * 62]);
    }
    popup(title, lines) {
      this.rect(95, 60, 705, 400, [180, 180, 178], [90, 90, 90], 3); this.text(title, 400, 83, { size: 26, fill: [30, 30, 30], align: 'center' });
      lines.forEach((l, i) => this.text(l, 120, 146 + i * 32, { size: 21, fill: [30, 30, 30] }));
      this.escBtn([115, 335, 330, 390]);
    }
    header(title, bg, icon) {
      this.rect(0, 0, W, H, bg || LIGHT); this.rect(0, 0, W, 78, [170, 172, 170]);
      this.text(title, 410, 38, { size: 26, fill: [40, 40, 44], align: 'center' });
      this.btn([560, 6, 790, 74], 'esc', { fill: YELLOW, fg: [170, 80, 10], action: ['esc'], icon: 'door', size: 24 });
    }
    phoneIcon(x, y) {
      this.cx = 'amber'; const k = [22, 22, 24];
      this.poly([[x + 2, y + 44], [x + 50, y + 44], [x + 42, y + 24], [x + 10, y + 24]], k); this.rrect(x, y + 40, x + 52, y + 50, 3, k);
      this.ellipse(x + 15, y + 24, x + 37, y + 44, [245, 245, 245]);
      for (let n = 0; n < 8; n++) { const a = n * Math.PI / 4, px = x + 26 + 6.5 * Math.cos(a), py = y + 34 + 6.5 * Math.sin(a); this.ellipse(px - 1.4, py - 1.4, px + 1.4, py + 1.4, k); }
      this.ellipse(x + 24, y + 32, x + 28, y + 36, k); this.rrect(x - 2, y + 6, x + 54, y + 17, 6, k); this.rrect(x - 2, y + 6, x + 8, y + 24, 4, k); this.rrect(x + 44, y + 6, x + 54, y + 24, 4, k); this.cx = null;
    }
    phone() {
      this.header('Telefonní seznam', [110, 114, 112]); this.phoneIcon(62, 14);
      this.btn([710, 92, 790, 330], '', { fill: [235, 240, 245] }); this.btn([710, 340, 790, 430], '', { fill: [150, 154, 152] }); this.chev([710, 340, 790, 430], 'd');
      this.btn([710, 92, 790, 150], '', { fill: [150, 154, 152] }); this.chev([710, 92, 790, 150], 'u');
      this.phoneBody();
    }
    phoneBody() {

      this.rect(14, 92, 700, 430, [112, 116, 114], [70, 70, 70], 1);
      PHONES.forEach((t, i) => this.text(t, 50, 118 + i * 46, { size: 30, fill: [250, 250, 250] }));
    }
    announcer() {
      this.rect(60, 40, 740, 420, [95, 99, 97], [60, 60, 60], 3);
      this.text('Nastavení hlásiče', 400, 62 + 16, { size: 30, fill: [230, 230, 228], align: 'center' });
      ['den', 'noc', 'mic'].forEach((nm, i) => {
        const sel = this.annMode === nm, x0 = 160 + i * 180, fg = sel ? [30, 90, 30] : [150, 120, 20];
        this.btn([x0, 130, x0 + 140, 270], '', { fill: sel ? GREEN : YELLOW, action: ['ann', nm] });
        this.text(nm, x0 + 70, 252, { size: 26, fill: fg, align: 'center' });
        const cx = x0 + 70, cy = 180, k = [28, 28, 28]; this.cx = 'dim';
        if (nm === 'den') { this.ellipse(cx - 13, cy - 13, cx + 13, cy + 13, null, k, 2.2); for (let a = 0; a < 360; a += 24) { const ca = Math.cos(a * Math.PI / 180), sa = Math.sin(a * Math.PI / 180); this.line(cx + 17 * ca, cy + 17 * sa, cx + 27 * ca, cy + 27 * sa, k, 1.8); } }
        else if (nm === 'noc') {
          const R1 = 23, c1 = [cx - 4, cy], c2 = [cx + 9, cy - 4], R2 = 20, o = [], inn = [];
          for (let n = 0; n <= 360; n += 3) { const px = c1[0] + R1 * Math.cos(n * Math.PI / 180), py = c1[1] + R1 * Math.sin(n * Math.PI / 180); if ((px - c2[0]) ** 2 + (py - c2[1]) ** 2 >= R2 * R2) o.push([px, py]); else o.push(null); }
          for (let n = 0; n <= 360; n += 3) { const px = c2[0] + R2 * Math.cos(n * Math.PI / 180), py = c2[1] + R2 * Math.sin(n * Math.PI / 180); if ((px - c1[0]) ** 2 + (py - c1[1]) ** 2 < R1 * R1) inn.push([px, py]); else inn.push(null); }
          const run = l => { const n = l.length; let st = l.findIndex(q => q === null); if (st < 0) st = 0; const out = []; for (let q = 0; q < n; q++) { const v = l[(st + q) % n]; if (v) out.push(v); } return out; };
          const poly = run(o).concat(run(inn).reverse()); if (poly.length > 3) this.poly(poly, [250, 250, 248]);
        } else { this.rrect(cx - 7, cy - 28, cx + 7, cy + 2, 7, k); const c = this.ctx; c.beginPath(); c.arc(cx, cy - 2, 14, 0, Math.PI); c.strokeStyle = this.col(k); c.lineWidth = 2.4; c.stroke(); this.line(cx, cy + 12, cx, cy + 22, k, 2.4); this.line(cx - 9, cy + 23, cx + 9, cy + 23, k, 2.4); }
        this.cx = null;
      });
      this.escBtn([80, 300, 260, 380]);
    }
    skip() {
      this.header('Vynechání zastávek'); const st = this.e.stops.map(s => s.name);
      if (!st.length) this.text('Nejprve zadejte službu (Menu → Služba/Typ JŘ).', 40, 130, { size: 22, fill: [40, 40, 40] });
      const off = this.scroll.skip;
      st.slice(off * 2, off * 2 + 12).forEach((nm, i) => {
        const r = Math.floor(i / 2), c = i % 2, idx = off * 2 + i, x = 14 + c * 346, y = 92 + r * 56;
        this.btn([x, y, x + 340, y + 52], nm.slice(0, 26), { fill: this.e.skipped.has(idx) ? [250, 170, 160] : BTN, action: ['skipstop', idx], size: 18 });
      });
      this.btn([710, 92, 790, 160], '', { fill: [235, 235, 235], action: ['scroll', 'skip', -1] }); this.chev([710, 92, 790, 160], 'u');
      this.btn([710, 360, 790, 430], '', { fill: [235, 235, 235], action: ['scroll', 'skip', 1] }); this.chev([710, 360, 790, 430], 'd');
    }
    bright() {
      this.rect(95, 60, 705, 400, [180, 180, 178], [90, 90, 90], 3); this.text('Nastavení jasu', 400, 86, { size: 26, fill: [30, 30, 30], align: 'center' });
      this.rect(150, 170, 650, 220, [60, 60, 60]); this.rect(150, 170, 150 + 500 * this.brightness, 220, [240, 220, 90]);
      this.btn([150, 250, 290, 320], '–', { action: ['bright', -0.1], size: 36 }); this.btn([510, 250, 650, 320], '+', { action: ['bright', 0.1], size: 36 });
      this.escBtn([115, 335, 330, 390]);
    }
    numpad(title, bg, mode) {
      const dark = bg[0] < 120, fg = dark ? [230, 230, 230] : [30, 30, 40], e = this.e;
      this.rect(0, 0, W, H, bg); this.text(title, 480, 31, { size: 26, fill: fg, align: 'center' });
      const sm = t => ({ size: 14, fill: fg });
      const caret = (rect, val, size) => { this.rect(rect[0], rect[1], rect[2], rect[3], null, [20, 20, 220], 4); const cx = 24 + this.tw(val, size) + (rect[0] - 14); this.rect(cx + 2, rect[1] + 10, cx + 4, rect[3] - 10, [20, 20, 220]); };
      if (mode === 'login') {
        [['Ev. č. vozu', this.lf.evc], ['Heslo', '•'.repeat(this.lf.heslo.length)], ['Kód řidiče', this.lf.kod]].forEach((m, n) => {
          const y = 56 + n * 96, rect = [14, y + 20, 200, y + 72]; this.text(m[0], 20, y + 7, sm());
          this.field(rect, m[1], 32); if (this.loginSel === n) caret(rect, m[1], 32); this.buttons.push([rect, ['lfield', n]]);
        });
        this.text('Ent = další pole / přihlásit', 14, 354, sm());
      } else if (mode === 'time') {
        ['hod', 'min', 'sek'].forEach((lb, i) => {
          const x0 = 18 + i * 66, r = [x0, 92, x0 + 58, 150]; this.text(lb, x0 + 4, 77, sm()); this.field(r, this.tbuf[i] ? this.tbuf[i].padEnd(2, '_') : '', 34, { align: 'center' });
          if (this.tsel === i) this.rect(x0, 148, x0 + 58, 154, [20, 20, 220]); this.buttons.push([r, ['tfield', i]]);
        });
        this.text('Teď: ' + e.info().clock, 20, 199, { size: 18, fill: fg }); this.text('Ent = přetočit čas', 20, 238, { size: 15, fill: fg });
      } else if (mode === 'evc') {
        this.text('Ev. číslo', 20, 77, sm()); this.field([14, 92, 190, 150], this.evcbuf, 34, { align: 'center' });
        this.text('Nyní: ' + e.evc, 20, 199, { size: 18, fill: fg }); this.text('Ent = uložit', 20, 238, { size: 15, fill: fg });
      } else if (mode === 'stext') {
        [['Linka', this.sf.linka], ['Kód cíle', this.sf.kod]].forEach((m, n) => {
          const y = 52 + n * 84, rect = [14, y + 20, 226, y + 66]; this.text(m[0], 16, y + 7, sm()); this.field(rect, m[1], 32);
          if (this.sSel === n) caret(rect, m[1], 32); this.buttons.push([rect, ['sfield', n]]);
        });
        const kk = this.sf.kod.replace(/^0+/, '') || (this.sf.kod ? '0' : ''), nm = kk ? (e.D.special[kk] || e.D.stcodes[kk] || '') : '';
        if (this.sf.kod) this.text(nm || 'Neznámý kód', 16, 232, { size: 20, bold: true, fill: nm ? fg : [200, 40, 30] });
        this.text('Ent – potvrdit · prázdné + Ent – zrušit', 16, 262, { size: 12, fill: fg });
      } else if (mode === 'params') {
        this.text('Služba', 20, 69, sm()); this.field([14, 82, 200, 142], this.fields.sluzba, 34);
        this.text('Typ JŘ', 20, 185, sm()); this.field([14, 198, 200, 258], this.fields.typ, 34);
        const ytop = this.fieldSel === 0 ? 82 : 198, txt = this.fields[this.fieldSel === 0 ? 'sluzba' : 'typ'], cp = Math.min(this.cursor, txt.length);
        const x = 24 + this.tw(txt.slice(0, cp), 34), ch = txt.slice(cp, cp + 1) || ' ', cw = this.tw(ch, 34);
        this.rect(x, ytop + 8, x + Math.max(cw, 14), ytop + 52, [10, 10, 20]); this.text(ch, x, ytop + 31, { size: 34, fill: [250, 250, 250] });
        this.buttons.push([[14, 82, 200, 142], ['field', 0]]); this.buttons.push([[14, 198, 200, 258], ['field', 1]]);
        
      } else {
        this.text('hod', 22, 77, sm()); this.text('min', 86, 77, sm());
        for (let i = 0; i < 2; i++) { const x0 = 18 + i * 66, r = [x0, 92, x0 + 58, 150]; this.field(r, this.abuf[i] ? this.abuf[i].padEnd(2, '_') : '', 34, { align: 'center' }); if (this.asel === i) this.rect(x0, 148, x0 + 58, 154, [20, 20, 220]); this.buttons.push([r, ['afield', i]]); }
        if (e.alarm) this.text('Nastaveno: ' + String(e.alarm[0]).padStart(2, '0') + ':' + String(e.alarm[1]).padStart(2, '0'), 20, 199, { size: 18, fill: fg });
        this.text('Hlášení: Odjezd ze zastávky', 20, 238, { size: 15, fill: fg });
      }
      const keys = [['1', '2', '3', 'l', 'r'], ['4', '5', '6', 'Del', 'esc'], ['7', '8', '9', '0', 'Ent']], x0 = 238, y0 = 66, bw = 100, bh = 90, gap = 8;
      keys.forEach((row, r) => row.forEach((k, c) => {
        const rect = [x0 + c * (bw + gap), y0 + r * (bh + gap), x0 + c * (bw + gap) + bw, y0 + r * (bh + gap) + bh];
        if (k === 'l' || k === 'r') { this.btn(rect, '', { fill: [245, 245, 243], action: ['pad', k] }); this.tri(rect, k); }
        else if (k === 'esc') this.escBtn(rect);
        else if (k === 'Ent') this.btn(rect, 'Ent', { fill: GREEN, fg: [30, 120, 30], action: ['pad', 'ent'], size: 24 });
        else if (k === 'Del') this.btn(rect, 'Del', { fill: [245, 245, 243], action: ['pad', 'del'], size: 24 });
        else this.btn(rect, k, { fill: [245, 245, 243], action: ['pad', k], size: 28 });
      }));
    }
    alarmIcon(cx, cy, R, c) {
      // budík: zvonky nahoře, tělo s ciferníkem, ručičky a nožičky
      const ctx = this.ctx, lw = Math.max(1.4, R * .13), body = c.body, rim = c.rim, face = c.face;
      const arc = (x, y, r, a0, a1, fill) => { ctx.beginPath(); ctx.arc(x, y, r, a0, a1); ctx.closePath(); ctx.fillStyle = this.col(fill); ctx.fill(); ctx.strokeStyle = this.col(rim); ctx.lineWidth = lw * .8; ctx.stroke(); };
      // nožičky
      this.seg([[cx - R * .62, cy + R * .78], [cx - R * .86, cy + R * 1.12]], rim, lw * 1.5);
      this.seg([[cx + R * .62, cy + R * .78], [cx + R * .86, cy + R * 1.12]], rim, lw * 1.5);
      // zvonky (půlkruhy vlevo a vpravo nahoře)
      const bx = R * .62, by = cy - R * .86, br = R * .44;
      arc(cx - bx, by, br, Math.PI * 1.08, Math.PI * 1.92 + .0, c.bell); arc(cx + bx, by, br, Math.PI * 1.08, Math.PI * 1.92, c.bell);
      this.seg([[cx - bx, by - br - R * .02], [cx - bx, by - br - R * .12]], rim, lw); this.seg([[cx + bx, by - br - R * .02], [cx + bx, by - br - R * .12]], rim, lw);
      // tělo
      this.ellipse(cx - R, cy - R, cx + R, cy + R, body, rim, lw);
      this.ellipse(cx - R * .78, cy - R * .78, cx + R * .78, cy + R * .78, face, rim, lw * .55);
      // značky
      for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, big = i % 3 === 0, r0 = R * (big ? .55 : .63), r1 = R * .71;
        this.line(cx + Math.sin(a) * r0, cy - Math.cos(a) * r0, cx + Math.sin(a) * r1, cy - Math.cos(a) * r1, rim, big ? lw * .9 : lw * .5); }
      // ručičky
      this.seg([[cx, cy], [cx - R * .16, cy - R * .38]], rim, lw * 1.2); this.seg([[cx, cy], [cx + R * .34, cy + R * .12]], rim, lw * .9);
      this.ellipse(cx - R * .07, cy - R * .07, cx + R * .07, cy + R * .07, rim);
      // zvukové čárky
      if (c.waves) { this.seg([[cx - R * 1.32, cy - R * .5], [cx - R * 1.5, cy - R * .2]], rim, lw * .8); this.seg([[cx + R * 1.32, cy - R * .5], [cx + R * 1.5, cy - R * .2]], rim, lw * .8); }
    }
    ringOverlay() {
      const bg = [255, 214, 30], x0 = 250, y0 = 160, x1 = 550, y1 = 290, e = this.e, k = [30, 30, 30];
      this.rect(x0 + 5, y0 + 6, x1 + 5, y1 + 6, [60, 60, 58]); this.rect(x0, y0, x1, y1, bg, k, 4);
      const cx = x0 + 60, cy = y0 + 58, r = 30;
      for (const sx of [-1, 1]) { const bx = cx + sx * .72 * r, by = cy - .82 * r, br = .36 * r; this.ellipse(bx - br, by - br, bx + br, by + br, [200, 30, 30], k, 2); }
      this.line(cx - .7 * r, cy + .9 * r, cx - .95 * r, cy + 1.3 * r, k, 4); this.line(cx + .7 * r, cy + .9 * r, cx + .95 * r, cy + 1.3 * r, k, 4);
      this.ellipse(cx - r, cy - r, cx + r, cy + r, [215, 35, 35], k, 3); this.ellipse(cx - .8 * r, cy - .8 * r, cx + .8 * r, cy + .8 * r, [255, 255, 245], k, 2);
      for (let n = 0; n < 12; n++) { const a_ = n * Math.PI / 6; this.line(cx + .62 * r * Math.sin(a_), cy - .62 * r * Math.cos(a_), cx + .72 * r * Math.sin(a_), cy - .72 * r * Math.cos(a_), k, 2); }
      this.line(cx, cy, cx, cy - .5 * r, k, 3); this.line(cx, cy, cx + .36 * r, cy + .16 * r, k, 3); this.ellipse(cx - 3, cy - 3, cx + 3, cy + 3, k);
      let size = 22; const t = e.ring.title, maxw = x1 - (x0 + 118) - 14;
      while (size > 14 && this.tw(t, size, true) > maxw) size--;
      this.text(t, x0 + 118, (y0 + y1) / 2, { size, bold: true, fill: k });
    }
    render() {
      const c = this.ctx; this.buttons = []; this.cx = null;
      this.rect(0, 0, W, H, this.night ? N_BG : GREY_BG);
      const s = this.screen;
      if (['main', 'menu', 'menu2', 'announcer', 'version', 'skip', 'bright'].includes(s) && s !== 'skip') this.main();
      if (s === 'menu') this.menu(); else if (s === 'menu2') this.menu2(); else if (s === 'settings') this.settings();
      else if (s === 'params') this.numpad('Nastavení základních parametrů jízdy', LIGHT, 'params');
      else if (s === 'login') this.numpad('Otevření odpočtu – přihlášení', LIGHT, 'login');
      else if (s === 'alarm') this.numpad('Nastavení budíku', [86, 90, 88], 'alarm');
      else if (s === 'timeset') this.numpad('Nastavení času simulace', [86, 90, 88], 'time');
      else if (s === 'evcset') this.numpad('Evidenční číslo vozu', [86, 90, 88], 'evc');
      else if (s === 'service_text') this.numpad('Služební text', LIGHT, 'stext');
      else if (s === 'phone') this.phone(); else if (s === 'announcer') this.announcer(); else if (s === 'skip') this.skip(); else if (s === 'bright') this.bright();
      else if (s === 'version') this.popup('Verze prog. a dat', ['APEX – simulace palubního počítače', 'Autor: fifo1280', 'Neoficiální fanouškovský projekt, bez vazby na', 'DPMLJ ani APEX.', 'Data JŘ: DPMLJ (GTFS)', 'Hlášení: nahrávky DPMLJ']);
      if (this.msg && Date.now() < this.msgUntil) {
        c.font = this.font(24, true); const w = Math.min(760, c.measureText(this.msg).width + 40);
        this.rect(400 - w / 2, 200, 400 + w / 2, 250, [255, 232, 120], [30, 30, 30], 3); this.text(this.msg, 400, 225, { size: 24, bold: true, fill: [30, 30, 30], align: 'center' });
      }
      if (this.e.ring) this.ringOverlay();
      if (this.brightness < 1) { c.fillStyle = `rgba(0,0,0,${(1 - this.brightness) * 0.7})`; c.fillRect(0, 0, W, H); }
    }
    // ---------------------------------------------------------------- ovládání
    click(x, y) {
      if (this.e.ring) { this.e.ring = null; this.audio.stopRing(); return; }
      for (let i = this.buttons.length - 1; i >= 0; i--) { const [r, a] = this.buttons[i]; if (x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3]) { this.act(a); return; } }
    }
    go(s) {
      this.screen = s; const e = this.e;
      if (s === 'login') { this.lf = { evc: e.evc, heslo: '', kod: '' }; this.loginSel = 1; }
      if (s === 'params') { this.fields = { sluzba: '', typ: String(e.typ) }; this.fieldSel = 0; this.cursor = 0; }
      if (s === 'timeset') { this.tbuf = ['', '', '']; this.tsel = 0; }
      if (s === 'alarm') { this.abuf = ['', '']; this.asel = 0; }
      if (s === 'evcset') { this.evcbuf = e.evc; this.evcFresh = true; }
      if (s === 'service_text') { this.sf = { linka: '', kod: '' }; this.sSel = 0; }
    }
    act(a) {
      const e = this.e, k = a[0];
      if (k === 'goto') this.go(a[1]);
      else if (k === 'esc') { const back = { menu2: 'menu', settings: 'menu2', evcset: 'settings', timeset: 'settings', service_text: 'menu2', announcer: 'menu2', version: 'menu2', bright: 'menu2', skip: 'main' }; this.screen = back[this.screen] || 'main'; }
      else if (k === 'close') { e.driver = null; e.phase = 'idle'; e.stops = []; e.duty = null; e.dutyCode = ''; this.screen = 'main'; this.flash('Odpočet uzavřen'); }
      else if (k === 'open') { if (e.driver) this.flash('Odpočet je již otevřen'); else if (e.autoLogin && this.lastDrv()) { this.login(e.evc, this.lastDrv()); } else this.go('login'); }
      else if (k === 'step') { if (e.skipmode) e.step(a[1]); }
      else if (k === 'announce') { this.audio.unlock(); e.manualAnnounce(); }
      else if (k === 'pdf') { if (window.APEX_PDF) window.APEX_PDF(); }
      else if (k === 'night') { this.night = !this.night; try { localStorage.setItem('apex_night', this.night ? '1' : '0'); } catch (x) {} this.screen = 'main'; }
      else if (k === 'skipmode') { e.skipmode = true; this.screen = 'main'; }
      else if (k === 'skipoff') e.skipmode = false;
      else if (k === 'skipstop') { const i = a[1]; if (i > 0 && i < e.stops.length - 1) { if (e.skipped.has(i)) e.skipped.delete(i); else e.skipped.add(i); } }
      else if (k === 'scroll') { const mx = Math.max(0, Math.ceil((a[1] === 'skip' ? e.stops.length : 0) / 2) - 6); this.scroll[a[1]] = Math.max(0, Math.min(mx, this.scroll[a[1]] + a[2])); }
      else if (k === 'bright') this.brightness = Math.max(.25, Math.min(1, this.brightness + a[1]));
      else if (k === 'ann') this.annMode = a[1];
      else if (k === 'echo') { e.echo = !e.echo; try { localStorage.setItem('apex_echo', e.echo ? '1' : '0'); } catch (x) {} this.audio.echo = e.echo; }
      else if (k === 'autologin') { if (!e.autoLogin && !this.lastDrv()) { this.flash('Nejdřív se jednou přihlaste ručně', 3); return; } e.autoLogin = !e.autoLogin; try { localStorage.setItem('apex_autologin', e.autoLogin ? '1' : '0'); } catch (x) {} }
      else if (k === 'lfield') this.loginSel = a[1]; else if (k === 'field') { this.fieldSel = a[1]; this.cursor = this.fields[a[1] ? 'typ' : 'sluzba'].length; }
      else if (k === 'tfield') this.tsel = a[1]; else if (k === 'afield') this.asel = a[1]; else if (k === 'sfield') this.sSel = a[1];
      else if (k === 'pad') this.pad(a[1]);
    }
    lastDrv() { try { return JSON.parse(localStorage.getItem('apex_lastdrv')); } catch (x) { return null; } }
    async doLogin() {
      if (this.busy) return; this.busy = true; this.flash('Ověřuji…', 10);
      try {
        const d = await ApexUsers.auth(this.lf.kod, this.lf.heslo);
        if (d) { this.login(this.lf.evc, d); this.flash('Přihlášen: ' + d.jmeno, 2.5); }
        else { this.lf.heslo = ''; this.loginSel = 1; this.flash(ApexUsers.count() || ApexUsers.online() ? 'Chybný kód řidiče nebo heslo' : 'Seznam řidičů se nepodařilo stáhnout', 3); }
      } catch (e) { this.flash('Přihlášení se nezdařilo', 3); }
      this.busy = false;
    }
    login(evc, d, silent) {
      const e = this.e; e.driver = d; e.evc = evc; e.sessionT0 = Date.now();
      try { localStorage.setItem('apex_evc', evc); localStorage.setItem('apex_lastdrv', JSON.stringify(d)); } catch (x) {}
      if (!silent) this.go('params');
    }
    pad(c) {
      const e = this.e, s = this.screen, dig = /^\d$/.test(c);
      if (s === 'evcset') {
        if (dig) { if (this.evcFresh) { this.evcbuf = ''; this.evcFresh = false; } if (this.evcbuf.length < 4) this.evcbuf += c; }
        else if (c === 'del') { this.evcbuf = this.evcFresh ? '' : this.evcbuf.slice(0, -1); this.evcFresh = false; }
        else if (c === 'ent') { if (this.evcbuf) { e.evc = this.evcbuf; try { localStorage.setItem('apex_evc', e.evc); } catch (x) {} } this.screen = 'settings'; }
      } else if (s === 'service_text') {
        const key = this.sSel ? 'kod' : 'linka';
        if (dig) { if (this.sf[key].length < 4) this.sf[key] += c; } else if (c === 'del') this.sf[key] = this.sf[key].slice(0, -1);
        else if (c === 'l' || c === 'r') this.sSel = c === 'l' ? 0 : 1;
        else if (c === 'ent') {
          if (this.sSel === 0 && (this.sf.linka || this.sf.kod)) this.sSel = 1;
          else { const [ok, msg] = e.setStext(this.sf.linka, this.sf.kod); this.flash(msg, 2.5); if (ok) this.screen = 'menu2'; }
        }
      } else if (s === 'login') {
        const key = ['evc', 'heslo', 'kod'][this.loginSel], mx = [8, 8, 6][this.loginSel];
        if (dig) { if (this.lf[key].length < mx) this.lf[key] += c; } else if (c === 'del') this.lf[key] = this.lf[key].slice(0, -1);
        else if (c === 'l') this.loginSel = Math.max(0, this.loginSel - 1); else if (c === 'r') this.loginSel = Math.min(2, this.loginSel + 1);
        else if (c === 'ent') {
          if (this.loginSel < 2) this.loginSel++;
          else if (!this.lf.evc || !this.lf.heslo || !this.lf.kod) this.flash('Vyplňte ev. číslo, heslo i kód řidiče');
          else this.doLogin();
        }
      } else if (s === 'params') {
        const key = this.fieldSel === 0 ? 'sluzba' : 'typ', maxlen = this.fieldSel === 0 ? 3 : 1; let txt = this.fields[key];
        if (dig) {
          if (txt.length < maxlen) { txt = txt.slice(0, this.cursor) + c + txt.slice(this.cursor); this.cursor++; }
          else if (maxlen === 1) txt = c;
          else { const p = this.cursor < 3 ? this.cursor : 2; txt = txt.slice(0, p) + c + txt.slice(p + 1); this.cursor = Math.min(this.cursor + 1, 3); }
          this.fields[key] = txt;
          if (txt.length === maxlen && this.fieldSel === 0 && this.cursor >= 3) { this.fieldSel = 1; this.cursor = 0; }
        } else if (c === 'del') { if (this.cursor > 0) { txt = txt.slice(0, this.cursor - 1) + txt.slice(this.cursor); this.cursor--; } else txt = txt.slice(1); this.fields[key] = txt; }
        else if (c === 'l') this.cursor = Math.max(0, this.cursor - 1); else if (c === 'r') this.cursor = Math.min(txt.length, this.cursor + 1);
        else if (c === 'ent') {
          const code = this.fields.sluzba ? this.fields.sluzba.padStart(3, '0') : '';
          if (!code) { this.flash('Zadejte číslo služby'); return; }
          const [ok, msg] = e.setService(code, this.fields.typ || '1'); this.flash(msg, 2.5); if (ok) this.screen = 'main';
        }
      } else if (s === 'timeset') {
        const i = this.tsel;
        if (dig) { if (this.tbuf[i].length >= 2) this.tbuf[i] = ''; this.tbuf[i] += c; if (this.tbuf[i].length === 2 && i < 2) this.tsel++; }
        else if (c === 'del') this.tbuf[i] = this.tbuf[i].slice(0, -1);
        else if (c === 'l') this.tsel = Math.max(0, i - 1); else if (c === 'r') this.tsel = Math.min(2, i + 1);
        else if (c === 'ent') {
          const h = parseInt(this.tbuf[0] || '0', 10), m = parseInt(this.tbuf[1] || '0', 10), sc = parseInt(this.tbuf[2] || '0', 10);
          if (h > 23 || m > 59 || sc > 59) this.flash('Neplatný čas'); else { e.setTime(h, m, sc); this.flash('Čas nastaven'); this.screen = 'settings'; }
        }
      } else if (s === 'alarm') {
        const i = this.asel;
        if (dig) { if (this.abuf[i].length >= 2) this.abuf[i] = ''; this.abuf[i] += c; if (this.abuf[i].length === 2 && i < 1) this.asel++; }
        else if (c === 'del') this.abuf[i] = this.abuf[i].slice(0, -1);
        else if (c === 'l') this.asel = 0; else if (c === 'r') this.asel = 1;
        else if (c === 'ent') {
          if (!this.abuf[0] && !this.abuf[1]) { e.alarm = null; this.flash('Budík zrušen'); this.screen = 'menu'; return; }
          const h = parseInt(this.abuf[0] || '0', 10), m = parseInt(this.abuf[1] || '0', 10);
          if (h > 23 || m > 59) this.flash('Neplatný čas'); else { e.alarm = [h, m]; e.alarmFired = null; this.flash('Budík nastaven'); this.screen = 'menu'; }
        }
      }
    }
    key(ev) {
      const k = ev.key;
      if (/^\d$/.test(k)) this.act(['pad', k]); else if (k === 'Enter') this.act(['pad', 'ent']); else if (k === 'Backspace') this.act(['pad', 'del']);
      else if (k === 'Escape') this.act(['esc']); else if (k === 'ArrowLeft') this.act(this.screen === 'main' ? ['step', -1] : ['pad', 'l']);
      else if (k === 'ArrowRight') this.act(this.screen === 'main' ? ['step', 1] : ['pad', 'r']); else if (k === ' ') { ev.preventDefault(); this.act(['announce']); }
    }
  }
  function devText(s) { const sg = s < 0 ? '-' : '+', a = Math.floor(Math.min(Math.abs(s), 59 * 60 + 59)); return sg + String(Math.floor(a / 60)).padStart(2, '0') + ':' + String(a % 60).padStart(2, '0'); }
  G.ApexDisplay = Display;
})(window);
