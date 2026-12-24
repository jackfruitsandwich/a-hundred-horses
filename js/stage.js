// The show: one track, six pictures, a cut on the beat. The painting is engine.js, the music sound.js, the edit cut.js, the motion moves.js.
import { Engine } from './engine.js';
import { Sound, melody } from './sound.js';
import { MOVES, Rig, readScore, find, clamp, smooth, mix, ease, out, put } from './moves.js';
import { SHOTS, SLOW, WIND } from './cut.js';
import { LINES, LETTER } from './words.js';

const { sin, cos, abs, min, max, PI, hypot, exp, floor, round } = Math, D = PI / 180;
const $ = q => document.querySelector(q), root = document.documentElement, BASE = new URL('..', import.meta.url).href;
const ACT = ['white', 'blue', 'green', 'red', 'yellow', 'gate'], PAPER = ['#efece6', '#1c3fa6', '#0c5b35', '#b5201c', '#e9b61c', '#1a060c'];
const INK = [[.16, .14, .20], [.13, .27, .80], [.03, .44, .24], [.80, .13, .11], [.86, .58, .02]];           // a letter in the colour of its picture
const params = new URLSearchParams(location.search), hash = decodeURIComponent(location.hash.slice(1));
const NAME = (hash.includes('=') ? new URLSearchParams(hash).get('for') || '' : hash === 'programme' ? '' : hash).replace(/[<>]/g, '').trim().slice(0, 22), SHOWN = NAME ? NAME[0].toUpperCase() + NAME.slice(1) : '';
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

let E, S, SC, meta, orient, rigs = [], sec = [], hits = [], cards = [], mode = 'door', T = 0, last = 0, now = 0, plan = null, planAt = 0, afterAt = 0, running = false, ended = false, loudS = 0;
const zero = new Float32Array(88), one = new Float32Array(88).fill(1), prog = new Float32Array(88), cam = { x: 0, y: 0, zoom: 1, rot: 0 };
const PLACE = {
  L: { window: [.6255, .2196], moon: [.54, -.347], hub: [0, 0], eye: [.067, -.138], R: .47, me: .152 },
  P: { window: [.2265, .249], moon: [.161, -.392], hub: [0, -.09], eye: [.0265, .0533], R: .2725, me: .098 },
};
const SCENE = { white: 0, blue: 1, walk2: 1, green: 2, red: 3, yellow: 4, gate: 5 }, LAMP = { L: [.155, .137], P: [.0854, .1967] };
const PETAL = [[0, .60], [-.60, .06], [-.34, -.56], [.38, -.54], [.60, .10]];

// ------------------------------------------------------------------ reading the track
function prepare() {
  const c = S.score.cues.show, m = c.marks; if (Array.isArray(m.lift)) m.lift = Object.fromEntries(m.lift.map((l, i) => [m.sections[i][0], l])); m.climax ??= m.arrive - 4;
  const beats = m.beats; SC = readScore(c); hits = m.hits.map(([t, p]) => ({ t, p })); const near = t => beats.reduce((b, x) => abs(x - t) < abs(b - t) ? x : b, beats[0]);
  sec = m.sections.map(([id, t0, t1]) => {
    const k = SCENE[id], lift = m.lift[id] || null, end = lift ? lift[0] + (lift[1] - lift[0]) * .12 : id === 'gate' ? m.last : t1, s = { id, k, t0, t1, lift, end: lift ? lift[0] : t1, b0: beatAt(beats, t0), shots: [], slow: !!SLOW.L[id] }; if (lift) s.keys = strikes(c.notes, lift);
    if (id === 'walk2') { s.walk = [t0, t1]; s.steps = Array.from({ length: 88 }, () => []); for (const [t, q] of c.notes) if (t >= t0 - .02 && t < t1 - .3) s.steps[q].push(t); const u = s.steps.map((o, q) => o.length ? q : -1).filter(q => q >= 0), own = s.steps; s.steps = own.map((o, q) => o.length ? o : own[u.reduce((b, x) => abs(x - q) < abs(b - q) ? x : b, u[0])]); }
    if (s.slow) return s; const list = SHOTS[id], sum = list.reduce((a, x) => a + x[0], 0); let q = 0, prev = t0;
    list.forEach((x, i) => { q += x[0]; let to = i === list.length - 1 ? end : near(t0 + (end - t0) * q / sum); to = min(max(to, prev + .42), end); if (to > prev + .1) s.shots.push({ a: prev, b: to, x }); prev = to; });
    s.shots[s.shots.length - 1].b = end; if (lift) s.shots.push({ a: end, b: t1, x: [1, 'all', 1.03, 1.0, 0, 0], calm: true }); return s;
  });
  cards = LINES.map(l => { const s = sec.find(q => q.id === l.in), n = l.text.split(' ').length; let a, b; if (typeof l.at[0] === 'string') { a = m[l.at[0]]; b = a + l.at[1]; } else { const e = s.lift ? s.lift[0] + .1 : l.in === 'gate' ? m.last : s.t1; a = (l.quiet ? (x => x) : near)(s.t0 + (e - s.t0) * l.at[0]); b = s.t0 + (e - s.t0) * l.at[1]; } return { l, a, b, n, step: min(.17, (b - a) * .4 / n), on: false }; });
}
function strikes(notes, [l0, l1]) { const f = new Array(88).fill(null); for (const [t, k] of notes) if (t >= l0 - .05 && t < l1 - .1 && f[k] === null) f[k] = t; const u = f.map((x, k) => x === null ? -1 : k).filter(k => k >= 0); return f.map((x, k) => x ?? (u.length ? f[u.reduce((b, q) => abs(q - k) < abs(b - k) ? q : b, u[0])] : l0)); }
const beatAt = (b, t) => { const i = clamp(find(b, t), 0, b.length - 2); return i + (t - b[i]) / (b[i + 1] - b[i]); };
const section = t => { for (let i = sec.length - 1; i > 0; i--) if (t >= sec[i].t0) return sec[i]; return sec[0]; };
const accent = (t, fall = .15) => { let v = 0; for (let i = find(hits, t); i >= 0 && t - hits[i].t < .8; i--) v = max(v, hits[i].p * exp(-(t - hits[i].t) / fall)); return v; };

