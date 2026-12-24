// How every painted thing moves, on the beat. One function per picture.
// Matrices are [a, b, c, d, tx, ty] in picture units (height = 1, origin in the middle, y down).
const { sin, cos, abs, min, max, PI, hypot, floor, exp, atan2, pow } = Math;
export const clamp = (x, a = 0, b = 1) => min(b, max(a, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mix = (a, b, t) => a + (b - a) * t;
export const ease = t => { t = clamp(t); return t * t * t * (t * (6 * t - 15) + 10); };
export const out = t => 1 - pow(1 - clamp(t), 3);
export const I = () => [1, 0, 0, 1, 0, 0];
export const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
export const about = (px, py, rot = 0, sx = 1, sy = 1, dx = 0, dy = 0) => { const c = cos(rot), s = sin(rot), a = c * sx, b = s * sx, e = -s * sy, d = c * sy; return [a, b, e, d, px - a * px - e * py + dx, py - b * px - d * py + dy]; };
export const put = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const D = PI / 180, TAU = 2 * PI, h = n => { const x = sin(n * 127.1 + 311.7) * 43758.5453; return x - floor(x); };

/** Poses the 32 layers of one picture. `names` = scenes.json entry: { layerName: {id, parent, pivot, c: centre, e: half size} } */
export class Rig {
  constructor(names, orient) { this.names = names; this.o = orient; this.L = orient === 'L'; this.layers = Array.from({ length: 32 }, () => ({ m: I(), parent: I(), wave: [0, 0, 0, 0], gain: 1, alpha: 1, depth: 0, ordered: false })); this.land = new Float32Array(32).fill(1); }
  reset() { for (const l of this.layers) { l.m = I(); l.parent = I(); l.wave[1] = 0; l.gain = 1; l.alpha = 1; l.depth = 0; } this.land.fill(1); }
  set(name, { rot = 0, sx = 1, sy = 1, dx = 0, dy = 0, pivot, in: P } = {}) {
    const n = this.names[name]; if (!n) return I(); const l = this.layers[n.id], p = P || (n.parent && n.parent !== 'ground' && this.names[n.parent] ? this.layers[this.names[n.parent].id].m : I()), q = pivot || n.pivot;
    l.parent = p; l.m = mul(p, about(q[0], q[1], rot, sx, sy, dx, dy)); return l.m;
  }
  wave(name, angle, amp, k, speed) { const n = name === 0 ? { id: 0 } : this.names[name]; if (n) { const w = this.layers[n.id].wave; w[0] = angle; w[1] = amp; w[2] = k; w[3] = speed; } }
  id(name) { return this.names[name] ? this.names[name].id : -1; }
  pivot(name) { return this.names[name] ? this.names[name].pivot : [0, 0]; }
  /** where a painted thing is at this moment */
  at(name) { const n = this.names[name]; return n ? put(this.layers[n.id].m, ...(n.c || n.pivot)) : [0, 0]; }
}

/** Things read off the score once. */
export function readScore(cue) {
  const on = []; for (const [t, key, vel] of cue.notes) { const l = on[on.length - 1]; if (l && t - l.t < .045) { l.hi = max(l.hi, key); l.vel = max(l.vel, vel); } else on.push({ t, hi: key, vel }); }
  const cum = []; let q = 0; for (const [, , v] of cue.notes) cum.push(q += v / 90);
  const top = []; let last = -9; for (const c of on) if (c.hi >= 36 && c.t - last > .15) { top.push(c); last = c.t; }
  return { on, top, cum, N: cue.notes, dur: cue.duration, marks: cue.marks };
}
export const find = (a, t) => { let l = 0, r = a.length; while (l < r) { const m = (l + r) >> 1; if ((a[m].t ?? a[m]) <= t) l = m + 1; else r = m; } return l - 1; };
/** -1..1, turning at every note of the melody, like a bow */
export const bow = (S, t) => { const i = find(S.top, t); if (i < 0) return -1; const a = S.top[i].t, b = i + 1 < S.top.length ? S.top[i + 1].t : a + .5, u = clamp((t - a) / min(b - a, .7)); return (i & 1 ? 1 : -1) * cos(PI * u); };
export const hit = (list, t, fall = .22) => { const i = find(list, t); return i < 0 ? 0 : exp(-(t - list[i].t) / fall) * clamp(list[i].vel / 90, .3, 1.2); };
/** how much music has passed (velocity-weighted notes) */
export const flow = (S, t) => { let l = 0, r = S.N.length; while (l < r) { const m = (l + r) >> 1; if (S.N[m][0] <= t) l = m + 1; else r = m; } if (!l) return 0; const a = S.N[l - 1][0], b = l < S.N.length ? S.N[l][0] : a + 1; return S.cum[l - 1] + (l < S.N.length ? (S.cum[l] - S.cum[l - 1]) * clamp((t - a) / max(b - a, .01)) : 0); };
/** a jump: 0 on the ground, 1 at the top; x = where in the jump (0..1) */
const hop = x => 4 * x * (1 - x), fr = x => x - floor(x);
/** walks from place to place, one jump per count */
const places = (list, x) => { const i = floor(x), f = ease(fr(x) * 1.25), a = list[((i % list.length) + list.length) % list.length], b = list[(((i + 1) % list.length) + list.length) % list.length]; return [mix(a[0], b[0], f), mix(a[1], b[1], f), hop(clamp(fr(x) * 1.25))]; };
const along = (pts, x) => { let i = 0; while (i < pts.length - 2 && x > pts[i + 1][0]) i++; const [a, b] = [pts[i], pts[i + 1]]; return mix(a[1], b[1], (x - a[0]) / (b[0] - a[0])); };

// c = { t: s since the section began (negative while its strokes are still arriving), u: share of the section, T: wall seconds, b: beats since the section began, S, abs: show time, hit: 0..1 last accent, loud, arr: s since `arrive` }
export const MOVES = [
  // white: noise slams into a snowfield; two friends run in and take off
  (r, c) => {
    const { t, T, b, u, hit } = c, L = r.L, run = b * 2, s = (floor(run) & 1 ? -1 : 1) * cos(PI * fr(run)), s2 = (floor(run + .5) & 1 ? -1 : 1) * cos(PI * fr(run + .5)), x = L ? mix(-.42, 1.02, clamp(u)) : mix(-.30, .40, clamp(u)), fly = smooth(.62, 1, u), y = (L ? -.13 : -.06) * clamp(u) - (L ? .24 : .20) * fly;
    r.set('tall', { rot: (5 * s - 16 * fly + 6) * D, dx: x, dy: y - .030 * abs(sin(PI * fr(run))) * (1 + fly) }); r.set('tallBack', { rot: 46 * D * s }); r.set('tallFront', { rot: -46 * D * s });
    r.set('small', { rot: (7 * s2 - 18 * fly + 6) * D, dx: x + .03 * sin(T * 3), dy: y - .036 * abs(sin(PI * fr(run + .5))) * (1 + fly) }); r.set('smallBack', { rot: 50 * D * s2 }); r.set('smallFront', { rot: -50 * D * s2 }); r.set('scarf', { rot: (-20 + 14 * s2) * D }); r.wave('scarf', PI / 2, .020, 46, 14);
    r.set('birch', { rot: (9 * sin(PI * b) + 4 * hit) * D });
    const bi = r.id('bird'), fx = L ? mix(-.85, .95, clamp(u * 1.15 - .05)) : mix(-.40, .45, clamp(u * 1.15 - .05)); r.layers[bi].parent = about(0, 0, 0, 1, 1, fx, .05 * sin(T * 4)); r.layers[bi].m = mul(r.layers[bi].parent, about(...r.pivot('bird'), 30 * sin(TAU * b) * D, 1, 1 + .35 * sin(TAU * b)));
    r.set('house', { rot: (26 * sin(PI * b) + 360 * ease((u - .52) / .16)) * D, dy: .02 * abs(sin(PI * b)) });
    const l = smooth(.02, 1.15, t); r.land.fill(1); for (let i = 0; i < 30; i++) r.land[i] = l; r.land[31] = 1; r.land[30] = 1; const pr = r.id('prints'); r.layers[pr].ordered = true; r.land[pr] = u >= .5 ? 1 : clamp((x - (L ? -.42 : -.30)) / (L ? .45 : .32)); for (const nm of ['tall', 'tallBack', 'tallFront', 'small', 'smallBack', 'smallFront', 'scarf']) r.land[r.id(nm)] = smooth(0, .8, t);
  },
  // blue: he bows every note of the run and leaps from roof to roof, the town dances
  (r, c) => {
    const { t, T, b, S, abs: at, hit, loud } = c, L = r.L, bw = bow(S, at), ax = L ? [.461, -.887] : [.782, -.623], k = L ? .052 : .028, fit = L ? .84 : .92, roofs = L ? [[0, 0], [.34, -.02], [.62, -.09], [.22, .02]] : [[0, 0], [.13, -.03], [.20, -.09], [.05, -.01]], [px, py, up] = places(roofs, t < 0 ? 0 : b / 4), dir = sin(TAU * b / 4);
    r.set('fiddler', { sx: fit, sy: fit * (1 - .05 * hit), rot: (5 * sin(PI * b) - 12 * up * (dir > 0 ? 1 : -1)) * D, dx: px, dy: py - (L ? .15 : .12) * up });
    r.set('head', { rot: (9 * sin(PI * b + 1) - 5 * loud) * D }); r.set('bowArm', { dx: ax[0] * bw * k, dy: ax[1] * bw * k, rot: 4 * D * bw }); r.set('leg', { rot: (10 * sin(PI * b) - 22 * up) * D }); r.set('coat', { rot: (8 * sin(PI * b + 2) + 16 * up) * D }); r.wave('coat', PI / 2, .012, 17, 8);
    r.set('houseUp', { rot: 13 * D * sin(PI * b) }); r.set('cow', { sy: 1 + .07 * sin(PI * b), sx: 1 - .02 * sin(PI * b) }); r.wave(0, PI / 2, .0045 + .009 * hit, 7, 9);
  },
  // green: left as Jack liked it. As the tension grows the pages turn around the lamp; when it resolves everything comes to rest
  (r, c) => {
    const { t, T, S, loud } = c, L = r.L, cl = S.marks.climax - c.abs + t, re = S.marks.arrive - c.abs + t;
    const storm = smooth(.5, cl, t) * (1 - smooth(re - 1.2, re + 1.6, t)), q = flow(S, c.abs) - flow(S, c.abs - t), still = 1 - smooth(re - .5, re + 2, t) * .85;
    r.set('goat', { rot: (.9 * sin(T * .43)) * D * still }); const read = sin(T * .55), nod = smooth(re - .2, re + .5, t) * (1 - smooth(re + .5, re + 1.4, t));
    r.set('goatHead', { rot: (1.6 * read + .8 * sin(T * 1.9) * .3 - 1.6 * storm + 6 * nod) * D * (L ? 1 : .9) }); r.set('beard', { rot: 3 * D * sin(T * 1.4) }); r.wave('beard', 0, .004, 60, 3);
    const fl = T * (2.4 + 2.2 * storm); r.set('clock', { rot: (4 * sin(T * .6) + 5 * storm * sin(q * .11)) * D, dx: .018 * sin(T * .37), dy: .014 * sin(fl * .5) - .02 * storm });
    r.set('wingL', { rot: (16 * sin(fl)) * D }); r.set('wingR', { rot: (-16 * sin(fl)) * D }); r.set('pendulum', { rot: 11 * D * sin(T * PI * .8) });
    r.set('man', { rot: .35 * D * sin(T * .5) }); r.set('manHead', { rot: (1.6 * sin(T * .47) - 2 * storm + 3 * smooth(re - .5, re + 1.5, t)) * D });
    const wr = hit(S.on, c.abs, .3); r.set('hand', { dx: .0045 * sin(T * 9.1) * wr * still, dy: .003 * sin(T * 13.7) * wr * still, rot: 1.2 * D * sin(T * 7.3) * wr * still });
    r.set('table', {}); r.set('flame', { sy: 1 + .10 * sin(T * 9) * .6 + .22 * loud, sx: 1 + .05 * sin(T * 13), rot: 3 * D * sin(T * 5.1) });
    // the pages turn on ellipses that fit the frame; at rest every page is exactly where it was painted
    const cx = L ? .05 : 0, cy = L ? .02 : -.05, A = L ? .63 : .235, B = L ? .40 : .43;
    for (let i = 0; i < 17; i++) {
      const nm = 'page' + (i < 10 ? '0' + i : i), n = r.names[nm]; if (!n) continue; const x = n.pivot[0] - cx, y = n.pivot[1] - cy, a = h(i), b = h(i + 40), d = hypot(x, y), ea = max(min(d, A), abs(x)), eb = max(min(d, B), abs(y)), ph = atan2(y / eb, x / ea), rho = hypot(x / ea, y / eb);
      const th = storm * (.30 * sin(q * .035 + a * TAU) + q * .0085 * (.75 + .5 * b)), px = rho * ea * cos(ph + th), py = rho * eb * sin(ph + th), s = .5 + .9 * storm;
      r.set(nm, { rot: (7 + 18 * storm) * D * sin(T * (.7 + .5 * a) * s + b * TAU) + .55 * sin(th), sy: 1 + .16 * sin(T * (1.3 + a) * s + a * 9) * still, dx: px - x + .012 * s * sin(T * (.5 + .4 * b) + a * TAU), dy: py - y + .016 * s * cos(T * (.43 + .4 * a) + b * TAU) });
    }
  },
  // red: he really walks the rope, a step to the beat, and turns a somersault near the end
  (r, c) => {
    const { t, T, b, u, hit, loud } = c, L = r.L, foot = r.pivot('walker'), rope = L ? [[-.60, .205], [-.375, .217], [-.192, .211], [-.03, .182], [.15, .122], [.30, .055], [.45, -.05], [.60, -.178]] : [[-.215, .167], [-.17, .158], [-.103, .139], [.008, .078], [.097, -.011], [.163, -.133], [.217, -.261]];
    const X = L ? mix(-.40, .10, clamp(u * 1.05)) : mix(-.12, .055, clamp(u * 1.05)), Y = along(rope, X), step = b, st = sin(PI * step), flip = ease((u - .70) / .13), jump = hop(clamp((u - .70) / .13)), wob = 7 * sin(PI * b * .5) + 3 * sin(T * 5), k = L ? .92 : .95;
    r.set('walker', { sx: k, sy: k * (1 - .03 * hit), rot: (wob + 360 * flip) * D, dx: X - foot[0], dy: Y - foot[1] - .016 * abs(st) - .20 * jump, pivot: jump > 0 ? [foot[0], foot[1] - (L ? .30 : .19)] : foot });
    r.set('arms', { rot: -1.7 * wob * D }); r.set('legUp', { rot: (26 * sin(PI * b + 1) - 6) * D }); r.set('walkerHead', { rot: -.9 * wob * D }); r.set('book', { in: r.layers[r.id('walkerHead')].m, rot: -1.2 * wob * D, dy: -.010 * hit - .06 * jump });
    r.set('faller', { rot: 90 * b * D, dy: .05 * sin(PI * b * .5), dx: .02 * sin(T * 3) }); const o = r.at('faller'), R = L ? .15 : .085; for (let i = 1; i <= 3; i++) { const [x, y] = r.pivot('sun' + i), a = PI * b * .5 + i * TAU / 3; r.set('sun' + i, { dx: o[0] + R * cos(a) - x, dy: o[1] + R * sin(a) - y, sx: 1.2 + .4 * hit, sy: 1.2 + .4 * hit }); }
    r.set('rider', { dx: (L ? .17 : .03) * sin(PI * b * .25), dy: (L ? -.085 : -.02) * sin(PI * b * .25) - .035 * abs(sin(PI * b)), rot: 11 * D * sin(PI * b + .6) }); r.set('rooster', { rot: 6 * D * sin(PI * b), dy: -.030 * abs(sin(PI * b)) }); r.set('drumArm', { rot: (-46 + 60 * exp(-fr(b * 2) * 3.2)) * D });
    r.set('crowd', {}); r.wave('crowd', PI / 2, .014 + .012 * hit, 9, 10); r.wave(0, PI / 2, .002 + .005 * hit, 8, 9);
  },
  // yellow: a gallop, one stride to the beat, and three great leaps
  (r, c) => {
    const { t, T, b, u, hit } = c, L = r.L, ph = b * TAU, lp = b < 0 ? 0 : b / 8, jump = hop(clamp(fr(lp) * 2.2)), tilt = -11 * sin(TAU * clamp(fr(lp) * 2.2)) * (fr(lp) < .4546 ? 1 : 0), dir = L ? [1, 0] : [.45, -.89], rush = L ? .10 * sin(PI * b / 8) : .03 * sin(PI * b / 8);
    const air = L ? about(0, .05, tilt * D * .55, .90, .90, rush, .035 - .085 * jump) : about(-.05, .1, tilt * D * .5, .95, .95, rush * .5, .02 - .055 * jump);
    r.set('horse', { in: air, rot: 4.5 * D * sin(ph + .5), dx: dir[0] * .022 * sin(ph), dy: -.024 * cos(ph) * (L ? 1 : .6) }); r.set('horseHead', { rot: 9 * D * sin(ph + 1.5) }); r.set('mane', { rot: 5 * D * sin(ph) }); r.wave('mane', L ? PI / 2 : .5, L ? .024 : .016, 15, 15);
    r.set('foreHigh', { rot: 24 * D * sin(ph + 2.2) }); r.set('foreLow', { rot: 26 * D * sin(ph + 1.3) }); r.set('hind', { rot: 20 * D * sin(ph + 4.0) }); r.set('tail', { rot: 14 * D * sin(ph * .5 + 1) }); r.wave('tail', L ? PI / 2 : .4, L ? .022 : .014, 17, 14);
    const hp = r.layers[r.id('horse')].m; r.set('herd', { in: hp, dx: (L ? .055 : .024) * sin(ph * .5) * dir[0], dy: (L ? .055 : .040) * sin(ph * .5) * dir[1] - .014 * abs(sin(ph)) }); r.wave('herd', L ? PI / 2 : .4, .010, 30, 16);
    r.set('sleigh', { in: air, rot: 9 * D * sin(ph * .5 - .9), dx: dir[0] * .02 * sin(ph - .8), dy: .026 * cos(ph - .9) }); r.set('point', { rot: 14 * D * sin(ph * .5) }); const hat = hop(clamp(fr(b / 4 + .5) * 1.4)); r.set('hat', { rot: (-60 * hat) * D, dy: -.095 * hat }); for (let i = 1; i <= 3; i++) r.set('bell' + i, { rot: 42 * D * sin(ph + i * 1.9) });
    const re = r.id('reins'); if (re >= 0) { r.layers[re].m = hp; r.layers[re].parent = r.layers[r.id('sleigh')].m; r.wave('reins', PI / 2, .010, 14, 12); }
    const toss = fr(b / 8 + .3); r.set('bouquet', { rot: 720 * D * toss, dy: -(L ? .22 : .20) * hop(toss) + .05 }); r.set('town', {}); r.wave(0, PI / 2, .002 + .006 * hit, 6, 10);
  },
  // all: the wheel, thrown hard on the first chord, comes to rest upright on the last
  (r, c) => {
    const { T, hit } = c, P = ['petalWhite', 'petalBlue', 'petalGreen', 'petalRed', 'petalYellow'], s = (c.s || 1) * (1 + .035 * hit), at = { dx: c.dx || 0, dy: c.dy || 0, sx: s, sy: s }, w = r.set('wheel', { rot: c.turn || 0, ...at });
    for (let i = 0; i < 5; i++) { const n = r.names[P[i]]; if (!n) continue; const l = r.layers[n.id], b = c.petal ? c.petal[i] : 1, q = 1 + .06 * max(0, b - .9); l.parent = w; l.m = mul(w, about(n.pivot[0], n.pivot[1], 0, q, q)); l.gain = b; }
    r.set('lamp', { rot: 4 * D * sin(T * 2), dx: at.dx, dy: at.dy, sx: s * (1 + .25 * hit), sy: s * (1 + .25 * hit) });
  },
];
