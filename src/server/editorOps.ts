// Pure timeline operations used by the agent-facing editor MCP tools.
// No express, no MCP SDK, no I/O: every function takes a project record and
// returns or mutates it, so the rules can be tested directly.

import crypto from 'node:crypto';
import type {
  AspectRatioType,
  ClipKeyframe,
  ClipTransition,
  KeyframeEasing,
  KeyframeProperty,
  MediaItem,
  MediaType,
  TimelineClip,
  TimelineTrack,
  TransitionType,
} from '../types.ts';
import type { McpProjectRecord } from './mcpServer.ts';
import { SHAPE_LIMITS, isSafeColor } from '../utils/shapeRender.ts';

export const EDITOR_LIMITS = {
  maxClips: 500,
  maxAssets: 200,
  maxKeyframesPerCall: 200,
  maxClipSeconds: 600,
  maxTimelineSeconds: 7200,
  minTransitionSeconds: 0.2,
  maxTransitionSeconds: 3.0,
  maxPixelOffset: 4000,
} as const;

export const TRACK_IDS = {
  text: 'track-text',
  overlay: 'track-overlay',
  video: 'track-video',
  sfx: 'track-audio-sfx',
} as const;

export class EditorError extends Error {}

export type NewId = (prefix: string) => string;

export const defaultNewId: NewId = (prefix) =>
  `${prefix}_${crypto.randomBytes(6).toString('hex')}`;

const KEYFRAME_RANGES: Record<KeyframeProperty, [number, number]> = {
  scale: [0.01, 10],
  positionX: [-EDITOR_LIMITS.maxPixelOffset, EDITOR_LIMITS.maxPixelOffset],
  positionY: [-EDITOR_LIMITS.maxPixelOffset, EDITOR_LIMITS.maxPixelOffset],
  opacity: [0, 1],
  volume: [0, 2],
  rotation: [-360, 360],
};

const KEYFRAME_PROPERTIES = Object.keys(KEYFRAME_RANGES) as KeyframeProperty[];
const KEYFRAME_EASINGS: KeyframeEasing[] = ['linear', 'easeIn', 'easeOut', 'easeInOut'];

const TRANSITION_TYPES: TransitionType[] = [
  'dissolve',
  'wipe_left',
  'wipe_right',
  'wipe_up',
  'wipe_down',
  'slide_left',
  'slide_right',
  'glitch',
];

const RESOLUTIONS: Record<AspectRatioType, { width: number; height: number }> = {
  '16:9': { width: 1920, height: 1080 },
  '9:16': { width: 1080, height: 1920 },
  '1:1': { width: 1080, height: 1080 },
  '4:5': { width: 1080, height: 1350 },
  '21:9': { width: 2560, height: 1080 },
};

function requireFinite(name: string, value: number, min: number, max: number): number {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new EditorError(`${name} must be a number between ${min} and ${max}. Got ${value}.`);
  }
  return value;
}

function requireClipRoom(project: McpProjectRecord): void {
  if (project.clips.length >= EDITOR_LIMITS.maxClips) {
    throw new EditorError(`Project already has ${EDITOR_LIMITS.maxClips} clips (limit).`);
  }
}

export function defaultTracks(): TimelineTrack[] {
  return [
    { id: TRACK_IDS.text, name: 'Captions / Subtitles', type: 'text', isMuted: false, isLocked: false, isVisible: true, height: 60 },
    { id: TRACK_IDS.overlay, name: 'Overlay / PIP V2', type: 'overlay', isMuted: false, isLocked: false, isVisible: true, height: 60 },
    { id: TRACK_IDS.video, name: 'Main Video V1', type: 'video', isMuted: false, isLocked: false, isVisible: true, height: 80 },
    { id: TRACK_IDS.sfx, name: 'SFX Lane A4', type: 'audio', isMuted: false, isLocked: false, isVisible: true, height: 48, audioRole: 'sfx' },
  ];
}

export function createProjectRecord(args: {
  projectId: string;
  name: string;
  aspectRatio: AspectRatioType;
  fps: number;
  script: string;
  now: string;
}): McpProjectRecord {
  return {
    projectId: args.projectId,
    status: 'ready',
    createdAt: args.now,
    updatedAt: args.now,
    pacingStyle: 'balanced',
    settings: {
      name: args.name,
      aspectRatio: args.aspectRatio,
      fps: args.fps,
      resolution: RESOLUTIONS[args.aspectRatio],
      sampleRate: 48000,
    },
    tracks: defaultTracks(),
    clips: [],
    mediaList: [],
    srtCues: [],
    script: args.script,
    durationSeconds: 0,
    appliedEffects: [],
    validation: { isValid: true, beatCount: 0, matchedCount: 0, unmatchedCount: 0, warnings: [] },
  };
}

