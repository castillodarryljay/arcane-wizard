import { CLASSES } from './customization';
import type { MageClassId } from './types';

export type SpellId = 'bolt' | 'twin' | 'orb' | 'blast' | 'big' | 'shield';

export interface SpellSpec {
  id: SpellId;
  label: string;
  gestureHint: string;
  keyHint: string;
  cooldown: number;
  manaCost: number;
  damage: number;
  speed: number;
  size: number;
  homing: boolean;
  count: number;
}

export const SPELL_SPECS: Record<SpellId, SpellSpec> = {
  bolt: {
    id: 'bolt',
    label: 'Bolt',
    gestureHint: 'Point',
    keyHint: '1 / LMB',
    cooldown: 0.35,
    manaCost: 4,
    damage: 8,
    speed: 22,
    size: 0.16,
    homing: false,
    count: 1,
  },
  twin: {
    id: 'twin',
    label: 'Twin Shot',
    gestureHint: 'Peace',
    keyHint: '2',
    cooldown: 1.0,
    manaCost: 12,
    damage: 7,
    speed: 20,
    size: 0.16,
    homing: false,
    count: 2,
  },
  orb: {
    id: 'orb',
    label: 'Homing Orb',
    gestureHint: 'Pinch',
    keyHint: '3',
    cooldown: 1.4,
    manaCost: 15,
    damage: 14,
    speed: 9,
    size: 0.22,
    homing: true,
    count: 1,
  },
  blast: {
    id: 'blast',
    label: 'Blast',
    gestureHint: 'Open Palm',
    keyHint: '4',
    cooldown: 1.5,
    manaCost: 18,
    damage: 16,
    speed: 18,
    size: 0.32,
    homing: false,
    count: 1,
  },
  big: {
    id: 'big',
    label: 'Charged Spell',
    gestureHint: 'Fist -> Palm',
    keyHint: '5 / Hold RMB',
    cooldown: 2.5,
    manaCost: 30,
    damage: 35,
    speed: 16,
    size: 0.5,
    homing: false,
    count: 1,
  },
  shield: {
    id: 'shield',
    label: 'Arcane Shield',
    gestureHint: 'Two Palms',
    keyHint: 'Space / Q',
    cooldown: 6.0,
    manaCost: 25,
    damage: 0,
    speed: 0,
    size: 0,
    homing: false,
    count: 0,
  },
};

export function tryConsumeSpell(
  cooldowns: Record<string, number>,
  mp: number,
  spellId: SpellId,
  nowSec: number,
): { ok: boolean; mp: number } {
  const spec = SPELL_SPECS[spellId];
  const readyAt = cooldowns[spellId] || 0;
  if (readyAt > nowSec || mp < spec.manaCost) {
    return { ok: false, mp };
  }
  cooldowns[spellId] = nowSec + spec.cooldown;
  return { ok: true, mp: Math.max(0, mp - spec.manaCost) };
}

export function cooldownRemainingRatio(
  cooldowns: Record<string, number>,
  spellId: SpellId,
  nowSec: number,
): number {
  const spec = SPELL_SPECS[spellId];
  const rem = Math.max(0, (cooldowns[spellId] || 0) - nowSec);
  return Math.min(1, rem / spec.cooldown);
}

export function computeSpellHitEffect(
  mageClass: MageClassId,
  baseDamage: number,
): { damage: number; burnSec: number; slowSec: number } {
  const fx = CLASSES[mageClass].fx;
  if (fx === 'burn') {
    return { damage: baseDamage, burnSec: 3.0, slowSec: 0 };
  }
  if (fx === 'slow') {
    return { damage: baseDamage, burnSec: 0, slowSec: 2.5 };
  }
  return { damage: baseDamage * 1.25, burnSec: 0, slowSec: 0 };
}
