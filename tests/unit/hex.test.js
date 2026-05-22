import { describe, it, expect } from 'vitest';
import {
  GRID_SIZE,
  hexDist,
  hexNeighbors,
  inBounds,
  hexesInRange,
} from '../../js/engine.js';

describe('hex math: hexDist', () => {
  it('returns 0 for same hex', () => {
    expect(hexDist(0, 0, 0, 0)).toBe(0);
    expect(hexDist(5, 5, 5, 5)).toBe(0);
  });

  it('is symmetric across (a,b) <-> (b,a)', () => {
    for (const [a, b, c, d] of [
      [0, 0, 3, 4],
      [2, 3, 7, 1],
      [4, 5, 0, 10],
    ]) {
      expect(hexDist(a, b, c, d)).toBe(hexDist(c, d, a, b));
    }
  });

  it('neighbors are distance 1', () => {
    for (const [x, y] of [[0, 0], [5, 5], [3, 4], [4, 3]]) {
      for (const [nx, ny] of hexNeighbors(x, y)) {
        expect(hexDist(x, y, nx, ny)).toBe(1);
      }
    }
  });

  it('returns integer distances', () => {
    expect(Number.isInteger(hexDist(0, 0, 10, 10))).toBe(true);
    expect(hexDist(0, 0, 10, 10)).toBeGreaterThan(0);
  });
});

describe('hex math: hexNeighbors', () => {
  it('returns exactly 6 entries', () => {
    expect(hexNeighbors(5, 5)).toHaveLength(6);
    expect(hexNeighbors(0, 0)).toHaveLength(6);
  });

  it('all 6 neighbors are distinct', () => {
    const nbs = hexNeighbors(5, 5);
    const seen = new Set(nbs.map(([x, y]) => `${x},${y}`));
    expect(seen.size).toBe(6);
  });

  it('odd-row and even-row patterns differ', () => {
    const even = hexNeighbors(5, 4); // even row
    const odd = hexNeighbors(5, 5);  // odd row
    const evenKeys = even.map(([x, y]) => `${x},${y}`).sort().join('|');
    const oddKeys = odd.map(([x, y]) => `${x},${y}`).sort().join('|');
    expect(evenKeys).not.toBe(oddKeys);
  });
});

describe('hex math: inBounds', () => {
  it('accepts in-range coords', () => {
    expect(inBounds(0, 0)).toBe(true);
    expect(inBounds(GRID_SIZE - 1, GRID_SIZE - 1)).toBe(true);
    expect(inBounds(5, 5)).toBe(true);
  });

  it('rejects negatives', () => {
    expect(inBounds(-1, 0)).toBe(false);
    expect(inBounds(0, -1)).toBe(false);
  });

  it('rejects >= GRID_SIZE', () => {
    expect(inBounds(GRID_SIZE, 0)).toBe(false);
    expect(inBounds(0, GRID_SIZE)).toBe(false);
    expect(inBounds(99, 99)).toBe(false);
  });
});

describe('hex math: hexesInRange', () => {
  it('radius 0 returns only the center', () => {
    const out = hexesInRange(5, 5, 0);
    expect(out).toHaveLength(1);
    expect(out[0]).toEqual([5, 5]);
  });

  it('radius 1 returns center + 6 neighbors = 7 hexes', () => {
    expect(hexesInRange(5, 5, 1)).toHaveLength(7);
  });

  it('clamps to grid edges (no out-of-bounds)', () => {
    const out = hexesInRange(0, 0, 2);
    for (const [x, y] of out) {
      expect(inBounds(x, y)).toBe(true);
    }
    // Should be less than the unclamped count (19 for radius 2 in open space)
    expect(out.length).toBeLessThan(19);
  });

  it('all returned hexes are within distance r of center', () => {
    const out = hexesInRange(5, 5, 3);
    for (const [x, y] of out) {
      expect(hexDist(5, 5, x, y)).toBeLessThanOrEqual(3);
    }
  });
});
