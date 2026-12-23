// The doll's joints. Pure math, no rendering: the game, the ball and the ragdolls all read the same bones.
import { clamp } from '../core/math.js';

export const P = { pelvis: 0, chest: 1, head: 2, uaL: 3, faL: 4, haL: 5, uaR: 6, faR: 7, haR: 8, thL: 9, shL: 10, ftL: 11, thR: 12, shR: 13, ftR: 14 };
export const NP = 15;
export const DIM = { pelvisY: 0.7, uarm: 0.19, farm: 0.17, thigh: 0.29, shin: 0.29, ankle: 0.075, headR: 0.19, headY: 0.2 };
/** parent, and joint position in the parent's frame */
export const BONES = [
  [-1, [0, 0, 0]], [0, [0, 0.06, 0]], [1, [0, 0.315, 0]],
  [1, [0.187, 0.25, 0]], [3, [0, -DIM.uarm, 0]], [4, [0, -DIM.farm, 0]],
  [1, [-0.187, 0.25, 0]], [6, [0, -DIM.uarm, 0]], [7, [0, -DIM.farm, 0]],
  [0, [0.09, -0.045, 0]], [9, [0, -DIM.thigh, 0]], [10, [0, -DIM.shin, 0]],
  [0, [-0.09, -0.045, 0]], [12, [0, -DIM.thigh, 0]], [13, [0, -DIM.shin, 0]],
];

/** Pose channels. Angles in radians; every one reads as "more = the obvious direction" (flex forward, out to the side, bend). */
export const CH = ['px', 'py', 'pz', 'pitch', 'yaw', 'roll', 'sp', 'sy', 'sr', 'hp', 'hy', 'hr',
  'aLf', 'aLo', 'aLt', 'eL', 'wL', 'aRf', 'aRo', 'aRt', 'eR', 'wR',
  'lLf', 'lLo', 'lLt', 'kL', 'fL', 'lRf', 'lRo', 'lRt', 'kR', 'fR'];
export const NC = CH.length;
export const C = Object.fromEntries(CH.map((n, i) => [n, i]));
const MIRROR = CH.map((n) => { const m = n.replace(/^([aewlkf])L/, '$1#').replace(/^([aewlkf])R/, '$1L').replace('#', 'R'); return C[m]; });
const FLIP = CH.map((n) => (['px', 'yaw', 'roll', 'sy', 'sr', 'hy', 'hr'].includes(n) ? -1 : 1));
export const makePose = (o = {}) => { const p = new Float32Array(NC); for (const k in o) { if (!(k in C)) throw new Error('unknown channel ' + k); p[C[k]] = o[k]; } return p; };
export const mirrorPose = (p, out = new Float32Array(NC)) => { for (let i = 0; i < NC; i++) out[MIRROR[i]] = p[i] * FLIP[i]; return out; };
export const mixPose = (a, b, t, out = a) => { for (let i = 0; i < NC; i++) out[i] = a[i] + (b[i] - a[i]) * t; return out; };

