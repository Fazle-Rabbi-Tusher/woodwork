// Builds one doll: turned wooden parts, a hand-painted kit and headgear, merged into a single mesh that follows 15 bones.
import * as THREE from 'three';
import { DETAIL, Geo, KIND, mat } from '../render/geo.js';
import { G, WOOD_GLSL, patch, patchDepth } from '../render/materials.js';
import { canvas, tex, EYES, MOUTH, BROW } from '../render/textures.js';
import { NP, P } from './skeleton.js';
import { CAST, TEAMS, WOODS } from './cast.js';
import { TAU, clamp, damp, rng } from '../core/math.js';

// atlas regions in pixels: [x, y, w, h]
const S = 1024, REG = { chest: [0, 0, 1024, 420], pelvis: [0, 430, 500, 120], shorts: [520, 430, 240, 150], sleeve: [780, 430, 240, 120], sock: [0, 560, 240, 190], boot: [260, 590, 330, 160], glove: [610, 600, 130, 130], collar: [760, 600, 260, 60], head: [0, 770, 760, 250], bare: [790, 780, 200, 200] };
const rect = (n) => { const [x, y, w, h] = REG[n]; return [x / S, 1 - (y + h) / S, w / S, h / S]; };

function paintKit(team, c) {
  const [cv, g] = canvas(S, S), r = rng(c.num * 97 + c.name.length), base = c.shirt || team.color, deep = c.shirtDeep || team.deep, trim = team.trim;
  const area = (n, f) => { const [x, y, w, h] = REG[n]; g.save(); g.beginPath(); g.rect(x - 4, y - 4, w + 8, h + 8); g.clip(); g.translate(x, y); f(w, h); g.restore(); };
  const fill = (w, h, col) => { g.fillStyle = col; g.fillRect(-6, -6, w + 12, h + 12); };
  const brush = (w, h, n = 90, a = 0.07) => { for (let i = 0; i < n; i++) { g.strokeStyle = r() < 0.5 ? `rgba(255,250,235,${a * r()})` : `rgba(20,8,10,${a * r()})`; g.lineWidth = r.range(4, 22); const x = r() * w, y = r() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + r.range(-8, 8), y + r.range(30, 160)); g.stroke(); } };
  const wob = (y, w, amp = 1.6) => { g.beginPath(); for (let x = -8; x <= w + 8; x += 12) g.lineTo(x, y + Math.sin(x * 0.05 + y) * amp + r.range(-0.8, 0.8)); };
  const line = (y, w, lw, col) => { g.strokeStyle = col; g.lineWidth = lw; wob(y, w); g.stroke(); };
  area('chest', (w, h) => {
    fill(w, h, base);
    if (c.keeper) { g.fillStyle = deep; for (const cx of [w * 0.5, 0, w]) { g.beginPath(); g.moveTo(cx - 170, h * 0.2); g.lineTo(cx, h * 0.5); g.lineTo(cx + 170, h * 0.2); g.lineTo(cx + 170, h * 0.34); g.lineTo(cx, h * 0.64); g.lineTo(cx - 170, h * 0.34); g.fill(); } } else if (team.style === 'hoop') { line(h * 0.47, w, 92, trim); line(h * 0.31, w, 12, trim); line(h * 0.63, w, 12, trim); } else for (const [x0, x1] of [[w * 0.31, w * 0.69], [w * 0.81, w * 1.19], [-w * 0.19, w * 0.19]]) { g.strokeStyle = trim; g.lineWidth = 70; g.beginPath(); g.moveTo(x0, h * 0.02); g.lineTo(x1, h * 0.98); g.stroke(); g.strokeStyle = deep; g.lineWidth = 8; for (const o of [-50, 50]) { g.beginPath(); g.moveTo(x0 + o, 0); g.lineTo(x1 + o, h); g.stroke(); } }
    brush(w, h); g.font = `400 190px "Alfa Slab One"`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    const num = (x, y, k) => { g.save(); g.translate(x, y); g.scale(k * 0.92, k); g.lineWidth = 26; g.strokeStyle = c.keeper ? deep : team.style === 'hoop' ? team.deep : deep; g.strokeText(c.num, 0, 0); g.fillStyle = c.keeper ? '#fff4dc' : trim; g.fillText(c.num, 0, 0); g.restore(); };
    num(0, h * 0.5, 1.12); num(w, h * 0.5, 1.12); num(w * 0.5, h * 0.52, 0.72); line(h - 8, w, 18, deep);
  });
  area('pelvis', (w, h) => { fill(w, h, c.keeper ? deep : team.shorts); brush(w, h, 40, 0.05); line(14, w, 16, c.keeper ? trim : team.shortsTrim); });
  area('shorts', (w, h) => { const s = c.keeper ? deep : team.shorts, t = c.keeper ? base : team.shortsTrim; fill(w, h, s); g.fillStyle = t; g.fillRect(w * 0.7, -6, 26, h + 12); g.fillRect(w * 0.2, -6, 26, h + 12); brush(w, h, 40, 0.05); line(h - 8, w, 14, t); });
  area('sleeve', (w, h) => { fill(w, h, base); brush(w, h, 40); line(h - 14, w, 24, trim); });
  area('sock', (w, h) => { fill(w, h, c.keeper ? base : team.socks); brush(w, h, 40); line(26, w, 18, trim); line(58, w, 18, trim); });
  area('boot', (w, h) => { fill(w, h, c.boots); brush(w, h, 60, 0.09); g.fillStyle = '#2a201d'; g.fillRect(-6, -6, w * 0.09, h + 12); g.fillRect(w * 0.91, -6, w * 0.2, h + 12); g.strokeStyle = 'rgba(42,24,20,.75)'; g.lineWidth = 5; for (let i = 0; i < 4; i++) { const y = h * (0.42 + i * 0.075); g.beginPath(); g.moveTo(w * 0.41, y); g.lineTo(w * 0.59, y + 6); g.stroke(); } });
  area('glove', (w, h) => { fill(w, h, c.gloves || trim); brush(w, h, 20); });
  area('collar', (w, h) => { fill(w, h, trim); brush(w, h, 16, 0.05); });
  area('head', (w, h) => { for (const s of [-1, 1]) { const x = w * 0.5 + s * 78, y = h * 0.565, q = g.createRadialGradient(x, y, 3, x, y, 27); q.addColorStop(0, 'rgba(222,84,62,.72)'); q.addColorStop(0.72, 'rgba(222,84,62,.5)'); q.addColorStop(1, 'rgba(222,84,62,0)'); g.fillStyle = q; g.beginPath(); g.arc(x, y, 28, 0, TAU); g.fill(); if (c.freckles) { g.fillStyle = 'rgba(120,58,32,.75)'; for (const [a, b] of [[-34, -8], [-26, 5], [-40, 8]]) { g.beginPath(); g.arc(w * 0.5 + s * (78 + a), y + b, 3, 0, TAU); g.fill(); } } } });
  return tex(cv, { aniso: 8 });
}

