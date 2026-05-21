"""Inject client-side game engine into index.html, replacing the api() function."""
import re

with open("index.html", "r", encoding="utf-8") as f:
    html = f.read()

# The engine code to inject
ENGINE = r'''// =========================================================================
// CLIENT-SIDE GAME ENGINE (ported from pvp.py + server.py)
// =========================================================================
const GRID_SIZE = 11;
const MAX_HP = 5;

// Hex math — odd-r offset coordinates
function offsetToCube(x, y) {
  const xc = x - (y - (y & 1)) / 2 | 0;
  const zc = y;
  return [xc, -xc - zc, zc];
}
function hexDist(x1, y1, x2, y2) {
  const a = offsetToCube(x1, y1), b = offsetToCube(x2, y2);
  return (Math.abs(a[0]-b[0]) + Math.abs(a[1]-b[1]) + Math.abs(a[2]-b[2])) / 2;
}
const HEX_NBR_EVEN = [[-1,-1],[0,-1],[-1,0],[1,0],[-1,1],[0,1]];
const HEX_NBR_ODD  = [[0,-1],[1,-1],[-1,0],[1,0],[0,1],[1,1]];
function hexNeighbors(x, y) {
  const d = (y & 1) ? HEX_NBR_ODD : HEX_NBR_EVEN;
  return d.map(([dx,dy]) => [x+dx, y+dy]);
}
function inBounds(x, y) { return x >= 0 && x < GRID_SIZE && y >= 0 && y < GRID_SIZE; }
function hexesInRange(cx, cy, r) {
  const out = [];
  for (let y = Math.max(0, cy-r); y <= Math.min(GRID_SIZE-1, cy+r); y++)
    for (let x = Math.max(0, cx-r); x <= Math.min(GRID_SIZE-1, cx+r); x++)
      if (hexDist(cx, cy, x, y) <= r) out.push([x, y]);
  return out;
}

// Power-up defs
const POWERUP_DEFS = [
  ["Ember Shard","\u{1F525}",0.4,"ignite","Attacks burn for 0.5 DoT"],
  ["Arcane Prism","\u{1F48E}",0.5,"amplify","+30% damage to all abilities"],
  ["Void Crystal","\u{1F311}",0.6,"siphon","Attacks steal 25% as HP"],
  ["Storm Essence","\u26A1",0.4,"haste","+1 movement speed"],
  ["Blood Ruby","\u2764\uFE0F",0.5,"fortify","Heal 2 HP, +1 max HP"],
  ["Frost Gem","\u2744\uFE0F",0.3,"chill","40% chance to slow on hit"],
  ["Shadow Relic","\u{1F300}",0.4,"phase","Dodge the next attack"],
  ["Solar Fragment","\u2600\uFE0F",0.6,"radiance","+0.5 splash to nearby hexes"],
  ["Spirit Wisp","\u{1F47B}",0.3,"ghost_step","+1 speed for 3 turns"],
  ["Dragon Scale","\u{1F409}",0.7,"dragonhide","Take 25% less damage"],
];

class GamePlayer {
  constructor(className, x, y) {
    this.className = className;
    this.x = x; this.y = y; this.z = 0;
    this.power = 0; this.hp = MAX_HP; this.maxHp = MAX_HP;
    this.cooldown = 0; this.rootedTurns = 0;
    this.buffs = [];
    this.bonusSpeed = 0; this.dmgMult = 1.0; this.drMult = 1.0;
    this.hasPhase = false; this.burnDmg = 0; this.lifesteal = 0;
    this.splashDmg = 0; this.slowChance = 0;
    if (className === "warrior") {
      this.attackRange = 1; this.icon = "\u2694";
      this.leapRange = 4; this.leapRadius = 1; this.leapCooldown = 2;
    } else if (className === "archer") {
      this.attackRange = 4; this.icon = "\u{1F3F9}";
      this.dodgeRange = 2; this.dodgeCooldown = 3; this.dodgeCdLeft = 0;
    } else {
      this.attackRange = 6; this.icon = "\u{1F52E}";
      this.spellRadius = 1; this.spellCooldown = 3;
      this.novaRadius = 2; this.novaCooldown = 3; this.novaCdLeft = 0;
      this.rootDuration = 1;
      this.blinkRange = 3; this.blinkCooldown = 2; this.blinkCdLeft = 0;
    }
  }
  alive() { return this.hp > 0; }
  distTo(o) { return hexDist(this.x, this.y, o.x, o.y); }
  move(x, y) { this.x = x; this.y = y; }
  leapDamage() { return 2.0 + this.power * 0.8; }
  shotDamage() { return 1 + this.power * 0.5; }
  spellDamage() { return 2 + this.power; }
  canDodge() { return this.alive() && this.dodgeCdLeft === 0; }
  canNova() { return this.alive() && this.novaCdLeft === 0; }
  canBlink() { return this.alive() && this.blinkCdLeft === 0; }
  takeDamage(amt) { this.hp = Math.max(0, this.hp - amt); }

  pickup(obj) {
    if (obj.heldBy !== null) return;
    if (this.x !== obj.x || this.y !== obj.y) return;
    obj.heldBy = this;
    this.power += obj.value;
    if (obj.buffKey) this._applyBuff(obj);
  }

  _applyBuff(obj) {
    const key = obj.buffKey;
    const buff = { key, name: obj.name, icon: obj.icon, turns: -1 };
    if (key === "ignite") this.burnDmg += 0.5;
    else if (key === "amplify") this.dmgMult += 0.3;
    else if (key === "siphon") this.lifesteal += 0.25;
    else if (key === "haste") this.bonusSpeed += 1;
    else if (key === "fortify") { this.hp = Math.min(this.hp + 2, this.maxHp + 1); this.maxHp += 1; }
    else if (key === "chill") this.slowChance += 0.4;
    else if (key === "phase") { this.hasPhase = true; buff.turns = 1; }
    else if (key === "radiance") this.splashDmg += 0.5;
    else if (key === "ghost_step") { this.bonusSpeed += 1; buff.turns = 3; }
    else if (key === "dragonhide") this.drMult *= 0.75;
    this.buffs.push(buff);
  }

  tickBuffs() {
    const still = [];
    for (const b of this.buffs) {
      if (b.turns > 0) b.turns--;
      if (b.turns === 0) {
        if (b.key === "ghost_step") this.bonusSpeed = Math.max(0, this.bonusSpeed - 1);
      } else { still.push(b); }
    }
    this.buffs = still;
  }

  tickCooldown() {
    if (this.cooldown > 0) this.cooldown--;
    if (this.rootedTurns > 0) this.rootedTurns--;
    this.tickBuffs();
    if (this.className === "archer" && this.dodgeCdLeft > 0) this.dodgeCdLeft--;
    if (this.className === "caster") {
      if (this.novaCdLeft > 0) this.novaCdLeft--;
      if (this.blinkCdLeft > 0) this.blinkCdLeft--;
    }
  }

  hasBuff(key) { return this.buffs.some(b => b.key === key); }
}

class GameObj {
  constructor(x, y, value, name, icon, buffKey) {
    this.x = x; this.y = y; this.value = value;
    this.name = name; this.icon = icon; this.buffKey = buffKey;
    this.heldBy = null;
  }
}

function shuffled(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.random() * (i + 1) | 0;
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function createObjects(count = 5) {
  const excluded = new Set();
  for (const [sx, sy] of [[0,0],[GRID_SIZE-1,GRID_SIZE-1]]) {
    for (let dx = -2; dx <= 2; dx++)
      for (let dy = -2; dy <= 2; dy++)
        excluded.add(`${sx+dx},${sy+dy}`);
  }
  const cands = [];
  for (let x = 0; x < GRID_SIZE; x++)
    for (let y = 0; y < GRID_SIZE; y++)
      if (!excluded.has(`${x},${y}`)) cands.push([x, y]);
  const positions = shuffled(cands).slice(0, count);
  const picks = shuffled(POWERUP_DEFS).slice(0, count);
  return positions.map((pos, i) =>
    new GameObj(pos[0], pos[1], picks[i][2], picks[i][0], picks[i][1], picks[i][3])
  );
}

function stepToward(p, tx, ty) {
  if (p.x === tx && p.y === ty) return;
  let best = null, bestD = hexDist(p.x, p.y, tx, ty);
  for (const [nx, ny] of hexNeighbors(p.x, p.y)) {
    if (!inBounds(nx, ny)) continue;
    const d = hexDist(nx, ny, tx, ty);
    if (d < bestD) { bestD = d; best = [nx, ny]; }
  }
  if (best) p.move(best[0], best[1]);
}

function stepAway(p, fx, fy) {
  let best = null, bestD = hexDist(p.x, p.y, fx, fy);
  for (const [nx, ny] of hexNeighbors(p.x, p.y)) {
    if (!inBounds(nx, ny)) continue;
    const d = hexDist(nx, ny, fx, fy);
    if (d > bestD) { bestD = d; best = [nx, ny]; }
  }
  if (best) p.move(best[0], best[1]);
}

function nearestUnclaimed(p, objects) {
  let best = null, bestScore = -1;
  for (const o of objects) {
    if (o.heldBy !== null) continue;
    const d = hexDist(p.x, p.y, o.x, o.y);
    const score = o.value / Math.max(d, 0.1);
    if (score > bestScore) { bestScore = score; best = o; }
  }
  return best;
}

function retreatTarget(p, threat) {
  let best = [p.x, p.y], bestD = hexDist(p.x, p.y, threat.x, threat.y);
  for (const [nx, ny] of hexNeighbors(p.x, p.y)) {
    if (!inBounds(nx, ny)) continue;
    const d = hexDist(nx, ny, threat.x, threat.y);
    if (d > bestD) { bestD = d; best = [nx, ny]; }
  }
  return best;
}

function decideMove(p, other, objects) {
  const obj = nearestUnclaimed(p, objects);
  if (p.className === "warrior") {
    if (p.power > other.power) return [other.x, other.y];
    if (obj) return [obj.x, obj.y];
    return [other.x, other.y];
  }
  if (p.className === "archer") {
    const d = p.distTo(other);
    if (obj && d > p.attackRange) {
      if (hexDist(p.x, p.y, obj.x, obj.y) <= d) return [obj.x, obj.y];
    }
    if (d < p.attackRange - 1) return retreatTarget(p, other);
    if (d > p.attackRange) return [other.x, other.y];
    if (obj) return [obj.x, obj.y];
    return [p.x, p.y];
  }
  if (p.className === "caster") {
    const d = p.distTo(other);
    if (d < p.attackRange - 1) return retreatTarget(p, other);
    if (obj) return [obj.x, obj.y];
    if (d > p.attackRange) return [other.x, other.y];
    return [p.x, p.y];
  }
  return [other.x, other.y];
}

function pickLeapTarget(actor, opponent) {
  let best = null, bestD = 999;
  for (const [lx, ly] of hexesInRange(actor.x, actor.y, actor.leapRange)) {
    if (lx === actor.x && ly === actor.y) continue;
    const dOpp = hexDist(lx, ly, opponent.x, opponent.y);
    if (dOpp > actor.leapRadius) continue;
    const dSelf = hexDist(actor.x, actor.y, lx, ly);
    if (dSelf < 2) continue;
    if (best === null || dOpp < bestD || (dOpp === bestD && dSelf < hexDist(actor.x, actor.y, best[0], best[1]))) {
      bestD = dOpp; best = [lx, ly];
    }
  }
  return best;
}

// Engine state
let engine = { p1: null, p2: null, objects: [], winner: null };

function serializePlayer(p) {
  return {
    class: p.className, icon: p.icon,
    x: p.x, y: p.y, z: p.z,
    power: Math.round(p.power * 100) / 100,
    hp: Math.round(p.hp * 100) / 100,
    max_hp: p.maxHp, range: p.attackRange,
    cooldown: p.cooldown, rooted: p.rootedTurns,
    abilities: abilitiesFor(p),
    buffs: p.buffs.map(b => ({ key: b.key, name: b.name, icon: b.icon, turns: b.turns })),
  };
}

function abilitiesFor(p) {
  if (p.className === "warrior") return [
    { key:"strike", name:"Strike", icon:"\u2694", kind:"basic", range:p.attackRange, radius:null, cooldown_max:null, cooldown_left:0 },
    { key:"leap", name:"Heroic Leap", icon:"\u{1F4AA}", kind:"special", range:p.leapRange, radius:p.leapRadius, cooldown_max:p.leapCooldown, cooldown_left:p.cooldown },
  ];
  if (p.className === "archer") return [
    { key:"shot", name:"Power Shot", icon:"\u{1F3F9}", kind:"basic", range:p.attackRange, radius:null, cooldown_max:null, cooldown_left:0 },
    { key:"dodge", name:"Evasive Dodge", icon:"\u{1F4A8}", kind:"reaction", range:p.dodgeRange, radius:null, cooldown_max:p.dodgeCooldown, cooldown_left:p.dodgeCdLeft },
  ];
  if (p.className === "caster") return [
    { key:"bolt", name:"Arcane Bolt", icon:"\u{1F52E}", kind:"special", range:p.attackRange, radius:p.spellRadius, cooldown_max:p.spellCooldown, cooldown_left:p.cooldown },
    { key:"frost_nova", name:"Frost Nova", icon:"\u2744", kind:"special", range:0, radius:p.novaRadius, cooldown_max:p.novaCooldown, cooldown_left:p.novaCdLeft },
    { key:"blink", name:"Blink", icon:"\u26A1", kind:"special", range:p.blinkRange, radius:null, cooldown_max:p.blinkCooldown, cooldown_left:p.blinkCdLeft },
  ];
  return [];
}

function finalState() {
  const unclaimed = engine.objects.filter(o => o.heldBy === null);
  return {
    grid: GRID_SIZE,
    player1: serializePlayer(engine.p1),
    player2: serializePlayer(engine.p2),
    objects: unclaimed.map(o => ({ x:o.x, y:o.y, value:o.value, name:o.name, icon:o.icon, buff_key:o.buffKey })),
    game_over: engine.winner !== null,
    winner: engine.winner,
  };
}

function getBuffDesc(key) {
  const pw = POWERUP_DEFS.find(p => p[3] === key);
  return pw ? pw[4] : "";
}

function applyHitEffects(attacker, defender, rawDmg, events, owner, target) {
  let dmg = rawDmg * attacker.dmgMult;
  if (defender.hasPhase) {
    defender.hasPhase = false;
    defender.buffs = defender.buffs.filter(b => b.key !== "phase");
    events.push({ type:"buff_trigger", who:target, buff:"phase", text:"PHASED!", at:{x:defender.x, y:defender.y} });
    return 0;
  }
  dmg *= defender.drMult;
  dmg = Math.round(dmg * 100) / 100;
  defender.takeDamage(dmg);
  if (attacker.lifesteal > 0 && dmg > 0) {
    const heal = Math.round(dmg * attacker.lifesteal * 100) / 100;
    attacker.hp = Math.min(attacker.hp + heal, attacker.maxHp);
    events.push({ type:"buff_trigger", who:owner, buff:"siphon", text:`+${heal.toFixed(1)}`, at:{x:attacker.x, y:attacker.y} });
  }
  if (attacker.burnDmg > 0 && defender.alive()) {
    const burn = Math.round(attacker.burnDmg * 100) / 100;
    defender.takeDamage(burn);
    events.push({ type:"buff_trigger", who:owner, buff:"ignite", text:`\u{1F525}${burn.toFixed(1)}`, at:{x:defender.x, y:defender.y} });
  }
  if (attacker.splashDmg > 0) {
    events.push({ type:"buff_trigger", who:owner, buff:"radiance", text:"\u2600\uFE0Fsplash", at:{x:attacker.x, y:attacker.y} });
  }
  if (attacker.slowChance > 0 && Math.random() < attacker.slowChance && defender.alive()) {
    defender.rootedTurns = Math.max(defender.rootedTurns, 1);
    events.push({ type:"buff_trigger", who:owner, buff:"chill", text:"\u2744\uFE0Fslow", at:{x:defender.x, y:defender.y} });
  }
  return dmg;
}

function tryLeap(actor, opponent, events) {
  if (actor.className !== "warrior") return false;
  if (actor.cooldown > 0) return false;
  const d = actor.distTo(opponent);
  if (d < 2 || d > actor.leapRange + actor.leapRadius) return false;
  const tgt = pickLeapTarget(actor, opponent);
  if (!tgt) return false;
  const owner = actor === engine.p1 ? "p1" : "p2";
  const targetWho = owner === "p1" ? "p2" : "p1";
  const fx = actor.x, fy = actor.y;
  events.push({ type:"leap_start", owner });
  events.push({ type:"leap", who:owner, from:{x:fx,y:fy}, to:{x:tgt[0],y:tgt[1]} });
  actor.move(tgt[0], tgt[1]);
  events.push({ type:"shockwave", owner, center:{x:tgt[0],y:tgt[1]}, radius:actor.leapRadius });
  if (hexDist(tgt[0], tgt[1], opponent.x, opponent.y) <= actor.leapRadius) {
    const raw = Math.round(actor.leapDamage() * 100) / 100;
    const actual = applyHitEffects(actor, opponent, raw, events, owner, targetWho);
    events.push({ type:"impact", kind:"leap", target:targetWho, amount:actual, hp_after:Math.round(opponent.hp*100)/100, at:{x:opponent.x,y:opponent.y} });
    if (opponent.alive()) tryReactDodge(opponent, actor, events);
  }
  actor.cooldown = actor.leapCooldown;
  return true;
}

function tryReactDodge(defender, attacker, events) {
  if (defender.className !== "archer") return false;
  if (!defender.canDodge()) return false;
  let best = null, bestD = hexDist(defender.x, defender.y, attacker.x, attacker.y);
  for (const [cx, cy] of hexesInRange(defender.x, defender.y, defender.dodgeRange)) {
    if (cx === attacker.x && cy === attacker.y) continue;
    if (cx === defender.x && cy === defender.y) continue;
    const d = hexDist(cx, cy, attacker.x, attacker.y);
    if (d > bestD) { bestD = d; best = [cx, cy]; }
  }
  if (!best) return false;
  const owner = defender === engine.p1 ? "p1" : "p2";
  events.push({ type:"react_start", owner, kind:"dodge" });
  events.push({ type:"dodge_leap", who:owner, from:{x:defender.x,y:defender.y}, to:{x:best[0],y:best[1]} });
  defender.move(best[0], best[1]);
  defender.dodgeCdLeft = defender.dodgeCooldown;
  events.push({ type:"react_end", owner, kind:"dodge" });
  return true;
}

function tryFrostNova(actor, opponent, events) {
  if (actor.className !== "caster") return false;
  if (!actor.canNova()) return false;
  if (actor.distTo(opponent) > actor.novaRadius) return false;
  const owner = actor === engine.p1 ? "p1" : "p2";
  const target = owner === "p1" ? "p2" : "p1";
  events.push({ type:"cast", owner, kind:"frost_nova" });
  events.push({ type:"frost_nova", owner, center:{x:actor.x,y:actor.y}, radius:actor.novaRadius });
  opponent.rootedTurns = actor.rootDuration;
  events.push({ type:"rooted", target, duration:actor.rootDuration, at:{x:opponent.x,y:opponent.y} });
  actor.novaCdLeft = actor.novaCooldown;
  return true;
}

function tryBlink(actor, opponent, events) {
  if (actor.className !== "caster") return false;
  if (!actor.canBlink()) return false;
  if (actor.distTo(opponent) > 3) return false;
  const owner = actor === engine.p1 ? "p1" : "p2";
  const fx = actor.x, fy = actor.y;
  let best = null, bestD = actor.distTo(opponent);
  for (const [bx, by] of hexesInRange(actor.x, actor.y, actor.blinkRange)) {
    if (bx === actor.x && by === actor.y) continue;
    if (bx === opponent.x && by === opponent.y) continue;
    const bd = hexDist(bx, by, opponent.x, opponent.y);
    if (bd > bestD) { bestD = bd; best = [bx, by]; }
  }
  if (!best) return false;
  events.push({ type:"cast", owner, kind:"blink" });
  events.push({ type:"blink", who:owner, from:{x:fx,y:fy}, to:{x:best[0],y:best[1]} });
  actor.move(best[0], best[1]);
  actor.blinkCdLeft = actor.blinkCooldown;
  return true;
}

function tryAttack(attacker, defender, events) {
  const owner = attacker === engine.p1 ? "p1" : "p2";
  const target = owner === "p1" ? "p2" : "p1";
  if (attacker.className === "archer") {
    const d = attacker.distTo(defender);
    if (d <= attacker.attackRange && d >= 1) {
      const raw = Math.round(attacker.shotDamage() * 100) / 100;
      events.push({ type:"cast", owner, kind:"arrow" });
      events.push({ type:"projectile", owner, kind:"arrow", from:{x:attacker.x,y:attacker.y}, to:{x:defender.x,y:defender.y}, dmg:raw });
      const actual = applyHitEffects(attacker, defender, raw, events, owner, target);
      events.push({ type:"impact", kind:"arrow", target, amount:actual, hp_after:Math.round(defender.hp*100)/100, at:{x:defender.x,y:defender.y} });
      if (defender.alive()) tryReactDodge(defender, attacker, events);
    }
  } else if (attacker.className === "caster") {
    if (attacker.cooldown > 0) return;
    const d = attacker.distTo(defender);
    if (d <= attacker.attackRange) {
      const raw = Math.round(attacker.spellDamage() * 100) / 100;
      events.push({ type:"cast", owner, kind:"spell" });
      events.push({ type:"projectile", owner, kind:"spell", from:{x:attacker.x,y:attacker.y}, to:{x:defender.x,y:defender.y}, dmg:raw });
      events.push({ type:"spell_aoe", owner, center:{x:defender.x,y:defender.y}, radius:attacker.spellRadius });
      const actual = applyHitEffects(attacker, defender, raw, events, owner, target);
      events.push({ type:"impact", kind:"spell", target, amount:actual, hp_after:Math.round(defender.hp*100)/100, at:{x:defender.x,y:defender.y} });
      if (defender.alive()) tryReactDodge(defender, attacker, events);
      attacker.cooldown = attacker.spellCooldown;
    }
  }
}

function checkHpWinner() {
  if (!engine.p1.alive() && !engine.p2.alive()) engine.winner = "tie";
  else if (!engine.p1.alive()) engine.winner = "player2";
  else if (!engine.p2.alive()) engine.winner = "player1";
  return engine.winner;
}

function takeTurn(actor, opponent, who, events) {
  if (!actor.alive()) return;
  events.push({ type:"turn_start", who });
  events.push({ type:"think", who });
  const isRooted = actor.rootedTurns > 0;
  let moved = false;
  if (!isRooted && tryBlink(actor, opponent, events)) moved = true;
  if (!isRooted && !moved && tryLeap(actor, opponent, events)) moved = true;
  if (!moved) {
    if (isRooted) {
      events.push({ type:"root_hold", who, at:{x:actor.x, y:actor.y} });
    } else {
      const [tx, ty] = decideMove(actor, opponent, engine.objects);
      const fromX = actor.x, fromY = actor.y;
      stepToward(actor, tx, ty);
      for (let i = 1; i < 1 + actor.bonusSpeed; i++) stepToward(actor, tx, ty);
      if (actor.x !== fromX || actor.y !== fromY)
        events.push({ type:"move", who, from:{x:fromX,y:fromY}, to:{x:actor.x,y:actor.y} });
    }
  }
  for (const obj of engine.objects) {
    if (obj.heldBy !== null) continue;
    if (actor.x === obj.x && actor.y === obj.y) {
      actor.pickup(obj);
      events.push({
        type:"pickup", who, at:{x:obj.x,y:obj.y}, value:obj.value,
        name:obj.name, icon:obj.icon, buff_key:obj.buffKey,
        buff_desc:getBuffDesc(obj.buffKey),
        power_after:Math.round(actor.power*100)/100,
        hp_after:Math.round(actor.hp*100)/100,
        max_hp_after:actor.maxHp,
        buffs:actor.buffs.map(b => ({key:b.key, name:b.name, icon:b.icon, turns:b.turns})),
      });
      break;
    }
  }
  tryFrostNova(actor, opponent, events);
  tryAttack(actor, opponent, events);
  actor.tickCooldown();
  if (actor.x === opponent.x && actor.y === opponent.y) {
    if (actor.power > opponent.power) {
      opponent.hp = 0;
      events.push({ type:"clash", winner:who, loser:(who==="p1"?"p2":"p1"), at:{x:actor.x,y:actor.y} });
      engine.winner = who === "p1" ? "player1" : "player2";
    } else if (opponent.power > actor.power) {
      actor.hp = 0;
      events.push({ type:"clash", winner:(who==="p1"?"p2":"p1"), loser:who, at:{x:actor.x,y:actor.y} });
      engine.winner = who === "p1" ? "player2" : "player1";
    } else {
      events.push({ type:"clash", winner:null, loser:null, at:{x:actor.x,y:actor.y} });
    }
  }
  events.push({ type:"turn_end", who });
}

function engineConfig(c1, c2) {
  engine.p1 = new GamePlayer(c1, 0, 0);
  engine.p2 = new GamePlayer(c2, GRID_SIZE-1, GRID_SIZE-1);
  engine.objects = createObjects();
  engine.winner = null;
  return finalState();
}

function engineStep() {
  if (engine.winner) return { events: [], final: finalState() };
  const events = [];
  takeTurn(engine.p1, engine.p2, "p1", events);
  checkHpWinner();
  if (engine.winner) {
    events.push({ type:"game_over", winner:engine.winner });
    return { events, final: finalState() };
  }
  takeTurn(engine.p2, engine.p1, "p2", events);
  checkHpWinner();
  if (engine.winner) events.push({ type:"game_over", winner:engine.winner });
  return { events, final: finalState() };
}

function engineReset() {
  const c1 = engine.p1 ? engine.p1.className : "warrior";
  const c2 = engine.p2 ? engine.p2.className : "warrior";
  return engineConfig(c1, c2);
}

function engineState() {
  if (!engine.p1) engineConfig("warrior", "warrior");
  return finalState();
}
'''

