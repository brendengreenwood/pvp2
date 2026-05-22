// =========================================================================
// SHARED STATE + CONSTANTS + HELPERS
// Mutable state is exposed as properties of the `game` object so all
// modules can read/write the same references.
// =========================================================================

export const PUP_ICON = "⟡"; // brand symbol — no emoji per design system

export const PHASE = {
  turnStart: 250,
  think: 450,
  move: 500,
  pickup: 350,
  cast: 450,
  arrowFlight: 450,
  spellFlight: 700,
  spellAoe: 500,
  leapStart: 350,
  leapFlight: 700,
  shockwave: 500,
  impact: 350,
  clash: 800,
  turnEnd: 200,
  turnGap: 300,
  reactStart: 200,
  dodgeFlight: 350,
  frostNova: 600,
  rootHold: 400,
  blink: 350,
};

// Mutable game state — shared across modules
export const game = {
  state: null,
  playing: false,
  gridSize: 11,
  speedMul: 1,
  allInitialPups: null,
};

export const $ = id => document.getElementById(id);
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const dur = ms => game.speedMul >= 999 ? 0 : ms / game.speedMul;
