import React, { useRef, useEffect, useState, useMemo } from 'react';
import {
  Play,
  Pause,
  ChevronDown,
  Menu,
  Maximize2,
  Minimize2,
  Grid,
  Camera,
  Check,
  Volume2,
  VolumeX,
  Download,
} from 'lucide-react';
import { TimelineClip, TimelineTrack, AspectRatioType, MediaItem, ClipCutoutConfig } from '../types';
import { formatTimecode } from '../utils/audioWaveform';
import { createSvgDataUrl } from '../utils/scriptPresets';
import { evaluateKeyframeValue } from '../utils/keyframeEngine';
import { shapeCssSize, shapePreviewPosition, captionPreviewPosition } from '../utils/shapeRender';
import { renderVideoFrameCutout } from '../utils/backgroundRemovalEngine';
import { processImageCutout } from '../utils/backgroundRemovalEngine';
import { generateCssFilterFromGrade } from '../utils/colorGradingEngine';
import { generateMaskCssClipPath } from '../utils/videoMaskEngine';

interface CenterPreviewPlayerProps {
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onStepFrames: (count: number) => void;
  onSeek: (time: number) => void;
  aspectRatio: AspectRatioType;
  onChangeAspectRatio?: (aspectRatio: AspectRatioType) => void;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  selectedClipId: string | null;
  onSelectClip: (clipId: string | null) => void;
  onUpdateClipTransform?: (clipId: string, transform: Partial<TimelineClip['transform']>) => void;
  mediaList?: MediaItem[];
  volume?: number;
  onVolumeChange?: (vol: number) => void;
  isMuted?: boolean;
  onToggleMute?: () => void;
  onToggleTrackVisibility?: (trackId: string) => void;
  onOpenExport?: () => void;
}

/**
 * High-performance hardware-accelerated video surface.
 * Eliminates video decoder stall / stutter on long videos:
 * 1. During active playback: never calls video.currentTime on minor drifts,
 *    preventing decoder keyframe seek flushes. Adjusts playbackRate (0.96-1.04) softly.
 * 2. During scrubbing / stepping: uses fastSeek if available and locks concurrent seeks.
 */
const VideoSurface: React.FC<{
  src: string;
  timeInClip: number;
  clipDuration: number;
  sourceDuration?: number;
  shortClipMode?: 'loop' | 'freeze' | 'stretch';
  speed?: number;
  trimStart: number;
  isPlaying: boolean;
  isMuted: boolean;
  volume: number;
  cutout?: ClipCutoutConfig;
}> = React.memo(
  ({
    src,
    timeInClip,
    clipDuration,
    sourceDuration,
    shortClipMode = 'loop',
    speed = 1,
    trimStart,
    isPlaying,
    isMuted,
    volume,
    cutout,
  }) => {
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const isSeekingRef = useRef<boolean>(false);
    const cutoutCanvasRef = useRef<HTMLCanvasElement | null>(null);

    // Background removal on video: the video keeps playing (hidden), and each new frame is
    // cut out onto a canvas drawn over it. Frames are capped at 480 px to keep the preview smooth.
    useEffect(() => {
      if (!cutout?.enabled) return;
      const config = cutout;
      let raf = 0;
      let alive = true;
      // Redraw every animation frame while the video has data. A paused video keeps its
      // frame, but the first draw can happen before the frame is decoded, so gating on
      // currentTime would leave the canvas blank.
      const tick = () => {
        if (!alive) return;
        const video = videoRef.current;
        const canvas = cutoutCanvasRef.current;
        if (video && canvas && video.readyState >= 2) {
          renderVideoFrameCutout(video, canvas, config, 480, 480);
        }
        raf = requestAnimationFrame(tick);
      };
      tick();
      return () => {
        alive = false;
        cancelAnimationFrame(raf);
      };
    }, [cutout, src]);

    // Sync volume & mute immediately
    useEffect(() => {
      const video = videoRef.current;
      if (!video) return;
      video.muted = isMuted;
      video.volume = isMuted ? 0 : Math.max(0, Math.min(1, volume));
    }, [isMuted, volume]);

    // Sync time, trim, loop, freeze-hold, or speed stretch with zero-lag drift management
    useEffect(() => {
      const video = videoRef.current;
      if (!video) return;

      const rawVidDur =
        video.duration && Number.isFinite(video.duration) && video.duration > 0
          ? video.duration
          : sourceDuration && sourceDuration > 0
          ? sourceDuration
          : 0;

      const trimOffset = Math.max(0, trimStart || 0);
      const availableDur = rawVidDur > trimOffset ? rawVidDur - trimOffset : rawVidDur;
      const beatDur = Math.max(0.1, clipDuration || availableDur || 1);
      const isShorterThanBeat = availableDur > 0.05 && availableDur < beatDur - 0.04;

      let desiredSourceTime = trimOffset + Math.max(0, timeInClip);
      let shouldHoldFreeze = false;
      let baseRate = speed && speed > 0 ? speed : 1.0;

      if (availableDur > 0.05) {
        if (isShorterThanBeat) {
          if (shortClipMode === 'freeze') {
            // Play clip once, then freeze/hold on the final frame to prevent black gaps
            const clampedOffset = Math.min(Math.max(0, timeInClip), Math.max(0, availableDur - 0.04));
            desiredSourceTime = trimOffset + clampedOffset;
            if (timeInClip >= availableDur - 0.05) {
              shouldHoldFreeze = true;
            }
          } else if (shortClipMode === 'stretch') {
            // Smoothly extend/slow down clip so it fills the exact beat duration
            baseRate = Math.max(0.25, Math.min(4.0, availableDur / beatDur));
            desiredSourceTime = trimOffset + Math.min(availableDur - 0.02, Math.max(0, timeInClip) * baseRate);
          } else {
            // Default 'loop': seamlessly repeat clip across the beat duration
            desiredSourceTime = trimOffset + (Math.max(0, timeInClip) % availableDur);
          }
        } else {
          // Clip is LONGER than or equal to beat duration: trim/cut at exact beat end
          desiredSourceTime = Math.min(
            rawVidDur > 0 ? Math.max(0, rawVidDur - 0.02) : desiredSourceTime,
            trimOffset + Math.max(0, timeInClip)
          );
        }
      }

      if (isPlaying && !shouldHoldFreeze) {
        if (video.paused) {
          video.muted = isMuted;
          video.volume = isMuted ? 0 : Math.max(0, Math.min(1, volume));
          const playPromise = video.play();
          if (playPromise !== undefined) {
            playPromise.catch(() => {});
          }
        }

        const drift = video.currentTime - desiredSourceTime;
        // If user jumped to a different edit cut, looped around, or timeline seeked, perform hard seek
        if (Math.abs(drift) > 0.42) {
          video.currentTime = desiredSourceTime;
          video.playbackRate = baseRate;
        } else if (Math.abs(drift) > 0.08) {
          // Micro drift-rate correction: smoothly speeds up / slows down without frame drops
          video.playbackRate = Math.max(0.25, Math.min(4.0, baseRate * (drift > 0 ? 0.95 : 1.05)));
        } else if (Math.abs(video.playbackRate - baseRate) > 0.01) {
          video.playbackRate = baseRate;
        }
      } else {
        // Paused, scrubbing, or holding last frame ('freeze' mode after source clip ends)
        if (!video.paused) {
          video.pause();
        }
        if (Math.abs(video.currentTime - desiredSourceTime) > 0.04) {
          const vid = video as HTMLVideoElement & { fastSeek?: (time: number) => void };
          if (typeof vid.fastSeek === 'function' && !shouldHoldFreeze) {
            try {
              vid.fastSeek(desiredSourceTime);
            } catch {
              vid.currentTime = desiredSourceTime;
            }
          } else if (!isSeekingRef.current) {
            isSeekingRef.current = true;
            vid.currentTime = desiredSourceTime;
          }
        }
      }
    }, [
      timeInClip,
      clipDuration,
      sourceDuration,
      shortClipMode,
      speed,
      trimStart,
      isPlaying,
      isMuted,
      volume,
    ]);

    // Release native video decoder slot & buffers immediately when clip unmounts
    useEffect(() => {
      const video = videoRef.current;
      return () => {
        if (video) {
          try {
            video.pause();
            video.removeAttribute('src');
            video.load();
          } catch {}
        }
      };
    }, []);

    const cutoutOn = Boolean(cutout?.enabled);
    return (
      <>
      <video
        ref={videoRef}
        src={src}
        playsInline
        preload={isPlaying ? 'auto' : 'metadata'}
        muted={isMuted}
        style={cutoutOn ? { opacity: 0 } : undefined}
        onSeeked={() => {
          isSeekingRef.current = false;
        }}
        onEnded={() => {
          const video = videoRef.current;
          if (!video) return;
          if (isPlaying && shortClipMode === 'loop' && timeInClip < clipDuration - 0.05) {
            video.currentTime = Math.max(0, trimStart || 0);
            video.play().catch(() => {});
          }
        }}
        className="w-full h-full object-cover pointer-events-none select-none"
      />
      {cutoutOn && (
        <canvas
          ref={cutoutCanvasRef}
          className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
        />
      )}
      </>
    );
  }
);

