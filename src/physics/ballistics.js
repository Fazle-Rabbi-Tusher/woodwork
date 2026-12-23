// Finds real launch velocities: every solver integrates the same drag + Magnus model the live ball uses.
import { PHY } from '../config.js';
import { aero, drag } from './ball.js';

const a = { x: 0, y: 0, z: 0 };
const DT = 1 / 120;

/** Fly a ball for T seconds without the ground. */
export function fly(p, v, w, T, out = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }) {
  let { x, y, z } = p, vx = v.x, vy = v.y, vz = v.z, wx = w.x, wy = w.y, wz = w.z, t = 0;
  while (t < T - 1e-6) {
    const h = Math.min(DT, T - t);
    aero(PHY.ball, vx, vy, vz, wx, wy, wz, a);
    vx += a.x * h; vy += (a.y - PHY.g) * h; vz += a.z * h;
    x += vx * h; y += vy * h; z += vz * h;
    const s = Math.exp(-PHY.spinDecay * h); wx *= s; wy *= s; wz *= s;
    t += h;
  }
  out.x = x; out.y = y; out.z = z; out.vx = vx; out.vy = vy; out.vz = vz;
  return out;
}

/** Velocity that puts the ball at `to` after exactly T seconds. */
export function solveTimed(from, to, T, w = { x: 0, y: 0, z: 0 }) {
  const v = { x: (to.x - from.x) / T, y: (to.y - from.y) / T + 0.5 * PHY.g * T, z: (to.z - from.z) / T };
  const o = {};
  for (let i = 0; i < 9; i++) {
    fly(from, v, w, T, o);
    const ex = to.x - o.x, ey = to.y - o.y, ez = to.z - o.z;
    v.x += (ex / T) * 1.12; v.y += (ey / T) * 1.12; v.z += (ez / T) * 1.12;
    if (ex * ex + ey * ey + ez * ez < 1e-6) break;
  }
  return v;
}

/** Struck at a given speed: search the flight time whose solution leaves the boot at that speed. */
export function solveSpeed(from, to, speed, w) {
  const d = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
  // beyond the 45 degree lob a longer flight needs MORE speed, so only search the flat, struck branch
  let lo = d / (speed * 1.25), hi = Math.max(lo * 1.05, Math.min(d / (speed * 0.35), Math.sqrt((2 * d) / PHY.g) * 0.92)), v = null;
  for (let i = 0; i < 14; i++) {
    const T = (lo + hi) / 2; v = solveTimed(from, to, T, w);
    if (Math.hypot(v.x, v.y, v.z) > speed) lo = T; else hi = T;
  }
  return v;
}

const rollDecel = (v) => { const S = PHY.ball, F = PHY.surf, q = (0.5 * PHY.air * Math.PI * S.r * S.r) / S.m; return (F.rollA * (PHY.g / 9.81) + F.rollB * v) * S.roll + q * drag(S, v) * v * v; };
/** Launch speed for a rolling pass that still moves at `arrive` after `dist` metres. */
export function groundPassSpeed(dist, arrive = 3.2) {
  let v = arrive, x = 0; const h = 1 / 120;
  while (x < dist && v < 40) { v += rollDecel(v) * h; x += v * h; }
  return v;
}
/** Time for that same pass to arrive. */
export function groundPassTime(dist, v0) {
  let v = v0, x = 0, t = 0; const h = 1 / 60;
  while (x < dist && v > 0.2 && t < 6) { v -= rollDecel(v) * h; x += v * h; t += h; }
  return t;
}
