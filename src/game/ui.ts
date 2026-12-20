import type { GestureName, HudSnapshot, PipSize } from './types';

export interface HudDomRefs {
  hpFill: HTMLDivElement | null;
  hpGhost: HTMLDivElement | null;
  mpFill: HTMLDivElement | null;
  ehpFill: HTMLDivElement | null;
  ehpGhost: HTMLDivElement | null;
  crosshair: HTMLDivElement | null;
  vignette: HTMLDivElement | null;
  chargeFill: HTMLDivElement | null;
}

export function createEmptyHudSnapshot(initialClass: HudSnapshot['mageClass']): HudSnapshot {
  return {
    screen: 'title',
    inputMode: 'webcam',
    duelMode: 'duel',
    mageClass: initialClass,
    opponentClass: null,
    lanConnected: false,
    level: 1,
    xp: 0,
    xpInLevel: 0,
    xpPerLevel: 100,
    wins: 0,
    hp: 100,
    maxHp: 100,
    mp: 100,
    maxMp: 100,
    ehp: 120,
    eMax: 120,
    enemyLevel: 1,
    shieldActive: false,
    shieldRemaining: 0,
    chargeRatio: 0,
    burnActive: false,
    slowActive: false,
    gestureMove: 'none',
    gestureCast: 'none',
    handStatus: 'practice',
    lowLight: false,
    brightness: 120,
    cooldowns: {
      bolt: 0,
      twin: 0,
      orb: 0,
      blast: 0,
      big: 0,
      shield: 0,
    },
    combo: 0,
    roundBanner: null,
    drill: null,
    summary: null,
  };
}

export function formatGestureLabel(gesture: GestureName): string {
  switch (gesture) {
    case 'palm':
      return 'Open Palm';
    case 'fist':
      return 'Fist';
    case 'peace':
      return 'Peace';
    case 'point':
      return 'Point';
    case 'pinch':
      return 'Pinch';
    case 'other':
      return 'Hold';
    default:
      return '—';
  }
}

export function formatPipLabel(size: PipSize): string {
  switch (size) {
    case 'sm':
      return 'Small';
    case 'md':
      return 'Medium';
    case 'lg':
      return 'Large';
    case 'hidden':
      return 'Hidden';
  }
}

/**
 * Updates high-frequency HUD bars and crosshair directly via DOM refs
 * so React state never reconciles at 60Hz.
 */
export function applyFastHudRefs(
  refs: HudDomRefs,
  data: {
    hpPct: number;
    hpGhostPct: number;
    mpPct: number;
    ehpPct: number;
    ehpGhostPct: number;
    chargeRatio: number;
    aimX: number; // -1..1
    aimY: number; // -1..1
    damageFlash: number; // 0..1
  },
): void {
  if (refs.hpFill) refs.hpFill.style.transform = `scaleX(${Math.max(0, Math.min(1, data.hpPct))})`;
  if (refs.hpGhost) refs.hpGhost.style.transform = `scaleX(${Math.max(0, Math.min(1, data.hpGhostPct))})`;
  if (refs.mpFill) refs.mpFill.style.transform = `scaleX(${Math.max(0, Math.min(1, data.mpPct))})`;
  if (refs.ehpFill) refs.ehpFill.style.transform = `scaleX(${Math.max(0, Math.min(1, data.ehpPct))})`;
  if (refs.ehpGhost) refs.ehpGhost.style.transform = `scaleX(${Math.max(0, Math.min(1, data.ehpGhostPct))})`;
  if (refs.chargeFill) refs.chargeFill.style.transform = `scaleX(${Math.max(0, Math.min(1, data.chargeRatio))})`;

  if (refs.crosshair) {
    const px = ((data.aimX + 1) * 0.5) * 100;
    const py = ((1 - data.aimY) * 0.5) * 100;
    refs.crosshair.style.left = `${px}%`;
    refs.crosshair.style.top = `${py}%`;
  }

  if (refs.vignette) {
    refs.vignette.style.opacity = String(Math.max(0, Math.min(0.85, data.damageFlash)));
  }
}
