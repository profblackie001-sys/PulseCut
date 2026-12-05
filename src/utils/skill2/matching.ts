import { fitShot } from './fit.ts';
import type {
  CandidateOption,
  ChosenShot,
  MatchSelectionOptions,
  SelectionState,
  ShotType,
  VoiceoverLine,
} from './types.ts';

export function createSelectionState(): SelectionState {
  return {
    previousAssetId: null,
    recentShotTypes: [],
    usageCounts: {},
  };
}

/**
 * Selects the best shot for a voiceover line while enforcing hard and soft rules:
 * Hard rules:
 * - Only usable scenes
 * - Never use the same asset consecutively
 * - Respect maxReusePerAsset (default 2)
 * - Candidate (or chained pair) must cover the line without violating fit limits
 * Soft rules:
 * - Strongly prefer unused assets
 * - Avoid repeating the same shotType 3 times in a row
 */
export function chooseShot(
  line: VoiceoverLine,
  candidates: CandidateOption[],
  state: SelectionState,
  options?: MatchSelectionOptions
): {
  shot: ChosenShot | null;
  nextState: SelectionState;
  reasonIfEmpty?: string;
} {
  const maxReuse = options?.maxReusePerAsset ?? 2;
  const usable = candidates.filter((c) => c.scene.usable);

  if (usable.length === 0) {
    return {
      shot: null,
      nextState: state,
      reasonIfEmpty: 'No usable candidate scenes matched this line.',
    };
  }

  // Hard filter: no consecutive same asset, and respect usage cap
  const eligible = usable.filter((c) => {
    if (c.assetId === state.previousAssetId) return false;
    const count = state.usageCounts[c.assetId] ?? 0;
    if (count >= maxReuse) return false;
    return true;
  });

  if (eligible.length === 0) {
    return {
      shot: null,
      nextState: state,
      reasonIfEmpty: 'All matching scenes violate consecutive-reuse or max-reuse limits.',
    };
  }

  const lastTwoShots = state.recentShotTypes.slice(-2);
  const repetitiveShotType: ShotType | null =
    lastTwoShots.length === 2 && lastTwoShots[0] === lastTwoShots[1]
      ? lastTwoShots[0]
      : null;

  interface ScoredCandidate {
    option: CandidateOption;
    fit: ReturnType<typeof fitShot>;
    secondary?: CandidateOption;
    effectiveScore: number;
  }

  const scored: ScoredCandidate[] = [];

  for (const option of eligible) {
    const sceneDur = Math.max(0.1, option.scene.end - option.scene.start);
    const fit = fitShot(line.duration, sceneDur, {
      ...options,
      isStill: option.asset.isStill,
      sceneStartSec: option.scene.start,
    });

    const usageCount = state.usageCounts[option.assetId] ?? 0;
    const unusedBonus = usageCount === 0 ? 0.15 : -0.05 * usageCount;
    const shotVarietyPenalty =
      repetitiveShotType && option.scene.shotType === repetitiveShotType ? -0.08 : 0;

    if (!fit.needsMoreFootage) {
      const actionBonus =
        fit.action === 'trim' || fit.action === 'hold_still'
          ? 0.05
          : fit.action === 'speed'
          ? 0.02
          : -0.02;
      scored.push({
        option,
        fit,
        effectiveScore: option.score + unusedBonus + shotVarietyPenalty + actionBonus,
      });
      continue;
    }

    // Attempt chaining with a second eligible candidate from a different asset
    const second = eligible.find(
      (other) =>
        other.assetId !== option.assetId &&
        other.sceneId !== option.sceneId &&
        Math.max(0.1, other.scene.end - other.scene.start) /
          (options?.minSpeed ?? 0.8) >=
          fit.remainingGapSeconds
    );

    if (second) {
      scored.push({
        option,
        fit: {
          ...fit,
          action: 'chain',
          coveredSeconds: line.duration,
          remainingGapSeconds: 0,
          needsMoreFootage: false,
          notes: `${fit.notes}; chained with ${second.sceneId}`,
        },
        secondary: second,
        effectiveScore: option.score + unusedBonus + shotVarietyPenalty - 0.12,
      });
    }
  }

  if (scored.length === 0) {
    return {
      shot: null,
      nextState: state,
      reasonIfEmpty: 'Matching scenes are too short to cover this line even with speed/freeze rules.',
    };
  }

  scored.sort((a, b) => b.effectiveScore - a.effectiveScore);
  const winner = scored[0];

  const nextUsageCounts: Record<string, number> = {
    ...state.usageCounts,
    [winner.option.assetId]: (state.usageCounts[winner.option.assetId] ?? 0) + 1,
  };
  if (winner.secondary) {
    nextUsageCounts[winner.secondary.assetId] =
      (nextUsageCounts[winner.secondary.assetId] ?? 0) + 1;
  }

  const nextState: SelectionState = {
    previousAssetId: winner.secondary ? winner.secondary.assetId : winner.option.assetId,
    recentShotTypes: [
      ...state.recentShotTypes.slice(-4),
      winner.option.scene.shotType,
    ],
    usageCounts: nextUsageCounts,
  };

  const shot: ChosenShot = {
    lineId: line.id,
    lineIndex: line.index,
    lineText: line.text,
    assetId: winner.option.assetId,
    sceneId: winner.option.sceneId,
    secondarySceneId: winner.secondary?.sceneId,
    secondaryAssetId: winner.secondary?.assetId,
    timelineStart: line.start,
    timelineEnd: line.end,
    duration: line.duration,
    fit: winner.fit,
    score: winner.option.score,
    reason: winner.option.reason,
    confidence: winner.option.confidence,
    shotType: winner.option.scene.shotType,
    beatSnapped: false,
    snapDeltaSec: 0,
    alternatives: eligible,
  };

  return { shot, nextState };
}

