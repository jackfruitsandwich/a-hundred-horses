// The evening: who comes on when, where the eye goes, where the moth flies. The painting is engine.js, the music is sound.js.
import { Engine } from './engine.js';
import { Sound, melody } from './sound.js';
import { MOVES, Rig, readScore, clamp, smooth, mix, ease, count, hit } from './moves.js';
import { LINES, LETTER } from './words.js';

const { sin, cos, abs, min, max, PI, hypot, atan2, exp, floor } = Math, D = PI / 180;
const $ = q => document.querySelector(q), root = document.documentElement;
const BASE = new URL('..', import.meta.url).href;
const ACT = ['white', 'blue', 'green', 'red', 'yellow', 'gate'];
const SEG = { white: { a: 0 }, walk1: { a: 0, b: 1 }, blue: { a: 1 }, walk2: { a: 1, b: 2 }, green: { a: 2 }, walk3: { a: 2, b: 3 }, red: { a: 3 }, walk4: { a: 3, b: 4 }, yellow: { a: 4 }, gate: { a: 4, b: 5 } };
const PAPER = ['#efece6', '#1c3fa6', '#0c5b35', '#b5201c', '#e9b61c', '#1a060c'];
const params = new URLSearchParams(location.search), hash = decodeURIComponent(location.hash.slice(1));
const NAME = (hash.includes('=') ? new URLSearchParams(hash).get('for') || '' : hash === 'programme' ? '' : hash).replace(/[<>]/g, '').trim().slice(0, 22);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

let E, S, meta, orient, rigs = [], SC = {}, mode = 'door', T = 0, last = 0, seg = null, segT = 0, plan = null, planAt = 0, afterAt = 0, asked = {}, ended = false, lineEls = [], running = false;
const zero = new Float32Array(88), moth = { x: .3, y: -.3, vx: 0, vy: 0, a: 0, flap: 0, on: 0, seen: false }, finger = { x: 0, y: 0, at: -9, on: false }, cam = { x: 0, y: 0, zoom: 1, rot: 0 }; let loudS = 0, dimS = 0;

// ------------------------------------------------------------------ places that matter, in picture units
const PLACE = {
  L: { window: [.6255, .2196], moon: [.54, -.347], violin: [.005, -.32], lamp: [.155, .137], city: [.66, -.33], drum: [.435, .23], chest: [.40, -.20], horse: [.66, -.33], hub: [0, 0] },
  P: { window: [.2265, .249], moon: [.161, -.392], violin: [.03, -.17], lamp: [.0854, .1967], city: [.215, -.34], drum: [.115, .285], chest: [.12, -.20], horse: [.19, -.40], hub: [0, -.09] },
};
// camera keys: [share of the piece, x, y, zoom]
const CAM = {
  L: {
    door: [[0, 0, 0, 1.02]], white: [[0, 0, 0, 1.02], [.17, -.29, .10, 1.40], [.36, -.24, .09, 1.34], [.72, -.06, .02, 1.10], [1, 0, 0, 1.03]], walk1: [[0, 0, 0, 1.03], [1, -.04, -.10, 1.16]],
    blue: [[0, -.04, -.10, 1.16], [.10, -.02, -.18, 1.42], [.42, .02, -.03, 1.08], [.62, .05, 0, 1.04], [.86, .34, .12, 1.42], [1, .62, .22, 2.6]], walk2: [[0, .62, .22, 2.6], [.45, .30, .14, 1.5], [1, .10, .08, 1.30]],
    green: [[0, .10, .08, 1.30], [.13, .02, .02, 1.12], [.30, 0, 0, 1.0], [.45, .06, .02, 1.05], [.66, .10, .02, 1.30], [.84, .04, .01, 1.12], [1, 0, 0, 1.0]], walk3: [[0, 0, 0, 1], [1, -.24, .10, 1.24]],
    red: [[0, -.24, .10, 1.24], [.22, -.16, -.03, 1.18], [.46, 0, 0, 1.04], [.75, 0, 0, 1.0], [1, 0, 0, 1.0]], walk4: [[0, 0, 0, 1], [1, -.34, -.16, 1.34]],
    yellow: [[0, -.34, -.16, 1.34], [.10, -.36, -.17, 1.44], [.215, .02, -.14, 1.66], [.30, .08, -.14, 1.56], [.40, .03, -.02, 1.07], [1, 0, 0, 1.0]], gate: [[0, 0, 0, 1.0], [.10, 0, 0, 1.25], [.136, 0, 0, 1.75], [.27, 0, 0, 1.42], [.42, 0, 0, 1.18], [.62, 0, 0, 1.08], [.93, 0, 0, 1.0], [1, 0, 0, 1.0]], after: [[0, 0, 0, 1.0]],
  },
  P: {
    door: [[0, 0, 0, 1.02]], white: [[0, 0, 0, 1.02], [.17, -.06, .20, 1.52], [.36, -.05, .19, 1.44], [.72, 0, .05, 1.12], [1, 0, 0, 1.02]], walk1: [[0, 0, 0, 1.02], [1, -.03, -.12, 1.25]],
    blue: [[0, -.03, -.12, 1.25], [.10, -.02, -.17, 1.55], [.42, 0, -.02, 1.08], [.62, 0, 0, 1.02], [.86, .10, .14, 1.45], [1, .22, .25, 2.7]], walk2: [[0, .22, .25, 2.7], [.45, .10, .18, 1.55], [1, .04, .13, 1.35]],
    green: [[0, .04, .13, 1.35], [.13, .01, .08, 1.18], [.30, 0, 0, 1.0], [.45, .02, .05, 1.06], [.66, .02, .10, 1.36], [.84, .01, .05, 1.14], [1, 0, 0, 1.0]], walk3: [[0, 0, 0, 1], [1, -.08, .12, 1.28]],
    red: [[0, -.08, .12, 1.28], [.22, -.03, -.04, 1.22], [.46, 0, 0, 1.05], [.75, 0, 0, 1.0], [1, 0, 0, 1.0]], walk4: [[0, 0, 0, 1], [1, -.03, .11, 1.25]],
    yellow: [[0, -.03, .11, 1.25], [.10, -.03, .115, 1.30], [.215, -.01, -.11, 1.56], [.30, 0, -.12, 1.48], [.40, 0, -.02, 1.05], [1, 0, 0, 1.0]], gate: [[0, 0, 0, 1.0], [.10, 0, -.06, 1.35], [.136, 0, -.09, 2.0], [.27, 0, -.09, 1.55], [.42, 0, -.06, 1.25], [.62, 0, -.03, 1.1], [.93, 0, 0, 1.0], [1, 0, 0, 1.0]], after: [[0, 0, 0, 1.0]],
  },
};
const WIND = { door: [.012, .030], white: [.014, .026], walk1: [.02, .04], blue: [-.010, .040], walk2: [-.01, .02], green: [.006, -.010], walk3: [.01, -.03], red: [.016, -.045], walk4: [-.05, -.02], yellow: [-.22, .03], gate: [.008, .018], after: [.006, .014] };