// quaternions as [x,y,z,w] inside flat arrays
export const qmul = (A, a, B, b, O, o) => {
  const ax = A[a], ay = A[a + 1], az = A[a + 2], aw = A[a + 3], bx = B[b], by = B[b + 1], bz = B[b + 2], bw = B[b + 3];
  O[o] = aw * bx + ax * bw + ay * bz - az * by; O[o + 1] = aw * by - ax * bz + ay * bw + az * bx; O[o + 2] = aw * bz + ax * by - ay * bx + az * bw; O[o + 3] = aw * bw - ax * bx - ay * by - az * bz;
};
export const qrot = (Q, q, x, y, z, O, o) => {
  const qx = Q[q], qy = Q[q + 1], qz = Q[q + 2], qw = Q[q + 3], ax = 2 * (qy * z - qz * y), ay = 2 * (qz * x - qx * z), az = 2 * (qx * y - qy * x);
  O[o] = x + qw * ax + qy * az - qz * ay; O[o + 1] = y + qw * ay + qz * ax - qx * az; O[o + 2] = z + qw * az + qx * ay - qy * ax;
};
export const qslerp = (A, a, B, b, t, O, o) => {
  let d = A[a] * B[b] + A[a + 1] * B[b + 1] + A[a + 2] * B[b + 2] + A[a + 3] * B[b + 3]; const s = d < 0 ? -1 : 1; d *= s; let u = 1 - t, v = t;
  if (d < 0.9995) { const th = Math.acos(d), sn = Math.sin(th); u = Math.sin(u * th) / sn; v = Math.sin(v * th) / sn; } v *= s;
  const x = A[a] * u + B[b] * v, y = A[a + 1] * u + B[b + 1] * v, z = A[a + 2] * u + B[b + 2] * v, w = A[a + 3] * u + B[b + 3] * v, l = 1 / Math.sqrt(x * x + y * y + z * z + w * w); O[o] = x * l; O[o + 1] = y * l; O[o + 2] = z * l; O[o + 3] = w * l;
};
const axis = (O, o, ax, a) => { const s = Math.sin(a / 2); O[o] = ax === 0 ? s : 0; O[o + 1] = ax === 1 ? s : 0; O[o + 2] = ax === 2 ? s : 0; O[o + 3] = Math.cos(a / 2); };
const T = new Float64Array(24);
/** out = Rx(a) Rz(b) Ry(c) */
const limb = (a, b, c, O, o) => { axis(T, 0, 0, a); axis(T, 4, 2, b); qmul(T, 0, T, 4, T, 8); axis(T, 4, 1, c); qmul(T, 8, T, 4, O, o); };
/** out = Ry(yaw) Rx(pitch) Rz(-roll) */
const trunk = (y, p, r, O, o) => { axis(T, 0, 1, y); axis(T, 4, 0, p); qmul(T, 0, T, 4, T, 8); axis(T, 4, 2, -r); qmul(T, 8, T, 4, O, o); };
const basis = (xx, xy, xz, yx, yy, yz, zx, zy, zz, O, o) => {
  const t = xx + yy + zz; let x, y, z, w;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; w = s / 4; x = (yz - zy) / s; y = (zx - xz) / s; z = (xy - yx) / s; }
  else if (xx > yy && xx > zz) { const s = Math.sqrt(1 + xx - yy - zz) * 2; w = (yz - zy) / s; x = s / 4; y = (yx + xy) / s; z = (zx + xz) / s; }
  else if (yy > zz) { const s = Math.sqrt(1 + yy - xx - zz) * 2; w = (zx - xz) / s; x = (yx + xy) / s; y = s / 4; z = (zy + yz) / s; }
  else { const s = Math.sqrt(1 + zz - xx - yy) * 2; w = (xy - yx) / s; x = (zx + xz) / s; y = (zy + yz) / s; z = s / 4; }
  O[o] = x; O[o + 1] = y; O[o + 2] = z; O[o + 3] = w;
};

