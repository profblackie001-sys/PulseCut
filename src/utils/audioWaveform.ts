import JSZip from 'jszip';
import { MediaItem, ScriptBeat, DetectedSpeechPhrase } from '../types';

// Track allocated Object URLs for clean memory management
const allocatedUrls = new Set<string>();

export function registerObjectUrl(url: string): string {
  allocatedUrls.add(url);
  return url;
}

export function revokeAllObjectUrls(): void {
  allocatedUrls.forEach((url) => {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore
    }
  });
  allocatedUrls.clear();
}

/**
 * Generate synthetic realistic audio peaks for instant responsive previews
 */
export function generateSyntheticPeaks(length: number = 500): number[] {
  const peaks: number[] = [];
  let prev = 0.4;
  for (let i = 0; i < length; i++) {
    // Generate organic speech/music cadence with rhythmic bursts
    const beatPattern = Math.sin(i * 0.15) * 0.3 + Math.cos(i * 0.05) * 0.2;
    const noise = (Math.random() - 0.5) * 0.4;
    const val = Math.max(0.05, Math.min(0.95, prev * 0.4 + (0.5 + beatPattern + noise) * 0.6));
    // Occasional pause/silent valleys between sentences
    if (i % 45 < 4) {
      peaks.push(0.04 + Math.random() * 0.06);
    } else {
      peaks.push(val);
    }
    prev = val;
  }
  return peaks;
}

/**
 * Extracts compact peak envelopes from an AudioBuffer.
 * Samples across the entire buffer to yield exactly `samplesCount` peaks.
 * Handles up to 30-minute files with ultra-low memory footprint.
 */
export function extractAudioPeaks(audioBuffer: AudioBuffer, samplesCount: number = 1000): number[] {
  const channelData = audioBuffer.getChannelData(0);
  const totalSamples = channelData.length;
  const blockSize = Math.max(1, Math.floor(totalSamples / samplesCount));
  const peaks: number[] = [];

  for (let i = 0; i < samplesCount; i++) {
    const start = i * blockSize;
    const end = Math.min(start + blockSize, totalSamples);
    let max = 0;
    // Sample step to optimize CPU for 30-minute buffers
    const step = Math.max(1, Math.floor((end - start) / 50));
    for (let j = start; j < end; j += step) {
      const val = Math.abs(channelData[j]);
      if (val > max) max = val;
    }
    peaks.push(Math.min(1, Math.max(0.04, max)));
  }

  return peaks;
}

/**
 * Detects speech phrases from an AudioBuffer using root-mean-square (RMS) energy profiling.
 * Identifies exact phrase start time (voice onset), phrase end time (voice offset),
 * and silent pauses between phrases.
 */
export function detectAudioSpeechPhrases(
  audioBuffer: AudioBuffer,
  minSpeechDuration: number = 0.35,
  minPauseDuration: number = 0.16
): DetectedSpeechPhrase[] {
  const channelData = audioBuffer.getChannelData(0);
  const sampleRate = audioBuffer.sampleRate;
  const frameDuration = 0.03; // 30ms window for high speech resolution
  const frameSize = Math.max(1, Math.floor(sampleRate * frameDuration));
  const totalFrames = Math.floor(channelData.length / frameSize);

  if (totalFrames <= 0) {
    return generateSyntheticSpeechPhrases(audioBuffer.duration);
  }

  // 1. Calculate RMS energy for each 30ms frame
  const frameEnergies = new Float32Array(totalFrames);
  let totalEnergy = 0;

  for (let f = 0; f < totalFrames; f++) {
    const start = f * frameSize;
    let sum = 0;
    const step = 4; // fast sub-sampling
    let count = 0;
    for (let i = 0; i < frameSize; i += step) {
      const s = channelData[start + i];
      sum += s * s;
      count++;
    }
    const rms = count > 0 ? Math.sqrt(sum / count) : 0;
    frameEnergies[f] = rms;
    totalEnergy += rms;
  }

  const avgEnergy = totalEnergy / totalFrames;
  // Adaptive speech threshold separating voice activity from breath/room silence
  const speechThreshold = Math.max(0.008, avgEnergy * 0.32);

  // 2. Identify contiguous active speech regions
  interface RawInterval {
    startSec: number;
    endSec: number;
  }
  const rawIntervals: RawInterval[] = [];
  let inSpeech = false;
  let speechStartSec = 0;
  let consecutiveSilenceFrames = 0;
  const silenceThresholdFrames = Math.ceil(minPauseDuration / frameDuration);

  for (let f = 0; f < totalFrames; f++) {
    const energy = frameEnergies[f];
    const isSpeechFrame = energy >= speechThreshold;
    const currentSec = f * frameDuration;

    if (isSpeechFrame) {
      if (!inSpeech) {
        inSpeech = true;
        speechStartSec = Math.max(0, currentSec - 0.03); // slight pre-roll
      }
      consecutiveSilenceFrames = 0;
    } else {
      if (inSpeech) {
        consecutiveSilenceFrames++;
        if (consecutiveSilenceFrames >= silenceThresholdFrames || f === totalFrames - 1) {
          inSpeech = false;
          const speechEndSec = Math.max(speechStartSec + 0.3, currentSec - (consecutiveSilenceFrames * frameDuration) + 0.05);
          if (speechEndSec - speechStartSec >= minSpeechDuration) {
            rawIntervals.push({ startSec: speechStartSec, endSec: speechEndSec });
          }
        }
      }
    }
  }

  // Fallback to synthetic cadence if no distinct phrases found
  if (rawIntervals.length === 0) {
    return generateSyntheticSpeechPhrases(audioBuffer.duration);
  }

  // 3. Format as DetectedSpeechPhrase with pauseAfter
  const phrases: DetectedSpeechPhrase[] = [];
  for (let i = 0; i < rawIntervals.length; i++) {
    const curr = rawIntervals[i];
    const nextStart = i < rawIntervals.length - 1 ? rawIntervals[i + 1].startSec : audioBuffer.duration;
    const pause = Math.max(0, Math.round((nextStart - curr.endSec) * 100) / 100);

    phrases.push({
      index: i + 1,
      startTime: Math.round(curr.startSec * 100) / 100,
      endTime: Math.round(curr.endSec * 100) / 100,
      duration: Math.round((curr.endSec - curr.startSec) * 100) / 100,
      pauseAfter: pause,
    });
  }

  return phrases;
}

