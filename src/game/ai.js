// The other players' heads: who presses, who covers, where to run, when to shoot. They steer the same body and press the same "buttons" as a person.
import { FIELD, GOAL, PHY, PLAYER } from '../config.js';
import { edge } from '../physics/world.js';
import { GAUGE } from './match.js';
import { yawOf } from './player.js';
import { TAU, clamp, hyp, lerp, smooth, wrapPi } from '../core/math.js';

const E = {};
export const LEVELS = [
  { name: 'Balsa', note: 'Light and forgiving', pace: 0.84, think: 0.42, err: 1.75, nick: 0.44, press: 0.5, slide: 0.08, poke: 0.24, shoot: 0.6, air: 0.5, level: 0.12, react: 0.24, reach: 0.8, dive: 3.9, glove: 0.45 },
  { name: 'Oak', note: 'A proper match', pace: 0.95, think: 0.24, err: 1.1, nick: 0.3, press: 0.8, slide: 0.2, poke: 0.45, shoot: 0.48, air: 0.85, level: 0.32, react: 0.135, reach: 1, dive: 5.6, glove: 0.75 },
  { name: 'Ironwood', note: 'Bends for nobody', pace: 1.08, think: 0.2, err: 0.55, nick: 0.2, smart: true, press: 0.85, slide: 0.26, poke: 0.65, shoot: 0.46, air: 0.95, level: 0.72, react: 0.075, reach: 1.16, dive: 7.2, glove: 1.1 },
];
export const MATES = { ...LEVELS[1], name: 'mates', pace: 1, err: 1, nick: 0.24, sure: 0.35, smart: true, slide: 0.12, shoot: 0.52, air: 0.8, press: 0.75, react: 0.13 };

export class Brain {
  constructor(match, team, level) { this.m = match; this.team = team; this.L = typeof level === 'object' ? level : LEVELS[level]; this.us = match.side[team]; this.them = match.side[1 - team]; this.rt = 0; this.call = false; for (const p of this.us) { p.pace = p.keeper ? 0.95 : this.L.pace; p.err = this.L.err; p.nick = this.L.nick; p.sure = this.L.sure ?? this.L.err; p.smart = !!this.L.smart; p.mind = { wait2: this.L.think * 1.3, think: match.r() * 0.3, spot: null, st: 0, dirx: p.dir, dirz: 0, wait: 0, commit: 0 }; } }
  update(dt) {
    const m = this.m; this.rt -= dt; if (this.rt <= 0) { this.rt = 0.1; this.assign(); }
    if (m.state === 'goal' || m.state === 'over') return; for (const p of this.us) { const M = p.mind; M.think -= dt; M.st -= dt; M.wait -= dt; M.commit -= dt; p.lookAt = null; if (p.away) continue; if (p.keeper) { this.keeper(p, dt); continue; } if (p.human) { if (p.auto) this.receive(p, dt); continue; } p.burst = false; p.ready = 0; p.face = null; if (m.state === 'goal' || m.state === 'over' || m.state === 'idle') { continue; } if (!p.upright) continue; this.field(p, dt); }
  }
  /** Rank by how soon each can be at the ball. */
  assign() {
    const m = this.m, out = this.us.filter((p) => !p.keeper && !p.away && p.mode !== 'down'); for (const p of out) p.eta = m.meet(p); const ours = m.owner ? m.owner.team === this.team : m.held ? m.held.team === this.team : m.pass && m.pass.to ? m.pass.to.team === this.team : null; this.ours = ours;
    const rank = [...out].sort((a, b) => a.eta.t - (a === this.first ? 0.14 : 0) - (b.eta.t - (b === this.first ? 0.14 : 0))); this.first = ours && m.pass && m.pass.to && m.pass.to.team === this.team && !m.pass.to.keeper ? m.pass.to : ours && m.owner ? m.owner : rank[0]; this.others = rank.filter((p) => p !== this.first); const foe = Math.min(...this.them.filter((p) => !p.keeper && p.mode !== 'down' && !p.away).map((p) => m.meet(p).t), 9); this.lead = foe - (this.first?.eta?.t ?? 9);
  }
  go(p, x, z, o = {}) {
    edge(x, z, E); if (E.d < 0.4) { x += E.nx * (0.4 - E.d); z += E.nz * (0.4 - E.d); } const dx = x - p.x, dz = z - p.z, d = hyp(dx, dz), arrive = o.arrive ?? 0.8, mag = clamp(d / arrive) * (o.pace ?? 1); if (d < (o.dead ?? 0.12)) { p.wx = p.wz = 0; } else { p.wx = (dx / d) * mag; p.wz = (dz / d) * mag; }
    for (const q of this.us) { if (q === p || q.keeper || q.mode === 'down') continue; const ex = p.x - q.x, ez = p.z - q.z, r = hyp(ex, ez); if (r < 2 && r > 0.01) { const k = (2 - r) * 0.42; p.wx += (ex / r) * k; p.wz += (ez / r) * k; } } const w = hyp(p.wx, p.wz); if (w > 1) { p.wx /= w; p.wz /= w; }
    p.burst = !!o.burst && d > 1.6 && p.stamina > 0.12; if (o.face) p.face = o.face; return d;
  }
  field(p, dt) {
    const m = this.m, L = this.L; if (m.state === 'dead') { if (m.back && m.back.team === this.team && p === this.first) { const R = m.back; return void this.go(p, clamp(R.x, -FIELD.hx + 2, FIELD.hx - 2), clamp(R.z, -FIELD.hz + 2, FIELD.hz - 2), { burst: true }); } return this.ours ? this.support(p, dt) : this.shape(p, dt); }
    if (m.owner === p) return this.carrier(p, dt); if (m.held && m.held.team === this.team) return this.support(p, dt);
    if (this.first === p && (this.ours || !m.owner) && !m.held) return this.receive(p, dt); if (this.ours) return this.support(p, dt); if (m.gift && m.gift.team !== this.team) return this.shape(p, dt); if (this.first === p || (this.call && p === this.others[0])) return this.press(p, dt); return this.shape(p, dt);
  }

