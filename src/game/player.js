// One footballer: a 42 kg wooden body that can only push as hard as its feet grip, dressed by the animator, handed to physics when it falls.
import { FIELD, GOAL, PHY, PLAYER } from '../config.js';
import { edge } from '../physics/world.js';
import { Animator } from '../doll/animator.js';
import { LIMBS, P } from '../doll/skeleton.js';
import { CAST } from '../doll/cast.js';
import { clamp, damp, hyp, lerp, smooth, turnTo, wrapPi } from '../core/math.js';

const E = {}, a0 = { x: 0, y: 0, z: 0 }, b0 = { ...a0 }, a1 = { ...a0 }, b1 = { ...a0 }, sv = { ...a0 };
export const yawOf = (x, z) => Math.atan2(x, z);
const POSTS = [-1, 1].flatMap((s) => [-1, 1].map((q) => [s * FIELD.hx, q * GOAL.hw]));

export class Player {
  constructor(id, team, slot) {
    const c = (this.cast = CAST[id]); this.id = id; this.team = team; this.slot = slot; this.keeper = !!c.keeper; this.dir = team ? -1 : 1; this.m = PLAYER.mass * c.strength; this.r = PLAYER.r;
    this.anim = new Animator(); this.anim.phase = (slot * 0.37 + team * 0.21) % 1; this.anim.t = slot * 1.7 + team * 0.9; this.look = { x: 0, y: 0.1, z: 0 }; this.pace = 1; this.stamina = 1; this.reset(0, 0);
  }
  reset(x, z, yaw = this.dir * Math.PI / 2) {
    if (this.anim.rag) { this.anim.rag.free(); this.anim.rag = null; } this.anim.act = null; this.anim.from = null; this.anim.hands = null; this.anim.spin = 0; this.anim.headless = 0;
    this.x = x; this.z = z; this.y = 0; this.vx = this.vy = this.vz = this.ax = this.az = 0; this.yaw = yaw; this.wx = this.wz = 0; this.burst = false; this.mode = 'run'; this.t = 0; this.act = null; this.plan = null; this.cool = 0; this.ignore = 0; this.steal = 0; this.touchT = 9; this.tap = null; this.charge = null; this.holding = false; this.ready = 0; this.face = null; this.lock = 0; this.mood = 'calm'; this.moodT = 0; this.slow = 1; this.hitBall = false; this.busy = 0;
  }
  get speed() { return hyp(this.vx, this.vz); }
  get free() { return this.mode === 'run' && !this.act && this.busy <= 0; }
  get upright() { return this.mode === 'run' || this.mode === 'act'; }
  top(owner) { return (this.burst && this.stamina > 0.02 ? PLAYER.burst : PLAYER.run) * this.cast.speed * this.pace * (owner ? (this.burst ? 0.93 : 0.95) : 1) * (this.charge ? 0.8 : 1) * this.slow; }
  feel(mood, t = 1.2) { this.mood = mood; this.moodT = t; }

