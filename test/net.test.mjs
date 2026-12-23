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

test('the net holds every hard shot: nothing passes through the mesh', () => {
  const r = rng(11); let deepest = 0;
  for (let k = 0; k < 24; k++) {
    const w = new World(), s = k % 2 ? 1 : -1, net = w.nets[s > 0 ? 1 : 0]; Object.assign(w.ball.pos, { x: s * (FIELD.hx - 0.6), y: r.range(0.2, 1.7), z: r.range(-1.8, 1.8) });
    w.ball.vel = { x: s * r.range(9, 30), y: r.range(-2, 2), z: r.range(-3, 3) }; let inside = false;
    for (let t = 0; t < 2.2; t += H) {
      w.sub(H); const p = w.ball.pos, d = (p.x - s * FIELD.hx) * s; if (d > 0.2) inside = true;
      if (inside && d > 0.2) { deepest = Math.max(deepest, d); assert.ok(d < GOAL.depth + 1.1 && Math.abs(p.z) < GOAL.hw + 0.9 && p.y < GOAL.h + 0.9, `shot ${k} got out: ${JSON.stringify(p)}`); }
    }
    assert.ok(net.p.every(Number.isFinite) && Number.isFinite(w.ball.speed));
  }
  assert.ok(deepest > GOAL.topDepth + 0.3, `deepest ${deepest.toFixed(2)}`);
});
