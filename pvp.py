class Object:
    def __init__(self, x=0, y=0, z=0, value=1):
        self.x = x
        self.y = y
        self.z = z
        self.value = value
        self.held_by = None


class Player:
    def __init__(self, x=0, y=0, z=0):
        self.x = x
        self.y = y
        self.z = z
        self.power = 0

    def move(self, x, y, z):
        self.x = x
        self.y = y
        self.z = z

    def pickup(self, obj: Object):
        if obj.held_by is None and self.x == obj.x and self.y == obj.y and self.z == obj.z:
            obj.held_by = self
            self.power += obj.value


def battle(p1: Player, p2: Player) -> str:
    """Player with higher power wins."""
    if p1.power == p2.power:
        return "tie"
    if p1.power > p2.power:
        return "player1"
    return "player2"
