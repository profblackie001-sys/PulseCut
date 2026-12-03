import { ClipKeyframe, KeyframeProperty, KeyframeEasing } from '../types';

/**
 * Calculates easing progress t in [0, 1]
 */
export function applyEasing(t: number, easing: KeyframeEasing = 'easeInOut'): number {
  const clampedT = Math.max(0, Math.min(1, t));
  switch (easing) {
    case 'linear':
      return clampedT;
    case 'easeIn':
      return clampedT * clampedT;
    case 'easeOut':
      return clampedT * (2 - clampedT);
    case 'easeInOut':
    default:
      return clampedT < 0.5
        ? 2 * clampedT * clampedT
        : -1 + (4 - 2 * clampedT) * clampedT;
  }
}

/**
 * Returns sorted keyframes matching the specified property
 */
export function getKeyframesForProperty(
  keyframes: ClipKeyframe[] | undefined,
  property: KeyframeProperty
): ClipKeyframe[] {
  if (!keyframes || keyframes.length === 0) return [];
  return keyframes
    .filter((kf) => kf.property === property)
    .sort((a, b) => a.timeOffset - b.timeOffset);
}

/**
 * Evaluates the animated property value at the given time offset (in seconds relative to clip start).
 * Falls back to defaultValue if no keyframes exist.
 */
export function evaluateKeyframeValue(
  keyframes: ClipKeyframe[] | undefined,
  property: KeyframeProperty,
  timeOffset: number,
  fallbackValue: number
): number {
  const propertyKeyframes = getKeyframesForProperty(keyframes, property);

  if (propertyKeyframes.length === 0) {
    return fallbackValue;
  }

  // Before or at first keyframe
  const first = propertyKeyframes[0];
  if (timeOffset <= first.timeOffset) {
    return first.value;
  }

  // At or after last keyframe
  const last = propertyKeyframes[propertyKeyframes.length - 1];
  if (timeOffset >= last.timeOffset) {
    return last.value;
  }

  // Find surrounding segment [prev, next]
  for (let i = 0; i < propertyKeyframes.length - 1; i++) {
    const kPrev = propertyKeyframes[i];
    const kNext = propertyKeyframes[i + 1];

    if (timeOffset >= kPrev.timeOffset && timeOffset <= kNext.timeOffset) {
      const segmentSpan = kNext.timeOffset - kPrev.timeOffset;
      if (segmentSpan <= 0.0001) {
        return kNext.value;
      }

      const rawT = (timeOffset - kPrev.timeOffset) / segmentSpan;
      const easedT = applyEasing(rawT, kNext.easing || 'easeInOut');
      return kPrev.value + (kNext.value - kPrev.value) * easedT;
    }
  }

  return fallbackValue;
}

/**
 * Upserts a keyframe: if a keyframe for the same property exists within snapTolerance (default 0.05s),
 * it updates the value and easing; otherwise it inserts a new keyframe.
 */
