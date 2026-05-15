"""Flask server: AI loop with class-aware behavior, transient combat effects.

Board is an 11x11 hex grid using odd-r offset coordinates. All distances and
neighbor lookups go through pvp.hex_distance / pvp.hex_neighbors.
"""
import random

from flask import Flask, jsonify, request, send_file
from pvp import (
    make_player, Object, battle, CLASSES,
    Warrior, Archer, Caster,
    hex_distance, hex_neighbors,
)

app = Flask(__name__)

GRID = 11

# Game state
player1 = make_player("warrior", x=0, y=0)
player2 = make_player("warrior", x=GRID - 1, y=GRID - 1)
objects = []
game_winner = None

# Power-up definitions: (name, icon, value, buff_key, description)
POWERUPS = [
    ("Ember Shard",    "🔥", 0.4, "ignite",     "Attacks burn for 0.5 DoT"),
    ("Arcane Prism",   "💎", 0.5, "amplify",    "+30% damage to all abilities"),
    ("Void Crystal",   "🌑", 0.6, "siphon",     "Attacks steal 25% as HP"),
    ("Storm Essence",  "⚡", 0.4, "haste",      "+1 movement speed"),
    ("Blood Ruby",     "❤️", 0.5, "fortify",    "Heal 2 HP, +1 max HP"),
    ("Frost Gem",      "❄️", 0.3, "chill",      "40% chance to slow on hit"),
    ("Shadow Relic",   "🌀", 0.4, "phase",      "Dodge the next attack"),
    ("Solar Fragment", "☀️", 0.6, "radiance",   "+0.5 splash to nearby hexes"),
    ("Spirit Wisp",    "👻", 0.3, "ghost_step", "+1 speed for 3 turns"),
    ("Dragon Scale",   "🐉", 0.7, "dragonhide", "Take 25% less damage"),
]


def create_objects(count=5):
    """Spawn `count` power-ups at random positions away from player spawns."""
    spawn_exclusion = {(0, 0), (GRID - 1, GRID - 1)}
    # Keep a 2-hex buffer around spawn points
    excluded = set()
    for sx, sy in spawn_exclusion:
        for dx in range(-2, 3):
            for dy in range(-2, 3):
                excluded.add((sx + dx, sy + dy))

    candidates = [(x, y) for x in range(GRID) for y in range(GRID)
                  if (x, y) not in excluded]
    positions = random.sample(candidates, min(count, len(candidates)))
    picks = random.sample(POWERUPS, min(count, len(POWERUPS)))
    return [
        Object(x=pos[0], y=pos[1], value=pw[2], name=pw[0], icon=pw[1],
               buff_key=pw[3])
        for pos, pw in zip(positions, picks)
    ]


def in_bounds(x, y):
    return 0 <= x < GRID and 0 <= y < GRID


def hexes_within_range(cx, cy, r):
    """All in-bounds hexes within hex distance r of (cx, cy), including center."""
    cells = []
    for y in range(max(0, cy - r), min(GRID, cy + r + 1)):
        for x in range(max(0, cx - r), min(GRID, cx + r + 1)):
            if hex_distance(cx, cy, x, y) <= r:
                cells.append((x, y))
    return cells


def step_toward(player, target_x, target_y):
    """Move one hex toward the target along the shortest hex path."""
    if player.x == target_x and player.y == target_y:
        return
    best = None
    best_d = hex_distance(player.x, player.y, target_x, target_y)
    for nx, ny in hex_neighbors(player.x, player.y):
        if not in_bounds(nx, ny):
            continue
        d = hex_distance(nx, ny, target_x, target_y)
        if d < best_d:
            best_d = d
            best = (nx, ny)
    if best:
        player.move(best[0], best[1])


def step_away(player, from_x, from_y):
    """Move one hex away from (from_x, from_y) — maximize distance."""
    cur_d = hex_distance(player.x, player.y, from_x, from_y)
    best = None
    best_d = cur_d
    for nx, ny in hex_neighbors(player.x, player.y):
        if not in_bounds(nx, ny):
            continue
        d = hex_distance(nx, ny, from_x, from_y)
        if d > best_d:
            best_d = d
            best = (nx, ny)
    if best:
        player.move(best[0], best[1])


