import { TimelineClip, TimelineTrack, AutoDuckingConfig, SrtCue } from '../types';
import { evaluateKeyframeValue } from './keyframeEngine';

export interface SpeechInterval {
  start: number;
  end: number;
}

export const DEFAULT_AUTO_DUCKING_CONFIG: AutoDuckingConfig = {
  enabled: true,
  depthDb: -16,
  duckGain: 0.18, // 18% volume (-16dB) during active voiceover
  attackMs: 300, // smooth 300ms fade-down
  releaseMs: 500, // smooth 500ms fade-up
};

/**
 * Converts dB to linear amplitude multiplier
 */
export function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

/**
 * Converts linear amplitude multiplier to dB
 */
export function linearToDb(gain: number): number {
  if (gain <= 0.00001) return -100;
  return 20 * Math.log10(gain);
}

/**
 * Calculates smooth fade-in and fade-out gain multiplier (0.0 to 1.0)
 * Uses equal-power / sinusoidal easing for natural musical transitions
 */
export function calculateFadeGain(
  currentTime: number,
  startTime: number,
  duration: number,
  fadeIn = 0,
  fadeOut = 0
): number {
  if (currentTime < startTime || currentTime > startTime + duration) {
    return 0;
  }

  const offset = currentTime - startTime;
  let gain = 1.0;

  // Fade-in curve
  if (fadeIn > 0 && offset < fadeIn) {
    const progress = Math.max(0, Math.min(1, offset / fadeIn));
    // Equal-power sinusoidal ramp: sin(t * PI / 2)
    gain = Math.sin((progress * Math.PI) / 2);
  }

  // Fade-out curve
  const remaining = startTime + duration - currentTime;
  if (fadeOut > 0 && remaining < fadeOut) {
    const progress = Math.max(0, Math.min(1, remaining / fadeOut));
    const fadeOutGain = Math.sin((progress * Math.PI) / 2);
    gain = Math.min(gain, fadeOutGain);
  }

  return Math.max(0, Math.min(1, gain));
}

/**
 * Extracts active speech intervals from voiceover clips and/or SRT cues
 */
export function extractSpeechIntervals(
  voiceoverClips: TimelineClip[],
  srtCues?: SrtCue[]
): SpeechInterval[] {
  const intervals: SpeechInterval[] = [];

  // 1. From SRT cues if provided (highest precision for spoken dialogue)
  if (srtCues && srtCues.length > 0) {
    for (const cue of srtCues) {
      if (cue.end > cue.start) {
        intervals.push({ start: cue.start, end: cue.end });
      }
    }
  }

  // 2. From voiceover clips detectedPhrases if available
  for (const clip of voiceoverClips) {
    if (clip.detectedPhrases && clip.detectedPhrases.length > 0) {
      for (const p of clip.detectedPhrases) {
        intervals.push({
          start: clip.startTime + p.startTime,
          end: clip.startTime + p.endTime,
        });
      }
    } else if (!srtCues || srtCues.length === 0) {
      // Fallback: whole voiceover clip interval
      intervals.push({
        start: clip.startTime,
        end: clip.startTime + clip.duration,
      });
    }
  }

  // Merge overlapping or nearly adjacent intervals (< 200ms gap)
  if (intervals.length === 0) return [];

  intervals.sort((a, b) => a.start - b.start);
  const merged: SpeechInterval[] = [intervals[0]];

  for (let i = 1; i < intervals.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = intervals[i];
    // If intervals overlap or are separated by less than 200ms, merge them
    if (curr.start <= prev.end + 0.20) {
      prev.end = Math.max(prev.end, curr.end);
    } else {
      merged.push({ start: curr.start, end: curr.end });
    }
  }

  return merged;
}

/**
 * Calculates dynamic auto-ducking attenuation for BGM tracks at time t
 * Returns gain multiplier: 1.0 (full volume) down to duckGain (e.g. 0.20 during speech)
 */
