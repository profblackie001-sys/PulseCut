/**
 * Human-Like End-to-End Test Suite for the Movie Recap Auto-Editor Skill
 *
 * Simulates a real human editor's journey through:
 * 1. Opening the Movie Recap skill via conversational AI prompts & UI triggers
 * 2. Exploring presets ("Sci-Fi Cyberpunk Thriller", "Post-Apocalyptic Survival")
 * 3. Uploading a full movie & auto-segmenting narrative beats across movie duration
 * 4. Editing scene beats, making human mistakes (invalid cut times, long narration), and validating contract
 * 5. Generating `recap_contract.json` & `auto_editor.py` in both 16:9 and 9:16 formats
 * 6. Assembling the Movie Recap directly into the Multi-Track Video Editor Timeline
 * 7. Verifying playback readiness: video URLs, thumbnails, animated Ken Burns keyframes, VO/BGM ducking, and SRT captions
 */

import { evaluateAiAssistantMessage } from '../utils/aiAssistantEngine';
import {
  DEFAULT_RECAP_PRESETS,
  DEFAULT_RECAP_SAMPLE_VIDEO_URL,
  RecapAssetConfig,
  RecapSceneBeat,
  buildRecapContract,
  validateRecapContract,
  generatePythonAutoEditorScript,
  convertRecapToTimelineClips,
} from '../utils/recapContractEngine';
import { evaluateKeyframeValue } from '../utils/keyframeEngine';

let passed = 0;
let failed = 0;

function assert(condition: boolean, testName: string, details = '') {
  if (condition) {
    passed++;
    console.log(`  ✅ PASS: ${testName}`);
  } else {
    failed++;
    console.error(`  ❌ FAIL: ${testName}${details ? ` — ${details}` : ''}`);
  }
}

console.log('================================================================');
console.log('🎬 HUMAN-LIKE END-TO-END TEST: MOVIE RECAP SKILL');
console.log('================================================================\n');

// ============================================================================
// PHASE 1: Conversational Discovery & Intent Routing
// ============================================================================
console.log('▶ PHASE 1: Human Conversational Discovery & Intent Routing');
{
  const humanPrompts = [
    'I want to make a movie recap video',
    'movie recap',
    'create a movie recap',
    'open auto-editor',
    'can I use the recap skill?',
  ];

  for (const prompt of humanPrompts) {
    const res = evaluateAiAssistantMessage(prompt, { isSkill1Open: false });
    assert(
      res.actionExecuted === 'OPEN_RECAP_ENGINE' && res.showRecapWidget === true,
      `Human prompt "${prompt}" opens Movie Recap Studio widget`,
      `Got action=${res.actionExecuted}, showRecapWidget=${res.showRecapWidget}`
    );
  }
}

// ============================================================================
// PHASE 2: Preset Exploration & Contract Validation
// ============================================================================
console.log('\n▶ PHASE 2: Preset Exploration & Contract Validation');
{
  assert(
    DEFAULT_RECAP_PRESETS.length >= 2,
    'At least 2 built-in Movie Recap storytelling presets exist'
  );

  DEFAULT_RECAP_PRESETS.forEach((preset, idx) => {
    const config: RecapAssetConfig = {
      sourceMovieFilename: preset.movieFile,
      bgmFilename: preset.bgmFile,
      voiceoverFolder: 'voiceover',
      targetFps: 30,
      aspectRatio: '16:9',
      resolutionWidth: 1920,
      resolutionHeight: 1080,
      bgmDuckingDb: -18,
      enableSubtitles: true,
    };

    const contract = buildRecapContract(config, preset.scenes, preset.name);
    const validation = validateRecapContract(contract);

    assert(
      validation.isValid && validation.errors.length === 0,
      `Preset #${idx + 1} ("${preset.name}") passes contract validation with 0 errors`,
      `Errors: ${validation.errors.join(', ')}`
    );
    assert(
      validation.stats.totalScenes === preset.scenes.length,
      `Preset #${idx + 1} reports accurate scene count (${validation.stats.totalScenes} scenes)`
    );
    assert(
      validation.stats.totalVideoDurationSec > 20,
      `Preset #${idx + 1} computes realistic total video duration (${validation.stats.totalVideoDurationSec}s)`
    );
  });
}

