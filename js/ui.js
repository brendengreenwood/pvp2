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

export function renderCard(who, p) {
  $(`${who}-icon`).textContent = p.icon;
  $(`${who}-classname`).textContent = p.class;
  const hpPct = (p.hp / p.max_hp) * 100;
  const hpFill = $(`${who}-hp-fill`);
  hpFill.style.width = hpPct + "%";
  hpFill.classList.remove("low", "crit");
  if (hpPct <= 25 && p.hp > 0) hpFill.classList.add("crit");
  else if (hpPct <= 50) hpFill.classList.add("low");
  $(`${who}-hp`).textContent = `${p.hp.toFixed(1)} / ${p.max_hp}`;
  const pwrPct = Math.min(100, p.power * 40);
  $(`${who}-pwr-fill`).style.width = pwrPct + "%";
  $(`${who}-pwr`).textContent = p.power.toFixed(1);
  const card = $(`${who}-card`);
  card.classList.toggle("dead", p.hp <= 0);
  card.classList.toggle("rooted", (p.rooted || 0) > 0);
  renderAbilities(who, p);
  // Render buff pills
  renderBuffs(who, p);
}

export function renderBuffs(who, p) {
  let row = document.querySelector(`#${who}-card .buff-row`);
  if (!row) {
    row = document.createElement("div");
    row.className = "buff-row";
    document.getElementById(`${who}-card`).appendChild(row);
  }
  row.innerHTML = "";
  const buffs = p.buffs || [];
  for (const b of buffs) {
    const pill = document.createElement("span");
    pill.className = "buff-pill";
    pill.title = b.name;
    pill.innerHTML = `<span class="buff-icon">${b.icon}</span>`;
    if (b.turns > 0) pill.innerHTML += `<span>${b.turns}</span>`;
    row.appendChild(pill);
  }
}

export function renderAbilities(who, p) {
  const wrap = $(`${who}-abilities`);
  wrap.innerHTML = "";
  const abilities = p.abilities || [];
  for (const a of abilities) {
    const cooling = a.cooldown_max && a.cooldown_left > 0;
    const ready = (a.kind === "special" || a.kind === "reaction") && !cooling;
    const dead = p.hp <= 0;
    const el = document.createElement("div");
    el.className = `ability ${a.kind}` +
      (cooling ? " cooling" : "") +
      (ready ? " ready" : "") +
      (dead ? " dead" : "");
    el.dataset.key = a.key;

    const meta = [];
    meta.push(`<span><b>R</b>${a.range}</span>`);
    if (a.radius) meta.push(`<span><b>AoE</b>${a.radius}</span>`);

    let chargeBadge;
    if (a.kind === "basic") {
      chargeBadge = `<span class="ability-charge ready">Ready</span>`;
    } else if (cooling) {
      chargeBadge = `<span class="ability-charge cooling">${a.cooldown_left}/${a.cooldown_max}</span>`;
    } else {
      chargeBadge = `<span class="ability-charge ready">Ready</span>`;
    }

    let cdBar = "";
    if (a.cooldown_max) {
      const fillPct = cooling ? (a.cooldown_left / a.cooldown_max) * 100 : 0;
      cdBar = `<div class="ability-cd-bar"><div class="ability-cd-fill" style="width:${fillPct}%"></div></div>`;
    }

    el.innerHTML = `
      <div class="ability-head">
        <span class="ability-icon">${a.icon}</span>
        <span class="ability-name">${a.name}</span>
        ${chargeBadge}
      </div>
      <div class="ability-meta">${meta.join("")}</div>
      ${cdBar}
    `;
    wrap.appendChild(el);
  }
}

export function renderPups(s) {
  const wrap = $("pups");
  wrap.innerHTML = "";
  for (const init of game.allInitialPups || []) {
    const stillThere = s.objects.find(o => o.x === init.x && o.y === init.y);
    const div = document.createElement("div");
    div.className = "pup" + (stillThere ? "" : " collected");
    const icon = init.icon || PUP_ICON;
    const name = init.name || "Power Orb";
    div.innerHTML = `
      <div class="pup-icon">${icon}</div>
      <div class="pup-val">${name}</div>
      <div class="pup-pos">+${init.value}</div>
    `;
    wrap.appendChild(div);
  }
}

export function setPhase(text) { $("phase").textContent = text; }

export function setPlayBtn(playing) {
  const btn = $("play");
  const icon = btn.querySelector(".play-icon");
  const label = btn.querySelector(".play-label");
  if (playing) {
    icon.textContent = "\u23F8";
    label.textContent = "Playing";
  } else {
    icon.textContent = "\u25B6";
    label.textContent = "Play";
  }
}

export function log(msg, kind) {
  kind = kind || "system";
  const el = $("log");
  const e = document.createElement("div");
  e.className = "log-entry " + kind;
  e.textContent = msg;
  el.insertBefore(e, el.firstChild);
  while (el.children.length > 80) el.removeChild(el.lastChild);
}