// ------------------------------------------------------------------ the wheel
// faster and faster until the last chord, where it stops dead (and rocks once, like anything heavy)
const SPIN = { slow: 1.5, fast: 17, curve: 2.1 }, windUp = () => SC.marks.last - 6.1;
const speed = t => { const e = SC.marks.last, v = clamp((t - windUp()) / (e - windUp())); return t >= e ? 0 : SPIN.slow + (SPIN.fast - SPIN.slow) * Math.pow(v, SPIN.curve); };
function wheel(t) { const e = SC.marks.last, a = windUp(), x = t - e; if (x >= 0) return .20 * exp(-4.2 * x) * sin(12 * x); const v = clamp((t - a) / (e - a)), n = SPIN.curve + 1; return -(SPIN.slow * (e - t) + (SPIN.fast - SPIN.slow) * (e - a) * (1 - Math.pow(v, n)) / n); }
const petals = new Float32Array(5); function lightPetals(t) { const s = sec[sec.length - 1]; petals.fill(.92); let n = 0; for (const h of hits) { if (h.t < s.t0 - .02) continue; if (h.t > t) break; petals[n++ % 5] += .75 * h.p * exp(-(t - h.t) / .45); } if (t > SC.marks.last) petals.forEach((_, i) => petals[i] += .35 * exp(-(t - SC.marks.last) / 1.6)); return petals; }
const hub = [0, 0]; let rolled = { dx: 0, dy: 0, s: 1, rot: 0 };
function roll(t) { const va = innerWidth / innerHeight, asp = E.aspect, L = orient === 'L', see = L ? (va > asp ? asp / va : 1) / .985 : (va > asp ? asp : va) / .565, s = min(1, see), k = ease(t / 1.5); if (L) { const d = clamp(min(.75, va / 2) - .485 * s, 0, .29); rolled = { dx: -d * k, dy: 0, s, rot: -d * k / (.47 * s) }; } else rolled = { dx: 0, dy: -.105 * k, s: s * (1 - .14 * k), rot: 0 }; }

// ------------------------------------------------------------------ poses
const home = k => sec.find(s => s.k === k && s.id !== 'walk2');
function pose(k, t) {
  const r = rigs[k], s = home(k), m = SC.marks; r.reset(); if (k === 1) t = min(t, s.t1); const rel = t - s.t0, c = { t: rel, abs: t, u: rel / (s.end - s.t0), T, b: beatAt(m.beats, t) - s.b0, S: SC, hit: accent(t), loud: loudS };
  if (k === 5) { roll(t - afterStart()); c.turn = wheel(t) + rolled.rot; c.petal = lightPetals(t); c.dx = rolled.dx; c.dy = rolled.dy; c.s = rolled.s; hub[0] = PLACE[orient].hub[0] + c.dx; hub[1] = PLACE[orient].hub[1] + c.dy; r.turn = c.turn; }
  MOVES[k](r, c); r.layers[30].alpha = [1, 1, .45, .8, .8, .9][k]; placeMoth(r); return r;
}
const afterStart = () => SC.marks.last + 1.1;