const key = (list, u) => { let i = 0; while (i < list.length - 2 && u > list[i + 1][0]) i++; const a = list[i], b = list[min(i + 1, list.length - 1)], f = b[0] > a[0] ? clamp((u - a[0]) / (b[0] - a[0])) : 0, k = f * f * (3 - 2 * f); return [mix(a[1], b[1], k), mix(a[2], b[2], k), exp(mix(Math.log(a[3]), Math.log(b[3]), k))]; };
const marksOf = id => S.score.cues[id].marks;

// ------------------------------------------------------------------ the great wheel
// calm at first, a step for every chord; from the great run on it winds up faster and faster, and on the last chord it stops dead, upright, and rocks once like anything heavy
const FAST = 17, WIND_UP = 2.2, rate = t => { const m = marksOf('gate'); return t >= m.last || t < m.run ? 0 : Math.pow((t - m.run) / (m.last - m.run), WIND_UP); };
function calmTurn(t) { const m = marksOf('gate'); let a = -.10 + .012 * min(t, 15); for (const c of m.chords) a += 3.2 * D * ease((t - c) / .7); return a + .075 * max(0, min(t, m.run) - m.bells); }
function wheel(t) {
  const m = marksOf('gate'); if (t < m.run) return calmTurn(t); const d = m.last - m.run, a0 = calmTurn(m.run), w0 = .075 * d, n = WIND_UP + 1, whole = Math.ceil((a0 + w0 + FAST * d / n) / (2 * PI)) * 2 * PI, x = t - m.last;
  return x >= 0 ? whole + .20 * exp(-4 * x) * sin(12 * x) : a0 + .075 * (t - m.run) + (whole - a0 - w0) * Math.pow((t - m.run) / d, n);
}
const petals = new Float32Array(5);
function lightPetals(t) {
  const m = marksOf('gate'); const base = mix(.62, .86, smooth(m.ff - .1, m.ff + .5, t)) - .16 * smooth(m.bells - .5, m.bells + 2, t) * (1 - smooth(m.run, m.grave, t)) + .16 * smooth(m.grave, m.last, t); petals.fill(base);
  const flash = (list, i, w, f) => { for (let j = list.length - 1; j >= 0; j--) if (list[j] <= t) { const d = t - list[j]; if (d > f * 5) break; const p = i(j); if (p < 0) for (let q = 0; q < 5; q++) petals[q] += w * exp(-d / f) * .8; else petals[p] += w * exp(-d / f); } };
  flash(m.chords, j => j % 5, .55, .9); flash(m.tolls, j => (j * 2) % 5, .42, 1.1); flash(m.promenadeNotes, j => min(4, floor(j * 5 / m.promenadeNotes.length)), .62, 1.3); flash(m.graveChords, () => -1, .34, 1.6); if (t > m.last) petals.forEach((_, q) => petals[q] += .22 * exp(-(t - m.last) / 5)); return petals;
}

