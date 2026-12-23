// Keyboard, gamepads and touch, all reduced to the same small set of buttons.
import { clamp } from '../core/math.js';

export const ACTIONS = ['up', 'down', 'left', 'right', 'pass', 'shoot', 'through', 'lob', 'burst'];
export const LABEL = { up: 'Up', down: 'Down', left: 'Left', right: 'Right', pass: 'Pass / press', shoot: 'Shoot / poke', through: 'Through / slide', lob: 'Lob / switch', burst: 'Burst' };
export const DEFAULT_KEYS = {
  solo: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', pass: 'KeyS', shoot: 'KeyD', through: 'KeyW', lob: 'KeyA', burst: 'Space' },
  p1: { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', pass: 'KeyF', shoot: 'KeyG', through: 'KeyR', lob: 'KeyT', burst: 'ShiftLeft' },
  p2: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', pass: 'KeyK', shoot: 'KeyL', through: 'KeyO', lob: 'KeyI', burst: 'ShiftRight' },
};
const NAMES = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'R Shift', ControlLeft: 'Ctrl', ControlRight: 'R Ctrl', Enter: 'Enter', Escape: 'Esc', Tab: 'Tab', Backspace: '⌫', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Backslash: '\\', Backquote: '`' };
export const keyName = (c) => NAMES[c] || (c || '').replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ');
const PAD = { pass: 0, shoot: [1, 7], through: 3, lob: [2, 4], burst: [5, 6] };

export class Input {
  constructor(el) {
    this.down = new Set(); this.hit = new Set(); this.keys = JSON.parse(JSON.stringify(DEFAULT_KEYS)); this.touch = null; this.any = false; this.catch = null; this.lastKind = 'keys';
    addEventListener('keydown', (e) => { if (e.metaKey || e.ctrlKey || e.altKey) return; this.lastKind = 'keys'; this.typed = true; if (this.touch) this.touch.used = false; const c = e.code; if (this.catch) { e.preventDefault(); const f = this.catch; this.catch = null; f(c); return; } if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab', 'Slash', 'Quote'].includes(c) && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName || '')) e.preventDefault(); if (!e.repeat) { this.hit.add(c); this.any = true; this.onKey && this.onKey(c, e); } this.down.add(c); });
    addEventListener('keyup', (e) => this.down.delete(e.code)); addEventListener('blur', () => { this.down.clear(); this.onBlur && this.onBlur(); }); addEventListener('gamepadconnected', () => this.onPads && this.onPads()); addEventListener('gamepaddisconnected', () => this.onPads && this.onPads()); void el; this.prev = [];
  }
  pads() { let L = []; try { L = [...(navigator.getGamepads?.() || [])]; } catch { /* some frames forbid gamepads */ } return L.filter((p) => p && p.connected && p.mapping === 'standard'); }
  /** One reading for one set of controls. */
  read(set, pad, out) {
    const K = this.keys[set], d = (a) => this.down.has(K[a]); let x = (d('right') ? 1 : 0) - (d('left') ? 1 : 0), z = (d('down') ? 1 : 0) - (d('up') ? 1 : 0); const l = Math.hypot(x, z); if (l > 1) { x /= l; z /= l; } const B = {}; for (const a of ['pass', 'shoot', 'through', 'lob', 'burst']) B[a] = d(a);
    const p = pad !== null && pad !== undefined ? this.pads()[pad] : null; if (p) { const ax = p.axes[0], az = p.axes[1], m = Math.hypot(ax, az); if (m > 0.22) { const k = clamp((m - 0.22) / 0.62) / m; x = ax * k; z = az * k; this.lastKind = 'pad'; } const b = (i) => p.buttons[i]?.value > 0.4; if (b(12)) z = -1; if (b(13)) z = 1; if (b(14)) x = -1; if (b(15)) x = 1; for (const a in PAD) if ([].concat(PAD[a]).some(b)) { B[a] = true; this.lastKind = 'pad'; } }
    const t = this.touch; if (t && set !== 'p2') { if (Math.hypot(t.x, t.z) > 0.05) { x = t.x; z = t.z; } for (const a in t.b) if (t.b[a]) B[a] = true; if (t.used && this.lastKind !== 'pad') this.lastKind = 'touch'; }
    out.x = x; out.z = z; for (const a in B) { const o = out[a] || (out[a] = { held: false, pressed: false, released: false, t: 0 }); const quick = (this.hit.has(K[a]) || (set !== 'p2' && this.hit.has('touch-' + a))) && !o.held; o.pressed = (B[a] || quick) && !o.held; o.released = !B[a] && o.held; o.held = B[a] || quick; } return out;
  }
  /** Menu buttons from pads: returns the ones pressed this frame. */
  padMenu() { const r = []; this.pads().forEach((p, i) => { const now = [12, 13, 14, 15, 0, 1, 9].map((b) => p.buttons[b]?.pressed), a = p.axes; now[0] ||= a[1] < -0.6; now[1] ||= a[1] > 0.6; now[2] ||= a[0] < -0.6; now[3] ||= a[0] > 0.6; const was = this.prev[i] || []; ['up', 'down', 'left', 'right', 'ok', 'back', 'pause'].forEach((n, k) => { if (now[k] && !was[k]) { r.push(n); this.lastKind = 'pad'; } }); this.prev[i] = now; }); return r; }
  flush() { this.hit.clear(); this.any = false; }
}
