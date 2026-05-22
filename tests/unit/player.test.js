import { describe, it, expect } from 'vitest';
import { GamePlayer, GameObj, POWERUP_DEFS } from '../../js/engine.js';

function makeObj(buffKey) {
  const def = POWERUP_DEFS.find(d => d[3] === buffKey);
  if (!def) throw new Error(`No POWERUP_DEF for buff ${buffKey}`);
  const [name, icon, value] = def;
  return new GameObj(0, 0, value, name, icon, buffKey);
}

describe('GamePlayer: constructor', () => {
  it('warrior has melee range + leap stats', () => {
    const p = new GamePlayer('warrior', 0, 0);
    expect(p.className).toBe('warrior');
    expect(p.attackRange).toBe(1);
    expect(p.leapRange).toBe(4);
    expect(p.leapRadius).toBe(1);
    expect(p.leapCooldown).toBe(2);
    expect(p.hp).toBe(5);
    expect(p.maxHp).toBe(5);
  });

  it('archer has long range + dodge', () => {
    const p = new GamePlayer('archer', 1, 2);
    expect(p.attackRange).toBe(4);
    expect(p.dodgeRange).toBe(2);
    expect(p.dodgeCooldown).toBe(3);
    expect(p.dodgeCdLeft).toBe(0);
  });

  it('caster has bolt + nova + blink', () => {
    const p = new GamePlayer('caster', 3, 4);
    expect(p.attackRange).toBe(6);
    expect(p.spellRadius).toBe(1);
    expect(p.spellCooldown).toBe(3);
    expect(p.novaRadius).toBe(2);
    expect(p.blinkRange).toBe(3);
    expect(p.blinkCdLeft).toBe(0);
  });
});

describe('GamePlayer: takeDamage / alive', () => {
  it('clamps HP at 0 and flips alive()', () => {
    const p = new GamePlayer('warrior', 0, 0);
    expect(p.alive()).toBe(true);
    p.takeDamage(2);
    expect(p.hp).toBe(3);
    p.takeDamage(99);
    expect(p.hp).toBe(0);
    expect(p.alive()).toBe(false);
  });
});

describe('GamePlayer: pickup gates by position + heldBy', () => {
  it('only picks up if standing on the object', () => {
    const p = new GamePlayer('warrior', 0, 0);
    const o = makeObj('ignite');
    o.x = 5; o.y = 5;
    p.pickup(o);
    expect(p.power).toBe(0);
    expect(o.heldBy).toBeNull();
  });

  it('does not pick up an already-held object', () => {
    const p = new GamePlayer('warrior', 0, 0);
    const o = makeObj('ignite');
    o.heldBy = { name: 'someone' };
    p.pickup(o);
    expect(p.power).toBe(0);
  });

  it('claims object, adds value to power, marks heldBy', () => {
    const p = new GamePlayer('warrior', 0, 0);
    const o = makeObj('ignite');
    p.pickup(o);
    expect(o.heldBy).toBe(p);
    expect(p.power).toBeGreaterThan(0);
  });
});

