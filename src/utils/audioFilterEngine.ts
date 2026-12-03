import { AudioBand, ClipAudioFilterConfig } from '../types';

export const DEFAULT_EQ_BANDS: AudioBand[] = [
  { id: 'band-1', name: 'Low Cut', frequency: 80, gain: 0, q: 0.7, type: 'highpass' },
  { id: 'band-2', name: 'Low Shelf', frequency: 250, gain: 0, q: 1.0, type: 'lowshelf' },
  { id: 'band-3', name: 'Mid Bell', frequency: 1000, gain: 0, q: 1.2, type: 'peaking' },
  { id: 'band-4', name: 'High Shelf', frequency: 4500, gain: 0, q: 1.0, type: 'highshelf' },
  { id: 'band-5', name: 'High Cut', frequency: 12000, gain: 0, q: 0.7, type: 'lowpass' },
];

export interface EqPreset {
  id: string;
  name: string;
  description: string;
  bands: AudioBand[];
}

export const EQ_PRESETS: EqPreset[] = [
  {
    id: 'flat',
    name: 'Flat (Reset)',
    description: 'Clean uncolored frequency response',
    bands: DEFAULT_EQ_BANDS,
  },
  {
    id: 'podcast_vocal',
    name: 'Podcast Vocal Clarity',
    description: 'Cuts rumble below 100Hz and boosts vocal presence at 3kHz',
    bands: [
      { id: 'band-1', name: 'Low Cut', frequency: 100, gain: 0, q: 0.7, type: 'highpass' },
      { id: 'band-2', name: 'Low Shelf', frequency: 280, gain: -1.5, q: 1.0, type: 'lowshelf' },
      { id: 'band-3', name: 'Mid Bell', frequency: 3200, gain: 3.5, q: 1.4, type: 'peaking' },
      { id: 'band-4', name: 'High Shelf', frequency: 7000, gain: 2.0, q: 1.0, type: 'highshelf' },
      { id: 'band-5', name: 'High Cut', frequency: 16000, gain: 0, q: 0.7, type: 'lowpass' },
    ],
  },
  {
    id: 'bass_punch',
    name: 'Deep Bass Punch',
    description: 'Solid low-end boost for energetic music and cinematic trailers',
    bands: [
      { id: 'band-1', name: 'Low Cut', frequency: 40, gain: 0, q: 0.7, type: 'highpass' },
      { id: 'band-2', name: 'Low Shelf', frequency: 120, gain: 4.5, q: 1.0, type: 'lowshelf' },
      { id: 'band-3', name: 'Mid Bell', frequency: 800, gain: -2.0, q: 1.0, type: 'peaking' },
      { id: 'band-4', name: 'High Shelf', frequency: 5000, gain: 1.0, q: 1.0, type: 'highshelf' },
      { id: 'band-5', name: 'High Cut', frequency: 18000, gain: 0, q: 0.7, type: 'lowpass' },
    ],
  },
  {
    id: 'sibilance_reducer',
    name: 'De-Esser Notch',
    description: 'Suppresses harsh "S" and "T" consonant whistling at 6.5kHz',
    bands: [
      { id: 'band-1', name: 'Low Cut', frequency: 80, gain: 0, q: 0.7, type: 'highpass' },
      { id: 'band-2', name: 'Low Shelf', frequency: 250, gain: 0, q: 1.0, type: 'lowshelf' },
      { id: 'band-3', name: 'Mid Bell', frequency: 6500, gain: -4.5, q: 3.0, type: 'peaking' },
      { id: 'band-4', name: 'High Shelf', frequency: 9000, gain: 0, q: 1.0, type: 'highshelf' },
      { id: 'band-5', name: 'High Cut', frequency: 15000, gain: 0, q: 0.7, type: 'lowpass' },
    ],
  },
];

/**
 * Connects Web Audio filter chain (Noise reduction filter + 5-Band BiquadFilter nodes)
 */
export function createAudioFilterChain(
  audioCtx: AudioContext,
  sourceNode: AudioNode,
  filters?: ClipAudioFilterConfig
): AudioNode {
  if (!filters || (!filters.eq?.enabled && !filters.denoise?.enabled)) {
    return sourceNode;
  }

  let currentNode: AudioNode = sourceNode;

  // 1. Denoise Spectral Suppressor (High-shelf downward expansion)
  if (filters.denoise?.enabled && filters.denoise.reductionDb > 0) {
    const denoiseFilter = audioCtx.createBiquadFilter();
    denoiseFilter.type = 'highshelf';
    denoiseFilter.frequency.value = 5000;
    denoiseFilter.gain.value = -Math.min(18, filters.denoise.reductionDb * 0.6);
    currentNode.connect(denoiseFilter);
    currentNode = denoiseFilter;
  }

  // 2. 5-Band Parametric Equalizer
  if (filters.eq?.enabled && filters.eq.bands) {
    for (const band of filters.eq.bands) {
      const biquad = audioCtx.createBiquadFilter();
      biquad.type = band.type;
      biquad.frequency.value = band.frequency;
      biquad.Q.value = band.q;
      if (band.type !== 'highpass' && band.type !== 'lowpass') {
        biquad.gain.value = band.gain;
      }
      currentNode.connect(biquad);
      currentNode = biquad;
    }
  }

  return currentNode;
}

/**
 * Computes the composite decibel magnitude response across a frequency spectrum (20Hz–20kHz)
 * for rendering interactive EQ response curves.
 */
export function calculateEqCurve(bands: AudioBand[], sampleCount: number = 80): { freq: number; db: number }[] {
  const points: { freq: number; db: number }[] = [];
  const minFreq = 20;
  const maxFreq = 20000;

  for (let i = 0; i < sampleCount; i++) {
    const logFrac = i / (sampleCount - 1);
    const freq = minFreq * Math.pow(maxFreq / minFreq, logFrac);

    let totalDb = 0;
    for (const band of bands) {
      if (band.type === 'peaking') {
        const dist = Math.abs(Math.log2(freq / band.frequency));
        const width = 1 / Math.max(0.2, band.q);
        const factor = Math.exp(-(dist * dist) / (2 * width * width));
        totalDb += band.gain * factor;
      } else if (band.type === 'lowshelf') {
        if (freq < band.frequency) {
          totalDb += band.gain * (1 - (freq / band.frequency) * 0.5);
        }
      } else if (band.type === 'highshelf') {
        if (freq > band.frequency) {
          totalDb += band.gain * Math.min(1, (freq - band.frequency) / band.frequency + 0.5);
        }
      } else if (band.type === 'highpass') {
        if (freq < band.frequency) {
          const octavesBelow = Math.log2(band.frequency / freq);
          totalDb -= Math.min(24, octavesBelow * 12);
        }
      } else if (band.type === 'lowpass') {
        if (freq > band.frequency) {
          const octavesAbove = Math.log2(freq / band.frequency);
          totalDb -= Math.min(24, octavesAbove * 12);
        }
      }
    }

    points.push({ freq, db: Math.max(-18, Math.min(18, totalDb)) });
  }

  return points;
}
