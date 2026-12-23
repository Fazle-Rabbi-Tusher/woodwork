// Painted alphabet blocks: the title, the goal celebration and the train's score all use them.
import * as THREE from 'three';
import { Geo, KIND } from './geo.js';
import { canvas, rounded, tex } from './textures.js';
import { rng } from '../core/math.js';

const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!-?*', COLS = 8, ROWS = 5, CELL = 192;
export const INK = { blue: '#1f5fb4', red: '#cf332a', gold: '#e59a16', green: '#3c7f45', ink: '#2e2230' };
const cache = {};
function atlas(ink) {
  if (cache[ink]) return cache[ink]; const [c, g] = canvas(COLS * CELL, ROWS * CELL), r = rng(ink.length * 31 + 5);
  [...CHARS].forEach((ch, i) => {
    const x = (i % COLS) * CELL, y = Math.floor(i / COLS) * CELL, S = CELL; g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, S, S); g.clip(); g.fillStyle = '#e4b87c'; g.fillRect(0, 0, S, S); for (let k = 0; k < 26; k++) { g.strokeStyle = `rgba(150,96,46,${0.08 + r() * 0.16})`; g.lineWidth = 1 + r() * 3; const yy = r() * S; g.beginPath(); g.moveTo(0, yy); g.bezierCurveTo(S * 0.3, yy + r() * 10 - 5, S * 0.7, yy + r() * 10 - 5, S, yy + r() * 8 - 4); g.stroke(); }
    const rr = (m, q, col) => { g.fillStyle = col; g.beginPath(); rounded(g, m, m, S - 2 * m, S - 2 * m, q); g.fill(); }; rr(9, 18, ink); rr(21, 11, '#f8eacb'); g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.font = '400 140px "Alfa Slab One"'; const m = g.measureText(ch), h = m.actualBoundingBoxAscent - m.actualBoundingBoxDescent, k = Math.min(1, (S - 58) / m.width);
    g.save(); g.translate(S / 2, S / 2 + h / 2); g.scale(k, 1); if (ch === '*') { g.font = '400 210px "Alfa Slab One"'; g.fillText('*', 0, 62); } else g.fillText(ch, 0, 0); g.restore();
    for (let k2 = 0; k2 < 16; k2++) { g.fillStyle = r() < 0.5 ? 'rgba(248,234,203,.55)' : 'rgba(214,166,104,.7)'; g.beginPath(); g.ellipse(r() * S, r() * S, 1 + r() * 4, 0.8 + r() * 2, r() * 3, 0, 7); g.fill(); } g.restore();
  });
  return (cache[ink] = new THREE.MeshStandardMaterial({ map: tex(c), roughness: 0.5 }));
}
/** A cube of half-size s with the same letter on every side. */
export function letterBlock(ch, s = 0.6, ink = INK.blue) {
  const i = Math.max(0, CHARS.indexOf(ch)), u = (i % COLS) / COLS, v = 1 - (Math.floor(i / COLS) + 1) / ROWS, key = `${ch}-${s}`; let g = geoCache.get(key);
  if (!g) { const b = new Geo(); b.box(2 * s, 2 * s, 2 * s, { bevel: s * 0.12, kind: KIND.wood, buv: 0.018 }); g = b.finish(false); g.deleteAttribute('color'); const a = g.attributes.uv; for (let k = 0; k < a.count; k++) a.setXY(k, u + (a.getX(k) * 0.97 + 0.015) / COLS, v + (a.getY(k) * 0.97 + 0.015) / ROWS); geoCache.set(key, g); }
  const m = new THREE.Mesh(g, atlas(ink)); m.castShadow = m.receiveShadow = true; return m;
}
const geoCache = new Map();
