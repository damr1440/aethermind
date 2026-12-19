import { ElementType } from '../engine/types';

export class SanctumAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private ambientGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private volume = 0.65;
  private muted = false;
  private initialized = false;

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : this.volume;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Generate procedural white noise buffer
      const sr = ctx.sampleRate;
      const nb = ctx.createBuffer(1, sr * 2, sr);
      const nd = nb.getChannelData(0);
      for (let i = 0; i < nd.length; i++) {
        nd[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = nb;

      // Procedural vaulted marble cathedral reverb impulse response (1.65s tail)
      const irLen = Math.floor(sr * 1.65);
      const ir = ctx.createBuffer(2, irLen, sr);
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch);
        for (let i = 0; i < irLen; i++) {
          const t = i / irLen;
          const decay = Math.pow(1 - t, 2.8);
          d[i] = (Math.random() * 2 - 1) * decay * (i < 120 ? i / 120 : 1);
        }
      }
      const convolver = ctx.createConvolver();
      convolver.buffer = ir;
      const revGain = ctx.createGain();
      revGain.gain.value = 0.28;
      convolver.connect(revGain);
      revGain.connect(master);
      this.reverbNode = convolver;

      // Subtle atmospheric wind + harmonic sanctum drone
      this.startAmbientBed();
      this.initialized = true;
    } catch {
      // Ignore if AudioContext unavailable
    }
  }

  private startAmbientBed(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const ctx = this.ctx;

    const ambGain = ctx.createGain();
    ambGain.gain.value = 0.045;
    ambGain.connect(this.masterGain);
    this.ambientGain = ambGain;

    // Gentle filtered cathedral breeze
    const wind = ctx.createBufferSource();
    wind.buffer = this.noiseBuffer;
    wind.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 280;
    filter.Q.value = 2.2;
    wind.connect(filter);
    filter.connect(ambGain);
    wind.start();

    // Very soft deep harmonic fifth drone (D2 + A2)
    for (const freq of [73.42, 110.0]) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const og = ctx.createGain();
      og.gain.value = 0.14;
      osc.connect(og);
      og.connect(ambGain);
      osc.start();
    }
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
    }
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : this.volume, this.ctx.currentTime, 0.03);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public getVolume(): number {
    return this.volume;
  }

  private route(node: AudioNode, wet = 0.25): void {
    if (!this.masterGain) return;
    node.connect(this.masterGain);
    if (this.reverbNode && wet > 0) {
      const w = this.ctx!.createGain();
      w.gain.value = wet;
      node.connect(w);
      w.connect(this.reverbNode);
    }
  }

  public playWeaponFire(weaponId: ElementType, timeDilation = 0): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const pitchScale = 1 - timeDilation * 0.28;

    if (weaponId === 0) {
      // Helios Lance: high-energy golden solar rail crack + harmonic ping
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(920 * pitchScale, now);
      osc.frequency.exponentialRampToValueAtTime(145 * pitchScale, now + 0.16);
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(3600, now);
      filt.frequency.exponentialRampToValueAtTime(420, now + 0.16);
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(filt);
      filt.connect(gain);
      this.route(gain, 0.35);
      osc.start(now);
      osc.stop(now + 0.19);

      // Sub punch
      const sub = ctx.createOscillator();
      const sg = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(160 * pitchScale, now);
      sub.frequency.exponentialRampToValueAtTime(42, now + 0.12);
      sg.gain.setValueAtTime(0.32, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      sub.connect(sg);
      this.route(sg, 0.15);
      sub.start(now);
      sub.stop(now + 0.15);
    } else if (weaponId === 1) {
      // Borealis Shardcaster: crisp icy crystal burst + shotgun thump
      this.playNoiseBurst(0.18, 2200 * pitchScale, 'bandpass', 0.30, 0.35);
      for (let i = 0; i < 3; i++) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime((1600 + i * 520) * pitchScale, now + i * 0.012);
        osc.frequency.exponentialRampToValueAtTime(640 * pitchScale, now + 0.15);
        g.gain.setValueAtTime(0.10, now + i * 0.012);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.connect(g);
        this.route(g, 0.45);
        osc.start(now + i * 0.012);
        osc.stop(now + 0.17);
      }
      const boom = ctx.createOscillator();
      const bg = ctx.createGain();
      boom.type = 'sine';
      boom.frequency.setValueAtTime(125, now);
      boom.frequency.exponentialRampToValueAtTime(34, now + 0.22);
      bg.gain.setValueAtTime(0.38, now);
      bg.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      boom.connect(bg);
      this.route(bg, 0.2);
      boom.start(now);
      boom.stop(now + 0.25);
    } else if (weaponId === 2) {
      // Aeon-VI Chrono Revolver: thunderous hand-cannon + metallic cylinder click
      this.playNoiseBurst(0.14, 950 * pitchScale, 'lowpass', 0.34, 0.4);
      const body = ctx.createOscillator();
      const g = ctx.createGain();
      body.type = 'triangle';
      body.frequency.setValueAtTime(240 * pitchScale, now);
      body.frequency.exponentialRampToValueAtTime(48, now + 0.24);
      g.gain.setValueAtTime(0.42, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      body.connect(g);
      this.route(g, 0.45);
      body.start(now);
      body.stop(now + 0.27);

      // Metallic chamber ratchet click
      const click = ctx.createOscillator();
      const cg = ctx.createGain();
      click.type = 'sine';
      click.frequency.setValueAtTime(2400, now + 0.11);
      click.frequency.exponentialRampToValueAtTime(1100, now + 0.15);
      cg.gain.setValueAtTime(0.09, now + 0.11);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      click.connect(cg);
      this.route(cg, 0.1);
      click.start(now + 0.11);
      click.stop(now + 0.17);
    } else {
      // Aether Vortex: deep resonant gravity-well launch
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(210 * pitchScale, now);
      osc.frequency.exponentialRampToValueAtTime(55 * pitchScale, now + 0.32);
      g.gain.setValueAtTime(0.36, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc.connect(g);
      this.route(g, 0.4);
      osc.start(now);
      osc.stop(now + 0.35);
      this.playNoiseBurst(0.24, 520, 'bandpass', 0.20, 0.35);
    }
  }

  public playSpecialAbility(weaponId: ElementType): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    if (weaponId === 0) {
      // Solar Prism Overdrive: blazing harmonic triad blast
      [440, 659.25, 880, 1318.5].forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = idx % 2 === 0 ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(f * 0.75, now);
        osc.frequency.exponentialRampToValueAtTime(f * 1.15, now + 0.38);
        const filt = ctx.createBiquadFilter();
        filt.type = 'lowpass';
        filt.frequency.value = 2600;
        g.gain.setValueAtTime(0.11, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
        osc.connect(filt);
        filt.connect(g);
        this.route(g, 0.6);
        osc.start(now);
        osc.stop(now + 0.56);
      });
    } else if (weaponId === 1) {
      // Mirror Aegis Wall: crystalline materialize chime
      [1046.5, 1318.5, 1567.98, 2093.0].forEach((f, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now + i * 0.04);
        g.gain.setValueAtTime(0.12, now + i * 0.04);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.5 + i * 0.04);
        osc.connect(g);
        this.route(g, 0.65);
        osc.start(now + i * 0.04);
        osc.stop(now + 0.55 + i * 0.04);
      });
    } else if (weaponId === 2) {
      // Chrono Stasis: deep bass time-warp pitch drop + crystalline freeze
      const sub = ctx.createOscillator();
      const g = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(190, now);
      sub.frequency.exponentialRampToValueAtTime(34, now + 0.65);
      g.gain.setValueAtTime(0.45, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
      sub.connect(g);
      this.route(g, 0.6);
      sub.start(now);
      sub.stop(now + 0.74);

      const chime = ctx.createOscillator();
      const cg = ctx.createGain();
      chime.type = 'triangle';
      chime.frequency.setValueAtTime(1174.66, now);
      chime.frequency.exponentialRampToValueAtTime(587.33, now + 0.7);
      cg.gain.setValueAtTime(0.14, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.75);
      chime.connect(cg);
      this.route(cg, 0.7);
      chime.start(now);
      chime.stop(now + 0.76);
    } else {
      // Singularity Collapse: upward vacuum tension -> sub-bass boom
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(65, now);
      osc.frequency.exponentialRampToValueAtTime(320, now + 0.35);
      osc.frequency.exponentialRampToValueAtTime(36, now + 0.68);
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 900;
      g.gain.setValueAtTime(0.24, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
      osc.connect(filt);
      filt.connect(g);
      this.route(g, 0.5);
      osc.start(now);
      osc.stop(now + 0.74);
    }
  }

  public playSynapticPulse(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    [523.25, 783.99, 1046.5].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + i * 0.045);
      g.gain.setValueAtTime(0.12, now + i * 0.045);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.75 + i * 0.045);
      osc.connect(g);
      this.route(g, 0.75);
      osc.start(now + i * 0.045);
      osc.stop(now + 0.8 + i * 0.045);
    });
  }

  public playDash(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    this.playNoiseBurst(0.16, 1400, 'bandpass', 0.24, 0.25);
  }

  public playHit(kind: 'normal' | 'crit' | 'ricochet' | 'blocked' | 'kill'): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    if (kind === 'blocked') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(195, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.11);
      g.gain.setValueAtTime(0.18, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(g);
      this.route(g, 0.2);
      osc.start(now);
      osc.stop(now + 0.13);
      return;
    }

    const freqs =
      kind === 'ricochet'
        ? [1318.5, 1975.5]
        : kind === 'kill'
        ? [587.33, 880, 1174.66]
        : kind === 'crit'
        ? [1046.5, 1567.98]
        : [720];

    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.03);
      g.gain.setValueAtTime(kind === 'normal' ? 0.11 : 0.16, now + idx * 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, now + (kind === 'kill' ? 0.36 : 0.18) + idx * 0.03);
      osc.connect(g);
      this.route(g, kind === 'normal' ? 0.15 : 0.55);
      osc.start(now + idx * 0.03);
      osc.stop(now + 0.4 + idx * 0.03);
    });
  }

  public playCipherStep(stepIndex: number, isSolved: boolean, isError = false): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    if (isError) {
      [220, 207.65].forEach((f) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, now);
        const filt = ctx.createBiquadFilter();
        filt.type = 'lowpass';
        filt.frequency.value = 600;
        g.gain.setValueAtTime(0.14, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
        osc.connect(filt);
        filt.connect(g);
        this.route(g, 0.3);
        osc.start(now);
        osc.stop(now + 0.34);
      });
      return;
    }

    if (isSolved) {
      // Majestic Sanctum major-9th harmonic resolution
      [293.66, 440.0, 587.33, 739.99, 1174.66].forEach((f, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now + i * 0.05);
        g.gain.setValueAtTime(0.13, now + i * 0.05);
        g.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
        osc.connect(g);
        this.route(g, 0.8);
        osc.start(now + i * 0.05);
        osc.stop(now + 1.2);
      });
      return;
    }

    // Pentatonic ascending crystalline chime per solved cipher node
    const scale = [587.33, 659.25, 783.99, 987.77, 1174.66];
    const freq = scale[stepIndex % scale.length];
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    osc.connect(g);
    this.route(g, 0.65);
    osc.start(now);
    osc.stop(now + 0.46);
  }

  public playFootstep(inWater: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    if (inWater) {
      this.playNoiseBurst(0.12, 1300, 'bandpass', 0.075, 0.35);
    } else {
      this.playNoiseBurst(0.05, 360, 'lowpass', 0.055, 0.18);
    }
  }

  public playPlayerDamage(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.22);
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 480;
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(filt);
    filt.connect(g);
    this.route(g, 0.25);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  private playNoiseBurst(
    duration: number,
    freq: number,
    filterType: BiquadFilterType,
    amp: number,
    wet: number
  ): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(amp, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);
    src.connect(filter);
    filter.connect(g);
    this.route(g, wet);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  public setChronoMuffle(dilation: number): void {
    if (!this.ambientGain || !this.ctx) return;
    this.ambientGain.gain.setTargetAtTime(0.045 + dilation * 0.035, this.ctx.currentTime, 0.1);
  }
}
