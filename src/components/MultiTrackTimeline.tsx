import React, { useRef, useEffect, useState, useCallback, useMemo } from 'react';
import {
  Undo2,
  Redo2,
  Trash2,
  Magnet,
  Eye,
  EyeOff,
  Volume2,
  VolumeX,
  Lock,
  Unlock,
  Plus,
  Mic,
  MoreHorizontal,
  Pencil,
  Crop,
  RotateCw,
  Search,
  ZoomIn,
  ZoomOut,
  Diamond,
  Link2,
  Scissors,
  Copy,
  Eraser,
  Flag,
  Bookmark,
  ChevronUp,
  ChevronDown,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { TimelineClip, TimelineTrack, TimelineMarker } from '../types';
import { formatTimecode } from '../utils/audioWaveform';
import { CoverModal } from './CoverModal';
import { CanvasWaveform } from './CanvasWaveform';
import { VirtualizedFilmstrip } from './VirtualizedFilmstrip';
import { VirtualizedRuler } from './VirtualizedRuler';
import { upsertKeyframe, removeKeyframe, findClosestKeyframe } from '../utils/keyframeEngine';

interface MultiTrackTimelineProps {
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  markers?: TimelineMarker[];
  onAddMarker?: (time: number, label?: string, color?: TimelineMarker['color']) => void;
  onDeleteMarker?: (markerId: string) => void;
  onUpdateMarker?: (markerId: string, updates: Partial<TimelineMarker>) => void;
  currentTime: number;
  duration: number;
  isPlaying?: boolean;
  selectedClipId: string | null;
  onSelectClip: (clipId: string | null) => void;
  onSeek: (time: number) => void;
  onUpdateClip: (clipId: string, updates: Partial<TimelineClip>, commitHistory?: boolean) => void;
  onDeleteClip: (clipId: string) => void;
  onSplitClip: (clipId: string, splitTime: number) => void;
  onDuplicateClip?: (clipId: string) => void;
  onRippleDeleteLeft?: (clipId: string, splitTime: number) => void;
  onRippleDeleteRight?: (clipId: string, splitTime: number) => void;
  onToggleTrackMute: (trackId: string) => void;
  onToggleTrackLock: (trackId: string) => void;
  onToggleTrackVisibility: (trackId: string) => void;
  onAddTrack?: (type: TimelineTrack['type']) => void;
  onReorderTrack?: (trackId: string, direction: 'up' | 'down') => void;
  onAlignImagesToAudio?: () => void;
  onClearTimeline?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
}

export const MultiTrackTimeline: React.FC<MultiTrackTimelineProps> = ({
  tracks,
  clips,
  markers = [],
  onAddMarker,
  onDeleteMarker,
  onUpdateMarker,
  currentTime,
  duration,
  isPlaying = false,
  selectedClipId,
  onSelectClip,
  onSeek,
  onUpdateClip,
  onDeleteClip,
  onClearTimeline,
  onSplitClip,
  onDuplicateClip,
  onRippleDeleteLeft,
  onRippleDeleteRight,
  onToggleTrackMute,
  onToggleTrackLock,
  onToggleTrackVisibility,
  onReorderTrack,
  canUndo = true,
  canRedo = false,
  onUndo,
  onRedo,
}) => {
  // Zoom scale: pixels per second (CapCut standard range ~15 to 180)
  const [pixelsPerSecond, setPixelsPerSecond] = useState<number>(36);

  // CapCut Desktop timeline toolbar toggles
  const [isSnapping, setIsSnapping] = useState<boolean>(true);
  const [isMainMagnet, setIsMainMagnet] = useState<boolean>(true);
  const [isAutoRipple, setIsAutoRipple] = useState<boolean>(true);
  const [isLinkClips, setIsLinkClips] = useState<boolean>(true);
  const [isRazorMode, setIsRazorMode] = useState<boolean>(false);
  const [activeSnapLine, setActiveSnapLine] = useState<number | null>(null);

  // Razor hover line timestamp
  const [razorHoverTime, setRazorHoverTime] = useState<number | null>(null);

  // Context Menu State
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; clip: TimelineClip } | null>(null);

  // Track header popup menu state
  const [trackMenuOpenId, setTrackMenuOpenId] = useState<string | null>(null);

  // Zoom presets popup state
  const [isZoomMenuOpen, setIsZoomMenuOpen] = useState<boolean>(false);

  // Timeline Height (Smoothly resizable & responsive)
  const [timelineHeight, setTimelineHeight] = useState<number>(() =>
    typeof window !== 'undefined' && window.innerWidth < 640 ? 270 : 330
  );

  // Cover modal state
  const [isCoverOpen, setIsCoverOpen] = useState(false);
  const [customCoverUrl, setCustomCoverUrl] = useState<string | null>(null);

  // Floating active drag / trim tooltip
  const [activeTooltip, setActiveTooltip] = useState<{ text: string; x: number; y: number } | null>(null);

  // Selected clip lookup & keyframe state
  const selectedClip = useMemo(() => clips.find((c) => c.id === selectedClipId), [clips, selectedClipId]);
  const selectedClipOffset = selectedClip ? currentTime - selectedClip.startTime : -1;
  const isPlayheadInsideSelectedClip =
    selectedClip && selectedClipOffset >= -0.05 && selectedClipOffset <= selectedClip.duration + 0.05;
  const existingKeyframeNearPlayhead = isPlayheadInsideSelectedClip
    ? findClosestKeyframe(selectedClip?.keyframes, selectedClipOffset, undefined, 0.12)
    : undefined;

  const handleTogglePlayheadKeyframe = useCallback(() => {
    if (!selectedClip) return;
    const offset = Math.max(0, Math.min(selectedClip.duration, currentTime - selectedClip.startTime));

    const targetProperty =
      selectedClip.type === 'audio' ? 'volume' : selectedClip.type === 'text' ? 'opacity' : 'scale';

    const defaultVal =
      targetProperty === 'volume'
        ? selectedClip.audioProps.volume ?? 1.0
        : targetProperty === 'opacity'
        ? selectedClip.transform.opacity ?? 1.0
        : selectedClip.transform.scale ?? 1.0;

    const existing = findClosestKeyframe(selectedClip.keyframes, offset, targetProperty, 0.12);
    let updatedKeyframes;
    if (existing) {
      updatedKeyframes = removeKeyframe(selectedClip.keyframes, existing.id);
    } else {
      updatedKeyframes = upsertKeyframe(selectedClip.keyframes, {
        property: targetProperty,
        timeOffset: offset,
        value: defaultVal,
        easing: 'easeInOut',
      });
    }

    onUpdateClip(selectedClip.id, { keyframes: updatedKeyframes });
  }, [selectedClip, currentTime, onUpdateClip]);

  const timelineContainerRef = useRef<HTMLDivElement>(null);
  const tracksContentRef = useRef<HTMLDivElement>(null);
  const trackHeadersRef = useRef<HTMLDivElement>(null);
  const isSyncingScrollRef = useRef<'headers' | 'tracks' | null>(null);
  const currentTimeRef = useRef<number>(currentTime);
  currentTimeRef.current = currentTime;

  const [timelineClientWidth, setTimelineClientWidth] = useState<number>(1000);
  const [viewportScroll, setViewportScroll] = useState<{ scrollLeft: number; clientWidth: number }>({
    scrollLeft: 0,
    clientWidth: 1000,
  });

  // Pre-group clips by track ID so playback ticks don't filter the entire clips array per track
  const clipsByTrackId = useMemo(() => {
    const map = new Map<string, TimelineClip[]>();
    for (const clip of clips) {
      const existing = map.get(clip.trackId);
      if (existing) {
        existing.push(clip);
      } else {
        map.set(clip.trackId, [clip]);
      }
    }
    return map;
  }, [clips]);

  // Track scroll position for virtualized rendering + bidirectional vertical scroll synchronization
  const handleTracksContentScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    setViewportScroll({
      scrollLeft: el.scrollLeft,
      clientWidth: el.clientWidth,
    });

    if (isSyncingScrollRef.current === 'headers') return;
    isSyncingScrollRef.current = 'tracks';
    if (trackHeadersRef.current && Math.abs(trackHeadersRef.current.scrollTop - el.scrollTop) > 1) {
      trackHeadersRef.current.scrollTop = el.scrollTop;
    }
    requestAnimationFrame(() => {
      isSyncingScrollRef.current = null;
    });
  }, []);

  const handleTrackHeadersScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (isSyncingScrollRef.current === 'tracks') return;
    isSyncingScrollRef.current = 'headers';
    if (tracksContentRef.current && Math.abs(tracksContentRef.current.scrollTop - el.scrollTop) > 1) {
      tracksContentRef.current.scrollTop = el.scrollTop;
    }
    requestAnimationFrame(() => {
      isSyncingScrollRef.current = null;
    });
  }, []);

  // Top border drag-to-resize timeline height handler
  const handleTimelineResizePointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const initialH = timelineHeight;

    const onPointerMove = (me: PointerEvent) => {
      const deltaY = me.clientY - startY;
      const nextH = Math.max(180, Math.min(620, initialH - deltaY));
      setTimelineHeight(nextH);
    };

    const onPointerUp = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  // Measure timeline client width on mount and resize
  useEffect(() => {
    const updateDimensions = () => {
      if (tracksContentRef.current) {
        const clientW = tracksContentRef.current.clientWidth;
        const scrollL = tracksContentRef.current.scrollLeft;
        setTimelineClientWidth(clientW);
        setViewportScroll({
          scrollLeft: scrollL,
          clientWidth: clientW,
        });
      }
    };
    updateDimensions();
    window.addEventListener('resize', updateDimensions);
    return () => window.removeEventListener('resize', updateDimensions);
  }, []);

  // Close context menu, track options menu, and zoom preset menu on global click or Escape
  useEffect(() => {
    const handleGlobalClick = () => {
      setContextMenu(null);
      setTrackMenuOpenId(null);
      setIsZoomMenuOpen(false);
    };
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setContextMenu(null);
        setTrackMenuOpenId(null);
        setIsZoomMenuOpen(false);
      }
    };
    window.addEventListener('click', handleGlobalClick);
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => {
      window.removeEventListener('click', handleGlobalClick);
      window.removeEventListener('keydown', handleGlobalKeyDown);
    };
  }, []);

  // Total timeline width in px
  const timelineWidth = Math.max(timelineClientWidth, (Math.max(duration, 90) + 15) * pixelsPerSecond);

  // Calculate current frame (CapCut 30fps default: 0..29)
  const currentFrame = Math.floor(currentTime * 30) % 30;

  // Auto-follow playhead during playback
  useEffect(() => {
    if (!isPlaying || !tracksContentRef.current) return;
    const container = tracksContentRef.current;
    const playheadPx = currentTime * pixelsPerSecond;
    const visibleStart = container.scrollLeft;
    const visibleWidth = container.clientWidth;
    const visibleEnd = visibleStart + visibleWidth;

    if (playheadPx > visibleEnd - 80) {
      container.scrollLeft = playheadPx - 100;
    } else if (playheadPx < visibleStart) {
      container.scrollLeft = Math.max(0, playheadPx - 40);
    }
  }, [currentTime, isPlaying, pixelsPerSecond]);

  // Scalable Zoom with playhead anchor protection (15px/s overview up to 360px/s frame-level)
  const handleZoomChange = useCallback((newPps: number) => {
    const clamped = Math.max(15, Math.min(360, Math.round(newPps)));
    if (!tracksContentRef.current) {
      setPixelsPerSecond(clamped);
      return;
    }

    const container = tracksContentRef.current;
    const currentScrollLeft = container.scrollLeft;
    const viewportWidth = container.clientWidth;
    const playheadPx = currentTime * pixelsPerSecond;

    // Anchor around playhead if playhead is in or near visible area, otherwise anchor around viewport center
    if (playheadPx >= currentScrollLeft && playheadPx <= currentScrollLeft + viewportWidth) {
      const offsetInViewport = playheadPx - currentScrollLeft;
      setPixelsPerSecond(clamped);
      requestAnimationFrame(() => {
        if (tracksContentRef.current) {
          tracksContentRef.current.scrollLeft = Math.max(0, currentTime * clamped - offsetInViewport);
        }
      });
    } else {
      const centerSec = (currentScrollLeft + viewportWidth / 2) / pixelsPerSecond;
      setPixelsPerSecond(clamped);
      requestAnimationFrame(() => {
        if (tracksContentRef.current) {
          tracksContentRef.current.scrollLeft = Math.max(0, centerSec * clamped - viewportWidth / 2);
        }
      });
    }
  }, [currentTime, pixelsPerSecond]);

  // Zoom to Fit function (fits entire project nicely within current viewport width)
  const handleZoomToFit = useCallback(() => {
    if (!tracksContentRef.current || duration <= 0) return;
    const availableWidth = tracksContentRef.current.clientWidth - 60;
    const optimalPps = Math.max(15, Math.min(360, availableWidth / (duration + 2)));
    handleZoomChange(optimalPps);
  }, [duration, handleZoomChange]);

  // Mouse wheel zoom on timeline (Alt + Wheel or Ctrl + Wheel)
  const handleTimelineWheel = (e: React.WheelEvent) => {
    if (e.altKey || e.ctrlKey) {
      e.preventDefault();
      const step = pixelsPerSecond >= 140 ? 18 : 8;
      const delta = e.deltaY < 0 ? step : -step;
      handleZoomChange(pixelsPerSecond + delta);
    }
  };

  // Find all cut points across all clips and markers for Up/Down arrow boundary navigation & snapping
  const allCutPoints = useMemo(() => {
    const pointsSet = new Set<number>([0]);
    clips.forEach((c) => {
      pointsSet.add(Math.round(c.startTime * 100) / 100);
      pointsSet.add(Math.round((c.startTime + c.duration) * 100) / 100);
    });
    markers.forEach((m) => {
      pointsSet.add(Math.round(m.time * 100) / 100);
    });
    return Array.from(pointsSet).sort((a, b) => a - b);
  }, [clips, markers]);

  // Jump to previous edit cut point (Up Arrow)
  const jumpToPrevCut = useCallback(() => {
    const nowTime = currentTimeRef.current;
    const prevPoints = allCutPoints.filter((p) => p < nowTime - 0.05);
    if (prevPoints.length > 0) {
      onSeek(prevPoints[prevPoints.length - 1]);
    } else {
      onSeek(0);
    }
  }, [allCutPoints, onSeek]);

  // Jump to next edit cut point (Down Arrow)
  const jumpToNextCut = useCallback(() => {
    const nowTime = currentTimeRef.current;
    const nextPoints = allCutPoints.filter((p) => p > nowTime + 0.05);
    if (nextPoints.length > 0) {
      onSeek(nextPoints[0]);
    }
  }, [allCutPoints, onSeek]);

  // Keyboard shortcut handlers (CapCut Desktop standard: B, Q, W, Del, Ctrl+D, V, C, M, Up, Down, Home, End)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }

      const nowTime = currentTimeRef.current;

      // Drop Marker (M) or Jump to Next Marker (Shift+M)
      if (e.key.toLowerCase() === 'm' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.shiftKey) {
          e.preventDefault();
          const nextMarkers = markers.filter((m) => m.time > nowTime + 0.05).sort((a, b) => a.time - b.time);
          if (nextMarkers.length > 0) {
            onSeek(nextMarkers[0].time);
          }
        } else {
          e.preventDefault();
          if (onAddMarker) {
            onAddMarker(nowTime);
          }
        }
      }
      // Split at playhead (Ctrl+B or Cmd+B)
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        if (selectedClipId) {
          onSplitClip(selectedClipId, nowTime);
        } else {
          // If no clip selected, split top-most clip intersecting playhead
          const intersect = clips.find((c) => nowTime > c.startTime && nowTime < c.startTime + c.duration);
          if (intersect) onSplitClip(intersect.id, nowTime);
        }
      }
      // Duplicate clip (Ctrl+D or Cmd+D)
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        if (selectedClipId && onDuplicateClip) {
          onDuplicateClip(selectedClipId);
        }
      }
      // Delete (Delete or Backspace)
      else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedClipId) {
          e.preventDefault();
          onDeleteClip(selectedClipId);
        }
      }
      // Ripple delete left (Q)
      else if (e.key.toLowerCase() === 'q') {
        if (selectedClipId && onRippleDeleteLeft) {
          e.preventDefault();
          onRippleDeleteLeft(selectedClipId, nowTime);
        }
      }
      // Ripple delete right (W)
      else if (e.key.toLowerCase() === 'w') {
        if (selectedClipId && onRippleDeleteRight) {
          e.preventDefault();
          onRippleDeleteRight(selectedClipId, nowTime);
        }
      }
      // Toggle Selection / Razor mode (V or C)
      else if (e.key.toLowerCase() === 'c') {
        setIsRazorMode(true);
      } else if (e.key.toLowerCase() === 'v') {
        setIsRazorMode(false);
      }
      // Jump to previous / next cut (Up / Down)
      else if (e.key === 'ArrowUp') {
        e.preventDefault();
        jumpToPrevCut();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        jumpToNextCut();
      }
      // Home / End
      else if (e.key === 'Home') {
        e.preventDefault();
        onSeek(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        onSeek(duration);
      }
      // Zoom to Fit (Shift+Z)
      else if (e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleZoomToFit();
      }
      // Zoom in (= or +)
      else if ((e.key === '=' || e.key === '+') && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        handleZoomChange(pixelsPerSecond + (pixelsPerSecond >= 140 ? 25 : 12));
      }
      // Zoom out (-)
      else if (e.key === '-' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        handleZoomChange(pixelsPerSecond - (pixelsPerSecond >= 140 ? 25 : 12));
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    selectedClipId,
    duration,
    clips,
    markers,
    onAddMarker,
    onSplitClip,
    onDeleteClip,
    onDuplicateClip,
    onRippleDeleteLeft,
    onRippleDeleteRight,
    jumpToPrevCut,
    jumpToNextCut,
    onSeek,
    handleZoomToFit,
    handleZoomChange,
    pixelsPerSecond,
  ]);

  // Safe helper to extract clientX and clientY from Touch, Pointer, or Mouse events
  const getTimelineCoords = (
    ev: React.PointerEvent | React.MouseEvent | React.TouchEvent | PointerEvent | MouseEvent | TouchEvent
  ): { clientX: number; clientY: number } => {
    if ('touches' in ev && ev.touches && ev.touches.length > 0) {
      return { clientX: ev.touches[0].clientX, clientY: ev.touches[0].clientY };
    }
    if ('changedTouches' in ev && ev.changedTouches && ev.changedTouches.length > 0) {
      return { clientX: ev.changedTouches[0].clientX, clientY: ev.changedTouches[0].clientY };
    }
    const me = ev as MouseEvent;
    return { clientX: me.clientX ?? 0, clientY: me.clientY ?? 0 };
  };

  // Handle seeking by clicking or dragging on ruler (Unified Pointer & Touch)
  const handleRulerPointerDown = (e: React.PointerEvent | React.MouseEvent | React.TouchEvent) => {
    if (!tracksContentRef.current) return;
    const rect = tracksContentRef.current.getBoundingClientRect();
    const scrollLeft = tracksContentRef.current.scrollLeft;

    if ('pointerId' in e && (e.currentTarget as HTMLElement).setPointerCapture) {
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {}
    }

    const calcTime = (clientX: number) => {
      const offsetX = clientX - rect.left + scrollLeft;
      return Math.max(0, Math.min(duration + 10, offsetX / pixelsPerSecond));
    };

    const initialCoords = getTimelineCoords(e);
    onSeek(calcTime(initialCoords.clientX));

    const onPointerMove = (moveEvent: PointerEvent | MouseEvent | TouchEvent) => {
      if ('cancelable' in moveEvent && moveEvent.cancelable && 'touches' in moveEvent) {
        moveEvent.preventDefault();
      }
      const coords = getTimelineCoords(moveEvent);
      onSeek(calcTime(coords.clientX));
    };

    const onPointerUp = () => {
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

  // Direct dragging of the playhead flag (Touch & Mouse)
  const handlePlayheadPointerDown = (e: React.PointerEvent | React.MouseEvent | React.TouchEvent) => {
    e.stopPropagation();
    handleRulerPointerDown(e);
  };

  // Clicking/tapping an empty track lane seeks to that position and clears selection
  const handleTrackBackgroundPointerDown = (e: React.PointerEvent | React.MouseEvent | React.TouchEvent) => {
    // Only proceed if clicking directly on the empty track lane background, never when bubbling from a clip or handle
    if (e.target !== e.currentTarget) {
      const targetEl = e.target as HTMLElement | null;
      if (!targetEl || !targetEl.classList.contains('track-background-area')) {
        return;
      }
    }

    if (!tracksContentRef.current) return;
    const rect = tracksContentRef.current.getBoundingClientRect();
    const scrollLeft = tracksContentRef.current.scrollLeft;
    const coords = getTimelineCoords(e);
    const clickX = coords.clientX - rect.left + scrollLeft;
    const timeAtClick = Math.max(0, clickX / pixelsPerSecond);

    // If razor mode is active, do not deselect
    if (isRazorMode) return;

    onSelectClip(null);
    onSeek(timeAtClick);
  };

  // Mouse move over timeline canvas for Razor preview guide
  const handleTracksMouseMove = (e: React.MouseEvent) => {
    if (!isRazorMode || !tracksContentRef.current) {
      if (razorHoverTime !== null) setRazorHoverTime(null);
      return;
    }
    const rect = tracksContentRef.current.getBoundingClientRect();
    const scrollLeft = tracksContentRef.current.scrollLeft;
    const clickX = e.clientX - rect.left + scrollLeft;
    setRazorHoverTime(Math.max(0, clickX / pixelsPerSecond));
  };

  // Dragging a clip horizontally along timeline (Touch & Mouse unified)
  const handleClipPointerDown = (
    e: React.PointerEvent | React.MouseEvent | React.TouchEvent,
    clip: TimelineClip
  ) => {
    e.stopPropagation();

    const startCoords = getTimelineCoords(e);

    // If razor mode is active, clicking splits the clip instead of dragging!
    if (isRazorMode) {
      if (!tracksContentRef.current) return;
      const rect = tracksContentRef.current.getBoundingClientRect();
      const scrollLeft = tracksContentRef.current.scrollLeft;
      const clickX = startCoords.clientX - rect.left + scrollLeft;
      const splitTime = Math.max(0, clickX / pixelsPerSecond);
      onSplitClip(clip.id, splitTime);
      return;
    }

    if ('pointerId' in e && (e.currentTarget as HTMLElement).setPointerCapture) {
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {}
    }

    // Always select the clip immediately without altering the playhead position
    onSelectClip(clip.id);

    const startX = startCoords.clientX;
    const startY = startCoords.clientY;
    const initialStartTime = clip.startTime;
    let hasDragged = false;
    let latestStartTime = initialStartTime;

    const onPointerMove = (moveEvent: PointerEvent | MouseEvent | TouchEvent) => {
      if ('cancelable' in moveEvent && moveEvent.cancelable && 'touches' in moveEvent) {
        moveEvent.preventDefault();
      }
      const currentCoords = getTimelineCoords(moveEvent);
      const deltaX = currentCoords.clientX - startX;
      const deltaY = currentCoords.clientY - startY;

      // Drag threshold detection: ignore micro-movements (< 4px) to keep clicks clean
      if (!hasDragged && Math.hypot(deltaX, deltaY) < 4) {
        return;
      }
      hasDragged = true;

      let newStartTime = Math.max(0, initialStartTime + deltaX / pixelsPerSecond);
      let snappedPoint: number | null = null;

      // Snap engine: snap to 0, playhead, or neighboring clip boundaries
      if (isSnapping) {
        if (Math.abs(newStartTime) < 0.2) {
          newStartTime = 0;
          snappedPoint = 0;
        } else if (Math.abs(newStartTime - currentTime) < 0.25) {
          newStartTime = currentTime;
          snappedPoint = currentTime;
        } else if (Math.abs(newStartTime + clip.duration - currentTime) < 0.25) {
          newStartTime = currentTime - clip.duration;
          snappedPoint = currentTime;
        } else {
          for (const other of clips) {
            if (other.id === clip.id) continue;
            const otherEnd = other.startTime + other.duration;
            if (Math.abs(newStartTime - otherEnd) < 0.25) {
              newStartTime = otherEnd;
              snappedPoint = otherEnd;
              break;
            }
            if (Math.abs(newStartTime - other.startTime) < 0.25) {
              newStartTime = other.startTime;
              snappedPoint = other.startTime;
              break;
            }
            if (Math.abs(newStartTime + clip.duration - other.startTime) < 0.25) {
              newStartTime = other.startTime - clip.duration;
              snappedPoint = other.startTime;
              break;
            }
          }
        }
      }

      setActiveSnapLine(snappedPoint);
      const roundedStartTime = Math.round(newStartTime * 100) / 100;
      latestStartTime = roundedStartTime;
      // Real-time smooth drag without flooding undo history on each move frame
      onUpdateClip(clip.id, { startTime: roundedStartTime }, false);

      setActiveTooltip({
        text: `${formatTimecode(roundedStartTime)} (${clip.name})`,
        x: currentCoords.clientX,
        y: currentCoords.clientY - 42,
      });
    };

    const onPointerUp = () => {
      setActiveSnapLine(null);
      setActiveTooltip(null);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('mousemove', onPointerMove);
      window.removeEventListener('mouseup', onPointerUp);
      window.removeEventListener('touchmove', onPointerMove);
      window.removeEventListener('touchend', onPointerUp);
      window.removeEventListener('touchcancel', onPointerUp);

      // Commit final position to history once when dragging finishes
      if (hasDragged) {
        onUpdateClip(clip.id, { startTime: latestStartTime }, true);
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('mousemove', onPointerMove);
    window.addEventListener('mouseup', onPointerUp);
    window.addEventListener('touchmove', onPointerMove, { passive: false });
    window.addEventListener('touchend', onPointerUp);
    window.addEventListener('touchcancel', onPointerUp);
  };

  // Trimming clip from left or right edge without disrupting playhead position
  const handleTrimPointerDown = (
    e: React.PointerEvent | React.MouseEvent | React.TouchEvent,
    clip: TimelineClip,
    edge: 'left' | 'right'
  ) => {
    e.stopPropagation();
    onSelectClip(clip.id);

    if ('pointerId' in e && (e.currentTarget as HTMLElement).setPointerCapture) {
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {}
    }

    const startCoords = getTimelineCoords(e);
    const startX = startCoords.clientX;
    const initialStart = clip.startTime;
    const initialDuration = clip.duration;
    const initialTrimStart = clip.trimStart;

    let latestUpdates: Partial<TimelineClip> = {};
    let hasTrimmed = false;

    const onPointerMove = (moveEvent: PointerEvent | MouseEvent | TouchEvent) => {
      if ('cancelable' in moveEvent && moveEvent.cancelable && 'touches' in moveEvent) {
        moveEvent.preventDefault();
      }
      const coords = getTimelineCoords(moveEvent);
      const deltaSeconds = (coords.clientX - startX) / pixelsPerSecond;

      if (edge === 'left') {
        const maxDelta = initialDuration - 0.2;
        const clampedDelta = Math.min(maxDelta, deltaSeconds);

        const newStartTime = Math.max(0, initialStart + clampedDelta);
        const newDuration = Math.max(0.2, initialDuration - clampedDelta);
        const newTrimStart = Math.max(0, initialTrimStart + clampedDelta);

        const roundedStart = Math.round(newStartTime * 100) / 100;
        const roundedDuration = Math.round(newDuration * 100) / 100;

        hasTrimmed = true;
        latestUpdates = {
          startTime: roundedStart,
          duration: roundedDuration,
          trimStart: Math.round(newTrimStart * 100) / 100,
        };

        onUpdateClip(clip.id, latestUpdates, false);

        setActiveTooltip({
          text: `Trim In: ${formatTimecode(roundedStart)} | Dur: ${roundedDuration.toFixed(2)}s`,
          x: coords.clientX,
          y: coords.clientY - 42,
        });
      } else {
        const newDuration = Math.max(0.2, initialDuration + deltaSeconds);
        const roundedDuration = Math.round(newDuration * 100) / 100;

        hasTrimmed = true;
        latestUpdates = {
          duration: roundedDuration,
        };

        onUpdateClip(clip.id, latestUpdates, false);

        setActiveTooltip({
          text: `Trim End: Dur ${roundedDuration.toFixed(2)}s (${deltaSeconds >= 0 ? '+' : ''}${deltaSeconds.toFixed(2)}s)`,
          x: coords.clientX,
          y: coords.clientY - 42,
        });
      }
    };

    const onPointerUp = () => {
      setActiveTooltip(null);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('mousemove', onPointerMove);
      window.removeEventListener('mouseup', onPointerUp);
      window.removeEventListener('touchmove', onPointerMove);
      window.removeEventListener('touchend', onPointerUp);
      window.removeEventListener('touchcancel', onPointerUp);

      // Commit final trim to history on release
      if (hasTrimmed) {
        onUpdateClip(clip.id, latestUpdates, true);
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('mousemove', onPointerMove);
    window.addEventListener('mouseup', onPointerUp);
    window.addEventListener('touchmove', onPointerMove, { passive: false });
    window.addEventListener('touchend', onPointerUp);
    window.addEventListener('touchcancel', onPointerUp);
  };

  // Right-click context menu handler on clips
  const handleClipContextMenu = (e: React.MouseEvent, clip: TimelineClip) => {
    e.preventDefault();
    e.stopPropagation();
    onSelectClip(clip.id);
    setContextMenu({
      x: Math.min(e.clientX, window.innerWidth - 180),
      y: Math.min(e.clientY, window.innerHeight - 200),
      clip,
    });
  };

  // CapCut exact ruler intervals based on zoom level
  const rulerInterval = useMemo(() => {
    if (pixelsPerSecond >= 200) return 1; // 1s major interval (with frame sub-ticks 5f, 10f, 15f...)
    if (pixelsPerSecond >= 120) return 1; // 1s major interval
    if (pixelsPerSecond >= 65) return 2;  // every 2s
    if (pixelsPerSecond >= 35) return 5;  // every 5s
    return 10; // every 10s (standard CapCut desktop |00:00 |00:10 |00:20)
  }, [pixelsPerSecond]);

  const totalRulerSteps = Math.ceil((Math.max(duration, 90) + 15) / rulerInterval) + 1;

  return (
    <div
      ref={timelineContainerRef}
      id="capcut-desktop-timeline-engine"
      onWheel={handleTimelineWheel}
      style={{ height: `${timelineHeight}px` }}
      className="bg-[#141414] border-t border-[#262626] flex flex-col select-none relative shrink-0 font-['Plus_Jakarta_Sans',sans-serif] transition-[height] duration-75"
    >
      {/* Top border drag handle to resize timeline height */}
      <div
        onPointerDown={handleTimelineResizePointerDown}
        className="absolute -top-1.5 left-0 right-0 h-3 cursor-row-resize z-40 hover:bg-[#00d2c4]/40 active:bg-[#00d2c4] transition-colors group flex items-center justify-center touch-none"
        title="Drag up or down to resize timeline height"
      >
        <div className="w-14 h-1 rounded-full bg-[#444] group-hover:bg-[#00d2c4] group-hover:w-20 transition-all shadow-xs" />
      </div>

      {/* 1. CAPCUT SIGNATURE TOOLBAR (1:1 with Desktop Editor Screenshot) */}
      <div
        id="capcut-timeline-toolbar"
        className="h-[42px] sm:h-[38px] bg-[#1a1a1a] border-b border-[#262626] px-2 sm:px-3 flex items-center justify-between text-[#888] shrink-0 z-30 overflow-x-auto no-scrollbar gap-2"
      >
        {/* Left Tool Group (Selection, Undo, Redo, Split, Trim Left, Trim Right, Delete, Keyframe, Crop, Reverse) */}
        <div className="flex items-center space-x-1 sm:space-x-1.5">
          {/* Add / Import media to timeline (+) */}
          <button
            id="timeline-btn-add"
            title="Add Media to Timeline"
            className="p-1.5 rounded hover:bg-[#282828] text-[#ccc] hover:text-white transition-colors"
          >
            <Plus className="w-4 h-4 text-[#00d2c4]" />
          </button>

          {/* Selection Tool (V) with small dropdown arrow */}
          <button
            id="timeline-btn-select-v"
            onClick={() => setIsRazorMode(false)}
            title="Selection Tool (V)"
            className={`flex items-center space-x-0.5 px-1.5 py-1 rounded transition-colors ${
              !isRazorMode
                ? 'bg-[#282828] text-[#00d2c4] font-semibold'
                : 'text-[#888] hover:text-white hover:bg-[#242424]'
            }`}
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 16 16" fill="currentColor">
              <path d="M3 2l9 7-4.5.5 2.5 4.5-2 1-2.5-4.5L3 13V2z" />
            </svg>
            <span className="text-[9px] text-[#666]">▼</span>
          </button>

          <div className="h-4 w-px bg-[#2a2a2a] mx-0.5" />

          {/* Undo (Ctrl+Z) */}
          <button
            id="timeline-btn-undo"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            className="p-1.5 rounded hover:bg-[#282828] disabled:opacity-30 disabled:hover:bg-transparent text-[#aaa] hover:text-white transition-colors"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>

          {/* Redo (Ctrl+Y) */}
          <button
            id="timeline-btn-redo"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (Ctrl+Y)"
            className="p-1.5 rounded hover:bg-[#282828] disabled:opacity-30 disabled:hover:bg-transparent text-[#aaa] hover:text-white transition-colors"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          {/* Split at playhead (Ctrl+B) - CapCut exact ][ icon */}
          <button
            id="timeline-btn-split"
            onClick={() => {
              if (selectedClipId) {
                onSplitClip(selectedClipId, currentTime);
              }
            }}
            disabled={!selectedClipId}
            title="Split at Playhead (Ctrl+B)"
            className="p-1.5 rounded hover:bg-[#282828] disabled:opacity-30 text-[#ccc] hover:text-white transition-colors cursor-pointer"
          >
            <svg className="w-4 h-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M4 3H2v10h2M12 3h2v10h-2M8 1v14" />
            </svg>
          </button>

          {/* Delete Left / Ripple Delete Left (Q) - CapCut exact [| icon */}
          <button
            id="timeline-btn-ripple-left"
            onClick={() => {
              if (selectedClipId && onRippleDeleteLeft) {
                onRippleDeleteLeft(selectedClipId, currentTime);
              }
            }}
            disabled={!selectedClipId}
            title="Ripple Delete to the Left (Q)"
            className="p-1.5 rounded hover:bg-[#282828] disabled:opacity-30 text-[#ccc] hover:text-white transition-colors cursor-pointer"
          >
            <svg className="w-4 h-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M4 3H2v10h2M8 1v14M11 8l-3-3m3 3l-3 3" />
            </svg>
          </button>

          {/* Delete Right / Ripple Delete Right (W) - CapCut exact |] icon */}
          <button
            id="timeline-btn-ripple-right"
            onClick={() => {
              if (selectedClipId && onRippleDeleteRight) {
                onRippleDeleteRight(selectedClipId, currentTime);
              }
            }}
            disabled={!selectedClipId}
            title="Ripple Delete to the Right (W)"
            className="p-1.5 rounded hover:bg-[#282828] disabled:opacity-30 text-[#ccc] hover:text-white transition-colors cursor-pointer"
          >
            <svg className="w-4 h-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M12 3h2v10h-2M8 1v14M5 8l3-3m-3 3l3 3" />
            </svg>
          </button>

          {/* Delete Clip (Del / Backspace) */}
          <button
            id="timeline-btn-delete"
            onClick={() => {
              if (selectedClipId) onDeleteClip(selectedClipId);
            }}
            disabled={!selectedClipId}
            title={selectedClipId ? "Delete Selected Clip (Delete / Backspace)" : "Select a clip to delete"}
            className="p-1.5 rounded hover:bg-[#282828] disabled:opacity-30 text-[#aaa] hover:text-[#ff4d4f] transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          {/* Clear Entire Timeline */}
          {onClearTimeline && (
            <button
              id="timeline-btn-clear-all"
              onClick={onClearTimeline}
              disabled={clips.length === 0}
              title="Clear Timeline (Remove all clips to start fresh)"
              className="px-2 py-1 rounded bg-[#201717] hover:bg-[#2f1919] disabled:opacity-25 disabled:bg-transparent text-[#aaa] hover:text-[#ff6b6b] border border-[#382020] hover:border-[#ff5252]/40 text-[11px] font-medium transition-all flex items-center space-x-1 cursor-pointer"
            >
              <Eraser className="w-3.5 h-3.5 text-[#ff6b6b]" />
              <span className="hidden sm:inline">Clear Timeline</span>
            </button>
          )}

          {/* Add Marker (M) */}
          <button
            id="timeline-btn-marker"
            type="button"
            onClick={() => {
              if (onAddMarker) onAddMarker(currentTime);
            }}
            title="Add Timeline Marker at Playhead (M)"
            className="p-1.5 rounded hover:bg-[#282828] text-[#aaa] hover:text-[#00d2ff] transition-colors cursor-pointer flex items-center space-x-1"
          >
            <Flag className="w-3.5 h-3.5 text-cyan-400" />
            <span className="text-[10px] hidden md:inline text-cyan-400 font-semibold">Marker</span>
          </button>

          {/* Keyframe Diamond */}
          <button
            id="timeline-btn-keyframe"
            onClick={handleTogglePlayheadKeyframe}
            disabled={!selectedClip}
            title={
              selectedClip
                ? existingKeyframeNearPlayhead
                  ? 'Remove Keyframe at Playhead'
                  : 'Add Keyframe at Playhead'
                : 'Select a clip to add keyframe'
            }
            className={`p-1.5 rounded transition-all flex items-center justify-center ${
              !selectedClip
                ? 'opacity-30 cursor-not-allowed text-[#666]'
                : existingKeyframeNearPlayhead
                ? 'bg-[#ffe600]/20 text-[#ffe600] hover:bg-[#ffe600]/30 shadow-[0_0_8px_rgba(255,230,0,0.3)]'
                : 'text-[#888] hover:text-[#00d2c4] hover:bg-[#282828]'
            }`}
          >
            <Diamond className={`w-3.5 h-3.5 ${existingKeyframeNearPlayhead ? 'fill-current' : ''}`} />
          </button>

          {/* Crop Tool */}
          <button
            id="timeline-btn-crop"
            title="Crop (C)"
            className="p-1.5 rounded hover:bg-[#282828] text-[#888] hover:text-white transition-colors"
          >
            <Crop className="w-3.5 h-3.5" />
          </button>

          {/* Reverse Clip Tool */}
          <button
            id="timeline-btn-reverse"
            title="Reverse Clip"
            className="p-1.5 rounded hover:bg-[#282828] text-[#888] hover:text-white transition-colors hidden sm:inline-flex"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Right Tool Group (Voiceover Record, Snapping, Magnet, Auto-ripple, Link, Razor, Fit, Zoom Slider) */}
        <div className="flex items-center space-x-2">
          {/* Record Voiceover (Microphone) */}
          <button
            id="timeline-btn-mic"
            title="Record Voiceover"
            className="p-1.5 rounded text-[#888] hover:text-white hover:bg-[#282828] transition-colors"
          >
            <Mic className="w-3.5 h-3.5 text-[#00d2c4]" />
          </button>

          <div className="h-4 w-px bg-[#2a2a2a]" />

          {/* Auto Snapping toggle (CapCut signature cyan bars) */}
          <button
            id="timeline-btn-snapping"
            onClick={() => setIsSnapping(!isSnapping)}
            title={isSnapping ? 'Snapping: Enabled (N)' : 'Snapping: Disabled (N)'}
            className={`p-1.5 rounded transition-colors ${
              isSnapping ? 'text-[#00d2c4] bg-[#00d2c4]/15' : 'text-[#666] hover:text-white'
            }`}
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 16 16" fill="currentColor">
              <rect x="2" y="3" width="3" height="10" rx="0.5" />
              <rect x="11" y="3" width="3" height="10" rx="0.5" />
              <circle cx="8" cy="8" r="1.5" />
            </svg>
          </button>

          {/* Main Track Magnet toggle */}
          <button
            id="timeline-btn-magnet"
            onClick={() => setIsMainMagnet(!isMainMagnet)}
            title={isMainMagnet ? 'Main Track Magnet: Enabled' : 'Main Track Magnet: Disabled'}
            className={`p-1.5 rounded transition-colors ${
              isMainMagnet ? 'text-[#00d2c4] bg-[#00d2c4]/15' : 'text-[#666] hover:text-white'
            }`}
          >
            <Magnet className="w-3.5 h-3.5" />
          </button>

          {/* Auto Ripple editing toggle */}
          <button
            id="timeline-btn-ripple"
            onClick={() => setIsAutoRipple(!isAutoRipple)}
            title={isAutoRipple ? 'Auto Ripple: Enabled' : 'Auto Ripple: Disabled'}
            className={`p-1.5 rounded transition-colors ${
              isAutoRipple ? 'text-[#00d2c4] bg-[#00d2c4]/15' : 'text-[#666] hover:text-white'
            }`}
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M1 8h14M5 4l-4 4 4 4M11 4l4 4-4 4" />
            </svg>
          </button>

          {/* Link / Group Clips toggle */}
          <button
            id="timeline-btn-link"
            onClick={() => setIsLinkClips(!isLinkClips)}
            title={isLinkClips ? 'Link Clips: Enabled' : 'Link Clips: Disabled'}
            className={`p-1.5 rounded transition-colors ${
              isLinkClips ? 'text-[#00d2c4] bg-[#00d2c4]/15' : 'text-[#666] hover:text-white'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
          </button>

          {/* Razor Tool (C) */}
          <button
            id="timeline-btn-razor"
            onClick={() => setIsRazorMode(!isRazorMode)}
            title={isRazorMode ? 'Razor Mode Active (Click clip to split)' : 'Razor Tool (C)'}
            className={`p-1.5 rounded transition-colors ${
              isRazorMode ? 'text-[#00d2c4] bg-[#00d2c4]/20 ring-1 ring-[#00d2c4]' : 'text-[#666] hover:text-white'
            }`}
          >
            <Scissors className="w-3.5 h-3.5" />
          </button>

          {/* Fit to Timeline [↔] */}
          <button
            id="timeline-btn-zoom-fit"
            onClick={handleZoomToFit}
            title="Zoom to Fit Timeline"
            className="p-1.5 rounded text-[#888] hover:text-white hover:bg-[#282828] transition-colors cursor-pointer"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M2 3v10M14 3v10M5 8h6M7 6l-2 2 2 2M9 6l2 2-2 2" />
            </svg>
          </button>

          {/* Timeline Zoom Slider Controls (- [===O===] + with frame-level resolution) */}
          <div className="flex items-center space-x-1.5 pl-1 relative">
            {/* Zoom Out Button */}
            <button
              id="timeline-btn-zoom-out"
              onClick={() => handleZoomChange(pixelsPerSecond - (pixelsPerSecond >= 140 ? 25 : 12))}
              title="Zoom Out (Alt/Ctrl + Wheel Down)"
              className="text-[#777] hover:text-[#00d2c4] p-1 rounded hover:bg-[#252525] transition-colors cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>

            {/* Precision Zoom Slider */}
            <div className="flex items-center group relative">
              <input
                id="timeline-zoom-slider"
                type="range"
                min="15"
                max="360"
                step="1"
                value={pixelsPerSecond}
                onChange={(e) => handleZoomChange(parseInt(e.target.value, 10))}
                style={{
                  background: `linear-gradient(to right, #00d2c4 0%, #00d2c4 ${Math.min(
                    100,
                    Math.max(0, ((pixelsPerSecond - 15) / (360 - 15)) * 100)
                  )}%, #333333 ${Math.min(
                    100,
                    Math.max(0, ((pixelsPerSecond - 15) / (360 - 15)) * 100)
                  )}%, #333333 100%)`,
                }}
                title={`Timeline Zoom: ${Math.round((pixelsPerSecond / 36) * 100)}% (${pixelsPerSecond} px/s)${
                  pixelsPerSecond >= 220 ? ' • Frame Precision Active (1f ≈ 12px)' : ''
                }`}
                className="w-16 xs:w-20 sm:w-28 h-1.5 rounded-full appearance-none cursor-pointer accent-[#00d2c4] transition-all focus:outline-hidden hover:h-2"
              />
            </div>

            {/* Zoom In Button */}
            <button
              id="timeline-btn-zoom-in"
              onClick={() => handleZoomChange(pixelsPerSecond + (pixelsPerSecond >= 140 ? 25 : 12))}
              title="Zoom In (Alt/Ctrl + Wheel Up)"
              className="text-[#777] hover:text-[#00d2c4] p-1 rounded hover:bg-[#252525] transition-colors cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>

            {/* Zoom Preset / Percentage Badge */}
            <div className="relative">
              <button
                id="timeline-btn-zoom-percent"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsZoomMenuOpen((prev) => !prev);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  handleZoomChange(36); // Reset to 100%
                }}
                title="Click for Zoom Presets, Double-click to reset to 100%"
                className={`px-1.5 py-0.5 rounded text-[10px] font-mono transition-all flex items-center space-x-1 cursor-pointer border ${
                  pixelsPerSecond >= 220
                    ? 'bg-[#00d2c4]/15 text-[#00d2c4] border-[#00d2c4]/40 hover:bg-[#00d2c4]/25 shadow-xs'
                    : 'bg-[#222] text-[#aaa] hover:text-white border-[#333] hover:bg-[#2a2a2a]'
                }`}
              >
                <span>{Math.round((pixelsPerSecond / 36) * 100)}%</span>
                {pixelsPerSecond >= 220 && (
                  <span className="text-[8px] bg-[#00d2c4]/25 px-1 py-0.2 rounded font-sans uppercase font-bold text-[#38efdf] hidden md:inline">
                    Frame
                  </span>
                )}
              </button>

              {/* Zoom Presets Popover Menu */}
              {isZoomMenuOpen && (
                <div
                  className="absolute right-0 bottom-full mb-1.5 w-44 bg-[#1e1e1e] border border-[#333] rounded shadow-2xl py-1 z-50 text-[11px] font-mono text-[#ccc]"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="px-2.5 py-1 text-[9px] font-sans font-semibold tracking-wider text-[#666] border-b border-[#282828] uppercase">
                    Timeline Zoom
                  </div>
                  <button
                    onClick={() => {
                      handleZoomToFit();
                      setIsZoomMenuOpen(false);
                    }}
                    className="w-full px-2.5 py-1 text-left hover:bg-[#2a2a2a] hover:text-[#00d2c4] flex items-center justify-between transition-colors"
                  >
                    <span>Fit to Project</span>
                    <span className="text-[9px] text-[#666]">Fit</span>
                  </button>
                  <button
                    onClick={() => {
                      handleZoomChange(18);
                      setIsZoomMenuOpen(false);
                    }}
                    className="w-full px-2.5 py-1 text-left hover:bg-[#2a2a2a] hover:text-[#00d2c4] flex items-center justify-between transition-colors"
                  >
                    <span>50% (Overview)</span>
                    <span className="text-[9px] text-[#666]">18 px/s</span>
                  </button>
                  <button
                    onClick={() => {
                      handleZoomChange(36);
                      setIsZoomMenuOpen(false);
                    }}
                    className="w-full px-2.5 py-1 text-left hover:bg-[#2a2a2a] hover:text-[#00d2c4] flex items-center justify-between transition-colors font-medium text-white"
                  >
                    <span>100% (Default)</span>
                    <span className="text-[9px] text-[#666]">36 px/s</span>
                  </button>
                  <button
                    onClick={() => {
                      handleZoomChange(72);
                      setIsZoomMenuOpen(false);
                    }}
                    className="w-full px-2.5 py-1 text-left hover:bg-[#2a2a2a] hover:text-[#00d2c4] flex items-center justify-between transition-colors"
                  >
                    <span>200% (Medium)</span>
                    <span className="text-[9px] text-[#666]">72 px/s</span>
                  </button>
                  <button
                    onClick={() => {
                      handleZoomChange(180);
                      setIsZoomMenuOpen(false);
                    }}
                    className="w-full px-2.5 py-1 text-left hover:bg-[#2a2a2a] hover:text-[#00d2c4] flex items-center justify-between transition-colors"
                  >
                    <span>500% (Detailed)</span>
                    <span className="text-[9px] text-[#666]">180 px/s</span>
                  </button>
                  <button
                    onClick={() => {
                      handleZoomChange(360);
                      setIsZoomMenuOpen(false);
                    }}
                    className="w-full px-2.5 py-1 text-left hover:bg-[#2a2a2a] hover:text-[#00d2c4] flex items-center justify-between transition-colors text-[#00d2c4] font-semibold border-t border-[#282828]"
                  >
                    <span>1000% (Frame-Level)</span>
                    <span className="text-[9px] bg-[#00d2c4]/20 px-1 rounded text-[#00e5d4]">30fps</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="h-4 w-px bg-[#2a2a2a] mx-0.5" />

          {/* Timeline Height Presets Toggle (Compact, Standard, Expanded) */}
          <button
            id="timeline-btn-height-toggle"
            type="button"
            onClick={() => {
              setTimelineHeight((prev) => {
                if (prev < 270) return 330;
                if (prev < 400) return 460;
                return 230;
              });
            }}
            title={`Timeline Height: ${timelineHeight}px (Click to cycle Compact, Standard, Expanded)`}
            className="px-1.5 py-1 rounded bg-[#242424] hover:bg-[#303030] text-[#aaa] hover:text-white border border-[#333] transition-all flex items-center space-x-1 cursor-pointer shrink-0"
          >
            {timelineHeight >= 420 ? (
              <Minimize2 className="w-3 h-3 text-[#00d2c4]" />
            ) : (
              <Maximize2 className="w-3 h-3" />
            )}
            <span className="text-[10px] font-mono text-[#ccc]">
              {timelineHeight >= 420 ? 'Full' : timelineHeight >= 300 ? 'Mid' : 'Mini'}
            </span>
          </button>
        </div>
      </div>

      {/* 2. TRACKS CONTAINER (Left: Track Headers, Right: Ruler & Track Lanes) */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* LEFT COLUMN: Track Headers Stack (Width ~180px desktop, compact on mobile) */}
        <div className="w-28 xs:w-36 sm:w-48 bg-[#191919] border-r border-[#242424] flex flex-col shrink-0 z-20 shadow-md">
          {/* Top-left corner above track headers (aligns with ruler) */}
          <div className="h-7 sm:h-6 bg-[#1e1e1e] border-b border-[#242424] px-2 flex items-center justify-between text-[10px] text-[#555] font-mono shrink-0">
            <span className="font-semibold tracking-wider text-[#777]">TRACKS</span>
            <span className="bg-[#282828] text-[#888] px-1 rounded text-[9px]">{tracks.length}</span>
          </div>

          {/* Track Headers List - with synchronized vertical scroll */}
          <div
            ref={trackHeadersRef}
            onScroll={handleTrackHeadersScroll}
            className="flex-1 overflow-y-auto no-scrollbar scroll-smooth pb-6"
          >
            {tracks.map((track, trackIndex) => {
              const isVideoTrack = track.type === 'video' || track.id === 'track-video';
              const isOverlayTrack = track.type === 'overlay' || track.id === 'track-overlay';
              const isTextTrack = track.type === 'text' || track.id === 'track-text';
              const isAudioTrack = track.type === 'audio' || track.id.startsWith('track-audio');

              return (
                <div
                  key={track.id}
                  style={{ height: `${track.height}px` }}
                  className="px-1.5 sm:px-2 border-b border-[#222] flex items-center justify-between hover:bg-[#202020] transition-colors group relative"
                >
                  {/* Left: Reorder controls + Badge/Label */}
                  <div className="flex items-center space-x-1 sm:space-x-1.5 min-w-0">
                    {/* Track Reorder Up/Down arrows */}
                    {onReorderTrack && (
                      <div className="flex flex-col -space-y-1 shrink-0 opacity-70 group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={() => onReorderTrack(track.id, 'up')}
                          disabled={trackIndex === 0}
                          title="Move Track Up"
                          className="p-0.5 hover:text-[#00d2c4] disabled:opacity-15 text-[#777] transition-colors cursor-pointer"
                        >
                          <ChevronUp className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onReorderTrack(track.id, 'down')}
                          disabled={trackIndex === tracks.length - 1}
                          title="Move Track Down"
                          className="p-0.5 hover:text-[#00d2c4] disabled:opacity-15 text-[#777] transition-colors cursor-pointer"
                        >
                          <ChevronDown className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                        </button>
                      </div>
                    )}

                    {isVideoTrack ? (
                      /* CapCut Signature COVER Button */
                      <button
                        id="timeline-track-cover-btn"
                        onClick={() => setIsCoverOpen(true)}
                        title="Set Video Cover"
                        className="flex items-center space-x-1 px-1.5 py-0.5 rounded bg-[#2a2a2a] hover:bg-[#333] border border-[#383838] text-[10px] font-semibold text-[#ccc] hover:text-white transition-all shadow-xs cursor-pointer shrink-0"
                      >
                        <Pencil className="w-2.5 h-2.5 text-[#00d2c4]" />
                        <span>Cover</span>
                      </button>
                    ) : isOverlayTrack ? (
                      /* Overlay track badge */
                      <div className="flex items-center space-x-1 px-1.5 py-0.5 rounded bg-[#ec4899]/15 border border-[#ec4899]/30 text-[9px] text-[#f472b6] font-semibold truncate">
                        <span>🖼️ Overlay</span>
                      </div>
                    ) : isTextTrack ? (
                      /* Text track 'TI' icon */
                      <div className="w-5 h-5 rounded bg-[#9e352b]/40 border border-[#9e352b]/80 flex items-center justify-center shrink-0">
                        <span className="text-[10px] font-bold text-white font-serif">TI</span>
                      </div>
                    ) : (
                      /* Audio track role icon & label */
                      <div className="flex items-center space-x-1 min-w-0">
                        {track.audioRole === 'voice' || track.id === 'track-audio-voice' ? (
                          <div className="flex items-center space-x-1 px-1.5 py-0.5 rounded bg-[#00d2ff]/15 border border-[#00d2ff]/30 text-[9px] text-[#00d2ff] font-semibold truncate">
                            <span>🎙️ Voice</span>
                          </div>
                        ) : track.audioRole === 'bgm' || track.id.startsWith('track-audio-bgm') ? (
                          <div className="flex items-center space-x-1 px-1.5 py-0.5 rounded bg-[#8b5cf6]/15 border border-[#8b5cf6]/30 text-[9px] text-[#c084fc] font-semibold truncate">
                            <span>🎵 BGM</span>
                            {track.autoDucking?.enabled && (
                              <span className="text-[8px] font-mono text-[#38bdf8] bg-black/50 px-1 py-0.2 rounded border border-[#38bdf8]/30 hidden sm:inline" title="Auto-Ducking Active">
                                {track.autoDucking.depthDb}dB
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="flex items-center space-x-1 px-1.5 py-0.5 rounded bg-[#f59e0b]/15 border border-[#f59e0b]/30 text-[9px] text-[#fbbf24] font-semibold truncate">
                            <span>⚡ SFX</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Right: Track Action Icons (Play/Film, Lock, Eye/Mute, More) */}
                  <div className="flex items-center space-x-0.5 sm:space-x-1 text-[#666] shrink-0">
                    {isVideoTrack && (
                      <span className="p-0.5 text-[#777] text-[10px] hidden xs:inline">▶</span>
                    )}

                    {/* Lock */}
                    <button
                      onClick={() => onToggleTrackLock(track.id)}
                      title={track.isLocked ? 'Unlock Track' : 'Lock Track'}
                      className="p-1 min-w-[24px] min-h-[24px] flex items-center justify-center rounded hover:bg-[#282828] hover:text-white transition-colors"
                    >
                      {track.isLocked ? (
                        <Lock className="w-3 h-3 text-[#facc15]" />
                      ) : (
                        <Unlock className="w-3 h-3 opacity-60 group-hover:opacity-100" />
                      )}
                    </button>

                    {/* Eye / Mute */}
                    <button
                      onClick={() => {
                        if (isAudioTrack) {
                          onToggleTrackMute(track.id);
                        } else {
                          onToggleTrackVisibility(track.id);
                        }
                      }}
                      title={
                        isAudioTrack
                          ? track.isMuted
                            ? 'Unmute Track'
                            : 'Mute Track'
                          : isTextTrack
                          ? !track.isVisible
                            ? 'Show Captions Track (T1)'
                            : 'Hide Captions Track (T1)'
                          : !track.isVisible
                          ? 'Show Track'
                          : 'Hide Track'
                      }
                      className={`p-1 rounded transition-all cursor-pointer ${
                        !track.isVisible || track.isMuted
                          ? 'bg-red-500/20 text-[#ff4d4f] hover:bg-red-500/30'
                          : isTextTrack
                          ? 'text-[#00d2c4] hover:text-white'
                          : 'text-[#888] hover:text-white'
                      }`}
                    >
                      {isAudioTrack ? (
                        track.isMuted ? (
                          <VolumeX className="w-3 h-3 text-[#ff4d4f]" />
                        ) : (
                          <Volume2 className="w-3 h-3 opacity-80 group-hover:opacity-100" />
                        )
                      ) : !track.isVisible ? (
                        <EyeOff className="w-3 h-3 text-[#ff4d4f]" />
                      ) : (
                        <Eye className="w-3 h-3 opacity-90 group-hover:opacity-100" />
                      )}
                    </button>

                    {/* More Options Dropdown */}
                    <div className="relative">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setTrackMenuOpenId((prev) => (prev === track.id ? null : track.id));
                        }}
                        title="Track Options"
                        className={`p-1 rounded hover:bg-[#282828] hover:text-white transition-colors cursor-pointer ${
                          trackMenuOpenId === track.id ? 'text-white bg-[#282828]' : 'opacity-60 group-hover:opacity-100'
                        }`}
                      >
                        <MoreHorizontal className="w-3 h-3" />
                      </button>

                      {trackMenuOpenId === track.id && (
                        <div
                          className="absolute right-0 top-full mt-1 w-36 bg-[#222] border border-[#333] rounded shadow-xl py-1 z-50 text-[11px] text-[#ccc]"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {onReorderTrack && trackIndex > 0 && (
                            <button
                              onClick={() => {
                                onReorderTrack(track.id, 'up');
                                setTrackMenuOpenId(null);
                              }}
                              className="w-full px-2.5 py-1 text-left hover:bg-[#2e2e2e] flex items-center space-x-1.5"
                            >
                              <ChevronUp className="w-3 h-3 text-[#00d2c4]" />
                              <span>Move Up</span>
                            </button>
                          )}
                          {onReorderTrack && trackIndex < tracks.length - 1 && (
                            <button
                              onClick={() => {
                                onReorderTrack(track.id, 'down');
                                setTrackMenuOpenId(null);
                              }}
                              className="w-full px-2.5 py-1 text-left hover:bg-[#2e2e2e] flex items-center space-x-1.5"
                            >
                              <ChevronDown className="w-3 h-3 text-[#00d2c4]" />
                              <span>Move Down</span>
                            </button>
                          )}
                          <button
                            onClick={() => {
                              onToggleTrackLock(track.id);
                              setTrackMenuOpenId(null);
                            }}
                            className="w-full px-2.5 py-1 text-left hover:bg-[#2e2e2e] flex items-center space-x-1.5"
                          >
                            <Lock className="w-3 h-3 text-[#facc15]" />
                            <span>{track.isLocked ? 'Unlock' : 'Lock'}</span>
                          </button>
                          <button
                            onClick={() => {
                              if (isAudioTrack) onToggleTrackMute(track.id);
                              else onToggleTrackVisibility(track.id);
                              setTrackMenuOpenId(null);
                            }}
                            className="w-full px-2.5 py-1 text-left hover:bg-[#2e2e2e] flex items-center space-x-1.5"
                          >
                            <Eye className="w-3 h-3 text-[#38bdf8]" />
                            <span>{isAudioTrack ? (track.isMuted ? 'Unmute' : 'Mute') : (track.isVisible ? 'Hide' : 'Show')}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* RIGHT COLUMN: Scrollable Timeline (Sticky Ruler + Tracks Lanes + Clips + Playhead) */}
        <div
          ref={tracksContentRef}
          id="capcut-tracks-scroll-viewport"
          onScroll={handleTracksContentScroll}
          onMouseMove={handleTracksMouseMove}
          className={`flex-1 overflow-x-auto overflow-y-auto timeline-scroll relative bg-[#141414] ${
            isRazorMode ? 'cursor-crosshair' : 'cursor-default'
          }`}
        >
          <div style={{ width: `${timelineWidth}px` }} className="relative min-h-full select-none pb-6">
            {/* 1. CAPCUT EXACT VIRTUALIZED RULER - STICKY TOP WHEN SCROLLING VERTICALLY */}
            <div className="sticky top-0 z-40 bg-[#1a1a1a] shadow-xs">
              <VirtualizedRuler
                duration={duration}
                pixelsPerSecond={pixelsPerSecond}
                rulerInterval={rulerInterval}
                scrollLeft={viewportScroll.scrollLeft}
                viewportWidth={viewportScroll.clientWidth}
                timelineWidth={timelineWidth}
                onPointerDown={handleRulerPointerDown}
                onMouseDown={handleRulerPointerDown}
                onTouchStart={handleRulerPointerDown}
              />

              {/* TIMELINE BEAT MARKERS OVERLAY (M Key / Flag points) */}
              {markers.map((marker) => {
                const markerX = marker.time * pixelsPerSecond;
                const colorClasses = {
                  cyan: 'bg-cyan-400 text-black border-cyan-300',
                  amber: 'bg-amber-400 text-black border-amber-300',
                  rose: 'bg-rose-500 text-white border-rose-400',
                  emerald: 'bg-emerald-400 text-black border-emerald-300',
                  purple: 'bg-purple-500 text-white border-purple-400',
                }[marker.color || 'cyan'];

                return (
                  <div
                    key={marker.id}
                    style={{
                      transform: `translate3d(${markerX}px, 0, 0)`,
                      left: 0,
                      top: 0,
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSeek(marker.time);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (onDeleteMarker) onDeleteMarker(marker.id);
                    }}
                    title={`Marker: "${marker.label}" at ${formatTimecode(marker.time)} (Click to jump, Right-click to remove)`}
                    className="absolute z-35 -translate-x-1/2 cursor-pointer flex flex-col items-center group touch-none"
                  >
                    <div
                      className={`px-1.5 py-0.5 rounded-t text-[9px] font-bold tracking-tight shadow-md flex items-center space-x-0.5 border ${colorClasses} group-hover:scale-110 transition-transform`}
                    >
                      <Flag className="w-2.5 h-2.5 fill-current" />
                      <span className="hidden sm:inline font-mono">{marker.label}</span>
                    </div>
                    <div
                      className={`w-0.5 h-4 opacity-90 shadow-xs ${
                        marker.color === 'amber'
                          ? 'bg-amber-400'
                          : marker.color === 'rose'
                          ? 'bg-rose-500'
                          : marker.color === 'emerald'
                          ? 'bg-emerald-400'
                          : marker.color === 'purple'
                          ? 'bg-purple-500'
                          : 'bg-cyan-400'
                      }`}
                    />
                  </div>
                );
              })}
            </div>

            {/* 2. TRACK LANES & CLIPS */}
            <div className="relative">
              {tracks.map((track) => {
                const trackClips = clipsByTrackId.get(track.id) || [];
                const isVideoTrack = track.type === 'video' || track.id === 'track-video';
                const isOverlayTrack = track.type === 'overlay' || track.id === 'track-overlay';
                const isTextTrack = track.type === 'text' || track.id === 'track-text';

                const visibleMinX = viewportScroll.scrollLeft - 500;
                const visibleMaxX = viewportScroll.scrollLeft + viewportScroll.clientWidth + 500;

                return (
                  <div
                    key={track.id}
                    id={`track-lane-${track.id}`}
                    style={{ height: `${track.height}px` }}
                    onPointerDown={handleTrackBackgroundPointerDown}
                    onClick={handleTrackBackgroundPointerDown}
                    className={`relative border-b border-[#202020] bg-[#141414] touch-none track-background-area ${
                      track.isLocked ? 'opacity-40 pointer-events-none' : ''
                    } ${!track.isVisible ? 'opacity-25' : ''}`}
                  >
                    {/* Render clips inside this track (horizontally virtualized for 0 lag on dense timelines) */}
                    {trackClips.map((clip) => {
                      const leftPx = clip.startTime * pixelsPerSecond;
                      const widthPx = clip.duration * pixelsPerSecond;
                      const isSelected = clip.id === selectedClipId;
                      const clipRightPx = leftPx + Math.max(16, widthPx);

                      if (!isSelected && (clipRightPx < visibleMinX || leftPx > visibleMaxX)) {
                        return null;
                      }

                      return (
                        <div
                          key={clip.id}
                          id={`timeline-clip-${clip.id}`}
                          style={{
                            left: `${leftPx}px`,
                            width: `${Math.max(16, widthPx)}px`,
                            height: `${track.height - 4}px`,
                            top: '2px',
                          }}
                          onPointerDown={(e) => handleClipPointerDown(e, clip)}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectClip(clip.id);
                          }}
                          onContextMenu={(e) => handleClipContextMenu(e, clip)}
                          className={`absolute overflow-hidden flex flex-col transition-all cursor-grab active:cursor-grabbing select-none rounded-[3px] touch-none ${
                            isSelected
                              ? 'border-2 border-white ring-1 ring-white/40 shadow-2xl z-20'
                              : 'border border-[#282828] hover:border-[#444] z-10'
                          }`}
                        >
                          {/* A. VIDEO / OVERLAY / FILMSTRIP CLIP */}
                          {isVideoTrack || isOverlayTrack || clip.type === 'video' || clip.type === 'image' ? (
                            <div className="w-full h-full relative bg-[#15232d] flex flex-col overflow-hidden">
                              {/* Header Bar */}
                              <div
                                className={`h-5 px-2 flex items-center justify-between text-white shrink-0 z-10 border-b border-black/40 ${
                                  isOverlayTrack ? 'bg-[#3b1732]' : 'bg-[#173740]'
                                }`}
                              >
                                <div className="flex items-center space-x-1.5 min-w-0 pr-2">
                                  {isOverlayTrack && (
                                    <span className="text-[9px] px-1 py-0.2 rounded bg-pink-500/30 text-pink-300 font-bold">
                                      PIP
                                    </span>
                                  )}
                                  {clip.cutout?.enabled && (
                                    <span className="text-[8px] px-1 py-0.2 rounded bg-emerald-500/40 text-emerald-300 font-mono font-bold" title="Background Removed">
                                      ✂️ CUTOUT
                                    </span>
                                  )}
                                  <span className="text-[10px] font-medium truncate text-white drop-shadow-xs">
                                    {clip.name}
                                  </span>
                                </div>
                                <span className="text-[9px] font-mono text-white/60 shrink-0">
                                  {formatTimecode(clip.duration)}
                                </span>
                              </div>

                              {/* Filmstrip Thumbnail Sequence running across the clip (Virtualized: 0 lag on long videos) */}
                              <div className="flex-1 w-full relative overflow-hidden flex items-center bg-[#0d171e]">
                                <VirtualizedFilmstrip
                                  thumbnailUrl={
                                    clip.thumbnailUrl ||
                                    clip.mediaUrl ||
                                    'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?auto=format&fit=crop&w=640&q=80'
                                  }
                                  clipWidthPx={widthPx}
                                  tileWidth={Math.max(50, Math.round((track.height - 24) * 1.5))}
                                  trackHeight={track.height}
                                  scrollLeft={viewportScroll.scrollLeft}
                                  viewportWidth={viewportScroll.clientWidth}
                                  clipLeftPx={leftPx}
                                />
                              </div>

                              {/* CapCut Video Clip Embedded Bottom Audio Waveform Strip (GPU Canvas: 0 DOM nodes) */}
                              <div className="h-3 w-full bg-black/40 relative overflow-hidden shrink-0 z-10 border-t border-black/30 pointer-events-none">
                                <CanvasWaveform
                                  waveformPeaks={clip.waveformPeaks}
                                  clipWidthPx={widthPx}
                                  heightPx={12}
                                  mode="video-strip"
                                  scrollLeft={viewportScroll.scrollLeft}
                                  viewportWidth={viewportScroll.clientWidth}
                                  clipLeftPx={leftPx}
                                  duration={clip.duration}
                                />
                              </div>
                            </div>
                          ) : isTextTrack || clip.type === 'text' ? (
                            /* B. TEXT / CAPTION CLIP (CapCut terracotta/rust-red look) */
                            <div className="w-full h-full relative bg-[#9e352b] hover:bg-[#aa3b31] flex items-center px-2.5 text-white transition-colors">
                              <span className="text-[11px] font-bold truncate text-white drop-shadow-xs">
                                {clip.textProps?.content || clip.name}
                              </span>
                            </div>
                          ) : (
                            /* C. AUDIO CLIP (CapCut deep navy with dense cyan waveform & crossfade visual triangles) */
                            <div className="w-full h-full relative bg-[#13253b] hover:bg-[#162b44] flex flex-col justify-between p-1.5 overflow-hidden transition-colors">
                              {/* Fade-in visual ramp triangle */}
                              {clip.audioProps.fadeIn > 0 && (
                                <div
                                  style={{ width: `${Math.max(10, clip.audioProps.fadeIn * pixelsPerSecond)}px` }}
                                  className="absolute left-0 top-0 bottom-0 bg-gradient-to-r from-black/60 to-transparent pointer-events-none border-l-2 border-t-2 border-white/40 z-10"
                                  title={`Fade In: ${clip.audioProps.fadeIn}s`}
                                />
                              )}

                              {/* Fade-out visual ramp triangle */}
                              {clip.audioProps.fadeOut > 0 && (
                                <div
                                  style={{ width: `${Math.max(10, clip.audioProps.fadeOut * pixelsPerSecond)}px` }}
                                  className="absolute right-0 top-0 bottom-0 bg-gradient-to-l from-black/60 to-transparent pointer-events-none border-r-2 border-t-2 border-white/40 z-10"
                                  title={`Fade Out: ${clip.audioProps.fadeOut}s`}
                                />
                              )}

                              <div className="flex items-center justify-between space-x-1.5 z-20">
                                <span className="text-[10px] font-semibold text-[#80d8ff] truncate">
                                  {clip.name}
                                </span>
                                <div className="flex items-center space-x-1 text-[8px] font-mono text-[#aaa] shrink-0">
                                  {clip.audioProps.crossfadeWithNext && (
                                    <span className="bg-[#8b5cf6]/30 text-[#c084fc] px-1 rounded border border-[#8b5cf6]/40">
                                      X-Fade
                                    </span>
                                  )}
                                  {clip.audioProps.fadeIn > 0 && (
                                    <span className="bg-black/50 px-1 rounded text-[#80d8ff]">
                                      ▲{clip.audioProps.fadeIn}s
                                    </span>
                                  )}
                                  {clip.audioProps.fadeOut > 0 && (
                                    <span className="bg-black/50 px-1 rounded text-[#80d8ff]">
                                      ▼{clip.audioProps.fadeOut}s
                                    </span>
                                  )}
                                </div>
                              </div>

                              {/* CapCut Audio Waveform (GPU Canvas Windowed Viewport: 0 DOM bloat on long audio) */}
                              <div className="flex-1 w-full relative overflow-hidden opacity-95 min-h-[22px]">
                                <CanvasWaveform
                                  waveformPeaks={clip.waveformPeaks}
                                  clipWidthPx={widthPx}
                                  heightPx={Math.max(16, track.height - 24)}
                                  mode="audio"
                                  scrollLeft={viewportScroll.scrollLeft}
                                  viewportWidth={viewportScroll.clientWidth}
                                  clipLeftPx={leftPx}
                                  duration={clip.duration}
                                />
                              </div>
                            </div>
                          )}

                          {/* KEYFRAME DIAMOND MARKERS ON CLIP */}
                          {clip.keyframes && clip.keyframes.length > 0 && (
                            <div className="absolute inset-0 pointer-events-none z-20">
                              {clip.keyframes.map((kf) => {
                                const pct = Math.max(0, Math.min(100, (kf.timeOffset / clip.duration) * 100));
                                const isPlayheadNear = Math.abs(currentTime - (clip.startTime + kf.timeOffset)) < 0.1;
                                return (
                                  <div
                                    key={kf.id}
                                    style={{ left: `${pct}%` }}
                                    onPointerDown={(e) => {
                                      e.stopPropagation();
                                      onSeek(clip.startTime + kf.timeOffset);
                                      onSelectClip(clip.id);
                                    }}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onSeek(clip.startTime + kf.timeOffset);
                                      onSelectClip(clip.id);
                                    }}
                                    onContextMenu={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      const updated = removeKeyframe(clip.keyframes, kf.id);
                                      onUpdateClip(clip.id, { keyframes: updated });
                                    }}
                                    title={`Keyframe: ${kf.property} = ${kf.value} at ${kf.timeOffset.toFixed(2)}s (Tap to seek, long-press/right-click to delete)`}
                                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-6 h-6 flex items-center justify-center pointer-events-auto cursor-pointer touch-none"
                                  >
                                    <div
                                      className={`w-2.5 h-2.5 rotate-45 transition-transform hover:scale-135 border ${
                                        isPlayheadNear
                                          ? 'bg-[#ffe600] border-black shadow-[0_0_8px_#ffe600] ring-1 ring-white/50'
                                          : 'bg-[#00d2c4] border-[#111] hover:bg-white shadow-xs'
                                      }`}
                                    />
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {/* Dual-Sided Video Transitions Display */}
                          {clip.transitionIn && (
                            <div
                              style={{ width: `${Math.min(widthPx / 2, Math.max(16, clip.transitionIn.duration * pixelsPerSecond))}px` }}
                              className="absolute left-0 top-0 bottom-0 bg-gradient-to-r from-[#00d2ff]/40 to-transparent border-l-2 border-[#00d2ff] z-25 pointer-events-none flex items-center pl-1 text-[8px] font-bold text-[#00d2ff] uppercase tracking-wider backdrop-blur-[1px]"
                              title={`In: ${clip.transitionIn.type} (${clip.transitionIn.duration}s)`}
                            >
                              <span className="truncate drop-shadow-xs">⧖ {clip.transitionIn.type.replace('_', ' ')}</span>
                            </div>
                          )}
                          {clip.transitionOut && (
                            <div
                              style={{ width: `${Math.min(widthPx / 2, Math.max(16, clip.transitionOut.duration * pixelsPerSecond))}px` }}
                              className="absolute right-0 top-0 bottom-0 bg-gradient-to-l from-[#00d2ff]/40 to-transparent border-r-2 border-[#00d2ff] z-25 pointer-events-none flex items-center justify-end pr-1 text-[8px] font-bold text-[#00d2ff] uppercase tracking-wider backdrop-blur-[1px]"
                              title={`Out: ${clip.transitionOut.type} (${clip.transitionOut.duration}s)`}
                            >
                              <span className="truncate drop-shadow-xs">{clip.transitionOut.type.replace('_', ' ')} ⧖</span>
                            </div>
                          )}

                          {/* Left Trim Handle (Comfortable Mobile Touch Target) */}
                          <div
                            onPointerDown={(e) => handleTrimPointerDown(e, clip, 'left')}
                            onClick={(e) => e.stopPropagation()}
                            title="Drag to Trim Start"
                            className={`absolute left-0 top-0 bottom-0 w-9 sm:w-3.5 -ml-3 sm:ml-0 cursor-ew-resize transition-all z-30 flex items-center justify-start select-none touch-none ${
                              isSelected
                                ? 'opacity-100'
                                : 'opacity-85 sm:opacity-0 hover:opacity-100'
                            }`}
                          >
                            <div className="w-2 sm:w-1.5 h-7 sm:h-5 bg-white border border-black/40 rounded-full shadow-md ml-1 sm:ml-0" />
                          </div>

                          {/* Right Trim Handle (Comfortable Mobile Touch Target) */}
                          <div
                            onPointerDown={(e) => handleTrimPointerDown(e, clip, 'right')}
                            onClick={(e) => e.stopPropagation()}
                            title="Drag to Trim End"
                            className={`absolute right-0 top-0 bottom-0 w-9 sm:w-3.5 -mr-3 sm:mr-0 cursor-ew-resize transition-all z-30 flex items-center justify-end select-none touch-none ${
                              isSelected
                                ? 'opacity-100'
                                : 'opacity-85 sm:opacity-0 hover:opacity-100'
                            }`}
                          >
                            <div className="w-2 sm:w-1.5 h-7 sm:h-5 bg-white border border-black/40 rounded-full shadow-md mr-1 sm:ml-0" />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>

            {/* 3. SNAPPING VERTICAL ALIGNMENT GUIDE LINE */}
            {activeSnapLine !== null && (
              <div
                style={{
                  transform: `translate3d(${activeSnapLine * pixelsPerSecond}px, 0, 0)`,
                  left: 0,
                  top: 0,
                  bottom: 0,
                  willChange: 'transform',
                }}
                className="absolute w-px bg-[#00d2c4] z-40 pointer-events-none shadow-[0_0_6px_#00d2c4]"
              />
            )}

            {/* 4. RAZOR HOVER GUIDE CUT LINE */}
            {isRazorMode && razorHoverTime !== null && (
              <div
                style={{
                  transform: `translate3d(${razorHoverTime * pixelsPerSecond}px, 0, 0)`,
                  left: 0,
                  top: 0,
                  bottom: 0,
                  willChange: 'transform',
                }}
                className="absolute w-px border-l border-dashed border-[#00d2c4] z-45 pointer-events-none"
              >
                <div className="absolute top-0 -translate-x-1/2 p-0.5 bg-[#00d2c4] text-black rounded text-[9px] font-mono">
                  ✂
                </div>
              </div>
            )}

            {/* 5. CAPCUT EXACT PLAYHEAD NEEDLE & TOP BADGE (1:1 with Screenshot) */}
            <div
              id="timeline-playhead-needle"
              style={{
                transform: `translate3d(${currentTime * pixelsPerSecond}px, 0, 0)`,
                left: 0,
                top: 0,
                bottom: 0,
                willChange: 'transform',
              }}
              className="absolute z-50 pointer-events-none transition-none"
            >
              {/* Playhead Flag at top: comfortable touch hit area on mobile */}
              <div
                onPointerDown={handlePlayheadPointerDown}
                onMouseDown={handlePlayheadPointerDown}
                onTouchStart={handlePlayheadPointerDown}
                style={{ transform: 'translateX(-50%)' }}
                className="sticky top-0 min-w-[36px] sm:min-w-[22px] h-8 sm:h-4.5 px-1.5 bg-white text-black font-mono font-bold text-[11px] sm:text-[10px] flex items-center justify-center rounded-sm shadow-xl select-none pointer-events-auto cursor-ew-resize hover:bg-[#00d2c4] active:bg-[#00d2c4] transition-colors touch-none z-50"
              >
                {currentFrame}
              </div>

              {/* Crisp Pure Solid White 1px Needle Line */}
              <div className="w-px h-full bg-white shadow-[0_0_6px_rgba(255,255,255,0.6)]" />
            </div>
          </div>
        </div>
      </div>

      {/* Floating Drag / Trim Tooltip */}
      {activeTooltip && (
        <div
          style={{ left: `${activeTooltip.x}px`, top: `${activeTooltip.y}px` }}
          className="fixed z-50 pointer-events-none -translate-x-1/2 px-2.5 py-1 bg-black/90 text-white font-mono text-[11px] rounded border border-white/30 shadow-2xl backdrop-blur-sm"
        >
          {activeTooltip.text}
        </div>
      )}

      {/* CapCut Desktop Context Menu */}
      {contextMenu && (
        <div
          style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
          className="fixed z-50 w-44 bg-[#1f1f1f] border border-[#333] rounded shadow-2xl py-1 text-xs text-[#ccc]"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            onClick={() => {
              onSplitClip(contextMenu.clip.id, currentTime);
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-[#2a2a2a] flex items-center justify-between text-white"
          >
            <span>Split at Playhead</span>
            <span className="text-[10px] text-[#777]">Ctrl+B</span>
          </button>
          <button
            onClick={() => {
              if (onRippleDeleteLeft) onRippleDeleteLeft(contextMenu.clip.id, currentTime);
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-[#2a2a2a] flex items-center justify-between"
          >
            <span>Ripple Delete Left</span>
            <span className="text-[10px] text-[#777]">Q</span>
          </button>
          <button
            onClick={() => {
              if (onRippleDeleteRight) onRippleDeleteRight(contextMenu.clip.id, currentTime);
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-[#2a2a2a] flex items-center justify-between"
          >
            <span>Ripple Delete Right</span>
            <span className="text-[10px] text-[#777]">W</span>
          </button>
          <div className="h-px bg-[#2d2d2d] my-1" />
          <button
            onClick={() => {
              if (onDuplicateClip) onDuplicateClip(contextMenu.clip.id);
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-[#2a2a2a] flex items-center justify-between"
          >
            <span>Duplicate Clip</span>
            <span className="text-[10px] text-[#777]">Ctrl+D</span>
          </button>
          <button
            onClick={() => {
              onDeleteClip(contextMenu.clip.id);
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-[#2a2a2a] flex items-center justify-between text-[#ff4d4f]"
          >
            <span>Delete</span>
            <span className="text-[10px] text-[#777]">Del</span>
          </button>
        </div>
      )}

      {/* Cover Modal */}
      <CoverModal
        isOpen={isCoverOpen}
        onClose={() => setIsCoverOpen(false)}
        currentTime={currentTime}
        coverImage={customCoverUrl}
        onSelectCover={(url) => setCustomCoverUrl(url)}
      />
    </div>
  );
};