export function upsertKeyframe(
  keyframes: ClipKeyframe[] | undefined,
  newKeyframe: Omit<ClipKeyframe, 'id'> & { id?: string },
  snapTolerance: number = 0.05
): ClipKeyframe[] {
  const list = keyframes ? [...keyframes] : [];
  const generatedId = newKeyframe.id || `kf-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

  const existingIndex = list.findIndex(
    (kf) =>
      kf.property === newKeyframe.property &&
      Math.abs(kf.timeOffset - newKeyframe.timeOffset) <= snapTolerance
  );

  if (existingIndex >= 0) {
    list[existingIndex] = {
      ...list[existingIndex],
      value: newKeyframe.value,
      timeOffset: newKeyframe.timeOffset,
      easing: newKeyframe.easing || list[existingIndex].easing || 'easeInOut',
    };
  } else {
    list.push({
      id: generatedId,
      property: newKeyframe.property,
      timeOffset: Math.max(0, newKeyframe.timeOffset),
      value: newKeyframe.value,
      easing: newKeyframe.easing || 'easeInOut',
    });
  }

  return list.sort((a, b) => a.timeOffset - b.timeOffset);
}

/**
 * Removes a keyframe by its ID
 */
export function removeKeyframe(
  keyframes: ClipKeyframe[] | undefined,
  keyframeId: string
): ClipKeyframe[] {
  if (!keyframes) return [];
  return keyframes.filter((kf) => kf.id !== keyframeId);
}

/**
 * Finds a keyframe matching the playhead offset within a tolerance window (useful for snapping/highlighting)
 */
export function findClosestKeyframe(
  keyframes: ClipKeyframe[] | undefined,
  timeOffset: number,
  property?: KeyframeProperty,
  toleranceSec: number = 0.08
): ClipKeyframe | undefined {
  if (!keyframes || keyframes.length === 0) return undefined;

  const candidates = property
    ? keyframes.filter((kf) => kf.property === property)
    : keyframes;

  let closest: ClipKeyframe | undefined;
  let minDiff = toleranceSec;

  for (const kf of candidates) {
    const diff = Math.abs(kf.timeOffset - timeOffset);
    if (diff < minDiff) {
      minDiff = diff;
      closest = kf;
    }
  }

  return closest;
}

/**
 * Generates Ken Burns / visual motion keyframes for a clip
 */
export function generateKenBurnsPreset(
  clipDuration: number,
  mode: 'zoomIn' | 'zoomOut' | 'panRight' | 'panLeft' | 'slowZoomSway' = 'zoomIn'
): ClipKeyframe[] {
  const dur = Math.max(0.5, clipDuration);
  const now = Date.now();

  switch (mode) {
    case 'zoomIn':
      return [
        {
          id: `kb-zin-1-${now}`,
          property: 'scale',
          timeOffset: 0,
          value: 1.0,
          easing: 'easeInOut',
        },
        {
          id: `kb-zin-2-${now}`,
          property: 'scale',
          timeOffset: dur,
          value: 1.15,
          easing: 'easeInOut',
        },
      ];

    case 'zoomOut':
      return [
        {
          id: `kb-zout-1-${now}`,
          property: 'scale',
          timeOffset: 0,
          value: 1.15,
          easing: 'easeInOut',
        },
        {
          id: `kb-zout-2-${now}`,
          property: 'scale',
          timeOffset: dur,
          value: 1.0,
          easing: 'easeInOut',
        },
      ];

    case 'panRight':
      return [
        {
          id: `kb-pr-1-${now}`,
          property: 'positionX',
          timeOffset: 0,
          value: -40,
          easing: 'easeInOut',
        },
        {
          id: `kb-pr-2-${now}`,
          property: 'positionX',
          timeOffset: dur,
          value: 40,
          easing: 'easeInOut',
        },
        {
          id: `kb-pr-s1-${now}`,
          property: 'scale',
          timeOffset: 0,
          value: 1.08,
          easing: 'linear',
        },
      ];

    case 'panLeft':
      return [
        {
          id: `kb-pl-1-${now}`,
          property: 'positionX',
          timeOffset: 0,
          value: 40,
          easing: 'easeInOut',
        },
        {
          id: `kb-pl-2-${now}`,
          property: 'positionX',
          timeOffset: dur,
          value: -40,
          easing: 'easeInOut',
        },
        {
          id: `kb-pl-s1-${now}`,
          property: 'scale',
          timeOffset: 0,
          value: 1.08,
          easing: 'linear',
        },
      ];

    case 'slowZoomSway':
    default:
      return [
        {
          id: `kb-sway-s1-${now}`,
          property: 'scale',
          timeOffset: 0,
          value: 1.0,
          easing: 'easeInOut',
        },
        {
          id: `kb-sway-s2-${now}`,
          property: 'scale',
          timeOffset: dur,
          value: 1.12,
          easing: 'easeInOut',
        },
        {
          id: `kb-sway-px1-${now}`,
          property: 'positionX',
          timeOffset: 0,
          value: -15,
          easing: 'easeInOut',
        },
        {
          id: `kb-sway-px2-${now}`,
          property: 'positionX',
          timeOffset: dur,
          value: 15,
          easing: 'easeInOut',
        },
      ];
  }
}

/**
 * Generates smooth Fade-in & Fade-out keyframes for audio volume or visual opacity
 */
export function generateFadePreset(
  clipDuration: number,
  property: 'volume' | 'opacity',
  fadeInSec: number = 0.8,
  fadeOutSec: number = 0.8,
  maxVal: number = 1.0
): ClipKeyframe[] {
  const dur = Math.max(0.5, clipDuration);
  const now = Date.now();
  const effectiveIn = Math.min(fadeInSec, dur * 0.45);
  const effectiveOut = Math.min(fadeOutSec, dur * 0.45);

  const kfs: ClipKeyframe[] = [];

  // Start at 0
  kfs.push({
    id: `fade-start-${now}`,
    property,
    timeOffset: 0,
    value: 0,
    easing: 'easeOut',
  });

  // End of fade in
  if (effectiveIn > 0.05) {
    kfs.push({
      id: `fade-in-${now}`,
      property,
      timeOffset: effectiveIn,
      value: maxVal,
      easing: 'linear',
    });
  }

  // Start of fade out
  const fadeOutStart = Math.max(effectiveIn, dur - effectiveOut);
  if (fadeOutStart < dur - 0.05) {
    kfs.push({
      id: `fade-out-start-${now}`,
      property,
      timeOffset: fadeOutStart,
      value: maxVal,
      easing: 'easeIn',
    });
  }

  // Final point at 0
  kfs.push({
    id: `fade-end-${now}`,
    property,
    timeOffset: dur,
    value: 0,
    easing: 'easeInOut',
  });

  return kfs;
}

/**
 * Generates alternating subtle cinematic motions for batch Ken Burns application:
 * - Clip 1 (idx % 3 === 0): Subtle Slow Zoom In (1.00 -> 1.10 scale)
 * - Clip 2 (idx % 3 === 1): Subtle Slow Zoom Out (1.10 -> 1.00 scale)
 * - Clip 3 (idx % 3 === 2): Gentle Pan Left/Right (positionX -25 to +25, scale 1.06)
 */
export function generateBatchKenBurnsKeyframes(
  clipIndex: number,
  clipDuration: number
): ClipKeyframe[] {
  const dur = Math.max(0.5, clipDuration);
  const pattern = clipIndex % 3;
  const now = Date.now() + clipIndex * 13;

  if (pattern === 0) {
    // Subtle Slow Zoom In (1.00 -> 1.10 scale)
    return [
      {
        id: `bkb-zin-1-${now}`,
        property: 'scale',
        timeOffset: 0,
        value: 1.0,
        easing: 'easeInOut',
      },
      {
        id: `bkb-zin-2-${now}`,
        property: 'scale',
        timeOffset: dur,
        value: 1.10,
        easing: 'easeInOut',
      },
    ];
  } else if (pattern === 1) {
    // Subtle Slow Zoom Out (1.10 -> 1.00 scale)
    return [
      {
        id: `bkb-zout-1-${now}`,
        property: 'scale',
        timeOffset: 0,
        value: 1.10,
        easing: 'easeInOut',
      },
      {
        id: `bkb-zout-2-${now}`,
        property: 'scale',
        timeOffset: dur,
        value: 1.0,
        easing: 'easeInOut',
      },
    ];
  } else {
    // Gentle Pan Left/Right (alternating based on math)
    const panDirection = Math.floor(clipIndex / 3) % 2 === 0 ? 1 : -1;
    const startX = -25 * panDirection;
    const endX = 25 * panDirection;

    return [
      {
        id: `bkb-pan-s-${now}`,
        property: 'scale',
        timeOffset: 0,
        value: 1.06,
        easing: 'linear',
      },
      {
        id: `bkb-pan-x1-${now}`,
        property: 'positionX',
        timeOffset: 0,
        value: startX,
        easing: 'easeInOut',
      },
      {
        id: `bkb-pan-x2-${now}`,
        property: 'positionX',
        timeOffset: dur,
        value: endX,
        easing: 'easeInOut',
      },
    ];
  }
}
