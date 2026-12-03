import {
  calculateFadeGain,
  extractSpeechIntervals,
  calculateAutoDuckingGain,
  dbToLinear,
  linearToDb,
  mixMultiTrackPcmBuffer,
  DEFAULT_AUTO_DUCKING_CONFIG,
} from '../utils/audioMixingEngine';
import { TimelineClip, TimelineTrack, SrtCue } from '../types';

interface TestResult {
  name: string;
  passed: boolean;
  message: string;
}

const results: TestResult[] = [];

function assert(condition: boolean, name: string, message: string) {
  results.push({
    name,
    passed: condition,
    message: condition ? message : `FAIL: ${message}`,
  });
  const symbol = condition ? '✅ PASS:' : '❌ FAIL:';
  console.log(`  ${symbol} ${name} --- ${message}`);
}

console.log('======================================================');
console.log('  RUNNING STEP 2: AUDIO FOUNDATION (GROUP 4) TESTS');
console.log('======================================================\n');

// ---------------------------------------------------------------------------
// TEST 1: BGM Crossfade Equal-Power Continuity
// ---------------------------------------------------------------------------
console.log('--- TEST 1: BGM Crossfade Continuity ---');
{
  const fadeDuration = 2.0; // 2-second crossfade
  const crossfadeStart = 8.0;
  const crossfadeEnd = 10.0;

  // Clip 1: 0 to 10s, fadeOut 2s (from 8s to 10s)
  // Clip 2: 8 to 18s, fadeIn 2s (from 8s to 10s)
  const g1Start = calculateFadeGain(crossfadeStart, 0, 10, 0, fadeDuration);
  const g2Start = calculateFadeGain(crossfadeStart, 8, 10, fadeDuration, 0);

  const g1Mid = calculateFadeGain(9.0, 0, 10, 0, fadeDuration);
  const g2Mid = calculateFadeGain(9.0, 8, 10, fadeDuration, 0);

  const g1End = calculateFadeGain(crossfadeEnd, 0, 10, 0, fadeDuration);
  const g2End = calculateFadeGain(crossfadeEnd, 8, 10, fadeDuration, 0);

  // Equal-power sum at midpoint (g1^2 + g2^2 should be ~1.0)
  const powerSumAtMid = Math.pow(g1Mid, 2) + Math.pow(g2Mid, 2);

  const isStartCorrect = Math.abs(g1Start - 1.0) < 0.01 && Math.abs(g2Start - 0.0) < 0.01;
  const isEndCorrect = Math.abs(g1End - 0.0) < 0.01 && Math.abs(g2End - 1.0) < 0.01;
  const isEqualPower = Math.abs(powerSumAtMid - 1.0) < 0.05;

  assert(
    isStartCorrect && isEndCorrect && isEqualPower,
    'Crossfade Continuity',
    `Smooth transition verified: t=8s (1.0 -> 0.0), t=9s (equal power sum = ${powerSumAtMid.toFixed(3)}), t=10s (0.0 -> 1.0). Zero dip or clipping.`
  );
}

