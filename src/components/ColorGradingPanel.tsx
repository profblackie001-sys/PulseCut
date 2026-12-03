import React, { useRef, useState } from 'react';
import { Sliders, Sun, RotateCcw, Upload, Sparkles, Palette } from 'lucide-react';
import { ClipColorGrade, ColorWheelValue } from '../types';
import { LUT_PRESETS, parseCubeLut } from '../utils/colorGradingEngine';

interface ColorGradingPanelProps {
  colorGrade?: ClipColorGrade;
  onChange: (grade: ClipColorGrade) => void;
}

const DEFAULT_GRADE: ClipColorGrade = {
  enabled: true,
  temperature: 0,
  tint: 0,
  exposure: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  whites: 0,
  blacks: 0,
  saturation: 0,
  vibrance: 0,
  lift: { x: 0, y: 0, intensity: 0 },
  gamma: { x: 0, y: 0, intensity: 0 },
  gain: { x: 0, y: 0, intensity: 0 },
  activeLutId: undefined,
  lutIntensity: 1.0,
};

export const ColorGradingPanel: React.FC<ColorGradingPanelProps> = ({
  colorGrade = DEFAULT_GRADE,
  onChange,
}) => {
  const [activeWheel, setActiveWheel] = useState<'lift' | 'gamma' | 'gain'>('lift');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const grade = { ...DEFAULT_GRADE, ...colorGrade };

  const update = (partial: Partial<ClipColorGrade>) => {
    onChange({ ...grade, ...partial });
  };

  const handleWheelDrag = (
    wheelName: 'lift' | 'gamma' | 'gain',
    e: React.MouseEvent<HTMLDivElement> | React.TouchEvent<HTMLDivElement>
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;

    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const radius = rect.width / 2;

    const dx = (clientX - centerX) / radius;
    const dy = (clientY - centerY) / radius;
    const dist = Math.hypot(dx, dy);

    const clampedDist = Math.min(1, dist);
    const angle = Math.atan2(dy, dx);

    const normX = Math.round(Math.cos(angle) * clampedDist * 100) / 100;
    const normY = Math.round(Math.sin(angle) * clampedDist * 100) / 100;

    update({
      [wheelName]: {
        ...grade[wheelName],
        x: normX,
        y: normY,
      },
    });
  };

  const handleLutUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      if (text) {
        const { title } = parseCubeLut(text);
        update({ activeLutId: 'teal_orange', lutIntensity: 1.0 });
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-4 text-xs font-['Plus_Jakarta_Sans',sans-serif]">
      {/* Header with Enable Toggle and Reset */}
      <div className="flex items-center justify-between pb-2 border-b border-[#2a2a2a]">
        <div className="flex items-center space-x-2">
          <Palette className="w-4 h-4 text-[#00d2c4]" />
          <span className="font-semibold text-white">Color Grading & 3D LUT</span>
        </div>
        <div className="flex items-center space-x-2">
          <button
            onClick={() => update(DEFAULT_GRADE)}
            title="Reset All Color Grade Settings"
            className="p-1 rounded text-[#888] hover:text-white hover:bg-[#252525] transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => update({ enabled: !grade.enabled })}
            className={`w-8 h-4.5 rounded-full transition-colors relative cursor-pointer ${
              grade.enabled ? 'bg-[#00d2c4]' : 'bg-[#333]'
            }`}
          >
            <div
              className={`w-3.5 h-3.5 rounded-full bg-white absolute top-0.5 transition-transform ${
                grade.enabled ? 'translate-x-4' : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>
      </div>

      {grade.enabled && (
        <>
          {/* THREE-WAY COLOR WHEELS (Lift / Gamma / Gain) */}
          <div className="bg-[#181818] p-3 rounded-lg border border-[#2a2a2a] space-y-3 shadow-inner">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[#ccc] uppercase tracking-wider">
                Three-Way Color Wheels
              </span>
              <div className="flex bg-[#121212] p-0.5 rounded border border-[#282828]">
                {(['lift', 'gamma', 'gain'] as const).map((w) => (
                  <button
                    key={w}
                    onClick={() => setActiveWheel(w)}
                    className={`px-2 py-0.5 rounded text-[10px] font-medium uppercase transition-colors ${
                      activeWheel === w ? 'bg-[#2a2a2a] text-white shadow-xs' : 'text-[#777] hover:text-[#aaa]'
                    }`}
                  >
                    {w === 'lift' ? 'Lift (Shadows)' : w === 'gamma' ? 'Gamma (Mids)' : 'Gain (Highs)'}
                  </button>
                ))}
              </div>
            </div>

            {/* Selected Wheel Interactive Disk */}
            <div className="flex flex-col items-center justify-center pt-1 pb-2">
              <div
                onMouseDown={(e) => handleWheelDrag(activeWheel, e)}
                onTouchMove={(e) => handleWheelDrag(activeWheel, e)}
                className="w-36 h-36 rounded-full relative shadow-inner cursor-crosshair border border-[#3a3a3a] touch-none select-none"
                style={{
                  background:
                    'conic-gradient(from 0deg, red, yellow, lime, aqua, blue, magenta, red), radial-gradient(circle, white, transparent 75%)',
                  backgroundBlendMode: 'screen',
                }}
              >
                {/* Center crosshair */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-20">
                  <div className="w-full h-px bg-black" />
                  <div className="h-full w-px bg-black absolute" />
                </div>

                {/* Color Puck Indicator */}
                <div
                  style={{
                    left: `${50 + grade[activeWheel].x * 45}%`,
                    top: `${50 + grade[activeWheel].y * 45}%`,
                  }}
                  className="w-4 h-4 rounded-full border-2 border-white bg-black/40 shadow-[0_0_6px_rgba(0,0,0,0.8)] -translate-x-1/2 -translate-y-1/2 absolute pointer-events-none"
                />
              </div>

              {/* Master intensity slider for this wheel */}
              <div className="w-full mt-3 space-y-1">
                <div className="flex justify-between text-[10px] text-[#777]">
                  <span>{activeWheel.toUpperCase()} LUMINANCE</span>
                  <span className="font-mono text-white">{grade[activeWheel].intensity}</span>
                </div>
                <input
                  type="range"
                  min="-50"
                  max="50"
                  value={grade[activeWheel].intensity}
                  onChange={(e) =>
                    update({
                      [activeWheel]: {
                        ...grade[activeWheel],
                        intensity: parseInt(e.target.value, 10),
                      },
                    })
                  }
                  className="w-full h-1 bg-[#282828] accent-[#00d2c4] rounded-full appearance-none cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* PRIMARY COLOR BALANCING (Temperature, Tint, Exposure, Contrast, Saturation) */}
          <div className="bg-[#181818] p-3 rounded-lg border border-[#2a2a2a] space-y-3 shadow-inner">
            <span className="text-[11px] font-semibold text-[#ccc] uppercase tracking-wider block">
              Primary Corrections
            </span>

            {/* Temperature (Cool Blue to Warm Amber) */}
            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-[#888]">Temperature</span>
                <span className="font-mono text-white">{grade.temperature}</span>
              </div>
              <input
                type="range"
                min="-100"
                max="100"
                value={grade.temperature}
                onChange={(e) => update({ temperature: parseInt(e.target.value, 10) })}
                className="w-full h-1.5 rounded-full appearance-none cursor-pointer"
                style={{
                  background: 'linear-gradient(to right, #00d2ff, #222, #f59e0b)',
                }}
              />
            </div>

            {/* Tint (Green to Magenta) */}
            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-[#888]">Tint</span>
                <span className="font-mono text-white">{grade.tint}</span>
              </div>
              <input
                type="range"
                min="-100"
                max="100"
                value={grade.tint}
                onChange={(e) => update({ tint: parseInt(e.target.value, 10) })}
                className="w-full h-1.5 rounded-full appearance-none cursor-pointer"
                style={{
                  background: 'linear-gradient(to right, #10b981, #222, #ec4899)',
                }}
              />
            </div>

            {/* Exposure */}
            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-[#888]">Exposure</span>
                <span className="font-mono text-white">{grade.exposure}</span>
              </div>
              <input
                type="range"
                min="-100"
                max="100"
                value={grade.exposure}
                onChange={(e) => update({ exposure: parseInt(e.target.value, 10) })}
                className="w-full h-1 bg-[#282828] accent-[#00d2c4] rounded-full appearance-none cursor-pointer"
              />
            </div>

            {/* Contrast */}
            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-[#888]">Contrast</span>
                <span className="font-mono text-white">{grade.contrast}</span>
              </div>
              <input
                type="range"
                min="-100"
                max="100"
                value={grade.contrast}
                onChange={(e) => update({ contrast: parseInt(e.target.value, 10) })}
                className="w-full h-1 bg-[#282828] accent-[#00d2c4] rounded-full appearance-none cursor-pointer"
              />
            </div>

            {/* Saturation */}
            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-[#888]">Saturation</span>
                <span className="font-mono text-white">{grade.saturation}</span>
              </div>
              <input
                type="range"
                min="-100"
                max="100"
                value={grade.saturation}
                onChange={(e) => update({ saturation: parseInt(e.target.value, 10) })}
                className="w-full h-1 bg-[#282828] accent-[#00d2c4] rounded-full appearance-none cursor-pointer"
              />
            </div>
          </div>

          {/* 3D LUT PRESETS & .CUBE IMPORT */}
          <div className="bg-[#181818] p-3 rounded-lg border border-[#2a2a2a] space-y-3 shadow-inner">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[#ccc] uppercase tracking-wider">
                3D LUT Profiles
              </span>
              <button
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center space-x-1 px-2 py-0.5 rounded bg-[#252525] hover:bg-[#303030] border border-[#3a3a3a] text-[10px] text-[#ccc] hover:text-white transition-colors cursor-pointer"
              >
                <Upload className="w-3 h-3 text-[#00d2c4]" />
                <span>Import .cube</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".cube"
                onChange={handleLutUpload}
                className="hidden"
              />
            </div>

            {/* Preset Grid */}
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => update({ activeLutId: undefined })}
                className={`p-2 rounded border text-left flex items-center space-x-2 transition-all ${
                  !grade.activeLutId
                    ? 'border-[#00d2c4] bg-[#00d2c4]/10 text-white font-semibold'
                    : 'border-[#282828] bg-[#141414] text-[#888] hover:text-[#ccc] hover:border-[#383838]'
                }`}
              >
                <div className="w-4 h-4 rounded-full bg-[#333] border border-[#444]" />
                <span className="text-[11px]">None (Native)</span>
              </button>

              {LUT_PRESETS.map((lut) => {
                const isSelected = grade.activeLutId === lut.id;
                return (
                  <button
                    key={lut.id}
                    onClick={() => update({ activeLutId: lut.id })}
                    title={lut.description}
                    className={`p-2 rounded border text-left flex items-center space-x-2 transition-all ${
                      isSelected
                        ? 'border-[#00d2c4] bg-[#00d2c4]/10 text-white font-semibold'
                        : 'border-[#282828] bg-[#141414] text-[#888] hover:text-[#ccc] hover:border-[#383838]'
                    }`}
                  >
                    <div
                      style={{ background: lut.previewColor }}
                      className="w-4 h-4 rounded-full border border-black/40 shadow-xs shrink-0"
                    />
                    <span className="text-[11px] truncate">{lut.name}</span>
                  </button>
                );
              })}
            </div>

            {/* LUT Intensity Slider */}
            {grade.activeLutId && (
              <div className="space-y-1 pt-1 border-t border-[#262626]">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#888]">LUT Intensity</span>
                  <span className="font-mono text-white">
                    {Math.round((grade.lutIntensity ?? 1) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={Math.round((grade.lutIntensity ?? 1) * 100)}
                  onChange={(e) => update({ lutIntensity: parseInt(e.target.value, 10) / 100 })}
                  className="w-full h-1 bg-[#282828] accent-[#00d2c4] rounded-full appearance-none cursor-pointer"
                />
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
