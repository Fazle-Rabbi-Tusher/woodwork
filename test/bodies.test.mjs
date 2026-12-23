import test from 'node:test';
import assert from 'node:assert/strict';
import { Ball } from '../src/physics/ball.js';
import { Net } from '../src/physics/net.js';
import { World } from '../src/physics/world.js';
import { fly, solveTimed, solveSpeed, groundPassSpeed } from '../src/physics/ballistics.js';
import { BALLS, FIELD, GOAL, PHY, SURFACES } from '../src/config.js';
import { rng } from '../src/core/math.js';
import { Rigid, Body, box, can } from '../src/physics/rigid.js';
import { Ragdoll } from '../src/doll/ragdoll.js';
import { Rig, makePose, P } from '../src/doll/skeleton.js';
const BALL = BALLS.leather, G = PHY.g;
const A = Math.PI * BALL.r ** 2, I = (2 / 3) * BALL.m * BALL.r ** 2, H = 1 / 240;
const energy = (b) => 0.5 * BALL.m * b.speed ** 2 + BALL.m * G * b.pos.y + 0.5 * I * (b.w.x ** 2 + b.w.y ** 2 + b.w.z ** 2);

test('blocks stack, cans topple when hit, and everything comes to rest', () => {
  const w = new Rigid(), b = []; for (let i = 0; i < 4; i++) b.push(w.add(new Body({ shape: box(0.5, 0.5, 0.5), m: 8, y: 0.5 + i, e: 0.1 }))); for (let i = 0; i < 960; i++) w.step(H);
  b.forEach((q, i) => assert.ok(Math.abs(q.y - 0.5 - i) < 0.03 && Math.hypot(q.x, q.z) < 0.06, `block ${i} at ${q.x.toFixed(2)},${q.y.toFixed(2)}`));
  const W = new World(), c = []; let row = 4, y = 0.25; while (row) { for (let i = 0; i < row; i++) c.push(W.rigid.add(new Body({ shape: can(0.2, 0.25), m: 0.3, x: 5, z: (i - (row - 1) / 2) * 0.42, y, e: 0.2 }))); y += 0.5; row--; }
  for (let i = 0; i < 240; i++) W.sub(H); Object.assign(W.ball.pos, { x: 0, y: 0.5, z: 0.1 }); W.ball.vel = { x: 20, y: 1.5, z: 0 }; for (let i = 0; i < 1200; i++) W.sub(H);
  assert.ok(c.filter((q) => q.y < 0.3).length >= 7, 'the pyramid falls'); assert.ok(c.every((q) => q.asleep || Math.hypot(q.vx, q.vy, q.vz) < 0.5), 'and settles');
});
test('the ball hands its momentum to what it hits', () => {
  const W = new World(); PHY.g = 0; const b = W.rigid.add(new Body({ shape: box(0.3, 0.3, 0.3), m: 2, x: 2, y: 1, e: 0.2 })); b.drag = 0; Object.assign(W.ball.pos, { x: 0, y: 1, z: 0 }); W.ball.vel = { x: 15, y: 0, z: 0 }; let before = 0;
  for (let i = 0; i < 60; i++) { const v = W.ball.vel.x; W.sub(H); if (b.vx && !before) { before = v; assert.ok(Math.abs(BALL.m * v - (BALL.m * W.ball.vel.x + 2 * b.vx)) < 0.15, `${BALL.m * v} vs ${BALL.m * W.ball.vel.x + 2 * b.vx}`); } } PHY.g = 9.81; assert.ok(before > 10);
});
test('a tumbling doll stays in one piece, bends the right way and settles', () => {
  const r = rng(5);
  for (let k = 0; k < 20; k++) {
    const w = new Rigid(), a = new Rig().solve(makePose({ py: r.range(0, 0.6), pitch: r.range(-1.5, 1.5), lLf: r.range(-0.5, 1), kL: r.range(0, 1), aLo: r.range(0, 1.5), aRf: r.range(-1, 2) }), 0, 0, 0, r.range(0, 6)), d = new Ragdoll(w, a, null, H, null); d.toss(r.range(-6, 6), r.range(0, 4), r.range(-6, 6), r.range(-8, 8), r.range(-5, 5), r.range(-8, 8)); let g = 0;
    for (let i = 0; i < 900; i++) { w.step(H); g = Math.max(g, d.gap); } assert.ok(g < 0.06, `joint gap ${(g * 100).toFixed(1)} cm`); assert.ok(d.speed < 0.2, `still moving ${d.speed}`);
    const q = new Rig(); d.read(q); for (const [t, s] of [[P.thL, P.shL], [P.thR, P.shR]]) { const o = {}, z = {}; q.point(t, 0, 0, 1, z); q.point(s, 0, -1, 0, o); const f = (z.x - q.p[t * 3]) * (o.x - q.p[s * 3]) + (z.y - q.p[t * 3 + 1]) * (o.y - q.p[s * 3 + 1]) + (z.z - q.p[t * 3 + 2]) * (o.z - q.p[s * 3 + 2]); assert.ok(f < 0.25, `knee bent forwards (${f.toFixed(2)})`); }
  }
});