/**
 * Generates organic speech phrase intervals for synthetic waveforms or sample narration.
 * Matches spoken voiceover cadence with phrase starts, stops, and natural breath pauses.
 * Scales dynamically to any duration and beat count (e.g. 270 beats).
 */
export function generateSyntheticSpeechPhrases(
  duration: number = 28.0,
  targetPhraseCount?: number
): DetectedSpeechPhrase[] {
  // If targetPhraseCount is specified and > 6, or duration > 30s, dynamically synthesize cadence
  const count = targetPhraseCount || Math.max(1, Math.floor(duration / 2.0));
  
  if (count <= 6 && duration <= 30) {
    const targetPhrases = [
      { start: 0.0, end: 3.45 },
      { start: 3.90, end: 7.20 },
      { start: 7.70, end: 11.40 },
      { start: 11.90, end: 15.80 },
      { start: 16.40, end: 21.00 },
      { start: 21.60, end: 25.50 },
    ];

    return targetPhrases
      .slice(0, count)
      .map((p, idx, arr) => {
        const end = Math.min(duration, p.end);
        const nextStart = idx < arr.length - 1 ? arr[idx + 1].start : duration;
        return {
          index: idx + 1,
          startTime: p.start,
          endTime: end,
          duration: Math.round((end - p.start) * 100) / 100,
          pauseAfter: Math.max(0, Math.round((nextStart - end) * 100) / 100),
        };
      });
  }

  // Dynamic phrase generator for large scripts (like 270 beats)
  const phrases: DetectedSpeechPhrase[] = [];
  const effectiveDuration = Math.max(duration, count * 1.95);
  let currentStart = 0.0;

  for (let i = 0; i < count; i++) {
    // Natural human speech duration variation between 1.4s and 2.4s per phrase
    const variation = Math.sin(i * 1.7) * 0.35;
    const speechLength = Math.max(1.1, Math.round((1.65 + variation) * 100) / 100);
    const endTime = Math.round((currentStart + speechLength) * 100) / 100;
    
    // Natural breath pause between 0.25s and 0.45s
    const pauseLength = Math.round((0.30 + Math.cos(i * 2.1) * 0.1) * 100) / 100;
    const nextStart = Math.round((endTime + pauseLength) * 100) / 100;

    phrases.push({
      index: i + 1,
      startTime: currentStart,
      endTime,
      duration: speechLength,
      pauseAfter: pauseLength,
    });

    currentStart = nextStart;
  }

  return phrases;
}

/**
 * Parses an audio file (up to 30 minutes) using Web Audio API safely,
 * returning the duration, downsampled peaks, and detected speech phrases.
 */
