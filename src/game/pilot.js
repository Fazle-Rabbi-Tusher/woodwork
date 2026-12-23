// A person at the controls: turns buttons into moves for whichever team-mate is being steered, and picks who that is.
import { FIELD, GOAL } from '../config.js';
import { GAUGE, Match } from './match.js';
import { clamp, hyp, smooth } from '../core/math.js';

export class Pilot {
  constructor(match, team, index, read) { this.m = match; this.team = team; this.i = index; this.read = read; this.in = {}; this.cur = null; this.pop = 0; this.idle = 0; this.used = {}; this.off = match.on((t, d) => this.hear(t, d)); this.pick(match.side[team].find((p) => !p.keeper)); }
  get us() { return this.m.side[this.team]; }
  /** `stay` ties the controls to one doll: in lessons and trick shots the others look after themselves. */
  pick(p) { if (!p || p === this.cur || (this.stay && p !== this.stay)) return; if (this.cur) { this.cur.human = null; this.cur.auto = false; this.cur.wish = null; if (this.cur.charge && this.m.owner !== this.cur) this.cur.charge = null; } this.cur = p; p.human = this; p.auto = false; p.face = null; p.ready = 0; this.pop = 1; this.m.emit('switch', { p, pilot: this }); }
  hear(t, d) {
    if (t === 'kickoff') { const f = this.us.filter((p) => !p.keeper).sort((a, b) => Math.abs(a.x) - Math.abs(b.x))[0]; this.cur && (this.cur.human = null); this.cur = null; this.pick(d.team === this.team ? d.p : f); }
    if (t === 'pass' && d.p && d.p.team === this.team && d.q && !d.q.keeper && (d.p === this.cur || d.p.keeper)) { this.pick(d.q); this.recv = 1.2; } if (t === 'throwin' && d.team === this.team && !d.q.keeper) { this.pick(d.q); this.recv = 1.4; }
    if (t === 'take' && d.p.team === this.team && d.p !== this.cur && !d.p.keeper) this.pick(d.p); if (t === 'grab' && d.p.team === this.team) this.pick(d.p); if (t === 'fall' && d.p === this.cur) this.fallen = 0.35;
  }
  /** Best man to take over: soonest at the ball, better if he stands on the goal side of it. */
  next(skip = this.cur) { const m = this.m, b = m.ball.pos; let best = null, bs = 1e9; for (const p of this.us) { if (p === skip || p.keeper || p.mode === 'down' || p.away) continue; const t = m.meet(p).t + ((p.x - b.x) * p.dir > 0.4 ? 0.35 : 0); if (t < bs) { bs = t; best = p; } } return best; }
  update(dt) {
    const m = this.m, I = this.read(this.in); this.pop = Math.max(0, this.pop - dt * 4); this.recv = Math.max(0, (this.recv || 0) - dt); let p = this.cur; if (!p) return; if (m.state === 'goal' || m.state === 'over' || m.state === 'idle') { p.wx = p.wz = 0; return; } const b = m.ball, ours = m.owner ? m.owner.team === this.team : m.held ? m.held.team === this.team : false, mine = m.owner === p || m.held === p;
    if (p.keeper && m.held !== p && m.owner !== p) { this.pick(this.next(p)); p = this.cur; } if (this.fallen !== undefined && (this.fallen -= dt) < 0) { this.fallen = undefined; if (p.mode === 'down' && !ours) { this.pick(this.next()); p = this.cur; } }
    const go = hyp(I.x, I.z); p.wx = I.x; p.wz = I.z; p.burst = I.burst.held; p.face = null; p.ready = 0; for (const a of ['pass', 'shoot', 'through', 'lob', 'burst']) if (I[a].pressed) this.used[a] = true;
    const air = !m.owner && !m.held && (m.track.y[6] > 0.55 || b.pos.y > 0.7), coming = !ours && !m.owner && !m.held && m.pass && m.pass.to && m.pass.to.team === this.team; p.auto = false; if (!mine && p.free && ((coming && m.pass.to === p && go < 0.2) || (p.charge && air))) this.meet(p, p.charge ? 1 : 0.9); const brain = m.brains[this.team];
    const aim = Math.abs(I.z) > 0.25 ? clamp(I.z * 1.35, -1, 1) : this.easyAim(p); if (p.charge) p.charge.aim = aim; p.wish = go > 0.4 && I.x * p.dir < -0.55 ? 'overhead' : null;
    if (mine || coming || air) {
      if (brain) brain.call = false; if (I.shoot.pressed && m.held !== p) m.charge(p, aim); if (I.shoot.released && p.charge) m.release(p, aim);
      if (mine) { if (I.pass.pressed) m.doPass(p, 'pass', null, I.x, I.z); else if (I.through.pressed) m.doPass(p, m.held === p ? 'pass' : 'through', null, I.x, I.z); else if (I.lob.pressed) m.doPass(p, 'lob', null, I.x, I.z); this.q = null; }
      else { if (I.pass.pressed) this.q = ['pass', 0.45]; if (I.through.pressed && coming) this.q = ['through', 0.45]; if (I.lob.pressed && coming) this.q = ['lob', 0.45]; if (this.q && (this.q[1] -= dt) < 0) this.q = null; if (!coming && I.lob.pressed) this.pick(this.next()); if (!coming && I.through.pressed && b.pos.y < 0.8) m.slide(p, I.x, I.z); }
    } else {
      if (p.charge && !p.charge.air) p.charge = null; if (p.charge && I.shoot.released) m.release(p, aim); this.q = null; if (ours) { if (brain) brain.call = false; if (I.pass.pressed || I.lob.pressed) this.pick(m.owner && !m.owner.keeper ? m.owner : this.next()); return; }
      if (I.shoot.pressed) m.poke(p, I.x, I.z); if (I.through.pressed) m.slide(p, I.x, I.z); if (I.lob.pressed) this.pick(this.next()); if (brain) brain.call = I.pass.held; if (I.pass.held && p.free) this.press(p, go);
      const d = hyp(b.pos.x - p.x, b.pos.z - p.z); if (d < 2.4 && !I.burst.held) { p.ready = 0.5; if (go > 0.2) p.face = { x: b.pos.x, z: b.pos.z }; } if (!m.owner && !m.held && go < 0.2 && d < 5 && this.next(null) === p) this.meet(p, 0.9);
    }
    // a pass asked for before the ball arrived is played first time
    if (this.q && m.owner === p) { const k = this.q[0]; this.q = null; m.doPass(p, k, null, I.x, I.z); }
  }
  /** With shoot held under a high ball, or a pass on its way and no stick input, the doll finds the spot himself. */
  meet(p, k) { const e = this.m.meet(p), T = this.m.track; let x = e.x, z = e.z; if (p.charge) for (let i = 8; i < 99; i += 2) if (T.vy[i] < 0 && T.y[i] < 1.5) { x = T.x[i]; z = T.z[i]; break; } const dx = x - p.x, dz = z - p.z, d = hyp(dx, dz), s = d > 0.06 ? Math.min(1, d / 0.45) * k : 0; p.wx = d > 0.06 ? (dx / d) * s : 0; p.wz = d > 0.06 ? (dz / d) * s : 0; p.burst = d > 2; }
  /** Holding "press" steers for you: at the ball, from the goal side. */
  press(p, go) { const b = this.m.ball.pos, o = this.m.owner, gx = -p.dir * FIELD.hx, l = hyp(gx - b.x, b.z) || 1, d = hyp(b.x - p.x, b.z - p.z), k = d > 1.8 ? 0.7 : 0.05, x = b.x + ((gx - b.x) / l) * k + (o ? o.vx * 0.2 : 0) - p.x, z = b.z - (b.z / l) * k + (o ? o.vz * 0.2 : 0) - p.z, q = hyp(x, z) || 1; const w = go > 0.2 ? 0.55 : 1; p.wx = p.wx * (1 - w) + (x / q) * w; p.wz = p.wz * (1 - w) + (z / q) * w; }
  easyAim(p) { const k = this.m.keepers[1 - this.team]; if (!k || k.away) return 0; const s = k.z > p.z * 0.25 ? -1 : 1; this.side = this.side && Math.abs(k.z - p.z * 0.25) < 0.25 ? this.side : s; return this.side * 0.72; }
  /** What the gauge and the chalk mark in the goal should show. */
  gauge() { const p = this.cur, c = p && p.charge; if (!c) return null; const t = c.t, level = Match.level(t), over = clamp((t - GAUGE.mid - GAUGE.win) / 0.4), pw = clamp(t / GAUGE.mid), y = level > 0.98 ? 1.55 : 0.22 + 1.13 * pw * pw + over * 1.7; return { p, t, x: (t - GAUGE.mid) / 0.5, level: level > 0.98 && !c.air, air: c.air, z: c.aim * (GOAL.hw - 0.42), y }; }
  /** The team-mate a pass would go to right now. */
  target() { const m = this.m, p = this.cur; if (!p || (m.owner !== p && m.held !== p)) return null; return m.mate(p, this.in.x || 0, this.in.z || 0, 'pass'); }
  drop() { this.off(); if (this.cur) { this.cur.human = null; this.cur.auto = false; } }
}
void smooth;
