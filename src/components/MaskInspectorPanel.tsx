import React from 'react';
import { Square, Circle, Split, RotateCcw, EyeOff, Scissors } from 'lucide-react';
import { ClipMaskConfig, MaskShape } from '../types';

interface MaskInspectorPanelProps {
  mask?: ClipMaskConfig;
  onChange: (mask: ClipMaskConfig) => void;
}

const DEFAULT_MASK: ClipMaskConfig = {
  enabled: true,
  shape: 'rectangle',
  inverted: false,
  feather: 0,
  roundness: 20,
  splitAngle: 90,
  rectWidth: 70,
  rectHeight: 70,
  centerX: 0,
  centerY: 0,
};

export const MaskInspectorPanel: React.FC<MaskInspectorPanelProps> = ({
  mask = DEFAULT_MASK,
  onChange,
}) => {
  const currentMask = { ...DEFAULT_MASK, ...mask };

  const update = (partial: Partial<ClipMaskConfig>) => {
    onChange({ ...currentMask, ...partial });
  };

  const shapes: { id: MaskShape; name: string; icon: React.ReactNode }[] = [
    { id: 'rectangle', name: 'Rectangle', icon: <Square className="w-4 h-4" /> },
    { id: 'ellipse', name: 'Circle', icon: <Circle className="w-4 h-4" /> },
    { id: 'split', name: 'Split Line', icon: <Split className="w-4 h-4" /> },
  ];

  return (
    <div className="space-y-4 text-xs font-['Plus_Jakarta_Sans',sans-serif]">
      {/* Header with Enable Toggle and Reset */}
      <div className="flex items-center justify-between pb-2 border-b border-[#2a2a2a]">
        <div className="flex items-center space-x-2">
          <Scissors className="w-4 h-4 text-[#00d2c4]" />
          <span className="font-semibold text-white">Video Masking (Shape Cutouts)</span>
        </div>
        <div className="flex items-center space-x-2">
          <button
            onClick={() => update(DEFAULT_MASK)}
            title="Reset Mask"
            className="p-1 rounded text-[#888] hover:text-white hover:bg-[#252525] transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => update({ enabled: !currentMask.enabled })}
            className={`w-8 h-4.5 rounded-full transition-colors relative cursor-pointer ${
              currentMask.enabled ? 'bg-[#00d2c4]' : 'bg-[#333]'
            }`}
          >
            <div
              className={`w-3.5 h-3.5 rounded-full bg-white absolute top-0.5 transition-transform ${
                currentMask.enabled ? 'translate-x-4' : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>
      </div>

      {currentMask.enabled && (
        <>
          {/* Mask Shape Selector */}
          <div className="bg-[#181818] p-3 rounded-lg border border-[#2a2a2a] space-y-2.5 shadow-inner">
            <span className="text-[11px] font-semibold text-[#ccc] uppercase tracking-wider block">
              Mask Shape
            </span>
            <div className="grid grid-cols-3 gap-2">
              {shapes.map((s) => {
                const isSelected = currentMask.shape === s.id;
                return (
                  <button
                    key={s.id}
                    onClick={() => update({ shape: s.id })}
                    className={`py-2 px-1 rounded border flex flex-col items-center justify-center space-y-1 transition-all ${
                      isSelected
                        ? 'border-[#00d2c4] bg-[#00d2c4]/15 text-[#00d2c4] font-semibold shadow-xs'
                        : 'border-[#282828] bg-[#141414] text-[#888] hover:text-white hover:border-[#3a3a3a]'
                    }`}
                  >
                    {s.icon}
                    <span className="text-[10px]">{s.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mask Parameters */}
          <div className="bg-[#181818] p-3 rounded-lg border border-[#2a2a2a] space-y-3 shadow-inner">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[#ccc] uppercase tracking-wider">
                Mask Controls
              </span>
              {/* Invert Toggle */}
              <button
                onClick={() => update({ inverted: !currentMask.inverted })}
                className={`flex items-center space-x-1.5 px-2 py-1 rounded border text-[11px] transition-colors ${
                  currentMask.inverted
                    ? 'border-[#f59e0b] bg-[#f59e0b]/15 text-[#f59e0b] font-medium'
                    : 'border-[#333] text-[#888] hover:text-white hover:bg-[#222]'
                }`}
              >
                <EyeOff className="w-3.5 h-3.5" />
                <span>Invert Mask</span>
              </button>
            </div>

            {/* Feather Slider */}
            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-[#888]">Feather (Edge Softness)</span>
                <span className="font-mono text-white">{currentMask.feather}px</span>
              </div>
              <input
                type="range"
                min="0"
                max="60"
                value={currentMask.feather}
                onChange={(e) => update({ feather: parseInt(e.target.value, 10) })}
                className="w-full h-1 bg-[#282828] accent-[#00d2c4] rounded-full appearance-none cursor-pointer"
              />
            </div>

            {/* Rectangle Roundness (only for rectangle) */}
            {currentMask.shape === 'rectangle' && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#888]">Corner Roundness</span>
                  <span className="font-mono text-white">{currentMask.roundness}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={currentMask.roundness}
                  onChange={(e) => update({ roundness: parseInt(e.target.value, 10) })}
                  className="w-full h-1 bg-[#282828] accent-[#00d2c4] rounded-full appearance-none cursor-pointer"
                />
              </div>
            )}

            {/* Split Screen Angle */}
            {currentMask.shape === 'split' && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#888]">Split Angle</span>
                  <span className="font-mono text-white">{currentMask.splitAngle}°</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="360"
                  value={currentMask.splitAngle}
                  onChange={(e) => update({ splitAngle: parseInt(e.target.value, 10) })}
                  className="w-full h-1 bg-[#282828] accent-[#00d2c4] rounded-full appearance-none cursor-pointer"
                />
              </div>
            )}

            {/* Width Percentage */}
            {currentMask.shape !== 'split' && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#888]">Width</span>
                  <span className="font-mono text-white">{currentMask.rectWidth}%</span>
                </div>
                <input
                  type="range"
                  min="10"
                  max="100"
                  value={currentMask.rectWidth}
                  onChange={(e) => update({ rectWidth: parseInt(e.target.value, 10) })}
                  className="w-full h-1 bg-[#282828] accent-[#00d2c4] rounded-full appearance-none cursor-pointer"
                />
              </div>
            )}

            {/* Height Percentage */}
            {currentMask.shape !== 'split' && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#888]">Height</span>
                  <span className="font-mono text-white">{currentMask.rectHeight}%</span>
                </div>
                <input
                  type="range"
                  min="10"
                  max="100"
                  value={currentMask.rectHeight}
                  onChange={(e) => update({ rectHeight: parseInt(e.target.value, 10) })}
                  className="w-full h-1 bg-[#282828] accent-[#00d2c4] rounded-full appearance-none cursor-pointer"
                />
              </div>
            )}

            {/* Position X Offset */}
            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-[#888]">Position X</span>
                <span className="font-mono text-white">{currentMask.centerX}%</span>
              </div>
              <input
                type="range"
                min="-50"
                max="50"
                value={currentMask.centerX}
                onChange={(e) => update({ centerX: parseInt(e.target.value, 10) })}
                className="w-full h-1 bg-[#282828] accent-[#00d2c4] rounded-full appearance-none cursor-pointer"
              />
            </div>

            {/* Position Y Offset */}
            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-[#888]">Position Y</span>
                <span className="font-mono text-white">{currentMask.centerY}%</span>
              </div>
              <input
                type="range"
                min="-50"
                max="50"
                value={currentMask.centerY}
                onChange={(e) => update({ centerY: parseInt(e.target.value, 10) })}
                className="w-full h-1 bg-[#282828] accent-[#00d2c4] rounded-full appearance-none cursor-pointer"
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
};
