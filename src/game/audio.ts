import type { VehicleId, WeaponId } from './types.ts';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private dryGain: GainNode | null = null;
  private reverbGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  public muted = false;

  // Continuous Vehicle Engine / Rotor Synthesizer Nodes
  private vehicleLoopActive = false;
  private vehicleMasterGain: GainNode | null = null;
  private vehicleNoiseSrc: AudioBufferSourceNode | null = null;
  private vehicleNoiseFilter: BiquadFilterNode | null = null;
  private vehicleNoiseGain: GainNode | null = null;
  private vehicleOsc1: OscillatorNode | null = null;
  private vehicleOsc1Gain: GainNode | null = null;
  private vehicleOsc2: OscillatorNode | null = null;
  private vehicleOsc2Gain: GainNode | null = null;
  private vehicleLfo: OscillatorNode | null = null;
  private vehicleLfoGain: GainNode | null = null;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      // Master compressor prevents clipping while maximizing ballistic punch
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 10;
      comp.ratio.value = 8;
      comp.attack.value = 0.002;
      comp.release.value = 0.14;
      comp.connect(ctx.destination);

      const dry = ctx.createGain();
      dry.gain.value = 0.92;
      dry.connect(comp);
      this.dryGain = dry;

      // Procedural forest canyon impulse response
      const irLen = Math.floor(ctx.sampleRate * 1.35);
      const irBuf = ctx.createBuffer(2, irLen, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const data = irBuf.getChannelData(ch);
        let lp = 0;
        for (let i = 0; i < irLen; i++) {
          const t = i / ctx.sampleRate;
          const env = Math.exp(-t * 3.8);
          const raw = (Math.random() * 2 - 1) * env;
          lp = lp * 0.72 + raw * 0.28;
          data[i] = lp * 0.45;
        }
        for (const tapSec of [0.045, 0.092, 0.155, 0.23]) {
          const idx = Math.floor((tapSec + ch * 0.012) * ctx.sampleRate);
          if (idx < irLen) data[idx] += 0.35 * (1 - tapSec * 2.5);
        }
      }

      const convolver = ctx.createConvolver();
      convolver.buffer = irBuf;
      const wet = ctx.createGain();
      wet.gain.value = 0.38;
      convolver.connect(wet);
      wet.connect(comp);
      this.reverbGain = convolver as unknown as GainNode;

      // Shared 2-second looping white noise buffer
      const nLen = Math.floor(ctx.sampleRate * 2.0);
      const nBuf = ctx.createBuffer(1, nLen, ctx.sampleRate);
      const nData = nBuf.getChannelData(0);
      for (let i = 0; i < nLen; i++) {
        nData[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = nBuf;
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (muted) {
      this.stopVehicleAudio();
    }
  }

  private ensureVehicleLoop(): boolean {
    const ctx = this.ensureContext();
    if (!ctx || !this.dryGain || !this.noiseBuffer) return false;
    if (this.vehicleLoopActive && this.vehicleMasterGain) return true;

    const master = ctx.createGain();
    master.gain.value = 0.0001;
    master.connect(this.dryGain);

    // Filtered continuous jet / rotor noise stream
    const nSrc = ctx.createBufferSource();
    nSrc.buffer = this.noiseBuffer;
    nSrc.loop = true;
    const nFilter = ctx.createBiquadFilter();
    nFilter.type = 'lowpass';
    nFilter.frequency.value = 320;
    nFilter.Q.value = 1.1;
    const nGain = ctx.createGain();
    nGain.gain.value = 0.0001;
    nSrc.connect(nFilter);
    nFilter.connect(nGain);
    nGain.connect(master);

    // Turbine / Prop / Electric Drive Oscillators
    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 120;
    const osc1Gain = ctx.createGain();
    osc1Gain.gain.value = 0.0001;
    osc1.connect(osc1Gain);
    osc1Gain.connect(master);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 240;
    const osc2Gain = ctx.createGain();
    osc2Gain.gain.value = 0.0001;
    osc2.connect(osc2Gain);
    osc2Gain.connect(master);

    // Helicopter Blade-Slap LFO modulating rotor noise gain
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 13;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0;
    lfo.connect(lfoGain);
    lfoGain.connect(nGain.gain);

    nSrc.start();
    osc1.start();
    osc2.start();
    lfo.start();

    this.vehicleMasterGain = master;
    this.vehicleNoiseSrc = nSrc;
    this.vehicleNoiseFilter = nFilter;
    this.vehicleNoiseGain = nGain;
    this.vehicleOsc1 = osc1;
    this.vehicleOsc1Gain = osc1Gain;
    this.vehicleOsc2 = osc2;
    this.vehicleOsc2Gain = osc2Gain;
    this.vehicleLfo = lfo;
    this.vehicleLfoGain = lfoGain;
    this.vehicleLoopActive = true;
    return true;
  }

  public updateVehicleAudio(
    vehicleId: VehicleId,
    speedRatio: number,
    afterburner: boolean,
    active: boolean
  ) {
    if (this.muted || !active || vehicleId === 'none') {
      this.stopVehicleAudio();
      return;
    }
    // Avoid creating an AudioContext until user has interacted at least once, unless resuming works
    if (!this.ensureVehicleLoop() || !this.ctx || !this.vehicleMasterGain) return;

    const now = this.ctx.currentTime;
    const spd = Math.max(0, Math.min(1.2, speedRatio));
    const tau = 0.09;

    this.vehicleMasterGain.gain.setTargetAtTime(0.45, now, tau);

    if (vehicleId === 'f35' || vehicleId === 'mig29' || vehicleId === 'su30' || vehicleId === 'su57') {
      // Jet Turbine Roar + Compressor Whine + Afterburner Rumble
      this.vehicleNoiseFilter!.type = 'lowpass';
      this.vehicleNoiseFilter!.Q.setTargetAtTime(afterburner ? 1.8 : 1.0, now, tau);
      this.vehicleNoiseFilter!.frequency.setTargetAtTime(
        260 + spd * 520 + (afterburner ? 380 : 0),
        now,
        tau
      );
      this.vehicleNoiseGain!.gain.setTargetAtTime(0.18 + spd * 0.16 + (afterburner ? 0.16 : 0), now, tau);

      this.vehicleOsc1!.type = 'sawtooth';
      this.vehicleOsc1!.frequency.setTargetAtTime(88 + spd * 75 + (afterburner ? 30 : 0), now, tau);
      this.vehicleOsc1Gain!.gain.setTargetAtTime(0.032 + (afterburner ? 0.025 : 0), now, tau);

      this.vehicleOsc2!.type = 'sine';
      this.vehicleOsc2!.frequency.setTargetAtTime(380 + spd * 340, now, tau);
      this.vehicleOsc2Gain!.gain.setTargetAtTime(0.025 + spd * 0.02, now, tau);

      this.vehicleLfoGain!.gain.setTargetAtTime(0, now, tau);
    } else if (vehicleId === 'blackhawk') {
      // Helicopter Rotor Blade-Slap ("thup-thup-thup") + Turboshaft Whine
      this.vehicleNoiseFilter!.type = 'lowpass';
      this.vehicleNoiseFilter!.Q.setTargetAtTime(1.4, now, tau);
      this.vehicleNoiseFilter!.frequency.setTargetAtTime(240 + spd * 180, now, tau);
      this.vehicleNoiseGain!.gain.setTargetAtTime(0.2, now, tau);

      this.vehicleLfo!.frequency.setTargetAtTime(11.5 + spd * 5.2, now, tau);
      this.vehicleLfoGain!.gain.setTargetAtTime(0.14 + spd * 0.05, now, tau);

      this.vehicleOsc1!.type = 'triangle';
      this.vehicleOsc1!.frequency.setTargetAtTime(320 + spd * 110, now, tau);
      this.vehicleOsc1Gain!.gain.setTargetAtTime(0.03, now, tau);

      this.vehicleOsc2!.type = 'sine';
      this.vehicleOsc2!.frequency.setTargetAtTime(52 + spd * 14, now, tau);
      this.vehicleOsc2Gain!.gain.setTargetAtTime(0.055, now, tau);
    } else if (vehicleId === 'armed_drone' || vehicleId === 'kamikaze_drone') {
      // Multi-rotor / Pusher UAV Prop Buzz
      const baseHz = vehicleId === 'kamikaze_drone' ? 215 : 138;
      this.vehicleNoiseFilter!.type = 'bandpass';
      this.vehicleNoiseFilter!.Q.setTargetAtTime(1.2, now, tau);
      this.vehicleNoiseFilter!.frequency.setTargetAtTime(520 + spd * 640, now, tau);
      this.vehicleNoiseGain!.gain.setTargetAtTime(0.07 + spd * 0.06, now, tau);

      this.vehicleOsc1!.type = 'sawtooth';
      this.vehicleOsc1!.frequency.setTargetAtTime(baseHz + spd * 165, now, tau);
      this.vehicleOsc1Gain!.gain.setTargetAtTime(0.028 + spd * 0.02, now, tau);

      this.vehicleOsc2!.type = 'triangle';
      this.vehicleOsc2!.frequency.setTargetAtTime((baseHz + spd * 165) * 1.98, now, tau);
      this.vehicleOsc2Gain!.gain.setTargetAtTime(0.02 + spd * 0.015, now, tau);

      this.vehicleLfoGain!.gain.setTargetAtTime(0, now, tau);
    } else {
      // Ground UGV Electric Motor Whine
      this.vehicleNoiseFilter!.type = 'bandpass';
      this.vehicleNoiseFilter!.frequency.setTargetAtTime(280 + spd * 360, now, tau);
      this.vehicleNoiseGain!.gain.setTargetAtTime(0.02 + spd * 0.07, now, tau);

      this.vehicleOsc1!.type = 'triangle';
      this.vehicleOsc1!.frequency.setTargetAtTime(95 + spd * 240, now, tau);
      this.vehicleOsc1Gain!.gain.setTargetAtTime(0.015 + spd * 0.038, now, tau);

      this.vehicleOsc2Gain!.gain.setTargetAtTime(0.0001, now, tau);
      this.vehicleLfoGain!.gain.setTargetAtTime(0, now, tau);
    }
  }

  public stopVehicleAudio() {
    if (!this.vehicleLoopActive || !this.ctx) return;
    const now = this.ctx.currentTime;
    try {
      this.vehicleMasterGain?.gain.setTargetAtTime(0.0001, now, 0.04);
      this.vehicleNoiseGain?.gain.setTargetAtTime(0.0001, now, 0.04);
      this.vehicleOsc1Gain?.gain.setTargetAtTime(0.0001, now, 0.04);
      this.vehicleOsc2Gain?.gain.setTargetAtTime(0.0001, now, 0.04);
      this.vehicleLfoGain?.gain.setTargetAtTime(0.0001, now, 0.04);
    } catch {
      // ignore audio teardown edge cases
    }
  }

  private scheduleNoiseBurst(opts: {
    delay?: number;
    duration: number;
    gain: number;
    filterType: BiquadFilterType;
    freqStart: number;
    freqEnd?: number;
    q?: number;
    reverbSend?: number;
    playbackRate?: number;
  }) {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer || !this.dryGain) return;

    const t0 = ctx.currentTime + (opts.delay || 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.playbackRate.value = (opts.playbackRate ?? 1) * (1 + (Math.random() - 0.5) * 0.08);

    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType;
    filter.Q.value = opts.q ?? 0.8;
    filter.frequency.setValueAtTime(opts.freqStart, t0);
    if (opts.freqEnd && opts.freqEnd !== opts.freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, opts.freqEnd), t0 + opts.duration);
    }

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(opts.gain, t0 + Math.min(0.004, opts.duration * 0.15));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.dryGain);

    if (opts.reverbSend && opts.reverbSend > 0 && this.reverbGain) {
      const send = ctx.createGain();
      send.gain.value = opts.reverbSend;
      g.connect(send);
      send.connect(this.reverbGain as unknown as AudioNode);
    }

    src.start(t0, Math.random() * 0.5, opts.duration + 0.02);
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    gainVal: number,
    delay = 0
  ) {
    const ctx = this.ensureContext();
    if (!ctx || !this.dryGain) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const jitter = 1 + (Math.random() * 2 - 1) * 0.05;

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart * jitter, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd * jitter), t0 + duration);

    gain.gain.setValueAtTime(gainVal, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(gain);
    gain.connect(this.dryGain);
    osc.start(t0);
    osc.stop(t0 + duration + 0.01);
  }

  private playMechClick(delay: number, pitch = 3400, gain = 0.08) {
    this.scheduleNoiseBurst({
      delay,
      duration: 0.024,
      gain,
      filterType: 'bandpass',
      freqStart: pitch,
      freqEnd: pitch * 0.72,
      q: 3.5,
      reverbSend: 0.05,
    });
  }

  public playMissileLaunch() {
    // Crisp igniter snap + sweeping supersonic rocket motor roar
    this.playTone(170, 52, 0.14, 'triangle', 0.34);
    this.playTone(620, 1480, 0.28, 'sine', 0.09, 0.02);
    this.scheduleNoiseBurst({
      duration: 0.62,
      gain: 0.58,
      filterType: 'bandpass',
      freqStart: 2500,
      freqEnd: 310,
      q: 0.65,
      reverbSend: 0.68,
    });
    this.scheduleNoiseBurst({
      duration: 0.24,
      gain: 0.44,
      filterType: 'lowpass',
      freqStart: 1200,
      freqEnd: 160,
      reverbSend: 0.55,
    });
  }

  public playWeaponFire(weaponId: WeaponId, vehicleId: VehicleId) {
    if (vehicleId !== 'none') {
      if (vehicleId === 'kamikaze_drone' || vehicleId === 'kamikaze_car') {
        this.playExplosion();
        return;
      }
      if (vehicleId === 'blackhawk') {
        // M134 rotary minigun crisp high-RPM burst
        this.scheduleNoiseBurst({
          duration: 0.052,
          gain: 0.36,
          filterType: 'bandpass',
          freqStart: 2100,
          freqEnd: 460,
          q: 0.85,
          reverbSend: 0.38,
        });
        this.playTone(148, 62, 0.044, 'sawtooth', 0.18);
      } else if (vehicleId === 'f35') {
        // GAU-22/A 25mm high-rate stealth fighter rotary cannon
        this.scheduleNoiseBurst({
          duration: 0.022,
          gain: 0.46,
          filterType: 'highpass',
          freqStart: 1450,
          reverbSend: 0.48,
        });
        this.scheduleNoiseBurst({
          duration: 0.11,
          gain: 0.36,
          filterType: 'lowpass',
          freqStart: 2600,
          freqEnd: 210,
          reverbSend: 0.5,
        });
        this.playTone(128, 44, 0.08, 'sawtooth', 0.24);
      } else {
        // 30mm GSh-30-1 / 9A1-4071K heavy Russian autocannon
        this.scheduleNoiseBurst({ duration: 0.026, gain: 0.52, filterType: 'highpass', freqStart: 1180, reverbSend: 0.52 });
        this.scheduleNoiseBurst({ duration: 0.17, gain: 0.42, filterType: 'lowpass', freqStart: 2150, freqEnd: 145, reverbSend: 0.58 });
        this.playTone(104, 30, 0.14, 'triangle', 0.3);
      }
      return;
    }

    switch (weaponId) {
      case 'ak47':
        this.scheduleNoiseBurst({ duration: 0.018, gain: 0.58, filterType: 'highpass', freqStart: 1500, reverbSend: 0.46 });
        this.scheduleNoiseBurst({ duration: 0.15, gain: 0.44, filterType: 'lowpass', freqStart: 3200, freqEnd: 230, reverbSend: 0.5 });
        this.playTone(165, 42, 0.09, 'triangle', 0.3);
        this.playMechClick(0.048, 3100, 0.08);
        break;

      case 'ak74m':
      case 'qbz95':
      case 'qbz191':
      case 'l85a3':
        this.scheduleNoiseBurst({ duration: 0.016, gain: 0.55, filterType: 'highpass', freqStart: 1950, reverbSend: 0.45 });
        this.scheduleNoiseBurst({ duration: 0.125, gain: 0.4, filterType: 'lowpass', freqStart: 3900, freqEnd: 290, reverbSend: 0.46 });
        this.playTone(198, 54, 0.072, 'triangle', 0.26);
        this.playMechClick(0.044, 3900, 0.072);
        break;

      case 'scar':
        this.scheduleNoiseBurst({ duration: 0.022, gain: 0.62, filterType: 'highpass', freqStart: 1350, reverbSend: 0.52 });
        this.scheduleNoiseBurst({ duration: 0.17, gain: 0.48, filterType: 'lowpass', freqStart: 2800, freqEnd: 185, reverbSend: 0.55 });
        this.playTone(145, 38, 0.1, 'triangle', 0.32);
        this.playMechClick(0.055, 2900, 0.085);
        break;

      case 'm4':
      case 'm16':
      case 'l119a2':
        this.scheduleNoiseBurst({ duration: 0.014, gain: 0.52, filterType: 'highpass', freqStart: 2100, reverbSend: 0.42 });
        this.scheduleNoiseBurst({ duration: 0.115, gain: 0.36, filterType: 'lowpass', freqStart: 4200, freqEnd: 340, reverbSend: 0.44 });
        this.playTone(215, 62, 0.068, 'triangle', 0.24);
        this.playMechClick(0.042, 4100, 0.068);
        break;

      case 'shotgun':
      case 'saiga12':
      case 'm1014':
      case 'qbs09':
      case 'l128a1':
        this.scheduleNoiseBurst({ duration: 0.032, gain: 0.68, filterType: 'highpass', freqStart: 900, reverbSend: 0.62 });
        this.scheduleNoiseBurst({ duration: 0.28, gain: 0.56, filterType: 'lowpass', freqStart: 2400, freqEnd: 120, reverbSend: 0.62 });
        this.playTone(118, 28, 0.18, 'triangle', 0.4);
        this.playMechClick(0.24, 2400, 0.11);
        this.playMechClick(0.35, 3100, 0.12);
        break;

      case 'awm':
      case 'svd':
      case 'qbu88':
        this.scheduleNoiseBurst({ duration: 0.028, gain: 0.74, filterType: 'highpass', freqStart: 1650, reverbSend: 0.78 });
        this.scheduleNoiseBurst({ duration: 0.34, gain: 0.58, filterType: 'lowpass', freqStart: 3800, freqEnd: 150, reverbSend: 0.8 });
        this.playTone(155, 26, 0.22, 'sawtooth', 0.34);
        this.playMechClick(0.48, 3600, 0.095);
        this.playMechClick(0.64, 4200, 0.1);
        break;

      case 'barrett':
        this.scheduleNoiseBurst({ duration: 0.042, gain: 0.85, filterType: 'highpass', freqStart: 1100, reverbSend: 0.92 });
        this.scheduleNoiseBurst({ duration: 0.48, gain: 0.72, filterType: 'lowpass', freqStart: 3200, freqEnd: 95, reverbSend: 0.95 });
        this.playTone(115, 22, 0.3, 'sawtooth', 0.42);
        this.playMechClick(0.38, 2500, 0.11);
        break;

      case 'rpg':
      case 'pf89':
      case 'nlaw':
      case 'aa':
      case 'igla':
      case 'qw2':
      case 'starstreak':
        this.playMissileLaunch();
        break;

      case 'mine':
        this.playMechClick(0, 2600, 0.12);
        this.playTone(580, 320, 0.07, 'sine', 0.12, 0.04);
        break;

      case 'potato':
        this.scheduleNoiseBurst({
          duration: 0.16,
          gain: 0.24,
          filterType: 'bandpass',
          freqStart: 920,
          freqEnd: 310,
          q: 0.9,
          reverbSend: 0.16,
        });
        this.playTone(340, 145, 0.11, 'sine', 0.14);
        break;
    }
  }

  public playFootstep(sprinting: boolean, crouched: boolean) {
    if (crouched) {
      this.scheduleNoiseBurst({ duration: 0.045, gain: 0.025, filterType: 'bandpass', freqStart: 750, freqEnd: 380, q: 1.2 });
      return;
    }
    this.scheduleNoiseBurst({
      duration: sprinting ? 0.065 : 0.055,
      gain: sprinting ? 0.095 : 0.055,
      filterType: 'bandpass',
      freqStart: sprinting ? 1150 : 900,
      freqEnd: 340,
      q: 1.0,
    });
  }

  public playScopeZoom(step: number) {
    const pitch = 2800 + step * 550;
    this.playMechClick(0, pitch, 0.11);
  }

  public playFlashlightClick() {
    this.playMechClick(0, 4600, 0.12);
  }

  public playReloadClick() {
    this.playMechClick(0, 2600, 0.12);
    this.playMechClick(0.35, 3400, 0.12);
  }

  public playHitmarker(isKill = false) {
    this.playTone(isKill ? 1150 : 880, isKill ? 1480 : 640, isKill ? 0.14 : 0.06, 'triangle', 0.18);
  }

  public playExplosion(scale = 1) {
    const s = Math.max(0.65, Math.min(2.8, scale));
    // Shockwave transient crack + deep sub-bass concussive thump + echoing debris tail
    this.scheduleNoiseBurst({
      duration: 0.048 * s,
      gain: Math.min(0.95, 0.72 * s),
      filterType: 'highpass',
      freqStart: 1200,
      reverbSend: 0.75,
    });
    this.scheduleNoiseBurst({
      duration: Math.min(1.85, 0.82 * s),
      gain: Math.min(0.98, 0.85 * Math.sqrt(s)),
      filterType: 'lowpass',
      freqStart: 1950,
      freqEnd: 58,
      reverbSend: 0.95,
    });
    this.playTone(108, 19, Math.min(1.0, 0.58 * s), 'sawtooth', Math.min(0.55, 0.4 * Math.sqrt(s)));
    this.playTone(54, 16, Math.min(1.2, 0.7 * s), 'sine', Math.min(0.6, 0.45 * Math.sqrt(s)));
  }

  public playPotatoImpact() {
    this.scheduleNoiseBurst({
      duration: 0.14,
      gain: 0.34,
      filterType: 'lowpass',
      freqStart: 640,
      freqEnd: 110,
      reverbSend: 0.22,
    });
    this.playTone(160, 48, 0.1, 'triangle', 0.24);
  }

  public playEvilEyesCast() {
    // Mystical resonant Algerian Evil Eye chime + sweeping cyan energy pulse
    this.playTone(220, 740, 0.45, 'sine', 0.26);
    this.playTone(660, 440, 0.52, 'triangle', 0.16, 0.05);
    this.scheduleNoiseBurst({
      duration: 0.42,
      gain: 0.28,
      filterType: 'bandpass',
      freqStart: 1800,
      freqEnd: 420,
      q: 1.6,
      reverbSend: 0.82,
    });
  }

  public playEvilEyesFreeze() {
    // Crystalline petrification shatter + deep sub-freeze lock
    this.playTone(1320, 290, 0.38, 'triangle', 0.24);
    this.playTone(110, 42, 0.55, 'sawtooth', 0.22, 0.04);
    this.scheduleNoiseBurst({
      duration: 0.35,
      gain: 0.38,
      filterType: 'highpass',
      freqStart: 2400,
      reverbSend: 0.85,
    });
  }

  public playTacTabletOpen() {
    this.playTone(780, 1180, 0.08, 'sine', 0.14);
    this.playTone(1180, 1520, 0.11, 'triangle', 0.12, 0.07);
  }

  public playJetAirstrikeFlyby() {
    this.scheduleNoiseBurst({
      duration: 1.35,
      gain: 0.72,
      filterType: 'bandpass',
      freqStart: 420,
      freqEnd: 2100,
      q: 0.85,
      reverbSend: 0.9,
    });
    this.playTone(210, 88, 0.95, 'sawtooth', 0.24, 0.05);
    // Rapid GAU-22 cannon brrrt
    for (let i = 0; i < 6; i++) {
      this.scheduleNoiseBurst({
        delay: 0.42 + i * 0.045,
        duration: 0.04,
        gain: 0.28,
        filterType: 'bandpass',
        freqStart: 1350,
        freqEnd: 460,
        q: 1.2,
      });
    }
  }

  public playCruiseMissileIncoming() {
    this.playTone(920, 290, 1.35, 'sawtooth', 0.22);
    this.scheduleNoiseBurst({
      duration: 1.35,
      gain: 0.54,
      filterType: 'lowpass',
      freqStart: 2200,
      freqEnd: 380,
      reverbSend: 0.88,
    });
  }

  public playHumanoidDeploy() {
    this.playTone(240, 480, 0.16, 'triangle', 0.18);
    this.playTone(480, 720, 0.18, 'sine', 0.16, 0.11);
    this.playMechClick(0.05, 2200, 0.12);
    this.playMechClick(0.18, 3100, 0.12);
  }

  public playFpvDroneArm() {
    this.playTone(1100, 1100, 0.06, 'square', 0.09);
    this.playTone(1380, 1380, 0.06, 'square', 0.09, 0.08);
    this.playTone(1760, 1980, 0.12, 'triangle', 0.14, 0.16);
  }

  public playPickup() {
    this.playTone(520, 840, 0.14, 'sine', 0.14);
  }

  public playHurt() {
    this.playTone(140, 62, 0.14, 'sawtooth', 0.2);
  }

  public playUnlockSuccess() {
    this.playTone(440, 660, 0.16, 'triangle', 0.16);
    this.playTone(660, 880, 0.2, 'triangle', 0.18, 0.11);
  }

  public playVictoryFanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      this.playTone(f, f * 1.01, 0.32, 'triangle', 0.2, idx * 0.14);
    });
  }
}

export const soundEngine = new SoundEngine();
