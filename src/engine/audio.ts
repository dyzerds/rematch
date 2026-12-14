/**
 * Web Audio output: one context, a master bus and an SFX bus, and a tiny
 * synthesizer so every sound is generated in code (no audio files).
 *
 * Browsers start audio suspended until a user gesture; unlock() is called by
 * the app on the first key, click or pad press.
 */

export interface Tone {
  wave: OscillatorType | 'noise';
  /** Start and end frequency in Hz (ignored for noise). */
  freq: number;
  freqEnd?: number;
  /** Seconds. */
  attack?: number;
  duration: number;
  /** Peak gain, 0..1. */
  gain?: number;
  /** Seconds after now. */
  delay?: number;
}

export class Audio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private volumes = { master: 0.8, sfx: 0.8 };

  unlock(): void {
    if (typeof AudioContext === 'undefined') return;
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.connect(this.master);
      this.master.connect(this.ctx.destination);
      this.applyVolumes();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setVolumes(v: { master: number; sfx: number }): void {
    this.volumes = { master: v.master, sfx: v.sfx };
    this.applyVolumes();
  }

  /** Plays one or more layered tones. Silently does nothing before unlock(). */
  play(...tones: Tone[]): void {
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus || ctx.state !== 'running') return;
    for (const t of tones) {
      const start = ctx.currentTime + (t.delay ?? 0);
      const attack = t.attack ?? 0.005;
      const end = start + t.duration;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0, start);
      env.gain.linearRampToValueAtTime(t.gain ?? 0.3, start + attack);
      env.gain.exponentialRampToValueAtTime(0.0001, end);
      env.connect(bus);
      let src: AudioScheduledSourceNode;
      if (t.wave === 'noise') {
        const n = ctx.createBufferSource();
        n.buffer = this.noiseBuffer(ctx);
        src = n;
      } else {
        const o = ctx.createOscillator();
        o.type = t.wave;
        o.frequency.setValueAtTime(t.freq, start);
        if (t.freqEnd !== undefined) o.frequency.exponentialRampToValueAtTime(Math.max(1, t.freqEnd), end);
        src = o;
      }
      src.connect(env);
      src.start(start);
      src.stop(end + 0.02);
      src.onended = () => env.disconnect();
    }
  }

  private applyVolumes(): void {
    if (this.master) this.master.gain.value = this.volumes.master;
    if (this.sfxBus) this.sfxBus.gain.value = this.volumes.sfx;
  }

  private noiseBuffer(ctx: AudioContext): AudioBuffer {
    if (!this.noise) {
      const len = ctx.sampleRate;
      this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      // Audio is presentation only, never simulation state, so Math.random is fine here.
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    return this.noise;
  }
}
