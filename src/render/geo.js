// Mesh builder: turned (lathe), lofted and tubed parts merged into one buffer with per-vertex bone, colour and kind.
import * as THREE from 'three';
import { TAU } from '../core/math.js';

export const KIND = { paint: 0, solid: 1, fibre: 2, metal: 3, wood: 4 };
const _c = new THREE.Color(), _v = new THREE.Vector3(), _n = new THREE.Vector3(), _m3 = new THREE.Matrix3();
export const mat = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));

/** Global fineness for turned and tubed parts: 1 = close-up quality, lower = cheaper version for shadows and distance. */
export const DETAIL = { k: 1 };
const fine = (n, min) => Math.max(min, Math.round(n * DETAIL.k));
export class Geo {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.bone = []; this.col = []; this.kind = []; this.sway = []; this.loc = []; this.idx = []; this.n = 0; }
  /** rows x cols grid of points; smooth normals, optional closed columns. */
  grid(rows, o = {}) {
    const R = rows.length, Cc = rows[0].length, base = this.n, m = o.m, rect = o.uv || [0, 0, 1, 1], P = [], N = [], wrap = o.wrap !== false; if (m) _m3.getNormalMatrix(m);
    for (const row of rows) for (const q of row) { _v.set(q[0], q[1], q[2]); P.push(_v.x, _v.y, _v.z); N.push(0, 0, 0); }
    const at = (r, c) => r * Cc + c, face = (a, b, c) => { const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2], ux = P[b * 3] - ax, uy = P[b * 3 + 1] - ay, uz = P[b * 3 + 2] - az, vx = P[c * 3] - ax, vy = P[c * 3 + 1] - ay, vz = P[c * 3 + 2] - az, nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; if (nx * nx + ny * ny + nz * nz < 1e-18) return; for (const i of [a, b, c]) { N[i * 3] += nx; N[i * 3 + 1] += ny; N[i * 3 + 2] += nz; } this.idx.push(base + a, base + b, base + c); };
    for (let r = 0; r < R - 1; r++) { if (rows[r].cut) continue; for (let c = 0; c < Cc - 1; c++) { face(at(r, c), at(r, c + 1), at(r + 1, c + 1)); face(at(r, c), at(r + 1, c + 1), at(r + 1, c)); } }
    if (wrap) for (let r = 0; r < R; r++) { const a = at(r, 0) * 3, b = at(r, Cc - 1) * 3; for (let k = 0; k < 3; k++) N[a + k] = N[b + k] = N[a + k] + N[b + k]; }
    for (let r = 0; r < R; r++) if (rows[r].pole) { let x = 0, y = 0, z = 0; for (let c = 0; c < Cc; c++) { x += N[at(r, c) * 3]; y += N[at(r, c) * 3 + 1]; z += N[at(r, c) * 3 + 2]; } for (let c = 0; c < Cc; c++) { N[at(r, c) * 3] = x; N[at(r, c) * 3 + 1] = y; N[at(r, c) * 3 + 2] = z; } }
    _c.set(o.color || '#ffffff'); const cr = _c.r, cg = _c.g, cb = _c.b;
    let len = 0; const L = rows.map((row, i) => { if (i) { const a = rows[i - 1][0], b = row[0]; len += Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); } return len; });
    for (let r = 0; r < R; r++) for (let c = 0; c < Cc; c++) {
      const i = at(r, c) * 3; _v.set(P[i], P[i + 1], P[i + 2]); _n.set(N[i], N[i + 1], N[i + 2]); this.loc.push(_v.x, _v.y, _v.z); const sw = o.sway ? (typeof o.sway === 'function' ? o.sway(_v, r / (R - 1)) : o.sway) : 0; if (m) { _v.applyMatrix4(m); _n.applyMatrix3(_m3); } _n.normalize();
      this.pos.push(_v.x, _v.y, _v.z); this.nor.push(_n.x, _n.y, _n.z); this.uv.push(rect[0] + rect[2] * (c / (Cc - 1)), rect[1] + rect[3] * (o.vEven ? r / (R - 1) : len ? L[r] / len : 0)); this.bone.push(o.bone || 0); this.col.push(cr, cg, cb); this.kind.push(o.kind ?? KIND.solid); this.sway.push(sw);
    }
    if (o.flip) { const f = this.idx; for (let i = f.length - 1; i >= 0 && f[i] >= base; i -= 3) { const t = f[i]; f[i] = f[i - 1]; f[i - 1] = t; } for (let i = base * 3; i < this.nor.length; i++) this.nor[i] *= -1; }
    this.n += R * Cc; return this;
  }
  /** Turned part. profile = [[radius, y, 'c'?], ...] from bottom to top; 'c' marks a sharp edge. Front (+z) sits at u = 0.5. */
  lathe(profile, o = {}) {
    const seg = fine(o.seg || 22, 5), sx = o.sx || 1, sz = o.sz || 1, rows = [], ring = (r, y) => { const row = []; for (let i = 0; i <= seg; i++) { const a = (i / seg) * TAU, k = o.wobble ? o.wobble(a, y, r) : r; row.push([-Math.sin(a) * k * sx, y, -Math.cos(a) * k * sz]); } if (r < 1e-5) row.pole = true; return row; };
    for (const [r, y, c] of profile) { const row = ring(r, y); rows.push(row); if (c) { row.cut = true; rows.push(ring(r, y)); } } return this.grid(rows, o);
  }
  ball(r, o = {}) { const n = fine(o.rows || 10, 3), p = []; for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + (Math.PI * i) / n; p.push([i === 0 || i === n ? 0 : Math.cos(a) * r, Math.sin(a) * r]); } return this.lathe(p, { seg: 16, ...o }); }
  cyl(r0, r1, y0, y1, o = {}) { const b = o.bevel ?? Math.min(r0, r1) * 0.18; return this.lathe([[0, y0], [r0 - b, y0], [r0, y0 + b], [r1, y1 - b], [r1 - b, y1], [0, y1]], o); }
  /** Rings of a superellipse along z: [z, halfWidth, yBottom, yTop, power?] */
  shoe(rings, o = {}) { const seg = fine(o.seg || 18, 8); return this.grid(rings.map(([z, w, y0, y1, p = 2.6, x = 0]) => { const row = [], cy = (y0 + y1) / 2, h = (y1 - y0) / 2; for (let i = 0; i <= seg; i++) { const a = (i / seg) * TAU, c = -Math.sin(a), s = -Math.cos(a), e = 2 / p; row.push([x + Math.sign(c) * Math.abs(c) ** e * w, cy + Math.sign(s) * Math.abs(s) ** e * h, z]); } if (w < 1e-4) row.pole = true; return row; }), { flip: true, ...o }); }
  /** Tube along points [x,y,z]; radius may be a function of 0..1; flat < 1 squashes it into a ribbon. */
  tube(pts, radius, o = {}) {
    const seg = fine(o.seg || 7, 3), rows = [], T = new THREE.Vector3(), Nn = new THREE.Vector3(), B = new THREE.Vector3(), prev = new THREE.Vector3(), fl = o.flat || 1; let first = true;
    pts.forEach((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); if (first) { Nn.set(...(o.up || (Math.abs(T.y) > 0.9 ? [1, 0, 0] : [0, 1, 0]))); first = false; } else Nn.copy(prev); Nn.addScaledVector(T, -Nn.dot(T)).normalize(); prev.copy(Nn); B.crossVectors(T, Nn); const t = i / (pts.length - 1), r = typeof radius === 'function' ? radius(t) : radius, row = []; for (let k = 0; k <= seg; k++) { const q = (k / seg) * TAU, c = Math.cos(q) * r, s = Math.sin(q) * r * fl; row.push([p[0] + B.x * c + Nn.x * s, p[1] + B.y * c + Nn.y * s, p[2] + B.z * c + Nn.z * s]); } rows.push(row); });
    return this.grid(rows, { flip: true, ...o });
  }
  /** Box with chamfered edges, centred. */
  box(w, h, d, o = {}) {
    const b = Math.min(o.bevel ?? 0.06 * Math.min(w, h, d), w / 2, h / 2, d / 2), g = new THREE.BoxGeometry(1, 1, 1), p = g.attributes.position, n = g.attributes.normal, base = this.n, m = o.m, X = w / 2, Y = h / 2, Z = d / 2; if (m) _m3.getNormalMatrix(m); _c.set(o.color || '#ffffff');
    const push = (x, y, z, nx, ny, nz, u, v) => { _v.set(x, y, z); _n.set(nx, ny, nz); if (o.grain === 'x') this.loc.push(y, x, z); else if (o.grain === 'z') this.loc.push(x, z, y); else this.loc.push(x, y, z); if (m) { _v.applyMatrix4(m); _n.applyMatrix3(_m3); } _n.normalize(); this.pos.push(_v.x, _v.y, _v.z); this.nor.push(_n.x, _n.y, _n.z); this.uv.push(u, v); this.bone.push(o.bone || 0); this.col.push(_c.r, _c.g, _c.b); this.kind.push(o.kind ?? KIND.solid); this.sway.push(0); return this.n++; };
    const uvA = g.attributes.uv; for (let i = 0; i < 24; i++) { const nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i), x = p.getX(i) * 2, y = p.getY(i) * 2, z = p.getZ(i) * 2; push(x * (X - (nx ? 0 : b)), y * (Y - (ny ? 0 : b)), z * (Z - (nz ? 0 : b)), nx, ny, nz, uvA.getX(i), uvA.getY(i)); } for (let i = 0; i < 36; i++) this.idx.push(base + g.index.getX(i));
    if (b > 0) {                                               // chamfer strips and corner triangles, facing outward
      const tri = (a, b2, c) => { const A = a, e1 = [b2[0] - A[0], b2[1] - A[1], b2[2] - A[2]], e2 = [c[0] - A[0], c[1] - A[1], c[2] - A[2]], nn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], s = nn[0] * A[0] + nn[1] * A[1] + nn[2] * A[2] < 0, L = s ? [a, c, b2] : [a, b2, c]; return [L, s ? nn.map((q) => -q) : nn]; };
      const put = (pts) => { for (const t of pts.length === 3 ? [pts] : [[pts[0], pts[1], pts[2]], [pts[0], pts[2], pts[3]]]) { const [L, nn] = tri(...t); for (const q of L) this.idx.push(push(q[0], q[1], q[2], nn[0], nn[1], nn[2], o.buv ?? 0.5, o.buv ?? 0.5)); } };
      for (const s of [-1, 1]) for (const t of [-1, 1]) {
        put([[X * s, (Y - b) * t, -(Z - b)], [X * s, (Y - b) * t, Z - b], [(X - b) * s, Y * t, Z - b], [(X - b) * s, Y * t, -(Z - b)]]); put([[X * s, -(Y - b), (Z - b) * t], [X * s, Y - b, (Z - b) * t], [(X - b) * s, Y - b, Z * t], [(X - b) * s, -(Y - b), Z * t]]); put([[-(X - b), Y * s, (Z - b) * t], [X - b, Y * s, (Z - b) * t], [X - b, (Y - b) * s, Z * t], [-(X - b), (Y - b) * s, Z * t]]);
        for (const u of [-1, 1]) put([[X * s, (Y - b) * t, (Z - b) * u], [(X - b) * s, Y * t, (Z - b) * u], [(X - b) * s, (Y - b) * t, Z * u]]);
      }
    }
    g.dispose(); return this;
  }
  /** Append another builder's geometry; returns its index range [start, count]. */
  append(b) { const i0 = this.idx.length; for (const k of ['pos', 'nor', 'uv', 'bone', 'col', 'kind', 'sway', 'loc']) for (const v of b[k]) this[k].push(v); for (const i of b.idx) this.idx.push(i + this.n); this.n += b.n; return [i0, b.idx.length]; }
  finish(extra = true) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (extra) { g.setAttribute('aBone', new THREE.Float32BufferAttribute(this.bone, 1)); g.setAttribute('aKind', new THREE.Float32BufferAttribute(this.kind, 1)); g.setAttribute('aSway', new THREE.Float32BufferAttribute(this.sway, 1)); g.setAttribute('aLoc', new THREE.Float32BufferAttribute(this.loc, 3)); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); g.setIndex(this.n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1)); return g;
  }
}
