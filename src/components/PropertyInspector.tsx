import React, { useState, useRef, useEffect } from 'react';
import {
  Sliders,
  Volume2,
  Gauge,
  Sparkles,
  Type,
  RotateCcw,
  Layers,
  FileVideo,
  Info,
  Palette,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Image as ImageIcon,
  RefreshCw,
  Upload,
  Clock,
  Check,
  Move,
  Maximize2,
  ZoomIn,
  Eye,
  EyeOff,
  Trash2,
  Eraser,
  Diamond,
  ChevronLeft,
  ChevronRight,
  PlaySquare,
  Scissors,
  Pipette,
} from 'lucide-react';
import { TimelineClip, ProjectSettings, AspectRatioType, MediaItem, KeyframeProperty, ClipKeyframe, AutoDuckingConfig } from '../types';
import {
  upsertKeyframe,
  removeKeyframe,
  findClosestKeyframe,
  getKeyframesForProperty,
  generateKenBurnsPreset,
  generateFadePreset,
} from '../utils/keyframeEngine';
import { ColorGradingPanel } from './ColorGradingPanel';
import { ShapePanel } from './ShapePanel';
import { MaskInspectorPanel } from './MaskInspectorPanel';
import { AudioEqualizerPanel } from './AudioEqualizerPanel';

interface PropertyInspectorProps {
  selectedClip: TimelineClip | null;
  settings: ProjectSettings;
  onUpdateClip: (clipId: string, updates: Partial<TimelineClip>) => void;
  onUpdateSettings: (settings: Partial<ProjectSettings>) => void;
  totalClipsCount: number;
  totalTracksCount: number;
  duration: number;
  currentTime?: number;
  onSeek?: (time: number) => void;
  mediaList?: MediaItem[];
  onAddMedia?: (items: MediaItem[]) => void;
  onDeleteClip?: (clipId: string) => void;
  onToggleTrackVisibility?: (trackId: string) => void;
  isTextTrackVisible?: boolean;
  onClearAllCaptions?: () => void;
  onApplyAutoMotionToAllClips?: () => void;
  onResetAllMotion?: () => void;
  autoDuckingConfig?: AutoDuckingConfig;
  onUpdateAutoDucking?: (updates: Partial<AutoDuckingConfig>) => void;
  isVoiceoverActiveNow?: boolean;
}