def nearest_unclaimed(player):
    best, best_score = None, -1
    for obj in objects:
        if obj.held_by is not None:
            continue
        d = hex_distance(player.x, player.y, obj.x, obj.y)
        score = obj.value / max(d, 0.1)
        if score > best_score:
            best_score, best = score, obj
    return best


def retreat_target(player, threat):
    """Pick the in-bounds neighbor hex furthest from the threat (used as a
    movement target so step_toward/step_away both behave consistently)."""
    cur_d = hex_distance(player.x, player.y, threat.x, threat.y)
    best = (player.x, player.y)
    best_d = cur_d
    for nx, ny in hex_neighbors(player.x, player.y):
        if not in_bounds(nx, ny):
            continue
        d = hex_distance(nx, ny, threat.x, threat.y)
        if d > best_d:
            best_d = d
            best = (nx, ny)
    return best


def decide_move(player, other):
    """Class-specific movement logic. Returns target (x, y) in odd-r coords."""
    obj = nearest_unclaimed(player)

    if isinstance(player, Warrior):
        # If stronger, hunt. Else grab nearest power-up. Else hunt.
        if player.power > other.power:
            return (other.x, other.y)
        if obj:
            return (obj.x, obj.y)
        return (other.x, other.y)

    if isinstance(player, Archer):
        d = player.dist_to(other)
        # Kite: stay at attack_range. If too close, back off. If too far, close in.
        # But also grab nearby power-ups when safe.
        if obj and d > player.attack_range:
            obj_d = hex_distance(player.x, player.y, obj.x, obj.y)
            if obj_d <= d:
                return (obj.x, obj.y)
        if d < player.attack_range - 1:
            return retreat_target(player, other)
        if d > player.attack_range:
            return (other.x, other.y)
        # in the sweet spot — hold or sidestep toward a power-up
        if obj:
            return (obj.x, obj.y)
        return (player.x, player.y)

    if isinstance(player, Caster):
        d = player.dist_to(other)
        # Casters prefer power-ups (damage scales with power) and stay at max range.
        if d < player.attack_range - 1:
            return retreat_target(player, other)
        if obj:
            return (obj.x, obj.y)
        if d > player.attack_range:
            return (other.x, other.y)
        return (player.x, player.y)

    return (other.x, other.y)


def pick_leap_target(actor, opponent):
    """Choose the best landing hex for a heroic leap, or None if no good option.

    Strategy:
      - candidates: in-bounds hexes within leap_range that aren't the actor's
        current hex.
      - require the landing hex be within leap_radius of the opponent (so the
        shockwave actually hits).
      - prefer NOT landing on the opponent's hex unless we'd win that clash.
      - among valid options, pick the one closest to a free power-up (tiebreak),
        else closest to the opponent.
    """
    candidates = []
    for (lx, ly) in hexes_within_range(actor.x, actor.y, actor.leap_range):
        if (lx, ly) == (actor.x, actor.y):
            continue
        # Shockwave must reach opponent
        if hex_distance(lx, ly, opponent.x, opponent.y) > actor.leap_radius:
            continue
        # Avoid suicide-clash unless we'd win it
        if (lx, ly) == (opponent.x, opponent.y) and actor.power <= opponent.power:
            continue
        candidates.append((lx, ly))

    if not candidates:
        return None

    obj = nearest_unclaimed(actor)

    def score(hex_xy):
        x, y = hex_xy
        # Lower is better.
        s = 0.0
        # Don't land on opponent unless we win — already filtered above, so
        # landing on opponent is fine and gets a small bonus (instant clash kill).
        if (x, y) == (opponent.x, opponent.y):
            s -= 5.0
        # Prefer landing adjacent to opponent (range 1) over landing on them
        # (clash is binary; adjacency lets us keep pressuring next turn).
        s += hex_distance(x, y, opponent.x, opponent.y)
        # Slight pull toward power-ups
        if obj:
            s += 0.2 * hex_distance(x, y, obj.x, obj.y)
        return s

    candidates.sort(key=score)
    return candidates[0]


