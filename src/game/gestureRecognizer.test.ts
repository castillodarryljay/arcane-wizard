import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyGesture, GestureRecognizer } from './gestureRecognizer';
import type { Landmark, TrackedHand } from './types';

function makeBaseHand(): Landmark[] {
  // Wrist at (0.5, 0.8), middle MCP at (0.5, 0.5) => span = 0.3
  const lm: Landmark[] = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  lm[0] = { x: 0.5, y: 0.8, z: 0 };
  lm[4] = { x: 0.32, y: 0.58, z: 0 }; // thumb far from index by default
  // PIP joints closer to wrist
  lm[6] = { x: 0.42, y: 0.55, z: 0 };
  lm[10] = { x: 0.48, y: 0.54, z: 0 };
  lm[14] = { x: 0.54, y: 0.55, z: 0 };
  lm[18] = { x: 0.6, y: 0.58, z: 0 };
  // Default tips curled inward (fist)
  lm[8] = { x: 0.42, y: 0.62, z: 0 };
  lm[12] = { x: 0.48, y: 0.62, z: 0 };
  lm[16] = { x: 0.54, y: 0.62, z: 0 };
  lm[20] = { x: 0.6, y: 0.64, z: 0 };
  return lm;
}

test('classifyGesture detects fist, point, peace, palm, and pinch', () => {
  // Fist
  const fist = makeBaseHand();
  assert.equal(classifyGesture(fist), 'fist');

  // Point (index extended)
  const point = makeBaseHand();
  point[8] = { x: 0.42, y: 0.32, z: 0 };
  assert.equal(classifyGesture(point), 'point');

  // Peace (index + middle extended)
  const peace = makeBaseHand();
  peace[8] = { x: 0.42, y: 0.32, z: 0 };
  peace[12] = { x: 0.48, y: 0.3, z: 0 };
  assert.equal(classifyGesture(peace), 'peace');

  // Open palm (all 4 fingers extended)
  const palm = makeBaseHand();
  palm[8] = { x: 0.42, y: 0.32, z: 0 };
  palm[12] = { x: 0.48, y: 0.3, z: 0 };
  palm[16] = { x: 0.54, y: 0.32, z: 0 };
  palm[20] = { x: 0.6, y: 0.36, z: 0 };
  assert.equal(classifyGesture(palm), 'palm');

  // Pinch (thumb tip close to index tip)
  const pinch = makeBaseHand();
  pinch[8] = { x: 0.4, y: 0.45, z: 0 };
  pinch[4] = { x: 0.41, y: 0.46, z: 0 };
  assert.equal(classifyGesture(pinch), 'pinch');
});

test('GestureRecognizer smooths transient flicker and checks 2D shield distance', () => {
  const rec = new GestureRecognizer(0.12);
  assert.equal(rec.smooth('cast', 'point', 0.0), 'none');
  assert.equal(rec.smooth('cast', 'point', 0.08), 'none');
  assert.equal(rec.smooth('cast', 'point', 0.14), 'point');

  const hA: TrackedHand = { lm: makeBaseHand(), x: 0.4, y: 0.5, span: 0.2 };
  const hB: TrackedHand = { lm: makeBaseHand(), x: 0.55, y: 0.52, span: 0.2 };
  const hFarY: TrackedHand = { lm: makeBaseHand(), x: 0.42, y: 0.9, span: 0.2 };

  assert.equal(rec.isShieldPose(hA, hB, 'palm', 'palm'), true);
  assert.equal(rec.isShieldPose(hA, hFarY, 'palm', 'palm'), false);
  assert.equal(rec.isShieldPose(hA, hB, 'fist', 'palm'), false);
});
