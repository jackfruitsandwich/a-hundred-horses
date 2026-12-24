// Your own picture, painted by paint.py: it falls out of noise, every stroke along a straight line, and stays wet under your finger.
import { Engine } from './engine.js';
const I = [1, 0, 0, 1, 0, 0], { sin, min, max, hypot } = Math, ease = t => { t = min(1, max(0, t)); return t * t * (3 - 2 * t); };
export async function yours(canvas, b64, aspect, scale) {
  const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))])), none = 'data:application/octet-stream;base64,';
  const E = await Engine.create(canvas, { orient: aspect < 1 ? 'P' : 'L', url: k => k === 's' ? url : none }); E.aspect = aspect * scale; E.resize(); await E.load(0);
  const layers = Array.from({ length: 32 }, () => ({ m: I, parent: I, wave: [0, 0, 0, 0], gain: 1, alpha: 1, depth: 0 })), land = new Float32Array(32), energy = new Float32Array(88), light = { x: 0, y: 0, z: .2, color: [1, .93, .78], power: .9 };
  let start = null, last = 0, T = 0, hand = null; const at = e => { const p = E.fromScreen(e.clientX, e.clientY); return Array.isArray(p) ? p : [p.x, p.y]; };
  addEventListener('resize', () => E.resize()); canvas.addEventListener('pointermove', e => { hand = at(e); E.pointer(e.clientX, e.clientY, e.buttons > 0, T); }); canvas.addEventListener('pointerdown', e => { hand = at(e); E.pointer(e.clientX, e.clientY, true, T); }); canvas.addEventListener('dblclick', () => { start = T; });
  const frame = ms => { requestAnimationFrame(frame); const n = ms / 1000; T += min(.1, max(0, n - last)); last = n; start ??= T; const t = T - start; land.fill(ease((t - 1.6) / 9));
    const goal = hand || [.45 * sin(T * .23) * E.aspect, .3 * sin(T * .31 + 1)]; light.x += (goal[0] - light.x) * .06; light.y += (goal[1] - light.y) * .06;
    for (let k = 0; k < 88; k++) energy[k] *= .965; if (t > 11 && Math.random() < .02) energy[8 + Math.random() * 78 | 0] = .5;      // a key struck now and then
    E.frame({ time: T, a: 0, b: null, progress: null, energy, layersA: layers, land: t < 12 ? land : null, snow: { wind: [.012, .03], size: .004 }, source: [light.x, light.y], light, camera: { x: 0, y: 0, zoom: 1, rot: 0 }, vignette: .3 }); };
  requestAnimationFrame(frame); return E;
}