// ============================================================================
// PHASE 3: Human Editing, Edge Cases & Error Recovery
// ============================================================================
console.log('\n▶ PHASE 3: Human Editing, Mistakes & Validation Safety Checks');
{
  const baseConfig: RecapAssetConfig = {
    sourceMovieFilename: 'alien_outpost_full_movie.mp4',
    bgmFilename: 'dark_synth_pulse.mp3',
    voiceoverFolder: 'voiceover',
    targetFps: 30,
    aspectRatio: '16:9',
    resolutionWidth: 1920,
    resolutionHeight: 1080,
    bgmDuckingDb: -18,
    enableSubtitles: true,
  };

  // Human mistake 1: Setting Out-point earlier than In-point (e.g. In: 50s, Out: 42s)
  const badScenes: RecapSceneBeat[] = [
    {
      id: 'scene_01',
      beatTitle: 'Broken Cut Beat',
      inSec: 50.0,
      outSec: 42.0,
      narrationText: 'Short narration.',
      voAudioFile: 'vo_01.mp3',
      motion: 'zoom_in',
      paddingSec: 0.3,
    },
    // Human mistake 2: Negative In-point
    {
      id: 'scene_02',
      beatTitle: 'Negative In-Point Beat',
      inSec: -4.5,
      outSec: 5.0,
      narrationText: 'Another line.',
      voAudioFile: 'vo_02.mp3',
      motion: 'pan_left',
      paddingSec: 0.2,
    },
  ];

  const badContract = buildRecapContract(baseConfig, badScenes);
  const badValidation = validateRecapContract(badContract);

  assert(
    !badValidation.isValid && badValidation.errors.length === 2,
    'Validator catches inverted cut points (Out <= In) and negative In-points',
    `Got isValid=${badValidation.isValid}, errors=${badValidation.errors.length}`
  );

  // Human mistake 3: Writing a 35-word narration for a 3-second video cut (triggers freeze-frame warning)
  const longNarrationScene: RecapSceneBeat[] = [
    {
      id: 'scene_01',
      beatTitle: 'Overlong Narration Beat',
      inSec: 10.0,
      outSec: 13.0, // only 3.0s video clip
      narrationText:
        'When the crew opened the sealed airlock on Europa, they discovered an ancient subterranean reactor that had been broadcasting a distress signal across the galaxy for over four thousand years.',
      voAudioFile: 'vo_scene_01.mp3',
      motion: 'slow_push',
      paddingSec: 0.3,
    },
  ];

  const warnContract = buildRecapContract(baseConfig, longNarrationScene);
  const warnValidation = validateRecapContract(warnContract);

  assert(
    warnValidation.isValid && warnValidation.warnings.length > 0,
    'Validator flags narration overflow warning when speech duration exceeds video clip duration',
    `Warnings: ${warnValidation.warnings.join('; ')}`
  );
}

// ============================================================================
// PHASE 4: Contract JSON & Standalone Python Auto-Editor Script Generation
// ============================================================================
console.log('\n▶ PHASE 4: Contract JSON & Python Auto-Editor Runner Generation (16:9 & 9:16)');
{
  const preset = DEFAULT_RECAP_PRESETS[0];

  // Test 16:9 Landscape & 9:16 Vertical Shorts
  for (const ratio of ['16:9', '9:16'] as const) {
    const config: RecapAssetConfig = {
      sourceMovieFilename: preset.movieFile,
      bgmFilename: preset.bgmFile,
      voiceoverFolder: 'voiceover',
      targetFps: 60,
      aspectRatio: ratio,
      resolutionWidth: ratio === '16:9' ? 1920 : 1080,
      resolutionHeight: ratio === '16:9' ? 1080 : 1920,
      bgmDuckingDb: -18,
      enableSubtitles: true,
    };

    const contract = buildRecapContract(config, preset.scenes);
    const script = generatePythonAutoEditorScript(contract);

    assert(
      script.includes('#!/usr/bin/env python3') && script.includes('def get_video_motion_filter'),
      `Generated Python script (${ratio}) contains executable header and Ken Burns motion filter`
    );
    assert(
      script.includes('tpad=stop_mode=clone:stop_duration='),
      `Generated Python script (${ratio}) includes FFmpeg tpad freeze-frame extension for long voiceovers`
    );
    assert(
      script.includes('sidechaincompress=threshold='),
      `Generated Python script (${ratio}) includes FFmpeg sidechaincompress audio ducking filter`
    );
    assert(
      script.includes(preset.movieFile) && script.includes(preset.bgmFile),
      `Generated Python script (${ratio}) embeds user's exact movie and BGM filenames`
    );
  }
}

