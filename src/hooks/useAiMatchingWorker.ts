import { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import {
  MediaItem,
  ScriptBeat,
  TimelineClip,
  BatchSyncLog,
  DetectedSpeechPhrase,
  MatchedBeatData,
  SrtCue,
  ShortClipExtendMode,
} from '../types';
import {
  parseAudioFile,
  extractZipArchive,
  createSampleImageZipArchive,
  generateSyntheticSpeechPhrases,
  registerObjectUrl,
  getAudibleVoiceoverUrl,
  probeVideoMetadata,
} from '../utils/audioWaveform';
import { parseScriptBeatsWithExactIds } from '../utils/srtAlignmentEngine';
import { getStickmanVoiceoverWavUrl } from '../utils/stickmanNarration';
import {
  matchBeatsToImages,
  alignBeatsToAudio,
  validateMatchingEngineData,
  buildTimelineClipsFromMatchedBeats,
  ValidationResult,
  calculateHoldVisualClips,
  generateTimelineClipsForBatch,
  computeVideoClipFit,
  cleanUploadedFilename,
  parseMediaFilenameMetadata,
} from '../utils/matchingEngine';
import { parseSrt } from '../utils/srtParser';
import { SAMPLE_BEAT_PRESETS } from '../utils/sampleData';
import { generate270SampleImages, createSvgDataUrl } from '../utils/scriptPresets';
import {
  StoredMediaAsset,
  StoredMatchingWorkspace,
  loadAllMediaAssets,
  saveMediaAssetFromBlob,
  saveMediaAssetsBatch,
  saveMatchingWorkspaceState,
  saveMatchingWorkspaceSyncBackup,
  loadMatchingWorkspaceState,
  storedAssetToMediaItem,
  getOrReviveBlobUrl,
} from '../utils/persistentProjectStorage';

function sortVisualItemsByBeatNumber(items: MediaItem[]): MediaItem[] {
  return [...items].sort((a, b) => {
    const metaA = parseMediaFilenameMetadata(a.originalFilename || a.name || '');
    const metaB = parseMediaFilenameMetadata(b.originalFilename || b.name || '');
    const numA = metaA.primaryBeatNumber;
    const numB = metaB.primaryBeatNumber;

    if (numA !== null && numB !== null) {
      if (numA !== numB) return numA - numB;
      return (metaA.primaryBeatId || '').localeCompare(metaB.primaryBeatId || '', undefined, {
        numeric: true,
        sensitivity: 'base',
      });
    }
    if (numA !== null) return -1;
    if (numB !== null) return 1;
    return 0;
  });
}

export const SAMPLE_GREAT_BLACKOUT_SRT = `1
00:00:00,000 --> 00:00:01,800
At 8:17 on a Tuesday morning,

2
00:00:01,800 --> 00:00:03,200
the lights go out.

3
00:00:03,200 --> 00:00:04,800
Nobody panics.

4
00:00:04,800 --> 00:00:06,200
Power cuts happen all the time.

5
00:00:06,200 --> 00:00:07,600
You wait a few seconds.

6
00:00:07,600 --> 00:00:08,400
Nothing.

7
00:00:08,400 --> 00:00:09,600
You check your phone,

8
00:00:09,600 --> 00:00:11,000
it still has battery.

9
00:00:11,000 --> 00:00:12,400
The internet still works.

10
00:00:12,400 --> 00:00:14,000
So you assume the power will be back soon.

11
00:00:14,000 --> 00:00:15,600
Then the traffic lights stop working.

12
00:00:15,600 --> 00:00:17,200
Cars begin piling up at intersections.

13
00:00:17,200 --> 00:00:18,600
Elevators stop between floors.

14
00:00:18,600 --> 00:00:20,200
Train systems start shutting down.`;

export interface AiMatchingWorkerOptions {
  onProgressiveUpdate?: (data: {
    allClips: TimelineClip[];
    currentTime: number;
    isFinished: boolean;
    audioItem?: MediaItem;
    extractedImages?: MediaItem[];
  }) => void;
  onAutoSyncComplete?: (result: {
    audioItem: MediaItem;
    extractedImages: MediaItem[];
    newClips: TimelineClip[];
    totalDuration: number;
  }) => void;
  onAddMediaItems?: (items: MediaItem[]) => void;
  existingMediaList: MediaItem[];
}

export function useAiMatchingWorker({
  onProgressiveUpdate,
  onAutoSyncComplete,
  onAddMediaItems,
  existingMediaList,
}: AiMatchingWorkerOptions) {
  // 1. Audio file state (voiceover master clock)
  const [selectedAudio, setSelectedAudio] = useState<{
    assetId?: string;
    isSample?: boolean;
    file: File | null;
    name: string;
    duration: number;
    audioUrl: string;
    peaks: number[];
    detectedPhrases?: DetectedSpeechPhrase[];
  } | null>(null);
  const [isParsingAudio, setIsParsingAudio] = useState(false);

  // 2. Images state (uploaded files or extracted from zip)
  const [extractedImages, setExtractedImages] = useState<MediaItem[]>([]);
  const [isExtractingZip, setIsExtractingZip] = useState(false);
  const [zipFileName, setZipFileName] = useState<string | null>(null);

  // 3. Script text (starts empty without demo presets)
  const [scriptText, setScriptText] = useState<string>('');

  // 3b. SRT Subtitle State (Authoritative Speech Timing Source)
  const [srtCues, setSrtCues] = useState<SrtCue[]>([]);
  const [srtFileName, setSrtFileName] = useState<string | null>(null);
  const [rawSrtText, setRawSrtText] = useState<string>('');

  // Track hydration so initial mount never clobbers persisted workspace
  const [hasHydratedMatching, setHasHydratedMatching] = useState(false);
  const userMutatedMatchingRef = useRef(false);
  const markMatchingMutated = useCallback(() => {
    userMutatedMatchingRef.current = true;
  }, []);

  const handleSrtUpload = useCallback(async (file: File) => {
    try {
      markMatchingMutated();
      const text = await file.text();
      const cues = parseSrt(text);
      setRawSrtText(text);
      setSrtCues(cues);
      setSrtFileName(cleanUploadedFilename(file.name));
    } catch (err) {
      console.error('Failed to parse SRT file:', err);
    }
  }, [markMatchingMutated]);

  const handleSrtTextChange = useCallback((text: string) => {
    markMatchingMutated();
    setRawSrtText(text);
    const cues = parseSrt(text);
    setSrtCues(cues);
    if (cues.length > 0 && !srtFileName) {
      setSrtFileName('pasted_subtitles.srt');
    } else if (cues.length === 0) {
      setSrtFileName(null);
    }
  }, [srtFileName, markMatchingMutated]);

  const handleClearSrt = useCallback(() => {
    markMatchingMutated();
    setSrtCues([]);
    setSrtFileName(null);
    setRawSrtText('');
  }, [markMatchingMutated]);

  const handleLoadSampleSrt = useCallback(() => {
    markMatchingMutated();
    const cues = parseSrt(SAMPLE_GREAT_BLACKOUT_SRT);
    setRawSrtText(SAMPLE_GREAT_BLACKOUT_SRT);
    setSrtCues(cues);
    setSrtFileName('The_Great_Blackout_14_Beats.srt');
  }, [markMatchingMutated]);

  // 4. Processing status
  const [isMatching, setIsMatching] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [matchProgress, setMatchProgress] = useState(0);
  const [matchStep, setMatchStep] = useState<string>('');
  const [batchLogs, setBatchLogs] = useState<BatchSyncLog[]>([]);
  const [liveStreamTicks, setLiveStreamTicks] = useState<string[]>([]);
  const [currentBatchInfo, setCurrentBatchInfo] = useState<{ current: number; total: number } | null>(null);

  // 5. Engine Controls
  const [batchMode, setBatchMode] = useState<'line-by-line' | '30s-blocks'>('line-by-line');
  const [syncSpeed, setSyncSpeed] = useState<'watch' | 'fast' | 'instant'>('watch');
  const [shortClipMode, setShortClipMode] = useState<ShortClipExtendMode>('loop');
  const [muteBrollAudio, setMuteBrollAudio] = useState<boolean>(true);
  const [isGeneratingSampleVideos, setIsGeneratingSampleVideos] = useState<boolean>(false);

  // 6. Manual Image/Video Overrides (for user manual selection on any beat)
  const [manualOverrides, setManualOverrides] = useState<Record<number, MediaItem>>({});

  // Cancel / Pause refs
  const cancelSyncRef = useRef<boolean>(false);
  const pauseSyncRef = useRef<boolean>(false);

  const [isPoolCleared, setIsPoolCleared] = useState(false);

  const handleClearImages = useCallback(() => {
    markMatchingMutated();
    setExtractedImages([]);
    setZipFileName(null);
    setManualOverrides({});
    setIsPoolCleared(true);
  }, [markMatchingMutated]);

  // Hydrate persisted Matching Engine workspace + active Blob URLs on mount
  useEffect(() => {
    let isMounted = true;

    async function hydrateMatchingWorkspace() {
      try {
        const [savedWorkspace, storedAssets] = await Promise.all([
          loadMatchingWorkspaceState().catch(() => null),
          loadAllMediaAssets().catch(() => [] as StoredMediaAsset[]),
        ]);

        if (!isMounted) return;
        if (userMutatedMatchingRef.current) {
          setHasHydratedMatching(true);
          return;
        }

        const assetMap = new Map<string, StoredMediaAsset>();
        storedAssets.forEach((a) => assetMap.set(a.id, a));

        if (savedWorkspace) {
          if (savedWorkspace.scriptText) setScriptText(savedWorkspace.scriptText);
          if (savedWorkspace.rawSrtText) setRawSrtText(savedWorkspace.rawSrtText);
          if (Array.isArray(savedWorkspace.srtCues)) setSrtCues(savedWorkspace.srtCues);
          if (savedWorkspace.srtFileName) setSrtFileName(savedWorkspace.srtFileName);
          if (savedWorkspace.zipFileName) setZipFileName(savedWorkspace.zipFileName);
          if (savedWorkspace.batchMode) setBatchMode(savedWorkspace.batchMode);
          if (savedWorkspace.syncSpeed) setSyncSpeed(savedWorkspace.syncSpeed);
          if (savedWorkspace.shortClipMode) setShortClipMode(savedWorkspace.shortClipMode);
          if (typeof savedWorkspace.muteBrollAudio === 'boolean') {
            setMuteBrollAudio(savedWorkspace.muteBrollAudio);
          }
          if (typeof savedWorkspace.isPoolCleared === 'boolean') {
            setIsPoolCleared(savedWorkspace.isPoolCleared);
          }
          if (Array.isArray(savedWorkspace.batchLogs) && savedWorkspace.batchLogs.length > 0) {
            setBatchLogs(savedWorkspace.batchLogs);
          }

          // Rehydrate selectedAudio from stored Blob or deterministic sample WAV
          if (savedWorkspace.selectedAudioMeta) {
            const meta = savedWorkspace.selectedAudioMeta;
            const storedAudioAsset = meta.assetId ? assetMap.get(meta.assetId) : undefined;
            if (storedAudioAsset) {
              const revivedUrl = getOrReviveBlobUrl(storedAudioAsset.id, storedAudioAsset.fileBlob);
              setSelectedAudio({
                assetId: storedAudioAsset.id,
                isSample: false,
                file: null,
                name: meta.name || storedAudioAsset.name,
                duration: storedAudioAsset.duration || meta.duration,
                audioUrl: revivedUrl,
                peaks: storedAudioAsset.waveformPeaks || meta.peaks || [],
                detectedPhrases: storedAudioAsset.detectedPhrases || meta.detectedPhrases,
              });
            } else if (meta.isSample) {
              const beatCount = parseScriptBeatsWithExactIds(savedWorkspace.scriptText || '').length;
              const sampleUrl =
                beatCount <= 20
                  ? getStickmanVoiceoverWavUrl()
                  : getAudibleVoiceoverUrl(meta.duration || 28);
              setSelectedAudio({
                assetId: meta.assetId,
                isSample: true,
                file: null,
                name: meta.name,
                duration: meta.duration,
                audioUrl: sampleUrl,
                peaks: meta.peaks || [],
                detectedPhrases: meta.detectedPhrases,
              });
            }
          }

          // Rehydrate extracted / uploaded visuals cleanly from IndexedDB Blobs
          const restoredImages: MediaItem[] = [];
          const seenIds = new Set<string>();
          const fallbackMap = new Map<string, MediaItem>();
          (savedWorkspace.extractedImageFallbacks || []).forEach((item) => {
            fallbackMap.set(item.id, item);
          });

          for (const imgId of savedWorkspace.extractedImageIds || []) {
            const asset = assetMap.get(imgId);
            if (asset) {
              restoredImages.push(storedAssetToMediaItem(asset));
              seenIds.add(imgId);
            } else {
              const fb = fallbackMap.get(imgId);
              if (fb && fb.url && !fb.url.startsWith('blob:')) {
                restoredImages.push(fb);
                seenIds.add(imgId);
              }
            }
          }

          if (restoredImages.length > 0) {
            setExtractedImages(sortVisualItemsByBeatNumber(restoredImages));
          }

          // Rehydrate manual beat overrides
          if (savedWorkspace.manualOverrideIds) {
            const restoredOverrides: Record<number, MediaItem> = {};
            Object.entries(savedWorkspace.manualOverrideIds).forEach(([k, mediaId]) => {
              const beatIdx = Number(k);
              const found =
                restoredImages.find((m) => m.id === mediaId) ||
                (assetMap.has(mediaId) ? storedAssetToMediaItem(assetMap.get(mediaId)!) : undefined);
              if (found && Number.isFinite(beatIdx)) {
                restoredOverrides[beatIdx] = found;
              }
            });
            if (Object.keys(restoredOverrides).length > 0) {
              setManualOverrides(restoredOverrides);
            }
          }
        } else if (storedAssets.length > 0) {
          // Fallback recovery if stored assets exist even without workspace record
          const latestAudio = storedAssets.find((a) => a.type === 'audio');
          if (latestAudio) {
            setSelectedAudio({
              assetId: latestAudio.id,
              isSample: false,
              file: null,
              name: latestAudio.name,
              duration: latestAudio.duration,
              audioUrl: getOrReviveBlobUrl(latestAudio.id, latestAudio.fileBlob),
              peaks: latestAudio.waveformPeaks || [],
              detectedPhrases: latestAudio.detectedPhrases,
            });
          }
        }
      } catch (err) {
        console.warn('Could not hydrate Matching Engine workspace:', err);
      } finally {
        if (isMounted) {
          setHasHydratedMatching(true);
        }
      }
    }

    hydrateMatchingWorkspace();
    return () => {
      isMounted = false;
    };
  }, []);

  // Build serializable Matching Workspace payload for autosave + pagehide flush
  const buildWorkspaceSnapshot = useCallback((): Omit<StoredMatchingWorkspace, 'id' | 'updatedAt'> => {
    const manualOverrideIds: Record<number, string> = {};
    Object.entries(manualOverrides).forEach(([k, item]) => {
      if (item?.id) manualOverrideIds[Number(k)] = item.id;
    });

    const extractedImageFallbacks = extractedImages.filter(
      (img) => img.url && !img.url.startsWith('blob:')
    );

    return {
      selectedAudioMeta: selectedAudio
        ? {
            assetId: selectedAudio.assetId,
            isSample: selectedAudio.isSample,
            name: selectedAudio.name,
            duration: selectedAudio.duration,
            peaks: selectedAudio.peaks,
            detectedPhrases: selectedAudio.detectedPhrases,
          }
        : null,
      extractedImageIds: extractedImages.map((img) => img.id),
      extractedImageFallbacks:
        extractedImageFallbacks.length > 0 ? extractedImageFallbacks : undefined,
      zipFileName,
      scriptText,
      srtCues,
      srtFileName,
      rawSrtText,
      batchMode,
      syncSpeed,
      shortClipMode,
      muteBrollAudio,
      manualOverrideIds,
      isPoolCleared,
      batchLogs: batchLogs.slice(-100),
    };
  }, [
    selectedAudio,
    extractedImages,
    zipFileName,
    scriptText,
    srtCues,
    srtFileName,
    rawSrtText,
    batchMode,
    syncSpeed,
    shortClipMode,
    muteBrollAudio,
    manualOverrides,
    isPoolCleared,
    batchLogs,
  ]);

  const latestWorkspaceSnapshotRef = useRef<Omit<StoredMatchingWorkspace, 'id' | 'updatedAt'> | null>(
    null
  );
  useEffect(() => {
    if (!hasHydratedMatching) return;
    latestWorkspaceSnapshotRef.current = buildWorkspaceSnapshot();
  }, [hasHydratedMatching, buildWorkspaceSnapshot]);

  // Debounced IndexedDB + Compact Backup save (immediate synchronous flush runs on pagehide/beforeunload/visibilitychange)
  useEffect(() => {
    if (!hasHydratedMatching) return;
    const snapshot = buildWorkspaceSnapshot();
    latestWorkspaceSnapshotRef.current = snapshot;

    const timer = setTimeout(() => {
      saveMatchingWorkspaceState(snapshot).catch(() => {});
    }, 350);

    return () => clearTimeout(timer);
  }, [hasHydratedMatching, buildWorkspaceSnapshot]);

  useEffect(() => {
    if (!hasHydratedMatching) return;
    const flushNow = () => {
      if (latestWorkspaceSnapshotRef.current) {
        saveMatchingWorkspaceSyncBackup(latestWorkspaceSnapshotRef.current);
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushNow();
    };
    window.addEventListener('pagehide', flushNow);
    window.addEventListener('beforeunload', flushNow);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', flushNow);
      window.removeEventListener('beforeunload', flushNow);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [hasHydratedMatching]);

  const resetMatchingWorkspace = useCallback(() => {
    userMutatedMatchingRef.current = false;
    setSelectedAudio(null);
    setExtractedImages([]);
    setZipFileName(null);
    setScriptText('');
    setSrtCues([]);
    setSrtFileName(null);
    setRawSrtText('');
    setManualOverrides({});
    setIsPoolCleared(false);
    setBatchLogs([]);
    setMatchStep('');
    setMatchProgress(0);
  }, []);

  // Combined pool of visual media (Videos + Images), sorted by detected beat number
  const availableVisualPool = useMemo(() => {
    if (isPoolCleared && extractedImages.length === 0) {
      return [];
    }
    const sourceList =
      extractedImages.length > 0
        ? extractedImages
        : existingMediaList
            .filter((m) => m.type !== 'audio')
            .map((item) => {
              const cleaned = cleanUploadedFilename(item.originalFilename || item.name);
              return {
                ...item,
                name: cleaned,
                originalFilename: cleaned,
                format: item.format || (item.type === 'video' ? 'mp4' : 'jpg'),
              };
            });
    return sortVisualItemsByBeatNumber(sourceList);
  }, [extractedImages, existingMediaList, isPoolCleared]);

  // Parse script beats preserving exact IDs e.g. "23a", "23b", "24".
  // If scriptText is empty, use SRT cues first so every cue keeps its exact authoritative timestamp,
  // or fall back to uploaded image/video filenames when neither script nor SRT is provided.
  const scriptBeats = useMemo<ScriptBeat[]>(() => {
    if (scriptText.trim().length > 0) {
      return parseScriptBeatsWithExactIds(scriptText);
    }
    if (srtCues.length > 0) {
      return srtCues.map((cue, idx) => ({
        id: String(cue.id || idx + 1),
        beatNumber: idx + 1,
        text: cue.text,
        rawText: `${cue.id || idx + 1}. ${cue.text}`,
        timeSeconds: cue.start,
        endTimeSeconds: cue.end,
        hasExplicitTimestamp: true,
      }));
    }
    if (availableVisualPool.length > 0) {
      return availableVisualPool.map((img, idx) => {
        const meta = parseMediaFilenameMetadata(img.originalFilename || img.name);
        const beatNum = meta.primaryBeatNumber ?? idx + 1;
        const exactId = meta.primaryBeatId || String(beatNum);
        const phraseText = meta.cleanPhrase || meta.stem || img.name;
        return {
          id: exactId,
          beatNumber: beatNum,
          text: phraseText,
          rawText: `${exactId}. ${phraseText}`,
          timeSeconds: idx * 2.0,
          hasExplicitTimestamp: false,
        };
      });
    }
    return [];
  }, [scriptText, srtCues, availableVisualPool]);

  // Authoritative Matched Beat Data Model:
  // Step 1: Responsibility 1 (Video/Image Matching via Filename, Beat Number, and Semantic Topic)
  // Step 2: Responsibility 2 (Authoritative SRT Timing or Speech Cadence Fallback + Video Trim/Loop/Freeze Rules)
  const matchedBeatsData = useMemo<MatchedBeatData[]>(() => {
    if (scriptBeats.length === 0) return [];
    // 1. Match beats to video/image filenames
    const matched = matchBeatsToImages(scriptBeats, availableVisualPool);
    // 2. Align timing to SRT authoritative speech-timing clock (or speech pause fallback)
    const aligned = alignBeatsToAudio(
      matched,
      selectedAudio?.duration || 28.0,
      selectedAudio?.detectedPhrases,
      selectedAudio?.peaks,
      srtCues,
      scriptBeats,
      shortClipMode
    );

    // Apply any manual clip overrides selected by user
    return aligned.map((beat) => {
      const override = manualOverrides[beat.beatIndex];
      if (override) {
        const beatDur = Math.max(0.2, beat.audioEnd - beat.audioStart);
        const isVid =
          override.type === 'video' ||
          /\.(mp4|mov|webm|m4v|mkv)$/i.test(override.originalFilename || override.name || '');
        const fit = isVid
          ? computeVideoClipFit(override.duration || 5, beatDur, shortClipMode)
          : undefined;
        return {
          ...beat,
          matchedImage: override,
          matchedFilename: override.originalFilename || override.name,
          matchConfidence: 1.0,
          matchReason: `Manually assigned by user: "${override.originalFilename || override.name}"`,
          isMatched: true,
          sourceDuration: override.duration,
          beatDuration: beatDur,
          clipFitAction: fit?.clipFitAction,
          clipFitSummary: fit?.clipFitSummary || `Image held for ${beatDur.toFixed(2)}s`,
        };
      }
      return beat;
    });
  }, [scriptBeats, availableVisualPool, selectedAudio, srtCues, manualOverrides, shortClipMode]);

  const handleManualAssignImage = useCallback((beatIndex: number, image: MediaItem) => {
    setManualOverrides((prev) => ({
      ...prev,
      [beatIndex]: image,
    }));
  }, []);

  const handleClearManualAssignment = useCallback((beatIndex: number) => {
    setManualOverrides((prev) => {
      const copy = { ...prev };
      delete copy[beatIndex];
      return copy;
    });
  }, []);

  // Timing & Data Validation
  const validationResult = useMemo<ValidationResult>(() => {
    return validateMatchingEngineData(matchedBeatsData, selectedAudio?.duration || 0);
  }, [matchedBeatsData, selectedAudio]);

  // Wait delay helper
  const waitDelay = useCallback((ms: number) => {
    return new Promise<boolean>((resolve) => {
      const start = Date.now();
      const check = () => {
        if (cancelSyncRef.current) {
          resolve(false);
          return;
        }
        if (pauseSyncRef.current) {
          setTimeout(check, 80);
          return;
        }
        if (Date.now() - start >= ms) {
          resolve(true);
        } else {
          setTimeout(check, 25);
        }
      };
      check();
    });
  }, []);

  // Upload Voice-over Audio (persisted permanently in IndexedDB)
  const handleAudioUpload = useCallback(async (file: File) => {
    markMatchingMutated();
    setIsParsingAudio(true);
    try {
      const { duration, peaks, audioUrl, detectedPhrases } = await parseAudioFile(file, 800);
      const assetId = `audio-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      let persistentUrl = audioUrl;
      try {
        const storedAudio = await saveMediaAssetFromBlob({
          id: assetId,
          blob: file,
          name: file.name,
          originalFilename: file.name,
          type: 'audio',
          duration,
          mimeType: file.type || 'audio/mpeg',
          waveformPeaks: peaks,
          detectedPhrases,
          category: 'uploads',
        });
        persistentUrl = getOrReviveBlobUrl(storedAudio.id, storedAudio.fileBlob);
      } catch (err) {
        console.warn('Could not persist uploaded voiceover blob to IndexedDB:', err);
      }

      setSelectedAudio({
        assetId,
        isSample: false,
        file,
        name: file.name,
        duration,
        audioUrl: persistentUrl,
        peaks,
        detectedPhrases,
      });
      if (onAddMediaItems) {
        onAddMediaItems([
          {
            id: assetId,
            name: file.name,
            originalFilename: file.name,
            type: 'audio',
            url: persistentUrl,
            duration,
            waveformPeaks: peaks,
            detectedPhrases,
            category: 'uploads',
          },
        ]);
      }
    } catch (err) {
      console.error('Failed to parse audio file:', err);
    } finally {
      setIsParsingAudio(false);
    }
  }, [onAddMediaItems, markMatchingMutated]);

  // Load Demo Voiceover Audio
  const handleLoadSampleAudio = useCallback(async () => {
    markMatchingMutated();
    setIsParsingAudio(true);
    try {
      const beatCount = scriptBeats.length;
      const duration = beatCount > 0 ? Math.max(28.0, beatCount * 1.95) : 28.0;
      const peaksCount = Math.min(1000, Math.max(400, Math.floor(duration * 2)));
      const peaks = Array.from({ length: peaksCount }, (_, i) => {
        const t = (i / peaksCount) * (duration / 2.8);
        const speech = Math.sin(t * 30) * 0.4 + Math.cos(t * 12) * 0.3;
        const pause = (t % 1.0 > 0.82) ? 0.05 : 0.45;
        return Math.max(0.04, Math.min(0.95, pause + Math.abs(speech) * 0.5));
      });
      const detectedPhrases = generateSyntheticSpeechPhrases(duration, beatCount > 0 ? beatCount : undefined);
      const audioUrl = beatCount <= 20 ? getStickmanVoiceoverWavUrl() : getAudibleVoiceoverUrl(duration);

      setSelectedAudio({
        assetId: `sample-audio-${Date.now()}`,
        isSample: true,
        file: null,
        name: beatCount <= 20
          ? 'The Great Blackout - Stickman Voiceover (14 Beats).wav'
          : beatCount >= 50
          ? `Voiceover_270_Beats_Master_${Math.round(duration)}s.wav`
          : 'Cadence_Voiceover_Master.wav',
        duration: beatCount <= 20 ? 22.0 : duration,
        audioUrl,
        peaks,
        detectedPhrases,
      });
    } finally {
      setIsParsingAudio(false);
    }
  }, [scriptBeats.length, markMatchingMutated]);

  // Generate 270 Matching Images Set matching current script beats
  const handleGenerateMatchingImages = useCallback(() => {
    const images = generate270SampleImages(scriptBeats);
    setExtractedImages(images);
    if (onAddMediaItems) {
      onAddMediaItems(images);
    }
  }, [scriptBeats, onAddMediaItems]);

  // Generate playable sample B-roll Video Clips (.webm) with realistic varied durations
  // (some longer than beats -> trimmed, some shorter than beats -> looped / freeze-held)
  const handleGenerateSampleVideoClips = useCallback(async () => {
    setIsGeneratingSampleVideos(true);
    try {
      const activeBeats =
        scriptBeats.length > 0
          ? scriptBeats
          : parseScriptBeatsWithExactIds(SAMPLE_BEAT_PRESETS[0].script);

      if (scriptBeats.length === 0) {
        setScriptText(SAMPLE_BEAT_PRESETS[0].script);
      }
      if (srtCues.length === 0) {
        handleLoadSampleSrt();
      }
      if (!selectedAudio) {
        await handleLoadSampleAudio();
      }

      const targetBeats = activeBeats.slice(0, 20);
      const generatedItems: MediaItem[] = [];

      // Check if browser supports rapid offscreen canvas MediaRecorder for true .webm video blobs
      const canRecordWebm =
        typeof window !== 'undefined' &&
        typeof MediaRecorder !== 'undefined' &&
        typeof HTMLCanvasElement !== 'undefined' &&
        typeof HTMLCanvasElement.prototype.captureStream === 'function';

      for (let i = 0; i < targetBeats.length; i++) {
        const beat = targetBeats[i];
        const beatNumStr = String(i + 1).padStart(2, '0');
        const slug = beat.text
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, '')
          .trim()
          .split(/\s+/)
          .slice(0, 4)
          .join('_') || `scene_${beatNumStr}`;
        const filename = `${beatNumStr}_${slug}.webm`;

        // Alternate clip source durations:
        // Even index: 3.4s clip (longer than ~1.5s beat -> demonstrates automatic TRIM)
        // Odd index: 0.9s clip (shorter than ~1.5s beat -> demonstrates automatic LOOP / FREEZE / EXTEND)
        const simulatedSourceDuration = i % 2 === 0 ? 3.4 : 0.95;
        const posterSvgUrl = createSvgDataUrl(i + 1, beat.text, targetBeats.length);

        let videoBlobUrl = posterSvgUrl;
        if (canRecordWebm && i < 14) {
          try {
            const canvas = document.createElement('canvas');
            canvas.width = 480;
            canvas.height = 270;
            const ctx = canvas.getContext('2d');
            const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
              ? 'video/webm;codecs=vp8'
              : 'video/webm';
            if (ctx && MediaRecorder.isTypeSupported(mime)) {
              const stream = canvas.captureStream(25);
              const recorder = new MediaRecorder(stream, {
                mimeType: mime,
                videoBitsPerSecond: 900_000,
              });
              const chunks: BlobPart[] = [];
              recorder.ondataavailable = (e) => {
                if (e.data && e.data.size > 0) chunks.push(e.data);
              };

              const recordComplete = new Promise<string>((resolve) => {
                recorder.onstop = () => {
                  const blob = new Blob(chunks, { type: 'video/webm' });
                  resolve(registerObjectUrl(URL.createObjectURL(blob)));
                };
              });

              recorder.start();
              const hue = (i * 37) % 360;
              const frames = 6;
              for (let f = 0; f < frames; f++) {
                const p = f / Math.max(1, frames - 1);
                const grad = ctx.createLinearGradient(0, 0, 480, 270);
                grad.addColorStop(0, `hsl(${hue}, 65%, 16%)`);
                grad.addColorStop(1, `hsl(${(hue + 45) % 360}, 70%, 8%)`);
                ctx.fillStyle = grad;
                ctx.fillRect(0, 0, 480, 270);

                // Animated kinetic B-roll indicator circle
                ctx.fillStyle = `hsla(${hue}, 90%, 60%, 0.25)`;
                ctx.beginPath();
                ctx.arc(100 + p * 280, 135, 58, 0, Math.PI * 2);
                ctx.fill();

                ctx.fillStyle = '#00f2fe';
                ctx.font = 'bold 14px sans-serif';
                ctx.fillText(
                  `CLIP #${beatNumStr} • ${simulatedSourceDuration.toFixed(2)}s SOURCE B-ROLL`,
                  24,
                  36
                );

                ctx.fillStyle = '#ffffff';
                ctx.font = 'bold 20px sans-serif';
                ctx.fillText(beat.text.slice(0, 38), 24, 140);

                ctx.fillStyle = '#a0aec0';
                ctx.font = '12px monospace';
                ctx.fillText(
                  simulatedSourceDuration > 2.0
                    ? 'LONGER THAN BEAT → AUTO-TRIM TO SRT'
                    : 'SHORTER THAN BEAT → AUTO-LOOP / HOLD',
                  24,
                  242
                );
                await new Promise((r) => setTimeout(r, 25));
              }
              recorder.stop();
              videoBlobUrl = await recordComplete;
            }
          } catch {
            // Fallback to poster URL with video metadata
          }
        }

        generatedItems.push({
          id: `vid-sample-${i + 1}-${Date.now()}`,
          name: filename,
          originalFilename: filename,
          format: 'webm',
          type: 'video',
          url: videoBlobUrl,
          thumbnailUrl: posterSvgUrl,
          duration: simulatedSourceDuration,
          width: 1280,
          height: 720,
          sizeLabel: `${Math.round(simulatedSourceDuration * 180)} KB`,
          category: 'uploads',
        });
      }

      setExtractedImages(generatedItems);
      setZipFileName(`Sample_Video_Clips_Bin (${generatedItems.length} clips)`);
      if (onAddMediaItems) {
        onAddMediaItems(generatedItems);
      }
    } finally {
      setIsGeneratingSampleVideos(false);
    }
  }, [scriptBeats, srtCues.length, selectedAudio, handleLoadSampleSrt, handleLoadSampleAudio, onAddMediaItems]);

  // Upload Video Clips (.MP4, .MOV, .WEBM) & Image Files (Direct or Folder Bin upload) — persisted in IndexedDB
  const handleImageFilesUpload = useCallback(
    async (files: FileList | File[]) => {
      markMatchingMutated();
      const allFiles = Array.from(files);

      // Check if user dropped a folder that also includes .srt or script.txt
      const srtFile = allFiles.find((f) => /\.srt$/i.test(cleanUploadedFilename(f.name)));
      if (srtFile) {
        handleSrtUpload(srtFile);
      }
      const txtFile = allFiles.find((f) => {
        const cleaned = cleanUploadedFilename(f.name);
        return /\.(txt|md)$/i.test(cleaned) && /script|beat|lines|transcript/i.test(cleaned);
      });
      if (txtFile && !scriptText.trim()) {
        const text = await txtFile.text();
        if (text.trim()) setScriptText(text);
      }

      const visualFiles = allFiles.filter((f) => {
        const cleaned = cleanUploadedFilename(f.name);
        return (
          f.type.startsWith('video/') ||
          f.type.startsWith('image/') ||
          /\.(mp4|mov|webm|m4v|mkv|png|jpe?g|jpe|jfif|webp|avif|heic|heif|gif|svg|bmp)$/i.test(
            cleaned
          )
        );
      });
      if (visualFiles.length === 0) return;

      const assetsToStore: StoredMediaAsset[] = [];

      const newMediaItems: MediaItem[] = await Promise.all(
        visualFiles.map(async (f) => {
          const url = registerObjectUrl(URL.createObjectURL(f));
          // Clean Android SAF / DocumentsUI / webkitdirectory path while preserving exact filename
          const cleanName = cleanUploadedFilename(f.name);
          const extension = cleanName.split('.').pop()?.toLowerCase() || 'jpg';
          const isVideo =
            f.type.startsWith('video/') || /\.(mp4|mov|webm|m4v|mkv)$/i.test(cleanName);
          const sizeLabel =
            f.size > 1024 * 1024
              ? `${(f.size / (1024 * 1024)).toFixed(1)} MB`
              : `${Math.max(1, Math.round(f.size / 1024))} KB`;

          if (isVideo) {
            const meta = await probeVideoMetadata(url, 5.0);
            const itemId = `vid-up-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
            assetsToStore.push({
              id: itemId,
              name: cleanName,
              originalFilename: cleanName,
              format: extension,
              type: 'video',
              fileBlob: f,
              duration: meta.duration,
              size: f.size,
              sizeLabel,
              mimeType: f.type || 'video/mp4',
              width: meta.width,
              height: meta.height,
              aspectRatio:
                meta.width && meta.height
                  ? Math.round((meta.width / meta.height) * 100) / 100
                  : undefined,
              thumbnailDataUrl:
                meta.thumbnailUrl && meta.thumbnailUrl.startsWith('data:')
                  ? meta.thumbnailUrl
                  : undefined,
              category: 'uploads',
              createdAt: Date.now(),
            });
            return {
              id: itemId,
              name: cleanName,
              originalFilename: cleanName,
              format: extension,
              type: 'video',
              url,
              thumbnailUrl: meta.thumbnailUrl || url,
              duration: meta.duration,
              width: meta.width,
              height: meta.height,
              sizeLabel,
              category: 'uploads',
            };
          }

          const itemId = `img-up-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
          assetsToStore.push({
            id: itemId,
            name: cleanName,
            originalFilename: cleanName,
            format: extension,
            type: 'image',
            fileBlob: f,
            duration: 5,
            size: f.size,
            sizeLabel,
            mimeType: f.type || 'image/jpeg',
            category: 'uploads',
            createdAt: Date.now(),
          });
          return {
            id: itemId,
            name: cleanName,
            originalFilename: cleanName,
            format: extension,
            type: 'image',
            url,
            thumbnailUrl: url,
            duration: 5,
            sizeLabel,
            category: 'uploads',
          };
        })
      );

      // Persist all uploaded visual blobs to IndexedDB in one batch
      saveMediaAssetsBatch(assetsToStore).catch((err) => {
        console.warn('Could not persist visual batch to IndexedDB:', err);
      });

      setIsPoolCleared(false);
      setExtractedImages((prev) => {
        // Filter out synthetic sample assets and deduplicate by cleaned filename
        const newNames = new Set(
          newMediaItems.map((m) => (m.originalFilename || m.name).toLowerCase())
        );
        const keptPrev = prev.filter(
          (p) =>
            !p.id.startsWith('sample-') &&
            !p.id.startsWith('vid-sample-') &&
            !newNames.has((p.originalFilename || p.name).toLowerCase())
        );
        return sortVisualItemsByBeatNumber([...keptPrev, ...newMediaItems]);
      });
      if (onAddMediaItems) {
        onAddMediaItems(sortVisualItemsByBeatNumber(newMediaItems));
      }
    },
    [onAddMediaItems, handleSrtUpload, scriptText, markMatchingMutated]
  );

  // Upload ZIP Archive (Supports Video Clips .mp4/.mov/.webm + Images + optional script.txt & .srt) — persisted in IndexedDB
  const handleZipUpload = useCallback(
    async (file: File) => {
      markMatchingMutated();
      setIsExtractingZip(true);
      setIsPoolCleared(false);
      setZipFileName(cleanUploadedFilename(file.name));
      try {
        const extracted = await extractZipArchive(file);
        const cleanedExtracted = sortVisualItemsByBeatNumber(
          extracted.map((item) => {
            const cleanName = cleanUploadedFilename(item.originalFilename || item.name);
            return {
              ...item,
              name: cleanName,
              originalFilename: cleanName,
            };
          })
        );

        // Batch-save every extracted ZIP blob into IndexedDB so reloads never lose ZIP contents
        if (extracted.blobsById && extracted.blobsById.size > 0) {
          const assetsToStore: StoredMediaAsset[] = [];
          cleanedExtracted.forEach((item) => {
            const blobInfo = extracted.blobsById?.get(item.id);
            if (!blobInfo) return;
            assetsToStore.push({
              id: item.id,
              name: item.name,
              originalFilename: item.originalFilename || item.name,
              format: item.format,
              type: item.type,
              fileBlob: blobInfo.blob,
              duration: item.duration || 5,
              size: blobInfo.size,
              sizeLabel:
                item.sizeLabel || `${Math.max(1, Math.round(blobInfo.size / 1024))} KB`,
              mimeType: blobInfo.mimeType,
              width: item.width,
              height: item.height,
              aspectRatio:
                item.width && item.height
                  ? Math.round((item.width / item.height) * 100) / 100
                  : undefined,
              thumbnailDataUrl:
                item.thumbnailUrl && item.thumbnailUrl.startsWith('data:')
                  ? item.thumbnailUrl
                  : undefined,
              category: item.category || 'ai-extracted',
              createdAt: Date.now(),
            });
          });
          if (assetsToStore.length > 0) {
            await saveMediaAssetsBatch(assetsToStore);
          }
        }

        setExtractedImages(cleanedExtracted);
        if (extracted.scriptText) {
          setScriptText(extracted.scriptText);
        }
        if (extracted.srtText) {
          handleSrtTextChange(extracted.srtText);
          setSrtFileName(`${cleanUploadedFilename(file.name).replace(/\.zip$/i, '')}.srt`);
        }
        if (onAddMediaItems) {
          onAddMediaItems(cleanedExtracted);
        }
      } catch (err) {
        console.error('ZIP extraction error:', err);
      } finally {
        setIsExtractingZip(false);
      }
    },
    [onAddMediaItems, handleSrtTextChange, markMatchingMutated]
  );

  // Load Sample ZIP Archive (Includes all user prompt assets)
  const handleLoadSampleZip = useCallback(async () => {
    markMatchingMutated();
    setIsExtractingZip(true);
    try {
      const zipFile = await createSampleImageZipArchive();
      const items = await extractZipArchive(zipFile);
      const sortedItems = sortVisualItemsByBeatNumber(items);

      if (items.blobsById && items.blobsById.size > 0) {
        const assetsToStore: StoredMediaAsset[] = [];
        sortedItems.forEach((item) => {
          const blobInfo = items.blobsById?.get(item.id);
          if (!blobInfo) return;
          assetsToStore.push({
            id: item.id,
            name: item.name,
            originalFilename: item.originalFilename || item.name,
            format: item.format,
            type: item.type,
            fileBlob: blobInfo.blob,
            duration: item.duration || 5,
            size: blobInfo.size,
            sizeLabel:
              item.sizeLabel || `${Math.max(1, Math.round(blobInfo.size / 1024))} KB`,
            mimeType: blobInfo.mimeType,
            category: item.category || 'ai-extracted',
            createdAt: Date.now(),
          });
        });
        await saveMediaAssetsBatch(assetsToStore);
      }

      setZipFileName('sample_matching_assets.zip');
      setExtractedImages(sortedItems);
      if (onAddMediaItems) {
        onAddMediaItems(sortedItems);
      }
    } catch (err) {
      console.error('Error generating sample zip:', err);
    } finally {
      setIsExtractingZip(false);
    }
  }, [onAddMediaItems, markMatchingMutated]);

  // Handle Script Text Upload (also detects if user uploaded an .srt file here)
  const handleScriptUpload = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const content = e.target?.result as string;
        if (!content) return;
        if (/\.srt$/i.test(file.name) || /\d{2}:\d{2}:\d{2}[,.]\d{3}\s*-->/.test(content)) {
          handleSrtTextChange(content);
          setSrtFileName(cleanUploadedFilename(file.name));
          const parsedCues = parseSrt(content);
          if (parsedCues.length > 0 && !scriptText.trim()) {
            setScriptText(
              parsedCues.map((c, idx) => `${c.id || idx + 1}. ${c.text}`).join('\n')
            );
          }
        } else {
          setScriptText(content);
        }
      };
      reader.readAsText(file);
    },
    [handleSrtTextChange, scriptText]
  );

  // Action 1: Match Video Clips / Images (Responsibility 1)
  const runMatchImages = useCallback(() => {
    const matches = matchBeatsToImages(scriptBeats, availableVisualPool);
    const logs: BatchSyncLog[] = matches.map((m, idx) => ({
      id: `match-log-${idx}-${Date.now()}`,
      batchIndex: idx + 1,
      timeSeconds: m.audioStart,
      scriptText: m.scriptText,
      matchedFilename: m.matchedFilename || 'Unmatched',
      matchScore: Math.round(m.matchConfidence * 100),
      matchReason: m.matchReason,
      deadSpaceHeld: m.holdPause || 0,
      clipDuration: Math.max(0.5, m.audioEnd - m.audioStart),
    }));
    setBatchLogs(logs);
    setMatchStep(
      `Matched ${matches.filter((m) => m.isMatched).length}/${matches.length} script beats to video/visual clips.`
    );
  }, [scriptBeats, availableVisualPool]);

  // Action 2: Analyze Audio (Responsibility 2)
  const runAnalyzeAudio = useCallback(async () => {
    if (!selectedAudio) {
      await handleLoadSampleAudio();
    }
    setMatchStep('Audio analysis completed. Spoken speech boundaries aligned to master clock.');
  }, [selectedAudio, handleLoadSampleAudio]);

  // Action 3: Build Timeline (Authoritative Clocks + Video Clip Trim/Loop/Mute Rules)
  const runBuildTimeline = useCallback(() => {
    if (matchedBeatsData.length === 0) {
      setMatchStep('Cannot build timeline: No beats detected in script.');
      return;
    }

    const audioDuration = selectedAudio ? selectedAudio.duration : 28.0;
    const audioMediaItem: MediaItem = {
      id: selectedAudio?.assetId || `audio-matched-${Date.now()}`,
      name: selectedAudio ? selectedAudio.name : 'Voiceover Master Narration',
      type: 'audio',
      url: selectedAudio ? selectedAudio.audioUrl : '',
      duration: audioDuration,
      waveformPeaks: selectedAudio?.peaks || [],
      detectedPhrases: selectedAudio?.detectedPhrases,
      category: 'ai-extracted',
    };

    // Build timeline clips directly from the authoritative matched beats data
    const newClips = buildTimelineClipsFromMatchedBeats(
      matchedBeatsData,
      audioMediaItem,
      audioDuration,
      {
        shortClipMode,
        muteBrollAudio,
      }
    );

    if (onAutoSyncComplete) {
      onAutoSyncComplete({
        audioItem: audioMediaItem,
        extractedImages: availableVisualPool,
        newClips,
        totalDuration: audioDuration,
      });
    }

    setMatchStep(
      `Timeline assembled! ${matchedBeatsData.length} clips placed sequentially on V1 with zero gaps (${muteBrollAudio ? 'B-roll muted' : 'B-roll audio active'}).`
    );
  }, [
    matchedBeatsData,
    selectedAudio,
    availableVisualPool,
    onAutoSyncComplete,
    shortClipMode,
    muteBrollAudio,
  ]);

  // Full progressive auto-sync runner (for live animated Video Clip Assembly)
  const startAutoSync = useCallback(async () => {
    const fmtTime = (secs: number) => {
      const m = Math.floor(Math.max(0, secs) / 60);
      const s = (Math.max(0, secs) % 60).toFixed(2).padStart(5, '0');
      return `${String(m).padStart(2, '0')}:${s}`;
    };

    cancelSyncRef.current = false;
    pauseSyncRef.current = false;
    setIsMatching(true);
    setIsPaused(false);
    setBatchLogs([]);
    setLiveStreamTicks([]);
    setMatchProgress(5);

    const audioDuration = selectedAudio ? selectedAudio.duration : 28.0;
    const audioPeaks = selectedAudio?.peaks || [];
    const audioName = selectedAudio ? selectedAudio.name : 'AI Cadence Voiceover';
    const audioUrl = selectedAudio ? selectedAudio.audioUrl : '';

    const lockMsg = `🎙️ Locking Voiceover track (${audioName} • ${audioDuration.toFixed(2)}s)...`;
    setMatchStep(lockMsg);
    setLiveStreamTicks([lockMsg]);

    await waitDelay(syncSpeed === 'instant' ? 20 : 220);
    if (cancelSyncRef.current) {
      setIsMatching(false);
      return;
    }

    if (matchedBeatsData.length === 0) {
      setIsMatching(false);
      setMatchStep('Error: No script beats detected.');
      setLiveStreamTicks((prev) => [
        ...prev,
        '⚠️ Error: No script beats detected. Load or paste script beats first.',
      ]);
      return;
    }

    const audioMediaItem: MediaItem = {
      id: selectedAudio?.assetId || `audio-matched-${Date.now()}`,
      name: audioName,
      type: 'audio',
      url: audioUrl,
      duration: audioDuration,
      waveformPeaks: audioPeaks,
      detectedPhrases: selectedAudio?.detectedPhrases,
      category: 'ai-extracted',
    };

    const finalClips = buildTimelineClipsFromMatchedBeats(
      matchedBeatsData,
      audioMediaItem,
      audioDuration,
      {
        shortClipMode,
        muteBrollAudio,
      }
    );

    const totalBeats = matchedBeatsData.length;
    const matchedCount = matchedBeatsData.filter((b) => b.isMatched).length;
    const videoPoolCount = availableVisualPool.filter((m) => m.type === 'video').length;
    const alignMsg = `🎬 Matched ${totalBeats} beats to ${matchedCount || availableVisualPool.length} ${
      videoPoolCount > 0 ? 'video clips' : 'visual clips'
    } (${srtCues.length > 0 ? `${srtCues.length} SRT timestamps locked` : 'speech cadence aligned'} • B-roll audio ${
      muteBrollAudio ? 'muted' : 'unmuted'
    })...`;
    setMatchStep(alignMsg);
    setLiveStreamTicks((prev) => [...prev, alignMsg]);

    // Place voiceover track first on timeline so user sees it lock
    const voiceClip = finalClips.find((c) => c.trackId === 'track-audio-voice') || finalClips[0];
    const progressiveClips: TimelineClip[] = voiceClip ? [voiceClip] : [];

    if (onProgressiveUpdate && progressiveClips.length > 0) {
      onProgressiveUpdate({
        allClips: [...progressiveClips],
        currentTime: 0,
        isFinished: false,
        audioItem: audioMediaItem,
        extractedImages: availableVisualPool,
      });
    }

    await waitDelay(syncSpeed === 'instant' ? 15 : 180);

    // Progressive visual batching
    const delayMs = syncSpeed === 'watch' ? 240 : syncSpeed === 'fast' ? 85 : 15;

    for (let i = 0; i < totalBeats; i++) {
      if (cancelSyncRef.current) break;
      setCurrentBatchInfo({ current: i + 1, total: totalBeats });

      const beat = matchedBeatsData[i];
      const videoClip =
        finalClips.find(
          (c) =>
            c.trackId === 'track-video' &&
            (c.beatId === beat.id ||
              c.id.startsWith(`sync-v-${beat.id}-`) ||
              c.id.startsWith(`sync-v-${beat.beatIndex}-`))
        ) || finalClips.filter((c) => c.trackId === 'track-video')[i];

      const fitLabel = videoClip?.clipFitSummary || beat.clipFitSummary || 'Fit to beat';
      const clipTick = `✂️ Beat #${i + 1} [${fmtTime(beat.audioStart)} → ${fmtTime(
        beat.audioEnd
      )}] • ${beat.matchedFilename || `Clip #${beat.id}`} (${fitLabel})`;
      setMatchStep(clipTick);
      setLiveStreamTicks((prev) => [...prev, clipTick]);

      const proceed = await waitDelay(delayMs);
      if (!proceed || cancelSyncRef.current) break;

      const textClip =
        finalClips.find(
          (c) =>
            c.trackId === 'track-text' &&
            (c.beatId === beat.id ||
              c.id.startsWith(`sync-t-${beat.id}-`) ||
              c.id.startsWith(`sync-t-${beat.beatIndex}-`))
        ) || finalClips.filter((c) => c.trackId === 'track-text')[i];

      if (videoClip) progressiveClips.push(videoClip);
      if (textClip) progressiveClips.push(textClip);

      const newLog: BatchSyncLog = {
        id: `log-${i}-${Date.now()}`,
        batchIndex: i + 1,
        timeSeconds: beat.audioStart,
        scriptText: beat.scriptText,
        matchedFilename: beat.matchedFilename || 'Unmatched',
        matchScore: Math.round(beat.matchConfidence * 100),
        matchReason: `${beat.matchReason} • ${fitLabel}`,
        deadSpaceHeld: beat.holdPause || 0,
        clipDuration: videoClip?.duration || Math.max(0.5, beat.audioEnd - beat.audioStart),
      };
      setBatchLogs((prev) => [...prev, newLog]);

      const percent = Math.min(96, Math.round(10 + ((i + 1) / totalBeats) * 86));
      setMatchProgress(percent);

      if (onProgressiveUpdate) {
        onProgressiveUpdate({
          allClips: [...progressiveClips],
          currentTime: beat.audioStart,
          isFinished: false,
          audioItem: audioMediaItem,
          extractedImages: availableVisualPool,
        });
      }
    }

    if (cancelSyncRef.current) {
      setMatchStep('Matching cancelled.');
      setLiveStreamTicks((prev) => [...prev, '🛑 Live assembly paused / cancelled by user.']);
      setIsMatching(false);
      return;
    }

    const doneMsg = `✅ Assembled ${totalBeats} clips sequentially on V1 (${fmtTime(0)} - ${fmtTime(
      audioDuration
    )}) with zero gaps!`;
    setMatchProgress(100);
    setMatchStep(doneMsg);
    setLiveStreamTicks((prev) => [...prev, doneMsg]);
    await waitDelay(syncSpeed === 'instant' ? 10 : 250);

    setIsMatching(false);
    setIsPaused(false);

    if (onProgressiveUpdate) {
      onProgressiveUpdate({
        allClips: finalClips,
        currentTime: 0,
        isFinished: true,
        audioItem: audioMediaItem,
        extractedImages: availableVisualPool,
      });
    }

    if (onAutoSyncComplete) {
      onAutoSyncComplete({
        audioItem: audioMediaItem,
        extractedImages: availableVisualPool,
        newClips: finalClips,
        totalDuration: audioDuration,
      });
    }
  }, [
    selectedAudio,
    matchedBeatsData,
    availableVisualPool,
    srtCues.length,
    syncSpeed,
    shortClipMode,
    muteBrollAudio,
    waitDelay,
    onProgressiveUpdate,
    onAutoSyncComplete,
  ]);

  const togglePause = useCallback(() => {
    setIsPaused((prev) => {
      const next = !prev;
      pauseSyncRef.current = next;
      return next;
    });
  }, []);

  const cancelSync = useCallback(() => {
    cancelSyncRef.current = true;
    setIsMatching(false);
    setIsPaused(false);
    setMatchStep('Auto-sync cancelled.');
  }, []);

  return {
    selectedAudio,
    isParsingAudio,
    extractedImages,
    isExtractingZip,
    zipFileName,
    scriptText,
    setScriptText,
    scriptBeats,
    previewBeats: scriptBeats,
    matchedBeatsData,
    validationResult,
    batchMode,
    setBatchMode,
    syncSpeed,
    setSyncSpeed,
    shortClipMode,
    setShortClipMode,
    muteBrollAudio,
    setMuteBrollAudio,
    isGeneratingSampleVideos,
    isMatching,
    isPaused,
    matchProgress,
    matchStep,
    batchLogs,
    liveStreamTicks,
    currentBatchInfo,
    handleAudioUpload,
    handleLoadSampleAudio,
    handleImageFilesUpload,
    handleClearImages,
    handleGenerateMatchingImages,
    handleGenerateSampleVideoClips,
    handleZipUpload,
    handleLoadSampleZip,
    handleScriptUpload,
    runMatchImages,
    runAnalyzeAudio,
    runBuildTimeline,
    startAutoSync,
    togglePause,
    cancelSync,
    handleManualAssignImage,
    handleClearManualAssignment,
    availableVisualPool,
    srtCues,
    srtFileName,
    rawSrtText,
    handleSrtUpload,
    handleSrtTextChange,
    handleClearSrt,
    handleLoadSampleSrt,
    resetMatchingWorkspace,
    hasHydratedMatching,
  };
}

export type AiMatchingWorkerReturn = ReturnType<typeof useAiMatchingWorker>;
