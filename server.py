from flask import Flask, jsonify, request, send_file
from pvp import Player, Object, battle

app = Flask(__name__)

# Game state
player1 = Player(x=0, y=0, z=0)
player2 = Player(x=10, y=10, z=0)
obj = Object(x=5, y=5, z=0)


def step_toward(player, target_x, target_y):
    """Move player one step toward target."""
    dx = 0 if player.x == target_x else (1 if target_x > player.x else -1)
    dy = 0 if player.y == target_y else (1 if target_y > player.y else -1)
    player.move(player.x + dx, player.y + dy, player.z)


@app.route('/')
def index():
    return send_file('index.html')


@app.route('/state')
def get_state():
    return jsonify({
        'player1': {'x': player1.x, 'y': player1.y, 'z': player1.z, 'has_object': player1.has_object},
        'player2': {'x': player2.x, 'y': player2.y, 'z': player2.z, 'has_object': player2.has_object},
        'object': {'x': obj.x, 'y': obj.y, 'z': obj.z, 'held_by': 'player1' if obj.held_by == player1 else 'player2' if obj.held_by == player2 else None},
        'game_over': player1.has_object or player2.has_object
    })


@app.route('/step', methods=['POST'])
def step():
    """AI step: both players move toward the object."""
    if not player1.has_object and not player2.has_object:
        step_toward(player1, obj.x, obj.y)
        step_toward(player2, obj.x, obj.y)
        player1.pickup(obj)
        player2.pickup(obj)
    return get_state()


@app.route('/move', methods=['POST'])
def move():
    data = request.json
    player = player1 if data['player'] == 'player1' else player2
    player.move(data['x'], data['y'], data['z'])
    player.pickup(obj)
    return get_state()


@app.route('/battle', methods=['POST'])
def do_battle():
    result = battle(player1, player2)
    return jsonify({'result': result})


@app.route('/reset', methods=['POST'])
def reset():
    global player1, player2, obj
    player1 = Player(x=0, y=0, z=0)
    player2 = Player(x=10, y=10, z=0)
    obj = Object(x=5, y=5, z=0)
    return get_state()


if __name__ == '__main__':
    app.run(debug=True, port=5000)
