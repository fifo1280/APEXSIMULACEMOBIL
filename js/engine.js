/* APEX mobil – simulační jádro (port desktopového engine.py). Čistý JS, žádný server. */
'use strict';
(function (G) {
  const MIN_DWELL = 8;
  const DISP_LINE = { X2: '902', X3: '903' };
  const MANIP_LINES = ['X2', 'X3'];
  const TRANSFER = { X2: 'tramvaj', X3: 'tramvaj', '2': 'NAD', '3': 'NAD' };
  const DAYNAMES = { 1: 'pracovní den', 2: 'sobota', 3: 'neděle / svátek' };

  function norm(s) {
    return String(s).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }
  function easter(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
    const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(y, mo - 1, da);
  }
  function isHoliday(d) {
    const y = d.getFullYear(), k = (m, dd) => d.getMonth() + 1 === m && d.getDate() === dd;
    const fixed = [[1, 1], [5, 1], [5, 8], [7, 5], [7, 6], [9, 28], [10, 28], [11, 17], [12, 24], [12, 25], [12, 26]];
    if (fixed.some(x => k(x[0], x[1]))) return true;
    const e = easter(y), t = new Date(y, d.getMonth(), d.getDate());
    const gf = new Date(e); gf.setDate(e.getDate() - 2); const em = new Date(e); em.setDate(e.getDate() + 1);
    return t.getTime() === gf.getTime() || t.getTime() === em.getTime();
  }
  function dayType(d) {
    if (isHoliday(d) || d.getDay() === 0) return 3;
    return d.getDay() === 6 ? 2 : 1;
  }
  const pad = n => String(n).padStart(2, '0');
  const hhmm = s => { s = Math.floor(s); return pad(Math.floor(s / 3600) % 24) + ':' + pad(Math.floor(s / 60) % 60); };
  const hms = s => { s = Math.floor(s); return pad(Math.floor(s / 3600) % 24) + ':' + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60); };
  const dispLine = l => DISP_LINE[l] || l;
  function gauss() { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  function crc32(str) {
    const b = new TextEncoder().encode(str); let c, crc = -1;
    for (let i = 0; i < b.length; i++) { c = (crc ^ b[i]) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1; crc = (crc >>> 8) ^ c; }
    return (crc ^ -1) >>> 0;
  }
  const choice = a => a[Math.floor(Math.random() * a.length)];

  class Engine {
    constructor(D, audioMap, player) {
      this.D = D; this.audioMap = audioMap || {}; this.player = player || null;
      this.today = new Date();
      this.tOffset = 0;                       // posun času simulace (s)
      this.driver = null; this.evc = '0057';
      this.auto = true; this.skipmode = false; this.skipped = new Set();
      this.phase = 'idle'; this.stops = []; this.duty = null; this.dutyCode = '';
      this.typ = dayType(this.today); this.stext = null;
      this.ann = { seq: 0, cur: null }; this.annFlash = 0;
      this.alarm = null; this.ring = null; this.alarmFired = null; this.autoAlarmKey = null;
      this.pz_at = null; this.curAnnounced = false; this.pzDone = false; this.annOff = 0;
      this.stats = { nastup: 0, ve_voze: 0, vystup: 0, zastavek: 0, spoju: 0, hlaseni: 0 };
      this.sessionT0 = Date.now();
      this.extraDwell = 0; this.lag = 0; this.devArr = null;
      this.tripCache = {};
      this.echo = false; this.autoLogin = false;
      try { this.echo = localStorage.getItem('apex_echo') === '1'; this.evc = localStorage.getItem('apex_evc') || this.evc; this.autoLogin = localStorage.getItem('apex_autologin') === '1'; } catch (e) {}
      this.setTyp(this.typ);
    }
    // ------------------------------------------------ čas
    now() { const d = new Date(); return ((d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds() + d.getMilliseconds() / 1000) + this.tOffset + 86400) % 86400; }
    setTime(h, m, s) {
      const d = new Date(), real = d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds();
      this.tOffset = h * 3600 + m * 60 + (s || 0) - real;
      if (this.dutyCode && this.duty) this.setService(this.dutyCode, this.typ, true);
    }
    // ------------------------------------------------ data
    trip(i) {
      if (this.tripCache[i]) return this.tripCache[i];
      const r = this.D.trips[i], n = r[3].length, st = [];
      let a = 0;
      for (let k = 0; k < n; k++) {
        a = k === 0 ? r[4][0] : a + r[4][k];
        const si = r[3][k];
        st.push({ name: this.D.stops[si], zone: this.D.zones[si] || '1', arr: a, dep: a + r[5][k] });
      }
      const t = { id: 't' + i, line: this.D.lines[r[0]], head: this.D.heads[r[1]], rt: r[2], stops: st, dep: st[0].dep, end: st[n - 1].arr };
      return (this.tripCache[i] = t);
    }
    setTyp(typ) {
      this.typ = typ;
      const T = this.D.types[typ];
      this.date = T.date;
      this.duties = {};
      for (const k in T.duties) this.duties[k] = T.duties[k];
    }
    dutyTrips(code, typ) { const ids = (typ ? this.D.types[typ].duties : this.duties)[code]; return ids ? ids.map(i => this.trip(i)) : null; }
    // ------------------------------------------------ služba
    setService(code, typ, force) {
      if (!this.driver && !force) return [false, 'Nejprve se přihlaste (Menu → Otevření odpočtu)'];
      typ = parseInt(typ, 10);
      if (![1, 2, 3].includes(typ)) return [false, 'Typ JŘ: 1 pracovní den, 2 sobota, 3 neděle/svátek'];
      code = String(code).trim().padStart(3, '0');
      if (typ !== this.typ) this.setTyp(typ);
      const duty = this.dutyTrips(code);
      if (!duty) return [false, 'Služba ' + code + ' neexistuje'];
      this.dutyCode = code; this.duty = duty; this.stext = null;
      const t = this.now();
      let k = null;
      for (let n = 0; n < duty.length; n++) if (duty[n].stops[0].dep >= t) { k = n; break; }
      if (k === null) { k = duty.length - 1; for (let n = 0; n < duty.length; n++) if (duty[n].end + 60 > t) { k = n; break; } }
      this.loadTrip(k, t);
      return [true, 'Služba ' + code + ', linka ' + duty[0].line];
    }
    loadTrip(k, t) {
      this.ti = k; this.trip_ = this.duty[k]; this.stops = this.trip_.stops;
      this.destUpper = crc32(this.dutyCode + '-' + this.trip_.id) % 2 === 0;
      this.lag = 0; this.skipped.clear(); this.curAnnounced = false; this.pzDone = false; this.annOff = 0; this.pz_at = null; this.devArr = null;
      const st = this.stops;
      if (t <= st[0].dep) { this.enterWait(0, t, true); return; }
      for (let n = 0; n < st.length - 1; n++) {
        if (t < st[n].dep) break;
        if (t < st[n + 1].arr) { this.i = n; this.j = n + 1; this.phase = 'run'; this.tDep = st[n].dep; this.tArrNext = st[n + 1].arr; return; }
        if (t < st[n + 1].dep) { this.enterWait(n + 1, st[n + 1].arr, true); return; }
      }
      if (t >= st[st.length - 1].arr) this.enterEnd(st[st.length - 1].arr, true);
    }
    enterWait(i, t, quiet) { this.i = i; this.phase = 'wait'; this.tArrived = t; this.pzDone = false; this.annOff = 0; if (!quiet) this.announceHere(); }
    enterEnd(t, quiet) { this.endSw = null; this.i = this.stops.length - 1; this.phase = 'end'; this.tArrived = t; if (!quiet) this.announceHere(); }
    nextIdx(i) { let j = i + 1; while (j < this.stops.length - 1 && this.skipped.has(j)) j++; return j; }
    prevIdx(i) { let j = i - 1; while (j > 0 && this.skipped.has(j)) j--; return Math.max(j, 0); }
    dcase(n) { return this.destUpper ? n.toUpperCase() : n; }
    finalName(nm) {
      if (this.trip_ && norm(nm) === 'fugnerova' && TRANSFER[this.trip_.line]) return 'Fügnerova Přestup na ' + TRANSFER[this.trip_.line];
      return nm;
    }
    setStext(linka, kod) {
      linka = String(linka).trim(); kod = String(kod).trim();
      if (!linka && !kod) { this.stext = null; return [true, 'Služební text zrušen']; }
      let dest = '';
      if (kod) { const k = kod.replace(/^0+/, '') || '0'; dest = this.D.special[k] || this.D.stcodes[k] || ''; if (!dest) return [false, 'Neznámý kód ' + kod]; }
      if (this.trip_ || this.duty) { this.duty = null; this.dutyCode = ''; this.trip_ = null; this.stops = []; this.phase = 'idle'; this.pz_at = null; this.skipped.clear(); }
      this.stext = { line: linka, dest, kod };
      return [true, 'Služební text nastaven'];
    }
    // ------------------------------------------------ hlášení
    announce(kind, name) {
      const m = this.audioMap[name] || {};
      const file = m[kind] || null;
      const TXT = { CUR: '', PZ: 'Příští zastávka: ', PZK: 'Příští zastávka (konečná): ', KZ: 'Konečná zastávka: ' };
      this.ann.cur = { seq: ++this.ann.seq, kind, name, file, text: TXT[kind] + name, dur: 3.5, t0: Date.now() };
      this.annFlash = 0.12; this.stats.hlaseni++;
      if (this.player) this.player(file, this.ann.cur);
    }
    isPlaying() { const c = this.ann.cur; return !!c && (Date.now() - c.t0) / 1000 < c.dur; }
    announceHere() {
      if (!this.stops.length) return;
      const nm = this.stops[this.i].name;
      if (this.i === this.stops.length - 1) this.announce('KZ', this.finalName(nm)); else this.announce('CUR', nm);
    }
    announceNext() {
      let j = this.phase === 'wait' ? this.nextIdx(this.i) : this.j;
      j = Math.min(j + this.annOff, this.stops.length - 1);
      this.pzDone = true;
      const nm = this.stops[j].name;
      if (j === this.stops.length - 1) this.announce('PZK', this.finalName(nm)); else this.announce('PZ', nm);
    }
    enterManip(dest) {
      this.stops = [{ name: dest, arr: 0, dep: 0, zone: '1' }]; this.manipDest = dest; this.i = 0; this.j = 0;
      this.manipNext = this.ti + 1 < this.duty.length ? this.duty[this.ti + 1].stops[0].dep : null;
      this.phase = 'manip'; this.curAnnounced = false; this.pz_at = null;
    }
    manipArrived() {
      const t = this.now();
      if (this.manipDest === 'Vozovna' && this.ti + 1 < this.duty.length) this.enterManip('Fügnerova');
      else if (this.manipDest === 'Fügnerova' && this.ti + 1 < this.duty.length) this.loadTrip(this.ti + 1, t);
      else this.phase = 'done';
    }
    displayIdx() {
      if (!this.stops.length || ['idle', 'done', 'end', 'manip'].includes(this.phase)) return null;
      const last = this.stops.length - 1;
      if (this.phase === 'run') return Math.min(this.j + this.annOff, last);
      if (this.curAnnounced) return Math.min(this.nextIdx(this.i) + this.annOff, last);
      return this.i;
    }
    bottomIdx() {
      if (!this.stops.length || ['idle', 'done', 'end', 'manip'].includes(this.phase)) return null;
      const k = this.displayIdx();
      return k === null || k >= this.stops.length - 1 ? null : k;
    }
    // „Vyhlaš"
    manualAnnounce() {
      if (this.phase === 'manip') {
        if (!this.curAnnounced) { this.announce('PZ', this.manipDest); this.curAnnounced = true; }
        else { this.announce('CUR', this.manipDest); this.manipArrived(); }
        return;
      }
      if (!this.stops.length || this.phase === 'idle' || this.phase === 'done') return;
      if (this.auto) {
        if (this.phase === 'end') { this.announceHere(); this.curAnnounced = true; this.endSw = Date.now() + (this.ann.cur.dur + 3) * 1000; return; }
        if (this.phase === 'run') { if (this.pzDone) this.forceArrive(); else this.announceNext(); this.pz_at = null; return; }
        if (!this.curAnnounced) { this.announceHere(); this.curAnnounced = true; this.pz_at = Date.now() + (this.ann.cur.dur + 10) * 1000; }
        else if (!this.pzDone) { this.pz_at = null; this.announceNext(); }
        else { this.pz_at = null; this.forceArrive(); }
        return;
      }
      if (this.phase === 'wait' && !this.curAnnounced) { this.announceHere(); this.curAnnounced = true; }
      else if (this.phase === 'wait') { this.depart(this.now()); this.announceNext(); }
      else if (this.phase === 'run') { this.arrive(this.now()); this.announceHere(); this.curAnnounced = true; }
      else if (this.phase === 'end') { if (!this.curAnnounced) { this.announceHere(); this.curAnnounced = true; } else this.nextTrip(this.now()); }
    }
    forceArrive() {
      const t = this.now();
      if (this.phase === 'wait') this.depart(t);
      this.arrive(t); this.announceHere(); this.curAnnounced = true;
      if (this.phase === 'wait') this.pz_at = Date.now() + (this.ann.cur.dur + 10) * 1000;
    }
    // ------------------------------------------------ krokování
    step(d) {
      if (!d || !this.stops.length || this.phase === 'manip') return;
      if (d > 0) {
        const t = this.now();
        if (this.phase === 'wait') this.depart(t); else if (this.phase === 'run') this.arrive(t); else if (this.phase === 'end') this.nextTrip(t);
      } else if (this.phase === 'run') this.phase = 'wait';
      else if ((this.phase === 'wait' || this.phase === 'end') && this.i > 0) { this.i = this.prevIdx(this.i); this.phase = 'wait'; }
    }
    depart(t) {
      const j = this.nextIdx(this.i); this.j = j; const st = this.stops;
      const sched = Math.max(30, st[j].arr - st[this.i].dep);
      const recover = Math.min(Math.max(t - st[this.i].dep, 0), 15, sched * 0.2);
      const noise = Math.max(-15, Math.min(15, gauss() * 6));
      const run = Math.max(20, sched - recover + this.lag + noise);
      this.lag = 0; this.tDep = t; this.tArrNext = t + run; this.phase = 'run';
      this.curAnnounced = false; this.pzDone = false; this.annOff = 0; this.pz_at = null;
    }
    arrive(t) {
      const dv = this.deviation(); this.devArr = dv; this.i = this.j; this.curAnnounced = false;
      this.extraDwell = choice([0, 0, 0, 0, 3, 6, 10, 16]);
      this.pax();
      if (this.i === this.stops.length - 1) this.enterEnd(t, true); else this.enterWait(this.i, t, true);
    }
    pax() {
      const st = this.stats, last = this.i === this.stops.length - 1;
      let out = Math.min(st.ve_voze, Math.floor(Math.random() * (Math.max(1, Math.floor(st.ve_voze / 2) + 2) + 1)));
      const inn = last ? 0 : Math.floor(Math.random() * 10);
      if (last) out = st.ve_voze;
      st.ve_voze += inn - out; st.nastup += inn; st.vystup += out; st.zastavek++;
    }
    manipAfterTrip() {
      if (!this.trip_ || !MANIP_LINES.includes(this.trip_.line)) return false;
      return norm(this.trip_.stops[this.trip_.stops.length - 1].name) === 'fugnerova' || this.ti + 1 >= this.duty.length;
    }
    nextTrip(t) {
      this.stats.spoju++;
      if (this.manipAfterTrip()) this.enterManip('Vozovna');
      else if (this.ti + 1 < this.duty.length) this.loadTrip(this.ti + 1, t);
      else this.phase = 'done';
    }
    addLag(s) { this.lag += s; if (this.phase === 'run') this.tArrNext += s; }
    // ------------------------------------------------ tick
    tick(dt) {
      const t = this.now();
      if (this.annFlash > 0) this.annFlash = Math.max(0, this.annFlash - dt);
      if (this.pz_at && Date.now() >= this.pz_at) { this.pz_at = null; if (this.stops.length && this.phase === 'wait') this.announceNext(); }
      if (this.auto && this.stops.length) {
        if (this.phase === 'wait') {
          const due = Math.max(this.stops[this.i].dep, this.tArrived + MIN_DWELL + this.extraDwell);
          if (t >= due) this.depart(t);
        } else if (this.phase === 'run') { if (t >= this.tArrNext) this.arrive(t); }
        else if (this.phase === 'end') {
          if (this.endSw && Date.now() >= this.endSw) { this.endSw = null; this.nextTrip(t); }
          else if (t >= this.tArrived + 45) {
            if (this.manipAfterTrip()) this.nextTrip(t);
            else if (this.ti + 1 < this.duty.length && t >= this.duty[this.ti + 1].stops[0].dep - 600) this.nextTrip(t);
          }
        }
      }
      if (this.alarm) {
        const cur = [Math.floor(t / 3600) % 24, Math.floor(t / 60) % 60], key = this.alarm.join(':') + '@' + cur.join(':');
        if (cur[0] === this.alarm[0] && cur[1] === this.alarm[1] && this.alarmFired !== key) { this.alarmFired = key; this.ring = { title: 'Budík' }; }
      }
      if (this.stops.length && this.phase === 'wait' && this.i === 0 && this.trip_) {
        const key = this.dutyCode + ':' + this.ti, st0 = this.stops[0];
        if (this.autoAlarmKey !== key && st0.dep - 60 <= t && t < st0.dep + 120) { this.autoAlarmKey = key; this.ring = { title: 'Odjezd ze zastávky' }; }
      }
    }
    // ------------------------------------------------ odvozené údaje
    deviation() {
      if (!this.stops.length || this.phase === 'idle' || this.phase === 'done') return null;
      const t = this.now(), st = this.stops;
      if (this.phase === 'manip') return this.manipNext == null ? null : t - this.manipNext;
      if (this.phase === 'end') {
        if (this.ti + 1 < this.duty.length && !this.manipAfterTrip()) return t - this.duty[this.ti + 1].stops[0].dep;
        return t - st[this.i].arr;
      }
      if (this.phase === 'wait') {
        let dd = t - st[this.i].dep;
        if (this.devArr != null) dd = Math.max(dd, this.devArr - (t - this.tArrived));
        return dd;
      }
      return t - st[this.j].arr;
    }
    info() {
      const t = this.now(), d = this.today;
      const o = { clock: hms(t), date: d.getDate() + '. ' + (d.getMonth() + 1) + '. ' + d.getFullYear(), target: '', next_stop: '', dep: '00:00', line_txt: '910/910', dev: null, active: false, stops: [] };
      if (this.phase === 'manip') {
        Object.assign(o, { target: 'MANIPULAČNÍ JÍZDA', next_stop: this.manipDest, dep: this.manipNext != null ? hhmm(this.manipNext) : '', dev: this.deviation(), active: true, line_txt: this.dutyCode + '/' + dispLine(this.trip_.line), service_text: 'Manipulační jízda' });
      } else if (this.stops.length && this.phase !== 'idle' && this.phase !== 'done') {
        const st = this.stops; let k = this.displayIdx(); if (k === null) k = this.i;
        o.target = this.dcase(st[st.length - 1].name); o.next_stop = st[k].name;
        o.dep = this.phase === 'end' ? hhmm(st[this.i].arr) : hhmm(k === 0 ? st[k].dep : st[k].arr);
        o.line_txt = this.dutyCode + '/' + dispLine(this.trip_.line); o.dev = this.deviation(); o.active = true;
        o.service_text = 'Služba ' + this.dutyCode + ' · linka ' + this.trip_.line + ' · ' + DAYNAMES[this.typ];
        o.trip_txt = 'Spoj ' + (this.ti + 1) + '/' + this.duty.length + '  ·  ' + st[0].name + ' → ' + st[st.length - 1].name;
      } else if (this.phase === 'done') o.target = 'KONEC SLUŽBY';
      if (this.stext && this.stext.dest) o.target = this.stext.dest.toUpperCase();
      o.driver = this.driver ? this.driver.jmeno : ''; o.pax = this.stats.ve_voze;
      o.since = (() => { const s = new Date(this.sessionT0); return pad(s.getHours()) + ':' + pad(s.getMinutes()); })();
      return o;
    }
    panelState() {
      const t = this.now();
      const out = { clock: pad(Math.floor(t / 3600) % 24) + ':' + pad(Math.floor(t / 60) % 60), sec: Math.floor(t) % 60, real: Date.now() / 1000, phase: this.phase,
        line: this.trip_ ? dispLine(this.trip_.line) : '', bottom: null, upcoming: [], dest: null, hidden: false, logged: !!this.driver, duty: this.dutyCode,
        date: this.date || '', local_audio: true, upcoming_ext: [], hidden_ext: false };
      if (this.phase === 'manip') { out.dest = { name: this.manipDest.toUpperCase() }; out.line = '903'; }
      else if (!this.stops.length || this.phase === 'idle' || this.phase === 'done') { out.dest = { name: 'MANIPULAČNÍ JÍZDA' }; out.line = '903'; }
      if (this.stops.length && !['idle', 'done', 'manip'].includes(this.phase)) {
        const st = this.stops, last = st.length - 1; out.dest = { name: this.dcase(st[last].name) };
        const row = k => { const s = st[k], tm = k === 0 ? s.dep : s.arr; return { name: s.name, time: hhmm(tm), zone: s.zone, idx: k, req: false }; };
        const b = this.bottomIdx();
        if (b !== null) {
          out.bottom = row(b); const rest = [];
          for (let k = b + 1; k < last; k++) if (!this.skipped.has(k)) rest.push(k);
          out.upcoming = rest.slice(0, 3).map(row); out.hidden = rest.length > 3;
          out.upcoming_ext = rest.slice(0, 7).map(row); out.hidden_ext = rest.length > 7;
        }
        out.bottom_is_current = this.phase === 'wait' && !this.curAnnounced;
      }
      if (this.stext) {
        if (this.stext.line) out.line = this.stext.line; else if (this.stext.kod) out.line = this.stext.kod;
        if (this.stext.dest) Object.assign(out, { dest: { name: this.stext.dest.toUpperCase() }, bottom: null, upcoming: [], hidden: false, upcoming_ext: [], hidden_ext: false });
      }
      const c = this.ann.cur;
      if (c) { out.ann = { seq: c.seq, file: c.file, text: c.text, kind: c.kind, name: c.name, dur: c.dur }; out.announcing = this.isPlaying(); } else out.announcing = false;
      return out;
    }
  }
  G.ApexEngine = { Engine, norm, dayType, hhmm, hms, DAYNAMES, dispLine };
})(window);
