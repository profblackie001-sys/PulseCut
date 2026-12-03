// alignBeatsFromSrt.ts
// Cutflow Global SRT Alignment Engine

export interface SrtCueInput {
  start: number; // in seconds, e.g. 1.250
  end: number; // in seconds, e.g. 4.100
  text: string;
  id?: number;
}

export interface TimedWord {
  word: string;
  norm: string;
  start: number;
  end: number;
  cueId?: number;
}

export interface AlignedBeat {
  index: number;
  text: string;
  start: number; // cut boundary start in seconds
  end: number; // cut boundary end in seconds
  duration: number;
  audioStart: number; // spoken audio start in seconds
  audioEnd: number; // spoken audio end in seconds
  matchedCueIds: number[];
}

// 1. Clean words for accurate matching
export function normWord(w: string): string {
  return w.toLowerCase().replace(/[^a-z0-9]/g, '');
}

// 2. Count syllables to accurately distribute milliseconds within an SRT cue
export function countSyllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return 1;
  if (w.length <= 3) return 1;
  const cleaned = w.replace(/(?:[^laeiouy]|ed|es|e)$/, '').replace(/^y/, '');
  const matches = cleaned.match(/[aeiouy]{1,2}/g);
  return Math.max(1, matches ? matches.length : 1);
}

// 3. Convert SRT cues into syllable-weighted timed words
export function srtToWords(cues: SrtCueInput[]): TimedWord[] {
  const words: TimedWord[] = [];
  for (const c of cues) {
    const rawWords = c.text.split(/[\s/_—–\-]+/).filter((w) => normWord(w));
    if (!rawWords.length) continue;

    const weights = rawWords.map(countSyllables);
    const totalWeight = weights.reduce((sum, wt) => sum + wt, 0) || 1;
    const cueDuration = Math.max(0.05, c.end - c.start);

    let t = c.start;
    rawWords.forEach((word, i) => {
      const d = (cueDuration * weights[i]) / totalWeight;
      words.push({
        word,
        norm: normWord(word),
        start: t,
        end: t + d,
        cueId: c.id,
      });
      t += d;
    });
  }
  return words;
}

