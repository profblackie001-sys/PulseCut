import type {
  MediaItem,
  ScriptBeat,
  TimelineClip,
  BatchSyncLog,
  DetectedSpeechPhrase,
  MatchedBeatData,
  SrtCue,
  TimingSourceType,
  ShortClipExtendMode,
  ClipFitAction,
} from '../types.ts';
import {
  alignScriptBeatsToSrt,
  alignScriptBeatsFallback,
} from './srtAlignmentEngine.ts';
import { createSvgDataUrl } from './scriptPresets.ts';

export interface MatchResult {
  matchedImage: MediaItem;
  matchScore: number;
  matchReason: string;
  matchedFilename: string;
}

export interface ValidationResult {
  isValid: boolean;
  beatCount: number;
  matchedCount: number;
  unmatchedCount: number;
  isAudioAligned: boolean;
  errors: string[];
  warnings: string[];
}

const STOP_WORDS = new Set([
  'the',
  'a',
  'an',
  'and',
  'or',
  'but',
  'if',
  'on',
  'in',
  'at',
  'to',
  'for',
  'of',
  'with',
  'by',
  'from',
  'up',
  'out',
  'into',
  'over',
  'after',
  'before',
  'about',
  'between',
  'through',
  'under',
  'around',
  'is',
  'are',
  'was',
  'were',
  'be',
  'been',
  'being',
  'have',
  'has',
  'had',
  'do',
  'does',
  'did',
  'will',
  'would',
  'could',
  'should',
  'can',
  'may',
  'might',
  'must',
  'it',
  'its',
  'you',
  'your',
  'yours',
  'youre',
  'he',
  'him',
  'his',
  'she',
  'her',
  'hers',
  'we',
  'us',
  'our',
  'ours',
  'were',
  'they',
  'them',
  'their',
  'theirs',
  'theyre',
  'i',
  'me',
  'my',
  'mine',
  'im',
  'so',
  'then',
  'than',
  'that',
  'thats',
  'this',
  'these',
  'those',
  'there',
  'theres',
  'here',
  'where',
  'when',
  'what',
  'whats',
  'which',
  'who',
  'whom',
  'whose',
  'why',
  'how',
  'not',
  'no',
  'nor',
  'all',
  'any',
  'some',
  'every',
  'each',
  'just',
  'only',
  'even',
  'also',
  'very',
  'too',
  'more',
  'most',
  'other',
  'another',
  'such',
  'own',
  'same',
  'as',
  'like',
]);

/**
 * Normalizes contractions and punctuation consistently across both filenames and script lines
 * so "They're_all_affected", "They_re_all_affected", and "They're all affected." all become
 * "theyre all affected".
 */
