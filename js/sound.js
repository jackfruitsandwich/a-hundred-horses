// sound.js: one piano, one violin, one clock. No dependencies.
//
//   const s = new Sound({ base: '' });
//   s.prefetch('violin'); s.prefetch('show');        // may run before the first tap
//   await s.unlock();                                // from a tap
//   const plan = s.violin('Name');                   // plan[i] = {ch, i, midi, t, dur}, t in seconds after plan.at
//   await s.play('show', { at: plan.at + plan.end - 1 });  // one track; everything about it is in s.marks()
//   each frame: s.tick(); then read s.cue s.t s.energy s.progress s.struck s.loud s.bow s.letter
//
// Every number a picture needs comes from the audio clock, corrected for output latency (Bluetooth too),
// so pausing the sound freezes the picture and nothing can drift.

const KEYS = 88;
const STEP = 0.4;                                        // seconds a stroke takes for one step of a walk
const easeStep = x => x <= 0 ? 0 : x >= 1 ? 1 : 1 - (1 - x) ** 3;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const TAU = Float32Array.from({ length: KEYS }, (_, k) => Math.max(0.24, 2.6 * 2 ** (-k / 22)));   // how long a string sings, bass longest
const DAMP = 0.09;                                       // the same string once key and pedal are up

// ---------------------------------------------------------------- the name, by the letter cipher Ravel used for Haydn
const ROWS = ['ABCDEFG', 'HIJKLMN', 'OPQRSTU', 'VWXYZ'];
const CYR = 'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ', LAT = 'ABVGDEEZZIYKLMNOPRSTUFHCCSS_Y_EUA';
const WHITE = { A: 9, B: 11, C: 0, D: 2, E: 4, F: 5, G: 7 };
export function noteOf(ch) {                             // letter -> note name, H = B natural as in H-A-Y-D-N = B-A-D-D-G
  if (ch === 'H') return 'B';
  for (const r of ROWS) { const i = r.indexOf(ch); if (i >= 0) return 'ABCDEFG'[i]; }
  return null;
}
export function melody(name, pace = 1, tail = 3.3) {
  const read = str => {
    const out = []; let breath = false;
    [...str].forEach((c, i) => {
      let u = c.toUpperCase(); const q = CYR.indexOf(u); u = q >= 0 ? LAT[q] : u.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const n = u.length === 1 ? noteOf(u) : null;
      if (n) { out.push({ ch: c, i, up: u, note: n, breath }); breath = false; } else if (out.length) breath = true;
    });
    return out;
  };
  let L = read(String(name || '')); const own = L.length > 0;
  if (!own) L = read('CHAGALL');
  // octaves: the smoothest line within G3..G5, drawn towards the violin's warm middle
  const opts = L.map(l => [48, 60, 72].map(o => o + WHITE[l.note]).filter(m => m >= 55 && m <= 79));
  const cost = [], from = [];
  opts.forEach((o, j) => {
    cost[j] = []; from[j] = [];
    o.forEach((m, a) => {
      const home = ((m - 70) / 5.5) ** 2 * 0.6; let best = 0, arg = -1;
      if (j) { best = Infinity; opts[j - 1].forEach((p, b) => { const d = Math.abs(m - p), c = cost[j - 1][b] + d + (d > 7 ? 4 : 0); if (c < best) { best = c; arg = b; } }); }
      cost[j][a] = best + home; from[j][a] = arg;
    });
  });
  let a = cost[L.length - 1].indexOf(Math.min(...cost[L.length - 1]));
  for (let j = L.length - 1; j >= 0; j--) { L[j].midi = opts[j][a]; a = from[j][a]; }
  // rhythm: vowels sing, consonants step, the last letter is held
  const vowel = (l, j) => 'AEIOU'.includes(l.up) || (l.up === 'Y' && j > 0);
  const n = L.length, squeeze = n > 9 ? Math.max(0.55, 9 / n) : 1; let t = 0;
  const plan = L.map((l, j) => {
    if (l.breath) t += 0.26 * pace;
    const last = j === n - 1, dur = last ? tail : (vowel(l, j) ? 0.98 : 0.5) * squeeze * pace * (j === n - 2 ? 1.15 : 1);
    const p = { ch: l.ch, i: l.i, note: l.note, midi: l.midi, t, dur, vowel: vowel(l, j), breath: l.breath }; t += dur; return p;
  });
  plan.end = t; plan.own = own; return plan;
}