describe('GamePlayer: buff effects', () => {
  it('ignite adds burnDmg', () => {
    const p = new GamePlayer('warrior', 0, 0);
    p.pickup(makeObj('ignite'));
    expect(p.burnDmg).toBe(0.5);
    expect(p.hasBuff('ignite')).toBe(true);
  });

  it('amplify adds dmgMult', () => {
    const p = new GamePlayer('warrior', 0, 0);
    p.pickup(makeObj('amplify'));
    expect(p.dmgMult).toBeCloseTo(1.3, 5);
  });

  it('siphon adds lifesteal', () => {
    const p = new GamePlayer('warrior', 0, 0);
    p.pickup(makeObj('siphon'));
    expect(p.lifesteal).toBe(0.25);
  });

  it('haste adds bonusSpeed', () => {
    const p = new GamePlayer('warrior', 0, 0);
    p.pickup(makeObj('haste'));
    expect(p.bonusSpeed).toBe(1);
  });

  it('fortify heals + bumps maxHp', () => {
    const p = new GamePlayer('warrior', 0, 0);
    p.hp = 3;
    p.pickup(makeObj('fortify'));
    expect(p.maxHp).toBe(6);
    expect(p.hp).toBe(5); // min(3+2, 5+1) == 5
  });

  it('chill adds slowChance', () => {
    const p = new GamePlayer('warrior', 0, 0);
    p.pickup(makeObj('chill'));
    expect(p.slowChance).toBeCloseTo(0.4, 5);
  });

  it('phase sets hasPhase with 1-turn duration', () => {
    const p = new GamePlayer('warrior', 0, 0);
    p.pickup(makeObj('phase'));
    expect(p.hasPhase).toBe(true);
    const buff = p.buffs.find(b => b.key === 'phase');
    expect(buff.turns).toBe(1);
  });

  it('radiance adds splashDmg', () => {
    const p = new GamePlayer('warrior', 0, 0);
    p.pickup(makeObj('radiance'));
    expect(p.splashDmg).toBe(0.5);
  });

  it('ghost_step adds speed for 3 turns', () => {
    const p = new GamePlayer('warrior', 0, 0);
    p.pickup(makeObj('ghost_step'));
    expect(p.bonusSpeed).toBe(1);
    const buff = p.buffs.find(b => b.key === 'ghost_step');
    expect(buff.turns).toBe(3);
  });

  it('dragonhide multiplies drMult by 0.75', () => {
    const p = new GamePlayer('warrior', 0, 0);
    p.pickup(makeObj('dragonhide'));
    expect(p.drMult).toBeCloseTo(0.75, 5);
  });
});

describe('GamePlayer: tickCooldown', () => {
  it('decrements cooldown + rootedTurns', () => {
    const p = new GamePlayer('warrior', 0, 0);
    p.cooldown = 2;
    p.rootedTurns = 1;
    p.tickCooldown();
    expect(p.cooldown).toBe(1);
    expect(p.rootedTurns).toBe(0);
  });

  it('decrements archer dodgeCdLeft', () => {
    const p = new GamePlayer('archer', 0, 0);
    p.dodgeCdLeft = 2;
    p.tickCooldown();
    expect(p.dodgeCdLeft).toBe(1);
  });

  it('decrements caster nova + blink cd', () => {
    const p = new GamePlayer('caster', 0, 0);
    p.novaCdLeft = 2;
    p.blinkCdLeft = 1;
    p.tickCooldown();
    expect(p.novaCdLeft).toBe(1);
    expect(p.blinkCdLeft).toBe(0);
  });

  it('ghost_step buff expires after 3 ticks and bonusSpeed reverts', () => {
    const p = new GamePlayer('warrior', 0, 0);
    p.pickup(makeObj('ghost_step'));
    expect(p.bonusSpeed).toBe(1);
    p.tickCooldown(); // turns 3 -> 2
    p.tickCooldown(); // 2 -> 1
    p.tickCooldown(); // 1 -> 0 (expires this tick)
    expect(p.hasBuff('ghost_step')).toBe(false);
    expect(p.bonusSpeed).toBe(0);
  });

  it('phase buff expires after 1 tick', () => {
    const p = new GamePlayer('caster', 0, 0);
    p.pickup(makeObj('phase'));
    expect(p.hasBuff('phase')).toBe(true);
    p.tickCooldown();
    expect(p.hasBuff('phase')).toBe(false);
  });
});

describe('GamePlayer: hasBuff', () => {
  it('returns true after pickup, false otherwise', () => {
    const p = new GamePlayer('warrior', 0, 0);
    expect(p.hasBuff('ignite')).toBe(false);
    p.pickup(makeObj('ignite'));
    expect(p.hasBuff('ignite')).toBe(true);
    expect(p.hasBuff('amplify')).toBe(false);
  });
});