// ------------------------------------------------------------------ the moth: always one light ahead
function mothGoal(id, t, dur, out) {
  const P = PLACE[orient], L = orient === 'L', u = dur ? clamp(t / dur) : 0, q = T; let x, y, r = .02, near = 0;
  const loop = (cx, cy, rx, ry, w) => { x = cx + rx * cos(q * w) + .3 * rx * cos(q * w * 2.3 + 1); y = cy + ry * sin(q * w * 1.13) + .3 * ry * sin(q * w * 1.9); };
  if (id === 'white') { const w = rigs[0].at('small'); loop(w[0] + (L ? .20 : .11), w[1] - (L ? .20 : .13), .05, .035, .9); }
  else if (id === 'walk1') { const a = ease(u); loop(mix(L ? .05 : .05, P.moon[0] - .04, a), mix(0, P.moon[1] + .05, a), .07, .05, 1.1); }
  else if (id === 'blue') { const a = smooth(.50, .80, u); loop(mix(P.moon[0], P.window[0], a), mix(P.moon[1], P.window[1] - .02, a), mix(L ? .13 : .09, .012, a), mix(.10, .010, a), 1.0); }
  else if (id === 'walk2') { const a = ease(u * 1.1); loop(mix(P.window[0], P.lamp[0], a), mix(P.window[1], P.lamp[1] - .03, a), .05, .04, 1.3); }
  else if (id === 'green') { const m = SC.green.marks, w = smooth(m.build, m.climax, t) * (1 - smooth(m.settle, m.minor, t)), z = smooth(m.resolve - 3, m.resolve + 1, t); const R = (L ? .115 : .075) * (1 + .9 * w) * (1 - .55 * z); loop(P.lamp[0] - .02 * z, P.lamp[1] - .05, R, R * .8, 1.5 + 1.4 * w - .9 * z); }
  else if (id === 'walk3') { const a = ease(u); loop(mix(P.lamp[0], L ? -.55 : -.18, a), mix(P.lamp[1], L ? .05 : .08, a), .06, .05, 1.3); }
  else if (id === 'red') { const a = smooth(.05, .97, u); loop(mix(L ? -.45 : -.15, P.city[0] - (L ? .12 : .03), a), mix(L ? .02 : .02, P.city[1] + .06, a), .05, .05, 1.9); }
  else if (id === 'walk4') { const a = ease(u); loop(mix(P.city[0], L ? -.2 : 0, a), mix(P.city[1], L ? -.05 : .05, a), .07, .05, 1.3); }
  else if (id === 'yellow') { const a = smooth(.04, .34, u); loop(mix(L ? -.25 : .08, P.horse[0], a), mix(L ? -.02 : .12, P.horse[1] - .02, a), .05, .05, 1.6); if (L) x = min(x, .70); }
  else if (id === 'gate') { const m = SC.gate.marks, a = ease(t / m.ff), z = smooth(m.grave, m.last, t), R = mix(L ? .30 : .19, .035, z); loop(mix(P.horse[0], P.hub[0], a), mix(P.horse[1], P.hub[1], a), mix(.05, R, a), mix(.05, R, a), 1.1); }
  else if (id === 'after') { x = hub[0]; y = hub[1] - .055; near = 1; }
  else { x = .9; y = -.7; }
  out.x = x; out.y = y; out.near = near; return out;
}
const goal = { x: 0, y: 0, near: 0 };
function flyMoth(id, t, dur, dt) {
  mothGoal(id, t, dur, goal); let gx = goal.x, gy = goal.y;
  const touch = T - finger.at; if (touch < 2.2 && mode !== 'after') { const k = 1 - smooth(1.2, 2.2, touch); gx = mix(gx, finger.x, k * .85); gy = mix(gy, finger.y - .02, k * .85); }   // it follows a finger for a while
  if (!moth.seen) { moth.x = gx + .25; moth.y = gy - .35; moth.seen = true; }
  const h = min(dt, .05), k = 7.5, c = 3.6; moth.vx += (k * (gx - moth.x) - c * moth.vx + 1.1 * sin(T * 7.3) * (1 - goal.near)) * h; moth.vy += (k * (gy - moth.y) - c * moth.vy + 1.2 * sin(T * 8.9 + 1) * (1 - goal.near)) * h; moth.x += moth.vx * h; moth.y += moth.vy * h;
  const v = hypot(moth.vx, moth.vy), a = clamp(moth.vx * 1.6, -.9, .9) + .12 * sin(T * 2.1); moth.a += (a - moth.a) * min(1, h * 6); moth.flap += h * (goal.near ? 2.2 : 17 + 22 * min(v, 1)); moth.v = v;
}
const mothM = [1, 0, 0, 1, 0, 0];
function placeMoth(rig, size) { const f = .30 + .70 * abs(cos(moth.flap)), c = cos(moth.a), s = sin(moth.a), l = rig.layers[31]; const sx = size * f, sy = size * (1 - .08 * f); l.m[0] = c * sx; l.m[1] = s * sx; l.m[2] = -s * sy; l.m[3] = c * sy; l.m[4] = moth.x; l.m[5] = moth.y; l.parent = l.m; }