def try_leap(actor, opponent, events):
    """Warrior heroic leap. Returns True if a leap was performed (replaces normal move)."""
    if not isinstance(actor, Warrior):
        return False
    if actor.cooldown > 0:
        return False
    d = actor.dist_to(opponent)
    # Only leap when it's actually useful: opponent is 2..leap_range away.
    # At distance 1 we already melee-clash naturally; at >leap_range we can't reach.
    if d < 2 or d > actor.leap_range + actor.leap_radius:
        return False

    target = pick_leap_target(actor, opponent)
    if target is None:
        return False

    owner = "p1" if actor is player1 else "p2"
    target_who = "p2" if actor is player1 else "p1"
    from_x, from_y = actor.x, actor.y
    lx, ly = target

    events.append({"type": "leap_start", "owner": owner})
    events.append({
        "type": "leap",
        "who": owner,
        "from": {"x": from_x, "y": from_y},
        "to": {"x": lx, "y": ly},
    })
    actor.move(lx, ly)

    # Shockwave AoE visual + damage to opponent if within radius.
    events.append({
        "type": "shockwave",
        "owner": owner,
        "center": {"x": lx, "y": ly},
        "radius": actor.leap_radius,
    })
    if hex_distance(lx, ly, opponent.x, opponent.y) <= actor.leap_radius:
        raw_dmg = round(actor.leap_damage(), 2)
        actual = _apply_hit_effects(actor, opponent, raw_dmg, events, owner, target_who)
        events.append({
            "type": "impact",
            "kind": "leap",
            "target": target_who,
            "amount": actual,
            "hp_after": round(opponent.hp, 2),
            "at": {"x": opponent.x, "y": opponent.y},
        })
        if opponent.alive():
            try_react_dodge(opponent, actor, events)

    actor.cooldown = actor.leap_cooldown
    return True


def try_react_dodge(defender, attacker, events):
    """Archer reaction: when hit by an attacker, leap backward up to dodge_range.
    Does NOT prevent the damage that just occurred — purely a repositioning
    interrupt. Consumed when used (cooldown). Returns True if the dodge fired."""
    if not isinstance(defender, Archer):
        return False
    if not defender.can_dodge():
        return False
    # Pick the in-bounds hex within dodge_range that maximizes distance from
    # the attacker (and isn't currently occupied by the attacker).
    best = None
    best_d = hex_distance(defender.x, defender.y, attacker.x, attacker.y)
    for (cx, cy) in hexes_within_range(defender.x, defender.y, defender.dodge_range):
        if (cx, cy) == (attacker.x, attacker.y):
            continue
        if (cx, cy) == (defender.x, defender.y):
            continue
        d = hex_distance(cx, cy, attacker.x, attacker.y)
        if d > best_d:
            best_d = d
            best = (cx, cy)
    if best is None:
        return False
    owner = "p1" if defender is player1 else "p2"
    from_x, from_y = defender.x, defender.y
    dx, dy = best
    events.append({"type": "react_start", "owner": owner, "kind": "dodge"})
    events.append({
        "type": "dodge_leap",
        "who": owner,
        "from": {"x": from_x, "y": from_y},
        "to": {"x": dx, "y": dy},
    })
    defender.move(dx, dy)
    defender.dodge_cd_left = defender.dodge_cooldown
    events.append({"type": "react_end", "owner": owner, "kind": "dodge"})
    return True


def try_frost_nova(actor, opponent, events):
    """Caster AoE CC: roots the opponent if within nova_radius. Returns True if fired."""
    if not isinstance(actor, Caster):
        return False
    if not actor.can_nova():
        return False
    d = actor.dist_to(opponent)
    if d > actor.nova_radius:
        return False

    owner = "p1" if actor is player1 else "p2"
    target = "p2" if actor is player1 else "p1"

    events.append({"type": "cast", "owner": owner, "kind": "frost_nova"})
    events.append({
        "type": "frost_nova",
        "owner": owner,
        "center": {"x": actor.x, "y": actor.y},
        "radius": actor.nova_radius,
    })

    # Root the opponent
    opponent.rooted_turns = actor.root_duration
    events.append({
        "type": "rooted",
        "target": target,
        "duration": actor.root_duration,
        "at": {"x": opponent.x, "y": opponent.y},
    })

    actor.nova_cd_left = actor.nova_cooldown
    return True