// ------------------------------------------------------------------ the camera
const foc = { x: 0, y: 0, ex: .1, ey: .1, z: 0, rot: 0 };
function focus(r, who, f) {
  const P = PLACE[orient], L = orient === 'L', n = r.names[who]; foc.z = 0; foc.rot = 0; const set = (p, ex, ey) => { foc.x = p[0]; foc.y = p[1]; foc.ex = ex; foc.ey = ey; };
  if (who === 'all') { set([0, 0], 1, 1); foc.z = 1; } else if (who === 'hub') { set(hub, 1, 1); foc.z = 1; }
  else if (who === 'windowZ') { set(P.window, 1, 1); foc.z = 1; } else if (who === 'pair') { const a = r.at('tall'), b = r.at('small'), e = r.names.small.e; set([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], e[0] * 2.2, e[1] * 1.15); }
  else if (who === 'moon') set(P.moon, P.me, P.me); else if (who === 'window') set(P.window, L ? .030 : .021, L ? .030 : .021);
  else if (who === 'roofs') set(L ? [mix(-.55, .42, f), .20] : [mix(-.16, .14, f), .24], L ? .40 : .17, L ? .20 : .13);
  else if (who === 'eye') set(put(r.layers[r.id('goatHead')].m, ...P.eye), L ? .085 : .055, L ? .06 : .04);
  else if (who === 'feet') set(r.at('smallFront'), L ? .16 : .11, L ? .085 : .075); else if (who === 'foot') set(put(r.layers[r.id('walker')].m, ...r.pivot('walker')), L ? .10 : .07, L ? .06 : .05);
  else if (who === 'bells') { const e = L ? .075 : .05; set(r.at('bell2'), e, e); }
  else if (/^p\d$/.test(who)) { const [a, b] = PETAL[+who[1]], q = r.turn || 0, c = cos(q), s = sin(q), R = P.R * rolled.s; set([hub[0] + (a * c - b * s) * R, hub[1] + (a * s + b * c) * R], R * .42, R * .40); foc.rot = -q; }
  else if (n) set(r.at(who), ...(n.e || [.1, .1])); return foc;
}
const along = (list, u) => { let i = 0; while (i < list.length - 2 && u > list[i + 1][0]) i++; const a = list[i], b = list[i + 1], f = clamp((u - a[0]) / (b[0] - a[0])), k = f * f * (3 - 2 * f); return [mix(a[1], b[1], k), mix(a[2], b[2], k), exp(mix(Math.log(a[3]), Math.log(b[3]), k))]; };
function glide(t, s) { const [x, y, z] = along(SLOW[orient][s.id], clamp((t - s.t0) / (s.t1 - s.t0))), va = innerWidth / innerHeight, asp = E.aspect, hx = (va > asp ? asp : va) / 2 / z, hy = (va > asp ? asp / va : 1) / 2 / z; cam.x = clamp(x, -asp / 2 + hx, asp / 2 - hx); cam.y = clamp(y, -.5 + hy, .5 - hy); cam.zoom = z * (1 + .010 * loudS); cam.rot = 0; }
function shoot(t, r, s) {
  if (s.slow) return glide(t, s);
  const list = s.shots; let sh = list[list.length - 1]; for (const q of list) if (t < q.b) { sh = q; break; }
  const [, who, f0, f1, r0, r1, ox = 0, oy = 0] = sh.x, f = clamp((t - sh.a) / (sh.b - sh.a)), g = mix(f, out(f), .45), F = focus(r, who, g), va = innerWidth / innerHeight, asp = E.aspect, hx = (va > asp ? asp : va) / 2, hy = (va > asp ? asp / va : 1) / 2, fill = exp(mix(Math.log(f0), Math.log(f1), g));
  let z = F.z ? fill : min(fill * hx / F.ex, fill * hy / F.ey), rot = mix(r0, r1, g) * D; const rush = s.k === 5 && !F.rot ? speed(t) / SPIN.fast : 0, stop = s.k === 5 && t >= SC.marks.last ? exp(-(t - SC.marks.last) / .12) : 0, age = t - sh.a, h = max(accent(t, .11), rush * rush * .8, stop), first = t - s.t0;
  z *= 1 + .10 * exp(-age / .07) + .045 * h + .16 * stop + (first < .5 ? .16 * exp(-first / .09) : 0); rot += h * .012 * (floor(t * 4) & 1 ? 1 : -1); if (calm) rot = 0; rot += F.rot; if (sh.calm) { z = fill; rot = 0; } z = clamp(z, 1, 7.5);
  const c = abs(cos(rot)), q = abs(sin(rot)); if (!F.rot) z = max(z, (c * hx + q * hy) / (asp / 2), (q * hx + c * hy) / .5); const vx = (c * hx + q * hy) / z, vy = (q * hx + c * hy) / z, sx = calm ? 0 : .006 * h * sin(t * 91), sy = calm ? 0 : .006 * h * cos(t * 77), lx = max(0, asp / 2 - vx), ly = max(0, .5 - vy);
  cam.x = clamp(F.x + ox + sx, -lx, lx); cam.y = clamp(F.y + oy + sy, -ly, ly); cam.zoom = z; cam.rot = rot;
}