// ---------------------------------------------------------------- helpers
function measureLag(buffer, probe) {
  // AAC decoders disagree about the encoder's leading silence. Find where our known first 0.6 s really sits (seconds, usually 0).
  if (!probe) return 0;
  const sr = buffer.sampleRate, hop = 0.001, w = Math.round(0.002 * sr), n = probe.length * 2 + 170, x = buffer.getChannelData(0), y = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : x, e = new Float32Array(n);
  for (let i = 0; i < n; i++) { const s = Math.round(i * hop * sr); let v = 0; for (let k = 0; k < w; k++) { const q = ((x[s + k] || 0) + (y[s + k] || 0)) / 2; v += q * q; } e[i] = Math.sqrt(v / w); }
  let best = -1, arg = 0, pp = 0; for (const p of probe) pp += p * p;
  for (let lag = -20; lag <= 160; lag++) {
    let xy = 0, yy = 1e-12;
    for (let j = 0; j < probe.length; j++) { const v = e[j * 2 + lag] || 0; xy += v * probe[j]; yy += v * v; }
    const c = xy / Math.sqrt(yy * pp); if (c > best) { best = c; arg = lag; }
  }
  return best > 0.8 ? arg * hop : 0;
}
function hall(ctx, seconds = 2.8) {
  // a plain room made of noise: 14 ms of silence, then a tail whose highs die first
  const sr = ctx.sampleRate, n = Math.round(seconds * sr), ir = ctx.createBuffer(2, n, sr); let seed = 1934;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 1073741823.5) - 1;
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c), pre = Math.round(0.014 * sr); let lp = 0, hp = 0;
    for (let i = pre; i < n; i++) {
      const t = (i - pre) / sr, fc = 700 + 6300 * Math.exp(-t / 0.55), a = 1 - Math.exp(-2 * Math.PI * fc / sr);
      lp += a * (rnd() - lp); hp += 0.012 * (lp - hp); d[i] = (lp - hp) * Math.exp(-3.2 * t) * Math.min(1, (i - pre) / (0.02 * sr));
    }
  }
  return ir;
}
function silence() {                                     // one second of nothing, for the <audio> element that keeps older iPhones out of ring-switch silence
  const n = 8000, b = new Uint8Array(44 + n).fill(128), v = new DataView(b.buffer), w = (o, t) => [...t].forEach((c, i) => { b[o + i] = c.charCodeAt(0); });
  w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, n, true); v.setUint32(28, n, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true);
  return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
}

// ---------------------------------------------------------------- the instrument
export class Sound {
  constructor({ base = '', ctx = null, maxDecoded = 0 } = {}) {
    this.base = base; this.ctx = null; this.score = null;
    this.energy = new Float32Array(KEYS); this.progress = new Float32Array(KEYS); this.struck = [];
    this.cue = null; this.t = 0; this.loud = 0; this.bow = 0; this.letter = -1;
    this.paused = false; this.muted = false; this.autoPause = true; this.onstate = null;
    this._buf = new Map(); this._voices = []; this._bows = []; this._plan = null; this._last = 0; this._off = null; this._seen = 0;
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    this.maxDecoded = maxDecoded || (coarse ? 2 : 3);
    if (ctx) this._graph(ctx);
  }

