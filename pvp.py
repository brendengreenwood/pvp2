def battle(player1: int, player2: int) -> str:
    """1 beats 0. Same values = tie."""
    if player1 == player2:
        return "tie"
    if player1 == 1:
        return "player1"
    return "player2"
