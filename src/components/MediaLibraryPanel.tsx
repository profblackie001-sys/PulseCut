import React, { useState, useRef, useEffect } from 'react';
import {
  FolderPlus,
  Music,
  Type,
  Sparkles,
  Film,
  Image as ImageIcon,
  Sliders,
  Plus,
  Play,
  Pause,
  Upload,
  Layers,
  Wand2,
  Trash2,
  FileArchive,
  Zap,
  Volume2,
  UploadCloud,
  Check,
  HardDrive,
} from 'lucide-react';
import { MediaItem, TransitionType } from '../types';
import { extractZipArchive, parseAudioFile } from '../utils/audioWaveform';
import { createSvgDataUrl } from '../utils/scriptPresets';
import { TRANSITION_PRESETS } from '../utils/transitionEngine';
import { BUILTIN_SFX_PRESETS, BuiltinSfxItem } from '../utils/sampleAudioAssets';
import { CustomSfxItem, getCustomSfxBlobUrl } from '../utils/customSfxStorage';
import { generateElevenLabsSfxFile } from '../utils/sfxRecommendationEngine';
import { saveMediaAssetsBatch, StoredMediaAsset } from '../utils/persistentProjectStorage';

interface MediaLibraryPanelProps {
  mediaList: MediaItem[];
  onAddMedia: (items: MediaItem[]) => void;
  onRemoveMedia: (id: string) => void;
  onClearMedia?: () => void;
  onInsertClipToTimeline: (media: MediaItem) => void;
  onAddTextClip: (presetName?: string) => void;
  onOpenAiDrawer: () => void;
  onApplyTransition?: (type: TransitionType) => void;
  onAddSwooshesToCuts?: () => void;
  selectedClipId?: string | null;
  customSfxList?: CustomSfxItem[];
  onSaveCustomSfx?: (file: File, categoryHint?: CustomSfxItem['category']) => Promise<CustomSfxItem>;
  onDeleteCustomSfx?: (id: string) => Promise<void>;
  onClearCustomSfxPack?: () => Promise<void>;
  onSaveUploadedFile?: (file: File) => Promise<MediaItem | null>;
  onImportSrtSubtitles?: (file: File) => Promise<void>;
}

type LibraryTab = 'media' | 'audio' | 'sfx' | 'text' | 'stickers' | 'effects' | 'transitions';