function touch(project: McpProjectRecord, now: string): void {
  project.durationSeconds = project.clips.reduce(
    (max, c) => Math.max(max, c.startTime + c.duration),
    0,
  );
  project.updatedAt = now;
}

export function findClip(project: McpProjectRecord, clipId: string): TimelineClip {
  const clip = project.clips.find((c) => c.id === clipId);
  if (!clip) throw new EditorError(`Clip not found: ${clipId}`);
  return clip;
}

export function findAsset(project: McpProjectRecord, assetId: string): MediaItem {
  const asset = project.mediaList.find((m) => m.id === assetId);
  if (!asset) throw new EditorError(`Asset not found: ${assetId}`);
  return asset;
}

export function addAsset(
  project: McpProjectRecord,
  args: { url: string; name: string; type: MediaType; duration?: number },
  now: string,
  newId: NewId = defaultNewId,
): MediaItem {
  if (project.mediaList.length >= EDITOR_LIMITS.maxAssets) {
    throw new EditorError(`Project already has ${EDITOR_LIMITS.maxAssets} assets (limit).`);
  }
  let duration: number;
  if (args.type === 'image') {
    duration = args.duration ?? 5;
  } else {
    if (args.duration === undefined) {
      throw new EditorError(`duration (seconds) is required for ${args.type} assets.`);
    }
    duration = args.duration;
  }
  requireFinite('duration', duration, 0.05, EDITOR_LIMITS.maxClipSeconds);
  const asset: MediaItem = {
    id: newId('asset'),
    name: args.name,
    type: args.type,
    url: args.url,
    duration,
  };
  project.mediaList.push(asset);
  project.updatedAt = now;
  return asset;
}

function baseClip(
  id: string,
  trackId: string,
  name: string,
  type: TimelineClip['type'],
  startTime: number,
  duration: number,
  color: string,
): TimelineClip {
  return {
    id,
    trackId,
    name,
    type,
    startTime,
    duration,
    trimStart: 0,
    color,
    transform: { scale: 1, positionX: 0, positionY: 0, rotation: 0, opacity: 1 },
    audioProps: { volume: 0, fadeIn: 0, fadeOut: 0 },
  };
}

export function addTextClip(
  project: McpProjectRecord,
  args: {
    text: string;
    startTime: number;
    duration: number;
    fontFamily?: string;
    fontSize?: number;
    fontWeight?: string;
    color?: string;
    backgroundColor?: string;
    textAlign?: 'left' | 'center' | 'right';
    positionX?: number;
    positionY?: number;
  },
  now: string,
  newId: NewId = defaultNewId,
): TimelineClip {
  requireClipRoom(project);
  if (!args.text.trim()) throw new EditorError('text must not be empty.');
  requireFinite('startTime', args.startTime, 0, EDITOR_LIMITS.maxTimelineSeconds);
  requireFinite('duration', args.duration, 0.1, EDITOR_LIMITS.maxClipSeconds);
  const fontSize = requireFinite('fontSize', args.fontSize ?? 48, 8, 300);
  const positionX = requireFinite('positionX', args.positionX ?? 0, -EDITOR_LIMITS.maxPixelOffset, EDITOR_LIMITS.maxPixelOffset);
  const positionY = requireFinite('positionY', args.positionY ?? 0, -EDITOR_LIMITS.maxPixelOffset, EDITOR_LIMITS.maxPixelOffset);
  const color = args.color ?? '#ffffff';
  const clip = baseClip(newId('clip'), TRACK_IDS.text, args.text.slice(0, 60), 'text', args.startTime, args.duration, color);
  clip.transform.positionX = positionX;
  clip.transform.positionY = positionY;
  clip.textProps = {
    content: args.text,
    fontSize,
    fontFamily: args.fontFamily ?? 'Inter, sans-serif',
    color,
    backgroundColor: args.backgroundColor,
    fontWeight: args.fontWeight ?? '700',
    textAlign: args.textAlign ?? 'center',
  };
  project.clips.push(clip);
  touch(project, now);
  return clip;
}

