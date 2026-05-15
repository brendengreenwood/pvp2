"""Core PvP game model: players with classes, objects, combat resolution.

Coordinates are odd-r offset hex coords:
- (x, y) where y is the row, x is the column.
- Odd rows are shifted half a hex to the right visually.
- 6 neighbors per hex.
"""

MAX_HP = 5


def offset_to_cube(x, y):
    """odd-r offset → cube (xc, yc, zc) where xc + yc + zc == 0."""
    xc = x - (y - (y & 1)) // 2
    zc = y
    yc = -xc - zc
    return xc, yc, zc


def hex_distance(x1, y1, x2, y2) -> int:
    a = offset_to_cube(x1, y1)
    b = offset_to_cube(x2, y2)
    return (abs(a[0] - b[0]) + abs(a[1] - b[1]) + abs(a[2] - b[2])) // 2


# odd-r neighbor offsets. Odd rows shift right relative to even rows.
# Even row (y even): NW=(-1,-1) NE=(0,-1) W=(-1,0) E=(1,0) SW=(-1,1) SE=(0,1)
# Odd row  (y odd ): NW=(0,-1)  NE=(1,-1) W=(-1,0) E=(1,0) SW=(0,1)  SE=(1,1)
HEX_NEIGHBORS_EVEN_ROW = [(-1, -1), (0, -1), (-1, 0), (1, 0), (-1, 1), (0, 1)]
HEX_NEIGHBORS_ODD_ROW  = [(0, -1),  (1, -1), (-1, 0), (1, 0), (0, 1),  (1, 1)]


def hex_neighbors(x, y):
    """Return the 6 hex neighbors of (x, y) in odd-r offset coords."""
    deltas = HEX_NEIGHBORS_ODD_ROW if (y & 1) else HEX_NEIGHBORS_EVEN_ROW
    return [(x + dx, y + dy) for dx, dy in deltas]


class Object:
    def __init__(self, x=0, y=0, z=0, value=1, name="Power Orb", icon="🔮",
                 buff_key=None):
        self.x = x
        self.y = y
        self.z = z
        self.value = value
        self.name = name
        self.icon = icon
        self.buff_key = buff_key  # e.g. "ignite", "amplify", "siphon", ...
        self.held_by = None


class Player:
    """Base player. Subclasses override class_name, range, action()."""
    class_name = "warrior"
    attack_range = 1  # melee
    icon = "⚔"

    def __init__(self, x=0, y=0, z=0):
        self.x = x
        self.y = y
        self.z = z
        self.power = 0
        self.hp = MAX_HP
        self.max_hp = MAX_HP
        self.cooldown = 0  # turns until next special action
        self.rooted_turns = 0  # turns remaining where movement is prevented
        # Buff system
        self.buffs = []       # list of {"key", "name", "icon", "turns"} dicts
        self.bonus_speed = 0  # extra movement hexes
        self.dmg_mult = 1.0   # damage multiplier
        self.dr_mult = 1.0    # damage reduction multiplier (< 1 = take less)
        self.has_phase = False # one-time dodge shield
        self.burn_dmg = 0.0   # burn DoT applied per attack
        self.lifesteal = 0.0  # fraction of damage healed
        self.splash_dmg = 0.0 # splash damage to adjacent hexes
        self.slow_chance = 0.0 # chance to slow opponent per attack

    def move(self, x, y, z=0):
        self.x = x
        self.y = y
        self.z = z

    def pickup(self, obj: Object):
        if obj.held_by is None and self.x == obj.x and self.y == obj.y and self.z == obj.z:
            obj.held_by = self
            self.power += obj.value
            if obj.buff_key:
                self._apply_buff(obj)

    def _apply_buff(self, obj):
        """Apply the power-up's unique buff effect."""
        key = obj.buff_key
        buff = {"key": key, "name": obj.name, "icon": obj.icon, "turns": -1}

        if key == "ignite":
            self.burn_dmg += 0.5
        elif key == "amplify":
            self.dmg_mult += 0.3
        elif key == "siphon":
            self.lifesteal += 0.25
        elif key == "haste":
            self.bonus_speed += 1
        elif key == "fortify":
            self.hp = min(self.hp + 2, self.max_hp + 1)
            self.max_hp += 1
        elif key == "chill":
            self.slow_chance += 0.4
        elif key == "phase":
            self.has_phase = True
            buff["turns"] = 1  # consumed on use, but visually show as active
        elif key == "radiance":
            self.splash_dmg += 0.5
        elif key == "ghost_step":
            self.bonus_speed += 1
            buff["turns"] = 3
        elif key == "dragonhide":
            self.dr_mult *= 0.75

        self.buffs.append(buff)

    def tick_buffs(self):
        """Decrement timed buffs. Remove expired ones and undo their effects."""
        still_active = []
        for b in self.buffs:
            if b["turns"] > 0:
                b["turns"] -= 1
            if b["turns"] == 0:
                # Expired — reverse the effect
                if b["key"] == "ghost_step":
                    self.bonus_speed = max(0, self.bonus_speed - 1)
            else:
                still_active.append(b)
        self.buffs = still_active

    def has_buff(self, key):
        return any(b["key"] == key for b in self.buffs)

    def dist_to(self, other) -> int:
        return hex_distance(self.x, self.y, other.x, other.y)

    def alive(self) -> bool:
        return self.hp > 0

    def tick_cooldown(self):
        if self.cooldown > 0:
            self.cooldown -= 1
        if self.rooted_turns > 0:
            self.rooted_turns -= 1
        self.tick_buffs()

    def take_damage(self, amount: float):
        self.hp = max(0, self.hp - amount)


