import assert from 'node:assert/strict';
import { parseSrt } from '../utils/srtParser.ts';
import { cuesToLines, suggestFlowPrompt } from '../utils/skill2/lines.ts';
import { fitShot } from '../utils/skill2/fit.ts';
import { chooseShot, createSelectionState, validateSequence } from '../utils/skill2/matching.ts';
import { snapCutsToBeats } from '../utils/skill2/beats.ts';
import { validateAnalysis } from '../utils/skill2/analysis.ts';
import { disclosureReport } from '../utils/skill2/disclosure.ts';
import { buildSkill2Plan } from '../utils/skill2/pipeline.ts';
import { planToTimelineClips } from '../utils/skill2/applyPlan.ts';
import type { ClipAsset, LineMatches } from '../utils/skill2/types.ts';

function makeAsset(
  id: string,
  durationSec: number,
  opts?: { isStill?: boolean; hasAudio?: boolean; realistic?: boolean; shotType?: 'wide' | 'medium' | 'close' }
): ClipAsset {
  return {
    id,
    hash: `hash-${id}`,
    name: `${id}.${opts?.isStill ? 'jpg' : 'mp4'}`,
    durationSec,
    hasAudio: opts?.hasAudio ?? false,
    isStill: opts?.isStill ?? false,
    realisticPeoplePlacesEvents: opts?.realistic ?? false,
    scenes: [
      {
        sceneId: `${id}::scene_1`,
        assetId: id,
        start: 0,
        end: durationSec,
        shotType: opts?.shotType ?? 'medium',
        subjects: ['subject'],
        actions: ['action'],
        setting: 'studio',
        mood: 'focused',
        camera: 'dolly',
        onScreenText: '',
        qualityFlags: ['none'],
        usable: true,
        summary: `Shot from ${id}`,
      },
    ],
  };
}

// 1. cuesToLines from SRT
{
  const srt = `1
00:00:00,000 --> 00:00:03,200
First line of voiceover

2
00:00:03,200 --> 00:00:07,000
Second line of voiceover
`;
  const lines = cuesToLines(parseSrt(srt));
  assert.equal(lines.length, 2);
  assert.equal(lines[0].start, 0);
  assert.equal(lines[0].end, 3.2);
  assert.equal(lines[1].duration, 3.8);
}

// 2. fitShot rules (trim, speed, freeze, chain, hold_still)
{
  const trimmed = fitShot(3.0, 5.0);
  assert.equal(trimmed.action, 'trim');
  assert.equal(trimmed.trimStart, 0.3);
  assert.equal(trimmed.speed, 1.0);

  const sped = fitShot(5.0, 4.3); // speed = 4.3 / 5.0 = 0.86
  assert.equal(sped.action, 'speed');
  assert.ok(sped.speed >= 0.8 && sped.speed <= 1.2);
  assert.equal(sped.freezeSeconds, 0);

  const frozen = fitShot(5.8, 4.5); // 4.5 / 0.8 = 5.625, gap = 0.175 <= 1.0
  assert.equal(frozen.action, 'freeze');
  assert.ok(frozen.freezeSeconds > 0 && frozen.freezeSeconds <= 1.0);

  const rawFrozen = fitShot(4.8, 4.0); // ratio 0.833 -> speed
  assert.equal(rawFrozen.action, 'speed');

  const needsChain = fitShot(9.0, 4.0); // 4.0 / 0.8 = 5.0 -> gap 4.0 > 1.0
  assert.equal(needsChain.action, 'chain');
  assert.equal(needsChain.needsMoreFootage, true);

  const still = fitShot(6.0, 5.0, { isStill: true });
  assert.equal(still.action, 'hold_still');
  assert.equal(still.coveredSeconds, 6.0);
}