export function setActiveTurn(who) {
  $("p1-card").classList.remove("active-turn");
  $("p2-card").classList.remove("active-turn");
  if (who) $(`${who}-card`).classList.add("active-turn");
}

// Wrappers: adapt engine hex functions to return {x,y} objects for frontend use
export function hexNeighborsObj(x, y) {
  return hexNeighbors(x, y).map(([nx,ny]) => ({x:nx, y:ny}));
}
export function hexesWithinRadius(cx, cy, r) {
  return hexesInRange(cx, cy, r).map(([x,y]) => ({x, y}));
}

export async function playEvent(ev) {
  switch (ev.type) {
    case "turn_start": {
      sfx("turn", { volume: 0.4 });
      setActiveTurn(ev.who);
      setPhase(`${ev.who.toUpperCase()}'s turn`);
      log(`\u2014 ${ev.who.toUpperCase()}'s turn \u2014`, "system");
      await sleep(dur(PHASE.turnStart));
      break;
    }
    case "turn_end": { await sleep(dur(PHASE.turnEnd)); break; }
    case "think": {
      setPhase(`${ev.who.toUpperCase()} deciding...`);
      const card = $(`${ev.who}-card`);
      card.classList.add("thinking");
      await sleep(dur(PHASE.think));
      card.classList.remove("thinking");
      break;
    }
    case "move": {
      sfx("move", { volume: 0.5 });
      setPhase(`${ev.who.toUpperCase()} moves to (${ev.to.x},${ev.to.y})`);
      const player = ev.who === "p1" ? game.state.player1 : game.state.player2;
      await moveToken(ev.who, ev.from, ev.to, dur(PHASE.move));
      player.x = ev.to.x; player.y = ev.to.y;
      renderBoard(game.state);
      renderCard(ev.who, player);
      break;
    }
    case "pickup": {
      sfx("pickup");
      const pupName = ev.name || "Power Orb";
      const pupIcon = ev.icon || "";
      setPhase(`${ev.who.toUpperCase()} grabs ${pupIcon} ${pupName}`);
      pickupFlash(ev.at.x, ev.at.y, 450);
      const player = ev.who === "p1" ? game.state.player1 : game.state.player2;
      player.power = ev.power_after;
      game.state.objects = game.state.objects.filter(o => !(o.x === ev.at.x && o.y === ev.at.y));
      renderBoard(game.state);
      renderPups(game.state);
      floatNumber(ev.at.x, ev.at.y, `+${ev.value}`, "power");
      const fill = $(`${ev.who}-pwr-fill`);
      fill.classList.add("gain");
      setTimeout(() => fill.classList.remove("gain"), 600);
      // Sync buff data from server
      if (ev.buffs) {
        player.buffs = ev.buffs;
      }
      if (ev.hp_after !== undefined) {
        player.hp = ev.hp_after;
      }
      if (ev.max_hp_after !== undefined) {
        player.max_hp = ev.max_hp_after;
      }
      renderCard(ev.who, player);
      // Show buff description as floating text
      if (ev.buff_desc) {
        floatNumber(ev.at.x, ev.at.y, ev.buff_desc, ev.who);
      }
      log(`${ev.who.toUpperCase()} picks up ${pupIcon} ${pupName} +${ev.value}`, ev.who);
      await sleep(dur(PHASE.pickup));
      break;
    }
    case "cast": {
      sfx(ev.kind === "frost_nova" ? "freeze" : ev.kind === "blink" ? "blink" : "cast");
      const castVerb = ev.kind === "spell" ? "channeling spell"
        : ev.kind === "frost_nova" ? "channeling Frost Nova"
        : ev.kind === "blink" ? "preparing to blink"
        : "drawing arrow";
      setPhase(`${ev.owner.toUpperCase()} ${castVerb}...`);
      const card = $(`${ev.owner}-card`);
      card.classList.add("casting");
      setTimeout(() => card.classList.remove("casting"), dur(PHASE.cast) + 100);
      await sleep(dur(PHASE.cast));
      break;
    }
    case "projectile": {
      sfx(ev.kind === "spell" ? "spell" : "arrow");
      const verb = ev.kind === "spell" ? "casts" : "shoots";
      setPhase(`${ev.owner.toUpperCase()} ${verb}!`);
      const card = $(`${ev.owner}-card`);
      card.classList.add("attacking");
      setTimeout(() => card.classList.remove("attacking"), 500);
      log(`${ev.owner.toUpperCase()} ${verb} \u2192 (${ev.to.x},${ev.to.y}) [${ev.dmg} dmg]`, ev.owner);
      await animateProjectile(ev.from, ev.to, ev.owner, ev.kind);
      break;
    }
    case "leap_start": {
      sfx("leap");
      setPhase(`${ev.owner.toUpperCase()} winding up a heroic leap...`);
      const card = $(`${ev.owner}-card`);
      card.classList.add("casting");
      const tok = $(`tok-${ev.owner}`);
      if (tok) tok.classList.add("crouch");
      setTimeout(() => card.classList.remove("casting"), dur(PHASE.leapStart) + 100);
      setTimeout(() => { if (tok) tok.classList.remove("crouch"); }, dur(PHASE.leapStart) + 50);
      log(`${ev.owner.toUpperCase()} prepares to leap!`, ev.owner);
      await sleep(dur(PHASE.leapStart));
      break;
    }
    case "leap": {
      setPhase(`${ev.who.toUpperCase()} leaps to (${ev.to.x},${ev.to.y})!`);
      const player = ev.who === "p1" ? game.state.player1 : game.state.player2;
      await leapToken(ev.who, ev.from, ev.to, dur(PHASE.leapFlight));
      player.x = ev.to.x; player.y = ev.to.y;
      renderBoard(game.state);
      renderCard(ev.who, player);
      break;
    }
    case "shockwave": {
      sfx("shockwave");
      setPhase(`SHOCKWAVE!`);
      await shockwaveRing(ev.center, ev.owner, ev.radius, dur(PHASE.shockwave));
      break;
    }
        case "spell_aoe": {
      await spellAoeHighlight(ev.center, ev.owner, ev.radius, dur(PHASE.spellAoe));
      break;
    }
    case "impact": {
      sfx("hit");
      setPhase(`${ev.target.toUpperCase()} hit for ${ev.amount}!`);
      const player = ev.target === "p1" ? game.state.player1 : game.state.player2;
      player.hp = ev.hp_after;
      floatNumber(ev.at.x, ev.at.y, `-${ev.amount}`, "dmg");
      const fill = $(`${ev.target}-hp-fill`);
      fill.classList.add("flash");
      setTimeout(() => fill.classList.remove("flash"), 400);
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
      setPhase(`${ev.owner.toUpperCase()} reacts \u2014 evasive dodge!`);
      const card = $(`${ev.owner}-card`);
      if (card) { card.classList.add("casting"); }
      const tok = $(`tok-${ev.owner}`);
      if (tok) tok.classList.add("reacting");
      await sleep(dur(PHASE.reactStart));
      break;
    }
    case "dodge_leap": {
      const player = ev.who === "p1" ? game.state.player1 : game.state.player2;
      log(`\u{1F4A8} ${ev.who.toUpperCase()} dodges to (${ev.to.x},${ev.to.y})`, ev.who);
      await leapToken(ev.who, ev.from, ev.to, dur(PHASE.dodgeFlight));
      player.x = ev.to.x; player.y = ev.to.y;
      renderBoard(game.state);
      renderCard(ev.who, player);
      break;
    }
    case "react_end": {
      const card = $(`${ev.owner}-card`);
      if (card) { card.classList.remove("casting"); }
      const tok = $(`tok-${ev.owner}`);
      if (tok) tok.classList.remove("reacting");
      break;
    }
    case "frost_nova": {
      sfx("freeze");
      setPhase(`${ev.owner.toUpperCase()} unleashes Frost Nova!`);
      log(`${ev.owner.toUpperCase()} casts Frost Nova!`, ev.owner);
      await frostNovaEffect(ev.center, ev.owner, ev.radius, dur(PHASE.frostNova));
      break;
    }
    case "rooted": {
      setPhase(`${ev.target.toUpperCase()} is FROZEN in place!`);
      log(`${ev.target.toUpperCase()} rooted for ${ev.duration} turn(s)!`, "system");
      const rootTok = $(`tok-${ev.target}`);
      if (rootTok) { rootTok.classList.add("hit"); setTimeout(() => rootTok.classList.remove("hit"), 400); }
      floatNumber(ev.at.x, ev.at.y, "ROOTED", "dmg");
      await sleep(dur(PHASE.rootHold));
      break;
    }
    case "root_hold": {
      setPhase(`${ev.who.toUpperCase()} is frozen � can't move!`);
      log(`${ev.who.toUpperCase()} is rooted in place`, "system");
      await rootedPulse(ev.at.x, ev.at.y, dur(PHASE.rootHold));
      break;
    }
    case "blink": {
      sfx("blink");
      setPhase(`${ev.who.toUpperCase()} blinks away!`);
      log(`${ev.who.toUpperCase()} blinks to (${ev.to.x},${ev.to.y})`, ev.who);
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
        setPhase(`${ev.winner.toUpperCase()} wins the clash!`);
        log(`\u{1F4A5} Clash at (${ev.at.x},${ev.at.y}) \u2014 ${ev.winner.toUpperCase()} wins!`, ev.winner);
      } else {
        setPhase("Clash \u2014 equal power!");
        log(`\u{1F4A5} Clash at (${ev.at.x},${ev.at.y}) \u2014 equal power!`, "system");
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

    case "game_over": { sfx("victory"); setActiveTurn(null); setPhase("Game over"); break; }
  }
}