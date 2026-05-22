import { sfx } from './sound.js';
import { $, PUP_ICON, PHASE, game, dur, sleep } from './shared.js';
import { getBuffDesc, hexNeighbors, hexesInRange } from './engine.js';
import {
  hexCenter3, renderBoard, ensurePlayerMesh, flashTile,
  moveToken, leapToken, shockwaveRing, spellAoeHighlight,
  frostNovaEffect, blinkEffect, rootedPulse, animateProjectile,
  floatNumber, tween, playerMeshes, pickupFlash, COLOR_P1, COLOR_P2,
  COLOR_TILE_P1, COLOR_TILE_P2,
} from './renderer.js';

// =========================================================================
// CONTENT DIRECTION — terminology + helpers
// =========================================================================
const CLASS_GLYPHS = { warrior: "⚔", archer: "✺", caster: "✦" };
const CLASS_NAMES = { warrior: "WARRIOR", archer: "ARCHER", caster: "CASTER" };

function toRoman(n) {
  if (n <= 0) return "0";
  const vals = [1000,900,500,400,100,90,50,40,10,9,5,4,1];
  const syms = ["M","CM","D","CD","C","XC","L","XL","X","IX","V","IV","I"];
  let r = "";
  for (let i = 0; i < vals.length; i++) {
    while (n >= vals[i]) { r += syms[i]; n -= vals[i]; }
  }
  return r;
}

/** Turn "p1" → capitalized class name from state */
function whoName(who) {
  const p = who === "p1" ? game.state.player1 : game.state.player2;
  return CLASS_NAMES[p?.class] || who.toUpperCase();
}

/** Article prefix for narration */
function theWho(who) {
  return `The ${whoName(who)}`;
}

// Track turn count for chronicle
let _turnCount = 0;

// =========================================================================
// HEADER HELPERS
// =========================================================================
export function setRound(n) {
  _turnCount = n;
  $("round").textContent = `ROUND ${toRoman(Math.ceil(n / 2))}`;
}

export function setTurnBanner(who) {
  const banner = $("turn-banner");
  banner.classList.remove("p1", "p2");
  if (!who) {
    $("turn-text").textContent = "AWAITING COMBATANTS";
    return;
  }
  banner.classList.add(who);
  $("turn-text").textContent = `${theWho(who).toUpperCase()} MOVES`;
}

export function setBoardStatus(text) {
  $("board-status").textContent = text;
}

export function updateChipNames() {
  const s = game.state;
  if (!s) return;
  $("p1-chip-name").textContent = CLASS_NAMES[s.player1?.class] || "P1";
  $("p2-chip-name").textContent = CLASS_NAMES[s.player2?.class] || "P2";
}

// =========================================================================
// PLAYER CARD
// =========================================================================
export function renderCard(who, p) {
  // class name + glyph
  const cn = $(`${who}-classname`);
  cn.textContent = CLASS_NAMES[p.class] || p.class.toUpperCase();
  cn.className = `arc-class-name ${who}`;

  $(`${who}-glyph`).textContent = CLASS_GLYPHS[p.class] || "✦";

  // Vitae bar
  const hpPct = Math.max(0, (p.hp / p.max_hp) * 100);
  const hpFill = $(`${who}-hp-fill`);
  hpFill.style.width = hpPct + "%";
  hpFill.classList.remove("low", "crit");
  if (hpPct <= 25 && p.hp > 0) hpFill.classList.add("crit");
  else if (hpPct <= 50) hpFill.classList.add("low");
  $(`${who}-hp`).innerHTML = `${p.hp.toFixed(1)} <span class="max">/ ${p.max_hp}</span>`;

  // Mana bar
  const pwrPct = Math.min(100, p.power * 40);
  $(`${who}-pwr-fill`).style.width = pwrPct + "%";
  $(`${who}-pwr`).textContent = p.power.toFixed(1);

  // Card state classes
  const card = $(`${who}-card`);
  card.classList.toggle("dead", p.hp <= 0);

  // Render sub-components
  renderAbilities(who, p);
  renderBuffs(who, p);
}

// =========================================================================
// BUFFS
// =========================================================================
export function renderBuffs(who, p) {
  const wrap = $(`${who}-buffs`);
  wrap.innerHTML = "";
  const buffs = p.buffs || [];
  if (buffs.length === 0) {
    wrap.innerHTML = '<span class="none">No enchantments</span>';
    return;
  }
  for (const b of buffs) {
    const el = document.createElement("div");
    el.className = "arc-buff";
    el.title = b.name;
    // Use brand symbol set instead of emoji where possible
    const icon = BUFF_GLYPHS[b.key] || b.icon || "✦";
    let inner = `<span>${icon}</span>`;
    if (b.turns > 0) inner += `<span class="dur">${b.turns}</span>`;
    el.innerHTML = inner;
    wrap.appendChild(el);
  }
}

