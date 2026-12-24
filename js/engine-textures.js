// Two small textures made at start-up: the hairs of the brush and the weave of the linen. No image files.

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// tileable value noise on a coarse lattice, smooth interpolation
function lattice(w, h, nx, ny, r) {
  const g = new Float32Array(nx * ny); for (let i = 0; i < g.length; i++) g[i] = r();
  const o = new Float32Array(w * h), f = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < h; y++) { const v = y / h * ny, y0 = v | 0, fy = f(v - y0), a = (y0 % ny) * nx, b = ((y0 + 1) % ny) * nx;
    for (let x = 0; x < w; x++) { const u = x / w * nx, x0 = u | 0, fx = f(u - x0), c = x0 % nx, d = (x0 + 1) % nx;
      o[y * w + x] = (g[a + c] * (1 - fx) + g[a + d] * fx) * (1 - fy) + (g[b + c] * (1 - fx) + g[b + d] * fx) * fy; } }
  return o;
}
// replace values by their rank: afterwards every threshold p covers exactly a share p of the surface
function equalise(a) {
  const B = 4096, h = new Uint32Array(B); let lo = Infinity, hi = -Infinity;
  for (const v of a) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const k = (B - 1) / (hi - lo || 1); for (let i = 0; i < a.length; i++) h[((a[i] - lo) * k) | 0]++;
  const c = new Float32Array(B); let s = 0; for (let i = 0; i < B; i++) { c[i] = (s + h[i] * .5) / a.length; s += h[i]; }
  for (let i = 0; i < a.length; i++) a[i] = c[((a[i] - lo) * k) | 0];
  return a;
}
const u8 = (v) => v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + .5) | 0;

// x runs along the stroke, y across the hairs. r hair height · g slope across · b soft wander of the edge · a which hairs run dry first
export function bristles() {
  const W = 256, H = 256, r = rng(1887), hair = new Float32Array(W * H), out = new Uint8Array(W * H * 4);
  const a = lattice(W, H, 3, 52, r), b = lattice(W, H, 7, 88, r), c = lattice(W, H, 40, 120, r), d = lattice(W, H, 2, 17, r);
  for (let i = 0; i < hair.length; i++) hair[i] = a[i] * .50 + b[i] * .30 + c[i] * .10 + d[i] * .22;
  equalise(hair);
  const edge = lattice(W, H, 26, 5, r), e2 = lattice(W, H, 60, 11, r), dry = equalise(lattice(W, H, 2, 60, r).map((v, i) => v * .65 + b[i] * .35));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, up = hair[((y + H - 1) % H) * W + x], dn = hair[((y + 1) % H) * W + x];
    out[i * 4] = u8(hair[i]); out[i * 4 + 1] = u8(.5 + (dn - up) * .9 * -1); out[i * 4 + 2] = u8(edge[i] * .6 + e2[i] * .4); out[i * 4 + 3] = u8(dry[i]); }
  return { W, H, data: out };
}

// plain weave, 64 x 64 threads, every thread a little different. r height by rank (chalk catches high first) · gb slope · a shade
export function linen() {
  const n = 64, px = 8, S = n * px, r = rng(1964), h = new Float32Array(S * S), out = new Uint8Array(S * S * 4);
  const wob = (k) => { const o = []; for (let i = 0; i < n; i++) o.push({ w: .80 + .42 * r(), z: (r() - .5) * .34, o: (r() - .5) * .30, f: 1 + (r() * 3 | 0), p: r() * 6.283, s: r() < .10 ? .35 : 0, q: r() * 6.283 }); return o; };
  const warp = wob(), weft = wob(), fib = lattice(S, S, 170, 170, r), blot = lattice(S, S, 9, 9, r);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const X = x / px, Y = y / px; let best = 0;
    for (let di = -1; di <= 1; di++) {                                        // the thread itself and its neighbours, for slightly wandering threads
      const i = ((X | 0) + di + n) % n, A = warp[i], ax = X - ((X | 0) + di) - .5 - A.o * Math.sin(Y / n * 6.283 * A.f + A.p) * .6, wa = A.w * (1 + A.s * Math.sin(Y / n * 6.283 + A.q)), pa = ax / (wa * .62);
      if (pa > -1 && pa < 1) { const over = .5 + .5 * Math.cos((Y - .5 + (i & 1)) * Math.PI); best = Math.max(best, Math.sqrt(1 - pa * pa) * (.62 + .30 * over + A.z * .5)); }
      const j = ((Y | 0) + di + n) % n, B = weft[j], ay = Y - ((Y | 0) + di) - .5 - B.o * Math.sin(X / n * 6.283 * B.f + B.p) * .6, wb = B.w * (1 + B.s * Math.sin(X / n * 6.283 + B.q)), pb = ay / (wb * .62);
      if (pb > -1 && pb < 1) { const over = .5 + .5 * Math.cos((X - .5 + (j & 1) + 1) * Math.PI); best = Math.max(best, Math.sqrt(1 - pb * pb) * (.62 + .30 * over + B.z * .5)); }
    }
    h[y * S + x] = best + (fib[y * S + x] - .5) * .16;
  }
  const raw = Float32Array.from(h), eq = equalise(h);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x, L = raw[y * S + (x + S - 1) % S], R = raw[y * S + (x + 1) % S], U = raw[((y + S - 1) % S) * S + x], D = raw[((y + 1) % S) * S + x];
    out[i * 4] = u8(eq[i]); out[i * 4 + 1] = u8(.5 + (L - R) * .8); out[i * 4 + 2] = u8(.5 + (U - D) * .8); out[i * 4 + 3] = u8(.5 + (raw[i] - .72) * .7 + (blot[i] - .5) * .25); }
  return { W: S, H: S, data: out, threads: n };
}
