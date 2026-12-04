export class SplashAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private disposed = false;
  private scheduledCues = new Set<string>();

  constructor() {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.65;
      this.masterGain.connect(this.ctx.destination);
    } catch {
      this.ctx = null;
      this.masterGain = null;
    }
  }

  public isAudioUnlocked(): boolean {
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public async tryUnlock(currentElapsedSec = 0): Promise<boolean> {
    if (this.disposed || !this.ctx) return false;
    try {
      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }
      const running = this.ctx.state === 'running';
      if (running) {
        this.syncToTimeline(currentElapsedSec);
      }
      return running;
    } catch {
      return false;
    }
  }

  public setMuted(muted: boolean, currentElapsedSec = 0): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.65, now, 0.04);
    }
    if (!muted) {
      void this.tryUnlock(currentElapsedSec);
    }
  }

  public syncToTimeline(elapsedSec: number): void {
    if (this.disposed || !this.ctx || !this.masterGain || this.muted) return;
    if (this.ctx.state !== 'running') return;

    if (elapsedSec < 1.3 && !this.scheduledCues.has('drone')) {
      this.scheduledCues.add('drone');
      this.playAmbientDrone(Math.max(0.35, 2.3 - elapsedSec));
    }

    if (elapsedSec >= 1.1 && elapsedSec < 2.3 && !this.scheduledCues.has('whoosh')) {
      this.scheduledCues.add('whoosh');
      this.playEnergyWhoosh(Math.max(0.35, 1.2 - Math.max(0, elapsedSec - 1.2)));
    }

    if (elapsedSec >= 2.42 && elapsedSec < 2.85 && !this.scheduledCues.has('impact')) {
      this.playFinalImpact();
    }
  }

  private playAmbientDrone(durationSec: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(140, now);
    filter.frequency.exponentialRampToValueAtTime(520, now + durationSec * 0.8);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.6);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

    filter.connect(gain);
    gain.connect(this.masterGain);

    const freqs = [55, 82.41, 110];
    freqs.forEach((f, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f, now);
      osc.detune.setValueAtTime((idx - 1) * 6, now);
      osc.connect(filter);
      osc.start(now);
      osc.stop(now + durationSec + 0.05);
    });
  }

  private playEnergyWhoosh(durationSec: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const sampleRate = this.ctx.sampleRate;
    const length = Math.max(1, Math.floor(sampleRate * durationSec));
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = (Math.random() * 2 - 1) * 0.65;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const bandpass = this.ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.Q.setValueAtTime(3.2, now);
    bandpass.frequency.setValueAtTime(220, now);
    bandpass.frequency.exponentialRampToValueAtTime(2400, now + durationSec * 0.85);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + durationSec * 0.65);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    noise.connect(bandpass);
    bandpass.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + durationSec + 0.05);
  }

  public playFinalImpact(): void {
    if (this.disposed || !this.ctx || !this.masterGain || this.muted) return;
    if (this.ctx.state !== 'running') return;
    if (this.scheduledCues.has('impact')) return;
    this.scheduledCues.add('impact');
    const now = this.ctx.currentTime;

    // 1. Deep cinematic sub-bass thump (110Hz -> 34Hz)
    const subOsc = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(115, now);
    subOsc.frequency.exponentialRampToValueAtTime(34, now + 0.42);
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.62, now + 0.015);
    subGain.gain.exponentialRampToValueAtTime(0.0008, now + 1.1);
    subOsc.connect(subGain);
    subGain.connect(this.masterGain);
    subOsc.start(now);
    subOsc.stop(now + 1.15);

    // 2. Metallic studio chord bloom (warm futuristic A-major ninth shimmer)
    const shimmerFreqs = [220, 329.63, 440, 554.37, 880];
    shimmerFreqs.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now);
      osc.detune.setValueAtTime((idx - 2) * 3.5, now);

      const amp = idx === 0 ? 0.14 : 0.085 / (idx * 0.65);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(amp, now + 0.035);
      gain.gain.exponentialRampToValueAtTime(0.0006, now + 1.25);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 1.3);
    });

    // 3. Crisp metallic transient sparkle
    const clickLen = Math.floor(this.ctx.sampleRate * 0.14);
    const buf = this.ctx.createBuffer(1, clickLen, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < clickLen; i += 1) {
      ch[i] = (Math.random() * 2 - 1) * Math.exp((-i / clickLen) * 8);
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2600;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.2, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    noise.connect(hp);
    hp.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.16);
  }

  public dispose(): void {
    this.disposed = true;
    this.scheduledCues.clear();
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = null;
    this.masterGain = null;
  }
}