// ---- headgear: each builder adds to the head bone. y = 0.386 is the crown of the skull, eyes sit near y = 0.205 ----
const H = P.head, FIB = KIND.fibre;
const skull = (y) => { const s = clamp((y - 0.2) / 0.186, -1, 1); return 0.192 * Math.pow(Math.sqrt(1 - s * s), 0.86); };
const GEAR = {
  acorn(b) {
    const m = mat(0, 0.008, -0.012, -0.13); b.lathe([[0.12, 0.262], [0.196, 0.262], [0.213, 0.276], [0.215, 0.295], [0.206, 0.33], [0.172, 0.374], [0.118, 0.406], [0.05, 0.422], [0, 0.425]], { bone: H, color: '#7a4a26', m, seg: 28 });
    for (let k = 0; k < 7; k++) { const y = 0.283 + k * 0.021, n = [24, 23, 21, 18, 14, 10, 6][k], R = [0.213, 0.212, 0.202, 0.184, 0.158, 0.12, 0.074][k]; for (let i = 0; i < n; i++) { const a = ((i + (k % 2) * 0.5) / n) * TAU, t = 0.15 + k * 0.19; b.ball(0.026 - k * 0.0012, { bone: H, color: k % 2 ? '#8a5730' : '#94602f', rows: 5, seg: 7, m: m.clone().multiply(mat(Math.sin(a) * R, y + k * 0.002, Math.cos(a) * R, 0, a, 0)).multiply(mat(0, 0, 0, -t, 0, 0, 1, 1.15, 0.5)) }); } }
    b.tube([[0, 0.415, 0], [0.004, 0.45, 0], [0.014, 0.485, -0.004], [0.034, 0.512, -0.008]], (t) => 0.02 - t * 0.004, { bone: H, color: '#5a3519', m, seg: 9 }); b.ball(0.017, { bone: H, color: '#6a4122', m: m.clone().multiply(mat(0.035, 0.514, -0.008)), rows: 5, seg: 9 });
  },
  twine(b) {
    const C1 = '#d8b273', C2 = '#c99d5c', m = mat(0, 0.2, 0, -0.42);
    for (let k = 0; k < 9; k++) { const y = 0.015 + k * 0.0225, R = Math.sqrt(Math.max(0, 0.196 ** 2 - y * y)); const pts = []; for (let i = 0; i <= 26; i++) { const a = (i / 26) * TAU; pts.push([Math.sin(a) * R, y, Math.cos(a) * R]); } b.tube(pts, 0.0142, { bone: H, kind: FIB, color: k % 2 ? C1 : C2, m, seg: 6, up: [0, 1, 0] }); } b.ball(0.03, { bone: H, kind: FIB, color: C1, m: m.clone().multiply(mat(0, 0.203, 0, 0, 0, 0, 1, 0.55, 1)), rows: 6, seg: 12 });
    for (const s of [-1, 1]) for (let k = 0; k < 9; k++) { const y = 0.19 - k * 0.033, w = 0.036 - k * 0.0013, x = s * (0.196 + Math.sin(k * 0.45) * 0.012 + (k % 2 ? 0.009 : -0.009)); if (k === 7) b.lathe([[0.02, -0.013], [0.031, -0.011], [0.031, 0.011], [0.02, 0.013]], { bone: H, color: '#2d6fc4', m: mat(s * 0.2, y + 0.006, -0.035), seg: 10, sway: 0.75 }); b.ball(k > 7 ? 0.026 : w, { bone: H, kind: FIB, color: k % 2 ? C1 : C2, rows: 6, seg: 9, sway: (k + 1) / 10, m: mat(x, y, -0.035, 0, 0, s * (k % 2 ? 0.5 : -0.5), 0.82, 1.05, 0.9) }); }
    for (let i = -3; i <= 3; i++) b.tube([[i * 0.03, 0.375, 0.09], [i * 0.036, 0.335, 0.158], [i * 0.039, 0.3 + Math.abs(i) * 0.002, 0.184]], (t) => 0.017 - t * 0.004, { bone: H, kind: FIB, color: i % 2 ? C1 : C2, seg: 6 });
  },
  bristle(b) {
    const arc = (a, r) => [0, 0.2 + Math.cos(a) * r, Math.sin(a) * r * 0.98], r = rng(4), pts = []; for (let i = 0; i <= 14; i++) pts.push(arc(0.86 - (i / 14) * 2.45, 0.197));
    b.tube(pts, 0.043, { bone: H, kind: KIND.metal, color: '#d9b45c', flat: 0.42, seg: 12, up: [0, 0, 1] });
    for (let i = 0; i < 230; i++) { const a = 0.8 - r() * 2.34, x = r.range(-0.03, 0.03), L = (0.135 + 0.06 * Math.sin((0.8 - a) * 1.3)) * r.range(0.88, 1.06), lean = -0.28 + r.range(-0.1, 0.1), p = arc(a, 0.196), q = [x * 1.9 + r.range(-0.008, 0.008), 0.2 + Math.cos(a + lean * 0.45) * (0.196 + L), Math.sin(a + lean * 0.45) * (0.196 + L)], md = [x * 1.25, (p[1] + q[1]) / 2 + 0.004, (p[2] + q[2]) / 2]; b.tube([[x, p[1], p[2]], md, q], (t) => 0.0062 - t * 0.0042, { bone: H, kind: FIB, color: r() < 0.5 ? '#e2742a' : r() < 0.6 ? '#f0962f' : '#c65a1e', seg: 4, sway: (v, t) => t * 0.35 }); }
  },
  nutshell(b) {
    const r = rng(8), w = Array.from({ length: 14 }, () => [r.range(0, 6), r.range(8, 30), r.range(2, 9), r.range(0.002, 0.0048)]), m = mat(0, 0.012, -0.014, -0.2);
    b.lathe([[0.17, 0.262], [0.205, 0.258], [0.222, 0.268], [0.226, 0.29], [0.222, 0.325], [0.2, 0.368], [0.158, 0.408], [0.1, 0.434], [0.045, 0.445], [0, 0.447]], { bone: H, color: '#b98547', m, seg: 64, wobble: (a, y, R) => { let k = 0; for (const q of w) k += q[3] * Math.sin(a * q[2] + q[0] + y * q[1] * 3); const s = Math.abs(Math.sin(a)); return R + (R > 0.03 ? k : 0) + (s < 0.16 ? (0.16 - s) * 0.07 : 0); } });
    b.tube([[-0.2, 0.235, 0.05], [-0.165, 0.12, 0.095], [-0.075, 0.035, 0.145], [0, 0.017, 0.155], [0.075, 0.035, 0.145], [0.165, 0.12, 0.095], [0.2, 0.235, 0.05]], 0.0085, { bone: H, color: '#4a2f22', seg: 6 });
  },
  shaver(b) {
    const r = rng(23), curl = (x, y, z, dx, dy, dz, len, R, sw, turns) => { const D = Math.hypot(dx, dy, dz), T = [dx / D, dy / D, dz / D], u = Math.abs(T[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]; let A = [T[1] * u[2] - T[2] * u[1], T[2] * u[0] - T[0] * u[2], T[0] * u[1] - T[1] * u[0]]; const l = Math.hypot(...A); A = A.map((q) => q / l); const B = [T[1] * A[2] - T[2] * A[1], T[2] * A[0] - T[0] * A[2], T[0] * A[1] - T[1] * A[0]], rows = [], n = Math.round(turns * 13 * (DETAIL.k < 1 ? 0.55 : 1)), w = (len / turns) * 0.34, ph = r() * 6, col = r() < 0.4 ? '#fbe3b4' : r() < 0.5 ? '#efcb90' : '#e2b675';
      for (let i = 0; i <= n; i++) { const t = i / n, a = ph + t * turns * TAU, rr = R * (0.55 + 0.45 * Math.min(1, t * 4)) * (1 - 0.3 * t * t), c = Math.cos(a) * rr, s2 = Math.sin(a) * rr, h = t * len, W = w * (1 - 0.55 * t * t) * Math.min(1, 0.3 + t * 6), g = (o, k) => { const q = 1 + k / rr; return [x + T[0] * (h + o) + (A[0] * c + B[0] * s2) * q, y + T[1] * (h + o) + (A[1] * c + B[1] * s2) * q, z + T[2] * (h + o) + (A[2] * c + B[2] * s2) * q]; }; rows.push([g(-W, 0), g(W, 0), g(W, 0.0025), g(-W, 0.0025), g(-W, 0)]); }
      b.grid(rows, { bone: H, kind: KIND.wood, color: col, sway: (v, t) => t * sw }); b.grid(rows, { bone: H, kind: KIND.wood, color: col, sway: (v, t) => t * sw, flip: true }); };
    b.lathe([[0.186, 0.262], [0.199, 0.272], [0.197, 0.31], [0.168, 0.362], [0.1, 0.395], [0, 0.404]], { bone: H, kind: KIND.wood, color: '#e8bf82', m: mat(0, 0.004, -0.014, -0.2) });
    for (let i = 0; i < 11; i++) { const a = 0.95 + (i / 10) * (TAU - 1.9), y = 0.335, s = skull(y); curl(Math.sin(a) * s, y, Math.cos(a) * s, Math.sin(a) * 0.55, -1, Math.cos(a) * 0.55, 0.19 + r() * 0.03, 0.036, 0.75, 3.6); }
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + 0.3, y = 0.378, s = skull(y); curl(Math.sin(a) * s, y, Math.cos(a) * s, Math.sin(a) * 1.1, 0.12 - 0.5 * r(), Math.cos(a) * 1.1, 0.11, 0.037, 0.5, 2.4); }
    for (const a of [-0.62, -0.2, 0.22, 0.62]) { const y = 0.366, s = skull(y); curl(Math.sin(a) * s, y, Math.cos(a) * s, Math.sin(a) * 0.9, -0.55, Math.cos(a) * 0.9, 0.075, 0.03, 0.35, 2); } curl(0, 0.395, -0.02, 0.25, 1, -0.1, 0.1, 0.038, 0.5, 2.4); curl(0.05, 0.39, 0.05, 0.6, 0.8, 0.5, 0.08, 0.034, 0.5, 2.1);
  },
  bobbin(b) {
    const m = mat(0.012, 0.374, -0.03, -0.2, 0, -0.14); b.lathe([[0, -0.012], [0.12, -0.012, 'c'], [0.128, 0], [0.128, 0.018], [0.118, 0.028, 'c'], [0.075, 0.03], [0.075, 0.15], [0.118, 0.152, 'c'], [0.128, 0.162], [0.128, 0.18], [0.118, 0.19, 'c'], [0.032, 0.192, 'c'], [0.03, 0.17], [0, 0.17]], { bone: H, kind: KIND.wood, color: '#f3d7a4', m, seg: 30 });
    for (let k = 0; k < 9; k++) { const pts = [], R = 0.098 + Math.sin((k / 8) * Math.PI) * 0.014; for (let i = 0; i <= 24; i++) { const a = (i / 24) * TAU; pts.push([Math.sin(a) * R, 0.037 + k * 0.0131 + (i / 24) * 0.004, Math.cos(a) * R]); } b.tube(pts, 0.0088, { bone: H, kind: FIB, color: k % 2 ? '#f0b02c' : '#e39c1c', m, seg: 5, up: [0, 1, 0] }); }
    b.tube([[-0.1, 0.44, -0.05], [-0.17, 0.42, -0.07], [-0.215, 0.35, -0.09], [-0.225, 0.26, -0.1], [-0.215, 0.17, -0.12], [-0.23, 0.09, -0.12]], 0.008, { bone: H, kind: FIB, color: '#f0b02c', seg: 5, sway: (v, t) => t * t }); b.ball(0.018, { bone: H, kind: FIB, color: '#e39c1c', m: mat(-0.23, 0.085, -0.12), sway: 1, rows: 5, seg: 8 });
    b.lathe([[0.17, 0.3], [0.193, 0.302], [0.186, 0.33], [0.16, 0.365], [0.1, 0.392], [0, 0.4]], { bone: H, kind: FIB, color: '#e39c1c', m: mat(0, 0.0, -0.012, -0.12) });
  },
  button(b) {
    const m = mat(0.016, 0.352, -0.004, 0.16, 0, -0.26); b.lathe([[0, -0.014], [0.19, -0.014], [0.226, 0], [0.236, 0.018], [0.228, 0.037], [0.2, 0.043], [0.178, 0.034], [0.15, 0.028], [0, 0.026]], { bone: H, color: '#f0b429', m, seg: 40 });
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.lathe([[0.03, 0.0275], [0.03, 0.0295], [0, 0.0295]], { bone: H, color: '#4a2c12', m: m.clone().multiply(mat(x * 0.062, 0, z * 0.062, 0, 0, 0, 1.25, 1, 1.25)), seg: 14 }); for (const s of [-1, 1]) b.tube([[-0.062, 0.02, -0.062 * s], [-0.04, 0.044, -0.04 * s], [0, 0.05 + s * 0.004, 0], [0.04, 0.044, 0.04 * s], [0.062, 0.02, 0.062 * s]], 0.0125, { bone: H, kind: FIB, color: '#cf332a', m, seg: 6 });
    b.lathe([[0.15, 0.292], [0.196, 0.296], [0.19, 0.33], [0.165, 0.36], [0, 0.375]], { bone: H, color: '#2a1c18', m: mat(0, 0, -0.012, -0.14) });
  },
  thimble(b) {
    const m = mat(0, 0.0, -0.01, -0.13); b.lathe([[0.19, 0.27], [0.217, 0.266], [0.226, 0.275], [0.226, 0.29], [0.216, 0.299, 'c'], [0.211, 0.302], [0.196, 0.39], [0.182, 0.462], [0.165, 0.492], [0.13, 0.512], [0.07, 0.522], [0, 0.524]], { bone: H, kind: KIND.metal, color: '#d9dde2', m, seg: 40 });
    for (let k = 0; k < 7; k++) { const y = 0.322 + k * 0.0225, R = 0.2085 - k * 0.0046, n = 24; for (let i = 0; i < n; i++) { const a = ((i + (k % 2) / 2) / n) * TAU; b.ball(0.0092, { bone: H, kind: KIND.metal, color: '#7f8790', rows: 3, seg: 6, m: m.clone().multiply(mat(Math.sin(a) * R, y, Math.cos(a) * R, 0, a, 0, 1, 1, 0.22)) }); } }
    b.tube([[-0.2, 0.245, 0.045], [-0.165, 0.12, 0.095], [-0.075, 0.035, 0.145], [0, 0.017, 0.155], [0.075, 0.035, 0.145], [0.165, 0.12, 0.095], [0.2, 0.245, 0.045]], 0.0085, { bone: H, color: '#3a2a3f', seg: 6 });
  },
};

