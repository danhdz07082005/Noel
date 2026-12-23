// Harmonious Pentatonic chime notes + Classic 2-Voice Christmas Music Box melodies (0 KB MP3!)
const PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

// Note frequency lookup (Hz) for C major / G major music box
const N: Record<string, number> = {
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.0, B5: 987.77, C6: 1046.5,
};

type MusicStep = readonly [melody: string, bass: string | null, beats: number];

// "Silent Night" — warm music box lullaby for HEART / Finale
const SILENT_NIGHT: ReadonlyArray<MusicStep> = [
  ['G4', 'C4', 1.5], ['A4', null, 0.5], ['G4', null, 1], ['E4', 'C4', 3],
  ['G4', 'C4', 1.5], ['A4', null, 0.5], ['G4', null, 1], ['E4', 'C4', 3],
  ['D5', 'G4', 2], ['D5', null, 1], ['B4', 'G4', 3],
  ['C5', 'C4', 2], ['C5', null, 1], ['G4', 'E4', 3],
  ['A4', 'F4', 2], ['A4', null, 1], ['C5', 'F4', 1.5], ['B4', null, 0.5], ['A4', null, 1],
  ['G4', 'C4', 1.5], ['A4', null, 0.5], ['G4', null, 1], ['E4', 'C4', 3],
];

// "We Wish You a Merry Christmas" — gentle music box waltz
const WE_WISH_YOU: ReadonlyArray<MusicStep> = [
  ['G4', 'C4', 1], ['C5', 'E4', 1], ['C5', null, 0.5], ['D5', null, 0.5], ['C5', null, 0.5], ['B4', null, 0.5],
  ['A4', 'F4', 1], ['A4', null, 1], ['A4', null, 1],
  ['D5', 'G4', 1], ['D5', null, 0.5], ['E5', null, 0.5], ['D5', null, 0.5], ['C5', null, 0.5],
  ['B4', 'G4', 1], ['G4', null, 1], ['G4', null, 1],
  ['E5', 'C4', 1], ['E5', null, 0.5], ['F5', null, 0.5], ['E5', null, 0.5], ['D5', null, 0.5],
  ['C5', 'F4', 1], ['A4', null, 1], ['G4', 'G4', 0.5], ['G4', null, 0.5],
  ['A4', 'F4', 1], ['D5', 'G4', 1], ['B4', null, 1], ['C5', 'C4', 2.5],
];

