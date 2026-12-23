// Hands a doll over to physics: 13 jointed rigid bodies that start from its exact pose and speed.
import { Body, capsule } from '../physics/rigid.js';
import { BONES, NP, P, Rig, qmul, qrot, qslerp } from './skeleton.js';

const S2 = Math.SQRT1_2, ID = [0, 0, 0, 1], ALONG_X = [0, 0, -S2, S2], ALONG_Z = [S2, 0, 0, S2];
// part, mass, radius, half length, centre of mass in part space, orientation of the capsule
const SEG = [
  [P.pelvis, 7, 0.115, 0.05, [0, 0, 0], ALONG_X], [P.chest, 10, 0.145, 0.07, [0, 0.13, 0], ID], [P.head, 5, 0.185, 0, [0, 0.2, 0], ID],
  [P.uaL, 1.6, 0.048, 0.06, [0, -0.09, 0], ID], [P.faL, 1.6, 0.048, 0.07, [0, -0.1, 0], ID], [P.uaR, 1.6, 0.048, 0.06, [0, -0.09, 0], ID], [P.faR, 1.6, 0.048, 0.07, [0, -0.1, 0], ID],
  [P.thL, 4, 0.068, 0.09, [0, -0.15, 0], ID], [P.shL, 2.4, 0.054, 0.1, [0, -0.14, 0], ID], [P.ftL, 1.2, 0.05, 0.075, [0, -0.028, 0.045], ALONG_Z],
  [P.thR, 4, 0.068, 0.09, [0, -0.15, 0], ID], [P.shR, 2.4, 0.054, 0.1, [0, -0.14, 0], ID], [P.ftR, 1.2, 0.05, 0.075, [0, -0.028, 0.045], ALONG_Z],
];
const n3 = (x, y, z) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
const conj = (q) => [-q[0], -q[1], -q[2], q[3]], mul = (a, b) => { const o = [0, 0, 0, 0]; qmul(a, 0, b, 0, o, 0); return o; }, rot = (q, v) => { const o = [0, 0, 0]; qrot(q, 0, v[0], v[1], v[2], o, 0); return o; };
const LIM = {
  [P.chest]: { type: 'ball', a: [0, 1, 0], b: [0, 1, 0], ra: [0, 0, 1], rb: [0, 0, 1], swing: 0.5, twist: 0.6 },
  [P.head]: { type: 'ball', a: [0, 1, 0], b: [0, 1, 0], ra: [0, 0, 1], rb: [0, 0, 1], swing: 0.6, twist: 0.9 },
  [P.uaL]: { type: 'ball', a: n3(0.6, -0.35, 0.55), b: [0, -1, 0], ra: [0, 0.6, 1], rb: [0, 0, 1], swing: 1.6, twist: 1.4 },
  [P.uaR]: { type: 'ball', a: n3(-0.6, -0.35, 0.55), b: [0, -1, 0], ra: [0, 0.6, 1], rb: [0, 0, 1], swing: 1.6, twist: 1.4 },
  [P.thL]: { type: 'ball', a: n3(0.25, -1, 0.6), b: [0, -1, 0], ra: [0, 0, 1], rb: [0, 0, 1], swing: 1.15, twist: 0.5 },
  [P.thR]: { type: 'ball', a: n3(-0.25, -1, 0.6), b: [0, -1, 0], ra: [0, 0, 1], rb: [0, 0, 1], swing: 1.15, twist: 0.5 },
  [P.faL]: { min: -2.3, max: 0 }, [P.faR]: { min: -2.3, max: 0 }, [P.shL]: { min: 0, max: 2.35 }, [P.shR]: { min: 0, max: 2.35 }, [P.ftL]: { min: -0.45, max: 0.8 }, [P.ftR]: { min: -0.45, max: 0.8 },
};
let GROUP = 1;

