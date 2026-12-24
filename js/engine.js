// A Hundred Horses: 31,416 brushstrokes, one linen. WebGL2, no dependencies. The engine knows nothing about scenes or music;
// everything it shows is handed to frame().
import { strokeVS, strokeFS, screenVS, underFS, glowFS, blurFS, canvasFS } from './engine-shaders.js';
import { bristles, linen } from './engine-textures.js';

export const N = 31416, KEYS = 88;
const ROWS = 128, KW = KEYS + 2, HZ = 120, SPEED = 1.6, LAYERS = 32, AIR = 30, THREADS = 420, SIDE = 256 * 123;   // sound crosses 1.6 picture heights a second
const ASPECT = { L: 1.5, P: .5625 };
const WIDE = .005, SMALL = .68;                                           // strokes broader than this are painted at .68 of a CSS pixel and enlarged
const STEPS = [.7, .85, 1, 1.25, 1.5, 1.75, 2];
const ID = [1, 0, 0, 1, 0, 0], REST = Object.freeze({}), BLOCK = (LAYERS * 6 * 2 + 9 + 12 + 6 + 24 + 6 + 2) * 4;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

export class Engine {
  static async create(canvas, opts = {}) { const e = new Engine(canvas, opts); await e._boot(); return e; }

  constructor(canvas, { base = '', orient = 'L', url = null, scale = null, maxDpr = 2, reduced = null } = {}) {
    this.canvas = canvas; this.orient = orient; this.aspect = ASPECT[orient];
    this._url = url || ((kind, k, o) => `${base}data/${kind}${k}${o}.bin`);
    this._fixed = scale; this._maxDpr = maxDpr; this._step = 4;
    this.reduced = reduced ?? (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
    this.stats = { fps: 0, ms: 0, gpu: 0, scale: 0, width: 0, height: 0, settled: true, lost: false };
    this._scene = new Map(); this._perm = new Map(); this._ids = new Map(); this._pending = new Map(); this._walks = new Map(); this._gpuScene = new Map();
    this._ring = new Float32Array(ROWS * KW * 2); this._low = 0; this._row = -1; this._zero = new Float32Array(KEYS); this._one = new Float32Array(KEYS).fill(1);
    this._u = new Float32Array(BLOCK); this._drift = [0, 0]; this._time = null; this._walk = null; this._tail = 0; this._ws = SPEED; this._glyphs = null; this._gfont = 'Georgia, serif'; this._gjob = 0;
    this._trail = new Float32Array(12 * 5); this._tn = 0; this._ptr = { x: 0, y: 0, t: 0, on: false }; this._cam = { x: 0, y: 0, zoom: 1, rot: 0 };
    this._name = null; this._letters = 0; this._dt = new Float32Array(36); this._di = 0; this._good = 0; this._bad = 0; this._ceil = STEPS.length - 1; this._goal = 19.5; this._tried = -1; this._triedMs = 0; this._q = [];
    canvas.addEventListener('webglcontextlost', this._lost = (e) => { e.preventDefault(); this.stats.lost = true; });
    canvas.addEventListener('webglcontextrestored', this._back = () => { this._gl().then(() => { this.stats.lost = false; }); });
  }

  async _boot() { await this._gl(); this.resize(); }

  // ---- WebGL objects; everything here can be rebuilt after a lost context ------------------------------------------------------
  async _gl() {
    const gl = this.gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 is not available');
    this._par = gl.getExtension('KHR_parallel_shader_compile'); this._timer = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this._q.length = 0; this._qi = this._qr = 0;
    const make = (vs, fs) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); p[t] = h; } gl.linkProgram(p); return p; };
    const P = this._p = {};
    for (const m of ['STILL', 'WALK', 'SNOW']) { P[m] = make(strokeVS(m), strokeFS(false)); P[m + '_'] = make(strokeVS(m), strokeFS(true)); }
    P.under = make(screenVS, underFS); P.glow = make(screenVS, glowFS); P.blur = make(screenVS, blurFS); P.canvas = make(screenVS, canvasFS);
    if (this._par) await new Promise((ok) => { const wait = () => Object.values(P).every((p) => gl.isContextLost() || gl.getProgramParameter(p, this._par.COMPLETION_STATUS_KHR)) ? ok() : setTimeout(wait, 8); wait(); });
    for (const [name, p] of Object.entries(P)) {
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`${name}: ${gl.getShaderInfoLog(p[gl.VERTEX_SHADER]) || ''} ${gl.getShaderInfoLog(p[gl.FRAGMENT_SHADER]) || ''} ${gl.getProgramInfoLog(p) || ''}`);
      p.u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); p.u[a.name.replace('[0]', '')] = gl.getUniformLocation(p, a.name); }
      const b = gl.getUniformBlockIndex(p, 'Stage'); if (b !== gl.INVALID_INDEX) gl.uniformBlockBinding(p, b, 0);
      gl.useProgram(p); const unit = { tK: 0, tB: 1, tW: 2, t0: 3, t1: 4, tG: 5, tH: 6, tY: 7, tA: 8, tZ: 9, tI: 10 }; for (const k in unit) if (p.u[k]) gl.uniform1i(p.u[k], unit[k]);
    }
    this._ubo = gl.createBuffer(); gl.bindBuffer(gl.UNIFORM_BUFFER, this._ubo); gl.bufferData(gl.UNIFORM_BUFFER, BLOCK * 4, gl.DYNAMIC_DRAW); gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this._ubo);
    const tex = (unit, t, mip) => { const o = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, o); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, t.W, t.H, 0, gl.RGBA, gl.UNSIGNED_BYTE, t.data);
      gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); return o; };
    this._art ||= { b: bristles(), w: linen() }; tex(1, this._art.b); tex(2, this._art.w);
    const k = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, k); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG16F, KW, ROWS);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    this._row = -1; this._ordBuf = null; this._sorted = null; this._empty = gl.createVertexArray(); this._gpuScene.clear(); this._walks.clear(); this._t = null; this._nameBuf = null;
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.DITHER); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (this.stats.width) this._targets();
  }

  _buffer(data) { const gl = this.gl, b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; }

  _vao(a, id, name, first) {
    const gl = this.gl, v = gl.createVertexArray(); gl.bindVertexArray(v);
    const at = (loc, n, type, norm, stride, off) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, type, norm, stride, off + first * stride); gl.vertexAttribDivisor(loc, 1); };
    const rec = (buf, l) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf); at(l, 2, gl.UNSIGNED_SHORT, true, 16, 0); at(l + 1, 4, gl.UNSIGNED_BYTE, true, 16, 4); at(l + 2, 4, gl.UNSIGNED_BYTE, true, 16, 8); at(l + 3, 4, gl.UNSIGNED_BYTE, false, 16, 12); };
    rec(a, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, id); at(8, 1, gl.FLOAT, false, 4, 0);
    if (name) { gl.bindBuffer(gl.ARRAY_BUFFER, name); at(9, 4, gl.FLOAT, false, 32, 0); at(10, 4, gl.FLOAT, false, 32, 16); }
    gl.bindVertexArray(null); return v;
  }

  // ---- pictures ------------------------------------------------------------------------------------------------------------------
  async _get(kind, k) { const r = await fetch(this._url(kind, k, this.orient)); if (!r.ok) throw new Error(`${kind}${k}${this.orient}: ${r.status}`); return r.arrayBuffer(); }
  _permutation(k) { if (k > 4) return Promise.resolve(null); if (!this._perm.has(k)) this._perm.set(k, this._get('t', k).then((b) => new Uint16Array(b)).catch(() => null)); return this._perm.get(k); }

  load(k) {
    if (this._pending.has(k)) return this._pending.get(k);
    const job = (async () => {
      const [buf, ...t] = await Promise.all([this._get('s', k), ...Array.from({ length: k }, (_, j) => this._permutation(j))]);
      if (buf.byteLength !== N * 16) throw new Error(`picture ${k}: ${buf.byteLength} bytes`);
      // a stroke keeps its number for the whole evening: follow it through every transport so far
      let id = new Float32Array(N); for (let i = 0; i < N; i++) id[i] = i;
      for (const p of t) { if (!p) continue; const n = new Float32Array(N); for (let i = 0; i < N; i++) n[p[i]] = id[i]; id = n; }
      const u8 = new Uint8Array(buf), step = 250; let under = 0;                // how many of the lowest strokes are broad enough to be painted small
      for (let i = 0; i + step <= N; i += step) { let thin = 0; for (let j = i; j < i + step; j++) if (Math.pow(2, u8[j * 16 + 7] / 255 * 9 - 10) < WIDE) thin++; if (thin > step * .35) break; under = i + step; }
      this._scene.set(k, { u8, u32: new Uint32Array(buf), id, under }); this._gpuScene.delete(k); this._walks.delete(k); this._walks.delete(k - 1);
      const p = await this._permutation(k); if (p) this._scene.get(k).to = p;
      this._ready(k);                                                           // the rest in small bites, so that a picture can load while another one plays
      for (const j of [k - 1, k]) { const A = this._scene.get(j), B = this._scene.get(j + 1); if (!A || !B || !A.to) continue; const way = await current(A.u8, B.u8, A.to); if (this._scene.get(j) !== A || this._scene.get(j + 1) !== B) continue; A.way = way; this._prepare(j); if (this._glyphs) await this._glyph(j); }
    })();
    this._pending.set(k, job); job.catch(() => this._pending.delete(k)); return job;
  }
  unload(k) { this._scene.delete(k); this._pending.delete(k); const gl = this.gl; const g = this._gpuScene.get(k); if (g) { gl.deleteBuffer(g.buf); gl.deleteBuffer(g.id); gl.deleteVertexArray(g.lo); gl.deleteVertexArray(g.hi); this._gpuScene.delete(k); }
    for (const j of [k - 1, k]) { const w = this._walks.get(j); if (w) { for (const t of w.tex) gl.deleteTexture(t); this._walks.delete(j); } } }

  setOrient(o) { if (o === this.orient) return; for (const k of [...this._scene.keys()]) this.unload(k); this._perm.clear(); this._pending.clear(); this._walk = null; this._time = null; this.orient = o; this.aspect = ASPECT[o]; }   // then load() again

  _ready(k) {                                                                   // buffers of one resting picture
    let g = this._gpuScene.get(k); if (g) return g; const s = this._scene.get(k); if (!s) return null;
    g = { buf: this._buffer(s.u8), id: this._buffer(s.id) };
    if (k === 0) { this._nameBuf ||= this._buffer(this._name || new Float32Array(N * 8)); }
    const nb = k === 0 ? this._nameBuf : null; g.lo = this._vao(g.buf, g.id, nb, 0); g.hi = this._vao(g.buf, g.id, nb, s.under); this._gpuScene.set(k, g); return g;
  }
  _prepare(k) {                                                                 // buffers of the walk k -> k+1, in both drawing orders
    let w = this._walks.get(k); if (w) return w; const A = this._scene.get(k), B = this._scene.get(k + 1), t = A && A.to; if (!A || !B || !t) return null;
    // a stroke has a wet start and a dry end; turn the target half round when that is the shorter way
    if (!B.turned) { for (let i = 0; i < N; i++) { const j = t[i] * 16 + 4, d = (B.u8[j] - A.u8[i * 16 + 4]) & 255; if (d > 64 && d < 192) B.u8[j] ^= 128; } B.turned = true; const next = this._walks.get(k + 1), C = this._scene.get(k + 2); if (next) { for (const q of next.tex) this.gl.deleteTexture(q); this._walks.delete(k + 1); if (C) C.turned = false; }
      const g = this._gpuScene.get(k + 1); if (g) { this.gl.bindBuffer(this.gl.ARRAY_BUFFER, g.buf); this.gl.bufferSubData(this.gl.ARRAY_BUFFER, 0, B.u8); } }
    const gl = this.gl, x = new Uint32Array(SIDE * 4), n = new Uint32Array(SIDE * 2), way = A.way || new Int8Array(N * 2), rank = new Uint16Array(N);
    for (let i = 0; i < N; i++) { const j = t[i]; for (let c = 0; c < 4; c++) x[i * 4 + c] = B.u32[j * 4 + c]; n[i * 2] = A.id[i]; n[i * 2 + 1] = (way[i * 2] + 128) | (way[i * 2 + 1] + 128) << 8; rank[i] = j; }
    const pad = new Uint32Array(SIDE * 4); pad.set(A.u32);
    const tex = this._utex ||= (f, g, d) => { const gl = this.gl, o = gl.createTexture(); gl.activeTexture(gl.TEXTURE11); gl.bindTexture(gl.TEXTURE_2D, o); gl.texImage2D(gl.TEXTURE_2D, 0, f, 256, SIDE / 256, 0, g, gl.UNSIGNED_INT, d); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); return o; };
    w = { tex: [tex(gl.RGBA32UI, gl.RGBA_INTEGER, pad), tex(gl.RGBA32UI, gl.RGBA_INTEGER, x), tex(gl.RG32UI, gl.RG_INTEGER, n)], rank, key: Uint8Array.from({ length: N }, (_, i) => A.u8[i * 16 + 13]), a: A.under, b: B.under, last: new Float32Array(KEYS).fill(-1), under: A.under };
    this._walks.set(k, w); this._letter(w, A.glyph); return w;
  }

  // what lies on top changes little by little: a stroke's depth slides from its old rank to its new one with its own progress
  _sort(w, g) {
    const R = this._ring, row = (((this._lastRow - 1 - Math.round(35 * SPEED / this._ws)) % ROWS) + ROWS) % ROWS * KW * 2, P = this._pn ||= new Float32Array(KEYS); let d = 0, m = 0;
    for (let k = 0; k < KEYS; k++) { const p = P[k] = R[row + k * 2 + 1]; m += p; const e = Math.abs(p - w.last[k]); if (e > d) d = e; }
    if (d < 1e-4 && this._sorted === w && w.g === g) return; w.last.set(P); this._sorted = w; w.g = g; w.under = Math.round(w.a + (w.b - w.a) * m / KEYS);
    const c = this._cnt ||= new Uint32Array(N + 1), o = this._ord ||= new Float32Array(N), q = this._bin ||= new Uint16Array(N), key = w.key, rank = w.rank; c.fill(0);
    if (g > 0) { const M = w.member, h = g / 2;                                 // the letter rises above the rest, its broadest strokes on top
      for (let i = 0; i < N; i++) { const b = i + (rank[i] - i) * P[key[i]], m = M[i], v = (m === 0 ? b - b * h : m === 1 ? b + (N - 1 - b * 1.5) * g : N - 1) | 0; q[i] = v; c[v + 1]++; } }
    else for (let i = 0; i < N; i++) { const b = (i + (rank[i] - i) * P[key[i]]) | 0; q[i] = b; c[b + 1]++; }
    for (let i = 0; i < N; i++) c[i + 1] += c[i];
    for (let i = 0; i < N; i++) o[c[q[i]]++] = i;
    const gl = this.gl; if (!this._ordBuf) { this._ordBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this._ordBuf); gl.bufferData(gl.ARRAY_BUFFER, N * 4, gl.DYNAMIC_DRAW); this._ordVao = gl.createVertexArray(); }
    gl.bindBuffer(gl.ARRAY_BUFFER, this._ordBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, o);
  }
  _order(first) { const gl = this.gl; gl.bindVertexArray(this._ordVao); gl.bindBuffer(gl.ARRAY_BUFFER, this._ordBuf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 1, gl.FLOAT, false, 4, first * 4); gl.vertexAttribDivisor(0, 1); }

  // ---- one great letter in the middle of a walk -------------------------------------------------------------------------------------------
  // chars[k] belongs to the walk k -> k+1: a string, null for a plain walk, or { text, font, grow } (grow: each letter that much larger and higher than the last). Load the font first. Pictures loaded later get their letter by themselves, in small bites.
  async setGlyphs(chars, font = this._gfont) { this._glyphs = chars; this._gfont = font; const job = ++this._gjob; for (const k of [...this._scene.keys()].sort()) if (this._walks.has(k) && job === this._gjob) await this._glyph(k); }
  _letter(w, y) { if (!y) return; if (w.tex[3]) this.gl.deleteTexture(w.tex[3]); w.tex[3] = this._utex(this.gl.RGBA32UI, this.gl.RGBA_INTEGER, y.data); w.member = y.member; }
  _room() { const S = Math.max(this._cw / this.aspect, this._ch); return [this._cw / S * .90, this._ch / S * .78]; }
  async _glyph(k) {
    const A = this._scene.get(k), B = this._scene.get(k + 1), own = this._glyphs && this._glyphs[k], ch = own && (own.text ?? own), grow = own && own.grow || 0; if (!A || !B || !A.to) return; if (!ch) { const w = this._walks.get(k); A.glyph = null; if (w && w.tex[3]) { this.gl.deleteTexture(w.tex.pop()); w.member = null; } return; }
    const [bw, bh] = this._room(), PX = 620 / Math.max(bw, bh), FW = bw * PX, FH = bh * PX, count = [...ch].filter((c) => c.trim()).length, breathe = () => new Promise((r) => setTimeout(r)), cv = document.createElement('canvas'), cw = document.createElement('canvas'), W = cv.width = cw.width = Math.ceil(FW) + 24, H = cv.height = cw.height = Math.ceil(FH) + 24;
    const c = cv.getContext('2d'), e = cw.getContext('2d', { willReadFrequently: true }), face = `700 400px ${own.font || this._gfont}`; c.font = face; let l = -1e9, up = -1e9, rt = -1e9, dn = -1e9, at = 0, last = ''; const put = [];       // set by hand, with a little air between the letters
    for (const x of ch) { const q = c.measureText(x), z = 1 + grow * put.length, y = -(z - 1) * 170; if (last) at += (c.measureText(last + x).width - q.width) * (1 + grow * (put.length - 1)) + 26; last = x; put.push([x, at, y, z]); if (!x.trim()) continue;
      l = Math.max(l, q.actualBoundingBoxLeft * z - at); rt = Math.max(rt, at + q.actualBoundingBoxRight * z); up = Math.max(up, q.actualBoundingBoxAscent * z - y); dn = Math.max(dn, q.actualBoundingBoxDescent * z + y); }
    const iw = Math.max(1, l + rt), ih = Math.max(1, up + dn), tall = count === 1 && iw > ih ? 1.1 : 1.6;
    // as large as the frame allows, a little condensed or stretched if that fills it better, then the stems fattened to a poster weight
    let fat = 0, I; for (let pass = 0; pass < 2; pass++) { const fw = FW - 2 * fat, sy = Math.min((FH - 2 * fat) / ih, tall * fw / iw), sx = Math.min(fw / iw, sy * 1.22), w = iw * sx, h = ih * sy, want = Math.min(.165 * h, .225 * w / count * (count > 1 ? 1.12 : 1));
      c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, H); c.setTransform(sx, 0, 0, sy, W / 2 - w / 2 + l * sx, H / 2 - h / 2 + up * sy); c.font = face; for (const [x, at, y, z] of put) { c.save(); c.transform(z, 0, 0, z, at, y); c.fillText(x, 0, 0); c.restore(); }
      e.clearRect(0, 0, W, H); for (let r = fat; r >= 0; r = r > 2 ? r - 2 : r > .01 ? 0 : -1) for (let i = 0; i < 28; i++) { const a = i / 28 * 6.2832; e.drawImage(cv, r * Math.cos(a), r * Math.sin(a)); if (r < .01) break; }
      const a = e.getImageData(0, 0, W, H).data, m = new Float32Array(W * H); for (let i = 0; i < m.length; i++) m[i] = a[i * 4 + 3] / 255; if (pass) { I = ink(m, W, H, true); break; } I = ink(m, W, H, false); fat = clamp((want - I.thick) / 2, 0, 60); }
    await breathe();
    const t = A.to, T = I.thick, rnd = mulberry(ch.codePointAt(0) * 977 + k), member = new Uint8Array(N), data = new Uint32Array(SIDE * 4), mx = new Float32Array(N), my = new Float32Array(N), sets = [[], [], [], [], []], one = (T * .20) * (T * .20) * 3.6 * 4;
    let juicy = Math.round(I.n * 5.5 / one);                                       // about five coats of broad strokes on top, everything finer packed in below
    for (let i = 0; i < N; i++) { const o = i * 16, j = t[i] * 16, ly = A.u8[o + 12], key = A.u8[o + 13]; mx[i] = A.u8[o] + A.u8[o + 1] * 256 + B.u8[j] + B.u8[j + 1] * 256; my[i] = A.u8[o + 2] + A.u8[o + 3] * 256 + B.u8[j + 2] + B.u8[j + 3] * 256;
      if (ly === LAYERS - 1) member[i] = 2; else if (ly !== AIR) { if (key < 11) sets[0].push(i); else if (rnd() < .56) sets[1 + Math.min(3, (key - 11) / 20 | 0)].push(i); } }
    if (juicy < sets[0].length) { const z = sets[0]; for (let i = 0; i < juicy; i++) { const j = i + (rnd() * (z.length - i) | 0), v = z[i]; z[i] = z[j]; z[j] = v; } z.length = juicy; }
    const enc = (v) => clamp(Math.round((Math.log2(v) + 10) / 9 * 255), 0, 255), inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H && I.m[(y | 0) * W + (x | 0)] > .5;
    for (let g = 0; g < 5; g++) { const z = sets[g], n = z.length; if (!n) continue; const px = new Float32Array(n), py = new Float32Array(n), cell = Math.sqrt(I.n / n), seen = new Map(); let s = 0;
      for (let tries = 0; s < n && tries < n * 60; tries++) { const x = I.x0 + rnd() * (I.x1 - I.x0 + 1), y = I.y0 + rnd() * (I.y1 - I.y0 + 1); if (!inside(x, y)) continue; const b = (x / cell | 0) * 4096 + (y / cell | 0), had = seen.get(b) || 0; if (had > tries / (n * 8)) continue; seen.set(b, had + 1); px[s] = x; py[s++] = y; }
      // the nearest sensible place for each stroke: columns by x, then by y, on both sides
      const comb = (idx, X, Y) => { idx.sort((a, b) => X[a] - X[b]); const C = Math.ceil(Math.sqrt(n)), out = []; for (let i = 0; i < n; i += C) out.push(...idx.slice(i, i + C).sort((a, b) => Y[a] - Y[b])); return out; };
      const from = comb(z, mx, my), to = comb(Array.from({ length: s }, (_, i) => i), px, py);
      for (let r = 0; r < s; r++) { const i = from[r], p = to[r], o = i * 4; let x = px[p], y = py[p]; const f = (y | 0) * W + (x | 0), th = .5 * Math.atan2(2 * I.xy[f], I.xx[f] - I.yy[f]) + Math.PI / 2 + (rnd() - .5) * .16, cs = Math.cos(th), sn = Math.sin(th);
        const hwA = Math.pow(2, A.u8[i * 16 + 7] / 255 * 9 - 10) * PX, hw = g ? Math.min(hwA, T * .16) : T * (.15 + rnd() * .09); let hl = hw * (g ? 4 : 3.4 + rnd() * 1.6);
        for (let q = 0; q < 6; q++) { const u = inside(x + cs * hl, y + sn * hl), v = inside(x - cs * hl, y - sn * hl); if (u && v) break; if (u) { x += cs * hl * .2; y += sn * hl * .2; } else if (v) { x -= cs * hl * .2; y -= sn * hl * .2; } hl *= .84; }
        const X = (x - W / 2) / PX, Y = (y - H / 2) / PX; member[i] = 1; data[o] = Math.round((X + 1) / 2 * 65535) | Math.round((Y + 1) / 2 * 65535) << 16;
        data[o + 1] = Math.round(((th / 6.28318531) % 1 + 1) % 1 * 256) % 256 | enc(Math.max(hl, hw * 1.1) / PX) << 16 | enc(hw / PX) << 24; data[o + 3] = g ? 1 : 2; }
      await breathe(); }
    if (this._scene.get(k) !== A) return; A.glyph = { data, member, room: [bw, bh] }; const w = this._walks.get(k); if (w) this._letter(w, A.glyph);
  }

  // ---- the name, written by fine strokes that leave the snow ----------------------------------------------------------------------
  setName(text, font = 'Georgia, serif', box = { x: 0, y: 0, w: this.aspect * .7, h: .26 }, { count = 3000 } = {}) {
    const S = this._scene.get(0); if (!S) throw new Error('load(0) first');
    const chars = [...text.normalize('NFC')].slice(0, 24), letters = chars.filter((c) => c.trim()).length, em = 200, pad = 40;
    const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true }); cx.font = `${em}px ${font}`;
    const adv = chars.map((c, i) => cx.measureText(c).width + (i + 1 < chars.length ? cx.measureText(c + chars[i + 1]).width - cx.measureText(c).width - cx.measureText(chars[i + 1]).width : 0) + em * .02);
    const total = adv.reduce((a, b) => a + b, 0), k = Math.min(box.w / total, box.h / (em * 1.02)), H = em * 2;       // px -> picture units
    const all = []; let X = 0, li = 0, total2 = 0;
    for (let c = 0; c < chars.length; c++) {
      if (!chars[c].trim()) { X += adv[c]; continue; }
      const W = Math.ceil(adv[c] + pad * 2 + em * .3); cv.width = W; cv.height = H; cx.font = `${em}px ${font}`; cx.fillStyle = '#000'; cx.fillText(chars[c], pad, em * 1.4);
      const a = cx.getImageData(0, 0, W, H).data, m = new Float32Array(W * H); let n = 0; for (let i = 0; i < m.length; i++) { m[i] = a[i * 4 + 3] / 255; if (m[i] > .5) n++; }
      const I = ink(m, W, H, true); all.push({ li: li++, X, W, ...I }); total2 += n; X += adv[c];
    }
    // brush marks along the stems: about two side by side, as long as the letter lets them be
    this._letters = letters; const rnd = mulberry(text.length * 7919 + 13), out = this._name = new Float32Array(N * 8), slot = [], T = all.reduce((q, g) => q + g.thick * g.n, 0) / total2, hw0 = T * .27, hl0 = hw0 * 4.2;
    const total1 = Math.min(count, Math.round(total2 * 3.4 / (4 * hw0 * hl0)));
    for (let i = N - 1; i >= 0 && slot.length < total1; i--) if (S.u8[i * 16 + 12] < AIR) slot.push(i);              // the finest strokes, painted last
    const inside = (g, x, y) => x >= 0 && y >= 0 && x < g.W && y < H && g.m[(y | 0) * g.W + (x | 0)] > .5; let s = 0;
    for (const g of all) { const want = Math.max(4, Math.round(total1 * g.n / total2)), seen = new Map(), cell = Math.sqrt(g.n / want); let made = 0;
      for (let tries = 0; made < want && tries < want * 40 && s < slot.length; tries++) {
        const x = g.x0 + rnd() * (g.x1 - g.x0 + 1) | 0, y = g.y0 + rnd() * (g.y1 - g.y0 + 1) | 0, i = y * g.W + x; if (g.m[i] < .5) continue;
        const q = (x / cell | 0) * 4096 + (y / cell | 0), had = seen.get(q) || 0; if (had > tries / (want * 14)) continue; seen.set(q, had + 1);
        const th = .5 * Math.atan2(2 * g.xy[i], g.xx[i] - g.yy[i]) + Math.PI / 2 + (rnd() - .5) * .14, c = Math.cos(th), d = Math.sin(th); let hl = hl0 * (.8 + rnd() * .5), cx = x, cy = y;
        for (let k = 0; k < 5; k++) { const a = inside(g, cx + c * hl, cy + d * hl), b = inside(g, cx - c * hl, cy - d * hl); if (a && b) break; if (a) { cx += c * hl * .22; cy += d * hl * .22; } else if (b) { cx -= c * hl * .22; cy -= d * hl * .22; } hl *= .80; }
        const o = slot[s] * 8, u = (cx - g.x0) / (g.x1 - g.x0 + 1), v = (cy - g.y0) / (g.y1 - g.y0 + 1);
        out[o] = box.x + (g.X + cx - pad - total / 2) * k; out[o + 1] = box.y + (cy - em * 1.4 + em * .34) * k; out[o + 2] = th; out[o + 3] = Math.log2(Math.max(hl, hw0 * 1.1) * k); out[o + 4] = Math.log2(hw0 * (.75 + rnd() * .5) * k); out[o + 5] = g.li; out[o + 6] = clamp(u * .6 + v * .4 + (rnd() - .5) * .08, 0, 1); out[o + 7] = 1;
        s++; made++;
      } }
    const gl = this.gl; if (this._nameBuf) { gl.bindBuffer(gl.ARRAY_BUFFER, this._nameBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, out); }
    return { letters, strokes: s, width: total * k, height: em * k };
  }

  // ---- size and view ----------------------------------------------------------------------------------------------------------------
  resize() {
    const c = this.canvas, w = Math.max(1, c.clientWidth || innerWidth), h = Math.max(1, c.clientHeight || innerHeight), dpr = Math.min(devicePixelRatio || 1, this._maxDpr);
    this._cw = w; this._ch = h; const W = Math.round(w * dpr), H = Math.round(h * dpr); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } this._targets();
    if (this._glyphs) { const [x, y] = this._room(); for (const a of this._scene.values()) if (a.glyph && (Math.abs(a.glyph.room[0] / x - 1) > .06 || Math.abs(a.glyph.room[1] / y - 1) > .06)) { clearTimeout(this._gt); this._gt = setTimeout(() => this.setGlyphs(this._glyphs), 160); break; } }
  }
  _targets() {
    const gl = this.gl, dpr = Math.min(devicePixelRatio || 1, this._maxDpr), s = this._fixed ?? Math.min(STEPS[this._step], Math.max(dpr, 1.5)), W = Math.max(2, Math.round(this._cw * s)), H = Math.max(2, Math.round(this._ch * s));
    if (this._t && this._t.W === W && this._t.H === H && this._t.cw === this.canvas.width && this._t.chh === this.canvas.height) return;
    if (this._t) { for (const t of this._t.tex) gl.deleteTexture(t); for (const f of this._t.fbo) gl.deleteFramebuffer(f); }
    const T = this._t = { W, H, cw: this.canvas.width, chh: this.canvas.height, tex: [], fbo: [] };
    const target = (w, h, n) => { const o = { w, h, t: [] }, f = o.f = gl.createFramebuffer(); T.fbo.push(f); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.activeTexture(gl.TEXTURE11);
      for (let i = 0; i < n; i++) { const t = gl.createTexture(); T.tex.push(t); o.t.push(t); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0); }
      gl.drawBuffers(Array.from({ length: n }, (_, i) => gl.COLOR_ATTACHMENT0 + i)); return o; };
    const us = clamp((this._small ?? SMALL) / s, .28, 1); T.under = target(Math.ceil(W * us), Math.ceil(H * us), 2); T.paint = target(W, H, 2);
    const d = Math.max(2, Math.round(H / 210)), gw = Math.ceil(W / d), gh = Math.ceil(H / d); T.g0 = target(gw, gh, 1); T.g1 = target(gw, gh, 1); T.h0 = target(Math.ceil(gw / 3.4), Math.ceil(gh / 3.4), 1); T.h1 = target(T.h0.w, T.h0.h, 1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); this.stats.scale = s; this.stats.width = W; this.stats.height = H;
  }
  _extent() { const c = this._cam, S = Math.max(this._cw / this.aspect, this._ch) * c.zoom; this._S = S; this._ex = this._cw / 2 / S; this._ey = this._ch / 2 / S; this._cr = Math.cos(c.rot); this._sr = Math.sin(c.rot); }
  toScreen(x, y, out = {}) { this._S || this._extent(); const a = x - this._cam.x, b = y - this._cam.y; out.x = this._cw / 2 + (this._cr * a - this._sr * b) * this._S; out.y = this._ch / 2 + (this._sr * a + this._cr * b) * this._S; return out; }
  fromScreen(px, py, out = {}) { this._S || this._extent(); const a = (px - this._cw / 2) / this._S, b = (py - this._ch / 2) / this._S; out.x = this._cr * a + this._sr * b + this._cam.x; out.y = -this._sr * a + this._cr * b + this._cam.y; return out; }

  // ---- wet paint under the pointer (CSS px) --------------------------------------------------------------------------------------------
  pointer(px, py, down = false, time = this._time ?? 0) {
    const p = this._ptr, q = this.fromScreen(px, py, this._pq ||= {}), dt = time - p.t;
    if (p.on && dt > 0 && dt < .25) { const f = down ? 1.5 : 1, dx = (q.x - p.x) * f, dy = (q.y - p.y) * f;
      if (dx * dx + dy * dy > 4e-6) { const t = this._trail, i = this._tn % 12; t[i * 5] = (q.x + p.x) / 2; t[i * 5 + 1] = (q.y + p.y) / 2; t[i * 5 + 2] = dx; t[i * 5 + 3] = dy; t[i * 5 + 4] = time; this._tn++; p.x = q.x; p.y = q.y; p.t = time; } }
    else { p.x = q.x; p.y = q.y; p.t = time; } p.on = true;
  }

  // ---- one frame -----------------------------------------------------------------------------------------------------------------------
  frame(s) {
    const gl = this.gl; if (this.stats.lost || gl.isContextLost()) return;
    const time = s.time, dt = this._time === null ? 0 : time - this._time, jump = this._time === null || dt < 0 || dt > .6; this._time = time;
    let a = s.a, b = s.b ?? null, LAr = s.layersA, LBr = s.layersB, P = s.progress || this._zero;
    // the last ripples of a walk still travel after the walk is over; keep the transport running until they have reached every stroke
    if (b !== null) { if (!this._walk || this._walk.a !== a || this._walk.b !== b) this._fill(this._ring, P); this._walk = { a, b, over: 0 }; this._tail = 0; this._ws = s.walkSpeed || SPEED; }
    else if (this._walk) { if (a === this._walk.b && !jump && (this._tail += dt) < Math.min(1.12, 1.7 / this._ws + .06)) { b = a; a = this._walk.a; LBr = s.layersA; LAr = null; P = this._one; } else { this._walk = null; this._fill(this._ring, this._zero); P = this._zero; } }
    const W = b !== null ? this._prepare(a) : null; if (b !== null && !W) { let m = 0; for (let i = 0; i < KEYS; i++) m += P[i]; if (m > KEYS / 2 && this._scene.has(b)) { a = b; LAr = LBr; } b = null; }      // no transport file: a plain cut half-way
    const G = W ? null : this._ready(a); if (!W && !G) return;
    this.stats.settled = b === null;
    let snow = false; if (!W && a === 0 && s.land) for (let i = 0; i < LAYERS; i++) if (s.land[i] < 1) { snow = true; break; }      // once everything has landed it is a picture like the others
    const T = this._t, cam = this._cam, c = s.camera; cam.x = c ? c.x || 0 : 0; cam.y = c ? c.y || 0 : 0; cam.zoom = c && c.zoom || 1; cam.rot = c && c.rot || 0; this._extent();
    this._history(time, dt, s.energy || this._zero, P, jump);

    // uniforms, one block
    const u = this._u; let o = 0; const wind = s.snow && s.snow.wind; if (wind && dt > 0 && dt < .6) { this._drift[0] += wind[0] * dt; this._drift[1] += wind[1] * dt; }
    if (LAr) this._layers(u, 0, LAr, s.land); if (W) this._layers(u, LAYERS * 24, LBr, null);
    o = LAYERS * 48; const px = 2 * this._ey / T.H, bx = this.aspect + .14, by = 1.14, src = s.source, calm = this.reduced ? .35 : 1;
    u[o++] = 1 / this._ex; u[o++] = 1 / this._ey; u[o++] = cam.x; u[o++] = cam.y;
    u[o++] = this._cr; u[o++] = this._sr; u[o++] = px; u[o++] = 0;
    u[o++] = time % 3600; u[o++] = ((time * HZ) % ROWS) + .5; u[o++] = HZ / SPEED; u[o++] = calm * (s.wobble ?? 1);
    u[o++] = src ? src[0] : 0; u[o++] = src ? src[1] : 0; u[o++] = (s.gain ?? 1) * (this.reduced ? .6 : 1); u[o++] = SPEED / this._ws;
    u[o++] = this._drift[0]; u[o++] = this._drift[1]; u[o++] = bx; u[o++] = by;
    const nc = s.nameColor || NAME, sc = s.snow && s.snow.color || WHITE; u[o++] = s.snow && s.snow.size || .0040; u[o++] = this._letters && s.letters ? 1 : 0; u[o++] = this._letters; u[o++] = 0;
    u[o++] = sc[0]; u[o++] = sc[1]; u[o++] = sc[2]; u[o++] = s.snow?.pale ?? .30; u[o++] = nc[0]; u[o++] = nc[1]; u[o++] = nc[2]; u[o++] = 0;
    let n = 0; const tr = this._trail; for (let i = 0; i < 12 && i < this._tn; i++) { const age = time - tr[i * 5 + 4]; if (age < 0 || age > 2.4) continue; const f = Math.exp(-age * 1.9) * (1 - age / 2.4) * .95; u[o + n * 4] = tr[i * 5]; u[o + n * 4 + 1] = tr[i * 5 + 1]; u[o + n * 4 + 2] = tr[i * 5 + 2] * f; u[o + n * 4 + 3] = tr[i * 5 + 3] * f; n++; }
    o += 48; u[o++] = n; u[o++] = 1 / (.052 * .052); u[o++] = 0; u[o++] = 0; for (let i = 0; i < 24; i++) u[o + i] = s.letters && i < s.letters.length ? s.letters[i] : 0; o += 24;
    const nk = s.nameColors, sh = s.shocks, gc = s.glyphColor || GLYPH, g = W && W.tex[3] ? clamp(s.glyph || 0, 0, 1) : 0; for (let i = 0; i < 24; i++, o += 4) { const v = nk && nk[i] || nc; u[o] = v[0]; u[o + 1] = v[1]; u[o + 2] = v[2]; }
    let ns = 0; if (sh) for (let i = 0; i < sh.length && ns < 6; i++) { const v = sh[i]; if (!v || !(v.age >= 0) || v.age > .72 || !v.power) continue; u[o + ns * 4] = v.x; u[o + ns * 4 + 1] = v.y; u[o + ns * 4 + 2] = v.age; u[o + ns * 4 + 3] = v.power * (this.reduced ? .4 : 1); ns++; } o += 24;
    u[o++] = g; u[o++] = cam.zoom; u[o++] = gc[0] * .35 + gc[1] * .5 + gc[2] * .15 > .40 ? 1 : 0; u[o++] = ns; u[o++] = gc[0]; u[o++] = gc[1]; u[o++] = gc[2]; u[o++] = 0;
    gl.bindBuffer(gl.UNIFORM_BUFFER, this._ubo); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, u);

    const query = this._begin(), mode = W ? 'WALK' : snow ? 'SNOW' : 'STILL', L = s.look || REST;
    if (W) { this._sort(W, g); for (let i = 0; i < 3; i++) this._bind(8 + i, W.tex[i]); this._bind(7, W.tex[3] || W.tex[0]); } const under = W ? W.under : this._scene.get(a).under;
    const grain = L.grain ?? .92, streak = L.streak ?? .85, relief = L.relief ?? .9, tiles = THREADS / this._art.w.threads;

    // wide strokes, small
    gl.enable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, T.under.f); gl.viewport(0, 0, T.under.w, T.under.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    if (under) { const p = this._p[mode + '_']; gl.useProgram(p); gl.uniform4f(p.u.uPaint, grain, streak, relief, tiles); W ? this._order(0) : gl.bindVertexArray(G.lo); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, under); }
    // laid under the fine ones, full size
    gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, T.paint.f); gl.viewport(0, 0, T.W, T.H); gl.bindVertexArray(this._empty);
    if (under) { const p = this._screen('under', T.under.t[0], T.under.t[1]); gl.uniform4f(p.u.uPaint, grain, streak, relief, tiles); this._inverse(p, tiles); gl.drawArrays(gl.TRIANGLES, 0, 3); } else gl.clear(gl.COLOR_BUFFER_BIT);
    { const p = this._p[mode]; gl.enable(gl.BLEND); gl.useProgram(p); gl.uniform4f(p.u.uPaint, grain, streak, relief, tiles); W ? this._order(under) : gl.bindVertexArray(G.hi); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, N - under); }
    // light that bleeds from lamps, windows, the moon
    gl.disable(gl.BLEND); gl.bindVertexArray(this._empty); const { g0, g1, h0, h1 } = T;
    this._pass('glow', g0, .5 / g0.w, .5 / g0.h, T.paint.t[0], T.paint.t[1]); this._pass('blur', g1, 1 / g0.w, 0, g0.t[0]); this._pass('blur', g0, 0, 1 / g0.h, g1.t[0]);
    this._pass('blur', h1, 1 / h0.w, 0, g0.t[0]); this._pass('blur', h0, 0, 1 / h0.h, h1.t[0]);
    // the canvas
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    const p = this._screen('canvas', T.paint.t[0], T.paint.t[1]), l = s.light, lc = l && l.color || LAMP; this._bind(5, g0.t[0]); this._bind(6, h0.t[0]); this._inverse(p, tiles);
    gl.uniform4f(p.u.uLight, l ? l.x : 0, l ? l.y : 0, l && l.z || .22, l ? l.power ?? 1 : 0); gl.uniform4f(p.u.uLightC, lc[0], lc[1], lc[2], 0);
    gl.uniform4f(p.u.uLook, s.dim || 0, s.vignette ?? .35, L.glow ?? 1, 0); gl.uniform4f(p.u.uLook2, relief, L.linen ?? 1, L.sheen ?? 1, time % 10); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null); this._end(query); this._pace();
  }

  _bind(unit, t) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); }
  _screen(name, t0, t1) { const p = this._p[name]; this.gl.useProgram(p); this._bind(3, t0); if (t1) this._bind(4, t1); return p; }
  _inverse(p, tiles) { const gl = this.gl; gl.uniform4f(p.u.uInv, this._ex, this._ey, this._cam.x, this._cam.y); gl.uniform4f(p.u.uInv2, this._cr, this._sr, tiles, 0); }
  _pass(name, to, x, y, t0, t1) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.viewport(0, 0, to.w, to.h); const p = this._screen(name, t0, t1); gl.uniform2f(p.u.uPx, x, y); gl.drawArrays(gl.TRIANGLES, 0, 3); }

  _layers(u, o, L, land) {
    for (let i = 0; i < LAYERS; i++, o += 24) {
      const l = (L && L[i]) || REST, m = l.m || ID, p = l.parent || ID, w = l.wave;
      u[o] = m[0]; u[o + 1] = m[1]; u[o + 2] = m[2]; u[o + 3] = m[3]; u[o + 4] = m[4]; u[o + 5] = m[5]; u[o + 6] = l.gain ?? 1; u[o + 7] = l.alpha ?? 1;
      u[o + 8] = p[0]; u[o + 9] = p[1]; u[o + 10] = p[2]; u[o + 11] = p[3]; u[o + 12] = p[4]; u[o + 13] = p[5]; u[o + 14] = l.depth || 0; u[o + 15] = l.ordered ? 1 : 0;
      if (w) { u[o + 16] = w[0]; u[o + 17] = w[1]; u[o + 18] = w[2]; u[o + 19] = w[3]; } else u[o + 17] = 0;
      u[o + 20] = land ? land[i] : 1;
    }
  }

  // ---- the ring that remembers the last second of the keyboard ---------------------------------------------------------------------------
  _fill(ring, P) { for (let r = 0; r < ROWS; r++) for (let k = 0; k < KEYS; k++) ring[(r * KW + k) * 2 + 1] = P[k]; this._row = -1; }
  _history(time, dt, E, P, jump) {
    const gl = this.gl, R = this._ring, now = Math.floor(time * HZ), all = this._row < 0; let low = 0;
    for (let k = 0; k < 40; k++) low += E[k] * (1 - k / 44); low = 1 - Math.exp(-low * .8); this._low = jump ? low : this._low + (low - this._low) * (1 - Math.exp(-dt / (low > this._low ? .035 : .16)));
    if (jump) for (let r = 0; r < ROWS; r++) { const w = r * KW * 2; for (let k = 0; k < KEYS; k++) { R[w + k * 2] = E[k]; R[w + k * 2 + 1] = P[k]; } R[w + 176] = this._low; }
    else { const last = this._lastRow, n = Math.min(now - last, ROWS), prev = (((last % ROWS) + ROWS) % ROWS) * KW * 2;
      for (let q = 1; q <= n; q++) { const f = q / n, w = (((last + q) % ROWS) + ROWS) % ROWS * KW * 2;
        for (let k = 0; k < KEYS; k++) { const a = R[prev + k * 2], b = R[prev + k * 2 + 1]; R[w + k * 2] = E[k] > a ? E[k] : a + (E[k] - a) * f; R[w + k * 2 + 1] = b + (P[k] - b) * f; }
        R[w + 176] = R[prev + 176] + (this._low - R[prev + 176]) * f; } }
    gl.activeTexture(gl.TEXTURE0);
    if (jump || all) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, KW, ROWS, gl.RG, gl.FLOAT, R);
    else for (let r = Math.max(this._lastRow + 1, now - ROWS + 1); r <= now;) { const y = ((r % ROWS) + ROWS) % ROWS, h = Math.min(now - r + 1, ROWS - y); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, KW, h, gl.RG, gl.FLOAT, R, y * KW * 2); r += h; }
    this._row = this._lastRow = now;
  }

  // ---- speed: watch the clock, change the number of pixels, never the number of strokes ------------------------------------------------------
  _begin() { const x = this._timer; if (!x) return -1; const gl = this.gl, Q = this._q, i = this._qi % 4; if (this._qi - this._qr >= 4) return -1; Q[i] ||= gl.createQuery(); gl.beginQuery(x.TIME_ELAPSED_EXT, Q[i]); this._qi++; return i; }
  _end(i) { const gl = this.gl, x = this._timer; if (!x) return; if (i >= 0) gl.endQuery(x.TIME_ELAPSED_EXT);
    while (this._qr < this._qi && gl.getQueryParameter(this._q[this._qr % 4], gl.QUERY_RESULT_AVAILABLE)) { if (!gl.getParameter(x.GPU_DISJOINT_EXT)) { const ms = gl.getQueryParameter(this._q[this._qr % 4], gl.QUERY_RESULT) / 1e6; this.stats.gpu = this.stats.gpu ? this.stats.gpu * .9 + ms * .1 : ms; } this._qr++; } }

  // before the curtain: draw a few frames, make the GPU finish each one, and start with a size this machine can hold
  async calibrate(state, budget = 9) {
    if (this._fixed !== null) return this.stats.scale; const gl = this.gl, px = new Uint8Array(4), t = []; const keep = this._time;
    for (let i = 0; i < 9; i++) { const a = performance.now(); this.frame(state); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (i > 2) t.push(performance.now() - a); if (i % 3 === 2) await new Promise((r) => setTimeout(r)); }
    this._time = keep; t.sort((a, b) => a - b); const ms = t[1], s = this.stats.scale, fits = STEPS.filter((v) => ms * (.25 + .75 * (v / s) ** 2) < budget);
    this._pt = 0; this._set(Math.min(this._top(), Math.max(0, fits.length - 1))); return this.stats.scale;
  }
  _top() { const d = Math.max(Math.min(devicePixelRatio || 1, this._maxDpr), 1.5), i = STEPS.findIndex((v) => v >= d - .01); return Math.min(this._ceil, i < 0 ? STEPS.length - 1 : i); }
  _pace() {
    const t = performance.now(), d = t - (this._pt || t); this._pt = t; if (d <= 0 || d > 250) return; const B = this._dt; B[this._di++ % B.length] = d; if (this._di < B.length || this._di % 12) return;
    let m = 0; for (let i = 0; i < B.length; i++) m += B[i]; m /= B.length; this.stats.ms = m; this.stats.fps = 1000 / m; if (this._fixed !== null) return;
    if (m > this._goal) { this._good = 0; if (++this._bad < 2) return; this._bad = 0;
      if (this._tried >= 0 && m > this._triedMs * .88) { this._goal = m * 1.15; this._ceil = STEPS.length - 1; this._set(this._tried); this._tried = -1; }   // fewer pixels did not help: the display itself is slow (low-power mode), so keep the picture sharp
      else if (this._step > 0) { this._tried = this._step; this._triedMs = m; this._ceil = Math.max(0, this._step - 1); this._set(m > this._goal * 1.45 ? this._step - 2 : this._step - 1); } }
    else { this._bad = 0; this._good++; if (this._good > 4) this._tried = -1; if (m < this._goal * .9 && (!this.stats.gpu || this.stats.gpu < 7)) { if (this._good > 14 && this._step < this._top()) this._set(this._step + 1); else if (this._good > 90 && this._ceil < STEPS.length - 1) { this._ceil++; this._good = 0; } } }
  }
  _set(i) { this._step = clamp(i, 0, STEPS.length - 1); this._good = this._bad = 0; this._di = 0; this._targets(); }

  destroy() { this.canvas.removeEventListener('webglcontextlost', this._lost); this.canvas.removeEventListener('webglcontextrestored', this._back); const x = this.gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); }
}