// ------------------------------------------------------------------ one picture of the evening
const F = { layersA: null, layersB: null, snow: { wind: [0, 0], color: null, size: .004 }, source: [0, 0], light: { x: 0, y: 0, z: .2, color: [1, .9, .7], power: 1 }, camera: cam };
function pose(k, id, t, own, loud) {
  const rig = rigs[k], s = SC[ACT[k]]; rig.reset(); const c = { t, T, S: s, loud: own ? loud : 0 };
  if (k === 4) { c.out = s.herd?.out; c.back = s.herd?.back; c.leapBar = s.bars ? barsAt(s.bars, s.marks.leap) : 1e9; const b = s.beats; c.beat = b ? barsAt(s.bars || b, t) + (own ? 0 : 0) : t * .9; }
  if (k === 5) { const va = innerWidth / innerHeight, asp = E.aspect, see = orient === 'L' ? (va > asp ? asp / va : 1) / .985 : (va > asp ? asp : va) / .565; c.s = min(1, see); c.turn = id === 'after' ? wheel(s.dur) : wheel(t); if (id === 'after') { c.step = T * 1.1; c.dance = .30; c.hit = 0; } else { c.step = count(s.danceList, t, .34); c.dance = smooth(marksOf('gate').ff - .2, marksOf('gate').ff + .4, t) * (.72 + .5 * loud); c.hit = hit(s.on, t, .2); } c.petal = lightPetals(id === 'after' ? s.dur : t); if (id === 'after') { petals.forEach((v, i) => petals[i] = mix(v, .58, smooth(0, 5, t))); rollAside(t, c); } hub[0] = PLACE[orient].hub[0] + (c.dx || 0); hub[1] = PLACE[orient].hub[1] + (c.dy || 0); }
  MOVES[k](rig, c); rig.layers[30].alpha = [1, 1, .45, .8, .8, .9][k]; placeMoth(rig, orient === 'L' ? .062 : .050); return rig;
}
// when all is said the wheel rolls to the side, a true roll, and leaves room for a note
const hub = [0, 0]; function rollAside(t, c) { const k = ease((t - 1.0) / 3.8); if (orient === 'L') { const hv = min(.75, innerWidth / innerHeight / 2), d = clamp(hv - .485 * c.s, 0, .29); c.dx = -d * k; c.turn -= d * k / (.47 * c.s); } else { c.dy = -.105 * k; } c.s *= orient === 'L' ? 1 : 1 - .14 * k; }
const barsAt = (b, t) => { if (!b.length) return t; if (t < b[0]) return (t - b[0]) / ((b[1] - b[0]) || 1); let l = 0, r = b.length; while (l < r) { const m = (l + r) >> 1; if (b[m] <= t) l = m + 1; else r = m; } const i = l - 1; const d = i + 1 < b.length ? b[i + 1] - b[i] : b[i] - b[i - 1]; return i + min(1, (t - b[i]) / d) + (i + 1 < b.length ? 0 : max(0, (t - b[i]) / d - 1) * .0); };