// 4. Global ordered alignment (prevents repeated-phrase jumps across subtitle speech)
export function alignScriptToBeats(
  beatTexts: string[],
  cues: SrtCueInput[],
  totalDuration: number
): AlignedBeat[] {
  const n = beatTexts.length;
  if (n === 0) return [];

  const words = srtToWords(cues);
  if (!words.length) {
    // Fallback: divide evenly if no valid SRT words found
    const step = totalDuration / n;
    return beatTexts.map((text, i) => ({
      index: i + 1,
      text,
      start: i * step,
      end: (i + 1) * step,
      duration: step,
      audioStart: i * step,
      audioEnd: (i + 1) * step,
      matchedCueIds: [],
    }));
  }

  // Flatten script beats into normalized words tagged with their beat index and word offset inside the beat
  const scriptWords: { norm: string; beat: number; wordIndexInBeat: number }[] = [];
  beatTexts.forEach((text, bIdx) => {
    let wOffset = 0;
    text.split(/[\s/_—–\-]+/).forEach((w) => {
      const norm = normWord(w);
      if (norm) {
        scriptWords.push({ norm, beat: bIdx, wordIndexInBeat: wOffset });
        wOffset++;
      }
    });
  });

  const N = scriptWords.length;
  const M = words.length;

  const isExactWord = (a: string, b: string) => a === b;
  const isCloseWord = (a: string, b: string) => {
    if (a === b) return true;
    if (a.length >= 4 && b.length >= 4) {
      if (
        (a.startsWith(b) || b.startsWith(a)) &&
        Math.abs(a.length - b.length) <= 3
      ) {
        return true;
      }
    }
    return false;
  };

  // Dynamic programming edit-distance matrix
  const dir = new Uint8Array((N + 1) * (M + 1));
  let prev = new Int32Array(M + 1);
  let cur = new Int32Array(M + 1);

  for (let j = 1; j <= M; j++) {
    prev[j] = j * 2;
    dir[j] = 3;
  }

  for (let i = 1; i <= N; i++) {
    cur[0] = i * 2;
    dir[i * (M + 1)] = 2;
    const sw = scriptWords[i - 1].norm;
    for (let j = 1; j <= M; j++) {
      const tw = words[j - 1].norm;
      const subCost = isExactWord(sw, tw) ? 0 : isCloseWord(sw, tw) ? 1 : 3;
      const diagonal = prev[j - 1] + subCost;
      const deleteScript = prev[j] + 2;
      const insertTranscript = cur[j - 1] + 2;

      if (diagonal <= deleteScript && diagonal <= insertTranscript) {
        cur[j] = diagonal;
        dir[i * (M + 1) + j] = 1; // match/substitute
      } else if (deleteScript <= insertTranscript) {
        cur[j] = deleteScript;
        dir[i * (M + 1) + j] = 2; // delete
      } else {
        cur[j] = insertTranscript;
        dir[i * (M + 1) + j] = 3; // insert
      }
    }
    [prev, cur] = [cur, prev];
  }

  // Backtrack to find first and last spoken timestamps per beat
  const first = new Array<number>(n).fill(NaN);
  const last = new Array<number>(n).fill(NaN);
  const firstSrtWordIdx = new Array<number>(n).fill(-1);
  const lastSrtWordIdx = new Array<number>(n).fill(-1);
  const firstMatchedOffsetInBeat = new Array<number>(n).fill(Infinity);
  const matchedCuesPerBeat: Set<number>[] = Array.from({ length: n }, () => new Set<number>());

  let i = N;
  let j = M;
  while (i > 0 && j > 0) {
    const d = dir[i * (M + 1) + j];
    if (d === 1) {
      const swObj = scriptWords[i - 1];
      const beat = swObj.beat;
      const word = words[j - 1];
      if (isCloseWord(swObj.norm, word.norm)) {
        if (Number.isNaN(first[beat]) || word.start <= first[beat]) {
          first[beat] = word.start;
          firstSrtWordIdx[beat] = j - 1;
          firstMatchedOffsetInBeat[beat] = Math.min(
            firstMatchedOffsetInBeat[beat],
            swObj.wordIndexInBeat
          );
        }
        if (Number.isNaN(last[beat]) || word.end >= last[beat]) {
          last[beat] = word.end;
          lastSrtWordIdx[beat] = j - 1;
        }
        if (word.cueId !== undefined) {
          matchedCuesPerBeat[beat].add(word.cueId);
        }
      }
      i--;
      j--;
    } else if (d === 2) {
      i--;
    } else {
      j--;
    }
  }

  // If the first word(s) of a beat did not match literally (e.g. contraction/number difference),
  // step back across the unclaimed leading words in the same cue so the beat starts on Word #1, not Word #2!
  for (let k = 0; k < n; k++) {
    const missingLeading = firstMatchedOffsetInBeat[k];
    const srtIdx = firstSrtWordIdx[k];
    if (missingLeading > 0 && missingLeading < Infinity && srtIdx > 0) {
      const prevBeatLastSrtIdx = k > 0 ? lastSrtWordIdx[k - 1] : -1;
      const cueIdAtMatch = words[srtIdx].cueId;
      let targetIdx = srtIdx;
      for (let step = 1; step <= missingLeading; step++) {
        const candIdx = srtIdx - step;
        if (candIdx <= prevBeatLastSrtIdx) break;
        if (words[candIdx].cueId !== cueIdAtMatch) break;
        targetIdx = candIdx;
      }
      if (targetIdx < srtIdx) {
        first[k] = words[targetIdx].start;
        firstSrtWordIdx[k] = targetIdx;
      }
    }
  }

  // Interpolate any beats that had zero matched words
  const known = first.map((v, k) => (isNaN(v) ? -1 : k)).filter((k) => k >= 0);
  for (let k = 0; k < n; k++) {
    if (!isNaN(first[k])) continue;
    const lo = [...known].reverse().find((x) => x < k);
    const hi = known.find((x) => x > k);
    const a = lo === undefined ? 0 : last[lo];
    const aK = lo ?? -1;
    const b = hi === undefined ? totalDuration : first[hi];
    const bK = hi ?? n;
    first[k] = a + ((b - a) * (k - aK)) / (bK - aK);
    last[k] = a + ((b - a) * (k + 1 - aK)) / (bK - aK);
  }

  // Monotonic forward pass on spoken timestamps to prevent out-of-order spoken boundaries
  for (let k = 1; k < n; k++) {
    if (!isNaN(first[k]) && !isNaN(first[k - 1]) && first[k] < first[k - 1]) {
      first[k] = first[k - 1];
    }
    if (!isNaN(last[k]) && !isNaN(first[k]) && last[k] <= first[k]) {
      last[k] = first[k] + 0.25;
    }
  }

  // Calculate clean cuts between consecutive beats (never after the next beat's spoken start)
  const boundaries = new Array<number>(n + 1).fill(0);
  const minStep = Math.min(0.001, totalDuration / Math.max(1, n));
  boundaries[0] = 0;
  boundaries[n] = totalDuration;

  for (let k = 1; k < n; k++) {
    const prevEnd = Number.isNaN(last[k - 1]) ? first[k - 1] : last[k - 1];
    const nextStart = first[k];
    // Never place the cut AFTER nextStart; if there is a gap, cut right before nextStart
    const cut = nextStart >= prevEnd ? Math.max(prevEnd, nextStart - Math.min(0.06, (nextStart - prevEnd) * 0.5)) : nextStart;
    boundaries[k] = Math.max(boundaries[k - 1] + minStep, Math.min(totalDuration, cut));
  }

  // Backward pass to enforce strict non-overlapping order
  for (let k = n - 1; k > 0; k--) {
    boundaries[k] = Math.max(0, Math.min(boundaries[k], boundaries[k + 1] - minStep));
  }

  return beatTexts.map((text, idx) => {
    const bStart = Math.round(boundaries[idx] * 1000) / 1000;
    const bEnd = Math.round(boundaries[idx + 1] * 1000) / 1000;
    const rawAStart = Number.isNaN(first[idx]) ? bStart : first[idx];
    const aStart = Math.round(Math.max(0, rawAStart) * 1000) / 1000;
    const rawAEnd = Number.isNaN(last[idx]) ? bEnd : last[idx];
    const aEnd = Math.round(Math.max(aStart + 0.05, rawAEnd) * 1000) / 1000;

    return {
      index: idx + 1,
      text,
      start: bStart,
      end: bEnd,
      duration: Math.round((bEnd - bStart) * 1000) / 1000,
      audioStart: aStart,
      audioEnd: aEnd,
      matchedCueIds: Array.from(matchedCuesPerBeat[idx]),
    };
  });
}
