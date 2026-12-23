// Every texture is drawn here in code: noise, felt, faces, kits.
import * as THREE from 'three';
import { rng, TAU } from '../core/math.js';

export const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; };
/** Path of a box with round corners; older phones have none of their own. */
export const rounded = (g, x, y, w, h, r) => { if (g.roundRect) return g.roundRect(x, y, w, h, r); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
export const tex = (c, { srgb = true, repeat = false, aniso = 8, mip = true } = {}) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.generateMipmaps = mip; if (!mip) t.minFilter = THREE.LinearFilter; return t; };

/** Tiling noise: r,g = soft clouds, b = finer grain, a = white. */
export function noiseTexture(n = 256) {
  const r = rng(91), lay = (cells) => { const g = Float32Array.from({ length: cells * cells }, () => r()); return (x, y) => { x *= cells; y *= cells; const xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); const G = (a, b) => g[(((b % cells) + cells) % cells) * cells + (((a % cells) + cells) % cells)]; return (G(xi, yi) * (1 - fx) + G(xi + 1, yi) * fx) * (1 - fy) + (G(xi, yi + 1) * (1 - fx) + G(xi + 1, yi + 1) * fx) * fy; }; };
  const fb = (c) => { const L = [lay(c), lay(c * 2), lay(c * 4), lay(c * 8)]; return (x, y) => (L[0](x, y) * 8 + L[1](x, y) * 4 + L[2](x, y) * 2 + L[3](x, y)) / 15; }, A = fb(4), B = fb(5), Cc = fb(16), d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = (y * n + x) * 4, u = x / n, v = y / n; d[i] = A(u, v) * 255; d[i + 1] = B(u, v) * 255; d[i + 2] = Cc(u, v) * 255; d[i + 3] = r() * 255; }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
/** Pressed wool: thousands of short curled fibres. rg = normal, b = brightness, a = height. */
export function feltTexture(n = 512) {
  const [c, g] = canvas(n, n), r = rng(17); g.fillStyle = '#6a6a6a'; g.fillRect(0, 0, n, n); g.lineCap = 'round';
  for (let i = 0; i < 15000; i++) { const x = r() * n, y = r() * n, a = r() * TAU, l = r.range(7, 26), b = r.range(-1.2, 1.2), k = Math.floor(r.range(40, 215)); g.strokeStyle = `rgba(${k},${k},${k},${r.range(0.2, 0.55)})`; g.lineWidth = r.range(0.7, 1.7); for (const ox of x < 30 ? [0, n] : x > n - 30 ? [0, -n] : [0]) for (const oy of y < 30 ? [0, n] : y > n - 30 ? [0, -n] : [0]) { g.beginPath(); g.moveTo(x + ox, y + oy); g.quadraticCurveTo(x + ox + Math.cos(a) * l * 0.5, y + oy + Math.sin(a) * l * 0.5, x + ox + Math.cos(a + b) * l, y + oy + Math.sin(a + b) * l); g.stroke(); } }
  const s = g.getImageData(0, 0, n, n).data, d = new Uint8Array(n * n * 4), H = (x, y) => s[(((y + n) % n) * n + ((x + n) % n)) * 4];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = (y * n + x) * 4, dx = H(x + 1, y) - H(x - 1, y), dy = H(x, y + 1) - H(x, y - 1); d[i] = Math.max(0, Math.min(255, 128 - dx * 0.8)); d[i + 1] = Math.max(0, Math.min(255, 128 - dy * 0.8)); d[i + 2] = H(x, y); d[i + 3] = H(x, y); }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}

