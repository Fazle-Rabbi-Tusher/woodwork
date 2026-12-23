// Rigid bodies by extended position-based dynamics: jointed dolls, letter blocks, cans and skittles.
import { PHY } from '../config.js';
import { clamp, wrapPi } from '../core/math.js';

let tx = 0, ty = 0, tz = 0;                                   // small vector registers, avoids allocation
const rot = (b, x, y, z) => {
  const ax = 2 * (b.qy * z - b.qz * y), ay = 2 * (b.qz * x - b.qx * z), az = 2 * (b.qx * y - b.qy * x);
  tx = x + b.qw * ax + b.qy * az - b.qz * ay; ty = y + b.qw * ay + b.qz * ax - b.qx * az; tz = z + b.qw * az + b.qx * ay - b.qy * ax;
};
const irot = (b, x, y, z) => {
  const ax = 2 * (b.qz * y - b.qy * z), ay = 2 * (b.qx * z - b.qz * x), az = 2 * (b.qy * x - b.qx * y);
  tx = x + b.qw * ax + b.qz * ay - b.qy * az; ty = y + b.qw * ay + b.qx * az - b.qz * ax; tz = z + b.qw * az + b.qy * ax - b.qx * ay;
};
const invI = (b, x, y, z) => { irot(b, x, y, z); rot(b, tx * b.ix, ty * b.iy, tz * b.iz); };
const wAt = (b, rx, ry, rz, nx, ny, nz) => {
  if (!b.im) return 0; irot(b, ry * nz - rz * ny, rz * nx - rx * nz, rx * ny - ry * nx);
  return b.im + tx * tx * b.ix + ty * ty * b.iy + tz * tz * b.iz;
};
const wRot = (b, nx, ny, nz) => { if (!b.im) return 0; irot(b, nx, ny, nz); return tx * tx * b.ix + ty * ty * b.iy + tz * tz * b.iz; };
const turn = (b, x, y, z) => {
  const l = Math.sqrt(x * x + y * y + z * z), k = l > 0.5 ? 0.25 / l : 0.5; x *= k; y *= k; z *= k;
  const { qx, qy, qz, qw } = b, nx = qx + x * qw + y * qz - z * qy, ny = qy + y * qw + z * qx - x * qz, nz = qz + z * qw + x * qy - y * qx, nw = qw - x * qx - y * qy - z * qz;
  const s = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + nw * nw); b.qx = nx * s; b.qy = ny * s; b.qz = nz * s; b.qw = nw * s;
};
const push = (b, jx, jy, jz, rx, ry, rz) => { if (!b.im) return; b.x += jx * b.im; b.y += jy * b.im; b.z += jz * b.im; invI(b, ry * jz - rz * jy, rz * jx - rx * jz, rx * jy - ry * jx); turn(b, tx, ty, tz); };
const kick = (b, jx, jy, jz, rx, ry, rz) => { if (!b.im) return; b.vx += jx * b.im; b.vy += jy * b.im; b.vz += jz * b.im; invI(b, ry * jz - rz * jy, rz * jx - rx * jz, rx * jy - ry * jx); b.wx += tx; b.wy += ty; b.wz += tz; };

/** Shapes: capsule along local Y (hl = half length, 0 = sphere) and prism (convex polygon in XZ, half height hy). */
export const capsule = (r, hl = 0) => ({ type: 'capsule', r, hl, br: r + hl });
export function prism(poly, hy) {
  const n = poly.length, v = [], fn = [], fv = [], ed = []; let br = 0;
  for (const s of [-1, 1]) for (const [x, z] of poly) { v.push([x, s * hy, z]); br = Math.max(br, Math.hypot(x, hy, z)); }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, [ax, az] = poly[i], [bx, bz] = poly[j], l = Math.hypot(bx - ax, bz - az);
    fn.push([-(bz - az) / l, 0, (bx - ax) / l]); fv.push([i, i + n, j + n, j]); ed.push([(bx - ax) / l, 0, (bz - az) / l]);
  }
  fn.push([0, 1, 0], [0, -1, 0]); fv.push([...Array(n).keys()].map((i) => i + n).reverse(), [...Array(n).keys()]); ed.push([0, 1, 0]);
  const uniq = []; for (const e of ed) if (!uniq.some((u) => Math.abs(u[0] * e[0] + u[1] * e[1] + u[2] * e[2]) > 0.999)) uniq.push(e);
  return { type: 'prism', poly, hy, v, fn, fv, ed: uniq, br };
}
export const box = (hx, hy, hz) => prism([[-hx, -hz], [-hx, hz], [hx, hz], [hx, -hz]], hy);
export const can = (r, hy, n = 12) => prism(Array.from({ length: n }, (_, i) => { const a = (-i / n) * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r]; }), hy);

