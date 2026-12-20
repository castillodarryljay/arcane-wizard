import type { ProgressionState } from './types';

export const XP_PER_LEVEL = 100;
export const XP_PER_HIT = 2;
export const XP_PER_WIN = 25;

const XP_KEY = 'ag_xp';
const WINS_KEY = 'ag_wins';
const BEST_LEVEL_KEY = 'ag_best_enemy_lvl';
const HITS_KEY = 'ag_total_hits';

export function levelFromXp(xp: number): number {
  const safeXp = Number.isFinite(xp) && xp > 0 ? xp : 0;
  return 1 + Math.floor(safeXp / XP_PER_LEVEL);
}

export function xpProgressInLevel(xp: number): number {
  const safeXp = Number.isFinite(xp) && xp > 0 ? xp : 0;
  return Math.floor(safeXp) % XP_PER_LEVEL;
}

export function enemyMaxHpForLevel(enemyLevel: number): number {
  const lvl = Math.max(1, Math.floor(enemyLevel));
  return 100 + lvl * 20;
}

export function enemyDamageForLevel(enemyLevel: number): number {
  const lvl = Math.max(1, Math.floor(enemyLevel));
  return 6 + lvl;
}

export function enemyFireIntervalForLevel(enemyLevel: number): number {
  const lvl = Math.max(1, Math.floor(enemyLevel));
  return Number((2.2 - Math.min(1, lvl * 0.1)).toFixed(2));
}

function readInt(key: string, fallback = 0): number {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
  } catch {
    return fallback;
  }
}

function writeInt(key: string, value: number): void {
  try {
    localStorage.setItem(key, String(Math.max(0, Math.floor(value))));
  } catch {
    // Ignore storage errors
  }
}

export function loadProgression(): ProgressionState {
  return {
    xp: readInt(XP_KEY, 0),
    wins: readInt(WINS_KEY, 0),
    bestLevel: Math.max(1, readInt(BEST_LEVEL_KEY, 1)),
    totalHits: readInt(HITS_KEY, 0),
  };
}

export function saveProgression(state: ProgressionState): void {
  writeInt(XP_KEY, state.xp);
  writeInt(WINS_KEY, state.wins);
  writeInt(BEST_LEVEL_KEY, state.bestLevel);
  writeInt(HITS_KEY, state.totalHits);
}

export function awardHitXp(state: ProgressionState): ProgressionState {
  const next: ProgressionState = {
    ...state,
    xp: state.xp + XP_PER_HIT,
    totalHits: state.totalHits + 1,
  };
  saveProgression(next);
  return next;
}

export function awardWinXp(state: ProgressionState, defeatedEnemyLevel: number): ProgressionState {
  const next: ProgressionState = {
    ...state,
    xp: state.xp + XP_PER_WIN,
    wins: state.wins + 1,
    bestLevel: Math.max(state.bestLevel, defeatedEnemyLevel + 1),
  };
  saveProgression(next);
  return next;
}