# Find and replace the api() function
old_api = 'async function api(path, opts) {\n  const res = await fetch(path, opts);\n  return res.json();\n}\n'
# Try both line ending styles
if old_api not in html:
    old_api = old_api.replace('\n', '\r\n')

if old_api not in html:
    print("ERROR: Could not find api() function to replace!")
    import sys; sys.exit(1)

html = html.replace(old_api, ENGINE + '\n')

# Now replace the 4 API call sites
# 1. startGame: api("/config", ...) -> engineConfig(c1, c2)
html = html.replace(
    'const s = await api("/config", {\n    method: "POST",\n    headers: {"Content-Type": "application/json"},\n    body: JSON.stringify({ p1: c1, p2: c2 })\n  });',
    'const s = engineConfig(c1, c2);'
).replace(
    'const s = await api("/config", {\r\n    method: "POST",\r\n    headers: {"Content-Type": "application/json"},\r\n    body: JSON.stringify({ p1: c1, p2: c2 })\r\n  });',
    'const s = engineConfig(c1, c2);'
)

# 2. loop: api("/step", ...) -> engineStep()
html = html.replace(
    'const round = await api("/step", { method: "POST" });',
    'const round = engineStep();'
)

# 3. resetGame: api("/reset", ...) -> engineReset()
html = html.replace(
    'const s = await api("/reset", { method: "POST" });',
    'const s = engineReset();'
)

# 4. init IIFE: api("/state") -> engineState()
html = html.replace(
    'const s = await api("/state");',
    'const s = engineState();'
)

# Also need to remove the 'async' from startGame/resetGame/loop/init since they no longer need await for API calls
# Actually keep them async since they still use await sleep() etc.

with open("index.html", "w", encoding="utf-8") as f:
    f.write(html)

print("SUCCESS: Engine injected, API calls replaced.")
