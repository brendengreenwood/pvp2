// Global vitest setup — installs a deterministic Math.random replacement.
// Individual tests may override via vi.spyOn / vi.restoreAllMocks.
import { beforeEach } from 'vitest';

let _state = 0xdeadbeef >>> 0;

export function seed(n) {
  _state = (n >>> 0) || 1;
}

// Mulberry32 — fast, well-distributed, deterministic.
function mulberry32() {
  _state = (_state + 0x6d2b79f5) >>> 0;
  let t = _state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

beforeEach(() => {
  seed(0xdeadbeef);
  Math.random = mulberry32;
});
