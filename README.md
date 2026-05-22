# Auto·Battler

A hex-grid duelling game in the style of an illuminated manuscript. Vanilla
ES-module front-end with Three.js for the board and Howler.js for sound.
Deploys as static files to Netlify.

Live: https://auto-battler.netlify.app

## Quick start

```bash
npm install
npm run serve          # http://localhost:8085
```

That's it — there is no build step. The browser loads `index.html` and the
ES modules under `js/` directly.

## Layout

```
index.html        markup + import map + entrypoint script tag
css/style.css     design tokens + component styles (arc-*)
js/
  main.js         entry point, game loop, button wiring
  engine.js       pure game logic (hex math, AI, combat, turn loop)
  renderer.js     Three.js scene, hex board, token + projectile animations
  ui.js           DOM rendering (cards, abilities, chronicle, modal)
  sound.js        Howler.js manifest + sfx() helper
  shared.js       PHASE timings, dur(), DOM helpers
sounds/           16 CC0 Kenney.nl effects
tests/            see Testing below
```

## Testing

The engine is pure logic and unit-tested with Vitest. The full app is
smoke-tested in a real headless browser with Playwright. A manual smoke
checklist covers anything an automated test can't cheaply verify.

### Unit tests (Vitest)

```bash
npm run test:unit
npm run coverage       # adds c8 coverage report
```

What's covered:

- `tests/unit/hex.test.js` — hex distance, neighbors, range queries
- `tests/unit/player.test.js` — `GamePlayer`, all 10 buffs, cooldowns
- `tests/unit/engine.test.js` — `engineConfig`/`engineStep`/`engineReset`,
  determinism with a seeded LCG, win conditions
- `tests/unit/ai.test.js` — per-class `decideMove` behaviour and ability gating

`tests/unit/setup.js` installs a deterministic LCG so `Math.random()` is
reproducible across tests. The renderer and UI modules are intentionally
excluded from coverage — they're verified through the e2e suite below.

### End-to-end tests (Playwright)

```bash
npx playwright install chromium    # first run only
npm run test:e2e
```

What's covered:

- `tests/e2e/smoke.spec.js` — boots `npx serve` on port 8085, drives a full
  match in INSTANT tempo, asserts the victory modal renders, and fails on
  any `console.error` or `pageerror` captured during the match.
- `tests/e2e/visuals.spec.js` — every critical control has a non-zero
  bounding box; the canvas matches its container. Catches CSS renames that
  collapse elements to 0×0.

Playwright auto-launches the static server via the `webServer` block in
`playwright.config.js`.

### Manual smoke checklist

`tests/MANUAL_SMOKE.md` is the ~5-minute human-driven pass that maps every
interactive element and every engine event type to a verifiable on-screen
outcome. The same document ends with a `browser_*` MCP tool script so an
agent can re-run the checklist end-to-end against any URL.

Run it on every UI/engine/renderer change against both `localhost:8085` and
the deployed Netlify URL.

### CI

`.github/workflows/test.yml` runs unit + e2e on every push and PR.
Playwright reports upload as workflow artifacts on failure.

## Game rules (one-paragraph version)

Two players on an 11×11 hex grid. Each picks one of Warrior (melee, leap),
Archer (ranged, evasive dodge), Caster (spell + frost nova + blink). Five
relics on the board grant power and a buff when picked up. Players alternate
turns; each turn is move → pickup → ability/attack. First to drop the other
to 0 Vitae (HP) wins, or — if they end on the same hex — whoever has more
Mana (power) wins the clash.

## Deploy

```bash
npx netlify deploy --prod
```

`netlify.toml` (if present) and the static folder layout do the rest.
