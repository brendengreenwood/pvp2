// =========================================================================
// SOUND SYSTEM — Howler.js manifest + play helper
// Sounds: CC0 by Kenney (kenney.nl)
// To add a new sound:
//   1. Drop an .ogg file in /sounds/
//   2. Add an entry to SOUNDS below
//   3. Call sfx("your-key") anywhere in the code
// =========================================================================
const SOUNDS = {
  "move":      { src: "/sounds/move.ogg",      tags: ["game", "movement"] },
  "pickup":    { src: "/sounds/pickup.ogg",     tags: ["game", "powerup", "positive"] },
  "hit":       { src: "/sounds/hit.ogg",        tags: ["game", "combat", "impact"] },
  "clash":     { src: "/sounds/clash.ogg",      tags: ["game", "combat", "melee"] },
  "arrow":     { src: "/sounds/arrow.ogg",      tags: ["game", "combat", "ranged"] },
  "spell":     { src: "/sounds/spell.ogg",      tags: ["game", "combat", "magic"] },
  "cast":      { src: "/sounds/cast.ogg",       tags: ["game", "combat", "windup"] },
  "leap":      { src: "/sounds/leap.ogg",       tags: ["game", "combat", "warrior"] },
  "shockwave": { src: "/sounds/shockwave.ogg",  tags: ["game", "combat", "aoe"] },
  "dodge":     { src: "/sounds/dodge.ogg",      tags: ["game", "combat", "evasion"] },
  "victory":   { src: "/sounds/victory.ogg",    tags: ["game", "ui", "fanfare"] },
  "start":     { src: "/sounds/start.ogg",      tags: ["ui", "confirmation"] },
  "click":     { src: "/sounds/click.ogg",      tags: ["ui", "button"] },
  "turn":      { src: "/sounds/turn.ogg",       tags: ["game", "turn", "subtle"] },
  "freeze":    { src: "/sounds/freeze.wav",    tags: ["game", "combat", "cc", "magic"] },
  "blink":     { src: "/sounds/blink.wav",     tags: ["game", "combat", "escape", "magic"] },
};

const _sfxCache = {};
let _sfxMuted = false;
let _sfxVolume = 0.6;

export function sfx(key, opts) {
  if (_sfxMuted) return;
  const entry = SOUNDS[key];
  if (!entry) { console.warn("sfx: unknown key", key); return; }
  if (!_sfxCache[key]) _sfxCache[key] = new Howl({ src: [entry.src] });
  const h = _sfxCache[key];
  h.volume((opts?.volume ?? 1) * _sfxVolume);
  if (opts?.rate) h.rate(opts.rate);
  h.play();
}
