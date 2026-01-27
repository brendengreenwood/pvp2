from flask import Flask, jsonify, request, send_file
from pvp import Player, Object, battle

app = Flask(__name__)

# Game state
player1 = Player(x=0, y=0, z=0)
player2 = Player(x=10, y=10, z=0)
objects = []
game_winner = None


def create_objects():
    """Create objects: one big 1, and several smaller values."""
    return [
        Object(x=5, y=5, z=0, value=1.0),   # The big one in center
        Object(x=2, y=2, z=0, value=0.3),
        Object(x=8, y=2, z=0, value=0.3),
        Object(x=2, y=8, z=0, value=0.3),
        Object(x=8, y=8, z=0, value=0.3),
    ]


def step_toward(player, target_x, target_y):
    """Move player one step toward target."""
    dx = 0 if player.x == target_x else (1 if target_x > player.x else -1)
    dy = 0 if player.y == target_y else (1 if target_y > player.y else -1)
    player.move(player.x + dx, player.y + dy, player.z)


def find_best_target(player, other):
    """Find the best target: hunt other player if stronger, else get power-ups."""
    unclaimed = [o for o in objects if o.held_by is None]

    # If I have more power, hunt the other player
    if player.power > other.power:
        return ('player', other.x, other.y)

    # Otherwise, find best power-up
    best = None
    best_score = -1
    for obj in unclaimed:
        dist = abs(player.x - obj.x) + abs(player.y - obj.y)
        if dist == 0:
            dist = 0.1
        score = obj.value / dist
        if score > best_score:
            best_score = score
            best = obj

    if best:
        return ('object', best.x, best.y)

    # No objects left, go for the other player
    return ('player', other.x, other.y)


def check_collision():
    """Check if players collide. Higher power wins."""
    global game_winner
    if player1.x == player2.x and player1.y == player2.y:
        if player1.power > player2.power:
            game_winner = 'player1'
            return 'player1'
        elif player2.power > player1.power:
            game_winner = 'player2'
            return 'player2'
        # Equal power = they pass through, no winner yet
    return None


@app.route('/')
def index():
    return send_file('index.html')


@app.route('/state')
def get_state():
    unclaimed = [o for o in objects if o.held_by is None]
    return jsonify({
        'player1': {'x': player1.x, 'y': player1.y, 'z': player1.z, 'power': player1.power},
        'player2': {'x': player2.x, 'y': player2.y, 'z': player2.z, 'power': player2.power},
        'objects': [{'x': o.x, 'y': o.y, 'z': o.z, 'value': o.value} for o in unclaimed],
        'game_over': game_winner is not None or len(unclaimed) == 0,
        'winner': game_winner,
        'clash': player1.x == player2.x and player1.y == player2.y
    })


@app.route('/step', methods=['POST'])
def step():
    """AI step: each player moves toward their best target."""
    global game_winner

    if game_winner:
        return get_state()

    # Find targets
    target1 = find_best_target(player1, player2)
    target2 = find_best_target(player2, player1)

    # Move players
    step_toward(player1, target1[1], target1[2])
    step_toward(player2, target2[1], target2[2])

    # Try to pick up objects
    for obj in objects:
        player1.pickup(obj)
        player2.pickup(obj)

    # Check for collision/clash
    clash_result = check_collision()

    return get_state()


@app.route('/battle', methods=['POST'])
def do_battle():
    result = game_winner if game_winner else battle(player1, player2)
    return jsonify({
        'result': result,
        'p1_power': player1.power,
        'p2_power': player2.power
    })


@app.route('/reset', methods=['POST'])
def reset():
    global player1, player2, objects, game_winner
    player1 = Player(x=0, y=0, z=0)
    player2 = Player(x=10, y=10, z=0)
    objects = create_objects()
    game_winner = None
    return get_state()


# Initialize objects on startup
objects = create_objects()


if __name__ == '__main__':
    app.run(debug=True, port=5000)
