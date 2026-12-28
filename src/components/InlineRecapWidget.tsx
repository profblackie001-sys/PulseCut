import React, { useState, useEffect, useRef } from 'react';
import {
  Film,
  Sparkles,
  Download,
  Copy,
  Check,
  Play,
  Pause,
  Layers,
  Settings2,
  FolderTree,
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Plus,
  Trash2,
  Volume2,
  VolumeX,
  FileCode,
  ArrowRight,
  Video,
  Music,
  UploadCloud,
  Scissors,
  RotateCcw,
  Eye,
  Wand2,
  Sliders,
  CheckCircle,
} from 'lucide-react';
import {
  RecapAssetConfig,
  RecapSceneBeat,
  DEFAULT_RECAP_PRESETS,
  buildRecapContract,
  validateRecapContract,
  generatePythonAutoEditorScript,
  convertRecapToTimelineClips,
  parseImportedRecapScenes,
} from '../utils/recapContractEngine';
import { TimelineClip, SrtCue, MediaItem } from '../types';
import {
  saveMediaAsset,
  loadAllMediaAssets,
  saveRecapWorkspaceState,
  loadRecapWorkspaceState,
  getOrReviveBlobUrl,
  StoredMediaAsset,
} from '../utils/persistentProjectStorage';

interface InlineRecapWidgetProps {
  onAssembleTimeline?: (clips: TimelineClip[], srtCues: SrtCue[], newMediaItem?: MediaItem) => void;
  onPreviewTiming?: () => void;
  onAddMediaItem?: (media: MediaItem) => void;
}