/** Painted faces, mixed from parts: row 0 eyes, rows 1-2 mouths, row 3 brows. */
export const EYES = { open: 0, shut: 1, happy: 2, dizzy: 3 }, MOUTH = { calm: 4, smile: 5, grin: 6, shout: 7, grit: 8, sad: 9, smirk: 10, tongue: 11 }, BROW = { calm: 12, angry: 13, sad: 14, up: 15 };
export function faceTexture() {
  const S = 256, [c, g] = canvas(S * 4, S * 4), INK = '#2a1a17'; g.lineCap = 'round'; g.lineJoin = 'round';
  const cell = (i, f) => { g.save(); g.translate((i % 4) * S + S / 2, Math.floor(i / 4) * S + S / 2); g.beginPath(); g.rect(-S / 2 + 1, -S / 2 + 1, S - 2, S - 2); g.clip(); g.strokeStyle = g.fillStyle = INK; g.lineWidth = 11; f(); g.restore(); };
  const both = (f) => { for (const s of [-1, 1]) { g.save(); g.translate(s * 45, -4); g.scale(s, 1); f(s); g.restore(); } };
  cell(EYES.open, () => both((s) => { g.beginPath(); g.ellipse(0, 0, 15, 23, 0, 0, TAU); g.fill(); g.fillStyle = '#fff6e4'; g.beginPath(); g.ellipse(s * 5, -9, 5, 7, 0, 0, TAU); g.fill(); g.fillStyle = INK; }));
  cell(EYES.shut, () => both(() => { g.beginPath(); g.moveTo(-16, 2); g.quadraticCurveTo(0, 10, 16, 2); g.stroke(); }));
  cell(EYES.happy, () => both(() => { g.beginPath(); g.moveTo(-17, 9); g.quadraticCurveTo(0, -22, 17, 9); g.stroke(); }));
  cell(EYES.dizzy, () => both(() => { g.lineWidth = 9; g.beginPath(); g.moveTo(-14, -14); g.lineTo(14, 14); g.moveTo(14, -14); g.lineTo(-14, 14); g.stroke(); }));
  const M = (f) => { g.translate(0, 52); f(); }, lips = (path, inner) => { g.beginPath(); path(); g.closePath(); g.fillStyle = '#571c1a'; g.fill(); if (inner) { g.save(); g.clip(); inner(); g.restore(); } g.beginPath(); path(); g.closePath(); g.lineWidth = 8; g.stroke(); };
  cell(MOUTH.calm, () => M(() => { g.beginPath(); g.moveTo(-15, 0); g.quadraticCurveTo(0, 5, 15, 0); g.stroke(); }));
  cell(MOUTH.smile, () => M(() => { g.beginPath(); g.moveTo(-28, -6); g.quadraticCurveTo(0, 22, 28, -6); g.stroke(); }));
  cell(MOUTH.grin, () => M(() => lips(() => { g.moveTo(-34, -10); g.quadraticCurveTo(0, 0, 34, -10); g.quadraticCurveTo(24, 32, 0, 32); g.quadraticCurveTo(-24, 32, -34, -10); }, () => { g.fillStyle = '#fff3dc'; g.fillRect(-40, -14, 80, 16); g.fillStyle = '#d2584d'; g.beginPath(); g.ellipse(0, 32, 20, 13, 0, 0, TAU); g.fill(); })));
  cell(MOUTH.shout, () => M(() => lips(() => g.ellipse(0, 8, 17, 23, 0, 0, TAU), () => { g.fillStyle = '#d2584d'; g.beginPath(); g.ellipse(0, 28, 14, 10, 0, 0, TAU); g.fill(); })));
  cell(MOUTH.grit, () => M(() => { lips(() => { g.moveTo(-26, -6); g.lineTo(26, -6); g.quadraticCurveTo(32, 2, 26, 12); g.lineTo(-26, 12); g.quadraticCurveTo(-32, 2, -26, -6); }, () => { g.fillStyle = '#fff3dc'; g.fillRect(-40, -10, 80, 30); }); g.lineWidth = 4; g.beginPath(); for (const x of [-14, 0, 14]) { g.moveTo(x, -6); g.lineTo(x, 12); } g.stroke(); }));
  cell(MOUTH.sad, () => M(() => { g.beginPath(); g.moveTo(-22, 12); g.quadraticCurveTo(0, -12, 22, 12); g.stroke(); }));
  cell(MOUTH.smirk, () => M(() => { g.beginPath(); g.moveTo(-20, 5); g.quadraticCurveTo(8, 10, 24, -8); g.stroke(); }));
  cell(MOUTH.tongue, () => M(() => { g.beginPath(); g.moveTo(-20, 0); g.quadraticCurveTo(0, 6, 20, -2); g.stroke(); g.fillStyle = '#d2584d'; g.lineWidth = 6; g.beginPath(); g.moveTo(4, 5); g.lineTo(5, 17); g.quadraticCurveTo(12, 25, 18, 16); g.lineTo(17, 3); g.closePath(); g.fill(); g.stroke(); }));
  const B = (y, a, k) => () => { g.lineWidth = 13; both(() => { g.save(); g.translate(0, -40 + y); g.rotate(a); g.beginPath(); g.moveTo(-17, 3); g.quadraticCurveTo(0, -k, 17, 3); g.stroke(); g.restore(); }); };
  cell(BROW.calm, B(0, 0.05, 6)); cell(BROW.angry, B(12, 0.42, 2)); cell(BROW.sad, B(-2, -0.38, 5)); cell(BROW.up, B(-16, 0, 12));
  return tex(c, { aniso: 8 });
}
