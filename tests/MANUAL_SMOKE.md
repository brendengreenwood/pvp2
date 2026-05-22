# Auto·Battler — Manual Smoke-Test Checklist

A single source of truth for "is the app healthy". Re-run this whenever you
ship a change to the UI, the engine, or the renderer. Every item maps a
user-observable to a verifiable on-screen outcome.

**Targets:**
- Local: `npm run serve` → http://localhost:8085
- Production: https://auto-battler.netlify.app

For each section: walk the steps, tick the box, note any anomalies. The full
pass should take ~5 minutes.

---

## 1. Boot

- [ ] Page loads. Title in the tab reads **Auto·Battler — A Tome of Hex & Sigil**.
- [ ] No errors in the browser DevTools Console.
- [ ] Header reads **AUTO·BATTLER** in Cinzel Decorative gold.
- [ ] Hex board canvas is visible and shows an 11×11 honeycomb pattern.
- [ ] Both player cards render (`#p1-card`, `#p2-card`) with WARRIOR/CASTER defaults.
- [ ] Bottom rail shows **RELICS**, **THE CHRONICLE**, and the **COMMENCE** seal button.

## 2. Class selection

- [ ] Change `#p1-class` → ARCHER. `#p1-classname` updates to **ARCHER**, glyph changes.
- [ ] Change `#p1-class` → CASTER. Classname updates, abilities list shows Arcane Bolt + Frost Nova + Blink.
- [ ] Repeat for `#p2-class`. Cards mirror correctly.
- [ ] Chip names in the board header (`#p1-chip-name`, `#p2-chip-name`) follow the dropdowns.

## 3. Tempo / Speed control

- [ ] Each option in `#speed` is selectable: SLOW, NORMAL, SWIFT, HASTE, INSTANT.
- [ ] With INSTANT, a full match completes within ~5 s of wall-clock.

## 4. Buttons

- [ ] **COMMENCE** (`#play`) starts a match. Button text or state updates.
- [ ] **SURRENDER** (`#reset`) clears the board and re-seeds relics.
- [ ] **REMATCH** (`#play-again`) on the victory modal restarts; modal hides.
- [ ] **CHANGE CLASSES** (`#change-classes`) hides the modal and returns to setup.

## 5. Mid-match observables — one per event type

Set tempo to **NORMAL** for these so you can see the animations.

- [ ] `turn_start` → phase banner reads "The Warrior moves" / "The Caster moves". Turn pip pulses.
- [ ] `move` → token slides smoothly between hexes.
- [ ] `pickup` → relic disappears from the board, that player's MANA bar fills, buff icon appears on the card.
- [ ] `cast` (caster) → projectile flies from caster toward target.
- [ ] `projectile` (archer) → arrow tracer line draws from archer to target.
- [ ] `impact` → floating damage number appears at the target with a figure dash (e.g. `−1.4`).
- [ ] `frost_nova` → ring of frost highlights surrounds caster, opponent gets rooted pulse.
- [ ] `blink` → caster token teleports to a new hex.
- [ ] `leap` (warrior) → token arcs through the air, lands with a shockwave ring.
- [ ] `shockwave` → ring of hexes flashes around the leap target.
- [ ] `clash` → both tokens on the same hex; winner determined by power; match ends.
- [ ] `game_over` → victory modal appears.

## 6. Victory modal

- [ ] `#modal-eyebrow` reads `PLAYER {I|II} · {CLASS}`.
- [ ] `#modal-headline` reads **VICTORY** in Cinzel Decorative.
- [ ] `#modal-stamp` reads one of: FLAWLESS · HARD-FOUGHT · PYRRHIC · STALEMATE.
- [ ] `#modal-stats` has at least 4 `<dt>/<dd>` rows (P1 VITAE, P2 VITAE, P1 MANA, P2 MANA).
- [ ] **REMATCH** button works.
- [ ] **CHANGE CLASSES** button works.

## 7. Design-system hard rules — spot checks

- [ ] No emoji visible in chrome. (Brand glyphs ❦ ✦ ⟡ ⚔ ✺ ❄ ⚡ ☀ ↟ are allowed.)
- [ ] No rounded corners on cards, buttons, or panels. Curves only appear inside SVG filigree.
- [ ] Roman numerals on `#round` (e.g. ROUND VII), Arabic on stat values (5.0 / 5).
- [ ] All borders are gold-family colors. No grey strokes.
- [ ] Body text is Spectral; labels are Cinzel ALL CAPS.

## 8. Sound (toggle volume up briefly)

- [ ] 16 distinct sounds heard across a single match (move/pickup/hit/clash/arrow/spell/cast/leap/shockwave/dodge/victory/start/click/turn/freeze/blink).

---

## Browser-tools agent script

This is the same checklist expressed as a sequence of MCP `browser_*` tool
calls so an agent can re-run the smoke test end-to-end.

```text
# 1. Boot
browser_goto({ url: "http://localhost:8085" })
browser_snapshot()                     # confirm #round, #play, #board visible
# pageerror / console listeners should fire no errors

# 2. Class selection
browser_select({ ref: "#p1-class", value: "archer" })
browser_select({ ref: "#p2-class", value: "caster" })
browser_evaluate({
  script: "document.querySelector('#p1-classname').textContent"
})  # expect /ARCHER/i

# 3. Full match
browser_select({ ref: "#speed", value: "999" })  # INSTANT
browser_click({ ref: "#play" })
browser_wait({ ref: "#win-modal", state: "visible", timeout: 25000 })

# 4. Victory modal contents
browser_evaluate({
  script: "document.querySelector('#modal-stamp').textContent"
})  # expect FLAWLESS|HARD-FOUGHT|PYRRHIC|STALEMATE

browser_evaluate({
  script: "document.querySelectorAll('#modal-stats dd').length"
})  # expect >= 4

# 5. Rematch
browser_click({ ref: "#play-again" })
browser_wait({ ref: "#win-modal", state: "hidden", timeout: 5000 })

# 6. Done
browser_close()
```

Run the same script against `https://auto-battler.netlify.app` to verify the
production deployment.
