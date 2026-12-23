import { FIELD, GOAL, PHY } from '../config.js';
import { Ball } from './ball.js';
import { Net } from './net.js';
import { Rigid } from './rigid.js';

/** Posts, crossbar and the light rear frame, as capsules. */
export function goalFrame(side) {
  const x = FIELD.hx * side, { hw, h, depth, topDepth, post } = GOAL, s = side, t = 0.028;
  const c = (ax, ay, az, bx, by, bz, r, main) => ({ a: { x: ax, y: ay, z: az }, b: { x: bx, y: by, z: bz }, r, main });
  return [
    c(x, 0, -hw, x, h, -hw, post, true), c(x, 0, hw, x, h, hw, post, true), c(x, h, -hw, x, h, hw, post, true),
    c(x, h, -hw, x + s * topDepth, h, -hw, t), c(x, h, hw, x + s * topDepth, h, hw, t), c(x + s * topDepth, h, -hw, x + s * topDepth, h, hw, t),
    c(x + s * topDepth, h, -hw, x + s * depth, 0.03, -hw, t), c(x + s * topDepth, h, hw, x + s * depth, 0.03, hw, t), c(x + s * depth, 0.03, -hw, x + s * depth, 0.03, hw, t),
  ];
}
/** The ruler boards: two long sides, four chamfered corners and two short pieces beside each goal. */
export function makeBoards() {
  const { hx, hz, cut, boardH: h, boardT: ht } = FIELD, gz = GOAL.hw + 0.12, L = [];
  const seg = (ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l, nx = -uz, nz = ux, mx = (ax + bx) / 2, mz = (az + bz) / 2, o = nx * mx + nz * mz > 0 ? 1 : -1; L.push({ cx: mx + nx * ht * o, cz: mz + nz * ht * o, ux, uz, hl: l / 2, ht, h, nx: -nx * o, nz: -nz * o }); };
  for (const s of [-1, 1]) {
    seg(-(hx - cut), s * hz, hx - cut, s * hz);
    for (const g of [-1, 1]) { seg(g * (hx - cut), s * hz, g * hx, s * (hz - cut)); seg(g * hx, s * (hz - cut), g * hx, s * gz); }
  }
  return L;
}
export const BOARDS = makeBoards();
/** Signed distance to the boards from inside (positive = still on the pitch); n points back in. */
export function edge(x, z, out = {}) {
  const { hx, hz, cut } = FIELD, ax = Math.abs(x), az = Math.abs(z), sx = x < 0 ? -1 : 1, sz = z < 0 ? -1 : 1;
  let d = hx - ax; out.nx = -sx; out.nz = 0; if (hz - az < d) { d = hz - az; out.nx = 0; out.nz = -sz; }
  const c = (hx + hz - cut - ax - az) * Math.SQRT1_2; if (c < d) { d = c; out.nx = -sx * Math.SQRT1_2; out.nz = -sz * Math.SQRT1_2; }
  out.d = d; return out;
}

