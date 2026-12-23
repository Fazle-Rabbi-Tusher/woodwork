// The feel of a match: do passes, throws and dribbles do what the person at the controls asked for?
import test from 'node:test';
import assert from 'node:assert/strict';
import { FIELD } from '../src/config.js';
import { Match } from '../src/game/match.js';
import { Pilot } from '../src/game/pilot.js';
import { Brain, LEVELS, MATES } from '../src/game/ai.js';
import { hyp, rng } from '../src/core/math.js';

const DT = 1 / 60;
/** Fingers on the controls: a stick, and buttons that are down. */
const hand = () => { const H = { x: 0, z: 0, on: new Set() }; H.read = (o) => { o.x = H.x; o.z = H.z; for (const a of ['pass', 'shoot', 'through', 'lob', 'burst']) { const b = (o[a] ||= { held: false, pressed: false, released: false }), h = H.on.has(a); b.pressed = h && !b.held; b.released = !h && b.held; b.held = h; } return o; }; return H; };
const eight = (x, z) => { const a = Math.round(Math.atan2(z, x) / (Math.PI / 4)) * (Math.PI / 4); return [Math.cos(a), Math.sin(a)]; };
const real = (seed, level = 1) => { const m = new Match({ seed, time: 1e6, goals: 1e6 }); m.brains = [new Brain(m, 0, MATES), new Brain(m, 1, LEVELS[level])]; m.kickoff(0, 0.2); return m; };
/** Plays on until the ball is somebody's, with the stick still held the way people do. */
const follow = (m, P, H, done) => { let who = null, sent = null; const off = m.on((t, d) => { if (t === 'pass' && !sent) sent = d.q; if (sent && !who && (t === 'take' || t === 'grab')) who = d.p; }); for (let i = 0; i < 200 && !who && m.state === 'play'; i++) { if (i === 5) H.on.clear(); if (i > 26) [H.x, H.z] = eight(1, -P.cur.z * 0.1); P.update(DT); m.update(DT); } off(); done(who, sent); };
test('a pass reaches the team-mate the stick points at while the stick stays held', () => {
  let n = 0, him = 0, foe = 0; for (let seed = 0; n < 180 && seed < 90; seed++) { const m = real(seed); let wait = 1.5; for (let i = 0; i < 2400 && n < 180; i++) {
    m.update(DT); if (m.state === 'goal' && m.t > 0.5) m.resume(); wait -= DT; const o = m.owner; if (wait > 0 || m.state !== 'play' || !o || o.team || o.keeper || o.act || o.charge) continue; const open = (q) => Math.min(...m.side[1].map((f) => hyp(f.x - q.x, f.z - q.z))), q = m.side[0].filter((p) => p !== o && !p.keeper && p.upright && hyp(p.x - o.x, p.z - o.z) > 1.8).sort((a, b) => open(b) * m.lane(o, b) - open(a) * m.lane(o, a))[0]; if (!q || open(q) < 0.9 || m.lane(o, q) < 0.35) continue;
    const H = hand(), P = new Pilot(m, 0, 0, H.read); P.pick(o); [H.x, H.z] = eight(q.x - o.x, q.z - o.z); P.update(DT); m.update(DT); H.on.add('pass'); follow(m, P, H, (who) => { n++; if (who === q) him++; else if (who && who.team) foe++; }); P.drop(); wait = 1.5; } }
  assert.ok(him / n > 0.7 && foe / n < 0.15, `${him} of ${n} reached him, ${foe} went to the other side`);
});
test('the keeper throws to the man pointed at and over whoever stands in between', () => {
  let n = 0, him = 0, foe = 0, self = 0; for (let seed = 0; n < 40 && seed < 60; seed++) { const m = real(seed); let wait = 2; for (let i = 0; i < 1500 && n < 40; i++) {
    m.update(DT); if (m.state === 'goal' && m.t > 0.5) m.resume(); wait -= DT; const k = m.keepers[0]; if (wait > 0 || m.state !== 'play' || m.held || m.ball.pos.x > 2 || k.mode !== 'run' || k.act) continue; m.owner = null; m.ball.place(k.x + 0.3, k.z, 0.9); m.grab(k); const H = hand(), P = new Pilot(m, 0, 0, H.read); P.pick(k); for (let j = 0; j < 60 * 3.5; j++) { P.update(DT); m.update(DT); } if (m.held !== k) { self++; n++; P.drop(); break; }
    const open = (q) => Math.min(...m.side[1].map((f) => hyp(f.x - q.x, f.z - q.z))), q = m.side[0].filter((p) => p !== k && p.upright).sort((a, b) => open(b) - open(a))[0]; [H.x, H.z] = [(q.x - k.x) / hyp(q.x - k.x, q.z - k.z), (q.z - k.z) / hyp(q.x - k.x, q.z - k.z)]; H.on.add(n % 2 ? 'pass' : 'lob'); follow(m, P, H, (who) => { n++; if (who === q) him++; else if (who && who.team) foe++; }); P.drop(); wait = 2; } }
  assert.equal(self, 0, 'he threw it before he was asked to'); assert.ok(him / n > 0.75 && foe / n < 0.06, `${him} of ${n} reached him, ${foe} went to the other side`);
});
test('the ball stays at the feet through sharp turns, running and sprinting', () => {
  const r = rng(3); let far = 0; for (const burst of [false, true]) for (let k = 0; k < 12; k++) { const m = new Match({ seed: k, squads: [['acorn', 'twine'], ['thimble']], rules: false }); m.state = 'free'; m.players[1].away = m.side[1][0].away = true; const p = m.players[0]; p.reset(-5, 0); m.give(p); const H = hand(), P = new Pilot(m, 0, 0, H.read); P.stay = p; if (burst) H.on.add('burst');
    for (let c = 0; c < 8; c++) { let u; do u = eight(r() - 0.5, r() - 0.5); while (Math.abs(p.x + u[0] * 5) > FIELD.hx - 1.5 || Math.abs(p.z + u[1] * 5) > FIELD.hz - 1); [H.x, H.z] = u; for (let i = 0; i < 40; i++) { p.stamina = 1; P.update(DT); m.update(DT); assert.equal(m.owner, p, `lost it in turn ${c} of run ${k}`); far = Math.max(far, hyp(m.ball.pos.x - p.x, m.ball.pos.z - p.z)); } } P.drop(); } assert.ok(far < 1.15, `${far.toFixed(2)} m away at worst`);
});
test('in front of a chalk line he pulls up with the ball still at his feet', () => {
  for (const burst of [false, true]) for (let k = 0; k < 8; k++) { const m = new Match({ seed: k, squads: [['acorn'], []], rules: false }); m.state = 'free'; const p = m.players[0]; p.reset(-3, k - 4); m.give(p); const H = hand(), P = new Pilot(m, 0, 0, H.read); P.stay = p; P.line = 4; H.x = 1; if (burst) H.on.add('burst');
    let max = -9; for (let i = 0; i < 60 * 4; i++) { P.update(DT); m.update(DT); max = Math.max(max, m.ball.pos.x); assert.equal(m.owner, p, `he lost it ${(i * DT).toFixed(1)} s into run ${k}`); } assert.ok(max < 4.2, `the ball got to ${max.toFixed(2)}, the line is at 4`); assert.ok(p.x > 3 && p.speed < 0.6, `he stopped at ${p.x.toFixed(2)}`); P.drop(); }
});