def try_blink(actor, opponent, events):
    """Caster escape: teleport up to blink_range hexes away from the opponent.
    Used proactively when the opponent is dangerously close. Returns True if fired."""
    if not isinstance(actor, Caster):
        return False
    if not actor.can_blink():
        return False
    d = actor.dist_to(opponent)
    # Only blink when opponent is threatening (within 3 hexes)
    if d > 3:
        return False

    owner = "p1" if actor is player1 else "p2"
    from_x, from_y = actor.x, actor.y

    # Find the in-bounds hex within blink_range that maximizes distance from opponent
    best = None
    best_d = d
    for (bx, by) in hexes_within_range(actor.x, actor.y, actor.blink_range):
        if (bx, by) == (actor.x, actor.y):
            continue
        if (bx, by) == (opponent.x, opponent.y):
            continue
        bd = hex_distance(bx, by, opponent.x, opponent.y)
        if bd > best_d:
            best_d = bd
            best = (bx, by)

    if best is None:
        return False

    bx, by = best
    events.append({"type": "cast", "owner": owner, "kind": "blink"})
    events.append({
        "type": "blink",
        "who": owner,
        "from": {"x": from_x, "y": from_y},
        "to": {"x": bx, "y": by},
    })
    actor.move(bx, by)
    actor.blink_cd_left = actor.blink_cooldown
    return True


def _apply_hit_effects(attacker, defender, raw_dmg, events, owner, target):
    """Apply buff-modified damage and post-hit effects. Returns actual damage dealt."""
    # Damage multiplier (Arcane Prism)
    dmg = raw_dmg * attacker.dmg_mult

    # Defender phase dodge (Shadow Relic) — absorb the hit entirely
    if defender.has_phase:
        defender.has_phase = False
        defender.buffs = [b for b in defender.buffs if b["key"] != "phase"]
        events.append({
            "type": "buff_trigger",
            "who": target,
            "buff": "phase",
            "text": "PHASED!",
            "at": {"x": defender.x, "y": defender.y},
        })
        return 0

    # Damage reduction (Dragon Scale)
    dmg *= defender.dr_mult
    dmg = round(dmg, 2)

    defender.take_damage(dmg)

    # Lifesteal (Void Crystal)
    if attacker.lifesteal > 0 and dmg > 0:
        heal = round(dmg * attacker.lifesteal, 2)
        attacker.hp = min(attacker.hp + heal, attacker.max_hp)
        events.append({
            "type": "buff_trigger",
            "who": owner,
            "buff": "siphon",
            "text": f"+{heal:.1f}",
            "at": {"x": attacker.x, "y": attacker.y},
        })

    # Burn DoT (Ember Shard) — immediate extra tick
    if attacker.burn_dmg > 0 and defender.alive():
        burn = round(attacker.burn_dmg, 2)
        defender.take_damage(burn)
        events.append({
            "type": "buff_trigger",
            "who": target,
            "buff": "ignite",
            "text": f"🔥{burn:.1f}",
            "at": {"x": defender.x, "y": defender.y},
        })

    # Splash damage (Solar Fragment) — damage to hexes adjacent to impact
    if attacker.splash_dmg > 0:
        events.append({
            "type": "buff_trigger",
            "who": owner,
            "buff": "radiance",
            "text": "☀️SPLASH",
            "at": {"x": defender.x, "y": defender.y},
        })

    # Chill / slow (Frost Gem) — reduce opponent speed for 1 turn
    if attacker.slow_chance > 0 and defender.alive():
        if random.random() < attacker.slow_chance:
            defender.bonus_speed = max(-1, defender.bonus_speed - 1)
            events.append({
                "type": "buff_trigger",
                "who": target,
                "buff": "chill",
                "text": "CHILLED",
                "at": {"x": defender.x, "y": defender.y},
            })

    return dmg