const WHITE = [.965, .968, .985], NAME = [.17, .20, .47], LAMP = [1, .86, .58], GLYPH = [1, .80, .12];
// the current: strokes half-way through a walk, their velocities averaged over the neighbourhood (as axes, so opposite directions agree)
async function current(a, b, t) {
  const breathe = () => new Promise((r) => setTimeout(r));
  const G = 56, g = new Float32Array(G * G * 3), out = new Int8Array(N * 2), at = (u, i, o) => (u[i * 16 + o] + u[i * 16 + o + 1] * 256) / 32767.5 - 1, m = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) { const x = at(a, i, 0), y = at(a, i, 2), X = at(b, t[i], 0), Y = at(b, t[i], 2), dx = X - x, dy = Y - y, u = m[i * 2] = ((x + X) / 4 + .5) * (G - 1), v = m[i * 2 + 1] = ((y + Y) / 4 + .5) * (G - 1), o = (Math.round(v) * G + Math.round(u)) * 3; g[o] += dx * dx - dy * dy; g[o + 1] += 2 * dx * dy; g[o + 2] += dx * dx + dy * dy; if (i % 8000 === 7999) await breathe(); }
  const h = new Float32Array(g.length); for (let pass = 0; pass < 6; pass++) { const s = pass & 1 ? h : g, d = pass & 1 ? g : h, step = pass & 1 ? G * 3 : 3; for (let i = 0; i < g.length; i++) d[i] = s[i] * .5 + ((s[i - step] ?? s[i]) + (s[i + step] ?? s[i])) * .25; }
  for (let i = 0; i < N; i++) { const u = m[i * 2], v = m[i * 2 + 1], x = Math.min(u | 0, G - 2), y = Math.min(v | 0, G - 2), fx = u - x, fy = v - y, o = (y * G + x) * 3, s = [0, 0, 0]; for (let c = 0; c < 3; c++) s[c] = (g[o + c] * (1 - fx) + g[o + 3 + c] * fx) * (1 - fy) + (g[o + G * 3 + c] * (1 - fx) + g[o + G * 3 + 3 + c] * fx) * fy;
    const th = .5 * Math.atan2(s[1], s[0]), one = Math.min(1, Math.hypot(s[0], s[1]) / (s[2] + 1e-9) * 1.6 + .05), c = Math.cos(th) * one * 127, d = Math.sin(th) * one * 127; out[i * 2] = Math.round(c); out[i * 2 + 1] = Math.round(d); if (i % 8000 === 7999) await breathe(); }
  return out;
}
// a letter as ink: how much, where, how thick its stems are, and (dir) which way they run, from the smoothed structure tensor
function ink(m, W, H, dir) {
  let n = 0, edge = 0, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (m[i] <= .5) continue; n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (m[i - 1] <= .5 || m[i + 1] <= .5 || m[i - W] <= .5 || m[i + W] <= .5) edge++; }
  const thick = 2 * n / Math.max(edge, 1), o = { m, n, thick, x0, x1, y0, y1 }; if (!dir) return o;
  const s = blur(m, W, H, Math.max(2, thick * .45 | 0)), xx = new Float32Array(W * H), yy = new Float32Array(W * H), xy = new Float32Array(W * H), r = Math.max(2, thick * .8 | 0);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x, a = s[i + 1] - s[i - 1], b = s[i + W] - s[i - W]; xx[i] = a * a; yy[i] = b * b; xy[i] = a * b; }
  o.xx = blur(xx, W, H, r); o.yy = blur(yy, W, H, r); o.xy = blur(xy, W, H, r); return o;
}
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function blur(a, W, H, r) { const o = new Float32Array(a.length), b = new Float32Array(a.length); for (let pass = 0; pass < 2; pass++) { const s = pass ? b : a;
  for (let y = 0; y < H; y++) { let q = 0; for (let x = -r; x < W; x++) { if (x + r < W) q += s[y * W + x + r]; if (x - r - 1 >= 0) q -= s[y * W + x - r - 1]; if (x >= 0) o[y * W + x] = q / (2 * r + 1); } }
  for (let x = 0; x < W; x++) { let q = 0; for (let y = -r; y < H; y++) { if (y + r < H) q += o[(y + r) * W + x]; if (y - r - 1 >= 0) q -= o[(y - r - 1) * W + x]; if (y >= 0) b[y * W + x] = q / (2 * r + 1); } } } return b; }
