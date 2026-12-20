import type { CalibrationData, GameSettings, PipSize } from './types';

const SETTINGS_KEY = 'ag_settings_v1';
const CALIBRATION_KEY = 'ag_calibration_v1';

export const DEFAULT_SETTINGS: GameSettings = {
  cameraId: '',
  gestureSensitivity: 1.0,
  leftHanded: false,
  pipSize: 'md',
  muted: false,
};

export const DEFAULT_CALIBRATION: CalibrationData = {
  completed: false,
  neutralMove: null,
  neutralCast: null,
  moveSpan: 0.14,
  castSpan: 0.14,
  baselineBrightness: 120,
};

export const PIP_DIMENSIONS: Record<PipSize, { width: number; height: number }> = {
  sm: { width: 168, height: 126 },
  md: { width: 220, height: 165 },
  lg: { width: 296, height: 222 },
  hidden: { width: 0, height: 0 },
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    const validPip: PipSize[] = ['sm', 'md', 'lg', 'hidden'];
    return {
      cameraId: typeof parsed.cameraId === 'string' ? parsed.cameraId : '',
      gestureSensitivity:
        typeof parsed.gestureSensitivity === 'number' && Number.isFinite(parsed.gestureSensitivity)
          ? clamp(parsed.gestureSensitivity, 0.5, 1.8)
          : DEFAULT_SETTINGS.gestureSensitivity,
      leftHanded: Boolean(parsed.leftHanded),
      pipSize: validPip.includes(parsed.pipSize as PipSize)
        ? (parsed.pipSize as PipSize)
        : DEFAULT_SETTINGS.pipSize,
      muted: Boolean(parsed.muted),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function loadCalibration(): CalibrationData {
  try {
    const raw = localStorage.getItem(CALIBRATION_KEY);
    if (!raw) return { ...DEFAULT_CALIBRATION };
    const parsed = JSON.parse(raw) as Partial<CalibrationData>;
    return {
      completed: Boolean(parsed.completed),
      neutralMove:
        parsed.neutralMove &&
        typeof parsed.neutralMove.x === 'number' &&
        typeof parsed.neutralMove.y === 'number'
          ? { x: parsed.neutralMove.x, y: parsed.neutralMove.y }
          : null,
      neutralCast:
        parsed.neutralCast &&
        typeof parsed.neutralCast.x === 'number' &&
        typeof parsed.neutralCast.y === 'number'
          ? { x: parsed.neutralCast.x, y: parsed.neutralCast.y }
          : null,
      moveSpan:
        typeof parsed.moveSpan === 'number' && parsed.moveSpan > 0.04 ? parsed.moveSpan : 0.14,
      castSpan:
        typeof parsed.castSpan === 'number' && parsed.castSpan > 0.04 ? parsed.castSpan : 0.14,
      baselineBrightness:
        typeof parsed.baselineBrightness === 'number' ? parsed.baselineBrightness : 120,
    };
  } catch {
    return { ...DEFAULT_CALIBRATION };
  }
}

export function saveCalibration(calibration: CalibrationData): void {
  try {
    localStorage.setItem(CALIBRATION_KEY, JSON.stringify(calibration));
  } catch {
    // Ignore storage errors
  }
}
