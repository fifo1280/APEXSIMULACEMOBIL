/* Přehrávání hlášení přes WebAudio (volitelná ozvěna) + zvonění budíku. */
'use strict';
(function (G) {
  class Audio_ {
    constructor() { this.ctx = null; this.buf = {}; this.echo = false; this.cur = null; this.ringSrc = null; this.base = 'data/audio/'; }
    unlock() {
      if (!this.ctx) { try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; } }
      if (this.ctx.state === 'suspended') this.ctx.resume();
    }
    async load(url) {
      if (this.buf[url]) return this.buf[url];
      const r = await fetch(url), ab = await r.arrayBuffer();
      const b = await new Promise((res, rej) => this.ctx.decodeAudioData(ab, res, rej));
      return (this.buf[url] = b);
    }
    async play(file) {
      if (!file) return;
      this.unlock(); if (!this.ctx) return;
      try {
        const b = await this.load(this.base + file), c = this.ctx;
        if (this.cur) { try { this.cur.stop(); } catch (e) {} }
        const src = c.createBufferSource(); src.buffer = b;
        const dry = c.createGain(); dry.gain.value = 1; src.connect(dry); dry.connect(c.destination);
        if (this.echo) [[0.17, 0.30], [0.34, 0.16]].forEach(([t, g]) => { const d = c.createDelay(1); d.delayTime.value = t; const gn = c.createGain(); gn.gain.value = g; src.connect(d); d.connect(gn); gn.connect(c.destination); });
        src.start(); this.cur = src;
      } catch (e) {
        // záloha: když prohlížeč nedokáže mp3 dekódovat přes WebAudio, přehraje se běžným přehrávačem
        try { if (this.el) this.el.pause(); this.el = new window.Audio(this.base + file); this.el.play().catch(() => {}); } catch (x) {}
      }
    }
    async startRing() {
      this.unlock(); if (this.ringWant) return; this.ringWant = true;
      try { if (navigator.vibrate) navigator.vibrate([400, 200, 400, 200, 400, 1200]); } catch (e) {}
      this.vib = setInterval(() => { try { if (navigator.vibrate) navigator.vibrate([400, 200, 400, 200, 400]); } catch (e) {} }, 2500);
      if (!this.ctx) return;
      try {
        const b = await this.load('data/budik.mp3');
        if (!this.ringWant) return;                       // mezitím bylo potvrzeno – nespouštět
        const s = this.ctx.createBufferSource(); s.buffer = b; s.loop = true; s.connect(this.ctx.destination); s.start(); this.ringSrc = s;
      } catch (e) {}
    }
    stopRing() {
      this.ringWant = false; clearInterval(this.vib); try { if (navigator.vibrate) navigator.vibrate(0); } catch (e) {}
      if (this.ringSrc) { try { this.ringSrc.stop(); } catch (e) {} this.ringSrc = null; }
    }
  }
  G.ApexAudio = Audio_;
})(window);
