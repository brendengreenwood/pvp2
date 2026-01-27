class Player:
    def __init__(self, x=0, y=0, z=0):
        self.x = x
        self.y = y
        self.z = z
        self.has_object = False

    def move(self, x, y, z):
        self.x = x
        self.y = y
        self.z = z

def battle(p1: Player, p2: Player) -> str:
    """Player with the object (1) wins."""
    if p1.has_object == p2.has_object:
        return "tie"
    if p1.has_object:
        return "player1"
    return "player2"
