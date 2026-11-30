const MUTE_STORAGE_KEY = 'onewall_games_muted';

class GameAudioEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        this.muted = window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
      } catch {
        this.muted = false;
      }
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(next: boolean): void {
    this.muted = next;
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(MUTE_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage error
      }
    }
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private tone(
    freq: number,
    durationSec: number,
    type: OscillatorType = 'triangle',
    gainLevel = 0.08,
    delaySec = 0,
    slideToFreq?: number,
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime + delaySec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideToFreq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideToFreq), now + durationSec);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainLevel, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + durationSec + 0.02);
    } catch {
      // Ignore Web Audio runtime error
    }
  }

  public playTetrisMove(): void {
    this.tone(240, 0.045, 'triangle', 0.045, 0, 270);
  }

  public playTetrisRotate(): void {
    this.tone(360, 0.06, 'sine', 0.055, 0, 520);
  }

  public playTetrisDrop(): void {
    this.tone(155, 0.09, 'triangle', 0.09, 0, 82);
  }

  public playTetrisClear(lines: number): void {
    if (lines >= 4) {
      this.tone(523.25, 0.12, 'triangle', 0.09, 0);
      this.tone(659.25, 0.12, 'triangle', 0.09, 0.07);
      this.tone(783.99, 0.14, 'triangle', 0.09, 0.14);
      this.tone(1046.5, 0.24, 'sine', 0.11, 0.21);
      return;
    }
    const base = 440 + lines * 75;
    this.tone(base, 0.1, 'triangle', 0.08, 0);
    this.tone(base * 1.25, 0.14, 'sine', 0.08, 0.07);
  }

  public playTetrisGarbage(): void {
    this.tone(140, 0.12, 'sawtooth', 0.055, 0, 95);
  }

  public playTetrisGameOver(): void {
    this.tone(330, 0.15, 'sawtooth', 0.065, 0);
    this.tone(262, 0.16, 'sawtooth', 0.065, 0.14);
    this.tone(196, 0.28, 'triangle', 0.08, 0.28, 120);
  }

  public playCountdownTick(go = false): void {
    this.tone(go ? 880 : 440, go ? 0.22 : 0.09, 'sine', go ? 0.1 : 0.07);
  }

  public playRunnerJump(isDouble = false): void {
    if (isDouble) {
      this.tone(420, 0.11, 'sine', 0.075, 0, 780);
    } else {
      this.tone(280, 0.1, 'triangle', 0.075, 0, 560);
    }
  }

  public playRunnerSlide(): void {
    this.tone(220, 0.08, 'triangle', 0.055, 0, 120);
  }

  public playRunnerCoin(): void {
    this.tone(880, 0.065, 'sine', 0.075, 0);
    this.tone(1318.5, 0.11, 'sine', 0.075, 0.055);
  }

  public playRunnerMilestone(): void {
    this.tone(587.33, 0.1, 'triangle', 0.08, 0);
    this.tone(783.99, 0.14, 'triangle', 0.08, 0.08);
    this.tone(1174.66, 0.2, 'sine', 0.09, 0.16);
  }

  public playRunnerHit(): void {
    this.tone(180, 0.14, 'sawtooth', 0.08, 0, 65);
    this.tone(120, 0.22, 'triangle', 0.08, 0.08, 55);
  }
}

export const gameAudio = new GameAudioEngine();