export class Rig {
  constructor() { this.p = new Float64Array(NP * 3); this.q = new Float64Array(NP * 4); this.l = new Float64Array(NP * 4); for (let i = 0; i < NP; i++) this.q[i * 4 + 3] = 1; this._t = new Float64Array(16); }
  /** Forward kinematics from a pose, standing at (x,y,z) and facing `yaw` (0 = +z). */
  solve(pose, x, y, z, yaw) {
    const { p, q, l } = this, c = pose;
    trunk(yaw + c[C.yaw], c[C.pitch], c[C.roll], l, 0); q.set(l.subarray(0, 4), 0);
    const cy = Math.cos(yaw), sy = Math.sin(yaw); p[0] = x + c[C.px] * cy + c[C.pz] * sy; p[1] = y + DIM.pelvisY + c[C.py]; p[2] = z - c[C.px] * sy + c[C.pz] * cy;
    trunk(c[C.sy], c[C.sp], c[C.sr], l, 4); trunk(c[C.hy], c[C.hp], c[C.hr], l, 8);
    limb(-c[C.aLf], c[C.aLo], -c[C.aLt], l, 12); axis(l, 16, 0, -c[C.eL]); axis(l, 20, 0, -c[C.wL]);
    limb(-c[C.aRf], -c[C.aRo], c[C.aRt], l, 24); axis(l, 28, 0, -c[C.eR]); axis(l, 32, 0, -c[C.wR]);
    limb(-c[C.lLf], c[C.lLo], c[C.lLt], l, 36); axis(l, 40, 0, c[C.kL]); axis(l, 44, 0, c[C.fL]);
    limb(-c[C.lRf], -c[C.lRo], -c[C.lRt], l, 48); axis(l, 52, 0, c[C.kR]); axis(l, 56, 0, c[C.fR]);
    for (let i = 1; i < NP; i++) { qmul(q, BONES[i][0] * 4, l, i * 4, q, i * 4); this.attach(i); }
    return this;
  }
  attach(i) { const [a, o] = BONES[i], { p, q } = this; qrot(q, a * 4, o[0], o[1], o[2], this._t, 0); p[i * 3] = p[a * 3] + this._t[0]; p[i * 3 + 1] = p[a * 3 + 1] + this._t[1]; p[i * 3 + 2] = p[a * 3 + 2] + this._t[2]; }
  /** Re-place every joint from the world rotations (after they were blended). */
  reattach(from = 1) { for (let i = from; i < NP; i++) this.attach(i); }
  /** Two-bone IK. root = thigh or upper arm; target in world space; pole = the way the joint should point. */
  ik(root, tgx, tgy, tgz, polex, poley, polez, w = 1, bendSign = 1) {
    if (w <= 0.001) return; const { p, q } = this, i = root * 3, L1 = root < 9 ? DIM.uarm : DIM.thigh, L2 = root < 9 ? DIM.farm : DIM.shin; let dx = tgx - p[i], dy = tgy - p[i + 1], dz = tgz - p[i + 2]; let D = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6; dx /= D; dy /= D; dz /= D; D = clamp(D, Math.abs(L1 - L2) + 0.02, (L1 + L2) * 0.9995);
    let xx = -(dy * polez - dz * poley), xy = -(dz * polex - dx * polez), xz = -(dx * poley - dy * polex); let l = Math.sqrt(xx * xx + xy * xy + xz * xz); if (l < 1e-3) { xx = 1; xy = 0; xz = 0; l = 1; } xx *= bendSign / l; xy *= bendSign / l; xz *= bendSign / l;
    const yx = -dx, yy = -dy, yz = -dz, zx = xy * yz - xz * yy, zy = xz * yx - xx * yz, zz = xx * yy - xy * yx, t = this._t; basis(xx, xy, xz, yx, yy, yz, zx, zy, zz, t, 0);
    const a = Math.acos(clamp((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D), -1, 1)), b = Math.PI - Math.acos(clamp((L1 * L1 + L2 * L2 - D * D) / (2 * L1 * L2), -1, 1));
    axis(t, 4, 0, -a * bendSign); qmul(t, 0, t, 4, t, 8); axis(t, 4, 0, b * bendSign); qmul(t, 8, t, 4, t, 12); const r = root * 4;
    if (w >= 0.999) { for (let k = 0; k < 4; k++) { q[r + k] = t[8 + k]; q[r + 4 + k] = t[12 + k]; } } else { qslerp(q, r, t, 8, w, q, r); qslerp(q, r + 4, t, 12, w, q, r + 4); }
    const keep = [q[r + 8], q[r + 9], q[r + 10], q[r + 11]]; this.attach(root + 1); this.attach(root + 2); for (let k = 0; k < 4; k++) q[r + 8 + k] = keep[k];
  }
  /** Turn a foot to lie along (yaw, pitch) in world space. */
  foot(i, yaw, pitch, w = 1) { if (w <= 0.001) return; const t = this._t; trunk(yaw, pitch, 0, t, 0); qslerp(this.q, i * 4, t, 0, w, this.q, i * 4); }
  copy(o) { this.p.set(o.p); this.q.set(o.q); return this; }
  point(i, x, y, z, out) { qrot(this.q, i * 4, x, y, z, this._t, 0); out.x = this.p[i * 3] + this._t[0]; out.y = this.p[i * 3 + 1] + this._t[1]; out.z = this.p[i * 3 + 2] + this._t[2]; return out; }
}

/** Limb capsules used against the ball: [part, ax,ay,az, bx,by,bz, radius, restitution] in part space. */
export const LIMBS = [
  [P.pelvis, -0.06, 0, 0, 0.06, 0, 0, 0.12, 0.35], [P.chest, 0, 0.06, 0, 0, 0.2, 0, 0.15, 0.4], [P.head, 0, 0.17, 0, 0, 0.24, 0, 0.185, 0.6],
  [P.uaL, 0, 0, 0, 0, -0.19, 0, 0.05, 0.45], [P.faL, 0, 0, 0, 0, -0.2, 0, 0.05, 0.4], [P.uaR, 0, 0, 0, 0, -0.19, 0, 0.05, 0.45], [P.faR, 0, 0, 0, 0, -0.2, 0, 0.05, 0.4],
  [P.thL, 0, -0.04, 0, 0, -0.29, 0, 0.072, 0.4], [P.shL, 0, 0, 0, 0, -0.27, 0, 0.056, 0.45], [P.ftL, 0, -0.03, -0.05, 0, -0.035, 0.13, 0.052, 0.5],
  [P.thR, 0, -0.04, 0, 0, -0.29, 0, 0.072, 0.4], [P.shR, 0, 0, 0, 0, -0.27, 0, 0.056, 0.45], [P.ftR, 0, -0.03, -0.05, 0, -0.035, 0.13, 0.052, 0.5],
];
