// How every painted thing moves. One function per picture. Nothing here loops for its own sake: each motion listens to something in the music.
// Matrices are [a, b, c, d, tx, ty] in picture units (height = 1, origin in the middle, y down).
const { sin, cos, abs, min, max, PI, hypot, floor, exp, atan2 } = Math;
export const clamp = (x, a = 0, b = 1) => min(b, max(a, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mix = (a, b, t) => a + (b - a) * t;
export const ease = t => { t = clamp(t); return t * t * t * (t * (6 * t - 15) + 10); };
export const spring = t => t <= 0 ? 0 : 1 - exp(-7 * t) * cos(9 * t);
export const I = () => [1, 0, 0, 1, 0, 0];
export const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
export const about = (px, py, rot = 0, sx = 1, sy = 1, dx = 0, dy = 0) => {
  const c = cos(rot), s = sin(rot), a = c * sx, b = s * sx, e = -s * sy, d = c * sy;
  return [a, b, e, d, px - a * px - e * py + dx, py - b * px - d * py + dy];
};
const D = PI / 180, TAU = 2 * PI;
const h = n => { const x = sin(n * 127.1 + 311.7) * 43758.5453; return x - floor(x); };

/** Poses the 32 layers of one picture. `names` = scenes.json entry: { layerName: {id, parent, pivot, count} } */
export class Rig {
  constructor(names, orient) {
    this.names = names; this.o = orient; this.L = orient === 'L';
    this.layers = Array.from({ length: 32 }, () => ({ m: I(), parent: I(), wave: [0, 0, 0, 0], gain: 1, alpha: 1, depth: 0, ordered: false }));
    this.land = new Float32Array(32).fill(1);
  }
  reset() { for (const l of this.layers) { l.m = I(); l.parent = I(); l.wave[1] = 0; l.gain = 1; l.alpha = 1; l.depth = 0; } this.land.fill(1); }
  /** pose a layer: rotation (rad), scale and shift about its own pivot, inside its parent */
  set(name, { rot = 0, sx = 1, sy = 1, dx = 0, dy = 0, pivot, in: P } = {}) {
    const n = this.names[name]; if (!n) return I();
    const l = this.layers[n.id], p = P || (n.parent && n.parent !== 'ground' && this.names[n.parent] ? this.layers[this.names[n.parent].id].m : I()), q = pivot || n.pivot;
    l.parent = p; l.m = mul(p, about(q[0], q[1], rot, sx, sy, dx, dy)); return l.m;
  }
  wave(name, angle, amp, k, speed) { const n = this.names[name]; if (n) { const w = this.layers[n.id].wave; w[0] = angle; w[1] = amp; w[2] = k; w[3] = speed; } }
  id(name) { return this.names[name] ? this.names[name].id : -1; }
  pivot(name) { return this.names[name] ? this.names[name].pivot : [0, 0]; }
  at(name) { const n = this.names[name]; if (!n) return [0, 0]; const m = this.layers[n.id].m, [x, y] = n.pivot; return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; }
}

/** Things read off the score once per cue, so that motion can be exact. */
export function readScore(cue) {
  const N = cue.notes, on = [];                                   // clusters of notes struck together
  for (const [t, key, vel, dur] of N) { const l = on[on.length - 1]; if (l && t - l.t < .045) { l.hi = max(l.hi, key); l.lo = min(l.lo, key); l.vel = max(l.vel, vel); l.n++; } else on.push({ t, hi: key, lo: key, vel, dur, n: 1 }); }
  const top = []; let last = -9;                                   // the singing line: highest note of each cluster, not faster than a bow can turn
  for (const c of on) if (c.hi >= 39 && c.t - last > .14) { top.push(c); last = c.t; }
  const low = []; last = -9; for (const c of on) if (c.lo < 40 && c.t - last > .10) { low.push(c); last = c.t; }
  const cum = []; let e = 0; for (const [t, , v] of N) { e += v / 90; cum.push(e); }
  return { on, top, low, N, cum, dur: cue.duration, marks: cue.marks || {} };
}
const find = (a, t) => { let l = 0, r = a.length; while (l < r) { const m = (l + r) >> 1; if (a[m].t <= t) l = m + 1; else r = m; } return l - 1; };
/** -1..1, turning at every note of the melody, like a bow */
export const bow = (S, t) => { const i = find(S.top, t); if (i < 0) return -1; const a = S.top[i].t, b = i + 1 < S.top.length ? S.top[i + 1].t : a + 1.6, u = clamp((t - a) / max(.18, min(b - a, 1.8))); return (i & 1 ? -1 : 1) * (1 - 2 * (.5 - .5 * cos(PI * u))) * -1; };
export const contour = (S, t) => { const i = find(S.top, t); if (i < 0) return .5; const a = S.top[i], b = S.top[min(i + 1, S.top.length - 1)], u = b.t > a.t ? smooth(a.t, min(b.t, a.t + .35), t) : 0; return clamp((mix(i ? S.top[i - 1].hi : a.hi, a.hi, clamp((t - a.t) / .12)) * (1 - u * 0) - 39) / 40); };
/** 1 at the strike, falling */
export const hit = (list, t, fall = .22) => { const i = find(list, t); return i < 0 ? 0 : exp(-(t - list[i].t) / fall) * clamp(list[i].vel / 90, .3, 1.2); };
/** counts strikes smoothly: 0,1,2… each step eased */
export const count = (list, t, over = .3) => { const i = find(list, t); return i < 0 ? 0 : i + ease((t - list[i].t) / min(over, i + 1 < list.length ? max(.08, list[i + 1].t - list[i].t) : over)); };
/** how much music has passed (velocity-weighted notes), for motion that runs faster when the music does */
export const flow = (S, t) => { let l = 0, r = S.N.length; while (l < r) { const m = (l + r) >> 1; if (S.N[m][0] <= t) l = m + 1; else r = m; } if (!l) return 0; const a = S.N[l - 1][0], b = l < S.N.length ? S.N[l][0] : a + 1; return S.cum[l - 1] + (l < S.N.length ? (S.cum[l] - S.cum[l - 1]) * clamp((t - a) / max(b - a, .01)) : 0); };

// c = { t: seconds into the cue, T: wall seconds, S: readScore(cue) or null, loud: 0..1 smoothed, on: 0..1 how present this picture is, calm: reduced motion }
// where the small horses run while they are out
const SKY = { L: [[.05, .10], [.32, .05], [.66, .03], [.52, .20], [.25, .25], [-.03, .29], [-.27, .10], [-.09, -.36]], P: [[.20, -.11], [.185, .055], [-.20, -.40], [-.215, -.255], [.205, .325], [-.005, .365], [-.215, .05], [.10, .40]] };
export const MOVES = [
  // 0 · white · Debussy: every footstep figure in the left hand is a step
  (r, c) => {
    const { t, T, S } = c, steps = S ? (S.marks.steps || S.low.map(l => l.t)).map(x => ({ t: x, vel: 70 })) : [], n = max(1, steps.length), L = r.L;
    const p = S ? count(steps, t, .75) : n, f = p - floor(p), u = clamp(p / n), way = L ? [.52, -.175] : [.30, -.085], ox = -(1 - u) * way[0], oy = -(1 - u) * way[1];
    const lift = -.0055 * sin(PI * f), sw = (floor(p) & 1 ? -1 : 1) * cos(PI * f), rest = u >= 1 ? 1 : 0, a = 15 * D * (1 - rest);
    r.set('tall', { rot: 1.2 * D * sw, dx: ox, dy: oy + lift }); r.set('tallBack', { rot: a * sw }); r.set('tallFront', { rot: -a * sw });
    const g = max(0, p - .35), fg = g - floor(g), sg = (floor(g) & 1 ? -1 : 1) * cos(PI * fg), ug = clamp(g / n);
    r.set('small', { rot: 1.5 * D * sg, dx: -(1 - ug) * way[0], dy: -(1 - ug) * way[1] - .006 * sin(PI * fg) }); r.set('smallBack', { rot: a * sg }); r.set('smallFront', { rot: -a * sg });
    r.set('scarf', { rot: 4 * D * sin(T * 1.3) }); r.wave('scarf', PI / 2, .010, 46, 5.2);
    r.set('birch', { rot: (1.1 * sin(T * .7) + .7 * sin(T * 1.63)) * D });
    r.set('bird', {}); const b = r.id('bird'); r.layers[b].parent = about(0, 0, 0, 1, 1, .05 * sin(T * .11) + .02, .012 * sin(T * .5)); r.layers[b].m = mul(r.layers[b].parent, about(...r.pivot('bird'), (6 * sin(T * 1.15) - 2) * D, 1, 1 + .10 * sin(T * 1.15)));
    r.set('house', { rot: 3 * D * sin(T * .62), dy: .006 * sin(T * .4) });
    if (S) { const enter = L ? .13 : .06; r.land[0] = smooth(0, 15, t) * 1.0; r.land[r.id('prints')] = clamp((u - enter) / (1 - enter) * 1.02 - .02); r.land[r.id('birch')] = smooth(9, 17, t); r.land[r.id('bird')] = smooth(15, 23, t); r.land[r.id('house')] = smooth(19, 27, t); }
    r.layers[r.id('prints')].ordered = true;
  },
  // 1 · blue · Mozart: the bow turns with every note of the melody, the head follows the line up and down
  (r, c) => {
    const { t, T, S, loud } = c, L = r.L, b = S ? bow(S, t) : sin(T * .5), up = S ? contour(S, t) : .5, ax = L ? [.461, -.887] : [.782, -.623], k = L ? .040 : .021;
    const fit = L ? .93 : 1; r.set('fiddler', { sx: fit, sy: fit, rot: (1.5 * sin(T * .55) + 1.1 * b * .4 - 1.0 * (up - .5)) * D, dy: -.004 * loud });
    r.set('head', { rot: (-5 * (up - .45) + 1.2 * sin(T * .8)) * D });
    r.set('bowArm', { dx: ax[0] * b * k, dy: ax[1] * b * k, rot: 1.2 * D * b });
    r.set('leg', { rot: (2.6 * sin(T * .55 + 1) - 2.2 * loud) * D });
    r.set('coat', { rot: 1.6 * D * sin(T * .9 + 2) }); r.wave('coat', PI / 2, .006, 17, 1.6);
    r.set('houseUp', { rot: 4 * D * sin(T * .71) }); r.set('cow', { sy: 1 + .016 * sin(T * .9), sx: 1 + .004 * sin(T * .9) });
  },
  // 2 · green · Wagner: as the tension grows the pages lift and turn around the lamp; when it resolves everything comes to rest
  (r, c) => {
    const { t, T, S, loud } = c, L = r.L, m = S ? S.marks : {}, cl = m.climax ?? 1e9, re = m.resolve ?? 1e9;
    const storm = S ? smooth(4, cl, t) * (1 - smooth(re - 1.5, re + 2.5, t)) : .15, q = S ? flow(S, t) : T * 2, still = 1 - smooth(re - .5, re + 2, t) * .85;
    r.set('goat', { rot: (.9 * sin(T * .43)) * D * still }); const read = sin(T * .55), nod = smooth(re - .2, re + .5, t) * (1 - smooth(re + .5, re + 1.4, t));
    r.set('goatHead', { rot: (1.6 * read + .8 * sin(T * 1.9) * .3 - 1.6 * storm + 6 * nod) * D * (L ? 1 : .9) }); r.set('beard', { rot: 3 * D * sin(T * 1.4) }); r.wave('beard', 0, .004, 60, 3);
    const fl = T * (2.4 + 2.2 * storm); r.set('clock', { rot: (4 * sin(T * .6) + 5 * storm * sin(q * .11)) * D, dx: .018 * sin(T * .37), dy: .014 * sin(fl * .5) - .02 * storm });
    r.set('wingL', { rot: (16 * sin(fl)) * D }); r.set('wingR', { rot: (-16 * sin(fl)) * D }); r.set('pendulum', { rot: 11 * D * sin(T * PI * .8) });
    r.set('man', { rot: .35 * D * sin(T * .5) }); r.set('manHead', { rot: (1.6 * sin(T * .47) - 2 * storm + 3 * smooth(re - .5, re + 1.5, t)) * D });
    const wr = S ? hit(S.on, t, .3) : .4; r.set('hand', { dx: .0045 * sin(T * 9.1) * wr * still, dy: .003 * sin(T * 13.7) * wr * still, rot: 1.2 * D * sin(T * 7.3) * wr * still });
    r.set('table', {}); r.set('flame', { sy: 1 + .10 * sin(T * 9) * .6 + .22 * loud, sx: 1 + .05 * sin(T * 13), rot: 3 * D * sin(T * 5.1) });
    // the pages turn on ellipses that fit the frame; at rest every page is exactly where it was painted
    const cx = L ? .05 : 0, cy = L ? .02 : -.05, A = L ? .63 : .235, B = L ? .40 : .43;
    for (let i = 0; i < 17; i++) {
      const nm = 'page' + (i < 10 ? '0' + i : i), n = r.names[nm]; if (!n) continue; const x = n.pivot[0] - cx, y = n.pivot[1] - cy, a = h(i), b = h(i + 40), d = hypot(x, y), ea = max(min(d, A), abs(x)), eb = max(min(d, B), abs(y)), ph = atan2(y / eb, x / ea), rho = hypot(x / ea, y / eb);
      const th = storm * (.30 * sin(q * .035 + a * TAU) + q * .0085 * (.75 + .5 * b)), px = rho * ea * cos(ph + th), py = rho * eb * sin(ph + th), s = .5 + .9 * storm;
      r.set(nm, { rot: (7 + 18 * storm) * D * sin(T * (.7 + .5 * a) * s + b * TAU) + .55 * sin(th), sy: 1 + .16 * sin(T * (1.3 + a) * s + a * 9) * still, dx: px - x + .012 * s * sin(T * (.5 + .4 * b) + a * TAU), dy: py - y + .016 * s * cos(T * (.43 + .4 * a) + b * TAU) });
    }
  },
  // 3 · red · Bizet: the rooster drums the bass, the suns are juggled by the notes, the walker's wobble grows with the tempo, and he does not fall
  (r, c) => {
    const { t, T, S, loud } = c, L = r.L, q = S ? flow(S, t) : T * 3, e = S ? S.marks.end ?? S.dur : 1e9, wild = S ? smooth(6, e - 4, t) : .2, done = smooth(e - .1, e + .5, t), beat = S ? count(S.low, t, .16) : T * 2, k = 1 - done;
    const wob = (1.2 + 2.6 * wild) * sin(q * (.10)) * k + .5 * sin(T * 1.1) * k; r.set('walker', { rot: wob * D });
    r.set('arms', { rot: (-1.9 * wob + .8 * sin(T * .9) * k) * D }); r.set('legUp', { rot: (7 * sin(q * .10 + 1.1) * k - 2) * D }); r.set('walkerHead', { rot: -.7 * wob * D }); r.set('book', { in: r.layers[r.id('walkerHead')].m, rot: -.9 * wob * D, dy: -.004 * k * hit(S ? S.on : [], t, .12) });
    r.set('faller', { rot: (T * 9 + q * 1.6) * D * k + (9 * done) * D * 0, dy: .012 * sin(q * .2) });
    const orb = q * .16, cx = (r.pivot('sun1')[0] + r.pivot('sun2')[0] + r.pivot('sun3')[0]) / 3, cy = (r.pivot('sun1')[1] + r.pivot('sun2')[1] + r.pivot('sun3')[1]) / 3, R = L ? .075 : .05;
    for (let i = 1; i <= 3; i++) { const [x, y] = r.pivot('sun' + i), a = orb + i * TAU / 3, m = smooth(0, 3, t) * (S ? 1 : 0); r.set('sun' + i, { dx: m * (cx + R * cos(a) * 1.25 - x), dy: m * (cy + R * sin(a) * 1.05 - y), rot: a * 2 }); }
    const ride = beat * .5; r.set('rider', { dx: (L ? .10 : .055) * sin(q * .022) * (L ? 1 : 1), dy: -(L ? .055 : .032) * sin(q * .022) * (L ? .62 : .35) - .010 * abs(sin(PI * ride)), rot: 4 * D * sin(PI * ride * 2 + .6) });
    r.set('rooster', { rot: 1.4 * D * sin(PI * beat), dy: -.004 * abs(sin(PI * beat)) }); r.set('drumArm', { rot: (S ? -26 + 34 * hit(S.low, t, .11) : -8) * D * k });
    r.set('crowd', {}); r.wave('crowd', PI / 2, .006 + .010 * loud, 9, 3.2 + 3 * wild);
  },
  // 4 · yellow · Tchaikovsky's troika: one stride of the horse per beat, the small horses run inside it, the bells ring when the bells come
  (r, c) => {
    const { t, T, S, loud } = c, L = r.L, beat = S ? c.beat : T * .8, ph = beat * TAU, leap = S ? smooth((S.marks.leap ?? 40) - .15, (S.marks.leap ?? 40) + 1.6, t) : 0, up0 = S ? smooth(S.marks.leap - .1, S.marks.leap + .55, t) * (1 - smooth(S.marks.leap + .6, S.marks.leap + 2.6, t)) : 0, g = .55 + .6 * loud + .38 * leap + .9 * up0, up = L ? 0 : 1, bells = S ? smooth((S.marks.bells ?? 8) - .2, (S.marks.bells ?? 8) + .6, t) : .3;
    const dir = L ? [1, 0] : [.45, -.89], sur = .018 * sin(ph), rise = -.014 * cos(ph * 1);
    const again = leap ? clamp((((beat - c.leapBar) % 4) + 4) % 4 / 1.3) : 0, jump = leap && beat > c.leapBar + 3 ? 4 * again * (1 - again) : 0, tilt = up0 + .75 * jump * cos(PI * again);
    const air = L ? about(-.45, .1, -5.5 * D * tilt, .95, .95, .012 * leap, .034 - .012 * up0 - .034 * jump) : about(-.2, .3, -4 * D * tilt, 1, 1, 0, -.010 * up0 - .026 * jump);                                  // the pair rides a little lower on the wide picture, so the town shows
    r.set('horse', { in: air, rot: 1.7 * D * g * sin(ph + .5), dx: dir[0] * sur - dir[1] * rise * 0, dy: dir[1] * sur + (L ? rise : rise * .5) });
    r.set('horseHead', { rot: 3.4 * D * g * sin(ph + 1.5) }); r.set('mane', { rot: 1.5 * D * sin(ph) }); r.wave('mane', L ? PI / 2 : .5, .013 * (L ? 1 : .7), 15, 6.5);
    r.set('foreHigh', { rot: 9 * D * g * sin(ph + 2.2) }); r.set('foreLow', { rot: 10 * D * g * sin(ph + 1.3) }); r.set('hind', { rot: 7 * D * g * sin(ph + 4.0) }); r.set('tail', { rot: 5 * D * sin(ph * .5 + 1) }); r.wave('tail', L ? PI / 2 : .4, .012 * (L ? 1 : .7), 17, 6);
    const hp = r.layers[r.id('horse')].m; const run = 1 + 1.9 * leap; r.set('herd', { in: hp, dx: (L ? .012 : .007) * run * sin(ph), dy: (L ? -.006 : -.011) * run * abs(sin(ph)) }); r.wave('herd', L ? PI / 2 : .4, .006, 30, 9);
    // a hundred horses: at the second phrase the small ones jump out of her, one to a bar, and run beside her through the sky; near the end they all run back in
    for (let i = 0; i < 8; i++) {
      const n = r.names['colt' + (i + 1)]; if (!n) break; const q = S && c.out ? smooth(0, 1.7, t - c.out[i]) * (1 - smooth(0, 1.3, t - c.back[i])) : 0, [sx, sy] = (L ? SKY.L : SKY.P)[i], [px, py] = n.pivot, k = ph + i * .8, fly = 4 * q * (1 - q), hop = S ? smooth(0, .5, t - S.marks.leap - i * .12) * (1 - smooth(.5, 1.5, t - S.marks.leap - i * .12)) : 0;
      const x = (sx - px) + (L ? .030 : .014) * sin(T * .55 + i * 2.1) + (L ? .06 : .02) * leap, y = (sy - py) + (L ? .016 : .012) * sin(T * .8 + i * 1.3), z = 1 + (L ? .55 : .36) * q, lift = (L ? .10 : .06) * (fly * (sy > py ? .55 : 1) + hop) * (q > 0);
      r.set('colt' + (i + 1), { in: hp.map((v, j) => mix(v, j === 0 || j === 3 ? 1 : 0, q)), rot: (3 + 4 * q) * D * sin(k) - 16 * D * fly * cos(PI * q) - 12 * D * hop, sx: z, sy: z, dx: x * q + (L ? .010 : .006) * run * sin(k) * (1 - .4 * q), dy: y * q - lift - (L ? .008 : .010) * (1 + q) * abs(sin(k)) });
    }
    r.set('sleigh', { in: air, rot: 2.4 * D * sin(ph - .9), dx: dir[0] * .010 * sin(ph - .8), dy: .010 * cos(ph - .9) + (L ? 0 : -.004 * sin(ph)) }); r.set('point', { rot: 3 * D * sin(T * 1.7) }); const hat = S ? smooth(S.dur * .62, S.dur * .66, t) * (1 - smooth(S.dur * .8, S.dur * .85, t)) : 0; r.set('hat', { rot: (2 * sin(T * 2.1) - 10 * hat) * D, dy: -.016 * hat });
    for (let i = 1; i <= 3; i++) r.set('bell' + i, { rot: (6 + 22 * bells) * D * sin(beat * TAU * 2 + i * 1.9) * (.4 + .6 * (S ? hit(S.on, t, .5) : .5)) });
    const re = r.id('reins'); if (re >= 0) { r.layers[re].m = hp; r.layers[re].parent = r.layers[r.id('sleigh')].m; r.wave('reins', PI / 2, .004, 14, 5); }
    const toss = S ? clamp((t - S.marks.leap) / 5.2) : 0, arc = 4 * toss * (1 - toss); r.set('bouquet', { rot: (T * 7 + 400 * ease(toss)) * D, dx: .02 * sin(T * .4), dy: .03 * sin(T * .31) - (L ? .10 : .13) * arc });   // thrown up at the leap, caught again r.set('town', { dx: -.004 * beat % 1 * 0 - .05 * sin(T * .05), dy: 0 });
  },
  // 5 · all colours · The Great Gate: the wheel turns, each great chord lights a petal, and everybody in it dances to the notes
  (r, c) => {
    const { t, T, turn } = c, L = r.L, P = ['petalWhite', 'petalBlue', 'petalGreen', 'petalRed', 'petalYellow'], at = { dx: c.dx || 0, dy: c.dy || 0, sx: c.s || 1, sy: c.s || 1 }, w = r.set('wheel', { rot: turn || 0, ...at }), gain = {};
    for (let i = 0; i < 5; i++) { const n = r.names[P[i]]; if (!n) continue; const l = r.layers[n.id], b = c.petal ? c.petal[i] : 1, s = 1 + .012 * (b - .6); l.parent = w; l.m = mul(w, about(n.pivot[0], n.pivot[1], 0, s, s)); l.gain = b; gain[P[i]] = b; }
    const k = c.step, f = k - floor(k), a = c.dance, s = a * sin(PI * k), s2 = a * sin(PI * k + 1.1), up = a * abs(sin(PI * k)), h = c.hit * a, u = L ? 1 : .58, go = (nm, o) => { const n = r.names[nm]; if (!n) return; r.set(nm, o); r.layers[n.id].gain = gain[n.parent] ?? gain[r.names[n.parent]?.parent] ?? 1; };
    go('wFriends', { rot: 8 * D * s, dy: -.018 * u * up, sy: 1 + .03 * h }); go('wBirch', { rot: 7 * D * s2 });
    go('wFiddler', { rot: 9 * D * s, dy: -.020 * u * up, dx: .010 * u * s2 }); go('wTown', { sy: 1 + .07 * h + .03 * s, rot: 1.5 * D * s2 }); go('wMoon', { rot: 14 * D * s2, sx: 1 + .10 * h, sy: 1 + .10 * h });
    go('wMan', { rot: 7 * D * s2 }); go('wGoat', { dy: -.022 * u * up, rot: 10 * D * s }); for (const [i, q] of ['A', 'B', 'C', 'D'].entries()) go('wPage' + q, { rot: 32 * D * a * sin(PI * k + i * 1.7), dx: .014 * u * a * cos(PI * k + i * 2), dy: .016 * u * a * sin(PI * k + i * 1.3) });
    go('wWalker', { rot: 10 * D * s, dy: .012 * u * up }); for (const [i, q] of ['A', 'B', 'C'].entries()) go('wSun' + q, { rot: (30 * k + 40 * i) * D * min(1, a * 1.5), sx: 1 + .22 * h, sy: 1 + .22 * h, dx: .012 * u * a * cos(PI * k + i * 2.1), dy: .012 * u * a * sin(PI * k + i * 2.1) });
    go('wHorse', { rot: 7 * D * s, dy: -.014 * u * up, dx: -.010 * u * s2 }); go('wFore', { rot: 20 * D * s2 }); go('wHind', { rot: -18 * D * s2 }); go('wSleigh', { rot: 9 * D * s2, dy: -.012 * u * up });
    r.set('lamp', { rot: 2 * D * sin(T * .8), dx: at.dx, dy: at.dy, sx: at.sx * (1 + .02 * sin(T * 3) + .14 * h), sy: at.sy * (1 + .03 * sin(T * 4.1) + .14 * h) });
  },
];