// ------------------------------------------------------------------ the moth is wherever you are looking
const moth = { x: .3, y: -.3, vx: 0, vy: 0, a: 0, flap: 0, seen: false }, finger = { x: 0, y: 0, at: -9 };
function flyMoth(dt, still, s, t) {
  if (s.slow && T - finger.at > 1.6) {                                       // from the window to the lamp, and around it
    const W = PLACE[orient].window, Q = LAMP[orient], L = orient === 'L', loop = (cx, cy, rx, ry, w) => [cx + rx * cos(T * w) + .3 * rx * cos(T * w * 2.3 + 1), cy + ry * sin(T * w * 1.13) + .3 * ry * sin(T * w * 1.9)]; let g;
    if (s.id === 'walk2') { const a = ease((t - s.t0) / (s.t1 - s.t0) * 1.1); g = loop(mix(W[0], Q[0], a), mix(W[1], Q[1] - .03, a), .05, .04, 1.3); } else { const w = smooth(s.t0, SC.marks.climax, t) * (1 - smooth(SC.marks.climax, SC.marks.arrive + .5, t)), R = (L ? .115 : .075) * (1 + .9 * w); g = loop(Q[0], Q[1] - .05, R, R * .8, 1.5 + 1.4 * w); }
    const h = min(dt, .04); moth.vx += (7.5 * (g[0] - moth.x) - 3.6 * moth.vx + 1.1 * sin(T * 7.3)) * h; moth.vy += (7.5 * (g[1] - moth.y) - 3.6 * moth.vy + 1.2 * sin(T * 8.9 + 1)) * h; moth.x += moth.vx * h; moth.y += moth.vy * h; moth.a += (clamp(moth.vx * 1.6, -.9, .9) - moth.a) * min(1, h * 6); moth.flap += h * 20; return;
  }
  const z = cam.zoom, w = min(E.aspect, innerWidth / innerHeight) / 2 / z, h = .5 / z; let gx = cam.x + .52 * w * cos(T * 2.3) + .2 * w * sin(T * 5.1), gy = cam.y - .30 * h + .32 * h * sin(T * 2.9); if (still) { gx = hub[0]; gy = hub[1] - .055; } if (T - finger.at < 1.6) { gx = finger.x; gy = finger.y - .02; }
  if (!moth.seen) { moth.x = gx; moth.y = gy; moth.seen = true; } const st = min(dt, .04), k = still ? 9 : 46, c = still ? 4 : 9; moth.vx += (k * (gx - moth.x) - c * moth.vx) * st; moth.vy += (k * (gy - moth.y) - c * moth.vy) * st; moth.x += moth.vx * st; moth.y += moth.vy * st; moth.a += (clamp(moth.vx * .8, -.9, .9) - moth.a) * min(1, st * 9); moth.flap += st * (still ? 2.4 : 30);
}
let slowNow = false; function placeMoth(rig) { const size = (orient === 'L' ? .062 : .050) / (slowNow ? 1 : Math.pow(cam.zoom, .55)), f = .30 + .70 * abs(cos(moth.flap)), c = cos(moth.a), s = sin(moth.a), l = rig.layers[31], sx = size * f, sy = size * (1 - .08 * f); l.m = [c * sx, s * sx, -s * sy, c * sy, moth.x, moth.y]; l.parent = l.m; }

