import type { SoundCueId } from '../engine/types';
import type { SoundPack } from './types';

interface WindowWithWebkitAudio extends Window {
  webkitAudioContext?: typeof AudioContext;
}

interface OscToneOptions {
  type: OscillatorType;
  startFreq: number;
  endFreq?: number;
  startTime: number;
  duration: number;
  peakGain: number;
  expFreq?: boolean;
}

interface NoiseBurstOptions {
  startTime: number;
  duration: number;
  peakGain: number;
  filterType?: BiquadFilterType;
  startFilterFreq?: number;
  endFilterFreq?: number;
}

let audioCtx: AudioContext | null = null;
let masterOut: AudioNode | null = null;
let cachedNoiseBuffer: AudioBuffer | null = null;

function ensureAudioPipeline(): { ctx: AudioContext; dest: AudioNode } | null {
  try {
    if (typeof window === 'undefined') {
      return null;
    }

    if (!audioCtx) {
      const AudioCtor =
        window.AudioContext ?? (window as WindowWithWebkitAudio).webkitAudioContext;
      if (!AudioCtor) {
        return null;
      }
      audioCtx = new AudioCtor();

      const gain = audioCtx.createGain();
      gain.gain.value = 0.65;

      if (typeof audioCtx.createDynamicsCompressor === 'function') {
        const compressor = audioCtx.createDynamicsCompressor();
        compressor.threshold.value = -14;
        compressor.knee.value = 18;
        compressor.ratio.value = 8;
        compressor.attack.value = 0.003;
        compressor.release.value = 0.15;
        gain.connect(compressor);
        compressor.connect(audioCtx.destination);
      } else {
        gain.connect(audioCtx.destination);
      }

      masterOut = gain;
    }

    if (!masterOut) {
      return null;
    }

    return { ctx: audioCtx, dest: masterOut };
  } catch {
    return null;
  }
}

function resumeIfSuspended(ctx: AudioContext): void {
  try {
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      void Promise.resolve(ctx.resume()).catch(() => {});
    }
  } catch {
    // Ignore autoplay / headless errors
  }
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (cachedNoiseBuffer && cachedNoiseBuffer.sampleRate === ctx.sampleRate) {
    return cachedNoiseBuffer;
  }

  const length = Math.max(1, Math.floor(ctx.sampleRate * 0.6));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);

  // Deterministic white-noise fill so audio buffer setup stays self-contained
  let seed = 0x12345678;
  for (let i = 0; i < length; i += 1) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    data[i] = (seed / 0xffffffff) * 2 - 1;
  }

  cachedNoiseBuffer = buffer;
  return buffer;
}

function playOscTone(ctx: AudioContext, dest: AudioNode, opts: OscToneOptions): void {
  const {
    type,
    startFreq,
    endFreq,
    startTime,
    duration,
    peakGain,
    expFreq = true,
  } = opts;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const attack = Math.min(0.008, duration * 0.25);
  const stopTime = startTime + duration;

  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(20, startFreq), startTime);

  if (endFreq !== undefined) {
    const safeEnd = Math.max(20, endFreq);
    if (expFreq) {
      osc.frequency.exponentialRampToValueAtTime(safeEnd, stopTime);
    } else {
      osc.frequency.linearRampToValueAtTime(safeEnd, stopTime);
    }
  }

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(peakGain, startTime + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, stopTime);

  osc.connect(gain);
  gain.connect(dest);

  osc.start(startTime);
  osc.stop(stopTime + 0.015);
}

function playNoiseBurst(ctx: AudioContext, dest: AudioNode, opts: NoiseBurstOptions): void {
  const {
    startTime,
    duration,
    peakGain,
    filterType = 'bandpass',
    startFilterFreq = 1000,
    endFilterFreq,
  } = opts;

  const source = ctx.createBufferSource();
  source.buffer = getNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.setValueAtTime(Math.max(40, startFilterFreq), startTime);
  if (endFilterFreq !== undefined) {
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(40, endFilterFreq),
      startTime + duration,
    );
  }

  const gain = ctx.createGain();
  const attack = Math.min(0.006, duration * 0.2);
  const stopTime = startTime + duration;

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(peakGain, startTime + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, stopTime);

  source.connect(filter);
  filter.connect(gain);
  gain.connect(dest);

  source.start(startTime);
  source.stop(stopTime + 0.015);
}

type CueRenderer = (ctx: AudioContext, dest: AudioNode, now: number) => void;

