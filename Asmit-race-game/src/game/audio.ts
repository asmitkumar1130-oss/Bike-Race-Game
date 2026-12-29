/**
 * Zero-dependency Web Audio procedural engine synthesizer & SFX generator.
 * Safely unlocks on first user gesture and silences cleanly when paused/muted.
 */
export class DesertAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private muted = false;
  private started = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : 0.42, this.ctx.currentTime, 0.05);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public unlock(): void {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.42;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Dual-oscillator rally bike engine drone
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 340;
      engineFilter.Q.value = 3.2;

      const engineGain = ctx.createGain();
      engineGain.gain.value = 0;

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 62;

      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 124;

      osc1.connect(engineFilter);
      osc2.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);

      osc1.start();
      osc2.start();

      this.engineOsc1 = osc1;
      this.engineOsc2 = osc2;
      this.engineFilter = engineFilter;
      this.engineGain = engineGain;

      // Filtered white noise wind rush
      const bufferSize = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuf;
      noise.loop = true;

      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 500;
      windFilter.Q.value = 0.8;

      const windGain = ctx.createGain();
      windGain.gain.value = 0;

      noise.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(master);
      noise.start();

      this.windFilter = windFilter;
      this.windGain = windGain;
      this.started = true;
    } catch {
      // Ignore audio failures on restricted headless environments
    }
  }

  public updateEngine(active: boolean, rpmRatio: number, speedMps: number, boosting: boolean): void {
    if (!this.ctx || !this.engineGain || !this.engineOsc1 || !this.engineOsc2 || !this.engineFilter || !this.windGain || !this.windFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!active || this.muted) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.windGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }

    const baseFreq = 58 + rpmRatio * 140 + (boosting ? 32 : 0);
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.05);
    this.engineFilter.frequency.setTargetAtTime(280 + rpmRatio * 1300 + (boosting ? 600 : 0), now, 0.06);
    this.engineGain.gain.setTargetAtTime(0.09 + rpmRatio * 0.1 + (boosting ? 0.06 : 0), now, 0.06);

    const speedNorm = Math.min(1, Math.abs(speedMps) / 70);
    this.windFilter.frequency.setTargetAtTime(320 + speedNorm * 1400, now, 0.08);
    this.windGain.gain.setTargetAtTime(speedNorm * 0.14, now, 0.08);
  }

  public playTone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    volume = 0.25
  ): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);

    g.gain.setValueAtTime(volume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playCountdown(go: boolean): void {
    if (go) {
      this.playTone(660, 880, 0.34, 'sawtooth', 0.2);
      this.playTone(440, 660, 0.34, 'triangle', 0.16);
    } else {
      this.playTone(440, 420, 0.16, 'triangle', 0.18);
    }
  }

  public playBoost(): void {
    this.playTone(180, 620, 0.36, 'sawtooth', 0.18);
    this.playTone(90, 260, 0.32, 'triangle', 0.16);
  }

  public playPickup(): void {
    this.playTone(580, 920, 0.12, 'triangle', 0.22);
    setTimeout(() => this.playTone(880, 1320, 0.18, 'triangle', 0.18), 75);
  }

  public playImpact(intensity = 0.7): void {
    const v = 0.12 + intensity * 0.24;
    this.playTone(140, 42, 0.22, 'sawtooth', v);
  }

  public playJump(): void {
    this.playTone(220, 460, 0.2, 'sine', 0.15);
  }

  public playLand(intensity = 0.6): void {
    this.playTone(110, 46, 0.18, 'triangle', 0.16 + intensity * 0.14);
  }

  public playLap(isFinal: boolean): void {
    this.playTone(523, 523, 0.14, 'triangle', 0.2);
    setTimeout(() => this.playTone(659, 659, 0.14, 'triangle', 0.2), 110);
    if (isFinal) {
      setTimeout(() => this.playTone(784, 1046, 0.36, 'triangle', 0.22), 220);
    }
  }

  public playFinish(won: boolean): void {
    const notes = won ? [523, 659, 784, 1046] : [440, 392, 349, 294];
    notes.forEach((n, idx) => {
      setTimeout(() => this.playTone(n, n * 1.02, 0.28, 'triangle', 0.22), idx * 120);
    });
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
