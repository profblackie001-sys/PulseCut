import { fitShot } from '../utils/skill2/fit';
import { chooseShot, validateSequence } from '../utils/skill2/matching';
import { snapCutsToBeats } from '../utils/skill2/beats';
import { cuesToLines } from '../utils/skill2/lines';
import { validateAnalysis } from '../utils/skill2/analysis';
import { disclosureReport } from '../utils/skill2/disclosure';
import type { CandidateOption, VoiceoverLine } from '../utils/skill2/types';

function assert(condition: boolean, message: string) {
  if (!condition) {
    console.error(`❌ FAILED: ${message}`);
    process.exit(1);
  }
  console.log(`✅ PASS: ${message}`);
}

const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;

console.log('--- SKILL 2: fit rules ---');
{
  const longScene = fitShot(3, 5);
  assert(longScene.action === 'trim' && near(longScene.trimStart, 0.3) && longScene.speed === 1, 'Long scene trims with 0.3 s lead-in');

  const tight = fitShot(5, 5);
  assert(tight.action === 'trim' && tight.trimStart === 0, 'Exact-length scene needs no trim');

  const slower = fitShot(5, 4.5);
  assert(slower.action === 'speed' && near(slower.speed, 0.9), 'Slightly short scene slows to 0.9x');

  const freeze = fitShot(2, 1.5);
  assert(freeze.action === 'freeze' && near(freeze.freezeSeconds, 0.5), 'Ratio below 0.8 with small deficit freezes last frame');

  const tooShort = fitShot(5, 3.5);
  assert(tooShort.action === 'needs_more_footage', 'Deficit beyond freeze limit asks for more footage');

  const edge = fitShot(5, 4);
  assert(edge.action === 'speed' && near(edge.speed, 0.8), 'Exactly 0.8x is accepted');

  let threw = false;
  try { fitShot(0, 4); } catch { threw = true; }
  assert(threw, 'Zero line duration is rejected');
}

console.log('\n--- SKILL 2: matching rules ---');
{
  const line: VoiceoverLine = { id: 'line-001', text: 'x', start: 0, end: 5 };
  const opts: CandidateOption[] = [
    { sceneId: 'a-s01', assetId: 'A', sceneDuration: 6, score: 0.95, reason: 'best', confidence: 'high' },
    { sceneId: 'b-s01', assetId: 'B', sceneDuration: 6, score: 0.8, reason: 'second', confidence: 'medium' },
    { sceneId: 'c-s01', assetId: 'C', sceneDuration: 2, score: 0.99, reason: 'too short', confidence: 'high' },
  ];

  const first = chooseShot(line, opts, { usage: {} });
  assert(first?.assetId === 'A', 'Highest feasible score wins');

  const afterA = chooseShot(line, opts, { previousAssetId: 'A', usage: {} });
  assert(afterA?.assetId === 'B', 'Same asset is not used on consecutive lines');

  const capped = chooseShot(line, opts, { usage: { A: 2 } });
  assert(capped?.assetId === 'B', 'Asset at the use cap is skipped');

  const none = chooseShot(line, [opts[2]], { usage: {} });
  assert(none === null, 'No feasible candidate returns null');

  const seq = validateSequence([
    { lineId: 'l1', assetId: 'A' },
    { lineId: 'l2', assetId: 'A' },
    { lineId: 'l3', assetId: 'A' },
  ]);
  assert(seq.some((p) => p.includes('same asset')), 'Validator flags consecutive reuse');
  assert(seq.some((p) => p.includes('more than 2')), 'Validator flags over-use');
}

console.log('\n--- SKILL 2: beat snapping ---');
{
  const out = snapCutsToBeats([1.0, 2.5, 4.0], [0.9, 2.6, 6.0], 0.15, 0.5);
  assert(out[0].snapped && near(out[0].time, 0.9), 'Cut snaps to a beat within tolerance');
  assert(out[1].snapped && near(out[1].time, 2.6), 'Second cut snaps to its nearest beat');
  assert(!out[2].snapped && near(out[2].time, 4.0), 'Cut with no beat in tolerance keeps voiceover time');

  const gap = snapCutsToBeats([1.0, 1.1], [1.0, 1.05], 0.15, 0.5);
  assert(gap[0].snapped && !gap[1].snapped && near(gap[1].time, 1.1), 'Snapping respects the minimum gap');
}

console.log('\n--- SKILL 2: lines from SRT cues ---');
{
  const lines = cuesToLines([
    { id: 2, start: 3.0, end: 5.0, text: ' second ' },
    { id: 1, start: 0.0, end: 2.5, text: 'first' },
    { id: 3, start: 6.0, end: 5.5, text: 'bad' },
  ]);
  assert(lines.length === 2, 'Cues with end before start are dropped');
  assert(lines[0].id === 'line-001' && lines[0].text === 'first', 'Lines are sorted by start time and trimmed');
}

console.log('\n--- SKILL 2: analysis validation ---');
{
  const good = {
    scenes: [
      { start: 0, end: 2.5, shotType: 'wide', subjects: ['cafe'], actions: ['pouring'], setting: 'cafe', mood: 'warm', camera: 'static', onScreenText: '', qualityFlags: ['none'], usable: true, summary: 'Coffee being poured.' },
      { start: 2.5, end: 5, shotType: 'close', subjects: [], actions: [], setting: 'cafe', mood: 'warm', camera: 'pan', onScreenText: '', qualityFlags: ['blur'], usable: false, summary: 'Blurry cup.' },
    ],
    realisticPeoplePlacesEvents: false,
  };
  const ok = validateAnalysis(good, 'clip1', 'h1', 5, false);
  assert(ok.ok && ok.asset?.scenes.length === 2 && ok.asset.scenes[0].id === 'clip1-s01', 'Valid analysis is accepted with stable scene IDs');

  const past = validateAnalysis({ ...good, scenes: [{ ...good.scenes[0], end: 9 }] }, 'clip1', 'h1', 5, false);
  assert(!past.ok && past.errors.some((e) => e.includes('past the asset length')), 'Scene past the clip length is rejected');

  const overlap = validateAnalysis({ ...good, scenes: [good.scenes[0], { ...good.scenes[1], start: 2.0 }] }, 'clip1', 'h1', 5, false);
  assert(!overlap.ok && overlap.errors.some((e) => e.includes('overlaps')), 'Overlapping scenes are rejected');

  const badEnum = validateAnalysis({ ...good, scenes: [{ ...good.scenes[0], shotType: 'drone' }] }, 'clip1', 'h1', 5, false);
  assert(!badEnum.ok, 'Unknown shot type is rejected by the schema');
}

console.log('\n--- SKILL 2: disclosure report ---');
{
  const report = disclosureReport(
    [{ id: 'a', hash: 'h', durationSec: 5, hasAudio: false, isStill: false, realisticPeoplePlacesEvents: true, scenes: [] }],
    {}
  );
  assert(report.status === 'yes' && report.reasons.length === 1, 'Realistic flagged asset produces a yes result');
  const clean = disclosureReport([], {});
  assert(clean.status === 'check', 'No flags produces a check result, not a no');
}

console.log('\nAll Skill 2 tests passed.');
