// The match: who has the ball, how it is struck, what the rules say. No drawing, no sound: everything that happens is told through emit().
import { FIELD, GOAL, MATCH, PHY, PLAYER } from '../config.js';
import { World, edge } from '../physics/world.js';
import { Ball } from '../physics/ball.js';
import { fly, groundPassSpeed, groundPassTime, solveSpeed, solveTimed } from '../physics/ballistics.js';
import { CLIPS } from '../doll/clips.js';
import { P } from '../doll/skeleton.js';
import { stride } from '../doll/animator.js';
import { Player, yawOf } from './player.js';
import { clamp, hyp, lerp, rng, smooth, wrapPi } from '../core/math.js';

const E = {}, V = { x: 0, y: 0, z: 0 }, H1 = { x: 0, y: 0, z: 0 }, H2 = { x: 0, y: 0, z: 0 };
/** The spirit level: how long the bubble needs to the middle, and how close counts as level. */
export const GAUGE = { mid: 0.52, win: 0.065, max: 1.0 };
/** Fastest ball a boot can produce: foot speed, bounce off the boot, and the ball's own mass. */
export const bootLimit = (kick = 1, foot = 21.4) => (foot * kick * 1.6 * 2.2) / (2.2 + PHY.ball.m);
const TN = 100, TDT = 1 / 60;                                     // the ball's future: 100 samples of 1/60 s

export class Match {
  /** o: {squads:[[ids],[ids]], level:[a,b], time, goals, seed, brains:[fn|null,...]} */
  constructor(o = {}) {
    this.o = o; this.r = rng(o.seed ?? (Math.random() * 1e9) | 0); this.world = o.world || new World(); this.world.frozen = false; this.ball = this.world.ball; this.ball.setSpec(PHY.ball); this.ears = [];
    const sq = o.squads || [['nutshell', 'bristle', 'acorn', 'twine'], ['thimble', 'button', 'shaver', 'bobbin']]; this.side = sq.map((ids, t) => ids.map((id, i) => new Player(id, t, i))); this.players = this.side.flat(); this.keepers = this.side.map((s) => s.find((p) => p.keeper) || null);
    for (const p of this.players) p.anim.onStep = (foot, v) => { p.stepped = true; p.foot = foot; if (p.mode === 'run') this.emit('step', { p, foot, v }); };
    this.score = [0, 0]; this.clock = o.time ?? MATCH.time; this.toWin = o.goals ?? MATCH.goalsToWin; this.time = 0; this.t = 0; this.state = 'idle'; this.owner = null; this.held = null; this.fresh = 0; this.last = null; this.prevTouch = null; this.pass = null; this.shot = null; this.gift = null; this.golden = false; this.brains = []; this.hold = 0; this.kickTeam = 0; this.rules = o.rules !== false;
    this.stats = [0, 1].map(() => ({ shots: 0, target: 0, saves: 0, passes: 0, tackles: 0, poss: 0, best: 0 })); this.goals = [];
    this.track = { x: new Float32Array(TN), y: new Float32Array(TN), z: new Float32Array(TN), vx: new Float32Array(TN), vy: new Float32Array(TN), vz: new Float32Array(TN), b: new Uint8Array(TN) }; this.ghost = new Ball(PHY.ball);
    this.world.limbs = (h, a) => { const o = this.owner; for (const p of this.players) if (p !== o && p.ignore <= 0 && p.mode !== 'down' && !p.away && !this.tame(p) && !(o && p.free)) p.touchBall(this.ball, h, a, this); };      // a ball at somebody's feet is won by going for it, not by a passing shin
    this.ball.onContact = (kind, v, pos) => this.emit('hit', { kind, v, x: pos.x, y: pos.y, z: pos.z });
    this.world.onPost = (v) => { this.emit('woodwork', { v }); if (this.shot) this.shot.post = true; }; this.world.onNet = (net, j) => this.emit('net', { side: net.side, j }); this.world.onLine = (s) => { this.crossed = s; }; this.crossed = 0;
  }
  on(f) { this.ears.push(f); return () => { this.ears = this.ears.filter((q) => q !== f); }; }
  emit(type, d = {}) { for (const f of this.ears) f(type, d); }

  // ---------------------------------------------------------------- set pieces
  kickoff(team, delay = 1.1) {
    this.world.rigid.clear(); this.coming = false; this.owner = this.held = this.pass = this.shot = this.gift = null; this.last = this.prevTouch = null; this.world.frozen = false; this.ball.place(0, 0); this.kickTeam = team; for (const n of this.world.nets) n.awake = 1;
    const S = { 3: [[-0.45, 0.02], [-4.2, 3]], 4: [[-7.4, 0], [-0.45, 0.02], [-2.5, 3.9]], 2: [[-0.45, 0.02]] }, W = { 3: [[-3.8, -1.5], [-5.1, 2.8]], 4: [[-8.1, 0], [-4, -2.3], [-4, 2.3]], 2: [[-3.9, 0]] };
    this.side.forEach((s, t) => { const list = (t === team ? S : W)[s.length] || W[4]; let i = 0; for (const p of s) { if (p.keeper) p.reset(-p.dir * (FIELD.hx - 0.75), 0); else { const [x, z] = list[Math.min(i, list.length - 1)]; p.reset(x * p.dir, z); i++; } p.stamina = 1; } });
    const taker = this.side[team].filter((p) => !p.keeper).sort((a, b) => Math.abs(a.x) - Math.abs(b.x))[0]; this.owner = taker; this.state = 'kick'; this.t = 0; this.kickDelay = delay; this.emit('kickoff', { team, p: taker });
  }
  /** Give the ball straight to a player (drills). */
  give(p) { this.held = null; this.world.frozen = false; this.ball.place(p.x + Math.sin(p.yaw) * 0.36, p.z + Math.cos(p.yaw) * 0.36); this.owner = p; p.touchT = 9; p.cool = 0; this.last = p; this.pass = this.shot = null; }

  // ---------------------------------------------------------------- every frame
  update(dt) {
    if (dt <= 0) return; this.time += dt; this.t += dt; const b = this.ball; this.look();
    if (this.state === 'kick' && this.t > this.kickDelay) { this.state = 'play'; this.t = 0; this.gift = { team: this.kickTeam, t: 1.4 }; this.emit('whistle', { kind: 'start' }); }
    this.fresh = Math.max(0, this.fresh - dt); if (this.gift && (this.gift.t -= dt) < 0) this.gift = null; if (this.pass && (this.pass.t += dt) > 2.6) this.pass = null; if (this.shot) this.shot.t += dt;
    if (this.state !== 'kick' && this.state !== 'idle') for (const B of this.brains) B && B.update(dt); else for (const p of this.players) { p.wx = p.wz = 0; p.burst = false; }
    for (const p of this.players) { p.stepped = false; if (p.charge) this.charging(p, dt); }
    this.bodies(dt); for (const p of this.players) if (!p.away) p.update(dt, this);
    if (this.state === 'play' || this.state === 'free') { this.claims(dt); if (this.owner) this.dribble(this.owner, dt); this.armed(dt); }
    if (this.held) this.carry(this.held, dt); else if (this.state === 'kick' && this.owner) { b.vel.x = b.vel.y = b.vel.z = 0; }
    this.world.step(dt); this.rulesCheck(dt);
    if (this.owner && this.state === 'play') this.stats[this.owner.team].poss += dt;
    if (this.state === 'play' && this.rules && this.clock > 0) { const c = this.clock; this.clock = Math.max(0, c - dt); if (Math.ceil(c) !== Math.ceil(this.clock) && this.clock <= 10) this.emit('tick', { n: Math.ceil(this.clock) }); if (this.clock <= 0) { if (this.score[0] === this.score[1]) { this.golden = true; this.emit('golden'); } else this.finish(); } }
  }
  finish() { if (this.state === 'over') return; this.state = 'over'; this.t = 0; this.owner = null; for (const p of this.players) { p.charge = null; p.wx = p.wz = 0; } const w = this.score[0] === this.score[1] ? -1 : this.score[0] > this.score[1] ? 0 : 1; this.emit('over', { winner: w }); }

