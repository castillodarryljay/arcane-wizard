export type SoundEvent =
  | 'bolt'
  | 'twin'
  | 'orb'
  | 'blast'
  | 'big'
  | 'shield'
  | 'hit'
  | 'hurt'
  | 'enemyCast'
  | 'victory'
  | 'defeat'
  | 'calibrate';

export class ArcaneAudio {
  private ctx: AudioContext | null = null;
  private muted = false;

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;
      try {
        this.ctx = new AudioCtor();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  public play(event: SoundEvent): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const jitter = 0.94 + Math.random() * 0.12;

    const tone = (
      freqStart: number,
      freqEnd: number,
      duration: number,
      type: OscillatorType,
      gainPeak: number,
      delay = 0,
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(40, freqStart * jitter), now + delay);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd * jitter), now + delay + duration);
      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.linearRampToValueAtTime(gainPeak, now + delay + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + duration + 0.02);
    };

    switch (event) {
      case 'bolt':
        tone(680, 220, 0.14, 'triangle', 0.09);
        break;
      case 'twin':
        tone(560, 260, 0.16, 'triangle', 0.08);
        tone(740, 320, 0.16, 'sine', 0.07, 0.05);
        break;
      case 'orb':
        tone(340, 520, 0.28, 'sine', 0.09);
        tone(510, 290, 0.22, 'triangle', 0.05, 0.06);
        break;
      case 'blast':
        tone(240, 75, 0.28, 'sawtooth', 0.11);
        break;
      case 'big':
        tone(180, 520, 0.22, 'sawtooth', 0.08);
        tone(420, 68, 0.45, 'sawtooth', 0.13, 0.08);
        break;
      case 'shield':
        tone(320, 640, 0.28, 'sine', 0.09);
        tone(480, 720, 0.34, 'triangle', 0.06, 0.04);
        break;
      case 'hit':
        tone(280, 110, 0.12, 'square', 0.07);
        break;
      case 'hurt':
        tone(140, 55, 0.24, 'sawtooth', 0.12);
        break;
      case 'enemyCast':
        tone(290, 180, 0.16, 'sine', 0.045);
        break;
      case 'victory':
        tone(392, 392, 0.16, 'triangle', 0.1, 0);
        tone(494, 494, 0.16, 'triangle', 0.1, 0.12);
        tone(587, 587, 0.2, 'triangle', 0.11, 0.24);
        tone(784, 784, 0.42, 'sine', 0.12, 0.36);
        break;
      case 'defeat':
        tone(330, 290, 0.22, 'sawtooth', 0.08, 0);
        tone(247, 190, 0.38, 'sawtooth', 0.08, 0.2);
        break;
      case 'calibrate':
        tone(523, 784, 0.18, 'sine', 0.08);
        break;
    }
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