  // ------------------------------------------------------------ with the ball
  /** How good a shot from here is: the angle the goal fills, less whoever stands in it. */
  chance(p, x = p.x, z = p.z) { const gx = p.dir * FIELD.hx, dx = Math.abs(gx - x), a = Math.atan2(GOAL.hw - z, dx) + Math.atan2(GOAL.hw + z, dx); let b = 0; for (const o of this.them) { if (o.keeper || o.mode === 'down') continue; const t = ((o.x - x) * (gx - x) + (o.z - z) * -z) / ((gx - x) ** 2 + z * z || 1); if (t < 0.05 || t > 0.95) continue; const d = hyp(o.x - x - (gx - x) * t, o.z - z + z * t); b += 1 - smooth(0.25, 0.75, d); } return a - 0.2 * Math.min(2, b); }
  aimFor(p) { const k = this.m.keepers[1 - this.team], r = this.m.r, side = k && !k.away ? (k.z > p.z * 0.3 ? -1 : 1) : 1; return clamp(side * r.range(0.45, 1) * (r() < 0.86 ? 1 : -1), -1, 1); }
  carrier(p, dt) {
    const m = this.m, L = this.L, r = m.r, M = p.mind, gx = p.dir * FIELD.hx, D = hyp(gx - p.x, p.z); if (p.act) return; let near = 9, ahead = 9; for (const o of this.them) { if (o.mode === 'down' || o.keeper) continue; const dx = o.x - p.x, dz = o.z - p.z, d = hyp(dx, dz); near = Math.min(near, d); if (dx * p.dir > 0.1 && Math.abs(dz) < 1.6) ahead = Math.min(ahead, d); }
    if (p.charge) { if (p.charge.t >= M.hold || (near < 0.75 && p.charge.t > 0.22)) { const t = p.charge.t; p.charge.t = near < 0.75 && t < M.hold ? t : M.exact; m.release(p, M.aim); } p.wx = (gx - p.x) / D; p.wz = (M.aim * 1.5 - p.z) / D; return; }
    if (M.think <= 0) {
      M.think = L.think * r.range(0.7, 1.4); const c = this.chance(p), want = L.shoot + (D > 8.5 ? 0.04 : 0) - (near < 1 ? 0.08 : 0) - (p.busyT > 2.2 ? 0.12 : 0);
      if ((c > want || (D < 4.2 && c > 0.42)) && D < 12 && Math.sin(p.yaw) * p.dir > -0.55 && r() < 0.8) { const lv = r() < L.level; M.aim = this.aimFor(p); M.exact = lv ? GAUGE.mid : clamp(GAUGE.mid + r.range(-0.34, 0.2), 0.16, 0.8); M.hold = Math.min(M.exact, 0.4); m.charge(p, M.aim); return; }
      const best = this.bestPass(p), stay = clamp(near / 2.6) * 0.55 + clamp(ahead / 4) * 0.5 + (D < 7 ? 0.15 : 0) - clamp(M.commit < -2.6 ? 0.35 : 0); if (best && (best.v > stay + 0.22 || (near < 1.5 && best.v > stay * 0.62)) && r() < 0.9) { m.doPass(p, best.kind, best.q); M.commit = 0; return; }
    }
    // steer: try sixteen directions, keep the one with the most room towards goal
    let bx = p.dir, bz = 0, bs = -9; const tx = (gx * 0.94 - p.x) / D, tz = -p.z / D, sp = hyp(p.vx, p.vz); for (let k = 0; k < 16; k++) { const a = (k / 16) * TAU, ux = Math.cos(a), uz = Math.sin(a); let s = (ux * tx + uz * tz) * 0.85 + (ux * M.dirx + uz * M.dirz) * 0.34; const qx = p.x + ux * 1.9, qz = p.z + uz * 1.9; edge(qx, qz, E); if (E.d < 1.1) s -= (1.1 - E.d) * 1.1; for (const o of this.them) { if (o.mode === 'down') continue; const ox = o.x + o.vx * 0.22 - p.x, oz = o.z + o.vz * 0.22 - p.z, od = hyp(ox, oz); if (od > 4.4) continue; const t = clamp((ox * ux + oz * uz) / 1.9, 0, 1), d = hyp(ox - ux * 1.9 * t, oz - uz * 1.9 * t); s -= Math.exp(-((d / 0.95) ** 2)) * (o.keeper ? 0.7 : 1.5) * (1 - 0.45 * smooth(2, 4.4, od)); } if (s > bs) { bs = s; bx = ux; bz = uz; } }
    M.dirx = bx; M.dirz = bz; p.wx = bx; p.wz = bz; p.burst = p.stamina > 0.25 && ahead > 2.6 && bs > 0.7 && D > 3.6 && sp > 2.5; p.busyT = (p.busyT || 0) + dt;
  }
  bestPass(p) {
    const m = this.m; let best = null; for (const q of this.us) { if (q === p || q.mode === 'down' || q.away) continue; const d = hyp(q.x - p.x, q.z - p.z); if (d < 1.8) continue; let open = 9; for (const o of this.them) if (o.mode !== 'down' && !o.keeper) open = Math.min(open, hyp(o.x - q.x, o.z - q.z)); const prog = (q.x - p.x) * p.dir, lane = m.lane(p, q), c = q.keeper ? 0 : this.chance(q), base = clamp(open / 2.6) * 0.45 + clamp(prog / 9, -0.4, 0.65) * 0.9 + c * 0.55 - (q.keeper ? 0.55 : 0) - Math.max(0, d - 11) * 0.06;
      const T = [['pass', base + lane * 0.6 - 0.3]]; if (d > 4.2 && !q.keeper) T.push(['lob', base + 0.06 - (open < 1.1 ? 0.25 : 0) + (Math.abs(q.x - q.dir * FIELD.hx) < 7.5 ? 0.38 : 0)]); if (!q.keeper && prog > -1.5 && (q.dir * FIELD.hx - q.x) * q.dir > 4.2) { let room = 9; for (const o of this.them) if (o.mode !== 'down') room = Math.min(room, hyp(o.x - q.x - q.dir * 2.6, o.z - q.z)); T.push(['through', base + Math.min(lane, m.lane(p, { x: q.x + q.dir * 2.6, z: q.z, vx: q.vx, vz: q.vz })) * 0.7 - 0.62 + clamp(room / 3) * 0.36]); } for (const [kind, v] of T) if (!best || v > best.v) best = { q, kind, v }; } return best;
  }
  /** Run on to a loose ball or a pass; if it hangs in the air near goal, get ready to hit it. */
  receive(p, dt) {
    const m = this.m, L = this.L, M = p.mind, T = m.track, e = m.meet(p); p.lookAt = null; let x = e.x, z = e.z; const mine = m.pass && m.pass.to === p; if (mine && m.pass.T && m.pass.t < m.pass.T) { const i = clamp(Math.round((m.pass.T - m.pass.t) * 60) - 1, 0, 99); if (T.y[i] < 1.6) { x = T.x[i]; z = T.z[i]; } }
    const d = this.go(p, x, z, { arrive: 0.35, burst: this.lead < 0.5 || !mine, dead: 0.05 }); if (p.human) return; const D = Math.abs(p.dir * FIELD.hx - x);
    if (!p.arm && !p.charge && T.y[8] > 0.6 && !M.tried) { M.tried = true; const theirs = m.pass && m.pass.to && m.pass.to.team !== this.team; if (m.r() < L.air && D < 9.5 && (!theirs || this.lead > 0.2) && this.chance(p, x, z) > 0.34) m.fancy(p), p.arm = { t: 1.0, power: 1, aim: this.aimFor(p), level: m.r() < L.level * 0.7 ? 1 : 0.5 }; } if (T.y[2] < 0.4) M.tried = false; if (!p.arm && mine && D < 7 && T.y[4] < 0.4 && m.r() < 0.02 * L.air * 60 * dt && this.chance(p, x, z) > 0.62) p.arm = { t: 0.8, power: 0.9, aim: this.aimFor(p), level: m.r() < L.level * 0.5 ? 1 : 0.4 };
  }
  /** Off the ball: find a spot that is open, useful and not on top of anybody. */
  support(p, dt) {
    const m = this.m, M = p.mind, b = m.ball.pos, r = m.r; if (p.chase > 0) { p.chase -= dt; if (m.pass && m.pass.to === p) return this.receive(p, dt); }
    if (M.st <= 0 || !M.spot) { M.st = 0.32 + r() * 0.15; const deep = this.others.indexOf(p) === this.others.length - 1 && this.others.length > 1, from = m.held || m.owner, long = !!(from && from.keeper), C = []; for (const ax of long ? (deep ? [2, 3.4, 4.8] : [3.4, 5.4, 7.4, 9.4]) : deep ? [-4.4, -3, -1.8] : [-0.8, 1.4, 3.6, 5.8]) for (const z of [-1, -0.6, -0.21, 0.21, 0.6, 1]) C.push([b.x + p.dir * ax, z * (FIELD.hz - 2.2)]); if (M.spot) C.push(M.spot); let bs = -9, best = null;
      for (const [x0, z] of C) { const x = clamp(x0, -FIELD.hx + 1.4, FIELD.hx - 1.9); edge(x, z, E); if (E.d < 0.9) continue; let open = 9; for (const o of this.them) if (o.mode !== 'down') open = Math.min(open, hyp(o.x + o.vx * 0.2 - x, o.z + o.vz * 0.2 - z)); let s = clamp(open / 2.8) * 1.0 + m.lane(p, { x, z }) * 0.75; for (const q of this.us) if (q !== p && !q.keeper) { const qx = q.mind?.spot && q !== m.owner && !q.human ? q.mind.spot[0] : q.x, qz = q.mind?.spot && q !== m.owner && !q.human ? q.mind.spot[1] : q.z; s -= 0.9 * (1 - smooth(1.6, 4.2, hyp(qx - x, qz - z))); if (q !== m.owner) s -= (long ? 0.7 : 0.35) * (1 - smooth(0.3, 0.8, Math.abs(wrapPi(Math.atan2(qz - b.z, qx - b.x) - Math.atan2(z - b.z, x - b.x))))); } const bd = hyp(x - b.x, z - b.z); s -= Math.abs(bd - (long ? 6.8 : 5.6)) * 0.09 + Math.max(0, 3.4 - bd) * 0.45 + hyp(x - p.x, z - p.z) * 0.05; if (!deep) s += this.chance(p, x, z) * 0.5; if (M.spot && Math.abs(M.spot[0] - x) < 0.01) s += 0.12; if (s > bs) { bs = s; best = [x, z]; } } if (best) M.spot = best; M.open = bs; }
    if (!M.spot) return; const d = this.go(p, M.spot[0], M.spot[1], { arrive: 1.1, burst: hyp(M.spot[0] - p.x, M.spot[1] - p.z) > 3.4 && p.stamina > 0.4, pace: 0.92 }); if (d < 0.6) p.face = { x: b.x, z: b.z };
    if (M.open > 1.5 && d < 1.5 && M.wait <= 0 && !p.anim.playing && m.owner && m.owner.team === this.team && r() < 0.6 * dt) { M.wait = 4; p.anim.play('call'); m.emit('call', { p }); }
  }

