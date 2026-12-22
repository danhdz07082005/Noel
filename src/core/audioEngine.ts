// Pentatonic C major scale frequencies — harmonious at every rotation angle.
const PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private noteIndex = 0;
  private revealTimer: number | null = null;
  private lastVelocitySoundMs = 0;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.stopRevealLoop();
  }

  async unlock(): Promise<void> {
    if (!this.ctx) {
      const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      this.ctx = new AudioCtor();
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume().catch(() => undefined);
    }
  }

  private playTone(freq: number, duration: number, volume: number, type: OscillatorType = 'sine'): void {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.05);
  }

  playSnapChime(): void {
    const base = PENTATONIC[this.noteIndex % 5];
    this.noteIndex++;
    this.playTone(base, 1.3, 0.08, 'sine');
    window.setTimeout(() => this.playTone(base * 1.5, 1.6, 0.045, 'triangle'), 70);
  }

  playSparkle(): void {
    const freq = PENTATONIC[Math.floor(Math.random() * PENTATONIC.length)];
    this.playTone(freq, 0.7, 0.035, 'sine');
  }

  /** Velocity-reactive crystalline chime when sweeping hand through stardust. */
  playVelocityShimmer(speed: number, nowMs: number): void {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    if (speed < 0.045 || nowMs - this.lastVelocitySoundMs < 190) return;
    this.lastVelocitySoundMs = nowMs;

    const norm = Math.min(1, (speed - 0.045) / 0.18);
    const idx = Math.min(PENTATONIC.length - 1, Math.floor(norm * (PENTATONIC.length - 1)));
    this.playTone(PENTATONIC[idx], 0.55 + norm * 0.45, 0.018 + norm * 0.038, 'sine');
  }

  playPageFlip(): void {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * 0.24);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.sin((i / len) * Math.PI);
      ch[i] = (Math.random() * 2 - 1) * env * 0.6;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(620, now + 0.22);
    filter.Q.value = 0.9;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
    this.playSnapChime();
  }

  playExplodeBurst(): void {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    // Soft filtered air swell
    const bufferSize = this.ctx.sampleRate * 0.6;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) channel[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + 0.55);
    filter.Q.value = 1.4;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.07, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    noise.start(now);

    // Shimmer chord
    this.playTone(PENTATONIC[0], 1.8, 0.05, 'sine');
    this.playTone(PENTATONIC[2], 1.9, 0.04, 'sine');
    this.playTone(PENTATONIC[3], 2.1, 0.035, 'triangle');
  }

  startRevealLoop(): void {
    if (!this.enabled || this.revealTimer !== null) return;
    const pattern = [0, 2, 3, 5, 4, 2, 1, 3];
    let step = 0;
    this.revealTimer = window.setInterval(() => {
      if (!this.enabled) return;
      const freq = PENTATONIC[pattern[step % pattern.length]];
      this.playTone(freq, 1.4, 0.045, 'sine');
      step++;
    }, 520);
  }

  stopRevealLoop(): void {
    if (this.revealTimer !== null) {
      window.clearInterval(this.revealTimer);
      this.revealTimer = null;
    }
  }
}