export class Ragdoll {
  /** rig = current pose, prev = pose dt earlier (gives every limb its real velocity). */
  constructor(world, rig, prev, dt, owner) {
    this.world = world; this.owner = owner; this.group = GROUP++; this.bodies = []; this.joints = []; this.of = {}; this.t = 0; this.stiff = 0;
    for (const [part, m, r, hl, com, al] of SEG) {
      const at = (R) => { const q = [...R.q.subarray(part * 4, part * 4 + 4)], o = rot(q, com); return [R.p[part * 3] + o[0], R.p[part * 3 + 1] + o[1], R.p[part * 3 + 2] + o[2], q]; };
      const [x, y, z, q] = at(rig), b = new Body({ shape: capsule(r, hl), m, x, y, z, q: mul(q, al), e: 0.28, mu: 0.6, group: this.group, kind: 'doll', data: owner });
      if (prev) { const [u, v, w, k] = at(prev), d = mul(q, conj(k)), s = (d[3] < 0 ? -2 : 2) / dt, lim = (c, m2) => Math.max(-m2, Math.min(m2, c)); b.vx = lim((x - u) / dt, 14); b.vy = lim((y - v) / dt, 10); b.vz = lim((z - w) / dt, 14); b.wx = lim(d[0] * s, 16); b.wy = lim(d[1] * s, 16); b.wz = lim(d[2] * s, 16); }
      b.part = part; b.com = com; b.al = al; b.drag = 0.15; b.ballE = 0.45; this.of[part] = b; this.bodies.push(world.add(b));
    }
    for (const [part, , , , com, al] of SEG) {
      const par = BONES[part][0]; if (par < 0) continue; const A = this.of[par], L = LIM[part], o = BONES[part][1], ia = conj(A.al), ib = conj(al), h = L.type !== 'ball';
      const j = { a: A, b: this.of[part], type: h ? 'hinge' : 'ball', pa: rot(ia, [o[0] - A.com[0], o[1] - A.com[1], o[2] - A.com[2]]), pb: rot(ib, [-com[0], -com[1], -com[2]]), axisA: rot(ia, h ? [1, 0, 0] : L.a), axisB: rot(ib, h ? [1, 0, 0] : L.b), refA: rot(ia, h ? [0, 1, 0] : n3(...L.ra)), refB: rot(ib, h ? [0, 1, 0] : n3(...L.rb)), min: L.min, max: L.max, swing: L.swing, twist: L.twist, damp: 5, soft: 2e-5, part };
      this.joints.push(j); world.joints.push(j);
    }
  }
  /** Muscle tone: pull every joint towards a rig pose. stiff in N m/rad; 0 = limp. */
  drive(rig, stiff) {
    for (const j of this.joints) {
      j.stiff = stiff * (j.part <= 2 ? 1.6 : 1); if (!stiff) continue; const i = j.part * 4, par = BONES[j.part][0] * 4, qa = mul([...rig.q.subarray(par, par + 4)], j.a.al), qb = mul([...rig.q.subarray(i, i + 4)], j.b.al); j.target = mul(conj(qa), qb);
    }
  }
  /** Write the bodies back into a rig. */
  read(rig) {
    for (const b of this.bodies) { const q = mul([b.qx, b.qy, b.qz, b.qw], conj(b.al)), o = rot(q, b.com), i = b.part; rig.q.set(q, i * 4); rig.p[i * 3] = b.x - o[0]; rig.p[i * 3 + 1] = b.y - o[1]; rig.p[i * 3 + 2] = b.z - o[2]; }
    for (const h of [P.haL, P.haR]) { rig.q.set(rig.q.subarray((h - 1) * 4, h * 4), h * 4); rig.attach(h); }
    return rig;
  }
  impulse(jx, jy, jz, x, y, z) { let best = null, d = 1e9; for (const b of this.bodies) { const q = (b.x - x) ** 2 + (b.y - y) ** 2 + (b.z - z) ** 2; if (q < d) { d = q; best = b; } } best.impulseAt(jx, jy, jz, x, y, z); return best; }
  /** Throw the whole doll: same change of speed for every part, plus a spin about its middle. */
  toss(dvx, dvy, dvz, wx = 0, wy = 0, wz = 0) { const c = this.of[P.pelvis]; for (const b of this.bodies) { const rx = b.x - c.x, ry = b.y - c.y, rz = b.z - c.z; b.vx += dvx + wy * rz - wz * ry; b.vy += dvy + wz * rx - wx * rz; b.vz += dvz + wx * ry - wy * rx; b.wx += wx; b.wy += wy; b.wz += wz; } }
  get speed() { let s = 0, m = 0; for (const b of this.bodies) { s += b.m * (b.vx * b.vx + b.vy * b.vy + b.vz * b.vz); m += b.m; } return Math.sqrt(s / m); }
  get gap() { let g = 0; for (const j of this.joints) { const p = j.a.world(...j.pa), q = j.b.world(...j.pb); g = Math.max(g, Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z)); } return g; }
  free() { this.world.remove(new Set(this.bodies)); }
}
/** Ease from a ragdoll's pose into an animated one: rotations are blended, joints stay joined. */
export function blendRigs(from, to, t, out) {
  for (let i = 0; i < NP; i++) qslerp(from.q, i * 4, to.q, i * 4, t, out.q, i * 4);
  for (let k = 0; k < 3; k++) out.p[k] = from.p[k] + (to.p[k] - from.p[k]) * t; out.reattach(); return out;
}
export { Rig };
