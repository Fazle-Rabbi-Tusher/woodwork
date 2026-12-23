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

test('the boards keep a rolling ball in and return it like wood', () => {
  const r = rng(2);
  for (let k = 0; k < 60; k++) { const w = new World(), a = r.range(0, 6.28); Object.assign(w.ball.pos, { x: r.range(-9, 9), y: BALL.r, z: r.range(-6, 6) }); w.ball.vel = { x: Math.cos(a) * 24, y: 0, z: Math.sin(a) * 24 }; for (let t = 0; t < 3; t += H) { w.sub(H); const p = w.ball.pos, g = Math.abs(p.z) < GOAL.hw + 0.3 && Math.abs(p.x) > FIELD.hx - 0.4; assert.ok(g || (Math.abs(p.x) < FIELD.hx + 0.01 && Math.abs(p.z) < FIELD.hz + 0.01), JSON.stringify(p)); if (g) break; } }
  const w = new World(); Object.assign(w.ball.pos, { x: 0, y: BALL.r, z: FIELD.hz - 2 }); w.ball.vel = { x: 0, y: 0, z: 10 }; for (let t = 0; t < 0.4; t += H) w.sub(H); assert.ok(w.ball.vel.z < -4.5 && w.ball.vel.z > -8, `returns at ${w.ball.vel.z.toFixed(1)}`);
});