// ============================================================================
// PHASE 5: Direct Timeline Assembly & Real-Time Playback Readiness
// ============================================================================
console.log('\n▶ PHASE 5: Direct Timeline Assembly & Playback Readiness');
{
  const preset = DEFAULT_RECAP_PRESETS[0];
  const config: RecapAssetConfig = {
    sourceMovieFilename: preset.movieFile,
    bgmFilename: preset.bgmFile,
    voiceoverFolder: 'voiceover',
    targetFps: 30,
    aspectRatio: '16:9',
    resolutionWidth: 1920,
    resolutionHeight: 1080,
    bgmDuckingDb: -18,
    enableSubtitles: true,
  };

  const contract = buildRecapContract(config, preset.scenes);
  // Simulate human clicking "Assemble directly into Video Editor Timeline" without uploading a file
  const { clips, srtCues } = convertRecapToTimelineClips(contract);

  const videoClips = clips.filter((c) => c.trackId === 'track-video');
  const voClips = clips.filter((c) => c.trackId === 'track-audio-voice');
  const textClips = clips.filter((c) => c.trackId === 'track-text');
  const bgmClips = clips.filter((c) => c.trackId === 'track-audio-bgm');

  assert(
    videoClips.length === preset.scenes.length,
    `Assembled ${videoClips.length} video cuts onto track-video`
  );
  assert(
    voClips.length === preset.scenes.length,
    `Assembled ${voClips.length} voiceover clips onto track-audio-voice`
  );
  assert(
    textClips.length === preset.scenes.length && srtCues.length === preset.scenes.length,
    `Assembled ${textClips.length} subtitle clips onto track-text and ${srtCues.length} SRT cues`
  );
  assert(
    bgmClips.length === 1,
    'Assembled 1 continuous BGM clip spanning the entire recap duration onto track-audio-bgm'
  );

  // Verify zero gaps / continuity across assembled video clips
  let expectedStart = 0;
  let allContinuous = true;
  for (const vc of videoClips) {
    if (Math.abs(vc.startTime - expectedStart) > 0.01) {
      allContinuous = false;
    }
    expectedStart = Number((vc.startTime + vc.duration).toFixed(2));
  }
  assert(
    allContinuous,
    `All ${videoClips.length} video cuts are seamlessly sequential with 0.00s timeline gaps (Total: ${expectedStart}s)`
  );

  // Verify every video clip has a valid playable mediaUrl (fallback when no file uploaded) and thumbnail
  const allHaveMediaAndThumb = videoClips.every(
    (vc) =>
      vc.mediaUrl === DEFAULT_RECAP_SAMPLE_VIDEO_URL &&
      Boolean(vc.thumbnailUrl && vc.thumbnailUrl.startsWith('data:image/svg+xml'))
  );
  assert(
    allHaveMediaAndThumb,
    'Every assembled video clip has a valid playable MP4 URL and SVG filmstrip thumbnail'
  );

  // Verify Ken Burns keyframes actually animate over time!
  const firstClip = videoClips[0]; // zoom_in
  const scaleStart = evaluateKeyframeValue(firstClip.keyframes, 'scale', 0, firstClip.transform.scale);
  const scaleEnd = evaluateKeyframeValue(
    firstClip.keyframes,
    'scale',
    firstClip.duration,
    firstClip.transform.scale
  );
  assert(
    scaleStart === 1.0 && scaleEnd > 1.2,
    `Camera motion keyframes animate dynamically during playback (Scene 1 zoom_in: ${scaleStart.toFixed(2)}x -> ${scaleEnd.toFixed(2)}x)`
  );

  // Verify VO and BGM clips have playable audio URLs and proper ducking flags
  const voReady = voClips.every(
    (vo) =>
      Boolean(vo.mediaUrl && (vo.mediaUrl.startsWith('data:audio/wav') || vo.mediaUrl.startsWith('blob:'))) &&
      vo.audioProps.duckingExempt === true
  );
  const bgmReady =
    bgmClips.length === 1 &&
    Boolean(bgmClips[0].mediaUrl && bgmClips[0].mediaUrl.startsWith('data:audio/wav')) &&
    bgmClips[0].audioProps.duckingExempt === false &&
    Math.abs(bgmClips[0].duration - expectedStart) < 0.05;

  assert(
    voReady && bgmReady,
    'Voiceover clips (duckingExempt=true) and BGM track (duckingExempt=false) have valid playable WAV audio URLs'
  );
}

console.log('\n================================================================');
console.log(`🏁 TEST SUMMARY: ${passed} passed, ${failed} failed`);
console.log('================================================================');

if (failed > 0) {
  process.exit(1);
}
