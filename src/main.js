// Woodwork: small wooden football with real physics. Everything starts, stops and is remembered here.
import { Stage } from './render/stage.js';
import { initTextures } from './render/materials.js';
import { Show } from './game/show.js';
import { Input } from './game/input.js';
import { Audio } from './audio/audio.js';
import { UI } from './ui/ui.js';
import { Hud, el } from './ui/hud.js';
import { Bout, Drill, LineUp, Lounge, ROUNDS, TABLES, BALLNOTE, TRICKS, Tinker, WarmUp } from './game/modes.js';
import { ARENAS } from './render/arena.js';
import { BALLS } from './config.js';
import { CAST, TEAMS } from './doll/cast.js';
import { LEVELS, Brain } from './game/ai.js';
import { Match } from './game/match.js';
import { android, canFill, fill, filled, phone } from './core/device.js';

const KEY = 'woodwork.1', load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
class App {
  constructor() {
    const D = load(); this.set = { side: 'spruce', level: 0, table: 'bench', ball: 'leather', length: 90, volume: 0.8, music: 0.6, crowd: 0.8, view: 'touch', replays: true, shake: true, hints: true, quality: 'auto', ...D.set }; this.store = { pegs: D.pegs || {}, cup: D.cup || { round: 0, res: [] } }; this.uiRoot = document.getElementById('ui'); this.paused = false; this.clockT = 0; this.n = 0; this.ease = 0;
    this.stage = new Stage(document.getElementById('view'), new URLSearchParams(location.search).has('plain')); initTextures(); this.audio = new Audio(this.set); this.input = new Input(); for (const s in D.keys || {}) if (this.input.keys[s]) Object.assign(this.input.keys[s], D.keys[s]); this.show = new Show(this); this.hud = new Hud(this); this.ui = new UI(this); this.apply(true); this.wire();
  }
  save() { try { localStorage.setItem(KEY, JSON.stringify({ set: this.set, ...this.store, keys: this.input.keys })); } catch { /* private window: play on without remembering */ } }
  apply(first) { const S = this.set; this.show.cam.view = S.view; this.show.cam.calm = !S.shake; this.look(); this.audio.levels(); if (this.hud) this.hud.hintKey = ''; if (!first) this.save(); }
  /** The picture setting in use. Left to itself a phone starts on the middle one, and anything that still cannot keep up steps down. */
  get grade() { const L = ['high', 'mid', 'low'], q = this.set.quality; return L.includes(q) ? q : L[Math.min(2, (phone() ? 1 : 0) + this.ease)]; }
  look(same) { this.stage.quality(this.grade, same); this.show.ar?.shade(); }
  wire() {
    const I = this.input, go = (e) => { this.audio.unlock(); this.song(); if (e.pointerType === 'touch') { I.lastKind = 'touch'; this.ui.pad(I); } if (this.mode instanceof Lounge && this.mode.stage === 'wait') return this.wake(); if (this.mode instanceof WarmUp && this.mode.n === 6 && !this.ui.top && !e.target.closest?.('.pad button, .st')) return this.go('setup'); if (!this.ui.top && !e.target.closest?.('.pad')) this.show.skip(); }; addEventListener('pointerdown', go); for (const t of ['pointerup', 'touchend', 'click']) addEventListener(t, () => { this.audio.unlock(); this.song(); }, { passive: true });      // a finger only counts as a tap, and may only start the sound, when it lifts
    addEventListener('click', () => { if (!this.asked && android() && phone() && canFill() && !filled() && this.set.fill !== false) { this.asked = true; fill(true); } }); addEventListener('gesturestart', (e) => e.preventDefault());
    const v = this.stage.r.domElement; v.addEventListener('webglcontextlost', () => { this.gone = true; if (this.playing) this.pause(); setTimeout(() => this.gone && !this.out && (this.out = this.ui.list('Lights out', 'This device took the graphics away for something else.', [['Turn them back on', () => location.reload()]], () => location.reload())), 2500); }); v.addEventListener('webglcontextrestored', () => { this.show.ar?.sky(); this.stage.fresh = true; this.gone = false; if (this.out && this.ui.top === this.out) this.ui.close(); this.out = null; }); I.onKey = (c, e) => { this.audio.unlock(); this.song(); this.press(c, e); };
    for (const t of ['focus', 'blur']) addEventListener(t, () => setTimeout(() => this.ui.prompt(), 0)); document.addEventListener('visibilitychange', () => { this.audio.sleep(document.hidden); if (document.hidden && this.playing) this.pause(); }); I.onBlur = () => { if (this.playing && this.mode instanceof Bout && !this.paused) this.pause(); };
  }
  song() { const T = this.audio.tune; if (T) T.play(this.mode instanceof Bout ? 'match' : 'bench'); }
  get playing() { return this.mode && !(this.mode instanceof Lounge) && !(this.mode instanceof LineUp); }
  use(m) { if (this.mode && this.mode !== m) this.mode.stop && this.mode.stop(); this.mode = null; this.paused = false; this.hud.stop(); }
  start(make) { this.use(); this.mode = make(); this.song(); }
  press(c, e) {
    const T = this.ui.top, hot = T && !T.hot, M = this.mode; if (M instanceof Lounge && M.stage === 'wait') return this.wake(); if (c === 'KeyM' && !hot) { this.set.mute = !this.set.mute; this.audio.levels(); return; }
    if (hot) { const k = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right', Enter: 'ok', Space: 'ok', NumpadEnter: 'ok', Escape: 'back', Backspace: 'back' }[c]; if (k) { e && e.preventDefault(); this.ui.act(k); } return; }
    if (!this.playing) return; if (c === 'Escape' || c === 'KeyP') return this.pause(); if (M.key && M.key(c)) return; if (M instanceof WarmUp && M.n === 6 && c === 'Enter') return this.go('setup'); if (this.show.skip()) this.audio.ui('move');
  }
  wake() { this.mode.smash(); this.ui.clear(); this.toMenu = 2.15; }
  // ---------------------------------------------------------------- where to go
  lobby(standing) { this.start(() => new Lounge(this, standing)); if (standing) this.menu(); else this.ui.press(); }
  menu() { this.ui.menu((k) => this.go(k)); }
  home() { this.lobby(true); }
  go(k) {
    const U = this.ui, S = this.set; if (k === 'settings') return U.settings(() => U.close()); if (k === 'warm') { U.clear(); return this.start(() => new WarmUp(this)); } if (k === 'tinker') { U.clear(); return this.start(() => new Tinker(this)); } if (k === 'cup') return this.cup(); if (k === 'tricks') return this.tricks();
    if (k === 'two' && phone() && !this.input.typed && !this.input.pads().length) return U.list('Two at the table', 'One screen has room for one pair of thumbs. Connect a controller for player two, or play on a computer, where two can share the keyboard.', [['Back', () => U.close()]], () => U.close(), true);
    const two = k === 'two', sq = (t) => TEAMS[t].cast.filter((i) => !CAST[i].keeper).map((i) => CAST[i].name).join(', '), val = { side: S.side, level: S.level, table: S.table, ball: S.ball, length: S.length }, O = [{ k: 'side', label: two ? 'Player one plays' : 'You play', list: ['spruce', 'cherry'].map((v) => ({ v, name: TEAMS[v].name, note: `${sq(v)}, with ${CAST[TEAMS[v].cast.find((i) => CAST[i].keeper)].name} in goal.` })) }, two ? { k: 'length', label: 'For', list: [[60, 'One minute', 'A quick one.'], [90, 'Ninety seconds', 'First to three, or most when time is up.'], [180, 'Three minutes', 'Bring a biscuit.']].map(([v, name, note]) => ({ v, name, note })) } : { k: 'level', label: 'Against', list: LEVELS.map((l, v) => ({ v, name: l.name, note: `${l.note}.` })) }, { k: 'table', label: 'On', list: Object.keys(ARENAS).map((v) => ({ v, name: ARENAS[v].name, note: TABLES[v] })) }, { k: 'ball', label: 'With', list: Object.keys(BALLS).map((v) => ({ v, name: BALLS[v].name, note: BALLNOTE[v] })) }];
    this.start(() => new LineUp(this, val)); U.ticket(O, val, () => { Object.assign(S, val); this.save(); U.clear(); this.bout({ two, kits: [val.side, val.side === 'spruce' ? 'cherry' : 'spruce'], level: val.level, table: val.table, ball: val.ball, time: two ? val.length : 90 }); }, (key) => this.mode.change(key), () => this.home());
  }
  bout(o) {
    this.start(() => new Bout(this, { ...o, done: (w, m) => { const me = w === 0, L = [['Rematch', () => { this.ui.clear(); this.bout(o); }], ['Change sides', () => this.go(o.two ? 'two' : 'setup')], ['Menu', () => this.home()]]; this.audio.ui('stamp'); this.ui.result({ m, kits: o.kits, title: o.two ? `${TEAMS[o.kits[w]].name} win` : me ? 'You win' : 'You lose', sub: this.star(m, w) }, L); } }));
  }
  /** Who gets the biscuit. */
  star(m, w) { const n = new Map(); for (const g of m.goals) if (g.p && g.p.team === w) n.set(g.p, (n.get(g.p) || 0) + 1); const [p, c] = [...n].sort((a, b) => b[1] - a[1])[0] || []; const over = m.goals.find((g) => g.how === 'overhead' && g.p.team === w); return over ? `Player of the match: ${CAST[over.p.id].name}, for that overhead kick.` : p ? `Player of the match: ${CAST[p.id].name}, with ${['', 'one goal', 'two goals', 'three goals'][c] || c + ' goals'}.` : ''; }
  cup() { const C = this.store.cup, back = () => this.home(); this.ui.cup(C, ROUNDS, () => { if (C.round >= 3) { C.round = 0; C.res = []; this.save(); return this.cup(); } this.ui.clear(); this.round(C.round); }, back); }
  round(i) {
    const R = ROUNDS[i], C = this.store.cup, side = this.set.side, other = side === 'spruce' ? 'cherry' : 'spruce'; this.start(() => new Bout(this, { kits: [side, R.kit], squads: [side, other], table: R.table, ball: 'leather', level: R.level, line: `Sawdust Cup, round ${['one', 'two', 'three'][i]}`, done: (w, m) => { const won = w === 0; if (won) { C.res[i] = m.score.join('–'); C.round = i + 1; this.save(); } this.audio.ui(won ? 'good' : 'stamp'); this.ui.result({ m, kits: [side, R.kit], title: won ? (i === 2 ? 'The cup is yours' : 'Through to the next') : 'Not this time', sub: won && i === 2 ? 'Pine, Walnut and Ebony, all planed flat.' : this.star(m, w) }, [[won ? (i === 2 ? 'Take a bow' : 'Next round') : 'Try again', () => (won && i === 2 ? this.home() : (this.ui.clear(), this.round(won ? i + 1 : i)))], ['Menu', () => this.home()]]); } }));
  }
  tricks() { if (!(this.mode instanceof Lounge)) this.start(() => new Lounge(this, true)); this.ui.tricks(TRICKS, this.store.pegs, (i) => { this.ui.clear(); this.start(() => new Drill(this, i)); }, () => this.menu()); }
  finishTrick(i) { const d = TRICKS[i], n = this.store.pegs[d.id] || 0, L = []; if (i < TRICKS.length - 1) L.push(['Next trick', () => { this.ui.clear(); this.start(() => new Drill(this, i + 1)); }]); L.push(['Do it again', () => { this.ui.clear(); this.start(() => new Drill(this, i)); }], ['All tricks', () => this.tricks()]); this.paused = true; this.hud.hush(); this.ui.list(d.name, `Your best: ${'●'.repeat(n)}${'○'.repeat(3 - n)}`, L, () => this.tricks(), false); }
  pause() { if (this.ui.top && !this.ui.top.hot) return; if (this.mode.end !== undefined) return; this.paused = true; this.audio.ui('back'); const back = () => { this.ui.close(); this.paused = false; }, M = this.mode, again = () => { this.ui.clear(); this.paused = false; if (M instanceof Drill) this.start(() => new Drill(this, M.i)); else if (M instanceof WarmUp) this.start(() => new WarmUp(this)); else if (M instanceof Tinker) this.start(() => new Tinker(this)); else this.start(() => new Bout(this, M.o)); }; this.ui.list('Paused', '', [['Carry on', back], ['Start again', again], ['Settings', () => this.ui.settings(() => this.ui.close())], ['Leave the table', () => (M instanceof Drill ? this.tricks() : this.home())]], back, true); }
  // ---------------------------------------------------------------- every frame
  /** New scenery needs new shaders. They are built in the background while the last picture stays up. True until they are ready. */
  hold() {
    const S = this.stage; if (S.fresh && !S.busy) { const b = document.getElementById('load'), w = b ? null : el('div', 'hold', 'Setting the table…', this.uiRoot); S.warm(b && ((k) => b.style.setProperty('--k', k))).catch(() => {}).then(() => w && w.remove()); }
    if (S.busy) this.input.flush(); return S.busy;
  }
  tick(dt, t) {
    if (this.gone || (!this.manual && this.hold())) return; const tc = this.input.lastKind === 'touch'; if (tc !== this.tc) { this.tc = tc; document.documentElement.classList.toggle('touch', tc); }
    this.clockT += dt; for (const k of this.input.padMenu()) { this.audio.unlock(); this.song(); if (this.mode instanceof Lounge && this.mode.stage === 'wait') { this.wake(); break; } if (this.ui.top && !this.ui.top.hot) { if (k !== 'pause') this.ui.act(k); } else if (k === 'pause') this.pause(); else if (k === 'ok') { if (this.mode instanceof WarmUp && this.mode.n === 6) { this.go('setup'); break; } this.show.skip(); } } if (this.toMenu !== undefined && (this.toMenu -= dt) < 0) { this.toMenu = undefined; this.menu(); }
    const live = !!this.playing && !this.paused && (!this.ui.top || !!this.ui.top.hot) && this.show.phase === 'live'; if (live !== this.live) { this.live = live; document.documentElement.classList.toggle('live', live); if (!live && this.ui.letgo) this.ui.letgo(); }
    if (this.mode && this.mode.frame && !this.paused) this.mode.frame(Math.min(dt, 0.05)); this.stage.resize(); this.stage.adapt(dt); if (this.stage.pace.spent && this.set.quality === 'auto' && this.grade !== 'low') { this.ease++; this.look(true); } this.show.frame(dt); this.hud.frame(dt); this.audio.update(dt, this.mode instanceof Bout ? this.show.m : null, this.stage.camera.position.x); this.stage.render(dt, t); this.input.flush(); this.n++;
  }
}
(async () => {
  const cover = document.getElementById('load'); try { await Promise.all([document.fonts.load('190px "Alfa Slab One"'), document.fonts.load('700 40px "Zilla Slab"'), document.fonts.load('600 20px "Zilla Slab"')]); } catch { /* system slab serif steps in */ } await new Promise((r) => setTimeout(r, 30)); let app;
  try { app = window.app = new App(); } catch (e) { cover.innerHTML = '<div>Woodwork needs WebGL 2, and this browser did not provide it. Try a current Chrome, Edge, Firefox or Safari.</div>'; throw e; }
  const q = new URLSearchParams(location.search); if (q.has('auto')) { app.show.arena(q.get('arena') || 'bench'); app.begin = (seed = 5) => { const m = (app.m = new Match({ world: app.show.world, seed })); m.brains = [new Brain(m, 0, 1), new Brain(m, 1, +(q.get('level') ?? 1))]; app.show.start(m, {}); app.hud.start(m, {}); m.kickoff(0, 0.6); }; app.begin(); } else app.lobby(false);
  let last = performance.now(); const loop = (ms) => { requestAnimationFrame(loop); const dt = Math.max(0, (ms - last) / 1000); last = ms; if (!app.manual) app.tick(Math.min(dt, 0.1), ms / 1000); if (app.n > 1 && !window.ready) { window.ready = true; if (!app.stage.plain && app.stage.dark()) { const u = new URL(location.href); u.searchParams.set('plain', '1'); return location.replace(u); } cover.classList.add('off'); setTimeout(() => cover.remove(), 600); } }; requestAnimationFrame(loop);
})();