const NOSE = { maple: '#d99a68', birch: '#e0a77c', beech: '#c98253', oak: '#b87443', cherry: '#a35f38', walnut: '#6f4128', wenge: '#4c3023', ash: '#cf9566' };
function body(c) {
  const b = new Geo(), PT = KIND.paint, W = { kind: PT, uv: rect('bare') }, sg = (s, i) => (s > 0 ? i : i + 3), lg = (s, i) => (s > 0 ? i : i + 3);
  b.lathe([[0, -0.1], [0.055, -0.098], [0.095, -0.075], [0.113, -0.034], [0.117, 0.012], [0.112, 0.05], [0.102, 0.066], [0, 0.07]], { bone: P.pelvis, kind: PT, uv: rect('pelvis'), sz: 0.84 });
  b.lathe([[0, -0.022], [0.092, -0.02], [0.107, -0.006], [0.114, 0.05], [0.134, 0.12], [0.153, 0.18], [0.158, 0.218], [0.147, 0.255], [0.116, 0.281], [0.07, 0.295], [0, 0.3]], { bone: P.chest, kind: PT, uv: rect('chest'), sx: 1.07, sz: 0.8, seg: 32 });
  b.lathe([[0.04, 0.283], [0.064, 0.284], [0.072, 0.293], [0.066, 0.305], [0.045, 0.31]], { bone: P.chest, kind: PT, uv: rect('collar') }); b.cyl(0.045, 0.042, 0.28, 0.345, { bone: P.chest, ...W });
  const hd = []; for (let i = 0; i <= 18; i++) { const t = -Math.PI / 2 + (Math.PI * i) / 18, cs = Math.max(0, Math.cos(t)); hd.push([i === 0 || i === 18 ? 0 : 0.192 * Math.pow(cs, 0.86) + 0.007 * Math.exp(-(((t + 0.32) / 0.42) ** 2)), 0.2 + 0.186 * Math.sin(t)]); } b.lathe(hd, { bone: P.head, kind: PT, uv: rect('head'), seg: 40, sz: 0.97 });
  b.ball(0.025, { bone: P.head, kind: KIND.wood, color: NOSE[c.wood], m: mat(0, 0.168, 0.196, 0, 0, 0, 1, 0.94, 0.95), rows: 8, seg: 14 }); for (const s of [-1, 1]) b.ball(0.036, { bone: P.head, ...W, m: mat(s * 0.192, 0.186, -0.004, 0, 0, 0, 0.5, 1.08, 0.86), rows: 8, seg: 12 });
  for (const s of [1, -1]) {
    const ua = sg(s, P.uaL), fa = sg(s, P.faL), ha = sg(s, P.haL), th = lg(s, P.thL), sh = lg(s, P.shL), ft = lg(s, P.ftL), k = c.keeper ? 1.42 : 1.08;
    b.lathe([[0.03, -0.094], [0.056, -0.096], [0.069, -0.108, 'c'], [0.068, -0.07], [0.062, -0.02], [0.054, 0.024], [0.032, 0.05], [0, 0.056]], { bone: ua, kind: PT, uv: rect('sleeve') }); b.cyl(0.038, 0.038, -0.178, -0.08, { bone: ua, ...W });
    b.ball(0.045, { bone: fa, ...W }); b.lathe([[0, -0.165], [0.031, -0.16], [0.033, -0.13], [0.041, -0.06], [0.036, -0.02], [0, -0.015]], { bone: fa, ...W });
    const hw = c.keeper ? { kind: PT, uv: rect('glove') } : W; b.ball(0.049, { bone: ha, ...hw, m: mat(0, -0.036, 0.004, 0, 0, 0, 0.74 * k, 1.05 * k, 0.95 * k), rows: 9, seg: 14 }); b.ball(0.02, { bone: ha, ...hw, m: mat(-s * 0.012, -0.022, 0.046 * k, 0.6, 0, 0, k, 1.7 * k, k), rows: 6, seg: 9 }); if (c.keeper) b.lathe([[0.04, -0.012], [0.05, -0.01], [0.052, 0.022], [0.043, 0.026]], { bone: ha, ...hw });
    b.lathe([[0.04, -0.142], [0.08, -0.144], [0.097, -0.157, 'c'], [0.093, -0.1], [0.085, -0.04], [0.074, 0.018], [0.05, 0.05], [0, 0.058]], { bone: th, kind: PT, uv: rect('shorts') }); b.cyl(0.052, 0.049, -0.268, -0.12, { bone: th, ...W });
    b.ball(0.055, { bone: sh, ...W }); b.lathe([[0, -0.285], [0.041, -0.282], [0.044, -0.245], [0.054, -0.165], [0.061, -0.1], [0.057, -0.058], [0.064, -0.05], [0.064, -0.032], [0.05, -0.028], [0, -0.026]], { bone: sh, kind: PT, uv: rect('sock') });
    b.ball(0.044, { bone: ft, kind: PT, uv: rect('sock') }); b.shoe([[-0.086, 0, -0.045, -0.045], [-0.084, 0.026, -0.066, -0.014], [-0.066, 0.043, -0.075, 0.016], [-0.03, 0.049, -0.075, 0.03], [0.015, 0.05, -0.075, 0.016], [0.06, 0.055, -0.075, -0.01], [0.105, 0.055, -0.075, -0.022], [0.14, 0.045, -0.075, -0.031], [0.16, 0.026, -0.07, -0.042], [0.166, 0, -0.056, -0.056]], { bone: ft, kind: PT, uv: [rect('boot')[0], rect('boot')[1], rect('boot')[2], rect('boot')[3]] });
  }
  return b;
}