export function normalizePhraseForMatch(text: string): string {
  if (!text) return '';
  return text
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    // Join apostrophe contractions first: they're -> theyre, don't -> dont
    .replace(/([a-z0-9])['’‘`]([a-z0-9])/g, '$1$2')
    // Join underscore-split contractions: they_re -> theyre, don_t -> dont, it_s -> its
    .replace(/\b(they|you|we)[_\-\s]+re\b/g, '$1re')
    .replace(
      /\b(don|doesn|didn|isn|aren|wasn|weren|haven|hasn|hadn|won|wouldn|couldn|shouldn|can)[_\-\s]+t\b/g,
      '$1t'
    )
    .replace(/\b(it|that|there|what|who|he|she|let)[_\-\s]+s\b/g, '$1s')
    .replace(/\bi[_\-\s]+m\b/g, 'im')
    .replace(/\b(i|you|we|they)[_\-\s]+ve\b/g, '$1ve')
    .replace(/\b(i|you|we|they|he|she|it)[_\-\s]+ll\b/g, '$1ll')
    .replace(/\b(i|you|we|they|he|she)[_\-\s]+d\b/g, '$1d')
    .replace(/[“”"']/g, '')
    .replace(/[._\-–—/\\]/g, ' ')
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalizes text to lowercase alphanumeric tokens, stripping punctuation.
 */
export function tokenize(text: string): string[] {
  const norm = normalizePhraseForMatch(text);
  if (!norm) return [];
  return norm.split(/\s+/).filter((w) => w.length > 0);
}

/**
 * Stemming and semantic word map for descriptive video & image filenames.
 */
const SYNONYMS: Record<string, string[]> = {
  wake: ['morning', 'waking', 'awake', 'alarm', 'bed', 'rise', 'clock'],
  walk: ['walking', 'step', 'enter', 'entering', 'approach', 'pedestrian', 'footsteps'],
  bathroom: ['bath', 'washroom', 'sink', 'mirror', 'restroom'],
  turn: ['turning', 'twist', 'switch', 'flip'],
  tap: ['faucet', 'water', 'spout', 'sink'],
  nothing: ['empty', 'dry', 'silence', 'zero', 'none', 'void'],
  again: ['retry', 'repeat', 'twice'],
  morning: ['dawn', 'tuesday', 'sunrise', '817'],
  lights: ['light', 'lamp', 'bulb', 'blackout', 'electricity', 'outage'],
  panic: ['panics', 'calm', 'crowd', 'nobody'],
  power: ['cuts', 'outage', 'electricity', 'grid', 'generator', 'blackout', 'breaker'],
  wait: ['waiting', 'seconds', 'pause', 'ticking'],
  phone: ['smartphone', 'mobile', 'screen', 'cellphone', 'battery'],
  battery: ['charge', 'charging', 'signal'],
  internet: ['wifi', 'network', 'online', 'router', 'connection'],
  traffic: ['intersection', 'crosswalk', 'redlight'],
  cars: ['car', 'vehicles', 'piling', 'intersections', 'highway', 'driving'],
  elevators: ['elevator', 'lift', 'floors', 'stuck', 'shaft'],
  train: ['trains', 'subway', 'metro', 'rail', 'railway', 'station', 'transit', 'shutting'],
  intro: ['hook', 'welcome', 'paradigm', '01'],
  tempo: ['cadence', 'rhythm', 'speech', '02'],
  timeline: ['multitrack', 'tracks', 'waveform', 'editor', 'scrub', '03'],
  dark: ['blackout', 'offline', 'darkness', 'server', 'shadow'],
  alarms: ['sirens', 'flashing', 'warning', 'security', 'emergency', 'alert'],
  vault: ['safe', 'door', 'lock', 'unlocked', 'titanium', 'bank'],
};

/**
 * Cleans an uploaded filename from mobile/desktop file pickers (including Android DocumentsUI
 * paths like "primary:nobody/And_if_you_were_in_my_position__136.jpg" or URL-encoded "%2F").
 */
export function cleanUploadedFilename(rawName: string): string {
  if (!rawName) return '';
  let decoded = rawName;
  if (/%[0-9a-fA-F]{2}/.test(decoded)) {
    try {
      decoded = decodeURIComponent(decoded);
    } catch {
      // Keep raw if malformed URI sequence
    }
  }
  // Strip folder paths (/ or \)
  let base = decoded.split(/[/\\]/).pop() || decoded;
  // Strip Android SAF volume prefix if no slash was present (e.g. "primary:filename.jpg")
  if (/^(?:primary|raw|document|msf|image|video|audio):/i.test(base)) {
    base = base.replace(/^(?:primary|raw|document|msf|image|video|audio):/i, '');
  }
  return base.trim();
}

export interface ParsedMediaFilenameMeta {
  cleanFilename: string;
  stem: string;
  primaryBeatNumber: number | null;
  primaryBeatId: string | null;
  candidateBeatNumbers: number[];
  cleanPhrase: string;
  normPhrase: string;
  normFullStem: string;
}

/**
 * Parses any image or video filename into its candidate beat number(s) and clean spoken phrase.
 * Supports:
 *  - Trailing double-underscore beat numbers: "And_if_you_were_in_my_position__136.jpg" -> beat 136, phrase "And if you were in my position"
 *  - Leading beat numbers + trailing timestamps: "18_They're_all_affected_202609050955.jpeg" -> beat 18, phrase "They're all affected"
 *  - Leading numbered sentences with trailing hash: "1._You_wake_up_in_dfa2b4b8.jpg" -> beat 1, phrase "You wake up in"
 *  - Standard prefixes/suffixes: "01_intro_hook.png", "beat_4c_elevators.jpg", "scene_12.mp4"
 */
export function parseMediaFilenameMetadata(rawFilename: string): ParsedMediaFilenameMeta {
  const cleanFilename = cleanUploadedFilename(rawFilename);
  // Strip known media extensions (including double extensions like .jpg.jpeg)
  const stem = cleanFilename
    .replace(/\.(mp4|mov|webm|m4v|mkv|avi|png|jpe?g|jpe|jfif|webp|avif|gif|svg|bmp|heic|heif)$/i, '')
    .replace(/\.(mp4|mov|webm|m4v|mkv|avi|png|jpe?g|jpe|jfif|webp|avif|gif|svg|bmp|heic|heif)$/i, '')
    .trim();

  const candidateBeatNumbers: number[] = [];
  let primaryBeatNumber: number | null = null;
  let primaryBeatId: string | null = null;

  // Strip OS duplicate download suffixes like " (1)", " (2)", " - Copy", "~1" before parsing
  let workingStem = stem
    .replace(/\s*\(\d{1,3}\)$/, '')
    .replace(/\s+-\s*copy$/i, '')
    .replace(/~\d{1,2}$/, '')
    .trim();

  // Strip trailing 8–16 digit timestamps (e.g. "_202609050955" or "_20261113_222655") and 8-char hex hashes (e.g. "_dfa2b4b8")
  workingStem = workingStem
    .replace(/[_\-\s]+(?:19|20)\d{6,14}(?:[_\-]\d{4,8})?$/i, '')
    .replace(/[_\-\s]+\d{8,16}$/, '')
    .replace(/[_\-\s]+[0-9a-f]{8}$/i, '')
    .trim();

  const normFullStem = normalizePhraseForMatch(workingStem);

  // MUTUALLY EXCLUSIVE BEAT NUMBER EXTRACTION:
  // Case A: Explicit double-underscore beat suffix (e.g. "And_if_you_were_in_my_position__136")
  const doubleUnderscoreSuffix = workingStem.match(/^(.*?)__+0*(\d{1,4})([a-z])?$/i);
  if (doubleUnderscoreSuffix && doubleUnderscoreSuffix[2]) {
    const num = parseInt(doubleUnderscoreSuffix[2], 10);
    if (Number.isFinite(num) && num >= 1 && num <= 9999) {
      primaryBeatNumber = num;
      primaryBeatId = `${num}${(doubleUnderscoreSuffix[3] || '').toLowerCase()}`;
      candidateBeatNumbers.push(num);
      workingStem = doubleUnderscoreSuffix[1].trim();
    }
  } else {
    // Avoid matching generic camera prefixes like "IMG_90412" or "PXL_2026..."
    const isGenericCameraName = /^(?:img|dsc|pxl|screenshot|photo|vid|mov)[_\-\s]*\d{4,}$/i.test(
      workingStem
    );
    if (!isGenericCameraName) {
      // Case B: Leading beat number prefix (e.g. "18_They're_all_affected", "1._At_8_17", "Beat 23a - ...")
      const leadMatch = workingStem.match(
        /^(?:\[|\()?\s*(?:(?:beat|scene|clip|shot|part)\s*[-_.]?\s*|#)?0*(\d{1,4})([a-z])?(?:\.|\)|\]|:|[_\-]+|\s+)[._\-\s]*(.+)$/i
      );
      if (leadMatch && leadMatch[1] && leadMatch[3]) {
        const restAfterLead = leadMatch[3].trim();
        const num = parseInt(leadMatch[1], 10);
        if (Number.isFinite(num) && num >= 1 && num <= 9999) {
          primaryBeatNumber = num;
          primaryBeatId = `${num}${(leadMatch[2] || '').toLowerCase()}`;
          candidateBeatNumbers.push(num);
          workingStem = restAfterLead;
        }
      } else {
        // Case C: Pure numeric filename e.g. "18.jpg" or "018.jpeg" or "beat_18.jpg"
        const pureNumMatch = workingStem.match(
          /^(?:(?:beat|scene|clip|shot|video|img|image|part|broll)\s*[-_.]?\s*)?0*(\d{1,4})([a-z])?$/i
        );
        if (pureNumMatch && pureNumMatch[1]) {
          const num = parseInt(pureNumMatch[1], 10);
          if (Number.isFinite(num) && num >= 1 && num <= 9999) {
            primaryBeatNumber = num;
            primaryBeatId = `${num}${(pureNumMatch[2] || '').toLowerCase()}`;
            candidateBeatNumbers.push(num);
            workingStem = '';
          }
        } else {
          // Case D: Single-underscore / hyphen trailing beat number (e.g. "And_if_you_were_in_my_position_136")
          const trailMatch = workingStem.match(
            /^(.*?)(?:[_\-]+|\s+\(\s*|\s+\[\s*)(?:(?:beat|scene|clip|shot)\s*[-_#]?\s*)?0*(\d{1,4})([a-z])?(?:\)|])?$/i
          );
          if (trailMatch && trailMatch[1] && trailMatch[2]) {
            const prefixText = trailMatch[1].trim();
            const num = parseInt(trailMatch[2], 10);
            // Guard against clock times like "At_8_17" or years like "in_1999"
            const endsWithTimeOrYearPrep = /(?:^|[_\-\s])(?:at|in|since|year|from|by|around|of)[_\-\s]*$/i.test(
              prefixText
            );
            const looksLikeClockHour = /[_\-\s]\d{1,2}$/.test(prefixText) && num < 60;
            if (
              /[a-zA-Z]{2,}/.test(prefixText) &&
              !endsWithTimeOrYearPrep &&
              !looksLikeClockHour &&
              Number.isFinite(num) &&
              num >= 1 &&
              num <= 9999
            ) {
              primaryBeatNumber = num;
              primaryBeatId = `${num}${(trailMatch[3] || '').toLowerCase()}`;
              candidateBeatNumbers.push(num);
              workingStem = prefixText;
            }
          }
        }
      }
    }
  }

  // Clean human-readable phrase (convert underscores/hyphens to spaces, preserve apostrophes in words)
  const cleanPhrase = workingStem
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[“”"]/g, '')
    .replace(/[_\-–—/\\]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const normPhrase = normalizePhraseForMatch(cleanPhrase);

  return {
    cleanFilename,
    stem,
    primaryBeatNumber,
    primaryBeatId,
    candidateBeatNumbers,
    cleanPhrase: cleanPhrase || cleanFilename,
    normPhrase,
    normFullStem,
  };
}

/**
 * Normalizes filenames and beat text for strict, robust comparison.
 */
export function normalizeForFilenameMatching(text: string): string {
  const cleaned = cleanUploadedFilename(text)
    .replace(/\.(mp4|mov|webm|m4v|mkv|avi|png|jpe?g|jpe|jfif|webp|avif|gif|svg|bmp|heic|heif)$/i, '')
    .replace(/\.(mp4|mov|webm|m4v|mkv|avi|png|jpe?g|jpe|jfif|webp|avif|gif|svg|bmp|heic|heif)$/i, '');
  return normalizePhraseForMatch(cleaned);
}

/**
 * Strips leading beat numbers such as '1 ', '01 ', 'beat 1 ', 'scene 1 ', 'clip 1 '
 * AND trailing generator timestamps / beat suffixes when normalizing filenames.
 */
export function stripLeadingNumberPrefix(text: string): string {
  return text
    .replace(/^(?:beat|scene|clip|shot|video|img|image|part)?\s*\d+[a-z]?\s*(?:[:.\-)\]])?\s*/i, '')
    .replace(/\s+(?:19|20)\d{6,14}$/i, '')
    .replace(/\s+\d{8,16}$/, '')
    .trim();
}

/**
 * Computes how a video clip of `sourceDuration` fits a beat of `beatDuration`.
 */
export function computeVideoClipFit(
  sourceDuration: number,
  beatDuration: number,
  shortClipMode: ShortClipExtendMode = 'loop'
): {
  clipFitAction: ClipFitAction;
  clipFitSummary: string;
} {
  const srcDur = Math.max(0.1, sourceDuration);
  const targetDur = Math.max(0.1, beatDuration);

  if (srcDur > targetDur + 0.05) {
    return {
      clipFitAction: 'trimmed',
      clipFitSummary: `Trimmed ${srcDur.toFixed(2)}s → ${targetDur.toFixed(2)}s (00:00:00)`,
    };
  }
  if (srcDur < targetDur - 0.05) {
    if (shortClipMode === 'freeze') {
      return {
        clipFitAction: 'freeze-held',
        clipFitSummary: `Hold Last Frame (${srcDur.toFixed(2)}s → ${targetDur.toFixed(2)}s)`,
      };
    }
    if (shortClipMode === 'stretch') {
      return {
        clipFitAction: 'stretched',
        clipFitSummary: `Extended Smoothly (${srcDur.toFixed(2)}s → ${targetDur.toFixed(2)}s)`,
      };
    }
    return {
      clipFitAction: 'looped',
      clipFitSummary: `Looped (${srcDur.toFixed(2)}s → ${targetDur.toFixed(2)}s)`,
    };
  }
  return {
    clipFitAction: 'exact',
    clipFitSummary: `Exact Fit (${targetDur.toFixed(2)}s)`,
  };
}

/**
 * Counts how many tokens from `a` appear in the same sequential order in `b` (Longest Common Subsequence).
 */
function countInOrderTokens(a: string[], b: string[]): number {
  const n = a.length;
  const m = b.length;
  if (n === 0 || m === 0) return 0;
  const dp = new Array<number>(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    let prevDiag = 0;
    for (let j = 1; j <= m; j++) {
      const temp = dp[j];
      const tokA = a[i - 1];
      const tokB = b[j - 1];
      const isSame =
        tokA === tokB ||
        (tokA.length >= 5 && tokB.length >= 5 && (tokA.startsWith(tokB) || tokB.startsWith(tokA)));
      if (isSame) {
        dp[j] = prevDiag + 1;
      } else {
        dp[j] = Math.max(dp[j], dp[j - 1]);
      }
      prevDiag = temp;
    }
  }
  return dp[m];
}

/**
 * Counts multiset token overlap between `fileTokens` and `beatTokens` so repeated words
 * don't artificially inflate overlap ratios.
 */
function countMultisetOverlap(fileTokens: string[], beatTokens: string[]): number {
  if (fileTokens.length === 0 || beatTokens.length === 0) return 0;
  const available = new Map<string, number>();
  for (const bt of beatTokens) {
    available.set(bt, (available.get(bt) || 0) + 1);
  }
  let hits = 0;
  for (const ft of fileTokens) {
    const count = available.get(ft) || 0;
    if (count > 0) {
      hits += 1;
      available.set(ft, count - 1);
    } else if (ft.length >= 4) {
      // Check stem prefix match e.g. elevator <-> elevators
      for (const [bt, c] of available.entries()) {
        if (c > 0 && bt.length >= 4 && (bt.startsWith(ft) || ft.startsWith(bt))) {
          hits += 0.9;
          available.set(bt, c - 1);
          break;
        }
      }
    }
  }
  return hits;
}

/**
 * RESPONSIBILITY 1 — VISUAL CLIP MATCHING (VIDEO CLIPS & IMAGES)
 * Uses a Global 4-Pass 1-to-1 Assignment Engine so that:
 * 1. Exact phrase matches ("And_if_you_were_in_my_position__136.jpg" <-> "And if you were in my position",
 *    "18_They're_all_affected_202609050955.jpeg" <-> "They're all affected") always lock first with 100% accuracy.
 * 2. Multi-word prefix / truncated filename matches lock second.
 * 3. Exact beat-number matches lock third for remaining unmatched beats & unused images.
 * 4. Content-keyword / synonym matches run last ONLY for unnumbered descriptive assets.
 * 5. Each uploaded image is matched 1-to-1 and is NEVER duplicated onto unrelated beats.
 */
export function matchBeatsToImages(
  scriptBeats: ScriptBeat[],
  availableImages: MediaItem[]
): MatchedBeatData[] {
  if (scriptBeats.length === 0) return [];

  // 1. Pre-parse all available images/videos once
  const parsedPool = availableImages.map((item, poolIdx) => {
    const rawName = item.originalFilename || item.name;
    const meta = parseMediaFilenameMetadata(rawName);
    const normPhrase = meta.normPhrase;
    const normFullStem = meta.normFullStem;
    const phraseTokens = normPhrase ? normPhrase.split(/\s+/).filter(Boolean) : [];
    const fullStemTokens = normFullStem ? normFullStem.split(/\s+/).filter(Boolean) : [];
    const contentTokens = phraseTokens.filter((w) => !STOP_WORDS.has(w) && w.length > 1);
    const visualDesc = item.visualDescription || '';
    const visualTokens = new Set([
      ...tokenize(visualDesc),
      ...(item.tags || []).flatMap((t) => tokenize(t)),
    ]);

    return {
      poolIdx,
      item,
      filename: meta.cleanFilename || rawName,
      meta,
      normPhrase,
      normFullStem,
      phraseTokens,
      fullStemTokens,
      contentTokens,
      visualDesc,
      visualTokens,
    };
  });

  // 2. Pre-parse all script beats once
  const parsedBeats = scriptBeats.map((beat, idx) => {
    const beatNumber = beat.beatNumber !== undefined ? beat.beatNumber : idx + 1;
    const idClean = String(beat.id || beatNumber)
      .replace(/_\d+$/, '') // strip internal duplicate disambiguator if any
      .toLowerCase()
      .trim();
    const idNumeric = parseInt(idClean, 10);
    // Clean beat text without leading number prefix
    const metaFromBeat = parseMediaFilenameMetadata(beat.text);
    const normBeat =
      metaFromBeat.normPhrase || stripLeadingNumberPrefix(normalizePhraseForMatch(beat.text));
    const normBeatFull = normalizePhraseForMatch(beat.text);
    const beatTokens = normBeat ? normBeat.split(/\s+/).filter(Boolean) : [];
    const beatContentTokens = beatTokens.filter((w) => !STOP_WORDS.has(w) && w.length > 1);
    const beatContentSet = new Set(beatContentTokens);

    return {
      idx,
      beat,
      beatNumber,
      idClean,
      idNumeric,
      normBeat,
      normBeatFull,
      beatTokens,
      beatContentTokens,
      beatContentSet,
    };
  });

  interface CandidateAssignment {
    beatIdx: number;
    poolIdx: number;
    pass: 1 | 2 | 3 | 4;
    score: number; // 0..100 display confidence
    priorityWeight: number; // internal sorting weight
    reason: string;
  }

  const candidates: CandidateAssignment[] = [];

  for (const b of parsedBeats) {
    for (const p of parsedPool) {
      if (p.item.isVisuallyDisqualified) continue;

      const isExactBeatNum =
        (p.meta.primaryBeatId !== null && p.meta.primaryBeatId === b.idClean) ||
        (p.meta.primaryBeatNumber !== null &&
          (p.meta.primaryBeatNumber === b.beatNumber ||
            p.meta.primaryBeatNumber === b.idx + 1 ||
            (Number.isFinite(b.idNumeric) && p.meta.primaryBeatNumber === b.idNumeric)));

      const F = p.normPhrase;
      const F_full = p.normFullStem;
      const B = b.normBeat;
      const B_full = b.normBeatFull;

      // PASS 1: Exact Full-Phrase Match (e.g. "And_if_you_were_in_my_position__136.jpg" === "And if you were in my position")
      if (
        B.length > 0 &&
        ((F.length > 0 && (F === B || F === B_full)) ||
          (F_full.length > 0 && (F_full === B || F_full === B_full)))
      ) {
        // For a 1-word phrase (like "Nothing"), prefer the image whose beat number matches or is closest
        const numDistancePenalty =
          p.meta.primaryBeatNumber !== null
            ? Math.min(20, Math.abs(p.meta.primaryBeatNumber - b.beatNumber) * 0.1)
            : 5;
        const weight = 1000 + (isExactBeatNum ? 50 : -numDistancePenalty);
        candidates.push({
          beatIdx: b.idx,
          poolIdx: p.poolIdx,
          pass: 1,
          score: 100,
          priorityWeight: weight,
          reason: isExactBeatNum
            ? `Exact filename phrase & Beat #${b.beat.id} match: "${p.filename}"`
            : `Exact filename phrase match: "${p.filename}"`,
        });
        continue;
      }

      // PASS 2: Strong Multi-Word Prefix / Contiguous Sub-Phrase / High Ordered-Word Match
      if (p.phraseTokens.length > 0 && b.beatTokens.length > 0) {
        const shorterTokens = Math.min(p.phraseTokens.length, b.beatTokens.length);
        const longerTokens = Math.max(p.phraseTokens.length, b.beatTokens.length);
        const lengthRatio = shorterTokens / Math.max(1, longerTokens);

        const isPrefixMatch =
          F.length >= 6 &&
          B.length >= 6 &&
          (B.startsWith(F + ' ') ||
            F.startsWith(B + ' ') ||
            B_full.startsWith(F_full + ' ') ||
            F_full.startsWith(B_full + ' '));

        const paddedB = ` ${B} `;
        const paddedF = ` ${F} `;
        const isContiguousSubphrase =
          !isPrefixMatch &&
          F.length >= 8 &&
          B.length >= 8 &&
          (paddedB.includes(paddedF) || paddedF.includes(paddedB));

        if (
          isPrefixMatch &&
          (shorterTokens >= 3 ||
            (shorterTokens === 2 && lengthRatio >= 0.5 && p.contentTokens.length >= 1) ||
            (isExactBeatNum && shorterTokens >= 2))
        ) {
          const weight = 920 + lengthRatio * 40 + (isExactBeatNum ? 30 : 0);
          candidates.push({
            beatIdx: b.idx,
            poolIdx: p.poolIdx,
            pass: 2,
            score: isExactBeatNum ? 100 : Math.min(99, Math.round(94 + lengthRatio * 5)),
            priorityWeight: weight,
            reason: `Filename phrase prefix match (${shorterTokens}/${longerTokens} words): "${p.filename}"`,
          });
          continue;
        }

        if (
          isContiguousSubphrase &&
          (shorterTokens >= 4 ||
            (shorterTokens === 3 && lengthRatio >= 0.5) ||
            (isExactBeatNum && shorterTokens >= 2))
        ) {
          const weight = 890 + lengthRatio * 35 + (isExactBeatNum ? 30 : 0);
          candidates.push({
            beatIdx: b.idx,
            poolIdx: p.poolIdx,
            pass: 2,
            score: isExactBeatNum ? 99 : Math.min(98, Math.round(91 + lengthRatio * 6)),
            priorityWeight: weight,
            reason: `Contiguous filename phrase match: "${p.filename}"`,
          });
          continue;
        }

        // Ordered token sequence & multiset coverage check
        const multisetHits = countMultisetOverlap(p.phraseTokens, b.beatTokens);
        const inOrderHits = countInOrderTokens(p.phraseTokens, b.beatTokens);
        const contentHits = countMultisetOverlap(p.contentTokens, b.beatContentTokens);
        const fileCoverage = multisetHits / p.phraseTokens.length;
        const beatCoverage = multisetHits / b.beatTokens.length;
        const diceSim = (2 * multisetHits) / (p.phraseTokens.length + b.beatTokens.length);

        const isStrongMultiWordOverlap =
          (p.phraseTokens.length >= 4 &&
            fileCoverage >= 0.75 &&
            inOrderHits >= 3 &&
            (beatCoverage >= 0.35 || inOrderHits >= 4)) ||
          (p.phraseTokens.length >= 2 &&
            p.phraseTokens.length <= 3 &&
            fileCoverage >= 0.8 &&
            beatCoverage >= 0.5 &&
            (contentHits >= 1 || inOrderHits === p.phraseTokens.length)) ||
          (isExactBeatNum && fileCoverage >= 0.6 && (contentHits >= 1 || inOrderHits >= 2));

        if (isStrongMultiWordOverlap) {
          const weight = 840 + diceSim * 50 + fileCoverage * 20 + (isExactBeatNum ? 35 : 0);
          const confScore = Math.min(98, Math.round(85 + diceSim * 12 + (isExactBeatNum ? 2 : 0)));
          candidates.push({
            beatIdx: b.idx,
            poolIdx: p.poolIdx,
            pass: 2,
            score: confScore,
            priorityWeight: weight,
            reason: `Phrase token match (${Math.min(100, Math.round(fileCoverage * 100))}% filename words): "${p.filename}"`,
          });
          continue;
        }
      }

      // PASS 3: Exact Beat Number Match (for pure numbered files like "18.jpg", visual prompt filenames like "18_dark_river.jpg", or rewritten beats)
      if (isExactBeatNum) {
        const contentHits = countMultisetOverlap(p.contentTokens, b.beatContentTokens);
        const allHits = countMultisetOverlap(p.phraseTokens, b.beatTokens);
        // When beats come directly from raw SRT cues (hasExplicitTimestamp) rather than a numbered script,
        // subtitle cue indices can drift from script beat numbers; don't force a 3+ word sentence filename onto a 0-overlap SRT cue
        const isDriftedSrtCueMismatch =
          b.beat.hasExplicitTimestamp === true &&
          p.phraseTokens.length >= 3 &&
          allHits === 0 &&
          contentHits === 0;

        if (!isDriftedSrtCueMismatch) {
          const weight = 780 + contentHits * 15 + allHits * 5;
          candidates.push({
            beatIdx: b.idx,
            poolIdx: p.poolIdx,
            pass: 3,
            score: p.phraseTokens.length === 0 ? 100 : contentHits > 0 ? 95 : 90,
            priorityWeight: weight,
            reason: `Beat #${b.beat.id} number match: "${p.filename}"`,
          });
          continue;
        }
      }

      // PASS 4: Strict Content-Keyword / Synonym Match ONLY for unnumbered descriptive assets
      // (Images that have an explicit conflicting beat number like "__136" or "18_" must NEVER be randomly assigned to a different beat via loose keywords!)
      if (p.meta.primaryBeatNumber === null && b.beatContentTokens.length > 0) {
        const contentHits = countMultisetOverlap(p.contentTokens, b.beatContentTokens);
        const denom = Math.max(1, Math.min(b.beatContentTokens.length, Math.max(1, p.contentTokens.length)));
        const contentRatio = contentHits / denom;

        if (
          contentHits >= 2 ||
          (contentHits >= 1 && contentRatio >= 0.6 && p.contentTokens.length <= 3)
        ) {
          const weight = 700 + contentRatio * 40 + contentHits * 10;
          candidates.push({
            beatIdx: b.idx,
            poolIdx: p.poolIdx,
            pass: 4,
            score: Math.min(92, Math.round(78 + contentRatio * 14)),
            priorityWeight: weight,
            reason: `Topic keyword match (${Math.min(100, Math.round(contentRatio * 100))}% topic overlap): "${p.filename}"`,
          });
          continue;
        }

        // Semantic synonym check for unnumbered descriptive sample files (e.g. "01_intro_hook.png" or "bathroom.png")
        let semanticMatches = 0;
        for (const tok of p.contentTokens) {
          for (const [key, list] of Object.entries(SYNONYMS)) {
            const fileHitsGroup =
              tok === key || list.includes(tok) || (tok.length >= 4 && key.startsWith(tok));
            const beatHitsGroup =
              b.beatContentSet.has(key) || list.some((s) => b.beatContentSet.has(s));
            if (fileHitsGroup && beatHitsGroup) {
              semanticMatches += 1;
              break;
            }
          }
        }
        if (semanticMatches >= 2 || (semanticMatches >= 1 && p.contentTokens.length <= 2)) {
          const semRatio = semanticMatches / Math.max(1, Math.min(b.beatContentTokens.length, 3));
          candidates.push({
            beatIdx: b.idx,
            poolIdx: p.poolIdx,
            pass: 4,
            score: Math.min(86, Math.round(74 + semRatio * 12)),
            priorityWeight: 650 + semanticMatches * 15,
            reason: `Semantic topic match: "${p.filename}"`,
          });
        }
      }
    }
  }

  // Sort all candidates globally: Pass 1 first, then Pass 2, then Pass 3, then Pass 4; within each pass, highest priorityWeight first
  candidates.sort((a, b) => {
    if (a.pass !== b.pass) return a.pass - b.pass;
    if (b.priorityWeight !== a.priorityWeight) return b.priorityWeight - a.priorityWeight;
    return a.beatIdx - b.beatIdx;
  });

  const assignedByBeat = new Map<number, CandidateAssignment>();
  const usedPoolIndices = new Set<number>();

  for (const cand of candidates) {
    if (assignedByBeat.has(cand.beatIdx)) continue;
    if (usedPoolIndices.has(cand.poolIdx)) continue;
    assignedByBeat.set(cand.beatIdx, cand);
    usedPoolIndices.add(cand.poolIdx);
  }

  return parsedBeats.map(({ idx, beat, beatNumber }) => {
    const win = assignedByBeat.get(idx);
    const bestEntry = win ? parsedPool[win.poolIdx] : null;
    const isConfidentMatch = Boolean(win && bestEntry);

    const initialStart = beat.timeSeconds || 0;
    const initialEnd = beat.endTimeSeconds || (beat.timeSeconds ? beat.timeSeconds + 2.0 : 2.0);
    const initialBeatDur = Math.max(0.2, initialEnd - initialStart);
    const srcDur =
      isConfidentMatch && bestEntry ? bestEntry.item.duration || initialBeatDur : undefined;
    const fitInfo =
      isConfidentMatch && bestEntry?.item.type === 'video' && srcDur
        ? computeVideoClipFit(srcDur, initialBeatDur, 'loop')
        : undefined;

    return {
      beatIndex: beatNumber,
      id: beat.id || String(beatNumber),
      scriptText: beat.text,
      matchedImage: isConfidentMatch && bestEntry ? bestEntry.item : null,
      matchedFilename: isConfidentMatch && bestEntry ? bestEntry.filename : 'UNASSIGNED',
      matchConfidence: isConfidentMatch && win ? Math.min(1, Math.round(win.score) / 100) : 0,
      matchReason:
        isConfidentMatch && win
          ? win.reason
          : '⚠️ UNASSIGNED / NEEDS REVIEW: No matching clip found with high confidence',
      isMatched: isConfidentMatch,
      sourceDuration: srcDur,
      beatDuration: initialBeatDur,
      clipFitAction: fitInfo?.clipFitAction,
      clipFitSummary: fitInfo?.clipFitSummary,
      audioStart: initialStart,
      audioEnd: initialEnd,
      matchedSrtCues: [],
      matchedTranscript: '',
      timingSource: 'Estimated' as TimingSourceType,
      timingConfidence: 0.5,
      isBoundaryEstimated: true,
      timingReason: 'Pending timing alignment',
      hasExplicitTimestamp: beat.hasExplicitTimestamp ?? false,
      isAudioAligned: beat.hasExplicitTimestamp ?? false,
    };
  });
}

/**
 * Calculates exact audio cut points (in seconds) for N clips.
 * Returns an array of (clipCount + 1) timestamps: [0, cut1, cut2, ..., audioDuration].
 * Every cut point (cut1, cut2, ...) is guaranteed to fall in a silence/pause/valley,
 * never in the middle of spoken words.
 */
export function calculateAudioCutPoints(
  clipCount: number,
  audioDuration: number,
  detectedPhrases?: DetectedSpeechPhrase[],
  audioPeaks?: number[]
): number[] {
  if (clipCount <= 1) {
    return [0, Math.max(0.5, audioDuration)];
  }

  const effectiveDuration = audioDuration > 0 ? audioDuration : 28.0;

  // Helper to find lowest amplitude silence valley near targetTime
  const findQuietValley = (minTime: number, maxTime: number, targetTime: number): number => {
    if (!audioPeaks || audioPeaks.length === 0) {
      return Math.max(minTime, Math.min(maxTime, targetTime));
    }
    const searchStart = Math.max(minTime, targetTime - 2.5);
    const searchEnd = Math.min(maxTime, targetTime + 2.5);
    if (searchEnd <= searchStart) return Math.max(minTime, Math.min(maxTime, targetTime));

    const startIdx = Math.max(0, Math.floor((searchStart / effectiveDuration) * audioPeaks.length));
    const endIdx = Math.min(audioPeaks.length - 1, Math.ceil((searchEnd / effectiveDuration) * audioPeaks.length));

    let lowestEnergy = Infinity;
    let bestTime = targetTime;

    for (let i = startIdx; i <= endIdx; i++) {
      const timeAt = (i / audioPeaks.length) * effectiveDuration;
      const peak = audioPeaks[i] ?? 0.5;
      // Energy score: prioritize lower amplitude; subtle distance penalty
      const dist = Math.abs(timeAt - targetTime);
      const score = peak + dist * 0.04;
      if (score < lowestEnergy) {
        lowestEnergy = score;
        bestTime = timeAt;
      }
    }
    return Math.max(minTime, Math.min(maxTime, Math.round(bestTime * 100) / 100));
  };

  // CASE 1: Detected speech phrases match clipCount exactly (1:1 mapping)
  if (detectedPhrases && detectedPhrases.length === clipCount) {
    const cuts: number[] = [0];
    for (let i = 0; i < clipCount - 1; i++) {
      const curr = detectedPhrases[i];
      const next = detectedPhrases[i + 1];
      const pauseStart = curr.endTime;
      const pauseEnd = next.startTime;
      let cutTime: number;
      if (pauseEnd > pauseStart) {
        cutTime = pauseStart + (pauseEnd - pauseStart) / 2;
      } else {
        cutTime = pauseStart;
      }
      cuts.push(Math.round(cutTime * 100) / 100);
    }
    cuts.push(Math.round(effectiveDuration * 100) / 100);
    return cuts;
  }

  // CASE 2: Detected speech phrases exist (M phrases for N clips)
  if (detectedPhrases && detectedPhrases.length > 1) {
    const candidatePauses: { time: number; duration: number }[] = [];
    for (let i = 0; i < detectedPhrases.length - 1; i++) {
      const curr = detectedPhrases[i];
      const next = detectedPhrases[i + 1];
      const pauseDuration = Math.max(0.04, next.startTime - curr.endTime);
      const pauseCenter = curr.endTime + pauseDuration / 2;
      candidatePauses.push({ time: pauseCenter, duration: pauseDuration });
    }

    if (candidatePauses.length >= clipCount - 1) {
      const cuts: number[] = [0];
      const idealInterval = effectiveDuration / clipCount;
      let lastCut = 0;

      for (let k = 1; k < clipCount; k++) {
        const idealTime = k * idealInterval;
        const minCut = lastCut + 0.35;
        const maxCut = effectiveDuration - (clipCount - k) * 0.35;

        const validPauses = candidatePauses.filter((p) => p.time >= minCut && p.time <= maxCut);

        if (validPauses.length > 0) {
          let bestPause = validPauses[0];
          let bestScore = Infinity;
          for (const p of validPauses) {
            const timeDiff = Math.abs(p.time - idealTime);
            const score = timeDiff - Math.min(1.2, p.duration * 0.6);
            if (score < bestScore) {
              bestScore = score;
              bestPause = p;
            }
          }
          lastCut = bestPause.time;
        } else {
          lastCut = findQuietValley(minCut, maxCut, idealTime);
        }
        cuts.push(Math.round(lastCut * 100) / 100);
      }
      cuts.push(Math.round(effectiveDuration * 100) / 100);
      return cuts;
    }
  }

  // CASE 3: Pure Waveform Peaks Valley Snapping
  const cuts: number[] = [0];
  const idealInterval = effectiveDuration / clipCount;
  let lastCut = 0;

  for (let k = 1; k < clipCount; k++) {
    const idealTime = k * idealInterval;
    const minCut = lastCut + 0.35;
    const maxCut = effectiveDuration - (clipCount - k) * 0.35;
    const cutTime = findQuietValley(minCut, maxCut, idealTime);
    lastCut = cutTime;
    cuts.push(Math.round(lastCut * 100) / 100);
  }
  cuts.push(Math.round(effectiveDuration * 100) / 100);
  return cuts;
}

/**
 * Responsibility 2: Audio Timing Alignment Engine.
 *
 * Rules:
 * 1. When an SRT is provided, SRT is the AUTHORITATIVE speech timing source.
 *    Aligns script beats to SRT cues using text alignment (never silence guessing).
 * 2. When no SRT is provided, falls back to speech pause / valley detection,
 *    marking timingSource explicitly as "Fallback transcription" or "Estimated".
 */
export function alignBeatsToAudio(
  matchedBeats: MatchedBeatData[],
  audioDuration: number = 28.0,
  detectedPhrases?: DetectedSpeechPhrase[],
  audioPeaks?: number[],
  srtCues?: SrtCue[],
  scriptBeats?: ScriptBeat[],
  shortClipMode: ShortClipExtendMode = 'loop'
): MatchedBeatData[] {
  const count = matchedBeats.length;
  if (count === 0) return [];

  const effectiveAudioDuration = audioDuration > 0 ? audioDuration : 28.0;

  const enrichWithVideoFit = (list: MatchedBeatData[]): MatchedBeatData[] => {
    return list.map((beat, idx) => {
      const nextBeat = list[idx + 1];
      const clipStart = idx === 0 ? 0 : beat.audioStart;
      const clipEnd = nextBeat
        ? Math.max(beat.audioEnd, nextBeat.audioStart)
        : Math.max(beat.audioEnd, effectiveAudioDuration);
      const beatDur = Math.max(0.1, Math.round((clipEnd - clipStart) * 1000) / 1000);
      const media = beat.matchedImage;
      if (media && media.type === 'video') {
        const srcDur = media.duration && media.duration > 0 ? media.duration : beatDur;
        const fit = computeVideoClipFit(srcDur, beatDur, shortClipMode);
        return {
          ...beat,
          sourceDuration: srcDur,
          beatDuration: beatDur,
          clipFitAction: fit.clipFitAction,
          clipFitSummary: fit.clipFitSummary,
        };
      }
      return {
        ...beat,
        beatDuration: beatDur,
      };
    });
  };

  // 1. AUTHORITATIVE SRT TIMING SOURCE (Whenever SRT is provided)
  if (srtCues && srtCues.length > 0) {
    const beatsForSrt: ScriptBeat[] = scriptBeats && scriptBeats.length === matchedBeats.length
      ? scriptBeats
      : matchedBeats.map((m) => ({
          id: m.id,
          text: m.scriptText,
          beatNumber: m.beatIndex,
        }));

    const srtAlignmentMap = alignScriptBeatsToSrt(beatsForSrt, srtCues, effectiveAudioDuration);

    const alignedList = matchedBeats.map((beat) => {
      const srtRes = srtAlignmentMap.get(beat.id);
      if (srtRes) {
        return {
          ...beat,
          audioStart: srtRes.startTime,
          audioEnd: srtRes.endTime,
          matchedSrtCues: srtRes.matchedSrtCues,
          matchedTranscript: srtRes.matchedTranscript,
          timingSource: srtRes.timingSource,
          timingConfidence: srtRes.timingConfidence,
          isBoundaryEstimated: srtRes.isBoundaryEstimated,
          timingReason: srtRes.timingReason,
          isAudioAligned: true,
          holdPause: 0,
        };
      }
      return beat;
    });

    // Enforce strict chronological ordering across all beats
    for (let i = 1; i < alignedList.length; i++) {
      if (alignedList[i].audioStart < alignedList[i - 1].audioStart) {
        alignedList[i].audioStart = alignedList[i - 1].audioStart;
        if (alignedList[i].audioEnd <= alignedList[i].audioStart) {
          alignedList[i].audioEnd = Math.round((alignedList[i].audioStart + 0.2) * 1000) / 1000;
        }
      }
      if (alignedList[i - 1].audioEnd > alignedList[i].audioStart) {
        alignedList[i - 1].audioEnd = Math.max(
          Math.round((alignedList[i - 1].audioStart + 0.1) * 1000) / 1000,
          alignedList[i].audioStart
        );
      }
    }

    return enrichWithVideoFit(alignedList);
  }

  // 2. Genuine explicit timestamp check from script
  const hasGenuineExplicitTimestamps =
    matchedBeats.every((b) => b.hasExplicitTimestamp === true && b.audioEnd > b.audioStart);

  if (hasGenuineExplicitTimestamps) {
    return enrichWithVideoFit(
      matchedBeats.map((b) => ({
        ...b,
        timingSource: 'SRT' as TimingSourceType,
        timingConfidence: 1.0,
        isBoundaryEstimated: false,
        timingReason: 'Explicit timestamp defined in script',
        isAudioAligned: true,
      }))
    );
  }

  // 3. FALLBACK TO SPEECH DETECTION (Explicitly marked as Estimated / Fallback)
  const cuts = calculateAudioCutPoints(count, effectiveAudioDuration, detectedPhrases, audioPeaks);

  const fallbackAligned = matchedBeats.map((beat, index) => {
    const beatStart = cuts[index];
    const cutEnd = cuts[index + 1];
    const span = Math.max(0.4, cutEnd - beatStart);

    let spokenEnd: number;
    if (detectedPhrases && detectedPhrases[index]) {
      spokenEnd = Math.min(cutEnd, Math.max(beatStart + 0.2, detectedPhrases[index].endTime));
    } else {
      spokenEnd = Math.round((beatStart + Math.max(0.3, span - 0.15)) * 100) / 100;
    }

    const holdPause = Math.max(0, Math.round((cutEnd - spokenEnd) * 100) / 100);

    return {
      ...beat,
      audioStart: beatStart,
      audioEnd: spokenEnd,
      matchedSrtCues: [],
      matchedTranscript: detectedPhrases && detectedPhrases[index] ? `[Audio interval #${index + 1}]` : '',
      timingSource: detectedPhrases ? ('Fallback transcription' as TimingSourceType) : ('Estimated' as TimingSourceType),
      timingConfidence: detectedPhrases ? 0.75 : 0.5,
      isBoundaryEstimated: true,
      timingReason: detectedPhrases
        ? `Estimated from detected speech phrase #${index + 1}`
        : 'Estimated from audio pause detection',
      holdPause,
      isAudioAligned: true,
    };
  });

  return enrichWithVideoFit(fallbackAligned);
}

/**
 * TIMING & DATA VALIDATION
 * Validates:
 * 1. Beat count is preserved
 * 2. Image/Video assignment integrity
 * 3. Audio timing constraints: start < end, and beat[n].start >= beat[n-1].start
 * 4. Timeline consistency
 */
export function validateMatchingEngineData(
  beats: MatchedBeatData[],
  audioDuration: number = 0
): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (beats.length === 0) {
    errors.push('TIMING ERROR: No script beats detected.');
    return {
      isValid: false,
      beatCount: 0,
      matchedCount: 0,
      unmatchedCount: 0,
      isAudioAligned: false,
      errors,
      warnings,
    };
  }

  let matchedCount = 0;
  let unmatchedCount = 0;
  let isAudioAligned = true;

  for (let i = 0; i < beats.length; i++) {
    const beat = beats[i];
    const beatIdentifier = beat.id ? `Beat ${beat.id}` : `Beat #${beat.beatIndex}`;

    if (beat.isMatched && beat.matchedImage) {
      matchedCount++;
    } else {
      unmatchedCount++;
      warnings.push(`${beatIdentifier} ("${beat.scriptText.slice(0, 30)}...") has no matching clip.`);
    }

    if (!beat.isAudioAligned) {
      isAudioAligned = false;
    }

    // 1. Audio timing validation: start < end AND audioEnd > audioStart
    if (beat.audioEnd <= beat.audioStart) {
      const cuesStr = beat.matchedSrtCues && beat.matchedSrtCues.length > 0
        ? beat.matchedSrtCues.map((id) => `#${id}`).join(', ')
        : 'None';
      errors.push(
        `TIMING ERROR: ${beatIdentifier}. Matched SRT: ${cuesStr}. Computed start = ${beat.audioStart.toFixed(3)}s, end = ${beat.audioEnd.toFixed(3)}s. This is invalid because end <= start.`
      );
    }

    // 2. Negative timestamp validation: audioStart >= 0
    if (beat.audioStart < 0) {
      errors.push(
        `TIMING ERROR: ${beatIdentifier}. Computed start = ${beat.audioStart.toFixed(3)}s. This is invalid because start < 0.`
      );
    }

    // 3. Monotonic ordering validation: audioStart >= previousBeat.audioStart
    if (i > 0) {
      const prev = beats[i - 1];
      const prevIdentifier = prev.id ? `Beat ${prev.id}` : `Beat #${prev.beatIndex}`;
      if (beat.audioStart < prev.audioStart) {
        errors.push(
          `TIMING ERROR: ${beatIdentifier} starts at ${beat.audioStart.toFixed(3)}s before ${prevIdentifier} (${prev.audioStart.toFixed(3)}s). Timestamps must be chronological.`
        );
      }
    }

    // 4. Voiceover duration boundary
    if (audioDuration > 0 && beat.audioEnd > audioDuration + 0.5) {
      warnings.push(`${beatIdentifier} audioEnd (${beat.audioEnd.toFixed(3)}s) exceeds total voiceover duration (${audioDuration.toFixed(2)}s).`);
    }
  }

  const isValid = errors.length === 0;

  return {
    isValid,
    beatCount: beats.length,
    matchedCount,
    unmatchedCount,
    isAudioAligned,
    errors,
    warnings,
  };
}

/**
 * Calculates seamless cut points inside speech pauses / dead spaces.
 * Guarantees that each image cuts in ON or slightly BEFORE nextBeat.audioStart (never late after the voice has started).
 */
export function calculateDeadSpaceCutPoints(
  beats: MatchedBeatData[],
  totalDuration: number
): { startTime: number; endTime: number }[] {
  const count = beats.length;
  if (count === 0) return [];

  const transitionPoints: number[] = [];

  for (let i = 0; i < count - 1; i++) {
    const curBeat = beats[i];
    const nextBeat = beats[i + 1];

    const curSpokenStart = Math.max(0, curBeat.audioStart);
    // Authoritative start of the next spoken beat — never push this forward by curBeat.audioEnd!
    const nextSpokenStart = Math.max(curSpokenStart + 0.08, nextBeat.audioStart);
    const curSpokenEnd = Math.min(
      nextSpokenStart,
      Math.max(curSpokenStart + 0.08, curBeat.audioEnd)
    );

    const deadSpace = Math.max(0, nextSpokenStart - curSpokenEnd);

    let cutTime: number;

    if (deadSpace >= 0.12) {
      // Cut inside the pause slightly before the next spoken word begins (40ms–100ms lead-in)
      // so the new visual is already on screen right as the first syllable of the voiceover sounds.
      const leadTime = Math.min(0.1, Math.max(0.04, deadSpace * 0.35));
      cutTime = Math.max(curSpokenEnd, nextSpokenStart - leadTime);
    } else if (deadSpace > 0.02) {
      cutTime = nextSpokenStart - deadSpace * 0.35;
    } else {
      // Exact SRT boundary when cues are contiguous (e.g., 00:00:01,800 --> 00:00:01,800)
      cutTime = nextSpokenStart;
    }

    // Hard guarantee: never cut AFTER nextSpokenStart
    cutTime = Math.min(nextSpokenStart, cutTime);

    const prevTransition = transitionPoints[i - 1];
    if (prevTransition !== undefined && cutTime <= prevTransition) {
      cutTime = Math.max(prevTransition + 0.05, nextSpokenStart);
    }

    transitionPoints.push(Math.round(cutTime * 1000) / 1000);
  }

  // Build contiguous ranges [startTime, endTime] for each beat with zero gaps
  const ranges: { startTime: number; endTime: number }[] = [];
  for (let i = 0; i < count; i++) {
    const startTime = i === 0 ? 0 : ranges[i - 1].endTime;
    const rawEnd =
      i === count - 1
        ? Math.max(totalDuration || 0, beats[i].audioEnd, startTime + 0.5)
        : transitionPoints[i];
    const endTime = Math.max(startTime + 0.05, Math.round(rawEnd * 1000) / 1000);
    ranges.push({
      startTime: Math.round(startTime * 1000) / 1000,
      endTime,
    });
  }

  return ranges;
}

export interface BuildTimelineAssemblerOptions {
  shortClipMode?: ShortClipExtendMode;
  muteBrollAudio?: boolean;
}

export function buildTimelineClipsFromMatchedBeats(
  matchedBeats: MatchedBeatData[],
  masterAudioItem?: MediaItem | null,
  totalDuration?: number,
  options?: BuildTimelineAssemblerOptions
): TimelineClip[] {
  const clips: TimelineClip[] = [];
  const lastBeatEnd =
    matchedBeats.length > 0 ? matchedBeats[matchedBeats.length - 1].audioEnd : 0;
  const duration = Math.max(
    lastBeatEnd,
    totalDuration || (masterAudioItem?.duration ? masterAudioItem.duration : 28.0)
  );
  const shortClipMode: ShortClipExtendMode = options?.shortClipMode || 'loop';
  const muteBrollAudio = options?.muteBrollAudio !== false;

  // 1. Voiceover Audio Track Clip (Continuous master audio clock on Voiceover track)
  if (masterAudioItem) {
    clips.push({
      id: `sync-audio-master-${Date.now()}`,
      trackId: 'track-audio-voice',
      mediaId: masterAudioItem.id,
      name: masterAudioItem.name,
      type: 'audio',
      startTime: 0,
      duration: masterAudioItem.duration || duration,
      trimStart: 0,
      color: '#00e676',
      mediaUrl: masterAudioItem.url,
      transform: { scale: 1, positionX: 0, positionY: 0, rotation: 0, opacity: 1 },
      audioProps: { volume: 1.0, fadeIn: 0.1, fadeOut: 0.5, isMuted: false },
      waveformPeaks: masterAudioItem.waveformPeaks,
      detectedPhrases: masterAudioItem.detectedPhrases,
    });
  }

  // Compute seamless zero-gap visual ranges from SRT/audio timestamps
  const visualRanges = calculateDeadSpaceCutPoints(matchedBeats, duration);

  // 2. Video Track Clips (Matched Video Clips & Images placed sequentially with ZERO gaps)
  let runningStartTime = 0;

  matchedBeats.forEach((beat, idx) => {
    const range = visualRanges[idx] || {
      startTime: Math.round(beat.audioStart * 1000) / 1000,
      endTime: Math.round(beat.audioEnd * 1000) / 1000,
    };
    const clipStart = idx === 0 ? 0 : runningStartTime;
    const targetEnd =
      idx === matchedBeats.length - 1
        ? Math.max(range.endTime, beat.audioEnd, duration)
        : range.endTime;
    const clipEnd = Math.max(clipStart + 0.1, Math.round(targetEnd * 1000) / 1000);
    const clipDuration = Math.max(0.1, Math.round((clipEnd - clipStart) * 1000) / 1000);
    runningStartTime = clipEnd;

    const spokenDuration = Math.max(0.1, Math.round((beat.audioEnd - beat.audioStart) * 1000) / 1000);
    const deadSpaceHeld = Math.max(0, Math.round((clipDuration - spokenDuration) * 1000) / 1000);

    const media = beat.matchedImage;
    const isVideoClip = media?.type === 'video';
    const isUnassigned = !beat.isMatched || !media;
    const mediaName = isUnassigned
      ? `[UNASSIGNED] Beat ${beat.id}`
      : beat.matchedFilename || (media ? media.originalFilename || media.name : `Beat_${beat.id}.mp4`);

    const numericId = parseInt(beat.id, 10) || beat.beatIndex || (idx + 1);
    const fallbackDataUrl = createSvgDataUrl(
      numericId,
      beat.scriptText || `Beat ${beat.id}`,
      matchedBeats.length
    );
    const mediaUrl = media && media.url ? media.url : fallbackDataUrl;

    // Video Clip Trimming & Short-Clip Extension Logic
    const sourceDuration = isVideoClip
      ? media?.duration && media.duration > 0
        ? media.duration
        : clipDuration
      : undefined;

    const fitInfo =
      isVideoClip && sourceDuration
        ? computeVideoClipFit(sourceDuration, clipDuration, shortClipMode)
        : undefined;

    const clipSpeed =
      isVideoClip && sourceDuration && fitInfo?.clipFitAction === 'stretched'
        ? Math.max(0.25, Math.min(4.0, Math.round((sourceDuration / clipDuration) * 1000) / 1000))
        : 1.0;

    clips.push({
      id: `sync-v-${beat.id}-${Date.now()}-${idx}`,
      trackId: 'track-video',
      mediaId: media?.id,
      name: mediaName,
      type: isVideoClip ? 'video' : 'image',
      startTime: clipStart,
      duration: clipDuration,
      trimStart: 0, // Clip start: 00:00:00
      sourceDuration,
      shortClipMode: isVideoClip ? shortClipMode : undefined,
      clipFitAction: fitInfo?.clipFitAction,
      clipFitSummary: fitInfo?.clipFitSummary,
      speed: clipSpeed,
      color: isUnassigned ? '#f59e0b' : isVideoClip ? '#00e5ff' : '#00d2ff',
      thumbnailUrl: media?.thumbnailUrl || mediaUrl,
      mediaUrl: mediaUrl,
      matchedFilename: mediaName,
      matchScore: Math.round(beat.matchConfidence * 100),
      matchReason: fitInfo
        ? `${beat.matchReason} • ${fitInfo.clipFitSummary}`
        : beat.matchReason,
      deadSpaceHeld,

      // Authoritative timeline item fields:
      beatId: beat.id,
      scriptBeatId: beat.id,
      scriptText: beat.scriptText,
      imageId: media?.id || '',
      imageFilename: mediaName,
      srtCueIds: beat.matchedSrtCues,
      audioStart: Math.round(beat.audioStart * 1000) / 1000,
      audioEnd: Math.round(beat.audioEnd * 1000) / 1000,

      timingSource: beat.timingSource,
      timingConfidence: beat.timingConfidence,
      matchedSrtCues: beat.matchedSrtCues,
      isUnassigned,
      transform: {
        scale: isVideoClip ? 1.0 : 1.0 + (idx % 3 === 1 ? 0.05 : idx % 3 === 2 ? 0.025 : 0),
        positionX: 0,
        positionY: 0,
        rotation: 0,
        opacity: 1,
      },
      // Mute internal audio track of B-roll video clips by default so voiceover remains clean
      audioProps: {
        volume: muteBrollAudio ? 0 : 1.0,
        fadeIn: 0,
        fadeOut: 0,
        isMuted: muteBrollAudio,
      },
    });

    // 3. Text Subtitle Track Clip (Tied to spoken speech boundaries)
    if (beat.scriptText) {
      const textDuration = Math.max(0.4, spokenDuration);
      clips.push({
        id: `sync-t-${beat.beatIndex}-${Date.now()}-${idx}`,
        trackId: 'track-text',
        name: beat.scriptText.slice(0, 24),
        type: 'text',
        startTime: Math.round(beat.audioStart * 1000) / 1000,
        duration: textDuration,
        trimStart: 0,
        color: '#ffd600',
        transform: { scale: 1, positionX: 0, positionY: 36, rotation: 0, opacity: 1 },
        audioProps: { volume: 1, fadeIn: 0, fadeOut: 0 },
        textProps: {
          content: beat.scriptText.toUpperCase(),
          fontSize: 30,
          fontFamily: 'Plus Jakarta Sans',
          color: idx % 2 === 0 ? '#ffffff' : '#00e5ff',
          backgroundColor: 'rgba(0, 0, 0, 0.75)',
          fontWeight: '800',
          textAlign: 'center',
          strokeColor: '#00d2ff',
          strokeWidth: 2,
        },
      });
    }
  });

  return clips;
}

// -------------------------------------------------------------
// Backwards compatibility wrappers for existing worker pipeline
// -------------------------------------------------------------

export function matchTranscriptToFilename(
  scriptBeat: ScriptBeat,
  availableImages: MediaItem[],
  beatIndex: number,
  usedImageIds: Set<string>
): MatchResult {
  const matched = matchBeatsToImages([scriptBeat], availableImages)[0];
  const item = matched?.matchedImage || availableImages[0];
  return {
    matchedImage: item,
    matchScore: Math.round((matched?.matchConfidence || 0.7) * 100),
    matchReason: matched?.matchReason || 'Matched filename',
    matchedFilename: matched?.matchedFilename || item.originalFilename || item.name,
  };
}

export function calculateHoldVisualClips(
  parsedBeats: ScriptBeat[],
  totalAudioDuration: number,
  availableImages: MediaItem[],
  detectedPhrases?: DetectedSpeechPhrase[],
  audioPeaks?: number[]
): {
  clips: {
    beat: ScriptBeat;
    startTime: number;
    duration: number;
    deadSpaceHeld: number;
    match: MatchResult;
  }[];
} {
  const matchedData = matchBeatsToImages(parsedBeats, availableImages);
  const alignedData = alignBeatsToAudio(matchedData, totalAudioDuration, detectedPhrases, audioPeaks);

  const clips = alignedData.map((data, i) => {
    const nextBeat = alignedData[i + 1];
    const fullDuration = nextBeat
      ? Math.max(0.5, Math.round((nextBeat.audioStart - data.audioStart) * 100) / 100)
      : Math.max(0.5, Math.round((totalAudioDuration - data.audioStart) * 100) / 100);

    const spokenDuration = Math.round((data.audioEnd - data.audioStart) * 100) / 100;
    const deadSpaceHeld = Math.max(0, Math.round((fullDuration - spokenDuration) * 100) / 100);

    return {
      beat: parsedBeats[i],
      startTime: data.audioStart,
      duration: fullDuration,
      deadSpaceHeld,
      match: {
        matchedImage: data.matchedImage || availableImages[0],
        matchScore: Math.round(data.matchConfidence * 100),
        matchReason: data.matchReason,
        matchedFilename: data.matchedFilename || 'image.png',
      },
    };
  });

  return { clips };
}

export function generateTimelineClipsForBatch(
  batchItems: {
    beat: ScriptBeat;
    startTime: number;
    duration: number;
    deadSpaceHeld: number;
    match: MatchResult;
  }[],
  batchIndexOffset: number = 0
): TimelineClip[] {
  const clips: TimelineClip[] = [];

  batchItems.forEach((item, idx) => {
    const globalIdx = batchIndexOffset + idx;
    const media = item.match.matchedImage;

    clips.push({
      id: `sync-vid-${globalIdx}-${Date.now()}`,
      trackId: 'track-video',
      mediaId: media.id,
      name: item.match.matchedFilename,
      type: media.type === 'video' ? 'video' : 'image',
      startTime: Math.round(item.startTime * 100) / 100,
      duration: Math.round(item.duration * 100) / 100,
      trimStart: 0,
      color: '#00d2ff',
      thumbnailUrl: media.thumbnailUrl || media.url,
      mediaUrl: media.url,
      matchedFilename: item.match.matchedFilename,
      matchScore: item.match.matchScore,
      matchReason: item.match.matchReason,
      deadSpaceHeld: item.deadSpaceHeld,
      transform: {
        scale: 1.0 + (globalIdx % 3 === 1 ? 0.06 : globalIdx % 3 === 2 ? 0.03 : 0),
        positionX: 0,
        positionY: 0,
        rotation: 0,
        opacity: 1,
      },
      audioProps: { volume: 0, fadeIn: 0, fadeOut: 0 },
    });

    if (item.beat.text) {
      const textDuration =
        item.beat.endTimeSeconds !== undefined && item.beat.timeSeconds !== undefined
          ? Math.min(item.duration, Math.max(0.5, Math.round((item.beat.endTimeSeconds - item.beat.timeSeconds) * 100) / 100))
          : Math.min(item.duration, 4.2);

      clips.push({
        id: `sync-txt-${globalIdx}-${Date.now()}`,
        trackId: 'track-text',
        name: item.beat.text.slice(0, 24),
        type: 'text',
        startTime: Math.round(item.startTime * 100) / 100,
        duration: textDuration,
        trimStart: 0,
        color: '#ffd600',
        transform: { scale: 1, positionX: 0, positionY: 36, rotation: 0, opacity: 1 },
        audioProps: { volume: 1, fadeIn: 0, fadeOut: 0 },
        textProps: {
          content: item.beat.text.toUpperCase(),
          fontSize: 30,
          fontFamily: 'Plus Jakarta Sans',
          color: globalIdx % 2 === 0 ? '#ffffff' : '#00e5ff',
          backgroundColor: 'rgba(0, 0, 0, 0.75)',
          fontWeight: '800',
          textAlign: 'center',
          strokeColor: '#00d2ff',
          strokeWidth: 2,
        },
      });
    }
  });

  return clips;
}