def try_attack(attacker, defender, events):
    """Class-specific attack: emits cast/projectile/impact (and AoE for caster)."""
    owner = "p1" if attacker is player1 else "p2"
    target = "p2" if attacker is player1 else "p1"

    if isinstance(attacker, Archer):
        d = attacker.dist_to(defender)
        if d <= attacker.attack_range and d >= 1:
            raw_dmg = round(attacker.shot_damage(), 2)
            events.append({"type": "cast", "owner": owner, "kind": "arrow"})
            events.append({
                "type": "projectile",
                "owner": owner,
                "kind": "arrow",
                "from": {"x": attacker.x, "y": attacker.y},
                "to": {"x": defender.x, "y": defender.y},
                "dmg": raw_dmg,
            })
            actual = _apply_hit_effects(attacker, defender, raw_dmg, events, owner, target)
            events.append({
                "type": "impact",
                "kind": "arrow",
                "target": target,
                "amount": actual,
                "hp_after": round(defender.hp, 2),
                "at": {"x": defender.x, "y": defender.y},
            })
            if defender.alive():
                try_react_dodge(defender, attacker, events)

    elif isinstance(attacker, Caster):
        if attacker.cooldown > 0:
            return
        d = attacker.dist_to(defender)
        if d <= attacker.attack_range:
            raw_dmg = round(attacker.spell_damage(), 2)
            events.append({"type": "cast", "owner": owner, "kind": "spell"})
            events.append({
                "type": "projectile",
                "owner": owner,
                "kind": "spell",
                "from": {"x": attacker.x, "y": attacker.y},
                "to": {"x": defender.x, "y": defender.y},
                "dmg": raw_dmg,
            })
            events.append({
                "type": "spell_aoe",
                "owner": owner,
                "center": {"x": defender.x, "y": defender.y},
                "radius": attacker.spell_radius,
            })
            actual = _apply_hit_effects(attacker, defender, raw_dmg, events, owner, target)
            events.append({
                "type": "impact",
                "kind": "spell",
                "target": target,
                "amount": actual,
                "hp_after": round(defender.hp, 2),
                "at": {"x": defender.x, "y": defender.y},
            })
            if defender.alive():
                try_react_dodge(defender, attacker, events)
            attacker.cooldown = attacker.spell_cooldown
    # Warriors don't ranged-attack; their "attack" is the melee clash.


def check_collision():
    """Melee resolution. Higher power wins outright on same tile."""
    global game_winner
    if player1.x == player2.x and player1.y == player2.y:
        if player1.power > player2.power:
            player2.hp = 0
            game_winner = "player1"
            return "player1"
        if player2.power > player1.power:
            player1.hp = 0
            game_winner = "player2"
            return "player2"
    return None


def check_hp_winner():
    global game_winner
    if not player1.alive() and not player2.alive():
        game_winner = "tie"
    elif not player1.alive():
        game_winner = "player2"
    elif not player2.alive():
        game_winner = "player1"
    return game_winner


@app.route("/")
def index():
    return send_file("index.html")


@app.route("/sounds/<path:filename>")
def serve_sound(filename):
    return send_file(f"sounds/{filename}")


@app.route("/config", methods=["POST"])
def config():
    """Set classes for both players. Also resets the game."""
    global player1, player2, objects, game_winner
    data = request.get_json(force=True) or {}
    c1 = data.get("p1", "warrior")
    c2 = data.get("p2", "warrior")
    if c1 not in CLASSES:
        c1 = "warrior"
    if c2 not in CLASSES:
        c2 = "warrior"
    player1 = make_player(c1, x=0, y=0)
    player2 = make_player(c2, x=GRID - 1, y=GRID - 1)
    objects = create_objects()
    game_winner = None
    return get_state()