// ------------------------------------------------------------------ one frame of the show
const F = { snow: { wind: [0, 0], size: .004 }, source: [0, 0], light: { x: 0, y: 0, z: .2, color: [1, .92, .74], power: 1 }, camera: cam }, lampAt = { x: 0, y: 0 };
const boom = (k, r) => k === 0 ? r.at('small') : k === 1 ? put(r.layers[r.id('fiddler')].m, ...r.pivot('fiddler')) : k === 2 ? r.pivot('flame') : k === 3 ? r.at('drumArm') : k === 4 ? r.at('foreLow') : hub;
function draw(t, dt, A) {
  loudS += ((A.loud || 0) - loudS) * (1 - exp(-dt * (slowNow ? 5 : 7))); const s = section(t), after = t > afterStart(), through = s.id === 'walk2', walk = through || s.lift && t >= s.lift[0], a = s.k, b = walk ? a + 1 : null; slowNow = s.slow && !(s.lift && walk); flyMoth(dt, after, s, t); const ra = pose(a, t), rb = walk ? pose(b, t) : null; shoot(t, ra, s); if (after) { cam.x = cam.y = 0; cam.zoom = 1; cam.rot = 0; }
  F.glyph = 0; F.walkSpeed = through || s.id === 'green' && !walk ? 1.6 : 8;
  if (through) for (let k = 0; k < 88; k++) { let p = 0; for (const x of s.steps[k]) { if (x > t) break; const q = clamp((t - x) / .4); p += 1 - (1 - q) ** 3; } prog[k] = p / s.steps[k].length; }
  else if (walk) { const [l0, l1] = s.lift, e = l1 - .10; for (let k = 0; k < 88; k++) { const from = l0 + .40 * (s.keys[k] - l0); prog[k] = ease((t - from) / (e - from)); } const w = l1 - l0, i0 = l0 + .08 * w, i1 = i0 + min(.42, .22 * w), o1 = l1 - .12, o0 = o1 - min(.42, .24 * w); F.glyph = smooth(i0, i1, t) * (1 - smooth(o0, o1, t)); F.glyphColor = GLYPH[a]; if (!GLYPH[a]) F.glyph = 0; }
  F.time = T; F.a = a; F.b = b; F.progress = walk ? prog : null; F.energy = A.energy; F.loud = loudS; F.layersA = ra.layers; F.layersB = rb ? rb.layers : null; F.land = a === 0 && !walk ? ra.land : null; F.letters = a === 0 && plan && t < .5 ? spell(plan.end + t) : null; F.nameColors = INK;
  const w = WIND[after ? 'after' : s.id]; F.snow.wind[0] = w[0]; F.snow.wind[1] = w[1]; F.snow.size = orient === 'L' ? .0042 : .0032;
  const src = through ? [moth.x, moth.y] : walk ? [0, 0] : boom(a, ra); F.source[0] = src[0]; F.source[1] = src[1]; const k = 1 - exp(-dt * (slowNow ? 4.5 : 9)); lampAt.x += (moth.x - lampAt.x) * k; lampAt.y += (moth.y - lampAt.y) * k; F.light.x = lampAt.x; F.light.y = lampAt.y; F.light.power = [.6, 1, 1.05, 1, .75, 1.1][a] + (slowNow ? .25 * loudS : .4 * accent(t));
  F.shocks = slowNow ? null : shocks(t, walk ? [0, 0] : src, s); F.gain = slowNow ? 1 : 1.5; F.dim = after ? .28 * smooth(0, 1.6, t - afterStart()) : 0; F.persistence = a === 5 && !walk ? .80 * smooth(.12, .9, speed(t) / SPIN.fast) : 0; F.vignette = slowNow ? .38 : a === 0 ? .25 : a === 5 ? .12 : .30; E.frame(F);
}
const GLYPH = [[.12, .22, .74], null, null, [.10, .20, .78], [1, .84, .16]];                         // the letter wears the colour of the picture it is on its way to
function shocks(t, at, s) { const o = []; for (let i = find(hits, t); i >= 0 && o.length < 5; i--) { const h = hits[i], age = t - h.t; if (age > .75) break; if (h.p < .5 && abs(h.t - s.t0) > .1) continue; const first = abs(h.t - s.t0) < .1 || abs(h.t - SC.marks.last) < .1; o.push({ x: first ? 0 : at[0], y: first ? 0 : at[1], age, power: first ? 1.2 : h.p * .75 }); } return o; }
const A = { energy: zero, loud: 0 };