export async function parseAudioFile(
  file: File,
  samplesCount: number = 800
): Promise<{ duration: number; peaks: number[]; audioUrl: string; detectedPhrases: DetectedSpeechPhrase[] }> {
  const audioUrl = registerObjectUrl(URL.createObjectURL(file));

  try {
    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) {
      const duration = 28.0;
      return {
        duration,
        peaks: generateSyntheticPeaks(samplesCount),
        audioUrl,
        detectedPhrases: generateSyntheticSpeechPhrases(duration),
      };
    }

    const audioContext = new AudioContextClass();
    const arrayBuffer = await file.arrayBuffer();
    const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
    const duration = audioBuffer.duration;
    // Extract high-resolution peaks (15-20 samples per second) so pauses and valleys are finely resolved
    const targetSamples = Math.min(10000, Math.max(1200, Math.floor((duration || 30) * 15)));
    const peaks = extractAudioPeaks(audioBuffer, targetSamples);
    const detectedPhrases = detectAudioSpeechPhrases(audioBuffer);

    await audioContext.close();
    return { duration, peaks, audioUrl, detectedPhrases };
  } catch (err) {
    console.warn('Audio decoding fallback to synthetic waveform:', err);
    const duration = await new Promise<number>((resolve) => {
      const tempAudio = new Audio();
      tempAudio.src = audioUrl;
      tempAudio.onloadedmetadata = () => {
        resolve(tempAudio.duration || 28.0);
      };
      tempAudio.onerror = () => {
        resolve(28.0);
      };
    });

    return {
      duration,
      peaks: generateSyntheticPeaks(samplesCount),
      audioUrl,
      detectedPhrases: generateSyntheticSpeechPhrases(duration),
    };
  }
}

/**
 * Parses script beat text into structured beats and aligns each beat to detected spoken audio phrases.
 * Supports:
 *  - Numbered beats: '1. “At 8:17 on a Tuesday morning,”'
 *  - Range timestamps: '[00:00 - 00:03.45] 1. At 8:17 on a Tuesday morning'
 *  - Single timestamps: '00:04 Dramatic reveal'
 *  - Plain text lines aligned to speech phrase onsets & offsets!
 */
