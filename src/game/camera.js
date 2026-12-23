// Camera work: the touchline view for playing, and a small director for goals, replays and menus.
import * as THREE from 'three';
import { FIELD, OUT } from '../config.js';
import { clamp, damp, lerp, noise2, smooth } from '../core/math.js';

const RAD = Math.PI / 360;      // of half an angle in degrees
export const VIEWS = { touch: { name: 'Touchline', y: 3.7, z: 14.8 + OUT.z, fov: 33.6, ty: 1.15, lim: 7.2 + OUT.x }, close: { name: 'Close', y: 3, z: 13.4 + OUT.z, fov: 30, ty: 1.15, lim: 8.6 + OUT.x }, rafter: { name: 'Rafter', y: 9.4, z: 18.4 + OUT.z, fov: 33, ty: 0.1, lim: 6 + OUT.x } };
export class Cam {
  constructor(stage) { this.st = stage; this.c = stage.camera; this.view = 'touch'; this.x = 0; this.zoom = 0; this.trauma = 0; this.t = 0; this.pos = new THREE.Vector3(0, 6, 20); this.look = new THREE.Vector3(); this.fov = 32; this.shot = null; this.cut = true; this.punch = 0; this.focus = 14; this.roll = 0; }
  shake(k) { if (!this.calm) this.trauma = Math.min(1, this.trauma + k); }
  /** Follow play from the touchline: leads the ball, breathes with its height, never leaves the pitch. With buttons on the glass (`pad`) it looks further right, so that the goal there is not behind them; a narrow picture travels until the goal is in it. In a trick shot it also keeps what has to be hit (`toward`) in the picture. */
  play(dt, b, v, me) {
    const V = VIEWS[this.view], wide = clamp((this.c.aspect - 1.2) / 0.6), lead = clamp(v.x * 0.16, -1.6, 1.6), pad = this.pad ? wide : 0, half = Math.tan(this.c.fov * RAD) * this.c.aspect * V.z, lim = Math.max(V.lim, FIELD.hx + 2.4 - half), at = (me ? lerp(b.x, me.x, 0.22) : b.x) + lead, want = clamp((this.pad && this.toward !== undefined ? Math.min(lerp(at, this.toward, 0.5), at + half * (0.55 - 0.18 * wide)) : at) + pad, -lim, lim + 3.4 * pad); this.x = this.cut ? want : damp(this.x, want, 3.1, dt); const far = smooth(-1, -FIELD.hz, b.z), up = clamp(b.y - 1.2, 0, 4); this.zoom = this.cut ? far : damp(this.zoom, far, 1.8, dt); this.up = this.cut ? up : damp(this.up || 0, up, 3, dt);
    const fov = V.fov + (1 - wide) * clamp((this.c.aspect - 0.6) / 0.6) * 9 - this.zoom * 2.6 + this.up * 1.6 - this.punch * 2.2; this.set(this.x * 0.94, V.y + this.up * 0.12, V.z - this.zoom * 0.8, this.x, V.ty + this.up * 0.3 - this.zoom * 0.08, 0, fov, Math.hypot(V.y - 0.8, V.z - this.zoom * 0.8 - b.z)); this.punch = damp(this.punch, 0, 7, dt);
  }
  set(x, y, z, tx, ty, tz, fov, focus) { this.pos.set(x, y, z); this.look.set(tx, ty, tz); this.fov = fov; this.want = focus ?? this.pos.distanceTo(this.look); }
  /** Ease towards a framing instead of cutting to it. */
  ease(k, dt, x, y, z, tx, ty, tz, fov, focus) { if (this.cut) return this.set(x, y, z, tx, ty, tz, fov, focus); const f = 1 - Math.exp(-k * dt); this.pos.x += (x - this.pos.x) * f; this.pos.y += (y - this.pos.y) * f; this.pos.z += (z - this.pos.z) * f; this.look.x += (tx - this.look.x) * f; this.look.y += (ty - this.look.y) * f; this.look.z += (tz - this.look.z) * f; this.fov += (fov - this.fov) * f; this.want = focus ?? this.pos.distanceTo(this.look); }
  apply(dt) {
    this.t += dt; this.trauma = Math.max(0, this.trauma - dt * 1.7); const c = this.c, k = this.trauma * this.trauma, n = (i) => noise2(this.t * 22, i * 17.3) * 2 - 1; c.position.copy(this.pos); c.position.x += n(1) * k * 0.28; c.position.y += n(2) * k * 0.22; c.lookAt(this.look.x + n(3) * k * 0.24, this.look.y + n(4) * k * 0.2, this.look.z); c.rotateZ(this.roll + n(5) * k * 0.02); const f = c.aspect < 1.45 ? 2 * Math.atan(Math.tan(this.fov * RAD) * Math.min(1.45 / c.aspect, 2.1)) / (2 * RAD) : this.fov; if (Math.abs(c.fov - f) > 1e-3) { c.fov = f; c.updateProjectionMatrix(); }
    this.focus = this.cut ? this.want : damp(this.focus, this.want, 6, dt); this.st.focus = this.focus; this.cut = false;
  }
}
