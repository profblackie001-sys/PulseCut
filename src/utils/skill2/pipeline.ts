import { snapCutsToBeats, type BeatSnapOptions } from './beats.ts';
import { disclosureReport } from './disclosure.ts';
import { suggestFlowPrompt } from './lines.ts';
import {
  chooseShot,
  createSelectionState,
  validateSequence,
} from './matching.ts';
import type {
  CandidateOption,
  ChosenShot,
  ClipAsset,
  ClipScene,
  LineMatches,
  MatchSelectionOptions,
  Skill2Plan,
  UnfilledLine,
  VoiceoverLine,
} from './types.ts';

export interface BuildSkill2PlanInput {
  lines: VoiceoverLine[];
  assets: ClipAsset[];
  matches: LineMatches[];
  beats?: number[];
  options?: MatchSelectionOptions & BeatSnapOptions;
}

/**
 * Deterministic Skill 2 plan builder.
 * Turns voiceover lines, analyzed clip assets, and match candidates into a validated,
 * reviewable Skill2Plan without ever touching the timeline.
 */
export function buildSkill2Plan(input: BuildSkill2PlanInput): Skill2Plan {
  const lines = Array.isArray(input.lines) ? input.lines : [];
  const assets = Array.isArray(input.assets) ? input.assets : [];
  const matches = Array.isArray(input.matches) ? input.matches : [];
  const beats = Array.isArray(input.beats) ? input.beats : [];

  const assetsById = new Map<string, ClipAsset>();
  const scenesById = new Map<string, { scene: ClipScene; asset: ClipAsset }>();
  for (const asset of assets) {
    assetsById.set(asset.id, asset);
    for (const scene of asset.scenes) {
      scenesById.set(scene.sceneId, { scene, asset });
    }
  }

  const matchesByLineId = new Map<string, LineMatches>();
  for (const m of matches) {
    matchesByLineId.set(m.lineId, m);
  }

  let state = createSelectionState();
  const initialShots: ChosenShot[] = [];
  const unfilledLines: UnfilledLine[] = [];

  for (const line of lines) {
    const lineMatch = matchesByLineId.get(line.id);
    const rawCandidates = lineMatch?.candidates ?? [];

    const optionsList: CandidateOption[] = [];
    for (const cand of rawCandidates) {
      const found = scenesById.get(cand.sceneId);
      if (!found) continue; // Drop unknown scene ids
      optionsList.push({
        sceneId: cand.sceneId,
        assetId: found.asset.id,
        scene: found.scene,
        asset: found.asset,
        score: Math.max(0, Math.min(1, cand.score)),
        reason: cand.reason,
        confidence: cand.confidence,
      });
    }

    const chosen = chooseShot(line, optionsList, state, input.options);
    state = chosen.nextState;

    if (chosen.shot) {
      initialShots.push(chosen.shot);
    } else {
      unfilledLines.push({
        lineId: line.id,
        lineIndex: line.index,
        lineText: line.text,
        timelineStart: line.start,
        timelineEnd: line.end,
        duration: line.duration,
        needsFootage: true,
        flowPromptSuggestion: suggestFlowPrompt(line.text, {
          durationSec: Math.min(6, Math.max(4, Math.round(line.duration))),
        }),
        reason: chosen.reasonIfEmpty || 'No matching clip available.',
        alternatives: optionsList,
      });
    }
  }

  let finalShots = initialShots;
  const beatWarnings: string[] = [];

  if (beats.length > 0 && initialShots.length > 1) {
    const snapped = snapCutsToBeats(initialShots, beats, assetsById, input.options);
    finalShots = snapped.shots;
    beatWarnings.push(...snapped.unappliedWarnings);
  }

  const sequenceViolations = validateSequence(finalShots, input.options);
  const violations = [...sequenceViolations, ...beatWarnings];

  const usedAssetIds = new Set<string>();
  for (const s of finalShots) {
    usedAssetIds.add(s.assetId);
    if (s.secondaryAssetId) usedAssetIds.add(s.secondaryAssetId);
  }
  const usedAssets = assets.filter((a) => usedAssetIds.has(a.id));
  const disclosure = disclosureReport(usedAssets.length > 0 ? usedAssets : assets);

  const highConfidenceCount = finalShots.filter((s) => s.confidence === 'high').length;
  const mediumConfidenceCount = finalShots.filter((s) => s.confidence === 'medium').length;
  const lowConfidenceCount = finalShots.filter((s) => s.confidence === 'low').length;
  const beatSnappedCount = finalShots.filter((s) => s.beatSnapped).length;
  const totalDurationSec =
    lines.length > 0
      ? Math.round(lines[lines.length - 1].end * 1000) / 1000
      : 0;

  return {
    shots: finalShots,
    unfilledLines,
    violations,
    disclosure,
    summary: {
      totalLines: lines.length,
      filledLines: finalShots.length,
      unfilledCount: unfilledLines.length,
      highConfidenceCount,
      mediumConfidenceCount,
      lowConfidenceCount,
      beatSnappedCount,
      totalDurationSec,
    },
  };
}
