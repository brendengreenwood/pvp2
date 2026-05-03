"""Flask server: AI loop with class-aware behavior, transient combat effects.

Board is an 11x11 hex grid using odd-r offset coordinates. All distances and
neighbor lookups go through pvp.hex_distance / pvp.hex_neighbors.
"""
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


def create_objects():
    return [
        Object(x=5, y=5, value=1.0),
        Object(x=2, y=2, value=0.3),
        Object(x=8, y=2, value=0.3),
        Object(x=2, y=8, value=0.3),
        Object(x=8, y=8, value=0.3),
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
        dmg = round(actor.leap_damage(), 2)
        opponent.take_damage(dmg)
        events.append({
            "type": "impact",
            "kind": "leap",
            "target": target_who,
            "amount": dmg,
            "hp_after": round(opponent.hp, 2),
            "at": {"x": opponent.x, "y": opponent.y},
        })

    actor.cooldown = actor.leap_cooldown
    return True


def try_attack(attacker, defender, events):
    """Class-specific attack: emits cast/projectile/impact (and AoE for caster)."""
    owner = "p1" if attacker is player1 else "p2"
    target = "p2" if attacker is player1 else "p1"

    if isinstance(attacker, Archer):
        d = attacker.dist_to(defender)
        if d <= attacker.attack_range and d >= 1:
            dmg = round(attacker.shot_damage(), 2)
            events.append({"type": "cast", "owner": owner, "kind": "arrow"})
            events.append({
                "type": "projectile",
                "owner": owner,
                "kind": "arrow",
                "from": {"x": attacker.x, "y": attacker.y},
                "to": {"x": defender.x, "y": defender.y},
                "dmg": dmg,
            })
            defender.take_damage(dmg)
            events.append({
                "type": "impact",
                "kind": "arrow",
                "target": target,
                "amount": dmg,
                "hp_after": round(defender.hp, 2),
                "at": {"x": defender.x, "y": defender.y},
            })

    elif isinstance(attacker, Caster):
        if attacker.cooldown > 0:
            return
        d = attacker.dist_to(defender)
        if d <= attacker.attack_range:
            dmg = round(attacker.spell_damage(), 2)
            events.append({"type": "cast", "owner": owner, "kind": "spell"})
            events.append({
                "type": "projectile",
                "owner": owner,
                "kind": "spell",
                "from": {"x": attacker.x, "y": attacker.y},
                "to": {"x": defender.x, "y": defender.y},
                "dmg": dmg,
            })
            events.append({
                "type": "spell_aoe",
                "owner": owner,
                "center": {"x": defender.x, "y": defender.y},
                "radius": attacker.spell_radius,
            })
            defender.take_damage(dmg)
            events.append({
                "type": "impact",
                "kind": "spell",
                "target": target,
                "amount": dmg,
                "hp_after": round(defender.hp, 2),
                "at": {"x": defender.x, "y": defender.y},
            })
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
        ]
    if cls == "caster":
        return [
            {"key": "bolt", "name": "Arcane Bolt", "icon": "\U0001F52E",
             "kind": "special", "range": p.attack_range, "radius": p.spell_radius,
             "cooldown_max": p.spell_cooldown, "cooldown_left": p.cooldown},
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
        "abilities": _abilities_for(p),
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

    # Heroic leap (warrior special). If it fires, it replaces the normal move.
    leaped = try_leap(actor, opponent, events)

    if not leaped:
        # Decide & move (1 hex)
        from_x, from_y = actor.x, actor.y
        tx, ty = decide_move(actor, opponent)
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
            events.append({
                "type": "pickup",
                "who": who,
                "at": {"x": obj.x, "y": obj.y},
                "value": obj.value,
                "power_after": round(actor.power, 2),
            })
            break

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
        "objects": [{"x": o.x, "y": o.y, "value": o.value} for o in unclaimed],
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