// through the soft chords the frame holds still: the horse is writing her other name. On the great chord it bursts into the wheel
const hitAt = (t, x, power) => { const age = t - x; return age >= 0 && age < .75 ? { x: hub[0], y: hub[1], age, power } : null; };
function gateEye(t) { const m = marksOf('gate'), y = PLACE[orient].hub[1], q = [[0, 1], [m.ff - .75, 1], [m.ff + .5, 1.75], [m.bells, 1.42], [m.promenade, 1.18], [m.run, 1.08], [m.last, 1], [m.last + 9, 1]]; let i = 0; while (i < q.length - 2 && t > q[i + 1][0]) i++; const a = q[i], b = q[i + 1], f = clamp((t - a[0]) / (b[0] - a[0])), z = exp(mix(Math.log(a[1]), Math.log(b[1]), f * f * (3 - 2 * f))); return [0, y * clamp((z - 1) * 3), z]; }
function draw(id, t, dt, A) {
  const cue = SC[id], dur = cue ? cue.dur : 1, g = SEG[id] || { a: 5 }, landed = cue && cue.marks.landed; let a = g.a, b = g.b ?? null; if (id === 'gate' && t > landed + .02) { a = 5; b = null; } if (id === 'after') { a = 5; b = null; }
  loudS += ((A.loud || 0) - loudS) * (1 - exp(-dt * 5)); flyMoth(id, t, dur, dt);
  const own = b === null, ra = pose(a, id, own ? t : SC[ACT[a]].dur, own, loudS), rb = b === null ? null : pose(b, id, id === 'gate' ? t : 0, id === 'gate', loudS);
  F.time = T; F.a = a; F.b = b; F.progress = b === null ? null : A.progress; F.energy = A.energy; F.loud = loudS; F.layersA = ra.layers; F.layersB = rb ? rb.layers : null; F.land = null; F.letters = null; F.nameColors = INK;
  if (id === 'white') { F.land = ra.land; F.land[30] = 1; F.land[31] = smooth(2, 5, t); if (A.letters) F.letters = A.letters; } else if (a === 0) F.land = null;
  const w = WIND[id] || WIND.after; const gust = id === 'yellow' ? 1 + 1.5 * smooth(cue.marks.leap - .2, cue.marks.leap + 1.5, t) : 1; F.snow.wind[0] = w[0] * gust; F.snow.wind[1] = w[1]; F.snow.size = orient === 'L' ? .0042 : .0032;
  // where the note is played
  const P = PLACE[orient]; let src = hub; if (b !== null) src = [moth.x, moth.y]; else if (a === 0) src = ra.at('small'); else if (a === 1) src = P.violin; else if (a === 2) src = P.lamp; else if (a === 3) src = P.drum; else if (a === 4) src = ra.at('horse'); F.source[0] = src[0]; F.source[1] = src[1];
  aim(F.light, moth.x, moth.y, .20, [.55, 1, 1.05, 1, .75, 1.1][a] + .25 * loudS, dt);
  // the eye
  const k = id === 'gate' ? gateEye(t) : key(CAM[orient][id] || CAM[orient].after, clamp(t / dur)); let z = k[2] * (1 + (calm ? 0 : .010 * loudS)), x = k[0] + (calm ? 0 : .004 * sin(T * .23)), y = k[1] + (calm ? 0 : .004 * sin(T * .19 + 1));
  if (id === 'gate' && b === null && !calm) z *= 1 + .012 * hit(cue.chordList, t, .5) + .02 * hit(cue.graveList, t, .7);
  const asp = E.aspect, va = innerWidth / innerHeight, hx = (va > asp ? asp : va) / 2 / z, hy = (va > asp ? asp / va : 1) / 2 / z; cam.x = clamp(x, -asp / 2 + hx, asp / 2 - hx); cam.y = clamp(y, -.5 + hy, .5 - hy); cam.zoom = z; cam.rot = 0;
  const dim = id === 'after' ? mix(.12, .30, smooth(0, 5, t)) : id === 'gate' ? .22 * smooth(2, 12, t) * (1 - smooth(cue.marks.ff - .1, cue.marks.ff + .7, t)) + .12 * smooth(cue.marks.last + 3, cue.marks.ring, t) : 0; F.dim = dim; F.vignette = a === 0 ? .34 : a === 5 ? .15 : .38;
  const m = id === 'gate' ? cue.marks : null, v = m ? rate(t) : 0; F.glyph = 0; F.shocks = null; if (id === 'yellow') { const l = SC.yellow.marks, p = PLACE[orient].horse, burst = (x, w) => { const age = t - x; return age >= 0 && age < .7 ? { x: p[0] * .3, y: p[1] * .6, age, power: w } : null; }; F.shocks = [burst(l.leap, .7), burst(l.phrases[l.phrases.length - 1], .8), burst(l.final, 1)].filter(Boolean); } F.persistence = v > .05 ? .80 * smooth(.05, .8, v) : 0;
  if (m) { if (b !== null) { F.glyph = smooth(3.4, 7.6, t) * (1 - smooth(m.ff - .55, m.ff + .06, t)); F.glyphColor = HORSE; F.dim = .22 * smooth(2, 12, t) * (1 - F.glyph) * (1 - smooth(m.ff - .1, m.ff + .7, t)); } F.shocks = [hitAt(t, m.ff + .06, 1.2), hitAt(t, m.last, 1.5)].filter(Boolean); if (v && !calm) { cam.x += .010 * v * sin(t * 71); cam.y += .010 * v * cos(t * 63); } const x = t - m.last; if (x >= 0 && !calm) cam.zoom *= 1 + .10 * exp(-x / .16); }
  E.frame(F);
}
const lamp = { x: 0, y: -.1, z: .3, p: .5 }; function aim(l, x, y, z, p, dt) { const k = 1 - exp(-dt * 4.5); lamp.x += (x - lamp.x) * k; lamp.y += (y - lamp.y) * k; lamp.z += (z - lamp.z) * k; lamp.p += (p - lamp.p) * k; l.x = lamp.x; l.y = lamp.y; l.z = lamp.z; l.power = lamp.p; }
const HORSE = [1, .84, .16], INK = [[.16, .14, .20], [.13, .27, .80], [.03, .44, .24], [.80, .13, .11], [.86, .58, .02]];           // a letter of the name in the colour of its picture
const A = { energy: zero, progress: zero, loud: 0, letters: null };

// ------------------------------------------------------------------ the door and the name
const letters = new Float32Array(24), dF = { a: 0, b: null, progress: null, energy: zero, loud: 0, land: new Float32Array(32), layersA: null, letters: null, nameColors: INK, snow: { wind: WIND.door, size: .004 }, source: [0, 0], light: { x: 0, y: -.1, z: .3, color: [1, .95, .85], power: .5 }, camera: { x: 0, y: 0, zoom: 1.02, rot: 0 }, dim: 0, vignette: .34 };
function drawDoor(t, dt = 1 / 60) {
  const r = rigs[0]; r.reset(); r.layers[31].alpha = 0; dF.time = T; dF.layersA = r.layers; dF.letters = null; dF.energy = zero; aim(dF.light, .5 * sin(T * .21), -.15 + .2 * sin(T * .17), .3, .5, dt); dF.snow.size = orient === 'L' ? .0042 : .0032;
  if (plan) dF.letters = spell(t);
  E.frame(dF);
}
function spell(t) { for (let i = 0; i < 24; i++) letters[i] = 0; const n = plan.length; plan.forEach((p, j) => { letters[p.i] = smooth(p.t - .28, p.t + .42, t) * (1 - smooth(plan.end + .2 + j * .07, plan.end + 1.7 + j * .07, t)); }); [...shown].forEach((c, i) => { if (!plan.some(p => p.i === i)) letters[i] = min(...[i - 1, i + 1].map(q => letters[q] ?? 1)); }); return letters; }
const shown = NAME ? NAME[0].toUpperCase() + NAME.slice(1) : '';

