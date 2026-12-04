const MUTED_STORAGE_KEY = 'onewall_notification_sound_muted';

let sharedAudioCtx: AudioContext | null = null;
let listenersAttached = false;

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & { webkitAudioContext?: typeof AudioContext };
  return window.AudioContext || win.webkitAudioContext || null;
}

function getOrCreateAudioContext(): AudioContext | null {
  const Ctor = getAudioContextConstructor();
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function withAudioContext(fn: (ctx: AudioContext) => void, force = false): void {
  if (!force && isNotificationSoundMuted()) return;
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().then(() => fn(ctx)).catch(() => {});
  } else {
    fn(ctx);
  }
}

export function initNotificationAudioUnlock(): void {
  if (typeof window === 'undefined' || listenersAttached) return;
  listenersAttached = true;

  const unlock = () => {
    const ctx = getOrCreateAudioContext();
    if (ctx && ctx.state === 'running') {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    }
  };

  window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
  window.addEventListener('keydown', unlock, { capture: true, passive: true });
}

export function isNotificationSoundMuted(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(MUTED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setNotificationSoundMuted(muted: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MUTED_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}

function playMarimbaNote(
  ctx: AudioContext,
  start: number,
  freq: number,
  dur: number,
  peak: number,
  filterFreq = 2600,
): void {
  const osc = ctx.createOscillator();
  const overtone = ctx.createOscillator();
  const sub = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  const overtoneGain = ctx.createGain();
  const subGain = ctx.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, start);

  overtone.type = 'triangle';
  overtone.frequency.setValueAtTime(freq * 2, start);
  overtoneGain.gain.setValueAtTime(0.22, start);

  sub.type = 'sine';
  sub.frequency.setValueAtTime(freq * 0.5, start);
  subGain.gain.setValueAtTime(0.14, start);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(filterFreq, start);
  filter.frequency.exponentialRampToValueAtTime(Math.max(500, freq * 1.4), start + dur);

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(peak, start + 0.008);
  gain.gain.exponentialRampToValueAtTime(peak * 0.45, start + Math.min(0.09, dur * 0.45));
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

  osc.connect(filter);
  overtone.connect(overtoneGain);
  overtoneGain.connect(filter);
  sub.connect(subGain);
  subGain.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  osc.start(start);
  overtone.start(start);
  sub.start(start);
  osc.stop(start + dur + 0.03);
  overtone.stop(start + dur + 0.03);
  sub.stop(start + dur + 0.03);
}

/**
 * Professional Facebook Messenger-style rich acoustic notification chord.
 */
export function playFacebookNotificationSound(force = false): void {
  withAudioContext((ctx) => {
    const now = ctx.currentTime + 0.005;
    playMarimbaNote(ctx, now, 783.99, 0.14, 0.12, 2800);
    playMarimbaNote(ctx, now + 0.055, 1046.50, 0.18, 0.16, 3600);
    playMarimbaNote(ctx, now + 0.12, 1318.51, 0.32, 0.20, 4800);
  }, force);
}

/**
 * Plays a Messenger-authentic warm bouncy electric-marimba incoming call ringtone cycle.
 */
export function playMessengerRingtoneCycle(force = false): void {
  withAudioContext((ctx) => {
    const base = ctx.currentTime + 0.01;
    // Signature Messenger-inspired warm rising/bouncing marimba cadence
    const notes = [
      { offset: 0.0, freq: 698.46, dur: 0.16, peak: 0.15 }, // F5
      { offset: 0.15, freq: 880.0, dur: 0.16, peak: 0.16 }, // A5
      { offset: 0.3, freq: 1046.5, dur: 0.2, peak: 0.18 }, // C6
      { offset: 0.52, freq: 880.0, dur: 0.15, peak: 0.14 }, // A5
      { offset: 0.68, freq: 1174.66, dur: 0.28, peak: 0.19 }, // D6
      { offset: 0.98, freq: 1046.5, dur: 0.42, peak: 0.17 }, // C6 sustain
    ];

    for (const note of notes) {
      playMarimbaNote(ctx, base + note.offset, note.freq, note.dur, note.peak, 2900);
    }
  }, force);
}

/**
 * Soft, dreamy Messenger-style outgoing ringback ("doo-doo...") while waiting for answer.
 */
export function playMessengerDialToneCycle(force = false): void {
  withAudioContext((ctx) => {
    const base = ctx.currentTime + 0.01;
    // Smooth warm dual-pulse ringback cadence inspired by Messenger outgoing ring
    const pulses = [
      { offset: 0.0, freq: 587.33, dur: 0.24, peak: 0.085 }, // D5
      { offset: 0.26, freq: 698.46, dur: 0.32, peak: 0.095 }, // F5
    ];
    for (const p of pulses) {
      playMarimbaNote(ctx, base + p.offset, p.freq, p.dur, p.peak, 1800);
    }
  }, force);
}

/**
 * Crisp ascending Messenger chime played when a call connects.
 */
export function playMessengerCallConnectedSound(force = false): void {
  withAudioContext((ctx) => {
    const base = ctx.currentTime + 0.01;
    playMarimbaNote(ctx, base, 698.46, 0.13, 0.12, 2600); // F5
    playMarimbaNote(ctx, base + 0.09, 1046.5, 0.28, 0.15, 3200); // C6
  }, force);
}

/**
 * Signature descending Messenger hang-up cadence played when a call ends or is declined.
 */
export function playMessengerCallEndedSound(force = false): void {
  withAudioContext((ctx) => {
    const base = ctx.currentTime + 0.01;
    playMarimbaNote(ctx, base, 783.99, 0.12, 0.12, 2100); // G5
    playMarimbaNote(ctx, base + 0.1, 587.33, 0.14, 0.11, 1700); // D5
    playMarimbaNote(ctx, base + 0.21, 440.0, 0.24, 0.1, 1400); // A4
  }, force);
}

/**
 * Subtle Messenger pop sound for in-call messages and live reactions.
 */
export function playMessengerPopSound(force = false): void {
  withAudioContext((ctx) => {
    const now = ctx.currentTime + 0.005;
    playMarimbaNote(ctx, now, 987.77, 0.12, 0.09, 2500);
  }, force);
}