function inertia(s, m) {
  if (s.type === 'capsule') { const r2 = s.r * s.r, L = 2 * s.hl, a = m * (r2 * 0.4 + (L * L) / 12 + (s.hl ? s.hl * s.r * 0.5 : 0)); return [a, 0.42 * m * r2, a]; }
  let sx = 0, sz = 0; for (const [x, z] of s.poly) { sx += x * x; sz += z * z; } const n = s.poly.length, k = n === 4 ? 1 / 3 : 0.5; sx = (sx / n) * k; sz = (sz / n) * k;
  const h = (s.hy * s.hy) / 3; return [m * (h + sz), m * (sx + sz), m * (h + sx)];
}

export class Body {
  constructor({ shape, m = 1, x = 0, y = 0, z = 0, q = [0, 0, 0, 1], e = 0.3, mu = 0.5, group = 0, kind = 'wood', data = null }) {
    this.shape = shape; this.m = m; this.im = m > 0 ? 1 / m : 0; this.x = x; this.y = y; this.z = z; [this.qx, this.qy, this.qz, this.qw] = q;
    this.vx = this.vy = this.vz = this.wx = this.wy = this.wz = 0; this.px = x; this.py = y; this.pz = z; this.ox = q[0]; this.oy = q[1]; this.oz = q[2]; this.ow = q[3];
    const I = inertia(shape, m).map((v) => Math.max(v, m * 4e-4)); this.Ix = I[0]; this.Iy = I[1]; this.Iz = I[2]; this.ix = 1 / I[0]; this.iy = 1 / I[1]; this.iz = 1 / I[2];
    this.e = e; this.mu = mu; this.group = group; this.kind = kind; this.data = data; this.br = shape.br; this.asleep = false; this.still = 0; this.gravity = 1; this.drag = 0.05; this.solid = true;
    this.wv = shape.type === 'prism' ? shape.v.map(() => [0, 0, 0]) : null; this.upright = 0;
  }
  world(x, y, z) { rot(this, x, y, z); return { x: this.x + tx, y: this.y + ty, z: this.z + tz }; }
  /** Impulse (N s) at a world point. */
  impulseAt(jx, jy, jz, wx, wy, wz) { this.wake(); kick(this, jx, jy, jz, wx - this.x, wy - this.y, wz - this.z); }
  velAt(wx, wy, wz) { const rx = wx - this.x, ry = wy - this.y, rz = wz - this.z; return { x: this.vx + this.wy * rz - this.wz * ry, y: this.vy + this.wz * rx - this.wx * rz, z: this.vz + this.wx * ry - this.wy * rx }; }
  invMassAt(wx, wy, wz, nx, ny, nz) { return wAt(this, wx - this.x, wy - this.y, wz - this.z, nx, ny, nz); }
  wake() { this.asleep = false; this.still = 0; }
  set(x, y, z, q) { this.x = this.px = x; this.y = this.py = y; this.z = this.pz = z; if (q) { [this.qx, this.qy, this.qz, this.qw] = q; [this.ox, this.oy, this.oz, this.ow] = q; } return this; }
}

/** Closest point of a body's surface to p. Returns {nx,ny,nz,d,x,y,z}: outward normal and signed distance. */
export function closest(b, px, py, pz, out = {}) {
  irot(b, px - b.x, py - b.y, pz - b.z); const lx = tx, ly = ty, lz = tz, s = b.shape; let cx, cy, cz, nx, ny, nz, d;
  if (s.type === 'capsule') {
    cy = clamp(ly, -s.hl, s.hl); nx = lx; ny = ly - cy; nz = lz; const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1e-6; nx /= l; ny /= l; nz /= l; d = l - s.r; cx = nx * s.r; cy += ny * s.r; cz = nz * s.r;
  } else {
    const P = s.poly, n = P.length; let best = 1e9, bx = 0, bz = 0, inside = true, ne = -1e9, ni = 0;
    for (let i = 0; i < n; i++) {
      const a = P[i], c = P[(i + 1) % n], ex = c[0] - a[0], ez = c[1] - a[1], f = s.fn[i], sd = (lx - a[0]) * f[0] + (lz - a[1]) * f[2]; if (sd > 0) inside = false; if (sd > ne) { ne = sd; ni = i; }
      const t = clamp(((lx - a[0]) * ex + (lz - a[1]) * ez) / (ex * ex + ez * ez)), qx = a[0] + ex * t, qz = a[1] + ez * t, dd = (lx - qx) ** 2 + (lz - qz) ** 2; if (dd < best) { best = dd; bx = qx; bz = qz; }
    }
    if (inside) { bx = lx; bz = lz; } cy = clamp(ly, -s.hy, s.hy); nx = lx - bx; ny = ly - cy; nz = lz - bz; const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (l > 1e-6) { nx /= l; ny /= l; nz /= l; d = l; cx = bx; cz = bz; } else if (s.hy - Math.abs(ly) < -ne) { nx = nz = 0; ny = ly < 0 ? -1 : 1; d = Math.abs(ly) - s.hy; cx = lx; cz = lz; cy = ny * s.hy; } else { [nx, ny, nz] = s.fn[ni]; d = ne; cx = lx - nx * ne; cz = lz - nz * ne; }
  }
  rot(b, nx, ny, nz); out.nx = tx; out.ny = ty; out.nz = tz; rot(b, cx, cy, cz); out.x = b.x + tx; out.y = b.y + ty; out.z = b.z + tz; out.d = d; return out;
}