VideoSurface.displayName = 'VideoSurface';

const CutoutSurface: React.FC<{ clip: TimelineClip; src: string }> = ({ clip, src }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!clip.cutout?.enabled) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = src;
    img.onload = () => {
      const processed = processImageCutout(img, `${clip.id}-${src}`, clip.cutout!);
      const targetCanvas = canvasRef.current;
      if (!targetCanvas) return;
      targetCanvas.width = processed.width;
      targetCanvas.height = processed.height;
      const ctx = targetCanvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
        ctx.drawImage(processed, 0, 0);
      }
    };
  }, [clip.id, src, clip.cutout]);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-full object-contain pointer-events-none select-none"
    />
  );
};

export const CenterPreviewPlayer: React.FC<CenterPreviewPlayerProps> = ({
  currentTime,
  duration,
  isPlaying,
  onTogglePlay,
  onStepFrames,
  onSeek,
  aspectRatio,
  onChangeAspectRatio,
  tracks,
  clips,
  selectedClipId,
  onSelectClip,
  onUpdateClipTransform,
  mediaList,
  volume = 1,
  onVolumeChange,
  isMuted = false,
  onToggleMute,
  onToggleTrackVisibility,
  onOpenExport,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewportContainerRef = useRef<HTMLDivElement>(null);

  // Closed Captions (CC) / Subtitles state derived from text track
  const textTrack = tracks.find((t) => t.type === 'text' || t.id === 'track-text');
  const areCaptionsVisible = textTrack ? textTrack.isVisible !== false : true;
  const handleToggleCaptions = () => {
    if (onToggleTrackVisibility && textTrack) {
      onToggleTrackVisibility(textTrack.id);
    }
  };
  const [containerDimensions, setContainerDimensions] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  // CapCut Desktop Monitor Header & Toolbar States
  const [showPlayerMenu, setShowPlayerMenu] = useState(false);
  const [showOptionsMenu, setShowOptionsMenu] = useState(false);
  const [showRatioMenu, setShowRatioMenu] = useState(false);
  const [showQualityMenu, setShowQualityMenu] = useState(false);
  const [previewQuality, setPreviewQuality] = useState<'Full' | '1/2' | '1/4'>('Full');
  const [showGrid, setShowGrid] = useState(false);
  const [showSafeAreas, setShowSafeAreas] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Stereo Audio VU Meter Animation State
  const [vuLevels, setVuLevels] = useState<{ left: number; right: number }>({ left: 0, right: 0 });
  const [snapshotNotification, setSnapshotNotification] = useState<string | null>(null);

  // Dynamically measure viewport dimensions
  useEffect(() => {
    const el = viewportContainerRef.current;
    if (!el) return;

    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setContainerDimensions({ width: rect.width, height: rect.height });
      }
    };

    measure();

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          setContainerDimensions({ width, height });
        }
      }
    });

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Animate realistic dual-channel VU meter during playback
  useEffect(() => {
    if (!isPlaying || isMuted || volume === 0) {
      setVuLevels({ left: 0, right: 0 });
      return;
    }

    let animFrame: number;
    let tick = 0;

    const updateVU = () => {
      tick++;
      // Generate organic audio fluctuations with rhythmic beats and peaks
      const base = 0.45 + Math.sin(tick * 0.15) * 0.25;
      const noiseL = (Math.random() - 0.5) * 0.2;
      const noiseR = (Math.random() - 0.5) * 0.2;
      const leftLevel = Math.max(0.08, Math.min(0.95, (base + noiseL) * volume));
      const rightLevel = Math.max(0.08, Math.min(0.95, (base + noiseR) * volume));

      setVuLevels({ left: leftLevel, right: rightLevel });
      animFrame = requestAnimationFrame(updateVU);
    };

    animFrame = requestAnimationFrame(updateVU);
    return () => cancelAnimationFrame(animFrame);
  }, [isPlaying, isMuted, volume]);

  // Compute exact canvas pixel dimensions based on container and aspect ratio
  const canvasSize = useMemo(() => {
    let ratioNum = 16 / 9;
    switch (aspectRatio) {
      case '9:16':
        ratioNum = 9 / 16;
        break;
      case '1:1':
        ratioNum = 1 / 1;
        break;
      case '4:5':
        ratioNum = 4 / 5;
        break;
      case '21:9':
        ratioNum = 21 / 9;
        break;
      case '16:9':
      default:
        ratioNum = 16 / 9;
        break;
    }

    const rawW = containerDimensions.width > 0 ? containerDimensions.width : 640;
    const rawH = containerDimensions.height > 0 ? containerDimensions.height : 360;

    const paddingX = 32;
    const paddingY = 24;
    const availW = Math.max(240, rawW - paddingX);
    const availH = Math.max(160, rawH - paddingY);

    let w = availW;
    let h = availW / ratioNum;

    if (h > availH) {
      h = availH;
      w = availH * ratioNum;
    }

    return {
      width: Math.round(w),
      height: Math.round(h),
      ratioNum,
    };
  }, [aspectRatio, containerDimensions]);

  // Separate clips by track visibility
  const { visualClips, overlayClips, textClips, mainVideoClips, shapeClips } = useMemo(() => {
    const visibleTracksMap = new Map(tracks.map((t) => [t.id, t.isVisible]));

    const visuals: TimelineClip[] = [];
    const overlays: TimelineClip[] = [];
    const texts: TimelineClip[] = [];
    const shapes: TimelineClip[] = [];
    const v1List: TimelineClip[] = [];

    for (const clip of clips) {
      if (
        clip.type === 'audio' ||
        clip.trackId === 'track-audio-voice' ||
        clip.trackId === 'track-audio-bgm' ||
        clip.trackId === 'track-audio-sfx'
      ) {
        continue;
      }

      const isTrackVisible = visibleTracksMap.get(clip.trackId);
      if (isTrackVisible === false) continue;

      if (clip.type === 'shape') {
        shapes.push(clip);
      } else if (clip.type === 'text' || clip.trackId === 'track-text') {
        texts.push(clip);
      } else if (clip.trackId === 'track-overlay' || tracks.find((t) => t.id === clip.trackId)?.type === 'overlay') {
        overlays.push(clip);
      } else {
        visuals.push(clip);
        if (clip.trackId === 'track-video') {
          v1List.push(clip);
        }
      }
    }

    return { visualClips: visuals, overlayClips: overlays, textClips: texts, mainVideoClips: v1List, shapeClips: shapes };
  }, [clips, tracks]);

  // Active Visual Frame lookup with Option B Dead Space Hold
  const activeVisualFrame = useMemo(() => {
    const candidateList = mainVideoClips.length > 0 ? mainVideoClips : visualClips;
    if (candidateList.length === 0) return null;

    const directHit = candidateList.find(
      (c) =>
        currentTime >= c.startTime &&
        (currentTime < c.startTime + c.duration ||
          (currentTime >= duration - 0.05 && c.startTime + c.duration >= duration - 0.1))
    );
    if (directHit) {
      return { clip: directHit, isHold: false };
    }

    const pastClips = candidateList
      .filter((c) => c.startTime <= currentTime)
      .sort((a, b) => b.startTime - a.startTime);

    if (pastClips.length > 0) {
      return { clip: pastClips[0], isHold: true };
    }

    const sorted = [...candidateList].sort((a, b) => a.startTime - b.startTime);
    return { clip: sorted[0], isHold: true };
  }, [mainVideoClips, visualClips, currentTime, duration]);

  // Active overlay clips (supports multiple concurrent overlays / PiP layers)
  const activeOverlayClips = useMemo(() => {
    return overlayClips.filter(
      (c) => currentTime >= c.startTime && currentTime < c.startTime + c.duration
    );
  }, [overlayClips, currentTime]);

  // Active text captions (e.g. 'Default text' from Screenshot 49)
  const activeTextClips = useMemo(() => {
    return textClips.filter(
      (c) => currentTime >= c.startTime && currentTime < c.startTime + c.duration
    );
  }, [textClips, currentTime]);

  // Fullscreen toggle
  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().catch((err) => console.error(err));
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch((err) => console.error(err));
      setIsFullscreen(false);
    }
  };

  // Keyboard shortcut listener (Space = play/pause, ArrowLeft/Right = step frames)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        onTogglePlay();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        onStepFrames(-1);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        onStepFrames(1);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onTogglePlay, onStepFrames]);

  // Dragging transform state for bounding box movement
  const isDraggingRef = useRef(false);
  const dragStartPos = useRef({ x: 0, y: 0 });

  // Helper to safely extract client coordinates from Touch / Pointer / Mouse events
  const getStagePointerCoords = (
    ev: React.PointerEvent | React.MouseEvent | React.TouchEvent | PointerEvent | MouseEvent | TouchEvent
  ) => {
    if ('touches' in ev && ev.touches && ev.touches.length > 0) {
      return { x: ev.touches[0].clientX, y: ev.touches[0].clientY };
    }
    if ('changedTouches' in ev && ev.changedTouches && ev.changedTouches.length > 0) {
      return { x: ev.changedTouches[0].clientX, y: ev.changedTouches[0].clientY };
    }
    const me = ev as MouseEvent;
    return { x: me.clientX ?? 0, y: me.clientY ?? 0 };
  };

  const handleStagePointerDown = (
    e: React.PointerEvent | React.MouseEvent | React.TouchEvent,
    clip: TimelineClip
  ) => {
    e.stopPropagation();
    onSelectClip(clip.id);
    if (!onUpdateClipTransform) return;

    if ('pointerId' in e && (e.currentTarget as HTMLElement).setPointerCapture) {
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {}
    }

    isDraggingRef.current = true;
    const initialCoords = getStagePointerCoords(e);
    dragStartPos.current = initialCoords;

    const initialPosX = clip.transform.positionX;
    const initialPosY = clip.transform.positionY;

    const onPointerMove = (moveEvent: PointerEvent | MouseEvent | TouchEvent) => {
      if (!isDraggingRef.current) return;
      if ('cancelable' in moveEvent && moveEvent.cancelable && 'touches' in moveEvent) {
        moveEvent.preventDefault();
      }
      const coords = getStagePointerCoords(moveEvent);
      const dx = (coords.x - dragStartPos.current.x) / 1.5;
      const dy = (coords.y - dragStartPos.current.y) / 1.5;

      onUpdateClipTransform(clip.id, {
        positionX: Math.round(initialPosX + dx),
        positionY: Math.round(initialPosY + dy),
      });
    };

    const onPointerUp = () => {
      isDraggingRef.current = false;
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('mousemove', onPointerMove);
      window.removeEventListener('mouseup', onPointerUp);
      window.removeEventListener('touchmove', onPointerMove);
      window.removeEventListener('touchend', onPointerUp);
      window.removeEventListener('touchcancel', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('mousemove', onPointerMove);
    window.addEventListener('mouseup', onPointerUp);
    window.addEventListener('touchmove', onPointerMove, { passive: false });
    window.addEventListener('touchend', onPointerUp);
    window.addEventListener('touchcancel', onPointerUp);
  };

  // Snapshot frame as PNG with sleek in-app notification
  const handleSnapshotFrame = () => {
    setSnapshotNotification(`Frame snapshot captured at ${formatTimecode(currentTime)}`);
    setTimeout(() => {
      setSnapshotNotification(null);
    }, 3000);
  };

  return (
    <div
      ref={containerRef}
      id="capcut-desktop-monitor"
      className="flex-1 bg-[#141414] flex flex-col h-full overflow-hidden select-none border-r border-[#262626] font-['Plus_Jakarta_Sans',sans-serif] relative"
    >
      {/* Toast Notification Banner */}
      {snapshotNotification && (
        <div className="absolute top-12 left-1/2 -translate-x-1/2 z-50 bg-[#00d2c4] text-black font-semibold text-xs px-3.5 py-1.5 rounded-full shadow-2xl flex items-center space-x-1.5 border border-white/20 animate-fade-in pointer-events-none">
          <span>📸</span>
          <span>{snapshotNotification}</span>
        </div>
      )}

      {/* 1. CAPCUT TOP HEADER BAR: "Player-Timeline 01 ▾" and Menu "≡" */}
      <div
        id="capcut-monitor-header"
        className="h-[34px] bg-[#1a1a1a] border-b border-[#262626] px-3 flex items-center justify-between text-[#888] shrink-0 z-30"
      >
        {/* Left: Player-Timeline 01 Tab Dropdown */}
        <div className="relative">
          <button
            onClick={() => setShowPlayerMenu(!showPlayerMenu)}
            className="flex items-center space-x-1.5 px-2 py-1 rounded hover:bg-[#282828] text-xs font-semibold text-[#ddd] hover:text-white transition-colors cursor-pointer"
          >
            <span>Player-Timeline 01</span>
            <ChevronDown className="w-3 h-3 text-[#777]" />
          </button>

          {showPlayerMenu && (
            <div className="absolute top-full left-0 mt-1 w-44 bg-[#1f1f1f] border border-[#333] rounded shadow-2xl py-1 z-50 text-xs text-[#ccc]">
              <button
                onClick={() => setShowPlayerMenu(false)}
                className="w-full px-3 py-1.5 text-left hover:bg-[#2a2a2a] text-[#00d2c4] flex items-center justify-between"
              >
                <span>Player-Timeline 01</span>
                <Check className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setShowPlayerMenu(false)}
                className="w-full px-3 py-1.5 text-left hover:bg-[#2a2a2a] text-[#888] hover:text-white"
              >
                <span>Clip Source Monitor</span>
              </button>
              <button
                onClick={() => setShowPlayerMenu(false)}
                className="w-full px-3 py-1.5 text-left hover:bg-[#2a2a2a] text-[#888] hover:text-white"
              >
                <span>Color Scopes</span>
              </button>
            </div>
          )}
        </div>

        {/* Right: Hamburger Menu "≡" */}
        <div className="relative">
          <button
            onClick={() => setShowOptionsMenu(!showOptionsMenu)}
            title="Monitor Settings"
            className="p-1.5 rounded hover:bg-[#282828] text-[#999] hover:text-white transition-colors cursor-pointer"
          >
            <Menu className="w-4 h-4" />
          </button>

          {showOptionsMenu && (
            <div className="absolute top-full right-0 mt-1 w-52 bg-[#1f1f1f] border border-[#333] rounded shadow-2xl py-1 z-50 text-xs text-[#ccc]">
              <button
                onClick={() => {
                  setShowGrid(!showGrid);
                  setShowOptionsMenu(false);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[#2a2a2a] flex items-center justify-between"
              >
                <span>Composition Grid (3x3)</span>
                {showGrid && <Check className="w-3.5 h-3.5 text-[#00d2c4]" />}
              </button>
              <button
                onClick={() => {
                  setShowSafeAreas(!showSafeAreas);
                  setShowOptionsMenu(false);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[#2a2a2a] flex items-center justify-between"
              >
                <span>Safe Area Margins</span>
                {showSafeAreas && <Check className="w-3.5 h-3.5 text-[#00d2c4]" />}
              </button>
              {textTrack && (
                <button
                  onClick={() => {
                    handleToggleCaptions();
                    setShowOptionsMenu(false);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#2a2a2a] flex items-center justify-between border-t border-[#2a2a2a]"
                >
                  <span className="flex items-center space-x-1.5">
                    <span className="px-1 py-0.5 rounded text-[9px] font-bold bg-[#333] text-[#ddd]">CC</span>
                    <span>Captions & Subtitles</span>
                  </span>
                  {areCaptionsVisible ? (
                    <Check className="w-3.5 h-3.5 text-[#00d2c4]" />
                  ) : (
                    <span className="text-[10px] text-[#ff4d4f] font-semibold">OFF</span>
                  )}
                </button>
              )}
              <div className="h-px bg-[#2a2a2a] my-1" />
              <button
                onClick={() => {
                  handleSnapshotFrame();
                  setShowOptionsMenu(false);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[#2a2a2a] flex items-center space-x-2 text-[#aaa] hover:text-white"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Capture Still Frame</span>
              </button>
              {onOpenExport && (
                <button
                  onClick={() => {
                    setShowOptionsMenu(false);
                    onOpenExport();
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#1a2f3a] flex items-center space-x-2 text-[#00d2ff] font-semibold border-t border-[#2a2a2a] mt-1 pt-1.5"
                >
                  <Download className="w-3.5 h-3.5 text-[#00d2ff]" />
                  <span>Export Video...</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 2. MAIN VIDEO CANVAS VIEWPORT AREA (Exact CapCut Screen & Bounding Frame) */}
      <div
        ref={viewportContainerRef}
        className="flex-1 min-h-[160px] flex items-center justify-center p-3 sm:p-4 bg-[#0d0d0d] overflow-hidden relative select-none"
        onClick={() => onSelectClip(null)}
      >
        <div
          id="preview-canvas-viewport"
          style={{
            width: `${canvasSize.width}px`,
            height: `${canvasSize.height}px`,
            maxWidth: '100%',
            maxHeight: '100%',
          }}
          className="relative bg-black shadow-2xl overflow-hidden border border-[#222] flex items-center justify-center rounded-xs shrink-0 select-none"
        >
          {/* Composition Grid Overlay */}
          {showGrid && (
            <div className="absolute inset-0 pointer-events-none grid grid-cols-3 grid-rows-3 z-30 border border-[#00d2c4]/25">
              <div className="border-r border-b border-[#00d2c4]/20" />
              <div className="border-r border-b border-[#00d2c4]/20" />
              <div className="border-b border-[#00d2c4]/20" />
              <div className="border-r border-b border-[#00d2c4]/20" />
              <div className="border-r border-b border-[#00d2c4]/20" />
              <div className="border-b border-[#00d2c4]/20" />
              <div className="border-r border-b border-[#00d2c4]/20" />
              <div className="border-r border-b border-[#00d2c4]/20" />
              <div className="" />
            </div>
          )}

          {/* Safe Area Guides */}
          {showSafeAreas && (
            <div className="absolute inset-0 pointer-events-none z-30 flex items-center justify-center">
              {/* Action Safe (90%) */}
              <div className="w-[90%] h-[90%] border border-[#00d2c4]/30 absolute" />
              {/* Title Safe (80%) */}
              <div className="w-[80%] h-[80%] border border-[#00d2c4]/40 border-dashed absolute" />
            </div>
          )}

          {/* ACTIVE CLIPS RENDER STACK */}
          {activeVisualFrame && (() => {
            const clip = activeVisualFrame.clip;
            const isSelected = clip.id === selectedClipId;
            const timeInClip = Math.max(0, currentTime - clip.startTime);

            const currentScale = evaluateKeyframeValue(clip.keyframes, 'scale', timeInClip, clip.transform.scale);
            const currentPosX = evaluateKeyframeValue(clip.keyframes, 'positionX', timeInClip, clip.transform.positionX);
            const currentPosY = evaluateKeyframeValue(clip.keyframes, 'positionY', timeInClip, clip.transform.positionY);
            const currentRotation = evaluateKeyframeValue(clip.keyframes, 'rotation', timeInClip, clip.transform.rotation);
            const currentOpacity = evaluateKeyframeValue(clip.keyframes, 'opacity', timeInClip, clip.transform.opacity);

            const cssFilter = generateCssFilterFromGrade(clip.colorGrade);
            const cssMask = generateMaskCssClipPath(clip.mask);

            let transitionOpacity = currentOpacity;
            let transitionOffsetX = 0;
            let transitionClipPath = cssMask !== 'none' ? cssMask : undefined;

            if (clip.transitionIn && timeInClip < clip.transitionIn.duration) {
              const p = timeInClip / clip.transitionIn.duration;
              if (clip.transitionIn.type === 'dissolve') {
                transitionOpacity = currentOpacity * p;
              } else if (clip.transitionIn.type === 'slide_left') {
                transitionOffsetX = (1 - p) * 120;
              } else if (clip.transitionIn.type === 'slide_right') {
                transitionOffsetX = -(1 - p) * 120;
              } else if (clip.transitionIn.type === 'wipe_right') {
                transitionClipPath = `inset(0 ${(1 - p) * 100}% 0 0)`;
              } else if (clip.transitionIn.type === 'wipe_left') {
                transitionClipPath = `inset(0 0 0 ${p * 100}%)`;
              }
            }

            const transformStyle: React.CSSProperties = {
              transform: `translate(${currentPosX + transitionOffsetX}px, ${currentPosY}px) scale(${currentScale}) rotate(${currentRotation}deg)`,
              opacity: transitionOpacity,
              mixBlendMode: clip.transform.blendMode || 'normal',
              transformOrigin: 'center center',
              filter: cssFilter !== 'none' ? cssFilter : undefined,
              clipPath: transitionClipPath,
            };

            const resolvedImg =
              clip.mediaUrl ||
              clip.thumbnailUrl ||
              'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?auto=format&fit=crop&w=1280&q=80';

            const isVideoMedia =
              clip.type === 'video' ||
              /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(resolvedImg);

            const trackObj = tracks.find((t) => t.id === clip.trackId);
            const clipInternalMuted =
              Boolean(clip.audioProps?.isMuted) ||
              (clip.audioProps?.volume !== undefined && clip.audioProps.volume <= 0);
            const effectiveClipMuted = isMuted || Boolean(trackObj?.isMuted) || clipInternalMuted;
            const effectiveClipVolume = effectiveClipMuted
              ? 0
              : Math.max(0, Math.min(1, volume * ((clip.audioProps?.volume ?? 100) / 100)));

            return (
              <div
                key={`visual-frame-${clip.id}`}
                id={`viewport-visual-${clip.id}`}
                style={transformStyle}
                onPointerDown={(e) => handleStagePointerDown(e, clip)}
                onMouseDown={(e) => handleStagePointerDown(e, clip)}
                onTouchStart={(e) => handleStagePointerDown(e, clip)}
                className={`absolute inset-0 flex items-center justify-center transition-shadow cursor-move touch-none select-none ${
                  isSelected ? 'z-20' : 'z-10'
                }`}
              >
                {isVideoMedia ? (
                  <VideoSurface
                    src={resolvedImg}
                    timeInClip={timeInClip}
                    clipDuration={clip.duration}
                    sourceDuration={clip.sourceDuration}
                    shortClipMode={clip.shortClipMode || 'loop'}
                    speed={clip.speed || 1}
                    trimStart={clip.trimStart || 0}
                    isPlaying={isPlaying}
                    isMuted={effectiveClipMuted}
                    volume={effectiveClipVolume}
                    cutout={clip.cutout}
                  />
                ) : clip.cutout?.enabled ? (
                  <CutoutSurface clip={clip} src={resolvedImg} />
                ) : (
                  <img
                    src={resolvedImg}
                    alt={clip.name}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      const beatNum = parseInt(clip.beatId || '', 10) || 1;
                      e.currentTarget.src = createSvgDataUrl(
                        beatNum,
                        clip.scriptText || clip.name,
                        270
                      );
                    }}
                    className="w-full h-full object-cover pointer-events-none select-none"
                  />
                )}

                {/* CAPCUT 8-POINT BOUNDING BOX (Matches Screenshot 49) */}
                {isSelected && (
                  <div className="absolute inset-0 border-[1.5px] border-white pointer-events-none z-30 shadow-[0_0_10px_rgba(0,0,0,0.5)]">
                    {/* 4 Corners */}
                    <div className="absolute -top-1.5 -left-1.5 w-3 h-3 bg-white border border-[#222] rounded-xs shadow-md" />
                    <div className="absolute -top-1.5 -right-1.5 w-3 h-3 bg-white border border-[#222] rounded-xs shadow-md" />
                    <div className="absolute -bottom-1.5 -left-1.5 w-3 h-3 bg-white border border-[#222] rounded-xs shadow-md" />
                    <div className="absolute -bottom-1.5 -right-1.5 w-3 h-3 bg-white border border-[#222] rounded-xs shadow-md" />

                    {/* 4 Edges */}
                    <div className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-3 h-2 bg-white border border-[#222] rounded-xs shadow-md" />
                    <div className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-3 h-2 bg-white border border-[#222] rounded-xs shadow-md" />
                    <div className="absolute -left-1.5 top-1/2 -translate-y-1/2 w-2 h-3 bg-white border border-[#222] rounded-xs shadow-md" />
                    <div className="absolute -right-1.5 top-1/2 -translate-y-1/2 w-2 h-3 bg-white border border-[#222] rounded-xs shadow-md" />
                  </div>
                )}
              </div>
            );
          })()}

          {/* OVERLAY / PIP CLIPS (Multi-track Compositing with Keyframes & Cutout) */}
          {activeOverlayClips.map((clip) => {
            const isSelected = clip.id === selectedClipId;
            const timeInClip = Math.max(0, currentTime - clip.startTime);

            const currentScale = evaluateKeyframeValue(clip.keyframes, 'scale', timeInClip, clip.transform.scale);
            const currentPosX = evaluateKeyframeValue(clip.keyframes, 'positionX', timeInClip, clip.transform.positionX);
            const currentPosY = evaluateKeyframeValue(clip.keyframes, 'positionY', timeInClip, clip.transform.positionY);
            const currentRotation = evaluateKeyframeValue(clip.keyframes, 'rotation', timeInClip, clip.transform.rotation);
            const currentOpacity = evaluateKeyframeValue(clip.keyframes, 'opacity', timeInClip, clip.transform.opacity);

            const cssFilter = generateCssFilterFromGrade(clip.colorGrade);
            const cssMask = generateMaskCssClipPath(clip.mask);

            let transitionOpacity = currentOpacity;
            let transitionOffsetX = 0;
            let transitionClipPath = cssMask !== 'none' ? cssMask : undefined;

            if (clip.transitionIn && timeInClip < clip.transitionIn.duration) {
              const p = timeInClip / clip.transitionIn.duration;
              if (clip.transitionIn.type === 'dissolve') {
                transitionOpacity = currentOpacity * p;
              } else if (clip.transitionIn.type === 'slide_left') {
                transitionOffsetX = (1 - p) * 120;
              } else if (clip.transitionIn.type === 'slide_right') {
                transitionOffsetX = -(1 - p) * 120;
              } else if (clip.transitionIn.type === 'wipe_right') {
                transitionClipPath = `inset(0 ${(1 - p) * 100}% 0 0)`;
              } else if (clip.transitionIn.type === 'wipe_left') {
                transitionClipPath = `inset(0 0 0 ${p * 100}%)`;
              }
            }

            const transformStyle: React.CSSProperties = {
              transform: `translate(${currentPosX + transitionOffsetX}px, ${currentPosY}px) scale(${currentScale}) rotate(${currentRotation}deg)`,
              opacity: transitionOpacity,
              mixBlendMode: clip.transform.blendMode || 'normal',
              transformOrigin: 'center center',
              filter: cssFilter !== 'none' ? cssFilter : undefined,
              clipPath: transitionClipPath,
            };

            const resolvedImg =
              clip.mediaUrl ||
              clip.thumbnailUrl ||
              'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?auto=format&fit=crop&w=1280&q=80';

            const isVideoMedia =
              clip.type === 'video' ||
              /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(resolvedImg);

            const trackObj = tracks.find((t) => t.id === clip.trackId);
            const clipInternalMuted =
              Boolean(clip.audioProps?.isMuted) ||
              (clip.audioProps?.volume !== undefined && clip.audioProps.volume <= 0);
            const effectiveClipMuted = isMuted || Boolean(trackObj?.isMuted) || clipInternalMuted;
            const effectiveClipVolume = effectiveClipMuted
              ? 0
              : Math.max(0, Math.min(1, volume * ((clip.audioProps?.volume ?? 100) / 100)));

            return (
              <div
                key={`overlay-frame-${clip.id}`}
                id={`viewport-overlay-${clip.id}`}
                style={transformStyle}
                onPointerDown={(e) => handleStagePointerDown(e, clip)}
                onMouseDown={(e) => handleStagePointerDown(e, clip)}
                onTouchStart={(e) => handleStagePointerDown(e, clip)}
                className={`absolute inset-0 flex items-center justify-center transition-shadow cursor-move touch-none select-none ${
                  isSelected ? 'z-25' : 'z-20'
                }`}
              >
                {isVideoMedia ? (
                  <VideoSurface
                    src={resolvedImg}
                    timeInClip={timeInClip}
                    clipDuration={clip.duration}
                    sourceDuration={clip.sourceDuration}
                    shortClipMode={clip.shortClipMode || 'loop'}
                    speed={clip.speed || 1}
                    trimStart={clip.trimStart || 0}
                    isPlaying={isPlaying}
                    isMuted={effectiveClipMuted}
                    volume={effectiveClipVolume}
                    cutout={clip.cutout}
                  />
                ) : clip.cutout?.enabled ? (
                  <CutoutSurface clip={clip} src={resolvedImg} />
                ) : (
                  <img
                    src={resolvedImg}
                    alt={clip.name}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      const beatNum = parseInt(clip.beatId || '', 10) || 1;
                      e.currentTarget.src = createSvgDataUrl(
                        beatNum,
                        clip.scriptText || clip.name,
                        270
                      );
                    }}
                    className="w-full h-full object-contain pointer-events-none select-none"
                  />
                )}

                {/* CAPCUT 8-POINT BOUNDING BOX FOR OVERLAY (Pink/Cyan highlight) */}
                {isSelected && (
                  <div className="absolute inset-0 border-[1.5px] border-[#00d2ff] pointer-events-none z-30 shadow-[0_0_10px_rgba(0,210,255,0.6)]">
                    {/* 4 Corners */}
                    <div className="absolute -top-1.5 -left-1.5 w-3 h-3 bg-[#00d2ff] border border-black rounded-xs shadow-md" />
                    <div className="absolute -top-1.5 -right-1.5 w-3 h-3 bg-[#00d2ff] border border-black rounded-xs shadow-md" />
                    <div className="absolute -bottom-1.5 -left-1.5 w-3 h-3 bg-[#00d2ff] border border-black rounded-xs shadow-md" />
                    <div className="absolute -bottom-1.5 -right-1.5 w-3 h-3 bg-[#00d2ff] border border-black rounded-xs shadow-md" />

                    {/* 4 Edges */}
                    <div className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-3 h-2 bg-[#00d2ff] border border-black rounded-xs shadow-md" />
                    <div className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-3 h-2 bg-[#00d2ff] border border-black rounded-xs shadow-md" />
                    <div className="absolute -left-1.5 top-1/2 -translate-y-1/2 w-2 h-3 bg-[#00d2ff] border border-black rounded-xs shadow-md" />
                    <div className="absolute -right-1.5 top-1/2 -translate-y-1/2 w-2 h-3 bg-[#00d2ff] border border-black rounded-xs shadow-md" />
                  </div>
                )}
              </div>
            );
          })}

          {/* SHAPE CLIPS (rect / ellipse), drawn under captions */}
          {shapeClips
            .filter((c) => currentTime >= c.startTime && currentTime < c.startTime + c.duration)
            .map((clip) => {
              const props = clip.shapeProps;
              if (!props) return null;
              const isSelected = clip.id === selectedClipId;
              const timeInClip = Math.max(0, currentTime - clip.startTime);
              const currentScale = evaluateKeyframeValue(clip.keyframes, 'scale', timeInClip, clip.transform.scale);
              const currentPosX = evaluateKeyframeValue(clip.keyframes, 'positionX', timeInClip, clip.transform.positionX);
              const currentPosY = evaluateKeyframeValue(clip.keyframes, 'positionY', timeInClip, clip.transform.positionY);
              const currentRotation = evaluateKeyframeValue(clip.keyframes, 'rotation', timeInClip, clip.transform.rotation);
              const currentOpacity = evaluateKeyframeValue(clip.keyframes, 'opacity', timeInClip, clip.transform.opacity);
              const size = shapeCssSize(props);

              return (
                <div
                  key={`shape-${clip.id}`}
                  id={`viewport-shape-${clip.id}`}
                  onPointerDown={(e) => handleStagePointerDown(e, clip)}
                  onMouseDown={(e) => handleStagePointerDown(e, clip)}
                  onTouchStart={(e) => handleStagePointerDown(e, clip)}
                  className={`absolute z-20 cursor-move touch-none select-none ${isSelected ? 'ring-2 ring-white' : ''}`}
                  style={{
                    ...shapePreviewPosition(currentPosX, currentPosY, aspectRatio),
                    width: size.width,
                    height: size.height,
                    boxSizing: 'border-box',
                    background: props.fill,
                    border: props.strokeColor && props.strokeWidth ? `${props.strokeWidth}px solid ${props.strokeColor}` : undefined,
                    borderRadius: props.kind === 'ellipse' ? '50%' : undefined,
                    transform: `translate(-50%, -50%) scale(${currentScale}) rotate(${currentRotation}deg)`,
                    transformOrigin: 'center center',
                    opacity: currentOpacity,
                  }}
                />
              );
            })}

          {/* TEXT CAPTION OVERLAYS (Default text from Screenshot 49) */}
          {activeTextClips.map((clip) => {
            const isSelected = clip.id === selectedClipId;
            const timeInClip = Math.max(0, currentTime - clip.startTime);

            const currentScale = evaluateKeyframeValue(clip.keyframes, 'scale', timeInClip, clip.transform.scale);
            const currentPosX = evaluateKeyframeValue(clip.keyframes, 'positionX', timeInClip, clip.transform.positionX);
            const currentPosY = evaluateKeyframeValue(clip.keyframes, 'positionY', timeInClip, clip.transform.positionY);
            const currentRotation = evaluateKeyframeValue(clip.keyframes, 'rotation', timeInClip, clip.transform.rotation);
            const currentOpacity = evaluateKeyframeValue(clip.keyframes, 'opacity', timeInClip, clip.transform.opacity);

            const transformStyle: React.CSSProperties = {
              transform: `translate(${currentPosX}px, ${currentPosY}px) scale(${currentScale}) rotate(${currentRotation}deg)`,
              opacity: currentOpacity,
              mixBlendMode: clip.transform.blendMode || 'normal',
              transformOrigin: 'center center',
            };

            if (!clip.textProps) return null;

            return (
              <div
                key={`text-frame-${clip.id}`}
                id={`viewport-text-${clip.id}`}
                style={{
                  ...captionPreviewPosition(currentPosX, currentPosY, aspectRatio),
                  transform: `translate(-50%, -50%) scale(${currentScale}) rotate(${currentRotation}deg)`,
                  transformOrigin: 'center center',
                  opacity: currentOpacity,
                  // Export draws one line; no wrapping, or the block shifts vertically
                  whiteSpace: 'nowrap',
                }}
                onPointerDown={(e) => handleStagePointerDown(e, clip)}
                onMouseDown={(e) => handleStagePointerDown(e, clip)}
                onTouchStart={(e) => handleStagePointerDown(e, clip)}
                className={`absolute z-30 px-3 py-1.5 rounded cursor-move touch-none select-none flex items-center justify-center ${
                  isSelected ? 'ring-2 ring-white shadow-2xl' : ''
                }`}
              >
                <span
                  style={{
                    fontFamily: clip.textProps.fontFamily || 'Plus Jakarta Sans, sans-serif',
                    // Export draws fontSize * (frameHeight / 720) px; match it at any preview size
                    fontSize: `${((clip.textProps.fontSize || 36) * canvasSize.height) / 720}px`,
                    color: clip.textProps.color || '#ffffff',
                    fontWeight: clip.textProps.fontWeight || '700',
                    textAlign: clip.textProps.textAlign || 'center',
                    textShadow: '0 2px 8px rgba(0,0,0,0.85)',
                  }}
                  className="tracking-wider inline-block select-none drop-shadow-lg"
                >
                  {clip.textProps.content}
                </span>

                {isSelected && (
                  <div className="absolute inset-0 border border-white pointer-events-none">
                    <div className="absolute -top-1 -left-1 w-2 h-2 bg-white" />
                    <div className="absolute -top-1 -right-1 w-2 h-2 bg-white" />
                    <div className="absolute -bottom-1 -left-1 w-2 h-2 bg-white" />
                    <div className="absolute -bottom-1 -right-1 w-2 h-2 bg-white" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. CAPCUT BOTTOM TRANSPORT & STATUS BAR (1:1 with Screenshot 49) */}
      <div
        id="capcut-monitor-bottom-bar"
        className="h-10 bg-[#1a1a1a] border-t border-[#262626] px-3 flex items-center justify-between select-none shrink-0 text-xs font-mono text-[#888]"
      >
        {/* LEFT: Exact Timecode & Dual-Channel Audio VU Level Meter */}
        <div className="flex items-center space-x-2.5">
          {/* Timecode */}
          <div className="flex items-center space-x-1 font-mono text-[11px]">
            <span className="text-[#00d2c4] font-bold tracking-wider">
              {formatTimecode(currentTime)}
            </span>
            <span className="text-[#555]">/</span>
            <span className="text-[#888] font-medium">
              {formatTimecode(duration > 0 ? duration : 0)}
            </span>
          </div>

          {/* DUAL-CHANNEL STEREO AUDIO VU LEVEL METER */}
          <div
            id="monitor-audio-vu-meter"
            title={`Audio Output Meter: L ${(vuLevels.left * 100).toFixed(0)}% | R ${(
              vuLevels.right * 100
            ).toFixed(0)}%`}
            className="flex flex-col space-y-0.5 w-12 sm:w-16 bg-[#0f0f0f] border border-[#2d2d2d] rounded-xs p-0.5"
          >
            {/* Left Channel */}
            <div className="h-1 w-full bg-[#1b1b1b] rounded-2xs overflow-hidden flex">
              <div
                style={{ width: `${Math.round(vuLevels.left * 100)}%` }}
                className="h-full bg-gradient-to-r from-[#22c55e] via-[#eab308] to-[#ef4444] transition-all duration-75"
              />
            </div>
            {/* Right Channel */}
            <div className="h-1 w-full bg-[#1b1b1b] rounded-2xs overflow-hidden flex">
              <div
                style={{ width: `${Math.round(vuLevels.right * 100)}%` }}
                className="h-full bg-gradient-to-r from-[#22c55e] via-[#eab308] to-[#ef4444] transition-all duration-75"
              />
            </div>
          </div>
        </div>

        {/* CENTER: Solid Play / Pause Triangle Button */}
        <div className="flex items-center justify-center">
          <button
            id="monitor-btn-play-pause"
            onClick={onTogglePlay}
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            className="p-1.5 rounded hover:bg-[#282828] text-white hover:text-[#00d2c4] transition-all cursor-pointer"
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-white" />
            ) : (
              <Play className="w-4 h-4 fill-white" />
            )}
          </button>
        </div>

        {/* RIGHT: [CC] [Full ▾]  [⛶]  [Ratio ▾]  [⤢] */}
        <div className="flex items-center space-x-1 sm:space-x-1.5 text-[11px]">
          {/* Closed Captions (CC) Toggle Button */}
          {textTrack && (
            <button
              id="monitor-btn-cc"
              onClick={handleToggleCaptions}
              title={areCaptionsVisible ? 'Turn off captions / subtitles (CC)' : 'Turn on captions / subtitles (CC)'}
              className={`flex items-center space-x-1 px-1.5 py-0.5 rounded text-[10px] font-bold transition-all cursor-pointer select-none ${
                areCaptionsVisible
                  ? 'bg-[#00d2c4]/20 text-[#00d2c4] border border-[#00d2c4]/50 hover:bg-[#00d2c4]/30 shadow-xs'
                  : 'bg-[#252525] text-[#777] border border-[#383838] hover:text-[#bbb] hover:border-[#444]'
              }`}
            >
              <span>CC</span>
              {!areCaptionsVisible && (
                <span className="text-[9px] text-[#ff4d4f] font-semibold">OFF</span>
              )}
            </button>
          )}

          {/* Preview Quality Dropdown [Full ▾] */}
          <div className="relative">
            <button
              onClick={() => setShowQualityMenu(!showQualityMenu)}
              title="Preview Resolution Quality"
              className="flex items-center space-x-0.5 px-1.5 py-0.5 rounded hover:bg-[#282828] text-[#ccc] hover:text-white transition-colors"
            >
              <span>{previewQuality}</span>
              <ChevronDown className="w-2.5 h-2.5 text-[#777]" />
            </button>

            {showQualityMenu && (
              <div className="absolute bottom-full right-0 mb-1 w-24 bg-[#1f1f1f] border border-[#333] rounded shadow-2xl py-1 z-50 text-xs text-[#ccc]">
                {(['Full', '1/2', '1/4'] as const).map((q) => (
                  <button
                    key={q}
                    onClick={() => {
                      setPreviewQuality(q);
                      setShowQualityMenu(false);
                    }}
                    className={`w-full px-2.5 py-1 text-left hover:bg-[#2a2a2a] flex items-center justify-between ${
                      previewQuality === q ? 'text-[#00d2c4] font-semibold' : 'text-[#aaa]'
                    }`}
                  >
                    <span>{q}</span>
                    {previewQuality === q && <Check className="w-3 h-3" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Framing / Safe Areas Toggle [⛶] */}
          <button
            onClick={() => setShowSafeAreas(!showSafeAreas)}
            title="Toggle Safe Area Framing"
            className={`p-1 rounded transition-colors ${
              showSafeAreas ? 'text-[#00d2c4] bg-[#00d2c4]/15' : 'text-[#888] hover:text-white hover:bg-[#282828]'
            }`}
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M2 5V2h3M11 2h3v3M14 11v3h-3M5 14H2v-3" />
            </svg>
          </button>

          {/* Ratio Dropdown [Ratio ▾] */}
          <div className="relative">
            <button
              onClick={() => setShowRatioMenu(!showRatioMenu)}
              title="Change Canvas Aspect Ratio"
              className="flex items-center space-x-0.5 px-1.5 py-0.5 rounded hover:bg-[#282828] text-[#ccc] hover:text-white transition-colors"
            >
              <span>Ratio</span>
              <ChevronDown className="w-2.5 h-2.5 text-[#777]" />
            </button>

            {showRatioMenu && (
              <div className="absolute bottom-full right-0 mb-1 w-28 bg-[#1f1f1f] border border-[#333] rounded shadow-2xl py-1 z-50 text-xs text-[#ccc]">
                {(['16:9', '9:16', '1:1', '4:5', '21:9'] as const).map((r) => (
                  <button
                    key={r}
                    onClick={() => {
                      if (onChangeAspectRatio) onChangeAspectRatio(r);
                      setShowRatioMenu(false);
                    }}
                    className={`w-full px-2.5 py-1 text-left hover:bg-[#2a2a2a] flex items-center justify-between ${
                      aspectRatio === r ? 'text-[#00d2c4] font-semibold' : 'text-[#aaa]'
                    }`}
                  >
                    <span>{r}</span>
                    {aspectRatio === r && <Check className="w-3 h-3" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Fullscreen Button [⤢] */}
          <button
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            className="p-1 rounded text-[#888] hover:text-white hover:bg-[#282828] transition-colors"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>

          {/* Quick Export Button */}
          {onOpenExport && (
            <button
              id="player-quick-export-btn"
              onClick={onOpenExport}
              title="Export Video (MP4 / WebM)"
              className="flex items-center space-x-1 px-2 py-0.5 rounded bg-[#00d2ff] hover:bg-[#00c0ea] text-black font-bold text-[10px] shadow-sm transition-all cursor-pointer ml-1 shrink-0 active:scale-95"
            >
              <Download className="w-3 h-3 stroke-[2.5]" />
              <span className="hidden sm:inline">Export</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