// ------------------------------------------------------------------ words on the painting
function placeLines() { const asp = E.aspect, va = innerWidth / innerHeight, s = va > asp ? innerWidth / asp : innerHeight, w = innerWidth, h = innerHeight, m = max(18, w * .035);
  for (const e of lineEls) { const [x, y, wd, al] = e.l[orient], n = e.el; let px = w / 2 + x * s, pw = min(wd * s, w - 2 * m); n.className = 'line on-' + e.l.cue + ' ' + e.l.ink + (e.l.big ? ' big' : '') + ' ' + al + (e.on ? ' on' : '');
    if (al === 'center') px = (w - pw) / 2; px = clamp(px, m, max(m, w - m - pw)); n.style.left = px + 'px'; n.style.width = pw + 'px'; n.style.top = clamp(h / 2 + y * s, h * .05, h * .90) + 'px'; } }
function buildLines() { const box = $('#words'); box.textContent = ''; lineEls = LINES.map(l => { const el = document.createElement('p'); el.className = 'line'; let i = 0; l.text.split('\n').forEach((row, r) => { if (r) el.append(document.createElement('br')); for (const w of row.split(' ')) { const s = document.createElement('span'); s.textContent = w; s.style.transitionDelay = i++ * 85 + 'ms'; el.append(s, ' '); } }); box.append(el); return { l, el, on: false }; }); placeLines(); }
const when = (v, id) => { if (typeof v === 'number') return v; const m = /^(\w+)([+-][\d.]+)?$/.exec(v), k = SC[id].marks[m[1]]; return (Array.isArray(k) ? k[0] : k ?? SC[id].dur) + (+m[2] || 0); };
function speak(id, t) { let said = ''; for (const e of lineEls) { const on = e.l.cue === id && t >= (id === 'after' ? e.l.t[0] : when(e.l.t[0], id)) && t < (id === 'after' ? e.l.t[1] : when(e.l.t[1], id)); if (on !== e.on) { e.on = on; e.el.classList.toggle('on', on); if (on) $('#spoken').textContent = e.l.text.replace(/\n/g, ' '); } } }

// ------------------------------------------------------------------ the running of it
const follows = { white: 'walk1', walk1: 'blue', blue: 'walk2', walk2: 'green', green: 'walk3', walk3: 'red', red: 'walk4', walk4: 'yellow', yellow: 'gate' };
function ask(id) { const g = SEG[id]; if (!g) return; E.load(g.a); if (g.b != null) E.load(g.b); S.prefetch(id).catch(() => {}); }
async function begin() {
  if (mode !== 'door' || running) return; if (params.has('from')) { const [id, t] = params.get('from').split(','); if (SEG[id]) return go(id, +t || 0); }   // ?from=gate,100 starts later
  running = true; root.classList.add('playing'); root.classList.remove('door'); await S.unlock(); if (params.has('mute')) S.mute(true); S.prefetch('violin'); S.prefetch('white'); ask('walk1');
  spellOut();
  await Promise.all([S.prefetch('violin'), S.prefetch('white'), E.load(0)]).catch(() => {}); plan = S.violin(shown || '', { at: S.now + 1.1 }); planAt = plan.at; mode = 'name'; const v = await S.play('white', { at: plan.at + plan.end + .9 }); wake();
}
async function go(id, from = 0) {                                            // jump to any part of the evening
  await S.unlock(); if (params.has('mute')) S.mute(true); running = true; root.classList.add('playing'); root.classList.remove('door', 'after', 'ended'); $('#letter').classList.remove('on'); scrollTo({ top: 0, behavior: 'smooth' }); S.stop(.5); plan = null; asked = {}; const g = SEG[id]; await Promise.all([E.load(g.a), g.b != null ? E.load(g.b) : 0, S.prefetch(id)]); await S.play(id, { at: S.now + .6, offset: from }); mode = 'show'; seg = id; segT = 0; lineEls.forEach(e => { e.on = false; e.el.classList.remove('on'); }); wake(); if (follows[id]) ask(follows[id]);
}
function finish() { mode = 'after'; afterAt = S.clock; ended = false; root.classList.add('after'); try { localStorage.setItem('seen', '1'); } catch {} plan = S.violin(shown || '', { at: S.now + 4.5, pace: 1.12 }); }

