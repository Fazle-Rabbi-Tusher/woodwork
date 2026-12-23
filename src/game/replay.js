// Remembers the last seconds of play - every bone and the ball - so that a goal can be shown again from anywhere.
import { NP } from '../doll/skeleton.js';

const HZ = 60, LEN = HZ * 7, PD = NP * 7, BD = 13;
export class Recorder {
  constructor(n) { this.n = n; this.p = new Float32Array(LEN * n * PD); this.b = new Float32Array(LEN * BD); this.t = new Float64Array(LEN); this.head = -1; this.count = 0; this.marks = []; this.now = 0; }
  clear() { this.head = -1; this.count = 0; this.marks = []; }
  push(dt, players, ball) {
    this.now += dt; if (this.count && this.now - this.t[this.head] < 0.9 / HZ) return; const h = (this.head = (this.head + 1) % LEN); this.count = Math.min(LEN, this.count + 1); this.t[h] = this.now; for (let i = 0; i < this.n; i++) { const r = players[i].anim.rig, o = (h * this.n + i) * PD; this.p.set(r.p, o); this.p.set(r.q, o + NP * 3); } const B = ball; this.b.set([B.pos.x, B.pos.y, B.pos.z, B.q.x, B.q.y, B.q.z, B.q.w, B.vel.x, B.vel.y, B.vel.z, B.squash, B.squashDir.x, B.squashDir.y], h * BD);
  }
  /** Note a moment worth slowing down for. */
  mark(kind, x, y, z) { this.marks.push({ t: this.now, kind, x, y, z }); if (this.marks.length > 24) this.marks.shift(); }
  get start() { return this.count ? this.t[(this.head - this.count + 1 + LEN) % LEN] : 0; }
  get end() { return this.count ? this.t[this.head] : 0; }
  /** Write the frame at time t into rigs and a ball-like object, blended between two samples. */
  read(t, rigs, out) {
    if (!this.count) return; let i = 0, lo = 0, hi = this.count - 1; const at = (k) => (this.head - this.count + 1 + k + LEN * 2) % LEN; while (lo < hi) { i = (lo + hi + 1) >> 1; if (this.t[at(i)] <= t) lo = i; else hi = i - 1; } const a = at(lo), b = at(Math.min(this.count - 1, lo + 1)), ta = this.t[a], tb = this.t[b], f = tb > ta ? Math.min(1, Math.max(0, (t - ta) / (tb - ta))) : 0;
    for (let k = 0; k < this.n; k++) { const R = rigs[k], oa = (a * this.n + k) * PD, ob = (b * this.n + k) * PD, P = this.p; const jump = Math.hypot(P[oa] - P[ob], P[oa + 2] - P[ob + 2]) > 1.2, g = jump ? 0 : f; for (let j = 0; j < NP * 3; j++) R.p[j] = P[oa + j] + (P[ob + j] - P[oa + j]) * g; for (let j = 0; j < NP; j++) { const qa = oa + NP * 3 + j * 4, qb = ob + NP * 3 + j * 4; const d = P[qa] * P[qb] + P[qa + 1] * P[qb + 1] + P[qa + 2] * P[qb + 2] + P[qa + 3] * P[qb + 3], s = d < 0 ? -1 : 1; let l = 0; for (let c = 0; c < 4; c++) { const v = P[qa + c] + (P[qb + c] * s - P[qa + c]) * g; R.q[j * 4 + c] = v; l += v * v; } l = 1 / Math.sqrt(l); for (let c = 0; c < 4; c++) R.q[j * 4 + c] *= l; } }
    const B = this.b, oa = a * BD, ob = b * BD, jb = Math.hypot(B[oa] - B[ob], B[oa + 1] - B[ob + 1], B[oa + 2] - B[ob + 2]) > 1.6 ? 0 : f, L = (k) => B[oa + k] + (B[ob + k] - B[oa + k]) * jb; out.pos.x = L(0); out.pos.y = L(1); out.pos.z = L(2); const d = B[oa + 3] * B[ob + 3] + B[oa + 4] * B[ob + 4] + B[oa + 5] * B[ob + 5] + B[oa + 6] * B[ob + 6], s = d < 0 ? -1 : 1, q = [3, 4, 5, 6].map((c) => B[oa + c] + (B[ob + c] * s - B[oa + c]) * jb), l = 1 / Math.hypot(...q); out.q.x = q[0] * l; out.q.y = q[1] * l; out.q.z = q[2] * l; out.q.w = q[3] * l; out.vel.x = L(7); out.vel.y = L(8); out.vel.z = L(9); out.squash = L(10); out.squashDir.x = B[oa + 11]; out.squashDir.y = B[oa + 12]; out.squashDir.z = Math.sqrt(Math.max(0, 1 - B[oa + 11] ** 2 - B[oa + 12] ** 2));
  }
}