  update(dt, match) {
    this.t += dt; this.cool = Math.max(0, this.cool - dt); this.ignore = Math.max(0, this.ignore - dt); this.lock = Math.max(0, this.lock - dt); this.busy = Math.max(0, this.busy - dt); this.touchT += dt; this.moodT -= dt; if (this.moodT < 0) this.mood = match.moodFor(this);
    const own = match.owner === this; this.stamina = clamp(this.stamina + (this.burst && this.speed > 3 && this.mode === 'run' ? -0.4 : 0.24) * dt);
    const pvx = this.vx, pvz = this.vz;
    if (this.mode === 'down') return this.down(dt, match);
    if (this.mode === 'air') this.fly(dt, match); else if (this.mode === 'slide') this.sliding(dt, match); else if (this.act) this.acting(dt, match); else if (this.mode === 'run') this.run(dt, own, match); else { this.brake(dt, 9); if (this.mode === 'rise' && this.t > 0.52) this.mode = 'run'; }
    if (this.mode !== 'down') {
      this.x += this.vx * dt; this.z += this.vz * dt; this.walls(match); const k = 1 - Math.exp(-14 * dt); this.ax += ((this.vx - pvx) / dt - this.ax) * k; this.az += ((this.vz - pvz) / dt - this.az) * k;
      const b = match.ball.pos, L = this.look; if (!this.lookAt) { L.x = b.x; L.y = b.y; L.z = b.z; } else { L.x = this.lookAt.x; L.y = this.lookAt.y ?? 1.2; L.z = this.lookAt.z; }
      this.anim.update(dt, { x: this.x, y: this.y, z: this.z, yaw: this.yaw, vx: this.vx, vz: this.vz, ax: this.ax, az: this.az, grounded: this.y <= 0.001, look: L, ready: this.ready });
    }
  }
  /** Feet can only push so hard: less at speed, more on grippy ground. */
  run(dt, own, match) {
    const top = this.top(own), grip = 0.62 + 0.38 * clamp(PHY.surf.mu / 0.55, 0.5, 1.25); let tx = this.wx * top, tz = this.wz * top, dx = tx - this.vx, dz = tz - this.vz; const dv = hyp(dx, dz), sp = this.speed;
    if (dv > 1e-4) { const along = sp > 0.3 ? (dx * this.vx + dz * this.vz) / (dv * sp) : 1, push = (along > 0 ? lerp(PLAYER.grip, PLAYER.accel * (1.08 - (0.62 * sp) / PLAYER.burst), along) : lerp(PLAYER.grip, PLAYER.brake, -along)) * grip * (this.human ? PLAYER.nimble : 1), a = Math.min(push, dv / dt); this.vx += (dx / dv) * a * dt; this.vz += (dz / dv) * a * dt; }
    if (this.face) this.yaw = turnTo(this.yaw, yawOf(this.face.x - this.x, this.face.z - this.z), 9 * dt); else if (sp > 0.5 || hyp(this.wx, this.wz) > 0.2) { const d = hyp(this.wx, this.wz) > 0.2 ? yawOf(this.wx, this.wz) : yawOf(this.vx, this.vz); this.yaw = turnTo(this.yaw, d, (own ? 15 : 12) * dt); } else if (!own) this.yaw = turnTo(this.yaw, yawOf(match.ball.pos.x - this.x, match.ball.pos.z - this.z), 5 * dt);
  }
  brake(dt, a) { const s = this.speed; if (s > 1e-3) { const f = Math.max(0, s - a * dt) / s; this.vx *= f; this.vz *= f; } }