export class World {
  constructor() {
    this.ball = new Ball(); this.nets = [new Net(-FIELD.hx, -1), new Net(FIELD.hx, 1)]; this.frames = [goalFrame(-1), goalFrame(1)];
    this.boards = BOARDS; this.rigid = new Rigid(); this.rigid.boards = BOARDS; this.rigid.posts = [...this.frames[0], ...this.frames[1]].filter((c) => c.main);
    this.limbs = null;                          // (dt, alpha) => void : animated limbs against the ball
    this.onPost = this.onNet = this.onBoard = this.onProp = this.onLine = null; this.was = { x: 0, y: 0, z: 0 }; this.netCool = 0; this.shake = [0, 0]; this.frozen = false;
    this.bounds = { x: FIELD.hx + 9, zn: -(FIELD.hz + 7), zp: FIELD.hz + 6 };
  }
  /** About 240 steps a second. The whole of dt is always used up, so slow motion stays as smooth as full speed. */
  step(dt) {
    const n = Math.max(1, Math.ceil(dt * 240 - 1e-3)), h = dt / n;
    for (let i = 1; i <= n; i++) this.sub(h, i / n);
    for (let i = 0; i < 2; i++) this.shake[i] *= Math.exp(-7 * dt);
  }
  sub(h, alpha = 1) {
    if (!this.frozen) this.ballStep(h, alpha); else this.ball.jumped = true;
    if (this.rigid.bodies.length) { this.rigid.step(h); if (!this.frozen) { const j = this.rigid.ball(this.ball); if (j > 0.8) { this.ball.hit('prop', j, this.ball.n.x, this.ball.n.y, this.ball.n.z); if (this.onProp) this.onProp(this.rigid.ballHit, j); } } }
  }
  ballStep(h, alpha) {
    const b = this.ball;
    if (b.speed > 11 && (this.nets[0].near(b) || this.nets[1].near(b)) && !this._split) {   // finer steps while a hard shot meets the net
      this._split = true; for (let i = 0; i < 3; i++) this.ballStep(h / 3, alpha); this._split = false; return;
    }
    const k = Math.max(1, Math.ceil((b.speed * h) / 0.045)), hh = h / k;
    for (let i = 0; i < k; i++) { b.step(hh); this.solids(b); this.line(b); }
    if (this.limbs) this.limbs(h, alpha);
    this.netCool -= h;
    for (const net of this.nets) { const j = net.step(h, b); if (j > 1.2 && this.onNet && this.netCool <= 0) { this.netCool = 0.35; this.onNet(net, j); } }
  }
  /** The linesman. Speaks up only when the whole ball crosses the goal line from the pitch side, between the posts and under the bar:
   *  a ball that drops behind the net, squeezes in from the side or is thrown back from the stands is no goal, wherever it lies. */
  line(b) {
    const p = b.pos, w = this.was, L = FIELD.hx + b.r, s = p.x < 0 ? -1 : 1, from = w.x * s, to = p.x * s;
    if (!b.jumped && from <= L && to > L) { const k = (L - from) / (to - from), y = w.y + (p.y - w.y) * k, z = w.z + (p.z - w.z) * k; if (this.onLine && y < GOAL.h && Math.abs(z) < GOAL.hw) this.onLine(s, y, z); }
    b.jumped = false; w.x = p.x; w.y = p.y; w.z = p.z;
  }
  solids(b) {
    const p = b.pos, ax = Math.abs(p.x), r = b.r;
    if (ax > FIELD.hx - 0.6 && ax < FIELD.hx + GOAL.depth + 0.6 && Math.abs(p.z) < GOAL.hw + 0.6) {
      const s = p.x > 0 ? 1 : 0;
      for (const c of this.frames[s]) {
        const j = b.collideCapsule(c.a, c.b, c.r, c.main ? PHY.postE * Math.min(1, b.S.bounce) : 0.15, PHY.postMu);
        if (j > 0.8) { b.hit(c.main ? 'post' : 'frame', j / 1.7, b.n.x, b.n.y, b.n.z); this.shake[s] = Math.min(1, this.shake[s] + (j * b.m) / 9); if (c.main && this.onPost) this.onPost(j / 1.7, p, c); }
      }
    }
    if (p.y < FIELD.boardH + r && (ax > FIELD.hx - FIELD.cut - 0.3 || Math.abs(p.z) > FIELD.hz - 0.3)) for (const B of this.boards) {
      const j = b.collideBoard(B, PHY.boardE * Math.min(1.1, b.S.bounce), PHY.boardMu); if (j > 0.7) { b.hit('board', j / 1.7, b.n.x, b.n.y, b.n.z); if (this.onBoard) this.onBoard(j / 1.7, p, B); }
    }
    const B = this.bounds;
    if (p.x > B.x) b.contact(-1, 0, 0, p.x - B.x, 0.3, 0.5); else if (p.x < -B.x) b.contact(1, 0, 0, -B.x - p.x, 0.3, 0.5);
    if (p.z < B.zn) b.contact(0, 0, 1, B.zn - p.z, 0.3, 0.5); else if (p.z > B.zp) b.contact(0, 0, -1, p.z - B.zp, 0.3, 0.5);
  }
}
