import type { SrtCue } from '../types.ts';

/**
 * Parses SRT subtitle content into structured SrtCue items.
 *
 * Requirements:
 * - Authoritative speech-timing source.
 * - Extracts: cue id (number), start (seconds with ms precision), end (seconds with ms precision), text.
 * - Converts e.g. "00:00:26,950 --> 00:00:27,190" into start: 26.950, end: 27.190.
 * - Handles comma and dot separators, CRLF/LF, UTF-8 BOM, and HTML tags.
 */
export function parseSrt(srtContent: string): SrtCue[] {
  if (!srtContent || typeof srtContent !== 'string') {
    return [];
  }

  // Strip BOM if present
  let cleanContent = srtContent.replace(/^\uFEFF/, '').trim();
  // Normalize line breaks
  cleanContent = cleanContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  // Split by double newline or block separators
  const rawBlocks = cleanContent.split(/\n\s*\n/);
  const cues: SrtCue[] = [];

  const timestampRegex = /(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/;

  for (let bIdx = 0; bIdx < rawBlocks.length; bIdx++) {
    const block = rawBlocks[bIdx].trim();
    if (!block) continue;

    const lines = block.split('\n').map((l) => l.trim()).filter((l) => l.length > 0);
    if (lines.length < 2) continue;

    let id = bIdx + 1;
    let timeLineIndex = -1;

    // Check if first line is a numeric ID
    if (/^\d+$/.test(lines[0])) {
      id = parseInt(lines[0], 10);
      if (lines.length > 1 && timestampRegex.test(lines[1])) {
        timeLineIndex = 1;
      }
    } else if (timestampRegex.test(lines[0])) {
      timeLineIndex = 0;
    }

    if (timeLineIndex === -1) continue;

    const match = lines[timeLineIndex].match(timestampRegex);
    if (!match) continue;

    const startH = parseInt(match[1], 10);
    const startM = parseInt(match[2], 10);
    const startS = parseInt(match[3], 10);
    const startMsStr = match[4].padEnd(3, '0').slice(0, 3);
    const startMs = parseInt(startMsStr, 10);

    const endH = parseInt(match[5], 10);
    const endM = parseInt(match[6], 10);
    const endS = parseInt(match[7], 10);
    const endMsStr = match[8].padEnd(3, '0').slice(0, 3);
    const endMs = parseInt(endMsStr, 10);

    const startSeconds = Math.round((startH * 3600 + startM * 60 + startS + startMs / 1000) * 1000) / 1000;
    const endSeconds = Math.round((endH * 3600 + endM * 60 + endS + endMs / 1000) * 1000) / 1000;

    // Remaining lines are text
    const textLines = lines.slice(timeLineIndex + 1);
    const rawText = textLines.join(' ');
    // Strip HTML formatting tags (e.g. <i>, <b>, <font>)
    const cleanText = rawText
      .replace(/<[^>]*>/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (cleanText.length > 0) {
      cues.push({
        id,
        start: startSeconds,
        end: Math.max(startSeconds + 0.05, endSeconds),
        text: cleanText,
        rawText,
      });
    }
  }

  // Sort cues monotonically by start time
  return cues.sort((a, b) => a.start - b.start);
}

/**
 * Format seconds back into standard SRT timestamp (00:00:26,950)
 */
export function formatSrtTimestamp(seconds: number): string {
  const totalMs = Math.round(Math.max(0, seconds) * 1000);
  const ms = totalMs % 1000;
  const totalSecs = Math.floor(totalMs / 1000);
  const s = totalSecs % 60;
  const m = Math.floor(totalSecs / 60) % 60;
  const h = Math.floor(totalSecs / 3600);

  const hh = String(h).padStart(2, '0');
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  const mmm = String(ms).padStart(3, '0');

  return `${hh}:${mm}:${ss},${mmm}`;
}
