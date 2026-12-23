// Turns motion into poses: foot-planted running at any speed and direction, layered moves, look-at, and physical lean.
import { C, DIM, NC, P, Rig } from './skeleton.js';
import { CLIPS, sample } from './clips.js';
import { Ragdoll, blendRigs } from './ragdoll.js';
import { PHY } from '../config.js';
import { TAU, clamp, damp, lerp, smooth, wrapPi } from '../core/math.js';

const pose = new Float32Array(NC), out = { x: 0, y: 0, z: 0 };
export const stride = (v) => (v < 1.2 ? 0.55 + v * 0.36 : v < 5.4 ? 0.982 + (2.2 - 0.982) * ((v - 1.2) / 4.2) ** 1.15 : lerp(2.2, 2.9, Math.min(1, (v - 5.4) / 3)));

export class Animator {
  constructor() {
    this.rig = new Rig(); this.prev = new Rig(); this.phase = Math.random(); this.t = Math.random() * 9; this.act = null; this.lean = 0; this.bank = 0; this.lookYaw = 0; this.lookPitch = 0; this.ready = 0; this.rag = null; this.from = null; this.fromT = 0; this.kick = { a: 0, va: 0, b: 0, vb: 0 };
    this.step = 0; this.onStep = null; this.crouch = 0; this.run = 0; this.hands = null; this.handW = 0; this.arms = 0; this.spin = 0; this.headless = 0; this.tapT = 9; this.tapB = null; this.tapD = [0, 1]; this.tapM = false;
  }
  /** o: {mirror, rate, at (seconds to start from), target: () => ball position, dir: [x,z] of the kick} */
  play(name, o = {}) { const c = CLIPS[name][o.mirror ? 1 : 0]; this.act = { c, name, t: o.at || 0, rate: o.rate || 1, target: o.target || null, dir: o.dir || null, w: 0, plant: null, loop: o.loop || false }; this.didHit = false; return c; }
  stop() { if (this.act) this.act.t = Math.max(this.act.t, this.act.c.dur); }
  get playing() { return this.act ? this.act.name : null; }
  /** A light touch on the ball while running: the toe goes to it without breaking stride. */
  touch(ball, dir, left) { this.tapT = 0; this.tapB = ball; this.tapD = dir; this.tapM = left; }
  /** A knock: the torso rocks away and springs back. */
  jolt(pitch, roll) { this.kick.va += pitch * 14; this.kick.vb += roll * 14; }
  /** s: {x,y,z,yaw,vx,vz,ax,az,grounded,look:{x,y,z}|null,ready} */
  update(dt, s) {
    this.prev.copy(this.rig); this.dt = dt; this.t += dt; const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), vf = s.vx * fx + s.vz * fz, vl = s.vx * fz - s.vz * fx, v = Math.hypot(s.vx, s.vz), af = s.ax * fx + s.az * fz, al = s.ax * fz - s.az * fx;
    const run = this.run = damp(this.run, smooth(0.12, 1.1, v), 16, dt), fast = smooth(2, 6, v), burst = smooth(5.6, 8, v), rd = this.ready = damp(this.ready, s.ready || 0, 9, dt);
    const L = stride(v), old = this.phase; if (s.grounded) this.phase = (this.phase + (v / L) * dt) % 1; const ph = this.phase * TAU, d = lerp(lerp(0.6, 0.38, fast), 0.31, burst);
    if (s.grounded && run > 0.5 && this.onStep) for (const o of [0, 0.5]) { const a = (old + o) % 1, b = (this.phase + o) % 1; if (b < a) this.onStep(o ? 1 : 0, v); }
    // physical lean: a body that accelerates must tilt so that weight and inertia pass through the feet
    this.lean = damp(this.lean, clamp(Math.atan2(af, PHY.g) * 0.42, -0.42, 0.5), 11, dt); this.bank = damp(this.bank, clamp(Math.atan2(al, PHY.g) * 0.5, -0.55, 0.55), 11, dt);
    for (const [a, q] of [['a', 'va'], ['b', 'vb']]) { const k = this.kick; k[q] += (-k[a] * 190 - k[q] * 13) * dt; k[a] = clamp(k[a] + k[q] * dt, -0.9, 0.9); }
    const p = pose; p.fill(0); const cs = Math.cos(ph), c2 = Math.cos(2 * (ph - d * Math.PI)), breathe = Math.sin(this.t * 2.1), fwd = v > 0.1 ? vf / v : 1, side = v > 0.1 ? vl / v : 0;
    p[C.py] = lerp(-0.012 + breathe * 0.004, -0.045 - 0.025 * fast, run) - c2 * lerp(0.012, 0.042, fast) * run - rd * 0.075; p[C.pitch] = (0.03 + 0.1 * fast + 0.2 * burst) * run * fwd + this.lean + rd * 0.1; p[C.roll] = this.bank + (0.06 * side * fast) * run; p[C.px] = Math.sin(ph) * 0.012 * run;
    p[C.yaw] = -cs * 0.17 * run * (0.4 + 0.6 * fast) + clamp(side, -0.9, 0.9) * 0.45 * run * (fwd >= -0.2 ? 1 : -1); p[C.sy] = cs * 0.34 * run * (0.4 + 0.6 * fast) - p[C.yaw] * 0.5 * Math.abs(side); p[C.sp] = 0.03 + breathe * 0.012 + (0.05 + 0.08 * burst) * run + rd * 0.24 + this.kick.a; p[C.sr] = this.kick.b - this.bank * 0.35;
    const sw = lerp(0.3, 1.05, fast) + 0.25 * burst, eb = lerp(0.35, 1.5, fast); p[C.aLf] = lerp(0.06, -cs * sw + 0.12, run) + rd * 0.55; p[C.aRf] = lerp(0.06, cs * sw + 0.12, run) + rd * 0.55; p[C.aLo] = 0.2 + 0.1 * fast * run + rd * 0.38 + breathe * 0.01; p[C.aRo] = p[C.aLo]; p[C.eL] = lerp(0.28, eb - cs * 0.35 * fast, run) + rd * 0.6; p[C.eR] = lerp(0.28, eb + cs * 0.35 * fast, run) + rd * 0.6; p[C.aLt] = 0.12 + 0.2 * fast * run; p[C.aRt] = p[C.aLt]; if (this.arms) { p[C.aLo] += this.arms * 0.75; p[C.aRo] += this.arms * 0.55; p[C.sy] -= this.arms * 0.25; }
    // look at the ball: eyes and neck first, then a little of the chest
    let ly = 0, lp = 0; if (s.look) { const dx = s.look.x - s.x, dz = s.look.z - s.z; ly = clamp(wrapPi(Math.atan2(dx, dz) - s.yaw), -1.5, 1.5); lp = clamp(-Math.atan2(s.look.y - (s.y + 1.25), Math.max(0.5, Math.hypot(dx, dz))), -0.75, 0.6); if (Math.abs(wrapPi(Math.atan2(dx, dz) - s.yaw)) > 2.3) ly *= 0.25; }
    this.lookYaw = damp(this.lookYaw, ly, 11, dt); this.lookPitch = damp(this.lookPitch, lp, 11, dt); p[C.sy] += this.lookYaw * 0.22; p[C.hy] = this.lookYaw * 0.72 - p[C.yaw] * 0.6 - cs * 0.1 * run; p[C.hp] = this.lookPitch * 0.8 - (p[C.pitch] + p[C.sp]) * 0.72; p[C.hr] = -(p[C.roll] + p[C.sr]) * 0.7;
    // layered move
    const A = this.act; let wA = 0, legW = 0; if (A) { A.t += dt * A.rate; const { c } = A, end = c.hold ? 1e9 : c.dur; if (A.t >= end) { if (A.loop) { A.t -= c.dur; } else this.act = null; } wA = smooth(0, 0.05, A.t) * (c.hold ? 1 : 1 - smooth(c.dur - 0.13, c.dur, A.t)); A.w = wA; sample(c, Math.min(A.t, c.dur), p, wA); if (c.legs) { legW = wA; if (wA < 1) { const q = new Float32Array(NC); sample(c, Math.min(A.t, c.dur), q, 1); for (const n of LEG) p[n] = q[n]; } } }
    const yaw = s.yaw + this.spin, R = this.rig.solve(p, s.x, s.y, s.z, yaw); this.pose = p;
    // feet: stance foot stays put on the ground while the body passes over it
    const mx = v > 0.05 ? s.vx / v : fx, mz = v > 0.05 ? s.vz / v : fz, Af = (L * d) / 2, py = s.yaw + (Math.abs(side) > 0.25 ? Math.atan2(vl, Math.abs(vf)) * 0.45 * (vf < -0.2 ? -1 : 1) : 0);
    for (let i = 0; i < 2; i++) {
      const th = i ? P.thR : P.thL, sg = i ? -1 : 1, q = (this.phase + (i ? 0.5 : 0)) % 1; let z, y, pt; const wL = 1 - legW * (s.grounded ? 1 : 1);
      if (q < d) { const u = q / d; z = lerp(Af, -Af, u) + 0.04 * fast; const off = smooth(0.62, 1, u); y = off * off * (0.05 + 0.09 * fast); pt = lerp(-0.22 * (1 - fast * 0.6), 0, smooth(0, 0.22, u)) + off * (0.55 + 0.35 * fast); }
      else { const u = (q - d) / (1 - d), e = u * u * (3 - 2 * u); z = lerp(-Af, Af, e) + 0.04 * fast; y = Math.sin(Math.PI * Math.pow(u, 0.72)) * lerp(0.07, 0.34, fast) + (1 - u) * (0.05 + 0.09 * fast) * (1 - u); pt = lerp(0.9, -0.22, smooth(0, 0.85, u)) * lerp(0.6, 1, fast); }
      const hx = R.p[th * 3], hz = R.p[th * 3 + 2], w0 = 0.028 + rd * 0.07, sx = Math.cos(yaw) * sg * w0, sz = -Math.sin(yaw) * sg * w0;
      const bx = lerp(s.x + Math.cos(yaw) * sg * (0.095 + rd * 0.06), hx + sx + mx * z, run), bz = lerp(s.z - Math.sin(yaw) * sg * (0.095 + rd * 0.06), hz + sz + mz * z, run), by = s.y + DIM.ankle + y * run;
      if (s.grounded || s.y < 0.02) { R.ik(th, bx, by, bz, Math.sin(py), 0.12, Math.cos(py), wL); R.foot(th + 2, py + sg * 0.12 * (1 - run), pt * run, wL); } else if (wL > 0.01) { const tuck = smooth(0, 0.35, s.y); R.ik(th, hx + sx + fx * 0.08 * (i ? 1 : -1), R.p[th * 3 + 1] - lerp(0.55, 0.44, tuck), hz + sz + fz * 0.08 * (i ? 1 : -1), fx, 0.1, fz, wL); R.foot(th + 2, yaw, 0.5 * tuck, wL); }
    }
    if (A && this.act) this.strike(A, R, s);
    if (this.tapT < 0.13 && !legW) { this.tapT += dt; const w = smooth(0, 0.045, this.tapT) * (1 - smooth(0.06, 0.13, this.tapT)), b = this.tapB, r = PHY.ball.r + 0.05; if (w > 0) R.ik(this.tapM ? P.thL : P.thR, b.x - this.tapD[0] * r, Math.max(s.y + DIM.ankle + 0.015, Math.min(b.y, 0.3)), b.z - this.tapD[1] * r, fx, 0.2, fz, w * 0.85); }
    if (this.hands || this.handW > 0.01) { this.handW = damp(this.handW, this.hands ? 1 : 0, 18, dt); if (this.hands) this.lastHands = { ...this.hands }; const h = this.lastHands, r = h.r ?? 0.1; for (const [ua, sg] of [[P.uaL, 1], [P.uaR, -1]]) { const cx = Math.cos(yaw), sz2 = -Math.sin(yaw); R.ik(ua, h.x + cx * sg * r, h.y - 0.02, h.z + sz2 * sg * r, -fx * 0.5 + cx * sg * 0.5, -0.7, -fz * 0.5 + sz2 * sg * 0.5, this.handW, -1); } }
    if (this.headless > 0) { const l = R.p, a = P.haL * 3, b = P.haR * 3, w = this.headless; const mxx = (l[a] + l[b]) / 2, my = (l[a + 1] + l[b + 1]) / 2 - 0.16, mzz = (l[a + 2] + l[b + 2]) / 2; l[6] = lerp(l[6], mxx, w); l[7] = lerp(l[7], my, w); l[8] = lerp(l[8], mzz, w); }
    this.ground(R, s.y);
    if (this.from) { this.fromT += dt; const w = smooth(0, this.fromDur, this.fromT); blendRigs(this.from, R, w, R); if (w >= 1) this.from = null; }
    return R;
  }
  /** Plant the standing foot beside the ball and drive the other one through it. */
  strike(A, R, s) {
    const c = A.c, m = c.mirror ? 1 : 0, kick = m ? P.thL : P.thR, stand = m ? P.thR : P.thL, sg = m ? -1 : 1;
    if (c.plant) { if (!A.plant) { const k = Math.max(0, c.hit - A.t) * 0.85, yaw = s.yaw; A.plant = { x: s.x + s.vx * k + Math.cos(yaw) * sg * 0.1, z: s.z + s.vz * k - Math.sin(yaw) * sg * 0.1, yaw }; } const w = smooth(0, 0.045, A.t) * (1 - smooth(c.hit + 0.05, c.hit + 0.14, A.t)); if (w > 0) { R.ik(stand, A.plant.x, s.y + DIM.ankle, A.plant.z, Math.sin(s.yaw), 0.1, Math.cos(s.yaw), w); R.foot(stand + 2, A.plant.yaw, 0, w); } }
    if (A.target && c.foot) { const w = smooth(c.hit - 0.07, c.hit - 0.005, A.t) * (1 - smooth(c.hit + 0.012, c.hit + 0.085, A.t)); if (w > 0) { const b = A.target(), d = A.dir || [Math.sin(s.yaw), Math.cos(s.yaw)], r = PHY.ball.r + 0.045; if (c.name === 'overhead') R.ik(kick, b.x - d[0] * r * 0.7 , b.y - 0.02 - r * 0.45, b.z - d[1] * r * 0.7, -d[0], 0.8, -d[1], w * 0.9); else R.ik(kick, b.x - d[0] * r, Math.max(DIM.ankle + s.y * 0.2, b.y + (c.name === 'chip' ? -0.05 : 0.01)), b.z - d[1] * r, Math.sin(s.yaw), 0.25, Math.cos(s.yaw), w * 0.95); } }
  }
  ground(R, floor) { let lo = 9; for (const f of [P.ftL, P.ftR]) for (const z of [-0.07, 0.14]) { R.point(f, 0, -0.072, z, out); lo = Math.min(lo, out.y); } for (const k of [P.shL, P.shR, P.pelvis]) lo = Math.min(lo, R.p[k * 3 + 1] - (k === P.pelvis ? 0.11 : 0.055)); const f = Math.max(0, floor > 0.02 ? 0 : floor); if (lo < f) for (let i = 0; i < 15; i++) R.p[i * 3 + 1] += f - lo; }
  /** Hand the doll to the physics engine with its present pose and speed. */
  fall(world, dt, owner) { if (this.rag) return this.rag; this.act = null; this.hands = null; this.handW = 0; this.from = null; this.rag = new Ragdoll(world, this.rig, this.prev, Math.max(dt, 1e-3), owner); return this.rag; }
  /** Pose while physics is in charge. */
  tumble(dt) { this.prev.copy(this.rig); this.dt = dt; this.rag.t += dt; this.rag.read(this.rig); this.rig.reattach(); return this.rig; }
  /** Start getting up: returns where the root should stand and which way it faces. */
  rise() {
    const R = this.rig, p = R.p; R.point(P.pelvis, 0, 0, 1, out); const up = out.y - p[1]; R.point(P.chest, 0, 1, 0, out); let dx = out.x - p[3], dz = out.z - p[5]; const back = up > 0; if (back) { dx = -dx; dz = -dz; } const yaw = Math.atan2(dx, dz);
    this.from = new Rig().copy(R); this.fromT = 0; this.fromDur = 0.3; this.rag.free(); this.rag = null; this.play(back ? 'upBack' : 'upFront'); return { x: p[0], z: p[2], yaw, back };
  }
}
const LEG = ['lLf', 'lLo', 'lLt', 'kL', 'fL', 'lRf', 'lRo', 'lRt', 'kR', 'fR'].map((n) => C[n]);