// 3. validateAnalysis strict timestamp & enum checks
{
  const valid = validateAnalysis(
    {
      realisticPeoplePlacesEvents: true,
      scenes: [
        {
          start: 0,
          end: 4.5,
          shotType: 'wide',
          subjects: ['street'],
          actions: ['walking'],
          setting: 'city',
          mood: 'tense',
          camera: 'pan',
          onScreenText: '',
          qualityFlags: ['none'],
          usable: true,
          summary: 'Wide city shot at dusk.',
        },
      ],
    },
    { assetId: 'clipA', hash: 'abc', durationSec: 5.0, hasAudio: false, isStill: false }
  );
  assert.equal(valid.ok, true);

  const overDuration = validateAnalysis(
    {
      realisticPeoplePlacesEvents: false,
      scenes: [
        {
          start: 0,
          end: 9.5,
          shotType: 'wide',
          camera: 'static',
          qualityFlags: ['none'],
          usable: true,
          summary: 'Exceeds duration.',
        },
      ],
    },
    { assetId: 'clipB', hash: 'def', durationSec: 4.0, hasAudio: false, isStill: false }
  );
  assert.equal(overDuration.ok, false);
}

// 4. disclosureReport
{
  const yesReport = disclosureReport([makeAsset('a1', 5, { realistic: true })]);
  assert.equal(yesReport.likelyRequired, 'yes');
  assert.deepEqual(yesReport.flaggedAssetIds, ['a1']);

  const noReport = disclosureReport([makeAsset('a2', 5, { realistic: false })]);
  assert.equal(noReport.likelyRequired, 'no');
}

// 5. Pipeline: empty, unfilled line + Flow prompt, no-consecutive-reuse, beat snap accept & reject
{
  const emptyPlan = buildSkill2Plan({ lines: [], assets: [], matches: [] });
  assert.equal(emptyPlan.shots.length, 0);
  assert.equal(emptyPlan.unfilledLines.length, 0);

  const a1 = makeAsset('clip-1', 5.0, { shotType: 'wide' });
  const a2 = makeAsset('clip-2', 5.0, { shotType: 'close' });
  const lines = cuesToLines([
    { id: 1, start: 0, end: 3.0, text: 'Opening city skyline' },
    { id: 2, start: 3.0, end: 6.0, text: 'Founder reacts to alert' },
    { id: 3, start: 6.0, end: 9.0, text: 'Missing shot with no candidates' },
  ]);

  const matches: LineMatches[] = [
    {
      lineId: lines[0].id,
      candidates: [
        { sceneId: 'clip-1::scene_1', score: 0.95, reason: 'Matches skyline', confidence: 'high' },
      ],
    },
    {
      lineId: lines[1].id,
      candidates: [
        // clip-1 has higher score, but must NOT repeat consecutively
        { sceneId: 'clip-1::scene_1', score: 0.99, reason: 'Best overall', confidence: 'high' },
        { sceneId: 'clip-2::scene_1', score: 0.85, reason: 'Founder reaction', confidence: 'medium' },
      ],
    },
    {
      lineId: lines[2].id,
      candidates: [{ sceneId: 'nonexistent::scene_1', score: 0.9, reason: 'Bad id', confidence: 'high' }],
    },
  ];

  // Beat at 3.10s is within 150ms of 3.00s and keeps both shots as 'trim' -> ACCEPTED
  const plan = buildSkill2Plan({
    lines,
    assets: [a1, a2],
    matches,
    beats: [3.1],
  });

  assert.equal(plan.shots.length, 2);
  assert.equal(plan.shots[0].assetId, 'clip-1');
  assert.equal(plan.shots[1].assetId, 'clip-2', 'Consecutive asset reuse must be blocked');
  assert.equal(plan.shots[1].beatSnapped, true, 'Beat within ±150ms that preserves trim must snap');
  assert.equal(plan.shots[1].timelineStart, 3.1);
  assert.equal(plan.unfilledLines.length, 1);
  assert.equal(plan.unfilledLines[0].needsFootage, true);
  assert.ok(plan.unfilledLines[0].flowPromptSuggestion.length > 10);

  // Beat snap rejection: cut at 4.00s with beat at 4.12s -> shot 1 has duration 4.0s and scene is 4.0s
  // Moving cut to 4.12s changes shot 1 from 'trim' (S >= L) to 'speed' (S < L), so snap MUST be rejected.
  const tightAsset1 = makeAsset('tight-1', 4.0);
  const tightAsset2 = makeAsset('tight-2', 6.0);
  const tightLines = cuesToLines([
    { id: 1, start: 0, end: 4.0, text: 'Tight four second line' },
    { id: 2, start: 4.0, end: 7.0, text: 'Second line' },
  ]);
  const tightMatches: LineMatches[] = [
    {
      lineId: tightLines[0].id,
      candidates: [{ sceneId: 'tight-1::scene_1', score: 0.9, reason: 'Exact fit', confidence: 'high' }],
    },
    {
      lineId: tightLines[1].id,
      candidates: [{ sceneId: 'tight-2::scene_1', score: 0.9, reason: 'Followup', confidence: 'high' }],
    },
  ];

  const rejectedSnapPlan = buildSkill2Plan({
    lines: tightLines,
    assets: [tightAsset1, tightAsset2],
    matches: tightMatches,
    beats: [4.12],
  });
  assert.equal(rejectedSnapPlan.shots[1].beatSnapped, false, 'Snap that changes fit action must be rejected');
  assert.equal(rejectedSnapPlan.shots[1].timelineStart, 4.0);
}

