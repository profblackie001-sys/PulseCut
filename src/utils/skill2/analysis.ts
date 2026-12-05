import type {
  CameraMotion,
  ClipAsset,
  ClipScene,
  QualityFlag,
  ShotType,
} from './types.ts';

const VALID_SHOT_TYPES = new Set<ShotType>(['wide', 'medium', 'close', 'insert', 'other']);
const VALID_CAMERAS = new Set<CameraMotion>(['static', 'pan', 'dolly', 'handheld', 'zoom']);
const VALID_QUALITY_FLAGS = new Set<QualityFlag>(['blur', 'dark', 'shake', 'artifact', 'none']);

export interface ExpectedAssetMeta {
  assetId: string;
  hash: string;
  durationSec: number;
  hasAudio: boolean;
  isStill: boolean;
  name?: string;
  width?: number;
  height?: number;
}

/**
 * Validates raw Gemini clip analysis output against strict duration, ordering, and enum constraints.
 * Never returns unvalidated timestamps.
 */
export function validateAnalysis(
  raw: unknown,
  meta: ExpectedAssetMeta
): { ok: true; asset: ClipAsset } | { ok: false; errors: string[] } {
  const errors: string[] = [];

  if (!raw || typeof raw !== 'object') {
    return { ok: false, errors: ['Analysis output must be a JSON object.'] };
  }

  const obj = raw as Record<string, unknown>;
  if (typeof obj.realisticPeoplePlacesEvents !== 'boolean') {
    errors.push('Missing or non-boolean "realisticPeoplePlacesEvents".');
  }

  if (!Array.isArray(obj.scenes) || obj.scenes.length === 0) {
    errors.push('"scenes" must be a non-empty array.');
    return { ok: false, errors };
  }

  const maxDur = meta.durationSec;
  const validatedScenes: ClipScene[] = [];
  let prevEnd = 0;

  for (let i = 0; i < obj.scenes.length; i++) {
    const rawScene = obj.scenes[i];
    if (!rawScene || typeof rawScene !== 'object') {
      errors.push(`scenes[${i}] must be an object.`);
      continue;
    }
    const s = rawScene as Record<string, unknown>;
    const start = Number(s.start);
    const end = Number(s.end);

    if (!Number.isFinite(start) || !Number.isFinite(end)) {
      errors.push(`scenes[${i}] start and end must be finite numbers.`);
      continue;
    }
    if (start < -0.001) {
      errors.push(`scenes[${i}] start (${start}) cannot be negative.`);
    }
    if (end <= start) {
      errors.push(`scenes[${i}] end (${end}) must be greater than start (${start}).`);
    }
    if (end > maxDur + 0.05) {
      errors.push(`scenes[${i}] end (${end}) exceeds clip duration (${maxDur}).`);
    }
    if (i > 0 && start < prevEnd - 0.01) {
      errors.push(
        `scenes[${i}] start (${start}) overlaps previous scene end (${prevEnd}).`
      );
    }

    const shotType = String(s.shotType || '') as ShotType;
    if (!VALID_SHOT_TYPES.has(shotType)) {
      errors.push(`scenes[${i}].shotType "${String(s.shotType)}" is invalid.`);
    }

    const camera = String(s.camera || '') as CameraMotion;
    if (!VALID_CAMERAS.has(camera)) {
      errors.push(`scenes[${i}].camera "${String(s.camera)}" is invalid.`);
    }

    const rawFlags = Array.isArray(s.qualityFlags) ? s.qualityFlags : ['none'];
    const qualityFlags: QualityFlag[] = [];
    for (const f of rawFlags) {
      const q = String(f) as QualityFlag;
      if (!VALID_QUALITY_FLAGS.has(q)) {
        errors.push(`scenes[${i}].qualityFlags contains invalid flag "${String(f)}".`);
      } else {
        qualityFlags.push(q);
      }
    }

    if (typeof s.usable !== 'boolean') {
      errors.push(`scenes[${i}].usable must be a boolean.`);
    }

    const summary = typeof s.summary === 'string' ? s.summary.trim() : '';
    if (!summary) {
      errors.push(`scenes[${i}].summary must be a non-empty string.`);
    }

    const clampedStart = Math.max(0, Math.round(start * 1000) / 1000);
    const clampedEnd = Math.min(maxDur, Math.round(end * 1000) / 1000);
    prevEnd = clampedEnd;

    validatedScenes.push({
      sceneId: `${meta.assetId}::scene_${i + 1}`,
      assetId: meta.assetId,
      start: clampedStart,
      end: clampedEnd,
      shotType: VALID_SHOT_TYPES.has(shotType) ? shotType : 'other',
      subjects: Array.isArray(s.subjects)
        ? s.subjects.map((x) => String(x).trim()).filter(Boolean)
        : [],
      actions: Array.isArray(s.actions)
        ? s.actions.map((x) => String(x).trim()).filter(Boolean)
        : [],
      setting: typeof s.setting === 'string' ? s.setting.trim() : '',
      mood: typeof s.mood === 'string' ? s.mood.trim() : '',
      camera: VALID_CAMERAS.has(camera) ? camera : 'static',
      onScreenText: typeof s.onScreenText === 'string' ? s.onScreenText.trim() : '',
      qualityFlags: qualityFlags.length > 0 ? qualityFlags : ['none'],
      usable: Boolean(s.usable),
      summary,
    });
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    asset: {
      id: meta.assetId,
      hash: meta.hash,
      name: meta.name,
      durationSec: meta.durationSec,
      hasAudio: meta.hasAudio,
      isStill: meta.isStill,
      width: meta.width,
      height: meta.height,
      realisticPeoplePlacesEvents: Boolean(obj.realisticPeoplePlacesEvents),
      scenes: validatedScenes,
    },
  };
}