export function parseScriptBeats(
  text: string,
  totalAudioDuration: number = 60,
  detectedPhrases?: DetectedSpeechPhrase[]
): ScriptBeat[] {
  // 1. Normalize brackets and multi-beat lines
  let normalized = text.trim();
  // Strip outer array brackets if present (e.g. `[1. ... 270. ...]`)
  if (normalized.startsWith('[') && normalized.endsWith(']')) {
    normalized = normalized.slice(1, -1).trim();
  } else if (normalized.startsWith('[')) {
    normalized = normalized.slice(1).trim();
  }

  // Ensure each numbered beat (e.g. `1. `, `2. `, `270. `) is preceded by a newline even if pasted on one line
  normalized = normalized.replace(/([”"'\w\s,;.])\s+(\d{1,4}\.\s*["“']?)/g, '$1\n$2');

  const rawLines = normalized
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && l !== '[' && l !== ']');

  if (rawLines.length === 0) {
    return [];
  }

  // Pre-process: merge isolated 'Beat X:' or 'Scene X:' header lines with the subsequent text line
  const mergedLines: string[] = [];
  const headerOnlyRegex = /^(?:beat|scene)\s*(\d+)\s*[:.\-]?$/i;
  for (let i = 0; i < rawLines.length; i++) {
    const curr = rawLines[i];
    const headerMatch = curr.match(headerOnlyRegex);
    if (headerMatch && i + 1 < rawLines.length && !rawLines[i + 1].match(headerOnlyRegex)) {
      mergedLines.push(`Beat ${headerMatch[1]}: ${rawLines[i + 1]}`);
      i++; // Skip the merged text line
    } else {
      mergedLines.push(curr);
    }
  }

  // Regex for range timestamps: [00:00 - 00:03.45] or 00:00 - 00:03.45
  const rangeTimestampRegex = /^(?:\[?(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]?\s*(?:-|to)\s*\[?(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]?)\s*[-:]?\s*(.*)$/i;
  // Regex for single timestamp: [00:04] or 00:04 or 4.5s
  const singleTimestampRegex = /^(?:\[?(\d{1,2}):(\d{2})(?::(\d{2}))?\]?|(\d+(?:\.\d+)?s?))\s*[-:]?\s*(.*)$/i;
  // Regex for beat numbering: Beat 1:, Scene 1:, 1., 1), #1, [1], 1 -, 23a., 23b)
  const beatNumberRegex = /^(?:\[)?\s*(?:(?:beat|scene)\s*|#)?(\d+[a-z]?|[a-z]+\d*)(?:\.|\)|\]|:|\s*-)\s*(.*)$/i;

  const parsedItems: {
    exactId: string;
    startTime: number | null;
    endTime: number | null;
    beatNumber?: number;
    text: string;
    rawLine: string;
  }[] = [];

  mergedLines.forEach((line, index) => {
    let raw = line;
    let startTime: number | null = null;
    let endTime: number | null = null;
    let beatNumber: number | undefined = undefined;
    let exactId: string = String(index + 1);

    // 1. Check range timestamp first
    const rangeMatch = raw.match(rangeTimestampRegex);
    if (rangeMatch) {
      const startMins = parseInt(rangeMatch[1], 10);
      const startSecs = parseInt(rangeMatch[2], 10);
      const startMs = rangeMatch[3] ? parseFloat(`0.${rangeMatch[3]}`) : 0;
      startTime = startMins * 60 + startSecs + startMs;

      const endMins = parseInt(rangeMatch[4], 10);
      const endSecs = parseInt(rangeMatch[5], 10);
      const endMs = rangeMatch[6] ? parseFloat(`0.${rangeMatch[6]}`) : 0;
      endTime = endMins * 60 + endSecs + endMs;

      raw = rangeMatch[7] || '';
    } else {
      // 2. Check single timestamp
      const singleMatch = raw.match(singleTimestampRegex);
      if (singleMatch) {
        if (singleMatch[1] !== undefined && singleMatch[2] !== undefined) {
          const mins = parseInt(singleMatch[1], 10);
          const secs = parseInt(singleMatch[2], 10);
          const frames = singleMatch[3] ? parseInt(singleMatch[3], 10) / 30 : 0;
          startTime = mins * 60 + secs + frames;
        } else if (singleMatch[4] !== undefined) {
          startTime = parseFloat(singleMatch[4].replace('s', ''));
        }
        raw = singleMatch[5] || '';
      }
    }

    // 3. Extract exact beat ID if present (e.g. 23a, 23b, Beat 1: or 1.)
    const beatMatch = raw.match(beatNumberRegex);
    if (beatMatch && beatMatch[1] !== undefined) {
      exactId = beatMatch[1].trim();
      const parsedNum = parseInt(exactId, 10);
      beatNumber = Number.isFinite(parsedNum) ? parsedNum : index + 1;
      raw = beatMatch[2] !== undefined ? beatMatch[2] : '';
    } else {
      beatNumber = index + 1;
      exactId = String(beatNumber);
    }

    // 4. Clean text: strip trailing bracket, comma, and surrounding quotes
    let cleanText = raw.trim();
    // Strip trailing bracket from end of script array (e.g. `..." ]` or `...”]`)
    cleanText = cleanText.replace(/\]+$/, '').trim();
    // Strip trailing comma or semicolon
    cleanText = cleanText.replace(/[,;]+$/, '').trim();

    // Strip surrounding quotes
    if (
      (cleanText.startsWith('“') && cleanText.endsWith('”')) ||
      (cleanText.startsWith('"') && cleanText.endsWith('"')) ||
      (cleanText.startsWith('‘') && cleanText.endsWith('’')) ||
      (cleanText.startsWith("'") && cleanText.endsWith("'"))
    ) {
      cleanText = cleanText.substring(1, cleanText.length - 1).trim();
    }
    // Clean remaining trailing bracket or comma
    cleanText = cleanText.replace(/\]+$/, '').replace(/[,;]+$/, '').trim();

    parsedItems.push({
      exactId,
      startTime,
      endTime,
      beatNumber,
      text: cleanText,
      rawLine: line,
    });
  });

  const count = parsedItems.length;
  const result: ScriptBeat[] = [];
  const effectiveAudioDuration = totalAudioDuration > 0 ? totalAudioDuration : Math.max(28.0, count * 1.95);

  // Compute textual speech weights for beats lacking explicit timestamps
  const weights = parsedItems.map((item) => {
    const text = (item.text || '').trim();
    const words = text.split(/\s+/).filter(Boolean);
    const wordCount = Math.max(1, words.length);
    const hasFullStop = /[.?!]$/.test(text);
    const hasPausePunct = /[,;:]$/.test(text);
    const punctBonus = hasFullStop ? 1.4 : hasPausePunct ? 0.7 : 0.3;
    return wordCount + punctBonus;
  });
  const totalWeight = weights.reduce((sum, w) => sum + w, 0) || 1;

  let accumulatedWeight = 0;

  for (let i = 0; i < count; i++) {
    const item = parsedItems[i];
    let timeSeconds: number;
    let endTimeSeconds: number | undefined = item.endTime !== null ? item.endTime : undefined;

    if (item.startTime !== null) {
      timeSeconds = item.startTime;
    } else if (detectedPhrases && detectedPhrases.length >= count) {
      // Direct speech phrase alignment from master clock!
      const phrase = detectedPhrases[i];
      timeSeconds = phrase.startTime;
      if (endTimeSeconds === undefined) {
        endTimeSeconds = phrase.endTime;
      }
    } else {
      // Proportional acoustic speech distribution based on sentence length and pauses
      timeSeconds = Math.round((accumulatedWeight / totalWeight) * effectiveAudioDuration * 100) / 100;
      accumulatedWeight += weights[i];
      const nextTime = Math.round((accumulatedWeight / totalWeight) * effectiveAudioDuration * 100) / 100;
      if (endTimeSeconds === undefined) {
        const span = Math.max(0.4, nextTime - timeSeconds);
        const spokenSpan = Math.max(0.3, Math.min(span * 0.88, span - 0.15));
        endTimeSeconds = Math.round((timeSeconds + spokenSpan) * 100) / 100;
      }
    }

    // Extract keyword for visual matching
    const words = item.text.split(/\s+/).filter((w) => w.length > 3);
    const keyword = words.length > 0 ? words[0].replace(/[^a-zA-Z]/g, '') : undefined;

    result.push({
      id: item.exactId || String(item.beatNumber || i + 1),
      timeSeconds,
      endTimeSeconds,
      hasExplicitTimestamp: item.startTime !== null,
      beatNumber: item.beatNumber || i + 1,
      text: item.text,
      rawText: item.rawLine,
      keyword,
    });
  }

  return result.sort((a, b) => (a.timeSeconds ?? 0) - (b.timeSeconds ?? 0));
}

/**
 * Extract image files from a .zip archive locally in browser.
 * Supports .png, .jpg, .jpeg, .webp, .avif, .gif, .svg, .bmp.
 * Preserves exact filenames for transcript matching.
 */
export type ExtractedZipMedia = MediaItem[] & {
  scriptText?: string;
  srtText?: string;
  ignoredFiles?: string[];
  blobsById?: Map<string, { blob: Blob; mimeType: string; size: number }>;
};

/**
 * Probes a video URL or Blob to extract its real duration, dimensions, and a frame thumbnail.
 */
export async function probeVideoMetadata(
  objectUrl: string,
  fallbackDuration: number = 6.0
): Promise<{
  duration: number;
  width: number;
  height: number;
  thumbnailUrl: string;
}> {
  if (typeof document === 'undefined') {
    return {
      duration: fallbackDuration,
      width: 1280,
      height: 720,
      thumbnailUrl: objectUrl,
    };
  }

  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.crossOrigin = 'anonymous';

    let settled = false;
    const finish = (res: { duration: number; width: number; height: number; thumbnailUrl: string }) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {}
      resolve(res);
    };

    const timeoutId = setTimeout(() => {
      finish({
        duration:
          video.duration && Number.isFinite(video.duration) && video.duration > 0
            ? Math.round(video.duration * 1000) / 1000
            : fallbackDuration,
        width: video.videoWidth || 1280,
        height: video.videoHeight || 720,
        thumbnailUrl: objectUrl,
      });
    }, 2500);

    video.onloadedmetadata = () => {
      const dur =
        video.duration && Number.isFinite(video.duration) && video.duration > 0
          ? Math.round(video.duration * 1000) / 1000
          : fallbackDuration;
      const w = video.videoWidth || 1280;
      const h = video.videoHeight || 720;

      // Seek to a representative frame (20% in or 0.3s) to capture a thumbnail
      const seekTarget = Math.min(Math.max(0.05, dur * 0.2), Math.max(0, dur - 0.05));
      video.onseeked = () => {
        let thumb = objectUrl;
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 320;
          canvas.height = 180;
          const ctx = canvas.getContext('2d');
          if (ctx && video.videoWidth > 0) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            thumb = canvas.toDataURL('image/jpeg', 0.78);
          }
        } catch {}
        finish({
          duration: dur,
          width: w,
          height: h,
          thumbnailUrl: thumb,
        });
      };

      try {
        video.currentTime = seekTarget;
      } catch {
        finish({
          duration: dur,
          width: w,
          height: h,
          thumbnailUrl: objectUrl,
        });
      }
    };

    video.onerror = () => {
      finish({
        duration: fallbackDuration,
        width: 1280,
        height: 720,
        thumbnailUrl: objectUrl,
      });
    };

    video.src = objectUrl;
  });
}