  // ------------------------------------------------------------ without it
  press(p, dt) {
    const m = this.m, L = this.L, M = p.mind, r = m.r, o = m.owner || m.held, b = m.ball.pos; if (!o) return this.receive(p, dt); if (m.held) return this.shape(p, dt); const gx = -p.dir * FIELD.hx, gl = hyp(gx - b.x, b.z) || 1, ux = (gx - b.x) / gl, uz = -b.z / gl, d = hyp(b.x - p.x, b.z - p.z), goalSide = (b.x - p.x) * p.dir > -0.2, lunge = d < 1.7 && M.commit > 0; if (M.commit < -0.5 && d < 2.2 && r() < L.press * 1.15 * dt) M.commit = 0.6;
    const off = lunge ? -0.05 : d > 3 ? 0.9 : lerp(1.15, 0.45, L.press), lead = clamp(d / 7, 0, 0.45), x = b.x + o.vx * lead + ux * off, z = b.z + o.vz * lead + uz * off; this.go(p, x, z, { arrive: 0.4, burst: (d > 2.8 || !goalSide) && !lunge, pace: d < 1.5 && !lunge ? 0.8 : 1, face: d < 2.4 ? { x: b.x, z: b.z } : null }); p.ready = d < 2.6 ? 0.55 : 0;
    if (!p.free || M.think > 0 || (m.gift && m.gift.team !== this.team)) return; M.think = L.think * r.range(0.8, 1.5); if (d < 1.0 && !(m.owner && m.shielded(p, m.owner)) && r() < L.poke * 0.32) { m.poke(p); return; } if (d > 0.9 && d < 2.1 && p.speed > 3 && r() < L.slide * (goalSide ? 0.55 : 1.2)) { const t = d / 8; m.slide(p, b.x + o.vx * t - p.x, b.z + o.vz * t - p.z); }
  }
  /** Mark the most dangerous runner, or fill the space in front of goal. */
  shape(p, dt) {
    const m = this.m, b = m.ball.pos, gx = -p.dir * FIELD.hx, i = this.others.indexOf(p); const foes = this.them.filter((o) => !o.keeper && o !== m.owner && o.mode !== 'down').sort((a, c) => (a.x * p.dir - Math.abs(a.z) * -0.1) - (c.x * p.dir - Math.abs(c.z) * -0.1)); let x, z;
    if (i === 0 || !foes.length) { const k = 0.42; x = lerp(b.x, gx, k); z = lerp(b.z, 0, k * 1.15); if (foes[0]) { x = lerp(x, foes[0].x - p.dir * 1.0, 0.45); z = lerp(z, foes[0].z * 0.86, 0.45); } } else { const f = foes[Math.min(i - 1, foes.length - 1)] || foes[0]; x = f.x + (gx - f.x) * 0.16; z = f.z * 0.88 + (b.z - f.z) * 0.12; } { const ex = x - b.x, ez = z - b.z, r0 = hyp(ex, ez), off = m.held ? 6.2 : 2.6; if (r0 < off) { x = b.x + (r0 > 0.2 ? ex / r0 : -p.dir) * off; z = b.z + (r0 > 0.2 ? ez / r0 : 0) * off; } } x = p.dir > 0 ? Math.max(x, gx + 1.7) : Math.min(x, gx - 1.7); this.go(p, x, z, { arrive: 1.0, burst: hyp(x - p.x, z - p.z) > 3, face: hyp(x - p.x, z - p.z) < 1.4 ? { x: b.x, z: b.z } : null }); p.ready = hyp(b.x - p.x, b.z - p.z) < 5 ? 0.35 : 0;
  }