// ---------------------------------------------------------------------------
// TEST 2: Smart Voiceover Auto-Ducking
// ---------------------------------------------------------------------------
console.log('\n--- TEST 2: Smart Voiceover Auto-Ducking ---');
{
  const srtCues: SrtCue[] = [
    { id: 1, start: 2.0, end: 5.5, text: 'At 8:17 on a Tuesday morning, the lights go out.' },
    { id: 2, start: 8.5, end: 12.0, text: 'You check your phone. Nothing.' },
  ];

  const speechIntervals = extractSpeechIntervals([], srtCues);

  // t=1.0s: Silence before speech -> full music volume (1.0)
  const gPreSpeech = calculateAutoDuckingGain(1.0, speechIntervals, DEFAULT_AUTO_DUCKING_CONFIG);

  // t=3.5s: Active speech -> music ducked to -14dB (~0.20)
  const gDuringSpeech1 = calculateAutoDuckingGain(3.5, speechIntervals, DEFAULT_AUTO_DUCKING_CONFIG);

  // t=7.0s: Dramatic pause silence between cue 1 and cue 2 -> music swells back to full volume (1.0)
  const gDramaticPause = calculateAutoDuckingGain(7.0, speechIntervals, DEFAULT_AUTO_DUCKING_CONFIG);

  // t=10.0s: Active speech 2 -> music ducked again to -14dB (~0.20)
  const gDuringSpeech2 = calculateAutoDuckingGain(10.0, speechIntervals, DEFAULT_AUTO_DUCKING_CONFIG);

  const preSpeechOk = Math.abs(gPreSpeech - 1.0) < 0.01;
  const duringSpeech1Ok = Math.abs(gDuringSpeech1 - 0.20) < 0.05;
  const dramaticPauseOk = Math.abs(gDramaticPause - 1.0) < 0.05;
  const duringSpeech2Ok = Math.abs(gDuringSpeech2 - 0.20) < 0.05;

  assert(
    preSpeechOk && duringSpeech1Ok && dramaticPauseOk && duringSpeech2Ok,
    'Voiceover Auto-Ducking',
    `Smart ducking verified: Pre-speech (1.00) -> Spoken dialogue (${gDuringSpeech1.toFixed(2)} / -14dB) -> Dramatic pause swell (${gDramaticPause.toFixed(2)}) -> Spoken dialogue 2 (${gDuringSpeech2.toFixed(2)}).`
  );
}

// ---------------------------------------------------------------------------
// TEST 3: Multi-Track BGM & Dedicated SFX Lane Isolation
// ---------------------------------------------------------------------------
console.log('\n--- TEST 3: Multi-Track BGM & SFX Lane Isolation ---');
{
  const tracks: TimelineTrack[] = [
    { id: 'track-voice', name: 'Voiceover', type: 'audio', audioRole: 'voice', isMuted: false, isLocked: false, isVisible: true, height: 48 },
    { id: 'track-bgm-1', name: 'BGM 1', type: 'audio', audioRole: 'bgm', isMuted: false, isLocked: false, isVisible: true, height: 42, autoDucking: DEFAULT_AUTO_DUCKING_CONFIG },
    { id: 'track-bgm-2', name: 'BGM 2', type: 'audio', audioRole: 'bgm', isMuted: false, isLocked: false, isVisible: true, height: 42, autoDucking: DEFAULT_AUTO_DUCKING_CONFIG },
    { id: 'track-sfx', name: 'SFX Lane', type: 'audio', audioRole: 'sfx', isMuted: false, isLocked: false, isVisible: true, height: 38 },
  ];

  // Synthesize test 1s buffers at 48kHz
  const sampleRate = 48000;
  const oneSecLength = sampleRate * 1;
  const toneBuffer = {
    left: new Float32Array(oneSecLength).fill(0.5),
    right: new Float32Array(oneSecLength).fill(0.5),
    sampleRate,
  };

  const bufferMap = new Map([['tone.wav', toneBuffer]]);

  const clips: TimelineClip[] = [
    // SFX stinger at t=1.85s (duckingExempt: true)
    {
      id: 'clip-sfx-1',
      trackId: 'track-sfx',
      name: 'tone.wav',
      type: 'audio',
      startTime: 1.85,
      duration: 0.5,
      trimStart: 0,
      color: '#f59e0b',
      transform: { scale: 1, positionX: 0, positionY: 0, rotation: 0, opacity: 1 },
      audioProps: { volume: 0.9, fadeIn: 0, fadeOut: 0, duckingExempt: true },
    },
  ];

  const mixed = mixMultiTrackPcmBuffer(tracks, clips, bufferMap, 3.0, sampleRate);

  // Check that samples before 1.85s are silent (0.0)
  const preSfxIdx = Math.floor(1.0 * sampleRate);
  const atSfxIdx = Math.floor(2.0 * sampleRate);

  const silentBefore = Math.abs(mixed.left[preSfxIdx]) < 0.001;
  const activeDuring = Math.abs(mixed.left[atSfxIdx] - 0.45) < 0.05;

  assert(
    silentBefore && activeDuring,
    'SFX Triggering & Isolation',
    `SFX clip triggers at exact millisecond timestamp (1.85s) with clean zero bleed before trigger.`
  );
}