export const PropertyInspector: React.FC<PropertyInspectorProps> = ({
  selectedClip,
  settings,
  onUpdateClip,
  onUpdateSettings,
  totalClipsCount,
  totalTracksCount,
  duration,
  currentTime = 0,
  onSeek,
  mediaList = [],
  onAddMedia,
  onDeleteClip,
  onToggleTrackVisibility,
  isTextTrackVisible = true,
  onClearAllCaptions,
  onApplyAutoMotionToAllClips,
  onResetAllMotion,
  autoDuckingConfig,
  onUpdateAutoDucking,
  isVoiceoverActiveNow = false,
}) => {
  const [activeTab, setActiveTab] = useState<'video' | 'color' | 'mask' | 'cutout' | 'audio' | 'speed' | 'text' | 'shape'>('video');

  // Selecting a shape opens its Shape tab. Selecting another clip type leaves the Shape tab.
  useEffect(() => {
    if (selectedClip?.type === 'shape') setActiveTab('shape');
    else if (activeTab === 'shape') setActiveTab('video');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedClip?.id, selectedClip?.type]);
  const [showImagePicker, setShowImagePicker] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // If text clip, default tab to text
  const currentTab = selectedClip?.type === 'text' && activeTab === 'video' ? 'text' : activeTab;

  // Filter image assets available for swapping
  const availableImageAssets = mediaList.filter((m) => m.type === 'image' || m.type === 'video');

  const handleFileSwapUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedClip) return;

    const newUrl = URL.createObjectURL(file);
    const newMediaItem: MediaItem = {
      id: `media-upload-${Date.now()}`,
      name: file.name,
      originalFilename: file.name,
      type: 'image',
      url: newUrl,
      thumbnailUrl: newUrl,
      duration: selectedClip.duration || 5,
      sizeLabel: `${(file.size / 1024).toFixed(1)} KB`,
      category: 'uploads',
    };

    if (onAddMedia) {
      onAddMedia([newMediaItem]);
    }

    onUpdateClip(selectedClip.id, {
      mediaId: newMediaItem.id,
      name: newMediaItem.name,
      thumbnailUrl: newUrl,
      mediaUrl: newUrl,
      matchedFilename: file.name,
    });
    setShowImagePicker(false);
  };

  // Helper to render keyframe toggle diamond and prev/next stepper
  const renderKeyframeButtons = (property: KeyframeProperty, currentValue: number) => {
    if (!selectedClip) return null;
    const clipOffset = Math.max(0, Math.min(selectedClip.duration, currentTime - selectedClip.startTime));
    const isPlayheadOverClip =
      currentTime >= selectedClip.startTime - 0.05 &&
      currentTime <= selectedClip.startTime + selectedClip.duration + 0.05;
    const propKeyframes = getKeyframesForProperty(selectedClip.keyframes, property);
    const existing = isPlayheadOverClip
      ? findClosestKeyframe(selectedClip.keyframes, clipOffset, property, 0.12)
      : undefined;
    const hasKeyframe = !!existing;

    // Previous and next keyframes
    const prevKf = [...propKeyframes].reverse().find((k) => k.timeOffset < clipOffset - 0.05);
    const nextKf = propKeyframes.find((k) => k.timeOffset > clipOffset + 0.05);

    const handleToggle = () => {
      let updated;
      if (existing) {
        updated = removeKeyframe(selectedClip.keyframes, existing.id);
      } else {
        updated = upsertKeyframe(selectedClip.keyframes, {
          property,
          timeOffset: clipOffset,
          value: currentValue,
          easing: 'easeInOut',
        });
      }
      onUpdateClip(selectedClip.id, { keyframes: updated });
    };

    return (
      <div className="flex items-center space-x-0.5">
        <button
          type="button"
          disabled={!prevKf || !onSeek}
          onClick={() => prevKf && onSeek?.(selectedClip.startTime + prevKf.timeOffset)}
          title={prevKf ? `Jump to previous keyframe (${prevKf.timeOffset.toFixed(2)}s)` : 'No previous keyframe'}
          className="p-0.5 rounded text-[#777] hover:text-white disabled:opacity-20 disabled:pointer-events-none transition-colors"
        >
          <ChevronLeft className="w-3 h-3" />
        </button>

        <button
          type="button"
          onClick={handleToggle}
          title={
            hasKeyframe
              ? `Remove ${property} keyframe at ${clipOffset.toFixed(2)}s`
              : `Add ${property} keyframe at ${clipOffset.toFixed(2)}s`
          }
          className={`p-1 rounded transition-all cursor-pointer ${
            hasKeyframe
              ? 'text-[#ffe600] bg-[#ffe600]/20 shadow-[0_0_8px_rgba(255,230,0,0.3)] hover:bg-[#ffe600]/30'
              : 'text-[#666] hover:text-[#00d2ff] hover:bg-[#252525]'
          }`}
        >
          <Diamond className={`w-3 h-3 ${hasKeyframe ? 'fill-current' : ''}`} />
        </button>

        <button
          type="button"
          disabled={!nextKf || !onSeek}
          onClick={() => nextKf && onSeek?.(selectedClip.startTime + nextKf.timeOffset)}
          title={nextKf ? `Jump to next keyframe (${nextKf.timeOffset.toFixed(2)}s)` : 'No next keyframe'}
          className="p-0.5 rounded text-[#777] hover:text-white disabled:opacity-20 disabled:pointer-events-none transition-colors"
        >
          <ChevronRight className="w-3 h-3" />
        </button>
      </div>
    );
  };

  return (
    <div
      id="property-inspector"
      className="w-72 sm:w-80 bg-[#1a1a1a] border-l border-[#282828] flex flex-col h-full select-none shrink-0"
    >
      {selectedClip ? (
        <>
          {/* Header with Clip Name & Category */}
          <div className="p-3 bg-[#161616] border-b border-[#262626] flex items-center justify-between">
            <div className="min-w-0 flex-1">
              <div className="flex items-center space-x-1.5">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: selectedClip.color || '#00d2ff' }}
                />
                <h3 className="text-xs font-semibold text-white truncate" title={selectedClip.name}>
                  {selectedClip.name}
                </h3>
              </div>
              <p className="text-[10px] text-[#777] uppercase mt-0.5">
                {selectedClip.type} Clip • {selectedClip.duration.toFixed(2)}s
              </p>
            </div>

            <button
              onClick={() => {
                // Reset clip transform
                onUpdateClip(selectedClip.id, {
                  transform: {
                    scale: 1,
                    positionX: 0,
                    positionY: 0,
                    rotation: 0,
                    opacity: 1,
                    blendMode: 'normal',
                  },
                });
              }}
              title="Reset Transform"
              className="p-1 rounded text-[#888] hover:text-white hover:bg-[#252525] transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Sub-tabs for properties (Video, Audio, Speed, Text) */}
          <div className="flex bg-[#141414] border-b border-[#262626] px-1 overflow-x-auto no-scrollbar">
            {selectedClip.type === 'shape' ? (
              <>
                <button
                  onClick={() => setActiveTab('shape')}
                  className={`flex-1 py-2 px-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                    currentTab === 'shape'
                      ? 'border-[#00d2ff] text-white'
                      : 'border-transparent text-[#777] hover:text-[#bbb]'
                  }`}
                >
                  Shape
                </button>
                <button
                  onClick={() => setActiveTab('video')}
                  className={`flex-1 py-2 px-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                    currentTab === 'video'
                      ? 'border-[#00d2ff] text-white'
                      : 'border-transparent text-[#777] hover:text-[#bbb]'
                  }`}
                >
                  Basic
                </button>
              </>
            ) : selectedClip.type === 'text' ? (
              <button
                onClick={() => setActiveTab('text')}
                className={`flex-1 py-2 px-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                  currentTab === 'text'
                    ? 'border-[#00d2ff] text-white'
                    : 'border-transparent text-[#777] hover:text-[#bbb]'
                }`}
              >
                Text
              </button>
            ) : (
              <>
                <button
                  onClick={() => setActiveTab('video')}
                  className={`py-2 px-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                    currentTab === 'video'
                      ? 'border-[#00d2ff] text-white'
                      : 'border-transparent text-[#777] hover:text-[#bbb]'
                  }`}
                >
                  Basic
                </button>
                <button
                  onClick={() => setActiveTab('color')}
                  className={`py-2 px-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap flex items-center justify-center space-x-1 ${
                    currentTab === 'color'
                      ? 'border-[#00d2ff] text-white'
                      : 'border-transparent text-[#777] hover:text-[#bbb]'
                  }`}
                >
                  <span>Color</span>
                  {selectedClip.colorGrade?.enabled && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#00d2c4]" />
                  )}
                </button>
                <button
                  onClick={() => setActiveTab('mask')}
                  className={`py-2 px-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap flex items-center justify-center space-x-1 ${
                    currentTab === 'mask'
                      ? 'border-[#00d2ff] text-white'
                      : 'border-transparent text-[#777] hover:text-[#bbb]'
                  }`}
                >
                  <span>Mask</span>
                  {selectedClip.mask?.enabled && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#f59e0b]" />
                  )}
                </button>
                <button
                  onClick={() => setActiveTab('cutout')}
                  className={`py-2 px-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap flex items-center justify-center space-x-1 ${
                    currentTab === 'cutout'
                      ? 'border-[#00d2ff] text-white'
                      : 'border-transparent text-[#777] hover:text-[#bbb]'
                  }`}
                >
                  <span>Cutout</span>
                  {selectedClip.cutout?.enabled && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  )}
                </button>
              </>
            )}

            <button
              onClick={() => setActiveTab('audio')}
              className={`py-2 px-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap flex items-center justify-center space-x-1 ${
                currentTab === 'audio'
                  ? 'border-[#00d2ff] text-white'
                  : 'border-transparent text-[#777] hover:text-[#bbb]'
              }`}
            >
              <span>Audio</span>
              {(selectedClip.audioFilters?.denoise?.enabled || selectedClip.audioFilters?.eq?.enabled) && (
                <span className="w-1.5 h-1.5 rounded-full bg-[#38bdf8]" />
              )}
            </button>

            <button
              onClick={() => setActiveTab('speed')}
              className={`py-2 px-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                currentTab === 'speed'
                  ? 'border-[#00d2ff] text-white'
                  : 'border-transparent text-[#777] hover:text-[#bbb]'
              }`}
            >
              Speed
            </button>
          </div>

          {/* Tab Content Panel */}
          <div className="flex-1 overflow-y-auto p-3 space-y-4 text-xs">
            {/* TEXT PROPERTIES TAB */}
            {currentTab === 'shape' && selectedClip.type === 'shape' && (
              <ShapePanel key={selectedClip.id} clip={selectedClip} onUpdateClip={onUpdateClip} />
            )}

            {currentTab === 'text' && selectedClip.textProps && (
              <div className="space-y-4">
                {/* Caption Visibility & Quick Actions Card */}
                <div className="bg-[#181818] p-2.5 rounded-md border border-[#2e2e2e] space-y-2.5 shadow-inner">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-[#ddd] flex items-center space-x-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#00d2c4]" />
                      <span>Caption Visibility</span>
                    </span>
                    {onToggleTrackVisibility && (
                      <span
                        className={`text-[10px] font-mono px-1.5 py-0.5 rounded font-bold ${
                          isTextTrackVisible
                            ? 'bg-[#00d2c4]/20 text-[#00d2c4] border border-[#00d2c4]/40'
                            : 'bg-red-500/20 text-red-400 border border-red-500/40'
                        }`}
                      >
                        {isTextTrackVisible ? 'CAPTIONS ON' : 'CAPTIONS OFF'}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    {onToggleTrackVisibility && (
                      <button
                        type="button"
                        onClick={() => onToggleTrackVisibility('track-text')}
                        className={`py-1.5 px-2 rounded text-[11px] font-semibold flex items-center justify-center space-x-1.5 transition-all cursor-pointer ${
                          isTextTrackVisible
                            ? 'bg-[#252525] hover:bg-[#2d2d2d] text-white border border-[#3a3a3a]'
                            : 'bg-[#00d2c4] hover:bg-[#00b8ac] text-black border border-[#00d2c4]'
                        }`}
                        title={isTextTrackVisible ? 'Hide all captions on screen' : 'Show all captions on screen'}
                      >
                        {isTextTrackVisible ? (
                          <>
                            <EyeOff className="w-3.5 h-3.5 text-red-400" />
                            <span>Hide Captions</span>
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5 text-black" />
                            <span>Show Captions</span>
                          </>
                        )}
                      </button>
                    )}

                    {onDeleteClip && (
                      <button
                        type="button"
                        onClick={() => onDeleteClip(selectedClip.id)}
                        className="py-1.5 px-2 rounded text-[11px] font-semibold bg-red-950/40 hover:bg-red-900/60 text-red-300 border border-red-800/60 flex items-center justify-center space-x-1.5 transition-all cursor-pointer"
                        title="Delete this caption clip"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete Clip</span>
                      </button>
                    )}
                  </div>

                  {onClearAllCaptions && (
                    <button
                      type="button"
                      onClick={onClearAllCaptions}
                      className="w-full py-1 px-2 rounded text-[10px] text-[#888] hover:text-red-300 hover:bg-red-950/30 border border-[#2d2d2d] hover:border-red-900/50 flex items-center justify-center space-x-1.5 transition-colors cursor-pointer"
                    >
                      <Eraser className="w-3 h-3" />
                      <span>Remove all subtitles from timeline</span>
                    </button>
                  )}
                </div>

                {/* Content */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-medium text-[#aaa]">Caption Content</label>
                  <textarea
                    value={selectedClip.textProps.content}
                    onChange={(e) => {
                      onUpdateClip(selectedClip.id, {
                        textProps: {
                          ...selectedClip.textProps!,
                          content: e.target.value,
                        },
                      });
                    }}
                    rows={3}
                    className="w-full bg-[#121212] border border-[#333] rounded p-2 text-white text-xs outline-none focus:border-[#00d2ff] resize-none"
                  />
                </div>

                {/* Font Size & Alignment */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-medium text-[#aaa]">Font Size</label>
                    <span className="text-white font-mono">{selectedClip.textProps.fontSize}px</span>
                  </div>
                  <input
                    type="range"
                    min="14"
                    max="72"
                    value={selectedClip.textProps.fontSize}
                    onChange={(e) => {
                      onUpdateClip(selectedClip.id, {
                        textProps: {
                          ...selectedClip.textProps!,
                          fontSize: parseInt(e.target.value, 10),
                        },
                      });
                    }}
                    className="w-full h-1 bg-[#333] accent-[#00d2ff] rounded appearance-none cursor-pointer"
                  />
                </div>

                {/* Alignment */}
                <div className="flex items-center justify-between pt-1">
                  <label className="text-[11px] font-medium text-[#aaa]">Alignment</label>
                  <div className="flex bg-[#121212] p-0.5 rounded border border-[#333]">
                    {(['left', 'center', 'right'] as const).map((align) => (
                      <button
                        key={align}
                        onClick={() => {
                          onUpdateClip(selectedClip.id, {
                            textProps: {
                              ...selectedClip.textProps!,
                              textAlign: align,
                            },
                          });
                        }}
                        className={`p-1.5 rounded transition-colors ${
                          selectedClip.textProps?.textAlign === align
                            ? 'bg-[#2a2a2a] text-[#00d2ff]'
                            : 'text-[#666] hover:text-[#bbb]'
                        }`}
                      >
                        {align === 'left' && <AlignLeft className="w-3.5 h-3.5" />}
                        {align === 'center' && <AlignCenter className="w-3.5 h-3.5" />}
                        {align === 'right' && <AlignRight className="w-3.5 h-3.5" />}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Color presets */}
                <div className="space-y-2">
                  <label className="text-[11px] font-medium text-[#aaa]">Text Color</label>
                  <div className="flex items-center space-x-2">
                    {['#ffffff', '#00d2ff', '#ffd600', '#00e676', '#ff5252', '#d500f9'].map((c) => (
                      <button
                        key={c}
                        onClick={() => {
                          onUpdateClip(selectedClip.id, {
                            textProps: {
                              ...selectedClip.textProps!,
                              color: c,
                            },
                          });
                        }}
                        className={`w-6 h-6 rounded-full border-2 transition-transform ${
                          selectedClip.textProps?.color === c
                            ? 'scale-110 border-white shadow-md'
                            : 'border-transparent hover:scale-105'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                </div>

                {/* Y Position for subtitle line */}
                <div className="space-y-1 pt-2 border-t border-[#262626]">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#aaa]">Vertical Position (Y)</span>
                    <span className="font-mono text-white">{selectedClip.transform.positionY}px</span>
                  </div>
                  <input
                    type="range"
                    min="-150"
                    max="150"
                    value={selectedClip.transform.positionY}
                    onChange={(e) => {
                      onUpdateClip(selectedClip.id, {
                        transform: {
                          ...selectedClip.transform,
                          positionY: parseInt(e.target.value, 10),
                        },
                      });
                    }}
                    className="w-full h-1 bg-[#333] accent-[#00d2ff] rounded appearance-none cursor-pointer"
                  />
                </div>
              </div>
            )}

            {/* BASIC VIDEO TRANSFORM TAB */}
            {currentTab === 'video' && (
              <div className="space-y-4">
                {/* AI Matcher Info Badge if clip was created via Auto-Sync */}
                {(selectedClip.matchedFilename || selectedClip.deadSpaceHeld !== undefined) && (
                  <div className="p-2.5 rounded-lg bg-[#14232b] border border-[#00d2ff]/40 space-y-1.5 text-[11px]">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#00d2ff] flex items-center space-x-1">
                        <Sparkles className="w-3.5 h-3.5 text-[#00d2ff]" />
                        <span>AI Auto-Sync Cut</span>
                      </span>
                      {selectedClip.matchScore && (
                        <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-[#00e676]/20 text-[#00e676]">
                          {selectedClip.matchScore}% MATCH
                        </span>
                      )}
                    </div>

                    {selectedClip.matchedFilename && (
                      <div className="text-[#eee] font-mono text-[10px] truncate">
                        File: <span className="text-white font-bold">{selectedClip.matchedFilename}</span>
                      </div>
                    )}

                    {selectedClip.matchReason && (
                      <div className="text-[10px] text-[#88a0b0]">
                        {selectedClip.matchReason}
                      </div>
                    )}

                    {selectedClip.deadSpaceHeld !== undefined && (
                      <div className="pt-1 border-t border-[#1d3545] flex items-center justify-between text-[10px]">
                        <span className="text-[#00e676] font-semibold flex items-center space-x-1">
                          <span>Option B: Hold Visual</span>
                        </span>
                        <span className="text-[#aaa]">
                          {selectedClip.deadSpaceHeld > 0
                            ? `+${selectedClip.deadSpaceHeld}s pause held (no gap)`
                            : 'Continuous speech flow'}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* 1. ASSET SWAPPER PANEL (Swap image file from library or local upload) */}
                {(selectedClip.type === 'image' || selectedClip.type === 'video') && (
                  <div className="p-3 bg-[#161616] border border-[#2b2b2b] rounded-lg space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-semibold text-white flex items-center space-x-1.5">
                        <ImageIcon className="w-3.5 h-3.5 text-[#00d2ff]" />
                        <span>Source Asset</span>
                      </label>
                      <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-[#222] text-[#888] uppercase">
                        {selectedClip.type}
                      </span>
                    </div>

                    {/* Current Asset Preview Thumbnail & Name */}
                    <div className="flex items-center space-x-2.5 bg-[#101010] p-2 rounded border border-[#242424]">
                      {selectedClip.thumbnailUrl || selectedClip.mediaUrl ? (
                        <img
                          src={selectedClip.thumbnailUrl || selectedClip.mediaUrl}
                          alt=""
                          className="w-12 h-10 object-cover rounded bg-black shrink-0 border border-[#333]"
                        />
                      ) : (
                        <div className="w-12 h-10 rounded bg-[#222] flex items-center justify-center text-[#555] shrink-0">
                          <ImageIcon className="w-4 h-4" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-semibold text-white truncate" title={selectedClip.name}>
                          {selectedClip.name}
                        </p>
                        <p className="text-[10px] text-[#777] font-mono truncate">
                          {selectedClip.matchedFilename || 'Manual Selection'}
                        </p>
                      </div>
                    </div>

                    {/* Action buttons: Swap from Library or Upload new file */}
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        id="inspector-swap-image-btn"
                        onClick={() => setShowImagePicker(!showImagePicker)}
                        className={`flex items-center justify-center space-x-1 py-1.5 px-2 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                          showImagePicker
                            ? 'bg-[#00d2ff]/20 border-[#00d2ff] text-[#00d2ff]'
                            : 'bg-[#222] hover:bg-[#2c2c2c] border-[#333] text-white'
                        }`}
                      >
                        <RefreshCw className={`w-3 h-3 ${showImagePicker ? 'rotate-180' : ''} transition-transform`} />
                        <span>{showImagePicker ? 'Hide Library' : 'Swap Asset'}</span>
                      </button>

                      <button
                        id="inspector-upload-swap-btn"
                        onClick={() => fileInputRef.current?.click()}
                        className="flex items-center justify-center space-x-1 py-1.5 px-2 rounded text-[11px] font-medium bg-[#222] hover:bg-[#2c2c2c] border border-[#333] text-white transition-colors cursor-pointer"
                      >
                        <Upload className="w-3 h-3 text-[#00e676]" />
                        <span>Upload File</span>
                      </button>

                      {/* Hidden File Input for Direct Local Swap */}
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*,video/*"
                        onChange={handleFileSwapUpload}
                        className="hidden"
                      />
                    </div>

                    {/* Expandable Image Asset Picker Grid */}
                    {showImagePicker && (
                      <div className="pt-2 border-t border-[#262626] space-y-1.5">
                        <p className="text-[10px] text-[#888]">Select replacement asset ({availableImageAssets.length} available):</p>
                        <div className="grid grid-cols-3 gap-1.5 max-h-48 overflow-y-auto pr-1">
                          {availableImageAssets.map((asset) => {
                            const isCurrent = asset.id === selectedClip.mediaId || asset.name === selectedClip.name;
                            return (
                              <button
                                key={asset.id}
                                onClick={() => {
                                  onUpdateClip(selectedClip.id, {
                                    mediaId: asset.id,
                                    name: asset.name,
                                    thumbnailUrl: asset.thumbnailUrl || asset.url,
                                    mediaUrl: asset.url,
                                    matchedFilename: asset.originalFilename || asset.name,
                                  });
                                  setShowImagePicker(false);
                                }}
                                className={`relative group rounded overflow-hidden border transition-all text-left flex flex-col cursor-pointer ${
                                  isCurrent
                                    ? 'border-[#00d2ff] ring-1 ring-[#00d2ff]'
                                    : 'border-[#333] hover:border-[#666]'
                                }`}
                              >
                                <img
                                  src={asset.thumbnailUrl || asset.url}
                                  alt={asset.name}
                                  className="w-full h-12 object-cover bg-black"
                                />
                                {isCurrent && (
                                  <div className="absolute top-0.5 right-0.5 w-3.5 h-3.5 rounded-full bg-[#00d2ff] flex items-center justify-center text-black shadow">
                                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                                  </div>
                                )}
                                <div className="p-1 bg-[#121212] text-[9px] text-[#ccc] truncate w-full">
                                  {asset.name}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* 2. DURATION & TIMELINE POSITION CONTROLS */}
                <div className="p-3 bg-[#161616] border border-[#2b2b2b] rounded-lg space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-semibold text-white flex items-center space-x-1.5">
                      <Clock className="w-3.5 h-3.5 text-[#00e676]" />
                      <span>Duration & Timing</span>
                    </label>
                    <span className="text-[10px] font-mono text-[#00d2ff]">
                      {selectedClip.duration.toFixed(2)}s
                    </span>
                  </div>

                  {/* Duration input with step buttons */}
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px] text-[#888]">
                      <span>Clip Duration</span>
                      <div className="flex items-center space-x-1">
                        <button
                          onClick={() => {
                            const newDur = Math.max(0.2, selectedClip.duration - 0.5);
                            onUpdateClip(selectedClip.id, { duration: Math.round(newDur * 100) / 100 });
                          }}
                          className="px-1 rounded bg-[#242424] hover:bg-[#333] text-white text-[10px]"
                        >
                          -0.5s
                        </button>
                        <button
                          onClick={() => {
                            const newDur = selectedClip.duration + 0.5;
                            onUpdateClip(selectedClip.id, { duration: Math.round(newDur * 100) / 100 });
                          }}
                          className="px-1 rounded bg-[#242424] hover:bg-[#333] text-white text-[10px]"
                        >
                          +0.5s
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center space-x-2">
                      <input
                        type="range"
                        min="0.2"
                        max="20"
                        step="0.1"
                        value={selectedClip.duration}
                        onChange={(e) => {
                          onUpdateClip(selectedClip.id, {
                            duration: parseFloat(e.target.value),
                          });
                        }}
                        className="flex-1 h-1 bg-[#333] accent-[#00e676] rounded appearance-none cursor-pointer"
                      />
                      <input
                        type="number"
                        step="0.1"
                        min="0.2"
                        max="60"
                        value={selectedClip.duration}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          if (!isNaN(val) && val >= 0.1) {
                            onUpdateClip(selectedClip.id, { duration: val });
                          }
                        }}
                        className="w-14 bg-[#121212] border border-[#333] rounded px-1.5 py-0.5 text-right font-mono text-white text-[11px] outline-none focus:border-[#00e676]"
                      />
                      <span className="text-[10px] text-[#666]">sec</span>
                    </div>
                  </div>

                  {/* Start time & End time */}
                  <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#222]">
                    <div className="space-y-1">
                      <span className="text-[10px] text-[#888]">Timeline In</span>
                      <div className="flex items-center space-x-1">
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          value={selectedClip.startTime}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            if (!isNaN(val) && val >= 0) {
                              onUpdateClip(selectedClip.id, { startTime: val });
                            }
                          }}
                          className="w-full bg-[#121212] border border-[#333] rounded px-2 py-1 text-white font-mono text-xs outline-none focus:border-[#00d2ff]"
                        />
                        <span className="text-[10px] text-[#666]">s</span>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <span className="text-[10px] text-[#888]">Timeline Out</span>
                      <div className="px-2 py-1 bg-[#101010] border border-[#252525] rounded font-mono text-xs text-[#aaa]">
                        {(selectedClip.startTime + selectedClip.duration).toFixed(2)}s
                      </div>
                    </div>
                  </div>

                  {/* Quick Duration Presets */}
                  <div className="flex items-center space-x-1 pt-1">
                    <span className="text-[10px] text-[#777] mr-1">Presets:</span>
                    {[1.0, 2.0, 3.5, 5.0].map((sec) => (
                      <button
                        key={sec}
                        onClick={() => onUpdateClip(selectedClip.id, { duration: sec })}
                        className={`flex-1 py-0.5 rounded text-[10px] font-mono border transition-colors ${
                          Math.abs(selectedClip.duration - sec) < 0.05
                            ? 'bg-[#00e676]/20 border-[#00e676] text-[#00e676] font-bold'
                            : 'bg-[#202020] border-[#303030] text-[#999] hover:text-white'
                        }`}
                      >
                        {sec}s
                      </button>
                    ))}
                  </div>
                </div>

                {/* 3. SCALE & POSITION TRANSFORM */}
                <div className="p-3 bg-[#161616] border border-[#2b2b2b] rounded-lg space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-semibold text-white flex items-center space-x-1.5">
                      <Move className="w-3.5 h-3.5 text-[#00d2ff]" />
                      <span>Transform & Scale</span>
                    </label>
                    <button
                      onClick={() => {
                        onUpdateClip(selectedClip.id, {
                          transform: {
                            scale: 1,
                            positionX: 0,
                            positionY: 0,
                            rotation: 0,
                            opacity: 1,
                            blendMode: 'normal',
                          },
                        });
                      }}
                      className="text-[10px] text-[#888] hover:text-[#00d2ff] transition-colors"
                    >
                      Reset
                    </button>
                  </div>

                  {/* Scale */}
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center text-[11px]">
                      <span className="text-[#aaa]">Scale</span>
                      <div className="flex items-center space-x-2">
                        <span className="font-mono text-white">
                          {(selectedClip.transform.scale * 100).toFixed(0)}%
                        </span>
                        {renderKeyframeButtons('scale', selectedClip.transform.scale)}
                      </div>
                    </div>
                    <input
                      type="range"
                      min="0.2"
                      max="2.5"
                      step="0.05"
                      value={selectedClip.transform.scale}
                      onChange={(e) => {
                        onUpdateClip(selectedClip.id, {
                          transform: {
                            ...selectedClip.transform,
                            scale: parseFloat(e.target.value),
                          },
                        });
                      }}
                      className="w-full h-1 bg-[#333] accent-[#00d2ff] rounded appearance-none cursor-pointer"
                    />

                    {/* Quick Scale Presets */}
                    <div className="flex items-center space-x-1">
                      <button
                        onClick={() =>
                          onUpdateClip(selectedClip.id, {
                            transform: { ...selectedClip.transform, scale: 0.5 },
                          })
                        }
                        className="flex-1 py-0.5 bg-[#202020] hover:bg-[#282828] border border-[#303030] rounded text-[10px] text-[#aaa]"
                      >
                        50%
                      </button>
                      <button
                        onClick={() =>
                          onUpdateClip(selectedClip.id, {
                            transform: { ...selectedClip.transform, scale: 1.0 },
                          })
                        }
                        className="flex-1 py-0.5 bg-[#202020] hover:bg-[#282828] border border-[#303030] rounded text-[10px] text-[#aaa]"
                      >
                        Fit (100%)
                      </button>
                      <button
                        onClick={() =>
                          onUpdateClip(selectedClip.id, {
                            transform: { ...selectedClip.transform, scale: 1.35 },
                          })
                        }
                        className="flex-1 py-0.5 bg-[#202020] hover:bg-[#282828] border border-[#303030] rounded text-[10px] text-[#aaa]"
                      >
                        Fill (135%)
                      </button>
                    </div>
                  </div>

                  {/* Position X and Y */}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <div className="flex justify-between items-center text-[10px] text-[#888]">
                        <span>Position X</span>
                        <div className="flex items-center space-x-1">
                          <button
                            onClick={() =>
                              onUpdateClip(selectedClip.id, {
                                transform: { ...selectedClip.transform, positionX: 0 },
                              })
                            }
                            className="hover:text-[#00d2ff]"
                          >
                            0
                          </button>
                          {renderKeyframeButtons('positionX', selectedClip.transform.positionX)}
                        </div>
                      </div>
                      <input
                        type="number"
                        value={selectedClip.transform.positionX}
                        onChange={(e) => {
                          onUpdateClip(selectedClip.id, {
                            transform: {
                              ...selectedClip.transform,
                              positionX: parseInt(e.target.value, 10) || 0,
                            },
                          });
                        }}
                        className="w-full bg-[#121212] border border-[#333] rounded px-2 py-1 text-white font-mono text-xs outline-none focus:border-[#00d2ff]"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between items-center text-[10px] text-[#888]">
                        <span>Position Y</span>
                        <div className="flex items-center space-x-1">
                          <button
                            onClick={() =>
                              onUpdateClip(selectedClip.id, {
                                transform: { ...selectedClip.transform, positionY: 0 },
                              })
                            }
                            className="hover:text-[#00d2ff]"
                          >
                            0
                          </button>
                          {renderKeyframeButtons('positionY', selectedClip.transform.positionY)}
                        </div>
                      </div>
                      <input
                        type="number"
                        value={selectedClip.transform.positionY}
                        onChange={(e) => {
                          onUpdateClip(selectedClip.id, {
                            transform: {
                              ...selectedClip.transform,
                              positionY: parseInt(e.target.value, 10) || 0,
                            },
                          });
                        }}
                        className="w-full bg-[#121212] border border-[#333] rounded px-2 py-1 text-white font-mono text-xs outline-none focus:border-[#00d2ff]"
                      />
                    </div>
                  </div>

                  {/* Rotation */}
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[#aaa]">Rotation</span>
                      <div className="flex items-center space-x-1.5">
                        <span className="font-mono text-white">{selectedClip.transform.rotation}°</span>
                        <button
                          onClick={() => {
                            const nextRot = (selectedClip.transform.rotation + 90) % 360;
                            onUpdateClip(selectedClip.id, {
                              transform: { ...selectedClip.transform, rotation: nextRot },
                            });
                          }}
                          className="text-[10px] px-1 py-0.5 rounded bg-[#252525] text-[#aaa] hover:text-white"
                        >
                          +90°
                        </button>
                      </div>
                    </div>
                    <input
                      type="range"
                      min="-180"
                      max="180"
                      value={selectedClip.transform.rotation}
                      onChange={(e) => {
                        onUpdateClip(selectedClip.id, {
                          transform: {
                            ...selectedClip.transform,
                            rotation: parseInt(e.target.value, 10),
                          },
                        });
                      }}
                      className="w-full h-1 bg-[#333] accent-[#00d2ff] rounded appearance-none cursor-pointer"
                    />
                  </div>

                  {/* Opacity */}
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center text-[11px]">
                      <span className="text-[#aaa]">Opacity</span>
                      <div className="flex items-center space-x-2">
                        <span className="font-mono text-white">
                          {Math.round(selectedClip.transform.opacity * 100)}%
                        </span>
                        {renderKeyframeButtons('opacity', selectedClip.transform.opacity)}
                      </div>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={selectedClip.transform.opacity}
                      onChange={(e) => {
                        onUpdateClip(selectedClip.id, {
                          transform: {
                            ...selectedClip.transform,
                            opacity: parseFloat(e.target.value),
                          },
                        });
                      }}
                      className="w-full h-1 bg-[#333] accent-[#00d2ff] rounded appearance-none cursor-pointer"
                    />
                  </div>

                  {/* Blend Mode */}
                  <div className="space-y-1 pt-1 border-t border-[#262626]">
                    <label className="text-[11px] font-medium text-[#aaa]">Blend Mode</label>
                    <select
                      value={selectedClip.transform.blendMode || 'normal'}
                      onChange={(e) => {
                        onUpdateClip(selectedClip.id, {
                          transform: {
                            ...selectedClip.transform,
                            blendMode: e.target.value as TimelineClip['transform']['blendMode'],
                          },
                        });
                      }}
                      className="w-full bg-[#121212] text-white border border-[#333] rounded px-2 py-1 text-xs outline-none focus:border-[#00d2ff] cursor-pointer"
                    >
                      <option value="normal">Normal</option>
                      <option value="screen">Screen (Lighten)</option>
                      <option value="multiply">Multiply (Darken)</option>
                      <option value="overlay">Overlay</option>
                    </select>
                  </div>
                </div>

                {/* Motion Presets & Ken Burns Card */}
                <div className="p-3 bg-[#181818] border border-[#2e2e2e] rounded-lg space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-white flex items-center space-x-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#ffe600]" />
                      <span>Motion Presets (Ken Burns)</span>
                    </span>
                    {selectedClip.keyframes && selectedClip.keyframes.length > 0 && (
                      <span className="text-[10px] text-[#ffe600] font-mono px-1.5 py-0.5 rounded bg-[#ffe600]/10 border border-[#ffe600]/20 font-semibold">
                        {selectedClip.keyframes.length} keyframes
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-[#888] leading-tight">
                    Add subtle cinematic zooms and pans to bring static beat visuals to life:
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const kfs = generateKenBurnsPreset(selectedClip.duration, 'zoomIn');
                        onUpdateClip(selectedClip.id, { keyframes: kfs });
                      }}
                      className="py-1 px-2 rounded bg-[#222] hover:bg-[#2b2b2b] text-[10px] font-medium text-white border border-[#333] hover:border-[#ffe600] flex items-center justify-center space-x-1 transition-all cursor-pointer"
                    >
                      <span>Slow Zoom In</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const kfs = generateKenBurnsPreset(selectedClip.duration, 'zoomOut');
                        onUpdateClip(selectedClip.id, { keyframes: kfs });
                      }}
                      className="py-1 px-2 rounded bg-[#222] hover:bg-[#2b2b2b] text-[10px] font-medium text-white border border-[#333] hover:border-[#ffe600] flex items-center justify-center space-x-1 transition-all cursor-pointer"
                    >
                      <span>Slow Zoom Out</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const kfs = generateKenBurnsPreset(selectedClip.duration, 'slowZoomSway');
                        onUpdateClip(selectedClip.id, { keyframes: kfs });
                      }}
                      className="py-1 px-2 rounded bg-[#222] hover:bg-[#2b2b2b] text-[10px] font-medium text-white border border-[#333] hover:border-[#ffe600] flex items-center justify-center space-x-1 transition-all cursor-pointer"
                    >
                      <span>Cinematic Sway</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateClip(selectedClip.id, { keyframes: [] });
                      }}
                      disabled={!selectedClip.keyframes || selectedClip.keyframes.length === 0}
                      className="py-1 px-2 rounded bg-[#222] hover:bg-red-950/40 text-[10px] font-medium text-[#aaa] hover:text-red-400 border border-[#333] hover:border-red-500/40 disabled:opacity-30 disabled:pointer-events-none flex items-center justify-center space-x-1 transition-all cursor-pointer"
                    >
                      <Eraser className="w-3 h-3" />
                      <span>Reset Clip</span>
                    </button>
                  </div>

                  {/* Batch Timeline Action (All Visual Clips) */}
                  <div className="pt-2 border-t border-[#2e2e2e] space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold text-[#ffe600] uppercase tracking-wider flex items-center space-x-1">
                        <Sparkles className="w-3 h-3 text-[#ffe600]" />
                        <span>Batch Timeline Motion</span>
                      </span>
                      <span className="text-[9px] text-[#888]">All visual clips</span>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <button
                        type="button"
                        onClick={onApplyAutoMotionToAllClips}
                        title="Iterates through all visual clips applying alternating cinematic motion: Subtle Slow Zoom In (1.00->1.10), Subtle Slow Zoom Out (1.10->1.00), and Gentle Pan"
                        className="w-full py-1.5 px-2 rounded bg-[#ffe600]/15 hover:bg-[#ffe600]/25 text-[10px] font-semibold text-[#ffe600] border border-[#ffe600]/40 hover:border-[#ffe600] flex items-center justify-center space-x-1.5 transition-all cursor-pointer shadow-xs"
                      >
                        <Sparkles className="w-3 h-3 text-[#ffe600]" />
                        <span>Apply Auto Motion to All Clips</span>
                      </button>
                      <button
                        type="button"
                        onClick={onResetAllMotion}
                        title="Resets motion keyframes across all visual clips"
                        className="w-full py-1 px-2 rounded bg-[#222] hover:bg-red-950/40 text-[10px] font-medium text-[#aaa] hover:text-red-400 border border-[#333] hover:border-red-500/40 flex items-center justify-center space-x-1.5 transition-all cursor-pointer"
                      >
                        <Eraser className="w-3 h-3" />
                        <span>Reset All Motion (All Clips)</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* CUTOUT / REMOVE BACKGROUND TAB */}
            {currentTab === 'cutout' && (
              <div className="space-y-4">
                {/* Master Switch Card */}
                <div className="p-3 bg-[#181818] border border-[#2a2a2a] rounded-md space-y-3 shadow-inner">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <div className="w-6 h-6 rounded bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                        <Scissors className="w-3.5 h-3.5" />
                      </div>
                      <div>
                        <h4 className="text-[11px] font-semibold text-white">Remove Background</h4>
                        <p className="text-[9px] text-[#777]">Cutout backdrop & isolate subject</p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const currentEnabled = selectedClip.cutout?.enabled ?? false;
                        onUpdateClip(selectedClip.id, {
                          cutout: {
                            enabled: !currentEnabled,
                            type: selectedClip.cutout?.type || 'chroma',
                            keyColor: selectedClip.cutout?.keyColor || '#00ff00',
                            similarity: selectedClip.cutout?.similarity ?? 45,
                            smoothness: selectedClip.cutout?.smoothness ?? 15,
                            spillReduction: selectedClip.cutout?.spillReduction ?? 40,
                          },
                        });
                      }}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                        selectedClip.cutout?.enabled ? 'bg-emerald-500' : 'bg-[#333]'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                          selectedClip.cutout?.enabled ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {selectedClip.cutout?.enabled && (
                    <div className="pt-2 border-t border-[#262626] flex items-center justify-between text-[10px]">
                      <span className="text-[#888]">Status:</span>
                      <span className="text-emerald-400 font-medium flex items-center space-x-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        <span>Real-time Cutout Active</span>
                      </span>
                    </div>
                  )}
                </div>

                {selectedClip.cutout?.enabled && (
                  <>
                    {/* Method Toggle: Chroma Key vs Auto Cutout */}
                    <div className="space-y-1.5">
                      <span className="text-[11px] text-[#aaa]">Cutout Method</span>
                      <div className="grid grid-cols-2 gap-1.5 bg-[#141414] p-1 rounded-md border border-[#262626]">
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateClip(selectedClip.id, {
                              cutout: {
                                ...selectedClip.cutout!,
                                type: 'chroma',
                              },
                            });
                          }}
                          className={`py-1.5 px-2 rounded text-[10px] font-medium transition-all flex items-center justify-center space-x-1 cursor-pointer ${
                            selectedClip.cutout.type === 'chroma'
                              ? 'bg-[#282828] text-white shadow-xs border border-[#3e3e3e]'
                              : 'text-[#777] hover:text-[#bbb]'
                          }`}
                        >
                          <span>🟢 Chroma Key</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            onUpdateClip(selectedClip.id, {
                              cutout: {
                                ...selectedClip.cutout!,
                                type: 'auto',
                              },
                            });
                          }}
                          className={`py-1.5 px-2 rounded text-[10px] font-medium transition-all flex items-center justify-center space-x-1 cursor-pointer ${
                            selectedClip.cutout.type === 'auto'
                              ? 'bg-[#282828] text-white shadow-xs border border-[#3e3e3e]'
                              : 'text-[#777] hover:text-[#bbb]'
                          }`}
                        >
                          <span>🤖 Auto Cutout</span>
                        </button>
                      </div>
                    </div>

                    {/* CHROMA KEY CONTROLS */}
                    {selectedClip.cutout.type === 'chroma' && (
                      <div className="space-y-3 bg-[#181818] p-3 rounded-md border border-[#282828]">
                        {/* Key Color Picker & Presets */}
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-[#aaa]">Key Color</span>
                            <div className="flex items-center space-x-1.5">
                              <span
                                className="w-3.5 h-3.5 rounded border border-white/20 shadow-xs"
                                style={{ backgroundColor: selectedClip.cutout.keyColor }}
                              />
                              <span className="font-mono text-[10px] text-white uppercase">
                                {selectedClip.cutout.keyColor}
                              </span>
                            </div>
                          </div>

                          {/* Quick Swatches */}
                          <div className="grid grid-cols-4 gap-1.5">
                            {[
                              { label: 'Green', color: '#00ff00' },
                              { label: 'Blue', color: '#0000ff' },
                              { label: 'Black', color: '#000000' },
                              { label: 'White', color: '#ffffff' },
                            ].map((preset) => (
                              <button
                                key={preset.color}
                                type="button"
                                onClick={() => {
                                  onUpdateClip(selectedClip.id, {
                                    cutout: {
                                      ...selectedClip.cutout!,
                                      keyColor: preset.color,
                                    },
                                  });
                                }}
                                className={`py-1 px-1 rounded text-[9px] font-medium flex items-center justify-center space-x-1 border transition-all cursor-pointer ${
                                  selectedClip.cutout?.keyColor.toLowerCase() === preset.color.toLowerCase()
                                    ? 'border-white bg-[#282828] text-white shadow-xs'
                                    : 'border-[#333] bg-[#1c1c1c] text-[#888] hover:text-[#ccc]'
                                }`}
                              >
                                <span
                                  className="w-2 h-2 rounded-full border border-black/30"
                                  style={{ backgroundColor: preset.color }}
                                />
                                <span>{preset.label}</span>
                              </button>
                            ))}
                          </div>

                          {/* Color Input */}
                          <div className="flex items-center space-x-2 pt-1">
                            <input
                              type="color"
                              value={selectedClip.cutout.keyColor}
                              onChange={(e) => {
                                onUpdateClip(selectedClip.id, {
                                  cutout: {
                                    ...selectedClip.cutout!,
                                    keyColor: e.target.value,
                                  },
                                });
                              }}
                              className="w-8 h-7 bg-transparent cursor-pointer rounded border border-[#333]"
                              title="Pick custom key color"
                            />
                            <input
                              type="text"
                              value={selectedClip.cutout.keyColor}
                              onChange={(e) => {
                                onUpdateClip(selectedClip.id, {
                                  cutout: {
                                    ...selectedClip.cutout!,
                                    keyColor: e.target.value,
                                  },
                                });
                              }}
                              className="flex-1 bg-[#141414] border border-[#2e2e2e] rounded px-2 py-1 text-white font-mono text-[10px] focus:outline-none focus:border-[#00d2ff]"
                              placeholder="#00ff00"
                            />
                          </div>
                        </div>

                        {/* Similarity / Tolerance Slider */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-[#aaa]">Similarity (Tolerance)</span>
                            <span className="font-mono text-white">{selectedClip.cutout.similarity}%</span>
                          </div>
                          <input
                            type="range"
                            min="1"
                            max="100"
                            value={selectedClip.cutout.similarity}
                            onChange={(e) => {
                              onUpdateClip(selectedClip.id, {
                                cutout: {
                                  ...selectedClip.cutout!,
                                  similarity: parseInt(e.target.value, 10),
                                },
                              });
                            }}
                            className="w-full accent-[#00d2ff] bg-[#222] h-1.5 rounded-lg appearance-none cursor-pointer"
                          />
                          <p className="text-[9px] text-[#666]">
                            Higher values remove a wider range of background shades.
                          </p>
                        </div>

                        {/* Smoothness / Feather Slider */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-[#aaa]">Edge Smoothness</span>
                            <span className="font-mono text-white">{selectedClip.cutout.smoothness}%</span>
                          </div>
                          <input
                            type="range"
                            min="0"
                            max="100"
                            value={selectedClip.cutout.smoothness}
                            onChange={(e) => {
                              onUpdateClip(selectedClip.id, {
                                cutout: {
                                  ...selectedClip.cutout!,
                                  smoothness: parseInt(e.target.value, 10),
                                },
                              });
                            }}
                            className="w-full accent-[#00d2ff] bg-[#222] h-1.5 rounded-lg appearance-none cursor-pointer"
                          />
                          <p className="text-[9px] text-[#666]">
                            Feathers the border to prevent jagged or pixelated outlines.
                          </p>
                        </div>

                        {/* Spill Reduction */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-[#aaa]">Spill Reduction</span>
                            <span className="font-mono text-white">{selectedClip.cutout.spillReduction ?? 40}%</span>
                          </div>
                          <input
                            type="range"
                            min="0"
                            max="100"
                            value={selectedClip.cutout.spillReduction ?? 40}
                            onChange={(e) => {
                              onUpdateClip(selectedClip.id, {
                                cutout: {
                                  ...selectedClip.cutout!,
                                  spillReduction: parseInt(e.target.value, 10),
                                },
                              });
                            }}
                            className="w-full accent-[#00d2ff] bg-[#222] h-1.5 rounded-lg appearance-none cursor-pointer"
                          />
                          <p className="text-[9px] text-[#666]">
                            Desaturates green/blue light bleed reflected onto the subject.
                          </p>
                        </div>
                      </div>
                    )}

                    {/* AUTO CUTOUT CONTROLS */}
                    {selectedClip.cutout.type === 'auto' && (
                      <div className="space-y-3 bg-[#181818] p-3 rounded-md border border-[#282828]">
                        <div className="flex items-center space-x-2 text-emerald-400 text-[10px]">
                          <Sparkles className="w-3.5 h-3.5 shrink-0" />
                          <span>Smart subject perimeter segmentation active</span>
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-[#aaa]">Edge Softness</span>
                            <span className="font-mono text-white">{selectedClip.cutout.smoothness}%</span>
                          </div>
                          <input
                            type="range"
                            min="5"
                            max="60"
                            value={selectedClip.cutout.smoothness}
                            onChange={(e) => {
                              onUpdateClip(selectedClip.id, {
                                cutout: {
                                  ...selectedClip.cutout!,
                                  smoothness: parseInt(e.target.value, 10),
                                },
                              });
                            }}
                            className="w-full accent-[#00d2ff] bg-[#222] h-1.5 rounded-lg appearance-none cursor-pointer"
                          />
                        </div>
                      </div>
                    )}

                    {/* Reset Cutout Button */}
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateClip(selectedClip.id, {
                          cutout: {
                            enabled: true,
                            type: 'chroma',
                            keyColor: '#00ff00',
                            similarity: 45,
                            smoothness: 15,
                            spillReduction: 40,
                          },
                        });
                      }}
                      className="w-full py-1.5 px-3 rounded bg-[#202020] hover:bg-[#282828] text-[#888] hover:text-white border border-[#2c2c2c] text-[10px] font-medium flex items-center justify-center space-x-1.5 transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset Cutout Defaults</span>
                    </button>
                  </>
                )}
              </div>
            )}

            {/* COLOR GRADING & 3D LUT TAB */}
            {currentTab === 'color' && (
              <ColorGradingPanel
                colorGrade={selectedClip.colorGrade}
                onChange={(colorGrade) => onUpdateClip(selectedClip.id, { colorGrade })}
              />
            )}

            {/* VIDEO MASKING TAB */}
            {currentTab === 'mask' && (
              <MaskInspectorPanel
                mask={selectedClip.mask}
                onChange={(mask) => onUpdateClip(selectedClip.id, { mask })}
              />
            )}

            {/* AUDIO TAB */}
            {currentTab === 'audio' && (
              <div className="space-y-4">
                {/* Volume Slider with Keyframe Controls */}
                <div className="space-y-1.5">
                  <div className="flex justify-between items-center text-[11px]">
                    <span className="text-[#aaa]">Clip Volume</span>
                    <div className="flex items-center space-x-2">
                      <span className="font-mono text-white">
                        {(selectedClip.audioProps.volume * 100).toFixed(0)}%
                      </span>
                      {renderKeyframeButtons('volume', selectedClip.audioProps.volume)}
                    </div>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="2"
                    step="0.05"
                    value={selectedClip.audioProps.volume}
                    onChange={(e) => {
                      onUpdateClip(selectedClip.id, {
                        audioProps: {
                          ...selectedClip.audioProps,
                          volume: parseFloat(e.target.value),
                        },
                      });
                    }}
                    className="w-full h-1 bg-[#333] accent-[#00e676] rounded appearance-none cursor-pointer"
                  />
                </div>

                {/* Dynamic Fade & Volume Curve Preset */}
                <div className="p-2.5 bg-[#181818] border border-[#2e2e2e] rounded-md space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-white flex items-center space-x-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#00e676]" />
                      <span>Volume Animation Preset</span>
                    </span>
                    {selectedClip.keyframes && getKeyframesForProperty(selectedClip.keyframes, 'volume').length > 0 && (
                      <span className="text-[10px] text-[#00e676] font-mono px-1.5 py-0.5 rounded bg-[#00e676]/10 border border-[#00e676]/20 font-semibold">
                        {getKeyframesForProperty(selectedClip.keyframes, 'volume').length} pts
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const kfs = generateFadePreset(
                        selectedClip.duration,
                        'volume',
                        1.0,
                        1.0,
                        selectedClip.audioProps.volume || 1.0
                      );
                      const otherPropsKfs = (selectedClip.keyframes || []).filter((k) => k.property !== 'volume');
                      onUpdateClip(selectedClip.id, { keyframes: [...otherPropsKfs, ...kfs] });
                    }}
                    className="w-full py-1.5 px-2 rounded bg-[#222] hover:bg-[#282828] text-[10px] font-medium text-white border border-[#333] hover:border-[#00e676] flex items-center justify-center space-x-1.5 transition-all cursor-pointer"
                  >
                    <span>Apply Smooth Fade In & Out Curve</span>
                  </button>
                </div>

                {/* Fade In & Out */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px] text-[#888]">
                      <span>Fade In</span>
                      <span className="font-mono text-[#00e676]">{selectedClip.audioProps.fadeIn || 0}s</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="5"
                      step="0.1"
                      value={selectedClip.audioProps.fadeIn || 0}
                      onChange={(e) => {
                        onUpdateClip(selectedClip.id, {
                          audioProps: {
                            ...selectedClip.audioProps,
                            fadeIn: parseFloat(e.target.value) || 0,
                          },
                        });
                      }}
                      className="w-full h-1 bg-[#333] accent-[#00e676] rounded appearance-none cursor-pointer"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px] text-[#888]">
                      <span>Fade Out</span>
                      <span className="font-mono text-[#00e676]">{selectedClip.audioProps.fadeOut || 0}s</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="5"
                      step="0.1"
                      value={selectedClip.audioProps.fadeOut || 0}
                      onChange={(e) => {
                        onUpdateClip(selectedClip.id, {
                          audioProps: {
                            ...selectedClip.audioProps,
                            fadeOut: parseFloat(e.target.value) || 0,
                          },
                        });
                      }}
                      className="w-full h-1 bg-[#333] accent-[#00e676] rounded appearance-none cursor-pointer"
                    />
                  </div>
                </div>

                {/* Crossfade With Next Clip Toggle */}
                <div className="pt-2 border-t border-[#262626]">
                  <label className="flex items-center space-x-2 text-[11px] text-[#ccc] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedClip.audioProps.crossfadeWithNext || false}
                      onChange={(e) => {
                        onUpdateClip(selectedClip.id, {
                          audioProps: {
                            ...selectedClip.audioProps,
                            crossfadeWithNext: e.target.checked,
                          },
                        });
                      }}
                      className="rounded accent-[#8b5cf6]"
                    />
                    <span>Cinematic Crossfade with Next Track</span>
                  </label>
                  <p className="text-[10px] text-[#666] pl-5 mt-0.5">
                    Smoothly blends outgoing music with incoming music across mood shifts.
                  </p>
                </div>

                {/* Voiceover Auto-Ducking Configuration */}
                <div className="p-3 rounded-lg bg-[#141d26] border border-[#38bdf8]/40 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-[#38bdf8] flex items-center space-x-1.5">
                      <Volume2 className="w-3.5 h-3.5 text-[#38bdf8]" />
                      <span>Smart Voiceover Auto-Ducking</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const currentEnabled = autoDuckingConfig?.enabled ?? true;
                        if (onUpdateAutoDucking) {
                          onUpdateAutoDucking({ enabled: !currentEnabled });
                        }
                      }}
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold transition-all cursor-pointer ${
                        (autoDuckingConfig?.enabled ?? true)
                          ? 'bg-[#38bdf8]/20 text-[#38bdf8] border border-[#38bdf8]/50 shadow-[0_0_8px_rgba(56,189,248,0.2)]'
                          : 'bg-[#222] text-[#888] border border-[#444]'
                      }`}
                    >
                      {(autoDuckingConfig?.enabled ?? true) ? 'AUTO-DUCK: ON' : 'AUTO-DUCK: OFF'}
                    </button>
                  </div>

                  <p className="text-[10px] text-[#8ba3b8] leading-tight">
                    Automatically pulls down music volume during spoken dialogue, swelling back up during pauses.
                  </p>

                  {/* Real-Time Ducking Activity Monitor */}
                  <div className="p-2 rounded bg-black/40 border border-[#38bdf8]/20 flex items-center justify-between">
                    <span className="text-[10px] text-[#aaa]">Live Ducking Status:</span>
                    {isVoiceoverActiveNow ? (
                      <span className="text-[10px] font-mono font-bold text-amber-300 flex items-center space-x-1 animate-pulse">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                        <span>Voiceover Active: DUCKED ({Math.round(((autoDuckingConfig?.duckGain ?? 0.18) * 100))}%)</span>
                      </span>
                    ) : (
                      <span className="text-[10px] font-mono font-bold text-emerald-400 flex items-center space-x-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                        <span>Dialogue Pause: SWELL (70%)</span>
                      </span>
                    )}
                  </div>

                  {/* Ducking Intensity / Depth Slider */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-[#aaa]">Ducking Volume During Speech</span>
                      <span className="font-mono text-[#38bdf8] font-bold">
                        {Math.round(((autoDuckingConfig?.duckGain ?? 0.18) * 100))}% ({autoDuckingConfig?.depthDb ?? -16}dB)
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0.08"
                      max="0.50"
                      step="0.02"
                      value={autoDuckingConfig?.duckGain ?? 0.18}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        const db = Math.round(20 * Math.log10(val));
                        if (onUpdateAutoDucking) {
                          onUpdateAutoDucking({ duckGain: val, depthDb: db });
                        }
                      }}
                      className="w-full h-1 bg-[#222] rounded-lg appearance-none cursor-pointer accent-[#38bdf8]"
                    />
                    <div className="flex justify-between text-[9px] text-[#666] font-mono">
                      <span>Deeper (-22dB)</span>
                      <span>Default (18% / -16dB)</span>
                      <span>Gentle (-6dB)</span>
                    </div>
                  </div>

                  {/* Fade Attack & Release Timing Badges */}
                  <div className="grid grid-cols-2 gap-1.5 text-[9px] font-mono text-[#aaa]">
                    <div className="p-1 rounded bg-[#18232e] border border-[#38bdf8]/20 flex items-center justify-between">
                      <span>Fade-down:</span>
                      <span className="text-[#38bdf8] font-bold">300ms</span>
                    </div>
                    <div className="p-1 rounded bg-[#18232e] border border-[#38bdf8]/20 flex items-center justify-between">
                      <span>Fade-up:</span>
                      <span className="text-[#38bdf8] font-bold">500ms</span>
                    </div>
                  </div>

                  <label className="flex items-center space-x-2 text-[10px] text-[#aaa] cursor-pointer pt-0.5">
                    <input
                      type="checkbox"
                      checked={selectedClip.audioProps.duckingExempt || false}
                      onChange={(e) => {
                        onUpdateClip(selectedClip.id, {
                          audioProps: {
                            ...selectedClip.audioProps,
                            duckingExempt: e.target.checked,
                          },
                        });
                      }}
                      className="rounded accent-[#38bdf8]"
                    />
                    <span>Exempt this clip from ducking (maintain full volume)</span>
                  </label>
                </div>

                {/* 5-Band Parametric EQ & Denoise Engine */}
                <AudioEqualizerPanel
                  audioFilters={selectedClip.audioFilters}
                  onChange={(audioFilters) => onUpdateClip(selectedClip.id, { audioFilters })}
                />
              </div>
            )}

            {/* SPEED TAB */}
            {currentTab === 'speed' && (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#aaa]">Playback Speed</span>
                    <span className="font-mono text-[#00d2ff]">
                      {(selectedClip.speed || 1.0).toFixed(1)}x
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5 pt-1">
                    {[0.5, 1.0, 1.5, 2.0].map((s) => (
                      <button
                        key={s}
                        onClick={() => {
                          onUpdateClip(selectedClip.id, { speed: s });
                        }}
                        className={`py-1.5 rounded text-xs font-mono font-semibold transition-colors ${
                          (selectedClip.speed || 1.0) === s
                            ? 'bg-[#00d2ff] text-black shadow-xs'
                            : 'bg-[#222] text-[#aaa] hover:bg-[#2c2c2c] hover:text-white'
                        }`}
                      >
                        {s}x
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </>
      ) : (
        /* NO CLIP SELECTED: SHOW PROJECT PROPERTIES (CapCut Desktop standard) */
        <div className="flex flex-col h-full">
          <div className="p-3 bg-[#161616] border-b border-[#262626] flex items-center space-x-2">
            <Info className="w-4 h-4 text-[#00d2ff]" />
            <h3 className="text-xs font-semibold text-white">Project Details</h3>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-4 text-xs">
            <div className="p-3 rounded-lg bg-[#202020] border border-[#2d2d2d] space-y-2.5">
              <div className="flex justify-between">
                <span className="text-[#888]">Canvas Ratio</span>
                <span className="font-mono text-white font-semibold">{settings.aspectRatio}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#888]">Resolution</span>
                <span className="font-mono text-[#aaa]">
                  {settings.resolution.width} × {settings.resolution.height} (1080p FHD)
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#888]">Frame Rate</span>
                <span className="font-mono text-[#00d2ff] font-semibold">{settings.fps} FPS</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#888]">Audio Frequency</span>
                <span className="font-mono text-[#aaa]">{settings.sampleRate} Hz</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#888]">Timeline Length</span>
                <span className="font-mono text-[#00e676]">{duration.toFixed(1)} seconds</span>
              </div>
            </div>

            {/* Stats */}
            <div className="grid grid-cols-2 gap-2">
              <div className="p-2.5 rounded bg-[#1e1e1e] border border-[#2b2b2b] text-center">
                <span className="text-[10px] text-[#777] uppercase block">Total Clips</span>
                <span className="text-base font-bold text-white font-mono">{totalClipsCount}</span>
              </div>
              <div className="p-2.5 rounded bg-[#1e1e1e] border border-[#2b2b2b] text-center">
                <span className="text-[10px] text-[#777] uppercase block">Active Tracks</span>
                <span className="text-base font-bold text-[#00d2ff] font-mono">{totalTracksCount}</span>
              </div>
            </div>

            {/* Hotkeys reminder */}
            <div className="p-3 rounded-lg bg-[#171717] border border-[#252525] space-y-2">
              <span className="text-[11px] font-semibold text-[#888] uppercase tracking-wider block">
                Quick Shortcuts
              </span>
              <div className="space-y-1.5 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-[#aaa]">Play / Pause</span>
                  <span className="bg-[#242424] px-1.5 py-0.5 rounded text-[#ddd] font-mono">Space</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#aaa]">Split Clip</span>
                  <span className="bg-[#242424] px-1.5 py-0.5 rounded text-[#ddd] font-mono">Ctrl + B</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#aaa]">Delete Selected</span>
                  <span className="bg-[#242424] px-1.5 py-0.5 rounded text-[#ddd] font-mono">Del / Backspace</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#aaa]">Step Frame</span>
                  <span className="bg-[#242424] px-1.5 py-0.5 rounded text-[#ddd] font-mono">← / →</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
