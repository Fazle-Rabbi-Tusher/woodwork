// Things to knock over: skittles, tin cans and a hoop, each with a physics body of the same shape and weight.
import * as THREE from 'three';
import { Geo, KIND } from './geo.js';
import { toybox } from './materials.js';
import { can, prism, box } from '../physics/rigid.js';

const cache = {}, make = (k, f) => cache[k] || (cache[k] = f()), mesh = (g, m) => { const q = new THREE.Mesh(g, m || toybox()); q.castShadow = q.receiveShadow = true; return q; };
const ngon = (r, n) => Array.from({ length: n }, (_, i) => { const a = (-i / n) * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r]; });
export const PROPS = {
  can: (c = '#cf332a') => ({ shape: make('canS', () => can(0.17, 0.23, 12)), m: 0.12, s: 0.2, e: 0.3, mu: 0.42, kind: 'tin', mesh: () => mesh(make('can' + c, () => { const g = new Geo(); g.lathe([[0, -0.23], [0.155, -0.23], [0.17, -0.215], [0.17, -0.2], [0.163, -0.19]], { kind: KIND.metal, color: '#cfd4d8', seg: 24 }); g.lathe([[0.163, -0.19], [0.163, 0.19]], { kind: KIND.solid, color: c, seg: 24 }); g.lathe([[0.166, -0.05], [0.166, 0.07]], { kind: KIND.solid, color: '#f8eacb', seg: 24 }); g.lathe([[0.163, 0.19], [0.17, 0.2], [0.17, 0.215], [0.155, 0.23], [0.15, 0.215], [0, 0.215]], { kind: KIND.metal, color: '#cfd4d8', seg: 24 }); return g.finish(); })) }),
  skittle: (c = '#cf332a') => ({ shape: make('skS', () => prism(ngon(0.115, 8), 0.42)), m: 0.5, s: 0.2, e: 0.35, mu: 0.4, kind: 'wood', mesh: () => mesh(make('sk' + c, () => { const g = new Geo(); g.lathe([[0, -0.42], [0.1, -0.42], [0.115, -0.4], [0.15, -0.22], [0.145, -0.08], [0.085, 0.1], [0.062, 0.17]], { kind: KIND.wood, color: '#e9c792', seg: 22 }); g.lathe([[0.066, 0.13], [0.069, 0.15], [0.066, 0.185]], { kind: KIND.solid, color: c, seg: 22 }); g.lathe([[0.062, 0.18], [0.095, 0.245], [0.108, 0.315], [0.085, 0.385], [0.04, 0.418], [0, 0.424]], { kind: KIND.wood, color: '#e9c792', seg: 22 }); return g.finish(); })) }),
  plank: (c = '#d9a05e') => ({ shape: make('plS', () => box(0.62, 0.07, 0.17)), m: 3, s: 0.5, e: 0.25, mu: 0.5, kind: 'wood', mesh: () => mesh(make('pl' + c, () => { const g = new Geo(); g.box(1.24, 0.14, 0.34, { bevel: 0.02, kind: KIND.wood, color: c }); return g.finish(); })) }),
};