  /** Where the ball is going: runs the real physics ahead in time, boards and bounces included. */
  look() {
    const g = this.ghost, b = this.ball, T = this.track, W = this.world, o = this.owner; if (g.S !== b.S) g.setSpec(b.S);
    if (o || this.held) { const p = o || this.held; for (let i = 0; i < TN; i++) { const t = (i + 1) * TDT, f = Math.min(t, 0.6); T.x[i] = b.pos.x + p.vx * f; T.y[i] = b.pos.y; T.z[i] = b.pos.z + p.vz * f; T.vx[i] = p.vx; T.vy[i] = 0; T.vz[i] = p.vz; T.b[i] = 0; } return; }
    for (const k of ['x', 'y', 'z']) { g.pos[k] = b.pos[k]; g.vel[k] = b.vel[k]; g.w[k] = b.w[k]; } const keep = [W.onPost, W.onBoard, W.shake[0], W.shake[1]]; W.onPost = W.onBoard = null; let n = 0;
    for (let i = 0; i < TN; i++) { for (let k = 0; k < 2; k++) { const vy = g.vel.y; g.step(TDT / 2); W.solids(g); if (vy < -0.6 && g.vel.y > 0) n++; } T.x[i] = g.pos.x; T.y[i] = g.pos.y; T.z[i] = g.pos.z; T.vx[i] = g.vel.x; T.vy[i] = g.vel.y; T.vz[i] = g.vel.z; T.b[i] = Math.min(n, 9); }
    [W.onPost, W.onBoard, W.shake[0], W.shake[1]] = keep;
  }
  /** Earliest moment a player can be at the ball. */
  meet(p, top = PLAYER.run * p.cast.speed * p.pace, reach = 0.35) {
    const T = this.track; for (let i = 2; i < TN; i += 3) { if (T.y[i] > 1.35) continue; const t = (i + 1) * TDT, dx = T.x[i] - p.x, dz = T.z[i] - p.z, d = Math.max(0, hyp(dx, dz) - reach), al = d > 0.05 ? (dx * p.vx + dz * p.vz) / (hyp(dx, dz) * top) : 1, need = d / top + 0.16 * (1 - clamp(al, -1, 1)); if (need <= t) { edge(T.x[i], T.z[i], E); if (E.d > 0.1) return { t, x: T.x[i], y: T.y[i], z: T.z[i], i }; } }
    const d = hyp(T.x[TN - 1] - p.x, T.z[TN - 1] - p.z); return { t: TN * TDT + d / top, x: clamp(T.x[TN - 1], -FIELD.hx + 0.3, FIELD.hx - 0.3), y: 0.1, z: clamp(T.z[TN - 1], -FIELD.hz + 0.3, FIELD.hz - 0.3), i: TN - 1 };
  }

