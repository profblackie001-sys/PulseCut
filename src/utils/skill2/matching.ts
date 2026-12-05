import { fitShot, type FitOptions } from './fit';
import type { CandidateOption, ChosenShot, VoiceoverLine } from './types';

export interface MatchState {
  previousAssetId?: string; // asset used for the previous line
  usage: Record<string, number>; // how many times each asset has been used
}

export interface MatchRules {
  maxUsesPerAsset: number; // default 2
  fit?: Partial<FitOptions>;
}

export const DEFAULT_MATCH_RULES: MatchRules = { maxUsesPerAsset: 2 };

// Picks the best feasible candidate for one line under the hard rules.
// Returns null when nothing fits, which means the line needs more footage or a Flow prompt.
export function chooseShot(
  line: VoiceoverLine,
  options: CandidateOption[],
  state: MatchState,
  rules: MatchRules = DEFAULT_MATCH_RULES
): ChosenShot | null {
  const lineDuration = line.end - line.start;
  const feasible = options
    .filter((c) => c.assetId !== state.previousAssetId)
    .filter((c) => (state.usage[c.assetId] ?? 0) < rules.maxUsesPerAsset)
    .map((c) => ({ c, fit: fitShot(lineDuration, c.sceneDuration, rules.fit) }))
    .filter((x) => x.fit.action !== 'needs_more_footage');

  if (feasible.length === 0) return null;

  feasible.sort((a, b) => {
    if (b.c.score !== a.c.score) return b.c.score - a.c.score;
    // tie-break: prefer assets used less often, then the scene id for stable output
    const ua = state.usage[a.c.assetId] ?? 0;
    const ub = state.usage[b.c.assetId] ?? 0;
    if (ua !== ub) return ua - ub;
    return a.c.sceneId < b.c.sceneId ? -1 : 1;
  });

  const best = feasible[0];
  return {
    lineId: line.id,
    sceneId: best.c.sceneId,
    assetId: best.c.assetId,
    fit: best.fit,
    confidence: best.c.confidence,
    reason: best.c.reason,
  };
}

// Checks a finished sequence against the hard rules. Returns human-readable violations.
export function validateSequence(
  shots: Pick<ChosenShot, 'lineId' | 'assetId'>[],
  rules: MatchRules = DEFAULT_MATCH_RULES
): string[] {
  const problems: string[] = [];
  const counts: Record<string, number> = {};
  shots.forEach((s, i) => {
    if (i > 0 && shots[i - 1].assetId === s.assetId) {
      problems.push(`${s.lineId}: same asset as the previous line (${s.assetId}).`);
    }
    counts[s.assetId] = (counts[s.assetId] ?? 0) + 1;
    if (counts[s.assetId] > rules.maxUsesPerAsset) {
      problems.push(`${s.lineId}: asset ${s.assetId} used more than ${rules.maxUsesPerAsset} times.`);
    }
  });
  return problems;
}
