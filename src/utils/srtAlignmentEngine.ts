import type { SrtCue, ScriptBeat, MatchedBeatData, MediaItem, TimingSourceType, DetectedSpeechPhrase } from '../types.ts';
import {
  alignScriptToBeats,
  srtToWords,
  countSyllables,
  normWord,
} from './alignBeatsFromSrt.ts';
import type {
  AlignedBeat,
  SrtCueInput,
  TimedWord,
} from './alignBeatsFromSrt.ts';

export {
  alignScriptToBeats,
  srtToWords,
  countSyllables,
  normWord,
};
export type { AlignedBeat, SrtCueInput, TimedWord };

/**
 * Normalizes text to lowercase alphanumeric tokens, stripping punctuation.
 */
export function normalizeTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[._\-/\\]/g, ' ')
    .replace(/[^a-z0-9\s]/g, '')
    .split(/\s+/)
    .filter((w) => w.length > 0);
}

/**
 * Calculate token similarity (Jaccard + overlap ratio) between two strings.
 */
export function calculateTokenSimilarity(a: string, b: string): number {
  const tokensA = normalizeTokens(a);
  const tokensB = normalizeTokens(b);
  if (tokensA.length === 0 && tokensB.length === 0) return 1.0;
  if (tokensA.length === 0 || tokensB.length === 0) return 0.0;

  const setB = new Set(tokensB);
  let intersection = 0;
  for (const t of tokensA) {
    if (setB.has(t)) intersection++;
  }

  const overlapA = intersection / tokensA.length;
  const overlapB = intersection / tokensB.length;
  return Math.max(overlapA, overlapB, (2 * intersection) / (tokensA.length + tokensB.length));
}

/**
 * Parses script lines preserving exact IDs:
 * Handles:
 *  "23a. You grab your phone." -> id: "23a", text: "You grab your phone."
 *  "23b. And rush outside." -> id: "23b", text: "And rush outside."
 *  "24. You look around." -> id: "24", text: "You look around."
 *  "1. “At 8:17 on a Tuesday morning,”" -> id: "1"
 *  "Beat 4c: Elevators stop" -> id: "4c"
 * Never renumbers, merges, silently deletes, or reorders them!
 */