export const InlineRecapWidget: React.FC<InlineRecapWidgetProps> = ({
  onAssembleTimeline,
}) => {
  // Asset Configuration state (starts clean without demo presets)
  const [assetConfig, setAssetConfig] = useState<RecapAssetConfig>({
    sourceMovieFilename: '',
    bgmFilename: '',
    voiceoverFolder: 'voiceover',
    targetFps: 30,
    aspectRatio: '16:9',
    resolutionWidth: 1920,
    resolutionHeight: 1080,
    bgmDuckingDb: -18,
    enableSubtitles: true,
  });

  // Scene Beats state (starts empty)
  const [scenes, setScenes] = useState<RecapSceneBeat[]>([]);

  // Active Tab: 'movie' | 'scenes' | 'assets' | 'export' | 'folder'
  const [activeTab, setActiveTab] = useState<'movie' | 'scenes' | 'assets' | 'export' | 'folder'>('movie');

  // Real Uploaded Full Movie File & Player State
  const [uploadedMovieFile, setUploadedMovieFile] = useState<File | null>(null);
  const [uploadedMovieUrl, setUploadedMovieUrl] = useState<string | null>(null);
  const [movieAssetId, setMovieAssetId] = useState<string | undefined>(undefined);
  const [movieFileNameLabel, setMovieFileNameLabel] = useState<string>('');
  const [movieDuration, setMovieDuration] = useState<number>(180); // default fallback duration
  const [movieCurrentTime, setMovieCurrentTime] = useState<number>(0);
  const [isMoviePlaying, setIsMoviePlaying] = useState<boolean>(false);
  const [isMovieMuted, setIsMovieMuted] = useState<boolean>(false);
  const [movieResolution, setMovieResolution] = useState<{ width: number; height: number }>({
    width: 1920,
    height: 1080,
  });
  const [isDraggingVideo, setIsDraggingVideo] = useState(false);
  const movieVideoRef = useRef<HTMLVideoElement | null>(null);
  const movieFileInputRef = useRef<HTMLInputElement>(null);

  // Optional Uploaded BGM, Voiceover MP3, and Script files
  const [uploadedBgmFile, setUploadedBgmFile] = useState<File | null>(null);
  const [uploadedBgmUrl, setUploadedBgmUrl] = useState<string | null>(null);
  const [bgmAssetId, setBgmAssetId] = useState<string | undefined>(undefined);
  const bgmFileInputRef = useRef<HTMLInputElement>(null);

  const [uploadedVoFile, setUploadedVoFile] = useState<File | null>(null);
  const [uploadedVoUrl, setUploadedVoUrl] = useState<string | null>(null);
  const [voAssetId, setVoAssetId] = useState<string | undefined>(undefined);
  const [voFileNameLabel, setVoFileNameLabel] = useState<string>('');
  const [voDuration, setVoDuration] = useState<number | null>(null);
  const voFileInputRef = useRef<HTMLInputElement>(null);

  const [uploadedScriptFile, setUploadedScriptFile] = useState<File | null>(null);
  const [scriptFileNameLabel, setScriptFileNameLabel] = useState<string>('');
  const [scriptBeatsText, setScriptBeatsText] = useState<string[]>([]);
  const scriptFileInputRef = useRef<HTMLInputElement>(null);

  // Interactive Validation & Preview states
  const [validationViewOpen, setValidationViewOpen] = useState(false);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [previewSceneIndex, setPreviewSceneIndex] = useState(0);
  const [selectedSceneId, setSelectedSceneId] = useState<string>('scene_01');
  const [copiedCode, setCopiedCode] = useState(false);
  const [assembledSuccess, setAssembledSuccess] = useState<string | null>(null);
  const [generatedVoUrls, setGeneratedVoUrls] = useState<Record<string,string>>({});
  const [generatedVoDurations, setGeneratedVoDurations] = useState<Record<string,number>>({});
  const [voGenStatus, setVoGenStatus] = useState<string | null>(null);
  const [voices, setVoices] = useState<{voice_id:string;name:string}[]>([]);
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>('');
  const loadVoices = async () => { try{ const r=await fetch('/api/elevenlabs/voices'); const d=await r.json(); if(r.ok){ setVoices(d.voices||[]); if(d.voices?.length) setSelectedVoiceId(d.voices[0].voice_id);} else setVoGenStatus(d.error||'Voices failed'); }catch(e:any){ setVoGenStatus(e.message);} };
  const [hasHydratedRecap, setHasHydratedRecap] = useState(false);

  // Hydrate persisted Recap workspace & media blobs on mount
  useEffect(() => {
    let isMounted = true;
    async function hydrateRecap() {
      try {
        const [saved, assets] = await Promise.all([
          loadRecapWorkspaceState().catch(() => null),
          loadAllMediaAssets().catch(() => [] as StoredMediaAsset[]),
        ]);
        if (!isMounted || !saved) return;

        const assetMap = new Map<string, StoredMediaAsset>();
        assets.forEach((a) => assetMap.set(a.id, a));

        if (saved.assetConfig) setAssetConfig((prev) => ({ ...prev, ...saved.assetConfig }));
        if (Array.isArray(saved.scenes) && saved.scenes.length > 0) setScenes(saved.scenes);
        if (saved.movieDuration) setMovieDuration(saved.movieDuration);
        if (saved.movieResolution) setMovieResolution(saved.movieResolution);
        if (saved.movieName) setMovieFileNameLabel(saved.movieName);
        if (saved.voDuration !== undefined) setVoDuration(saved.voDuration);
        if (saved.voName) setVoFileNameLabel(saved.voName);
        if (saved.scriptFileName) setScriptFileNameLabel(saved.scriptFileName);
        if (Array.isArray(saved.scriptBeatsText)) setScriptBeatsText(saved.scriptBeatsText);

        if (saved.movieAssetId && assetMap.has(saved.movieAssetId)) {
          const asset = assetMap.get(saved.movieAssetId)!;
          setMovieAssetId(asset.id);
          setUploadedMovieUrl(getOrReviveBlobUrl(asset.id, asset.fileBlob));
        }
        if (saved.voAssetId && assetMap.has(saved.voAssetId)) {
          const asset = assetMap.get(saved.voAssetId)!;
          setVoAssetId(asset.id);
          setUploadedVoUrl(getOrReviveBlobUrl(asset.id, asset.fileBlob));
        }
        if (saved.bgmAssetId && assetMap.has(saved.bgmAssetId)) {
          const asset = assetMap.get(saved.bgmAssetId)!;
          setBgmAssetId(asset.id);
          setUploadedBgmUrl(getOrReviveBlobUrl(asset.id, asset.fileBlob));
        }
      } catch {
        // Ignore
      } finally {
        if (isMounted) setHasHydratedRecap(true);
      }
    }
    hydrateRecap();
    return () => {
      isMounted = false;
    };
  }, []);

  // Persist Recap workspace on changes
  useEffect(() => {
    if (!hasHydratedRecap) return;
    const timer = setTimeout(() => {
      saveRecapWorkspaceState({
        assetConfig,
        scenes,
        movieAssetId,
        movieName: uploadedMovieFile?.name || movieFileNameLabel || assetConfig.sourceMovieFilename,
        movieDuration,
        movieResolution,
        voAssetId,
        voName: uploadedVoFile?.name || voFileNameLabel,
        voDuration,
        bgmAssetId,
        bgmName: uploadedBgmFile?.name || assetConfig.bgmFilename,
        scriptFileName: uploadedScriptFile?.name || scriptFileNameLabel,
        scriptBeatsText,
      }).catch(() => {});
    }, 200);
    return () => clearTimeout(timer);
  }, [
    hasHydratedRecap,
    assetConfig,
    scenes,
    movieAssetId,
    uploadedMovieFile,
    movieFileNameLabel,
    movieDuration,
    movieResolution,
    voAssetId,
    uploadedVoFile,
    voFileNameLabel,
    voDuration,
    bgmAssetId,
    uploadedBgmFile,
    uploadedScriptFile,
    scriptFileNameLabel,
    scriptBeatsText,
  ]);

  // Auto-advance Preview Scene Timing simulation across all beats
  useEffect(() => {
    if (!previewPlaying || scenes.length === 0) return;
    const activeBeat = scenes[previewSceneIndex];
    if (activeBeat && movieVideoRef.current) {
      movieVideoRef.current.currentTime = activeBeat.inSec;
      setMovieCurrentTime(activeBeat.inSec);
    }
    const timer = setTimeout(() => {
      setPreviewSceneIndex((prev) => {
        if (prev + 1 < scenes.length) {
          return prev + 1;
        }
        setPreviewPlaying(false);
        return 0;
      });
    }, 2800);
    return () => clearTimeout(timer);
  }, [previewPlaying, previewSceneIndex, scenes]);

  // Contract & Validation
  const contract = buildRecapContract(assetConfig, scenes);
  const validation = validateRecapContract(contract);

  // Format seconds to mm:ss.d
  const formatTimecode = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    const ms = Math.floor((sec % 1) * 10);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${ms}`;
  };

  // Format file size
  const formatFileSize = (bytes: number) => {
    if (bytes >= 1024 * 1024 * 1024) {
      return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
    }
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  // Helper to build synced Scene Beats from movie duration, optional VO duration, and optional script lines
  const buildSyncedScenes = (
    targetMovieDur: number,
    targetVoDur: number | null,
    customLines: string[],
    voFilename?: string
  ): RecapSceneBeat[] => {
    const dur = targetMovieDur > 10 ? targetMovieDur : 180;
    const motions: Array<RecapSceneBeat['motion']> = [
      'zoom_in',
      'slow_push',
      'pan_left',
      'pan_right',
      'zoom_out',
      'slow_push',
    ];

    const defaultBeats = [
      { title: 'Opening Hook & Threat', text: 'The city was warned, but nobody listened until the sky turned black.' },
      { title: 'Protagonist Discovery', text: 'Dr. Evans found the first anomalous frequency deep beneath Vault 7.' },
      { title: 'Rising Escalation', text: 'Armed security breached the perimeter, forcing the team to make a desperate choice.' },
      { title: 'Midpoint Betrayal', text: 'It turned out the distress call was an encrypted trap all along.' },
      { title: 'Climactic Showdown', text: 'With seconds remaining, the reactor containment shields gave way.' },
      { title: 'Aftermath & Ending', text: 'Only one transmission survived the blast, leaving a lingering mystery.' },
    ];

    const linesToUse =
      customLines.length > 0
        ? customLines.map((line, idx) => ({
            title: `Scene Beat ${idx + 1}`,
            text: line,
          }))
        : defaultBeats;

    const count = linesToUse.length;
    const totalTargetRecapSec = targetVoDur && targetVoDur > 3 ? targetVoDur : count * 7.5;

    // Weight each beat's duration by word count so narration aligns naturally with voiceover
    const wordCounts = linesToUse.map((b) => Math.max(4, b.text.trim().split(/\s+/).length));
    const totalWords = wordCounts.reduce((acc, w) => acc + w, 0);

    return linesToUse.map((beat, i) => {
      const pctStart = count === 1 ? 0.05 : 0.03 + (i / (count - 1)) * 0.88;
      const weight = wordCounts[i] / Math.max(1, totalWords);
      const beatDur = Math.max(2.5, Number((totalTargetRecapSec * weight).toFixed(1)));
      const inSec = Number(Math.max(0, Math.min(dur - beatDur - 0.5, dur * pctStart)).toFixed(1));
      const outSec = Number(Math.min(dur, inSec + beatDur).toFixed(1));
      const num = i + 1;
      return {
        id: `scene_${num < 10 ? '0' + num : num}`,
        beatTitle: beat.title,
        inSec,
        outSec,
        narrationText: beat.text,
        voAudioFile: voFilename || `vo_scene_${num < 10 ? '0' + num : num}.mp3`,
        motion: motions[i % motions.length],
        paddingSec: 0.2,
      };
    });
  };

  // Handle Full Movie File Upload (persisted to IndexedDB)
  const handleMovieFileSelect = async (file: File) => {
    if (!file) return;

    const persistentId = `recap-movie-${Date.now()}`;
    const objectUrl = URL.createObjectURL(file);
    setUploadedMovieFile(file);
    setMovieFileNameLabel(file.name);
    setUploadedMovieUrl(objectUrl);
    setMovieAssetId(persistentId);
    setIsMoviePlaying(false);
    setMovieCurrentTime(0);

    setAssetConfig((prev) => ({
      ...prev,
      sourceMovieFilename: file.name,
    }));

    saveMediaAsset(file, persistentId)
      .then((asset) => {
        setUploadedMovieUrl(getOrReviveBlobUrl(asset.id, asset.fileBlob));
      })
      .catch(() => {});

    // Detect duration and dimensions via video element
    const tempVideo = document.createElement('video');
    tempVideo.preload = 'metadata';
    tempVideo.src = objectUrl;
    tempVideo.onloadedmetadata = () => {
      const dur = tempVideo.duration || 180;
      setMovieDuration(dur);
      if (tempVideo.videoWidth && tempVideo.videoHeight) {
        setMovieResolution({
          width: tempVideo.videoWidth,
          height: tempVideo.videoHeight,
        });
        const isPortrait = tempVideo.videoHeight > tempVideo.videoWidth;
        setAssetConfig((prev) => ({
          ...prev,
          aspectRatio: isPortrait ? '9:16' : '16:9',
          resolutionWidth: tempVideo.videoWidth,
          resolutionHeight: tempVideo.videoHeight,
        }));
      }
      // Auto-populate scenes immediately so user can assemble in 1 tap
      setScenes((prevScenes) => {
        if (prevScenes.length === 0) {
          return buildSyncedScenes(dur, voDuration, scriptBeatsText, uploadedVoFile?.name || voFileNameLabel);
        }
        return prevScenes;
      });
    };
  };

  // Handle Voiceover MP3 Upload (persisted to IndexedDB)
  const handleVoFileSelect = (file: File) => {
    if (!file) return;
    const persistentId = `recap-vo-${Date.now()}`;
    const url = URL.createObjectURL(file);
    setUploadedVoFile(file);
    setVoFileNameLabel(file.name);
    setUploadedVoUrl(url);
    setVoAssetId(persistentId);

    saveMediaAsset(file, persistentId)
      .then((asset) => {
        setUploadedVoUrl(getOrReviveBlobUrl(asset.id, asset.fileBlob));
      })
      .catch(() => {});

    const tempAudio = document.createElement('audio');
    tempAudio.preload = 'metadata';
    tempAudio.src = url;
    tempAudio.onloadedmetadata = () => {
      const audioDur = tempAudio.duration && isFinite(tempAudio.duration) ? tempAudio.duration : null;
      setVoDuration(audioDur);
      setScenes(buildSyncedScenes(movieDuration, audioDur, scriptBeatsText, file.name));
    };
  };

  // Handle Script (.txt / .md) or Contract (.json) Upload
  const handleScriptFileSelect = async (file: File) => {
    if (!file) return;
    setUploadedScriptFile(file);
    setScriptFileNameLabel(file.name);
    try {
      const rawText = await file.text();
      if (file.name.toLowerCase().endsWith('.json')) {
        const parsed = JSON.parse(rawText);
        if (parsed && Array.isArray(parsed.scenes) && parsed.scenes.length > 0) {
          const loadedScenes: RecapSceneBeat[] = parseImportedRecapScenes(parsed).map((s) => ({
            ...s,
            voAudioFile: uploadedVoFile?.name || s.voAudioFile,
          }));
          setScenes(loadedScenes);
          return;
        }
      }

      // Parse .txt or .md into clean spoken narration beats
      const cleanedLines = rawText
        .split(/\r?\n+/)
        .map((line) =>
          line
            .replace(/^#+\s*/, '')
            .replace(/^\*\*.*?\*\*:?\s*/, '')
            .replace(/^[-*•]\s*/, '')
            .replace(/^\[.*?\]\s*/, '')
            .trim()
        )
        .filter((line) => line.length > 15 && !line.startsWith('```') && !line.startsWith('---'));

      // If it's a single long block of text, split by sentences (2 sentences per beat)
      let finalBeats = cleanedLines;
      if (cleanedLines.length <= 2 && rawText.trim().length > 60) {
        const sentences =
          rawText
            .replace(/\r?\n+/g, ' ')
            .match(/[^.!?]+[.!?]+/g)
            ?.map((s) => s.trim())
            .filter((s) => s.length > 10) || [];
        const grouped: string[] = [];
        for (let i = 0; i < sentences.length; i += 2) {
          grouped.push(sentences.slice(i, i + 2).join(' '));
        }
        if (grouped.length > 0) {
          finalBeats = grouped;
        }
      }

      const cappedBeats = finalBeats.slice(0, 12);
      setScriptBeatsText(cappedBeats);
      setScenes(buildSyncedScenes(movieDuration, voDuration, cappedBeats, uploadedVoFile?.name));
    } catch (err) {
      console.error('Failed to parse script file:', err);
    }
  };

  // Auto-Generate Scene Cuts distributed across the real movie duration
  const handleAutoSegmentMovie = () => {
    setScenes(buildSyncedScenes(movieDuration, voDuration, scriptBeatsText, uploadedVoFile?.name));
  };

  // Add Scene Beat
  const handleAddScene = () => {
    const nextIdx = scenes.length + 1;
    const lastScene = scenes[scenes.length - 1];
    const newIn = lastScene ? Number((lastScene.outSec + 10).toFixed(1)) : 0;
    const newOut = Number((newIn + 6).toFixed(1));

    const newScene: RecapSceneBeat = {
      id: `scene_${nextIdx < 10 ? '0' + nextIdx : nextIdx}`,
      beatTitle: `Scene Beat ${nextIdx}`,
      inSec: newIn,
      outSec: newOut,
      narrationText: 'Enter dramatic recap narration here...',
      voAudioFile: `vo_scene_${nextIdx < 10 ? '0' + nextIdx : nextIdx}.mp3`,
      motion: 'zoom_in',
      paddingSec: 0.3,
    };
    setScenes([...scenes, newScene]);
  };

  // Remove Scene Beat
  const handleRemoveScene = (id: string) => {
    if (scenes.length <= 1) return;
    setScenes(scenes.filter((s) => s.id !== id));
  };

  // Update Scene Beat
  const handleUpdateScene = (id: string, updates: Partial<RecapSceneBeat>) => {
    setScenes(
      scenes.map((s) => {
        if (s.id !== id) return s;
        return { ...s, ...updates };
      })
    );
  };

  // Download Contract JSON
  const handleDownloadContract = () => {
    const jsonStr = JSON.stringify(contract, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'recap_contract.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Download Python Script
  const handleDownloadPythonScript = () => {
    const script = generatePythonAutoEditorScript(contract);
    const blob = new Blob([script], { type: 'text/x-python' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'auto_editor.py';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Copy Python Script to Clipboard
  const handleCopyPythonScript = () => {
    const script = generatePythonAutoEditorScript(contract);
    navigator.clipboard.writeText(script);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  // Video player controls
  const togglePlayMovie = () => {
    if (!movieVideoRef.current) return;
    if (movieVideoRef.current.paused) {
      movieVideoRef.current.play();
      setIsMoviePlaying(true);
    } else {
      movieVideoRef.current.pause();
      setIsMoviePlaying(false);
    }
  };

  const handleSeekMovie = (timeSec: number) => {
    if (!movieVideoRef.current) return;
    movieVideoRef.current.currentTime = timeSec;
    setMovieCurrentTime(timeSec);
  };

  const jumpToScene = (scene: RecapSceneBeat) => {
    setSelectedSceneId(scene.id);
    if (!movieVideoRef.current) return;
    movieVideoRef.current.currentTime = scene.inSec;
    setMovieCurrentTime(scene.inSec);
    movieVideoRef.current.play().catch(() => {});
    setIsMoviePlaying(true);
  };


  const handleGenerateVoiceovers = async () => {
    const active = scenes.filter(sc=>sc.narrationText.trim());
    if(!active.length){ setVoGenStatus('No narration text in scenes.'); return; }
    const urls: Record<string,string> = {...generatedVoUrls};
    for(let i=0;i<active.length;i++){
      const sc=active[i]; setVoGenStatus(`Generating voiceover ${i+1}/${active.length}...`);
      try{
        const r=await fetch('/api/elevenlabs/tts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:sc.narrationText,voice_id:selectedVoiceId||undefined})});
        if(!r.ok){ const e=await r.json().catch(()=>({})); throw new Error(e.error||`TTS ${r.status}`); }
        const blob=await r.blob(); const url=URL.createObjectURL(blob); urls[sc.id]=url; setGeneratedVoUrls({...urls});
        const dur=await new Promise<number>((res)=>{ const a=new Audio(); a.preload='metadata'; a.onloadedmetadata=()=>res(isFinite(a.duration)?a.duration:0); a.onerror=()=>res(0); a.src=url; });
        if(dur>0) setGeneratedVoDurations(prev=>({...prev,[sc.id]:dur}));
      }catch(err:any){ setVoGenStatus(`Voiceover failed scene ${i+1}: ${err.message}`); return; }
    }
    setVoGenStatus(`Generated ${active.length} ElevenLabs voiceovers. Assemble to place them.`);
  };

  // Direct Timeline Assembly
  const handleAssembleToEditor = () => {
    // Ensure we have scenes generated before assembling
    const activeScenes =
      scenes.length > 0
        ? scenes
        : buildSyncedScenes(movieDuration, voDuration, scriptBeatsText, uploadedVoFile?.name);
    if (scenes.length === 0) {
      setScenes(activeScenes);
    }

    const activeContract = buildRecapContract(
      {
        ...assetConfig,
        sourceMovieFilename:
          assetConfig.sourceMovieFilename || uploadedMovieFile?.name || movieFileNameLabel || 'movie.mp4',
      },
      activeScenes
    );

    const { clips, srtCues } = convertRecapToTimelineClips(activeContract, {
      sourceVideoName: assetConfig.sourceMovieFilename || uploadedMovieFile?.name || movieFileNameLabel,
      sourceVideoUrl: uploadedMovieUrl || '',
      sourceVideoMediaId: movieAssetId,
      bgmName: assetConfig.bgmFilename,
      bgmUrl: uploadedBgmUrl || '',
      bgmMediaId: bgmAssetId,
      masterVoName: uploadedVoFile?.name || voFileNameLabel,
      masterVoUrl: uploadedVoUrl || undefined,
      masterVoDuration: voDuration || undefined,
      masterVoMediaId: voAssetId,
      voAudioUrls: generatedVoUrls,
      voDurations: generatedVoDurations,
    });

    // Create a registered MediaItem if the user uploaded a real movie
    let movieMediaItem: MediaItem | undefined;
    if ((uploadedMovieFile || movieAssetId) && uploadedMovieUrl) {
      movieMediaItem = {
        id: movieAssetId || `media-movie-${Date.now()}`,
        name: uploadedMovieFile?.name || movieFileNameLabel || assetConfig.sourceMovieFilename,
        type: 'video',
        url: uploadedMovieUrl,
        duration: movieDuration,
        category: 'uploads',
        sizeLabel: uploadedMovieFile ? formatFileSize(uploadedMovieFile.size) : undefined,
        width: movieResolution.width,
        height: movieResolution.height,
        aspectRatio: movieResolution.width / Math.max(1, movieResolution.height),
      };
    }

    if (onAssembleTimeline) {
      onAssembleTimeline(clips, srtCues, movieMediaItem);
      setAssembledSuccess(
        `Assembled ${activeScenes.length} recap cuts${
          uploadedMovieFile || movieFileNameLabel
            ? ` from "${uploadedMovieFile?.name || movieFileNameLabel}"`
            : ''
        }${uploadedVoFile || voFileNameLabel ? ` + Voiceover "${uploadedVoFile?.name || voFileNameLabel}"` : ''} into the timeline!`
      );
      setTimeout(() => setAssembledSuccess(null), 5000);
    }
  };

  return (
    <div className="w-full bg-[#121214] border border-[#2a2a2e] rounded-xl overflow-hidden shadow-2xl my-2 text-xs text-[#ccc] select-none font-sans">
      {/* 1. WIDGET HEADER */}
      <div className="p-3 bg-[#18181b] border-b border-[#2a2a2e] flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#00d2ff]/30 to-[#0077ff]/30 text-[#00d2ff] flex items-center justify-center font-bold border border-[#00d2ff]/40 shadow-sm">
            <Film className="w-4 h-4" />
          </div>
          <div>
            <div className="font-semibold text-white text-xs flex items-center space-x-1.5">
              <span>Movie Recap Studio</span>
              <span className="text-[9px] font-mono font-medium px-1.5 py-0.2 rounded bg-[#00d2ff]/10 text-[#00d2ff] border border-[#00d2ff]/30">
                AUTO-EDITOR v1.0
              </span>
              {uploadedMovieFile && (
                <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 flex items-center gap-1">
                  <CheckCircle className="w-2.5 h-2.5" />
                  <span>Movie Loaded</span>
                </span>
              )}
            </div>
            <div className="text-[10px] text-[#71717a]">
              Upload your movie, voiceover MP3, and script to auto-assemble your recap
            </div>
          </div>
        </div>

      </div>

      {/* 2. TAB NAVIGATION */}
      <div className="flex items-center bg-[#151518] px-2 pt-1 border-b border-[#232326] gap-1 overflow-x-auto">
        {/* Tab 1: Full Movie Upload & Player */}
        <button
          onClick={() => setActiveTab('movie')}
          className={`px-3 py-1.5 text-[11px] font-medium rounded-t-md transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
            activeTab === 'movie'
              ? 'bg-[#1e1e22] text-[#00d2ff] border-t-2 border-t-[#00d2ff]'
              : 'text-gray-400 hover:text-gray-200'
          }`}
        >
          <Video className="w-3.5 h-3.5" />
          <span>Upload Files</span>
          {uploadedMovieFile ? (
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
          ) : (
            <span className="text-[9px] px-1 bg-amber-500/20 text-amber-300 rounded font-mono">Step 1</span>
          )}
        </button>

        {/* Tab 2: Scene Beats */}
        <button
          onClick={() => setActiveTab('scenes')}
          className={`px-3 py-1.5 text-[11px] font-medium rounded-t-md transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
            activeTab === 'scenes'
              ? 'bg-[#1e1e22] text-[#00d2ff] border-t-2 border-t-[#00d2ff]'
              : 'text-gray-400 hover:text-gray-200'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Scene Beats ({scenes.length})</span>
        </button>

        {/* Tab 3: Asset Config */}
        <button
          onClick={() => setActiveTab('assets')}
          className={`px-3 py-1.5 text-[11px] font-medium rounded-t-md transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
            activeTab === 'assets'
              ? 'bg-[#1e1e22] text-[#00d2ff] border-t-2 border-t-[#00d2ff]'
              : 'text-gray-400 hover:text-gray-200'
          }`}
        >
          <Settings2 className="w-3.5 h-3.5" />
          <span>Asset & Audio</span>
        </button>

        {/* Tab 4: Export Contract & Python */}
        <button
          onClick={() => setActiveTab('export')}
          className={`px-3 py-1.5 text-[11px] font-medium rounded-t-md transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
            activeTab === 'export'
              ? 'bg-[#1e1e22] text-[#00d2ff] border-t-2 border-t-[#00d2ff]'
              : 'text-gray-400 hover:text-gray-200'
          }`}
        >
          <FileCode className="w-3.5 h-3.5" />
          <span>Contract & Python</span>
        </button>

        {/* Tab 5: Folder Guide */}
        <button
          onClick={() => setActiveTab('folder')}
          className={`px-3 py-1.5 text-[11px] font-medium rounded-t-md transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
            activeTab === 'folder'
              ? 'bg-[#1e1e22] text-[#00d2ff] border-t-2 border-t-[#00d2ff]'
              : 'text-gray-400 hover:text-gray-200'
          }`}
        >
          <FolderTree className="w-3.5 h-3.5" />
          <span>Folder Guide</span>
        </button>
      </div>

      {/* 3. TAB CONTENT */}
      <div className="p-3 bg-[#18181b]/95 min-h-[240px]">
        {/* Hidden native file inputs available across tabs */}
        <input
          ref={movieFileInputRef}
          type="file"
          accept="video/mp4,video/quicktime,video/webm,video/x-matroska,video/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleMovieFileSelect(file);
          }}
        />
        <input
          ref={voFileInputRef}
          type="file"
          accept="audio/mpeg,audio/mp3,audio/wav,audio/x-m4a,audio/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleVoFileSelect(file);
          }}
        />
        <input
          ref={scriptFileInputRef}
          type="file"
          accept=".txt,.md,.json,text/plain,text/markdown,application/json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleScriptFileSelect(file);
          }}
        />

        {/* TAB 0: UPLOAD FULL MOVIE, VOICEOVER MP3, & SCRIPT */}
        {activeTab === 'movie' && (
          <div className="space-y-3">
            {/* Quick 2-Box Upload Row for Voiceover MP3 & Script (.txt / .md) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {/* Box A: Upload Voiceover Audio (e.g. master plan.mp3) */}
              <div
                onClick={() => voFileInputRef.current?.click()}
                className={`p-2.5 rounded-lg border cursor-pointer transition-all flex items-center justify-between gap-2 ${
                  uploadedVoFile
                    ? 'bg-emerald-950/30 border-emerald-500/50'
                    : 'bg-[#161619] hover:bg-[#1c1c21] border-[#2e2e36]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded bg-[#38bdf8]/15 text-[#38bdf8] flex items-center justify-center shrink-0">
                    <Volume2 className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-white truncate">
                      {uploadedVoFile ? uploadedVoFile.name : 'Upload Voiceover (.mp3)'}
                    </div>
                    <div className="text-[9px] text-gray-400 truncate">
                      {uploadedVoFile
                        ? `Loaded${voDuration ? ` • ${formatTimecode(voDuration)}` : ''}`
                        : 'e.g. master plan.mp3 (ElevenLabs)'}
                    </div>
                  </div>
                </div>
                <span className="px-2 py-1 rounded bg-[#25252c] text-[10px] text-[#38bdf8] font-medium shrink-0">
                  {uploadedVoFile ? 'Change' : 'Select MP3'}
                </span>
              </div>

              {/* Box B: Upload Script (.txt / .md / .json) */}
              <div
                onClick={() => scriptFileInputRef.current?.click()}
                className={`p-2.5 rounded-lg border cursor-pointer transition-all flex items-center justify-between gap-2 ${
                  uploadedScriptFile
                    ? 'bg-emerald-950/30 border-emerald-500/50'
                    : 'bg-[#161619] hover:bg-[#1c1c21] border-[#2e2e36]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
                    <FileCode className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-white truncate">
                      {uploadedScriptFile ? uploadedScriptFile.name : 'Upload Script (.txt / .md)'}
                    </div>
                    <div className="text-[9px] text-gray-400 truncate">
                      {uploadedScriptFile
                        ? `${scenes.length} scene beats synced`
                        : 'e.g. masterplan-script.txt or .md'}
                    </div>
                  </div>
                </div>
                <span className="px-2 py-1 rounded bg-[#25252c] text-[10px] text-amber-300 font-medium shrink-0">
                  {uploadedScriptFile ? 'Change' : 'Select Text'}
                </span>
              </div>
            </div>

            {!uploadedMovieUrl ? (
              /* DROPZONE WHEN NO MOVIE LOADED */
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingVideo(true);
                }}
                onDragLeave={() => setIsDraggingVideo(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingVideo(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleMovieFileSelect(file);
                }}
                onClick={() => movieFileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-all ${
                  isDraggingVideo
                    ? 'border-[#00d2ff] bg-[#00d2ff]/10 scale-[1.01]'
                    : 'border-[#38383e] hover:border-[#00d2ff]/60 bg-[#161619] hover:bg-[#1a1a1f]'
                }`}
              >
                <div className="w-12 h-12 mx-auto rounded-full bg-[#00d2ff]/10 border border-[#00d2ff]/30 text-[#00d2ff] flex items-center justify-center mb-3">
                  <UploadCloud className="w-6 h-6 animate-pulse" />
                </div>
                <h4 className="text-white font-semibold text-sm mb-1">
                  Upload Your Full Movie File Here
                </h4>
                <p className="text-[#a1a1aa] text-xs max-w-sm mx-auto mb-3">
                  Tap to choose your movie (<code className="text-[#00d2ff]">.mp4</code>,{' '}
                  <code className="text-[#00d2ff]">.mov</code>, <code className="text-[#00d2ff]">.mkv</code>, <code className="text-[#00d2ff]">.webm</code>).
                  Automatically cuts & syncs to your voiceover and script!
                </p>
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#28282e] hover:bg-[#34343d] text-white text-xs font-medium border border-[#3e3e46] transition-colors">
                  <Video className="w-3.5 h-3.5 text-[#00d2ff]" />
                  <span>Select Movie File</span>
                </div>
              </div>
            ) : (
              /* ACTIVE VIDEO PLAYER & MOVIE DETAILS */
              <div className="space-y-3">
                {/* File info header */}
                <div className="p-2.5 bg-[#1f1f23] border border-[#2d2d33] rounded-lg flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 rounded bg-[#00d2ff]/20 text-[#00d2ff] flex items-center justify-center shrink-0">
                      <Film className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-white font-medium text-xs truncate max-w-[220px] sm:max-w-[280px]">
                        {uploadedMovieFile?.name || assetConfig.sourceMovieFilename}
                      </div>
                      <div className="flex items-center gap-2 text-[10px] text-gray-400 font-mono">
                        {uploadedMovieFile && (
                          <span>{formatFileSize(uploadedMovieFile.size)}</span>
                        )}
                        <span>•</span>
                        <span className="text-[#00d2ff]">{formatTimecode(movieDuration)}</span>
                        <span>•</span>
                        <span>
                          {movieResolution.width}x{movieResolution.height}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleAutoSegmentMovie}
                      className="px-2.5 py-1.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white rounded text-[10px] font-semibold flex items-center gap-1 shadow-sm transition-all cursor-pointer"
                      title="Auto-calculate recap scene cuts across movie duration"
                    >
                      <Wand2 className="w-3 h-3" />
                      <span>Auto-Generate Cuts</span>
                    </button>

                    <button
                      onClick={() => movieFileInputRef.current?.click()}
                      className="px-2 py-1.5 bg-[#28282e] hover:bg-[#323238] text-gray-300 rounded text-[10px] font-medium transition-colors cursor-pointer border border-[#38383e]"
                      title="Replace with another movie"
                    >
                      Replace
                    </button>
                  </div>
                </div>

                {/* HTML5 Video Player Viewport */}
                <div className="relative bg-black rounded-lg overflow-hidden border border-[#2d2d33] aspect-video max-h-56 flex items-center justify-center group">
                  <video
                    ref={movieVideoRef}
                    src={uploadedMovieUrl}
                    className="w-full h-full object-contain"
                    onTimeUpdate={(e) => {
                      const cur = e.currentTarget.currentTime;
                      setMovieCurrentTime(cur);
                    }}
                    onEnded={() => setIsMoviePlaying(false)}
                    muted={isMovieMuted}
                  />

                  {/* Play/Pause Overlay on Video */}
                  <div
                    onClick={togglePlayMovie}
                    className="absolute inset-0 flex items-center justify-center cursor-pointer bg-black/20 group-hover:bg-black/30 transition-colors"
                  >
                    {!isMoviePlaying && (
                      <div className="w-12 h-12 rounded-full bg-black/70 border border-white/20 text-white flex items-center justify-center shadow-lg transform group-hover:scale-110 transition-transform">
                        <Play className="w-5 h-5 fill-white ml-0.5" />
                      </div>
                    )}
                  </div>

                  {/* Top Bar Timestamp Display */}
                  <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/70 backdrop-blur-xs text-[10px] font-mono text-gray-200 border border-white/10 pointer-events-none">
                    <span className="text-[#00d2ff] font-bold">{formatTimecode(movieCurrentTime)}</span>
                    <span className="text-gray-400"> / {formatTimecode(movieDuration)}</span>
                  </div>
                </div>

                {/* Scrubber & Controls */}
                <div className="p-2.5 bg-[#161619] border border-[#2a2a2e] rounded-lg space-y-2">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={togglePlayMovie}
                      className="w-7 h-7 rounded bg-[#28282e] hover:bg-[#38383e] text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                    >
                      {isMoviePlaying ? (
                        <Pause className="w-3.5 h-3.5 fill-white" />
                      ) : (
                        <Play className="w-3.5 h-3.5 fill-white ml-0.5" />
                      )}
                    </button>

                    <button
                      onClick={() => handleSeekMovie(Math.max(0, movieCurrentTime - 5))}
                      className="px-1.5 py-1 rounded bg-[#222226] text-gray-400 hover:text-white text-[10px] cursor-pointer"
                      title="Rewind 5s"
                    >
                      -5s
                    </button>

                    {/* Timeline Scrubber Slider */}
                    <div className="flex-1 relative flex items-center">
                      <input
                        type="range"
                        min={0}
                        max={movieDuration || 180}
                        step={0.1}
                        value={movieCurrentTime}
                        onChange={(e) => handleSeekMovie(parseFloat(e.target.value))}
                        className="w-full h-1.5 bg-[#2a2a30] rounded-lg appearance-none cursor-pointer accent-[#00d2ff]"
                      />
                    </div>

                    <button
                      onClick={() => handleSeekMovie(Math.min(movieDuration, movieCurrentTime + 5))}
                      className="px-1.5 py-1 rounded bg-[#222226] text-gray-400 hover:text-white text-[10px] cursor-pointer"
                      title="Forward 5s"
                    >
                      +5s
                    </button>

                    <button
                      onClick={() => setIsMovieMuted(!isMovieMuted)}
                      className="w-7 h-7 rounded bg-[#28282e] hover:bg-[#38383e] text-gray-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                    >
                      {isMovieMuted ? (
                        <VolumeX className="w-3.5 h-3.5 text-red-400" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  {/* Scene cut helpers: Set In / Out from current video position */}
                  <div className="pt-1 border-t border-[#242428] flex items-center justify-between flex-wrap gap-1.5 text-[10px]">
                    <span className="text-gray-400">
                      Scrubber at: <strong className="text-white font-mono">{formatTimecode(movieCurrentTime)}</strong>
                    </span>

                    <div className="flex items-center gap-1.5">
                      <select
                        value={selectedSceneId}
                        onChange={(e) => setSelectedSceneId(e.target.value)}
                        className="bg-[#1c1c21] border border-[#35353f] text-[10px] text-gray-200 rounded px-1.5 py-0.5 outline-hidden"
                        title="Target scene beat for Set Cut In / Out"
                      >
                        {scenes.map((s, idx) => (
                          <option key={s.id} value={s.id}>
                            Beat #{idx + 1}: {s.beatTitle.slice(0, 16)}
                          </option>
                        ))}
                      </select>

                      <button
                        onClick={() => {
                          const targetId = selectedSceneId || scenes[0]?.id;
                          if (targetId) {
                            handleUpdateScene(targetId, { inSec: Number(movieCurrentTime.toFixed(1)) });
                          }
                        }}
                        className="px-2 py-0.5 bg-[#25252b] hover:bg-[#313139] text-[#00d2ff] rounded transition-colors flex items-center gap-1 cursor-pointer border border-[#35353f]"
                        title="Set as In-point of selected scene beat"
                      >
                        <Scissors className="w-2.5 h-2.5" />
                        <span>Set Cut In</span>
                      </button>

                      <button
                        onClick={() => {
                          const targetId = selectedSceneId || scenes[0]?.id;
                          if (targetId) {
                            handleUpdateScene(targetId, { outSec: Number(movieCurrentTime.toFixed(1)) });
                          }
                        }}
                        className="px-2 py-0.5 bg-[#25252b] hover:bg-[#313139] text-[#00d2ff] rounded transition-colors flex items-center gap-1 cursor-pointer border border-[#35353f]"
                        title="Set as Out-point of selected scene beat"
                      >
                        <Scissors className="w-2.5 h-2.5" />
                        <span>Set Cut Out</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Quick Scene Cuts Jump Bar */}
                <div className="space-y-1">
                  <span className="text-[10px] text-gray-400 font-medium">Quick Jump to Scene Beats:</span>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {scenes.map((s, idx) => {
                      const isTarget = s.id === selectedSceneId;
                      return (
                        <button
                          key={s.id}
                          onClick={() => jumpToScene(s)}
                          className={`p-1.5 rounded flex items-center justify-between text-left transition-colors cursor-pointer group border ${
                            isTarget
                              ? 'bg-[#1f2937] border-[#00d2ff]/60'
                              : 'bg-[#1a1a1e] hover:bg-[#222228] border-[#2c2c34]'
                          }`}
                        >
                          <div className="truncate pr-1">
                            <span className="text-white font-medium block truncate text-[10px]">
                              {idx + 1}. {s.beatTitle}
                            </span>
                            <span className="text-[9px] font-mono text-[#00d2ff]">
                              {s.inSec}s – {s.outSec}s
                            </span>
                          </div>
                          <Play className="w-2.5 h-2.5 text-gray-500 group-hover:text-[#00d2ff] shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 1: SCENE BEATS */}
        {activeTab === 'scenes' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-gray-300">
                Timeline Beats & Narration Script ({scenes.length} Scenes)
              </span>
              <button
                onClick={handleAddScene}
                className="px-2 py-1 bg-[#28282c] hover:bg-[#323238] text-gray-200 rounded text-[10px] font-medium flex items-center gap-1 transition-colors cursor-pointer border border-[#38383e]"
              >
                <Plus className="w-3 h-3 text-[#00d2ff]" />
                <span>Add Beat</span>
              </button>
            </div>

            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {scenes.map((scene, idx) => {
                const dur = Math.max(0, scene.outSec - scene.inSec).toFixed(1);
                return (
                  <div
                    key={scene.id}
                    className="p-2.5 bg-[#1f1f23] border border-[#2d2d33] rounded-lg space-y-2 group hover:border-[#00d2ff]/40 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-1 min-w-0">
                        <span className="w-5 h-5 rounded-full bg-[#00d2ff]/20 text-[#00d2ff] flex items-center justify-center font-bold text-[10px] shrink-0">
                          {idx + 1}
                        </span>
                        <input
                          type="text"
                          value={scene.beatTitle}
                          onChange={(e) => handleUpdateScene(scene.id, { beatTitle: e.target.value })}
                          className="bg-transparent text-white font-medium text-xs border-b border-transparent focus:border-[#00d2ff] focus:outline-hidden px-1 flex-1 min-w-0"
                        />
                      </div>

                      <div className="flex items-center gap-2">
                        {/* Cut In/Out inputs */}
                        <div className="flex items-center gap-1 bg-[#161619] px-2 py-0.5 rounded border border-[#2e2e34] text-[10px] font-mono text-gray-300">
                          <span>In:</span>
                          <input
                            type="number"
                            step="0.1"
                            value={scene.inSec}
                            onChange={(e) =>
                              handleUpdateScene(scene.id, { inSec: parseFloat(e.target.value) || 0 })
                            }
                            className="w-10 bg-transparent text-[#00d2ff] outline-hidden"
                          />
                          <span>s — Out:</span>
                          <input
                            type="number"
                            step="0.1"
                            value={scene.outSec}
                            onChange={(e) =>
                              handleUpdateScene(scene.id, { outSec: parseFloat(e.target.value) || 0 })
                            }
                            className="w-10 bg-transparent text-[#00d2ff] outline-hidden"
                          />
                          <span className="text-gray-500">({dur}s)</span>
                        </div>

                        {/* Motion Selector */}
                        <select
                          value={scene.motion}
                          onChange={(e) =>
                            handleUpdateScene(scene.id, {
                              motion: e.target.value as RecapSceneBeat['motion'],
                            })
                          }
                          className="bg-[#161619] border border-[#2e2e34] text-[10px] text-gray-300 rounded px-1.5 py-0.5 outline-hidden"
                        >
                          <option value="zoom_in">Zoom In</option>
                          <option value="zoom_out">Zoom Out</option>
                          <option value="pan_left">Pan Left</option>
                          <option value="pan_right">Pan Right</option>
                          <option value="slow_push">Slow Push</option>
                          <option value="static">Static</option>
                        </select>

                        {/* Delete scene */}
                        <button
                          onClick={() => handleRemoveScene(scene.id)}
                          className="text-gray-500 hover:text-red-400 p-1 transition-colors cursor-pointer"
                          title="Remove scene beat"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Narration Script & VO File reference */}
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-1 border-t border-[#2a2a30]">
                      <div className="sm:col-span-3">
                        <textarea
                          rows={2}
                          value={scene.narrationText}
                          onChange={(e) => handleUpdateScene(scene.id, { narrationText: e.target.value })}
                          className="w-full bg-[#141416] border border-[#28282e] rounded p-1.5 text-[11px] text-gray-200 focus:border-[#00d2ff]/60 focus:outline-hidden"
                          placeholder="Narration text spoken during this clip..."
                        />
                      </div>
                      <div className="sm:col-span-1 flex flex-col justify-between">
                        <div className="bg-[#141416] border border-[#28282e] rounded p-1 text-[10px] font-mono text-gray-400">
                          <span className="text-gray-500 block text-[9px]">Audio File:</span>
                          <input
                            type="text"
                            value={scene.voAudioFile}
                            onChange={(e) => handleUpdateScene(scene.id, { voAudioFile: e.target.value })}
                            className="w-full bg-transparent text-[#38bdf8] outline-hidden text-[10px]"
                          />
                        </div>
                        <span className="text-[9px] text-gray-500 self-end">
                          ~{Math.round(scene.narrationText.trim().split(/\s+/).length / 2.4)}s speech
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 2: ASSET CONFIGURATION */}
        {activeTab === 'assets' && (
          <div className="space-y-3">
            {/* Background Music file input */}
            <input
              ref={bgmFileInputRef}
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  if (uploadedBgmUrl) URL.revokeObjectURL(uploadedBgmUrl);
                  const url = URL.createObjectURL(file);
                  setUploadedBgmFile(file);
                  setUploadedBgmUrl(url);
                  setAssetConfig((prev) => ({ ...prev, bgmFilename: file.name }));
                }
              }}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-2.5 bg-[#1f1f23] border border-[#2d2d33] rounded-lg space-y-1.5">
                <label className="text-[11px] font-semibold text-gray-200 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Video className="w-3.5 h-3.5 text-[#00d2ff]" />
                    <span>Source Movie File</span>
                  </span>
                  {uploadedMovieFile && (
                    <span className="text-[9px] font-mono text-emerald-400 bg-emerald-500/10 px-1 rounded">
                      Uploaded
                    </span>
                  )}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={assetConfig.sourceMovieFilename}
                    onChange={(e) =>
                      setAssetConfig({ ...assetConfig, sourceMovieFilename: e.target.value })
                    }
                    className="flex-1 bg-[#141416] border border-[#2d2d33] rounded px-2 py-1 text-xs text-[#00d2ff] font-mono focus:outline-hidden"
                    placeholder="movie.mp4"
                  />
                  <button
                    onClick={() => movieFileInputRef.current?.click()}
                    className="px-2 py-1 bg-[#28282e] hover:bg-[#34343a] text-gray-200 rounded text-xs transition-colors shrink-0"
                  >
                    Upload
                  </button>
                </div>
                <p className="text-[10px] text-gray-400">
                  {uploadedMovieFile
                    ? `${formatFileSize(uploadedMovieFile.size)} • ${formatTimecode(movieDuration)}`
                    : 'Place in inputs/ folder or upload directly here'}
                </p>
              </div>

              <div className="p-2.5 bg-[#1f1f23] border border-[#2d2d33] rounded-lg space-y-1.5">
                <label className="text-[11px] font-semibold text-gray-200 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Music className="w-3.5 h-3.5 text-[#00d2ff]" />
                    <span>Background Music</span>
                  </span>
                  {uploadedBgmFile && (
                    <span className="text-[9px] font-mono text-emerald-400 bg-emerald-500/10 px-1 rounded">
                      Custom Audio
                    </span>
                  )}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={assetConfig.bgmFilename}
                    onChange={(e) => setAssetConfig({ ...assetConfig, bgmFilename: e.target.value })}
                    className="flex-1 bg-[#141416] border border-[#2d2d33] rounded px-2 py-1 text-xs text-[#00d2ff] font-mono focus:outline-hidden"
                    placeholder="bgm.mp3"
                  />
                  <button
                    onClick={() => bgmFileInputRef.current?.click()}
                    className="px-2 py-1 bg-[#28282e] hover:bg-[#34343a] text-gray-200 rounded text-xs transition-colors shrink-0"
                  >
                    Upload
                  </button>
                </div>
                <p className="text-[10px] text-gray-400">
                  Ducked automatically by {assetConfig.bgmDuckingDb}dB during speech
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-2.5 bg-[#1f1f23] border border-[#2d2d33] rounded-lg space-y-1">
                <label className="text-[11px] font-semibold text-gray-300">Target Aspect Ratio</label>
                <select
                  value={assetConfig.aspectRatio}
                  onChange={(e) =>
                    setAssetConfig({
                      ...assetConfig,
                      aspectRatio: e.target.value as '16:9' | '9:16',
                      resolutionWidth: e.target.value === '16:9' ? 1920 : 1080,
                      resolutionHeight: e.target.value === '16:9' ? 1080 : 1920,
                    })
                  }
                  className="w-full bg-[#141416] border border-[#2d2d33] rounded px-2 py-1 text-xs text-gray-200"
                >
                  <option value="16:9">16:9 (YouTube Landscape)</option>
                  <option value="9:16">9:16 (Shorts / Reels / TikTok)</option>
                </select>
              </div>

              <div className="p-2.5 bg-[#1f1f23] border border-[#2d2d33] rounded-lg space-y-1">
                <label className="text-[11px] font-semibold text-gray-300">Export Frame Rate</label>
                <select
                  value={assetConfig.targetFps}
                  onChange={(e) =>
                    setAssetConfig({ ...assetConfig, targetFps: parseInt(e.target.value) || 30 })
                  }
                  className="w-full bg-[#141416] border border-[#2d2d33] rounded px-2 py-1 text-xs text-gray-200"
                >
                  <option value="24">24 FPS (Cinematic Movie standard)</option>
                  <option value="30">30 FPS (Web & Social Standard)</option>
                  <option value="60">60 FPS (Ultra Smooth)</option>
                </select>
              </div>

              <div className="p-2.5 bg-[#1f1f23] border border-[#2d2d33] rounded-lg space-y-1">
                <label className="text-[11px] font-semibold text-gray-300">Audio Ducking Strength</label>
                <select
                  value={assetConfig.bgmDuckingDb}
                  onChange={(e) =>
                    setAssetConfig({ ...assetConfig, bgmDuckingDb: parseInt(e.target.value) || -18 })
                  }
                  className="w-full bg-[#141416] border border-[#2d2d33] rounded px-2 py-1 text-xs text-gray-200"
                >
                  <option value="-12">-12 dB (Subtle ducking)</option>
                  <option value="-18">-18 dB (Standard Voiceover clarity)</option>
                  <option value="-24">-24 dB (Aggressive dialogue focus)</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: CONTRACT & PYTHON RUNNER */}
        {activeTab === 'export' && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Timeline contract card */}
              <div className="p-3 bg-[#1b1e24] border border-[#2c3545] rounded-xl flex flex-col justify-between gap-2.5">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white flex items-center gap-1.5">
                      <FileCode className="w-4 h-4 text-[#00d2ff]" />
                      <span>recap_contract.json</span>
                    </span>
                    <span className="text-[10px] bg-[#00d2ff]/20 text-[#38bdf8] px-1.5 py-0.5 rounded font-mono">
                      JSON Schema
                    </span>
                  </div>
                  <p className="text-[10px] text-gray-300 mt-1">
                    Structured timeline contract containing scene cuts, voiceover markers, camera zoom motions, and duration rules.
                  </p>
                </div>

                <button
                  onClick={handleDownloadContract}
                  className="w-full py-2 px-3 bg-[#0284c7] hover:bg-[#0369a1] text-white font-medium text-xs rounded-lg transition-colors flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download recap_contract.json</span>
                </button>
              </div>

              {/* Python Auto-Editor Runner */}
              <div className="p-3 bg-[#1b221d] border border-[#284030] rounded-xl flex flex-col justify-between gap-2.5">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Film className="w-4 h-4 text-[#00e676]" />
                      <span>auto_editor.py</span>
                    </span>
                    <span className="text-[10px] bg-[#00e676]/20 text-[#00e676] px-1.5 py-0.5 rounded font-mono">
                      FFmpeg Script
                    </span>
                  </div>
                  <p className="text-[10px] text-gray-300 mt-1">
                    Standalone Python runner with automated FFmpeg slicing, audio replacement, ducking filter, and dual 16:9 / 9:16 export.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={handleDownloadPythonScript}
                    className="flex-1 py-2 px-2.5 bg-[#10b981] hover:bg-[#059669] text-black font-semibold text-xs rounded-lg transition-colors flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Script</span>
                  </button>
                  <button
                    onClick={handleCopyPythonScript}
                    className="py-2 px-2.5 bg-[#202e25] hover:bg-[#283d30] text-gray-200 text-xs rounded-lg transition-colors flex items-center gap-1 cursor-pointer border border-[#2d4a36]"
                    title="Copy to clipboard"
                  >
                    {copiedCode ? (
                      <Check className="w-3.5 h-3.5 text-[#00e676]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Quick Contract Preview Snippet */}
            <div className="bg-[#101012] border border-[#242428] rounded-lg p-2 font-mono text-[10px] text-gray-400 max-h-32 overflow-y-auto">
              <span className="text-[#00d2ff]">// Preview of recap_contract.json</span>
              <pre className="text-gray-300 mt-1">{JSON.stringify(contract, null, 2)}</pre>
            </div>
          </div>
        )}

        {/* TAB 4: FOLDER STRUCTURE GUIDE */}
        {activeTab === 'folder' && (
          <div className="space-y-3">
            <div className="p-3 bg-[#15161c] border border-[#252836] rounded-xl space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <FolderTree className="w-4 h-4 text-[#00d2ff]" />
                <span>Local Project Directory Layout</span>
              </div>
              <p className="text-[11px] text-gray-300">
                Organize your local folder exactly as shown below, then run the terminal command:
              </p>

              <div className="bg-[#0c0d10] border border-[#1e2028] rounded-lg p-3 font-mono text-[11px] text-gray-300 space-y-1">
                <div className="text-[#00d2ff] font-bold">my_movie_recap/</div>
                <div className="pl-4 text-gray-200">├── auto_editor.py</div>
                <div className="pl-4 text-gray-200">├── recap_contract.json</div>
                <div className="pl-4 text-emerald-400 font-bold">├── inputs/</div>
                <div className="pl-8 text-yellow-300">
                  ├── {assetConfig.sourceMovieFilename}{' '}
                  <span className="text-gray-500">(Your full movie video)</span>
                </div>
                <div className="pl-8 text-purple-300">
                  ├── {assetConfig.bgmFilename}{' '}
                  <span className="text-gray-500">(Background music track)</span>
                </div>
                <div className="pl-8 text-cyan-300 font-semibold">└── voiceover/</div>
                {scenes.slice(0, 3).map((s) => (
                  <div key={s.id} className="pl-12 text-gray-400">
                    ├── {s.voAudioFile}
                  </div>
                ))}
                {scenes.length > 3 && (
                  <div className="pl-12 text-gray-500">
                    └── ... ({scenes.length - 3} more voiceover files)
                  </div>
                )}
                <div className="pl-4 text-blue-400 font-bold">└── outputs/</div>
                <div className="pl-8 text-gray-500">
                  └── (final rendered recap videos will appear here)
                </div>
              </div>
            </div>

            {/* Run Command */}
            <div className="p-2.5 bg-[#14151a] border border-[#22242f] rounded-lg flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <span className="text-[10px] text-gray-400 block">Terminal Command:</span>
                <code className="text-[11px] text-[#00e676] font-mono select-all">
                  python auto_editor.py --contract recap_contract.json
                </code>
              </div>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(
                    'python auto_editor.py --contract recap_contract.json'
                  );
                }}
                className="px-2 py-1 bg-[#202330] hover:bg-[#2c3042] text-xs text-gray-200 rounded transition-colors cursor-pointer shrink-0"
              >
                Copy
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 4. VALIDATION POPUP / BANNER */}
      {validationViewOpen && (
        <div className="p-3 bg-[#11161f] border-t border-b border-[#1d2d42] space-y-2 animate-in fade-in duration-200">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              {validation.isValid ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              ) : (
                <AlertCircle className="w-4 h-4 text-red-400" />
              )}
              <span className="text-xs font-bold text-white">
                {validation.isValid ? 'Timeline Contract Validated' : 'Validation Issues Found'}
              </span>
            </div>
            <button
              onClick={() => setValidationViewOpen(false)}
              className="text-gray-400 hover:text-white text-[11px] cursor-pointer"
            >
              Close
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2 py-1 text-[10px] font-mono">
            <div className="bg-[#17202c] p-1.5 rounded text-center">
              <span className="text-gray-400 block">Total Scenes</span>
              <span className="text-white font-bold text-xs">{validation.stats.totalScenes}</span>
            </div>
            <div className="bg-[#17202c] p-1.5 rounded text-center">
              <span className="text-gray-400 block">Video Duration</span>
              <span className="text-[#00d2ff] font-bold text-xs">
                {validation.stats.totalVideoDurationSec}s
              </span>
            </div>
            <div className="bg-[#17202c] p-1.5 rounded text-center">
              <span className="text-gray-400 block">Est. Voiceover</span>
              <span className="text-emerald-400 font-bold text-xs">
                ~{validation.stats.estimatedVoiceoverDurationSec}s
              </span>
            </div>
          </div>

          {validation.errors.length > 0 && (
            <div className="space-y-1">
              {validation.errors.map((err, i) => (
                <div key={i} className="text-[10px] text-red-400 flex items-center gap-1">
                  <span>•</span>
                  <span>{err}</span>
                </div>
              ))}
            </div>
          )}

          {validation.warnings.length > 0 && (
            <div className="space-y-1">
              {validation.warnings.map((warn, i) => (
                <div key={i} className="text-[10px] text-amber-300 flex items-center gap-1">
                  <span>•</span>
                  <span>{warn}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 5. PREVIEW TIMING MODAL / BANNER */}
      {previewPlaying && (
        <div className="p-3 bg-[#171324] border-t border-b border-[#352554] space-y-2 animate-in fade-in duration-200">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Volume2 className="w-4 h-4 text-[#a855f7] animate-pulse" />
              <span className="text-xs font-bold text-white">
                Simulating Voiceover Scene Timing ({previewSceneIndex + 1}/{scenes.length})
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setPreviewSceneIndex((prev) => Math.max(0, prev - 1))}
                disabled={previewSceneIndex === 0}
                className="px-2 py-0.5 bg-[#251a3a] disabled:opacity-40 text-[10px] text-gray-200 rounded hover:bg-[#32234f] cursor-pointer"
              >
                Prev
              </button>
              <button
                onClick={() =>
                  setPreviewSceneIndex((prev) => Math.min(scenes.length - 1, prev + 1))
                }
                disabled={previewSceneIndex >= scenes.length - 1}
                className="px-2 py-0.5 bg-[#251a3a] disabled:opacity-40 text-[10px] text-gray-200 rounded hover:bg-[#32234f] cursor-pointer"
              >
                Next
              </button>
              <button
                onClick={() => setPreviewPlaying(false)}
                className="px-2 py-0.5 bg-[#2d1f45] text-xs text-gray-300 rounded hover:text-white cursor-pointer"
              >
                Stop
              </button>
            </div>
          </div>

          {scenes[previewSceneIndex] && (
            <div className="bg-[#1f1930] p-2.5 rounded-lg border border-[#3e2e5c] space-y-1">
              <div className="flex items-center justify-between text-[10px] text-purple-300">
                <span className="font-semibold">{scenes[previewSceneIndex].beatTitle}</span>
                <span className="font-mono">
                  Cut: {scenes[previewSceneIndex].inSec}s – {scenes[previewSceneIndex].outSec}s (
                  {(scenes[previewSceneIndex].outSec - scenes[previewSceneIndex].inSec).toFixed(1)}s)
                </span>
              </div>
              <p className="text-xs text-white font-serif italic">
                "{scenes[previewSceneIndex].narrationText}"
              </p>
              <div className="flex items-center gap-2 pt-1 text-[9px] text-gray-400">
                <span>Motion: {scenes[previewSceneIndex].motion}</span>
                <span>•</span>
                <span>VO: {scenes[previewSceneIndex].voAudioFile}</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 6. SUCCESS MESSAGE */}
      {voGenStatus && (<div className="p-2 text-purple-300">{voGenStatus}</div>)}
      {assembledSuccess && (
        <div className="p-2.5 bg-emerald-950/60 border-t border-b border-emerald-500/40 text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{assembledSuccess}</span>
        </div>
      )}

      {/* 7. ACTION CHIPS & PRIMARY ACTIONS */}
      <div className="p-3 bg-[#151518] border-t border-[#232326] flex flex-col gap-2">
        {/* Quick action chips */}
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          <button
            onClick={() => setValidationViewOpen((prev) => !prev)}
            className="px-3 py-1.5 bg-[#202024] hover:bg-[#2b2b32] text-gray-200 border border-[#32323a] rounded-full text-[11px] font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-[#00d2ff]" />
            <span>Validate the timeline contract</span>
          </button>

          <button
            onClick={() => {
              setPreviewPlaying((prev) => !prev);
              setPreviewSceneIndex(0);
            }}
            className="px-3 py-1.5 bg-[#202024] hover:bg-[#2b2b32] text-gray-200 border border-[#32323a] rounded-full text-[11px] font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"
          >
            {previewPlaying ? (
              <Pause className="w-3.5 h-3.5 text-[#ffe600]" />
            ) : (
              <Play className="w-3.5 h-3.5 text-[#ffe600]" />
            )}
            <span>Preview scene timing</span>
          </button>

          {uploadedMovieFile && (
            <button
              onClick={handleAutoSegmentMovie}
              className="px-3 py-1.5 bg-[#182a24] hover:bg-[#20362e] text-emerald-300 border border-emerald-500/40 rounded-full text-[11px] font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"
            >
              <Wand2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>Auto-cut from movie duration</span>
            </button>
          )}
        </div>

        {/* Primary Timeline Assembly Button */}
        <div className="flex gap-2">
          <button onClick={loadVoices} className="px-3 py-2 rounded bg-[#202024] border border-[#32323a] text-gray-200">Load Voices</button>
          <select value={selectedVoiceId} onChange={(e)=>setSelectedVoiceId(e.target.value)} className="flex-1 bg-[#202024] border border-[#32323a] rounded px-2 text-gray-200">
            <option value="">Default voice</option>
            {voices.map(v=>(<option key={v.voice_id} value={v.voice_id}>{v.name}</option>))}
          </select>
        </div>
        <button
          onClick={handleGenerateVoiceovers}
          className="px-3 py-2 rounded bg-purple-600 hover:bg-purple-500 text-white font-semibold"
        >
          Generate ElevenLabs Voiceovers
        </button>
        <button
          onClick={handleAssembleToEditor}
          className="w-full py-2.5 px-3 bg-gradient-to-r from-[#00d2ff] via-[#0284c7] to-[#2563eb] hover:brightness-110 text-white font-bold text-xs rounded-lg transition-all flex items-center justify-center gap-2 shadow-lg active:scale-98 cursor-pointer mt-1"
        >
          <Sparkles className="w-4 h-4 fill-white" />
          <span>
            {uploadedMovieFile
              ? `Assemble ${scenes.length} Cuts from "${uploadedMovieFile.name}" into Timeline`
              : 'Assemble directly into Video Editor Timeline'}
          </span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