export const MediaLibraryPanel: React.FC<MediaLibraryPanelProps> = ({
  mediaList,
  onAddMedia,
  onRemoveMedia,
  onClearMedia,
  onInsertClipToTimeline,
  onAddTextClip,
  onOpenAiDrawer,
  onApplyTransition,
  onAddSwooshesToCuts,
  selectedClipId,
  customSfxList = [],
  onSaveCustomSfx,
  onDeleteCustomSfx,
  onClearCustomSfxPack,
  onSaveUploadedFile,
  onImportSrtSubtitles,
}) => {
  const [activeTab, setActiveTab] = useState<LibraryTab>('media');
  const [mediaFilter, setMediaFilter] = useState<'all' | 'video' | 'image' | 'audio'>('all');
  const [sfxCategoryFilter, setSfxCategoryFilter] = useState<'all' | 'movement' | 'shock' | 'whoosh' | 'impact' | 'stinger'>('all');
  const [customSfxCategoryFilter, setCustomSfxCategoryFilter] = useState<string>('all');
  const [sfxPackView, setSfxPackView] = useState<'custom' | 'builtin'>(customSfxList.length > 0 ? 'custom' : 'custom');
  
  const [playingSfxId, setPlayingSfxId] = useState<string | null>(null);
  const sfxAudioRef = useRef<HTMLAudioElement | null>(null);

  const [playingCustomSfxId, setPlayingCustomSfxId] = useState<string | null>(null);
  const customAudioRef = useRef<HTMLAudioElement | null>(null);

  const [isDraggingSfx, setIsDraggingSfx] = useState(false);
  const [isImportingCustomSfx, setIsImportingCustomSfx] = useState(false);
  const customSfxFileInputRef = useRef<HTMLInputElement>(null);

  const [elevenLabsPrompt, setElevenLabsPrompt] = useState('');
  const [elevenLabsDuration, setElevenLabsDuration] = useState<number>(2.5);
  const [isGeneratingElevenLabsSfx, setIsGeneratingElevenLabsSfx] = useState(false);
  const [elevenLabsStatusMsg, setElevenLabsStatusMsg] = useState<string | null>(null);

  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [isProcessingZip, setIsProcessingZip] = useState(false);
  const [visibleMediaLimit, setVisibleMediaLimit] = useState<number>(40);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleGenerateElevenLabsSfx = async () => {
    const promptText = elevenLabsPrompt.trim();
    if (!promptText || isGeneratingElevenLabsSfx) return;
    setIsGeneratingElevenLabsSfx(true);
    setElevenLabsStatusMsg(null);
    try {
      const shortName = promptText.slice(0, 32);
      const { file } = await generateElevenLabsSfxFile(
        promptText,
        elevenLabsDuration,
        `ElevenLabs_${shortName}`
      );
      if (onSaveCustomSfx) {
        const saved = await onSaveCustomSfx(file);
        const blobUrl = getCustomSfxBlobUrl(saved);
        onInsertClipToTimeline({
          id: `custom-sfx-${saved.id}`,
          name: `⚡ ${saved.name}`,
          type: 'audio',
          url: blobUrl,
          duration: saved.duration || elevenLabsDuration,
          waveformPeaks: saved.waveformPeaks,
        });
      }
      if (onSaveUploadedFile) {
        await onSaveUploadedFile(file);
      }
      setElevenLabsPrompt('');
      setElevenLabsStatusMsg('Generated via ElevenLabs & added to Assets Bin + SFX track!');
      setSfxPackView('custom');
    } catch (err: any) {
      setElevenLabsStatusMsg(
        err?.message || 'Add ELEVENLABS_API_KEY in Settings > Secrets to generate ElevenLabs SFX.'
      );
    } finally {
      setIsGeneratingElevenLabsSfx(false);
    }
  };

  // Stop audio previews on unmount or tab switch
  useEffect(() => {
    return () => {
      if (sfxAudioRef.current) {
        sfxAudioRef.current.pause();
        sfxAudioRef.current = null;
      }
      if (customAudioRef.current) {
        customAudioRef.current.pause();
        customAudioRef.current = null;
      }
    };
  }, [activeTab]);

  const handleToggleSfxPreview = (sfx: BuiltinSfxItem) => {
    if (customAudioRef.current) {
      customAudioRef.current.pause();
      customAudioRef.current = null;
      setPlayingCustomSfxId(null);
    }

    if (playingSfxId === sfx.id) {
      if (sfxAudioRef.current) {
        sfxAudioRef.current.pause();
        sfxAudioRef.current = null;
      }
      setPlayingSfxId(null);
      return;
    }

    if (sfxAudioRef.current) {
      sfxAudioRef.current.pause();
      sfxAudioRef.current = null;
    }

    const audioUrl = sfx.generateUrl();
    const audio = new Audio(audioUrl);
    audio.volume = 0.6;
    audio.onended = () => setPlayingSfxId(null);
    audio.play().catch(() => {});
    sfxAudioRef.current = audio;
    setPlayingSfxId(sfx.id);
  };

  const handleToggleCustomSfxPreview = (item: CustomSfxItem) => {
    if (sfxAudioRef.current) {
      sfxAudioRef.current.pause();
      sfxAudioRef.current = null;
      setPlayingSfxId(null);
    }

    if (playingCustomSfxId === item.id) {
      if (customAudioRef.current) {
        customAudioRef.current.pause();
        customAudioRef.current = null;
      }
      setPlayingCustomSfxId(null);
      return;
    }

    if (customAudioRef.current) {
      customAudioRef.current.pause();
      customAudioRef.current = null;
    }

    const audioUrl = getCustomSfxBlobUrl(item);
    const audio = new Audio(audioUrl);
    audio.volume = 0.7;
    audio.onended = () => setPlayingCustomSfxId(null);
    audio.play().catch(() => {});
    customAudioRef.current = audio;
    setPlayingCustomSfxId(item.id);
  };

  const handleAddSfxToTimeline = (sfx: BuiltinSfxItem) => {
    const audioUrl = sfx.generateUrl();
    const mediaItem: MediaItem = {
      id: `media-sfx-${Date.now()}-${sfx.id}`,
      name: sfx.name,
      type: 'audio',
      url: audioUrl,
      duration: sfx.duration,
      category: 'samples',
      sizeLabel: `${sfx.duration}s SFX`,
    };
    onInsertClipToTimeline(mediaItem);
  };

  const handleAddCustomSfxToTimeline = (item: CustomSfxItem) => {
    const audioUrl = getCustomSfxBlobUrl(item);
    const mediaItem: MediaItem = {
      id: item.id,
      name: item.name,
      type: 'audio',
      url: audioUrl,
      duration: item.duration,
      category: 'uploads',
      waveformPeaks: item.waveformPeaks,
      sizeLabel: `${item.duration.toFixed(1)}s Custom`,
    };
    onInsertClipToTimeline(mediaItem);
  };

  const handleProcessCustomAudioFiles = async (files: FileList | File[]) => {
    if (!files || files.length === 0 || !onSaveCustomSfx) return;
    setIsImportingCustomSfx(true);
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (file.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(file.name)) {
          await onSaveCustomSfx(file);
        }
      }
      setSfxPackView('custom');
    } catch (err) {
      console.error('Failed to save custom audio files:', err);
    } finally {
      setIsImportingCustomSfx(false);
      setIsDraggingSfx(false);
    }
  };

  const filteredMedia = mediaList.filter((m) => {
    if (mediaFilter === 'all') return true;
    return m.type === mediaFilter;
  });

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const newItems: MediaItem[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];

      // 1. SRT / VTT Subtitle files
      if (file.name.endsWith('.srt') || file.name.endsWith('.vtt')) {
        if (onImportSrtSubtitles) {
          await onImportSrtSubtitles(file);
        } else if (onSaveUploadedFile) {
          const item = await onSaveUploadedFile(file);
          if (item) newItems.push(item);
        }
        continue;
      }

      // 2. Persistent Storage Hook: Save directly to browser IndexedDB
      if (onSaveUploadedFile && !file.name.endsWith('.zip')) {
        const item = await onSaveUploadedFile(file);
        if (item) {
          newItems.push(item);
          continue;
        }
      }

      // 3. Zip archives or fallback local processing
      if (file.name.endsWith('.zip')) {
        setIsProcessingZip(true);
        try {
          const zipMedia = await extractZipArchive(file);
          if (zipMedia.blobsById && zipMedia.blobsById.size > 0) {
            const toSave: StoredMediaAsset[] = [];
            zipMedia.forEach((item) => {
              const info = zipMedia.blobsById?.get(item.id);
              if (!info) return;
              toSave.push({
                id: item.id,
                name: item.name,
                originalFilename: item.originalFilename || item.name,
                format: item.format,
                type: item.type,
                fileBlob: info.blob,
                duration: item.duration || 5,
                size: info.size,
                sizeLabel: item.sizeLabel || `${Math.max(1, Math.round(info.size / 1024))} KB`,
                mimeType: info.mimeType,
                width: item.width,
                height: item.height,
                thumbnailDataUrl:
                  item.thumbnailUrl && item.thumbnailUrl.startsWith('data:')
                    ? item.thumbnailUrl
                    : undefined,
                category: item.category || 'ai-extracted',
                createdAt: Date.now(),
              });
            });
            await saveMediaAssetsBatch(toSave);
          }
          newItems.push(...zipMedia);
        } catch (err) {
          console.error('Failed to extract zip:', err);
        } finally {
          setIsProcessingZip(false);
        }
      } else if (file.type.startsWith('image/')) {
        const url = URL.createObjectURL(file);
        newItems.push({
          id: `media-img-${Date.now()}-${i}`,
          name: file.name,
          type: 'image',
          url,
          thumbnailUrl: url,
          duration: 5,
          sizeLabel: `${(file.size / (1024 * 1024)).toFixed(1)} MB`,
          category: 'uploads',
        });
      } else if (file.type.startsWith('video/')) {
        const url = URL.createObjectURL(file);
        let videoDuration = 10;
        try {
          const tempVideo = document.createElement('video');
          tempVideo.preload = 'metadata';
          tempVideo.src = url;
          await new Promise<void>((resolve) => {
            tempVideo.onloadedmetadata = () => {
              if (Number.isFinite(tempVideo.duration) && tempVideo.duration > 0) {
                videoDuration = Math.round(tempVideo.duration * 100) / 100;
              }
              resolve();
            };
            tempVideo.onerror = () => resolve();
            setTimeout(resolve, 2500);
          });
        } catch {}

        newItems.push({
          id: `media-vid-${Date.now()}-${i}`,
          name: file.name,
          type: 'video',
          url,
          thumbnailUrl: url,
          duration: videoDuration,
          sizeLabel: `${(file.size / (1024 * 1024)).toFixed(1)} MB`,
          category: 'uploads',
        });
      } else if (file.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(file.name)) {
        const { duration, peaks, audioUrl, detectedPhrases } = await parseAudioFile(file);
        newItems.push({
          id: `media-aud-${Date.now()}-${i}`,
          name: file.name,
          type: 'audio',
          url: audioUrl,
          duration,
          waveformPeaks: peaks,
          detectedPhrases,
          sizeLabel: `${(file.size / (1024 * 1024)).toFixed(1)} MB`,
          category: 'uploads',
        });
      }
    }

    if (newItems.length > 0) {
      onAddMedia(newItems);
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Drag-and-drop file into media panel
  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const files = e.dataTransfer.files;
    if (!files || files.length === 0) return;

    if (activeTab === 'sfx') {
      await handleProcessCustomAudioFiles(files);
      return;
    }

    const fakeEvent = {
      target: { files },
    } as unknown as React.ChangeEvent<HTMLInputElement>;
    await handleFileUpload(fakeEvent);
  };

  return (
    <div
      id="media-library-panel"
      className="w-80 sm:w-84 md:w-92 bg-[#1b1b1b] border-r border-[#2a2a2a] flex flex-col h-full select-none shrink-0"
    >
      {/* Top Primary Tabs (CapCut standard: Media, Audio, Text, Stickers, Effects, Transitions) */}
      <div className="flex items-center bg-[#151515] border-b border-[#2a2a2a] px-1 overflow-x-auto no-scrollbar">
        {[
          { id: 'media', label: 'Media', icon: <Film className="w-3.5 h-3.5" /> },
          { id: 'audio', label: 'Audio', icon: <Music className="w-3.5 h-3.5" /> },
          { id: 'sfx', label: 'SFX', icon: <Volume2 className="w-3.5 h-3.5" /> },
          { id: 'text', label: 'Text', icon: <Type className="w-3.5 h-3.5" /> },
          { id: 'stickers', label: 'Stickers', icon: <Sparkles className="w-3.5 h-3.5" /> },
          { id: 'effects', label: 'Effects', icon: <Wand2 className="w-3.5 h-3.5" /> },
          { id: 'transitions', label: 'Transitions', icon: <Layers className="w-3.5 h-3.5" /> },
        ].map((tab) => (
          <button
            key={tab.id}
            id={`lib-tab-${tab.id}`}
            onClick={() => setActiveTab(tab.id as LibraryTab)}
            className={`flex items-center space-x-1.5 px-3 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === tab.id
                ? 'text-white border-[#00d2ff] bg-[#222222]'
                : 'text-[#888] border-transparent hover:text-[#ccc] hover:bg-[#1c1c1c]'
            }`}
          >
            <span className={activeTab === tab.id ? 'text-[#00d2ff]' : ''}>{tab.icon}</span>
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Tab Contents */}
      {activeTab === 'media' && (
        <div className="flex flex-col flex-1 min-h-0">
          {/* Sub-header with Import & Filter */}
          <div className="p-3 border-b border-[#252525] bg-[#1e1e1e] flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/*,video/*,audio/*,.zip,.srt,.vtt"
                className="hidden"
                onChange={handleFileUpload}
              />
              <button
                id="import-media-button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center space-x-2 px-3 py-1.5 rounded-md bg-[#2a2a2a] hover:bg-[#333] border border-[#3d3d3d] text-xs text-white font-medium transition-all shadow-sm cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5 text-[#00d2ff]" />
                <span>Import Files</span>
              </button>

              <button
                onClick={onOpenAiDrawer}
                title="Auto-extract zip image archives and match audio"
                className="flex items-center space-x-1 px-2.5 py-1.5 rounded-md bg-[#00d2ff]/10 hover:bg-[#00d2ff]/20 border border-[#00d2ff]/30 text-xs text-[#00e5ff] font-medium transition-all cursor-pointer"
              >
                <FileArchive className="w-3.5 h-3.5" />
                <span>Zip / AI Sync</span>
              </button>

              {onClearMedia && mediaList.length > 0 && (
                <button
                  id="media-pool-clear-btn"
                  onClick={onClearMedia}
                  title="Clear all sample assets from media library pool"
                  className="p-1.5 rounded-md bg-[#251b1b] hover:bg-[#341d1d] border border-[#3f2525] hover:border-[#ff5252]/40 text-[#999] hover:text-[#ff5252] transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Media type filter buttons */}
            <div className="flex items-center space-x-1 bg-[#151515] p-0.5 rounded-md border border-[#2b2b2b]">
              {(['all', 'video', 'image', 'audio'] as const).map((filter) => (
                <button
                  key={filter}
                  onClick={() => setMediaFilter(filter)}
                  className={`flex-1 py-1 text-[11px] font-medium rounded capitalize transition-colors ${
                    mediaFilter === filter
                      ? 'bg-[#2e2e2e] text-white shadow-xs'
                      : 'text-[#777] hover:text-[#bbb]'
                  }`}
                >
                  {filter}
                </button>
              ))}
            </div>
          </div>

          {/* Media Grid / Drop Zone */}
          <div
            id="media-drop-zone"
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onDrop={handleDrop}
            className="flex-1 overflow-y-auto p-3 space-y-2.5"
          >
            {isProcessingZip && (
              <div className="p-3 bg-[#242424] border border-[#00d2ff]/40 rounded-lg text-center text-xs text-[#00e5ff] animate-pulse flex items-center justify-center space-x-2">
                <FileArchive className="w-4 h-4 animate-spin" />
                <span>Extracting zip archive into media pool...</span>
              </div>
            )}

            {filteredMedia.length === 0 ? (
              <div className="h-48 border border-dashed border-[#333] rounded-lg flex flex-col items-center justify-center p-4 text-center text-xs text-[#666]">
                <Upload className="w-8 h-8 text-[#444] mb-2" />
                <p className="font-medium text-[#888]">Drag & drop media files or .zip</p>
                <p className="text-[10px] text-[#555] mt-1">Images, MP4, MP3, WAV or archives</p>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  {filteredMedia.slice(0, visibleMediaLimit).map((item) => (
                    <div
                      key={item.id}
                      id={`media-item-${item.id}`}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('text/plain', JSON.stringify(item));
                      }}
                      className="group relative bg-[#242424] border border-[#303030] hover:border-[#00d2ff] rounded-lg overflow-hidden transition-all flex flex-col shadow-xs"
                    >
                      {/* Media Thumbnail Container */}
                      <div className="relative aspect-video bg-[#181818] overflow-hidden flex items-center justify-center">
                        {item.type === 'image' && item.url ? (
                          <img
                            src={item.url}
                            alt={item.name}
                            loading="lazy"
                            decoding="async"
                            onError={(e) => {
                              e.currentTarget.onerror = null;
                              e.currentTarget.src = createSvgDataUrl(1, item.name, 1);
                            }}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : item.type === 'video' ? (
                          <div className="relative w-full h-full">
                            {item.thumbnailUrl ? (
                              <img
                                src={item.thumbnailUrl}
                                alt={item.name}
                                loading="lazy"
                                decoding="async"
                                onError={(e) => {
                                  e.currentTarget.onerror = null;
                                  e.currentTarget.src = createSvgDataUrl(1, item.name, 1);
                                }}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center bg-[#1c242c]">
                                <Film className="w-6 h-6 text-[#00d2ff]" />
                              </div>
                            )}
                            <div className="absolute top-1 left-1 bg-black/70 px-1 py-0.5 rounded text-[9px] text-[#00d2ff] font-mono">
                              VIDEO
                            </div>
                          </div>
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#12221b] to-[#162736] p-2">
                            <Music className="w-6 h-6 text-[#00e676] mb-1" />
                            <div className="w-full h-3 flex items-center justify-center gap-0.5 px-2">
                              {(item.waveformPeaks || [0.3, 0.7, 0.5, 0.9, 0.4, 0.8, 0.2]).slice(0, 14).map((p, idx) => (
                                <div
                                  key={idx}
                                  className="w-1 bg-[#00e676]/60 rounded-full"
                                  style={{ height: `${Math.max(2, p * 12)}px` }}
                                />
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Hover action overlay */}
                        <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center space-x-2">
                          <button
                            onClick={() => onInsertClipToTimeline(item)}
                            title="Add to Timeline"
                            className="w-7 h-7 rounded-full bg-[#00d2ff] hover:bg-[#00e5ff] text-black flex items-center justify-center shadow-md transform hover:scale-110 transition-transform cursor-pointer"
                          >
                            <Plus className="w-4 h-4 stroke-[3]" />
                          </button>
                        </div>

                        {/* Duration badge */}
                        <span className="absolute bottom-1 right-1 bg-black/80 px-1.5 py-0.5 rounded text-[10px] font-mono text-[#ddd]">
                          {item.duration.toFixed(1)}s
                        </span>
                      </div>

                      {/* Meta info */}
                      <div className="p-1.5 flex items-center justify-between">
                        <div className="min-w-0 flex-1 pr-1">
                          <p className="text-[11px] font-medium text-[#e0e0e0] truncate" title={item.name}>
                            {item.name}
                          </p>
                          <p className="text-[9px] text-[#777] uppercase">{item.sizeLabel || item.type}</p>
                        </div>
                        <button
                          onClick={() => onRemoveMedia(item.id)}
                          title="Delete from pool"
                          className="opacity-0 group-hover:opacity-100 text-[#666] hover:text-[#ff5252] p-1 rounded transition-opacity"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                {filteredMedia.length > visibleMediaLimit && (
                  <button
                    type="button"
                    onClick={() => setVisibleMediaLimit((prev) => prev + 40)}
                    className="w-full py-2 rounded-lg bg-[#242424] hover:bg-[#2c2c2c] border border-[#353535] text-xs font-medium text-[#00d2ff] transition-colors cursor-pointer"
                  >
                    Show More Assets ({filteredMedia.length - visibleMediaLimit} remaining)
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Audio Tab */}
      {activeTab === 'audio' && (
        <div className="p-3 flex-1 overflow-y-auto space-y-3">
          <div className="text-xs font-semibold text-[#888] uppercase tracking-wider">Audio Tracks & SFX</div>
          {mediaList
            .filter((m) => m.type === 'audio')
            .map((audio) => (
              <div
                key={audio.id}
                className="p-2.5 rounded-lg bg-[#242424] border border-[#303030] hover:border-[#00e676] flex items-center justify-between transition-colors"
              >
                <div className="flex items-center space-x-2 min-w-0 flex-1">
                  <div className="w-8 h-8 rounded bg-[#132c1c] text-[#00e676] flex items-center justify-center shrink-0">
                    <Music className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-white truncate">{audio.name}</p>
                    <p className="text-[10px] text-[#777]">{audio.duration.toFixed(1)}s • High Fidelity</p>
                  </div>
                </div>
                <button
                  onClick={() => onInsertClipToTimeline(audio)}
                  className="px-2 py-1 rounded bg-[#00e676]/20 hover:bg-[#00e676] text-[#00e676] hover:text-black text-xs font-semibold flex items-center space-x-1 transition-colors ml-2"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add</span>
                </button>
              </div>
            ))}
        </div>
      )}

      {/* SFX & Whooshes Tab */}
      {activeTab === 'sfx' && (
        <div className="p-3 flex-1 overflow-y-auto space-y-3">
          {/* Header & Permanent Storage Badge */}
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold text-[#888] uppercase tracking-wider">
              Sound Effects & Music
            </div>
            <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#122b1b] border border-[#00e676]/30 text-[10px] text-[#00e676] font-mono">
              <span className="w-1.5 h-1.5 rounded-full bg-[#00e676] animate-pulse" />
              <span>ElevenLabs + Bin</span>
            </div>
          </div>

          {/* ELEVENLABS ON-DEMAND SFX GENERATOR */}
          <div className="rounded-xl border border-amber-500/30 bg-gradient-to-br from-[#231d14] to-[#17181c] p-3 space-y-2 shadow-inner">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-amber-400" />
                <span className="text-[11px] font-bold text-amber-300">
                  ElevenLabs On-Demand SFX
                </span>
              </div>
              <button
                type="button"
                onClick={onOpenAiDrawer}
                className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 transition-colors cursor-pointer"
                title="Open AI Co-Editor to auto-map SFX across your whole script & cuts"
              >
                Auto-Map Script →
              </button>
            </div>
            <input
              type="text"
              value={elevenLabsPrompt}
              onChange={(e) => setElevenLabsPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleGenerateElevenLabsSfx();
                }
              }}
              placeholder="e.g. Low cinematic sub-bass drop blackout..."
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#111215] border border-[#333] focus:border-amber-400 text-[11px] text-white placeholder-[#666] outline-none"
            />
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 text-[10px] text-[#aaa]">
                <span>Length:</span>
                {[1.0, 2.5, 4.0].map((dur) => (
                  <button
                    key={dur}
                    type="button"
                    onClick={() => setElevenLabsDuration(dur)}
                    className={`px-1.5 py-0.5 rounded text-[9px] font-mono cursor-pointer transition-colors ${
                      elevenLabsDuration === dur
                        ? 'bg-amber-500 text-black font-bold'
                        : 'bg-[#222] text-[#888] hover:text-white'
                    }`}
                  >
                    {dur}s
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={!elevenLabsPrompt.trim() || isGeneratingElevenLabsSfx}
                onClick={handleGenerateElevenLabsSfx}
                className="px-2.5 py-1 rounded-md bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-black text-[10px] font-bold flex items-center gap-1 transition-all cursor-pointer"
              >
                <Sparkles className={`w-3 h-3 ${isGeneratingElevenLabsSfx ? 'animate-spin' : ''}`} />
                <span>{isGeneratingElevenLabsSfx ? 'Generating...' : 'Generate & Drop'}</span>
              </button>
            </div>
            {elevenLabsStatusMsg && (
              <div className="text-[10px] text-amber-200/90 bg-amber-500/10 border border-amber-500/20 rounded px-2 py-1 leading-tight">
                {elevenLabsStatusMsg}
              </div>
            )}
          </div>

          {/* PERMANENT DRAG-AND-DROP SFX PACK DROPZONE */}
          <div
            id="custom-sfx-dropzone"
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setIsDraggingSfx(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setIsDraggingSfx(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setIsDraggingSfx(false);
              const files = e.dataTransfer.files;
              if (files && files.length > 0) {
                handleProcessCustomAudioFiles(files);
              }
            }}
            className={`relative rounded-xl border-2 border-dashed p-3.5 text-center transition-all flex flex-col items-center justify-center gap-2 cursor-pointer ${
              isDraggingSfx
                ? 'border-[#00e676] bg-[#00e676]/10 scale-[1.01]'
                : 'border-[#333] hover:border-[#00e676]/60 bg-[#1e2024]/60 hover:bg-[#1e2024]'
            }`}
            onClick={() => customSfxFileInputRef.current?.click()}
          >
            <input
              ref={customSfxFileInputRef}
              type="file"
              multiple
              accept="audio/*,.mp3,.wav,.ogg,.m4a,.flac"
              className="hidden"
              onChange={(e) => {
                if (e.target.files) {
                  handleProcessCustomAudioFiles(e.target.files);
                }
              }}
            />

            <div className="w-9 h-9 rounded-full bg-[#16271c] text-[#00e676] flex items-center justify-center border border-[#00e676]/30 shadow-inner">
              {isImportingCustomSfx ? (
                <Sparkles className="w-4 h-4 animate-spin text-[#00e676]" />
              ) : (
                <UploadCloud className="w-4 h-4" />
              )}
            </div>

            <div className="flex flex-col gap-0.5">
              <p className="text-xs font-semibold text-white">
                {isImportingCustomSfx
                  ? 'Saving to permanent sound pack...'
                  : 'Drop your own sound effects & music here'}
              </p>
              <p className="text-[10px] text-[#888]">
                MP3, WAV, OGG, M4A, FLAC • Saved permanently in browser storage
              </p>
            </div>

            <button
              type="button"
              disabled={isImportingCustomSfx}
              onClick={(e) => {
                e.stopPropagation();
                customSfxFileInputRef.current?.click();
              }}
              className="px-3 py-1 rounded-md bg-[#00e676] hover:bg-[#00c853] text-black text-[11px] font-bold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer mt-0.5"
            >
              <Plus className="w-3 h-3 stroke-[3]" />
              <span>Browse Audio Files</span>
            </button>
          </div>

          {/* VIEW TOGGLE: Custom Pack vs Built-in Presets */}
          <div className="flex items-center p-0.5 rounded-lg bg-[#141414] border border-[#262626]">
            <button
              type="button"
              onClick={() => setSfxPackView('custom')}
              className={`flex-1 py-1.5 px-2 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                sfxPackView === 'custom'
                  ? 'bg-[#222] text-[#00e676] shadow-xs border border-[#00e676]/30'
                  : 'text-[#888] hover:text-[#ccc]'
              }`}
            >
              <span>⭐ My Custom Pack</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                sfxPackView === 'custom' ? 'bg-[#00e676]/20 text-[#00e676]' : 'bg-[#2a2a2a] text-[#888]'
              }`}>
                {customSfxList.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSfxPackView('builtin')}
              className={`flex-1 py-1.5 px-2 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                sfxPackView === 'builtin'
                  ? 'bg-[#222] text-white shadow-xs border border-[#3d3d3d]'
                  : 'text-[#888] hover:text-[#ccc]'
              }`}
            >
              <span>Synthesizer Presets</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full font-mono bg-[#2a2a2a] text-[#888]">
                {BUILTIN_SFX_PRESETS.length}
              </span>
            </button>
          </div>

          {/* TAB CONTENT: 1. MY CUSTOM PACK */}
          {sfxPackView === 'custom' && (
            <div className="space-y-2.5">
              {/* Category Filter Chips & Clear Custom Sound Pack button */}
              {customSfxList.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-[#888]">
                      {customSfxList.length} saved sound{customSfxList.length === 1 ? '' : 's'}
                    </span>
                    {onClearCustomSfxPack && (
                      <button
                        type="button"
                        onClick={onClearCustomSfxPack}
                        className="px-2 py-0.5 rounded bg-[#2a1717] hover:bg-[#3d1e1e] text-[#ff5252] border border-[#ff5252]/30 text-[10px] font-medium flex items-center gap-1 transition-colors cursor-pointer"
                        title="Remove all permanently saved custom sounds from browser"
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                        <span>Clear Custom Sound Pack</span>
                      </button>
                    )}
                  </div>
                  <div className="flex items-center space-x-1 overflow-x-auto pb-1 no-scrollbar">
                    {[
                      { id: 'all', label: 'All' },
                      { id: 'movement', label: 'Movement' },
                      { id: 'shock', label: 'Shock & Scare' },
                      { id: 'whoosh', label: 'Whooshes' },
                      { id: 'impact', label: 'Impacts' },
                      { id: 'stinger', label: 'Stingers' },
                      { id: 'bgm', label: 'Music & BGM' },
                      { id: 'custom', label: 'Custom' },
                    ].map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setCustomSfxCategoryFilter(cat.id)}
                        className={`px-2 py-0.5 rounded text-[10px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                          customSfxCategoryFilter === cat.id
                            ? 'bg-[#00e676]/20 text-[#00e676] border border-[#00e676]/50 shadow-[0_0_8px_rgba(0,230,118,0.2)]'
                            : 'bg-[#222] text-[#888] hover:text-white border border-[#333]'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Empty state when 0 custom SFX */}
              {customSfxList.length === 0 ? (
                <div className="p-4 rounded-xl border border-dashed border-[#333] bg-[#1a1a1a]/60 text-center flex flex-col items-center justify-center gap-1.5">
                  <Volume2 className="w-6 h-6 text-[#555]" />
                  <p className="text-xs font-semibold text-gray-300">Your Custom Sound Pack is Empty</p>
                  <p className="text-[11px] text-[#777] max-w-xs leading-relaxed">
                    Drag and drop your audio clips (running footsteps, jumpscares, whooshes, punches, music) into the dropzone above!
                  </p>
                </div>
              ) : (
                /* List of Custom SFX Items */
                <div className="space-y-2">
                  {customSfxList
                    .filter((item) => customSfxCategoryFilter === 'all' || item.category === customSfxCategoryFilter)
                    .map((item) => {
                      const isPlaying = playingCustomSfxId === item.id;
                      return (
                        <div
                          key={item.id}
                          className="p-2.5 rounded-lg bg-[#22252a] border border-[#2f3540] hover:border-[#00e676]/50 flex items-center justify-between transition-all group shadow-xs"
                        >
                          <div className="flex items-center space-x-2.5 min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => handleToggleCustomSfxPreview(item)}
                              title={isPlaying ? 'Pause preview' : 'Play audio audition'}
                              className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-all hover:scale-105 cursor-pointer ${
                                isPlaying
                                  ? 'bg-[#00e676] text-black shadow-[0_0_10px_rgba(0,230,118,0.5)]'
                                  : 'bg-[#15191f] text-[#00e676] border border-[#333] hover:border-[#00e676]'
                              }`}
                            >
                              {isPlaying ? (
                                <Pause className="w-3.5 h-3.5 fill-current" />
                              ) : (
                                <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                              )}
                            </button>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center space-x-1.5">
                                <p className="text-xs font-semibold text-white truncate" title={item.name}>
                                  {item.name}
                                </p>
                                <span className="text-[9px] font-mono text-[#00e676] bg-black/50 px-1 py-0.2 rounded shrink-0">
                                  {item.duration.toFixed(1)}s
                                </span>
                              </div>

                              <div className="flex items-center gap-1.5 mt-0.5">
                                <span className="text-[9px] px-1 py-0.2 rounded bg-[#16291e] text-[#00e676] capitalize border border-[#00e676]/30">
                                  {item.category}
                                </span>
                                <span className="text-[9px] text-[#666]">
                                  {(item.fileSize / 1024).toFixed(0)} KB
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center space-x-1.5 shrink-0 ml-2">
                            <button
                              type="button"
                              onClick={() => handleAddCustomSfxToTimeline(item)}
                              title="Add to Timeline at current playhead"
                              className="px-2.5 py-1 rounded bg-[#00e676] hover:bg-[#00c853] text-black text-xs font-bold flex items-center space-x-1 transition-all cursor-pointer shadow-sm"
                            >
                              <Plus className="w-3 h-3 stroke-[3]" />
                              <span>Add</span>
                            </button>

                            {onDeleteCustomSfx && (
                              <button
                                type="button"
                                onClick={() => onDeleteCustomSfx(item.id)}
                                title="Delete from permanent sound pack"
                                className="p-1 rounded text-[#555] hover:text-[#ff5252] hover:bg-[#341d1d] transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          )}

          {/* TAB CONTENT: 2. SYNTHESIZED BUILT-IN PRESETS */}
          {sfxPackView === 'builtin' && (
            <div className="space-y-3">
              {/* 1-Click Batch Action: Auto-Add Swooshes to All Scene Cuts */}
              {onAddSwooshesToCuts && (
                <div className="p-2.5 rounded-lg bg-[#14231b] border border-[#00e676]/40 space-y-1.5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-white flex items-center space-x-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#00e676]" />
                      <span>Auto-Add Swooshes to All Cuts</span>
                    </span>
                    <span className="text-[9px] font-mono text-[#00e676] bg-[#00e676]/15 px-1.5 py-0.2 rounded border border-[#00e676]/30">
                      1-CLICK BATCH
                    </span>
                  </div>
                  <p className="text-[10px] text-[#8ba39a] leading-tight">
                    Automatically places a calibrated 0.45s swoosh on the SFX track at every visual cut boundary without touching speech alignment.
                  </p>
                  <button
                    type="button"
                    onClick={onAddSwooshesToCuts}
                    className="w-full py-1.5 px-3 rounded bg-[#00e676] hover:bg-[#00c853] text-black text-xs font-bold flex items-center justify-center space-x-1.5 transition-all cursor-pointer shadow-sm"
                  >
                    <Zap className="w-3.5 h-3.5 fill-black" />
                    <span>Apply Swooshes to Scene Cuts</span>
                  </button>
                </div>
              )}

              {/* Category Filter Chips */}
              <div className="flex items-center space-x-1 overflow-x-auto pb-1 no-scrollbar">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'movement', label: 'Movement & Running' },
                  { id: 'shock', label: 'Shock & Tension' },
                  { id: 'whoosh', label: 'Whooshes' },
                  { id: 'impact', label: 'Impacts' },
                  { id: 'stinger', label: 'Stingers & Sci-Fi' },
                ].map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSfxCategoryFilter(cat.id as any)}
                    className={`px-2 py-0.5 rounded text-[10px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      sfxCategoryFilter === cat.id
                        ? 'bg-[#00e676]/20 text-[#00e676] border border-[#00e676]/50 shadow-[0_0_8px_rgba(0,230,118,0.2)]'
                        : 'bg-[#222] text-[#888] hover:text-white border border-[#333]'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              {/* SFX List Cards */}
              <div className="space-y-2">
                {BUILTIN_SFX_PRESETS.filter((s) => sfxCategoryFilter === 'all' || s.category === sfxCategoryFilter).map(
                  (sfx) => {
                    const isPlaying = playingSfxId === sfx.id;
                    return (
                      <div
                        key={sfx.id}
                        className="p-2.5 rounded-lg bg-[#242424] border border-[#303030] hover:border-[#00e676]/50 flex items-center justify-between transition-colors group"
                      >
                        <div className="flex items-center space-x-2.5 min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => handleToggleSfxPreview(sfx)}
                            title={isPlaying ? 'Stop preview' : 'Play audio preview'}
                            className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-transform hover:scale-105 cursor-pointer ${
                              isPlaying
                                ? 'bg-[#00e676] text-black shadow-[0_0_8px_rgba(0,230,118,0.4)]'
                                : 'bg-[#181818] text-[#00e676] border border-[#333] hover:border-[#00e676]'
                            }`}
                          >
                            {isPlaying ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current ml-0.5" />}
                          </button>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center space-x-1.5">
                              <p className="text-xs font-semibold text-white truncate">{sfx.name}</p>
                              <span className="text-[9px] font-mono text-[#00e676] bg-black/40 px-1 rounded">
                                {sfx.duration}s
                              </span>
                            </div>
                            <p className="text-[10px] text-[#888] truncate">{sfx.desc}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAddSfxToTimeline(sfx)}
                          title="Add to Timeline"
                          className="px-2.5 py-1 rounded bg-[#00e676]/15 hover:bg-[#00e676] text-[#00e676] hover:text-black text-xs font-semibold flex items-center space-x-1 transition-all ml-2 cursor-pointer border border-[#00e676]/30 hover:border-transparent shrink-0"
                        >
                          <Plus className="w-3 h-3 stroke-[3]" />
                          <span>Add</span>
                        </button>
                      </div>
                    );
                  }
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Text Tab */}
      {activeTab === 'text' && (
        <div className="p-3 flex-1 overflow-y-auto space-y-3">
          <div className="text-xs font-semibold text-[#888] uppercase tracking-wider">Text & Title Presets</div>
          <div className="grid grid-cols-2 gap-2">
            {[
              { name: 'Default Heading', font: 'Plus Jakarta Sans', color: '#ffffff', desc: 'Clean Modern' },
              { name: 'AI Glowing Subtitle', font: 'Plus Jakarta Sans', color: '#00d2ff', desc: 'Cyberpunk Glow' },
              { name: 'Viral Yellow TikTok', font: 'JetBrains Mono', color: '#ffd600', desc: 'High Impact' },
              { name: 'Minimal Lower Third', font: 'Plus Jakarta Sans', color: '#ffffff', desc: 'News & Doc' },
            ].map((preset, idx) => (
              <button
                key={idx}
                onClick={() => onAddTextClip(preset.name)}
                className="p-3 rounded-lg bg-[#242424] border border-[#333] hover:border-[#00d2ff] text-left transition-colors group cursor-pointer flex flex-col justify-between h-24"
              >
                <span className="text-sm font-bold truncate block" style={{ color: preset.color }}>
                  {preset.name}
                </span>
                <div className="flex items-center justify-between w-full pt-2 border-t border-[#303030]">
                  <span className="text-[10px] text-[#777]">{preset.desc}</span>
                  <Plus className="w-3.5 h-3.5 text-[#00d2ff] opacity-0 group-hover:opacity-100 transition-opacity" />
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Transitions Tab */}
      {activeTab === 'transitions' && (
        <div className="p-3 flex-1 overflow-y-auto space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold text-[#888] uppercase tracking-wider">Video Transitions</div>
            {selectedClipId ? (
              <span className="text-[10px] text-emerald-400 font-medium">Clip Selected</span>
            ) : (
              <span className="text-[10px] text-[#666]">Select clip to apply</span>
            )}
          </div>
          <p className="text-[11px] text-[#777]">
            Dual-sided WebGL & Canvas transitions rendered between overlapping or adjacent clips.
          </p>
          <div className="grid grid-cols-2 gap-2">
            {TRANSITION_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  if (onApplyTransition) {
                    onApplyTransition(preset.id);
                  }
                }}
                className="p-2.5 rounded-lg bg-[#242424] border border-[#333] hover:border-[#00d2ff] text-left transition-colors group cursor-pointer flex flex-col justify-between h-24 hover:bg-[#282828]"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white group-hover:text-[#00d2ff] transition-colors truncate">
                      {preset.name}
                    </span>
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#1a1a1a] text-[#888] border border-[#303030]">
                      {preset.category}
                    </span>
                  </div>
                  <p className="text-[10px] text-[#777] line-clamp-2 mt-1 leading-tight">{preset.description}</p>
                </div>
                <div className="flex items-center justify-between w-full pt-1.5 border-t border-[#303030]">
                  <span className="text-[9px] text-[#aaa] font-mono">{preset.defaultDuration}s</span>
                  <span className="text-[10px] text-[#00d2ff] font-medium flex items-center space-x-1 opacity-80 group-hover:opacity-100">
                    <Plus className="w-3 h-3" />
                    <span>Apply</span>
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Stickers & Effects preview placeholder tabs (CapCut desktop polish) */}
      {(activeTab === 'stickers' || activeTab === 'effects') && (
        <div className="p-4 flex-1 overflow-y-auto text-xs text-[#888] space-y-2">
          <div className="text-xs font-semibold text-white capitalize">{activeTab} Library</div>
          <p className="text-[#666]">
            CapCut-style built-in {activeTab} available for timeline clips. Select any timeline clip to configure animation curves and effects.
          </p>
          <div className="grid grid-cols-2 gap-2 pt-2">
            {['Speed Ramp Zoom', 'Flash Glitch', 'Directional Blur', 'Film Grain', 'Light Leak', 'Edge Glow'].map(
              (fx, idx) => (
                <div
                  key={idx}
                  className="p-2.5 rounded bg-[#242424] border border-[#303030] text-center font-medium text-[#ccc] hover:border-[#00d2ff] hover:text-white transition-colors"
                >
                  {fx}
                </div>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
};