// 6. applyPlan mapping (trim, speed, freeze, still, silent clips)
{
  const trimClipAsset = makeAsset('a-trim', 5.0, { hasAudio: true });
  const speedClipAsset = makeAsset('a-speed', 4.3, { hasAudio: false });
  const freezeClipAsset = makeAsset('a-freeze', 4.5, { hasAudio: false });
  const stillAsset = makeAsset('a-still', 5.0, { isStill: true, hasAudio: false });

  const lines = cuesToLines([
    { id: 1, start: 0, end: 3.0, text: 'Trim line' },
    { id: 2, start: 3.0, end: 8.0, text: 'Speed line' },
    { id: 3, start: 8.0, end: 13.8, text: 'Freeze line' },
    { id: 4, start: 13.8, end: 18.8, text: 'Still line' },
  ]);

  const plan = buildSkill2Plan({
    lines,
    assets: [trimClipAsset, speedClipAsset, freezeClipAsset, stillAsset],
    matches: [
      { lineId: lines[0].id, candidates: [{ sceneId: 'a-trim::scene_1', score: 0.9, reason: 'ok', confidence: 'high' }] },
      { lineId: lines[1].id, candidates: [{ sceneId: 'a-speed::scene_1', score: 0.9, reason: 'ok', confidence: 'high' }] },
      { lineId: lines[2].id, candidates: [{ sceneId: 'a-freeze::scene_1', score: 0.9, reason: 'ok', confidence: 'high' }] },
      { lineId: lines[3].id, candidates: [{ sceneId: 'a-still::scene_1', score: 0.9, reason: 'ok', confidence: 'high' }] },
    ],
  });

  const assetsMap = new Map<string, ClipAsset>([
    [trimClipAsset.id, trimClipAsset],
    [speedClipAsset.id, speedClipAsset],
    [freezeClipAsset.id, freezeClipAsset],
    [stillAsset.id, stillAsset],
  ]);

  const timelineClips = planToTimelineClips(plan, assetsMap, 0, {
    includeCaptions: false,
    muteClipAudio: true,
    mediaUrlByAssetId: { 'a-trim': 'blob:trim', 'a-still': 'blob:still' },
  });

  assert.equal(timelineClips.length, 4);
  assert.equal(timelineClips[0].clipFitAction, 'trimmed');
  assert.equal(timelineClips[0].trimStart, 0.3);
  assert.equal(timelineClips[0].audioProps.volume, 0);

  assert.equal(timelineClips[1].clipFitAction, 'stretched');
  assert.ok((timelineClips[1].speed ?? 1) < 1.0);

  assert.equal(timelineClips[2].clipFitAction, 'freeze-held');
  assert.equal(timelineClips[2].shortClipMode, 'freeze');
  assert.ok((timelineClips[2].freezeSeconds ?? 0) > 0);

  assert.equal(timelineClips[3].type, 'image');
  assert.equal(timelineClips[3].audioProps.isMuted, true);
}

console.log('ALL_SKILL2_CORE_TESTS_PASSED');
