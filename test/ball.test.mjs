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

test('falls at g, then reaches the textbook terminal velocity', () => {
  const b = new Ball(); b.pos.y = 5000; for (let t = 0; t < 0.1 - 1e-9; t += H) b.step(H);
  assert.ok(Math.abs(-b.vel.y - G * 0.1) < 0.01, `v=${-b.vel.y}`);
  for (let t = 0; t < 25; t += H) b.step(H);
  const vt = Math.sqrt((2 * BALL.m * G) / (PHY.air * A * BALL.cdHigh));
  assert.ok(Math.abs(-b.vel.y - vt) / vt < 0.01, `${-b.vel.y} vs ${vt}`);
});
test('a dropped ball rebounds like a football on felt and settles', () => {
  const b = new Ball(); b.pos.y = 2 + BALL.r; let apex = 0, bounced = false;
  for (let t = 0; t < 1.4; t += H) { b.step(H); if (bounced && b.vel.y > 0) apex = Math.max(apex, b.pos.y - BALL.r); if (b.vel.y > 0) bounced = true; }
  assert.ok(apex > 0.6 && apex < 1.0, `rebound ${apex.toFixed(2)} m from 2 m`);
  for (let t = 0; t < 6; t += H) b.step(H);
  assert.ok(b.speed < 0.02 && Math.abs(b.pos.y - BALL.r) < 1e-3);
});
test('energy never grows over 400 random throws', () => {
  const r = rng(7);
  for (let k = 0; k < 400; k++) {
    const b = new Ball(); b.pos.y = r.range(0.2, 4); b.vel = { x: r.range(-25, 25), y: r.range(-12, 12), z: r.range(-25, 25) }; b.w = { x: r.range(-60, 60), y: r.range(-60, 60), z: r.range(-60, 60) };
    let e = energy(b); for (let t = 0; t < 2; t += H) { b.step(H); const n = energy(b); assert.ok(n <= e + 0.02, `gain ${n - e}`); e = n; }
  }
});
test('sliding turns into true rolling (v = w r)', () => {
  // theory without felt drag: a hollow sphere starts rolling at 3/5 of its sliding speed (4.8 m/s here); felt takes a little more
  const b = new Ball(); b.vel.x = 8; let onset = 0;
  for (let t = 0; t < 1; t += H) { b.step(H); if (!onset && Math.abs(b.vel.x + b.w.z * BALL.r) < 0.02) onset = b.vel.x; }
  assert.ok(onset > 3.2 && onset <= 4.8, `rolls from ${onset.toFixed(2)} m/s`);
  assert.ok(Math.abs(b.vel.x + b.w.z * BALL.r) < 0.02, 'no slip afterwards');
});
test('side spin curls a free kick by a believable amount, in the right direction', () => {
  const o = fly({ x: 0, y: 1, z: 0 }, { x: 24, y: 6, z: 0 }, { x: 0, y: 45, z: 0 }, 0.9), n = fly({ x: 0, y: 1, z: 0 }, { x: 24, y: 6, z: 0 }, { x: 0, y: 0, z: 0 }, 0.9);
  const curl = o.z - n.z; assert.ok(curl < -1 && curl > -4.5, `curl ${curl.toFixed(2)} m`);   // +y spin on +x flight bends toward -z
});
test('back spin floats, top spin dips', () => {
  const f = (wz) => fly({ x: 0, y: 1, z: 0 }, { x: 20, y: 5, z: 0 }, { x: 0, y: 0, z: wz }, 0.8).y;
  assert.ok(f(40) > f(0) + 0.3); assert.ok(f(-40) < f(0) - 0.3);
});
test('solved kicks hit their target when flown by the live ball', () => {
  const r = rng(3); let worst = 0;
  for (let k = 0; k < 60; k++) {
    const from = { x: r.range(-8, 5), y: BALL.r, z: r.range(-7, 7) }, to = { x: FIELD.hx, y: r.range(0.3, 1.9), z: r.range(-2.1, 2.1) }, w = { x: 0, y: r.range(-40, 40), z: r.range(-10, 30) };
    const v = k % 2 ? solveSpeed(from, to, r.range(16, 27), w) : solveTimed(from, to, r.range(0.8, 1.5), w);
    const b = new Ball(); Object.assign(b.pos, from); Object.assign(b.vel, v); Object.assign(b.w, w);
    let px, py, pz; for (let t = 0; t < 3 && b.pos.x < to.x; t += H / 2) { px = { ...b.pos }; b.step(H / 2); }
    const f = (to.x - px.x) / (b.pos.x - px.x); py = px.y + (b.pos.y - px.y) * f; pz = px.z + (b.pos.z - px.z) * f;
    worst = Math.max(worst, Math.hypot(py - to.y, pz - to.z));
  }
  assert.ok(worst < 0.12, `worst miss ${(worst * 100).toFixed(1)} cm`);
});
test('a ground pass arrives at the planned pace', () => {
  for (const d of [5, 10, 18]) {
    const b = new Ball(), v = groundPassSpeed(d, 3.2); b.vel.x = v; b.w.z = -v / BALL.r;
    while (b.pos.x < d && b.speed > 0.1) b.step(H);
    assert.ok(Math.abs(b.speed - 3.2) < 0.7, `d=${d} arrives ${b.speed.toFixed(2)}`);
  }
});
test('the post throws the ball back, the crossbar deflects it', () => {
  const w = new World(); Object.assign(w.ball.pos, { x: FIELD.hx - 5, y: 1, z: GOAL.hw }); w.ball.vel = { x: 22, y: 1.2, z: 0.02 };
  let hit = 0; w.onPost = () => hit++; for (let t = 0; t < 0.5; t += H) w.sub(H);
  assert.equal(hit > 0, true); assert.ok(w.ball.vel.x < -8, `vx ${w.ball.vel.x}`);
});
test('surfaces and balls differ the way the materials do', () => {
  const roll = (surf, ball) => { PHY.surf = SURFACES[surf]; PHY.ball = BALLS[ball]; const b = new Ball(); b.vel.x = 8; b.w.z = -8 / b.r; for (let t = 0; t < 12; t += H) b.step(H); PHY.surf = SURFACES.felt; PHY.ball = BALL; return b.pos.x; };
  const drop = (surf, ball) => { PHY.surf = SURFACES[surf]; PHY.ball = BALLS[ball]; const b = new Ball(); b.pos.y = 3; let a = 0, up = false; for (let t = 0; t < 1.8; t += H) { b.step(H); if (b.vel.y > 0) up = true; if (up) a = Math.max(a, b.pos.y); } PHY.surf = SURFACES.felt; PHY.ball = BALL; return a; };
  assert.ok(roll('pine', 'leather') > roll('felt', 'leather') * 1.5 && roll('cork', 'leather') < roll('felt', 'leather') * 0.8);
  assert.ok(roll('felt', 'beach') < roll('felt', 'marble') / 2); assert.ok(drop('felt', 'rubber') > drop('felt', 'leather') && drop('felt', 'marble') < drop('felt', 'leather'));
});
test('results do not depend on frame rate', () => {
  const run = (fps) => { const w = new World(); Object.assign(w.ball.pos, { x: 0, y: 0.5, z: 0 }); w.ball.vel = { x: 12, y: 7, z: 3 }; w.ball.w = { x: 0, y: 25, z: 0 }; for (let i = 0; i < fps * 2; i++) w.step(1 / fps); return { ...w.ball.pos }; };
  const a = run(60), b = run(144), c = run(30); for (const q of [b, c]) assert.ok(Math.hypot(a.x - q.x, a.z - q.z) < 0.12, JSON.stringify([a, q]));
});