const proj = (V, nx, ny, nz) => { let lo = 1e9, hi = -1e9; for (const v of V) { const d = v[0] * nx + v[1] * ny + v[2] * nz; if (d < lo) lo = d; if (d > hi) hi = d; } return [lo, hi]; };
/** Prism against prism: separating axes, then a clipped contact patch. Fills C with world contacts. */
function sat(A, B, C) {
  const sa = A.shape, sb = B.shape, VA = A.wv, VB = B.wv; let pen = 1e9, kind = 0, fi = 0, N = null, eA = null, eB = null;
  for (let pass = 0; pass < 2; pass++) {
    const X = pass ? B : A, VX = pass ? VB : VA, VY = pass ? VA : VB, s = X.shape;
    for (let i = 0; i < s.fn.length; i++) {
      rot(X, ...s.fn[i]); const nx = tx, ny = ty, nz = tz, v0 = VX[s.fv[i][0]], o = v0[0] * nx + v0[1] * ny + v0[2] * nz, p = o - proj(VY, nx, ny, nz)[0];
      if (p <= 0) return; if (p < pen - 1e-4) { pen = p; kind = pass; fi = i; N = [nx, ny, nz]; }
    }
  }
  for (const ea of sa.ed) {
    rot(A, ...ea); const ax = tx, ay = ty, az = tz;
    for (const eb of sb.ed) {
      rot(B, ...eb); const bx = tx, by = ty, bz = tz; let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.sqrt(nx * nx + ny * ny + nz * nz); if (l < 0.05) continue;
      nx /= l; ny /= l; nz /= l; if ((B.x - A.x) * nx + (B.y - A.y) * ny + (B.z - A.z) * nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const p = proj(VA, nx, ny, nz)[1] - proj(VB, nx, ny, nz)[0]; if (p <= 0) return; if (p < pen * 0.92 - 1e-3) { pen = p; kind = 2; N = [nx, ny, nz]; eA = [ax, ay, az]; eB = [bx, by, bz]; }
    }
  }
  if (kind === 2) {                                            // edge against edge: nearest points of the two supporting edges
    const sup = (V, s) => { let b = null, m = -1e9; for (const v of V) { const d = s * (v[0] * N[0] + v[1] * N[1] + v[2] * N[2]); if (d > m) { m = d; b = v; } } return b; };
    const p = sup(VA, 1), q = sup(VB, -1), rx = p[0] - q[0], ry = p[1] - q[1], rz = p[2] - q[2], b = eA[0] * eB[0] + eA[1] * eB[1] + eA[2] * eB[2], c = eA[0] * rx + eA[1] * ry + eA[2] * rz, f = eB[0] * rx + eB[1] * ry + eB[2] * rz, dn = 1 - b * b, s = (b * f - c) / dn, t = (f - b * c) / dn;
    C.push({ A, B, n: N, a: [p[0] + eA[0] * s, p[1] + eA[1] * s, p[2] + eA[2] * s], b: [q[0] + eB[0] * t, q[1] + eB[1] * t, q[2] + eB[2] * t] }); return;
  }
  const R = kind ? B : A, I = kind ? A : B, VR = R.wv, VI = I.wv, ref = R.shape.fv[fi]; let bi = 0, bd = 1e9;
  I.shape.fn.forEach((f, i) => { rot(I, ...f); const d = tx * N[0] + ty * N[1] + tz * N[2]; if (d < bd) { bd = d; bi = i; } });
  let poly = I.shape.fv[bi].map((i) => VI[i]);
  for (let i = 0; i < ref.length && poly.length; i++) {
    const p = VR[ref[i]], q = VR[ref[(i + 1) % ref.length]], ex = q[0] - p[0], ey = q[1] - p[1], ez = q[2] - p[2], mx = ey * N[2] - ez * N[1], my = ez * N[0] - ex * N[2], mz = ex * N[1] - ey * N[0], o = p[0] * mx + p[1] * my + p[2] * mz, out = [];
    // orient the side plane outward, whichever way the face winds
    const k = ref[(i + 2) % ref.length], sg = VR[k][0] * mx + VR[k][1] * my + VR[k][2] * mz > o ? -1 : 1;
    for (let j = 0; j < poly.length; j++) {
      const a = poly[j], b = poly[(j + 1) % poly.length], da = sg * (a[0] * mx + a[1] * my + a[2] * mz - o), db = sg * (b[0] * mx + b[1] * my + b[2] * mz - o);
      if (da <= 0) out.push(a); if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); }
    }
    poly = out;
  }
  const v0 = VR[ref[0]], o = v0[0] * N[0] + v0[1] * N[1] + v0[2] * N[2]; let pts = [];
  for (const v of poly) { const d = o - (v[0] * N[0] + v[1] * N[1] + v[2] * N[2]); if (d > -0.004) pts.push([v, d]); }
  if (pts.length > 4) { const P = pts, pick = new Set([P.reduce((m, p, i) => (p[1] > P[m][1] ? i : m), 0)]); while (pick.size < 4) { let b = 0, bd2 = -1; P.forEach((p, i) => { if (pick.has(i)) return; let m = 1e9; for (const j of pick) m = Math.min(m, (p[0][0] - P[j][0][0]) ** 2 + (p[0][1] - P[j][0][1]) ** 2 + (p[0][2] - P[j][0][2]) ** 2); if (m > bd2) { bd2 = m; b = i; } }); pick.add(b); } pts = [...pick].map((i) => P[i]); }
  for (const [v, d] of pts) { const r = [v[0] + N[0] * d, v[1] + N[1] * d, v[2] + N[2] * d]; if (kind) C.push({ A, B, n: [-N[0], -N[1], -N[2]], a: v, b: r }); else C.push({ A, B, n: N, a: r, b: v }); }
}

