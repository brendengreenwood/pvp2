from flask import Flask, jsonify, request, send_file
from pvp import Player, Object, battle

app = Flask(__name__)


def create_objects():
    """Create objects: one big 1, and several smaller values."""
    return [
        Object(x=5, y=5, z=0, value=1.0),   # The big one in center
        Object(x=2, y=2, z=0, value=0.3),
        Object(x=8, y=2, z=0, value=0.3),
        Object(x=2, y=8, z=0, value=0.3),
        Object(x=8, y=8, z=0, value=0.3),
    ]


# Game state
player1 = Player(x=0, y=0, z=0)
player2 = Player(x=10, y=10, z=0)
objects = create_objects()


def step_toward(player, target_x, target_y):
    """Move player one step toward target."""
    dx = 0 if player.x == target_x else (1 if target_x > player.x else -1)
    dy = 0 if player.y == target_y else (1 if target_y > player.y else -1)
    player.move(player.x + dx, player.y + dy, player.z)


def find_best_target(player):
    """Find the best unclaimed object to go for (highest value / distance)."""
    best = None
    best_score = -1
    for obj in objects:
        if obj.held_by is None:
            dist = abs(player.x - obj.x) + abs(player.y - obj.y)
            if dist == 0:
                dist = 0.1
            score = obj.value / dist
            if score > best_score:
                best_score = score
                best = obj
    return best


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
        'game_over': len(unclaimed) == 0
    })


@app.route('/step', methods=['POST'])
def step():
    """AI step: each player moves toward their best target."""
    for player in [player1, player2]:
        target = find_best_target(player)
        if target:
            step_toward(player, target.x, target.y)
    # Try to pick up after both move
    for obj in objects:
        player1.pickup(obj)
        player2.pickup(obj)
    return get_state()


@app.route('/battle', methods=['POST'])
def do_battle():
    result = battle(player1, player2)
    return jsonify({
        'result': result,
        'p1_power': player1.power,
        'p2_power': player2.power
    })


@app.route('/reset', methods=['POST'])
def reset():
    global player1, player2, objects
    player1 = Player(x=0, y=0, z=0)
    player2 = Player(x=10, y=10, z=0)
    objects = create_objects()
    return get_state()


if __name__ == '__main__':
    app.run(debug=True, port=5000)