  // ------------------------------------------------------------ in goal
  keeper(k, dt) {
    const m = this.m, L = this.L, b = m.ball, B = b.pos, gx = -k.dir * FIELD.hx, M = k.mind; if (k.human && m.owner === k && (k.steer || k.charge || m.time - (k.since ?? 0) < 4)) return; k.burst = false; k.face = { x: B.x, z: B.z }; if (m.state === 'goal' || m.state === 'over' || m.state === 'idle') { k.wx = k.wz = 0; return; }
    if (m.held === k) { k.wx = k.wz = 0; k.ready = 0; k.face = { x: 0, z: 0 }; k.mood = 'proud'; if (k.human && k.holdT < 6) { const q = k.steer && m.mate(k, k.steer.x, k.steer.z, 'pass'); if (q) k.face = { x: q.x, z: q.z }; return; } if (k.holdT > 0.75 && k.mode === 'run' && !k.throwing) { let q = null, bs = -9; for (const p of this.us) { if (p === k || p.mode === 'down') continue; let open = 9; for (const o of this.them) open = Math.min(open, hyp(o.x - p.x, o.z - p.z)); const s = clamp(open / 3) + m.lane(k, p) * 0.6 - hyp(p.x - k.x, p.z - k.z) * 0.02; if (s > bs) { bs = s; q = p; } } if (q) m.throwOut(k, m.lane(k, q) > 0.55 && hyp(q.x - k.x, q.z - k.z) < 9 ? 'pass' : 'lob', q); } return; }
    if (k.mode === 'air' || k.act) { if (k.mode === 'air') return; } if (!k.upright) return;
    if (m.owner === k) { const c = this.bestPass(k); if (c && M.think <= 0) m.doPass(k, c.kind === 'through' ? 'pass' : c.kind, c.q); k.wx = k.wz = 0; return; }
    const D = hyp(B.x - gx, B.z), s = b.speed; k.ready = 1 - smooth(5, 12, D) * 0.7;
    // a ball on its way into the goal: read it, after the time an eye needs
    const T = m.track, plane = k.x + k.dir * 0.12, seen = m.shot ? m.shot.t : 9; if (!m.owner && !m.held && s > 4 && (B.x - plane) * k.dir > 0 && b.vel.x * k.dir < -2) {
      let i = 0; while (i < 99 && (T.x[i] - plane) * k.dir > 0) i++; if (i < 99) { const t = (i + 1) / 60, y = T.y[i], z = T.z[i]; let j = i; while (j < 99 && (T.x[j] - gx) * k.dir > 0) j++; const gy = T.y[j], gz = T.z[j]; const threat = Math.abs(gz) < GOAL.hw + 0.35 && gy < GOAL.h + 0.3;
        if (threat && t < 0.75) { if (seen < L.react * (m.shot && m.shot.perfect ? 1.15 : 1)) { k.wx = 0; k.wz = 0; return; } if (m.glove(k, dt, L.glove)) return; if (!M.read || M.shot !== m.shot) { M.shot = m.shot; M.read = true; M.ez = m.r.gauss() * 0.16 * L.err; M.ey = m.r.gauss() * 0.1 * L.err; } this.save(k, t, y + M.ey, z + M.ez); return; } } }
    M.read = false; if (k.saved) return;
    // loose ball close by: come and get it, or go down at the striker's feet
    const e = m.meet(k, 4.6, 0.3), box = hyp(e.x - gx, e.z) < FIELD.boxD - 0.1, foe = Math.min(9, ...this.them.filter((p) => p.mode !== 'down' && !p.away).map((p) => m.meet(p).t)); const mates = m.owner && m.owner.team === this.team; if (!m.owner && !m.held && box && e.t < foe - 0.02 && !(m.pass && m.pass.to && m.pass.to.team === this.team && m.pass.from)) { this.go(k, e.x, e.z, { arrive: 0.3, dead: 0.04 }); return; }
    if (m.owner && !mates && D < 3.4 && hyp(B.x - k.x, B.z - k.z) < 1.35 && M.think <= 0 && k.cool <= 0) { M.think = 0.5; if (m.r() < 0.35 + L.press * 0.45) { const t = 0.2, x = B.x + m.owner.vx * t, z = B.z + m.owner.vz * t; this.save(k, t + 0.02, 0.2, z, x); return; } }
    // otherwise stand on the line between ball and goal, further out the nearer the danger
    const alone = m.owner && !mates && D < 7.5 && !this.us.some((p) => !p.keeper && p.mode !== 'down' && hyp(p.x - gx, p.z) < D - 0.4), danger = m.owner && !mates && D < 9, out = alone ? clamp(D * 0.42, 0.7, 2.7) : danger ? clamp(D * 0.3, 0.6, 1.9) : lerp(0.55, 1.35, smooth(3, 12, D)), ux = (B.x - gx) / (D || 1), uz = B.z / (D || 1); const tx = gx + (k.dir * Math.max(0.5, Math.abs(ux) * out)), tz = clamp(uz * out * 1.15 + B.z * 0.06, -GOAL.hw + 0.35, GOAL.hw - 0.35), dx = tx - k.x, dz = tz - k.z, d = hyp(dx, dz), v = clamp(d * 3.2, 0, 0.62 + 0.25 * L.reach); k.wx = d > 0.05 ? (dx / d) * v : 0; k.wz = d > 0.05 ? (dz / d) * v : 0;
  }
  /** Catch it standing, jump for it, or dive: the body is thrown so that the gloves arrive with the ball. */
  save(k, t, y, z, x = k.x + k.dir * 0.12) {
    const m = this.m, L = this.L; if (!k.free && k.mode !== 'run') return; const b = m.ball, dz = z - k.z, yaw = yawOf(k.dir, 0), left = -Math.sin(yaw) * dz > 0, rise = (h) => Math.sqrt((2 * h) / PHY.g), track = (p, dt) => { if (m.glove(p, dt, L.glove)) p.anim.hands = m.held === p ? p.anim.hands : null; }; if (t < 0.045) return;
    if (Math.abs(dz) < 0.46) { const h = clamp(Math.min(y - 1.2, (PHY.g * t * t) / 2), 0, 0.55); k.leap({ T: t, h: Math.max(0.005, h), clip: 'catch', hit: 0.1, yaw, x: k.x + (x - k.x) * 0.5, z, vmax: L.dive, snap: 30, track, rest: 0.12, after: (p) => { if (m.held !== p) p.anim.hands = null; } }); return; }
    const low = y < 0.5, off = low ? 0.64 : 0.72, need = Math.max(0, Math.abs(dz) - off - 0.12), h = clamp(Math.min(y - (low ? 0.23 : 0.54), (PHY.g * t * t) / 2), 0.02, low ? 0.35 : 0.82 * L.reach), go = Math.min(need, L.dive * t); m.emit('dive', { p: k }); const sg = Math.sign(dz);
    k.leap({ T: t, h, clip: low ? 'diveLow' : 'diveHigh', hit: low ? 0.2 : 0.24, mirror: !left, yaw, x: k.x + (x - k.x) * 0.6, z: k.z + sg * go, vmax: L.dive, snap: 40, track, fall: 0.07, toss: [0, 0, sg * 0.8], after: (p) => { if (m.held !== p) p.anim.hands = null; } });
  }
}