/**
 * Extract video, image, audio, and script/SRT files from a .zip archive locally in browser.
 * Filters out unwanted metadata files (manifest.json, visual_renamer_manifest.json, etc.).
 * If script_mapping.txt or script.txt or .srt is present, automatically extracts them.
 */
export async function extractZipArchive(file: File): Promise<ExtractedZipMedia> {
  const zip = new JSZip();
  const loadedZip = await zip.loadAsync(file);
  const mediaItems: MediaItem[] = [];
  const ignoredFiles: string[] = [];
  const blobsById = new Map<string, { blob: Blob; mimeType: string; size: number }>();
  let detectedScriptText: string | undefined = undefined;
  let detectedSrtText: string | undefined = undefined;

  const imageRegex = /\.(png|jpe?g|webp|avif|gif|svg|bmp)$/i;
  const audioRegex = /\.(mp3|wav|m4a|aac|ogg|flac)$/i;
  const videoRegex = /\.(mp4|webm|mov|m4v|mkv)$/i;

  const entries = Object.keys(loadedZip.files);
  for (const rawPath of entries) {
    const zipEntry = loadedZip.files[rawPath];
    // Filter OS junk and directories
    if (
      zipEntry.dir ||
      rawPath.includes('__MACOSX') ||
      rawPath.split('/').some((part) => part.startsWith('.') || part.startsWith('._'))
    ) {
      const skippedName = rawPath.split('/').pop() || rawPath;
      if (skippedName && !zipEntry.dir) ignoredFiles.push(skippedName);
      continue;
    }

    const simpleName = rawPath.split('/').pop() || rawPath;
    const lowerName = simpleName.toLowerCase();

    // Check for SRT subtitles inside zip
    if (lowerName.endsWith('.srt')) {
      try {
        const textContent = await zipEntry.async('string');
        if (textContent && textContent.trim().length > 0) {
          detectedSrtText = textContent.trim();
        }
      } catch (err) {
        console.warn('Failed to read SRT text from zip entry:', err);
      }
      ignoredFiles.push(`${simpleName} (loaded as SRT)`);
      continue;
    }

    // Check for script inside zip
    if (
      lowerName === 'script_mapping.txt' ||
      lowerName === 'script.txt' ||
      lowerName === 'beats.txt' ||
      lowerName === 'transcript.txt'
    ) {
      try {
        const textContent = await zipEntry.async('string');
        if (textContent && textContent.trim().length > 0) {
          detectedScriptText = textContent.trim();
        }
      } catch (err) {
        console.warn('Failed to read script text from zip entry:', err);
      }
      ignoredFiles.push(`${simpleName} (loaded as script)`);
      continue;
    }

    // Filter unneeded manifests, metadata, cache, and system files
    if (
      lowerName === 'manifest.json' ||
      lowerName === 'visual_renamer_manifest.json' ||
      lowerName === 'metadata.json' ||
      lowerName === 'project.json' ||
      lowerName === 'package.json' ||
      lowerName === 'thumbs.db' ||
      lowerName === 'desktop.ini' ||
      lowerName.endsWith('.json') ||
      lowerName.endsWith('.ini') ||
      lowerName.endsWith('.db') ||
      lowerName.endsWith('.log') ||
      lowerName.endsWith('.md') ||
      lowerName.endsWith('.txt')
    ) {
      ignoredFiles.push(simpleName);
      continue;
    }

    // Process media files
    const extension = simpleName.split('.').pop()?.toLowerCase() || '';
    if (imageRegex.test(simpleName)) {
      const mimeMap: Record<string, string> = {
        png: 'image/png',
        jpg: 'image/jpeg',
        jpeg: 'image/jpeg',
        webp: 'image/webp',
        avif: 'image/avif',
        gif: 'image/gif',
        svg: 'image/svg+xml',
        bmp: 'image/bmp',
      };
      const mimeType = mimeMap[extension] || 'image/png';
      const arrayBuffer = await zipEntry.async('arraybuffer');
      const typedBlob = new Blob([arrayBuffer], { type: mimeType });
      const objectUrl = registerObjectUrl(URL.createObjectURL(typedBlob));
      const itemId = `zip-media-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

      blobsById.set(itemId, { blob: typedBlob, mimeType, size: typedBlob.size });
      mediaItems.push({
        id: itemId,
        name: simpleName,
        originalFilename: simpleName,
        format: extension,
        type: 'image',
        url: objectUrl,
        thumbnailUrl: objectUrl,
        duration: 5,
        sizeLabel: `${(typedBlob.size / 1024).toFixed(0)} KB`,
        category: 'ai-extracted',
      });
    } else if (audioRegex.test(simpleName)) {
      const audioMimeMap: Record<string, string> = {
        mp3: 'audio/mpeg',
        wav: 'audio/wav',
        m4a: 'audio/mp4',
        aac: 'audio/aac',
        ogg: 'audio/ogg',
        flac: 'audio/flac',
      };
      const mimeType = audioMimeMap[extension] || 'audio/mpeg';
      const arrayBuffer = await zipEntry.async('arraybuffer');
      const typedBlob = new Blob([arrayBuffer], { type: mimeType });
      const objectUrl = registerObjectUrl(URL.createObjectURL(typedBlob));
      const itemId = `zip-audio-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

      blobsById.set(itemId, { blob: typedBlob, mimeType, size: typedBlob.size });
      mediaItems.push({
        id: itemId,
        name: simpleName,
        originalFilename: simpleName,
        format: extension,
        type: 'audio',
        url: objectUrl,
        duration: 30, // Default estimate; will be read on playback
        sizeLabel: `${(typedBlob.size / (1024 * 1024)).toFixed(1)} MB`,
        category: 'uploads',
      });
    } else if (videoRegex.test(simpleName)) {
      const videoMimeMap: Record<string, string> = {
        mp4: 'video/mp4',
        webm: 'video/webm',
        mov: 'video/quicktime',
        m4v: 'video/mp4',
        mkv: 'video/x-matroska',
      };
      const mimeType = videoMimeMap[extension] || 'video/mp4';
      const arrayBuffer = await zipEntry.async('arraybuffer');
      const typedBlob = new Blob([arrayBuffer], { type: mimeType });
      const objectUrl = registerObjectUrl(URL.createObjectURL(typedBlob));
      const meta = await probeVideoMetadata(objectUrl, 6.0);
      const itemId = `zip-video-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

      blobsById.set(itemId, { blob: typedBlob, mimeType, size: typedBlob.size });
      mediaItems.push({
        id: itemId,
        name: simpleName,
        originalFilename: simpleName,
        format: extension,
        type: 'video',
        url: objectUrl,
        thumbnailUrl: meta.thumbnailUrl,
        duration: meta.duration,
        width: meta.width,
        height: meta.height,
        sizeLabel:
          typedBlob.size >= 1024 * 1024
            ? `${(typedBlob.size / (1024 * 1024)).toFixed(1)} MB`
            : `${Math.max(1, Math.round(typedBlob.size / 1024))} KB`,
        category: 'uploads',
      });
    } else {
      ignoredFiles.push(simpleName);
    }
  }

  const result = mediaItems as ExtractedZipMedia;
  result.scriptText = detectedScriptText;
  result.srtText = detectedSrtText;
  result.ignoredFiles = ignoredFiles;
  result.blobsById = blobsById;

  return result;
}

/**
 * Generates a real in-memory .ZIP archive containing named image files
 * for instant testing of ZIP ingestion and transcript-filename matching.
 */
export async function createSampleImageZipArchive(): Promise<File> {
  const zip = new JSZip();

  const sampleSpecs = [
    {
      name: 'you wake up in the morning.png',
      title: 'YOU WAKE UP IN THE MORNING',
      subtitle: 'Sunlight enters window on bedroom alarm clock',
      bg1: '#1b2a4a',
      bg2: '#0b162c',
      accent: '#ffd600',
    },
    {
      name: 'you walk into the bathroom.png',
      title: 'YOU WALK INTO THE BATHROOM',
      subtitle: 'Entering bathroom with clean mirror and tiled walls',
      bg1: '#132e35',
      bg2: '#081c22',
      accent: '#00d2ff',
    },
    {
      name: 'you turn on the tap.png',
      title: 'YOU TURN ON THE TAP',
      subtitle: 'Hand twists polished chrome water faucet',
      bg1: '#1a1d29',
      bg2: '#0f1118',
      accent: '#00e5ff',
    },
    {
      name: 'nothing.png',
      title: 'NOTHING',
      subtitle: 'Dry faucet spout, eerie silence and zero water drops',
      bg1: '#141414',
      bg2: '#080808',
      accent: '#ff5252',
    },
    {
      name: 'you try it again.png',
      title: 'YOU TRY IT AGAIN',
      subtitle: 'Puzzled expression trying faucet handle again',
      bg1: '#261b38',
      bg2: '#130a1e',
      accent: '#bb86fc',
    },
    {
      name: '1. “At 8:17 on a Tuesday morning,”.png',
      title: '1. AT 8:17 ON A TUESDAY MORNING',
      subtitle: 'Corporate clock reads 08:17 AM in central control room',
      bg1: '#0d1b2a',
      bg2: '#1b263b',
      accent: '#00d2ff',
    },
    {
      name: '2. “the server room went completely dark,”.png',
      title: '2. SERVER ROOM WENT COMPLETELY DARK',
      subtitle: 'Emergency power failure and offline server banks',
      bg1: '#101014',
      bg2: '#1a1a24',
      accent: '#00e676',
    },
    {
      name: '3. “and the security alarms began flashing red,”.png',
      title: '3. ALARMS BEGAN FLASHING RED',
      subtitle: 'High-security perimeter sirens and red strobe beacons',
      bg1: '#3d0c11',
      bg2: '#1a0507',
      accent: '#ff1744',
    },
    {
      name: '4. “Thirty floors below the street level,”.png',
      title: '4. THIRTY FLOORS BELOW GROUND',
      subtitle: 'Deep subterranean bunker access elevators',
      bg1: '#212529',
      bg2: '#343a40',
      accent: '#ffd600',
    },
    {
      name: '5. “the vault door swung wide open,”.png',
      title: '5. VAULT DOOR SWUNG WIDE OPEN',
      subtitle: 'Heavy reinforced titanium vault unlocked',
      bg1: '#1c1936',
      bg2: '#2c254b',
      accent: '#7c4dff',
    },
    {
      name: '01_intro_hook.png',
      title: '01 INTRO HOOK',
      subtitle: 'The paradigm of video production shifted',
      bg1: '#00d2ff',
      bg2: '#003366',
      accent: '#ffffff',
    },
    {
      name: '02_tempo_cadence.png',
      title: '02 TEMPO & CADENCE',
      subtitle: 'Intelligent beats detect speech pauses',
      bg1: '#7c4dff',
      bg2: '#2c0066',
      accent: '#00e5ff',
    },
    {
      name: '03_multitrack_timeline.png',
      title: '03 MULTI-TRACK TIMELINE',
      subtitle: 'Real-time multi-track timeline precision',
      bg1: '#ff007f',
      bg2: '#4a0026',
      accent: '#ffd600',
    },
  ];

  for (const spec of sampleSpecs) {
    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 720;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      // Draw modern gradient backdrop
      const gradient = ctx.createLinearGradient(0, 0, 1280, 720);
      gradient.addColorStop(0, spec.bg1);
      gradient.addColorStop(1, spec.bg2);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 1280, 720);

      // Subtle tech grid pattern
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1;
      for (let x = 0; x < 1280; x += 60) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 720);
        ctx.stroke();
      }
      for (let y = 0; y < 720; y += 60) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(1280, y);
        ctx.stroke();
      }

      // Title & typography
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 54px sans-serif';
      ctx.fillText(spec.title, 80, 320);

      ctx.fillStyle = spec.accent;
      ctx.font = '28px sans-serif';
      ctx.fillText(spec.subtitle, 80, 380);

      // Filename badge
      ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
      ctx.beginPath();
      ctx.roundRect(80, 430, 480, 48, 8);
      ctx.fill();

      ctx.fillStyle = '#00d2ff';
      ctx.font = 'bold 20px monospace';
      ctx.fillText(`FILENAME: ${spec.name}`, 100, 462);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/png')
      );
      if (blob) {
        zip.file(spec.name, blob);
      }
    }
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  return new File([zipBlob], 'capcut_project_assets.zip', {
    type: 'application/zip',
  });
}

/**
 * Format time in seconds to CapCut standard timecode: HH:MM:SS:FF
 */
export function formatTimecode(seconds: number, fps: number = 30): string {
  if (isNaN(seconds) || seconds < 0) seconds = 0;
  const totalFrames = Math.floor(seconds * fps);
  const ff = String(totalFrames % fps).padStart(2, '0');
  const totalSeconds = Math.floor(seconds);
  const ss = String(totalSeconds % 60).padStart(2, '0');
  const totalMinutes = Math.floor(totalSeconds / 60);
  const mm = String(totalMinutes % 60).padStart(2, '0');
  const hh = String(Math.floor(totalMinutes / 60)).padStart(2, '0');

  return `${hh}:${mm}:${ss}:${ff}`;
}

const cachedVoiceoverUrls = new Map<number, string>();

/**
 * Generates an audible synthetic voiceover WAV audio file using PCM data.
 * Features speech-like formant harmonics and pauses, so user hears real audio in sync.
 * Dynamically creates WAV audio for specified duration (up to 120s buffer, cleanly looped).
 */
export function getAudibleVoiceoverUrl(duration: number = 28): string {
  const roundedDur = Math.round(duration);
  if (cachedVoiceoverUrls.has(roundedDur)) {
    return cachedVoiceoverUrls.get(roundedDur)!;
  }

  // Synthesize up to 120s buffer (compact ~5MB WAV)
  const synthDuration = Math.min(Math.max(duration, 10), 120);
  const sampleRate = 22050;
  const numChannels = 1;
  const numSamples = Math.floor(sampleRate * synthDuration);
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  // RIFF identifier
  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // Subchunk1Size (16 for PCM)
  view.setUint16(20, 1, true); // AudioFormat 1 = PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true); // ByteRate
  view.setUint16(32, numChannels * 2, true); // BlockAlign
  view.setUint16(34, 16, true); // BitsPerSample
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  // Synthesize speech-like voice cadence (syllables, formant harmonics, breath pauses)
  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    // Natural phrase pauses every ~2.8s
    const cycle = t % 2.8;
    const isPause = cycle > 2.35;

    let sample = 0;
    if (!isPause) {
      // Formant synthesis (vocal fundamentals ~130Hz + harmonic overtones)
      const f0 = 130 + Math.sin(t * 4.5) * 15;
      const f1 = f0 * 2;
      const f2 = f0 * 3.5;
      const syllableEnvelope = Math.sin(t * 12) * 0.5 + 0.5;

      const voice = (
        Math.sin(2 * Math.PI * f0 * t) * 0.4 +
        Math.sin(2 * Math.PI * f1 * t) * 0.25 +
        Math.sin(2 * Math.PI * f2 * t) * 0.15
      ) * syllableEnvelope;

      // Soft ambient background warmth
      const ambient = Math.sin(2 * Math.PI * 65 * t) * 0.08;

      sample = Math.max(-1, Math.min(1, voice + ambient)) * 0.35;
    }

    const intSample = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
    view.setInt16(offset, intSample, true);
    offset += 2;
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  const url = registerObjectUrl(URL.createObjectURL(blob));
  cachedVoiceoverUrls.set(roundedDur, url);
  return url;
}

