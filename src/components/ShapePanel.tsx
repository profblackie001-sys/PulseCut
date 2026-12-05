import React, { useEffect, useState } from 'react';
import type { ClipShapeProps, TimelineClip } from '../types';
import { SHAPE_LIMITS, SHAPE_PRESETS, applyShapePatch, isSafeColor } from '../utils/shapeRender';

interface ShapePanelProps {
  clip: TimelineClip;
  onUpdateClip: (clipId: string, updates: Partial<TimelineClip>) => void;
}

const sectionTitle = 'text-[10px] font-semibold uppercase tracking-wider text-[#777]';
const rowLabel = 'text-[11px] text-[#aaa]';
const inputClass =
  'bg-[#0d0d0d] border border-[#333] rounded px-2 py-1 text-[11px] text-white focus:outline-none focus:border-[#00d2ff]';

/** Number field with a range slider. Typing keeps a draft, so partial input like "0." is not lost. */
const ShapeNumberField: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onCommit: (value: number) => boolean;
}> = ({ label, value, min, max, step, unit = '%', onCommit }) => {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <span className={rowLabel}>{label}</span>
        <div className="flex items-center space-x-1">
          <input
            type="number"
            aria-label={`${label} value`}
            min={min}
            max={max}
            step={step}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              const n = parseFloat(e.target.value);
              if (Number.isFinite(n)) onCommit(n);
            }}
            onBlur={() => setDraft(String(value))}
            className={`${inputClass} w-16 text-right`}
          />
          <span className="text-[10px] text-[#777]">{unit}</span>
        </div>
      </div>
      <input
        type="range"
        aria-label={`${label} slider`}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onCommit(parseFloat(e.target.value))}
        className="w-full accent-[#00d2ff]"
      />
    </div>
  );
};

/** Color field: a native color picker plus a text box that accepts any value isSafeColor allows. */
const ShapeColorField: React.FC<{
  label: string;
  value: string;
  onCommit: (value: string) => boolean;
}> = ({ label, value, onCommit }) => {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const pickerValue = /^#[0-9a-fA-F]{6}$/.test(value) ? value : '#000000';
  const invalid = draft.trim().length > 0 && !isSafeColor(draft);
  return (
    <div className="space-y-1">
    <div className="flex items-center justify-between space-x-2">
      <span className={rowLabel}>{label}</span>
      <div className="flex items-center space-x-1.5">
        <input
          type="color"
          aria-label={`${label} picker`}
          value={pickerValue}
          onChange={(e) => onCommit(e.target.value)}
          className="w-7 h-6 p-0 border border-[#333] rounded bg-transparent cursor-pointer"
        />
        <input
          type="text"
          aria-label={`${label} text`}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            if (isSafeColor(e.target.value)) onCommit(e.target.value.trim());
          }}
          onBlur={() => setDraft(value)}
          className={`${inputClass} w-28 font-mono ${invalid ? 'border-[#f87171]' : ''}`}
        />
      </div>
    </div>
    {invalid && (
      <p role="alert" className="text-[10px] text-[#f87171] text-right">
        Use #rrggbb or rgba(r, g, b, a)
      </p>
    )}
    </div>
  );
};

export const ShapePanel: React.FC<ShapePanelProps> = ({ clip, onUpdateClip }) => {
  const props: ClipShapeProps | undefined = clip.shapeProps;
  const [error, setError] = useState<string | null>(null);
  if (!props) return null;

  // Returns true when the change was valid and applied, so number and color fields can react.
  const apply = (patch: Partial<ClipShapeProps>): boolean => {
    const result = applyShapePatch(props, patch);
    if (!result.ok) {
      setError(result.error);
      return false;
    }
    setError(null);
    // Keep the timeline block color in step with the fill.
    onUpdateClip(clip.id, { shapeProps: result.value, color: result.value.fill });
    return true;
  };

  const borderOn = props.strokeColor !== undefined;

  return (
    <div className="p-3 space-y-4">
      <div className="space-y-2">
        <p className={sectionTitle}>Shape</p>
        <div className="grid grid-cols-2 gap-1.5">
          {(['rect', 'ellipse'] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              aria-pressed={props.kind === kind}
              onClick={() => apply({ kind })}
              className={`py-1.5 rounded text-[11px] border transition-colors ${
                props.kind === kind
                  ? 'border-[#00d2ff] text-white bg-[#16242a]'
                  : 'border-[#333] text-[#999] hover:text-white'
              }`}
            >
              {kind === 'rect' ? 'Rectangle' : 'Ellipse'}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <p className={sectionTitle}>Size</p>
        <div className="grid grid-cols-3 gap-1.5">
          {(Object.keys(SHAPE_PRESETS) as Array<keyof typeof SHAPE_PRESETS>).map((key) => {
            const preset = SHAPE_PRESETS[key];
            return (
              <button
                key={key}
                type="button"
                onClick={() => apply({ widthPct: preset.widthPct, heightPct: preset.heightPct })}
                className="py-1 rounded text-[10px] border border-[#333] text-[#bbb] hover:text-white hover:border-[#555]"
              >
                {preset.label}
              </button>
            );
          })}
        </div>
        <ShapeNumberField
          label="Width"
          value={props.widthPct}
          min={SHAPE_LIMITS.minPct}
          max={SHAPE_LIMITS.maxPct}
          step={0.1}
          onCommit={(v) => apply({ widthPct: v })}
        />
        <ShapeNumberField
          label="Height"
          value={props.heightPct}
          min={SHAPE_LIMITS.minPct}
          max={SHAPE_LIMITS.maxPct}
          step={0.1}
          onCommit={(v) => apply({ heightPct: v })}
        />
      </div>

      <div className="space-y-2">
        <p className={sectionTitle}>Fill</p>
        <ShapeColorField label="Color" value={props.fill} onCommit={(v) => apply({ fill: v })} />
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <p className={sectionTitle}>Border</p>
          <label className="flex items-center space-x-1.5 text-[11px] text-[#aaa] cursor-pointer">
            <input
              type="checkbox"
              aria-label="Border on"
              checked={borderOn}
              onChange={(e) =>
                apply(
                  e.target.checked
                    ? { strokeColor: props.strokeColor ?? '#ffffff', strokeWidth: props.strokeWidth || 4 }
                    : { strokeColor: undefined, strokeWidth: undefined }
                )
              }
              className="accent-[#00d2ff]"
            />
            <span>On</span>
          </label>
        </div>
        {borderOn && (
          <>
            <ShapeColorField
              label="Border color"
              value={props.strokeColor ?? '#ffffff'}
              onCommit={(v) => apply({ strokeColor: v })}
            />
            <ShapeNumberField
              label="Border width"
              value={props.strokeWidth ?? 4}
              min={1}
              max={SHAPE_LIMITS.maxStrokeWidth}
              step={1}
              unit="px"
              onCommit={(v) => apply({ strokeWidth: v })}
            />
          </>
        )}
      </div>

      {error && (
        <p role="alert" className="text-[11px] text-[#f87171] bg-[#2a1212] border border-[#5b2222] rounded px-2 py-1.5">
          {error}
        </p>
      )}
    </div>
  );
};