  // ---- loading
  load() { return this._load ||= fetch(this.base + 'data/score.json').then(r => { if (!r.ok) throw new Error('score ' + r.status); return r.json(); }).then(j => (this.score = j)).catch(e => { this._load = null; throw e; }); }
  prefetch(id) {
    let e = this._buf.get(id); if (e) { e.used = ++this._seen; return e.promise; }
    e = { id, ready: false, used: ++this._seen }; this._buf.set(id, e);
    e.promise = (async () => {
      await this.load(); const c = id === 'violin' ? this.score.violin : this.score.cues[id]; if (!c) throw new Error('no cue ' + id);
      let data, err; for (let k = 0; k < 3 && !data; k++) try { const r = await fetch(this.base + c.file); if (!r.ok) throw new Error(c.file + ' ' + r.status); data = await r.arrayBuffer(); } catch (x) { err = x; await new Promise(f => setTimeout(f, 400 * (k + 1))); }
      if (!data) throw err;
      const b = await this._decode(data); e.buffer = b; e.lag = measureLag(b, c.probe); e.ready = true; this._evict(id); return e;
    })();
    e.promise.catch(() => { if (this._buf.get(id) === e) this._buf.delete(id); });
    return e.promise;
  }
  release(id) { if (!this._voices.some(v => v.id === id)) this._buf.delete(id); }
  ready(id) { const e = this._buf.get(id); return !!(e && e.ready); }
  _decode(data) {
    const O = window.OfflineAudioContext || window.webkitOfflineAudioContext, c = this.ctx && this.ctx.decodeAudioData ? this.ctx : new O(2, 1, 48000);
    return new Promise((ok, no) => { const p = c.decodeAudioData(data, ok, no); if (p && p.then) p.then(ok, no); });
  }
  _evict(keep) {
    const live = new Set(this._voices.map(v => v.id)), full = [...this._buf.values()].filter(e => e.ready && e.id !== 'violin');
    full.sort((a, b) => a.used - b.used);
    for (let extra = full.length - this.maxDecoded, i = 0; extra > 0 && i < full.length; i++) if (full[i].id !== keep && !live.has(full[i].id)) { this._buf.delete(full[i].id); extra--; }
  }

  // ---- context
  _graph(ctx) {
    this.ctx = ctx; this.master = ctx.createGain(); this.master.connect(ctx.destination);
    this.piano = ctx.createGain(); this.piano.connect(this.master);
    this.strings = ctx.createGain(); this.strings.gain.value = 0.55;
    const soft = ctx.createBiquadFilter(); soft.type = 'highshelf'; soft.frequency.value = 5200; soft.gain.value = -5; this.strings.connect(soft);
    const dry = ctx.createGain(); dry.gain.value = 0.78; const wet = ctx.createGain(); wet.gain.value = 0.62;
    const room = ctx.createConvolver(); room.buffer = hall(ctx); soft.connect(dry).connect(this.master); soft.connect(room).connect(wet).connect(this.master);
  }
  async unlock() {
    if (!this.ctx) {
      const A = window.AudioContext || window.webkitAudioContext; let c; try { c = new A({ latencyHint: 'balanced' }); } catch { c = new A(); }
      this._graph(c); c.onstatechange = () => this.onstate && this.onstate(c.state);
      const wake = () => { if (!this.paused && c.state !== 'running' && c.state !== 'closed') c.resume().catch(() => {}); };   // after a phone call or a lock screen
      addEventListener('pointerdown', wake, { passive: true }); addEventListener('keydown', wake);
      document.addEventListener('visibilitychange', () => {
        if (!this.autoPause) return;
        if (document.hidden) { if (!this.paused) { this.pause(); this._auto = true; } } else if (this._auto) { this._auto = false; this.resume(); }
      });
    }
    // iOS: play even when the ring switch is off
    let session = false; try { if (navigator.audioSession) { navigator.audioSession.type = 'playback'; session = true; } } catch {}
    const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (ios && !session && !this._quiet) { const a = this._quiet = new Audio(silence()); a.loop = true; a.setAttribute('playsinline', ''); a.play().catch(() => {}); }
    this.paused = false;
    await Promise.race([this.ctx.resume().catch(() => {}), new Promise(f => setTimeout(f, 1200))]);
    return this.ctx.state === 'running';
  }
  get now() { return this.ctx ? this.ctx.currentTime : 0; }                    // clock for scheduling
  get clock() {                                                               // what the ear hears at this moment
    const c = this.ctx; if (!c) return 0; if (this.paused || c.state !== 'running') { this._off = null; return this._last; }
    if (typeof performance === 'undefined' || !c.baseLatency && !c.getOutputTimestamp) return this._last = Math.max(this._last, c.currentTime);
    const p = performance.now() / 1000; let raw = c.currentTime - (c.outputLatency || c.baseLatency || 0);
    try { const ts = c.getOutputTimestamp && c.getOutputTimestamp(); if (ts && ts.contextTime > 0 && ts.performanceTime > 0) { const r = ts.contextTime + p - ts.performanceTime / 1000; if (r <= c.currentTime + 0.03 && r > c.currentTime - 0.7) raw = r; } } catch {}
    const d = raw - p; if (this._off === null || Math.abs(d - this._off) > 0.06) this._off = d; else this._off += (d - this._off) * 0.08;
    const t = p + this._off; return this._last = t < this._last && this._last - t < 0.25 ? this._last : t;
  }

