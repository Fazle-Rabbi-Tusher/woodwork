import { PHY } from '../config.js';
import { clamp, lerp } from '../core/math.js';

/** Drag coefficient at speed s: it drops once the air behind the ball turns turbulent (the drag crisis). */
export const drag = (S, s) => { const t = clamp((s - S.critical + 3) / 6); return lerp(S.cdLow, S.cdHigh, t * t * (3 - 2 * t)); };
/** Quadratic drag + Magnus lift for a ball spec. Writes acceleration into out. */
export function aero(S, vx, vy, vz, wx, wy, wz, out) {
  const s = Math.sqrt(vx * vx + vy * vy + vz * vz);
  if (s < 1e-4) { out.x = 0; out.y = 0; out.z = 0; return out; }
  const q = (0.5 * PHY.air * Math.PI * S.r * S.r) / S.m;
  const kd = -q * drag(S, s) * s;
  const lx = wy * vz - wz * vy, ly = wz * vx - wx * vz, lz = wx * vy - wy * vx;   // lift direction is w x v
  const ll = Math.sqrt(lx * lx + ly * ly + lz * lz);
  let kl = 0;
  if (ll > 1e-5) { const cl = Math.min(S.liftMax, (S.lift * ll * S.r) / (s * s)); kl = (q * cl * s * s) / ll; }
  out.x = kd * vx + kl * lx; out.y = kd * vy + kl * ly; out.z = kd * vz + kl * lz;
  return out;
}
const _a = { x: 0, y: 0, z: 0 };