const VERT = `attribute float aBone; attribute float aKind; attribute float aSway; uniform mat4 uBones[${NP}]; uniform vec3 uSway;`;
const SKIN_N = 'mat4 bm = uBones[int(aBone+.5)]; objectNormal = mat3(bm)*objectNormal;';
const SKIN_P = 'mat4 bp = uBones[int(aBone+.5)]; vec3 lp = transformed; transformed = (bp*vec4(transformed,1.)).xyz; float sw = aSway*aSway*(1.+.35*sin(uTime*9.+position.x*40.)*min(1.,length(uSway)*4.)); transformed += uSway*sw; ';

export class DollMesh {
  constructor(id, teamId) {
    const c = CAST[id], team = TEAMS[teamId], b = body(c); GEAR[id](b); DETAIL.k = 0.46; const lo = body(c); GEAR[id](lo); DETAIL.k = 1; const hiN = b.idx.length, loR = b.append(lo); this.id = id; this.team = teamId; this.cast = c; const geo = b.finish(); this.tris = [hiN / 3, loR[1] / 3]; this.pixels = 999; const [wa, wb] = WOODS[c.wood];
    this.bones = Array.from({ length: NP }, () => new THREE.Matrix4()); this.sway = new THREE.Vector3(); this.swayV = new THREE.Vector3(); this.face = new THREE.Vector3(EYES.open, MOUTH.calm, BROW.calm); this.gaze = new THREE.Vector2(); this.glow = { value: 0 };
    const u = this.u = { uBones: { value: this.bones }, uSway: { value: this.sway }, uWA: { value: new THREE.Color(wa) }, uWB: { value: new THREE.Color(wb) }, tPaint: { value: paintKit(team, c) }, uFace: { value: this.face }, uGaze: { value: this.gaze }, uSeed: { value: c.num * 0.37 + id.length * 0.13 }, uGlow: this.glow };
    const m = new THREE.MeshPhysicalMaterial({ roughness: 0.5, clearcoat: 0.55, clearcoatRoughness: 0.3, vertexColors: true });
    patch(m, { uniforms: u, vertPars: `${VERT} varying float vKind; varying float vBone; varying vec2 vUv0;`, normal: SKIN_N, position: `${SKIN_P} vKind=aKind; vBone=aBone; vUv0=uv;`,
      fragPars: `uniform vec3 uWA, uWB, uFace; uniform vec2 uGaze; uniform float uSeed, uGlow; uniform sampler2D tPaint, tFace; varying float vKind; varying float vBone; varying vec2 vUv0; ${WOOD_GLSL} float dRough, dMetal, dCoat;
        vec4 faceCell(vec2 q, float i){ q=clamp(q,vec2(.01),vec2(.99)); vec2 c=vec2(mod(i,4.), floor(i/4.+.001)); return texture2D(tFace, vec2((c.x+q.x)*.25, 1.-(c.y+1.-q.y)*.25)); }`,
      color: `{ float k=floor(vKind+.5), bn=floor(vBone+.5), gl; vec3 p=vOP; vec3 vc=diffuseColor.rgb; dMetal=0.; dCoat=1.; dRough=.5;
        if(k<.5 || k>3.5){ vec3 a=uWA, b=uWB; if(k>3.5){ a=vc; b=vc*vec3(.66,.52,.4); } vec3 w=woodGrain(p, a, b, uSeed+bn*.173, 34., gl); diffuseColor.rgb=w; dRough=.42+.2*gl; dCoat=.8;
          if(k<.5){ vec4 pt=texture2D(tPaint, vUv0); float n=texture2D(tNoise, p.xy*2.3+p.z*1.7+bn*.21+uSeed).b*.62+texture2D(tNoise, p.zy*5.1+uSeed).b*.38, chip=smoothstep(.675,.7,n); float cov=pt.a*(1.-chip*.9); diffuseColor.rgb=mix(w, pt.rgb*(.9+.2*texture2D(tNoise, vec2(p.x*7.+p.z*5.,p.y*.9)).b), cov); dRough=mix(dRough,.34,cov);
            if(bn>1.5 && bn<2.5){ float front=smoothstep(.05,.11,p.z); vec2 q=vec2(.5+p.x/.34, .5+(p.y-.2)/.34); vec4 e=faceCell(q-uGaze, uFace.x), mo=faceCell(q-uGaze*.35, uFace.y), br=faceCell(q-uGaze*.6, uFace.z); diffuseColor.rgb=mix(diffuseColor.rgb, mo.rgb, mo.a*front); diffuseColor.rgb=mix(diffuseColor.rgb, e.rgb, e.a*front); diffuseColor.rgb=mix(diffuseColor.rgb, br.rgb, br.a*front); } } }
        else if(k<1.5){ float s=texture2D(tNoise, p.xy*3.1+p.z*2.).b; diffuseColor.rgb=vc*(.8+.4*s); dRough=.5; dCoat=.7; }
        else if(k<2.5){ float s=sin((vUv0.x*3.+vUv0.y*34.)*6.2832)*.5+.5; diffuseColor.rgb=vc*(.66+.5*s); dRough=.92; dCoat=0.; }
        else { diffuseColor.rgb=vc; dMetal=1.; dRough=.26+.16*texture2D(tNoise, p.xy*4.).b; dCoat=0.; } }`,
      rough: 'roughnessFactor = dRough;', metal: 'metalnessFactor = dMetal;', emissive: 'totalEmissiveRadiance += diffuseColor.rgb*uGlow;' }, 'doll');
    m.userData.coat = true; const f = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { f(s, r); s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= dCoat;'); };
    this.mesh = new THREE.Mesh(geo, m); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.onBeforeShadow = () => geo.setDrawRange(loR[0], loR[1]); this.mesh.onBeforeRender = (r, sc, cam) => { const d = Math.hypot(cam.position.x - this.bones[0].elements[12], cam.position.y - this.bones[0].elements[13], cam.position.z - this.bones[0].elements[14]), px = (0.75 / d / Math.tan((cam.fov * Math.PI) / 360)) * r.domElement.height; if (px > 300) geo.setDrawRange(0, hiN); else geo.setDrawRange(loR[0], loR[1]); }; this.mesh.customDepthMaterial = patchDepth({ uniforms: u, vertPars: VERT, position: SKIN_P }, 'doll-depth'); this._p = new THREE.Vector3(); this._h = new THREE.Vector3(); this._hv = new THREE.Vector3(); this.blink = 1 + Math.random() * 3; this.mood = 'calm'; this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(1, 1, 1);
  }
  /** Copy a solved rig into the bone matrices and let the hair swing. */
  update(rig, dt) {
    const { p, q } = rig; for (let i = 0; i < NP; i++) this.bones[i].compose(this._p.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]), this._q.set(q[i * 4], q[i * 4 + 1], q[i * 4 + 2], q[i * 4 + 3]), this._s);
    const h = this._p.set(p[6], p[7] + 0.2, p[8]); if (dt > 0 && dt < 0.1) { if (this._seen && h.distanceTo(this._h) < 1.5) { const ax = ((h.x - this._h.x) / dt - this._hv.x) / dt, ay = ((h.y - this._h.y) / dt - this._hv.y) / dt, az = ((h.z - this._h.z) / dt - this._hv.z) / dt, k = 170, c = 13, v = this.swayV, s = this.sway, l = (x) => clamp(x, -70, 70); v.x += (-l(ax) * 0.55 - this._hv.x * 2.2 - s.x * k - v.x * c) * dt; v.y += (-l(ay) * 0.4 - s.y * k - v.y * c) * dt; v.z += (-l(az) * 0.55 - this._hv.z * 2.2 - s.z * k - v.z * c) * dt; s.addScaledVector(v, dt); const L = s.length(); if (L > 0.13) s.multiplyScalar(0.13 / L); } this._hv.set((h.x - this._h.x) / dt, (h.y - this._h.y) / dt, (h.z - this._h.z) / dt); if (this._hv.length() > 20) this._hv.set(0, 0, 0); this._h.copy(h); this._seen = true; }
  }
  /** mood = one of MOODS; gaze = where the eyes drift, -1..1. */
  express(mood, dt, gx = 0, gy = 0) {
    const M = MOODS[mood] || MOODS.calm; this.blink -= dt; if (this.blink < -0.11) this.blink = 1.6 + Math.random() * 3.4; this.face.set(this.blink < 0 && M[0] === EYES.open ? EYES.shut : M[0], M[1], M[2]); this.gaze.x = damp(this.gaze.x, clamp(gx, -1, 1) * 0.045, 14, dt); this.gaze.y = damp(this.gaze.y, clamp(gy, -1, 1) * 0.035, 14, dt);
  }
}
export const MOODS = {
  calm: [EYES.open, MOUTH.calm, BROW.calm], happy: [EYES.happy, MOUTH.grin, BROW.up], smile: [EYES.open, MOUTH.smile, BROW.calm], focus: [EYES.open, MOUTH.smirk, BROW.angry], effort: [EYES.open, MOUTH.grit, BROW.angry], shout: [EYES.open, MOUTH.shout, BROW.up],
  sad: [EYES.open, MOUTH.sad, BROW.sad], dizzy: [EYES.dizzy, MOUTH.shout, BROW.sad], ouch: [EYES.shut, MOUTH.grit, BROW.sad], cheeky: [EYES.open, MOUTH.tongue, BROW.up], proud: [EYES.shut, MOUTH.smile, BROW.up],
};
void G;
