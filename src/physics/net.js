// Goal net: an XPBD cloth pinned to the frame, coupled both ways with the ball.
import { GOAL, PHY } from '../config.js';

export class Net {
  /** side = +1 for the goal at +x, -1 for the goal at -x. cell = mesh size in metres. */
  constructor(goalX, side, cell = 0.17, { compliance = 2.2e-6, nodeMass = 0.012, slack = 1.03 } = {}) {
    this.side = side; this.gx = goalX; this.compliance = compliance; this.nodeMass = nodeMass;
    const P = [], pin = [], E = [], key = new Map();
    const add = (x, y, z, pinned) => {
      const k = `${Math.round(x * 200)},${Math.round(y * 200)},${Math.round(z * 200)}`;
      if (key.has(k)) { const i = key.get(k); if (pinned) pin[i] = 1; return i; }
      const i = P.length / 3; P.push(x, y, z); pin.push(pinned ? 1 : 0); key.set(k, i); return i;
    };
    const { hw, h, depth, topDepth } = GOAL, s = side;
    const nz = Math.round((hw * 2) / cell), ny = Math.round(h / cell), nt = Math.max(3, Math.round((depth * 0.92) / cell));   // the sides are widest at the ground
    const sheet = (nu, nv, f, pf) => {
      const id = [];
      for (let j = 0; j <= nv; j++) { id[j] = []; for (let i = 0; i <= nu; i++) { const q = f(i / nu, j / nv); id[j][i] = add(q[0], q[1], q[2], pf(i, j)); } }
      const ek = (a, b) => { if (a !== b) E.push(a < b ? a : b, a < b ? b : a); };
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { if (i < nu) ek(id[j][i], id[j][i + 1]); if (j < nv) ek(id[j][i], id[j + 1][i]); }
      return id;
    };
    const back = (v) => goalX + s * (topDepth + (depth - topDepth) * v);
    // roof, back, two sides
    this.roof = sheet(nz, nt, (u, v) => [goalX + s * topDepth * v, h, -hw + 2 * hw * u], (i, j) => j === 0);
    this.back = sheet(nz, ny, (u, v) => [back(v), h * (1 - v), -hw + 2 * hw * u], (i, j) => j === ny || (j === 0 && (i === 0 || i === nz)));
    for (const sg of [-1, 1]) sheet(nt, ny, (u, v) => [goalX + (back(v) - goalX) * u, h * (1 - v), sg * hw], (i, j) => i === 0 || j === ny || (j === 0 && i === nt));
    // dedupe edges
    const seen = new Set(), EE = [];
    for (let i = 0; i < E.length; i += 2) { const k = E[i] * 100000 + E[i + 1]; if (!seen.has(k)) { seen.add(k); EE.push(E[i], E[i + 1]); } }
    this.n = P.length / 3; this.p = new Float32Array(P); this.rest = new Float32Array(P); this.q = new Float32Array(P); this.v = new Float32Array(P.length);
    this.pin = Uint8Array.from(pin); this.e = Uint16Array.from(EE); this.ne = EE.length / 2;
    this.l = new Float32Array(this.ne);
    for (let k = 0; k < this.ne; k++) { const a = EE[2 * k] * 3, b = EE[2 * k + 1] * 3; this.l[k] = Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]) * slack; }
    this.awake = 1.2; this.touching = 0; this.maxStretch = 0;
  }
  reset() { this.p.set(this.rest); this.v.fill(0); this.awake = 1; this.touching = 0; }
  /** Could the ball reach the net during this step? */
  near(ball) {
    const p = ball.pos, s = this.side, dx = (p.x - this.gx) * s;
    return dx > -0.5 && dx < GOAL.depth + 2.2 && Math.abs(p.z) < GOAL.hw + 1.6 && p.y < GOAL.h + 1.4;
  }
  step(dt, ball = null) {
    const { p, q, v, pin, e, l, n, ne } = this; this.touching = 0;
    const near = ball && this.near(ball);
    if (near) this.awake = Math.max(this.awake, 0.8);
    if (this.awake <= 0) return 0;
    this.awake -= dt;
    const wNode = 1 / this.nodeMass, alpha = this.compliance / (dt * dt), g = PHY.g * 0.5 * dt, damp = Math.exp(-2.6 * dt);
    for (let i = 0, k = 0; i < n; i++, k += 3) {
      q[k] = p[k]; q[k + 1] = p[k + 1]; q[k + 2] = p[k + 2];
      if (pin[i]) continue;
      v[k] *= damp; v[k + 1] = v[k + 1] * damp - g; v[k + 2] *= damp;
      p[k] += v[k] * dt; p[k + 1] += v[k + 1] * dt; p[k + 2] += v[k + 2] * dt;
    }
    let bx = 0, by = 0, bz = 0, wb = 0, r = 0, ox = 0, oy = 0, oz = 0;
    if (near) { bx = ox = ball.pos.x; by = oy = ball.pos.y; bz = oz = ball.pos.z; wb = 1 / ball.m; r = ball.r + 0.01; }
    let mx = 0;
    for (let it = 0; it < 3; it++) {
      for (let c = 0; c < ne; c++) {
        const ia = e[2 * c], ib = e[2 * c + 1], a = ia * 3, b = ib * 3, wa = pin[ia] ? 0 : wNode, wbn = pin[ib] ? 0 : wNode, ws = wa + wbn;
        if (!ws) continue;
        const dx = p[a] - p[b], dy = p[a + 1] - p[b + 1], dz = p[a + 2] - p[b + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz), C = d - l[c];
        if (C <= 0) continue;                    // cord goes slack, it never pushes
        if (C > mx) mx = C;
        const s = -C / ((ws + alpha) * d);
        p[a] += dx * s * wa; p[a + 1] += dy * s * wa; p[a + 2] += dz * s * wa;
        p[b] -= dx * s * wbn; p[b + 1] -= dy * s * wbn; p[b + 2] -= dz * s * wbn;
      }
      if (near) {
        // ball against the cords themselves, so it cannot squeeze between two knots
        for (let c = 0; c < ne; c++) {
          const ia = e[2 * c], ib = e[2 * c + 1], a = ia * 3, b = ib * 3;
          const ax = p[a], bxx = p[b]; if ((ax - bx > r && bxx - bx > r) || (ax - bx < -r && bxx - bx < -r)) continue;
          const ay = p[a + 1], byy = p[b + 1]; if ((ay - by > r && byy - by > r) || (ay - by < -r && byy - by < -r)) continue;
          const az = p[a + 2], bzz = p[b + 2]; if ((az - bz > r && bzz - bz > r) || (az - bz < -r && bzz - bz < -r)) continue;
          const ex = bxx - ax, ey = byy - ay, ez = bzz - az, el = ex * ex + ey * ey + ez * ez;
          let t = el > 1e-9 ? ((bx - ax) * ex + (by - ay) * ey + (bz - az) * ez) / el : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
          const dx = ax + ex * t - bx, dy = ay + ey * t - by, dz = az + ez * t - bz, d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= r * r || d2 < 1e-10) continue;
          const wa = pin[ia] ? 0 : wNode, wc = pin[ib] ? 0 : wNode, u = 1 - t, d = Math.sqrt(d2);
          const s = (r - d) / (d * (wa * u * u + wc * t * t + wb)), sa = s * wa * u, sc = s * wc * t, sb = s * wb;
          p[a] += dx * sa; p[a + 1] += dy * sa; p[a + 2] += dz * sa; p[b] += dx * sc; p[b + 1] += dy * sc; p[b + 2] += dz * sc;
          bx -= dx * sb; by -= dy * sb; bz -= dz * sb; this.touching++;
        }
      }
    }
    this.maxStretch = mx;
    const inv = 1 / dt; let vm = 0;
    for (let i = 0, k = 0; i < n; i++, k += 3) {
      if (pin[i]) continue;
      if (p[k + 1] < 0.01) p[k + 1] = 0.01;
      v[k] = (p[k] - q[k]) * inv; v[k + 1] = (p[k + 1] - q[k + 1]) * inv; v[k + 2] = (p[k + 2] - q[k + 2]) * inv;
      const s = Math.abs(v[k]) + Math.abs(v[k + 1]) + Math.abs(v[k + 2]); if (s > vm) vm = s;
    }
    if (vm > 0.25) this.awake = Math.max(this.awake, 0.4);
    if (near && this.touching) {
      const dvx = (bx - ox) * inv, dvy = (by - oy) * inv, dvz = (bz - oz) * inv;
      ball.pos.x = bx; ball.pos.y = by; ball.pos.z = bz;
      ball.vel.x += dvx; ball.vel.y += dvy; ball.vel.z += dvz;
      const f = Math.exp(-5.5 * dt); ball.vel.x *= f; ball.vel.z *= f; ball.w.x *= f; ball.w.y *= f; ball.w.z *= f;
      return Math.hypot(dvx, dvy, dvz);
    }
    return 0;
  }
}
