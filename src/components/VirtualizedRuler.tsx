import React, { memo } from 'react';

interface VirtualizedRulerProps {
  duration: number;
  pixelsPerSecond: number;
  rulerInterval: number;
  scrollLeft: number;
  viewportWidth: number;
  timelineWidth: number;
  onMouseDown?: (e: React.MouseEvent) => void;
  onPointerDown?: (e: React.PointerEvent) => void;
  onTouchStart?: (e: React.TouchEvent) => void;
}

/**
 * Virtualized Timeline Ruler.
 * 
 * Dynamically renders windowed viewport ticks with frame-level accuracy
 * when zoomed in (supporting 30fps sub-second frame marks and millisecond precision),
 * keeping timeline performance butter-smooth at 60fps.
 */
export const VirtualizedRuler: React.FC<VirtualizedRulerProps> = memo(({
  duration,
  pixelsPerSecond,
  rulerInterval,
  scrollLeft,
  viewportWidth,
  timelineWidth,
  onMouseDown,
  onPointerDown,
  onTouchStart,
}) => {
  const maxSec = Math.max(duration, 90) + 15;
  const bufferPx = 150;
  const visibleStartSec = Math.max(0, (scrollLeft - bufferPx) / pixelsPerSecond);
  const visibleEndSec = Math.min(maxSec, (scrollLeft + viewportWidth + bufferPx) / pixelsPerSecond);

  // 30 fps standard for video editing
  const fps = 30;
  const isFrameLevel = pixelsPerSecond >= 200;
  const isSubSecond = pixelsPerSecond >= 90 && !isFrameLevel;

  // Major step timecodes
  const startMajor = Math.floor(visibleStartSec / rulerInterval) * rulerInterval;
  const majorSteps: number[] = [];
  for (let sec = startMajor; sec <= visibleEndSec; sec += rulerInterval) {
    if (sec >= 0 && sec <= maxSec) {
      majorSteps.push(Math.round(sec * 100) / 100);
    }
  }

  // Intermediate sub-second or frame-level ticks inside the visible slice
  const subTicks: { sec: number; isMajorFrame: boolean; label?: string }[] = [];

  if (isFrameLevel) {
    // Render individual frame ticks (1f, 5f, 10f, 15f, 20f, 25f)
    const startFrame = Math.max(0, Math.floor(visibleStartSec * fps));
    const endFrame = Math.min(Math.ceil(maxSec * fps), Math.ceil(visibleEndSec * fps));

    for (let f = startFrame; f <= endFrame; f++) {
      const frameInSec = f % fps;
      // Skip the full-second ticks since they are rendered as majorSteps
      if (frameInSec === 0) continue;

      const sec = f / fps;
      const isEvery5 = frameInSec % 5 === 0;

      // Show frame badge label (e.g. 05f, 10f, 15f, 20f, 25f) when zoomed in >= 250px/s
      const showLabel = pixelsPerSecond >= 250 && isEvery5;

      subTicks.push({
        sec,
        isMajorFrame: isEvery5,
        label: showLabel ? `${String(frameInSec).padStart(2, '0')}f` : undefined,
      });
    }
  } else if (isSubSecond) {
    // Render half-second or quarter-second ticks
    const subInterval = rulerInterval <= 1 ? 0.5 : 1;
    const startSub = Math.floor(visibleStartSec / subInterval) * subInterval;
    for (let s = startSub; s <= visibleEndSec; s += subInterval) {
      if (s <= 0 || s > maxSec) continue;
      if (Math.abs(s % rulerInterval) < 0.01) continue;
      subTicks.push({
        sec: s,
        isMajorFrame: true,
      });
    }
  }

  return (
    <div
      id="timeline-ruler"
      onMouseDown={onMouseDown}
      onPointerDown={onPointerDown}
      onTouchStart={onTouchStart}
      style={{ width: `${timelineWidth}px` }}
      className="h-7 sm:h-6 bg-[#1a1a1a] border-b border-[#252525] relative cursor-pointer select-none overflow-hidden touch-none"
    >
      {/* Sub-ticks / Frame ticks */}
      {subTicks.map(({ sec, isMajorFrame, label }) => {
        const leftPx = sec * pixelsPerSecond;
        return (
          <div
            key={`sub-${sec.toFixed(3)}`}
            style={{
              position: 'absolute',
              left: `${leftPx}px`,
              bottom: 0,
            }}
            className="flex flex-col items-center pointer-events-none select-none"
          >
            {label && (
              <span className="text-[8px] font-mono text-[#555] leading-none mb-0.5 select-none -translate-x-1/2">
                {label}
              </span>
            )}
            <div
              className={`w-px ${
                isMajorFrame ? 'h-2 bg-[#444]' : 'h-1.5 bg-[#2c2c2c]'
              }`}
            />
          </div>
        );
      })}

      {/* Major tick markers with timecodes */}
      {majorSteps.map((sec) => {
        const leftPx = sec * pixelsPerSecond;
        const totalSec = Math.floor(sec);
        const mm = String(Math.floor(totalSec / 60)).padStart(2, '0');
        const ss = String(totalSec % 60).padStart(2, '0');
        const labelText = isFrameLevel ? `|${mm}:${ss}:00` : `|${mm}:${ss}`;

        return (
          <div
            key={`major-${sec}`}
            style={{
              position: 'absolute',
              left: `${leftPx}px`,
              top: 0,
              bottom: 0,
            }}
            className="flex flex-col justify-end pointer-events-none select-none"
          >
            <span className="text-[10px] font-mono text-[#888] ml-0.5 select-none leading-none pb-1 font-medium">
              {labelText}
            </span>
            <div className="w-px h-2.5 bg-[#555]" />
          </div>
        );
      })}
    </div>
  );
});

VirtualizedRuler.displayName = 'VirtualizedRuler';