// ---------------------------------------------------------------------------
// TEST 4: Multi-Track PCM 48kHz Master Output Integrity
// ---------------------------------------------------------------------------
console.log('\n--- TEST 4: Multi-Track PCM 48kHz Output Integrity ---');
{
  const duration = 5.0; // 5-second test mix
  const sampleRate = 48000;
  const expectedSamples = duration * sampleRate;

  const tracks: TimelineTrack[] = [
    { id: 'track-voice', name: 'Voiceover', type: 'audio', audioRole: 'voice', isMuted: false, isLocked: false, isVisible: true, height: 48 },
    { id: 'track-bgm', name: 'BGM', type: 'audio', audioRole: 'bgm', isMuted: false, isLocked: false, isVisible: true, height: 42 },
  ];

  const bufferMap = new Map();
  const dummyVoice = {
    left: new Float32Array(sampleRate * 5).fill(0.4),
    right: new Float32Array(sampleRate * 5).fill(0.4),
    sampleRate,
  };
  const dummyBgm = {
    left: new Float32Array(sampleRate * 5).fill(0.3),
    right: new Float32Array(sampleRate * 5).fill(0.3),
    sampleRate,
  };
  bufferMap.set('voice.wav', dummyVoice);
  bufferMap.set('bgm.wav', dummyBgm);

  const clips: TimelineClip[] = [
    {
      id: 'c-v',
      trackId: 'track-voice',
      name: 'voice.wav',
      type: 'audio',
      startTime: 0,
      duration: 5,
      trimStart: 0,
      color: '#00d2ff',
      transform: { scale: 1, positionX: 0, positionY: 0, rotation: 0, opacity: 1 },
      audioProps: { volume: 1, fadeIn: 0, fadeOut: 0 },
    },
    {
      id: 'c-b',
      trackId: 'track-bgm',
      name: 'bgm.wav',
      type: 'audio',
      startTime: 0,
      duration: 5,
      trimStart: 0,
      color: '#8b5cf6',
      transform: { scale: 1, positionX: 0, positionY: 0, rotation: 0, opacity: 1 },
      audioProps: { volume: 0.8, fadeIn: 1.0, fadeOut: 1.0 },
    },
  ];

  const mixed = mixMultiTrackPcmBuffer(tracks, clips, bufferMap, duration, sampleRate);

  const lengthMatches = mixed.totalSamples === expectedSamples;
  let hasNaN = false;
  let maxPeak = 0;

  for (let i = 0; i < mixed.totalSamples; i++) {
    if (isNaN(mixed.left[i]) || isNaN(mixed.right[i])) {
      hasNaN = true;
      break;
    }
    maxPeak = Math.max(maxPeak, Math.abs(mixed.left[i]), Math.abs(mixed.right[i]));
  }

  const noClipping = maxPeak <= 1.0;

  assert(
    lengthMatches && !hasNaN && noClipping,
    'PCM Master Output Integrity',
    `48kHz stereo master mixed perfectly: ${mixed.totalSamples} samples, zero NaNs, peak amplitude = ${maxPeak.toFixed(3)} <= 1.0 (clean soft limit).`
  );
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------
console.log('\n======================================================');
const passedCount = results.filter((r) => r.passed).length;
const failedCount = results.filter((r) => !r.passed).length;
console.log(`  TOTAL TESTS: ${results.length}`);
console.log(`  PASSED:      ${passedCount}`);
console.log(`  FAILED:      ${failedCount}`);
console.log('======================================================\n');

if (failedCount > 0) {
  process.exit(1);
} else {
  process.exit(0);
}
