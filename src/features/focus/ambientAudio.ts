import type { AmbientTrack } from '../../types/domain';

type AudioContextCtor = typeof AudioContext;

function getAudioContextConstructor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

export function isWebAudioSupported(): boolean {
  return getAudioContextConstructor() !== null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function applyCrossfadeEdges(data: Float32Array, fadeSamples: number): void {
  const count = Math.min(fadeSamples, Math.floor(data.length / 4));
  for (let i = 0; i < count; i++) {
    const t = i / count;
    const endIdx = data.length - count + i;
    const mixed = data[endIdx] * (1 - t) + data[i] * t;
    data[i] = mixed;
    data[endIdx] = mixed;
  }
}

function createBrownNoiseBuffer(ctx: AudioContext, seconds = 4): AudioBuffer {
  const length = Math.max(1024, Math.floor(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const output = buffer.getChannelData(ch);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * white) / 1.02;
      output[i] = clamp(lastOut * 3.4, -0.95, 0.95);
    }
    applyCrossfadeEdges(output, Math.floor(ctx.sampleRate * 0.08));
  }

  return buffer;
}

function createPinkNoiseBuffer(ctx: AudioContext, seconds = 4): AudioBuffer {
  const length = Math.max(1024, Math.floor(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const output = buffer.getChannelData(ch);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;

    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;
      output[i] = clamp(pink * 0.11, -0.95, 0.95);
    }
    applyCrossfadeEdges(output, Math.floor(ctx.sampleRate * 0.08));
  }

  return buffer;
}