export class Ball {
  constructor(spec = PHY.ball) {
    this.pos = { x: 0, y: 0, z: 0 }; this.vel = { x: 0, y: 0, z: 0 }; this.w = { x: 0, y: 0, z: 0 }; this.q = { x: 0, y: 0, z: 0, w: 1 };
    this.j = { x: 0, y: 0, z: 0 };              // last contact impulse (N s), so whatever was hit can take the reaction
    this.n = { x: 0, y: 1, z: 0 };
    this.onContact = null; this.jumped = true; this.grounded = true; this.airTime = 0; this.squash = 0; this.squashDir = { x: 0, y: 1, z: 0 };
    this.setSpec(spec); this.pos.y = this.r;
  }
  setSpec(S) { this.S = S; this.r = S.r; this.m = S.m; this.I = (2 / 3) * S.m * S.r * S.r; this.pos.y = Math.max(this.pos.y, S.r); }
  get speed() { const v = this.vel; return Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z); }
  place(x, z, y = this.r) {
    this.jumped = true; this.pos.x = x; this.pos.y = y; this.pos.z = z; this.airTime = 0; this.squash = 0; this.grounded = y <= this.r + 1e-3;
    this.vel.x = this.vel.y = this.vel.z = 0; this.w.x = this.w.y = this.w.z = 0;
  }
  /** Impulse (N s) at an offset from the centre: changes both velocity and spin. */
  impulse(jx, jy, jz, ox = 0, oy = 0, oz = 0) {
    const v = this.vel, w = this.w, { m, I } = this;
    v.x += jx / m; v.y += jy / m; v.z += jz / m;
    w.x += (oy * jz - oz * jy) / I; w.y += (oz * jx - ox * jz) / I; w.z += (ox * jy - oy * jx) / I;
  }
  /** Contact with Coulomb friction; n points from the surface to the ball. Returns normal impulse / ball mass (m/s). */
  contact(nx, ny, nz, pen, e, mu, sx = 0, sy = 0, sz = 0, invMassOther = 0) {
    const p = this.pos, v = this.vel, w = this.w, { m, I, r, j } = this;
    p.x += nx * pen; p.y += ny * pen; p.z += nz * pen; j.x = j.y = j.z = 0;
    const rx = -nx * r, ry = -ny * r, rz = -nz * r;
    let cx = v.x + (w.y * rz - w.z * ry) - sx, cy = v.y + (w.z * rx - w.x * rz) - sy, cz = v.z + (w.x * ry - w.y * rx) - sz;
    const vn = cx * nx + cy * ny + cz * nz;
    if (vn >= 0) return 0;
    const im = 1 / m + invMassOther, jn = -(1 + Math.min(0.96, e)) * vn / im;
    cx -= nx * vn; cy -= ny * vn; cz -= nz * vn;
    const ct = Math.sqrt(cx * cx + cy * cy + cz * cz);
    let jx = nx * jn, jy = ny * jn, jz = nz * jn;
    if (ct > 1e-5) {                            // 1.5/m = r^2 / I for a hollow sphere: friction can at most stop the slip
      const jt = Math.min(mu * jn, ct / (im + 1.5 / m)) / ct;
      jx -= cx * jt; jy -= cy * jt; jz -= cz * jt;
    }
    v.x += jx / m; v.y += jy / m; v.z += jz / m;
    w.x += (ry * jz - rz * jy) / I; w.y += (rz * jx - rx * jz) / I; w.z += (rx * jy - ry * jx) / I;
    j.x = jx; j.y = jy; j.z = jz;
    return jn / m;
  }
  step(dt) {
    const p = this.pos, v = this.vel, w = this.w, { S, r, m, I } = this, F = PHY.surf, g = PHY.g;
    aero(S, v.x, v.y, v.z, w.x, w.y, w.z, _a);
    v.x += _a.x * dt; v.y += (_a.y - g) * dt; v.z += _a.z * dt;
    const sd = Math.exp(-PHY.spinDecay * dt); w.x *= sd; w.y *= sd; w.z *= sd;
    p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt;
    this.grounded = false;
    if (p.y <= r) {
      const hit = -v.y;
      if (hit > Math.max(0.35, 0.076 * g)) {
        const e = Math.min(0.94, lerp(F.e0, F.e1, clamp(hit / 13)) * S.bounce);
        this.contact(0, 1, 0, r - p.y, e, F.mu * S.grip);
        if (hit > 1.2) this.hit('ground', hit, 0, 1, 0);
      } else {
        // resting contact: the ground carries the weight, friction removes slip, the surface bleeds speed
        p.y = r; if (v.y < 0) v.y = 0; this.grounded = true;
        const ux = v.x + w.z * r, uz = v.z - w.x * r, us = Math.sqrt(ux * ux + uz * uz);
        if (us > 1e-4) {
          const j = Math.min(F.mu * S.grip * g * dt, us / 2.5) / us, k = (m * r) / I;
          v.x -= ux * j; v.z -= uz * j; w.x += uz * j * k; w.z -= ux * j * k;
        }
        const s = Math.sqrt(v.x * v.x + v.z * v.z);
        if (s > 1e-4) { const f = Math.max(0, s - (F.rollA * (g / 9.81) + F.rollB * s) * S.roll * dt) / s; v.x *= f; v.z *= f; w.x *= f; w.z *= f; } else { w.x *= 0.9; w.z *= 0.9; }
        w.y *= Math.exp(-1.8 * dt);
      }
    }
    this.airTime = this.grounded ? 0 : this.airTime + dt;
    const q = this.q, hx = w.x * dt * 0.5, hy = w.y * dt * 0.5, hz = w.z * dt * 0.5;
    const nx = q.x + hx * q.w + hy * q.z - hz * q.y, ny = q.y + hy * q.w + hz * q.x - hx * q.z, nz = q.z + hz * q.w + hx * q.y - hy * q.x, nw = q.w - hx * q.x - hy * q.y - hz * q.z;
    const l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + nw * nw); q.x = nx * l; q.y = ny * l; q.z = nz * l; q.w = nw * l;
    this.squash *= Math.exp(-16 * dt);
  }
  hit(kind, speed, nx, ny, nz) {
    const s = clamp(speed / 24, 0, 0.36);
    if (s > this.squash) { this.squash = s; this.squashDir.x = nx; this.squashDir.y = ny; this.squashDir.z = nz; }
    if (this.onContact) this.onContact(kind, speed, this.pos);
  }
  /** Capsule (segment a-b, radius cr), optionally moving with velocity sv. */
  collideCapsule(a, b, cr, e, mu, sv = null, invMassOther = 0) {
    const p = this.pos, abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z, d2 = abx * abx + aby * aby + abz * abz;
    const t = d2 > 1e-9 ? clamp(((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / d2) : 0;
    let nx = p.x - (a.x + abx * t), ny = p.y - (a.y + aby * t), nz = p.z - (a.z + abz * t);
    const d = Math.sqrt(nx * nx + ny * ny + nz * nz), min = this.r + cr;
    if (d >= min || d < 1e-6) return 0;
    nx /= d; ny /= d; nz /= d; this.n.x = nx; this.n.y = ny; this.n.z = nz;
    return sv ? this.contact(nx, ny, nz, min - d, e, mu, sv.x, sv.y, sv.z, invMassOther) : this.contact(nx, ny, nz, min - d, e, mu);
  }
  /** Upright board: a box centred (cx,cz), running along (ux,uz), half length hl, half thickness ht, height h. */
  collideBoard(B, e, mu) {
    const p = this.pos, r = this.r, dx = p.x - B.cx, dz = p.z - B.cz, s = dx * B.ux + dz * B.uz, t = -dx * B.uz + dz * B.ux;
    if (Math.abs(s) > B.hl + r || Math.abs(t) > B.ht + r || p.y > B.h + r) return 0;
    const cs = clamp(s, -B.hl, B.hl), ct = clamp(t, -B.ht, B.ht), cy = Math.min(p.y, B.h);
    let ns = s - cs, nt = t - ct, ny = p.y - cy, d = Math.sqrt(ns * ns + nt * nt + ny * ny), pen;
    if (d > 1e-6) { if (d >= r) return 0; ns /= d; nt /= d; ny /= d; pen = r - d; }
    else if (B.h - p.y < B.ht - Math.abs(t)) { ns = nt = 0; ny = 1; pen = B.h - p.y + r; }
    else { ns = ny = 0; nt = t < 0 ? -1 : 1; pen = B.ht - Math.abs(t) + r; }
    const nx = ns * B.ux - nt * B.uz, nz = ns * B.uz + nt * B.ux;
    this.n.x = nx; this.n.y = ny; this.n.z = nz;
    return this.contact(nx, ny, nz, pen, e, mu);
  }
}