// ------------------------------------------------------------------ the door and the name
const letters = new Float32Array(24), dF = { a: 0, b: null, progress: null, energy: zero, loud: 0, land: new Float32Array(32), snow: { wind: WIND.door, size: .004 }, source: [0, 0], light: { x: 0, y: -.1, z: .3, color: [1, .95, .85], power: .5 }, camera: { x: 0, y: 0, zoom: 1.02, rot: 0 }, dim: 0, vignette: .30, nameColors: INK, glyph: 0 };
const box = () => orient === 'L' ? { x: 0, y: 0, w: 1.18, h: .46 } : { x: 0, y: -.02, w: .40, h: .30 };
function spell(t) { letters.fill(0); if (!plan) return letters; plan.forEach((p, j) => { letters[p.i] = smooth(p.t - .10, p.t + .10, t) * (1 - smooth(plan.end + .0 + j * .02, plan.end + .30 + j * .02, t)); }); [...SHOWN].forEach((c, i) => { if (!plan.some(p => p.i === i)) letters[i] = min(...[i - 1, i + 1].map(q => letters[q] ?? 1)); }); return letters; }
function drawDoor(t) {
  const r = rigs[0]; r.reset(); r.layers[31].alpha = 0; dF.time = T; dF.layersA = r.layers; dF.letters = null; dF.shocks = null; dF.snow.size = orient === 'L' ? .0042 : .0032; dF.light.x = .5 * sin(T * .5); let z = 1.02, rot = 0;
  if (plan) { dF.letters = spell(t); const o = [], W = box().w, n = plan.length; plan.forEach((p, j) => { const age = t - p.t; if (age < 0) return; z += (orient === 'L' ? .035 : .012) + .07 * exp(-age / .08); rot += (j & 1 ? 1 : -1) * .035 * exp(-age / .12); if (age < .75) o.push({ x: W * ((j + .5) / n - .5) * .9, y: 0, age, power: .8 }); }); dF.shocks = o; dF.snow.wind = WIND.name; }
  dF.camera.zoom = z; dF.camera.rot = calm ? 0 : rot; E.frame(dF);
}

// ------------------------------------------------------------------ captions: one word at a time, on the beat
function placeQuiet() { const asp = E.aspect, va = innerWidth / innerHeight, k = va > asp ? innerWidth / asp : innerHeight, w = innerWidth, h = innerHeight, m = max(18, w * .035); for (const c of cards) if (c.l.quiet && c.el) { const [x, y, d] = c.l[orient], pw = min(d * k, w - 2 * m); c.el.style.width = pw + 'px'; c.el.style.left = clamp(w / 2 + x * k, m, max(m, w - m - pw)) + 'px'; c.el.style.top = clamp(h / 2 + y * k, h * .05, h * .90) + 'px'; } }
function buildLines() { const host = $('#words'); host.textContent = ''; for (const c of cards) { const p = document.createElement('p'); p.className = (c.l.quiet ? 'quiet ' : 'line ') + c.l.in + (c.l.big ? ' big' : ''); c.el = p; c.w = c.l.text.split(' ').map(w => { const e = document.createElement('span'); e.textContent = w; p.append(e, ' '); return e; }); if (c.l.quiet) c.w.forEach((e, i) => e.style.transitionDelay = i * 85 + 'ms'); host.append(p); } placeQuiet(); }
function speak(t) { for (const c of cards) { const on = t >= c.a && t < c.b; if (on !== c.on) { c.on = on; c.el.classList.toggle('on', on); if (on) $('#spoken').textContent = c.l.text; else c.w.forEach(e => e.classList.remove('in')); } if (on) c.w.forEach((e, i) => { if (c.l.quiet || t >= c.a + i * c.step) e.classList.add('in'); }); } }

