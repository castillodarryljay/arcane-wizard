import type { CalibrationData, GestureName, TrackedHand } from './types';

export interface MovementVector {
  x: number;
  z: number;
}

export interface ArenaBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export const DEFAULT_ARENA_BOUNDS: ArenaBounds = {
  minX: -12,
  maxX: 12,
  minZ: -2,
  maxZ: 13,
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export class MovementController {
  private neutral: { x: number; y: number } | null = null;
  private calibratedNeutral: { x: number; y: number } | null = null;
  private readonly speed = 5.2;

  constructor(calibration?: CalibrationData) {
    if (calibration?.completed && calibration.neutralMove) {
      this.calibratedNeutral = { ...calibration.neutralMove };
    }
  }

  public setCalibration(calibration: CalibrationData): void {
    this.calibratedNeutral =
      calibration.completed && calibration.neutralMove ? { ...calibration.neutralMove } : null;
    this.neutral = null;
  }

  public reset(): void {
    this.neutral = null;
  }

  /**
   * Computes movement intent from the Move hand (open palm acts as virtual joystick,
   * fist or losing the hand resets/stops).
   */
  public computeHandMove(
    hand: TrackedHand | null,
    gesture: GestureName,
    sensitivity = 1.0,
  ): MovementVector {
    if (!hand || gesture !== 'palm') {
      // Fix original bug: reset neutral not only on fist, also when hand drops or changes gesture
      if (!hand || gesture === 'fist' || gesture === 'none') {
        this.neutral = null;
      }
      return { x: 0, z: 0 };
    }

    const palmCenter = hand.lm[9];
    const cx = 1 - palmCenter.x; // mirrored screen X
    const cy = palmCenter.y;

    if (!this.neutral) {
      this.neutral = this.calibratedNeutral ? { ...this.calibratedNeutral } : { x: cx, y: cy };
    }

    const s = clamp(sensitivity, 0.5, 1.8);
    const deadzone = clamp(0.08 / s, 0.04, 0.13);
    const gain = 5 * s;

    const dx = cx - this.neutral.x;
    const dy = cy - this.neutral.y;

    let x = 0;
    let z = 0;
    if (Math.abs(dx) > deadzone) {
      x = Math.sign(dx) * Math.min(1, (Math.abs(dx) - deadzone) * gain);
    }
    if (Math.abs(dy) > deadzone) {
      z = Math.sign(dy) * Math.min(1, (Math.abs(dy) - deadzone) * gain);
    }
    return { x, z };
  }

  /**
   * Computes movement intent from keyboard keys (WASD / Arrow keys) for Practice / fallback play.
   */
  public computeKeyboardMove(keys: Set<string>): MovementVector {
    let x = 0;
    let z = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) z -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) z += 1;
    const len = Math.hypot(x, z);
    if (len > 1) {
      x /= len;
      z /= len;
    }
    return { x, z };
  }

  /**
   * Integrates clamped position inside arena bounds.
   */
  public stepPosition(
    pos: { x: number; z: number },
    move: MovementVector,
    dt: number,
    bounds: ArenaBounds = DEFAULT_ARENA_BOUNDS,
  ): { x: number; z: number } {
    return {
      x: clamp(pos.x + move.x * this.speed * dt, bounds.minX, bounds.maxX),
      z: clamp(pos.z + move.z * this.speed * dt, bounds.minZ, bounds.maxZ),
    };
  }
}
