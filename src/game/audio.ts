import type { Gender, VehicleId, WeaponId } from './types.ts';

export const AWM_SAMPLE_URL = '/assets/aistudio/awm_279cf047.mp3';
export const BARRETT_SAMPLE_URL = '/assets/aistudio/barell_52eda80a.mp3';
export const EVIL_EYES_MALE_VOICE_URL = '/assets/aistudio/m_2d6b2409.wav';
export const EVIL_EYES_FEMALE_VOICE_URL = '/assets/aistudio/f_453f2c93.wav';

export function getEvilEyesVoiceSampleUrl(gender: Gender = 'male'): string {
  return gender === 'female' ? EVIL_EYES_FEMALE_VOICE_URL : EVIL_EYES_MALE_VOICE_URL;
}

export interface AudioListenerPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface RemoteVehicleSource {
  id: string;
  vehicleId: VehicleId;
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  maxSpeed?: number;
  afterburner?: boolean;
}

export interface RemoteVehicleAcousticMix {
  distance: number;
  maxRange: number;
  gain: number;
  pan: number;
  dopplerRatio: number;
  airLowpassHz: number;
  speedRatio: number;
}

export function getVehicleAudibleRange(vehicleId: VehicleId): number {
  switch (vehicleId) {
    case 'f35':
    case 'mig29':
    case 'su30':
    case 'su57':
      return 260;
    case 'blackhawk':
      return 220;
    case 't90':
    case 'nuclear_truck':
      return 165;
    case 'armed_drone':
    case 'kamikaze_drone':
      return 155;
    case 'gendarmerie_4x4':
      return 145;
    case 'kamikaze_car':
      return 120;
    default:
      return 0;
  }
}

export function computeRemoteVehicleAcousticMix(
  listener: AudioListenerPose,
  source: RemoteVehicleSource
): RemoteVehicleAcousticMix {
  const maxRange = getVehicleAudibleRange(source.vehicleId);
  const dx = source.x - listener.x;
  const dy = source.y - listener.y;
  const dz = source.z - listener.z;
  const distance = Math.hypot(dx, dy, dz);

  if (maxRange <= 0 || source.vehicleId === 'none' || distance >= maxRange) {
    return {
      distance,
      maxRange,
      gain: 0,
      pan: 0,
      dopplerRatio: 1,
      airLowpassHz: 520,
      speedRatio: 0,
    };
  }

  const vx = source.vx || 0;
  const vy = source.vy || 0;
  const vz = source.vz || 0;
  const speed = Math.hypot(vx, vy, vz);
  const defaultMax =
    source.vehicleId === 'f35' ||
    source.vehicleId === 'mig29' ||
    source.vehicleId === 'su30' ||
    source.vehicleId === 'su57'
      ? 68
      : source.vehicleId === 'blackhawk'
        ? 36
        : source.vehicleId === 'armed_drone' || source.vehicleId === 'kamikaze_drone'
          ? 28
          : source.vehicleId === 'gendarmerie_4x4'
            ? 31
            : 20;
  const speedRatio = Math.max(0, Math.min(1.2, speed / Math.max(1, source.maxSpeed || defaultMax)));

  const norm = Math.max(0, 1 - distance / maxRange);
  const closeBoost = 1 / (1 + Math.pow(distance / (maxRange * 0.22), 1.45));
  const afterburnerBoost = source.afterburner ? 1.15 : 1;
  const gain = Math.max(0, Math.min(1, norm * (0.28 + 0.72 * closeBoost) * afterburnerBoost));

  // Stereo pan relative to listener right vector: forward = (-sin yaw, -cos yaw), right = (cos yaw, -sin yaw)
  let pan = 0;
  const horizDist = Math.hypot(dx, dz);
  if (horizDist > 0.5) {
    const rightX = Math.cos(listener.yaw);
    const rightZ = -Math.sin(listener.yaw);
    const dotRight = (dx * rightX + dz * rightZ) / Math.max(1, distance);
    const horizFactor = Math.min(1, horizDist / Math.max(1, distance * 0.6));
    pan = Math.max(-0.96, Math.min(0.96, dotRight * horizFactor));
  }

  // Radial Doppler pitch shift: closing > 0 raises pitch, receding < 0 drops pitch
  let dopplerRatio = 1;
  if (distance > 0.5) {
    const ux = dx / distance;
    const uy = dy / distance;
    const uz = dz / distance;
    const closingSpeed = -(vx * ux + vy * uy + vz * uz);
    dopplerRatio = Math.max(0.84, Math.min(1.18, 1 + (closingSpeed / 340) * 1.35));
  }

  // Air absorption low-pass: bright & sharp when close, deeper distant rumble far away
  const closeness = Math.pow(norm, 1.35);
  const airLowpassHz = Math.round(520 + closeness * 11480);

  return {
    distance,
    maxRange,
    gain,
    pan,
    dopplerRatio,
    airLowpassHz,
    speedRatio,
  };
}

interface VehicleVoiceNodes {
  masterGain: GainNode;
  panner: StereoPannerNode | null;
  airFilter: BiquadFilterNode | null;
  wetSendGain: GainNode | null;
  noiseFilter: BiquadFilterNode;
  noiseGain: GainNode;
  osc1: OscillatorNode;
  osc1Gain: GainNode;
  osc2: OscillatorNode;
  osc2Gain: GainNode;
  lfo: OscillatorNode;
  lfoGain: GainNode;
  sourceId: string | null;
}

const MAX_REMOTE_VEHICLE_VOICES = 4;

export interface WeaponSampleSpec {
  url: string;
  offsetSec: number;
  durationSec: number;
  gain: number;
}

