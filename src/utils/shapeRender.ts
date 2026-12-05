// Shared shape helpers for the preview (CSS) and the export (canvas).
// Shape size is a percent of the frame, so the same clip looks right at any output size.
// Position and keyframes use the same center-relative convention as overlay clips.

import type { ClipShapeProps, TimelineClip } from '../types';
import { evaluateKeyframeValue } from './keyframeEngine';

const COLOR_RE = /^(#[0-9a-fA-F]{3}|#[0-9a-fA-F]{6}|#[0-9a-fA-F]{8}|rgba?\(\s*[\d.]+%?\s*,\s*[\d.]+%?\s*,\s*[\d.]+%?\s*(,\s*[\d.]+%?\s*)?\))$/;

export const SHAPE_LIMITS = {
  minPct: 0.1,
  maxPct: 100,
  maxStrokeWidth: 50,
} as const;

/** Only hex or simple rgb()/rgba() colors. Anything else is rejected, so no CSS injection. */
export function isSafeColor(value: string): boolean {
  return COLOR_RE.test(value.trim());
}

/** Size presets for the shape panel. Only the size changes; position is untouched. */
export const SHAPE_PRESETS = {
  fullWidthBar: { label: 'Full-width bar', widthPct: 100, heightPct: 18 },
  centerPanel: { label: 'Center panel', widthPct: 60, heightPct: 60 },
  fullFrame: { label: 'Full frame', widthPct: 100, heightPct: 100 },
} as const;

export type ShapePatchResult = { ok: true; value: ClipShapeProps } | { ok: false; error: string };

/**
 * Applies a partial edit to shape properties and checks the result.
 * Returns the new value, or an error message that the panel shows and does not apply.
 * Setting strokeColor to undefined turns the border off (strokeWidth is cleared too).
 */
export function applyShapePatch(current: ClipShapeProps, patch: Partial<ClipShapeProps>): ShapePatchResult {
  const next: ClipShapeProps = { ...current, ...patch };
  if (next.kind !== 'rect' && next.kind !== 'ellipse') {
    return { ok: false, error: 'Shape type must be rectangle or ellipse.' };
  }
  if (!Number.isFinite(next.widthPct) || next.widthPct < SHAPE_LIMITS.minPct || next.widthPct > SHAPE_LIMITS.maxPct) {
    return { ok: false, error: `Width must be between ${SHAPE_LIMITS.minPct} and ${SHAPE_LIMITS.maxPct} percent.` };
  }
  if (!Number.isFinite(next.heightPct) || next.heightPct < SHAPE_LIMITS.minPct || next.heightPct > SHAPE_LIMITS.maxPct) {
    return { ok: false, error: `Height must be between ${SHAPE_LIMITS.minPct} and ${SHAPE_LIMITS.maxPct} percent.` };
  }
  if (!isSafeColor(next.fill)) {
    return { ok: false, error: 'Fill must be a hex color like #ff8800, or rgba(r, g, b, a).' };
  }
  if (next.strokeColor !== undefined && !isSafeColor(next.strokeColor)) {
    return { ok: false, error: 'Border color must be a hex color, or rgb()/rgba().' };
  }
  const strokeWidth = next.strokeWidth ?? 0;
  if (!Number.isFinite(strokeWidth) || strokeWidth < 0 || strokeWidth > SHAPE_LIMITS.maxStrokeWidth) {
    return { ok: false, error: `Border width must be between 0 and ${SHAPE_LIMITS.maxStrokeWidth} px.` };
  }
  if (next.strokeColor && strokeWidth === 0) {
    return { ok: false, error: 'Border width must be above 0. Turn the border off to remove it.' };
  }
  return {
    ok: true,
    value: {
      ...next,
      strokeColor: next.strokeColor || undefined,
      strokeWidth: next.strokeColor ? strokeWidth : undefined,
    },
  };
}

/** Reference frame size per aspect ratio. Pixel offsets (position) are defined against this size. */
export const REFERENCE_RESOLUTIONS: Record<string, { width: number; height: number }> = {
  '16:9': { width: 1920, height: 1080 },
  '9:16': { width: 1080, height: 1920 },
  '1:1': { width: 1080, height: 1080 },
  '4:5': { width: 1080, height: 1350 },
  '21:9': { width: 2560, height: 1080 },
};

export function referenceResolution(aspectRatio: string): { width: number; height: number } {
  return REFERENCE_RESOLUTIONS[aspectRatio] ?? REFERENCE_RESOLUTIONS['16:9'];
}

/**
 * Preview placement: converts center-relative pixel offsets into CSS percentages of the frame,
 * so the preview matches the export at any on-screen size.
 */
export function shapePreviewPosition(
  posX: number,
  posY: number,
  aspectRatio: string,
): { left: string; top: string } {
  const ref = referenceResolution(aspectRatio);
  return {
    left: `calc(50% + ${((posX / ref.width) * 100).toFixed(4)}%)`,
    top: `calc(50% + ${((posY / ref.height) * 100).toFixed(4)}%)`,
  };
}

/**
 * Caption baseline as a fraction of frame height. The export (deterministicExportEngine) draws
 * burned-in captions at height * CAPTION_BASELINE_FRACTION + positionY. The preview must match.
 */
export const CAPTION_BASELINE_FRACTION = 0.8;

/** Preview placement for a caption, matching the export: centered on X, at 80% height on Y, plus the offsets. */
export function captionPreviewPosition(
  posX: number,
  posY: number,
  aspectRatio: string,
): { left: string; top: string } {
  const ref = referenceResolution(aspectRatio);
  return {
    left: `calc(50% + ${((posX / ref.width) * 100).toFixed(4)}%)`,
    top: `calc(${CAPTION_BASELINE_FRACTION * 100}% + ${((posY / ref.height) * 100).toFixed(4)}%)`,
  };
}

/** Pixel size of a shape in a frame of the given size. */
export function shapePixelSize(
  props: ClipShapeProps,
  frameWidth: number,
  frameHeight: number,
): { width: number; height: number } {
  return {
    width: (frameWidth * props.widthPct) / 100,
    height: (frameHeight * props.heightPct) / 100,
  };
}

/** CSS size for the preview. Percent values resolve against the frame element. */
export function shapeCssSize(props: ClipShapeProps): { width: string; height: string } {
  return { width: `${props.widthPct}%`, height: `${props.heightPct}%` };
}

/** Minimal canvas surface used here. Works with CanvasRenderingContext2D and OffscreenCanvasRenderingContext2D. */
export interface ShapeCanvasContext {
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  rotate(radians: number): void;
  scale(x: number, y: number): void;
  beginPath(): void;
  rect(x: number, y: number, w: number, h: number): void;
  ellipse(x: number, y: number, rx: number, ry: number, rot: number, start: number, end: number): void;
  fill(): void;
  stroke(): void;
  fillStyle: string | unknown;
  strokeStyle: string | unknown;
  lineWidth: number;
  globalAlpha: number;
}

/**
 * Draws one shape clip for timeline time `t` (seconds). Does nothing outside the clip's time range.
 * Keyframes (scale, positionX/Y, rotation, opacity) are evaluated the same way as for overlay clips.
 */
export function drawShapeClip(
  ctx: ShapeCanvasContext,
  clip: TimelineClip,
  t: number,
  frameWidth: number,
  frameHeight: number,
): void {
  const props = clip.shapeProps;
  if (!props) return;
  if (t < clip.startTime || t >= clip.startTime + clip.duration) return;

  const offset = Math.max(0, t - clip.startTime);
  const scale = evaluateKeyframeValue(clip.keyframes, 'scale', offset, clip.transform.scale || 1);
  const posX = evaluateKeyframeValue(clip.keyframes, 'positionX', offset, clip.transform.positionX || 0);
  const posY = evaluateKeyframeValue(clip.keyframes, 'positionY', offset, clip.transform.positionY || 0);
  const rotation = evaluateKeyframeValue(clip.keyframes, 'rotation', offset, clip.transform.rotation || 0);
  const opacity = evaluateKeyframeValue(clip.keyframes, 'opacity', offset, clip.transform.opacity ?? 1);

  const { width, height } = shapePixelSize(props, frameWidth, frameHeight);

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, opacity));
  ctx.translate(frameWidth / 2 + posX, frameHeight / 2 + posY);
  if (rotation !== 0) ctx.rotate((rotation * Math.PI) / 180);
  if (scale !== 1) ctx.scale(scale, scale);

  ctx.beginPath();
  if (props.kind === 'ellipse') {
    ctx.ellipse(0, 0, width / 2, height / 2, 0, 0, Math.PI * 2);
  } else {
    ctx.rect(-width / 2, -height / 2, width, height);
  }
  ctx.fillStyle = props.fill;
  ctx.fill();

  if (props.strokeColor && props.strokeWidth && props.strokeWidth > 0) {
    ctx.strokeStyle = props.strokeColor;
    ctx.lineWidth = props.strokeWidth * (frameHeight / 1080);
    ctx.stroke();
  }
  ctx.restore();
}