const BUFF_GLYPHS = {
  ignite: "☀",
  amplify: "✦",
  siphon: "⟡",
  haste: "⚡",
  fortify: "↟",
  chill: "❄",
  phase: "⟡",
  radiance: "☀",
  ghost_step: "⟡",
  dragonhide: "↟",
};

// =========================================================================
// ABILITIES
// =========================================================================
export function renderAbilities(who, p) {
  const wrap = $(`${who}-abilities`);
  wrap.innerHTML = '<div class="arc-section-label">ABILITIES</div>';
  const abilities = p.abilities || [];
  for (const a of abilities) {
    const cooling = a.cooldown_max && a.cooldown_left > 0;
    const el = document.createElement("div");
    el.className = `arc-ab${cooling ? " cd" : ""}`;

    const glyph = CLASS_GLYPHS[p.class] || "✦";
    const sigil = cooling
      ? `<div class="arc-ab-sigil"><span class="cdn">${a.cooldown_left}</span></div>`
      : `<div class="arc-ab-sigil"><span class="glyph">${glyph}</span></div>`;

    const meta = [];
    meta.push(`Range <span class="v">${a.range}</span>`);
    if (a.radius) meta.push(`AoE <span class="v">${a.radius}</span>`);

    const sealClass = cooling ? "cd" : "ready";
    const sealText = cooling ? `T ${a.cooldown_left}` : "READY";

    el.innerHTML = `
      ${sigil}
      <div class="arc-ab-body">
        <div class="arc-ab-name">${a.name.toUpperCase()}</div>
        <div class="arc-ab-meta">${meta.join(" ❦ ")}</div>
      </div>
      <div class="arc-ab-seal ${sealClass}">${sealText}</div>
    `;
    wrap.appendChild(el);
  }
}

// =========================================================================
// RELICS (trophy case)
// =========================================================================
export function renderPups(s) {
  const wrap = $("gems");
  wrap.innerHTML = "";
  const count = { total: 0, claimed: 0 };
  for (const init of game.allInitialPups || []) {
    count.total++;
    const stillThere = s.objects.find(o => o.x === init.x && o.y === init.y);
    if (!stillThere) count.claimed++;
    const el = document.createElement("div");
    el.className = `arc-gem-slot${stillThere ? "" : " got"}`;
    const icon = init.icon || "✦";
    const name = init.name || "Relic";
    el.innerHTML = `
      <span class="gem-icon">${icon}</span>
      <span class="name">${name.split(" ").pop()}</span>
      <span class="val">+${init.value}</span>
    `;
    wrap.appendChild(el);
  }
  // Update trophy header
  const head = document.querySelector(".arc-trophies .arc-bottom-head .sub");
  if (head) {
    const remaining = count.total - count.claimed;
    head.textContent = `${remaining} of ${count.total} upon the field`;
  }
}

// =========================================================================
// CHRONICLE (combat log)
// =========================================================================
export function log(msg, kind) {
  kind = kind || "system";
  const wrap = $("chronicle");
  const row = document.createElement("div");
  row.className = `arc-scroll-row ${kind}`;

  const turnLabel = _turnCount > 0 ? `T ${_turnCount}` : "—";

  if (kind === "system") {
    row.innerHTML = `<span class="t">${turnLabel}</span><span>${msg}</span>`;
  } else {
    row.innerHTML = `<span class="t">${turnLabel}</span><span>${msg}</span>`;
  }

  // Insert after the header
  const header = wrap.querySelector(".arc-scroll-head");
  if (header && header.nextSibling) {
    wrap.insertBefore(row, header.nextSibling);
  } else {
    wrap.appendChild(row);
  }

  // Trim old entries
  const rows = wrap.querySelectorAll(".arc-scroll-row");
  while (rows.length > 60) {
    const last = rows[rows.length - 1];
    last.remove();
  }
}

// =========================================================================
// PHASE TEXT + PLAY BUTTON + ACTIVE TURN
// =========================================================================
export function setPhase(text) { $("phase").textContent = text; }

export function setPlayBtn(playing) {
  const btn = $("play");
  const swirl = btn.querySelector(".swirl");
  if (playing) {
    swirl.textContent = "⟡";
    btn.childNodes.forEach(n => {
      if (n.nodeType === 3 && n.textContent.trim()) n.textContent = " IN PROGRESS ";
    });
    btn.disabled = true;
  } else {
    swirl.textContent = "❦";
    btn.childNodes.forEach(n => {
      if (n.nodeType === 3 && n.textContent.trim()) n.textContent = " COMMENCE ";
    });
    btn.disabled = false;
  }
}

