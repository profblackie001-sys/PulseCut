import type { SrtCue } from '../../types';
import type { VoiceoverLine } from './types';

// Turns SRT cues into voiceover lines. Timing comes only from the cues.
export function cuesToLines(cues: SrtCue[]): VoiceoverLine[] {
  return [...cues]
    .filter((c) => Number.isFinite(c.start) && Number.isFinite(c.end) && c.end > c.start)
    .sort((a, b) => a.start - b.start)
    .map((c, i) => ({
      id: `line-${String(i + 1).padStart(3, '0')}`,
      text: (c.text || '').trim(),
      start: c.start,
      end: c.end,
    }));
}