function frame(ms) {
  requestAnimationFrame(frame); const now = ms / 1000, dt = min(.1, max(0, now - last)); last = now; if (document.hidden) return;
  if (S.paused && mode !== 'door') { if (!E.stats.settled) return; T += dt * .0; return; } T += dt;
  if (scrollY > innerHeight * .98) return;                                   // the programme covers the picture
  if (mode === 'door') return drawDoor(0, dt);
  S.tick();
  if (mode === 'name') { if (S.cue === 'white' && S.t >= 0 && S._voices.some(v => v.id === 'white' && S.clock >= v.t0)) { mode = 'show'; seg = 'white'; moth.seen = false; } else { const t = S.clock - planAt; return drawDoor(t, dt); } }
  if (mode === 'show') {
    if (S.cue) { seg = S.cue; segT = S.t; } const id = seg, t = segT, m = SC[id].marks, nx = follows[id];
    if (nx && !asked[nx] && t > 4) { asked[nx] = 1; ask(nx); } if (nx && asked[nx] !== 2 && t > m.next - 2.4 && S.ready(nx)) { asked[nx] = 2; S.follow(nx); }
    if (id === 'gate' && t > m.ring) return finish(), draw('gate', t, dt, A);
    A.energy = S.energy; A.progress = S.progress; A.loud = S.loud; const since = S.clock - planAt; A.letters = id === 'white' && plan && since < plan.end + 4 ? spell(since) : null; draw(id, t, dt, A); speak(id, t); tint(id, t); return;
  }
  const t = S.clock - afterAt; A.energy = S.energy; A.loud = 0; draw('after', t, dt, A); speak('after', t);
  if (!ended && t > 3.7) { ended = true; $('#letter').classList.add('on'); root.classList.add('ended'); }
}
let tinted = -1; function tint(id, t) { const g = SEG[id], k = g.b != null && t > SC[id].dur * .5 ? g.b : g.a; if (k !== tinted) { tinted = k; root.style.setProperty('--paper', PAPER[k]); $('meta[name=theme-color]').content = PAPER[k]; document.querySelectorAll('#stars button').forEach((b, i) => b.setAttribute('aria-current', i === k)); } }

