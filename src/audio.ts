/**
 * Subtle, organic Web Audio synthesizer for RurNova.
 * Produces warm acoustic chimes, soft water/timber foley, and seasonal quarter chords
 * with zero external audio files and a persisted mute toggle.
 */

const MUTE_KEY = 'rurnova-muted';

let ctx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;
let muted = readMuted();
const listeners = new Set<() => void>();

function readMuted(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(next: boolean): void {
  muted = next;
  try {
    localStorage.setItem(MUTE_KEY, next ? '1' : '0');
  } catch {
    // ignore storage errors
  }
  if (masterGain && ctx) {
    const now = ctx.currentTime;
    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setTargetAtTime(next ? 0 : 0.34, now, 0.03);
  }
  listeners.forEach((fn) => fn());
}

export function toggleMuted(): boolean {
  const next = !muted;
  setMuted(next);
  if (!next) sfx.click();
  return next;
}

export function subscribeMuted(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function ensureContext(): { ac: AudioContext; out: GainNode } | null {
  if (muted || typeof window === 'undefined') return null;
  const AudioCtor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtor) return null;

  if (!ctx) {
    ctx = new AudioCtor();
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.008;
    compressor.release.value = 0.16;

    masterGain = ctx.createGain();
    masterGain.gain.value = muted ? 0 : 0.34;
    masterGain.connect(compressor);
    compressor.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  return masterGain ? { ac: ctx, out: masterGain } : null;
}

function getNoise(ac: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ac.sampleRate) return noiseBuffer;
  const length = ac.sampleRate * 2;
  const buffer = ac.createBuffer(1, length, ac.sampleRate);
  const data = buffer.getChannelData(0);
  // Warm pink-tinted noise for organic water, parchment, earth and wind textures.
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.997 * b0 + white * 0.029;
    b1 = 0.985 * b1 + white * 0.032;
    b2 = 0.95 * b2 + white * 0.048;
    data[i] = (b0 + b1 + b2 + white * 0.18) * 1.4;
  }
  noiseBuffer = buffer;
  return buffer;
}

/** Soft acoustic tone with gentle attack, optional overtone warmth, and exponential decay. */
function tone(
  ac: AudioContext,
  out: AudioNode,
  freq: number,
  start: number,
  duration: number,
  peak: number,
  type: OscillatorType = 'sine',
  detuneEnd = 0,
  attack = 0.012,
) {
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (detuneEnd !== 0) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + detuneEnd), start + duration);
  }
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(peak, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain);
  gain.connect(out);
  osc.start(start);
  osc.stop(start + duration + 0.04);
}

/** Filtered noise burst for organic foley: water droplet, wood knock, parchment sweep, distant storm. */
function noiseBurst(
  ac: AudioContext,
  out: AudioNode,
  start: number,
  duration: number,
  peak: number,
  filterType: BiquadFilterType,
  freqStart: number,
  freqEnd: number,
  q = 1.4,
  attack = 0.015,
) {
  const src = ac.createBufferSource();
  src.buffer = getNoise(ac);
  const filter = ac.createBiquadFilter();
  filter.type = filterType;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(freqStart, start);
  filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), start + duration);
  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(peak, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(out);
  src.start(start, Math.random() * 0.6);
  src.stop(start + duration + 0.05);
}

/** Warm wooden marimba-like note (fundamental + subtle harmonic). */
function marimba(ac: AudioContext, out: AudioNode, freq: number, start: number, peak = 0.2, duration = 0.42) {
  tone(ac, out, freq, start, duration, peak, 'sine', 0, 0.006);
  tone(ac, out, freq * 2.002, start, duration * 0.42, peak * 0.22, 'triangle', 0, 0.004);
}

/** Soft glassy chime note for milestones, research, and spring/winter atmosphere. */
function chime(ac: AudioContext, out: AudioNode, freq: number, start: number, peak = 0.14, duration = 0.85) {
  tone(ac, out, freq, start, duration, peak, 'sine', 0, 0.01);
  tone(ac, out, freq * 3.0, start, duration * 0.35, peak * 0.1, 'sine', 0, 0.008);
}

