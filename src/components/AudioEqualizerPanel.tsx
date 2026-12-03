import React, { useMemo } from 'react';
import { Volume2, Sliders, RotateCcw, Activity, ShieldCheck } from 'lucide-react';
import { AudioBand, ClipAudioFilterConfig } from '../types';
import {
  DEFAULT_EQ_BANDS,
  EQ_PRESETS,
  calculateEqCurve,
} from '../utils/audioFilterEngine';

interface AudioEqualizerPanelProps {
  audioFilters?: ClipAudioFilterConfig;
  onChange: (filters: ClipAudioFilterConfig) => void;
}

const DEFAULT_FILTERS: ClipAudioFilterConfig = {
  denoise: {
    enabled: false,
    reductionDb: 12,
  },
  eq: {
    enabled: true,
    bands: DEFAULT_EQ_BANDS,
  },
};

export const AudioEqualizerPanel: React.FC<AudioEqualizerPanelProps> = ({
  audioFilters = DEFAULT_FILTERS,
  onChange,
}) => {
  const filters = {
    denoise: { ...DEFAULT_FILTERS.denoise, ...audioFilters.denoise },
    eq: { ...DEFAULT_FILTERS.eq, ...audioFilters.eq, bands: audioFilters.eq?.bands || DEFAULT_EQ_BANDS },
  };

  const update = (partial: Partial<ClipAudioFilterConfig>) => {
    onChange({ ...filters, ...partial });
  };

  const updateBand = (bandId: string, partial: Partial<AudioBand>) => {
    const nextBands = filters.eq.bands.map((b) => (b.id === bandId ? { ...b, ...partial } : b));
    update({ eq: { ...filters.eq, bands: nextBands } });
  };

  // Compute points for SVG curve
  const curvePoints = useMemo(() => {
    return calculateEqCurve(filters.eq.bands, 60);
  }, [filters.eq.bands]);

  // Map 20Hz-20kHz to width (0-280px), and -18dB to +18dB to height (0-90px)
  const svgPath = useMemo(() => {
    const w = 280;
    const h = 80;
    const pts = curvePoints.map((pt, i) => {
      const x = (i / (curvePoints.length - 1)) * w;
      // 0dB is at h/2 = 40. +18dB is at 4, -18dB is at 76.
      const y = h / 2 - (pt.db / 18) * (h / 2 - 6);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    return `M 0,${h / 2} L ${pts.join(' L ')}`;
  }, [curvePoints]);

  return (
    <div className="space-y-4 text-xs font-['Plus_Jakarta_Sans',sans-serif]">
      {/* 1. AUDIO DENOISE (SPECTRAL GATE) */}
      <div className="bg-[#181818] p-3 rounded-lg border border-[#2a2a2a] space-y-2.5 shadow-inner">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <ShieldCheck className="w-4 h-4 text-[#00d2c4]" />
            <span className="font-semibold text-white">Audio Denoise</span>
          </div>
          <button
            onClick={() =>
              update({
                denoise: { ...filters.denoise, enabled: !filters.denoise.enabled },
              })
            }
            className={`w-8 h-4.5 rounded-full transition-colors relative cursor-pointer ${
              filters.denoise.enabled ? 'bg-[#00d2c4]' : 'bg-[#333]'
            }`}
          >
            <div
              className={`w-3.5 h-3.5 rounded-full bg-white absolute top-0.5 transition-transform ${
                filters.denoise.enabled ? 'translate-x-4' : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>

        {filters.denoise.enabled && (
          <div className="space-y-1.5 pt-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-[#888]">Noise Reduction Strength</span>
              <span className="font-mono text-white">-{filters.denoise.reductionDb} dB</span>
            </div>
            <input
              type="range"
              min="3"
              max="24"
              value={filters.denoise.reductionDb}
              onChange={(e) =>
                update({
                  denoise: { ...filters.denoise, reductionDb: parseInt(e.target.value, 10) },
                })
              }
              className="w-full h-1 bg-[#282828] accent-[#00d2c4] rounded-full appearance-none cursor-pointer"
            />
            <span className="text-[10px] text-[#666] block">
              Filters continuous background room hum, computer fan noise, and microphone hiss.
            </span>
          </div>
        )}
      </div>

      {/* 2. 5-BAND PARAMETRIC EQUALIZER */}
      <div className="bg-[#181818] p-3 rounded-lg border border-[#2a2a2a] space-y-3 shadow-inner">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Activity className="w-4 h-4 text-[#00d2c4]" />
            <span className="font-semibold text-white">5-Band Parametric EQ</span>
          </div>
          <button
            onClick={() => update({ eq: { ...filters.eq, bands: DEFAULT_EQ_BANDS } })}
            title="Reset Equalizer to Flat"
            className="p-1 rounded text-[#888] hover:text-white hover:bg-[#252525] transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* EQ Presets Bar */}
        <div className="flex flex-wrap gap-1.5">
          {EQ_PRESETS.map((p) => (
            <button
              key={p.id}
              onClick={() => update({ eq: { ...filters.eq, bands: p.bands } })}
              className="px-2 py-0.5 rounded bg-[#141414] hover:bg-[#222] border border-[#2a2a2a] hover:border-[#383838] text-[10px] text-[#ccc] transition-colors cursor-pointer"
            >
              {p.name}
            </button>
          ))}
        </div>

        {/* Visual Frequency Response Curve SVG Canvas */}
        <div className="w-full h-24 bg-[#111] rounded border border-[#282828] p-1 relative overflow-hidden flex flex-col justify-between">
          {/* Grid lines */}
          <div className="absolute inset-0 pointer-events-none flex flex-col justify-between opacity-15 p-1">
            <div className="w-full h-px bg-white" />
            <div className="w-full h-px bg-white border-dashed" />
            <div className="w-full h-px bg-white" />
          </div>

          <svg className="w-full h-full overflow-visible" viewBox="0 0 280 80">
            {/* Center 0dB Line */}
            <line x1="0" y1="40" x2="280" y2="40" stroke="#333" strokeDasharray="3,3" />

            {/* Response Curve Area fill */}
            <path
              d={`${svgPath} L 280,40 L 0,40 Z`}
              fill="rgba(0, 210, 196, 0.12)"
            />

            {/* Response Curve Stroke */}
            <path
              d={svgPath}
              fill="none"
              stroke="#00d2c4"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>

          {/* Frequencies legend */}
          <div className="flex justify-between text-[8px] font-mono text-[#555] px-1 pointer-events-none">
            <span>20Hz</span>
            <span>100Hz</span>
            <span>1kHz</span>
            <span>5kHz</span>
            <span>20kHz</span>
          </div>
        </div>

        {/* 5 Band Sliders */}
        <div className="space-y-2 pt-1 border-t border-[#242424]">
          {filters.eq.bands.map((band, idx) => (
            <div key={band.id} className="space-y-1">
              <div className="flex justify-between text-[10px]">
                <span className="text-[#888] font-medium">
                  Band {idx + 1}: {band.name} ({band.frequency}Hz)
                </span>
                {band.type !== 'highpass' && band.type !== 'lowpass' ? (
                  <span className={`font-mono ${band.gain > 0 ? 'text-[#00d2c4]' : band.gain < 0 ? 'text-rose-400' : 'text-white'}`}>
                    {band.gain > 0 ? `+${band.gain}` : band.gain} dB
                  </span>
                ) : (
                  <span className="font-mono text-[#777]">Cut active</span>
                )}
              </div>

              {band.type !== 'highpass' && band.type !== 'lowpass' ? (
                <input
                  type="range"
                  min="-12"
                  max="12"
                  step="0.5"
                  value={band.gain}
                  onChange={(e) => updateBand(band.id, { gain: parseFloat(e.target.value) })}
                  className="w-full h-1 bg-[#252525] accent-[#00d2c4] rounded-full appearance-none cursor-pointer"
                />
              ) : (
                <input
                  type="range"
                  min={band.type === 'highpass' ? '20' : '6000'}
                  max={band.type === 'highpass' ? '400' : '20000'}
                  value={band.frequency}
                  onChange={(e) => updateBand(band.id, { frequency: parseInt(e.target.value, 10) })}
                  className="w-full h-1 bg-[#252525] accent-[#00d2c4] rounded-full appearance-none cursor-pointer"
                />
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
