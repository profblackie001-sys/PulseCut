import type { SrtCue } from '../../types.ts';
import { parseSrt } from '../srtParser.ts';
import type { VoiceoverLine } from './types.ts';

function roundMs(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * Deterministically converts SRT cues into sequential voiceover lines.
 * Timing is strictly derived from measured SRT timestamps (never model-estimated).
 */
export function cuesToLines(cues: SrtCue[]): VoiceoverLine[] {
  if (!Array.isArray(cues) || cues.length === 0) return [];

  const sorted = [...cues]
    .filter(
      (c) =>
        Number.isFinite(c.start) &&
        Number.isFinite(c.end) &&
        c.end > c.start &&
        typeof c.text === 'string' &&
        c.text.trim().length > 0
    )
    .sort((a, b) => a.start - b.start);

  const lines: VoiceoverLine[] = [];
  let cursor = 0;

  for (let i = 0; i < sorted.length; i++) {
    const cue = sorted[i];
    const start = roundMs(Math.max(cursor, cue.start));
    const end = roundMs(Math.max(start + 0.5, cue.end));
    const duration = roundMs(end - start);
    cursor = end;

    lines.push({
      id: `line-${cue.id ?? i + 1}-${i + 1}`,
      index: i + 1,
      text: cue.text.trim(),
      start,
      end,
      duration,
      cueIds: [cue.id ?? i + 1],
    });
  }

  return lines;
}

/**
 * Convenience helper to parse raw SRT text straight into VoiceoverLines.
 */
export function parseSrtToLines(srtContent: string): VoiceoverLine[] {
  return cuesToLines(parseSrt(srtContent));
}

/**
 * Generates an actionable 4-6s Google Flow prompt when no existing clip matches a voiceover line.
 */
export function suggestFlowPrompt(
  lineText: string,
  options?: { realistic?: boolean; durationSec?: number }
): string {
  const cleaned = lineText.replace(/\s+/g, ' ').trim();
  const clipped = cleaned.length > 180 ? `${cleaned.slice(0, 177)}...` : cleaned;
  const duration = Math.max(4, Math.min(6, Math.round(options?.durationSec || 5)));
  const style =
    options?.realistic === false
      ? 'stylized 2D/3D illustrative documentary animation'
      : 'cinematic documentary realism, shallow depth of field, natural lighting';

  return `Medium-wide ${duration}s shot illustrating: "${clipped}". Style: ${style}. Smooth slow dolly camera movement, clean framing, no on-screen text.`;
}