class Warrior(Player):
    class_name = "warrior"
    attack_range = 1
    icon = "⚔"
    leap_range = 4            # max hex distance the warrior can jump
    leap_radius = 1           # shockwave radius (hex) around landing hex
    leap_cooldown = 2

    def leap_damage(self) -> float:
        return 2.0 + self.power * 0.8


class Archer(Player):
    class_name = "archer"
    attack_range = 4
    icon = "🏹"
    dodge_range = 2           # max hex distance the archer can dodge
    dodge_cooldown = 3        # turns between reactions
    dodge_cd_left = 0         # remaining cooldown

    def shot_damage(self) -> float:
        return 1 + self.power * 0.5

    def tick_cooldown(self):
        super().tick_cooldown()
        if self.dodge_cd_left > 0:
            self.dodge_cd_left -= 1

    def can_dodge(self) -> bool:
        return self.hp > 0 and self.dodge_cd_left == 0


class Caster(Player):
    class_name = "caster"
    attack_range = 6
    spell_radius = 1  # AoE radius (hex distance) — center + 6 neighbors
    spell_cooldown = 3
    icon = "🔮"

    # Frost Nova — AoE root centered on self
    nova_radius = 2         # hex distance from caster
    nova_cooldown = 3       # turns to recharge
    nova_cd_left = 0        # current cooldown remaining
    root_duration = 1       # turns the target can't move

    # Blink — short-range teleport escape
    blink_range = 3         # max hex distance
    blink_cooldown = 2
    blink_cd_left = 0

    def spell_damage(self) -> float:
        return 2 + self.power

    def tick_cooldown(self):
        super().tick_cooldown()
        if self.nova_cd_left > 0:
            self.nova_cd_left -= 1
        if self.blink_cd_left > 0:
            self.blink_cd_left -= 1

    def can_nova(self) -> bool:
        return self.hp > 0 and self.nova_cd_left == 0

    def can_blink(self) -> bool:
        return self.hp > 0 and self.blink_cd_left == 0


CLASSES = {
    "warrior": Warrior,
    "archer": Archer,
    "caster": Caster,
}


def make_player(class_name: str, x=0, y=0, z=0) -> Player:
    cls = CLASSES.get(class_name, Warrior)
    return cls(x=x, y=y, z=z)


def battle(p1: Player, p2: Player) -> str:
    """Resolve a final state. HP first, then power as tiebreaker."""
    if not p1.alive() and not p2.alive():
        return "tie"
    if not p1.alive():
        return "player2"
    if not p2.alive():
        return "player1"
    if p1.power == p2.power:
        return "tie"
    return "player1" if p1.power > p2.power else "player2"
