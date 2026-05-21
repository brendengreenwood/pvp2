"""Fix duplicate function names between engine and existing frontend code.

The frontend's hexNeighbors returns {x,y} objects, used by animation code.
The engine's hexNeighbors returns [x,y] arrays, used by engine logic.

Solution: Remove the frontend's duplicate definitions (HEX_NEIGHBORS_EVEN/ODD,
hexNeighbors, hexesWithinRadius) and replace them with wrappers around the
engine's functions, converting [x,y] arrays to {x,y} objects.
"""

with open("index.html", "r", encoding="utf-8") as f:
    html = f.read()

# Remove the old frontend hex utilities (they come after playRound and before playEvent)
old_block = """const HEX_NEIGHBORS_EVEN = [[-1,-1],[0,-1],[-1,0],[1,0],[-1,1],[0,1]];
const HEX_NEIGHBORS_ODD  = [[0,-1],[1,-1],[-1,0],[1,0],[0,1],[1,1]];
function hexNeighbors(x, y) {
  const d = (y & 1) ? HEX_NEIGHBORS_ODD : HEX_NEIGHBORS_EVEN;
  return d.map(([dx,dy]) => ({x: x+dx, y: y+dy}));
}
function hexesWithinRadius(cx, cy, r) {
  const result = [{x: cx, y: cy}];
  let frontier = [{x: cx, y: cy}];
  const seen = new Set([`${cx},${cy}`]);
  for (let k = 0; k < r; k++) {
    const next = [];
    for (const h of frontier) {
      for (const n of hexNeighbors(h.x, h.y)) {
        const key = `${n.x},${n.y}`;
        if (seen.has(key)) continue;
        seen.add(key);
        next.push(n);
        result.push(n);
      }
    }
    frontier = next;
  }
  return result;
}"""

# Replace with wrappers that use the engine functions
new_block = """// Wrappers: adapt engine hex functions to return {x,y} objects for frontend use
function hexNeighborsObj(x, y) {
  return hexNeighbors(x, y).map(([nx,ny]) => ({x:nx, y:ny}));
}
function hexesWithinRadius(cx, cy, r) {
  return hexesInRange(cx, cy, r).map(([x,y]) => ({x, y}));
}"""

# Try both line ending styles
if old_block not in html:
    old_block_crlf = old_block.replace('\n', '\r\n')
    if old_block_crlf in html:
        html = html.replace(old_block_crlf, new_block.replace('\n', '\r\n'))
        print("Replaced with CRLF")
    else:
        print("ERROR: Could not find old hex utility block!")
        import sys; sys.exit(1)
else:
    html = html.replace(old_block, new_block)
    print("Replaced with LF")

# Now replace all calls to hexNeighbors that use {x,y} object patterns
# The frontend calls hexNeighbors(h.x, h.y) and accesses n.x, n.y
# These are now handled by hexNeighborsObj
# Find all frontend usages of hexNeighbors that expect objects
# The animation code uses: hexNeighbors(x, y) -> [{x,y}...]
# Since we renamed to hexNeighborsObj, update callers in the frontend section
html = html.replace('for (const n of hexNeighbors(h.x, h.y))', 
                     'for (const n of hexNeighborsObj(h.x, h.y))')

# Actually let me check what callers exist
import re
calls = re.findall(r'hexNeighbors\([^)]+\)', html)
print(f"hexNeighbors calls remaining: {len(calls)}")
for c in calls:
    print(f"  {c}")

with open("index.html", "w", encoding="utf-8") as f:
    f.write(html)

print("\nDone!")