export type MelodyId = 'silent' | 'wish';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private delayNode: DelayNode | null = null;
  private bgm: HTMLAudioElement | null = null;
  private bgmFadeTimer: number | null = null;
  private readonly bgmTargetVol = 0.26;
  private enabled = true;
  private noteIndex = 0;
  private loopTimer: number | null = null;
  private currentMelody: MelodyId | null = null;
  private lastVelocitySoundMs = 0;

  private ensureBgm(): HTMLAudioElement {
    if (!this.bgm) {
      const base = import.meta.env.BASE_URL || './';
      const el = new Audio(`${base}music/bgm.mp3`);
      el.loop = true;
      el.preload = 'auto';
      el.volume = 0;
      this.bgm = el;
    }
    return this.bgm;
  }

  private fadeBgmTo(target: number, durationMs = 1400, pauseAtZero = false): void {
    const el = this.bgm;
    if (!el) return;
    if (this.bgmFadeTimer !== null) window.clearInterval(this.bgmFadeTimer);
    const startVol = el.volume;
    const steps = Math.max(1, Math.round(durationMs / 40));
    let step = 0;
    this.bgmFadeTimer = window.setInterval(() => {
      step++;
      const t = Math.min(1, step / steps);
      el.volume = Math.max(0, Math.min(1, startVol + (target - startVol) * t));
      if (t >= 1) {
        if (this.bgmFadeTimer !== null) {
          window.clearInterval(this.bgmFadeTimer);
          this.bgmFadeTimer = null;
        }
        if (pauseAtZero && target <= 0.001) el.pause();
      }
    }, 40);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.stopRevealLoop();
    } else if (this.bgm && this.bgm.paused && this.currentMelody !== null) {
      this.startRevealLoop(this.currentMelody);
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  async unlock(): Promise<void> {
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      this.ctx = new AudioCtor();

      // Warm wooden music-box echo bus
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.9;
      this.delayNode = this.ctx.createDelay(0.5);
      this.delayNode.delayTime.value = 0.24;
      const fb = this.ctx.createGain();
      fb.gain.value = 0.22;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2200;

      this.masterGain.connect(this.ctx.destination);
      this.masterGain.connect(this.delayNode);
      this.delayNode.connect(lp);
      lp.connect(fb);
      fb.connect(this.delayNode);
      lp.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume().catch(() => undefined);
    }
  }

  private playTone(freq: number, duration: number, volume: number, type: OscillatorType = 'sine'): void {
    if (!this.enabled || !this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.06);
  }

  /** Crystalline music-box bell note (fundamental + soft octave overtone) */
  private playBell(freq: number, duration: number, volume: number): void {
    this.playTone(freq, duration, volume, 'sine');
    this.playTone(freq * 2, duration * 0.45, volume * 0.22, 'triangle');
  }

  playSnapChime(): void {
    const base = PENTATONIC[this.noteIndex % 5];
    this.noteIndex++;
    this.playBell(base, 1.15, 0.065);
    window.setTimeout(() => this.playBell(base * 1.5, 1.35, 0.038), 65);
  }

  playSparkle(): void {
    const freq = PENTATONIC[Math.floor(Math.random() * PENTATONIC.length)];
    this.playBell(freq, 0.65, 0.032);
  }

  playVelocityShimmer(speed: number, nowMs: number): void {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    if (speed < 0.045 || nowMs - this.lastVelocitySoundMs < 200) return;
    this.lastVelocitySoundMs = nowMs;

    const norm = Math.min(1, (speed - 0.045) / 0.18);
    const idx = Math.min(PENTATONIC.length - 1, Math.floor(norm * (PENTATONIC.length - 1)));
    this.playBell(PENTATONIC[idx], 0.55 + norm * 0.4, 0.016 + norm * 0.032);
  }

  playPageFlip(): void {
    if (!this.enabled || !this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * 0.22);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI) * 0.55;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(620, now + 0.2);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    this.playSnapChime();
  }

  playExplodeBurst(): void {
    if (!this.enabled || !this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const bufferSize = this.ctx.sampleRate * 0.55;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) channel[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(920, now);
    filter.frequency.exponentialRampToValueAtTime(240, now + 0.5);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.06, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now);

    this.playBell(N.C5, 1.6, 0.045);
    this.playBell(N.E5, 1.7, 0.036);
    this.playBell(N.G5, 1.9, 0.032);
  }

  startRevealLoop(melody: MelodyId = 'silent'): void {
    if (!this.enabled) return;
    this.currentMelody = melody;

    // Play the gentle embedded Christmas MP3 (volume 0.26 with smooth 1.6s fade-in)
    const bgm = this.ensureBgm();
    if (!bgm.paused && bgm.volume > 0.01) return;
    bgm.volume = 0;
    void bgm
      .play()
      .then(() => {
        if (this.enabled) {
          this.stopSynthLoop();
          this.fadeBgmTo(this.bgmTargetVol, 1600, false);
        } else {
          bgm.pause();
        }
      })
      .catch(() => {
        // Fallback to built-in 0 KB Web Audio music box if standalone HTML cannot reach music/bgm.mp3
        this.startSynthLoop(melody);
      });
  }

  private startSynthLoop(melody: MelodyId): void {
    if (!this.enabled || this.loopTimer !== null) return;
    const seq = melody === 'silent' ? SILENT_NIGHT : WE_WISH_YOU;
    const beatMs = melody === 'silent' ? 430 : 370;
    let step = 0;

    const playNext = () => {
      if (!this.enabled || this.currentMelody !== melody) return;
      const [mNote, bNote, beats] = seq[step % seq.length];
      const durSec = (beats * beatMs) / 1000;
      const mf = N[mNote];
      if (mf) this.playBell(mf, Math.max(0.7, durSec * 1.15), 0.052);
      if (bNote && N[bNote]) this.playTone(N[bNote] * 0.5, Math.max(1.2, durSec * 1.4), 0.024, 'triangle');
      step++;
      this.loopTimer = window.setTimeout(playNext, beats * beatMs);
    };

    playNext();
  }

  private stopSynthLoop(): void {
    if (this.loopTimer !== null) {
      window.clearTimeout(this.loopTimer);
      this.loopTimer = null;
    }
  }

  stopRevealLoop(): void {
    this.stopSynthLoop();
    if (this.bgm && !this.bgm.paused) {
      this.fadeBgmTo(0, 500, true);
    }
  }
}
