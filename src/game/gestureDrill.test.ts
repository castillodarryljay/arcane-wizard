import test from 'node:test';
import assert from 'node:assert/strict';
import { GestureDrillTracker } from './gestureDrill';

test('GestureDrillTracker advances sequence and tracks streak on matching spell', () => {
  const drill = new GestureDrillTracker();
  assert.equal(drill.getCurrent().spell, 'bolt');

  // Wrong spell does not advance
  const miss = drill.recordCast('blast');
  assert.equal(miss.matched, false);
  assert.equal(drill.toSnapshot().completedCount, 0);

  // Correct spell advances to twin
  const hit1 = drill.recordCast('bolt');
  assert.equal(hit1.matched, true);
  assert.equal(drill.getCurrent().spell, 'twin');
  assert.equal(drill.toSnapshot().streak, 1);

  const hit2 = drill.recordCast('twin');
  assert.equal(hit2.matched, true);
  assert.equal(drill.getCurrent().spell, 'orb');
  assert.equal(drill.toSnapshot().bestStreak, 2);
});
