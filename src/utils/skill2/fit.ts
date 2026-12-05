import type { FitOptions, FitResult } from './types.ts';

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * Fits a candidate scene duration (S) to a voiceover line duration (L) deterministically.
 *
 * Rules from SKILL2-SPEC:
 * - Stills hold cleanly for the entire line duration.
 * - S >= L: trim to best sub-range (default: skip first 0.3s lead-in if slack permits).
 * - 0.8 <= L / S <= 1.2 (or S slightly short up to speed 0.8x): speed adjustment within [0.8, 1.2].
 * - L > S * 1.2 with short remaining gap <= maxFreezeSec (1.0s): freeze last frame.
 * - Gap still exceeds maxFreezeSec: mark for second-shot chaining / needs_footage.
 */
export function fitShot(
  lineDurationSec: number,
  sceneDurationSec: number,
  options?: FitOptions & { isStill?: boolean; sceneStartSec?: number }
): FitResult {
  const L = Math.max(0.1, round3(lineDurationSec));
  const S = Math.max(0.1, round3(sceneDurationSec));
  const sceneStart = Math.max(0, round3(options?.sceneStartSec ?? 0));

  if (options?.isStill) {
    return {
      action: 'hold_still',
      trimStart: 0,
      sourceIn: 0,
      sourceOut: L,
      speed: 1.0,
      freezeSeconds: 0,
      coveredSeconds: L,
      remainingGapSeconds: 0,
      needsMoreFootage: false,
      notes: `Hold still image for ${L.toFixed(2)}s`,
    };
  }

  const minSpeed = options?.minSpeed ?? 0.8;
  const maxSpeed = options?.maxSpeed ?? 1.2;
  const maxFreezeSec = options?.maxFreezeSec ?? 1.0;
  const leadIn = options?.defaultTrimLeadInSec ?? 0.3;

  // Case 1: Scene is at least as long as the line -> Trim cleanly
  if (S >= L) {
    const slack = round3(S - L);
    const offset = slack >= leadIn ? leadIn : 0;
    const sourceIn = round3(sceneStart + offset);
    const sourceOut = round3(sourceIn + L);
    return {
      action: 'trim',
      trimStart: sourceIn,
      sourceIn,
      sourceOut,
      speed: 1.0,
      freezeSeconds: 0,
      coveredSeconds: L,
      remainingGapSeconds: 0,
      needsMoreFootage: false,
      notes: `Trimmed ${S.toFixed(2)}s -> ${L.toFixed(2)}s (in ${sourceIn.toFixed(2)}s)`,
    };
  }

  // Case 2: Ratio S / L falls inside allowed playback speed [minSpeed, maxSpeed]
  // Note: To stretch a shorter clip of length S to play over duration L,
  // playback speed = S / L (e.g., 4.0s clip over 4.8s line -> speed = 0.833x).
  const targetSpeed = S / L;
  if (targetSpeed >= minSpeed && targetSpeed <= maxSpeed) {
    const clampedSpeed = round3(targetSpeed);
    return {
      action: 'speed',
      trimStart: sceneStart,
      sourceIn: sceneStart,
      sourceOut: round3(sceneStart + S),
      speed: clampedSpeed,
      freezeSeconds: 0,
      coveredSeconds: L,
      remainingGapSeconds: 0,
      needsMoreFootage: false,
      notes: `Adjusted speed ${clampedSpeed.toFixed(2)}x (${S.toFixed(2)}s -> ${L.toFixed(2)}s)`,
    };
  }

  // Case 3: Even slowed to minSpeed (e.g. 0.8x), clip covers S / minSpeed seconds.
  // Check whether freezing the last frame <= maxFreezeSec bridges the gap.
  const maxSlowedCoverage = round3(S / minSpeed);
  const gapAfterMinSpeed = round3(Math.max(0, L - maxSlowedCoverage));
  const rawGapAt1x = round3(Math.max(0, L - S));

  // Prefer pure 1x + freeze when raw gap fits inside maxFreezeSec; otherwise slow to minSpeed + freeze
  if (rawGapAt1x <= maxFreezeSec) {
    return {
      action: 'freeze',
      trimStart: sceneStart,
      sourceIn: sceneStart,
      sourceOut: round3(sceneStart + S),
      speed: 1.0,
      freezeSeconds: rawGapAt1x,
      coveredSeconds: L,
      remainingGapSeconds: 0,
      needsMoreFootage: false,
      notes: `Play ${S.toFixed(2)}s + freeze ${rawGapAt1x.toFixed(2)}s`,
    };
  }

  if (gapAfterMinSpeed <= maxFreezeSec) {
    return {
      action: 'freeze',
      trimStart: sceneStart,
      sourceIn: sceneStart,
      sourceOut: round3(sceneStart + S),
      speed: round3(minSpeed),
      freezeSeconds: gapAfterMinSpeed,
      coveredSeconds: L,
      remainingGapSeconds: 0,
      needsMoreFootage: false,
      notes: `Speed ${minSpeed.toFixed(2)}x (${maxSlowedCoverage.toFixed(2)}s) + freeze ${gapAfterMinSpeed.toFixed(2)}s`,
    };
  }

  // Case 4: Needs chaining or more footage
  return {
    action: 'chain',
    trimStart: sceneStart,
    sourceIn: sceneStart,
    sourceOut: round3(sceneStart + S),
    speed: round3(minSpeed),
    freezeSeconds: 0,
    coveredSeconds: maxSlowedCoverage,
    remainingGapSeconds: round3(L - maxSlowedCoverage),
    needsMoreFootage: true,
    notes: `Covers ${maxSlowedCoverage.toFixed(2)}s of ${L.toFixed(2)}s (gap ${gapAfterMinSpeed.toFixed(2)}s > ${maxFreezeSec.toFixed(2)}s)`,
  };
}
