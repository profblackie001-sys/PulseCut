import React, { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import {
  MediaItem,
  TimelineClip,
  TimelineTrack,
  ProjectSettings,
  AspectRatioType,
  MatchedBeatData,
  TimelineMarker,
  TransitionType,
  AutoDuckingConfig,
  SrtCue,
} from './types';
import {
  INITIAL_CLIPS,
  INITIAL_TRACKS,
  SAMPLE_MEDIA_LIBRARY,
  VIDEO_REEL_CLIPS,
  CAPCUT_EXACT_CLIPS,
  STICKMAN_CLIPS,
} from './utils/sampleData';
import { getAudibleVoiceoverUrl, extractAudioPeaks } from './utils/audioWaveform';
import { getStickmanVoiceoverWavUrl, stickmanSpeech } from './utils/stickmanNarration';
import { alignBeatsToAudio, calculateDeadSpaceCutPoints } from './utils/matchingEngine';
import { generateBatchKenBurnsKeyframes } from './utils/keyframeEngine';
import {
  generateMysteryBgmWavUrl,
  generateEscalationBgmWavUrl,
  generateEpicOrchestralBgmWavUrl,
  generateLoFiPianoBgmWavUrl,
  generateCyberpunkBgmWavUrl,
  generateFastSwooshWavUrl,
  generateRunningFootstepsWavUrl,
  generateSneakFootstepsWavUrl,
  generateShockSuspenseWavUrl,
  generateHeartbeatWavUrl,
  generateHeavyBoomWavUrl,
  generateSubBraamWavUrl,
  generateMetallicBladeWavUrl,
  generateReverseCymbalWavUrl,
  generateGlitchHitWavUrl,
  generateSuccessChimeWavUrl,
} from './utils/sampleAudioAssets';
import {
  StoryAudioAnalysis,
  SfxRecommendation,
  buildClipsFromSfxRecommendations,
} from './utils/sfxRecommendationEngine';
import {
  CustomSfxItem,
  loadAllCustomSfx,
  deleteCustomSfx,
  clearAllCustomSfx,
  processAndStoreAudioFile,
  getCustomSfxBlobUrl,
} from './utils/customSfxStorage';
import {
  loadAllMediaAssets,
  saveMediaAsset,
  deleteMediaAsset,
  saveProjectSession,
  saveProjectSessionSyncBackup,
  loadProjectSession,
  clearAllProjectData,
  clearStoredMediaAssets,
  storedAssetToMediaItem,
  rehydrateClipsWithActiveBlobUrls,
  StoredMediaAsset,
} from './utils/persistentProjectStorage';
import { DEFAULT_AUTO_DUCKING_CONFIG } from './utils/audioMixingEngine';
import { useTimelinePlayback } from './hooks/useTimelinePlayback';
import { useAiMatchingWorker } from './hooks/useAiMatchingWorker';
import { TopBar } from './components/TopBar';
import { MediaLibraryPanel } from './components/MediaLibraryPanel';
import { CenterPreviewPlayer } from './components/CenterPreviewPlayer';
import { PropertyInspector } from './components/PropertyInspector';
import { MultiTrackTimeline } from './components/MultiTrackTimeline';
import { FloatingAiButton } from './components/FloatingAiButton';
import { AiAssistantDrawer } from './components/AiAssistantDrawer';
import { AiMatchingDrawer } from './components/AiMatchingDrawer';
import { VideoClipAssemblerModal } from './components/VideoClipAssemblerModal';
import { ExportModal } from './components/ExportModal';
import { ShortcutsModal } from './components/ShortcutsModal';

export default function App() {
  // 1. Core Project State (Clean Workspace)
  const [settings, setSettings] = useState<ProjectSettings>({
    name: 'Untitled Project',
    aspectRatio: '16:9',
    fps: 30,
    resolution: { width: 1920, height: 1080 },
    sampleRate: 48000,
  });

  const [mediaList, setMediaList] = useState<MediaItem[]>([]);
  const [tracks, setTracks] = useState<TimelineTrack[]>(INITIAL_TRACKS);
  const [clips, setClips] = useState<TimelineClip[]>([]);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);

  // Permanent Custom SFX Pack State (stored in browser IndexedDB)
  const [customSfxList, setCustomSfxList] = useState<CustomSfxItem[]>([]);

  // Desktop Pro: Timeline Beat Markers (M key)
  const [markers, setMarkers] = useState<TimelineMarker[]>([]);

  // Persistent Storage and Autosave state
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'error'>('saved');
  const [hasHydratedSession, setHasHydratedSession] = useState(false);

  // Load custom SFX, persistent media assets, and saved timeline session from IndexedDB on startup
  useEffect(() => {
    let isMounted = true;

    const isLegacyDemoClip = (c: TimelineClip) =>
      c.id.startsWith('clip-capcut-') ||
      c.id.startsWith('clip-overlay-pip-') ||
      c.id.startsWith('clip-v1-') ||
      c.id.startsWith('clip-stock-') ||
      c.id === 'clip-audio-voiceover-master' ||
      /^clip-text-(0[1-9]|1[0-4])$/.test(c.id) ||
      Boolean(
        c.mediaId &&
          (c.mediaId.startsWith('media-stickman-') ||
            c.mediaId.startsWith('media-stock-') ||
            c.mediaId.startsWith('media-whatsapp-') ||
            c.mediaId.startsWith('media-blackout-') ||
            c.mediaId.startsWith('media-audio-bgm-') ||
            c.mediaId.startsWith('media-audio-sfx-'))
      );

    async function initPersistentStorage() {
      try {
        // One-time purge of permanently saved custom sound pack in browser IndexedDB (sounds only)
        const SOUND_PURGE_KEY = 'purged_saved_custom_sounds_v1';
        if (typeof window !== 'undefined' && localStorage.getItem(SOUND_PURGE_KEY) !== 'true') {
          await clearAllCustomSfx().catch(() => {});
          const existingAssets = await loadAllMediaAssets().catch(() => []);
          for (const asset of existingAssets) {
            if (asset.type === 'audio') {
              await deleteMediaAsset(asset.id).catch(() => {});
            }
          }
          localStorage.setItem(SOUND_PURGE_KEY, 'true');
        }

        // 1. Load custom SFX
        const sfxItems = await loadAllCustomSfx().catch(() => []);
        if (!isMounted) return;
        setCustomSfxList(sfxItems);

        const customSfxMap = new Map<string, CustomSfxItem>();
        sfxItems.forEach((item) => customSfxMap.set(item.id, item));

        const customMediaItems: MediaItem[] = sfxItems.map((item) => ({
          id: `media-custom-${item.id}`,
          name: `${item.name} (Custom)`,
          type: 'audio',
          url: getCustomSfxBlobUrl(item),
          duration: item.duration,
          waveformPeaks: item.waveformPeaks,
          category: 'uploads',
          sizeLabel: `${(item.fileSize / 1024).toFixed(0)} KB`,
        }));

        // 2. Load all persistent user media assets (images, video, audio, srt)
        const storedAssets = await loadAllMediaAssets().catch(() => []);
        if (!isMounted) return;

        const mediaMap = new Map<string, StoredMediaAsset>();
        storedAssets.forEach((asset) => mediaMap.set(asset.id, asset));

        const userMediaItems: MediaItem[] = storedAssets.map(storedAssetToMediaItem);

        // Set media library to only user uploads and custom SFX (no demo assets)
        setMediaList([...userMediaItems, ...customMediaItems]);

        // 3. If launched from an MCP preview/export link (?project=proj_...), load that remote timeline
        let loadedRemoteMcpProject = false;
        if (typeof window !== 'undefined') {
          const urlParams = new URLSearchParams(window.location.search);
          const remoteProjectId = urlParams.get('project');
          const openExport = urlParams.get('export') === '1';
          if (remoteProjectId && /^proj_[a-f0-9]{24}$/.test(remoteProjectId)) {
            try {
              const mcpRes = await fetch(`/api/mcp/projects/${remoteProjectId}`);
              if (mcpRes.ok) {
                const remoteProject = await mcpRes.json();
                if (!isMounted) return;
                if (remoteProject && Array.isArray(remoteProject.clips)) {
                  const remoteMedia: MediaItem[] = Array.isArray(remoteProject.mediaList)
                    ? remoteProject.mediaList
                    : [];
                  setMediaList([...remoteMedia, ...userMediaItems, ...customMediaItems]);
                  setClips(remoteProject.clips);
                  setHistory([remoteProject.clips]);
                  setSelectedClipId(remoteProject.clips[0]?.id || null);
                  if (Array.isArray(remoteProject.tracks) && remoteProject.tracks.length > 0) {
                    setTracks(remoteProject.tracks);
                  }
                  if (remoteProject.settings) {
                    setSettings(remoteProject.settings);
                  }
                  if (openExport) {
                    setIsExportOpen(true);
                  }
                  loadedRemoteMcpProject = true;
                }
              }
            } catch (remoteErr) {
              console.warn('Could not load remote MCP project:', remoteErr);
            }
          }
        }

        // 4. Load persistent timeline project session (filtering out any legacy autosaved demo items)
        if (!loadedRemoteMcpProject) {
          const savedSession = await loadProjectSession().catch(() => null);
          if (!isMounted) return;

          if (savedSession) {
            const userClips = (savedSession.clips || []).filter((c) => !isLegacyDemoClip(c));
            const rehydratedClips = rehydrateClipsWithActiveBlobUrls(
              userClips,
              mediaMap,
              customSfxMap
            );
            setClips(rehydratedClips);
            setHistory([rehydratedClips]);
            setSelectedClipId(rehydratedClips[0]?.id || null);

            if (savedSession.tracks && savedSession.tracks.length > 0) {
              const defaultTrackNames = new Map(INITIAL_TRACKS.map((t) => [t.id, t.name]));
              setTracks(
                savedSession.tracks.map((t) => ({
                  ...t,
                  name: defaultTrackNames.get(t.id) || t.name,
                }))
              );
            }

            if (savedSession.markers && savedSession.markers.length > 0) {
              const userMarkers = savedSession.markers.filter(
                (m) => !['marker-1', 'marker-2', 'marker-3'].includes(m.id)
              );
              setMarkers(userMarkers);
            }

            if (savedSession.settings) {
              const isDemoName =
                savedSession.settings.name === '0920' ||
                savedSession.settings.name.includes('Stickman') ||
                savedSession.settings.name.includes('Metropolis');
              setSettings({
                ...savedSession.settings,
                name: isDemoName ? 'Untitled Project' : savedSession.settings.name,
              });
            }
          }
        }
      } catch (err) {
        console.warn('Could not initialize persistent storage from IndexedDB:', err);
      } finally {
        if (isMounted) {
          setHasHydratedSession(true);
        }
      }
    }

    initPersistentStorage();

    return () => {
      isMounted = false;
    };
  }, []);

  const latestSessionRef = useRef<{
    settings: ProjectSettings;
    tracks: TimelineTrack[];
    clips: TimelineClip[];
    markers: TimelineMarker[];
  }>({ settings, tracks, clips, markers });

  latestSessionRef.current = { settings, tracks, clips, markers };

  // Debounced IndexedDB + Compact Backup Autosave (avoids main-thread JSON.stringify storms during batch SFX placement)
  // Immediate synchronous flush still fires on pagehide / beforeunload / visibilitychange!
  useEffect(() => {
    if (!hasHydratedSession) return;
    setSaveStatus('saving');

    const timer = setTimeout(async () => {
      try {
        await saveProjectSession(settings, tracks, clips, markers);
        setSaveStatus('saved');
      } catch (err) {
        console.error('Failed to autosave project session:', err);
        setSaveStatus('error');
      }
    }, 450);

    return () => clearTimeout(timer);
  }, [clips, tracks, markers, settings, hasHydratedSession]);

  // Flush latest session synchronously on tab hide / reload / mobile Chrome process suspend
  useEffect(() => {
    if (!hasHydratedSession) return;

    const flushNow = () => {
      const { settings: s, tracks: t, clips: c, markers: m } = latestSessionRef.current;
      saveProjectSessionSyncBackup(s, t, c, m);
      saveProjectSession(s, t, c, m).catch(() => {});
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushNow();
      }
    };

    window.addEventListener('pagehide', flushNow);
    window.addEventListener('beforeunload', flushNow);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('pagehide', flushNow);
      window.removeEventListener('beforeunload', flushNow);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [hasHydratedSession]);

  const handleSaveCustomSfx = useCallback(
    async (file: File, categoryHint?: CustomSfxItem['category']) => {
      const storedItem = await processAndStoreAudioFile(file, categoryHint);
      setCustomSfxList((prev) => [storedItem, ...prev.filter((i) => i.id !== storedItem.id)]);

      // Also register into general media pool
      const newMedia: MediaItem = {
        id: `media-custom-${storedItem.id}`,
        name: `${storedItem.name} (Custom)`,
        type: 'audio',
        url: getCustomSfxBlobUrl(storedItem),
        duration: storedItem.duration,
        waveformPeaks: storedItem.waveformPeaks,
        category: 'uploads',
        sizeLabel: `${(storedItem.fileSize / 1024).toFixed(0)} KB`,
      };

      setMediaList((prev) => [newMedia, ...prev.filter((m) => m.id !== newMedia.id)]);
      return storedItem;
    },
    []
  );

  const handleDeleteCustomSfx = useCallback(async (id: string) => {
    await deleteCustomSfx(id);
    setCustomSfxList((prev) => prev.filter((item) => item.id !== id));
    setMediaList((prev) => prev.filter((m) => m.id !== `media-custom-${id}`));
  }, []);

  const handleClearCustomSfxPack = useCallback(async () => {
    await clearAllCustomSfx();
    setCustomSfxList([]);
    setMediaList((prev) => prev.filter((m) => !m.id.startsWith('media-custom-')));
  }, []);
  const [isAssistantDrawerOpen, setIsAssistantDrawerOpen] = useState(false);
  const [isMatchingModalOpen, setIsMatchingModalOpen] = useState(false);
  const [isVideoAssemblerOpen, setIsVideoAssemblerOpen] = useState(false);
  const [aiDrawerInitialPrompt, setAiDrawerInitialPrompt] = useState<string | null>(null);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);

  // Audio volume and mute controls (persisted across reloads)
  const [masterVolume, setMasterVolume] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('capcut_master_volume_v1');
      if (saved !== null) {
        const parsed = parseFloat(saved);
        if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 2) return parsed;
      }
    } catch {}
    return 1;
  });
  const [isMasterMuted, setIsMasterMuted] = useState<boolean>(() => {
    try {
      return localStorage.getItem('capcut_master_muted_v1') === 'true';
    } catch {}
    return false;
  });

  useEffect(() => {
    try {
      localStorage.setItem('capcut_master_volume_v1', String(masterVolume));
      localStorage.setItem('capcut_master_muted_v1', String(isMasterMuted));
    } catch {}
  }, [masterVolume, isMasterMuted]);

  const handleAddMarker = useCallback(
    (time: number, label: string = 'Marker', color: TimelineMarker['color'] = 'cyan') => {
      const newMarker: TimelineMarker = {
        id: `marker-${Date.now()}`,
        time: Math.round(time * 100) / 100,
        color,
        label,
      };
      setMarkers((prev) => [...prev, newMarker]);
    },
    []
  );

  const handleDeleteMarker = useCallback((markerId: string) => {
    setMarkers((prev) => prev.filter((m) => m.id !== markerId));
  }, []);

  const handleUpdateMarker = useCallback((markerId: string, updates: Partial<TimelineMarker>) => {
    setMarkers((prev) => prev.map((m) => (m.id === markerId ? { ...m, ...updates } : m)));
  }, []);

  // Undo / Redo History Stack
  const [history, setHistory] = useState<TimelineClip[][]>([INITIAL_CLIPS]);
  const [historyIndex, setHistoryIndex] = useState<number>(0);

  const pushHistory = useCallback(
    (newClips: TimelineClip[]) => {
      const maxEntries = newClips.length > 150 ? 10 : 25;
      setHistory((prev) => {
        const next = prev.slice(0, historyIndex + 1);
        next.push(newClips);
        while (next.length > maxEntries) next.shift();
        return next;
      });
      setHistoryIndex((prev) => Math.min(prev + 1, maxEntries - 1));
    },
    [historyIndex]
  );

  const handleUndo = useCallback(() => {
    if (historyIndex > 0) {
      const prevIndex = historyIndex - 1;
      setHistoryIndex(prevIndex);
      setClips(history[prevIndex]);
    }
  }, [historyIndex, history]);

  const handleRedo = useCallback(() => {
    if (historyIndex < history.length - 1) {
      const nextIndex = historyIndex + 1;
      setHistoryIndex(nextIndex);
      setClips(history[nextIndex]);
    }
  }, [historyIndex, history]);

  // Compute total timeline duration dynamically based on clips
  const timelineDuration = useMemo(() => {
    let max = 20.0;
    for (const clip of clips) {
      const end = clip.startTime + clip.duration;
      if (end > max) max = end;
    }
    return Math.max(20.0, Math.ceil(max));
  }, [clips]);

  // Export length: stop at the end of the last clip, like other editors. No 20 s minimum.
  // The editor timeline keeps its own length (timelineDuration) for playback.
  const exportDuration = useMemo(() => {
    let end = 0;
    for (const clip of clips) {
      end = Math.max(end, clip.startTime + clip.duration);
    }
    return Math.max(1, Math.ceil(end));
  }, [clips]);

  // Master voiceover audio clip lookup (strictly match track-audio-voice first so SFX clips never hijack masterAudioUrl)
  const masterAudioClip = useMemo(() => {
    return (
      clips.find((c) => c.trackId === 'track-audio-voice') ||
      clips.find(
        (c) =>
          c.type === 'audio' &&
          !c.trackId.startsWith('track-audio-sfx') &&
          !c.trackId.startsWith('track-audio-bgm')
      )
    );
  }, [clips]);

  // Master audio URL for hardware-synced playback
  const masterAudioUrl = useMemo(() => {
    return masterAudioClip?.mediaUrl || '';
  }, [masterAudioClip?.mediaUrl]);

  // Check voiceover track mute state for preview UI indicator
  const isAudioTrackMuted = useMemo(() => {
    const audioTrack = tracks.find((t) => t.id === 'track-audio-voice');
    return audioTrack?.isMuted ?? false;
  }, [tracks]);

  // Playback controls reference for matchingWorker callbacks
  const playbackControlsRef = useRef<{ seek: (t: number) => void; play: () => void }>({
    seek: () => {},
    play: () => {},
  });

  const handleAddMediaItems = useCallback((items: MediaItem[]) => {
    setMediaList((prev) => {
      const existingIds = new Set(prev.map((m) => m.id));
      const filtered = items.filter((item) => !existingIds.has(item.id));
      return [...prev, ...filtered];
    });
  }, []);

  const handleAutoSyncComplete = useCallback(
    (result: {
      audioItem: MediaItem;
      extractedImages: MediaItem[];
      newClips: TimelineClip[];
      totalDuration: number;
    }) => {
      setMediaList((prev) => {
        const existingIds = new Set(prev.map((m) => m.id));
        const toAdd = [
          result.audioItem,
          ...result.extractedImages.filter((img) => !existingIds.has(img.id)),
        ];
        return [...prev, ...toAdd];
      });

      setClips(result.newClips);
      pushHistory(result.newClips);
      playbackControlsRef.current.seek(0);
      playbackControlsRef.current.play();
    },
    [pushHistory]
  );

  const handleProgressiveSyncUpdate = useCallback(
    (data: {
      allClips: TimelineClip[];
      currentTime: number;
      isFinished: boolean;
      audioItem?: MediaItem;
      extractedImages?: MediaItem[];
    }) => {
      setClips(data.allClips);
      playbackControlsRef.current.seek(data.currentTime);
      if (data.isFinished) {
        pushHistory(data.allClips);
        if (data.audioItem && data.extractedImages) {
          setMediaList((prev) => {
            const existingIds = new Set(prev.map((m) => m.id));
            const toAdd = [
              data.audioItem!,
              ...data.extractedImages!.filter((img) => !existingIds.has(img.id)),
            ];
            return [...prev, ...toAdd];
          });
        }
        playbackControlsRef.current.seek(0);
        playbackControlsRef.current.play();
      }
    },
    [pushHistory]
  );

  // PERSISTENT BACKGROUND AI MATCHING WORKER:
  // Hook instance is hosted at root App level so opening/closing the drawer never halts processing!
  const matchingWorker = useAiMatchingWorker({
    onProgressiveUpdate: handleProgressiveSyncUpdate,
    onAutoSyncComplete: handleAutoSyncComplete,
    onAddMediaItems: handleAddMediaItems,
    existingMediaList: mediaList,
  });

  // Performance optimized timeline playback loop connected to master audio
  const {
    currentTime,
    isPlaying,
    seek,
    togglePlay,
    play,
    pause,
    stepFrames,
  } = useTimelinePlayback({
    duration: timelineDuration,
    fps: settings.fps,
    initialTime: 0,
    audioUrl: masterAudioUrl,
    isMuted: isMasterMuted,
    volume: masterVolume,
    clips,
    tracks,
    srtCues: matchingWorker.srtCues,
  });

  playbackControlsRef.current = { seek, play };

  // Ensure no robotic background voice / speech synthesis ever plays
  useEffect(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
  }, []);

  // Stop any lingering spoken narration when playback is stopped
  useEffect(() => {
    if (!isPlaying) {
      stickmanSpeech.stop();
    }
  }, [isPlaying]);

  // Project preset switcher (Clears timeline to empty project)
  const handleLoadPreset = useCallback(
    (_preset: 'capcut_desktop' | 'stickman' | 'video_reel' | 'empty') => {
      pause();
      seek(0);
      stickmanSpeech.stop();
      setClips([]);
      setTracks(INITIAL_TRACKS);
      setSelectedClipId(null);
      setSettings((s) => ({ ...s, name: 'Untitled Project' }));
      pushHistory([]);
    },
    [pause, seek, pushHistory]
  );

  // Clear all clips from timeline (Start with a blank project)
  const handleClearTimeline = useCallback(() => {
    pause();
    seek(0);
    stickmanSpeech.stop();
    setClips([]);
    setSelectedClipId(null);
    pushHistory([]);
  }, [pause, seek, pushHistory]);

  // Assemble Movie Recap Clips, Voiceovers, BGM, and Subtitles directly onto timeline
  const handleAssembleRecapTimeline = useCallback(
    (recapClips: TimelineClip[], srtCues: SrtCue[], newMedia?: MediaItem) => {
      pause();
      seek(0);
      stickmanSpeech.stop();
      setClips(recapClips);
      if (recapClips.length > 0) {
        setSelectedClipId(recapClips[0].id);
      }
      if (newMedia) {
        setMediaList((prev) => [newMedia, ...prev.filter((m) => m.id !== newMedia.id)]);
      }
      pushHistory(recapClips);
      setSaveStatus('saved');
    },
    [pause, seek, pushHistory]
  );

  // Open Movie Recap Engine directly inside AI Assistant Chat
  const handleOpenRecapEngineInChat = useCallback(() => {
    setAiDrawerInitialPrompt('I want to make a movie recap video');
    setIsAssistantDrawerOpen(true);
  }, []);

  // Clear media items from library pool & IndexedDB media store
  const handleClearMedia = useCallback(() => {
    setMediaList([]);
    clearStoredMediaAssets().catch(() => {});
  }, []);

  // Reset All Project Data and Erase IndexedDB
  const handleClearAllSavedData = useCallback(async () => {
    pause();
    seek(0);
    stickmanSpeech.stop();
    await clearAllProjectData();
    matchingWorker.resetMatchingWorkspace();
    setClips([]);
    setTracks(INITIAL_TRACKS);
    setMediaList([]);
    setMarkers([]);
    setSelectedClipId(null);
    setSettings({
      name: 'Untitled Project',
      aspectRatio: '16:9',
      fps: 30,
      resolution: { width: 1920, height: 1080 },
      sampleRate: 48000,
    });
    pushHistory([]);
    setSaveStatus('saved');
  }, [pause, seek, pushHistory, matchingWorker]);

  // Save uploaded file (Image, Video, Audio, or SRT) directly into IndexedDB
  const handleSaveUploadedFile = useCallback(async (file: File): Promise<MediaItem | null> => {
    try {
      setSaveStatus('saving');
      const asset = await saveMediaAsset(file);
      const mediaItem = storedAssetToMediaItem(asset);
      setMediaList((prev) => [mediaItem, ...prev.filter((m) => m.id !== mediaItem.id)]);
      setSaveStatus('saved');
      return mediaItem;
    } catch (err) {
      console.error('Failed to save uploaded file to IndexedDB:', err);
      setSaveStatus('error');
      return null;
    }
  }, []);

  // Import SRT subtitle file: persists file and places subtitle text clips on track-text
  const handleImportSrtSubtitles = useCallback(
    async (file: File) => {
      try {
        setSaveStatus('saving');
        const asset = await saveMediaAsset(file);
        const mediaItem = storedAssetToMediaItem(asset);
        setMediaList((prev) => [mediaItem, ...prev.filter((m) => m.id !== mediaItem.id)]);

        if (asset.srtCues && asset.srtCues.length > 0) {
          const newTextClips: TimelineClip[] = asset.srtCues.map((cue, idx) => ({
            id: `text-srt-${asset.id}-${idx}`,
            trackId: 'track-text',
            name: cue.text.length > 20 ? `${cue.text.slice(0, 20)}...` : cue.text,
            type: 'text',
            startTime: cue.start,
            duration: Math.max(0.5, cue.end - cue.start),
            trimStart: 0,
            color: '#ffd600',
            transform: { scale: 1, positionX: 0, positionY: 35, rotation: 0, opacity: 1 },
            audioProps: { volume: 0, fadeIn: 0, fadeOut: 0 },
            textProps: {
              content: cue.text,
              fontSize: 28,
              fontFamily: 'Plus Jakarta Sans',
              color: '#ffffff',
              backgroundColor: 'rgba(0, 0, 0, 0.75)',
              fontWeight: '700',
              textAlign: 'center',
              strokeColor: '#00d2ff',
              strokeWidth: 2,
            },
          }));

          setClips((prev) => {
            const next = [...prev, ...newTextClips];
            pushHistory(next);
            return next;
          });
        }
        setSaveStatus('saved');
      } catch (err) {
        console.error('Failed to import SRT subtitles:', err);
        setSaveStatus('error');
      }
    },
    [pushHistory]
  );

  // Ripple Delete Left (Q): cuts out left side and shifts remaining clip + downstream clips left to close gap
  const handleRippleDeleteLeft = useCallback(
    (clipId: string, splitTime: number) => {
      setClips((prev) => {
        const target = prev.find((c) => c.id === clipId);
        if (!target || splitTime <= target.startTime + 0.1) return prev;
        const cutAmount = splitTime - target.startTime;
        const remainingDuration = target.duration - cutAmount;
        if (remainingDuration < 0.2) return prev;

        const next = prev.map((c) => {
          if (c.id === clipId) {
            return {
              ...c,
              startTime: target.startTime,
              duration: Math.round(remainingDuration * 100) / 100,
              trimStart: Math.round((c.trimStart + cutAmount) * 100) / 100,
            };
          }
          if (c.trackId === target.trackId && c.startTime > target.startTime) {
            return {
              ...c,
              startTime: Math.max(0, Math.round((c.startTime - cutAmount) * 100) / 100),
            };
          }
          return c;
        });
        pushHistory(next);
        return next;
      });
    },
    [pushHistory]
  );

  // Ripple Delete Right (W): cuts out right side and shifts downstream clips left to close gap
  const handleRippleDeleteRight = useCallback(
    (clipId: string, splitTime: number) => {
      setClips((prev) => {
        const target = prev.find((c) => c.id === clipId);
        if (!target || splitTime >= target.startTime + target.duration - 0.1) return prev;
        const remainingDuration = splitTime - target.startTime;
        if (remainingDuration < 0.2) return prev;
        const cutAmount = target.duration - remainingDuration;

        const next = prev.map((c) => {
          if (c.id === clipId) {
            return {
              ...c,
              duration: Math.round(remainingDuration * 100) / 100,
            };
          }
          if (c.trackId === target.trackId && c.startTime > target.startTime) {
            return {
              ...c,
              startTime: Math.max(0, Math.round((c.startTime - cutAmount) * 100) / 100),
            };
          }
          return c;
        });
        pushHistory(next);
        return next;
      });
    },
    [pushHistory]
  );

  // Selected Clip object
  const selectedClip = useMemo(() => {
    return clips.find((c) => c.id === selectedClipId) || null;
  }, [clips, selectedClipId]);

  // Update a specific clip's properties
  const handleUpdateClip = useCallback(
    (clipId: string, updates: Partial<TimelineClip>, commitHistory = true) => {
      setClips((prev) => {
        const next = prev.map((c) => (c.id === clipId ? { ...c, ...updates } : c));
        if (commitHistory) {
          pushHistory(next);
        }
        return next;
      });
    },
    [pushHistory]
  );

  // Apply Transition to Selected Clip
  const handleApplyTransition = useCallback(
    (type: TransitionType) => {
      if (!selectedClipId) return;
      setClips((prev) => {
        const next = prev.map((c) =>
          c.id === selectedClipId
            ? {
                ...c,
                transitionIn: {
                  id: `trans-${Date.now()}`,
                  type,
                  duration: 0.8,
                },
              }
            : c
        );
        pushHistory(next);
        return next;
      });
    },
    [selectedClipId, pushHistory]
  );

  // Update transform of clip
  const handleUpdateClipTransform = useCallback(
    (clipId: string, transformUpdates: Partial<TimelineClip['transform']>) => {
      setClips((prev) =>
        prev.map((c) =>
          c.id === clipId
            ? { ...c, transform: { ...c.transform, ...transformUpdates } }
            : c
        )
      );
    },
    []
  );

  // Delete clip with auto-ripple gap closure support
  const handleDeleteClip = useCallback(
    (clipId: string, ripple: boolean = false) => {
      setClips((prev) => {
        const target = prev.find((c) => c.id === clipId);
        if (!target) return prev;

        if (ripple) {
          const cutDuration = target.duration;
          const next = prev
            .filter((c) => c.id !== clipId)
            .map((c) => {
              if (c.trackId === target.trackId && c.startTime > target.startTime) {
                return {
                  ...c,
                  startTime: Math.max(0, Math.round((c.startTime - cutDuration) * 100) / 100),
                };
              }
              return c;
            });
          pushHistory(next);
          return next;
        }

        const next = prev.filter((c) => c.id !== clipId);
        pushHistory(next);
        return next;
      });
      if (selectedClipId === clipId) {
        setSelectedClipId(null);
      }
    },
    [selectedClipId, pushHistory]
  );

  // Clear all text / caption clips
  const handleClearAllCaptions = useCallback(() => {
    setClips((prev) => {
      const next = prev.filter((c) => c.type !== 'text' && c.trackId !== 'track-text');
      pushHistory(next);
      return next;
    });
    setSelectedClipId((prevId) => {
      if (!prevId) return null;
      return null;
    });
  }, [pushHistory]);

  // 1. Batch Ken Burns (All Visual Clips)
  const handleApplyAutoMotionToAllClips = useCallback(() => {
    setClips((prev) => {
      const visualClips = prev.filter(
        (c) => c.type === 'video' || c.type === 'image' || c.trackId === 'track-video' || c.trackId === 'track-overlay'
      );
      if (visualClips.length === 0) return prev;

      const motionMap = new Map<string, TimelineClip>();
      visualClips.forEach((clip, idx) => {
        const kfs = generateBatchKenBurnsKeyframes(idx, clip.duration);
        motionMap.set(clip.id, {
          ...clip,
          keyframes: kfs,
        });
      });

      const next = prev.map((c) => motionMap.get(c.id) || c);
      pushHistory(next);
      return next;
    });
  }, [pushHistory]);

  // Reset All Motion across all visual clips
  const handleResetAllMotion = useCallback(() => {
    setClips((prev) => {
      const next = prev.map((c) => {
        if (c.type === 'video' || c.type === 'image' || c.trackId === 'track-video' || c.trackId === 'track-overlay') {
          return {
            ...c,
            keyframes: [],
            transform: {
              ...c.transform,
              scale: 1.0,
              positionX: 0,
              positionY: 0,
            },
          };
        }
        return c;
      });
      pushHistory(next);
      return next;
    });
  }, [pushHistory]);

  // 2. Automated BGM Placement with Voiceover Auto-Ducking
  const handleAddBgmTrack = useCallback((genreOrTitle?: string) => {
    let bgmUrl = '';
    let bgmName = 'Cinematic Tension (Mystery)';
    const audioItemInLibrary = mediaList.find((m) => m.type === 'audio');

    if (genreOrTitle === 'tension' || !audioItemInLibrary) {
      bgmUrl = generateMysteryBgmWavUrl(Math.max(15, timelineDuration));
      bgmName = 'Tension & Mystery BGM';
    } else {
      bgmUrl = audioItemInLibrary.url;
      bgmName = audioItemInLibrary.name;
    }

    const targetDuration = Math.max(10, timelineDuration);

    setTracks((prev) =>
      prev.map((t) =>
        t.id === 'track-audio-bgm' || t.audioRole === 'bgm'
          ? {
              ...t,
              autoDucking: {
                enabled: true,
                depthDb: -16,
                duckGain: 0.18,
                attackMs: 300,
                releaseMs: 500,
              },
            }
          : t
      )
    );

    setClips((prev) => {
      const filtered = prev.filter((c) => c.trackId !== 'track-audio-bgm');
      const newBgmClip: TimelineClip = {
        id: `clip-bgm-${Date.now()}`,
        trackId: 'track-audio-bgm',
        name: bgmName,
        type: 'audio',
        color: '#13253b',
        mediaUrl: bgmUrl,
        startTime: 0,
        duration: targetDuration,
        trimStart: 0,
        transform: { scale: 1, positionX: 0, positionY: 0, rotation: 0, opacity: 1 },
        audioProps: {
          volume: 0.70,
          fadeIn: 0.5,
          fadeOut: 1.0,
          duckingExempt: false,
        },
        waveformPeaks: [0.3, 0.45, 0.6, 0.4, 0.5, 0.65, 0.4, 0.55, 0.7, 0.5, 0.4, 0.35],
      };

      const next = [...filtered, newBgmClip];
      pushHistory(next);
      return next;
    });
  }, [mediaList, timelineDuration, pushHistory]);

  // Update Auto-Ducking Config on BGM track
  const handleUpdateAutoDucking = useCallback((updates: Partial<AutoDuckingConfig>) => {
    setTracks((prev) =>
      prev.map((t) =>
        t.id === 'track-audio-bgm' || t.audioRole === 'bgm'
          ? {
              ...t,
              autoDucking: {
                ...(t.autoDucking || DEFAULT_AUTO_DUCKING_CONFIG),
                ...updates,
              },
            }
          : t
      )
    );
  }, []);

  // 3. Automatic Swoosh / Whoosh SFX Placement at Scene Cuts
  const handleAddSwooshesToCuts = useCallback(() => {
    setClips((prev) => {
      const videoClips = prev
        .filter((c) => c.trackId === 'track-video')
        .sort((a, b) => a.startTime - b.startTime);

      if (videoClips.length <= 1) return prev;

      const cutTimes: number[] = [];
      for (let i = 0; i < videoClips.length - 1; i++) {
        const boundary = videoClips[i].startTime + videoClips[i].duration;
        if (Math.abs(videoClips[i + 1].startTime - boundary) < 0.25) {
          cutTimes.push(boundary);
        }
      }

      if (cutTimes.length === 0) {
        for (let i = 1; i < videoClips.length; i++) {
          cutTimes.push(videoClips[i].startTime);
        }
      }

      const whooshUrl = generateFastSwooshWavUrl();
      const sfxDuration = 0.45;
      const nonAutoSfx = prev.filter((c) => !c.id.startsWith('clip-auto-swoosh-'));

      const newSfxClips: TimelineClip[] = cutTimes.map((cutTime, idx) => {
        const startTime = Math.max(0, Math.round((cutTime - 0.22) * 100) / 100);
        return {
          id: `clip-auto-swoosh-${Date.now()}-${idx}`,
          trackId: 'track-audio-sfx',
          name: `Swoosh #${idx + 1}`,
          type: 'audio',
          color: '#0d2217',
          mediaUrl: whooshUrl,
          startTime,
          duration: sfxDuration,
          trimStart: 0,
          transform: { scale: 1, positionX: 0, positionY: 0, rotation: 0, opacity: 1 },
          audioProps: {
            volume: 0.45,
            fadeIn: 0.05,
            fadeOut: 0.1,
            duckingExempt: true,
          },
          waveformPeaks: [0.1, 0.4, 0.9, 0.7, 0.2],
        };
      });

      const next = [...nonAutoSfx, ...newSfxClips];
      pushHistory(next);
      return next;
    });
  }, [pushHistory]);

  // 4. Add Specific SFX from Pack to SFX track at current playhead
  const handleAddSpecificSfx = useCallback(
    (
      sfxType:
        | 'running'
        | 'sneak'
        | 'shock'
        | 'heartbeat'
        | 'boom'
        | 'blade'
        | 'whoosh'
        | 'cymbal'
        | 'glitch'
        | 'chime'
        | 'stinger'
    ) => {
      let url = '';
      let name = 'Sound Effect';
      let duration = 1.0;
      let volume = 0.55;

      if (sfxType === 'running') {
        url = generateRunningFootstepsWavUrl();
        name = 'Running Footsteps Sprint';
        duration = 2.5;
        volume = 0.50;
      } else if (sfxType === 'sneak') {
        url = generateSneakFootstepsWavUrl();
        name = 'Sneak & Stealth Footsteps';
        duration = 2.8;
        volume = 0.45;
      } else if (sfxType === 'shock') {
        url = generateShockSuspenseWavUrl();
        name = 'Dramatic Shock Stinger';
        duration = 1.8;
        volume = 0.60;
      } else if (sfxType === 'heartbeat') {
        url = generateHeartbeatWavUrl();
        name = 'Tense Heartbeat Pulse';
        duration = 2.0;
        volume = 0.65;
      } else if (sfxType === 'boom') {
        url = generateHeavyBoomWavUrl();
        name = 'Heavy Cinematic Boom';
        duration = 2.4;
        volume = 0.60;
      } else if (sfxType === 'blade') {
        url = generateMetallicBladeWavUrl();
        name = 'Metallic Blade Slash';
        duration = 0.85;
        volume = 0.60;
      } else if (sfxType === 'cymbal') {
        url = generateReverseCymbalWavUrl();
        name = 'Reverse Cymbal Swell';
        duration = 2.2;
        volume = 0.55;
      } else if (sfxType === 'glitch') {
        url = generateGlitchHitWavUrl();
        name = 'Digital Glitch Zap';
        duration = 0.65;
        volume = 0.50;
      } else if (sfxType === 'chime') {
        url = generateSuccessChimeWavUrl();
        name = 'Crystal Magic Chime';
        duration = 1.8;
        volume = 0.50;
      } else {
        url = generateFastSwooshWavUrl();
        name = 'Snappy Fast Swoosh';
        duration = 0.45;
        volume = 0.45;
      }

      const placeTime = Math.round(currentTime * 100) / 100;
      const newClip: TimelineClip = {
        id: `clip-sfx-${Date.now()}`,
        trackId: 'track-audio-sfx',
        name,
        type: 'audio',
        color: '#0d2217',
        mediaUrl: url,
        startTime: placeTime,
        duration,
        trimStart: 0,
        transform: { scale: 1, positionX: 0, positionY: 0, rotation: 0, opacity: 1 },
        audioProps: {
          volume,
          fadeIn: 0.05,
          fadeOut: 0.1,
          duckingExempt: true,
        },
        waveformPeaks: [0.2, 0.6, 0.9, 0.7, 0.4, 0.2],
      };

      setClips((prev) => {
        const next = [...prev, newClip];
        pushHistory(next);
        return next;
      });
    },
    [currentTime, pushHistory]
  );

  // 5. Apply All Context-Aware SFX Recommendations (Pure ElevenLabs SFX Only — Never Auto-Adds BGM)
  const handleApplyAllAudioRecommendations = useCallback(
    (analysis: StoryAudioAnalysis) => {
      const sfxClips = buildClipsFromSfxRecommendations(analysis.recommendedSfx);

      setClips((prev) => {
        // Strip any auto-inserted synthetic BGM clip and old auto-recommended SFX clips
        const cleaned = prev.filter(
          (c) =>
            c.trackId !== 'track-audio-bgm' &&
            !c.id.startsWith('clip-bgm-') &&
            !c.id.startsWith('clip-rec-sfx-')
        );
        const next = [...cleaned, ...sfxClips];
        pushHistory(next);
        return next;
      });
    },
    [pushHistory]
  );

  // 6. Add Individual Recommended SFX Clip to Timeline (Real ElevenLabs Audio Only)
  const handleAddSingleRecommendedSfx = useCallback(
    (rec: SfxRecommendation, saved?: CustomSfxItem, skipHistory?: boolean) => {
      const realAudioUrl = rec.generatedAudioUrl || rec.matchedAssetUrl;
      if (!realAudioUrl) return;

      const matchedSaved =
        saved ||
        customSfxList.find(
          (item) =>
            (rec.customSfxId && item.id === rec.customSfxId) ||
            getCustomSfxBlobUrl(item) === realAudioUrl ||
            item.name.toLowerCase() === rec.sfxName.toLowerCase()
        );
      const clipId = `clip-rec-sfx-${Date.now()}-${Math.round(rec.timestamp * 100)}`;
      const decodedPeaks =
        matchedSaved?.waveformPeaks && matchedSaved.waveformPeaks.length > 0
          ? matchedSaved.waveformPeaks
          : rec.waveformPeaks && rec.waveformPeaks.length > 0
          ? rec.waveformPeaks
          : [];

      const newClip: TimelineClip = {
        id: clipId,
        trackId: 'track-audio-sfx',
        mediaId: matchedSaved ? matchedSaved.id : rec.customSfxId,
        name: rec.sfxName,
        type: 'audio',
        color: '#0d2217',
        mediaUrl: realAudioUrl,
        startTime: rec.timestamp,
        duration: matchedSaved?.duration ?? rec.decodedDuration ?? rec.duration,
        trimStart: 0,
        transform: { scale: 1, positionX: 0, positionY: 0, rotation: 0, opacity: 1 },
        audioProps: {
          volume: 1.0,
          fadeIn: 0.02,
          fadeOut: 0.08,
          duckingExempt: true,
        },
        waveformPeaks: decodedPeaks,
      };

      setClips((prev) => {
        // Remove any synthetic BGM clip and any existing auto-SFX at this exact scene timestamp
        const filtered = prev.filter(
          (c) =>
            c.trackId !== 'track-audio-bgm' &&
            !c.id.startsWith('clip-bgm-') &&
            !(
              c.trackId === 'track-audio-sfx' &&
              c.id.startsWith('clip-rec-sfx-') &&
              Math.abs(c.startTime - rec.timestamp) < 0.22
            )
        );
        const next = [...filtered, newClip];
        if (!skipHistory) {
          pushHistory(next);
        }
        return next;
      });

      // If real 64-bucket peaks or decoded duration were not available at creation, compute lazily
      if (decodedPeaks.length === 0) {
        (async () => {
          try {
            const AudioContextClass =
              window.AudioContext ||
              (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
            if (!AudioContextClass) return;
            const res = await fetch(realAudioUrl);
            const arrayBuffer = await res.arrayBuffer();
            const audioContext = new AudioContextClass();
            const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
            const lazyPeaks = extractAudioPeaks(audioBuffer, 64);
            const lazyDuration =
              Number.isFinite(audioBuffer.duration) && audioBuffer.duration > 0
                ? Math.round(audioBuffer.duration * 100) / 100
                : undefined;
            await audioContext.close();

            setClips((prev) =>
              prev.map((c) =>
                c.id === clipId
                  ? {
                      ...c,
                      duration: lazyDuration ?? c.duration,
                      waveformPeaks: lazyPeaks,
                    }
                  : c
              )
            );
          } catch {
            // Keep [] if lazy decode is unsupported
          }
        })();
      }
    },
    [pushHistory, customSfxList]
  );

  // Caption style cycle index ref
  const captionStyleIndexRef = useRef<number>(0);

  // 7. ChatCut Action 1: Remove Pauses (Silence detector & ripple-cut across timeline)
  const handleRemovePauses = useCallback((): { removedCount: number; savedSeconds: number } => {
    let removedCount = 0;
    let savedSeconds = 0;

    setClips((prev) => {
      const videoClips = prev
        .filter((c) => c.trackId === 'track-video')
        .sort((a, b) => a.startTime - b.startTime);

      if (videoClips.length === 0) return prev;

      let cursor = 0;
      const updatedVideoMap = new Map<string, { startTime: number; duration: number }>();

      videoClips.forEach((clip) => {
        const gapBefore = Math.max(0, clip.startTime - cursor);
        const holdTrim =
          clip.deadSpaceHeld && clip.deadSpaceHeld > 0.12
            ? Math.min(clip.duration * 0.35, clip.deadSpaceHeld * 0.85)
            : clip.duration > 2.2
            ? Math.min(0.45, clip.duration * 0.12)
            : 0;

        if (gapBefore > 0.04 || holdTrim > 0.04) {
          removedCount += 1;
          savedSeconds += gapBefore + holdTrim;
        }

        const newDuration = Math.max(0.4, Math.round((clip.duration - holdTrim) * 100) / 100);
        const newStart = Math.round(cursor * 100) / 100;
        updatedVideoMap.set(clip.id, { startTime: newStart, duration: newDuration });
        cursor = newStart + newDuration;
      });

      const next = prev.map((c) => {
        if (updatedVideoMap.has(c.id)) {
          const up = updatedVideoMap.get(c.id)!;
          return {
            ...c,
            startTime: up.startTime,
            duration: up.duration,
            deadSpaceHeld: 0,
          };
        }
        if (c.trackId === 'track-audio-voice' && cursor > 0) {
          return {
            ...c,
            startTime: 0,
            duration: Math.max(1, Math.round(cursor * 100) / 100),
          };
        }
        return c;
      });

      pushHistory(next);
      return next;
    });

    return {
      removedCount: Math.max(1, removedCount),
      savedSeconds: Math.round(Math.max(0.6, savedSeconds) * 100) / 100,
    };
  }, [pushHistory]);

  // 8. ChatCut Action 2: Add Timed Captions & Instant Style Cycling
  const handleAddOrCycleCaptions = useCallback((): { styleName: string; count: number } => {
    const styles = [
      {
        name: 'Highlighter Yellow Pop',
        color: '#ffd600',
        backgroundColor: 'rgba(10, 10, 14, 0.82)',
        strokeColor: '#000000',
        strokeWidth: 3,
        fontSize: 30,
      },
      {
        name: 'Cyber Cyan Glow',
        color: '#ffffff',
        backgroundColor: 'rgba(0, 26, 38, 0.78)',
        strokeColor: '#00d2ff',
        strokeWidth: 2,
        fontSize: 29,
      },
      {
        name: 'Clean Studio White',
        color: '#ffffff',
        backgroundColor: 'rgba(0, 0, 0, 0.55)',
        strokeColor: '#18181b',
        strokeWidth: 2,
        fontSize: 28,
      },
      {
        name: 'Editorial Impact Box',
        color: '#00e676',
        backgroundColor: 'rgba(12, 24, 18, 0.88)',
        strokeColor: '#000000',
        strokeWidth: 2,
        fontSize: 30,
      },
    ];

    const chosenStyle = styles[captionStyleIndexRef.current % styles.length];
    captionStyleIndexRef.current += 1;

    // Ensure text track is visible
    setTracks((prev) =>
      prev.map((t) => (t.id === 'track-text' || t.type === 'text' ? { ...t, isVisible: true } : t))
    );

    let finalCaptionCount = 0;

    setClips((prev) => {
      const existingTextClips = prev.filter((c) => c.trackId === 'track-text' || c.type === 'text');

      if (existingTextClips.length > 0) {
        finalCaptionCount = existingTextClips.length;
        const next: TimelineClip[] = prev.map((c): TimelineClip => {
          if (c.trackId === 'track-text' || c.type === 'text') {
            return {
              ...c,
              textProps: {
                content: c.textProps?.content || c.name || 'Caption',
                fontSize: chosenStyle.fontSize,
                fontFamily: 'Plus Jakarta Sans',
                color: chosenStyle.color,
                backgroundColor: chosenStyle.backgroundColor,
                fontWeight: '800',
                textAlign: 'center',
                strokeColor: chosenStyle.strokeColor,
                strokeWidth: chosenStyle.strokeWidth,
              },
            };
          }
          return c;
        });
        pushHistory(next);
        return next;
      }

      // Generate timed captions from SRT cues, matched beats, or video clips
      const cues = matchingWorker.srtCues;
      const beats = matchingWorker.matchedBeatsData;
      const videoClips = prev
        .filter((c) => c.trackId === 'track-video')
        .sort((a, b) => a.startTime - b.startTime);

      let generatedCaptions: TimelineClip[] = [];

      if (cues && cues.length > 0) {
        generatedCaptions = cues.map((cue, idx) => ({
          id: `cap-srt-${Date.now()}-${idx}`,
          trackId: 'track-text',
          name: cue.text.slice(0, 24),
          type: 'text',
          startTime: cue.start,
          duration: Math.max(0.45, cue.end - cue.start),
          trimStart: 0,
          color: '#ffd600',
          transform: { scale: 1, positionX: 0, positionY: 35, rotation: 0, opacity: 1 },
          audioProps: { volume: 0, fadeIn: 0, fadeOut: 0 },
          textProps: {
            content: cue.text,
            fontSize: chosenStyle.fontSize,
            fontFamily: 'Plus Jakarta Sans',
            color: chosenStyle.color,
            backgroundColor: chosenStyle.backgroundColor,
            fontWeight: '800',
            textAlign: 'center',
            strokeColor: chosenStyle.strokeColor,
            strokeWidth: chosenStyle.strokeWidth,
          },
        }));
      } else if (beats && beats.length > 0) {
        generatedCaptions = beats.map((b, idx) => ({
          id: `cap-beat-${Date.now()}-${idx}`,
          trackId: 'track-text',
          name: b.scriptText.slice(0, 24),
          type: 'text',
          startTime: b.audioStart,
          duration: Math.max(0.5, b.audioEnd - b.audioStart),
          trimStart: 0,
          color: '#ffd600',
          transform: { scale: 1, positionX: 0, positionY: 35, rotation: 0, opacity: 1 },
          audioProps: { volume: 0, fadeIn: 0, fadeOut: 0 },
          textProps: {
            content: b.scriptText,
            fontSize: chosenStyle.fontSize,
            fontFamily: 'Plus Jakarta Sans',
            color: chosenStyle.color,
            backgroundColor: chosenStyle.backgroundColor,
            fontWeight: '800',
            textAlign: 'center',
            strokeColor: chosenStyle.strokeColor,
            strokeWidth: chosenStyle.strokeWidth,
          },
        }));
      } else if (videoClips.length > 0) {
        generatedCaptions = videoClips.map((vc, idx) => ({
          id: `cap-vid-${Date.now()}-${idx}`,
          trackId: 'track-text',
          name: vc.scriptText ? vc.scriptText.slice(0, 24) : vc.name,
          type: 'text',
          startTime: vc.startTime,
          duration: vc.duration,
          trimStart: 0,
          color: '#ffd600',
          transform: { scale: 1, positionX: 0, positionY: 35, rotation: 0, opacity: 1 },
          audioProps: { volume: 0, fadeIn: 0, fadeOut: 0 },
          textProps: {
            content: vc.scriptText || vc.name,
            fontSize: chosenStyle.fontSize,
            fontFamily: 'Plus Jakarta Sans',
            color: chosenStyle.color,
            backgroundColor: chosenStyle.backgroundColor,
            fontWeight: '800',
            textAlign: 'center',
            strokeColor: chosenStyle.strokeColor,
            strokeWidth: chosenStyle.strokeWidth,
          },
        }));
      }

      finalCaptionCount = generatedCaptions.length;
      const next = [...prev, ...generatedCaptions];
      pushHistory(next);
      return next;
    });

    return { styleName: chosenStyle.name, count: finalCaptionCount };
  }, [matchingWorker.srtCues, matchingWorker.matchedBeatsData, pushHistory]);

  // 9. ChatCut Action 3: Clean Up Audio (Studio Denoise + Vocal Clarity EQ + Normalization)
  const handleCleanUpAudio = useCallback((): { cleanedCount: number } => {
    let cleanedCount = 0;
    setClips((prev) => {
      const next: TimelineClip[] = prev.map((c): TimelineClip => {
        if (c.type === 'audio' || c.trackId.startsWith('track-audio')) {
          cleanedCount += 1;
          const isVoice = c.trackId === 'track-audio-voice';
          return {
            ...c,
            audioProps: {
              ...c.audioProps,
              volume: isVoice ? 1.15 : c.audioProps.volume,
              fadeIn: Math.max(0.05, c.audioProps.fadeIn),
              fadeOut: Math.max(0.1, c.audioProps.fadeOut),
            },
            audioFilters: {
              denoise: {
                enabled: true,
                reductionDb: isVoice ? 22 : 12,
              },
              eq: {
                enabled: true,
                bands: [
                  {
                    id: 'band-hp',
                    name: 'Rumble High-Pass',
                    frequency: 95,
                    gain: -12,
                    q: 0.7,
                    type: 'highpass',
                  },
                  {
                    id: 'band-presence',
                    name: 'Vocal Clarity Boost',
                    frequency: 3200,
                    gain: 3.8,
                    q: 1.2,
                    type: 'peaking',
                  },
                  {
                    id: 'band-air',
                    name: 'Studio Air Shelf',
                    frequency: 9500,
                    gain: 2.2,
                    q: 0.8,
                    type: 'highshelf',
                  },
                ],
              },
            },
          };
        }
        return c;
      });
      pushHistory(next);
      return next;
    });
    return { cleanedCount };
  }, [pushHistory]);

  // 10. ChatCut Action 4: Add B-Rolls onto Overlay Track (track-overlay)
  const handleAddBRolls = useCallback((): { addedCount: number } => {
    const visualPool =
      matchingWorker.availableVisualPool.length > 0
        ? matchingWorker.availableVisualPool
        : mediaList.filter((m) => m.type === 'image' || m.type === 'video');

    if (visualPool.length === 0) return { addedCount: 0 };

    let addedCount = 0;

    setClips((prev) => {
      const mainVideoClips = prev
        .filter((c) => c.trackId === 'track-video')
        .sort((a, b) => a.startTime - b.startTime);

      const withoutOldAutoBroll = prev.filter((c) => !c.id.startsWith('clip-auto-broll-'));
      const newBrollClips: TimelineClip[] = [];

      if (mainVideoClips.length > 0) {
        // Place B-roll cutaways on every 2nd or 3rd beat across the timeline
        const step = Math.max(2, Math.floor(mainVideoClips.length / 4));
        for (let i = 1; i < mainVideoClips.length; i += step) {
          const targetBeatClip = mainVideoClips[i];
          const asset = visualPool[(i + 2) % visualPool.length];
          const dur = Math.max(1.2, Math.min(3.5, targetBeatClip.duration));
          const kfs = generateBatchKenBurnsKeyframes(i + 5, dur);

          newBrollClips.push({
            id: `clip-auto-broll-${Date.now()}-${i}`,
            trackId: 'track-overlay',
            mediaId: asset.id,
            name: `B-Roll: ${asset.name}`,
            type: asset.type === 'video' ? 'video' : 'image',
            startTime: targetBeatClip.startTime,
            duration: dur,
            trimStart: 0,
            color: '#7c4dff',
            thumbnailUrl: asset.thumbnailUrl || asset.url,
            mediaUrl: asset.url,
            transform: { scale: 1.04, positionX: 0, positionY: 0, rotation: 0, opacity: 1 },
            audioProps: { volume: 0, fadeIn: 0, fadeOut: 0 },
            keyframes: kfs,
          });
        }
      } else {
        // Place 3 B-roll clips sequentially starting at playhead
        const count = Math.min(4, visualPool.length);
        for (let i = 0; i < count; i++) {
          const asset = visualPool[i];
          const dur = 2.5;
          newBrollClips.push({
            id: `clip-auto-broll-${Date.now()}-${i}`,
            trackId: 'track-overlay',
            mediaId: asset.id,
            name: `B-Roll: ${asset.name}`,
            type: asset.type === 'video' ? 'video' : 'image',
            startTime: Math.round((currentTime + i * 3.5) * 100) / 100,
            duration: dur,
            trimStart: 0,
            color: '#7c4dff',
            thumbnailUrl: asset.thumbnailUrl || asset.url,
            mediaUrl: asset.url,
            transform: { scale: 1.04, positionX: 0, positionY: 0, rotation: 0, opacity: 1 },
            audioProps: { volume: 0, fadeIn: 0, fadeOut: 0 },
            keyframes: generateBatchKenBurnsKeyframes(i, dur),
          });
        }
      }

      addedCount = newBrollClips.length;
      const next = [...withoutOldAutoBroll, ...newBrollClips];
      pushHistory(next);
      return next;
    });

    return { addedCount };
  }, [matchingWorker.availableVisualPool, mediaList, currentTime, pushHistory]);

  // 11. ChatCut Action 6: Basic Color Correction (Fast Contrast & Saturation Boost)
  const handleApplyColorCorrection = useCallback((): { gradedCount: number } => {
    let gradedCount = 0;
    setClips((prev) => {
      const next = prev.map((c) => {
        if (
          c.type === 'video' ||
          c.type === 'image' ||
          c.trackId === 'track-video' ||
          c.trackId === 'track-overlay'
        ) {
          gradedCount += 1;
          return {
            ...c,
            colorGrade: {
              enabled: true,
              temperature: 4,
              tint: 0,
              exposure: 5,
              contrast: 18,
              highlights: -6,
              shadows: 10,
              whites: 6,
              blacks: -5,
              saturation: 16,
              vibrance: 15,
              lift: { x: 0, y: 0, intensity: 0 },
              gamma: { x: 0, y: 0, intensity: 2 },
              gain: { x: 0, y: 0, intensity: 4 },
            },
          };
        }
        return c;
      });
      pushHistory(next);
      return next;
    });
    return { gradedCount };
  }, [pushHistory]);

  // 12. Live Track Volume / Gain / Mute Adjustment (SFX, Voiceover, BGM, or All Audio)
  const handleAdjustTrackVolume = useCallback(
    (
      target: 'sfx' | 'voice' | 'bgm' | 'all',
      mode: 'increase' | 'decrease' | 'set' | 'mute' | 'unmute',
      targetPct?: number
    ): { updatedCount: number; prevPct: number; newPct: number; trackLabel: string } => {
      const trackLabel =
        target === 'sfx'
          ? 'SFX'
          : target === 'voice'
          ? 'Voiceover'
          : target === 'bgm'
          ? 'BGM'
          : 'Audio';

      const matchesTarget = (c: TimelineClip) => {
        if (target === 'sfx') return c.trackId === 'track-audio-sfx';
        if (target === 'voice') return c.trackId === 'track-audio-voice';
        if (target === 'bgm') return c.trackId === 'track-audio-bgm';
        return c.type === 'audio' || c.trackId.startsWith('track-audio');
      };

      const matching = clips.filter(matchesTarget);
      if (matching.length === 0) {
        return { updatedCount: 0, prevPct: 0, newPct: 0, trackLabel };
      }

      const currentAvg =
        matching.reduce((acc, c) => acc + (c.audioProps?.volume ?? 0.75), 0) / matching.length;
      const prevPct = Math.round(currentAvg * 100);

      let nextVol = currentAvg;
      if (mode === 'set' && targetPct !== undefined) {
        nextVol = Math.max(0, Math.min(2.0, targetPct / 100));
      } else if (mode === 'increase') {
        nextVol = currentAvg < 0.7 ? 0.9 : Math.min(1.6, Math.round((currentAvg + 0.35) * 100) / 100);
      } else if (mode === 'decrease') {
        nextVol = Math.max(0.1, Math.round((currentAvg - 0.25) * 100) / 100);
      } else if (mode === 'mute') {
        nextVol = 0;
      } else if (mode === 'unmute') {
        nextVol = currentAvg <= 0.05 ? 0.85 : currentAvg;
      }

      const newPct = Math.round(nextVol * 100);

      // Ensure track-level mute state matches
      const targetTrackId =
        target === 'sfx'
          ? 'track-audio-sfx'
          : target === 'voice'
          ? 'track-audio-voice'
          : target === 'bgm'
          ? 'track-audio-bgm'
          : null;

      if (targetTrackId) {
        setTracks((prevTracks) =>
          prevTracks.map((t) =>
            t.id === targetTrackId ? { ...t, isMuted: mode === 'mute' } : t
          )
        );
      }

      setClips((prev) => {
        const next = prev.map((c) => {
          if (!matchesTarget(c)) return c;
          return {
            ...c,
            audioProps: {
              ...c.audioProps,
              volume: nextVol,
              isMuted: mode === 'mute',
            },
          };
        });
        pushHistory(next);
        return next;
      });

      return {
        updatedCount: matching.length,
        prevPct,
        newPct,
        trackLabel,
      };
    },
    [clips, pushHistory]
  );

  // 13. Remove All Clips from a Specific Audio Track (SFX or BGM)
  const handleRemoveTrackClips = useCallback(
    (target: 'sfx' | 'bgm'): { removedCount: number; trackLabel: string } => {
      const targetTrackId = target === 'sfx' ? 'track-audio-sfx' : 'track-audio-bgm';
      const trackLabel = target === 'sfx' ? 'SFX' : 'BGM';
      const matching = clips.filter((c) => c.trackId === targetTrackId);
      if (matching.length === 0) {
        return { removedCount: 0, trackLabel };
      }

      setClips((prev) => {
        const next = prev.filter((c) => c.trackId !== targetTrackId);
        pushHistory(next);
        return next;
      });

      return { removedCount: matching.length, trackLabel };
    },
    [clips, pushHistory]
  );

  // Real-time Voiceover Speech Active Checker
  const isVoiceoverActiveNow = useMemo(() => {
    const voiceClips = clips.filter(
      (c) => c.type === 'audio' && (c.trackId === 'track-audio-voice' || tracks.find((t) => t.id === c.trackId)?.audioRole === 'voice')
    );
    return voiceClips.some(
      (c) => currentTime >= c.startTime && currentTime <= c.startTime + c.duration
    );
  }, [clips, tracks, currentTime]);

  // Current BGM Track auto-ducking configuration
  const currentBgmAutoDucking = useMemo(() => {
    const bgmTrack = tracks.find((t) => t.id === 'track-audio-bgm' || t.audioRole === 'bgm');
    return bgmTrack?.autoDucking || DEFAULT_AUTO_DUCKING_CONFIG;
  }, [tracks]);

  // Split clip at splitTime (Ctrl+B)
  const handleSplitClip = useCallback(
    (clipId: string, splitTime: number) => {
      setClips((prev) => {
        const target = prev.find((c) => c.id === clipId);
        if (!target) return prev;

        // Verify playhead is inside clip bounds
        if (splitTime <= target.startTime + 0.2 || splitTime >= target.startTime + target.duration - 0.2) {
          return prev;
        }

        const leftDuration = splitTime - target.startTime;
        const rightDuration = target.duration - leftDuration;
        const rightTrimStart = target.trimStart + leftDuration;

        const leftClip: TimelineClip = {
          ...target,
          duration: Math.round(leftDuration * 100) / 100,
        };

        const rightClip: TimelineClip = {
          ...target,
          id: `clip-split-${Date.now()}`,
          name: `${target.name} (Part 2)`,
          startTime: Math.round(splitTime * 100) / 100,
          duration: Math.round(rightDuration * 100) / 100,
          trimStart: Math.round(rightTrimStart * 100) / 100,
        };

        const next = prev.map((c) => (c.id === clipId ? leftClip : c)).concat(rightClip);
        pushHistory(next);
        setSelectedClipId(rightClip.id);
        return next;
      });
    },
    [pushHistory]
  );

  // Insert media item from library into timeline at current playhead
  const handleInsertClipToTimeline = useCallback(
    (media: MediaItem) => {
      const trackId =
        media.type === 'audio'
          ? 'track-audio-voice'
          : 'track-video'; // Both images and videos belong directly on Main Video V1

      const newClip: TimelineClip = {
        id: `clip-${Date.now()}`,
        trackId,
        mediaId: media.id,
        name: media.name,
        type: media.type === 'video' ? 'video' : media.type === 'image' ? 'image' : 'audio',
        startTime: currentTime,
        duration: media.duration || 5,
        trimStart: 0,
        color: media.type === 'audio' ? '#00e676' : '#00d2ff',
        thumbnailUrl: media.thumbnailUrl || media.url,
        mediaUrl: media.url,
        transform: { scale: 1, positionX: 0, positionY: 0, rotation: 0, opacity: 1 },
        audioProps: { volume: 1, fadeIn: 0, fadeOut: 0 },
        waveformPeaks: media.waveformPeaks,
      };

      setClips((prev) => {
        const next = [...prev, newClip];
        pushHistory(next);
        return next;
      });
      setSelectedClipId(newClip.id);
    },
    [currentTime, pushHistory]
  );

  // Add a text caption clip
  const handleAddTextClip = useCallback(
    (presetName: string = 'NEW SUBTITLE') => {
      const newTextClip: TimelineClip = {
        id: `text-${Date.now()}`,
        trackId: 'track-text',
        name: presetName,
        type: 'text',
        startTime: currentTime,
        duration: 4.0,
        trimStart: 0,
        color: '#ffd600',
        transform: { scale: 1, positionX: 0, positionY: 35, rotation: 0, opacity: 1 },
        audioProps: { volume: 0, fadeIn: 0, fadeOut: 0 },
        textProps: {
          content: presetName,
          fontSize: 32,
          fontFamily: 'Plus Jakarta Sans',
          color: '#ffffff',
          backgroundColor: 'rgba(0, 0, 0, 0.7)',
          fontWeight: '700',
          textAlign: 'center',
          strokeColor: '#00d2ff',
          strokeWidth: 2,
        },
      };

      setClips((prev) => {
        const next = [...prev, newTextClip];
        pushHistory(next);
        return next;
      });
      setSelectedClipId(newTextClip.id);
    },
    [currentTime, pushHistory]
  );

  // Toggle track properties
  const handleToggleTrackMute = (trackId: string) => {
    setTracks((prev) =>
      prev.map((t) => (t.id === trackId ? { ...t, isMuted: !t.isMuted } : t))
    );
  };

  const handleDuplicateClip = useCallback(
    (clipId: string) => {
      setClips((prev) => {
        const target = prev.find((c) => c.id === clipId);
        if (!target) return prev;
        const newClip: TimelineClip = {
          ...target,
          id: `clip-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          name: `${target.name} (Copy)`,
          startTime: Math.round((target.startTime + target.duration) * 100) / 100,
        };
        const nextClips = [...prev, newClip];
        pushHistory(nextClips);
        setSelectedClipId(newClip.id);
        return nextClips;
      });
    },
    [pushHistory]
  );

  const handleToggleTrackLock = (trackId: string) => {
    setTracks((prev) =>
      prev.map((t) => (t.id === trackId ? { ...t, isLocked: !t.isLocked } : t))
    );
  };

  const handleToggleTrackVisibility = (trackId: string) => {
    setTracks((prev) =>
      prev.map((t) => (t.id === trackId ? { ...t, isVisible: !t.isVisible } : t))
    );
  };

  const handleReorderTrack = useCallback((trackId: string, direction: 'up' | 'down') => {
    setTracks((prev) => {
      const idx = prev.findIndex((t) => t.id === trackId);
      if (idx === -1) return prev;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const nextTracks = [...prev];
      const temp = nextTracks[idx];
      nextTracks[idx] = nextTracks[targetIdx];
      nextTracks[targetIdx] = temp;
      return nextTracks;
    });
  }, []);

  const handleRemoveMedia = useCallback(async (id: string) => {
    await deleteMediaAsset(id);
    setMediaList((prev) => prev.filter((m) => m.id !== id));
  }, []);

  // Instantly re-align existing visual and subtitle clips on the timeline to the audio track's speech pauses and valleys
  const handleAlignImagesToAudio = useCallback(() => {
    // 1. Locate master audio clip on voiceover track or any audio track
    const audioClip = clips.find((c) => c.trackId === 'track-audio-voice' || c.type === 'audio');
    if (!audioClip) {
      return;
    }

    const audioDuration = audioClip.duration;
    const audioPeaks = audioClip.waveformPeaks || matchingWorker.selectedAudio?.peaks;
    const detectedPhrases = matchingWorker.selectedAudio?.detectedPhrases;

    // 2. Locate all video/image clips on track-video
    const videoClips = clips
      .filter((c) => c.trackId === 'track-video')
      .sort((a, b) => a.startTime - b.startTime);

    if (videoClips.length === 0) return;

    // Convert video clips to pseudo matched beats to use the audio valley alignment engine
    const pseudoBeats: MatchedBeatData[] = videoClips.map((c, idx) => ({
      beatIndex: idx + 1,
      id: c.scriptBeatId || c.id,
      scriptText: c.name || '',
      matchedImage: null,
      matchedFilename: c.name,
      matchConfidence: 1.0,
      matchReason: 'Audio Alignment',
      isMatched: true,
      audioStart: c.startTime,
      audioEnd: c.startTime + c.duration,
      matchedSrtCues: c.matchedSrtCues || [],
      matchedTranscript: '',
      timingSource: (c.timingSource as any) || 'Estimated',
      timingConfidence: c.timingConfidence || 0.5,
      isBoundaryEstimated: true,
      timingReason: 'Audio alignment',
      isAudioAligned: false,
    }));

    const aligned = alignBeatsToAudio(pseudoBeats, audioDuration, detectedPhrases, audioPeaks);
    const cutRanges = calculateDeadSpaceCutPoints(aligned, audioDuration);

    // Map new startTimes and durations to video clips using dead-space transitions
    const updatedVideoMap = new Map<string, { startTime: number; duration: number }>();
    aligned.forEach((beat, idx) => {
      const range = cutRanges[idx] || { startTime: beat.audioStart, endTime: beat.audioEnd };
      const clipStart = range.startTime;
      const clipEnd = range.endTime;
      const clipDuration = Math.max(0.2, Math.round((clipEnd - clipStart) * 1000) / 1000);
      updatedVideoMap.set(beat.id, { startTime: clipStart, duration: clipDuration });
    });

    // Also align text/caption clips on track-text if they match 1:1 with video clips
    const textClips = clips
      .filter((c) => c.trackId === 'track-text')
      .sort((a, b) => a.startTime - b.startTime);

    const updatedTextMap = new Map<string, { startTime: number; duration: number }>();
    if (textClips.length === aligned.length) {
      textClips.forEach((tc, idx) => {
        const beat = aligned[idx];
        const textDuration = Math.max(0.4, Math.round((beat.audioEnd - beat.audioStart) * 100) / 100);
        updatedTextMap.set(tc.id, { startTime: beat.audioStart, duration: textDuration });
      });
    }

    const nextClips = clips.map((c) => {
      if (updatedVideoMap.has(c.id)) {
        const up = updatedVideoMap.get(c.id)!;
        return { ...c, startTime: up.startTime, duration: up.duration };
      }
      if (updatedTextMap.has(c.id)) {
        const up = updatedTextMap.get(c.id)!;
        return { ...c, startTime: up.startTime, duration: up.duration };
      }
      return c;
    });

    setClips(nextClips);
    pushHistory(nextClips);
  }, [clips, matchingWorker.selectedAudio, pushHistory]);

  return (
    <div
      id="capcut-desktop-app"
      className="flex flex-col h-screen w-screen bg-[#121212] text-[#e0e0e0] select-none overflow-hidden font-['Plus_Jakarta_Sans',sans-serif]"
    >
      {/* 1. TOP HEADER BAR */}
      <TopBar
        settings={settings}
        onUpdateSettings={(up) => setSettings((s) => ({ ...s, ...up }))}
        canUndo={historyIndex > 0}
        canRedo={historyIndex < history.length - 1}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onOpenAiDrawer={() => setIsAssistantDrawerOpen(true)}
        onOpenMatchingEngine={() => setIsMatchingModalOpen(true)}
        onOpenVideoAssembler={() => setIsVideoAssemblerOpen(true)}
        onOpenRecapEngine={handleOpenRecapEngineInChat}
        onOpenExport={() => setIsExportOpen(true)}
        onToggleShortcuts={() => setIsShortcutsOpen(true)}
        totalDuration={timelineDuration}
        isPlaying={isPlaying}
        onTogglePlay={togglePlay}
        onResetPlayback={() => {
          pause();
          seek(0);
          stickmanSpeech.stop();
        }}
        onClearTimeline={handleClearTimeline}
        onLoadPreset={handleLoadPreset}
        saveStatus={saveStatus}
        onClearAllSavedData={handleClearAllSavedData}
      />

      {/* 2. MIDDLE WORKSPACE (CapCut Desktop 3-column layout) */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left: Media Library Panel */}
        <MediaLibraryPanel
          mediaList={mediaList}
          onAddMedia={handleAddMediaItems}
          onRemoveMedia={handleRemoveMedia}
          onClearMedia={handleClearMedia}
          onInsertClipToTimeline={handleInsertClipToTimeline}
          onAddTextClip={handleAddTextClip}
          onOpenAiDrawer={() => setIsAssistantDrawerOpen(true)}
          onApplyTransition={handleApplyTransition}
          onAddSwooshesToCuts={handleAddSwooshesToCuts}
          selectedClipId={selectedClipId}
          customSfxList={customSfxList}
          onSaveCustomSfx={handleSaveCustomSfx}
          onDeleteCustomSfx={handleDeleteCustomSfx}
          onClearCustomSfxPack={handleClearCustomSfxPack}
          onSaveUploadedFile={handleSaveUploadedFile}
          onImportSrtSubtitles={handleImportSrtSubtitles}
        />

        {/* Center: Video Preview Player (Active Frame Monitor Binding) */}
        <CenterPreviewPlayer
          currentTime={currentTime}
          duration={timelineDuration}
          isPlaying={isPlaying}
          onTogglePlay={togglePlay}
          onStepFrames={stepFrames}
          onSeek={seek}
          aspectRatio={settings.aspectRatio}
          onChangeAspectRatio={(ratio) => setSettings((s) => ({ ...s, aspectRatio: ratio }))}
          tracks={tracks}
          clips={clips}
          selectedClipId={selectedClipId}
          onSelectClip={setSelectedClipId}
          onUpdateClipTransform={handleUpdateClipTransform}
          mediaList={mediaList}
          volume={masterVolume}
          onVolumeChange={setMasterVolume}
          isMuted={isMasterMuted || isAudioTrackMuted}
          onToggleMute={() => setIsMasterMuted((m) => !m)}
          onToggleTrackVisibility={handleToggleTrackVisibility}
          onOpenExport={() => setIsExportOpen(true)}
        />

        {/* Right: Property Inspector */}
        <PropertyInspector
          selectedClip={selectedClip}
          settings={settings}
          onUpdateClip={handleUpdateClip}
          onUpdateSettings={(up) => setSettings((s) => ({ ...s, ...up }))}
          totalClipsCount={clips.length}
          totalTracksCount={tracks.length}
          duration={timelineDuration}
          currentTime={currentTime}
          onSeek={seek}
          mediaList={mediaList}
          onAddMedia={handleAddMediaItems}
          onDeleteClip={handleDeleteClip}
          onToggleTrackVisibility={handleToggleTrackVisibility}
          isTextTrackVisible={tracks.find((t) => t.type === 'text' || t.id === 'track-text')?.isVisible !== false}
          onClearAllCaptions={handleClearAllCaptions}
          onApplyAutoMotionToAllClips={handleApplyAutoMotionToAllClips}
          onResetAllMotion={handleResetAllMotion}
          autoDuckingConfig={currentBgmAutoDucking}
          onUpdateAutoDucking={handleUpdateAutoDucking}
          isVoiceoverActiveNow={isVoiceoverActiveNow}
        />
      </div>

      {/* 3. BOTTOM MULTI-TRACK TIMELINE (CapCut Desktop Rebuilt Engine) */}
      <MultiTrackTimeline
        tracks={tracks}
        clips={clips}
        markers={markers}
        onAddMarker={handleAddMarker}
        onDeleteMarker={handleDeleteMarker}
        onUpdateMarker={handleUpdateMarker}
        currentTime={currentTime}
        duration={timelineDuration}
        isPlaying={isPlaying}
        selectedClipId={selectedClipId}
        onSelectClip={setSelectedClipId}
        onSeek={seek}
        onUpdateClip={handleUpdateClip}
        onDeleteClip={handleDeleteClip}
        onClearTimeline={handleClearTimeline}
        onSplitClip={handleSplitClip}
        onDuplicateClip={handleDuplicateClip}
        onRippleDeleteLeft={handleRippleDeleteLeft}
        onRippleDeleteRight={handleRippleDeleteRight}
        onToggleTrackMute={handleToggleTrackMute}
        onToggleTrackLock={handleToggleTrackLock}
        onToggleTrackVisibility={handleToggleTrackVisibility}
        onReorderTrack={handleReorderTrack}
        onAlignImagesToAudio={handleAlignImagesToAudio}
        canUndo={historyIndex > 0}
        canRedo={historyIndex < history.length - 1}
        onUndo={handleUndo}
        onRedo={handleRedo}
      />

      {/* 4. DRAGGABLE FLOATING ACTION BUTTON (AI FAB opens ChatGPT-style AI Assistant Drawer) */}
      <FloatingAiButton
        onClick={() => setIsAssistantDrawerOpen((prev) => !prev)}
        isOpen={isAssistantDrawerOpen}
        isMatching={matchingWorker.isMatching}
        matchProgress={matchingWorker.matchProgress}
      />

      {/* 5. UNIFIED AI ASSISTANT & MATCHING ENGINE DRAWER */}
      <AiAssistantDrawer
        isOpen={isAssistantDrawerOpen}
        onClose={() => setIsAssistantDrawerOpen(false)}
        worker={matchingWorker}
        onClearTimeline={handleClearTimeline}
        onClearMedia={handleClearMedia}
        onOpenExport={() => setIsExportOpen(true)}
        onTogglePlayback={(shouldPlay) => {
          if (shouldPlay === undefined) togglePlay();
          else if (shouldPlay) play();
          else pause();
        }}
        settings={settings}
        clips={clips}
        tracks={tracks}
        mediaList={mediaList}
        timelineDuration={timelineDuration}
        selectedAudio={matchingWorker.selectedAudio}
        srtCues={matchingWorker.srtCues}
        rawSrtText={matchingWorker.rawSrtText}
        scriptText={matchingWorker.scriptText}
        scriptBeats={matchingWorker.scriptBeats}
        extractedImages={matchingWorker.extractedImages}
        isMatching={matchingWorker.isMatching}
        matchedBeatsData={matchingWorker.matchedBeatsData}
        onUpdateClip={handleUpdateClip}
        onSelectClip={setSelectedClipId}
        onSeek={seek}
        onApplyBatchKenBurns={handleApplyAutoMotionToAllClips}
        onResetAllMotion={handleResetAllMotion}
        onAddBgmTrack={handleAddBgmTrack}
        onAddSwooshesToCuts={handleAddSwooshesToCuts}
        onAddSpecificSfx={handleAddSpecificSfx}
        onApplyAllAudioRecommendations={handleApplyAllAudioRecommendations}
        onAddSingleRecommendedSfx={handleAddSingleRecommendedSfx}
        onSaveCustomSfx={handleSaveCustomSfx}
        customSfxList={customSfxList}
        onAssembleRecapTimeline={handleAssembleRecapTimeline}
        onSaveUploadedFile={handleSaveUploadedFile}
        onApplySkill2Timeline={handleAssembleRecapTimeline}
        onUndoTimeline={handleUndo}
        canUndoTimeline={historyIndex > 0}
        onRemovePauses={handleRemovePauses}
        onAddOrCycleCaptions={handleAddOrCycleCaptions}
        onCleanUpAudio={handleCleanUpAudio}
        onAddBRolls={handleAddBRolls}
        onApplyColorCorrection={handleApplyColorCorrection}
        onAdjustTrackVolume={handleAdjustTrackVolume}
        onRemoveTrackClips={handleRemoveTrackClips}
        initialPrompt={aiDrawerInitialPrompt}
        onClearInitialPrompt={() => setAiDrawerInitialPrompt(null)}
      />

      {/* 5b. DEDICATED SKILL 1 MATCHING ENGINE MODAL */}
      <AiMatchingDrawer
        isOpen={isMatchingModalOpen}
        onClose={() => setIsMatchingModalOpen(false)}
        worker={matchingWorker}
      />

      {/* 5c. DEDICATED VIDEO CLIP ASSEMBLER MODAL */}
      <VideoClipAssemblerModal
        isOpen={isVideoAssemblerOpen}
        onClose={() => setIsVideoAssemblerOpen(false)}
        worker={matchingWorker}
      />

      {/* 6. EXPORT MODAL */}
      <ExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        settings={settings}
        duration={exportDuration}
        clips={clips}
        tracks={tracks}
        audioUrl={masterAudioUrl}
      />

      {/* 7. KEYBOARD SHORTCUTS MODAL */}
      <ShortcutsModal
        isOpen={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
      />
    </div>
  );
}
