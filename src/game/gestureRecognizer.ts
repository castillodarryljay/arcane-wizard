import type { GestureName, Landmark, TrackedHand } from './types';

export const HAND_BONES: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

export function dist2D(a: Landmark, b: Landmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function handSpan(lm: Landmark[]): number {
  if (lm.length < 10) return 0.14;
  return Math.max(0.04, dist2D(lm[0], lm[9]));
}

/**
 * Classifies a 21-point MediaPipe hand skeleton into one of the core gestures.
 * `sensitivity` scales thresholds (1.0 = original baseline; higher = easier to trigger).
 */
export function classifyGesture(lm: Landmark[], sensitivity = 1.0): GestureName {
  if (!lm || lm.length < 21) return 'none';

  const s = Math.max(0.5, Math.min(1.8, sensitivity));
  // Higher sensitivity lowers extension multiplier & widens pinch threshold.
  const extRatio = 1.15 - (s - 1.0) * 0.12;
  const pinchRatio = 0.28 + (s - 1.0) * 0.1;

  const isExtended = (tipIdx: number, pipIdx: number): boolean =>
    dist2D(lm[tipIdx], lm[0]) > dist2D(lm[pipIdx], lm[0]) * extRatio;

  const fingers = [
    isExtended(8, 6),   // index
    isExtended(12, 10), // middle
    isExtended(16, 14), // ring
    isExtended(20, 18), // pinky
  ];
  const count = fingers.filter(Boolean).length;

  const palmRef = Math.max(0.04, dist2D(lm[0], lm[9]));
  if (dist2D(lm[4], lm[8]) < palmRef * pinchRatio) return 'pinch';
  if (count === 4) return 'palm';
  if (count === 0) return 'fist';
  if (fingers[0] && fingers[1] && count === 2) return 'peace';
  if (fingers[0] && count === 1) return 'point';
  return 'other';
}

export interface SmoothSlotState {
  current: GestureName;
  candidate: GestureName;
  changedAt: number;
}

export class GestureRecognizer {
  private readonly slots: Record<'move' | 'cast', SmoothSlotState>;
  private readonly holdDuration: number;

  constructor(holdDurationSec = 0.12) {
    this.holdDuration = holdDurationSec;
    this.slots = {
      move: { current: 'none', candidate: 'none', changedAt: 0 },
      cast: { current: 'none', candidate: 'none', changedAt: 0 },
    };
  }

  public classify(lm: Landmark[], sensitivity = 1.0): GestureName {
    return classifyGesture(lm, sensitivity);
  }

  public smooth(slot: 'move' | 'cast', raw: GestureName, nowSec: number): GestureName {
    const s = this.slots[slot];
    if (raw !== s.candidate) {
      s.candidate = raw;
      s.changedAt = nowSec;
    }
    if (nowSec - s.changedAt >= this.holdDuration) {
      s.current = raw;
    }
    return s.current;
  }

  public resetSlot(slot: 'move' | 'cast'): void {
    this.slots[slot] = { current: 'none', candidate: 'none', changedAt: 0 };
  }

  public resetAll(): void {
    this.resetSlot('move');
    this.resetSlot('cast');
  }

  /**
   * Two open palms held close together in 2D screen space activate the shield.
   * Uses 2D distance (fixing the original X-only check bug).
   */
  public isShieldPose(
    moveHand: TrackedHand | null,
    castHand: TrackedHand | null,
    moveGesture: GestureName,
    castGesture: GestureName,
    sensitivity = 1.0,
  ): boolean {
    if (!moveHand || !castHand) return false;
    if (moveGesture !== 'palm' || castGesture !== 'palm') return false;
    const dx = moveHand.x - castHand.x;
    const dy = moveHand.y - castHand.y;
    const dist = Math.hypot(dx, dy);
    const threshold = 0.24 + (sensitivity - 1.0) * 0.06;
    return dist < threshold;
  }
}
