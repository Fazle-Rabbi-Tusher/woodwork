// World units are metres, seconds and kilograms. The dolls are 1.5 m tall in this world.
export const FIELD = { hx: 14.6, hz: 9, cut: 2.4, boardH: 0.62, boardT: 0.08, circle: 2.8, boxD: 4.6 };
/** Stands, props and practice set-ups were first measured on a 25.2 x 15.6 m pitch. This is how much further out the lines are now. */
export const OUT = { x: FIELD.hx - 12.6, z: FIELD.hz - 7.8 };
export const GOAL = { hw: 2.35, h: 2.15, depth: 1.45, topDepth: 0.8, post: 0.062 };

/** What the ball rolls and bounces on. e0/e1 = rebound at soft/hard impact, slide = friction under a sliding doll. */
export const SURFACES = {
  felt: { name: 'Felt', e0: 0.68, e1: 0.5, mu: 0.55, rollA: 1.05, rollB: 0.1, slide: 0.6 },
  pine: { name: 'Planed pine', e0: 0.8, e1: 0.64, mu: 0.36, rollA: 0.42, rollB: 0.05, slide: 0.4 },
  cork: { name: 'Cork', e0: 0.56, e1: 0.4, mu: 0.8, rollA: 1.75, rollB: 0.14, slide: 0.85 },
};
/** cdLow/cdHigh = drag below/above the critical speed: a fast ball is slipperier than a slow one. */
export const BALLS = {
  leather: { name: 'Leather', r: 0.155, m: 0.64, cdLow: 0.44, cdHigh: 0.22, critical: 12.5, lift: 0.86, liftMax: 0.34, bounce: 1, grip: 1, roll: 1 },
  pingpong: { name: 'Ping-pong', r: 0.15, m: 0.06, cdLow: 0.46, cdHigh: 0.42, critical: 40, lift: 1.1, liftMax: 0.4, bounce: 1.28, grip: 0.5, roll: 0.35 },
  marble: { name: 'Marble', r: 0.14, m: 2.2, cdLow: 0.46, cdHigh: 0.24, critical: 16, lift: 0.6, liftMax: 0.25, bounce: 0.62, grip: 0.45, roll: 0.45 },
  beach: { name: 'Beach ball', r: 0.27, m: 0.16, cdLow: 0.46, cdHigh: 0.34, critical: 14, lift: 1.2, liftMax: 0.4, bounce: 1.05, grip: 0.8, roll: 1.5 },
  rubber: { name: 'Bouncy ball', r: 0.145, m: 0.55, cdLow: 0.46, cdHigh: 0.24, critical: 15, lift: 1, liftMax: 0.3, bounce: 1.36, grip: 1.7, roll: 0.8 },
};
/** Live physics environment: arenas and the Tinker table change it. */
export const PHY = { g: 9.81, air: 1.2, spinDecay: 0.16, surf: SURFACES.felt, ball: BALLS.leather, boardE: 0.7, boardMu: 0.28, postE: 0.74, postMu: 0.25 };

export const PLAYER = { mass: 42, r: 0.27, height: 1.5, run: 5.4, jog: 3.6, burst: 8.3, accel: 21, brake: 27, grip: 24, nimble: 1.22 };      // nimble: how much harder a doll pushes off while a person steers it
export const MATCH = { time: 90, goalsToWin: 3 };
