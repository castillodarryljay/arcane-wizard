import test from 'node:test';
import assert from 'node:assert/strict';
import {
  enemyDamageForLevel,
  enemyFireIntervalForLevel,
  enemyMaxHpForLevel,
  levelFromXp,
  xpProgressInLevel,
} from './progression';

test('progression computes level and XP remainder cleanly', () => {
  assert.equal(levelFromXp(0), 1);
  assert.equal(levelFromXp(99), 1);
  assert.equal(levelFromXp(100), 2);
  assert.equal(xpProgressInLevel(245), 45);
});

test('enemy scaling matches original formula with safe floor', () => {
  assert.equal(enemyMaxHpForLevel(1), 120);
  assert.equal(enemyMaxHpForLevel(5), 200);
  assert.equal(enemyDamageForLevel(3), 9);
  assert.equal(enemyFireIntervalForLevel(1), 2.1);
  assert.equal(enemyFireIntervalForLevel(20), 1.2);
});
