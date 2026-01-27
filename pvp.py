class Player:
    def __init__(self):
        self.has_object = False

def battle(p1: Player, p2: Player) -> str:
    """Player with the object (1) wins."""
    if p1.has_object == p2.has_object:
        return "tie"
    if p1.has_object:
        return "player1"
    return "player2"