  /** Start a move. o: {clip, hit(), mirror, dir:[x,z], ball: true to step onto the ball, end, keep} */
  begin(o) { const c = this.anim.play(o.clip, { mirror: o.mirror, rate: o.rate, target: o.target, dir: o.dir }); this.act = { ...o, t: 0, T: c.hit / (o.rate || 1), dur: (o.end ?? c.dur * 0.62) / (o.rate || 1), done: false }; this.mode = 'run'; this.face = null; return c; }
  acting(dt, match) {
    const A = this.act; A.t += dt; const left = A.T - A.t;
    if (A.dir && A.t < A.T + 0.05) this.yaw = turnTo(this.yaw, yawOf(A.dir[0], A.dir[1]), 24 * dt);
    if (left > 0 && A.ball) {                               // step so that the boot meets the ball at the right moment
      const b = match.ball, k = Math.max(left, dt), tx = b.pos.x + b.vel.x * left - A.dir[0] * A.ball, tz = b.pos.z + b.vel.z * left - A.dir[1] * A.ball; let vx = (tx - this.x) / k, vz = (tz - this.z) / k; const s = hyp(vx, vz), m = 7.4; if (s > m) { vx *= m / s; vz *= m / s; } const q = 1 - Math.exp(-30 * dt); this.vx += (vx - this.vx) * q; this.vz += (vz - this.vz) * q;
    } else this.brake(dt, A.keep ? 4 : 11);
    if (!A.done && A.t >= A.T) { A.done = true; A.hit && A.hit(this); }
    if (A.t >= A.dur) { this.act = null; A.after && A.after(this); }
  }
  slide(dx, dz, m = false) {
    const s = clamp(this.speed + 1.9, 6.2, 9.2), l = hyp(dx, dz) || 1; this.vx = (dx / l) * s; this.vz = (dz / l) * s; this.yaw = yawOf(dx, dz); this.mode = 'slide'; this.t = 0; this.act = null; this.charge = null; this.hitBall = false; this.tripped = null; this.anim.play('slide', { mirror: m }); this.slideM = m; this.stamina = Math.max(0, this.stamina - 0.12);
  }
  sliding(dt, match) {
    this.brake(dt, this.t < 0.08 ? 0 : this.t < 0.6 ? PHY.surf.slide * PHY.g : 16); if (this.t < 0.62) match.slideContact(this, dt); if (this.t > 0.84) { this.mode = 'run'; this.busy = 0.05; }
  }
  /** A planned leap: the body is thrown so that boot, head or gloves meet the ball at one point in time. */
  leap(plan) { this.plan = plan; this.mode = 'air'; this.t = 0; this.act = null; this.charge = null; this.face = null; plan.clipOn = false; plan.up = false; plan.done = false; plan.rise = Math.sqrt((2 * plan.h) / PHY.g); }
  fly(dt, match) {
    const Q = this.plan; const left = Q.T - this.t;
    if (!Q.clipOn && left <= Q.hit) { Q.clipOn = true; this.anim.play(Q.clip, { mirror: Q.mirror, at: Math.max(0, Q.hit - left), target: Q.target, dir: Q.dir }); }
    if (!Q.up) {
      if (Q.yaw !== undefined) this.yaw = turnTo(this.yaw, Q.yaw, 13 * dt);
      if (left > 0.02 && Q.x !== undefined) { const m = Q.vmax || 6.6; let vx = (Q.x - this.x) / left, vz = (Q.z - this.z) / left; const s = hyp(vx, vz); if (s > m) { vx *= m / s; vz *= m / s; } const k = 1 - Math.exp(-(Q.snap || 18) * dt); this.vx += (vx - this.vx) * k; this.vz += (vz - this.vz) * k; }
      if (left <= Q.rise) { Q.up = true; this.vy = PHY.g * Math.max(0.02, left); if (Q.vx !== undefined) { this.vx = Q.vx; this.vz = Q.vz; } if (Q.h > 0.12) match.emit('jump', { p: this }); }
    } else { if (Q.yaw !== undefined) this.yaw = turnTo(this.yaw, Q.yaw, 9 * dt); this.vy -= PHY.g * dt; this.y += this.vy * dt; if (this.y <= 0) { this.y = 0; if (this.vy < 0) this.vy = 0; } }
    if (!Q.done && this.t >= Q.T) { Q.done = true; Q.onHit && Q.onHit(this); }
    if (Q.track) Q.track(this, dt);
    if (Q.done && Q.fall !== undefined && this.t >= Q.T + Q.fall) { const had = this.holding; this.fall(match, dt); if (had) this.clutch = true; if (Q.toss) this.anim.rag.toss(...Q.toss); return; }
    if (Q.done && Q.up && this.y <= 0 && this.t > Q.T + 0.05) { this.mode = 'run'; this.busy = Q.rest ?? 0.06; this.plan = null; match.emit('land', { p: this }); Q.after && Q.after(this); }
  }
  /** Lose balance: physics takes the doll exactly as it is, with all its speed. */
  fall(match, dt = 1 / 60, push = null) {
    if (this.mode === 'down') return; if (!this.holding) match.lose(this); this.mode = 'down'; this.t = 0; this.act = null; this.plan = null; this.charge = null; this.tap = null; const g = this.anim.fall(match.world.rigid, this.anim.dt || dt, this); if (push) g.toss(push.x || 0, push.y || 0, push.z || 0, push.wx || 0, push.wy || 0, push.wz || 0); this.calm = 0; this.feel('ouch', 1.6); match.emit('fall', { p: this, v: g.speed });
  }
  down(dt, match) {
    const r = this.anim.tumble(dt); this.x = r.p[0]; this.z = r.p[2]; this.y = 0; const s = this.anim.rag.speed; this.calm = s < 0.8 ? this.calm + dt : 0;
    if ((this.t > 0.5 && this.calm > 0.1) || this.t > 1.7) { const q = this.anim.rise(); this.x = q.x; this.z = q.z; this.yaw = q.yaw; this.vx = this.vz = this.vy = this.y = 0; this.mode = 'rise'; this.t = 0; edge(this.x, this.z, E); if (E.d < this.r) { this.x += E.nx * (this.r - E.d); this.z += E.nz * (this.r - E.d); } }
  }
  walls(match) {
    if (this.mode === 'down' || this.ghost) return; const inGoal = Math.abs(this.z) < GOAL.hw - this.r && Math.abs(this.x) > FIELD.hx - this.r - 0.05;
    if (inGoal) { const m = FIELD.hx + GOAL.topDepth - 0.2; if (Math.abs(this.x) > m) { this.x = Math.sign(this.x) * m; this.vx *= -0.2; } if (Math.abs(this.x) > FIELD.hx) this.z = clamp(this.z, -GOAL.hw + this.r, GOAL.hw - this.r); }
    else { edge(this.x, this.z, E); if (E.d < this.r) { const k = this.r - E.d, vn = this.vx * E.nx + this.vz * E.nz; this.x += E.nx * k; this.z += E.nz * k; if (vn < 0) { if (vn < -5.6 && this.mode === 'run') { this.anim.jolt(0.25, 0); match.emit('bump', { p: this, v: -vn }); } this.vx -= E.nx * vn * 1.15; this.vz -= E.nz * vn * 1.15; } } }
    for (const [px, pz] of POSTS) { const dx = this.x - px, dz = this.z - pz, d = hyp(dx, dz), m = this.r * 0.8 + GOAL.post; if (d < m && d > 1e-4) { const nx = dx / d, nz = dz / d, vn = this.vx * nx + this.vz * nz; this.x = px + nx * m; this.z = pz + nz * m; if (vn < 0) { this.vx -= nx * vn * 1.1; this.vz -= nz * vn * 1.1; if (vn < -3) { this.anim.jolt(-0.4, 0); match.world.shake[px > 0 ? 1 : 0] = 0.5; match.emit('post', { v: -vn, p: this }); } } } }
  }
  /** Solid limbs against the ball: shins, thighs, chest, head and arms, each with its own speed. */
  touchBall(ball, h, alpha, match) {
    const R = this.anim.rig, Q = this.anim.prev, p = ball.pos; if (Math.abs(p.x - this.x) > 1.5 || Math.abs(p.z - this.z) > 1.5) return; const idt = 1 / Math.max(this.anim.dt || 0.016, 1e-3);
    for (const [part, ax, ay, az, bx, by, bz, rad, e] of LIMBS) {
      R.point(part, ax, ay, az, a1); Q.point(part, ax, ay, az, a0); R.point(part, bx, by, bz, b1); Q.point(part, bx, by, bz, b0); sv.x = ((a1.x - a0.x + b1.x - b0.x) / 2) * idt; sv.y = ((a1.y - a0.y + b1.y - b0.y) / 2) * idt; sv.z = ((a1.z - a0.z + b1.z - b0.z) / 2) * idt; const s = Math.sqrt(sv.x * sv.x + sv.y * sv.y + sv.z * sv.z); if (s > 11) { const k = 11 / s; sv.x *= k; sv.y *= k; sv.z *= k; }
      for (const k of ['x', 'y', 'z']) { a0[k] += (a1[k] - a0[k]) * alpha; b0[k] += (b1[k] - b0[k]) * alpha; }
      const j = ball.collideCapsule(a0, b0, rad, e, 0.35, sv, 1 / (this.m * 0.35)); if (j > 0.25) match.limbHit(this, part, j);
    }
  }
}
export { damp, smooth, wrapPi, P };
