// 跑跑人生：音效與背景音樂（全部用 Web Audio 即時合成，不需要音效檔）
(function () {
  'use strict';

  function loadMuted() {
    try { return localStorage.getItem('runlife_muted') === '1'; } catch (e) { return false; }
  }
  function saveMuted(m) {
    try { localStorage.setItem('runlife_muted', m ? '1' : '0'); } catch (e) { /* 無法儲存時忽略 */ }
  }

  const Sound = {
    ctx: null,
    master: null,
    sfx: null,
    music: null,
    noiseBuf: null,
    muted: loadMuted(),
    timer: null,
    nextNote: 0,
    step: 0,
    tempo: 132,

    // 必須在玩家點擊後呼叫（手機瀏覽器限制）
    init() {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!this.ctx) {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.9;
        this.master.connect(this.ctx.destination);
        this.sfx = this.ctx.createGain();
        this.sfx.gain.value = 0.7;
        this.sfx.connect(this.master);
        this.music = this.ctx.createGain();
        this.music.gain.value = 0.2;
        this.music.connect(this.master);
        const len = this.ctx.sampleRate;
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        this.noiseBuf = buf;
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
    },

    setMuted(m) {
      this.muted = m;
      saveMuted(m);
      if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.02);
    },

    tone(freq, dur, opt) {
      if (!this.ctx) return;
      const o = opt || {};
      const t = this.ctx.currentTime + Math.max(0, o.when || 0);
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = o.type || 'sine';
      osc.frequency.setValueAtTime(freq, t);
      if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + dur);
      const vol = o.vol || 0.3;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + (o.attack || 0.005));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g);
      g.connect(o.dest || this.sfx);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    },

    noise(dur, opt) {
      if (!this.ctx) return;
      const o = opt || {};
      const t = this.ctx.currentTime + Math.max(0, o.when || 0);
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const f = this.ctx.createBiquadFilter();
      f.type = o.type || 'lowpass';
      f.frequency.setValueAtTime(o.freq || 1000, t);
      if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + dur);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(o.vol || 0.3, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f);
      f.connect(g);
      g.connect(o.dest || this.sfx);
      src.start(t, Math.random() * 0.5);
      src.stop(t + dur + 0.03);
    },

    click() { this.tone(880, 0.08, { type: 'square', vol: 0.1 }); },

    pick(type) {
      if (type === 'apple') {
        this.tone(660, 0.12, { type: 'sine', vol: 0.3 });
        this.tone(990, 0.18, { type: 'sine', vol: 0.3, when: 0.07 });
      } else if (type === 'laptop') {
        this.tone(520, 0.08, { type: 'square', vol: 0.14 });
        this.tone(780, 0.14, { type: 'square', vol: 0.14, when: 0.06 });
      } else {
        this.tone(784, 0.12, { type: 'triangle', vol: 0.3 });
        this.tone(1047, 0.12, { type: 'triangle', vol: 0.3, when: 0.06 });
        this.tone(1319, 0.2, { type: 'triangle', vol: 0.3, when: 0.12 });
      }
    },

    hit() {
      this.tone(220, 0.3, { type: 'sawtooth', vol: 0.22, to: 60 });
      this.noise(0.2, { vol: 0.35, freq: 900 });
    },

    warn() {
      this.tone(1175, 0.09, { type: 'square', vol: 0.13 });
      this.tone(1175, 0.09, { type: 'square', vol: 0.13, when: 0.14 });
      this.tone(1175, 0.09, { type: 'square', vol: 0.13, when: 0.28 });
    },

    dodge() {
      this.tone(659, 0.1, { type: 'triangle', vol: 0.22 });
      this.tone(880, 0.1, { type: 'triangle', vol: 0.22, when: 0.07 });
      this.tone(1175, 0.22, { type: 'triangle', vol: 0.22, when: 0.14 });
    },

    boost() { this.noise(0.35, { vol: 0.15, type: 'bandpass', freq: 500, to: 2400 }); },

    balance() {
      this.tone(988, 0.1, { type: 'triangle', vol: 0.18 });
      this.tone(1319, 0.2, { type: 'triangle', vol: 0.18, when: 0.08 });
    },

    stage() {
      [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.2, { type: 'triangle', vol: 0.22, when: i * 0.09 }));
    },

    count(final) { this.tone(final ? 1047 : 523, final ? 0.3 : 0.15, { type: 'square', vol: 0.12 }); },

    over() {
      [523, 440, 349, 262].forEach((f, i) => this.tone(f, 0.4, { type: 'triangle', vol: 0.25, when: i * 0.18 }));
    },

    win() {
      [523, 659, 784, 1047, 784, 1047].forEach((f, i) =>
        this.tone(f, i === 5 ? 0.6 : 0.18, { type: 'triangle', vol: 0.25, when: i * 0.13 }));
    },

    startMusic() {
      if (!this.ctx || this.timer) return;
      this.nextNote = this.ctx.currentTime + 0.1;
      this.timer = setInterval(() => this.schedule(), 40);
    },

    stopMusic() {
      clearInterval(this.timer);
      this.timer = null;
    },

    // 簡單的輕快背景音樂：C - Am - F - G 循環
    schedule() {
      const eighth = 60 / this.tempo / 2;
      const chords = [[262, 330, 392], [220, 262, 330], [175, 220, 262], [196, 247, 294]];
      const pattern = [0, 1, 2, 1, 2, 1, 0, 2];
      while (this.nextNote < this.ctx.currentTime + 0.15) {
        const when = this.nextNote - this.ctx.currentTime;
        const bar = Math.floor(this.step / 8) % 4;
        const s = this.step % 8;
        const ch = chords[bar];
        if (s % 4 === 0) this.tone(ch[0] / 2, eighth * 3.6, { type: 'triangle', vol: 0.55, when, dest: this.music });
        if (s !== 3 && s !== 7) this.tone(ch[pattern[s]] * 2, eighth * 0.9, { type: 'square', vol: 0.1, when, dest: this.music });
        if (s % 2 === 1) this.noise(0.04, { vol: 0.12, type: 'highpass', freq: 7000, when, dest: this.music });
        this.nextNote += eighth;
        this.step++;
      }
    }
  };

  window.Sound = Sound;
})();