  // ---------------------------------------------------------------- possession
  limit(p) { return (this.pass && this.pass.to === p ? 21 : 13.5) * p.cast.touch; }
  /** Is the owner's body between this man and the ball? */
  shielded(p, o) { const B = this.ball.pos, dx = B.x - p.x, dz = B.z - p.z, l = hyp(dx, dz) || 1, t = ((o.x - p.x) * dx + (o.z - p.z) * dz) / l; return t > 0.05 && t < l && Math.abs((o.x - p.x) * dz - (o.z - p.z) * dx) / l < 0.24; }
  /** How long a boot has to stay at somebody else's ball before it is his. */
  nick(p) { return p.human ? 0.14 : p.nick ?? 0.2; }
  /** A ball this player is about to control: legs give way to it instead of batting it off. */
  tame(p) { if (this.gift && this.gift.team !== p.team && this.state === 'play') return true; if (!this.canTake(p) || (this.state !== 'play' && this.state !== 'free') || this.owner) return false; const v = this.ball.vel; return hyp(v.x - p.vx, v.z - p.vz) < this.limit(p) && this.ball.pos.y < 1.7; }
  canTake(p) { return (p.free || (p.act && p.act.keep)) && p.cool <= 0 && !p.away && !(this.gift && this.gift.team !== p.team); }
  /** Who has the ball, wins it or picks it up. A hard pass has to be met: standing somewhere near it is not enough. */
  claims(dt) {
    if (this.held) return; const b = this.ball, B = b.pos, o = this.owner; let best = null, bd = 9;
    for (const p of this.players) {
      if (p === o || !this.canTake(p) || (o && o.team === p.team)) continue; const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), d = hyp(B.x - p.x - fx * 0.14, B.z - p.z - fz * 0.14); const mine = this.pass && this.pass.to === p;
      if (p.keeper && this.inBox(p) && B.y < 1.7) { const rv = hyp(b.vel.x - p.vx, b.vel.z - p.vz); if (d < 0.52 && !o && rv < 9 && !(this.last && this.last.team === p.team && this.last !== p && this.pass)) { this.grab(p); return; } }
      if (o) { const od = hyp(B.x - o.x, B.z - o.z); if (d < 0.46 && d < od - 0.04 && !this.shielded(p, o) && o.steal <= 0 && B.y < 0.5) { p.contest = (p.contest || 0) + dt * (p.act ? 0.5 : 1); if (p.contest > this.nick(p) * o.cast.touch && d < bd) { bd = d; best = p; } } else p.contest = Math.max(0, (p.contest || 0) - dt * 2); continue; }
      if (B.y > (mine && !p.charge && !p.arm ? 1.68 : 0.95) || (this.fresh > 0 && this.last && this.last.team !== p.team)) continue; const rel = Math.hypot(b.vel.x - p.vx, b.vel.y * 0.5, b.vel.z - p.vz), lim = this.limit(p), reach = mine ? 0.68 : p.human ? 0.52 : lerp(0.5, 0.32, smooth(5, 11, rel)); if (d < reach && rel < lim && d < bd) { bd = d; best = p; }
    }
    if (best) this.take(best); else if (!o && B.y >= 0.95 && B.y < 1.66 && b.vel.y < 1.2) this.cushion();
    if (o) { o.steal = Math.max(0, o.steal - dt); if (o.mode !== 'run') this.lose(o); }
  }
  /** Chest or forehead gives way under a high ball so that it drops at the feet. */
  cushion() {
    const b = this.ball, B = b.pos; for (const p of this.players) { const to = this.pass && this.pass.to; if (!this.canTake(p) || p.ignore > 0 || p.arm || p.charge || (p.keeper && this.inBox(p)) || hyp(B.x - p.x, B.z - p.z) > (to && to !== p && to.team !== p.team && hyp(B.x - to.x, B.z - to.z) < 1.1 ? 0.14 : 0.34) || Math.hypot(b.vel.x - p.vx, b.vel.z - p.vz) > this.limit(p) * 0.8) continue; const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), v = b.speed; b.vel.x = p.vx + (b.vel.x - p.vx) * 0.08 + fx * 0.7; b.vel.z = p.vz + (b.vel.z - p.vz) * 0.08 + fz * 0.7; b.vel.y = Math.min(0.5, -b.vel.y * 0.12); b.w.x *= 0.2; b.w.y *= 0.2; b.w.z *= 0.2; p.ignore = 0.5; if (this.last !== p) { this.prevTouch = this.last; this.last = p; } p.anim.jolt(B.y > 1.25 ? 0.3 : -0.3, 0); this.shot = null; this.pass = { to: p, from: null, kind: 'own', t: 0, T: 0.4, x: B.x, z: B.z }; this.emit('cushion', { p, v }); return; }
  }
  take(p) {
    const b = this.ball, o = this.owner, rel = Math.hypot(b.vel.x - p.vx, b.vel.z - p.vz), was = this.last; if (o) { o.cool = 0.5; o.ignore = 0.3; o.charge = null; this.stats[p.team].tackles++; o.anim.jolt(0.25, 0.2); this.emit('steal', { p, from: o }); }
    const to = this.pass; if (to && was && was.team === p.team && was !== p) this.stats[p.team].passes++; this.prevTouch = was && was !== p ? was : this.prevTouch; this.owner = p; this.last = p; p.since = this.time; p.whim = null; p.steal = p.human ? 0.65 : 0.4; p.touchT = 0; p.cool = 0; this.shot = null; if (this.gift && this.gift.team === p.team) this.gift = null;
    // first touch: the foot gives way and takes most of the speed out; a poor touch leaves some in
    const S = p.human && p.steer, soft = clamp((rel * 0.05) / p.cast.touch, 0.05, 0.4) * (p.human ? 0.6 : 1), high = b.pos.y > 0.45, ux = S ? S.x : p.wx || Math.sin(p.yaw), uz = S ? S.z : p.wz || Math.cos(p.yaw); b.vel.x = p.vx + (b.vel.x - p.vx) * soft * 0.5 + ux * 0.9; b.vel.z = p.vz + (b.vel.z - p.vz) * soft * 0.5 + uz * 0.9; b.vel.y = high ? -0.9 : Math.max(0, b.vel.y * 0.15); this.rolling();
    if (!p.act) { const left = this.leftOf(p, b.pos.x, b.pos.z); if (rel > 3.2 && p.speed < 3.4 && !high) p.anim.play('trap', { mirror: left, target: () => b.pos }); else if (!high) p.anim.touch(b.pos, [Math.sin(p.yaw), Math.cos(p.yaw)], left); if (high) p.anim.jolt(-0.35, 0); }
    p.contest = 0; if (p.mind) p.mind.think = Math.max(p.mind.think, (p.mind.wait2 || 0.2) * this.r.range(0.7, 1.5)); this.pass = null; this.emit('take', { p, rel, stolen: !!o, received: !!to && was && was.team === p.team, high });
    if (p.arm && p.arm.t > 0) { const a = p.arm; p.arm = null; this.strikeGround(p, a.power, a.aim, a.level); }
  }
  lose(p) { if (this.owner === p) { this.owner = null; p.touchT = 0; } if (this.held === p) { this.held = null; this.world.frozen = false; p.holding = false; p.anim.hands = null; } }
  leftOf(p, x, z, yaw = p.yaw) { return (x - p.x) * Math.cos(yaw) - (z - p.z) * Math.sin(yaw) > 0; }
  rolling() { const b = this.ball; if (b.pos.y < b.r + 0.03) { b.w.x = b.vel.z / b.r; b.w.z = -b.vel.x / b.r; } }
  inBox(p, m = 0) { return hyp(p.x + p.dir * FIELD.hx, p.z) < FIELD.boxD + 0.2 + m; }

  /** Dribbling is a chain of real touches: every step or change of direction the foot sends the ball to where the next step will need it. */
  dribble(p, dt) {
    const b = this.ball, B = b.pos, sp = p.speed, wm = hyp(p.wx, p.wz), dx = B.x - p.x, dz = B.z - p.z, d = hyp(dx, dz); if (p.act && !p.act.keep) return; if (p.mode !== 'run' || d > 1.2 || (B.y > 0.85 && this.time - (p.since ?? -9) > 0.6)) { p.cool = 0.12; p.ignore = 0.2; return this.lose(p); }
    const go = wm > 0.18, ux = go ? p.wx / wm : Math.sin(p.yaw), uz = go ? p.wz / wm : Math.cos(p.yaw);
    if (B.y > b.r + 0.3) { const k = 1 - Math.exp(-14 * dt); b.vel.x += (p.vx + (p.x + ux * 0.32 - B.x) * 7 - b.vel.x) * k; b.vel.z += (p.vz + (p.z + uz * 0.32 - B.z) * 7 - b.vel.z) * k; return; }      // taken on the chest: it drops to his feet and goes along with him
    const foe = this.side[1 - p.team].reduce((m, o) => { if (!o.upright || o.away) return m; const q = hyp(o.x - B.x, o.z - B.z); return q < m.d ? { d: q, o } : m; }, { d: 9, o: null }), tight = p.human || p.smart ? 1 - smooth(0.7, 1.6, foe.d) : 0;      // somebody close: smaller touches, away from his feet
    const bs = hyp(b.vel.x, b.vel.z), al = bs > 0.4 ? (b.vel.x * ux + b.vel.z * uz) / bs : 1, ahead = dx * ux + dz * uz; let due = p.stepped && p.touchT > 0.1;
    if (go && p.touchT > 0.07 && (al < 0.82 || ahead < 0.02 || d > 0.86)) due = true; if (!go && p.touchT > 0.05) due = true; if (!due || d > 0.98) return;
    const Tn = clamp(sp > 0.8 ? stride(sp) / sp / 2 : 0.2, 0.13, 0.24), top = p.top(true) * Math.min(1, wm), ex = ux * top - p.vx, ez = uz * top - p.vz, dv = hyp(ex, ez), f = dv > 0.01 ? Math.min(1, ((p.human ? 21 : 17) * Tn) / dv) * 0.5 : 0, lead = go ? (0.31 + 0.034 * sp + (p.burst && sp > 5.6 ? 0.12 : 0)) * (1 - 0.24 * tight) : 0.29 - 0.03 * tight, away = tight && foe.o ? (Math.sign((foe.o.x - p.x) * uz - (foe.o.z - p.z) * ux) || 1) * -0.13 * tight : 0;
    const tx = p.x + (p.vx + ex * f) * Tn + ux * lead + uz * away, tz = p.z + (p.vz + ez * f) * Tn + uz * lead - ux * away; let vx = (tx - B.x) / Tn, vz = (tz - B.z) / Tn; const s = hyp(vx, vz) || 1, comp = 1 + (0.55 * Tn) / s; vx *= comp; vz *= comp;
    let jx = vx - b.vel.x, jz = vz - b.vel.z; const j = hyp(jx, jz), lim = 10.5 * p.cast.touch * (PHY.ball.m > 1 ? 0.6 : 1); if (j > lim) { jx *= lim / j; jz *= lim / j; } if (!go && j < 0.05) return; b.vel.x += jx; b.vel.z += jz; if (B.y < b.r + 0.12) b.vel.y = Math.min(b.vel.y, 0.2); this.rolling(); p.touchT = 0;
    if (j > 0.7) { p.anim.touch(B, [jx / j, jz / j], this.leftOf(p, B.x, B.z)); this.emit('touch', { p, j }); }
  }

  // ---------------------------------------------------------------- strikes
  /** Boot meets ball. The change of speed is an impulse; the doll feels the other half of it. */
  launch(p, v, w, kind) {
    const b = this.ball, k = b.m / p.m; p.vx -= (v.x - b.vel.x) * k; p.vz -= (v.z - b.vel.z) * k; b.vel.x = v.x; b.vel.y = v.y; b.vel.z = v.z; b.w.x = w.x; b.w.y = w.y; b.w.z = w.z; const s = b.speed; b.hit('boot', s * 0.75, v.x / (s || 1), v.y / (s || 1), v.z / (s || 1)); b.grounded = false;
    if (this.owner) this.owner = null; if (this.held) { this.held = null; this.world.frozen = false; p.holding = false; p.anim.hands = null; } p.cool = 0.38; p.ignore = 0.3; p.charge = null; this.fresh = 0.18; if (this.last !== p) this.prevTouch = this.last; this.last = p; if (this.gift && this.gift.team === p.team) this.gift = null; this.emit('kick', { p, kind, v: s });
  }
  reach(p, m = 0.85) { const B = this.ball.pos; return hyp(B.x - p.x, B.z - p.z) < m && B.y < 0.85; }
  /** 0 = somebody is standing on his toes, 1 = nobody near. */
  room(q) { let m = 9; for (const o of this.side[1 - q.team]) if (o.mode !== 'down' && !o.away) m = Math.min(m, hyp(o.x - q.x, o.z - q.z)); return smooth(0.6, 2.4, m); }
  /** Pick the team-mate the stick points at: where he is now comes first, where he is running to helps a little. A stick or four keys only know rough directions, so of those within a narrow fan the free one wins. */
  mate(p, dx, dz, kind) {
    const l = hyp(dx, dz), ux = l > 0.2 ? dx / l : Math.sin(p.yaw), uz = l > 0.2 ? dz / l : Math.cos(p.yaw), keys = Math.abs(ux * uz * (ux * ux - uz * uz)) < 0.004, fan = l <= 0.2 ? 0.8 : keys ? 0.4 : 0.2, sharp = l <= 0.2 || keys ? 0.6 : 1.4; let best = null, bs = -9; for (const q of this.side[p.team]) { if (q === p || q.away || q.mode === 'down') continue; const nx = q.x - p.x, nz = q.z - p.z, ex = nx + q.vx * 0.3, ez = nz + q.vz * 0.3, d = hyp(ex, ez) || 1, a = Math.atan2(nx * uz - nz * ux, nx * ux + nz * uz), c = Math.atan2(ex * uz - ez * ux, ex * ux + ez * uz), off = Math.min(Math.abs(a), Math.abs(a) * 0.6 + Math.abs(c) * 0.4 + 0.03); let s = this.room(q) * 0.22 - Math.abs(d - (kind === 'lob' ? 8 : 6)) * 0.04; if (kind !== 'pass') s += ex * p.dir * 0.05; if (kind !== 'lob') s += this.lane(p, q) * 0.45; s = s * (sharp > 1 ? 0.6 : 1) - Math.max(0, off - fan) * 2.6 - off * sharp - (q.keeper ? 0.9 : 0) - (d < 1.5 ? 0.9 : 0); if (s > bs) { bs = s; best = q; } } return best;
  }
  /** 1 = nobody in the way between two spots, 0 = blocked. */
  lane(p, q, w = 0.95) { const ax = this.ball.pos.x, az = this.ball.pos.z, bx = q.x + (q.vx || 0) * 0.3, bz = q.z + (q.vz || 0) * 0.3, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1; let m = 1; for (const o of this.side[1 - p.team]) { if (o.mode === 'down' || o.away) continue; const t = clamp(((o.x - ax) * dx + (o.z - az) * dz) / l2, 0.05, 1), d = hyp(o.x - ax - dx * t, o.z - az - dz * t); m = Math.min(m, smooth(w * 0.3, w * (0.75 + t * 0.6), d)); } return m; }
  /** kind: pass | through | lob */
  doPass(p, kind, q, dx = 0, dz = 0) {
    if (this.held === p) return this.throwOut(p, kind, q || this.mate(p, dx, dz, kind)); if (this.owner !== p || p.act || this.ball.pos.y > 0.95) return false; q = q || this.mate(p, dx, dz, kind); const b = this.ball; let to = this.spot(p, q, kind, dx, dz); const d = [to.x - b.pos.x, to.z - b.pos.z], l = hyp(...d) || 1, dir = [d[0] / l, d[1] / l], clip = kind === 'lob' ? 'chip' : 'pass'; p.charge = null;
    p.begin({ clip, mirror: this.leftOf(p, b.pos.x, b.pos.z, yawOf(...dir)), dir, ball: 0.36, target: () => b.pos, end: 0.24, hit: () => {
      if (this.owner !== p && !this.reach(p, 0.7)) return this.emit('whiff', { p }); if (!this.reach(p)) return; to = this.spot(p, q, kind, dx, dz); const f = b.pos, dist = hyp(to.x - f.x, to.z - f.z) || 1, press = this.pressure(p), er = (p.human ? 0 : (0.03 + press * 0.05) * (p.sure ?? 1)) / p.cast.touch, a = this.r.gauss() * er, tx = f.x + (to.x - f.x) * Math.cos(a) - (to.z - f.z) * Math.sin(a), tz = f.z + (to.x - f.x) * Math.sin(a) + (to.z - f.z) * Math.cos(a); const ux = (tx - f.x) / dist, uz = (tz - f.z) / dist; let v, w;
      if (kind === 'lob') { const T = clamp(0.66 + dist * 0.05, 0.78, 1.4), k = 16 / (1 + PHY.ball.m); w = { x: -uz * k, y: 0, z: ux * k }; v = solveTimed(f, { x: tx, y: 1.2 + (q ? 0.12 : 0), z: tz }, T, w); const s = Math.hypot(v.x, v.y, v.z), m = bootLimit(p.cast.kick, 18); if (s > m) { v.x *= m / s; v.y *= m / s; v.z *= m / s; } to.T = T; }
      else { const s = Math.min(bootLimit(p.cast.kick, 17), this.passPace(dist, kind)); v = { x: ux * s, y: 0.12, z: uz * s }; w = { x: (v.z / b.r) * 0.7, y: 0, z: (-v.x / b.r) * 0.7 }; to.T = groundPassTime(dist, s); }
      this.launch(p, v, w, kind); this.pass = q ? { to: q, from: p, kind, t: 0, T: to.T, x: tx, z: tz } : null; if (q) { q.cool = Math.min(q.cool, 0.05); if (kind === 'through') q.chase = 1.6; } this.emit('pass', { p, q, kind, x: tx, z: tz, T: to.T });
    } }); return true;
  }
  passPace(d, kind) { return Math.max(kind === 'through' ? 8.5 : 10.5, groundPassSpeed(d, kind === 'through' ? 6 : 8 + d * 0.22)); }
  /** Where a pass has to go so that ball and runner arrive together. */
  leadFor(p, q, kind, dx, dz) {
    const b = this.ball.pos; if (!q) { const l = hyp(dx, dz) || 1; return { x: b.x + (dx / l || p.dir) * 6, z: b.z + (dz / l || 0) * 6 }; } let x = q.x, z = q.z; const fw = kind === 'through' ? 2.9 : kind === 'lob' ? 0.9 : 0;
    for (let i = 0; i < 3; i++) { const d = hyp(x - b.x, z - b.z), T = kind === 'lob' ? clamp(0.66 + d * 0.05, 0.78, 1.4) : groundPassTime(d, this.passPace(d, kind)), k = Math.min(T, 0.8) * (kind === 'through' ? 0.75 : 0.85); x = q.x + q.vx * k + q.dir * fw * (kind === 'through' ? clamp(1.35 - Math.abs(q.vx) / 9, 0.5, 1.2) : 1); z = q.z + q.vz * k - (kind === 'through' ? Math.sign(q.z) * Math.min(Math.abs(q.z), 1.0) * 0.4 : 0); x = clamp(x, -FIELD.hx + 0.9, FIELD.hx - (kind === 'through' ? 2.2 : 1.3)); z = clamp(z, -FIELD.hz + 0.8, FIELD.hz - 0.8); edge(x, z, E); if (E.d < 0.8) { x += E.nx * (0.8 - E.d); z += E.nz * (0.8 - E.d); } }
    return { x, z };
  }
  /** Of a few places round the runner, the one nobody stands in the way of and he reaches first. Clumsy sides just aim at him. */
  spot(p, q, kind, dx, dz) {
    const base = this.leadFor(p, q, kind, dx, dz); if (!q || !(p.human || p.smart)) return base; const b = this.ball.pos, L = hyp(base.x - b.x, base.z - b.z) || 1, ux = (base.x - b.x) / L, uz = (base.z - b.z) / L, thr = kind === 'through', foes = this.side[1 - p.team].filter((o) => o.mode !== 'down' && !o.away); let best = base, bs = -9;
    for (const s of thr ? [0, -1, 1, -2, 2] : [0, -0.55, 0.55, -1.1, 1.1]) for (const f of thr ? [0, -1.3, 1.2] : kind === 'lob' ? [0, -0.8, 0.8] : [0]) {
      const x = base.x - uz * s + (thr ? q.dir : ux) * f, z = base.z + ux * s + (thr ? 0 : uz) * f; edge(x, z, E); if (E.d < 0.7) continue; const me = hyp(x - q.x - q.vx * 0.2, z - q.z - q.vz * 0.2) / 5.6, foe = foes.reduce((m, o) => Math.min(m, hyp(x - o.x - o.vx * 0.2, z - o.z - o.vz * 0.2) / (o.keeper ? 4.6 : 5.2)), 9);
      const v = (kind === 'lob' ? 0 : this.lane(p, { x, z })) + clamp((foe - me) / 0.6, -1, 1) * 0.6 - Math.abs(s) * 0.14 - Math.abs(f) * 0.07; if (v > bs + 1e-6) { bs = v; best = { x, z }; }
    }
    return best;
  }
  pressure(p) { let m = 9; for (const o of this.side[1 - p.team]) if (o.upright) m = Math.min(m, hyp(o.x - p.x, o.z - p.z)); return 1 - smooth(0.6, 2.2, m); }

  /** Start winding up. With the ball: a shot. Without: ready to hit whatever comes through the air. */
  charge(p, aim = 0) { if (p.charge || !p.upright || p.act) return; p.charge = { t: 0, aim, air: this.owner !== p }; this.fancy(p); this.emit('charge', { p }); }
  /** Nobody meets every ball the same way: a small whim decides between boot, forehead and overhead. */
  fancy(p) { p.whim = { volley: this.r.range(0, 0.2), header: this.r.range(0, 0.45), overhead: this.r.range(0, 0.35) + (p.human ? 0.18 : 0) }; }
  charging(p, dt) { const c = p.charge; c.t += dt; c.air = this.owner !== p; if (!c.air && c.t > GAUGE.max + 0.12) this.release(p); if (c.air && c.t > 2.4) p.charge = null; }
  /** How well the bubble sat in the middle: 1 = level. */
  static level(t) { return 1 - clamp((Math.abs(t - GAUGE.mid) - GAUGE.win) / 0.3); }
  release(p, aim = p.charge?.aim ?? 0) {
    const c = p.charge; if (!c) return; p.charge = null; const level = Match.level(c.t), power = clamp(c.t / GAUGE.mid), over = clamp((c.t - GAUGE.mid - GAUGE.win) / 0.4);
    if (this.owner === p) return this.strikeGround(p, power, aim, level, over); if (p.mode === 'air' && p.plan && p.plan.shot && !p.plan.done) { const left = p.plan.T - p.t; p.plan.shot.level = left < 0.2 ? 1 : 0.45; p.plan.shot.aim = aim; return; } p.arm = { t: 0.75, power: Math.max(0.55, power), aim, level: 0.5 };
  }
  /** Where in the goal: aim -1..1 across, height rises with power, too much power goes over. */
  goalSpot(p, power, aim, level, over = 0) { const y = level > 0.98 ? 1.5 + this.r.range(-0.12, 0.2) : lerp(0.22, 1.35, power * power) + over * 1.7; return { x: p.dir * (FIELD.hx + 0.1), y, z: aim * (GOAL.hw - 0.42) }; }
  strikeGround(p, power, aim, level = 0, over = 0) {
    if (p.act) return; const b = this.ball, to = this.goalSpot(p, power, aim, level, over), dx = to.x - b.pos.x, dz = to.z - b.pos.z, l = hyp(dx, dz) || 1, dir = [dx / l, dz / l], left = this.leftOf(p, b.pos.x, b.pos.z, yawOf(...dir)), t0 = this.time; const pre = this.pressure(p), turn = Math.abs(wrapPi(yawOf(...dir) - p.yaw)); if (this.owner === p) p.steal = 0.2;
    p.begin({ clip: 'drive', mirror: left, dir, ball: 0.42, target: () => b.pos, end: 0.38, hit: () => {
      if ((this.owner !== p && !this.reach(p, 0.75)) || !this.reach(p, 1.0)) return this.emit('whiff', { p }); const true1 = level > 0.98, vmax = bootLimit(p.cast.kick, 21.2), s = true1 ? vmax : lerp(11, vmax * 0.86, Math.pow(power, 0.8)) * lerp(0.92, 1, level);
      const er = true1 ? 0.012 : (0.035 + 0.05 * (1 - level) + 0.045 * pre + 0.02 * turn) * (p.err || 1), f = b.pos; to.z += this.r.gauss() * er * l; to.y = Math.max(0.16, to.y + this.r.gauss() * er * l * 0.75); const curl = (left ? 1 : -1) * p.dir * (true1 ? 26 : 12) * clamp(l / 9) / (1 + PHY.ball.m * 0.6), w = { x: 0, y: curl, z: 0 }, v = solveSpeed(f, to, s, w) || { x: dir[0] * s, y: 1, z: dir[1] * s };
      this.launch(p, v, w, true1 ? 'true' : 'shot'); this.shoot(p, s, true1, 'drive', to);
    } });
  }
  shoot(p, v, perfect, how, to) { const S = this.stats[p.team], on = Math.abs(to.z) < GOAL.hw && to.y < GOAL.h; S.shots++; if (on) S.target++; S.best = Math.max(S.best, v); this.pass = null; this.shot = { p, t: 0, v, perfect, how, on }; this.emit('shot', { p, v, perfect, how, on, to }); }

  // ---------------------------------------------------------------- in the air
  armed(dt) {
    for (const p of this.players) {
      if (p.arm && (p.arm.t -= dt) <= 0) p.arm = null; if (this.owner || this.held || !p.free || p.cool > 0.1 || p.away) continue; const want = p.charge ? { aim: p.charge.aim, power: 1, level: 0.6 } : p.arm; if (!want || (this.gift && this.gift.team !== p.team)) continue;
      const Q = this.aerial(p, want.aim, p.wish); if (Q && Q.t < 0.72) this.leapFor(p, Q, want);
    }
  }
  /** Search the coming flight for a point where boot or head can really be. */
  aerial(p, aim = 0, wish = null) {
    const T = this.track, gx = p.dir * FIELD.hx, gz = aim * (GOAL.hw - 0.4); let best = null, bs = -9;
    for (let i = 5; i < 70; i += 2) {
      const t = (i + 1) * TDT, y = T.y[i], x = T.x[i], z = T.z[i]; if (y < 0.5 || y > 2.12 || T.b[i] > 1) continue; edge(x, z, E); if (E.d < 0.15) continue; const dx = gx - x, dz = gz - z, l = hyp(dx, dz) || 1, ux = dx / l, uz = dz / l, back = -(Math.sin(p.yaw) * ux + Math.cos(p.yaw) * uz);
      for (const K of AIR) {
        if (y < K.lo || y > K.hi || (wish && wish !== K.clip)) continue; const h = clamp(y - K.y, K.h0, K.h1), rise = Math.sqrt((2 * h) / PHY.g); if (t < rise * 0.9 || t < K.min) continue; const ys = K.clip === 'overhead' ? yawOf(-ux, -uz) : yawOf(ux, uz), side = K.clip === 'overhead' ? -1 : 1;
        for (const m of [0, 1]) { const lx = K.l * (m ? -1 : 1), f = K.f + (K.clip === 'overhead' ? -0.02 : 0.1), rx = x - (Math.cos(ys) * lx + Math.sin(ys) * f), rz = z - (-Math.sin(ys) * lx + Math.cos(ys) * f), d = hyp(rx - p.x, rz - p.z), need = d / Math.max(0.06, t - 0.02); if (need > 6.3) continue; edge(rx, rz, E); if (E.d < 0.24) continue;
          const s = 1.2 - need * 0.09 - t * 0.55 - Math.abs(y - K.best) * 0.7 + (K.clip === 'overhead' ? clamp(back, -1, 1) * 0.75 + 0.05 : K.clip === 'header' ? -back * 0.35 - 0.1 : -back * 0.3 + 0.12) - (l > 10 ? 0.2 : 0) + (p.whim ? p.whim[K.clip] : 0); if (s > bs) { bs = s; best = { t, x, y, z, rx, rz, h, K, m: !!m, yaw: ys, dir: [ux, uz], l, side }; } }
      }
    }
    return best;
  }
  leapFor(p, Q, want) {
    const { K } = Q, b = this.ball, c = CLIPS[K.clip][0]; p.arm = null; const shot = { aim: want.aim, power: want.power, level: want.level }; this.emit('leap', { p, clip: K.clip, t: Q.t });
    p.leap({ T: Q.t, h: Q.h, clip: K.clip, hit: c.hit, mirror: Q.m, yaw: Q.yaw, x: Q.rx, z: Q.rz, dir: Q.dir, target: () => b.pos, shot, fall: K.fall, toss: K.clip === 'overhead' ? [0, 0, 0] : null, rest: 0.1, onHit: () => {
      const d = Math.hypot(b.pos.x - Q.x, (b.pos.y - Q.y) * 0.8, b.pos.z - Q.z); if (p.charge) { shot.aim = p.charge.aim; shot.level = Math.min(shot.level, 0.6); } p.charge = null; if (d > 0.62 || this.owner || this.held) return this.emit('whiff', { p, air: true }); if (shot.intent === 'pass') return this.headOn(p, K);
      const perfect = shot.level > 0.98, s = bootLimit(p.cast.kick, K.v * (perfect ? 1.14 : 1)), to = { x: p.dir * (FIELD.hx + 0.1), y: perfect ? this.r.range(1.2, 1.75) : this.r.range(0.35, 1.5), z: shot.aim * (GOAL.hw - 0.42) }, er = (perfect ? 0.02 : 0.055) * (p.err || 1); to.z += this.r.gauss() * er * Q.l; to.y = Math.max(0.15, to.y + this.r.gauss() * er * Q.l * 0.8); const w = { x: Q.dir[1] * 14, y: (Q.m ? 1 : -1) * 8 * p.dir, z: -Q.dir[0] * 14 }, v = solveSpeed(b.pos, to, s, w) || { x: Q.dir[0] * s, y: 0, z: Q.dir[1] * s }; this.launch(p, v, w, perfect ? 'true' : K.clip); this.shoot(p, s, perfect, K.clip, to);
    } });
  }
  /** Cushion a high ball on to a team-mate. */
  headOn(p, K) { const q = this.mate(p, p.wx, p.wz, 'pass'), b = this.ball.pos; if (!q) return; const to = this.leadFor(p, q, 'pass', 0, 0), d = hyp(to.x - b.x, to.z - b.z), T = clamp(0.3 + d * 0.07, 0.4, 0.95), v = solveTimed(b, { x: to.x, y: 0.2, z: to.z }, T); this.launch(p, v, { x: 0, y: 0, z: 0 }, 'nod'); this.pass = { to: q, from: p, kind: 'pass', t: 0, T, x: to.x, z: to.z }; this.emit('pass', { p, q, kind: 'nod', x: to.x, z: to.z, T }); }

  // ---------------------------------------------------------------- winning it back
  poke(p, dx = 0, dz = 0) {
    if (!p.free || p.cool > 0) return false; const B = this.ball.pos, d = hyp(B.x - p.x, B.z - p.z), near = d < 1.5, l = hyp(dx, dz), dir = near ? [(B.x - p.x) / (d || 1), (B.z - p.z) / (d || 1)] : l > 0.2 ? [dx / l, dz / l] : [Math.sin(p.yaw), Math.cos(p.yaw)];
    p.begin({ clip: 'poke', mirror: this.leftOf(p, B.x, B.z, yawOf(...dir)), dir, end: 0.27, keep: true, hit: () => { const o = this.owner, fx = p.x + dir[0] * 0.46, fz = p.z + dir[1] * 0.46, b = this.ball; if (hyp(B.x - fx, B.z - fz) < 0.44 && B.y < 0.5 && !this.held && (!o || (o.team !== p.team && !this.shielded(p, o) && !(o.human && o.steal > 0.3)))) { if (o) { o.cool = 0.55; o.ignore = 0.3; o.charge = null; o.anim.jolt(0.3, 0.1); this.owner = null; this.stats[p.team].tackles++; } b.vel.x = p.vx * 0.6 + dir[0] * 3.4; b.vel.z = p.vz * 0.6 + dir[1] * 3.4; b.vel.y = 0.4; this.rolling(); if (this.last !== p) this.prevTouch = this.last; this.last = p; p.ignore = 0.12; p.cool = 0.1; this.pass = this.shot = null; this.emit('tackle', { p, from: o, kind: 'poke' }); } else { p.cool = 0.18; this.emit('swish', { p }); } } });
    p.vx += dir[0] * 1.6; p.vz += dir[1] * 1.6; return true;
  }
  slide(p, dx, dz) { if (!p.free || p.stamina < 0.06) return false; const l = hyp(dx, dz); if (l < 0.2) { dx = Math.sin(p.yaw); dz = Math.cos(p.yaw); } p.slide(dx, dz, this.r() < 0.5); this.emit('slide', { p }); return true; }
  slideContact(p) {
    const s = p.speed; if (s < 1.2) return; const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), b = this.ball, B = b.pos, tx = p.x + fx * 0.62, tz = p.z + fz * 0.62;
    if (!p.hitBall && !this.held && B.y < 0.55 && (!this.gift || this.gift.team === p.team)) { const t = clamp((B.x - p.x) * fx + (B.z - p.z) * fz, 0, 0.75), d = hyp(B.x - p.x - fx * t, B.z - p.z - fz * t); if (d < 0.36) { const o = this.owner; if (!o || o.team !== p.team) { p.hitBall = true; if (o) { o.cool = 0.7; o.ignore = 0.3; o.charge = null; this.owner = null; this.stats[p.team].tackles++; } b.vel.x = p.vx * 1.12 + this.r.range(-0.6, 0.6); b.vel.z = p.vz * 1.12 + this.r.range(-0.6, 0.6); b.vel.y = this.r.range(0.6, 1.6); if (this.last !== p) this.prevTouch = this.last; this.last = p; p.ignore = 0.35; this.pass = this.shot = null; this.emit('tackle', { p, from: o, kind: 'slide' }); } } }
    for (const o of this.side[1 - p.team]) { if (!o.upright || o === p.tripped || o.holding || (o.keeper && this.inBox(o))) continue; const t = clamp((o.x - p.x) * fx + (o.z - p.z) * fz, 0, 0.7), d = hyp(o.x - p.x - fx * t, o.z - p.z - fz * t); if (d > 0.26 || o.y > 0.3) continue; const rx = p.vx - o.vx, rz = p.vz - o.vz, rel = hyp(rx, rz); if (rel < 3) continue;
      // feet swept away: the slider's momentum enters at the ankles, so the body turns over them
      p.tripped = o; const k = 0.42, kx = rx * k, kz = rz * k; p.vx *= 0.72; p.vz *= 0.72; o.fall(this, 1 / 60, { x: kx * 0.55, y: 0.9 + rel * 0.13, z: kz * 0.55, wx: -kz * 1.7, wz: kx * 1.7, wy: this.r.range(-1.5, 1.5) }); this.emit('trip', { p, o, v: rel }); }
  }
  limbHit(p, part, j) { if (this.last !== p) { this.prevTouch = this.last; this.last = p; } if (this.shot && this.shot.p !== p && j > 3) { if (p.keeper && this.shot.p.team !== p.team) this.saved(p, 'body'); else this.emit('block', { p, j }); this.shot = null; } if (this.pass && j > 2 && this.pass.to !== p) this.pass = null; this.emit('body', { p, part, j }); p.anim.jolt(clamp(-j * 0.018, -0.35, 0), this.r.range(-0.1, 0.1)); if (part === P.head && j > 24 && p.upright && !p.keeper) p.fall(this, 1 / 60, { x: -Math.sin(p.yaw) * 1.6, y: 0.8, z: -Math.cos(p.yaw) * 1.6, wx: -Math.cos(p.yaw) * 4, wz: Math.sin(p.yaw) * 4 }); }

  /** Shoulder to shoulder. Mass and speed decide; too much of it and somebody goes over. */
  bodies(dt) {
    const L = this.players; for (let i = 0; i < L.length; i++) for (let k = i + 1; k < L.length; k++) {
      const a = L[i], b = L[k]; if (a.away || b.away || a.mode === 'down' || b.mode === 'down' || Math.abs(a.y - b.y) > 0.9 || a.ghost || b.ghost) continue; let dx = b.x - a.x, dz = b.z - a.z, d = hyp(dx, dz); const m = a.r + b.r - (a.mode === 'slide' || b.mode === 'slide' ? 0.22 : 0); if (d >= m) continue; if (d < 1e-4) { dx = 0.01; dz = 0.01; d = 0.014; } const nx = dx / d, nz = dz / d, pen = m - d, wa = b.m / (a.m + b.m), wb = 1 - wa, k2 = Math.min(1, 16 * dt); a.x -= nx * pen * wa * k2; a.z -= nz * pen * wa * k2; b.x += nx * pen * wb * k2; b.z += nz * pen * wb * k2;
      const vn = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz; if (vn >= 0) continue; const j = (-1.18 * vn) / (1 / a.m + 1 / b.m); a.vx -= (nx * j) / a.m; a.vz -= (nz * j) / a.m; b.vx += (nx * j) / b.m; b.vz += (nz * j) / b.m; if (-vn < 2.4 || a.bumpT > this.time - 0.3) continue; a.bumpT = this.time; this.emit('shoulder', { a, b, v: -vn, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
      for (const [p, s, o] of [[a, -1, b], [b, 1, a]]) { if (!p.upright) continue; const dv = j / p.m, fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), f = s * (nx * fx + nz * fz), l = s * (nx * fz - nz * fx); p.anim.jolt(clamp(f * dv * 0.13, -0.5, 0.5), clamp(-l * dv * 0.13, -0.5, 0.5)); if (dv > 5.4 && !p.keeper && o.team !== p.team && o.burst) p.fall(this, 1 / 60, { x: nx * s * dv * 0.35, y: 0.7, z: nz * s * dv * 0.35, wx: nz * s * 2.4, wz: -nx * s * 2.4 }); else if (dv > 2.2) p.slow = 0.55; }
    }
    for (const p of L) p.slow = Math.min(1, p.slow + 1.6 * dt);
  }

  // ---------------------------------------------------------------- keepers
  hands(k, o = V) { k.anim.rig.point(P.haL, 0, -0.05, 0, H1); k.anim.rig.point(P.haR, 0, -0.05, 0, H2); o.x = (H1.x + H2.x) / 2; o.y = (H1.y + H2.y) / 2; o.z = (H1.z + H2.z) / 2; return o; }
  /** Do the gloves meet the ball during this frame? Follows the ball along its path so that fast shots cannot slip through between frames. */
  glove(k, dt, skill) {
    if (this.held || k.saved) return false; const b = this.ball, h = this.hands(k), px = b.pos.x, py = b.pos.y, pz = b.pos.z, v = b.vel, s2 = v.x * v.x + v.y * v.y + v.z * v.z || 1, t = clamp(((h.x - px) * v.x + (h.y - py) * v.y + (h.z - pz) * v.z) / s2, 0, dt), d = Math.hypot(px + v.x * t - h.x, py + v.y * t - h.y, pz + v.z * t - h.z); const near = Math.hypot(px - h.x, py - h.y, pz - h.z); if (near < 1.4) k.anim.hands = { x: px + v.x * dt, y: py + v.y * dt, z: pz + v.z * dt, r: 0.11 }; if (d > b.r + 0.1 + 0.09 * skill) return false;
    const s = Math.sqrt(s2), stand = k.mode !== 'air' || (k.plan && k.plan.clip === 'catch'); k.saved = 0.4; k.ignore = 0.25; if (this.last !== k) { this.prevTouch = this.last; this.last = k; } if (s < (stand ? 15 : 9.5) * (0.75 + 0.35 * skill)) { b.pos.x += v.x * t; b.pos.y += v.y * t; b.pos.z += v.z * t; this.saved(k, 'catch', s); this.grab(k); return true; }
    // palms push it away: out to the side, or up over the bar
    const sg = Math.sign(pz - k.z) || (this.r() < 0.5 ? 1 : -1); b.pos.x += v.x * t; b.pos.y += v.y * t; b.pos.z += v.z * t; if (py > 1.55) { v.x = -k.dir * Math.abs(v.x) * 0.3; v.y = 4.2 + this.r() * 1.6; v.z = v.z * 0.4 + sg * 1.2; } else { v.x = k.dir * s * this.r.range(0.12, 0.26); v.z = sg * s * this.r.range(0.2, 0.36) + v.z * 0.2; v.y = this.r.range(1.2, 3.4); } b.w.x = b.w.y = b.w.z = 0; b.hit('glove', s * 0.6, k.dir, 0, 0); k.anim.hands = null; k.anim.jolt(-0.3, 0); this.saved(k, 'parry', s); return true;
  }
  saved(k, how, v = 0) { if (this.shot && this.shot.p.team !== k.team && this.shot.on) { this.stats[k.team].saves++; this.emit('save', { p: k, how, v, from: this.shot.p }); } else this.emit('glove', { p: k, how, v }); this.shot = null; }
  grab(k) { this.owner = null; this.held = k; k.holding = true; k.holdT = 0; k.cool = 0; this.last = k; this.pass = this.shot = this.gift = null; if (k.mode === 'run') k.anim.play('catch'); this.emit('grab', { p: k }); }
  carry(k, dt) {
    const b = this.ball; k.holdT += dt; this.world.frozen = true; const fx = Math.sin(k.yaw), fz = Math.cos(k.yaw); let x, y, z; if (k.mode === 'run' || k.mode === 'act') { x = k.x + fx * 0.3; z = k.z + fz * 0.3; y = 0.86 + k.y; } else { const h = this.hands(k); x = h.x; y = Math.max(b.r, h.y); z = h.z; }
    const q = 1 - Math.exp(-22 * dt); if (!k.throwing) { b.pos.x += (x - b.pos.x) * q; b.pos.y += (y - b.pos.y) * q; b.pos.z += (z - b.pos.z) * q; k.anim.hands = { x: b.pos.x, y: b.pos.y, z: b.pos.z, r: b.r - 0.01 }; } else { k.anim.rig.point(P.haR, 0, -0.1, 0, H1); b.pos.x += (H1.x - b.pos.x) * 0.6; b.pos.y += (H1.y - b.pos.y) * 0.6; b.pos.z += (H1.z - b.pos.z) * 0.6; k.anim.hands = null; } b.vel.x = b.vel.y = b.vel.z = 0; b.w.x = b.w.y = b.w.z = 0;
  }
  /** Where a thrown ball and the man it is meant for come together, and when. High throws clear a doll with its arm up; `ahead` puts it into the space in front of him. */
  meetThrow(q, high, ahead = 0) {
    const b = this.ball.pos; let x = q.x, z = q.z, T = 0; for (let i = 0; i < 3; i++) { const d = hyp(x - b.x, z - b.z), k = 0.8; T = high ? clamp(0.64 + d * 0.054, 0.9, 1.5) : clamp(0.3 + d * 0.06, 0.45, 1.15); x = clamp(q.x + q.vx * Math.min(T, 0.8) * k + q.dir * ahead, -FIELD.hx + 1, FIELD.hx - 1); z = clamp(q.z + q.vz * Math.min(T, 0.8) * k, -FIELD.hz + 0.9, FIELD.hz - 0.9); edge(x, z, E); if (E.d < 0.9) { x += E.nx * (0.9 - E.d); z += E.nz * (0.9 - E.d); } } return { x, z, T };
  }
  throwOut(k, kind, q) {
    if (!q || k.act || k.throwing || k.mode !== 'run') return false; const b = this.ball, ahead = kind === 'through' ? 2.2 : 0, plan = () => { let to = this.meetThrow(q, false, ahead); const far = kind === 'lob' || this.lane(k, to, 1.15) < 0.7; if (far) to = this.meetThrow(q, true, ahead); return { ...to, far }; }, to = plan(), l = hyp(to.x - k.x, to.z - k.z) || 1, dir = [(to.x - k.x) / l, (to.z - k.z) / l]; k.throwing = true;
    k.begin({ clip: 'roll', dir, end: 0.4, hit: () => { k.throwing = false; if (this.held !== k) return; const { x, z, T, far } = plan(), v = solveTimed(b.pos, { x, y: far ? 0.9 : 0.16, z }, T); this.launch(k, v, { x: 0, y: 0, z: 0 }, 'throw'); this.gift = { team: k.team, t: T + 0.25 }; q.cool = Math.min(q.cool, 0.05); if (ahead) q.chase = 1.6; this.pass = { to: q, from: k, kind: far ? 'lob' : 'pass', t: 0, T, x, z }; this.emit('pass', { p: k, q, kind: 'throw', x, z, T }); }, after: () => { k.throwing = false; } }); return true;
  }

  // ---------------------------------------------------------------- the rules
  rulesCheck(dt) {
    for (const k of this.keepers) if (k && k.saved) k.saved = Math.max(0, k.saved - dt) || 0; const b = this.ball, B = b.pos, over = this.crossed; this.crossed = 0; if (this.state === 'dead') return this.returnBall(dt); if (this.state !== 'play' && this.state !== 'free') return; if (this.held) return;
    if (over && !(this.pass && this.pass.kind === 'throwin')) return this.goal(over > 0 ? 0 : 1);      // nobody scores straight from a throw
    edge(B.x, B.z, E); if (this.coming) { if (E.d > 0.15) this.coming = false; else if (this.t < 2.2) return; else this.coming = false; } const out = E.d < -0.22 && !(Math.abs(B.z) < GOAL.hw + 0.1 && B.y < GOAL.h + 0.1 && Math.abs(B.x) < FIELD.hx + 0.3); if (!out) return; if (this.state === 'free') { this.emit('out', { x: B.x, z: B.z, kind: 'free' }); return; }
    const end = Math.abs(B.x) > FIELD.hx - 0.1 && Math.abs(B.z) < FIELD.hz - 0.6, by = this.last ? this.last.team : 0, att = B.x > 0 ? 0 : 1; const kind = end ? (by === att ? 'keeper' : 'corner') : 'kickin', team = end ? (by === att ? 1 - att : att) : 1 - by; this.shot = this.shot && { ...this.shot, wide: true }; this.emit('out', { kind, team, x: B.x, z: B.z, shot: this.shot }); this.shot = null; this.pass = null; this.owner = null; this.state = 'dead'; this.t = 0; this.back = { team, kind, x: B.x, z: B.z, hop: false };
  }
  /** Would a throw from here go through the goal instead of round or over it? */
  hitsGoal(from, v, T) {
    const p = { ...from }, u = { ...v }, w = { x: 0, y: 0, z: 0 }, o = {}, r = this.ball.r + 0.12; for (let t = 0; t < T; t += 1 / 30) { fly(p, u, w, 1 / 30, o); p.x = o.x; p.y = o.y; p.z = o.z; u.x = o.vx; u.y = o.vy; u.z = o.vz; const d = Math.abs(p.x) - FIELD.hx; if (d > -r && d < GOAL.depth + r && Math.abs(p.z) < GOAL.hw + r && p.y < GOAL.h + r) return true; } return false;
  }
  /** Somebody in the stands gives it a hop and throws it back in. From behind the goal it comes over the bar. */
  returnBall() {
    const R = this.back, b = this.ball, B = b.pos, S = this.side[R.team]; if (!R.hop && this.t > 0.42) { R.hop = true; const near = Math.abs(B.x) - FIELD.hx < GOAL.depth + 0.7 && Math.abs(B.x) > FIELD.hx && Math.abs(B.z) < GOAL.hw + 0.4 && B.y < GOAL.h; b.vel.x = near ? Math.sign(B.x) * 1.9 : b.vel.x * 0.15; b.vel.z *= 0.15; b.vel.y = 3.9 * Math.sqrt(PHY.g / 9.81); b.w.x = b.w.y = b.w.z = 0; this.emit('hop', { x: B.x, z: B.z }); } if (this.t < 0.76) return;
    const k = this.keepers[R.team]; let q, to; if (R.kind === 'keeper' && k) { q = k; to = { x: k.x + k.dir * 0.3, y: 0.95, z: k.z }; } else { const cx = R.kind === 'corner' ? Math.sign(R.x) * (FIELD.hx - 1.7) : clamp(R.x, -FIELD.hx + 1.6, FIELD.hx - 1.6), cz = R.kind === 'corner' ? (Math.sign(R.z) || 1) * (FIELD.hz - 1.9) : Math.sign(R.z) * (FIELD.hz - 1.5); const far = (p) => hyp(p.x - cx, p.z - cz) - this.room(p) * 1.5; q = S.filter((p) => !p.keeper && p.upright && !p.away).sort((a, c) => far(a) - far(c))[0] || S[0]; const qx = q.x + q.vx * 0.45, qz = q.z + q.vz * 0.45, d = hyp(qx - cx, qz - cz), f = Math.min(1, 1.3 / (d || 1)); to = { x: lerp(cx, qx, 1 - f), y: 0.14, z: lerp(cz, qz, 1 - f) }; edge(to.x, to.z, E); if (E.d < 0.9) { to.x += E.nx * (0.9 - E.d); to.z += E.nz * (0.9 - E.d); } }
    const d = hyp(to.x - B.x, to.z - B.z); let T = clamp(0.8 + d * 0.035, 0.85, 1.35), v; B.y = Math.max(B.y, 0.5); for (v = solveTimed(B, to, T); T < 2.1 && this.hitsGoal(B, v, T); v = solveTimed(B, to, T)) T += 0.12; b.vel.x = v.x; b.vel.y = v.y; b.vel.z = v.z; this.state = 'play'; this.t = 0; this.coming = true; this.last = q; this.prevTouch = null; this.gift = { team: R.team, t: T + 0.9 }; this.pass = { to: q, from: null, kind: 'throwin', t: 0, T, x: to.x, z: to.z }; this.emit('throwin', { q, x: to.x, z: to.z, T, team: R.team, kind: R.kind });
  }
  goal(team) {
    const by = this.last, own = by && by.team !== team, sc = own ? null : by, as = sc && this.prevTouch && this.prevTouch.team === team && this.prevTouch !== sc ? this.prevTouch : null, S = this.shot, v = this.ball.speed; if (this.state === 'free') { this.emit('goal', { team, p: sc, free: true, v, shot: S }); this.state = 'scored'; this.t = 0; return; }
    this.score[team]++; const g = { team, p: sc, own: own ? by : null, assist: as, v: S ? S.v : v, how: S ? S.how : own ? 'own' : 'tap', perfect: !!(S && S.perfect), post: !!(S && S.post), clock: this.clock, win: this.score[team] >= this.toWin || this.golden }; this.goals.push(g); this.state = 'goal'; this.t = 0; this.owner = null; this.pass = null; this.shot = null; for (const p of this.players) { p.charge = null; p.arm = null; } this.emit('goal', g);
  }
  /** Called when the celebration is over. */
  resume() { const g = this.goals[this.goals.length - 1]; if (g && g.win) return this.finish(); if (this.clock <= 0 && !this.golden && this.score[0] !== this.score[1]) return this.finish(); this.kickoff(1 - g.team); }
  moodFor(p) { if (this.state === 'goal' || this.state === 'over') return p.mood; if (p.charge || p.act) return 'focus'; if (p.burst && p.speed > 5.5) return 'effort'; if (p.holding) return 'proud'; if (this.owner === p) return 'focus'; const d = this.score[p.team] - this.score[1 - p.team]; return this.pass && this.pass.to === p ? 'focus' : d > 1 ? 'smile' : 'calm'; }
}
/** How each strike in the air is reached: where the contact point sits relative to the body (measured from the clips), and which heights suit it. */
export const AIR = [
  { clip: 'volley', y: 0.93, l: -0.42, f: 0.5, lo: 0.5, hi: 1.2, best: 0.85, h0: 0, h1: 0.3, min: 0.14, v: 20 },
  { clip: 'header', y: 1.05, l: 0, f: 0.4, lo: 1.05, hi: 1.95, best: 1.45, h0: 0.02, h1: 0.8, min: 0.17, v: 13.8 },
  { clip: 'overhead', y: 1.3, l: -0.09, f: -0.16, lo: 1.1, hi: 2.1, best: 1.6, h0: 0.12, h1: 0.72, min: 0.36, v: 19.4, fall: 0.1 },
];
