// The resolution should follow the graphics chip, and leave the picture alone when fewer pixels would not help.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Pace } from '../src/render/pace.js';

/** Play for `secs` on a machine that needs fixed + pixels * scale² seconds a frame, on a screen that shows a frame every `beat` seconds. */
function play(p, secs, { fixed = 0.003, pixels = 0.008, beat = 1 / 60 } = {}) {
  let t = 0, dt = beat, seen = 1; while (t < secs) { dt = Math.ceil((fixed + pixels * p.scale ** 2) / beat - 1e-6) * beat; t += dt; p.step(dt); seen = Math.min(seen, p.scale); } return { dt, seen };
}
test('a machine that keeps up is left at full sharpness', () => { for (const beat of [1 / 60, 1 / 90, 1 / 120, 1 / 144]) { const p = new Pace(); play(p, 60, { beat, fixed: 0.001, pixels: 0.004 }); assert.equal(p.scale, 1, `screen of ${Math.round(1 / beat)} Hz`); } });
test('a slow graphics chip reaches 60 frames within five seconds and stays there', () => { for (const pixels of [0.018, 0.024, 0.034, 0.045]) { const p = new Pace(), { dt } = play(p, 5, { pixels }); assert.ok(dt < 1 / 59, `${pixels * 1000} ms of pixels: still ${(dt * 1000).toFixed(1)} ms a frame at ${p.scale.toFixed(2)}`); assert.ok(p.scale < 1); play(p, 20, { pixels }); assert.ok(p.scale >= 0.5); } });
test('a battery saver that holds the screen at 30 does not cost sharpness', () => { const p = new Pace(); play(p, 6, { beat: 1 / 30 }); assert.equal(p.scale, 1); const { seen } = play(p, 50, { beat: 1 / 30 }); assert.equal(seen, 1, 'and it is not tried again at once'); });
test('a slow processor does not cost sharpness either', () => { const p = new Pace(); play(p, 8, { fixed: 0.028, pixels: 0.002 }); assert.equal(p.scale, 1); });
test('the picture gets sharper again once there is room', () => { const p = new Pace(); play(p, 6, { pixels: 0.03 }); const low = p.scale; play(p, 180, { pixels: 0.004 }); assert.ok(p.scale > low + 0.2, `${low.toFixed(2)} to ${p.scale.toFixed(2)}`); });
test('a chip that is too slow even at the smallest picture asks for simpler settings', () => { const p = new Pace(); play(p, 8, { pixels: 0.12 }); assert.equal(p.scale, 0.5); assert.ok(p.spent); });
test('coming back from another tab is not a slow frame', () => { const p = new Pace(); for (let i = 0; i < 50; i++) p.step(1.5); assert.equal(p.scale, 1); assert.equal(p.slow, 0); });