export function calculateAutoDuckingGain(
  time: number,
  speechIntervals: SpeechInterval[],
  config: AutoDuckingConfig = DEFAULT_AUTO_DUCKING_CONFIG
): number {
  if (!config.enabled || speechIntervals.length === 0) {
    return 1.0;
  }

  const duckGain = config.duckGain ?? dbToLinear(config.depthDb ?? -14);
  const attackSec = (config.attackMs ?? 150) / 1000;
  const releaseSec = (config.releaseMs ?? 400) / 1000;

  let minGain = 1.0;

  for (const interval of speechIntervals) {
    // Attack window: starts ramping down before/at interval.start
    const attackStart = interval.start - attackSec;
    const attackEnd = interval.start;

    // Release window: ramps back up after interval.end
    const releaseStart = interval.end;
    const releaseEnd = interval.end + releaseSec;

    if (time >= attackEnd && time <= releaseStart) {
      // Fully ducked inside active speech
      minGain = Math.min(minGain, duckGain);
    } else if (time >= attackStart && time < attackEnd) {
      // Ramping down (attack)
      const t = (time - attackStart) / attackSec;
      // Smooth sinusoidal ramp down: 1.0 -> duckGain
      const factor = (1 + Math.cos(t * Math.PI)) / 2; // 1 -> 0
      const currentGain = duckGain + (1 - duckGain) * factor;
      minGain = Math.min(minGain, currentGain);
    } else if (time > releaseStart && time <= releaseEnd) {
      // Ramping up (release)
      const t = (time - releaseStart) / releaseSec;
      // Smooth sinusoidal ramp up: duckGain -> 1.0
      const factor = (1 - Math.cos(t * Math.PI)) / 2; // 0 -> 1
      const currentGain = duckGain + (1 - duckGain) * factor;
      minGain = Math.min(minGain, currentGain);
    }
  }

  return Math.max(duckGain, Math.min(1.0, minGain));
}

/**
 * Soft saturation limiter to keep mixed audio peaks clean and distortion-free
 */
export function softLimit(x: number): number {
  if (x > 1.0) {
    return 1.0 - Math.exp(-(x - 1.0)) * 0.2;
  } else if (x < -1.0) {
    return -1.0 + Math.exp(-(-x - 1.0)) * 0.2;
  }
  return x;
}

/**
 * Fast, zero-OfflineAudioContext 48kHz stereo PCM converter using linear interpolation.
 * Avoids spinning up 100+ native C++ OfflineAudioContext threads on mobile Chrome.
 */
export function audioBufferTo48kStereoArrays(
  sourceBuffer: AudioBuffer,
  targetSampleRate = 48000
): { left: Float32Array; right: Float32Array; sampleRate: number } {
  const srcRate = sourceBuffer.sampleRate || targetSampleRate;
  const srcLen = sourceBuffer.length;
  const srcLeft = sourceBuffer.getChannelData(0);
  const srcRight = sourceBuffer.numberOfChannels > 1 ? sourceBuffer.getChannelData(1) : srcLeft;

  if (srcRate === targetSampleRate) {
    // Copy into standalone Float32Arrays so the native AudioBuffer can be garbage-collected immediately
    return {
      left: new Float32Array(srcLeft),
      right: sourceBuffer.numberOfChannels > 1 ? new Float32Array(srcRight) : new Float32Array(srcLeft),
      sampleRate: targetSampleRate,
    };
  }

  const ratio = srcRate / targetSampleRate;
  const outLen = Math.max(1, Math.ceil(srcLen / ratio));
  const outLeft = new Float32Array(outLen);
  const outRight = new Float32Array(outLen);
  const maxIdx = srcLen - 1;

  for (let i = 0; i < outLen; i++) {
    const srcPos = i * ratio;
    const idx0 = srcPos | 0;
    const frac = srcPos - idx0;
    const idx1 = idx0 < maxIdx ? idx0 + 1 : maxIdx;

    const l0 = srcLeft[idx0] || 0;
    const l1 = srcLeft[idx1] || 0;
    outLeft[i] = l0 + (l1 - l0) * frac;

    const r0 = srcRight[idx0] || 0;
    const r1 = srcRight[idx1] || 0;
    outRight[i] = r0 + (r1 - r0) * frac;
  }

  return {
    left: outLeft,
    right: outRight,
    sampleRate: targetSampleRate,
  };
}

