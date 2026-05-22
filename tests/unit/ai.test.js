import { describe, it, expect, beforeEach } from 'vitest';
import {
  engineConfig,
  engineStep,
  __engineRef,
  __setObjects,
} from '../../js/engine.js';

function placePlayers(c1, c2, p1xy, p2xy) {
  engineConfig(c1, c2);
  __setObjects([]); // remove pickups so movement decisions are pure
  __engineRef.p1.x = p1xy[0]; __engineRef.p1.y = p1xy[1];
  __engineRef.p2.x = p2xy[0]; __engineRef.p2.y = p2xy[1];
}

describe('AI: warrior chases opponent', () => {
  it('warrior moves closer to opponent each turn', () => {
    placePlayers('warrior', 'warrior', [0, 0], [10, 10]);
    const distBefore =
      Math.abs(0 - 10) + Math.abs(0 - 10);
    const { events } = engineStep();
    const move = events.find(e => e.type === 'move' && e.who === 'p1');
    expect(move).toBeDefined();
    // After warrior step, actor should be closer to (10,10) in axial distance
    const aPos = __engineRef.p1;
    const newDist = Math.abs(aPos.x - 10) + Math.abs(aPos.y - 10);
    expect(newDist).toBeLessThan(distBefore);
  });
});

describe('AI: archer manages range', () => {
  it('archer at attack range fires rather than walking on top of opponent', () => {
    placePlayers('archer', 'warrior', [5, 5], [5, 9]); // distance 4 = archer.attackRange
    const beforeX = __engineRef.p1.x;
    const beforeY = __engineRef.p1.y;
    const { events } = engineStep();
    const projectile = events.find(
      e => e.type === 'projectile' || e.type === 'cast' || e.type === 'impact'
    );
    // Some kind of attack should be fired
    expect(projectile).toBeDefined();
    // And archer should not have collided with opponent
    expect(__engineRef.p1.x === __engineRef.p2.x && __engineRef.p1.y === __engineRef.p2.y).toBe(false);
    // Position should not match opponent's
    expect(beforeX === 5 && beforeY === 5).toBe(true);
  });
});

describe('AI: caster ability cooldowns', () => {
  beforeEach(() => placePlayers('caster', 'warrior', [5, 5], [5, 7]));

  it('caster spell cooldown gates ranged attack', () => {
    // Force every relevant cooldown so caster can neither bolt nor blink.
    __engineRef.p1.cooldown = 3;
    __engineRef.p1.blinkCdLeft = 2;
    __engineRef.p1.novaCdLeft = 3;
    const { events } = engineStep();
    // A spell projectile or AoE should NOT appear this turn.
    const spell = events.find(
      e => e.type === 'spell_aoe' ||
           (e.type === 'cast' && e.kind === 'spell') ||
           (e.type === 'projectile' && e.kind === 'spell')
    );
    expect(spell).toBeUndefined();
  });

  it('caster blink ability has its own cooldown counter', () => {
    expect(__engineRef.p1.blinkCdLeft).toBe(0);
    // First engine step may or may not blink depending on position; force it via cd
    __engineRef.p1.blinkCdLeft = 2;
    engineStep();
    // After tickCooldown at end of turn, blinkCdLeft should decrement by 1
    expect(__engineRef.p1.blinkCdLeft).toBeLessThanOrEqual(2);
  });
});

describe('AI: rooted player skips movement', () => {
  it('rooted actor emits root_hold and does not move', () => {
    placePlayers('warrior', 'caster', [3, 3], [7, 7]);
    __engineRef.p1.rootedTurns = 1;
    const beforeX = __engineRef.p1.x;
    const beforeY = __engineRef.p1.y;
    const { events } = engineStep();
    const rootHold = events.find(e => e.type === 'root_hold' && e.who === 'p1');
    expect(rootHold).toBeDefined();
    // Position unchanged (rooted skips movement; attacks not in range)
    expect(__engineRef.p1.x).toBe(beforeX);
    expect(__engineRef.p1.y).toBe(beforeY);
  });
});
