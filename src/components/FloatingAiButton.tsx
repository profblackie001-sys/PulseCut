import React, { useState, useRef, useEffect } from 'react';
import { Sparkles, GripVertical, RotateCw } from 'lucide-react';

interface FloatingAiButtonProps {
  onClick: () => void;
  isOpen: boolean;
  isMatching?: boolean;
  matchProgress?: number;
}

export const FloatingAiButton: React.FC<FloatingAiButtonProps> = ({
  onClick,
  isOpen,
  isMatching = false,
  matchProgress = 0,
}) => {
  // Store position in absolute screen coordinates (left, top)
  const [position, setPosition] = useState<{ x: number; y: number }>(() => {
    if (typeof window !== 'undefined') {
      const x = Math.max(16, window.innerWidth - 88);
      const y = Math.max(60, window.innerHeight - 340);
      return { x, y };
    }
    return { x: 300, y: 300 };
  });

  const [isDragging, setIsDragging] = useState(false);
  const dragInfoRef = useRef<{
    isPointerDown: boolean;
    startX: number;
    startY: number;
    startPosX: number;
    startPosY: number;
    hasMoved: boolean;
    pointerId: number | null;
  }>({
    isPointerDown: false,
    startX: 0,
    startY: 0,
    startPosX: 0,
    startPosY: 0,
    hasMoved: false,
    pointerId: null,
  });

  // Keep inside viewport on window resize
  useEffect(() => {
    const handleResize = () => {
      setPosition((prev) => {
        const maxX = window.innerWidth - 72;
        const maxY = window.innerHeight - 72;
        return {
          x: Math.min(Math.max(12, prev.x), Math.max(12, maxX)),
          y: Math.min(Math.max(48, prev.y), Math.max(48, maxY)),
        };
      });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    e.preventDefault();
    e.stopPropagation();

    const target = e.currentTarget;
    try {
      target.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    dragInfoRef.current = {
      isPointerDown: true,
      startX: e.clientX,
      startY: e.clientY,
      startPosX: position.x,
      startPosY: position.y,
      hasMoved: false,
      pointerId: e.pointerId,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragInfoRef.current.isPointerDown) return;
    e.preventDefault();

    const dx = e.clientX - dragInfoRef.current.startX;
    const dy = e.clientY - dragInfoRef.current.startY;

    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
      dragInfoRef.current.hasMoved = true;
    }

    const nextX = dragInfoRef.current.startPosX + dx;
    const nextY = dragInfoRef.current.startPosY + dy;

    const buttonSize = 64;
    const maxX = window.innerWidth - buttonSize - 8;
    const maxY = window.innerHeight - buttonSize - 8;

    const clampedX = Math.max(8, Math.min(maxX, nextX));
    const clampedY = Math.max(48, Math.min(maxY, nextY));

    setPosition({ x: clampedX, y: clampedY });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragInfoRef.current.isPointerDown) return;

    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    const wasMoved = dragInfoRef.current.hasMoved;
    dragInfoRef.current.isPointerDown = false;
    dragInfoRef.current.pointerId = null;
    setIsDragging(false);

    // Only fire click when not dragged
    if (!wasMoved) {
      onClick();
    }
  };

  const handlePointerCancel = () => {
    dragInfoRef.current.isPointerDown = false;
    dragInfoRef.current.pointerId = null;
    setIsDragging(false);
  };

  return (
    <div
      id="floating-ai-button-wrapper"
      role="button"
      tabIndex={0}
      aria-label="AI Auto-Sync Matcher (Drag to reposition, click to open)"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      }}
      style={{
        left: `${position.x}px`,
        top: `${position.y}px`,
      }}
      className={`fixed z-50 select-none touch-none group flex items-center ${
        isDragging ? 'cursor-grabbing scale-105 shadow-2xl' : 'cursor-grab'
      }`}
    >
      {/* Live sync pill badge when worker is running */}
      {isMatching && !isOpen && (
        <div className="absolute -left-28 top-1/2 -translate-y-1/2 bg-[#121824] border border-[#00d2ff] px-2 py-1 rounded-full text-[10px] font-mono font-bold text-[#00d2ff] flex items-center space-x-1.5 shadow-xl animate-pulse pointer-events-none">
          <RotateCw className="w-3 h-3 animate-spin text-[#00d2ff]" />
          <span>Syncing {matchProgress}%</span>
        </div>
      )}

      {/* Visual Button Container */}
      <div
        id="floating-ai-fab"
        className={`relative w-14 h-14 rounded-full flex items-center justify-center border shadow-2xl transition-transform duration-150 pointer-events-none ${
          isMatching
            ? 'bg-gradient-to-tr from-[#00d2ff] via-[#7c4dff] to-[#00e676] border-white ring-4 ring-[#00e676]/40'
            : isOpen
            ? 'bg-gradient-to-tr from-[#00d2ff] via-[#7c4dff] to-[#ff007f] border-white ring-4 ring-[#00d2ff]/40'
            : isDragging
            ? 'bg-gradient-to-tr from-[#00d2ff] to-[#7c4dff] border-[#00d2ff] ring-4 ring-[#00d2ff]/30'
            : 'bg-gradient-to-tr from-[#121212] via-[#1a2332] to-[#251838] border-[#00d2ff]/60 group-hover:border-[#00d2ff] group-hover:scale-105'
        }`}
      >
        {/* Ambient colored ring */}
        <div
          className={`absolute -inset-0.5 rounded-full bg-gradient-to-r from-[#00d2ff] via-[#7c4dff] to-[#00f2fe] opacity-70 blur-xs transition duration-300 ${
            isMatching ? 'animate-spin opacity-100' : 'group-hover:opacity-100'
          }`}
        />

        {/* Outer pulse when idle or matching */}
        {!isDragging && (
          <div
            className={`absolute inset-0 rounded-full ${
              isMatching ? 'bg-[#00e676]/30 animate-ping opacity-50' : !isOpen ? 'bg-[#00d2ff]/20 animate-ping opacity-35' : ''
            }`}
          />
        )}

        {/* Drag handle dots overlay */}
        <div className="absolute -left-2 top-1/2 -translate-y-1/2 bg-[#1c1c1c] border border-[#3a3a3a] rounded-full p-0.5 opacity-60 group-hover:opacity-100 text-[#888] shadow-sm">
          <GripVertical className="w-2.5 h-2.5" />
        </div>

        {/* Inner core */}
        <div className="relative w-12 h-12 rounded-full bg-[#151821] flex flex-col items-center justify-center">
          <Sparkles
            className={`w-5 h-5 transition-transform duration-200 ${
              isMatching ? 'text-[#00e676] animate-pulse' : 'text-[#00e5ff]'
            } ${isDragging ? 'rotate-45' : 'group-hover:rotate-12'}`}
          />
          <span
            className={`text-[8px] font-black tracking-tighter uppercase -mt-0.5 ${
              isMatching ? 'text-[#00e676]' : 'text-[#00e5ff]'
            }`}
          >
            {isMatching ? `${matchProgress}%` : 'AI SYNC'}
          </span>
        </div>
      </div>

      {/* Floating badge tooltip */}
      <div
        className={`absolute -top-7 left-1/2 -translate-x-1/2 bg-[#1f1f1f] text-white border border-[#333] px-2 py-0.5 rounded text-[10px] font-medium whitespace-nowrap shadow-md pointer-events-none transition-opacity duration-150 ${
          isDragging ? 'opacity-100 bg-[#00d2ff] text-black font-bold border-transparent' : 'opacity-0 group-hover:opacity-100'
        }`}
      >
        {isDragging
          ? 'Repositioning...'
          : isMatching
          ? `Worker Active (${matchProgress}%) • Click for HUD`
          : 'Drag to move • Click to open'}
      </div>
    </div>
  );
};
