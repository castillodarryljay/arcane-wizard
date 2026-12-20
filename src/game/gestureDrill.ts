import type { SpellId } from './spellRules';
import type { GestureDrillProgress } from './types';

export interface DrillStep {
  spell: SpellId;
  gestureLabel: string;
  name: string;
  keyHint: string;
}

export const DRILL_SEQUENCE: ReadonlyArray<DrillStep> = [
  { spell: 'bolt', gestureLabel: 'Point (Index)', name: 'Arcane Bolt', keyHint: '1 / LMB' },
  { spell: 'twin', gestureLabel: 'Peace Sign (2 Fingers)', name: 'Twin Shot', keyHint: '2' },
  { spell: 'orb', gestureLabel: 'Pinch (Thumb + Index)', name: 'Homing Orb', keyHint: '3' },
  { spell: 'blast', gestureLabel: 'Open Palm', name: 'Arcane Blast', keyHint: '4' },
  { spell: 'big', gestureLabel: 'Hold Fist → Open Palm', name: 'Charged Spell', keyHint: '5 / Hold RMB' },
  { spell: 'shield', gestureLabel: 'Two Open Palms Together', name: 'Arcane Shield', keyHint: 'Space / Q' },
];

export class GestureDrillTracker {
  private index = 0;
  private completedCount = 0;
  private streak = 0;
  private bestStreak = 0;

  public reset(): void {
    this.index = 0;
    this.completedCount = 0;
    this.streak = 0;
    this.bestStreak = 0;
  }

  public getCurrent(): DrillStep {
    return DRILL_SEQUENCE[this.index % DRILL_SEQUENCE.length];
  }

  public recordCast(spell: SpellId): { matched: boolean; step: DrillStep } {
    const current = this.getCurrent();
    if (spell === current.spell) {
      this.completedCount += 1;
      this.streak += 1;
      if (this.streak > this.bestStreak) this.bestStreak = this.streak;
      this.index = (this.index + 1) % DRILL_SEQUENCE.length;
      return { matched: true, step: current };
    }
    return { matched: false, step: current };
  }

  public toSnapshot(): GestureDrillProgress {
    const current = this.getCurrent();
    return {
      targetSpell: current.spell,
      targetGestureLabel: current.gestureLabel,
      targetName: current.name,
      targetKeyHint: current.keyHint,
      completedCount: this.completedCount,
      streak: this.streak,
      bestStreak: this.bestStreak,
    };
  }
}