export function setActiveTurn(who) {
  $("p1-card").classList.remove("active");
  $("p2-card").classList.remove("active");
  if (who) $(`${who}-card`).classList.add("active");
  setTurnBanner(who);
}

// Wrappers: adapt engine hex functions to return {x,y} objects
export function hexNeighborsObj(x, y) {
  return hexNeighbors(x, y).map(([nx,ny]) => ({x:nx, y:ny}));
}
export function hexesWithinRadius(cx, cy, r) {
  return hexesInRange(cx, cy, r).map(([x,y]) => ({x, y}));
}

// =========================================================================
// PLAY EVENT — narrated combat events
// =========================================================================
export async function playEvent(ev) {
  switch (ev.type) {
    case "turn_start": {
      sfx("turn", { volume: 0.4 });
      _turnCount++;
      setActiveTurn(ev.who);
      setRound(_turnCount);
      setPhase(`${theWho(ev.who)} contemplates.`);
      log(`— ${theWho(ev.who)}'s turn —`, "system");
      await sleep(dur(PHASE.turnStart));
      break;
    }
    case "turn_end": { await sleep(dur(PHASE.turnEnd)); break; }
    case "think": {
      setPhase(`${theWho(ev.who)} ponders the next stratagem.`);
      await sleep(dur(PHASE.think));
      break;
    }
    case "move": {
      sfx("move", { volume: 0.5 });
      setPhase(`${theWho(ev.who)} advances.`);
      const player = ev.who === "p1" ? game.state.player1 : game.state.player2;
      await moveToken(ev.who, ev.from, ev.to, dur(PHASE.move));
      player.x = ev.to.x; player.y = ev.to.y;
      renderBoard(game.state);
      renderCard(ev.who, player);
      break;
    }
    case "pickup": {
      sfx("pickup");
      const pupName = ev.name || "Relic";
      const pupIcon = ev.icon || "✦";
      setPhase(`${theWho(ev.who)} claimed the ${pupName}.`);
      pickupFlash(ev.at.x, ev.at.y, 450);
      const player = ev.who === "p1" ? game.state.player1 : game.state.player2;
      player.power = ev.power_after;
      game.state.objects = game.state.objects.filter(o => !(o.x === ev.at.x && o.y === ev.at.y));
      renderBoard(game.state);
      renderPups(game.state);
      floatNumber(ev.at.x, ev.at.y, `+${ev.value}`, "power");
      if (ev.buffs) player.buffs = ev.buffs;
      if (ev.hp_after !== undefined) player.hp = ev.hp_after;
      if (ev.max_hp_after !== undefined) player.max_hp = ev.max_hp_after;
      renderCard(ev.who, player);
      if (ev.buff_desc) floatNumber(ev.at.x, ev.at.y, ev.buff_desc, ev.who);
      log(`<span class="who">${whoName(ev.who)}</span> claimed ${pupName}; mana swells. +${ev.value}`, ev.who);
      await sleep(dur(PHASE.pickup));
      break;
    }
    case "cast": {
      sfx(ev.kind === "frost_nova" ? "freeze" : ev.kind === "blink" ? "blink" : "cast");
      const castVerb = ev.kind === "spell" ? "channels a spell"
        : ev.kind === "frost_nova" ? "channels Frost Nova"
        : ev.kind === "blink" ? "prepares to blink"
        : "draws an arrow";
      setPhase(`${theWho(ev.owner)} ${castVerb}.`);
      await sleep(dur(PHASE.cast));
      break;
    }
    case "projectile": {
      sfx(ev.kind === "spell" ? "spell" : "arrow");
      const verb = ev.kind === "spell" ? "loosed Arcane Bolt" : "loosed an arrow";
      setPhase(`${theWho(ev.owner)} ${verb}!`);
      log(`<span class="who">${whoName(ev.owner)}</span> ${verb}. <span class="dmg">−${ev.dmg}</span>`, ev.owner);
      await animateProjectile(ev.from, ev.to, ev.owner, ev.kind);
      break;
    }
    case "leap_start": {
      sfx("leap");
      setPhase(`${theWho(ev.owner)} coils for a heroic leap.`);
      log(`<span class="who">${whoName(ev.owner)}</span> prepares to leap.`, ev.owner);
      await sleep(dur(PHASE.leapStart));
      break;
    }
    case "leap": {
      setPhase(`${theWho(ev.who)} leaps across the arena!`);
      const player = ev.who === "p1" ? game.state.player1 : game.state.player2;
      await leapToken(ev.who, ev.from, ev.to, dur(PHASE.leapFlight));
      player.x = ev.to.x; player.y = ev.to.y;
      renderBoard(game.state);
      renderCard(ev.who, player);
      break;
    }
    case "shockwave": {
      sfx("shockwave");
      setPhase("The ground trembles — shockwave!");
      await shockwaveRing(ev.center, ev.owner, ev.radius, dur(PHASE.shockwave));
      break;
    }
    case "spell_aoe": {
      await spellAoeHighlight(ev.center, ev.owner, ev.radius, dur(PHASE.spellAoe));
      break;
    }
    case "impact": {
      sfx("hit");
      const tName = whoName(ev.target);
      setPhase(`${tName} staggers. −${ev.amount}`);
      const player = ev.target === "p1" ? game.state.player1 : game.state.player2;
      player.hp = ev.hp_after;
      floatNumber(ev.at.x, ev.at.y, `−${ev.amount}`, "dmg");
      const card = $(`${ev.target}-card`);
      card.classList.add("hit");
      setTimeout(() => card.classList.remove("hit"), 400);
      const tok = $(`tok-${ev.target}`);
      if (tok) { tok.classList.add("hit"); setTimeout(() => tok.classList.remove("hit"), 400); }
      renderCard(ev.target, player);
      await sleep(dur(PHASE.impact));
      break;
    }
    case "react_start": {
      sfx("dodge");
      setPhase(`${theWho(ev.owner)} reacts — evasive dodge!`);
      await sleep(dur(PHASE.reactStart));
      break;
    }
    case "dodge_leap": {
      const player = ev.who === "p1" ? game.state.player1 : game.state.player2;
      log(`<span class="who">${whoName(ev.who)}</span> dodged aside.`, ev.who);
      await leapToken(ev.who, ev.from, ev.to, dur(PHASE.dodgeFlight));
      player.x = ev.to.x; player.y = ev.to.y;
      renderBoard(game.state);
      renderCard(ev.who, player);
      break;
    }
    case "react_end": {
      break;
    }
    case "frost_nova": {
      sfx("freeze");
      setPhase(`${theWho(ev.owner)} unleashes Frost Nova!`);
      log(`<span class="who">${whoName(ev.owner)}</span> unleashed Frost Nova.`, ev.owner);
      await frostNovaEffect(ev.center, ev.owner, ev.radius, dur(PHASE.frostNova));
      break;
    }
    case "rooted": {
      const tName = whoName(ev.target);
      setPhase(`${tName} is frozen in place!`);
      log(`${tName} rooted for ${ev.duration} turn(s).`, "system");
      const rootTok = $(`tok-${ev.target}`);
      if (rootTok) { rootTok.classList.add("hit"); setTimeout(() => rootTok.classList.remove("hit"), 400); }
      floatNumber(ev.at.x, ev.at.y, "FROZEN", "dmg");
      await sleep(dur(PHASE.rootHold));
      break;
    }
    case "root_hold": {
      setPhase(`${theWho(ev.who)} is frozen — cannot move.`);
      log(`${whoName(ev.who)} held fast by frost.`, "system");
      await rootedPulse(ev.at.x, ev.at.y, dur(PHASE.rootHold));
      break;
    }
    case "blink": {
      sfx("blink");
      setPhase(`${theWho(ev.who)} blinks through the veil!`);
      log(`<span class="who">${whoName(ev.who)}</span> blinked away.`, ev.who);
      const blinkPlayer = ev.who === "p1" ? game.state.player1 : game.state.player2;
      const blinkG = playerMeshes[ev.who];
      if (blinkG) blinkG.visible = false;
      await blinkEffect(ev.from, ev.to, ev.who, dur(PHASE.blink));
      blinkPlayer.x = ev.to.x; blinkPlayer.y = ev.to.y;
      if (blinkG) {
        const dest = hexCenter3(ev.to.x, ev.to.y);
        blinkG.position.set(dest.x, 0, dest.z);
        blinkG.visible = true;
      }
      renderBoard(game.state);
      renderCard(ev.who, blinkPlayer);
      break;
    }
    case "clash": {
      sfx("clash");
      const h = $(`h-${ev.at.x}-${ev.at.y}`);
      if (h) h.classList.add("both-here");
      if (ev.winner) {
        setPhase(`${whoName(ev.winner)} prevails in the clash!`);
        log(`<span class="who">${whoName(ev.winner)}</span> prevailed in melee.`, ev.winner);
      } else {
        setPhase("The clash ends in stalemate.");
        log("A stalemate — neither yields.", "system");
      }
      await sleep(dur(PHASE.clash));
      break;
    }
    case "buff_trigger": {
      sfx("pickup", { volume: 0.3, rate: 1.2 });
      floatNumber(ev.at.x, ev.at.y, ev.text, ev.who);
      setPhase(ev.text);
      await sleep(dur(PHASE.impact));
      break;
    }
    case "game_over": {
      sfx("victory");
      setActiveTurn(null);
      setPhase("The duel is decided.");
      break;
    }
  }
}