def _abilities_for(p):
    """Describe the abilities of a player so the frontend can render them as cards.

    Each ability has:
      key       — stable id (used for class targeting in CSS)
      name      — display name
      icon      — emoji
      kind      — 'basic' (always available) or 'special' (has cooldown)
      range     — how far the ability reaches in hexes
      radius    — AoE radius in hexes (None = single target)
      cooldown_max  — turns it takes to recharge (None for basic)
      cooldown_left — current cooldown remaining
    """
    cls = p.class_name
    if cls == "warrior":
        return [
            {"key": "strike", "name": "Strike", "icon": "\u2694",
             "kind": "basic", "range": p.attack_range, "radius": None,
             "cooldown_max": None, "cooldown_left": 0},
            {"key": "leap", "name": "Heroic Leap", "icon": "\U0001F4AA",
             "kind": "special", "range": p.leap_range, "radius": p.leap_radius,
             "cooldown_max": p.leap_cooldown, "cooldown_left": p.cooldown},
        ]
    if cls == "archer":
        return [
            {"key": "shot", "name": "Power Shot", "icon": "\U0001F3F9",
             "kind": "basic", "range": p.attack_range, "radius": None,
             "cooldown_max": None, "cooldown_left": 0},
            {"key": "dodge", "name": "Evasive Dodge", "icon": "\U0001F4A8",
             "kind": "reaction", "range": p.dodge_range, "radius": None,
             "cooldown_max": p.dodge_cooldown, "cooldown_left": p.dodge_cd_left},
        ]
    if cls == "caster":
        return [
            {"key": "bolt", "name": "Arcane Bolt", "icon": "\U0001F52E",
             "kind": "special", "range": p.attack_range, "radius": p.spell_radius,
             "cooldown_max": p.spell_cooldown, "cooldown_left": p.cooldown},
            {"key": "frost_nova", "name": "Frost Nova", "icon": "\u2744",
             "kind": "special", "range": 0, "radius": p.nova_radius,
             "cooldown_max": p.nova_cooldown, "cooldown_left": p.nova_cd_left},
            {"key": "blink", "name": "Blink", "icon": "\u26A1",
             "kind": "special", "range": p.blink_range, "radius": None,
             "cooldown_max": p.blink_cooldown, "cooldown_left": p.blink_cd_left},
        ]
    return []


def serialize_player(p):
    return {
        "class": p.class_name,
        "icon": p.icon,
        "x": p.x, "y": p.y, "z": p.z,
        "power": round(p.power, 2),
        "hp": round(p.hp, 2),
        "max_hp": p.max_hp,
        "range": p.attack_range,
        "cooldown": p.cooldown,
        "rooted": p.rooted_turns,
        "abilities": _abilities_for(p),
        "buffs": [{"key": b["key"], "name": b["name"], "icon": b["icon"],
                   "turns": b["turns"]} for b in p.buffs],
    }


@app.route("/state")
def get_state():
    return jsonify(_final_state())


