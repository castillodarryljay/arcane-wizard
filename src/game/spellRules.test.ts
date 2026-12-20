import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeSpellHitEffect,
  cooldownRemainingRatio,
  tryConsumeSpell,
} from './spellRules';

test('tryConsumeSpell enforces mana and cooldowns', () => {
  const cd: Record<string, number> = {};
  const cast1 = tryConsumeSpell(cd, 20, 'blast', 10);
  assert.equal(cast1.ok, true);
  assert.equal(cast1.mp, 2);

  // Blocked by cooldown
  const cast2 = tryConsumeSpell(cd, 100, 'blast', 10.5);
  assert.equal(cast2.ok, false);

  // Ratio should be ~2/3 remaining at +0.5s of 1.5s cooldown
  const ratio = cooldownRemainingRatio(cd, 'blast', 10.5);
  assert.ok(ratio > 0.65 && ratio < 0.68);

  // Blocked by mana even after cooldown
  const cast3 = tryConsumeSpell(cd, 5, 'blast', 15);
  assert.equal(cast3.ok, false);
});

test('computeSpellHitEffect applies Pyromancer burn, Cryomancer slow, and Stormcaller bonus', () => {
  assert.deepEqual(computeSpellHitEffect('Pyromancer', 10), {
    damage: 10,
    burnSec: 3.0,
    slowSec: 0,
  });
  assert.deepEqual(computeSpellHitEffect('Cryomancer', 10), {
    damage: 10,
    burnSec: 0,
    slowSec: 2.5,
  });
  assert.deepEqual(computeSpellHitEffect('Stormcaller', 10), {
    damage: 12.5,
    burnSec: 0,
    slowSec: 0,
  });
});