export function addOverlayClip(
  project: McpProjectRecord,
  args: {
    assetId: string;
    startTime: number;
    duration?: number;
    scale?: number;
    opacity?: number;
    positionX?: number;
    positionY?: number;
  },
  now: string,
  newId: NewId = defaultNewId,
): TimelineClip {
  requireClipRoom(project);
  const asset = findAsset(project, args.assetId);
  if (asset.type === 'audio') throw new EditorError('Overlay needs a video or image asset, not audio. Use add_sfx for audio.');
  requireFinite('startTime', args.startTime, 0, EDITOR_LIMITS.maxTimelineSeconds);
  const duration = requireFinite('duration', args.duration ?? asset.duration, 0.1, EDITOR_LIMITS.maxClipSeconds);
  const clip = baseClip(newId('clip'), TRACK_IDS.overlay, asset.name, asset.type === 'image' ? 'image' : 'video', args.startTime, duration, '#38bdf8');
  clip.mediaId = asset.id;
  clip.mediaUrl = asset.url;
  clip.sourceDuration = asset.duration;
  clip.transform = {
    scale: requireFinite('scale', args.scale ?? 1, 0.01, 10),
    positionX: requireFinite('positionX', args.positionX ?? 0, -EDITOR_LIMITS.maxPixelOffset, EDITOR_LIMITS.maxPixelOffset),
    positionY: requireFinite('positionY', args.positionY ?? 0, -EDITOR_LIMITS.maxPixelOffset, EDITOR_LIMITS.maxPixelOffset),
    rotation: 0,
    opacity: requireFinite('opacity', args.opacity ?? 1, 0, 1),
  };
  project.clips.push(clip);
  touch(project, now);
  return clip;
}

export function addSfxClip(
  project: McpProjectRecord,
  args: { assetId: string; startTime: number; duration?: number; volume?: number },
  now: string,
  newId: NewId = defaultNewId,
): TimelineClip {
  requireClipRoom(project);
  const asset = findAsset(project, args.assetId);
  if (asset.type !== 'audio') throw new EditorError('SFX needs an audio asset.');
  requireFinite('startTime', args.startTime, 0, EDITOR_LIMITS.maxTimelineSeconds);
  const duration = requireFinite('duration', args.duration ?? asset.duration, 0.1, EDITOR_LIMITS.maxClipSeconds);
  const clip = baseClip(newId('clip'), TRACK_IDS.sfx, asset.name, 'audio', args.startTime, duration, '#a3e635');
  clip.mediaId = asset.id;
  clip.mediaUrl = asset.url;
  clip.sourceDuration = asset.duration;
  clip.audioProps = { volume: requireFinite('volume', args.volume ?? 1, 0, 2), fadeIn: 0, fadeOut: 0 };
  project.clips.push(clip);
  touch(project, now);
  return clip;
}

export function addShapeClip(
  project: McpProjectRecord,
  args: {
    kind: 'rect' | 'ellipse';
    startTime: number;
    duration: number;
    widthPct: number;
    heightPct: number;
    fill: string;
    strokeColor?: string;
    strokeWidth?: number;
    positionX?: number;
    positionY?: number;
    scale?: number;
    opacity?: number;
  },
  now: string,
  newId: NewId = defaultNewId,
): TimelineClip {
  requireClipRoom(project);
  if (args.kind !== 'rect' && args.kind !== 'ellipse') {
    throw new EditorError('kind must be "rect" or "ellipse".');
  }
  requireFinite('startTime', args.startTime, 0, EDITOR_LIMITS.maxTimelineSeconds);
  requireFinite('duration', args.duration, 0.1, EDITOR_LIMITS.maxClipSeconds);
  requireFinite('widthPct', args.widthPct, SHAPE_LIMITS.minPct, SHAPE_LIMITS.maxPct);
  requireFinite('heightPct', args.heightPct, SHAPE_LIMITS.minPct, SHAPE_LIMITS.maxPct);
  if (!isSafeColor(args.fill)) throw new EditorError('fill must be a hex color like #ff8800 or rgba(255, 136, 0, 0.5).');
  if (args.strokeColor !== undefined && !isSafeColor(args.strokeColor)) {
    throw new EditorError('strokeColor must be a hex color or rgb()/rgba().');
  }
  const strokeWidth = requireFinite('strokeWidth', args.strokeWidth ?? 0, 0, SHAPE_LIMITS.maxStrokeWidth);
  if (args.strokeColor !== undefined && strokeWidth === 0) {
    throw new EditorError('strokeWidth must be greater than 0 when strokeColor is set.');
  }
  const clip = baseClip(newId('clip'), TRACK_IDS.overlay, `${args.kind} ${args.fill}`, 'shape', args.startTime, args.duration, args.fill);
  clip.shapeProps = {
    kind: args.kind,
    widthPct: args.widthPct,
    heightPct: args.heightPct,
    fill: args.fill,
    strokeColor: args.strokeColor,
    strokeWidth: strokeWidth || undefined,
  };
  clip.transform = {
    scale: requireFinite('scale', args.scale ?? 1, 0.01, 10),
    positionX: requireFinite('positionX', args.positionX ?? 0, -EDITOR_LIMITS.maxPixelOffset, EDITOR_LIMITS.maxPixelOffset),
    positionY: requireFinite('positionY', args.positionY ?? 0, -EDITOR_LIMITS.maxPixelOffset, EDITOR_LIMITS.maxPixelOffset),
    rotation: 0,
    opacity: requireFinite('opacity', args.opacity ?? 1, 0, 1),
  };
  project.clips.push(clip);
  touch(project, now);
  return clip;
}

