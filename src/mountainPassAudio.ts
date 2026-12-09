function makeSaturationCurve(drive = 2.2): Float32Array {
  const n = 256;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = Math.tanh(x * drive) / Math.tanh(drive);
  }
  return curve;
}

export class MountainPassAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private intakeGain: GainNode | null = null;
  private oscMain: OscillatorNode | null = null;
  private oscDetune: OscillatorNode | null = null;
  private oscSub: OscillatorNode | null = null;
  private lfoChug: OscillatorNode | null = null;
  private lfoDepth: GainNode | null = null;

  private roadNoiseGain: GainNode | null = null;
  private windNoiseGain: GainNode | null = null;
  private skidNoiseGain: GainNode | null = null;
  private nitroGain: GainNode | null = null;

  private pinkBuffer: AudioBuffer | null = null;
  private brownBuffer: AudioBuffer | null = null;

  private started = false;
  private muted = false;
  private lastScrapeAt = 0;
  private lastCrashAt = 0;
  private lastBumpAt = 0;

  public init(): void {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }

      // Master bus with soft compressor so engine + heavy impacts never distort
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.16;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.48;
      this.masterGain.connect(compressor);
      compressor.connect(this.ctx.destination);

      // Generate organic Pink & Brown noise buffers (2.5s seamless-feel noise)
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * 2.5);
      const pinkBuf = this.ctx.createBuffer(1, len, sr);
      const brownBuf = this.ctx.createBuffer(1, len, sr);
      const pData = pinkBuf.getChannelData(0);
      const bData = brownBuf.getChannelData(0);

      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      let brown = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.96900 * b2 + w * 0.1538520;
        b3 = 0.86650 * b3 + w * 0.3104856;
        b4 = 0.55000 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.0168980;
        pData[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
        b6 = w * 0.115926;

        brown = (brown + 0.032 * w) / 1.032;
        bData[i] = Math.max(-1, Math.min(1, brown * 3.4));
      }
      this.pinkBuffer = pinkBuf;
      this.brownBuffer = brownBuf;

      // 1. Warm Multi-Cylinder Diesel / V8 Engine Synth
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;

      const driveShaper = this.ctx.createWaveShaper();
      driveShaper.curve = makeSaturationCurve(2.4) as Float32Array<ArrayBuffer>;
      driveShaper.oversample = '2x';

      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 210;
      this.engineFilter.Q.value = 1.4;

      this.oscMain = this.ctx.createOscillator();
      this.oscMain.type = 'sawtooth';
      this.oscMain.frequency.value = 34;

      this.oscDetune = this.ctx.createOscillator();
      this.oscDetune.type = 'sawtooth';
      this.oscDetune.frequency.value = 34.4;

      this.oscSub = this.ctx.createOscillator();
      this.oscSub.type = 'triangle';
      this.oscSub.frequency.value = 17;

      const mainMix = this.ctx.createGain();
      mainMix.gain.value = 0.38;
      const subMix = this.ctx.createGain();
      subMix.gain.value = 0.65;

      this.oscMain.connect(mainMix);
      this.oscDetune.connect(mainMix);
      this.oscSub.connect(subMix);
      mainMix.connect(driveShaper);
      subMix.connect(driveShaper);
      driveShaper.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);

      // Cylinder combustion chug LFO (organic engine throb)
      this.lfoChug = this.ctx.createOscillator();
      this.lfoChug.type = 'sine';
      this.lfoChug.frequency.value = 11;
      this.lfoDepth = this.ctx.createGain();
      this.lfoDepth.gain.value = 0.025;
      this.lfoChug.connect(this.lfoDepth);
      this.lfoDepth.connect(this.engineGain.gain);

      this.oscMain.start();
      this.oscDetune.start();
      this.oscSub.start();
      this.lfoChug.start();

      // Engine air-intake & exhaust growl (brown noise under throttle)
      const intakeSrc = this.ctx.createBufferSource();
      intakeSrc.buffer = this.brownBuffer;
      intakeSrc.loop = true;
      const intakeFilter = this.ctx.createBiquadFilter();
      intakeFilter.type = 'bandpass';
      intakeFilter.frequency.value = 240;
      intakeFilter.Q.value = 0.85;
      this.intakeGain = this.ctx.createGain();
      this.intakeGain.gain.value = 0;
      intakeSrc.connect(intakeFilter);
      intakeFilter.connect(this.intakeGain);
      this.intakeGain.connect(this.masterGain);
      intakeSrc.start();

      // 2. Tire Asphalt/Gravel Roll Loop (warm low-mid pink noise)
      const roadSrc = this.ctx.createBufferSource();
      roadSrc.buffer = this.pinkBuffer;
      roadSrc.loop = true;
      const roadFilter = this.ctx.createBiquadFilter();
      roadFilter.type = 'bandpass';
      roadFilter.frequency.value = 240;
      roadFilter.Q.value = 0.65;
      this.roadNoiseGain = this.ctx.createGain();
      this.roadNoiseGain.gain.value = 0;
      roadSrc.connect(roadFilter);
      roadFilter.connect(this.roadNoiseGain);
      this.roadNoiseGain.connect(this.masterGain);
      roadSrc.start();

      // 3. Mountain Wind Rush Loop at higher speed
      const windSrc = this.ctx.createBufferSource();
      windSrc.buffer = this.pinkBuffer;
      windSrc.loop = true;
      const windFilter = this.ctx.createBiquadFilter();
      windFilter.type = 'lowpass';
      windFilter.frequency.value = 520;
      this.windNoiseGain = this.ctx.createGain();
      this.windNoiseGain.gain.value = 0;
      windSrc.connect(windFilter);
      windFilter.connect(this.windNoiseGain);
      this.windNoiseGain.connect(this.masterGain);
      windSrc.start();

      // 4. Tire Scrub / Drift Skid Loop (warm gravel/rubber scrub)
      const skidSrc = this.ctx.createBufferSource();
      skidSrc.buffer = this.pinkBuffer;
      skidSrc.loop = true;
      const skidFilter = this.ctx.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.value = 880;
      skidFilter.Q.value = 2.4;
      this.skidNoiseGain = this.ctx.createGain();
      this.skidNoiseGain.gain.value = 0;
      skidSrc.connect(skidFilter);
      skidFilter.connect(this.skidNoiseGain);
      this.skidNoiseGain.connect(this.masterGain);
      skidSrc.start();

      // 5. Turbo Nitro Boost Loop (deep whoosh)
      const nitroSrc = this.ctx.createBufferSource();
      nitroSrc.buffer = this.brownBuffer;
      nitroSrc.loop = true;
      const nitroFilter = this.ctx.createBiquadFilter();
      nitroFilter.type = 'bandpass';
      nitroFilter.frequency.value = 460;
      nitroFilter.Q.value = 1.1;
      this.nitroGain = this.ctx.createGain();
      this.nitroGain.gain.value = 0;
      nitroSrc.connect(nitroFilter);
      nitroFilter.connect(this.nitroGain);
      this.nitroGain.connect(this.masterGain);
      nitroSrc.start();

      this.started = true;
    } catch {
      // Ignore Web Audio errors on restricted devices
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.48, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public updateEngine(
    speedRatio: number,
    throttle: boolean,
    braking: boolean,
    nitro = false,
    skidAmount = 0
  ): void {
    if (!this.started || !this.ctx || !this.oscMain || !this.oscSub || !this.engineGain) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    const now = this.ctx.currentTime;
    const absSpd = Math.min(1.4, Math.abs(speedRatio));

    // Realistic 4-speed automatic gear curve (RPM climbs and shifts down each gear!)
    let rpmNorm = 0.15;
    if (absSpd < 0.25) rpmNorm = 0.18 + (absSpd / 0.25) * 0.72;
    else if (absSpd < 0.52) rpmNorm = 0.38 + ((absSpd - 0.25) / 0.27) * 0.58;
    else if (absSpd < 0.82) rpmNorm = 0.46 + ((absSpd - 0.52) / 0.3) * 0.52;
    else rpmNorm = 0.56 + Math.min(0.44, ((absSpd - 0.82) / 0.58) * 0.44);

    if (throttle) rpmNorm = Math.min(1.12, rpmNorm + 0.16);
    if (nitro) rpmNorm = Math.min(1.25, rpmNorm + 0.2);

    const baseFreq = 28 + rpmNorm * 44;
    this.oscMain.frequency.setTargetAtTime(baseFreq, now, 0.08);
    this.oscDetune?.frequency.setTargetAtTime(baseFreq * 1.008, now, 0.08);
    this.oscSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.08);
    this.lfoChug?.frequency.setTargetAtTime(9 + rpmNorm * 18, now, 0.08);

    const cutoff = 165 + rpmNorm * 340 + (throttle ? 180 : 0) + (nitro ? 240 : 0);
    this.engineFilter?.frequency.setTargetAtTime(cutoff, now, 0.08);

    const engVol = this.muted
      ? 0
      : 0.085 + rpmNorm * 0.08 + (throttle ? 0.075 : 0) + (braking ? 0.02 : 0);
    this.engineGain.gain.setTargetAtTime(engVol, now, 0.07);
    if (this.lfoDepth) {
      this.lfoDepth.gain.setTargetAtTime(this.muted ? 0 : 0.022 + (throttle ? 0.015 : 0), now, 0.07);
    }

    this.intakeGain?.gain.setTargetAtTime(
      !this.muted && throttle ? 0.1 + rpmNorm * 0.12 : 0,
      now,
      0.08
    );

    const roadVol = this.muted ? 0 : Math.min(0.16, absSpd * 0.14);
    this.roadNoiseGain?.gain.setTargetAtTime(roadVol, now, 0.09);

    const windVol = this.muted ? 0 : Math.max(0, (absSpd - 0.35) * 0.08);
    this.windNoiseGain?.gain.setTargetAtTime(windVol, now, 0.12);

    const skidVol = this.muted ? 0 : Math.min(0.14, skidAmount * 0.11);
    this.skidNoiseGain?.gain.setTargetAtTime(skidVol, now, 0.06);

    const nVol = !this.muted && nitro ? 0.18 : 0;
    this.nitroGain?.gain.setTargetAtTime(nVol, now, 0.07);
  }

  public playHorn(): void {
    this.init();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [174.61, 220.0].forEach((freq) => {
      const osc = this.ctx!.createOscillator();
      const filter = this.ctx!.createBiquadFilter();
      const gain = this.ctx!.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      filter.type = 'lowpass';
      filter.frequency.value = 780;
      filter.Q.value = 1.6;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.2, now + 0.028);
      gain.gain.setValueAtTime(0.18, now + 0.28);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now);
      osc.stop(now + 0.48);
    });
  }

  public playCrash(intensity = 1.0): void {
    this.init();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const nowMs = performance.now();
    if (nowMs - this.lastCrashAt < 240) return;
    this.lastCrashAt = nowMs;

    const now = this.ctx.currentTime;
    const s = Math.max(0.5, Math.min(1.35, intensity));

    // 1. Deep heavy rubber + rock body thump (very short transient, no laser chirp)
    const thump = this.ctx.createOscillator();
    const thumpGain = this.ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(84, now);
    thump.frequency.exponentialRampToValueAtTime(28, now + 0.14);
    thumpGain.gain.setValueAtTime(0.45 * s, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    thump.connect(thumpGain);
    thumpGain.connect(this.masterGain);
    thump.start(now);
    thump.stop(now + 0.2);

    // 2. Heavy rock impact crunch (lowpassed brown noise)
    if (this.brownBuffer) {
      const rockSrc = this.ctx.createBufferSource();
      rockSrc.buffer = this.brownBuffer;
      const rockFilter = this.ctx.createBiquadFilter();
      rockFilter.type = 'lowpass';
      rockFilter.frequency.setValueAtTime(340, now);
      rockFilter.frequency.exponentialRampToValueAtTime(110, now + 0.28);
      const rockGain = this.ctx.createGain();
      rockGain.gain.setValueAtTime(0.58 * s, now);
      rockGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      rockSrc.connect(rockFilter);
      rockFilter.connect(rockGain);
      rockGain.connect(this.masterGain);
      rockSrc.start(now);
      rockSrc.stop(now + 0.34);
    }

    // 3. Secondary tumbling stones & gravel scatter (staggered micro-impacts!)
    if (this.pinkBuffer) {
      [0.04, 0.11, 0.19, 0.28].forEach((delay, idx) => {
        const gSrc = this.ctx!.createBufferSource();
        gSrc.buffer = this.pinkBuffer!;
        const gFilter = this.ctx!.createBiquadFilter();
        gFilter.type = 'bandpass';
        gFilter.frequency.value = 520 - idx * 80;
        gFilter.Q.value = 1.8;
        const gGain = this.ctx!.createGain();
        const vol = (0.24 - idx * 0.045) * s;
        gGain.gain.setValueAtTime(Math.max(0.03, vol), now + delay);
        gGain.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.08);
        gSrc.connect(gFilter);
        gFilter.connect(gGain);
        gGain.connect(this.masterGain!);
        gSrc.start(now + delay, Math.random() * 1.2);
        gSrc.stop(now + delay + 0.09);
      });
    }
  }

  public playBump(intensity = 0.7): void {
    this.init();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const nowMs = performance.now();
    if (nowMs - this.lastBumpAt < 220) return;
    this.lastBumpAt = nowMs;

    const now = this.ctx.currentTime;
    const s = Math.max(0.4, Math.min(1.2, intensity));

    // Real double-axle suspension "ba-dump!" (front wheels + rear wheels 95ms later)
    [0, 0.095].forEach((offset, idx) => {
      const t = now + offset;
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(idx === 0 ? 78 : 66, t);
      osc.frequency.exponentialRampToValueAtTime(32, t + 0.09);
      gain.gain.setValueAtTime((idx === 0 ? 0.34 : 0.28) * s, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.12);

      if (this.brownBuffer) {
        const bSrc = this.ctx!.createBufferSource();
        bSrc.buffer = this.brownBuffer!;
        const bFlt = this.ctx!.createBiquadFilter();
        bFlt.type = 'lowpass';
        bFlt.frequency.value = 180;
        const bGain = this.ctx!.createGain();
        bGain.gain.setValueAtTime(0.24 * s, t);
        bGain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
        bSrc.connect(bFlt);
        bFlt.connect(bGain);
        bGain.connect(this.masterGain!);
        bSrc.start(t, idx * 0.4);
        bSrc.stop(t + 0.1);
      }
    });
  }

  public playScrape(): void {
    this.init();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const nowMs = performance.now();
    if (nowMs - this.lastScrapeAt < 280) return;
    this.lastScrapeAt = nowMs;

    const now = this.ctx.currentTime;
    if (this.pinkBuffer) {
      const nSrc = this.ctx.createBufferSource();
      nSrc.buffer = this.pinkBuffer;
      const nFilter = this.ctx.createBiquadFilter();
      nFilter.type = 'bandpass';
      nFilter.frequency.setValueAtTime(680, now);
      nFilter.frequency.exponentialRampToValueAtTime(320, now + 0.16);
      nFilter.Q.value = 1.9;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.26, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      nSrc.connect(nFilter);
      nFilter.connect(nGain);
      nGain.connect(this.masterGain);
      nSrc.start(now, Math.random() * 1.2);
      nSrc.stop(now + 0.19);
    }

    const thud = this.ctx.createOscillator();
    const thudGain = this.ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(115, now);
    thud.frequency.exponentialRampToValueAtTime(48, now + 0.11);
    thudGain.gain.setValueAtTime(0.22, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    thud.connect(thudGain);
    thudGain.connect(this.masterGain);
    thud.start(now);
    thud.stop(now + 0.13);
  }

  public playConeHit(): void {
    this.init();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(185, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.07);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playCargoDrop(): void {
    this.init();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [0, 0.11].forEach((offset, i) => {
      const t = now + offset;
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(140 - i * 35, t);
      osc.frequency.exponentialRampToValueAtTime(44, t + 0.1);
      gain.gain.setValueAtTime(0.28 - i * 0.08, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.12);
    });
  }

  public playPickup(kind: 'nitro' | 'repair'): void {
    this.init();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = kind === 'nitro' ? [523.25, 659.25, 987.77] : [440, 554.37, 659.25];
    notes.forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.055;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }

  public playCheckpoint(): void {
    this.init();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25].forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.08;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.2, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  public playSummitFanfare(): void {
    this.init();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.095;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.24, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.44);
    });
  }
}
