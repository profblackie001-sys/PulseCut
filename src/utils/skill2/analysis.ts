import { z } from 'zod';
import type { ClipAsset, ClipScene } from './types';

const SHOT_TYPES = ['wide', 'medium', 'close', 'insert', 'other'] as const;
const CAMERA = ['static', 'pan', 'dolly', 'handheld', 'zoom', 'other'] as const;
const FLAGS = ['blur', 'dark', 'shake', 'artifact', 'none'] as const;

// Shape of the Gemini response for one clip. Timestamps are checked separately against the real duration.
export const RawSceneSchema = z.object({
  start: z.number(),
  end: z.number(),
  shotType: z.enum(SHOT_TYPES),
  subjects: z.array(z.string().max(80)).max(10),
  actions: z.array(z.string().max(120)).max(10),
  setting: z.string().max(200),
  mood: z.string().max(80),
  camera: z.enum(CAMERA),
  onScreenText: z.string().max(200),
  qualityFlags: z.array(z.enum(FLAGS)).max(5),
  usable: z.boolean(),
  summary: z.string().max(300),
});

export const RawAnalysisSchema = z.object({
  scenes: z.array(RawSceneSchema).min(1).max(200),
  realisticPeoplePlacesEvents: z.boolean(),
});

export type RawAnalysis = z.infer<typeof RawAnalysisSchema>;

export interface AnalysisCheck {
  ok: boolean;
  errors: string[];
  asset?: ClipAsset;
}

const EPS = 0.05; // tolerance for frame rounding

// Validates a model response for one asset. Rejects anything out of range, unsorted, or overlapping.
export function validateAnalysis(
  raw: unknown,
  assetId: string,
  hash: string,
  durationSec: number,
  hasAudio: boolean,
  isStill = false
): AnalysisCheck {
  const parsed = RawAnalysisSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, errors: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) };
  }
  const errors: string[] = [];
  const scenes = [...parsed.data.scenes].sort((a, b) => a.start - b.start);

  scenes.forEach((s, i) => {
    if (!(s.end > s.start)) errors.push(`scene ${i}: end must be after start.`);
    if (s.start < -EPS) errors.push(`scene ${i}: start is negative.`);
    if (s.end > durationSec + EPS) errors.push(`scene ${i}: end ${s.end} is past the asset length ${durationSec}.`);
    if (i > 0 && s.start < scenes[i - 1].end - EPS) errors.push(`scene ${i}: overlaps the previous scene.`);
  });

  if (errors.length) return { ok: false, errors };

  const built: ClipScene[] = scenes.map((s, i) => ({
    id: `${assetId}-s${String(i + 1).padStart(2, '0')}`,
    assetId,
    ...s,
    start: Math.max(0, s.start),
    end: Math.min(durationSec, s.end),
  }));

  return {
    ok: true,
    errors: [],
    asset: {
      id: assetId,
      hash,
      durationSec,
      hasAudio,
      isStill,
      realisticPeoplePlacesEvents: parsed.data.realisticPeoplePlacesEvents,
      scenes: built,
    },
  };
}