export function setKeyframes(
  project: McpProjectRecord,
  clipId: string,
  keyframes: Array<{ timeOffset: number; property: KeyframeProperty; value: number; easing?: KeyframeEasing }>,
  now: string,
  newId: NewId = defaultNewId,
): ClipKeyframe[] {
  const clip = findClip(project, clipId);
  if (keyframes.length > EDITOR_LIMITS.maxKeyframesPerCall) {
    throw new EditorError(`At most ${EDITOR_LIMITS.maxKeyframesPerCall} keyframes per call.`);
  }
  const built: ClipKeyframe[] = keyframes.map((k, i) => {
    if (!KEYFRAME_PROPERTIES.includes(k.property)) {
      throw new EditorError(`Keyframe ${i}: property must be one of ${KEYFRAME_PROPERTIES.join(', ')}.`);
    }
    if (k.easing !== undefined && !KEYFRAME_EASINGS.includes(k.easing)) {
      throw new EditorError(`Keyframe ${i}: easing must be one of ${KEYFRAME_EASINGS.join(', ')}.`);
    }
    requireFinite(`Keyframe ${i} timeOffset`, k.timeOffset, 0, clip.duration);
    const [min, max] = KEYFRAME_RANGES[k.property];
    requireFinite(`Keyframe ${i} value (${k.property})`, k.value, min, max);
    return { id: newId('kf'), timeOffset: k.timeOffset, property: k.property, value: k.value, easing: k.easing ?? 'easeInOut' };
  });
  built.sort((a, b) => a.timeOffset - b.timeOffset || a.property.localeCompare(b.property));
  // Replaces all keyframes on the clip. Callers send the full set they want.
  clip.keyframes = built;
  touch(project, now);
  return built;
}

export function setTransition(
  project: McpProjectRecord,
  clipId: string,
  edge: 'in' | 'out',
  type: TransitionType,
  duration: number,
  now: string,
  newId: NewId = defaultNewId,
): ClipTransition {
  const clip = findClip(project, clipId);
  if (!TRANSITION_TYPES.includes(type)) {
    throw new EditorError(`Transition type must be one of ${TRANSITION_TYPES.join(', ')}.`);
  }
  requireFinite('transition duration', duration, EDITOR_LIMITS.minTransitionSeconds, EDITOR_LIMITS.maxTransitionSeconds);
  const transition: ClipTransition = { id: newId('tr'), type, duration };
  if (edge === 'in') clip.transitionIn = transition;
  else clip.transitionOut = transition;
  touch(project, now);
  return transition;
}

/** Compact, JSON-safe summary of a project for agents. */
export function summarizeTimeline(project: McpProjectRecord) {
  return {
    projectId: project.projectId,
    projectName: project.settings.name,
    aspectRatio: project.settings.aspectRatio,
    resolution: project.settings.resolution,
    fps: project.settings.fps,
    durationSeconds: project.durationSeconds,
    script: project.script,
    tracks: project.tracks.map((t) => ({ id: t.id, name: t.name, type: t.type })),
    assets: project.mediaList.map((m) => ({ id: m.id, name: m.name, type: m.type, duration: m.duration })),
    clips: project.clips.map((c) => ({
      id: c.id,
      trackId: c.trackId,
      type: c.type,
      name: c.name,
      startTime: c.startTime,
      duration: c.duration,
      assetId: c.mediaId ?? null,
      text: c.textProps?.content ?? null,
      shape: c.shapeProps ?? null,
      transform: c.transform,
      volume: c.audioProps.volume,
      keyframes: (c.keyframes ?? []).map((k) => ({ id: k.id, timeOffset: k.timeOffset, property: k.property, value: k.value, easing: k.easing ?? null })),
      transitionIn: c.transitionIn?.type ?? null,
      transitionOut: c.transitionOut?.type ?? null,
    })),
  };
}