const CUE_RENDERERS: Record<SoundCueId, CueRenderer> = {
  move: (ctx, dest, now) => {
    playOscTone(ctx, dest, {
      type: 'triangle',
      startFreq: 330,
      endFreq: 580,
      startTime: now,
      duration: 0.085,
      peakGain: 0.24,
    });
  },

  turn: (ctx, dest, now) => {
    playOscTone(ctx, dest, {
      type: 'square',
      startFreq: 760,
      endFreq: 480,
      startTime: now,
      duration: 0.045,
      peakGain: 0.13,
    });
    playNoiseBurst(ctx, dest, {
      startTime: now,
      duration: 0.02,
      peakGain: 0.08,
      filterType: 'highpass',
      startFilterFreq: 2200,
    });
  },

  shove: (ctx, dest, now) => {
    playOscTone(ctx, dest, {
      type: 'sine',
      startFreq: 200,
      endFreq: 68,
      startTime: now,
      duration: 0.14,
      peakGain: 0.36,
    });
    playOscTone(ctx, dest, {
      type: 'sawtooth',
      startFreq: 260,
      endFreq: 120,
      startTime: now,
      duration: 0.11,
      peakGain: 0.14,
    });
  },

  'wall-slam': (ctx, dest, now) => {
    playOscTone(ctx, dest, {
      type: 'sine',
      startFreq: 135,
      endFreq: 36,
      startTime: now,
      duration: 0.19,
      peakGain: 0.44,
    });
    playNoiseBurst(ctx, dest, {
      startTime: now,
      duration: 0.13,
      peakGain: 0.3,
      filterType: 'bandpass',
      startFilterFreq: 950,
      endFilterFreq: 280,
    });
  },

  'pit-fall': (ctx, dest, now) => {
    playOscTone(ctx, dest, {
      type: 'sine',
      startFreq: 880,
      endFreq: 135,
      startTime: now,
      duration: 0.38,
      peakGain: 0.28,
    });
    playOscTone(ctx, dest, {
      type: 'triangle',
      startFreq: 660,
      endFreq: 110,
      startTime: now + 0.02,
      duration: 0.34,
      peakGain: 0.12,
    });
  },

  ko: (ctx, dest, now) => {
    playOscTone(ctx, dest, {
      type: 'sine',
      startFreq: 120,
      endFreq: 26,
      startTime: now,
      duration: 0.48,
      peakGain: 0.46,
    });
    playOscTone(ctx, dest, {
      type: 'sawtooth',
      startFreq: 165,
      endFreq: 32,
      startTime: now,
      duration: 0.42,
      peakGain: 0.26,
    });
    playNoiseBurst(ctx, dest, {
      startTime: now,
      duration: 0.46,
      peakGain: 0.36,
      filterType: 'lowpass',
      startFilterFreq: 1600,
      endFilterFreq: 160,
    });
  },

  blocked: (ctx, dest, now) => {
    playOscTone(ctx, dest, {
      type: 'triangle',
      startFreq: 155,
      endFreq: 92,
      startTime: now,
      duration: 0.065,
      peakGain: 0.26,
    });
    playOscTone(ctx, dest, {
      type: 'triangle',
      startFreq: 130,
      endFreq: 75,
      startTime: now + 0.08,
      duration: 0.075,
      peakGain: 0.24,
    });
  },

  'lock-in': (ctx, dest, now) => {
    playOscTone(ctx, dest, {
      type: 'triangle',
      startFreq: 587.33,
      startTime: now,
      duration: 0.07,
      peakGain: 0.22,
    });
    playOscTone(ctx, dest, {
      type: 'triangle',
      startFreq: 880,
      startTime: now + 0.055,
      duration: 0.14,
      peakGain: 0.24,
    });
  },

  'round-win': (ctx, dest, now) => {
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.085;
      const dur = idx === notes.length - 1 ? 0.24 : 0.11;
      playOscTone(ctx, dest, {
        type: 'triangle',
        startFreq: freq,
        startTime: t,
        duration: dur,
        peakGain: 0.24,
      });
      playOscTone(ctx, dest, {
        type: 'square',
        startFreq: freq,
        startTime: t,
        duration: dur,
        peakGain: 0.07,
      });
    });
  },

  'match-win': (ctx, dest, now) => {
    const steps = [
      { freq: 523.25, offset: 0, dur: 0.11 },
      { freq: 659.25, offset: 0.09, dur: 0.11 },
      { freq: 783.99, offset: 0.18, dur: 0.11 },
      { freq: 1046.5, offset: 0.28, dur: 0.38 },
    ];
    steps.forEach(({ freq, offset, dur }) => {
      const t = now + offset;
      playOscTone(ctx, dest, {
        type: 'triangle',
        startFreq: freq,
        startTime: t,
        duration: dur,
        peakGain: 0.26,
      });
      playOscTone(ctx, dest, {
        type: 'square',
        startFreq: freq * 0.5,
        startTime: t,
        duration: dur,
        peakGain: 0.09,
      });
    });
  },

  tick: (ctx, dest, now) => {
    playOscTone(ctx, dest, {
      type: 'sine',
      startFreq: 1060,
      endFreq: 780,
      startTime: now,
      duration: 0.035,
      peakGain: 0.14,
    });
  },
};

export const neonSynthSoundPack: SoundPack = {
  id: 'neon-synth',
  name: 'Neon Synth',

  unlock(): void {
    try {
      const pipeline = ensureAudioPipeline();
      if (!pipeline) {
        return;
      }
      resumeIfSuspended(pipeline.ctx);
    } catch {
      // Safe no-op in SSR/headless environments
    }
  },

  play(cue: SoundCueId): void {
    try {
      const pipeline = ensureAudioPipeline();
      if (!pipeline) {
        return;
      }
      resumeIfSuspended(pipeline.ctx);
      const renderer = CUE_RENDERERS[cue];
      renderer(pipeline.ctx, pipeline.dest, pipeline.ctx.currentTime);
    } catch {
      // Safe no-op in SSR/headless environments
    }
  },

  playBatch(cues: readonly SoundCueId[]): void {
    try {
      if (cues.length === 0) {
        return;
      }
      const uniqueCues = Array.from(new Set(cues));
      for (const cue of uniqueCues) {
        this.play(cue);
      }
    } catch {
      // Safe no-op in SSR/headless environments
    }
  },
};