/**
 * Validates sequence-level constraints across chosen shots.
 */
export function validateSequence(
  shots: ChosenShot[],
  options?: { maxReusePerAsset?: number }
): string[] {
  const violations: string[] = [];
  const maxReuse = options?.maxReusePerAsset ?? 2;
  const counts: Record<string, number> = {};

  for (let i = 0; i < shots.length; i++) {
    const s = shots[i];
    if (s.duration < 0.5) {
      violations.push(
        `Shot ${s.lineIndex} (${s.sceneId}) duration ${s.duration.toFixed(2)}s is shorter than 0.50s minimum.`
      );
    }
    if (i > 0) {
      const prev = shots[i - 1];
      const prevEndingAsset = prev.secondaryAssetId || prev.assetId;
      if (prevEndingAsset === s.assetId) {
        violations.push(
          `Consecutive reuse detected at lines ${prev.lineIndex} -> ${s.lineIndex} (asset ${s.assetId}).`
        );
      }
      if (s.timelineStart < prev.timelineEnd - 0.005) {
        violations.push(
          `Overlap detected between line ${prev.lineIndex} (ends ${prev.timelineEnd.toFixed(3)}s) and line ${s.lineIndex} (starts ${s.timelineStart.toFixed(3)}s).`
        );
      }
    }
    if (i >= 2) {
      if (
        shots[i - 2].shotType === shots[i - 1].shotType &&
        shots[i - 1].shotType === s.shotType
      ) {
        violations.push(
          `Soft rule: shotType "${s.shotType}" repeated 3 times in a row (lines ${shots[i - 2].lineIndex}-${s.lineIndex}).`
        );
      }
    }
    counts[s.assetId] = (counts[s.assetId] ?? 0) + 1;
    if (s.secondaryAssetId) {
      counts[s.secondaryAssetId] = (counts[s.secondaryAssetId] ?? 0) + 1;
    }
  }

  for (const [assetId, count] of Object.entries(counts)) {
    if (count > maxReuse) {
      violations.push(
        `Asset ${assetId} used ${count} times (exceeds max ${maxReuse}).`
      );
    }
  }

  return violations;
}
