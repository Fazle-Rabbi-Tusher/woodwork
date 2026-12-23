// Chooses the picture's internal resolution from the frame times: fewer pixels when the graphics chip falls behind, never a slower game.
import { clamp, damp } from '../core/math.js';

const AIM = 1 / 60, SLOW = 1 / 46, FAST = 1 / 57, FLOOR = 0.5;
export class Pace {
  constructor() { this.wait = 60; this.reset(); }
  reset(scale = 1) { this.scale = clamp(scale, FLOOR, 1); this.fps = 60; this.ms = AIM; this.slow = this.fast = this.good = this.rest = 0; this.was = null; this.spent = false; }
  /** One frame took dt seconds. Returns true when the resolution should change. */
  step(dt) {
    if (dt > 0.25) return false;      // back from another tab, not a slow frame
    const late = dt > SLOW; this.fps = damp(this.fps, 1 / Math.max(dt, 1e-3), 1.5, dt); this.ms = damp(this.ms, dt, 3, dt); this.rest -= dt; this.good = late ? 0 : this.good + dt; this.slow = late ? this.slow + dt : Math.max(0, this.slow - dt * 2); this.fast = dt < FAST ? this.fast + dt : 0;
    if (this.good > 3) this.was = null;
    if (this.slow > 0.9 && this.rest <= 0) {
      const ms = this.ms, w = (this.was ||= { ms, scale: this.scale, n: 0 }); this.ms = AIM; this.slow = 0; this.fast = -20;
      // Two steps down and no quicker: a battery saver holds the screen at 30, or the processor is the slow part. Give the sharpness back.
      if (w.n > 1 && ms > w.ms * 0.88) { const back = this.scale !== w.scale; this.scale = w.scale; this.was = null; this.rest = this.wait; this.wait *= 4; return back; }
      w.n++; if (this.scale <= FLOOR) { this.spent = w.n > 1; return false; }
      this.scale = Math.max(FLOOR, this.scale * clamp(Math.sqrt(AIM / ms), 0.7, 0.9)); return true;
    }
    if (this.fast > 12 && this.scale < 1) { this.scale = Math.min(1, this.scale * 1.08); this.fast = 0; return true; }
    return false;
  }
}
