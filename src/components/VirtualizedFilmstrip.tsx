import React, { memo } from 'react';

interface VirtualizedFilmstripProps {
  thumbnailUrl: string;
  clipWidthPx: number;
  tileWidth: number;
  trackHeight: number;
  scrollLeft: number;
  viewportWidth: number;
  clipLeftPx: number;
}

/**
 * Virtualized Filmstrip for ultra-long video clips.
 *
 * For a 10-minute to 1-hour video, standard rendering attempts to mount
 * hundreds or thousands of <img> tags across a 30,000px+ clip container.
 * This component virtualizes the filmstrip to ONLY mount the 15-25 thumbnails
 * currently visible within the timeline scroll window.
 */
export const VirtualizedFilmstrip: React.FC<VirtualizedFilmstripProps> = memo(({
  thumbnailUrl,
  clipWidthPx,
  tileWidth,
  trackHeight,
  scrollLeft,
  viewportWidth,
  clipLeftPx,
}) => {
  // Visible slice within this clip
  const visibleStartPx = Math.max(0, scrollLeft - clipLeftPx);
  const visibleEndPx = Math.min(clipWidthPx, scrollLeft + viewportWidth - clipLeftPx);

  // If clip is completely outside viewport, don't mount any tiles
  if (visibleEndPx <= 0 || visibleStartPx >= clipWidthPx) {
    return null;
  }

  const totalTiles = Math.max(1, Math.ceil(clipWidthPx / tileWidth));
  // Render with a 1-tile buffer on left and right for seamless scrolling
  const startTile = Math.max(0, Math.floor((visibleStartPx - tileWidth) / tileWidth));
  const endTile = Math.min(totalTiles - 1, Math.ceil((visibleEndPx + tileWidth) / tileWidth));

  const visibleTiles: number[] = [];
  for (let i = startTile; i <= endTile; i++) {
    visibleTiles.push(i);
  }

  return (
    <div className="absolute inset-0 pointer-events-none opacity-85 hover:opacity-95 overflow-hidden">
      {visibleTiles.map((tileIdx) => {
        const left = tileIdx * tileWidth;
        const currentTileW = Math.min(tileWidth, clipWidthPx - left);

        return (
          <div
            key={tileIdx}
            style={{
              position: 'absolute',
              left: `${left}px`,
              width: `${currentTileW}px`,
              top: 0,
              bottom: 0,
            }}
            className="border-r border-black/60 relative overflow-hidden bg-[#0a1219]"
          >
            <img
              src={thumbnailUrl}
              alt=""
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover select-none pointer-events-none"
            />
          </div>
        );
      })}
    </div>
  );
});

VirtualizedFilmstrip.displayName = 'VirtualizedFilmstrip';