// ------------------------------------------------------------------ the running of it
const PACE = { pace: .58, tail: 1.2 };
async function ready() { await Promise.all([S.prefetch('violin'), S.prefetch('show'), ...ACT.map((_, k) => E.load(k))]); }
async function begin() {
  if (mode !== 'door' || running) return; running = true; root.classList.add('playing'); root.classList.remove('door'); await S.unlock(); if (params.has('mute')) S.mute(true); await ready();
  E.setName(SHOWN || 'Chagall', 'Caveat', box()); plan = S.violin(SHOWN || '', { at: S.now + .35, ...PACE }); planAt = plan.at; if (params.has('from')) return go(+params.get('from') || params.get('from')); await S.play('show', { at: plan.at + plan.end }); mode = 'name'; wake();
}
async function go(where = 0) {
  running = true; await S.unlock(); if (params.has('mute')) S.mute(true); root.classList.add('playing'); root.classList.remove('door', 'after', 'ended'); $('#letter').classList.remove('on'); scrollTo({ top: 0, behavior: 'instant' }); S.stop(.15); ended = false; await ready(); const q = typeof where === 'number' ? where : (sec.find(s => s.id === where) || sec[0]).t0;
  if (where === 0 || where === 'name') { E.setName(SHOWN || 'Chagall', 'Caveat', box()); plan = S.violin(SHOWN || '', { at: S.now + .5, ...PACE }); planAt = plan.at; await S.play('show', { at: plan.at + plan.end }); mode = 'name'; } else { plan = null; await S.play('show', { at: S.now + .2, offset: max(0, q - .02) }); mode = 'show'; now = q; } cards.forEach(c => { c.on = false; c.el.classList.remove('on'); }); wake();
}
const again = () => go(0);
function frame(ms) {
  requestAnimationFrame(frame); const n = ms / 1000, dt = min(.1, max(0, n - last)); last = n; if (document.hidden) return; if (S.paused && mode !== 'door') return; T += dt; if (scrollY > innerHeight * .98) return; if (mode === 'door') return drawDoor(0);
  S.tick(); const v = S._voices.find(q => q.id === 'show'), t = v ? S.clock - v.t0 : null;
  if (mode === 'name') { if (t === null || t < 0) return drawDoor(S.clock - planAt); mode = 'show'; moth.seen = false; }
  if (t !== null && t >= 0) now = t; else now += dt; A.energy = S.energy; A.loud = S.loud; draw(now, dt, A); speak(now); tint(section(now).k);
  if (!ended && now > afterStart()) { ended = true; root.classList.add('after', 'ended'); $('#letter').classList.add('on'); try { localStorage.setItem('seen', '1'); } catch {} S.violin(SHOWN || '', { at: S.now + max(.2, SC.marks.ring - now), pace: .95, tail: 2.6 }); }
}
let tinted = -1; function tint(k) { if (k !== tinted) { tinted = k; root.style.setProperty('--paper', PAPER[k]); $('meta[name=theme-color]').content = PAPER[k]; } }

// ------------------------------------------------------------------ hands
let idle = 0; function wake() { root.classList.add('awake'); clearTimeout(idle); idle = setTimeout(() => root.classList.remove('awake'), 1800); }
function hands(c) {
  const at = e => { const p = E.fromScreen(e.clientX, e.clientY); finger.x = p.x; finger.y = p.y; finger.at = T; };
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse') wake(); if (e.target.closest && e.target.closest('#programme')) return; at(e); E.pointer(e.clientX, e.clientY, e.buttons > 0, T); }, { passive: true });
  c.addEventListener('pointerdown', e => { at(e); E.pointer(e.clientX, e.clientY, true, T); wake(); }); addEventListener('pointerup', e => E.pointer(e.clientX, e.clientY, false, T));
  addEventListener('keydown', e => { if (e.target.closest('input,textarea,pre')) return; if (e.key === ' ' && mode !== 'door') { e.preventDefault(); toggle(); } else if (e.key === 'm') sound(); });
}
function toggle() { if (S.paused) S.resume(); else S.pause(); root.classList.toggle('paused', S.paused); $('#pause').setAttribute('aria-label', S.paused ? 'Continue' : 'Pause'); wake(); }
function sound() { S.mute(!S.muted); root.classList.toggle('muted', S.muted); $('#mute').setAttribute('aria-label', S.muted ? 'Sound on' : 'Sound off'); wake(); }
const fit = () => root.style.setProperty('--h', innerHeight + 'px'), facing = () => innerWidth / innerHeight < .85 ? 'P' : 'L';
// what the paint says on its way: the town snores, the horse has a name, and then her other name. In and out of the green room it says nothing.
function glyphs() { E.setGlyphs && E.setGlyphs([{ text: 'zzz', font: 'Arial, Helvetica, sans-serif', grow: .35 }, null, null, 'HOPPER', 'H100'], 'Caveat'); }
async function turn(o) { orient = root.dataset.orient = o; E.setOrient(o); rigs = ACT.map((_, k) => new Rig(meta.scenes[k][o], o)); moth.seen = false; placeQuiet(); await Promise.all(ACT.map((_, k) => E.load(k))); glyphs(); if (mode === 'name' || mode === 'door') E.setName(SHOWN || 'Chagall', 'Caveat', box()); }

