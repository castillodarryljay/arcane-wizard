import test from 'node:test';
import assert from 'node:assert/strict';
import { MovementController } from './movementController';
import type { Landmark, TrackedHand } from './types';

function makeHand(mirroredX: number, y: number): TrackedHand {
  const lm: Landmark[] = Array.from({ length: 21 }, () => ({ x: 1 - mirroredX, y, z: 0 }));
  return { lm, x: mirroredX, y, span: 0.15 };
}

test('MovementController palm joystick tracks offset and resets neutral on hand loss or fist', () => {
  const mc = new MovementController();

  // First palm sets neutral at (0.3, 0.5)
  assert.deepEqual(mc.computeHandMove(makeHand(0.3, 0.5), 'palm'), { x: 0, z: 0 });

  // Move right beyond deadzone
  const right = mc.computeHandMove(makeHand(0.5, 0.5), 'palm');
  assert.ok(right.x > 0.4 && right.z === 0);

  // Move up (smaller y) -> forward (-z)
  const up = mc.computeHandMove(makeHand(0.3, 0.25), 'palm');
  assert.ok(up.z < -0.5);

  // Losing hand clears neutral cleanly
  assert.deepEqual(mc.computeHandMove(null, 'none'), { x: 0, z: 0 });

  // Next palm re-anchors neutral at new location (0.6, 0.6)
  assert.deepEqual(mc.computeHandMove(makeHand(0.6, 0.6), 'palm'), { x: 0, z: 0 });
});

test('MovementController clamps player inside arena bounds', () => {
  const mc = new MovementController();
  const clamped = mc.stepPosition({ x: 11.8, z: -1.8 }, { x: 1, z: -1 }, 0.5);
  assert.equal(clamped.x, 12);
  assert.equal(clamped.z, -2);
});
