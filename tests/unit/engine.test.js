import { describe, it, expect, beforeEach } from 'vitest';
import {
  GRID_SIZE,
  engineConfig,
  engineStep,
  engineReset,
  engineState,
  __setEngineWinner,
  __engineRef,
} from '../../js/engine.js';

describe('engineConfig', () => {
  it('initializes a fresh game state', () => {
    const s = engineConfig('warrior', 'caster');
    expect(s.grid).toBe(GRID_SIZE);
    expect(s.player1.class).toBe('warrior');
    expect(s.player2.class).toBe('caster');
    expect(s.player1.x).toBe(0);
    expect(s.player1.y).toBe(0);
    expect(s.player2.x).toBe(GRID_SIZE - 1);
    expect(s.player2.y).toBe(GRID_SIZE - 1);
    expect(s.objects.length).toBeGreaterThan(0);
    expect(s.objects.length).toBeLessThanOrEqual(5);
    expect(s.game_over).toBe(false);
    expect(s.winner).toBeNull();
  });

  it('engineState returns finalState shape', () => {
    engineConfig('archer', 'archer');
    const s = engineState();
    expect(s).toHaveProperty('grid');
    expect(s).toHaveProperty('player1');
    expect(s).toHaveProperty('player2');
    expect(s).toHaveProperty('objects');
    expect(s).toHaveProperty('game_over');
    expect(s).toHaveProperty('winner');
  });
});

describe('engineStep', () => {
  beforeEach(() => engineConfig('warrior', 'caster'));

  it('returns an events array and a final state', () => {
    const { events, final } = engineStep();
    expect(Array.isArray(events)).toBe(true);
    expect(events.length).toBeGreaterThan(0);
    expect(final).toHaveProperty('player1');
    expect(final).toHaveProperty('player2');
  });

  it('emits turn_start for p1 first', () => {
    const { events } = engineStep();
    const first = events.find(e => e.type === 'turn_start');
    expect(first).toBeDefined();
    expect(first.who).toBe('p1');
  });

  it('emits game_over only when there is a winner', () => {
    const { events, final } = engineStep();
    const go = events.find(e => e.type === 'game_over');
    if (final.winner) {
      expect(go).toBeDefined();
      expect(go.winner).toBe(final.winner);
    } else {
      expect(go).toBeUndefined();
    }
  });

  it('skips remaining turns once a winner exists', () => {
    __setEngineWinner('player1');
    const { events, final } = engineStep();
    expect(events).toEqual([]);
    expect(final.game_over).toBe(true);
    expect(final.winner).toBe('player1');
  });

  it('forced HP=0 on p2 produces a player1 win on next step', () => {
    __engineRef.p2.hp = 0;
    const { final } = engineStep();
    expect(final.game_over).toBe(true);
    expect(final.winner).toBe('player1');
  });
});

describe('engineReset', () => {
  it('preserves classes and clears winner', () => {
    engineConfig('archer', 'caster');
    __setEngineWinner('player1');
    const s = engineReset();
    expect(s.player1.class).toBe('archer');
    expect(s.player2.class).toBe('caster');
    expect(s.winner).toBeNull();
    expect(s.game_over).toBe(false);
  });
});

describe('engineStep: determinism + termination', () => {
  it('terminates with a winner within a bounded turn count', () => {
    engineConfig('warrior', 'caster');
    let turns = 0;
    let final;
    for (let i = 0; i < 500; i++) {
      const r = engineStep();
      final = r.final;
      turns++;
      if (final.game_over) break;
    }
    expect(final.game_over).toBe(true);
    expect(final.winner).toBeTruthy();
    expect(turns).toBeLessThan(500);
  });
});
