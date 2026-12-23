// Puts a match on screen: dolls, ball, light on the scoreboard train, camera cuts, slow motion, celebrations and replays.
import * as THREE from 'three';
import { BALLS, FIELD, GOAL, PHY, SURFACES } from '../config.js';
import { World } from '../physics/world.js';
import { Body, box } from '../physics/rigid.js';
import { Arena } from '../render/arena.js';
import { BallMesh } from '../render/ballmesh.js';
import { Fx } from '../render/fx.js';
import { letterBlock } from '../render/blocks.js';
import { G } from '../render/materials.js';
import { DollMesh } from '../doll/model.js';
import { PROPS } from '../render/props.js';
import { Rig, P } from '../doll/skeleton.js';
import { TEAMS } from '../doll/cast.js';
import { Cam, VIEWS } from './camera.js';
import { Recorder } from './replay.js';
import { TAU, clamp, damp, hyp, lerp, rng, smooth } from '../core/math.js';

let R = rng(4242); const teamOf = (id) => (TEAMS.spruce.cast.includes(id) ? 'spruce' : 'cherry');
export class Show {
  constructor(app) {
    this.app = app; this.st = app.stage; this.scene = this.st.scene; this.cache = {}; this.fx = new Fx(this.scene); this.cam = new Cam(this.st); this.ball = new BallMesh('leather'); this.scene.add(this.ball.mesh); this.m = null; this.blocks = []; this.time = 0; this.freeze = 0; this.slow = 1; this.slowT = 0; this.scale = 1; this.phase = 'idle'; this.pt = 0; this.pilots = []; this.v = new THREE.Vector3(); this.ghost = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, q: { x: 0, y: 0, z: 0, w: 1 }, squash: 0, squashDir: { x: 0, y: 1, z: 0 } };
  }
  doll(id, look = teamOf(id)) { const k = id + look; if (!this.cache[k]) { this.cache[k] = new DollMesh(id, look); this.scene.add(this.cache[k].mesh); this.cache[k].mesh.visible = false; } return this.cache[k]; }
  arena(id) { if (this.ar && this.ar.id === id) return this.ar; this.st.keep(); this.st.fresh = true; if (this.ar) this.ar.dispose(); this.world = new World(); this.ar = new Arena(id, this.st, this.world); this.fx.surface(this.ar.def.surface); PHY.surf = SURFACES[this.ar.def.surface]; this.cam.cut = true; return this.ar; }
  /** o: {pilots, brains, intro, free, onOver} */
  start(match, o = {}) {
    this.stop(); this.world.rigid.clear(); for (const n of this.world.nets) n.reset(); R = rng(4242); this.m = match; this.o = o; this.kits = o.kits || ['spruce', 'cherry']; this.dolls = match.players.map((p) => { const d = this.doll(p.id, this.kits[p.team]); d.mesh.visible = true; d._seen = false; return d; }); this.rigs = match.players.map(() => new Rig()); this.rec = new Recorder(match.players.length); this.off = match.on((t, d) => this.hear(t, d)); this.phase = 'live'; this.pt = 0; this.pilots = o.pilots || []; this.freeze = 0; this.slow = 1; this.slowT = 0; this.introT = o.intro || 0; this.spot = null; this.cam.toward = o.toward; this.fx.clear(); this.ball.kind(this.app.ballKind || 'leather'); this.cam.cut = true; this.ar.score(match.score[0], match.score[1]); this.ball.mesh.visible = true;
  }
  stop() { if (this.off) this.off(); this.off = null; this.clearBlocks(); for (const p of this.pilots) p.drop(); this.pilots = []; for (const k in this.cache) this.cache[k].mesh.visible = false; this.m = null; this.phase = 'idle'; for (const i of [0, 1]) { this.fx.mark(i, null, 0); this.fx.aim(i, null); } this.fx.landing(false); this.ball.mesh.visible = false; }
  clearBlocks() { for (const b of this.blocks) { this.scene.remove(b.mesh); } if (this.world && this.blocks.length) this.world.rigid.remove(new Set(this.blocks.map((b) => b.body))); this.blocks = []; }
  block(ch, x, y, z, s, ink, o = {}) { const mesh = letterBlock(ch, s, ink); this.scene.add(mesh); const a = (o.yaw || 0) / 2, body = this.world.rigid.add(new Body({ shape: box(s, s, s), m: o.m ?? 9 * (s / 0.4) ** 3, x, y, z, q: [0, Math.sin(a), 0, Math.cos(a)], e: 0.32, mu: 0.5, kind: 'block' })); if (o.upright) { body.upright = o.upright; body.yaw = o.yaw || 0; } const b = { mesh, body, s }; this.blocks.push(b); return b; }

  /** A skittle, a can or a plank from the props drawer. */
  prop(kind, x, y, z, o = {}) { const K = PROPS[kind](o.color), mesh = K.mesh(); this.scene.add(mesh); const a = (o.yaw || 0) / 2, body = this.world.rigid.add(new Body({ shape: K.shape, m: o.m ?? K.m, x, y, z, q: [0, Math.sin(a), 0, Math.cos(a)], e: K.e, mu: K.mu, kind: K.kind })), b = { mesh, body, s: K.s, x0: x, y0: y, z0: z, kind }; this.blocks.push(b); return b; }
  setBall(kind) { this.app.ballKind = kind; PHY.ball = BALLS[kind]; if (this.m) this.m.ball.setSpec(PHY.ball); this.ball.kind(kind); }

  // ---------------------------------------------------------------- what happens, seen and felt
  hear(t, d) {
    const f = this.fx, A = this.app.audio, H = this.app.hud, m = this.m, b = m.ball.pos, live = this.phase === 'live'; if (A) A.hear(t, d, m, this); if (H && H.hear) H.hear(t, d, m, this);
    switch (t) {
      case 'step': if (d.v > 6.2) f.puff(d.p.x - Math.sin(d.p.yaw) * 0.1, 0.05, d.p.z - Math.cos(d.p.yaw) * 0.1, 3, { v: 0.5, up: 0.5, size: 0.17, a: 0.42, life: 0.45, dx: -d.p.vx * 0.12, dz: -d.p.vz * 0.12 }); break;
      case 'kick': { const s = d.v, hard = d.kind === 'true' || s > 20; f.puff(b.x, 0.05, b.z, hard ? 12 : 4, { v: hard ? 1.6 : 0.8, up: 0.8, size: 0.2, a: 0.5 }); if (s > 14) f.yarn(clamp((s - 9) / 13, 0.35, 1) * (d.kind === 'true' ? 1.25 : 1), d.kind === 'true' ? '#ffc43d' : '#fff3d8'); if (d.kind === 'true') { this.freeze = 0.07; this.cam.shake(0.45); this.cam.punch = 1; f.shave(b.x, b.y, b.z, 16, { v: 3.4, up: 2.4, life: 1.1, cols: ['#ffd35a', '#f7e2ba', '#e6bd84'] }); } else if (hard) { this.freeze = 0.045; this.cam.shake(0.28); this.cam.punch = 0.6; } if (this.rec) this.rec.mark(d.kind, b.x, b.y, b.z); this.strikeT = 0; break; }
      case 'leap': if (d.clip === 'overhead' && live) this.slowmo(0.42, 0.42); break;
      case 'woodwork': this.cam.shake(clamp(d.v / 30, 0.15, 0.6)); f.shave(b.x, b.y, b.z, 9, { v: 2, up: 1.2, life: 1.2 }); f.puff(b.x, b.y, b.z, 8, { cols: ['#fbf3df'], v: 1.2, size: 0.14 }); if (live) this.freeze = 0.05; break;
      case 'hit': if (d.kind === 'ground' && d.v > 3) f.puff(d.x, 0.04, d.z, 3 + d.v * 0.5, { v: 0.5 + d.v * 0.06, up: 0.5, size: 0.16, a: 0.4 }); else if (d.kind === 'board' && d.v > 5) f.shave(d.x, d.y, d.z, Math.min(7, d.v * 0.4) | 0, { v: 1.4, up: 1, life: 1 }); break;
      case 'slide': f.puff(d.p.x, 0.05, d.p.z, 10, { v: 1.4, up: 0.9, size: 0.24, a: 0.5 }); break;
      case 'tackle': f.puff(b.x, 0.06, b.z, 8, { v: 1.3, size: 0.2 }); if (d.kind === 'slide') { this.freeze = 0.035; this.cam.shake(0.18); } break;
      case 'trip': this.freeze = 0.045; this.cam.shake(0.3); f.shave(d.o.x, 0.15, d.o.z, 9, { v: 2, up: 2, life: 1.4 }); break;
      case 'fall': f.puff(d.p.x, 0.1, d.p.z, 8, { v: 1.1, size: 0.24 }); break; case 'land': f.puff(d.p.x, 0.04, d.p.z, 5, { v: 0.9, size: 0.18 }); break;
      case 'shoulder': if (d.v > 4) f.puff(d.x, 0.7, d.z, 4, { v: 0.8, size: 0.13, cols: ['#f3e2c0'] }); break;
      case 'save': this.cam.shake(0.25); if (live && d.how !== 'body') { this.freeze = 0.05; } f.puff(b.x, b.y, b.z, 9, { cols: ['#fff8e6'], v: 1.4, up: 0.6, size: 0.15 }); this.ar.excite(0.6, 0); break;
      case 'steal': f.puff(b.x, 0.06, b.z, 5, { v: 0.9 }); break; case 'shot': this.ar.excite(0.4, 0); break; case 'hop': f.puff(b.x, b.y, b.z, 5, { v: 0.8 }); this.ar.excite(0.5, 0); break;
      case 'net': this.ar.excite(0.6, 0); break; case 'goal': this.goal(d); break;
      case 'kickoff': this.clearBlocks(); this.cam.cut = true; this.rec.clear(); this.phase = 'live'; this.pt = 0; this.ar.score(m.score[0], m.score[1]); for (const p of m.players) p.feel('calm', 0); break;
      case 'over': this.phase = 'over'; this.pt = 0; this.finale(d.winner); break;
    }
  }
  slowmo(scale, t) { this.slow = scale; this.slowT = t; }

  // ---------------------------------------------------------------- goals
  goal(g) {
    if (g.free) { this.ar.excite(1, g.team ? 1 : -1); this.fx.shave(this.m.ball.pos.x, 1, this.m.ball.pos.z, 40, { v: 3, up: 4, sx: 0.5, sz: 1.5 }); if (this.o.onGoal) this.o.onGoal(g); return; }
    this.g = g; this.phase = 'net'; this.pt = 0; this.cam.cut = true; this.ar.score(this.m.score[0], this.m.score[1]); this.ar.excite(1.25, g.team ? 1 : -1); const s = g.team ? -1 : 1, z = this.m.ball.pos.z; this.gs = s; this.gz = z; this.gside = z > 0 ? -1 : 1; this.fx.shave(s * (FIELD.hx + 0.5), 1.2, z, 70, { v: 3.4, up: 4.6, sx: 0.5, sy: 0.8, sz: 1.8, life: 3.4, cols: [TEAMS[this.kits[g.team]].color, '#f3d6a2', '#f7e2ba', TEAMS[this.kits[g.team]].trim, '#e6bd84'] }); this.rec.mark('goal', this.m.ball.pos.x, this.m.ball.pos.y, z); this.goalAt = this.rec.now; const strike = [...this.rec.marks].reverse().find((k) => k.kind !== 'goal' && this.rec.now - k.t < 3.2); this.strikeAt = strike ? strike.t : this.rec.now - 0.6; this.strikePos = strike || { x: 0, y: 0.2, z: 0 };
    const star = g.p || this.m.side[g.team].find((p) => !p.keeper), cx = clamp(star.x, -FIELD.hx + 4, FIELD.hx - 4) * 0.82; this.star = star; this.stage3 = { x: cx, z: 1.9 }; for (const p of this.m.players) { p.wx = p.wz = 0; p.burst = false; p.face = null; p.party = null; p.lookAt = null; } this.happy = g.team; this.pals = 0;
  }
  /** Everybody plays their part: the scorer runs and shows off, friends pile in, the others would rather not watch. */
  party(dt) {
    const m = this.m, C = this.stage3, star = this.star; let i = 0; for (const p of m.players) {
      if (p.mode === 'down' || p.mode === 'air' || p.mode === 'slide') continue; if (p.act) p.act = null; if (p.mode === 'act') p.mode = 'run'; const J = p.party || (p.party = { t: 0, on: false, a: i * 1.9 + 0.6, k: R() }); J.t += dt; p.lookAt = null; p.burst = false; i++;
      if (p.team === this.happy && !p.keeper) {
        const me = p === star; if (!me && J.s === undefined) J.s = this.sideOf(p); const at = star.party?.on ? star : C, tx = me ? C.x : at.x + J.s * 1.2, tz = me ? C.z + 0.3 : (at === star ? star.z : C.z) - 0.2, dx = tx - p.x, dz = tz - p.z, d = hyp(dx, dz); p.feel(me ? 'proud' : 'happy', 0.5); const E = this.cam.pos; p.lookAt = me || (J.on && Math.sin(J.t * 1.7 + J.k * 6.3) > -0.35) ? { x: E.x, y: E.y, z: E.z } : { x: star.x, y: 1.25, z: star.z }; if (d > 0.45 && !J.on) { p.wx = dx / d; p.wz = dz / d; p.burst = me || d > 3; p.pace = 1; if (me && d < 2.3 && !J.sl && p.speed > 4) { J.sl = J.on = true; p.wx = p.wz = 0; p.anim.play(this.act = R.pick(['kneeslide', 'kneeslide', 'top', 'headlift', 'knock']), {}); J.v = p.speed; J.d = d; p.glide = 0; } }
        else { p.wx = p.wz = 0; if (J.sl) { const v = d > 0.04 ? J.v * Math.sqrt(clamp(d / J.d)) : 0; p.vx = (dx / (d || 1)) * v; p.vz = (dz / (d || 1)) * v; } if (!J.on) { J.on = true; p.anim.play(me ? R.pick(['top', 'knock', 'headlift', 'cheer']) : 'cheer', { loop: !me }); } else if (me && !p.anim.playing) p.anim.play('cheer', { loop: true }); p.face = { x: p.x * 0.9 + this.cam.pos.x * 0.1, z: this.cam.pos.z }; }
      } else if (p.team !== this.happy && !p.keeper) { const ex = p.x - C.x, r = Math.abs(ex), out = ex * p.dir < 0 || r > 5 ? -p.dir : -p.dir; p.feel('sad', 0.5); p.lookAt = { x: p.x + Math.sin(p.yaw) * 1.4, y: 0.1, z: p.z + Math.cos(p.yaw) * 1.4 }; if (this.phase === 'net' || J.t < 0.5 + J.k * 0.6) { p.wx = p.wz = 0; if (!J.on) { J.on = true; p.anim.play(J.k > 0.5 ? 'despair' : 'slump'); } } else { if (p.anim.playing && J.on !== 2) { J.on = 2; p.anim.stop(); } p.pace = 0.5; p.wx = out * 0.9; p.wz = clamp((p.z > -1 ? -1 : 0.2) * (r < 5 ? 0.7 : 0.1), -1, 1); } } else { p.wx = p.wz = 0; if (!J.on && J.t > 0.15 + J.k * 0.7) { J.on = true; if (p.team === this.happy) p.anim.play('cheer', { loop: true }); else { p.anim.play(J.k > 0.5 ? 'despair' : 'slump'); } p.feel(p.team === this.happy ? 'happy' : 'sad', 9); } }
    }
  }
  /** Friends take a side each and do not cross over. */
  sideOf(p) { const o = this.m.side[p.team].find((q) => q !== p && q !== this.star && !q.keeper); return o ? (p.x < o.x || (p.x === o.x && p.slot < o.slot) ? -1 : 1) : p.x < this.stage3.x ? -1 : 1; }
  /** While the picture cuts to the party: scorer and friends come running in from close by, everyone else gives them room. */
  places() {
    const m = this.m, C = this.stage3, go = (p, x, z, tx, tz, v) => { if (!p.upright) p.reset(x, z, 0); p.x = clamp(x, -FIELD.hx + 0.5, FIELD.hx - 0.5); p.z = clamp(z, -FIELD.hz + 0.6, FIELD.hz - 0.6); const l = hyp(tx - p.x, tz - p.z) || 1; p.vx = ((tx - p.x) / l) * v; p.vz = ((tz - p.z) / l) * v; if (v) p.yaw = Math.atan2(p.vx, p.vz); }; let k = 0;
    for (const p of m.players) {
      if (p.keeper || (p.team !== this.happy && !p.upright)) continue; const dx = p.x - C.x, dz = p.z - C.z, d = hyp(dx, dz) || 1; if (p === this.star) { if (Math.abs(dx) > 0.55 || Math.abs(dz - 0.3) > 0.7 || !p.upright) { const s = dx < 0 ? -1 : 1; go(p, C.x + s * 2.7, C.z - 1.3, C.x, C.z + 0.3, 5.6); p.party = null; } }
      else if (p.team === this.happy) { const s = this.sideOf(p), tx = C.x + s * 1.2; if (hyp(p.x - tx, dz + 0.2) > 0.75 || !p.upright) { go(p, C.x + s * 3.5, C.z - 1.5, tx, C.z - 0.2, 5); p.party = null; } }
      else { const j = k++; if (d < 3 || dz > -1.4) go(p, C.x + [-2.3, 2.7, 0.7][j % 3], C.z - 2.4 - j * 0.7, 0, 0, 0); }
    }
  }
  /** Four letter blocks drop out of the air at the scorer's feet, one after the other. */
  drop(word, x, z, ink) { const s = 0.29, n = word.length; [...word].forEach((ch, i) => { const b = this.block(ch, x + (i - (n - 1) / 2) * 0.74, 3.0 + i * 1.2, z, s, ink, { upright: 2.5, yaw: 0, m: 5 }); b.body.e = 0.12; b.body.vy = -4; b.body.wx = R.range(-4, 4); b.body.wz = R.range(-3, 3); }); }
  skip() { if (this.phase === 'net' || this.phase === 'party') { this.replay(); return true; } if (this.phase === 'replay') { this.resume(); return true; } if (this.introT > 0.4) { this.introT = 0.4; return true; } return false; }
  /** Where to film a strike out of the air from: low and beside the kicker, on a side where nobody blocks the view. */
  seat() {
    const n = this.m.players.indexOf(this.star), T = [-0.3, -0.1, 0.05, 0.25].map((o) => { this.rec.read(this.strikeAt + o, this.rigs, this.ghost); return this.rigs.map((r) => [r.p[0], r.p[2]]); }), D = 3.1; let best = null;
    for (const a of [0, -0.3, 0.3, -0.6, 0.6, -0.95, 0.95, -1.25, 1.25, Math.PI, Math.PI - 0.5, Math.PI + 0.5]) {
      const [kx, kz] = T[1][n], x = kx + Math.sin(a) * D, z = kz + Math.cos(a) * D; let bad = (Math.cos(a) < 0 ? 2.2 : Math.abs(a) * 0.3) + (Math.abs(x) > FIELD.hx + 0.3 || Math.abs(z) > FIELD.hz - 0.3 ? 9 : 0);
      for (const P of T) P.forEach(([px, pz], i) => { if (i === n) return; const [qx, qz] = P[n], u = ((px - x) * (qx - x) + (pz - z) * (qz - z)) / (hyp(qx - x, qz - z) ** 2 || 1), off = hyp(x + (qx - x) * u - px, z + (qz - z) * u - pz); if (u > 0 && u < 0.97 && off < 0.62) bad += 1.4 - off; if (hyp(px - x, pz - z) < 0.9) bad += 1; });
      if (!best || bad < best.bad) best = { bad, x, z, kx, kz };
    }
    return best;
  }
  replay() { if (this.app.set?.replays === false || this.rec.count < 30) return this.resume(); this.air = this.g && !this.g.own && ['overhead', 'volley', 'header'].includes(this.g.how) ? this.seat() : null; this.phase = 'replay'; this.pt = 0; this.angle = 0; this.cam.cut = true; this.rt = Math.max(this.rec.start, this.strikeAt - 0.95); this.freezeRec = true; this.rec.read(this.rt, this.rigs, this.ghost); this.clearBlocks(); for (const n of this.world.nets) n.reset(); this.app.hud?.replay?.(true); }
  resume() { this.app.hud?.replay?.(false); this.freezeRec = false; this.phase = 'live'; this.pt = 0; this.clearBlocks(); this.world.rigid.clear(); for (const p of this.m.players) { p.party = null; if (p.anim.rag) p.anim.rag = null; } for (const n of this.world.nets) n.reset(); this.fx.clear(); this.cam.cut = true; this.m.resume(); }
  finale(w) { this.happy = w; this.g = null; const S = w >= 0 ? this.m.side[w] : [], goals = this.m.goals.filter((g) => g.p && g.team === w).map((g) => g.p); this.star = goals.sort((a, b) => goals.filter((q) => q === b).length - goals.filter((q) => q === a).length)[0] || S.find((p) => !p.keeper) || this.m.players[1]; this.stage3 = { x: 0, z: 1.6 }; this.pals = 0; for (const p of this.m.players) { p.party = null; if (p.mode === 'run') p.anim.stop(); } this.ar.excite(1.4, w < 0 ? 0 : w ? 1 : -1); this.cam.cut = true; if (this.o.onOver) this.o.onOver(w); }

  // ---------------------------------------------------------------- every frame
  frame(real) {
    const dt = Math.min(real, 0.05); this.time += dt; G.uTime.value = this.time; const m = this.m; if (!this.ar) return; let k = 1; if (this.freeze > 0) { this.freeze -= dt; k = 0.04; } else if (this.slowT > 0) { this.slowT -= dt; k = this.slow; } if (this.phase === 'net') k = lerp(0.16, 0.42, smooth(0.35, 1.3, this.pt)); k *= this.gait ?? 1; if (this.app.paused) k = 0; this.scale = k; this.pt += this.app.paused ? 0 : dt;
    if (m && this.phase !== 'replay') { const g = dt * k; if (g > 0) { if (this.phase === 'live' && !this.o.still) for (const p of this.pilots) p.update(g); if (this.phase === 'net' || this.phase === 'party' || (this.phase === 'over' && this.happy >= 0)) this.party(g); const n = g > 1 / 45 ? 2 : 1; for (let i = 0; i < n; i++) { m.update(g / n); if (this.o.tick) this.o.tick(g / n); } for (const p of m.players) if (p.glide && p.party) { const s = p.speed, f = Math.max(0, s - p.glide * g) / (s || 1); p.vx *= f; p.vz *= f; } this.around(); this.thuds(); if (this.rec && !this.freezeRec) this.rec.push(g, m.players, m.ball); } }
    else if (m) this.playback(dt); else if (!this.app.paused && this.world.rigid.bodies.length) this.world.step(dt);
    if (m && this.phase === 'net' && this.pt > 1.25) { this.phase = 'party'; this.pt = 0; this.cam.cut = true; this.places(); this.drop(this.g.own ? 'OOPS' : 'GOAL', this.stage3.x + 0.12, this.stage3.z + 1.5, TEAMS[this.kits[this.g.team]].color); this.app.hud?.goal?.(this.g); } if (this.phase === 'party' && this.pt > 3.5) this.replay();
    this.draw(dt, k);
  }
  /** A dropped block tells when it lands. */
  thuds() { for (const b of this.blocks) { const q = b.body, v = q.vy; if (b.v < -3 && v > b.v + 2.5) { this.fx.puff(q.x, 0.06, q.z, 12, { v: 2.2, up: 0.7, size: 0.26, a: 0.55 }); this.cam.shake(Math.min(0.5, -b.v * 0.04)); this.app.audio?.thud?.(Math.min(1, -b.v / 9), q.x); } b.v = v; } }
  /** Blocks are solid for players too. */
  around() { for (const b of this.blocks) { const q = b.body; if (q.y > 1.5) continue; for (const p of this.m.players) { if (p.mode === 'down') continue; const dx = p.x - q.x, dz = p.z - q.z, d = hyp(dx, dz), r = b.s * 1.15 + p.r; if (d < r && d > 1e-3) { p.x += (dx / d) * (r - d); p.z += (dz / d) * (r - d); } } } }
  playback(dt) {
    if (this.app.paused) return; const A = this.angle, g = this.gs, near = Math.min(Math.abs(this.rt - this.strikeAt), Math.abs(this.rt - this.goalAt - 0.02)), k = lerp(0.24, 0.85, smooth(0.05, 0.4, near)); this.rt += dt * k; const o = this.ghost; this.rec.read(this.rt, this.rigs, o); const hold = this.rt; const n = Math.ceil(dt * k * 240), h = (dt * k) / Math.max(1, n); for (let i = 0; i < n; i++) for (const net of this.world.nets) { const q = { pos: { x: o.pos.x - o.vel.x * h * (n - 1 - i), y: o.pos.y - o.vel.y * h * (n - 1 - i), z: o.pos.z - o.vel.z * h * (n - 1 - i) }, vel: { ...o.vel }, r: this.m.ball.r, m: this.m.ball.m * 3, w: { x: 0, y: 0, z: 0 } }; net.step(h, q); }
    if (this.rt > this.goalAt + 0.55) { if (A === 0) { this.angle = 1; this.rt = Math.max(this.rec.start, this.strikeAt - 0.6); this.cam.cut = true; for (const net of this.world.nets) net.reset(); } else this.resume(); } void g; void hold;
  }
  draw(dt, k) {
    const m = this.m, f = this.fx, C = this.cam, cs = this.ar.contacts, rep = this.phase === 'replay', g = dt * k; cs.begin(); const b = m ? (rep ? this.ghost : m.ball) : null;
    if (m) {
      m.players.forEach((p, i) => { const d = this.dolls[i], rig = rep ? this.rigs[i] : p.anim.rig; d.mesh.visible = !p.away; if (p.away) return; d.update(rig, rep ? dt * 0.5 : Math.max(g, 1e-4)); const lk = b.pos, a = Math.atan2(lk.x - p.x, lk.z - p.z) - p.yaw; d.express(p.mood, dt, Math.sin(a), clamp((lk.y - 1.2) * 0.4, -1, 1)); const r = rig.p; cs.add(r[0], r[2], Math.max(0, r[1] - 0.62), 0.44, 0.38, 0.78); for (const q of [P.ftL, P.ftR]) cs.add(r[q * 3] + Math.sin(p.yaw) * 0.04, r[q * 3 + 2] + Math.cos(p.yaw) * 0.04, Math.max(0, r[q * 3 + 1] - 0.08), 0.13, 0.2, 0.75, p.yaw); });
      this.ball.set(b.pos.x, b.pos.y, b.pos.z, b.q, b.squash, b.squashDir.x, b.squashDir.y, b.squashDir.z, b.vel.x, b.vel.y, b.vel.z); cs.add(b.pos.x, b.pos.z, Math.max(0, b.pos.y - this.ball.r), this.ball.r * 1.25, this.ball.r * 1.25, 0.9);
      const live = this.phase === 'live' && m.state !== 'over'; [0, 1].forEach((i) => { const L = live ? this.pilots[i] : null; if (!L || !L.cur || L.cur.away) { f.mark(i, null, dt); f.aim(i, null); return; } f.mark(L.i, L.cur, dt, { pop: L.pop, mate: L.target() }); const ga = L.gauge(); f.aim(L.i, ga ? ga.p : null, ga?.z, ga?.y, ga?.level); this.app.hud?.gauge?.(L.i, ga); });
      const T = m.track, P0 = m.pass; let li = -1; if (live && !m.owner && !m.held && this.pilots.length) { for (let i = 4; i < 99; i++) if (T.y[i] < 0.9 && T.vy[i] < 0) { li = i; break; } } const high = li > 0 && Math.max(...T.y.subarray(0, li + 1)) > 1.3; if (this.spot) f.landing(true, ...this.spot); else f.landing(high, high ? T.x[li] : 0, high ? T.z[li] : 0, li / 60); void P0;
    }
    for (const q of this.blocks) { q.mesh.position.set(q.body.x, q.body.y, q.body.z); q.mesh.quaternion.set(q.body.qx, q.body.qy, q.body.qz, q.body.qw); cs.add(q.body.x, q.body.z, Math.max(0, q.body.y - q.s), q.s * 1.5, q.s * 1.5, 0.85, 0); }
    if (this.extra) this.extra(cs, dt, g); cs.end(); this.camera(dt, b); f.update(rep ? dt * 0.4 : g, b ? b.pos : this.ghost.pos, this.st.camera, this.st.H); this.ar.update(dt * (this.app.paused ? 0.15 : 1)); C.apply(dt);
  }
  camera(dt, b) {
    const C = this.cam, m = this.m, t = this.pt; if (this.direct) return this.direct(dt, C, this); if (!m) return;
    if (this.phase === 'live') { if (this.introT > 0) { this.introT -= this.app.paused ? 0 : dt; const u = 1 - clamp(this.introT / (this.o.intro || 1)), e = smooth(0, 1, u); const V = VIEWS.touch, x = lerp(-17, 0, e), y = lerp(5.6, V.y, e), z = lerp(10.4, V.z, e); C.set(x, y, z, lerp(-3.4, 0, e), lerp(0.7, V.ty, e), lerp(-1.5, 0, e), lerp(38, V.fov, e), Math.hypot(x, z)); if (this.introT <= 0) { C.x = 0; C.zoom = 0; } return; } const me = this.pilots.length === 1 ? this.pilots[0].cur : null; C.pad = !!this.app.input?.touch?.used; C.play(this.scale < 0.1 ? 0 : dt * (this.scale < 0.9 ? 0.6 : 1), b.pos, b.vel, me); }
    else if (this.phase === 'net') { const s = this.gs, q = this.gside, x = s * (FIELD.hx - 1.1 + t * 0.35), z = clamp(this.gz, -1.6, 1.6) + q * (2.1 - t * 0.2); C.set(x, 0.42 + t * 0.12, z, s * (FIELD.hx + 0.85), 0.95, this.gz * 0.7 - q * 0.3, 52 - t * 5, 2.4); }
    else if (this.phase === 'party' || this.phase === 'over') { const S = this.star, a = (this.phase === 'over' ? Math.sin(t * 0.22) * 0.5 : -0.1 + t * 0.05), r = this.phase === 'over' ? 6.6 : 5.9 - t * 0.14, cx = this.phase === 'over' ? this.stage3.x + (this.st.camera.aspect > 1.35 ? 1.35 * smooth(0.8, 2.4, t) : 0) : this.stage3.x + 0.1 + clamp(S.x - this.stage3.x, -0.7, 0.7) * 0.3, cz = this.stage3.z; C.ease(4, dt, cx + Math.sin(a) * r, this.phase === 'over' ? 1.7 : 1.22, cz + Math.cos(a) * r, cx, this.phase === 'over' ? 1.25 : 0.98, cz - 0.2, 37, r - 0.2); }
    else if (this.phase === 'replay') { const s = this.gs, S = this.strikePos, B = b.pos, q = this.gside, A = this.air; if (this.angle === 0 && A) { const u = smooth(0.06, 0.6, this.rt - this.strikeAt), tx = lerp(A.kx, B.x, u), ty = lerp(clamp(S.y * 0.72, 0.85, 1.35), B.y, u * 0.7), tz = lerp(A.kz, B.z, u); C.ease(9, dt, A.x - s * 0.5 * u, 0.7 + 0.3 * u, A.z, tx, ty, tz, 37 + 7 * u, Math.hypot(tx - A.x, tz - A.z)); } else if (this.angle === 0) { const early = this.rt < this.strikeAt, ax = early ? B.x : S.x, az = early ? B.z : S.z, bx = clamp(ax - s * 3.7, -FIELD.hx - 0.6, FIELD.hx + 0.6), bz = clamp(az + (S.z > 0 ? 1.5 : -1.5), -FIELD.hz + 0.5, FIELD.hz - 0.4); C.ease(5, dt, bx, 1.0 + S.y * 0.3, bz, lerp(S.x, B.x, 0.55) + s * 1.2, lerp(0.8, B.y, 0.45), lerp(S.z, B.z, 0.6), 40, Math.hypot(B.x - bx, B.z - bz)); } else { const Z = clamp(this.gz, -2, 2) * 0.7; C.ease(6, dt, s * (FIELD.hx + 1.95), 3.05, Z + q * 0.6, s * Math.min(s * lerp(B.x, s * FIELD.hx, 0.25), FIELD.hx - 0.5), lerp(0.9, B.y, 0.5), lerp(Z, B.z, 0.55), 48, Math.max(1.6, Math.hypot(B.x - s * (FIELD.hx + 1.95), 3 - B.y))); } }
  }
  /** World position to CSS pixels. */
  project(x, y, z) { const v = this.v.set(x, y, z).project(this.st.camera), c = this.st.r.domElement; return { x: ((v.x + 1) / 2) * c.clientWidth, y: ((1 - v.y) / 2) * c.clientHeight, on: v.z < 1 }; }
}
void TAU; void damp; void GOAL;
