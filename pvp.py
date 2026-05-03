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
    def __init__(self, x=0, y=0, z=0, value=1):
        self.x = x
        self.y = y
        self.z = z
        self.value = value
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

    def move(self, x, y, z=0):
        self.x = x
        self.y = y
        self.z = z

    def pickup(self, obj: Object):
        if obj.held_by is None and self.x == obj.x and self.y == obj.y and self.z == obj.z:
            obj.held_by = self
            self.power += obj.value

    def dist_to(self, other) -> int:
        return hex_distance(self.x, self.y, other.x, other.y)

    def alive(self) -> bool:
        return self.hp > 0

    def tick_cooldown(self):
        if self.cooldown > 0:
            self.cooldown -= 1

    def take_damage(self, amount: float):
        self.hp = max(0, self.hp - amount)


class Warrior(Player):
    class_name = "warrior"
    attack_range = 1
    icon = "⚔"
    leap_range = 3            # max hex distance the warrior can jump
    leap_radius = 1           # shockwave radius (hex) around landing hex
    leap_cooldown = 4

    def leap_damage(self) -> float:
        return 1.5 + self.power * 0.7


class Archer(Player):
    class_name = "archer"
    attack_range = 4
    icon = "🏹"

    def shot_damage(self) -> float:
        return 1 + self.power * 0.5


class Caster(Player):
    class_name = "caster"
    attack_range = 6
    spell_radius = 1  # AoE radius (hex distance) — center + 6 neighbors
    spell_cooldown = 3
    icon = "🔮"

    def spell_damage(self) -> float:
        return 2 + self.power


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