/**
 * Mixes multi-track audio clips into a unified 48kHz stereo float PCM buffer.
 * Fully supports:
 * - Multiple BGM slots with crossfades
 * - Voiceover speech detection and smart auto-ducking on music
 * - Independent SFX lane with sample-exact triggering
 */
export function mixMultiTrackPcmBuffer(
  tracks: TimelineTrack[],
  clips: TimelineClip[],
  decodedBuffers: Map<string, { left: Float32Array; right: Float32Array; sampleRate: number }>,
  renderDuration: number,
  outputSampleRate = 48000,
  srtCues?: SrtCue[]
): { left: Float32Array; right: Float32Array; totalSamples: number } {
  const totalSamples = Math.max(1, Math.ceil(renderDuration * outputSampleRate));
  const outLeft = new Float32Array(totalSamples);
  const outRight = new Float32Array(totalSamples);

  // Group audio clips by track role
  const trackMap = new Map<string, TimelineTrack>();
  for (const t of tracks) {
    trackMap.set(t.id, t);
  }

  const voiceClips: TimelineClip[] = [];
  const otherAudioClips: TimelineClip[] = [];

  for (const clip of clips) {
    if (clip.type !== 'audio') continue;
    const track = trackMap.get(clip.trackId);
    const role = track?.audioRole || (clip.trackId === 'track-audio-voice' ? 'voice' : 'bgm');
    if (role === 'voice') {
      voiceClips.push(clip);
    } else {
      otherAudioClips.push(clip);
    }
  }

  // Extract sorted speech intervals for auto-ducking
  const speechIntervals = extractSpeechIntervals(voiceClips, srtCues);

  // Helper to render one audio clip into output buffer
  const renderClip = (clip: TimelineClip) => {
    const track = trackMap.get(clip.trackId);
    if (track && track.isMuted) return;
    if (clip.audioProps.isMuted) return;

    // Resolve decoded buffer by mediaUrl, mediaId, or clip name
    const sourceBuffer =
      (clip.mediaUrl && decodedBuffers.get(clip.mediaUrl)) ||
      (clip.mediaId && decodedBuffers.get(clip.mediaId)) ||
      decodedBuffers.get(clip.name);
    if (!sourceBuffer) return;

    const clipStartSample = Math.floor(clip.startTime * outputSampleRate);
    const clipDurationSamples = Math.floor(clip.duration * outputSampleRate);
    const clipEndSample = Math.min(totalSamples, clipStartSample + clipDurationSamples);
    const startLoopIdx = Math.max(0, clipStartSample);
    if (startLoopIdx >= clipEndSample) return;

    const baseVolume = clip.audioProps.volume ?? 1.0;
    const fadeIn = clip.audioProps.fadeIn ?? 0;
    const fadeOut = clip.audioProps.fadeOut ?? 0;
    const role = track?.audioRole || (clip.trackId === 'track-audio-voice' ? 'voice' : 'bgm');
    const isBgm = role === 'bgm';
    const duckConfig = track?.autoDucking || DEFAULT_AUTO_DUCKING_CONFIG;
    const shouldDuck = isBgm && duckConfig.enabled && !clip.audioProps.duckingExempt && speechIntervals.length > 0;
    const hasVolumeKeyframes = !!(clip.keyframes && clip.keyframes.some((k) => k.property === 'volume'));

    const duckGainVal = duckConfig.duckGain ?? dbToLinear(duckConfig.depthDb ?? -14);
    const attackSec = Math.max(0.001, (duckConfig.attackMs ?? 150) / 1000);
    const releaseSec = Math.max(0.001, (duckConfig.releaseMs ?? 400) / 1000);

    const srcRate = sourceBuffer.sampleRate;
    const srcLeft = sourceBuffer.left;
    const srcRight = sourceBuffer.right;
    const srcTotalSamples = srcLeft.length;

    const trimOffsetSec = clip.trimStart || 0;
    const trimOffsetSamples = Math.floor(trimOffsetSec * srcRate);
    const rateRatio = srcRate / outputSampleRate;

    // O(1) advancing interval pointer over sorted speechIntervals
    let intervalPtr = 0;

    for (let outIdx = startLoopIdx; outIdx < clipEndSample; outIdx++) {
      const timeSec = outIdx / outputSampleRate;
      const elapsedInClipSec = timeSec - clip.startTime;

      // 1. Fade gain
      let fadeGain = 1.0;
      if (fadeIn > 0 && elapsedInClipSec < fadeIn) {
        const progress = Math.max(0, Math.min(1, elapsedInClipSec / fadeIn));
        fadeGain = Math.sin((progress * Math.PI) / 2);
      }
      if (fadeOut > 0) {
        const remaining = clip.startTime + clip.duration - timeSec;
        if (remaining < fadeOut) {
          const progress = Math.max(0, Math.min(1, remaining / fadeOut));
          fadeGain = Math.min(fadeGain, Math.sin((progress * Math.PI) / 2));
        }
      }

      // 2. Volume (skip keyframe scan unless volume keyframes exist)
      const dynamicVolume = hasVolumeKeyframes
        ? evaluateKeyframeValue(clip.keyframes, 'volume', elapsedInClipSec, baseVolume)
        : baseVolume;

      // 3. O(1) Auto-ducking gain using advancing pointer
      let duckMult = 1.0;
      if (shouldDuck) {
        while (
          intervalPtr < speechIntervals.length &&
          speechIntervals[intervalPtr].end + releaseSec < timeSec
        ) {
          intervalPtr++;
        }
        // Check current and next interval (in case of overlapping ramps)
        for (let j = intervalPtr; j < speechIntervals.length && j <= intervalPtr + 1; j++) {
          const iv = speechIntervals[j];
          const attackStart = iv.start - attackSec;
          if (timeSec < attackStart) break;
          if (timeSec <= iv.start) {
            const t = (timeSec - attackStart) / attackSec;
            const factor = (1 + Math.cos(t * Math.PI)) / 2;
            duckMult = Math.min(duckMult, duckGainVal + (1 - duckGainVal) * factor);
          } else if (timeSec <= iv.end) {
            duckMult = Math.min(duckMult, duckGainVal);
          } else if (timeSec <= iv.end + releaseSec) {
            const t = (timeSec - iv.end) / releaseSec;
            const factor = (1 - Math.cos(t * Math.PI)) / 2;
            duckMult = Math.min(duckMult, duckGainVal + (1 - duckGainVal) * factor);
          }
        }
      }

      const finalGain = dynamicVolume * fadeGain * duckMult;
      if (finalGain <= 0.0001) continue;

      // 4. Source sample index
      const srcSampleIdx = trimOffsetSamples + Math.floor((outIdx - clipStartSample) * rateRatio);

      if (srcSampleIdx >= 0 && srcSampleIdx < srcTotalSamples) {
        outLeft[outIdx] += srcLeft[srcSampleIdx] * finalGain;
        outRight[outIdx] += srcRight[srcSampleIdx] * finalGain;
      }
    }
  };

  // Render voiceover first
  for (const c of voiceClips) {
    renderClip(c);
  }

  // Render BGM and SFX clips with dynamic ducking and crossfades
  for (const c of otherAudioClips) {
    renderClip(c);
  }

  // Soft limiting pass to avoid digital clipping
  for (let i = 0; i < totalSamples; i++) {
    outLeft[i] = softLimit(outLeft[i]);
    outRight[i] = softLimit(outRight[i]);
  }

  return {
    left: outLeft,
    right: outRight,
    totalSamples,
  };
}