// Seasonal harmonic voicings (low-mid open acoustic chords in Hz):
// Frühling: luminous Gmaj9, Sommer: warm Dmaj7, Herbst: mellow Am9, Winter: crisp Cmaj9
const SEASON_CHORDS: Record<number, number[]> = {
  0: [196.0, 293.66, 369.99, 440.0],
  1: [146.83, 220.0, 277.18, 369.99],
  2: [164.81, 246.94, 293.66, 392.0],
  3: [196.0, 261.63, 329.63, 493.88],
};

export const sfx = {
  /** Delicate wooden tap for tabs, toggles, filters, and menu controls. */
  click() {
    const audio = ensureContext();
    if (!audio) return;
    const { ac, out } = audio;
    const t = ac.currentTime;
    tone(ac, out, 520, t, 0.048, 0.06, 'triangle', -180, 0.003);
    noiseBurst(ac, out, t, 0.028, 0.035, 'bandpass', 1400, 900, 2.2, 0.002);
  },

  /** Tactile construction cue tailored to water/nature vs. built infrastructure. */
  build(category?: string) {
    const audio = ensureContext();
    if (!audio) return;
    const { ac, out } = audio;
    const t = ac.currentTime;
    const watery = category === 'ecology' || category === 'water' || category === 'fauna' || category === 'flood';
    if (watery) {
      // Gentle gravel splash + rising droplet + warm marimba fifth.
      noiseBurst(ac, out, t, 0.22, 0.12, 'bandpass', 950, 420, 1.8, 0.012);
      tone(ac, out, 380, t + 0.01, 0.14, 0.09, 'sine', 290, 0.008);
      marimba(ac, out, 329.63, t + 0.045, 0.16, 0.45);
      marimba(ac, out, 493.88, t + 0.115, 0.12, 0.52);
    } else {
      // Crisp timber placement thud + warm grounded fifth.
      noiseBurst(ac, out, t, 0.12, 0.13, 'lowpass', 580, 180, 1.2, 0.006);
      tone(ac, out, 155, t, 0.14, 0.14, 'triangle', -45, 0.005);
      marimba(ac, out, 261.63, t + 0.04, 0.15, 0.38);
      marimba(ac, out, 392.0, t + 0.105, 0.13, 0.48);
    }
  },

  /** Ascending woody bell chord for upgrading an existing facility. */
  upgrade() {
    const audio = ensureContext();
    if (!audio) return;
    const { ac, out } = audio;
    const t = ac.currentTime;
    noiseBurst(ac, out, t, 0.14, 0.09, 'bandpass', 720, 1400, 1.4, 0.01);
    marimba(ac, out, 293.66, t, 0.15, 0.38);
    marimba(ac, out, 369.99, t + 0.075, 0.15, 0.42);
    chime(ac, out, 587.33, t + 0.15, 0.11, 0.72);
  },

  /** Crisp subtle wrench/settle cue for facility maintenance. */
  service() {
    const audio = ensureContext();
    if (!audio) return;
    const { ac, out } = audio;
    const t = ac.currentTime;
    noiseBurst(ac, out, t, 0.06, 0.08, 'highpass', 2200, 1500, 2.5, 0.004);
    tone(ac, out, 660, t + 0.02, 0.09, 0.06, 'triangle', -120, 0.004);
    chime(ac, out, 440, t + 0.08, 0.1, 0.48);
  },

  /** Muffled earthen thud for dismantling/removing a building. */
  remove() {
    const audio = ensureContext();
    if (!audio) return;
    const { ac, out } = audio;
    const t = ac.currentTime;
    noiseBurst(ac, out, t, 0.18, 0.12, 'lowpass', 420, 140, 1.0, 0.008);
    tone(ac, out, 165, t, 0.18, 0.11, 'sine', -60, 0.008);
  },

  /** Subtle warm chime for funding or crystalline pluck for research action cards. */
  card(type: 'FUNDING' | 'RESEARCH') {
    const audio = ensureContext();
    if (!audio) return;
    const { ac, out } = audio;
    const t = ac.currentTime;
    if (type === 'FUNDING') {
      chime(ac, out, 523.25, t, 0.11, 0.55);
      chime(ac, out, 659.25, t + 0.08, 0.1, 0.65);
    } else {
      chime(ac, out, 440.0, t, 0.09, 0.6);
      chime(ac, out, 554.37, t + 0.07, 0.09, 0.65);
      chime(ac, out, 659.25, t + 0.14, 0.08, 0.78);
    }
  },

  /** Serene rising pentatonic arpeggio when unlocking a new technology. */
  unlock() {
    const audio = ensureContext();
    if (!audio) return;
    const { ac, out } = audio;
    const t = ac.currentTime;
    const notes = [329.63, 392.0, 493.88, 659.25];
    notes.forEach((n, i) => {
      chime(ac, out, n, t + i * 0.085, 0.11, 0.95);
    });
    noiseBurst(ac, out, t, 0.35, 0.045, 'bandpass', 1200, 2600, 2.0, 0.06);
  },

  /** Atmospheric seasonal quarter transition: soft parchment sweep + open acoustic chord. */
  turn(season: number, storm = false) {
    const audio = ensureContext();
    if (!audio) return;
    const { ac, out } = audio;
    const t = ac.currentTime;
    // Soft atlas page sweep / gentle breeze transition
    noiseBurst(ac, out, t, 0.38, 0.085, 'bandpass', 620, 1450, 1.3, 0.06);
    if (storm) {
      noiseBurst(ac, out, t + 0.08, 0.75, 0.11, 'lowpass', 280, 120, 1.0, 0.14);
    }
    const chord = SEASON_CHORDS[season % 4] ?? SEASON_CHORDS[0];
    chord.forEach((freq, i) => {
      tone(ac, out, freq, t + 0.05 + i * 0.065, 1.15 - i * 0.08, i === 0 ? 0.1 : 0.075, 'sine', 0, 0.055);
    });
  },

  /** Delicate celebratory arpeggio when a stage goal is met or a species recovers. */
  milestone() {
    const audio = ensureContext();
    if (!audio) return;
    const { ac, out } = audio;
    const t = ac.currentTime;
    [392.0, 493.88, 587.33, 783.99].forEach((freq, i) => {
      chime(ac, out, freq, t + i * 0.09, 0.11, 1.05);
    });
  },

  /** Calm low wooden double-pulse for warnings, invalid actions, or climate events. */
  alert() {
    const audio = ensureContext();
    if (!audio) return;
    const { ac, out } = audio;
    const t = ac.currentTime;
    tone(ac, out, 220, t, 0.14, 0.1, 'triangle', -30, 0.006);
    tone(ac, out, 185, t + 0.13, 0.18, 0.09, 'triangle', -25, 0.006);
  },

  /** Deep calm water swell for Obermaubach dam operations. */
  dam() {
    const audio = ensureContext();
    if (!audio) return;
    const { ac, out } = audio;
    const t = ac.currentTime;
    noiseBurst(ac, out, t, 0.45, 0.12, 'lowpass', 520, 220, 1.2, 0.08);
    tone(ac, out, 130.81, t, 0.42, 0.11, 'sine', -14, 0.04);
  },

  /** Gentle descending wooden tick for undo. */
  undo() {
    const audio = ensureContext();
    if (!audio) return;
    const { ac, out } = audio;
    const t = ac.currentTime;
    marimba(ac, out, 392.0, t, 0.08, 0.16);
    marimba(ac, out, 329.63, t + 0.055, 0.075, 0.22);
  },

  /** Dignified warm chord cadence for campaign victory. */
  win() {
    const audio = ensureContext();
    if (!audio) return;
    const { ac, out } = audio;
    const t = ac.currentTime;
    [261.63, 329.63, 392.0, 493.88, 523.25, 659.25].forEach((freq, i) => {
      chime(ac, out, freq, t + i * 0.11, 0.11, 1.5);
    });
  },

  /** Gentle reflective minor cadence when the campaign ends short of its goals. */
  loss() {
    const audio = ensureContext();
    if (!audio) return;
    const { ac, out } = audio;
    const t = ac.currentTime;
    [293.66, 261.63, 220.0, 174.61].forEach((freq, i) => {
      tone(ac, out, freq, t + i * 0.16, 1.1, 0.09, 'sine', 0, 0.06);
    });
  },
};