export class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private currentTrack: AmbientTrack = 'none';
  private currentVolume = 0.35;
  private stopCallbacks: Array<() => void> = [];
  private intervalIds: number[] = [];

  private ensureContext(): AudioContext | null {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    const Ctor = getAudioContextConstructor();
    if (!Ctor) return null;

    try {
      const ctx = new Ctor();
      const masterGain = ctx.createGain();
      masterGain.gain.value = this.currentVolume;
      masterGain.connect(ctx.destination);
      this.ctx = ctx;
      this.masterGain = masterGain;
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      return ctx;
    } catch {
      return null;
    }
  }

  private clearActiveNodes(): void {
    for (const id of this.intervalIds) {
      window.clearInterval(id);
    }
    this.intervalIds = [];

    for (const stop of this.stopCallbacks) {
      try {
        stop();
      } catch {
        // Ignore teardown errors on closed or mock audio nodes
      }
    }
    this.stopCallbacks = [];
  }

  getTrack(): AmbientTrack {
    return this.currentTrack;
  }

  setVolume(volume: number): void {
    const safeVolume = clamp(Number.isFinite(volume) ? volume : 0.35, 0, 1);
    this.currentVolume = safeVolume;

    if (this.ctx && this.masterGain) {
      try {
        this.masterGain.gain.setTargetAtTime(safeVolume, this.ctx.currentTime, 0.04);
      } catch {
        this.masterGain.gain.value = safeVolume;
      }
    }
  }

  setTrack(track: AmbientTrack, volume?: number): void {
    if (typeof volume === 'number') {
      this.setVolume(volume);
    }

    if (track === this.currentTrack) {
      return;
    }

    this.clearActiveNodes();
    this.currentTrack = track;

    if (track === 'none') {
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) {
      return;
    }

    try {
      if (track === 'brown') {
        this.startBrownNoise(ctx, this.masterGain);
      } else if (track === 'rain') {
        this.startRainSoundscape(ctx, this.masterGain);
      } else if (track === 'lofi') {
        this.startLofiPad(ctx, this.masterGain);
      }
    } catch {
      this.clearActiveNodes();
    }
  }

  private startBrownNoise(ctx: AudioContext, destination: AudioNode): void {
    const source = ctx.createBufferSource();
    source.buffer = createBrownNoiseBuffer(ctx, 4);
    source.loop = true;

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 390;
    lowpass.Q.value = 0.65;

    const trackGain = ctx.createGain();
    trackGain.gain.value = 0.62;

    source.connect(lowpass);
    lowpass.connect(trackGain);
    trackGain.connect(destination);
    source.start();

    this.stopCallbacks.push(() => {
      source.stop();
      source.disconnect();
      lowpass.disconnect();
      trackGain.disconnect();
    });
  }

  private startRainSoundscape(ctx: AudioContext, destination: AudioNode): void {
    const source = ctx.createBufferSource();
    source.buffer = createPinkNoiseBuffer(ctx, 4);
    source.loop = true;

    const highpass = ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.value = 230;

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 1350;
    lowpass.Q.value = 0.6;

    const washGain = ctx.createGain();
    washGain.gain.value = 0.42;

    source.connect(highpass);
    highpass.connect(lowpass);
    lowpass.connect(washGain);
    washGain.connect(destination);
    source.start();

    // Subtle procedural droplet pings layered over soft rain wash
    const dropletTimer = window.setInterval(() => {
      if (!this.ctx || this.currentTrack !== 'rain' || !this.masterGain) return;
      try {
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const dropFilter = this.ctx.createBiquadFilter();
        const dropGain = this.ctx.createGain();

        const baseFreq = 1200 + Math.random() * 2100;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(baseFreq, now);
        osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.58, now + 0.045);

        dropFilter.type = 'bandpass';
        dropFilter.frequency.value = baseFreq;
        dropFilter.Q.value = 3.2;

        const peak = 0.025 + Math.random() * 0.045;
        dropGain.gain.setValueAtTime(0.0001, now);
        dropGain.gain.linearRampToValueAtTime(peak, now + 0.006);
        dropGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

        osc.connect(dropFilter);
        dropFilter.connect(dropGain);
        dropGain.connect(this.masterGain);

        osc.start(now);
        osc.stop(now + 0.06);
      } catch {
        // Ignore transient scheduling errors
      }
    }, 240);

    this.intervalIds.push(dropletTimer);
    this.stopCallbacks.push(() => {
      source.stop();
      source.disconnect();
      highpass.disconnect();
      lowpass.disconnect();
      washGain.disconnect();
    });
  }

  private startLofiPad(ctx: AudioContext, destination: AudioNode): void {
    // Warm Fmaj9 chord voicing: F3, A3, C4, E4, G4
    const chordFreqs = [174.61, 220.0, 261.63, 329.63, 392.0];

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 640;
    filter.Q.value = 0.8;

    const padGain = ctx.createGain();
    padGain.gain.value = 0.14;

    // Gentle LFO breathing on lowpass filter cutoff
    const lfo = ctx.createOscillator();
    const lfoDepth = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.value = 0.11;
    lfoDepth.gain.value = 160;
    lfo.connect(lfoDepth);
    lfoDepth.connect(filter.frequency);
    lfo.start();

    const oscillators: OscillatorNode[] = [];
    const voiceGains: GainNode[] = [];

    chordFreqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const voiceGain = ctx.createGain();

      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.value = freq;
      osc.detune.value = (idx - 2) * 3.5;

      voiceGain.gain.value = idx === 0 ? 0.24 : 0.15;
      osc.connect(voiceGain);
      voiceGain.connect(filter);
      osc.start();

      oscillators.push(osc);
      voiceGains.push(voiceGain);
    });

    filter.connect(padGain);
    padGain.connect(destination);

    this.stopCallbacks.push(() => {
      lfo.stop();
      lfo.disconnect();
      lfoDepth.disconnect();
      oscillators.forEach((o) => {
        o.stop();
        o.disconnect();
      });
      voiceGains.forEach((g) => g.disconnect());
      filter.disconnect();
      padGain.disconnect();
    });
  }

  playCompletionChime(volume = 0.55): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    try {
      const safeVol = clamp(Number.isFinite(volume) ? volume : 0.55, 0.08, 1);
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5];

      notes.forEach((freq, index) => {
        const startAt = now + index * 0.12;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, startAt);

        const peak = 0.14 * safeVol;
        gain.gain.setValueAtTime(0.0001, startAt);
        gain.gain.linearRampToValueAtTime(peak, startAt + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 1.35);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(startAt);
        osc.stop(startAt + 1.4);
      });
    } catch {
      // Gracefully ignore audio errors in constrained environments
    }
  }

  stop(): void {
    this.clearActiveNodes();
    this.currentTrack = 'none';
  }

  dispose(): void {
    this.stop();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
    }
  }
}

export const ambientAudio = new AmbientAudioEngine();