export function getWeaponAudioSampleSpec(weaponId: WeaponId): WeaponSampleSpec | null {
  if (weaponId === 'awm') {
    return {
      url: AWM_SAMPLE_URL,
      offsetSec: 0.04,
      durationSec: 1.52,
      gain: 1.05,
    };
  }
  if (weaponId === 'barrett') {
    return {
      url: BARRETT_SAMPLE_URL,
      offsetSec: 0.038,
      durationSec: 1.92,
      gain: 1.12,
    };
  }
  return null;
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private dryGain: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private saturatorCurve: Float32Array<ArrayBuffer> | null = null;
  private rawSamplePromises = new Map<string, Promise<ArrayBuffer | null>>();
  private decodedSamples = new Map<string, AudioBuffer>();
  private decodingUrls = new Set<string>();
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
  private remoteVehicleVoices: VehicleVoiceNodes[] = [];

  constructor() {
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      void this.prefetchRawSample(AWM_SAMPLE_URL);
      void this.prefetchRawSample(BARRETT_SAMPLE_URL);
      void this.prefetchRawSample(EVIL_EYES_MALE_VOICE_URL);
      void this.prefetchRawSample(EVIL_EYES_FEMALE_VOICE_URL);
    }
  }

  private prefetchRawSample(url: string): Promise<ArrayBuffer | null> {
    const existing = this.rawSamplePromises.get(url);
    if (existing) return existing;
    const p = fetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .catch(() => null);
    this.rawSamplePromises.set(url, p);
    return p;
  }

  private ensureSampleDecoded(ctx: AudioContext, url: string) {
    if (this.decodedSamples.has(url) || this.decodingUrls.has(url)) return;
    this.decodingUrls.add(url);
    void this.prefetchRawSample(url).then(async (raw) => {
      if (!raw) {
        this.decodingUrls.delete(url);
        return;
      }
      try {
        const decoded = await ctx.decodeAudioData(raw.slice(0));
        this.decodedSamples.set(url, decoded);
      } catch {
        // Fallback handles undecodable/offline environments gracefully
      } finally {
        this.decodingUrls.delete(url);
      }
    });
  }

  private buildSaturatorCurve(drive = 3.2): Float32Array<ArrayBuffer> {
    if (this.saturatorCurve) return this.saturatorCurve;
    const n = 1024;
    const curve = new Float32Array(new ArrayBuffer(n * 4));
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = Math.tanh(x * drive);
    }
    this.saturatorCurve = curve;
    return curve;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      // Master dynamics limiter prevents clipping while keeping realistic firearm punch
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -12;
      comp.knee.value = 8;
      comp.ratio.value = 10;
      comp.attack.value = 0.0015;
      comp.release.value = 0.12;
      comp.connect(ctx.destination);

      const dry = ctx.createGain();
      dry.gain.value = 0.94;
      dry.connect(comp);
      this.dryGain = dry;

      // Outdoor forest/canyon acoustic reflection impulse response
      const irLen = Math.floor(ctx.sampleRate * 1.45);
      const irBuf = ctx.createBuffer(2, irLen, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const data = irBuf.getChannelData(ch);
        let lp = 0;
        for (let i = 0; i < irLen; i++) {
          const t = i / ctx.sampleRate;
          const env = Math.exp(-t * 3.4);
          const raw = (Math.random() * 2 - 1) * env;
          lp = lp * 0.78 + raw * 0.22;
          data[i] = lp * 0.42;
        }
        for (const tapSec of [0.052, 0.11, 0.185, 0.29]) {
          const idx = Math.floor((tapSec + ch * 0.015) * ctx.sampleRate);
          if (idx < irLen) data[idx] += 0.28 * (1 - tapSec * 2.1);
        }
      }

      const convolver = ctx.createConvolver();
      convolver.buffer = irBuf;
      const wet = ctx.createGain();
      wet.gain.value = 0.34;
      convolver.connect(wet);
      wet.connect(comp);
      this.reverbNode = convolver;

      // Shared 2.5s white noise buffer
      const nLen = Math.floor(ctx.sampleRate * 2.5);
      const nBuf = ctx.createBuffer(1, nLen, ctx.sampleRate);
      const nData = nBuf.getChannelData(0);
      for (let i = 0; i < nLen; i++) {
        nData[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = nBuf;

      // Shared 2.5s warm pink/brown-weighted noise buffer for ballistic body & explosions
      const pBuf = ctx.createBuffer(1, nLen, ctx.sampleRate);
      const pData = pBuf.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < nLen; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.045;
        b1 = 0.985 * b1 + white * 0.08;
        b2 = 0.95 * b2 + white * 0.14;
        pData[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 0.55));
      }
      this.pinkNoiseBuffer = pBuf;
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.ensureSampleDecoded(this.ctx, AWM_SAMPLE_URL);
    this.ensureSampleDecoded(this.ctx, BARRETT_SAMPLE_URL);
    this.ensureSampleDecoded(this.ctx, EVIL_EYES_MALE_VOICE_URL);
    this.ensureSampleDecoded(this.ctx, EVIL_EYES_FEMALE_VOICE_URL);
    return this.ctx;
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (muted) {
      this.stopVehicleAudio();
      this.stopRemoteVehiclesAudio();
    }
  }

  private playWeaponSample(spec: WeaponSampleSpec, gainScale = 1): boolean {
    const ctx = this.ensureContext();
    if (!ctx || !this.dryGain) return false;

    const buffer = this.decodedSamples.get(spec.url);
    const totalGain = Math.max(0.02, Math.min(1.35, spec.gain * gainScale));

    if (buffer) {
      const t0 = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = 1 + (Math.random() - 0.5) * 0.035;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(totalGain, t0 + 0.003);

      src.connect(g);
      g.connect(this.dryGain);
      if (this.reverbNode && gainScale > 0.15) {
        const wetSend = ctx.createGain();
        wetSend.gain.value = 0.16 * gainScale;
        g.connect(wetSend);
        wetSend.connect(this.reverbNode);
      }

      const safeOffset = Math.min(spec.offsetSec, Math.max(0, buffer.duration - 0.1));
      const safeDur = Math.min(spec.durationSec, Math.max(0.1, buffer.duration - safeOffset));
      src.start(t0, safeOffset, safeDur);
      return true;
    }

    // Immediate HTMLAudio fallback if decoded buffer is still warming up on very first click
    try {
      const audio = new Audio(spec.url);
      audio.volume = Math.max(0.05, Math.min(1, totalGain));
      audio.currentTime = spec.offsetSec;
      void audio.play().catch(() => {});
      return true;
    } catch {
      return false;
    }
  }

  private playVoiceSample(url: string, gainScale = 1): boolean {
    const ctx = this.ensureContext();
    if (!ctx || !this.dryGain) return false;

    const buffer = this.decodedSamples.get(url);
    const totalGain = Math.max(0.04, Math.min(1.35, 1.05 * gainScale));

    if (buffer) {
      const t0 = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = 1;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(totalGain, t0 + 0.008);

      src.connect(g);
      g.connect(this.dryGain);
      if (this.reverbNode && gainScale > 0.15) {
        const wetSend = ctx.createGain();
        wetSend.gain.value = 0.18 * gainScale;
        g.connect(wetSend);
        wetSend.connect(this.reverbNode);
      }

      src.start(t0, 0, Math.max(0.05, buffer.duration));
      return true;
    }

    try {
      const audio = new Audio(url);
      audio.volume = Math.max(0.05, Math.min(1, totalGain));
      void audio.play().catch(() => {});
      return true;
    } catch {
      return false;
    }
  }

  private ensureVehicleLoop(): boolean {
    const ctx = this.ensureContext();
    if (!ctx || !this.dryGain || !this.noiseBuffer) return false;
    if (this.vehicleLoopActive && this.vehicleMasterGain) return true;

    const master = ctx.createGain();
    master.gain.value = 0.0001;
    master.connect(this.dryGain);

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
    if (!this.ensureVehicleLoop() || !this.ctx || !this.vehicleMasterGain) return;

    const now = this.ctx.currentTime;
    const spd = Math.max(0, Math.min(1.2, speedRatio));
    const tau = 0.09;

    this.vehicleMasterGain.gain.setTargetAtTime(0.45, now, tau);

    if (vehicleId === 'f35' || vehicleId === 'mig29' || vehicleId === 'su30' || vehicleId === 'su57') {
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
    } else if (vehicleId === 't90' || vehicleId === 'nuclear_truck') {
      // Heavy tracked tank V12 turbine-diesel / 8x8 TEL heavy diesel rumble
      const isTruck = vehicleId === 'nuclear_truck';
      this.vehicleNoiseFilter!.type = 'lowpass';
      this.vehicleNoiseFilter!.Q.setTargetAtTime(1.1, now, tau);
      this.vehicleNoiseFilter!.frequency.setTargetAtTime(140 + spd * 220, now, tau);
      this.vehicleNoiseGain!.gain.setTargetAtTime(0.08 + spd * 0.14, now, tau);

      this.vehicleOsc1!.type = 'sawtooth';
      this.vehicleOsc1!.frequency.setTargetAtTime((isTruck ? 42 : 54) + spd * 44, now, tau);
      this.vehicleOsc1Gain!.gain.setTargetAtTime(0.048 + spd * 0.04, now, tau);

      this.vehicleOsc2!.type = 'triangle';
      this.vehicleOsc2!.frequency.setTargetAtTime((isTruck ? 84 : 108) + spd * 68, now, tau);
      this.vehicleOsc2Gain!.gain.setTargetAtTime(0.028 + spd * 0.025, now, tau);

      this.vehicleLfo!.frequency.setTargetAtTime(6.5 + spd * 9.0, now, tau);
      this.vehicleLfoGain!.gain.setTargetAtTime(isTruck ? 0.015 : 0.03 * spd, now, tau);
    } else if (vehicleId === 'gendarmerie_4x4') {
      // Mercedes G-Class 4x4 twin-turbo V8 / diesel SUV growl + off-road tire tread hum
      this.vehicleNoiseFilter!.type = 'lowpass';
      this.vehicleNoiseFilter!.Q.setTargetAtTime(0.9, now, tau);
      this.vehicleNoiseFilter!.frequency.setTargetAtTime(190 + spd * 310, now, tau);
      this.vehicleNoiseGain!.gain.setTargetAtTime(0.04 + spd * 0.09, now, tau);

      this.vehicleOsc1!.type = 'sawtooth';
      this.vehicleOsc1!.frequency.setTargetAtTime(62 + spd * 88, now, tau);
      this.vehicleOsc1Gain!.gain.setTargetAtTime(0.038 + spd * 0.032, now, tau);

      this.vehicleOsc2!.type = 'triangle';
      this.vehicleOsc2!.frequency.setTargetAtTime(124 + spd * 145, now, tau);
      this.vehicleOsc2Gain!.gain.setTargetAtTime(0.022 + spd * 0.02, now, tau);

      this.vehicleLfo!.frequency.setTargetAtTime(9.0 + spd * 12.0, now, tau);
      this.vehicleLfoGain!.gain.setTargetAtTime(0.012 * (0.2 + spd), now, tau);
    } else {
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

  private createSpatialVehicleVoice(): VehicleVoiceNodes | null {
    const ctx = this.ensureContext();
    if (!ctx || !this.dryGain || !this.noiseBuffer) return null;

    const master = ctx.createGain();
    master.gain.value = 0.0001;

    const airFilter = ctx.createBiquadFilter();
    airFilter.type = 'lowpass';
    airFilter.frequency.value = 4800;
    airFilter.Q.value = 0.65;

    const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    if (panner) {
      master.connect(airFilter);
      airFilter.connect(panner);
      panner.connect(this.dryGain);
    } else {
      master.connect(airFilter);
      airFilter.connect(this.dryGain);
    }

    let wetSendGain: GainNode | null = null;
    if (this.reverbNode) {
      wetSendGain = ctx.createGain();
      wetSendGain.gain.value = 0.0001;
      airFilter.connect(wetSendGain);
      wetSendGain.connect(this.reverbNode);
    }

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

    return {
      masterGain: master,
      panner,
      airFilter,
      wetSendGain,
      noiseFilter: nFilter,
      noiseGain: nGain,
      osc1,
      osc1Gain,
      osc2,
      osc2Gain,
      lfo,
      lfoGain,
      sourceId: null,
    };
  }

  private applySpatialVehicleVoice(
    voice: VehicleVoiceNodes,
    vehicleId: VehicleId,
    mix: RemoteVehicleAcousticMix,
    afterburner: boolean,
    now: number
  ) {
    const spd = Math.max(0, Math.min(1.2, mix.speedRatio));
    const d = mix.dopplerRatio;
    const tau = 0.085;

    voice.masterGain.gain.setTargetAtTime(0.76 * mix.gain, now, tau);
    voice.airFilter?.frequency.setTargetAtTime(mix.airLowpassHz, now, tau);
    voice.panner?.pan.setTargetAtTime(mix.pan, now, tau);
    voice.wetSendGain?.gain.setTargetAtTime(0.28 * Math.min(1, 0.4 + mix.gain * 0.6), now, tau);

    if (vehicleId === 'f35' || vehicleId === 'mig29' || vehicleId === 'su30' || vehicleId === 'su57') {
      voice.noiseFilter.type = 'lowpass';
      voice.noiseFilter.Q.setTargetAtTime(afterburner ? 1.8 : 1.0, now, tau);
      voice.noiseFilter.frequency.setTargetAtTime(
        (260 + spd * 520 + (afterburner ? 380 : 0)) * d,
        now,
        tau
      );
      voice.noiseGain.gain.setTargetAtTime(0.2 + spd * 0.16 + (afterburner ? 0.16 : 0), now, tau);

      voice.osc1.type = 'sawtooth';
      voice.osc1.frequency.setTargetAtTime((88 + spd * 75 + (afterburner ? 30 : 0)) * d, now, tau);
      voice.osc1Gain.gain.setTargetAtTime(0.036 + (afterburner ? 0.025 : 0), now, tau);

      voice.osc2.type = 'sine';
      voice.osc2.frequency.setTargetAtTime((380 + spd * 340) * d, now, tau);
      voice.osc2Gain.gain.setTargetAtTime(0.028 + spd * 0.022, now, tau);

      voice.lfoGain.gain.setTargetAtTime(0, now, tau);
    } else if (vehicleId === 'blackhawk') {
      voice.noiseFilter.type = 'lowpass';
      voice.noiseFilter.Q.setTargetAtTime(1.4, now, tau);
      voice.noiseFilter.frequency.setTargetAtTime((240 + spd * 180) * d, now, tau);
      voice.noiseGain.gain.setTargetAtTime(0.24, now, tau);

      voice.lfo.frequency.setTargetAtTime((11.5 + spd * 5.2) * d, now, tau);
      voice.lfoGain.gain.setTargetAtTime(0.16 + spd * 0.05, now, tau);

      voice.osc1.type = 'triangle';
      voice.osc1.frequency.setTargetAtTime((320 + spd * 110) * d, now, tau);
      voice.osc1Gain.gain.setTargetAtTime(0.032, now, tau);

      voice.osc2.type = 'sine';
      voice.osc2.frequency.setTargetAtTime((52 + spd * 14) * d, now, tau);
      voice.osc2Gain.gain.setTargetAtTime(0.06, now, tau);
    } else if (vehicleId === 'armed_drone' || vehicleId === 'kamikaze_drone') {
      const baseHz = vehicleId === 'kamikaze_drone' ? 215 : 138;
      voice.noiseFilter.type = 'bandpass';
      voice.noiseFilter.Q.setTargetAtTime(1.25, now, tau);
      voice.noiseFilter.frequency.setTargetAtTime((520 + spd * 640) * d, now, tau);
      voice.noiseGain.gain.setTargetAtTime(0.1 + spd * 0.08, now, tau);

      voice.osc1.type = 'sawtooth';
      voice.osc1.frequency.setTargetAtTime((baseHz + spd * 165) * d, now, tau);
      voice.osc1Gain.gain.setTargetAtTime(0.042 + spd * 0.025, now, tau);

      voice.osc2.type = 'triangle';
      voice.osc2.frequency.setTargetAtTime((baseHz + spd * 165) * 1.98 * d, now, tau);
      voice.osc2Gain.gain.setTargetAtTime(0.03 + spd * 0.02, now, tau);

      voice.lfoGain.gain.setTargetAtTime(0, now, tau);
    } else if (vehicleId === 't90' || vehicleId === 'nuclear_truck') {
      const isTruck = vehicleId === 'nuclear_truck';
      voice.noiseFilter.type = 'lowpass';
      voice.noiseFilter.Q.setTargetAtTime(1.1, now, tau);
      voice.noiseFilter.frequency.setTargetAtTime((140 + spd * 220) * d, now, tau);
      voice.noiseGain.gain.setTargetAtTime(0.1 + spd * 0.14, now, tau);

      voice.osc1.type = 'sawtooth';
      voice.osc1.frequency.setTargetAtTime(((isTruck ? 42 : 54) + spd * 44) * d, now, tau);
      voice.osc1Gain.gain.setTargetAtTime(0.055 + spd * 0.04, now, tau);

      voice.osc2.type = 'triangle';
      voice.osc2.frequency.setTargetAtTime(((isTruck ? 84 : 108) + spd * 68) * d, now, tau);
      voice.osc2Gain.gain.setTargetAtTime(0.032 + spd * 0.025, now, tau);

      voice.lfo.frequency.setTargetAtTime((6.5 + spd * 9.0) * d, now, tau);
      voice.lfoGain.gain.setTargetAtTime(isTruck ? 0.015 : 0.03 * spd, now, tau);
    } else if (vehicleId === 'gendarmerie_4x4') {
      voice.noiseFilter.type = 'lowpass';
      voice.noiseFilter.Q.setTargetAtTime(0.9, now, tau);
      voice.noiseFilter.frequency.setTargetAtTime((190 + spd * 310) * d, now, tau);
      voice.noiseGain.gain.setTargetAtTime(0.06 + spd * 0.1, now, tau);

      voice.osc1.type = 'sawtooth';
      voice.osc1.frequency.setTargetAtTime((62 + spd * 88) * d, now, tau);
      voice.osc1Gain.gain.setTargetAtTime(0.048 + spd * 0.036, now, tau);

      voice.osc2.type = 'triangle';
      voice.osc2.frequency.setTargetAtTime((124 + spd * 145) * d, now, tau);
      voice.osc2Gain.gain.setTargetAtTime(0.028 + spd * 0.022, now, tau);

      voice.lfo.frequency.setTargetAtTime((9.0 + spd * 12.0) * d, now, tau);
      voice.lfoGain.gain.setTargetAtTime(0.012 * (0.2 + spd), now, tau);
    } else {
      voice.noiseFilter.type = 'bandpass';
      voice.noiseFilter.frequency.setTargetAtTime((280 + spd * 360) * d, now, tau);
      voice.noiseGain.gain.setTargetAtTime(0.035 + spd * 0.085, now, tau);

      voice.osc1.type = 'triangle';
      voice.osc1.frequency.setTargetAtTime((95 + spd * 240) * d, now, tau);
      voice.osc1Gain.gain.setTargetAtTime(0.026 + spd * 0.045, now, tau);

      voice.osc2Gain.gain.setTargetAtTime(0.0001, now, tau);
      voice.lfoGain.gain.setTargetAtTime(0, now, tau);
    }
  }

  private silenceVoiceChannel(voice: VehicleVoiceNodes, now: number) {
    voice.sourceId = null;
    try {
      voice.masterGain.gain.setTargetAtTime(0.0001, now, 0.05);
      voice.noiseGain.gain.setTargetAtTime(0.0001, now, 0.05);
      voice.osc1Gain.gain.setTargetAtTime(0.0001, now, 0.05);
      voice.osc2Gain.gain.setTargetAtTime(0.0001, now, 0.05);
      voice.lfoGain.gain.setTargetAtTime(0.0001, now, 0.05);
      voice.wetSendGain?.gain.setTargetAtTime(0.0001, now, 0.05);
    } catch {
      // ignore audio teardown edge cases
    }
  }

  public updateRemoteVehiclesAudio(
    listener: AudioListenerPose,
    sources: RemoteVehicleSource[],
    active: boolean
  ) {
    if (this.muted || !active || sources.length === 0) {
      this.stopRemoteVehiclesAudio();
      return;
    }

    const audible: { source: RemoteVehicleSource; mix: RemoteVehicleAcousticMix }[] = [];
    for (let i = 0; i < sources.length; i++) {
      const s = sources[i];
      if (s.vehicleId === 'none') continue;
      const mix = computeRemoteVehicleAcousticMix(listener, s);
      if (mix.gain > 0.015) {
        audible.push({ source: s, mix });
      }
    }

    if (audible.length === 0) {
      this.stopRemoteVehiclesAudio();
      return;
    }

    audible.sort((a, b) => b.mix.gain - a.mix.gain);
    if (audible.length > MAX_REMOTE_VEHICLE_VOICES) {
      audible.length = MAX_REMOTE_VEHICLE_VOICES;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    while (this.remoteVehicleVoices.length < audible.length) {
      const created = this.createSpatialVehicleVoice();
      if (!created) break;
      this.remoteVehicleVoices.push(created);
    }

    const usedSlots = new Set<number>();
    const assigned = new Array<number>(audible.length).fill(-1);

    // Keep consistent voice slots per remote entity id so passing vehicles never click
    for (let i = 0; i < audible.length; i++) {
      const sid = audible[i].source.id;
      for (let v = 0; v < this.remoteVehicleVoices.length; v++) {
        if (!usedSlots.has(v) && this.remoteVehicleVoices[v].sourceId === sid) {
          usedSlots.add(v);
          assigned[i] = v;
          break;
        }
      }
    }

    for (let i = 0; i < audible.length; i++) {
      if (assigned[i] !== -1) continue;
      for (let v = 0; v < this.remoteVehicleVoices.length; v++) {
        if (!usedSlots.has(v)) {
          usedSlots.add(v);
          assigned[i] = v;
          break;
        }
      }
    }

    for (let v = 0; v < this.remoteVehicleVoices.length; v++) {
      if (!usedSlots.has(v)) {
        this.silenceVoiceChannel(this.remoteVehicleVoices[v], now);
      }
    }

    for (let i = 0; i < audible.length; i++) {
      const slotIdx = assigned[i];
      if (slotIdx === -1) continue;
      const voice = this.remoteVehicleVoices[slotIdx];
      const { source, mix } = audible[i];
      voice.sourceId = source.id;
      this.applySpatialVehicleVoice(voice, source.vehicleId, mix, Boolean(source.afterburner), now);
    }
  }

  public stopRemoteVehiclesAudio() {
    if (this.remoteVehicleVoices.length === 0 || !this.ctx) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < this.remoteVehicleVoices.length; i++) {
      this.silenceVoiceChannel(this.remoteVehicleVoices[i], now);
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
    usePink?: boolean;
    saturate?: boolean;
  }) {
    const ctx = this.ensureContext();
    const buf = opts.usePink ? this.pinkNoiseBuffer : this.noiseBuffer;
    if (!ctx || !buf || !this.dryGain) return;

    const t0 = ctx.currentTime + (opts.delay || 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = (opts.playbackRate ?? 1) * (1 + (Math.random() - 0.5) * 0.07);

    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType;
    filter.Q.value = opts.q ?? 0.75;
    filter.frequency.setValueAtTime(opts.freqStart, t0);
    if (opts.freqEnd && opts.freqEnd !== opts.freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, opts.freqEnd), t0 + opts.duration);
    }

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(opts.gain, t0 + Math.min(0.002, opts.duration * 0.12));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.duration);

    if (opts.saturate) {
      const shaper = ctx.createWaveShaper();
      shaper.curve = this.buildSaturatorCurve(3.4);
      shaper.oversample = '2x';
      src.connect(filter);
      filter.connect(shaper);
      shaper.connect(g);
    } else {
      src.connect(filter);
      filter.connect(g);
    }

    g.connect(this.dryGain);

    if (opts.reverbSend && opts.reverbSend > 0 && this.reverbNode) {
      const send = ctx.createGain();
      send.gain.value = opts.reverbSend;
      g.connect(send);
      send.connect(this.reverbNode);
    }

    src.start(t0, Math.random() * 0.75, opts.duration + 0.02);
  }

  /**
   * Short, sub-bass chamber pressure thump (NO pitch sweep — prevents cartoonish "piw/pwing" zaps).
   */
  private scheduleChamberThump(freqHz: number, duration: number, gainVal: number, delay = 0) {
    const ctx = this.ensureContext();
    if (!ctx || !this.dryGain) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const jitter = 1 + (Math.random() * 2 - 1) * 0.035;

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freqHz * jitter, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, freqHz * 0.74 * jitter), t0 + duration);

    gain.gain.setValueAtTime(0.001, t0);
    gain.gain.linearRampToValueAtTime(gainVal, t0 + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(gain);
    gain.connect(this.dryGain);
    osc.start(t0);
    osc.stop(t0 + duration + 0.01);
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
    const jitter = 1 + (Math.random() * 2 - 1) * 0.04;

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
      duration: 0.019,
      gain,
      filterType: 'bandpass',
      freqStart: pitch,
      freqEnd: pitch * 0.85,
      q: 4.0,
      reverbSend: 0.04,
    });
  }

  private scheduleBallisticReport(opts: {
    scale: number;
    crackFreq: number;
    crackDur: number;
    crackGain: number;
    bodyStartFreq: number;
    bodyEndFreq: number;
    bodyDur: number;
    bodyGain: number;
    thumpHz: number;
    thumpDur: number;
    thumpGain: number;
    reverb: number;
    boltDelay?: number;
    boltPitch?: number;
  }) {
    const s = Math.max(0.04, Math.min(1.2, opts.scale));
    // 1. Saturated supersonic muzzle transient (instantaneous crack, zero synth tone)
    this.scheduleNoiseBurst({
      duration: opts.crackDur,
      gain: opts.crackGain * s,
      filterType: 'bandpass',
      freqStart: opts.crackFreq,
      freqEnd: opts.crackFreq * 0.65,
      q: 0.7,
      reverbSend: opts.reverb * 0.75 * s,
      saturate: true,
    });
    // 2. Concussive propellant report & canyon echo tail (pink-weighted broadband)
    this.scheduleNoiseBurst({
      duration: opts.bodyDur,
      gain: opts.bodyGain * s,
      filterType: 'lowpass',
      freqStart: opts.bodyStartFreq,
      freqEnd: opts.bodyEndFreq,
      q: 0.8,
      reverbSend: opts.reverb * s,
      usePink: true,
      saturate: true,
    });
    // 3. Chest-kick pressure thump (tight non-laser low impulse)
    this.scheduleChamberThump(opts.thumpHz, opts.thumpDur, opts.thumpGain * s);

    if (opts.boltDelay !== undefined && opts.boltDelay > 0) {
      this.playMechClick(opts.boltDelay, opts.boltPitch || 3400, 0.065 * s);
    }
  }

  public playMissileLaunch(gainScale = 1) {
    const s = Math.max(0.06, Math.min(1.15, gainScale));
    // Mechanical tube primer snap + heavy backblast pressure + rocket motor burn (no rising laser whistle!)
    this.playMechClick(0, 1950, 0.14 * s);
    this.scheduleChamberThump(72, 0.11, 0.42 * s);
    this.scheduleNoiseBurst({
      duration: 0.22,
      gain: 0.62 * s,
      filterType: 'lowpass',
      freqStart: 1350,
      freqEnd: 110,
      reverbSend: 0.65 * s,
      usePink: true,
      saturate: true,
    });
    this.scheduleNoiseBurst({
      delay: 0.02,
      duration: 0.68,
      gain: 0.52 * s,
      filterType: 'bandpass',
      freqStart: 1900,
      freqEnd: 340,
      q: 0.55,
      reverbSend: 0.68 * s,
      usePink: true,
    });
  }

  public playWeaponFire(weaponId: WeaponId, vehicleId: VehicleId, gainScale = 1) {
    const s = Math.max(0.04, Math.min(1.2, gainScale));

    if (vehicleId !== 'none') {
      if (vehicleId === 'kamikaze_drone' || vehicleId === 'kamikaze_car') {
        this.playExplosion(1.1 * s);
        return;
      }
      if (vehicleId === 'blackhawk') {
        // M134 7.62mm rotary minigun crisp percussive burst
        this.scheduleBallisticReport({
          scale: s,
          crackFreq: 2400,
          crackDur: 0.012,
          crackGain: 0.42,
          bodyStartFreq: 2100,
          bodyEndFreq: 260,
          bodyDur: 0.055,
          bodyGain: 0.36,
          thumpHz: 84,
          thumpDur: 0.022,
          thumpGain: 0.22,
          reverb: 0.36,
        });
      } else if (vehicleId === 'f35') {
        // GAU-22/A 25mm high-RPM rotary cannon
        this.scheduleBallisticReport({
          scale: s,
          crackFreq: 1850,
          crackDur: 0.016,
          crackGain: 0.5,
          bodyStartFreq: 2400,
          bodyEndFreq: 170,
          bodyDur: 0.095,
          bodyGain: 0.44,
          thumpHz: 74,
          thumpDur: 0.032,
          thumpGain: 0.3,
          reverb: 0.48,
        });
      } else if (vehicleId === 'armed_drone') {
        // MQ-9 pod 5.56mm burst
        this.scheduleBallisticReport({
          scale: s,
          crackFreq: 2700,
          crackDur: 0.011,
          crackGain: 0.44,
          bodyStartFreq: 3200,
          bodyEndFreq: 320,
          bodyDur: 0.085,
          bodyGain: 0.34,
          thumpHz: 94,
          thumpDur: 0.02,
          thumpGain: 0.2,
          reverb: 0.38,
        });
      } else if (vehicleId === 't90' || vehicleId === 'nuclear_truck') {
        // 12.7mm Kord heavy defense MG
        this.scheduleBallisticReport({
          scale: s,
          crackFreq: 1750,
          crackDur: 0.02,
          crackGain: 0.56,
          bodyStartFreq: 2100,
          bodyEndFreq: 135,
          bodyDur: 0.14,
          bodyGain: 0.52,
          thumpHz: 68,
          thumpDur: 0.038,
          thumpGain: 0.36,
          reverb: 0.52,
        });
      } else if (vehicleId === 'gendarmerie_4x4') {
        // 7.62mm Gendarmerie roof MG crisp punch
        this.scheduleBallisticReport({
          scale: s,
          crackFreq: 2250,
          crackDur: 0.014,
          crackGain: 0.48,
          bodyStartFreq: 2300,
          bodyEndFreq: 210,
          bodyDur: 0.095,
          bodyGain: 0.42,
          thumpHz: 82,
          thumpDur: 0.026,
          thumpGain: 0.28,
          reverb: 0.44,
        });
      } else {
        // 30mm GSh-30-1 / 9A1-4071K heavy Russian aircraft autocannon
        this.scheduleBallisticReport({
          scale: s,
          crackFreq: 1450,
          crackDur: 0.022,
          crackGain: 0.56,
          bodyStartFreq: 1900,
          bodyEndFreq: 115,
          bodyDur: 0.14,
          bodyGain: 0.52,
          thumpHz: 62,
          thumpDur: 0.042,
          thumpGain: 0.36,
          reverb: 0.54,
        });
      }
      return;
    }

    // Real recorded sniper audio samples for AWM & Barrett (.50)
    const sampleSpec = getWeaponAudioSampleSpec(weaponId);
    if (sampleSpec) {
      if (this.playWeaponSample(sampleSpec, s)) {
        return;
      }
    }

    switch (weaponId) {
      case 'ak47':
        // Heavy 7.62×39mm bark + distinct AK bolt carrier clack
        this.scheduleBallisticReport({
          scale: s,
          crackFreq: 2250,
          crackDur: 0.015,
          crackGain: 0.58,
          bodyStartFreq: 2950,
          bodyEndFreq: 195,
          bodyDur: 0.145,
          bodyGain: 0.5,
          thumpHz: 84,
          thumpDur: 0.028,
          thumpGain: 0.34,
          reverb: 0.48,
          boltDelay: 0.046,
          boltPitch: 2950,
        });
        break;

      case 'scar':
        // Deep 7.62×51mm NATO battle rifle crack & chest punch
        this.scheduleBallisticReport({
          scale: s,
          crackFreq: 1950,
          crackDur: 0.018,
          crackGain: 0.62,
          bodyStartFreq: 2600,
          bodyEndFreq: 155,
          bodyDur: 0.17,
          bodyGain: 0.56,
          thumpHz: 76,
          thumpDur: 0.032,
          thumpGain: 0.38,
          reverb: 0.54,
          boltDelay: 0.052,
          boltPitch: 2650,
        });
        break;

      case 'ak74m':
      case 'qbz95':
      case 'qbz191':
      case 'l85a3':
        // Sharp 5.45mm / 5.8mm / L85 gas-piston rifle report
        this.scheduleBallisticReport({
          scale: s,
          crackFreq: 2850,
          crackDur: 0.012,
          crackGain: 0.54,
          bodyStartFreq: 3750,
          bodyEndFreq: 270,
          bodyDur: 0.115,
          bodyGain: 0.43,
          thumpHz: 96,
          thumpDur: 0.022,
          thumpGain: 0.28,
          reverb: 0.44,
          boltDelay: 0.042,
          boltPitch: 3650,
        });
        break;

      case 'm4':
      case 'm16':
      case 'l119a2':
        // Crisp 5.56mm NATO direct-impingement crack & buffer spring snap
        this.scheduleBallisticReport({
          scale: s,
          crackFreq: 3100,
          crackDur: 0.011,
          crackGain: 0.52,
          bodyStartFreq: 4100,
          bodyEndFreq: 310,
          bodyDur: 0.105,
          bodyGain: 0.4,
          thumpHz: 102,
          thumpDur: 0.02,
          thumpGain: 0.26,
          reverb: 0.42,
          boltDelay: 0.038,
          boltPitch: 3950,
        });
        break;

      case 'shotgun':
      case 'saiga12':
      case 'm1014':
      case 'qbs09':
      case 'l128a1':
        // Heavy 12-gauge combat boom + wide pressure tail + shell action clack
        this.scheduleBallisticReport({
          scale: s,
          crackFreq: 1650,
          crackDur: 0.026,
          crackGain: 0.68,
          bodyStartFreq: 2300,
          bodyEndFreq: 105,
          bodyDur: 0.27,
          bodyGain: 0.66,
          thumpHz: 64,
          thumpDur: 0.048,
          thumpGain: 0.48,
          reverb: 0.64,
          boltDelay: 0.18,
          boltPitch: 2550,
        });
        this.playMechClick(0.28, 3150, 0.085 * s);
        break;

      case 'svd':
      case 'qbu88':
        // Fallback crisp semi-auto sniper supersonic whip-crack + valley echo
        this.scheduleBallisticReport({
          scale: s,
          crackFreq: 2550,
          crackDur: 0.022,
          crackGain: 0.72,
          bodyStartFreq: 3400,
          bodyEndFreq: 135,
          bodyDur: 0.32,
          bodyGain: 0.62,
          thumpHz: 70,
          thumpDur: 0.04,
          thumpGain: 0.42,
          reverb: 0.76,
          boltDelay: 0.065,
          boltPitch: 3300,
        });
        break;

      case 'awm':
      case 'barrett':
        // Emergency synth fallback only if MP3 asset cannot load
        this.scheduleBallisticReport({
          scale: s,
          crackFreq: 1850,
          crackDur: 0.032,
          crackGain: 0.82,
          bodyStartFreq: 3000,
          bodyEndFreq: 95,
          bodyDur: 0.42,
          bodyGain: 0.76,
          thumpHz: 56,
          thumpDur: 0.055,
          thumpGain: 0.52,
          reverb: 0.88,
        });
        break;

      case 'rpg':
      case 'pf89':
      case 'nlaw':
      case 'aa':
      case 'igla':
      case 'qw2':
      case 'starstreak':
        this.playMissileLaunch(s);
        break;

      case 'mine':
        this.playMechClick(0, 2200, 0.14 * s);
        this.playMechClick(0.06, 3100, 0.1 * s);
        break;

      case 'potato':
        // Muted arm swing & leather glove release whoosh (no cartoon squeak)
        this.scheduleNoiseBurst({
          duration: 0.12,
          gain: 0.2 * s,
          filterType: 'bandpass',
          freqStart: 640,
          freqEnd: 240,
          q: 0.8,
          reverbSend: 0.08 * s,
          usePink: true,
        });
        break;

      case 'smoke':
      case 'grenade':
        // Pin pull ring snap + tactical underhand/overhand throw air whoosh
        this.playMechClick(0, 3250, 0.11 * s);
        this.scheduleNoiseBurst({
          delay: 0.03,
          duration: 0.14,
          gain: 0.24 * s,
          filterType: 'bandpass',
          freqStart: 780,
          freqEnd: 260,
          q: 0.75,
          reverbSend: 0.12 * s,
          usePink: true,
        });
        break;
    }
  }

  public playFootstep(sprinting: boolean, crouched: boolean) {
    if (crouched) {
      this.scheduleNoiseBurst({
        duration: 0.045,
        gain: 0.025,
        filterType: 'bandpass',
        freqStart: 680,
        freqEnd: 340,
        q: 1.1,
        usePink: true,
      });
      return;
    }
    this.scheduleNoiseBurst({
      duration: sprinting ? 0.068 : 0.055,
      gain: sprinting ? 0.105 : 0.06,
      filterType: 'bandpass',
      freqStart: sprinting ? 980 : 800,
      freqEnd: 290,
      q: 0.95,
      usePink: true,
    });
  }

  public playScopeZoom(step: number) {
    const pitch = 2400 + step * 420;
    this.playMechClick(0, pitch, 0.1);
  }

  public playFlashlightClick() {
    this.playMechClick(0, 3800, 0.11);
  }

  public playReloadClick() {
    this.playMechClick(0, 2100, 0.12);
    this.playMechClick(0.32, 3150, 0.12);
  }

  public playHitmarker(isHeadshot = false) {
    // Crisp adult tactile hit feedback (dry kevlar/flesh thud + helmet crunch on headshot — no laser "pwing")
    this.scheduleNoiseBurst({
      duration: isHeadshot ? 0.055 : 0.032,
      gain: isHeadshot ? 0.34 : 0.22,
      filterType: 'bandpass',
      freqStart: isHeadshot ? 2900 : 1450,
      freqEnd: isHeadshot ? 1200 : 750,
      q: 1.8,
      reverbSend: 0.06,
    });
    this.scheduleChamberThump(isHeadshot ? 135 : 95, 0.024, isHeadshot ? 0.26 : 0.15);
  }

  public playExplosion(scale = 1) {
    const s = Math.max(0.65, Math.min(2.8, scale));
    // Shockwave transient crack + deep concussive sub-bass thump + debris rumble tail
    this.scheduleNoiseBurst({
      duration: 0.045 * s,
      gain: Math.min(0.95, 0.72 * s),
      filterType: 'highpass',
      freqStart: 1150,
      reverbSend: 0.75,
      saturate: true,
    });
    this.scheduleNoiseBurst({
      duration: Math.min(1.9, 0.88 * s),
      gain: Math.min(0.98, 0.88 * Math.sqrt(s)),
      filterType: 'lowpass',
      freqStart: 1850,
      freqEnd: 52,
      reverbSend: 0.92,
      usePink: true,
      saturate: true,
    });
    this.scheduleChamberThump(58, Math.min(0.45, 0.26 * s), Math.min(0.55, 0.42 * Math.sqrt(s)));
  }

  public playPotatoImpact() {
    this.scheduleNoiseBurst({
      duration: 0.12,
      gain: 0.32,
      filterType: 'lowpass',
      freqStart: 560,
      freqEnd: 95,
      reverbSend: 0.18,
      usePink: true,
    });
    this.scheduleChamberThump(92, 0.05, 0.24);
  }

  public playGrenadeBounce(gainScale = 1) {
    const s = Math.max(0.08, Math.min(1, gainScale));
    this.playMechClick(0, 1950, 0.11 * s);
    this.scheduleChamberThump(130, 0.025, 0.12 * s);
  }

  public playSmokeHiss(gainScale = 1) {
    const s = Math.max(0.06, Math.min(1.2, gainScale));
    // Initial M18 igniter pop followed by sustained pressurized smoke vent hiss
    this.playMechClick(0, 2600, 0.14 * s);
    this.scheduleNoiseBurst({
      delay: 0.02,
      duration: 1.55,
      gain: 0.42 * s,
      filterType: 'bandpass',
      freqStart: 3200,
      freqEnd: 1150,
      q: 0.55,
      reverbSend: 0.32 * s,
    });
    this.scheduleNoiseBurst({
      delay: 0.05,
      duration: 1.8,
      gain: 0.22 * s,
      filterType: 'highpass',
      freqStart: 2200,
      reverbSend: 0.25 * s,
      usePink: true,
    });
  }

  public playEvilEyesCast(gender: Gender = 'male', gainScale = 1) {
    const s = Math.max(0.05, Math.min(1.2, gainScale));
    this.playVoiceSample(getEvilEyesVoiceSampleUrl(gender), s);
    this.scheduleNoiseBurst({
      duration: 0.36,
      gain: 0.14 * s,
      filterType: 'bandpass',
      freqStart: 1650,
      freqEnd: 360,
      q: 1.5,
      reverbSend: 0.48 * s,
      usePink: true,
    });
    this.scheduleChamberThump(95, 0.12, 0.12 * s);
  }

  public playEvilEyesFreeze() {
    this.scheduleNoiseBurst({
      duration: 0.36,
      gain: 0.38,
      filterType: 'highpass',
      freqStart: 2200,
      reverbSend: 0.82,
    });
    this.scheduleChamberThump(68, 0.22, 0.28);
  }

  public playTacTabletOpen() {
    this.playMechClick(0, 2900, 0.1);
    this.playMechClick(0.05, 3600, 0.08);
  }

  public playJetAirstrikeFlyby() {
    this.scheduleNoiseBurst({
      duration: 1.35,
      gain: 0.72,
      filterType: 'bandpass',
      freqStart: 380,
      freqEnd: 1950,
      q: 0.85,
      reverbSend: 0.88,
      usePink: true,
    });
    this.scheduleChamberThump(72, 0.38, 0.24, 0.05);
    // Rapid GAU-22 25mm cannon brrrt
    for (let i = 0; i < 6; i++) {
      this.scheduleNoiseBurst({
        delay: 0.42 + i * 0.045,
        duration: 0.036,
        gain: 0.32,
        filterType: 'bandpass',
        freqStart: 1450,
        freqEnd: 390,
        q: 1.1,
        saturate: true,
      });
    }
  }

  public playCruiseMissileIncoming() {
    this.scheduleNoiseBurst({
      duration: 1.35,
      gain: 0.56,
      filterType: 'lowpass',
      freqStart: 2100,
      freqEnd: 320,
      reverbSend: 0.88,
      usePink: true,
      saturate: true,
    });
  }

  public playHumanoidDeploy() {
    this.playMechClick(0.03, 2100, 0.13);
    this.playMechClick(0.14, 2950, 0.12);
    this.scheduleChamberThump(86, 0.08, 0.18, 0.02);
  }

  public playFpvDroneArm() {
    this.playMechClick(0, 2800, 0.1);
    this.playMechClick(0.07, 3500, 0.1);
    this.scheduleNoiseBurst({
      delay: 0.12,
      duration: 0.18,
      gain: 0.14,
      filterType: 'bandpass',
      freqStart: 540,
      freqEnd: 920,
      q: 1.4,
    });
  }

  public playPickup() {
    // Tactile gear pouch / magazine latch click (no arcade sine chime)
    this.playMechClick(0, 2300, 0.13);
    this.scheduleNoiseBurst({
      delay: 0.03,
      duration: 0.07,
      gain: 0.12,
      filterType: 'bandpass',
      freqStart: 1100,
      freqEnd: 650,
      q: 1.0,
      usePink: true,
    });
  }

  public playHurt() {
    // Blunt body armor impact thud
    this.scheduleChamberThump(74, 0.085, 0.34);
    this.scheduleNoiseBurst({
      duration: 0.08,
      gain: 0.24,
      filterType: 'lowpass',
      freqStart: 850,
      freqEnd: 160,
      usePink: true,
    });
  }

  public playUnlockSuccess() {
    this.playMechClick(0, 2600, 0.12);
    this.playTone(440, 587.33, 0.18, 'triangle', 0.14, 0.05);
  }

  public playTankCannon(gainScale = 1) {
    const s = Math.max(0.1, Math.min(1.2, gainScale));
    // 125mm smoothbore main gun boom + breech ring + sub-bass recoil
    this.scheduleBallisticReport({
      scale: s,
      crackFreq: 980,
      crackDur: 0.04,
      crackGain: 0.85,
      bodyStartFreq: 1400,
      bodyEndFreq: 68,
      bodyDur: 0.42,
      bodyGain: 0.82,
      thumpHz: 48,
      thumpDur: 0.12,
      thumpGain: 0.65,
      reverb: 0.86,
      boltDelay: 0.24,
      boltPitch: 2100,
    });
  }

  public playNuclearLaunch() {
    this.playMechClick(0, 1600, 0.18);
    this.scheduleChamberThump(44, 0.35, 0.55);
    this.scheduleNoiseBurst({
      duration: 1.85,
      gain: 0.72,
      filterType: 'lowpass',
      freqStart: 1250,
      freqEnd: 85,
      reverbSend: 0.9,
      usePink: true,
      saturate: true,
    });
    this.scheduleNoiseBurst({
      delay: 0.12,
      duration: 2.1,
      gain: 0.55,
      filterType: 'bandpass',
      freqStart: 950,
      freqEnd: 240,
      q: 0.6,
      reverbSend: 0.85,
      usePink: true,
    });
  }

  public playNuclearDetonation() {
    // Massive thermonuclear shockwave + extended seismic thunder rumble
    this.scheduleNoiseBurst({
      duration: 0.16,
      gain: 0.98,
      filterType: 'highpass',
      freqStart: 750,
      reverbSend: 0.95,
      saturate: true,
    });
    this.scheduleNoiseBurst({
      duration: 2.35,
      gain: 0.98,
      filterType: 'lowpass',
      freqStart: 1950,
      freqEnd: 42,
      reverbSend: 0.98,
      usePink: true,
      saturate: true,
    });
    this.scheduleNoiseBurst({
      delay: 0.65,
      duration: 2.2,
      gain: 0.64,
      filterType: 'lowpass',
      freqStart: 640,
      freqEnd: 38,
      reverbSend: 0.95,
      usePink: true,
    });
    this.scheduleChamberThump(38, 0.9, 0.72);
    this.scheduleChamberThump(28, 1.35, 0.62, 0.2);
  }

  public playGeigerRadiationTick() {
    const clicks = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < clicks; i++) {
      this.playMechClick(i * (0.045 + Math.random() * 0.08), 4400 + Math.random() * 1200, 0.085);
    }
  }

  public playCrowCaw() {
    this.scheduleNoiseBurst({
      duration: 0.24,
      gain: 0.14,
      filterType: 'bandpass',
      freqStart: 1380,
      freqEnd: 920,
      q: 4.5,
      reverbSend: 0.65,
    });
    this.scheduleNoiseBurst({
      delay: 0.3,
      duration: 0.21,
      gain: 0.12,
      filterType: 'bandpass',
      freqStart: 1320,
      freqEnd: 880,
      q: 4.5,
      reverbSend: 0.65,
    });
  }

  public playFlareDeploy(gainScale = 1) {
    const s = Math.max(0.08, Math.min(1.2, gainScale));
    // Rapid twin flare dispenser pops + sizzling magnesium burn hiss
    for (let i = 0; i < 3; i++) {
      const d = i * 0.065;
      this.playMechClick(d, 1850 + i * 220, 0.16 * s);
      this.scheduleNoiseBurst({
        delay: d + 0.015,
        duration: 0.24,
        gain: 0.22 * s,
        filterType: 'bandpass',
        freqStart: 3200,
        freqEnd: 1100,
        q: 0.9,
        reverbSend: 0.45 * s,
      });
    }
  }

  public playBombDrop(gainScale = 1) {
    const s = Math.max(0.08, Math.min(1.2, gainScale));
    // Heavy pneumatic bomb-shackle clunk + downward aerodynamic whistle
    this.playMechClick(0, 1450, 0.18 * s);
    this.scheduleChamberThump(64, 0.06, 0.24 * s, 0.01);
    this.scheduleNoiseBurst({
      delay: 0.05,
      duration: 0.72,
      gain: 0.28 * s,
      filterType: 'bandpass',
      freqStart: 980,
      freqEnd: 240,
      q: 3.8,
      reverbSend: 0.55 * s,
      usePink: true,
    });
  }

  public playAaLockBeep() {
    this.playTone(1320, 1480, 0.08, 'triangle', 0.085, 0);
  }

  public playEatPotato() {
    // Realistic crisp bite & chew crunch followed by a subtle restorative hum
    this.scheduleNoiseBurst({
      duration: 0.075,
      gain: 0.28,
      filterType: 'bandpass',
      freqStart: 1950,
      freqEnd: 780,
      q: 1.4,
      reverbSend: 0.05,
      usePink: false,
    });
    this.scheduleNoiseBurst({
      delay: 0.11,
      duration: 0.085,
      gain: 0.24,
      filterType: 'bandpass',
      freqStart: 1550,
      freqEnd: 620,
      q: 1.3,
      reverbSend: 0.05,
      usePink: true,
    });
    this.playTone(520, 680, 0.14, 'triangle', 0.075, 0.06);
  }

  public playVictoryFanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      this.playTone(f, f * 1.005, 0.3, 'triangle', 0.18, idx * 0.14);
    });
  }
}

export const soundEngine = new SoundEngine();