def take_turn(actor, opponent, who, events):
    """One player's full turn: think → move → pickup → attack → maybe clash."""
    global game_winner

    if not actor.alive():
        return

    events.append({"type": "turn_start", "who": who})
    events.append({"type": "think", "who": who})

    is_rooted = actor.rooted_turns > 0
    moved = False

    # Caster blink (escape) — fires before normal movement when threatened
    if not is_rooted:
        blinked = try_blink(actor, opponent, events)
        if blinked:
            moved = True

    # Heroic leap (warrior special). If it fires, it replaces the normal move.
    if not moved and not is_rooted:
        leaped = try_leap(actor, opponent, events)
        if leaped:
            moved = True

    if not moved:
        if is_rooted:
            # Can't move — emit a rooted event for the frontend
            events.append({
                "type": "root_hold",
                "who": who,
                "at": {"x": actor.x, "y": actor.y},
            })
        else:
            # Decide & move (1 + bonus_speed hexes)
            from_x, from_y = actor.x, actor.y
            tx, ty = decide_move(actor, opponent)
            steps = 1 + actor.bonus_speed
            for _ in range(steps):
                step_toward(actor, tx, ty)
            events.append({
                "type": "move",
                "who": who,
                "from": {"x": from_x, "y": from_y},
                "to": {"x": actor.x, "y": actor.y},
            })

    # Pickup if standing on an unclaimed object
    for obj in objects:
        if obj.held_by is None and actor.x == obj.x and actor.y == obj.y:
            actor.pickup(obj)
            # Find the buff description from POWERUPS table
            buff_desc = ""
            for pw in POWERUPS:
                if pw[3] == obj.buff_key:
                    buff_desc = pw[4]
                    break
            events.append({
                "type": "pickup",
                "who": who,
                "at": {"x": obj.x, "y": obj.y},
                "value": obj.value,
                "name": obj.name,
                "icon": obj.icon,
                "buff_key": obj.buff_key,
                "buff_desc": buff_desc,
                "power_after": round(actor.power, 2),
                "hp_after": round(actor.hp, 2),
                "max_hp_after": actor.max_hp,
                "buffs": [{"key": b["key"], "name": b["name"], "icon": b["icon"],
                           "turns": b["turns"]} for b in actor.buffs],
            })
            break

    # Frost Nova (caster CC) — use when opponent is close, before ranged attack
    try_frost_nova(actor, opponent, events)

    # Ranged attack (archer/caster only)
    try_attack(actor, opponent, events)

    # Cooldown ticks at end of own turn
    actor.tick_cooldown()

    # Melee collision: if actor stepped onto opponent's tile
    if actor.x == opponent.x and actor.y == opponent.y:
        if actor.power > opponent.power:
            winner_who = who
            loser_who = "p2" if who == "p1" else "p1"
            opponent.hp = 0
            events.append({
                "type": "clash",
                "winner": winner_who,
                "loser": loser_who,
                "at": {"x": actor.x, "y": actor.y},
            })
            game_winner = "player1" if winner_who == "p1" else "player2"
        elif opponent.power > actor.power:
            winner_who = "p2" if who == "p1" else "p1"
            loser_who = who
            actor.hp = 0
            events.append({
                "type": "clash",
                "winner": winner_who,
                "loser": loser_who,
                "at": {"x": actor.x, "y": actor.y},
            })
            game_winner = "player1" if winner_who == "p1" else "player2"
        else:
            events.append({
                "type": "clash",
                "winner": None,
                "loser": None,
                "at": {"x": actor.x, "y": actor.y},
            })

    events.append({"type": "turn_end", "who": who})


@app.route("/step", methods=["POST"])
def step():
    """Run one full round: P1's turn, then P2's turn. Returns ordered timeline."""
    global game_winner

    if game_winner:
        return jsonify({"events": [], "final": _final_state()})

    events = []

    # P1 acts first
    take_turn(player1, player2, "p1", events)
    check_hp_winner()
    if game_winner:
        events.append({"type": "game_over", "winner": game_winner})
        return jsonify({"events": events, "final": _final_state()})

    # P2 acts second
    take_turn(player2, player1, "p2", events)
    check_hp_winner()
    if game_winner:
        events.append({"type": "game_over", "winner": game_winner})

    return jsonify({"events": events, "final": _final_state()})


def _final_state():
    unclaimed = [o for o in objects if o.held_by is None]
    return {
        "grid": GRID,
        "player1": serialize_player(player1),
        "player2": serialize_player(player2),
        "objects": [{"x": o.x, "y": o.y, "value": o.value, "name": o.name, "icon": o.icon, "buff_key": o.buff_key} for o in unclaimed],
        "game_over": game_winner is not None,
        "winner": game_winner,
    }


@app.route("/battle", methods=["POST"])
def do_battle():
    result = game_winner if game_winner else battle(player1, player2)
    return jsonify({
        "result": result,
        "p1_power": player1.power,
        "p2_power": player2.power,
        "p1_hp": player1.hp,
        "p2_hp": player2.hp,
    })


@app.route("/reset", methods=["POST"])
def reset():
    global player1, player2, objects, game_winner
    c1 = player1.class_name
    c2 = player2.class_name
    player1 = make_player(c1, x=0, y=0)
    player2 = make_player(c2, x=GRID - 1, y=GRID - 1)
    objects = create_objects()
    game_winner = None
    return get_state()


# Initialize objects on startup
objects = create_objects()


if __name__ == "__main__":
    app.run(debug=True, port=5000)