const _c = {};
export class Rigid {
  constructor() { this.bodies = []; this.joints = []; this.boards = []; this.posts = []; this.onHit = null; this.contacts = []; this.pairs = []; this.t = 0; }
  add(b) { this.bodies.push(b); return b; }
  remove(set) { this.bodies = this.bodies.filter((b) => !set.has(b)); this.joints = this.joints.filter((j) => !set.has(j.a) && !set.has(j.b)); this.pairs = []; }
  clear() { this.bodies = []; this.joints = []; this.pairs = []; }
  /** Broad + narrow phase for prisms; run once per step, contacts stay valid for the substeps. */
  detect() {
    const L = this.bodies.filter((b) => b.shape.type === 'prism' && b.solid); this.pairs = [];
    for (const b of L) if (!b.asleep || !b._vok) { b.shape.v.forEach((v, i) => { rot(b, v[0], v[1], v[2]); const w = b.wv[i]; w[0] = b.x + tx; w[1] = b.y + ty; w[2] = b.z + tz; }); b._vok = true; }
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const A = L[i], B = L[j]; if ((A.asleep && B.asleep) || (!A.im && !B.im)) continue; const r = A.br + B.br + 0.02, dx = A.x - B.x, dy = A.y - B.y, dz = A.z - B.z; if (dx * dx + dy * dy + dz * dz > r * r) continue;
      const k = this.pairs.length; sat(A, B, this.pairs); if (this.pairs.length === k) continue;
      for (const [P, Q] of [[A, B], [B, A]]) if (P.asleep && !Q.asleep && Q.vx * Q.vx + Q.vy * Q.vy + Q.vz * Q.vz + 0.05 * (Q.wx * Q.wx + Q.wy * Q.wy + Q.wz * Q.wz) > 0.03) P.wake();
      for (let q = k; q < this.pairs.length; q++) { const c = this.pairs[q]; irot(A, c.a[0] - A.x, c.a[1] - A.y, c.a[2] - A.z); c.a = [tx, ty, tz]; irot(B, c.b[0] - B.x, c.b[1] - B.y, c.b[2] - B.z); c.b = [tx, ty, tz]; c.mu = Math.sqrt(A.mu * B.mu); c.e = Math.max(A.e, B.e); }
    }
  }
  step(h, sub = this.joints.length ? 2 : 1) { this.detect(); for (let i = 0; i < sub; i++) this.substep(h / sub); this.rest(h); }
  substep(h) {
    const g = PHY.g, C = this.contacts; C.length = 0; this.t += h;
    for (const b of this.bodies) {
      if (b.asleep || !b.im) continue;
      b.px = b.x; b.py = b.y; b.pz = b.z; b.ox = b.qx; b.oy = b.qy; b.oz = b.qz; b.ow = b.qw;
      const f = 1 - b.drag * h; b.vx *= f; b.vy = b.vy * f - g * b.gravity * h; b.vz *= f; b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
      irot(b, b.wx, b.wy, b.wz); const x = tx, y = ty, z = tz; rot(b, x - h * b.ix * (y * b.Iz * z - z * b.Iy * y), y - h * b.iy * (z * b.Ix * x - x * b.Iz * z), z - h * b.iz * (x * b.Iy * y - y * b.Ix * x));
      const a = b.upright ? f - 5 * h : f; b.wx = tx * a; b.wy = ty * a; b.wz = tz * a; turn(b, b.wx * h, b.wy * h, b.wz * h);
      if (b.upright) this.align(b, h);
    }
    for (let k = 0; k < 2; k++) for (const j of this.joints) this.joint(j, h);
    for (const c of this.pairs) this.pair(c);
    for (const b of this.bodies) if (!b.asleep && b.im && b.solid) this.ground(b);
    const ih = 1 / h;
    for (const b of this.bodies) {
      if (b.asleep || !b.im) continue;
      b.vx = (b.x - b.px) * ih; b.vy = (b.y - b.py) * ih; b.vz = (b.z - b.pz) * ih;
      const x = b.qw * -b.ox + b.qx * b.ow + b.qy * -b.oz - b.qz * -b.oy, y = b.qw * -b.oy - b.qx * -b.oz + b.qy * b.ow + b.qz * -b.ox, z = b.qw * -b.oz + b.qx * -b.oy - b.qy * -b.ox + b.qz * b.ow, w = b.qw * b.ow + b.qx * b.ox + b.qy * b.oy + b.qz * b.oz, s = (w < 0 ? -2 : 2) * ih;
      b.wx = x * s; b.wy = y * s; b.wz = z * s;
    }
    for (const c of C) this.velocity(c, h);
    for (const j of this.joints) if (j.damp && !j.a.asleep) { const k = Math.min(1, j.damp * h) * 0.5, A = j.a, B = j.b, x = (B.wx - A.wx) * k, y = (B.wy - A.wy) * k, z = (B.wz - A.wz) * k; A.wx += x; A.wy += y; A.wz += z; B.wx -= x; B.wy -= y; B.wz -= z; }
  }
  /** Loaded blocks: weighted at the bottom like a wobbly man, so they come to rest the right way up and facing T. */
  align(b, h) { rot(b, 0, 0, 1); const nx = tx, nz = tz, yaw = Math.atan2(nx, nz), T = b.yaw ?? 0; rot(b, 0, 1, 0); const k = b.upright * h * h * 60; turn(b, -tz * k, -wrapPi(yaw - T) * k * Math.max(0, ty), tx * k); }
  /** One point against a static surface: n from the surface, depth > 0 when inside. r is the contact arm in world space. */
  point(b, rx, ry, rz, nx, ny, nz, depth, mu, e) {
    const vn = (b.vx + b.wy * rz - b.wz * ry) * nx + (b.vy + b.wz * rx - b.wx * rz) * ny + (b.vz + b.wx * ry - b.wy * rx) * nz, w = wAt(b, rx, ry, rz, nx, ny, nz), lam = depth / w;
    irot(b, rx, ry, rz); const lx = tx, ly = ty, lz = tz; push(b, nx * lam, ny * lam, nz * lam, rx, ry, rz);
    rot(b, lx, ly, lz); const qx = b.x + tx, qy = b.y + ty, qz = b.z + tz, ax = tx, ay = ty, az = tz;
    const o = { qx: b.ox, qy: b.oy, qz: b.oz, qw: b.ow }; rot(o, lx, ly, lz); let dx = qx - b.px - tx, dy = qy - b.py - ty, dz = qz - b.pz - tz; const dn = dx * nx + dy * ny + dz * nz; dx -= dn * nx; dy -= dn * ny; dz -= dn * nz;
    const dt = Math.sqrt(dx * dx + dy * dy + dz * dz); if (dt > 1e-9) { dx /= dt; dy /= dt; dz /= dt; const lt = dt / wAt(b, ax, ay, az, dx, dy, dz); if (lt < mu * lam) push(b, -dx * lt, -dy * lt, -dz * lt, ax, ay, az); }
    this.contacts.push({ A: b, B: null, nx, ny, nz, a: [lx, ly, lz], b: null, lam, vn, mu, e }); if (vn < -0.7 && this.onHit) this.onHit(b, null, -vn, qx, qy, qz);
  }
  ground(b) {
    const s = b.shape, mu = Math.sqrt(b.mu * PHY.surf.mu), e = b.e;
    if (s.type === 'capsule') {
      const k = s.hl > 0 ? 2 : 1;
      for (let i = 0; i < k; i++) {
        rot(b, 0, k === 1 ? 0 : i ? s.hl : -s.hl, 0); const cx = tx, cy = ty, cz = tz, pen = s.r - (b.y + cy); if (pen > 0) this.point(b, cx, cy - s.r, cz, 0, 1, 0, pen, mu, e); if (b.y + cy < 1.2) this.walls(b, cx, cy, cz, s.r, e);
        if (b.y + cy < 2.6) for (const P of this.posts) { const px = b.x + cx, py = b.y + cy, pz = b.z + cz, ex = P.b.x - P.a.x, ey = P.b.y - P.a.y, ez = P.b.z - P.a.z, t = clamp(((px - P.a.x) * ex + (py - P.a.y) * ey + (pz - P.a.z) * ez) / (ex * ex + ey * ey + ez * ez)); let nx = px - P.a.x - ex * t, ny = py - P.a.y - ey * t, nz = pz - P.a.z - ez * t; const d = Math.sqrt(nx * nx + ny * ny + nz * nz), m = s.r + P.r; if (d < m && d > 1e-6) { nx /= d; ny /= d; nz /= d; this.point(b, cx - nx * s.r, cy - ny * s.r, cz - nz * s.r, nx, ny, nz, m - d, 0.3, e); } }
      }
    } else for (const v of s.v) { rot(b, v[0], v[1], v[2]); const cx = tx, cy = ty, cz = tz, pen = -(b.y + cy); if (pen > 0) this.point(b, cx, cy, cz, 0, 1, 0, pen, mu, e); if (b.y + cy < 0.9) this.walls(b, cx, cy, cz, 0.004, e); }
  }
  walls(b, cx, cy, cz, r, e) {
    const px = b.x + cx, py = b.y + cy, pz = b.z + cz;
    for (const B of this.boards) {
      const dx = px - B.cx, dz = pz - B.cz, s = dx * B.ux + dz * B.uz, t = -dx * B.uz + dz * B.ux; if (Math.abs(s) > B.hl + r || Math.abs(t) > B.ht + r || py > B.h + r) continue;
      const sg = t < 0 ? -1 : 1, side = B.ht + r - Math.abs(t), top = B.h + r - py; if (top < side) this.point(b, cx, cy - r, cz, 0, 1, 0, top, 0.4, e); else { const nx = -B.uz * sg, nz = B.ux * sg; this.point(b, cx - nx * r, cy, cz - nz * r, nx, 0, nz, side, 0.35, e); }
    }
  }
  pair(c) {
    const { A, B, n } = c; if (A.asleep && B.asleep) return; const ia = A.asleep ? 0 : 1, ib = B.asleep ? 0 : 1;
    rot(A, ...c.a); const ax = tx, ay = ty, az = tz; rot(B, ...c.b); const bx = tx, by = ty, bz = tz, d = (A.x + ax - B.x - bx) * n[0] + (A.y + ay - B.y - by) * n[1] + (A.z + az - B.z - bz) * n[2]; c.lam = 0; if (d <= 0) return;
    const vn = (A.vx + A.wy * az - A.wz * ay - B.vx - B.wy * bz + B.wz * by) * n[0] + (A.vy + A.wz * ax - A.wx * az - B.vy - B.wz * bx + B.wx * bz) * n[1] + (A.vz + A.wx * ay - A.wy * ax - B.vz - B.wx * by + B.wy * bx) * n[2];
    const wa = ia * wAt(A, ax, ay, az, ...n), wb = ib * wAt(B, bx, by, bz, ...n); if (wa + wb < 1e-9) return; const lam = d / (wa + wb);
    if (ia) push(A, -n[0] * lam, -n[1] * lam, -n[2] * lam, ax, ay, az); if (ib) push(B, n[0] * lam, n[1] * lam, n[2] * lam, bx, by, bz);
    const mv = (X, l, on) => { rot(X, ...l); const r = [tx, ty, tz]; if (!on) return [r, 0, 0, 0]; const o = { qx: X.ox, qy: X.oy, qz: X.oz, qw: X.ow }; const x = X.x + tx - X.px, y = X.y + ty - X.py, z = X.z + tz - X.pz; rot(o, ...l); return [r, x - tx, y - ty, z - tz]; };
    const p = mv(A, c.a, ia), q = mv(B, c.b, ib); let dx = p[1] - q[1], dy = p[2] - q[2], dz = p[3] - q[3]; const dn = dx * n[0] + dy * n[1] + dz * n[2]; dx -= dn * n[0]; dy -= dn * n[1]; dz -= dn * n[2]; const dt = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dt > 1e-9) { dx /= dt; dy /= dt; dz /= dt; const lt = dt / (ia * wAt(A, ...p[0], dx, dy, dz) + ib * wAt(B, ...q[0], dx, dy, dz)); if (lt < c.mu * lam) { if (ia) push(A, -dx * lt, -dy * lt, -dz * lt, ...p[0]); if (ib) push(B, dx * lt, dy * lt, dz * lt, ...q[0]); } }
    this.contacts.push({ A, B, nx: -n[0], ny: -n[1], nz: -n[2], a: c.a, b: c.b, lam, vn: -vn, mu: c.mu, e: c.e }); if (vn > 0.7 && this.onHit) this.onHit(A, B, vn, A.x + ax, A.y + ay, A.z + az);
  }
  velocity(c, h) {
    const { A, B, nx, ny, nz } = c; rot(A, ...c.a); const ax = tx, ay = ty, az = tz; let bx = 0, by = 0, bz = 0, vx = A.vx + A.wy * az - A.wz * ay, vy = A.vy + A.wz * ax - A.wx * az, vz = A.vz + A.wx * ay - A.wy * ax; const ia = A.asleep ? 0 : 1, ib = B && !B.asleep ? 1 : 0;
    if (ib) { rot(B, ...c.b); bx = tx; by = ty; bz = tz; vx -= B.vx + B.wy * bz - B.wz * by; vy -= B.vy + B.wz * bx - B.wx * bz; vz -= B.vz + B.wx * by - B.wy * bx; }
    const vn = vx * nx + vy * ny + vz * nz; let x = vx - vn * nx, y = vy - vn * ny, z = vz - vn * nz; const vt = Math.sqrt(x * x + y * y + z * z);
    if (vt > 1e-5) { x /= vt; y /= vt; z /= vt; const w = ia * wAt(A, ax, ay, az, x, y, z) + ib * (B ? wAt(B, bx, by, bz, x, y, z) : 0); if (w > 1e-9) { const j = Math.min((c.mu * c.lam) / h, vt / w); if (ia) kick(A, -x * j, -y * j, -z * j, ax, ay, az); if (ib) kick(B, x * j, y * j, z * j, bx, by, bz); } }
    const want = c.vn < -Math.max(0.5, 0.05 * PHY.g) ? -c.e * c.vn : 0, w = ia * wAt(A, ax, ay, az, nx, ny, nz) + ib * (B ? wAt(B, bx, by, bz, nx, ny, nz) : 0); if (w < 1e-9) return;
    const j = (want - vn) / w; if (want > 0 || vn > 0) { if (ia) kick(A, nx * j, ny * j, nz * j, ax, ay, az); if (ib) kick(B, -nx * j, -ny * j, -nz * j, bx, by, bz); }
  }
  /** Rotate b relative to a by the correction vector, with compliance. */
  angular(A, B, x, y, z, comp, h) {
    const t = Math.sqrt(x * x + y * y + z * z); if (t < 1e-6) return; x /= t; y /= t; z /= t; const wa = wRot(A, x, y, z), wb = wRot(B, x, y, z), l = t / (wa + wb + comp / (h * h));
    invI(A, x * l, y * l, z * l); if (A.im) turn(A, tx, ty, tz); invI(B, x * l, y * l, z * l); if (B.im) turn(B, -tx, -ty, -tz);
  }
  joint(j, h) {
    const { a: A, b: B } = j;
    if (j.target && j.stiff > 0) {                             // muscles: pull towards an animated pose
      const q = j.target, aw = A.qw, ax = A.qx, ay = A.qy, az = A.qz, tw = aw * q[3] - ax * q[0] - ay * q[1] - az * q[2], X = aw * q[0] + ax * q[3] + ay * q[2] - az * q[1], Y = aw * q[1] - ax * q[2] + ay * q[3] + az * q[0], Z = aw * q[2] + ax * q[1] - ay * q[0] + az * q[3];
      const w = tw * B.qw + X * B.qx + Y * B.qy + Z * B.qz, s = w < 0 ? -2 : 2; this.angular(A, B, s * (B.qx * tw - B.qw * X + B.qy * -Z - B.qz * -Y), s * (B.qy * tw - B.qw * Y + B.qz * -X - B.qx * -Z), s * (B.qz * tw - B.qw * Z + B.qx * -Y - B.qy * -X), 1 / j.stiff, h);
    }
    rot(A, ...j.axisA); let ax = tx, ay = ty, az = tz; rot(B, ...j.axisB); const bx = tx, by = ty, bz = tz;
    if (j.type === 'hinge') {
      this.angular(A, B, ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx, 0, h); if (this._neg) { /* noop */ }
      rot(A, ...j.axisA); ax = tx; ay = ty; az = tz; rot(A, ...j.refA); const ux = tx, uy = ty, uz = tz; rot(B, ...j.refB); const cx = uy * tz - uz * ty, cy = uz * tx - ux * tz, cz = ux * ty - uy * tx, phi = Math.atan2(cx * ax + cy * ay + cz * az, ux * tx + uy * ty + uz * tz), e = phi - clamp(phi, j.min, j.max);
      if (e) this.angular(A, B, ax * e, ay * e, az * e, j.soft || 0, h);
    } else {
      const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx, s = Math.sqrt(cx * cx + cy * cy + cz * cz), ang = Math.atan2(s, ax * bx + ay * by + az * bz);
      if (ang > j.swing && s > 1e-5) { const e = (ang - j.swing) / s; this.angular(A, B, cx * e, cy * e, cz * e, j.soft || 0, h); }
      rot(A, ...j.axisA); ax = tx; ay = ty; az = tz; rot(B, ...j.axisB); let nx = ax + tx, ny = ay + ty, nz = az + tz; const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (l > 0.3) { nx /= l; ny /= l; nz /= l; rot(A, ...j.refA); let d = tx * nx + ty * ny + tz * nz; const ux = tx - nx * d, uy = ty - ny * d, uz = tz - nz * d; rot(B, ...j.refB); d = tx * nx + ty * ny + tz * nz; const vx = tx - nx * d, vy = ty - ny * d, vz = tz - nz * d, phi = Math.atan2((uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz, ux * vx + uy * vy + uz * vz), e = phi - clamp(phi, -j.twist, j.twist); if (e) this.angular(A, B, nx * e, ny * e, nz * e, j.soft || 0, h); }
    }
    rot(A, ...j.pa); const rx = tx, ry = ty, rz = tz; rot(B, ...j.pb); const sx = tx, sy = ty, sz = tz; let dx = A.x + rx - B.x - sx, dy = A.y + ry - B.y - sy, dz = A.z + rz - B.z - sz; const d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d < 1e-7) return; dx /= d; dy /= d; dz /= d;
    const l = d / (wAt(A, rx, ry, rz, dx, dy, dz) + wAt(B, sx, sy, sz, dx, dy, dz)); push(A, -dx * l, -dy * l, -dz * l, rx, ry, rz); push(B, dx * l, dy * l, dz * l, sx, sy, sz);
  }
  rest(h) {
    for (const b of this.bodies) {
      if (b.asleep || !b.im || b.group) continue; const e = b.vx * b.vx + b.vy * b.vy + b.vz * b.vz + b.br * b.br * (b.wx * b.wx + b.wy * b.wy + b.wz * b.wz);
      b.still = e < 0.006 ? b.still + h : 0; if (b.still > 0.5) { b.asleep = true; b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0; }
    }
    for (const b of this.bodies) if (!b.asleep && b.im && b.vx * b.vx + b.vy * b.vy + b.vz * b.vz > 0.05) for (const o of this.bodies) if (o.asleep && (o.x - b.x) ** 2 + (o.y - b.y) ** 2 + (o.z - b.z) ** 2 < (o.br + b.br + 0.05) ** 2) o.wake();
  }
  /** Two-way ball contact: the ball bounces, the body takes the opposite impulse at the point of contact. */
  ball(ball, e = 0.55, mu = 0.35) {
    const p = ball.pos; let best = 0, hit = null;
    for (const b of this.bodies) {
      if (!b.solid) continue; const R = b.br + ball.r, dx = p.x - b.x, dy = p.y - b.y, dz = p.z - b.z; if (dx * dx + dy * dy + dz * dz > R * R) continue;
      closest(b, p.x, p.y, p.z, _c); const pen = ball.r - _c.d; if (pen <= 0) continue; const v = b.velAt(_c.x, _c.y, _c.z), j = ball.contact(_c.nx, _c.ny, _c.nz, pen, b.ballE ?? e, mu, v.x, v.y, v.z, b.invMassAt(_c.x, _c.y, _c.z, _c.nx, _c.ny, _c.nz));
      if (j > 0) { b.impulseAt(-ball.j.x, -ball.j.y, -ball.j.z, _c.x, _c.y, _c.z); if (j > best) { best = j; hit = b; } }
    }
    this.ballHit = hit; return best;
  }
}
