export type MageClassId = 'Pyromancer' | 'Cryomancer' | 'Stormcaller';

export type SpellEffect = 'burn' | 'slow' | 'chain';

export type GestureName = 'none' | 'palm' | 'fist' | 'peace' | 'point' | 'pinch' | 'other';

export type GameScreen = 'title' | 'calibration' | 'playing' | 'paused' | 'gameover';

export type PipSize = 'sm' | 'md' | 'lg' | 'hidden';

export type InputMode = 'webcam' | 'practice';

export type DuelMode = 'duel' | 'gesture_practice' | 'lan_pvp';

export type OutcomeKind = 'victory' | 'defeat';

export type LanConnectionState = 'idle' | 'hosting' | 'awaiting_answer' | 'joining' | 'connected' | 'disconnected' | 'error';

export interface GestureDrillProgress {
  targetSpell: 'bolt' | 'twin' | 'orb' | 'blast' | 'big' | 'shield';
  targetGestureLabel: string;
  targetName: string;
  targetKeyHint: string;
  completedCount: number;
  streak: number;
  bestStreak: number;
}

export interface Landmark {
  x: number;
  y: number;
  z: number;
}

export interface TrackedHand {
  lm: Landmark[];
  /** Mirrored X position of wrist in [0..1] (0 = left edge of screen, 1 = right). */
  x: number;
  /** Y position of wrist in [0..1] (0 = top edge, 1 = bottom). */
  y: number;
  /** Approximate hand span (wrist to middle MCP) in normalized coordinates. */
  span: number;
  /** Raw handedness reported by MediaPipe if available. */
  handedness?: 'Left' | 'Right';
  score?: number;
}

export interface DualHands {
  move: TrackedHand | null;
  cast: TrackedHand | null;
  count: number;
}

export interface ClassDefinition {
  id: MageClassId;
  color: number;
  hex: string;
  accentHex: string;
  fx: SpellEffect;
  tagline: string;
}

export interface GameSettings {
  cameraId: string;
  gestureSensitivity: number; // 0.5 to 1.8
  leftHanded: boolean;
  pipSize: PipSize;
  muted: boolean;
}

export interface CalibrationData {
  completed: boolean;
  neutralMove: { x: number; y: number } | null;
  neutralCast: { x: number; y: number } | null;
  moveSpan: number;
  castSpan: number;
  baselineBrightness: number;
}

export interface CustomizationState {
  mageClass: MageClassId;
  handColors: {
    move: number;
    cast: number;
  };
}

export interface ProgressionState {
  xp: number;
  wins: number;
  bestLevel: number;
  totalHits: number;
}

export interface CameraDeviceInfo {
  deviceId: string;
  label: string;
}

export interface RunSummary {
  outcome: OutcomeKind;
  duelMode: DuelMode;
  mageClass: MageClassId;
  opponentClass?: MageClassId;
  enemyLevel: number;
  level: number;
  xpEarned: number;
  hitsLanded: number;
  damageTaken: number;
  elapsedSeconds: number;
  enemyHpRemaining: number;
  enemyMaxHp: number;
}

export interface HudSnapshot {
  screen: GameScreen;
  inputMode: InputMode;
  duelMode: DuelMode;
  mageClass: MageClassId;
  opponentClass: MageClassId | null;
  lanConnected: boolean;
  level: number;
  xp: number;
  xpInLevel: number;
  xpPerLevel: number;
  wins: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  ehp: number;
  eMax: number;
  enemyLevel: number;
  shieldActive: boolean;
  shieldRemaining: number;
  chargeRatio: number; // 0..1
  burnActive: boolean;
  slowActive: boolean;
  gestureMove: GestureName;
  gestureCast: GestureName;
  handStatus: 'both' | 'move_only' | 'cast_only' | 'lost' | 'practice';
  lowLight: boolean;
  brightness: number;
  cooldowns: {
    bolt: number;
    twin: number;
    orb: number;
    blast: number;
    big: number;
    shield: number;
  };
  combo: number;
  roundBanner: string | null;
  drill: GestureDrillProgress | null;
  summary: RunSummary | null;
}