// ------------------------------------------------------------------ hands
let idle = 0; function wake() { root.classList.add('awake'); clearTimeout(idle); idle = setTimeout(() => root.classList.remove('awake'), 2600); }
function pic(e) { const p = E.fromScreen(e.clientX, e.clientY); return Array.isArray(p) ? p : [p.x, p.y]; }
function hands(c) {
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse') wake(); if (e.target.closest && e.target.closest('#programme')) return; const [x, y] = pic(e); finger.x = x; finger.y = y; finger.at = T; E.pointer(e.clientX, e.clientY, e.buttons > 0, T); }, { passive: true });
  c.addEventListener('pointerdown', e => { const [x, y] = pic(e); finger.x = x; finger.y = y; finger.at = T; E.pointer(e.clientX, e.clientY, true, T); wake(); }); addEventListener('pointerup', e => E.pointer(e.clientX, e.clientY, false, T));
  addEventListener('keydown', e => { if (e.target.closest('input,textarea,pre')) return; if (e.key === ' ' && mode !== 'door') { e.preventDefault(); toggle(); } else if (mode !== 'door' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { const k = SEG[seg || 'white'].a, n = clamp(k + (e.key === 'ArrowRight' ? 1 : -1), 0, 5); go(ACT[n]); } else if (e.key === 'm') sound(); });
}
function toggle() { if (S.paused) S.resume(); else S.pause(); root.classList.toggle('paused', S.paused); $('#pause').setAttribute('aria-label', S.paused ? 'Continue' : 'Pause'); wake(); }
function sound() { S.mute(!S.muted); root.classList.toggle('muted', S.muted); $('#mute').setAttribute('aria-label', S.muted ? 'Sound on' : 'Sound off'); wake(); }

// the picture is exactly as tall as what the browser leaves free; a phone may be turned at any moment
const fit = () => root.style.setProperty('--h', innerHeight + 'px'), facing = () => innerWidth / innerHeight < .85 ? 'P' : 'L';
async function turn(o) {
  orient = root.dataset.orient = o; E.setOrient(o); rigs = ACT.map((_, k) => new Rig(meta.scenes[k][o], o)); moth.seen = false; const g = mode === 'after' ? { a: 5 } : SEG[seg] || { a: 0 };
  await E.load(g.a); if (g.b != null) await E.load(g.b); if (mode === 'name') spellOut(); if (follows[seg]) ask(follows[seg]);
}
const spellOut = () => E.setName(shown || 'Chagall', 'Caveat', orient === 'L' ? { x: 0, y: 0, w: 1.05, h: .30 } : { x: 0, y: -.04, w: .46, h: .22 });
async function open() {
  root.classList.add('door'); const c = $('#painting'); fit(); orient = root.dataset.orient = facing(); S = new Sound({ base: BASE }); const say = LETTER.lines.map(t => { const p = document.createElement('p'); p.textContent = t.replace('{name}', NAME.toLowerCase()).trim(); return p; }), sg = document.createElement('p'); sg.className = 'sign'; sg.textContent = LETTER.sign; $('#letter').append(...say, sg);
  const [m, , eng] = await Promise.all([fetch(BASE + 'data/scenes.json').then(r => r.json()), S.load(), Engine.create(c, { base: BASE, orient }).catch(e => (console.warn(e), null)), document.fonts.load('700 60px Caveat', shown || 'Chagall').catch(() => {})]); meta = m; E = eng;
  if (!E) { root.classList.add('still'); $('#door p').textContent = 'This browser cannot paint. Please open the link in a newer Safari, Chrome or Firefox.'; return; }
  rigs = ACT.map((_, k) => new Rig(m.scenes[k][orient], orient)); for (const [id, q] of Object.entries(S.score.cues)) { const r = SC[id] = readScore(q); r.beats = r.marks.beats; r.bars = r.marks.bars; if (id === 'yellow') { const m = r.marks, first = r.bars.findIndex(b => b > m.phrases[1] + 4), order = [2, 3, 1, 0, 4, 5, 6, 7], back = m.phrases[m.phrases.length - 1] - .12; r.herd = { out: [], back: [] }; order.forEach((h, j) => { r.herd.out[h] = r.bars[first + j]; r.herd.back[h] = back + j * .26; }); } } const g = SC.gate; g.chordList = g.marks.chords.map(t => ({ t, vel: 90 })); g.graveList = g.marks.graveChords.map(t => ({ t, vel: 90 })); g.beats = null; g.danceList = []; for (const o of g.on) if (o.t - (g.danceList[g.danceList.length - 1]?.t ?? -9) > .40) g.danceList.push(o);
  await E.load(0); await document.fonts.load('700 200px Caveat', 'H100').catch(() => {}); E.setGlyphs([null, null, null, null, 'H100'], 'Caveat'); if (!params.has('still')) { const r = rigs[0]; r.reset(); await E.calibrate({ ...dF, time: 0, layersA: r.layers }).catch(() => {}); } buildLines(); hands(c); let wide = innerWidth; addEventListener('resize', () => { if (root.classList.contains('ended') && innerWidth === wide) return; wide = innerWidth; fit(); E.resize(); const o = facing(); if (o !== orient) turn(o); placeLines(); });
  $('#begin').addEventListener('click', begin); $('#pause').addEventListener('click', toggle); $('#mute').addEventListener('click', sound); document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => go(b.dataset.go))); S.onstate = s => root.classList.toggle('asleep', s !== 'running' && !S.paused && mode !== 'door'); try { if (localStorage.getItem('seen') || hash === 'programme') root.classList.add('seen'); } catch {}
  root.classList.add('ready'); S.prefetch('violin').catch(() => {}); S.prefetch('white').catch(() => {}); if (!params.has('still')) requestAnimationFrame(frame); window.__ready = true;
}
if (!NAME) $('#cipher').innerHTML = '<b>The violin plays nothing but a name,</b> spelled with the cipher Ravel used for Haydn. Tonight it is Chagall’s. It is the first sound and the last.';
for (const p of document.querySelectorAll('.ride pre')) { const b = document.createElement('button'), code = p.textContent; b.type = 'button'; b.textContent = 'copy'; b.onclick = async () => { try { await navigator.clipboard.writeText(code); b.textContent = 'copied'; } catch { getSelection().selectAllChildren(p); b.textContent = 'selected'; } setTimeout(() => b.textContent = 'copy', 1800); }; p.append(b); }
// for the workshop: any moment of the evening without sound, exactly reproducible
const eB = new Float32Array(88), pB = new Float32Array(88);
window.__show = async (id, t, wall = null, warm = 1.2) => { mode = 'test'; root.classList.remove('door'); root.classList.add('playing'); const g = SEG[id] || { a: 5 }; await E.load(g.a); if (g.b != null) await E.load(g.b); $('#words').style.display = '';
  const at = u => { const c = S.score.cues[id]; eB.fill(0); if (c) for (const [s, k, v, d] of c.notes) { if (s > u) break; const x = (v / 100) * exp(-(u - s) / max(.24, 1.9 * 2 ** (-k / 22))); if (x > eB[k]) eB[k] = min(1, x); } A.energy = eB; if (c) { S.progressAt(id, u, pB); A.progress = pB; const L = c.loud, i = clamp(floor(u * c.loudHz), 0, L.length - 1); A.loud = L[i] / 255; } };
  T = (wall ?? t + 100) - warm; const n = max(1, Math.round(warm * 30)); moth.seen = false; for (let i = 0; i <= n; i++) { const u = max(0, t - warm + warm * i / n); at(u); T += warm / n; draw(id, u, warm / n, A); } speak(id, t); tint(id in SEG ? id : 'gate', t); if (id === 'after') { $('#letter').classList.add('on'); root.classList.add('after', 'ended'); } };
window.__name = async (text, t) => { mode = 'test'; root.classList.remove('door'); plan = melody(text); E.setName(text, 'Caveat', orient === 'L' ? { x: 0, y: 0, w: 1.05, h: .30 } : { x: 0, y: -.04, w: .46, h: .22 }); for (let i = 0; i < 20; i++) { T += 1 / 30; drawDoor(t); } };
window.__state = () => ({ ctx: S.ctx && S.ctx.state, clock: +S.clock.toFixed(2), mode, seg, t: +segT.toFixed(2), cue: S.cue, voices: S._voices.map(v => v.id), fps: Math.round(E.stats.fps), scale: E.stats.scale, ended }); window.__go = go;
open();