async function open() {
  root.classList.add('door'); const c = $('#painting'); fit(); orient = root.dataset.orient = facing(); S = new Sound({ base: BASE });
  LETTER.lines.forEach((t, i) => { const p = document.createElement('p'); p.textContent = t.replace('{name}', NAME.toLowerCase()).trim(); p.style.transitionDelay = .25 + i * .55 + 's'; $('#letter').append(p); }); const sg = document.createElement('p'); sg.className = 'sign'; sg.textContent = LETTER.sign; sg.style.transitionDelay = .25 + LETTER.lines.length * .55 + 's'; $('#letter').append(sg);
  const [m, , eng] = await Promise.all([fetch(BASE + 'data/scenes.json').then(r => r.json()), S.load(), Engine.create(c, { base: BASE, orient }).catch(e => (console.warn(e), null)), document.fonts.load('700 60px Caveat', (SHOWN || 'Chagall') + 'HOPER100').catch(() => {})]); meta = m; E = eng;
  if (!E) { root.classList.add('still'); $('#door p').textContent = 'This browser cannot paint. Please open the link in a newer Safari, Chrome or Firefox.'; return; }
  rigs = ACT.map((_, k) => new Rig(m.scenes[k][orient], orient)); prepare(); await E.load(0); if (!params.has('still')) { rigs[0].reset(); await E.calibrate({ ...dF, time: 0, layersA: rigs[0].layers }).catch(() => {}); } glyphs(); buildLines(); hands(c);
  let wide = innerWidth; addEventListener('resize', () => { if (root.classList.contains('ended') && innerWidth === wide) return; wide = innerWidth; fit(); E.resize(); const o = facing(); if (o !== orient) turn(o); placeQuiet(); });
  $('#begin').addEventListener('click', begin); $('#pause').addEventListener('click', toggle); $('#mute').addEventListener('click', sound); document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => go(b.dataset.go === 'name' ? 0 : b.dataset.go))); S.onstate = s => root.classList.toggle('asleep', s !== 'running' && !S.paused && mode !== 'door'); try { if (localStorage.getItem('seen') || hash === 'programme') root.classList.add('seen'); } catch {}
  root.classList.add('ready'); ready().catch(() => {}); if (!params.has('still')) requestAnimationFrame(frame); window.__ready = true;
}
for (const p of document.querySelectorAll('.ride pre')) { const b = document.createElement('button'), code = p.textContent; b.type = 'button'; b.textContent = 'copy'; b.onclick = async () => { try { await navigator.clipboard.writeText(code); b.textContent = 'copied'; } catch { getSelection().selectAllChildren(p); b.textContent = 'selected'; } setTimeout(() => b.textContent = 'copy', 1800); }; p.append(b); }
{ const n = melody(NAME || ''), notes = n.map(x => x.note), el = $('#cipher i'); if (el) el.textContent = notes.join(' '); if (!NAME) $('#cipher b').textContent = 'The violin plays nothing but a name.'; if (n.length === 5 && [...new Set(notes)].sort().join('') === 'ABDEG') $('#five').hidden = false; }
// for the workshop: any moment without sound, exactly reproducible
const eB = new Float32Array(88);
window.__at = async (t, warm = .7) => { mode = 'test'; root.classList.remove('door'); root.classList.add('playing'); await Promise.all(ACT.map((_, k) => E.load(k))); const c = S.score.cues.show, en = u => { eB.fill(0); for (const [s, k, v] of c.notes) { if (s > u) break; const x = (v / 100) * exp(-(u - s) / max(.24, 1.9 * 2 ** (-k / 22))); if (x > eB[k]) eB[k] = min(1, x); } A.energy = eB; A.loud = c.loud[clamp(floor(u * c.loudHz), 0, c.loud.length - 1)] / 255; }; T = 100 + t - warm; const n = max(1, round(warm * 40)); for (let i = 0; i <= n; i++) { const u = max(0, t - warm + warm * i / n); en(u); T += warm / n; draw(u, warm / n, A); } speak(t); tint(section(t).k); if (t > afterStart()) { root.classList.add('after', 'ended'); $('#letter').classList.add('on'); } };
window.__name = t => { mode = 'test'; root.classList.remove('door'); root.classList.add('playing'); plan = melody(SHOWN, PACE.pace, PACE.tail); E.setName(SHOWN || 'Chagall', 'Caveat', box()); for (let i = 0; i < 8; i++) { T += 1 / 40; drawDoor(t - (7 - i) / 40); } };
window.__state = () => ({ mode, t: +now.toFixed(2), sec: sec.length ? section(now).id : '', ctx: S.ctx && S.ctx.state, fps: round(E.stats.fps), scale: E.stats.scale, ended, seg: '', voices: S._voices.map(v => v.id) }); window.__go = go; window.__sec = () => sec;
open();
