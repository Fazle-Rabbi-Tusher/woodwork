// What counts as a goal, and how the ball comes back into play.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FIELD, GOAL } from '../src/config.js';
import { Match } from '../src/game/match.js';
import { Brain, LEVELS, MATES } from '../src/game/ai.js';
import { rng } from '../src/core/math.js';

const DT = 1 / 60, real = (seed) => { const m = new Match({ seed, time: 1e6, goals: 1e6 }); m.brains = [new Brain(m, 0, MATES), new Brain(m, 1, LEVELS[1])]; m.kickoff(0, 0.2); return m; };
/** An empty pitch, for the ball alone. */
const bare = (seed) => { const m = new Match({ seed, time: 1e6, goals: 1e6 }); m.kickoff(0, 0); for (const p of m.players) p.away = true; m.update(DT); m.owner = null; m.gift = null; return m; };

test('a goal is a ball that goes in through the frame, and nothing else', () => {
  const r = rng(4); let inside = 0, given = 0; for (let k = 0; k < 100; k++) {
    const m = bare(k), b = m.ball, s = r() < 0.5 ? -1 : 1; let truth = false; b.place(s * (FIELD.hx - r.range(2, 7)), r.range(-5, 5), 0.3); const T = r.range(0.35, 0.8), tz = r.range(-3.4, 3.4), ty = r.range(0.1, 3.2); b.vel.x = (s * FIELD.hx - b.pos.x) / T; b.vel.z = (tz - b.pos.z) / T; b.vel.y = (ty - b.pos.y) / T + 4.9 * T;
    const step = m.world.ballStep.bind(m.world); m.world.ballStep = (h, a) => { const x = b.pos.x * s; step(h, a); if (x <= FIELD.hx + b.r && b.pos.x * s > FIELD.hx + b.r && Math.abs(b.pos.z) < GOAL.hw && b.pos.y < GOAL.h) truth = true; };
    let goal = false; m.on((t) => { if (t === 'goal') goal = true; }); for (let i = 0; i < 150 && !goal && m.state === 'play'; i++) m.update(DT); inside += truth; given += goal; assert.equal(goal, truth, `ball ${k}: went in ${truth}, counted ${goal}`);
  } assert.ok(inside > 20 && given === inside, `${inside} went in, ${given} counted`);
});
test('a ball thrown back from the stands never scores, not even from behind the goal', () => {
  const r = rng(9); for (let k = 0; k < 36; k++) {
    const m = real(k), b = m.ball, s = k % 2 ? 1 : -1, behind = k % 3 > 0; for (let i = 0; i < 60; i++) m.update(DT); m.owner = m.held = m.pass = m.shot = m.gift = null; m.world.frozen = false; for (const p of m.players) p.holding = false; const n = m.score[0] + m.score[1]; m.last = m.side[k % 4 < 2 ? 0 : 1][1];
    b.place(s * (FIELD.hx + r.range(1.9, 3)), behind ? r.range(-1.9, 1.9) : (r() < 0.5 ? -1 : 1) * r.range(3, FIELD.hz - 2.6), 0.4); b.vel.x = s * r.range(0.5, 4); let back = false, got = false; m.on((t) => { if (t === 'throwin') back = true; if (back && (t === 'take' || t === 'grab' || t === 'kick' || t === 'cushion')) got = true; });
    for (let i = 0; i < 60 * 5 && !got; i++) { m.update(DT); assert.ok(m.score[0] + m.score[1] === n, `throw ${k} from ${b.pos.x.toFixed(1)}, ${b.pos.z.toFixed(1)} was given as a goal`); } assert.ok(back && got, `ball ${k} never came back into play`);
  }
});