export function parseScriptBeatsWithExactIds(scriptText: string): ScriptBeat[] {
  if (!scriptText || typeof scriptText !== 'string') return [];

  let normalized = scriptText.trim();
  // Strip outer array brackets if present (e.g. `[1. ... 270. ...]`)
  if (normalized.startsWith('[') && normalized.endsWith(']')) {
    normalized = normalized.slice(1, -1).trim();
  }

  // If multiple numbered beats were pasted on a single line, split before each numbered beat
  const rawSplitLines = normalized.split('\n').map((l) => l.trim()).filter(Boolean);
  if (rawSplitLines.length <= 2 && normalized.length > 160) {
    normalized = normalized.replace(/([.?!'"”])\s+(\d{1,4}[a-z]?\.\s+["“']?[A-Z])/g, '$1\n$2');
  }

  const rawLines = normalized
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && l !== '[' && l !== ']');

  // Combine standalone IDs on preceding lines (e.g. "23a\nYou grab your phone." or "Beat 18:\nThey're all affected.")
  const processedLines: string[] = [];
  const standaloneIdCheck = /^(?:(?:beat|scene|clip|shot)\s*#?\s*|#)?(\d{1,4}[a-z]?)[.:\-)\]]?$/i;
  for (let i = 0; i < rawLines.length; i++) {
    const cur = rawLines[i];
    const match = cur.match(standaloneIdCheck);
    if (match && i + 1 < rawLines.length && !rawLines[i + 1].match(standaloneIdCheck)) {
      processedLines.push(`${match[1]}. ${rawLines[i + 1]}`);
      i++;
    } else {
      processedLines.push(cur);
    }
  }

  const beats: ScriptBeat[] = [];
  const usedIds = new Set<string>();

  // Match explicit numbered beat prefix with punctuation/separator:
  // e.g. "1.", "18)", "[18]", "18:", "18 -", "18_", "18._", "#18 ", "Beat 23a:", "Scene 4 - "
  const explicitDelimitedIdRegex =
    /^(?:\[|\()?\s*(?:(?:beat|scene|clip|shot)\s*#?\s*|#)?0*(\d{1,4}[a-z]?)(?:\.|\)|\]|:|[_\-]+|\s+-\s+)[._\-\s]*(.+)$/i;
  const keywordSpaceIdRegex =
    /^(?:(?:beat|scene|clip|shot)\s*#?\s*|#)0*(\d{1,4}[a-z]?)\s+(.+)$/i;
  const trailingDoubleUnderscoreIdRegex = /^(.*?)__+0*(\d{1,4}[a-z]?)$/i;

  // Match range timestamps: [00:00 - 00:03.45]
  const rangeTimestampRegex =
    /^(?:\[?(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]?\s*(?:-|to)\s*\[?(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]?)\s*[-:]?\s*(.*)$/i;

  processedLines.forEach((line, index) => {
    let raw = line
      .replace(/\.(mp4|mov|webm|m4v|mkv|avi|png|jpe?g|webp|avif|gif|svg|bmp|heic|heif)$/i, '')
      .trim();
    let explicitStart: number | undefined = undefined;
    let explicitEnd: number | undefined = undefined;
    let hasExplicitTimestamp = false;

    // Range timestamp check
    const rangeMatch = raw.match(rangeTimestampRegex);
    if (rangeMatch) {
      const sMins = parseInt(rangeMatch[1], 10);
      const sSecs = parseInt(rangeMatch[2], 10);
      const sMs = rangeMatch[3] ? parseFloat(`0.${rangeMatch[3]}`) : 0;
      explicitStart = Math.round((sMins * 60 + sSecs + sMs) * 1000) / 1000;

      const eMins = parseInt(rangeMatch[4], 10);
      const eSecs = parseInt(rangeMatch[5], 10);
      const eMs = rangeMatch[6] ? parseFloat(`0.${rangeMatch[6]}`) : 0;
      explicitEnd = Math.round((eMins * 60 + eSecs + eMs) * 1000) / 1000;

      hasExplicitTimestamp = true;
      raw = rangeMatch[7] || '';
    }

    let exactId = String(index + 1);
    let beatText = raw;

    const trailMatch = raw.match(trailingDoubleUnderscoreIdRegex);
    const explicitMatch = !trailMatch ? raw.match(explicitDelimitedIdRegex) : null;
    const kwMatch = !trailMatch && !explicitMatch ? raw.match(keywordSpaceIdRegex) : null;

    if (trailMatch && trailMatch[1] && trailMatch[2]) {
      exactId = trailMatch[2].trim().toLowerCase();
      beatText = trailMatch[1].trim();
    } else if (explicitMatch && explicitMatch[1] && explicitMatch[2]) {
      // Guard against clock times like "8:17 on a Tuesday morning" being parsed as Beat 8
      const isClockTime =
        raw.includes(':') &&
        /^\d{1,2}:\d{2}\b/.test(raw.trim()) &&
        parseInt(explicitMatch[1], 10) <= 24;
      if (!isClockTime) {
        exactId = explicitMatch[1].trim().toLowerCase();
        beatText = explicitMatch[2].trim();
      }
    } else if (kwMatch && kwMatch[1] && kwMatch[2]) {
      exactId = kwMatch[1].trim().toLowerCase();
      beatText = kwMatch[2].trim();
    }

    // Strip trailing generator timestamp if user pasted image filenames as script lines
    beatText = beatText
      .replace(/[_\-\s]+(?:19|20)\d{6,14}(?:[_\-]\d{4,8})?$/i, '')
      .replace(/[_\-\s]+\d{8,16}$/, '')
      .trim();

    // If line looks like an underscore-separated filename phrase, convert underscores to spaces
    if (beatText.includes('_') && !beatText.includes(' ')) {
      beatText = beatText.replace(/_+/g, ' ').trim();
    }

    // Clean surrounding quotes and trailing array brackets/commas
    beatText = beatText
      .replace(/\]+$/, '')
      .replace(/^["“'«]+|["”'»]+$/g, '')
      .trim();

    if (!beatText) {
      beatText = raw;
    }

    const parsedNum = parseInt(exactId, 10);
    const beatNumber = Number.isFinite(parsedNum) && parsedNum > 0 ? parsedNum : index + 1;

    let uniqueId = exactId;
    if (usedIds.has(uniqueId)) {
      uniqueId = `${exactId}_${index + 1}`;
    }
    usedIds.add(uniqueId);

    beats.push({
      id: uniqueId,
      beatNumber,
      text: beatText,
      rawText: line,
      timeSeconds: explicitStart,
      endTimeSeconds: explicitEnd,
      hasExplicitTimestamp,
    });
  });

  return beats;
}

export interface SrtAlignmentResult {
  startTime: number;
  endTime: number;
  matchedSrtCues: number[];
  matchedTranscript: string;
  timingSource: TimingSourceType;
  timingConfidence: number;
  isBoundaryEstimated: boolean;
  timingReason: string;
}

/**
 * Authoritative SCRIPT ↔ SRT Alignment Engine
 *
 * Implements strict sequential grouping algorithm:
 * 1. For every SRT cue: store { id, start, end, text, normText, tokens }.
 * 2. Match script beats sequentially against SRT cues without random forward/backward jumping.
 * 3. Start searching from the first unused SRT cue.
 * 4. If current cue only partially contains the beat, continue accumulating into NEXT consecutive SRT cues.
 * 5. One script beat can map to MULTIPLE CONSECUTIVE SRT CUES.
 * 6. When a script beat spans multiple cues:
 *    audioStart = first matched cue.start
 *    audioEnd = last matched cue.end
 * 7. Never reverse timestamps or produce audioStart >= audioEnd.
 * 8. If two adjacent script beats share an SRT cue or boundary occurs inside a cue,
 *    intelligently determine the boundary preserving chronological order.
 * 9. Preserves all script beats (e.g. 270 beats).
 */
function countTokenOverlap(sourceTokens: string[], targetTokens: string[]): number {
  if (sourceTokens.length === 0 || targetTokens.length === 0) return 0;
  const targetSet = new Set(targetTokens);
  let matches = 0;
  for (const t of sourceTokens) {
    if (targetSet.has(t)) matches++;
  }
  return matches;
}

export function alignScriptBeatsToSrt(
  scriptBeats: ScriptBeat[],
  srtCues: SrtCue[],
  totalAudioDuration: number = 0
): Map<string, SrtAlignmentResult> {
  const results = new Map<string, SrtAlignmentResult>();
  if (scriptBeats.length === 0) return results;
  if (!srtCues || srtCues.length === 0) return results;

  // Fast-path: if scriptBeats were derived 1-to-1 directly from srtCues, lock each beat to its exact SRT cue timestamp
  const isDirectSrtCueMapping =
    scriptBeats.length === srtCues.length &&
    scriptBeats.every(
      (b, i) =>
        b.hasExplicitTimestamp === true &&
        b.timeSeconds !== undefined &&
        b.endTimeSeconds !== undefined &&
        Math.abs(b.timeSeconds - srtCues[i].start) < 0.01
    );

  if (isDirectSrtCueMapping) {
    scriptBeats.forEach((beat, idx) => {
      const cue = srtCues[idx];
      const cueId = cue.id !== undefined ? cue.id : idx + 1;
      const startTime = Math.round(cue.start * 1000) / 1000;
      const endTime = Math.max(
        Math.round((startTime + 0.1) * 1000) / 1000,
        Math.round(cue.end * 1000) / 1000
      );
      results.set(beat.id, {
        startTime,
        endTime,
        matchedSrtCues: [cueId],
        matchedTranscript: cue.text,
        timingSource: 'SRT',
        timingConfidence: 1.0,
        isBoundaryEstimated: false,
        timingReason: `Exact match with SRT Cue #${cueId} [${startTime.toFixed(3)}s - ${endTime.toFixed(3)}s]`,
      });
    });
    return results;
  }

  const effectiveDuration =
    totalAudioDuration > 0
      ? totalAudioDuration
      : Math.max(...srtCues.map((c) => c.end), 10);

  // 1. Run Cutflow Global Alignment Engine
  const beatTexts = scriptBeats.map((b) => b.text);
  const alignedBeats = alignScriptToBeats(beatTexts, srtCues, effectiveDuration);

  // Preserve all matched cues per beat (never delete a shared starting cue, which would delay the beat's cut-in!)
  const beatMatchedCues: number[][] = alignedBeats.map((ab) =>
    [...ab.matchedCueIds].sort((a, b) => a - b)
  );

  // Track cue usage order across all aligned beats
  const cueUsageMap = new Map<number, string[]>();
  beatMatchedCues.forEach((cues, idx) => {
    const beatId = scriptBeats[idx]?.id;
    if (!beatId) return;
    cues.forEach((cId) => {
      const list = cueUsageMap.get(cId) || [];
      list.push(beatId);
      cueUsageMap.set(cId, list);
    });
  });

  // 2. Map each aligned beat to SrtAlignmentResult
  scriptBeats.forEach((beat, idx) => {
    const aligned = alignedBeats[idx];
    if (!aligned) return;

    let matchedCues = beatMatchedCues[idx] || [];
    let startTime = aligned.audioStart;
    let endTime = aligned.audioEnd;

    const hasExplicitlyMatchedCues = matchedCues.length > 0;

    // Fallback if no cue was matched: locate the closest cue in current temporal neighborhood without jumping to cue 0
    if (!hasExplicitlyMatchedCues) {
      const closestCue =
        srtCues.find((c) => c.start <= startTime && c.end >= startTime) ||
        srtCues.find((c) => c.start >= startTime) ||
        srtCues[srtCues.length - 1];
      if (closestCue && closestCue.id !== undefined) {
        matchedCues = [closestCue.id];
      }
    }

    const isMultiCue = matchedCues.length > 1;
    const isShared = matchedCues.some((cId) => (cueUsageMap.get(cId)?.length || 0) > 1);
    const isSingleExactCue = hasExplicitlyMatchedCues && matchedCues.length === 1 && !isShared;

    if (hasExplicitlyMatchedCues && matchedCues.length >= 1) {
      const firstCueId = matchedCues[0];
      const lastCueId = matchedCues[matchedCues.length - 1];
      const firstCue = srtCues.find((sc) => sc.id === firstCueId);
      const lastCue = srtCues.find((sc) => sc.id === lastCueId);

      const firstCueUsers = cueUsageMap.get(firstCueId) || [];
      const lastCueUsers = cueUsageMap.get(lastCueId) || [];

      const isFirstInFirstCue =
        firstCueUsers.length <= 1 || firstCueUsers[0] === beat.id;
      const isLastInLastCue =
        lastCueUsers.length <= 1 || lastCueUsers[lastCueUsers.length - 1] === beat.id;

      // Only snap to firstCue.start if this beat is the first beat spoken inside firstCue;
      // otherwise preserve the exact sub-cue word start (aligned.audioStart)
      if (firstCue && isFirstInFirstCue) {
        startTime = Math.round(firstCue.start * 1000) / 1000;
      } else {
        startTime = Math.round(aligned.audioStart * 1000) / 1000;
      }

      // Only snap to lastCue.end if this beat is the last beat spoken inside lastCue;
      // otherwise preserve the exact sub-cue word end (aligned.audioEnd) so we never delay the next beat!
      if (lastCue && isLastInLastCue) {
        endTime = Math.round(lastCue.end * 1000) / 1000;
      } else {
        endTime = Math.round(aligned.audioEnd * 1000) / 1000;
      }
    }

    if (endTime <= startTime) {
      endTime = Math.round((startTime + 0.15) * 1000) / 1000;
    }

    const matchedTranscript = srtCues
      .filter((c, i) => matchedCues.includes(c.id !== undefined ? c.id : i + 1))
      .map((c) => c.text)
      .join(' ');

    const timingSource: TimingSourceType =
      isSingleExactCue || (isMultiCue && !isShared) ? 'SRT' : 'SRT + text alignment';

    const isBoundaryEstimated = isShared || !hasExplicitlyMatchedCues;

    results.set(beat.id, {
      startTime,
      endTime,
      matchedSrtCues: matchedCues,
      matchedTranscript,
      timingSource,
      timingConfidence: isSingleExactCue ? 1.0 : isMultiCue && !isShared ? 0.95 : 0.88,
      isBoundaryEstimated,
      timingReason: isMultiCue
        ? `Script beat spans ${matchedCues.length} consecutive SRT cues (#${matchedCues.join(', #')})`
        : isSingleExactCue
        ? `Exact match with SRT Cue #${matchedCues[0]} [${startTime.toFixed(3)}s - ${endTime.toFixed(3)}s]`
        : `Cutflow syllable-weighted sub-cue alignment: [${startTime.toFixed(3)}s - ${endTime.toFixed(3)}s]`,
    });
  });

  // Monotonic chronological safeguard: guarantee every beat starts >= previous beat
  for (let i = 1; i < scriptBeats.length; i++) {
    const prevRes = results.get(scriptBeats[i - 1].id);
    const curRes = results.get(scriptBeats[i].id);
    if (!prevRes || !curRes) continue;

    if (curRes.startTime < prevRes.startTime) {
      curRes.startTime = prevRes.startTime;
      if (curRes.endTime <= curRes.startTime) {
        curRes.endTime = Math.round((curRes.startTime + 0.2) * 1000) / 1000;
      }
    }
    // If previous beat's endTime spilled past curRes.startTime, trim prevRes.endTime to curRes.startTime
    // so the previous beat never delays the next beat's visual cut-in!
    if (prevRes.endTime > curRes.startTime) {
      prevRes.endTime = Math.max(
        Math.round((prevRes.startTime + 0.1) * 1000) / 1000,
        curRes.startTime
      );
    }
  }

  return results;
}

/**
 * Fallback alignment using speech detection when NO SRT is available.
 * Explicitly marks timingSource as "Fallback transcription" or "Estimated".
 */
export function alignScriptBeatsFallback(
  scriptBeats: ScriptBeat[],
  totalAudioDuration: number = 28.0,
  detectedPhrases?: DetectedSpeechPhrase[]
): Map<string, SrtAlignmentResult> {
  const results = new Map<string, SrtAlignmentResult>();
  const count = scriptBeats.length;
  if (count === 0) return results;

  const effectiveDuration = totalAudioDuration > 0 ? totalAudioDuration : 28.0;

  // If detected phrases match count, use their boundaries
  if (detectedPhrases && detectedPhrases.length >= count) {
    for (let i = 0; i < count; i++) {
      const beat = scriptBeats[i];
      const phrase = detectedPhrases[i];
      const nextPhrase = detectedPhrases[i + 1];
      const start = phrase.startTime;
      const end = nextPhrase ? nextPhrase.startTime : effectiveDuration;

      results.set(beat.id, {
        startTime: Math.round(start * 1000) / 1000,
        endTime: Math.round(end * 1000) / 1000,
        matchedSrtCues: [],
        matchedTranscript: `[Audio pause interval #${i + 1}]`,
        timingSource: 'Fallback transcription',
        timingConfidence: 0.75,
        isBoundaryEstimated: true,
        timingReason: `Estimated from detected audio speech phrase #${i + 1}`,
      });
    }
    return results;
  }

  // Uniform estimation fallback
  const interval = effectiveDuration / count;
  for (let i = 0; i < count; i++) {
    const beat = scriptBeats[i];
    const start = i * interval;
    const end = (i + 1) * interval;

    results.set(beat.id, {
      startTime: Math.round(start * 1000) / 1000,
      endTime: Math.round(end * 1000) / 1000,
      matchedSrtCues: [],
      matchedTranscript: '',
      timingSource: 'Estimated',
      timingConfidence: 0.5,
      isBoundaryEstimated: true,
      timingReason: 'Estimated uniformly (No SRT or speech phrases provided)',
    });
  }

  return results;
}