  // ---- playing
  play(id, opt = {}) {
    if (!this.ctx) throw new Error('Sound: call unlock() from a tap first');
    const e = this._buf.get(id);
    if (!e || !e.ready) return this.prefetch(id).then(() => this.play(id, opt));
    const c = this.ctx, cue = this.score.cues[id], { offset = 0, gain = 1, fade = 0 } = opt; e.used = ++this._seen;
    const at = Math.max(opt.at ?? c.currentTime + 0.06, c.currentTime + 0.004), src = c.createBufferSource(), g = c.createGain(); src.buffer = e.buffer;
    const rise = fade || (offset > 0 ? 0.03 : 0); if (rise) { g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + rise); } else g.gain.value = gain;
    src.connect(g).connect(this.piano); const from = offset + e.lag; if (from >= 0) src.start(at, from); else src.start(at - from, 0);
    const v = { id, cue, src, g, gain, t0: at - offset, E: new Float32Array(KEYS), held: new Float32Array(KEYS), i: 0, p: 0, down: false, prev: offset };
    while (v.i < cue.notes.length && cue.notes[v.i][0] < offset - 0.001) v.i++;
    this._voices.push(v); this._voices.sort((a, b) => a.t0 - b.t0); const z = v.t0;
    return { id, start: at, zero: z, end: z + cue.duration, next: z + cue.marks.next };
  }
  follow(id, { gap = 0, ...opt } = {}) {
    // the next cue's first note falls exactly where the music wants it: on the `next` mark of the cue before
    if (!this.ready(id)) return this.prefetch(id).then(() => this.follow(id, { gap, ...opt }));
    const v = this._voices[this._voices.length - 1], cue = this.score.cues[id], first = opt.offset ? opt.offset : cue.notes[0][0];
    const at = v ? v.t0 + v.cue.marks.next + gap - (opt.offset ? 0 : first) : this.now + 0.06; return this.play(id, { ...opt, at });
  }
  stop(fade = 0.6) {
    const c = this.ctx; if (!c) return; const t = c.currentTime;
    for (const v of [...this._voices, ...this._bows]) { const p = v.g.gain, x = p.value; p.cancelScheduledValues(t); p.setValueAtTime(x, t); p.linearRampToValueAtTime(0, t + fade); try { v.src.stop(t + fade + 0.02); } catch {} v.stop = t + fade; }
    this._voices = this._voices.filter(v => v.t0 <= t); this._bows = []; this._plan = null;
  }
  pause() { this.clock; this.paused = true; this._auto = false; if (this.ctx) this.ctx.suspend().catch(() => {}); if (this._quiet) this._quiet.pause(); }
  resume() { this.paused = false; this._off = null; if (this._quiet) this._quiet.play().catch(() => {}); return this.ctx ? this.ctx.resume().catch(() => {}) : Promise.resolve(); }
  mute(on = true) { this.muted = on; if (this.ctx) this.master.gain.setTargetAtTime(on ? 0 : 1, this.ctx.currentTime, 0.02); }

  // ---- the picture's view of the sound, once per frame
  tick() {
    const T = this.clock; this.struck.length = 0; this.energy.fill(0); let loud = 0, cur = null;
    this._voices = this._voices.filter(v => T - v.t0 < v.cue.duration + 0.3 && !(v.stop && T > v.stop + 0.3));
    for (const v of this._voices) {
      const t = T - v.t0; if (t < 0) continue; cur = v; const { notes, pedal } = v.cue, ref = v.cue.vref || 100;
      const dt = Math.max(0, t - v.prev);
      for (let k = 0; k < KEYS; k++) if (v.E[k] > 0.0005) v.E[k] *= Math.exp(-dt / (v.held[k] > t || v.down ? TAU[k] : DAMP)); else v.E[k] = 0;
      while (v.p < pedal.length && pedal[v.p][0] <= t) v.down = pedal[v.p++][1] === 1;
      while (v.i < notes.length && notes[v.i][0] <= t) {
        const [s, k, vel, dur] = notes[v.i++], e = Math.min(1, (vel / ref) ** 1.4) * Math.exp(-(t - s) / TAU[k]);
        v.held[k] = s + dur; if (e > v.E[k]) v.E[k] = e; this.struck.push({ key: k, vel, dur, t: s, cue: v.id });
      }
      v.prev = t; for (let k = 0; k < KEYS; k++) if (v.E[k] > this.energy[k]) this.energy[k] = v.E[k];
      const L = v.cue.loud, x = clamp(t * v.cue.loudHz, 0, L.length - 1.001), i = Math.floor(x); loud = Math.max(loud, (L[i] + (L[i + 1] - L[i]) * (x - i)) / 255 * v.gain);
    }
    this.loud = loud;
    if (cur) { this.cue = cur.id; this.t = T - cur.t0; this.progressAt(cur.id, this.t, this.progress); }
    // the violin
    this.bow = 0; this.letter = -1; const P = this._plan;
    if (P) { const t = T - P.at; for (const n of P) if (t >= n.t && t < n.t + n.dur) { const x = (t - n.t) / n.dur; this.letter = n.i; this.bow = Math.min(1, (t - n.t) / 0.12) * (n === P[P.length - 1] ? Math.cos(Math.PI / 2 * Math.max(0, x - 0.35) / 0.65) : 1); } if (t > P.end + 0.5) this._plan = null; }
  }
  // share of each key's strikes that have sounded by time t of a cue; every step starts on its strike and takes 0.4 s. All exactly 1 from marks.landed on.
  progressAt(id, t, out = new Float32Array(KEYS)) {
    const c = this.score.cues[id]; if (!c.walk) return out.fill(1);
    if (!c._steps) {
      const own = Array.from({ length: KEYS }, () => []); for (const [s, k] of c.notes) if (s >= c.walk[0] - 0.002 && s <= c.walk[1] + 0.002) own[k].push(s);
      const used = own.map((o, k) => o.length ? k : -1).filter(k => k >= 0);
      c._steps = own.map((o, k) => o.length ? o : own[used.reduce((b, u) => Math.abs(u - k) < Math.abs(b - k) ? u : b, used[0])]);
    }
    for (let k = 0; k < KEYS; k++) { const S = c._steps[k]; let p = 0; for (const s of S) { if (s > t) break; p += easeStep((t - s) / STEP); } out[k] = p / S.length; }
    return out;
  }
  marks(id = this.cue) { return this.score.cues[id].marks; }

  // ---- the violin: consonants step into the vowel that sings, on one bow; a leap, a breath or a repeated note takes a new one; the last letter is a real bow running out
  violin(name, { at, gain = 1, pace = 1, tail = 3.3, cents = 0 } = {}) {
    const plan = melody(name, pace, tail); plan.at = Math.max(at ?? this.now + 0.12, this.now + 0.03); this._plan = plan;
    if (this.ready('violin')) this._play(plan, gain, cents); else this.prefetch('violin').then(() => { if (this._plan === plan) { if (this.now > plan.at - 0.02) plan.at = this.now + 0.08; this._play(plan, gain, cents); } });
    return plan;
  }
  _play(plan, gain, cents) {
    const c = this.ctx, e = this._buf.get('violin'), R = this.score.violin.regions, bases = Object.keys(R).map(Number), N = plan.length, rate = (m, b) => 2 ** ((m - b) / 12 + cents / 1200);
    const bows = []; let cur = null;
    plan.forEach((n, j) => {
      const p = plan[j - 1], last = j === N - 1, near = p && p.midi !== n.midi && Math.abs(p.midi - n.midi) <= 2;
      if (cur && near && !last && !n.breath && !cur.sung && cur.notes.length < 3 && n.t + n.dur - cur.notes[0].t < 2.1) cur.notes.push(n); else bows.push(cur = { notes: [n], last });
      cur.sung = n.vowel;
    });
    const hi = Math.max(...plan.map(n => n.midi)); let used = 0;
    bows.forEach((w, q) => {
      const mean = w.notes.reduce((x, n) => x + n.midi, 0) / w.notes.length, cost = b => Math.abs(b - mean) + (b === used ? 1.7 : 0) + (Math.abs(b - mean) > 3.1 ? 9 : 0);
      const base = used = bases.reduce((b, k) => cost(k) < cost(b) ? k : b, bases[0]), first = w.notes[0], src = c.createBufferSource(), tone = c.createBiquadFilter(), g = c.createGain(), pr = src.playbackRate, s = g.gain;
      src.buffer = e.buffer; tone.type = 'lowpass'; tone.Q.value = 0.3; src.connect(tone).connect(g).connect(this.strings);
      const arch = 0.86 + 0.14 * Math.sin(Math.PI * Math.min(1, (q + 0.6) / bows.length)) + (w.notes.some(n => n.midi === hi) ? 0.06 : 0), A = gain * arch;
      if (w.last) {
        const [rs, rl, stop] = R[base].L, r = rate(first.midi, base), t0 = plan.at + first.t - 0.04, len = Math.min(stop / r, first.dur), skip = stop - len * r, z = len / 3.2, end = t0 + len;   // a short tail enters later in the same bow, so its end is still the player's own
        pr.value = r; const before = plan[N - 2], bite = !before || Math.abs(before.midi - first.midi) > 2 || before.midi === first.midi || first.breath;
        s.setValueAtTime(0, t0); s.linearRampToValueAtTime(A * (bite ? 1.02 : 0.9), t0 + (bite ? 0.03 : 0.1)); if (bite) s.linearRampToValueAtTime(A * 0.88, t0 + 0.14); s.linearRampToValueAtTime(A * 1.04, t0 + Math.max(0.2, 1.15 * z)); s.linearRampToValueAtTime(A * 0.8, t0 + Math.max(0.3, 1.9 * z)); s.linearRampToValueAtTime(A * 0.4, end - 0.05);
        tone.frequency.setValueAtTime(3600, t0); tone.frequency.linearRampToValueAtTime(7000, t0 + 1.1 * z); tone.frequency.linearRampToValueAtTime(2300, end); src.start(t0, rs + e.lag + skip, rl - skip); w.end = t0 + (rl - skip) / r;
      } else {
        const [rs, rl] = R[base].H, t0 = plan.at + first.t - 0.05, z = w.notes[w.notes.length - 1], next = bows[q + 1], again = next && next.notes[0].midi === z.midi, te = plan.at + z.t + z.dur - (again ? 0.09 : 0); let r = rate(first.midi, base);
        pr.setValueAtTime(r, t0); s.setValueAtTime(A * 0.88, t0); tone.frequency.setValueAtTime(first.vowel ? 4400 : 3500, t0);
        w.notes.forEach((n, i) => {
          const t = plan.at + n.t, sings = n.vowel;
          if (i) { pr.setValueAtTime(r, t - 0.014); r = rate(n.midi, base); pr.linearRampToValueAtTime(r, t + 0.016); s.linearRampToValueAtTime(A * 0.84, t); s.linearRampToValueAtTime(A * 0.92, t + 0.07); } else s.setValueAtTime(A * 0.88, t0 + 0.1);
          if (sings) { s.linearRampToValueAtTime(A * 1.05, t + n.dur * 0.45); tone.frequency.linearRampToValueAtTime(6600, t + n.dur * 0.45); s.linearRampToValueAtTime(A * 0.9, t + n.dur - (again && n === z ? 0.11 : 0.03)); tone.frequency.linearRampToValueAtTime(4200, t + n.dur); }
          else s.linearRampToValueAtTime(A * 0.9, t + n.dur - (again ? 0.11 : 0.03));
        });
        s.setTargetAtTime(0, te - 0.012, again ? 0.028 : 0.055); src.start(t0, rs + e.lag, rl); src.stop(te + 0.5); w.end = te + 0.5;
      }
      const v = { src, g }; this._bows.push(v); src.onended = () => { this._bows = this._bows.filter(b => b !== v); };
    });
  }
}
export default Sound;
