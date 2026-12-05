import { fitShot } from './fit.ts';
import type { ChosenShot, ClipAsset, FitOptions } from './types.ts';

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export interface BeatSnapOptions extends FitOptions {
  toleranceSec?: number; // default 0.15s (±150ms)
  minShotDurationSec?: number; // default 0.5s
}

/**
 * Snaps internal cut boundaries to the nearest music beat within ±toleranceSec (default 150ms),
 * ONLY when doing so preserves monotonicity AND keeps the fit action unchanged for adjacent shots.
 */
export function snapCutsToBeats(
  shots: ChosenShot[],
  beats: number[],
  assetsById: Map<string, ClipAsset> | Record<string, ClipAsset>,
  options?: BeatSnapOptions
): {
  shots: ChosenShot[];
  unappliedWarnings: string[];
} {
  if (shots.length <= 1 || !Array.isArray(beats) || beats.length === 0) {
    return {
      shots: shots.map((s) => ({ ...s, beatSnapped: false, snapDeltaSec: 0 })),
      unappliedWarnings: [],
    };
  }

  const tolerance = options?.toleranceSec ?? 0.15;
  const minDuration = options?.minShotDurationSec ?? 0.5;
  const sortedBeats = [...beats]
    .filter((b) => Number.isFinite(b) && b >= 0)
    .sort((a, b) => a - b);

  const getAsset = (assetId: string): ClipAsset | undefined =>
    assetsById instanceof Map ? assetsById.get(assetId) : assetsById[assetId];

  const nextShots: ChosenShot[] = shots.map((s) => ({
    ...s,
    fit: { ...s.fit },
  }));
  const warnings: string[] = [];

  for (let i = 1; i < nextShots.length; i++) {
    const prev = nextShots[i - 1];
    const curr = nextShots[i];

    // Only snap contiguous cuts (do not shift across unfilled gaps)
    if (Math.abs(prev.timelineEnd - curr.timelineStart) > 0.05) {
      continue;
    }

    const originalCut = curr.timelineStart;
    let nearestBeat: number | null = null;
    let bestDiff = Infinity;

    for (const beat of sortedBeats) {
      const diff = Math.abs(beat - originalCut);
      if (diff <= tolerance && diff < bestDiff) {
        bestDiff = diff;
        nearestBeat = round3(beat);
      }
    }

    if (nearestBeat === null || Math.abs(nearestBeat - originalCut) < 0.005) {
      continue;
    }

    const newPrevDur = round3(nearestBeat - prev.timelineStart);
    const newCurrDur = round3(curr.timelineEnd - nearestBeat);

    if (newPrevDur < minDuration || newCurrDur < minDuration) {
      warnings.push(
        `Cut at line ${curr.lineIndex} (${originalCut.toFixed(3)}s) skipped beat snap: would violate ${minDuration}s minimum shot length.`
      );
      continue;
    }

    const prevAsset = getAsset(prev.assetId);
    const currAsset = getAsset(curr.assetId);
    const prevScene = prevAsset?.scenes.find((sc) => sc.sceneId === prev.sceneId);
    const currScene = currAsset?.scenes.find((sc) => sc.sceneId === curr.sceneId);

    if (!prevAsset || !currAsset || !prevScene || !currScene) {
      warnings.push(`Cut at line ${curr.lineIndex} skipped beat snap: missing scene metadata.`);
      continue;
    }

    const newPrevFit = fitShot(newPrevDur, Math.max(0.1, prevScene.end - prevScene.start), {
      ...options,
      isStill: prevAsset.isStill,
      sceneStartSec: prevScene.start,
    });
    const newCurrFit = fitShot(newCurrDur, Math.max(0.1, currScene.end - currScene.start), {
      ...options,
      isStill: currAsset.isStill,
      sceneStartSec: currScene.start,
    });

    // Reject snap if fit action changes for either adjacent shot or needsMoreFootage is triggered
    if (
      newPrevFit.action !== prev.fit.action ||
      newCurrFit.action !== curr.fit.action ||
      newPrevFit.needsMoreFootage ||
      newCurrFit.needsMoreFootage
    ) {
      warnings.push(
        `Cut at line ${curr.lineIndex} (${originalCut.toFixed(3)}s -> ${nearestBeat.toFixed(3)}s) rejected: changes fit rule (${prev.fit.action}/${curr.fit.action} -> ${newPrevFit.action}/${newCurrFit.action}).`
      );
      continue;
    }

    prev.timelineEnd = nearestBeat;
    prev.duration = newPrevDur;
    prev.fit = newPrevFit;

    curr.timelineStart = nearestBeat;
    curr.duration = newCurrDur;
    curr.fit = newCurrFit;
    curr.beatSnapped = true;
    curr.snapDeltaSec = round3(nearestBeat - originalCut);
  }

  return { shots: nextShots, unappliedWarnings: warnings };
}
