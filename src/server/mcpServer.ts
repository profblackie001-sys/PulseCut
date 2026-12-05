import crypto from 'node:crypto';
import type { Express, Request, Response, NextFunction } from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type {
  AspectRatioType,
  ClipTransition,
  MediaItem,
  MediaType,
  ProjectSettings,
  ScriptBeat,
  SrtCue,
  TimelineClip,
  TimelineTrack,
  TransitionType,
} from '../types.ts';
import { parseScriptBeatsWithExactIds } from '../utils/srtAlignmentEngine.ts';
import { parseSrt, formatSrtTimestamp } from '../utils/srtParser.ts';
import {
  cleanUploadedFilename,
  matchBeatsToImages,
  alignBeatsToAudio,
  buildTimelineClipsFromMatchedBeats,
  validateMatchingEngineData,
} from '../utils/matchingEngine.ts';
import { TRANSITION_PRESETS } from '../utils/transitionEngine.ts';
import { registerEditorTools } from './editorTools.ts';

export type PacingStyle = 'fast' | 'balanced' | 'cinematic' | 'punchy';
export type CaptionStylePreset =
  | 'highlighter_yellow'
  | 'cyber_cyan'
  | 'studio_white'
  | 'editorial_green';

export interface McpProjectRecord {
  projectId: string;
  status: 'ready' | 'processing' | 'error';
  createdAt: string;
  updatedAt: string;
  pacingStyle: PacingStyle;
  settings: ProjectSettings;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  mediaList: MediaItem[];
  srtCues: SrtCue[];
  script: string;
  durationSeconds: number;
  appliedEffects: string[];
  validation: {
    isValid: boolean;
    beatCount: number;
    matchedCount: number;
    unmatchedCount: number;
    warnings: string[];
  };
}

const PROJECT_ID_REGEX = /^proj_[a-f0-9]{24}$/;
const MAX_STORED_PROJECTS = 200;
const MAX_ACTIVE_SESSIONS = 100;
const SESSION_IDLE_TTL_MS = 30 * 60 * 1000;

const DEFAULT_MCP_TRACKS: TimelineTrack[] = [
  {
    id: 'track-text',
    name: 'Captions / Subtitles',
    type: 'text',
    isMuted: false,
    isLocked: false,
    isVisible: true,
    height: 38,
  },
  {
    id: 'track-overlay',
    name: 'Overlay / PIP V2',
    type: 'overlay',
    isMuted: false,
    isLocked: false,
    isVisible: true,
    height: 52,
  },
  {
    id: 'track-video',
    name: 'Main Video V1',
    type: 'video',
    isMuted: false,
    isLocked: false,
    isVisible: true,
    height: 68,
  },
  {
    id: 'track-audio-voice',
    name: 'Voiceover A1',
    type: 'audio',
    audioRole: 'voice',
    isMuted: false,
    isLocked: false,
    isVisible: true,
    height: 48,
  },
  {
    id: 'track-audio-bgm',
    name: 'BGM Lane 1 A2',
    type: 'audio',
    audioRole: 'bgm',
    autoDucking: {
      enabled: true,
      depthDb: -14,
      duckGain: 0.2,
      attackMs: 150,
      releaseMs: 400,
    },
    isMuted: false,
    isLocked: false,
    isVisible: true,
    height: 42,
  },
  {
    id: 'track-audio-sfx',
    name: 'SFX Lane A4',
    type: 'audio',
    audioRole: 'sfx',
    isMuted: false,
    isLocked: false,
    isVisible: true,
    height: 42,
  },
];

const CAPTION_STYLE_MAP: Record<
  CaptionStylePreset,
  {
    label: string;
    color: string;
    backgroundColor: string;
    strokeColor: string;
    strokeWidth: number;
    fontSize: number;
  }
> = {
  highlighter_yellow: {
    label: 'Highlighter Yellow Pop',
    color: '#ffd600',
    backgroundColor: 'rgba(10, 10, 14, 0.82)',
    strokeColor: '#000000',
    strokeWidth: 3,
    fontSize: 30,
  },
  cyber_cyan: {
    label: 'Cyber Cyan Glow',
    color: '#ffffff',
    backgroundColor: 'rgba(0, 26, 38, 0.78)',
    strokeColor: '#00d2ff',
    strokeWidth: 2,
    fontSize: 29,
  },
  studio_white: {
    label: 'Clean Studio White',
    color: '#ffffff',
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    strokeColor: '#18181b',
    strokeWidth: 2,
    fontSize: 28,
  },
  editorial_green: {
    label: 'Editorial Impact Box',
    color: '#00e676',
    backgroundColor: 'rgba(12, 24, 18, 0.88)',
    strokeColor: '#000000',
    strokeWidth: 2,
    fontSize: 30,
  },
};

function cloneTracks(): TimelineTrack[] {
  return DEFAULT_MCP_TRACKS.map((t) => ({
    ...t,
    autoDucking: t.autoDucking ? { ...t.autoDucking } : undefined,
  }));
}

/**
 * Resolves MCP_API_KEY from process.env, or generates a cryptographically random
 * in-memory dev key on startup if not yet configured.
 */
function resolveMcpApiKey(): { key: string; isTemporaryDevKey: boolean } {
  const raw = (process.env.MCP_API_KEY || '').trim();
  if (
    raw &&
    raw !== 'MY_MCP_API_KEY' &&
    !raw.startsWith('MY_') &&
    raw !== 'YOUR_MCP_API_KEY'
  ) {
    return { key: raw, isTemporaryDevKey: false };
  }
  return {
    key: `mcp_dev_${crypto.randomBytes(24).toString('hex')}`,
    isTemporaryDevKey: true,
  };
}

function timingSafeBearerMatch(providedToken: string, expectedKey: string): boolean {
  const a = Buffer.from(providedToken, 'utf8');
  const b = Buffer.from(expectedKey, 'utf8');
  if (a.length !== b.length) {
    // Perform a dummy comparison of equal lengths to avoid leaking length via timing
    crypto.timingSafeEqual(b, b);
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

/**
 * Validates external media URLs: allows only public http/https URLs and blocks
 * unsafe schemes, loopback, link-local metadata, and RFC1918 private network hosts.
 */
export function validateExternalMediaUrl(rawUrl: string): { ok: true; url: string } | { ok: false; reason: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, reason: `Invalid URL format: ${rawUrl}` };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, reason: `Unsupported URL protocol "${parsed.protocol}". Only http and https are allowed.` };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) {
    return { ok: false, reason: 'URL hostname is missing.' };
  }

  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    return { ok: false, reason: `Disallowed private/local host: ${host}` };
  }

  // IPv4 private / loopback / link-local ranges
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [o1, o2] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (
      o1 === 0 ||
      o1 === 10 ||
      o1 === 127 ||
      (o1 === 169 && o2 === 254) ||
      (o1 === 172 && o2 >= 16 && o2 <= 31) ||
      (o1 === 192 && o2 === 168) ||
      (o1 === 100 && o2 >= 64 && o2 <= 127)
    ) {
      return { ok: false, reason: `Disallowed private IPv4 address: ${host}` };
    }
  }

  // IPv6 loopback / unique local / link-local / IPv4-mapped IPv6 literals
  if (host.includes(':')) {
    if (
      host === '::' ||
      host === '::1' ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe80') ||
      host.startsWith('::ffff:')
    ) {
      return { ok: false, reason: `Disallowed private IPv6 address: ${host}` };
    }
  }

  return { ok: true, url: parsed.toString() };
}

function inferMediaTypeFromUrl(url: string, fallback: MediaType = 'video'): MediaType {
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    if (/\.(mp3|wav|m4a|aac|ogg|flac|opus)$/.test(pathname)) return 'audio';
    if (/\.(png|jpe?g|webp|gif|avif|bmp|svg)$/.test(pathname)) return 'image';
    if (/\.(mp4|webm|mov|m4v|mkv|avi)$/.test(pathname)) return 'video';
  } catch {
    // Fall back below
  }
  return fallback;
}

function deriveAssetNameFromUrl(url: string, index: number, type: MediaType): string {
  try {
    const pathname = new URL(url).pathname;
    const rawBase = pathname.split('/').filter(Boolean).pop() || '';
    const cleaned = cleanUploadedFilename(rawBase);
    if (cleaned && cleaned.length >= 2) {
      return cleaned.slice(0, 140);
    }
  } catch {
    // Fall back below
  }
  const ext = type === 'audio' ? 'mp3' : type === 'image' ? 'jpg' : 'mp4';
  return `asset_${index + 1}.${ext}`;
}

function parseScriptIntoDynamicBeats(script: string): ScriptBeat[] {
  const parsed = parseScriptBeatsWithExactIds(script);
  if (parsed.length > 1) return parsed;

  // If the caller provided a prose paragraph or multi-sentence instructions, segment cleanly by sentences
  const trimmed = script.trim();
  const sentences = trimmed
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  if (sentences.length > 1) {
    return sentences.map((text, i) => ({
      id: String(i + 1),
      beatNumber: i + 1,
      text,
      rawText: text,
    }));
  }

  if (parsed.length === 1) return parsed;

  return [
    {
      id: '1',
      beatNumber: 1,
      text: trimmed.slice(0, 220) || 'Opening scene',
      rawText: trimmed,
    },
  ];
}

function computeTimelineDuration(clips: TimelineClip[]): number {
  let maxEnd = 0;
  for (const clip of clips) {
    const end = (clip.startTime || 0) + (clip.duration || 0);
    if (end > maxEnd) maxEnd = end;
  }
  return Math.round(maxEnd * 1000) / 1000;
}

function resolveRequestBaseUrl(req?: Request): string {
  const configuredAppUrl = (process.env.APP_URL || '').trim();
  if (
    configuredAppUrl &&
    configuredAppUrl !== 'MY_APP_URL' &&
    /^https?:\/\//i.test(configuredAppUrl)
  ) {
    return configuredAppUrl.replace(/\/+$/, '');
  }

  if (req) {
    const protoHeader = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim();
    const proto = protoHeader === 'https' || protoHeader === 'http' ? protoHeader : req.protocol || 'http';
    const hostHeader = (
      (req.headers['x-forwarded-host'] as string | undefined) ||
      req.headers.host ||
      ''
    )
      .split(',')[0]
      .trim();
    if (hostHeader && /^[a-zA-Z0-9.-]+(?::\d+)?$/.test(hostHeader)) {
      return `${proto}://${hostHeader}`;
    }
  }

  return 'http://localhost:3000';
}

function buildProjectLinks(projectId: string, baseUrl: string) {
  return {
    previewUrl: `${baseUrl}/?project=${projectId}`,
    exportUrl: `${baseUrl}/?project=${projectId}&export=1`,
    exportSpecUrl: `${baseUrl}/api/mcp/projects/${projectId}/export?format=json`,
    srtDownloadUrl: `${baseUrl}/api/mcp/projects/${projectId}/export?format=srt`,
  };
}

function applyTransitionsToClips(
  clips: TimelineClip[],
  transitionType: TransitionType,
  transitionDuration: number
): { clips: TimelineClip[]; transitionsAdded: number } {
  const videoClips = clips
    .filter((c) => c.trackId === 'track-video')
    .sort((a, b) => a.startTime - b.startTime);

  const transitionById = new Map<string, ClipTransition>();
  let transitionsAdded = 0;

  for (let i = 1; i < videoClips.length; i++) {
    const cur = videoClips[i];
    const prev = videoClips[i - 1];
    const safeDur = Math.max(
      0.2,
      Math.min(transitionDuration, cur.duration * 0.4, prev.duration * 0.4)
    );
    const roundedDur = Math.round(safeDur * 100) / 100;
    transitionById.set(cur.id, {
      id: `tr-${transitionType}-${i}-${Date.now()}`,
      type: transitionType,
      duration: roundedDur,
    });
    transitionsAdded++;
  }

  const updated = clips.map((c) => {
    const tr = transitionById.get(c.id);
    if (!tr) return c;
    return {
      ...c,
      transitionIn: tr,
    };
  });

  return { clips: updated, transitionsAdded };
}

function applyKenBurnsToClips(clips: TimelineClip[], pacingStyle: PacingStyle): TimelineClip[] {
  const maxZoom =
    pacingStyle === 'fast' || pacingStyle === 'punchy'
      ? 1.14
      : pacingStyle === 'cinematic'
      ? 1.08
      : 1.1;

  let visIdx = 0;
  return clips.map((c) => {
    if (c.trackId !== 'track-video') return c;
    const isZoomIn = visIdx % 2 === 0;
    visIdx++;
    const startScale = isZoomIn ? 1.0 : maxZoom;
    const endScale = isZoomIn ? maxZoom : 1.0;
    return {
      ...c,
      keyframes: [
        {
          id: `kf-scale-start-${c.id}`,
          timeOffset: 0,
          property: 'scale',
          value: startScale,
          easing: 'easeInOut',
        },
        {
          id: `kf-scale-end-${c.id}`,
          timeOffset: Math.max(0.1, Math.round(c.duration * 100) / 100),
          property: 'scale',
          value: endScale,
          easing: 'easeInOut',
        },
      ],
    };
  });
}

function cutDeadSpaceOnTimeline(clips: TimelineClip[]): {
  clips: TimelineClip[];
  removedPausesCount: number;
  savedSeconds: number;
} {
  const videoClips = clips
    .filter((c) => c.trackId === 'track-video')
    .sort((a, b) => a.startTime - b.startTime);

  if (videoClips.length === 0) {
    return { clips, removedPausesCount: 0, savedSeconds: 0 };
  }

  let cursor = 0;
  let removedPausesCount = 0;
  let savedSeconds = 0;

  const updatedVideoMap = new Map<
    string,
    { oldStart: number; oldDuration: number; startTime: number; duration: number }
  >();

  for (const clip of videoClips) {
    const gapBefore = Math.max(0, clip.startTime - cursor);
    const holdTrim =
      clip.deadSpaceHeld && clip.deadSpaceHeld > 0.12
        ? Math.min(clip.duration * 0.35, clip.deadSpaceHeld * 0.85)
        : clip.duration > 2.2
        ? Math.min(0.45, clip.duration * 0.12)
        : 0;

    if (gapBefore > 0.04 || holdTrim > 0.04) {
      removedPausesCount += 1;
      savedSeconds += gapBefore + holdTrim;
    }

    const newDuration = Math.max(0.4, Math.round((clip.duration - holdTrim) * 100) / 100);
    const newStart = Math.round(cursor * 100) / 100;
    updatedVideoMap.set(clip.id, {
      oldStart: clip.startTime,
      oldDuration: clip.duration,
      startTime: newStart,
      duration: newDuration,
    });
    cursor = newStart + newDuration;
  }

  const videoRanges = Array.from(updatedVideoMap.values());

  const nextClips = clips.map((c) => {
    const up = updatedVideoMap.get(c.id);
    if (up) {
      return {
        ...c,
        startTime: up.startTime,
        duration: up.duration,
        deadSpaceHeld: 0,
      };
    }

    if (c.trackId === 'track-audio-voice' && cursor > 0) {
      return {
        ...c,
        startTime: 0,
        duration: Math.max(1, Math.round(cursor * 100) / 100),
      };
    }

    // Re-anchor text captions to their corresponding tightened visual slot
    if (c.trackId === 'track-text' || c.type === 'text') {
      const owner = videoRanges.find(
        (r) => c.startTime >= r.oldStart - 0.15 && c.startTime < r.oldStart + r.oldDuration + 0.05
      );
      if (owner) {
        const relOffset = Math.max(0, c.startTime - owner.oldStart);
        const newStart = Math.round((owner.startTime + Math.min(relOffset, owner.duration * 0.25)) * 100) / 100;
        const newDur = Math.max(0.35, Math.min(c.duration, Math.round((owner.startTime + owner.duration - newStart) * 100) / 100));
        return {
          ...c,
          startTime: newStart,
          duration: newDur,
        };
      }
    }

    return c;
  });

  return {
    clips: nextClips,
    removedPausesCount,
    savedSeconds: Math.round(savedSeconds * 100) / 100,
  };
}

function applyAutoCaptionsToTimeline(
  clips: TimelineClip[],
  srtCues: SrtCue[],
  stylePreset: CaptionStylePreset
): { clips: TimelineClip[]; captionCount: number; styleLabel: string } {
  const style = CAPTION_STYLE_MAP[stylePreset] || CAPTION_STYLE_MAP.highlighter_yellow;
  const existingTextClips = clips.filter((c) => c.trackId === 'track-text' || c.type === 'text');

  if (existingTextClips.length > 0) {
    const updated = clips.map((c) => {
      if (c.trackId !== 'track-text' && c.type !== 'text') return c;
      return {
        ...c,
        textProps: {
          content: c.textProps?.content || c.name || 'Caption',
          fontSize: style.fontSize,
          fontFamily: 'Plus Jakarta Sans',
          color: style.color,
          backgroundColor: style.backgroundColor,
          fontWeight: '800',
          textAlign: 'center' as const,
          strokeColor: style.strokeColor,
          strokeWidth: style.strokeWidth,
        },
      };
    });
    return { clips: updated, captionCount: existingTextClips.length, styleLabel: style.label };
  }

  let generatedCaptions: TimelineClip[] = [];

  if (srtCues.length > 0) {
    generatedCaptions = srtCues.map((cue, idx) => ({
      id: `cap-srt-${Date.now()}-${idx}`,
      trackId: 'track-text',
      name: cue.text.slice(0, 24),
      type: 'text',
      startTime: cue.start,
      duration: Math.max(0.45, Math.round((cue.end - cue.start) * 1000) / 1000),
      trimStart: 0,
      color: '#ffd600',
      transform: { scale: 1, positionX: 0, positionY: 35, rotation: 0, opacity: 1 },
      audioProps: { volume: 0, fadeIn: 0, fadeOut: 0 },
      textProps: {
        content: cue.text,
        fontSize: style.fontSize,
        fontFamily: 'Plus Jakarta Sans',
        color: style.color,
        backgroundColor: style.backgroundColor,
        fontWeight: '800',
        textAlign: 'center',
        strokeColor: style.strokeColor,
        strokeWidth: style.strokeWidth,
      },
    }));
  } else {
    const videoClips = clips
      .filter((c) => c.trackId === 'track-video')
      .sort((a, b) => a.startTime - b.startTime);

    generatedCaptions = videoClips.map((vc, idx) => {
      const content = (vc.scriptText || vc.name || `Scene ${idx + 1}`).trim();
      return {
        id: `cap-clip-${Date.now()}-${idx}`,
        trackId: 'track-text',
        name: content.slice(0, 24),
        type: 'text',
        startTime: vc.startTime,
        duration: Math.max(0.45, Math.round(vc.duration * 1000) / 1000),
        trimStart: 0,
        color: '#ffd600',
        transform: { scale: 1, positionX: 0, positionY: 35, rotation: 0, opacity: 1 },
        audioProps: { volume: 0, fadeIn: 0, fadeOut: 0 },
        textProps: {
          content,
          fontSize: style.fontSize,
          fontFamily: 'Plus Jakarta Sans',
          color: style.color,
          backgroundColor: style.backgroundColor,
          fontWeight: '800',
          textAlign: 'center',
          strokeColor: style.strokeColor,
          strokeWidth: style.strokeWidth,
        },
      };
    });
  }

  return {
    clips: [...clips, ...generatedCaptions],
    captionCount: generatedCaptions.length,
    styleLabel: style.label,
  };
}

function buildSrtFromProject(project: McpProjectRecord): string {
  const captionClips = project.clips
    .filter((c) => (c.type === 'text' && c.textProps?.content) || (c.trackId === 'track-video' && c.scriptText))
    .sort((a, b) => a.startTime - b.startTime);

  const textClips = captionClips.filter((c) => c.type === 'text' && c.textProps?.content);
  const sourceClips = textClips.length > 0 ? textClips : captionClips;

  return sourceClips
    .map((clip, i) => {
      const start = formatSrtTimestamp(clip.startTime);
      const end = formatSrtTimestamp(clip.startTime + Math.max(0.2, clip.duration));
      const text = (clip.textProps?.content || clip.scriptText || clip.name).trim();
      return `${i + 1}\n${start} --> ${end}\n${text}\n`;
    })
    .join('\n');
}

export function registerMcpRoutes(app: Express): {
  mcpApiKey: string;
  isTemporaryDevKey: boolean;
} {
  const { key: mcpApiKey, isTemporaryDevKey } = resolveMcpApiKey();

  if (isTemporaryDevKey) {
    console.log(
      `[MCP] MCP_API_KEY is not set in environment. Generated temporary dev Bearer key: ${mcpApiKey}`
    );
    console.log(
      '[MCP] Set MCP_API_KEY in Settings > Secrets for a persistent production key.'
    );
  } else {
    console.log('[MCP] Remote MCP server enabled at /mcp with configured MCP_API_KEY.');
  }

  // In-memory LRU store of MCP auto-edited projects
  const projects = new Map<string, McpProjectRecord>();

  const saveProject = (project: McpProjectRecord) => {
    projects.delete(project.projectId);
    projects.set(project.projectId, project);
    while (projects.size > MAX_STORED_PROJECTS) {
      const oldestId = projects.keys().next().value;
      if (!oldestId) break;
      projects.delete(oldestId);
    }
  };

  // Active Streamable HTTP sessions keyed by Mcp-Session-Id
  const sessions = new Map<
    string,
    {
      transport: StreamableHTTPServerTransport;
      server: McpServer;
      lastActivityAt: number;
    }
  >();

  // Periodic stale session sweeper
  const sessionSweepInterval = setInterval(() => {
    const now = Date.now();
    for (const [sid, session] of sessions.entries()) {
      if (now - session.lastActivityAt > SESSION_IDLE_TTL_MS) {
        sessions.delete(sid);
        void session.transport.close().catch(() => {});
        void session.server.close().catch(() => {});
      }
    }
  }, 5 * 60 * 1000);
  sessionSweepInterval.unref();

  /**
   * Factory creating a configured McpServer instance bound to the current request base URL.
   */
  const createAutoEditorMcpServer = (getBaseUrl: () => string): McpServer => {
    const server = new McpServer(
      {
        name: 'imagesync-auto-editor',
        version: '1.0.0',
      },
      {
        capabilities: {
          tools: {},
        },
      }
    );

    // -----------------------------------------------------------------------
    // Tool 1: auto_edit_video
    // -----------------------------------------------------------------------
    // Agent-built motion graphics tools (create_project, add_text_layer, set_keyframes, ...)
    registerEditorTools(server, {
      get: (id) => projects.get(id),
      save: (project) => saveProject(project),
      links: (id) => buildProjectLinks(id, getBaseUrl()),
      validateMediaUrl: (url) => validateExternalMediaUrl(url),
    });

    const assetSchema = z.object({
      url: z
        .string()
        .url()
        .describe('Public HTTP/HTTPS URL to a video, image, or audio media file.'),
      name: z
        .string()
        .min(1)
        .max(180)
        .optional()
        .describe('Optional descriptive filename used by the semantic beat matcher.'),
      type: z
        .enum(['video', 'image', 'audio'])
        .optional()
        .describe('Media type; inferred automatically from URL extension if omitted.'),
      duration: z
        .number()
        .positive()
        .max(7200)
        .optional()
        .describe('Optional duration in seconds for video or audio assets.'),
      visualDescription: z
        .string()
        .max(500)
        .optional()
        .describe('Optional description of visual content to improve beat-to-asset matching.'),
    });

    server.registerTool(
      'auto_edit_video',
      {
        title: 'Auto-Edit Video',
        description:
          'Runs the auto-editor pipeline on a video/media URL or list of visual/audio assets using your script or editing instructions, aspect ratio (16:9 or 9:16), and pacing style. Assembles a synchronized multi-track timeline and returns a projectId plus preview and export URLs.',
        inputSchema: {
          projectName: z
            .string()
            .min(1)
            .max(120)
            .optional()
            .describe('Optional human-readable project name.'),
          mediaUrl: z
            .string()
            .url()
            .optional()
            .describe('Primary public HTTP/HTTPS video or image URL to auto-edit.'),
          assets: z
            .array(assetSchema)
            .max(300)
            .optional()
            .describe('Optional list of visual/audio media assets (images, video clips, voiceover).'),
          audioUrl: z
            .string()
            .url()
            .optional()
            .describe('Optional public HTTP/HTTPS voiceover or narration audio track URL.'),
          script: z
            .string()
            .min(1)
            .max(50000)
            .describe(
              'Script beats (e.g. numbered lines), narration transcript, or editing instructions.'
            ),
          srtContent: z
            .string()
            .max(100000)
            .optional()
            .describe('Optional SRT subtitle content for millisecond-accurate beat alignment.'),
          aspectRatio: z
            .enum(['16:9', '9:16'])
            .default('16:9')
            .describe('Output aspect ratio: 16:9 (landscape 1920x1080) or 9:16 (vertical 1080x1920).'),
          pacingStyle: z
            .enum(['fast', 'balanced', 'cinematic', 'punchy'])
            .default('balanced')
            .describe(
              'Pacing style controlling beat cadence, motion energy, and transition style.'
            ),
          targetDurationSeconds: z
            .number()
            .positive()
            .max(3600)
            .optional()
            .describe('Optional total target duration in seconds.'),
        },
      },
      async (args) => {
        const rawAssets = args.assets ? [...args.assets] : [];
        if (!args.mediaUrl && rawAssets.length === 0) {
          return {
            isError: true,
            content: [
              {
                type: 'text' as const,
                text: 'Validation error: provide either "mediaUrl" or a non-empty "assets" list.',
              },
            ],
          };
        }

        const mediaItems: MediaItem[] = [];
        let masterAudioItem: MediaItem | null = null;

        // Validate and normalize primary mediaUrl
        if (args.mediaUrl) {
          const check = validateExternalMediaUrl(args.mediaUrl);
          if (!check.ok) {
            return {
              isError: true,
              content: [{ type: 'text' as const, text: `Rejected mediaUrl: ${check.reason}` }],
            };
          }
          const inferredType = inferMediaTypeFromUrl(check.url, 'video');
          const name = deriveAssetNameFromUrl(check.url, 0, inferredType);
          const item: MediaItem = {
            id: `mcp-media-primary-${crypto.randomBytes(4).toString('hex')}`,
            name,
            originalFilename: name,
            type: inferredType,
            url: check.url,
            thumbnailUrl: inferredType === 'image' ? check.url : undefined,
            duration: args.targetDurationSeconds || (inferredType === 'video' ? 15 : 5),
            category: 'uploads',
          };
          mediaItems.push(item);
          if (inferredType === 'audio') {
            masterAudioItem = item;
          }
        }

        // Validate and normalize assets list
        for (let i = 0; i < rawAssets.length; i++) {
          const entry = rawAssets[i];
          const check = validateExternalMediaUrl(entry.url);
          if (!check.ok) {
            return {
              isError: true,
              content: [
                {
                  type: 'text' as const,
                  text: `Rejected assets[${i}].url: ${check.reason}`,
                },
              ],
            };
          }
          const mediaType = entry.type || inferMediaTypeFromUrl(check.url, 'image');
          const name = entry.name
            ? cleanUploadedFilename(entry.name)
            : deriveAssetNameFromUrl(check.url, mediaItems.length, mediaType);
          const item: MediaItem = {
            id: `mcp-media-${i + 1}-${crypto.randomBytes(4).toString('hex')}`,
            name,
            originalFilename: name,
            type: mediaType,
            url: check.url,
            thumbnailUrl: mediaType === 'image' ? check.url : undefined,
            duration: entry.duration || (mediaType === 'video' ? 8 : mediaType === 'audio' ? 30 : 5),
            visualDescription: entry.visualDescription,
            category: 'uploads',
          };
          mediaItems.push(item);
          if (mediaType === 'audio' && !masterAudioItem) {
            masterAudioItem = item;
          }
        }

        // Validate and normalize optional audioUrl
        if (args.audioUrl) {
          const check = validateExternalMediaUrl(args.audioUrl);
          if (!check.ok) {
            return {
              isError: true,
              content: [{ type: 'text' as const, text: `Rejected audioUrl: ${check.reason}` }],
            };
          }
          const name = deriveAssetNameFromUrl(check.url, mediaItems.length, 'audio');
          const audioItem: MediaItem = {
            id: `mcp-audio-${crypto.randomBytes(4).toString('hex')}`,
            name,
            originalFilename: name,
            type: 'audio',
            url: check.url,
            duration: args.targetDurationSeconds || 30,
            category: 'uploads',
          };
          mediaItems.push(audioItem);
          masterAudioItem = audioItem;
        }

        const visualAssets = mediaItems.filter((m) => m.type === 'video' || m.type === 'image');
        if (visualAssets.length === 0) {
          return {
            isError: true,
            content: [
              {
                type: 'text' as const,
                text: 'Validation error: at least one video or image asset is required in mediaUrl or assets.',
              },
            ],
          };
        }

        // Parse script beats and optional SRT cues
        const beats = parseScriptIntoDynamicBeats(args.script);
        const srtCues = args.srtContent ? parseSrt(args.srtContent) : [];

        // Pacing cadence in seconds per beat when no SRT/duration dictates length
        const pacingSecondsPerBeat: Record<PacingStyle, number> = {
          fast: 1.6,
          punchy: 2.0,
          balanced: 2.8,
          cinematic: 4.0,
        };
        const pacingStyle = args.pacingStyle;
        const srtEnd = srtCues.length > 0 ? srtCues[srtCues.length - 1].end : 0;
        const inferredDuration = Math.max(
          2,
          Math.round(
            (args.targetDurationSeconds ||
              srtEnd ||
              (masterAudioItem ? masterAudioItem.duration : 0) ||
              beats.length * pacingSecondsPerBeat[pacingStyle]) * 100
          ) / 100
        );

        // Run the existing ImageSync matching + alignment + assembly pipeline
        const matched = matchBeatsToImages(beats, visualAssets);

        // Ensure single-source video URLs or unmatched beats cleanly bind to available visual media
        const boundMatches = matched.map((beat, idx) => {
          if (beat.isMatched && beat.matchedImage) return beat;
          const fallbackVisual = visualAssets[idx % visualAssets.length];
          return {
            ...beat,
            matchedImage: fallbackVisual,
            matchedFilename: fallbackVisual.originalFilename || fallbackVisual.name,
            matchConfidence: Math.max(beat.matchConfidence, 0.72),
            matchReason:
              visualAssets.length === 1
                ? `Auto-segmented primary media (${fallbackVisual.name}) for Beat ${beat.id}`
                : `Sequential visual fallback (${fallbackVisual.name}) for Beat ${beat.id}`,
            isMatched: true,
          };
        });

        const aligned = alignBeatsToAudio(
          boundMatches,
          inferredDuration,
          undefined,
          undefined,
          srtCues.length > 0 ? srtCues : undefined
        );

        const validation = validateMatchingEngineData(aligned, inferredDuration);

        let timelineClips = buildTimelineClipsFromMatchedBeats(
          aligned,
          masterAudioItem,
          inferredDuration,
          {
            shortClipMode: pacingStyle === 'fast' || pacingStyle === 'punchy' ? 'loop' : 'freeze',
            muteBrollAudio: Boolean(masterAudioItem),
          }
        );

        // If a single long video URL was segmented into multiple beats, advance trimStart sequentially
        if (visualAssets.length === 1 && visualAssets[0].type === 'video') {
          let runningTrim = 0;
          timelineClips = timelineClips.map((c) => {
            if (c.trackId !== 'track-video') return c;
            const updated = {
              ...c,
              trimStart: Math.round(runningTrim * 100) / 100,
            };
            runningTrim += c.duration;
            return updated;
          });
        }

        // Apply pacing-appropriate motion & subtle transitions
        const appliedEffects: string[] = [`auto_edit:${pacingStyle}`];
        timelineClips = applyKenBurnsToClips(timelineClips, pacingStyle);
        appliedEffects.push('ken_burns_motion');

        const defaultTransition: TransitionType =
          pacingStyle === 'fast'
            ? 'slide_left'
            : pacingStyle === 'punchy'
            ? 'wipe_right'
            : 'dissolve';
        const defaultTransitionDur =
          pacingStyle === 'fast' ? 0.3 : pacingStyle === 'punchy' ? 0.4 : pacingStyle === 'cinematic' ? 0.8 : 0.5;
        const trResult = applyTransitionsToClips(
          timelineClips,
          defaultTransition,
          defaultTransitionDur
        );
        timelineClips = trResult.clips;
        if (trResult.transitionsAdded > 0) {
          appliedEffects.push(`transitions:${defaultTransition}`);
        }

        const aspectRatio: AspectRatioType = args.aspectRatio;
        const resolution =
          aspectRatio === '9:16'
            ? { width: 1080, height: 1920 }
            : { width: 1920, height: 1080 };

        const projectId = `proj_${crypto.randomBytes(12).toString('hex')}`;
        const nowIso = new Date().toISOString();
        const durationSeconds = computeTimelineDuration(timelineClips);

        const project: McpProjectRecord = {
          projectId,
          status: 'ready',
          createdAt: nowIso,
          updatedAt: nowIso,
          pacingStyle,
          settings: {
            name: args.projectName?.trim() || `Auto-Edit ${projectId.slice(5, 11)}`,
            aspectRatio,
            fps: 30,
            resolution,
            sampleRate: 48000,
          },
          tracks: cloneTracks(),
          clips: timelineClips,
          mediaList: mediaItems,
          srtCues,
          script: args.script,
          durationSeconds,
          appliedEffects,
          validation: {
            isValid: validation.isValid,
            beatCount: validation.beatCount,
            matchedCount: validation.matchedCount,
            unmatchedCount: validation.unmatchedCount,
            warnings: validation.warnings.slice(0, 10),
          },
        };

        saveProject(project);

        const links = buildProjectLinks(projectId, getBaseUrl());
        const visualClipCount = timelineClips.filter((c) => c.trackId === 'track-video').length;
        const captionCount = timelineClips.filter((c) => c.type === 'text').length;
        const audioClipCount = timelineClips.filter((c) => c.type === 'audio').length;

        const payload = {
          projectId,
          projectName: project.settings.name,
          status: project.status,
          aspectRatio,
          resolution,
          fps: project.settings.fps,
          pacingStyle,
          durationSeconds,
          clipCount: timelineClips.length,
          visualClipCount,
          captionCount,
          audioClipCount,
          transitionsCount: trResult.transitionsAdded,
          appliedEffects,
          previewUrl: links.previewUrl,
          exportUrl: links.exportUrl,
          exportSpecUrl: links.exportSpecUrl,
          srtDownloadUrl: links.srtDownloadUrl,
        };

        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify(payload, null, 2),
            },
          ],
        };
      }
    );

    // -----------------------------------------------------------------------
    // Tool 2: add_captions_and_effects
    // -----------------------------------------------------------------------
    const transitionIds = TRANSITION_PRESETS.map((p) => p.id) as [
      TransitionType,
      ...TransitionType[],
    ];

    server.registerTool(
      'add_captions_and_effects',
      {
        title: 'Add Captions and Effects',
        description:
          'Applies styled auto-captions, cuts dead space/silent pauses with ripple timing, and adds visual transitions (and optional Ken Burns motion) to an existing auto-edited project ID.',
        inputSchema: {
          projectId: z
            .string()
            .regex(PROJECT_ID_REGEX, 'Invalid projectId format (expected proj_<24 hex chars>).')
            .describe('The projectId returned by auto_edit_video.'),
          addCaptions: z
            .boolean()
            .default(true)
            .describe('Generate or restyle synchronized captions on the text track.'),
          captionStyle: z
            .enum(['highlighter_yellow', 'cyber_cyan', 'studio_white', 'editorial_green'])
            .default('highlighter_yellow')
            .describe('Caption typography style preset.'),
          cutDeadSpace: z
            .boolean()
            .default(true)
            .describe('Detect and ripple-cut silent pauses and dead space across the timeline.'),
          addTransitions: z
            .boolean()
            .default(true)
            .describe('Apply transitions between consecutive visual clips.'),
          transitionType: z
            .enum(transitionIds)
            .default('dissolve')
            .describe('Transition preset to apply across cuts.'),
          transitionDuration: z
            .number()
            .min(0.2)
            .max(2.0)
            .default(0.6)
            .describe('Transition duration in seconds (0.2 to 2.0).'),
          applyKenBurns: z
            .boolean()
            .default(false)
            .describe('Optionally refresh alternating Ken Burns zoom keyframes across visual clips.'),
        },
      },
      async (args) => {
        const project = projects.get(args.projectId);
        if (!project) {
          return {
            isError: true,
            content: [
              {
                type: 'text' as const,
                text: `Project not found: ${args.projectId}. Create a project first with auto_edit_video.`,
              },
            ],
          };
        }

        let clips = [...project.clips];
        const tracks = project.tracks.map((t) => ({ ...t }));
        const effectsLog: string[] = [];

        let removedPausesCount = 0;
        let savedSeconds = 0;
        if (args.cutDeadSpace) {
          const cutRes = cutDeadSpaceOnTimeline(clips);
          clips = cutRes.clips;
          removedPausesCount = cutRes.removedPausesCount;
          savedSeconds = cutRes.savedSeconds;
          effectsLog.push(`dead_space_cut:${savedSeconds}s`);
        }

        let captionCount = clips.filter((c) => c.type === 'text').length;
        let captionStyleLabel = CAPTION_STYLE_MAP[args.captionStyle].label;
        if (args.addCaptions) {
          for (const t of tracks) {
            if (t.id === 'track-text' || t.type === 'text') {
              t.isVisible = true;
            }
          }
          const capRes = applyAutoCaptionsToTimeline(clips, project.srtCues, args.captionStyle);
          clips = capRes.clips;
          captionCount = capRes.captionCount;
          captionStyleLabel = capRes.styleLabel;
          effectsLog.push(`captions:${args.captionStyle}`);
        }

        let transitionsAdded = 0;
        if (args.addTransitions) {
          const trRes = applyTransitionsToClips(
            clips,
            args.transitionType,
            args.transitionDuration
          );
          clips = trRes.clips;
          transitionsAdded = trRes.transitionsAdded;
          effectsLog.push(`transitions:${args.transitionType}`);
        }

        if (args.applyKenBurns) {
          clips = applyKenBurnsToClips(clips, project.pacingStyle);
          effectsLog.push('ken_burns_motion');
        }

        const updatedDuration = computeTimelineDuration(clips);
        const updatedProject: McpProjectRecord = {
          ...project,
          tracks,
          clips,
          durationSeconds: updatedDuration,
          updatedAt: new Date().toISOString(),
          appliedEffects: Array.from(new Set([...project.appliedEffects, ...effectsLog])),
        };

        saveProject(updatedProject);

        const links = buildProjectLinks(updatedProject.projectId, getBaseUrl());
        const payload = {
          projectId: updatedProject.projectId,
          status: updatedProject.status,
          durationSeconds: updatedProject.durationSeconds,
          removedPausesCount,
          savedSeconds,
          captionCount,
          captionStyle: captionStyleLabel,
          transitionsAdded,
          transitionType: args.addTransitions ? args.transitionType : null,
          appliedEffects: updatedProject.appliedEffects,
          previewUrl: links.previewUrl,
          exportUrl: links.exportUrl,
          exportSpecUrl: links.exportSpecUrl,
          srtDownloadUrl: links.srtDownloadUrl,
        };

        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify(payload, null, 2),
            },
          ],
        };
      }
    );

    // -----------------------------------------------------------------------
    // Tool 3: get_project_status
    // -----------------------------------------------------------------------
    server.registerTool(
      'get_project_status',
      {
        title: 'Get Project Status',
        description:
          'Returns the current timeline status, clip breakdown, applied effects, and preview/downloadable export links for a project ID.',
        inputSchema: {
          projectId: z
            .string()
            .regex(PROJECT_ID_REGEX, 'Invalid projectId format (expected proj_<24 hex chars>).')
            .describe('The projectId to inspect.'),
        },
      },
      async (args) => {
        const project = projects.get(args.projectId);
        if (!project) {
          return {
            isError: true,
            content: [
              {
                type: 'text' as const,
                text: `Project not found: ${args.projectId}`,
              },
            ],
          };
        }

        const links = buildProjectLinks(project.projectId, getBaseUrl());
        const visualClips = project.clips.filter((c) => c.trackId === 'track-video');
        const audioClips = project.clips.filter((c) => c.type === 'audio');
        const captionClips = project.clips.filter((c) => c.type === 'text');
        const transitionsCount = visualClips.filter((c) => Boolean(c.transitionIn)).length;

        const payload = {
          projectId: project.projectId,
          projectName: project.settings.name,
          status: project.status,
          createdAt: project.createdAt,
          updatedAt: project.updatedAt,
          aspectRatio: project.settings.aspectRatio,
          resolution: project.settings.resolution,
          fps: project.settings.fps,
          pacingStyle: project.pacingStyle,
          durationSeconds: project.durationSeconds,
          timeline: {
            totalClips: project.clips.length,
            visualClips: visualClips.length,
            audioClips: audioClips.length,
            captionClips: captionClips.length,
            transitionsCount,
            tracks: project.tracks.map((t) => ({
              id: t.id,
              name: t.name,
              type: t.type,
              isVisible: t.isVisible,
              isMuted: t.isMuted,
            })),
          },
          appliedEffects: project.appliedEffects,
          validation: project.validation,
          previewUrl: links.previewUrl,
          exportUrl: links.exportUrl,
          downloadableExports: {
            interactiveVideoExportUrl: links.exportUrl,
            timelineJsonUrl: links.exportSpecUrl,
            srtSubtitlesUrl: links.srtDownloadUrl,
          },
        };

        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify(payload, null, 2),
            },
          ],
        };
      }
    );

    return server;
  };

  // -------------------------------------------------------------------------
  // CORS middleware for /mcp (supports server-to-server & external MCP apps
  // without emitting wildcard Access-Control-Allow-Origin: * on authenticated routes)
  // -------------------------------------------------------------------------
  const mcpCorsMiddleware = (req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin) {
      try {
        const parsedOrigin = new URL(origin);
        if (parsedOrigin.protocol === 'https:' || parsedOrigin.protocol === 'http:') {
          res.setHeader('Access-Control-Allow-Origin', parsedOrigin.origin);
          res.setHeader('Vary', 'Origin');
        }
      } catch {
        // Ignore malformed Origin headers
      }
    }
    res.setHeader('Access-Control-Allow-Methods', 'POST, GET, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, Accept, Mcp-Session-Id, Last-Event-ID'
    );
    res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id');
    res.setHeader('Access-Control-Max-Age', '86400');

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  };

  // -------------------------------------------------------------------------
  // Bearer token auth middleware for /mcp
  // -------------------------------------------------------------------------
  const mcpAuthMiddleware = (req: Request, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match || !timingSafeBearerMatch(match[1].trim(), mcpApiKey)) {
      res.setHeader('WWW-Authenticate', 'Bearer realm="mcp"');
      res.status(401).json({
        jsonrpc: '2.0',
        error: {
          code: -32001,
          message: 'Unauthorized: valid Authorization: Bearer <MCP_API_KEY> header is required.',
        },
        id: null,
      });
      return;
    }
    next();
  };

  app.options('/mcp', mcpCorsMiddleware);

  // -------------------------------------------------------------------------
  // POST /mcp — Streamable HTTP JSON-RPC endpoint (stateful sessions + stateless fallback)
  // -------------------------------------------------------------------------
  app.post('/mcp', mcpCorsMiddleware, mcpAuthMiddleware, async (req: Request, res: Response) => {
    const baseUrl = resolveRequestBaseUrl(req);
    const sessionIdHeader = req.headers['mcp-session-id'];
    const sessionId = Array.isArray(sessionIdHeader) ? sessionIdHeader[0] : sessionIdHeader;

    try {
      // 1. Existing stateful session
      if (sessionId) {
        const existing = sessions.get(sessionId);
        if (!existing) {
          res.status(404).json({
            jsonrpc: '2.0',
            error: {
              code: -32000,
              message: 'Session not found or expired. Re-initialize with POST /mcp.',
            },
            id: null,
          });
          return;
        }
        existing.lastActivityAt = Date.now();
        await existing.transport.handleRequest(req, res, req.body);
        return;
      }

      // 2. New stateful session initialization
      if (isInitializeRequest(req.body)) {
        // Evict oldest session if at capacity
        while (sessions.size >= MAX_ACTIVE_SESSIONS) {
          const oldestSid = sessions.keys().next().value;
          if (!oldestSid) break;
          const old = sessions.get(oldestSid);
          sessions.delete(oldestSid);
          if (old) {
            void old.transport.close().catch(() => {});
            void old.server.close().catch(() => {});
          }
        }

        const mcpServer = createAutoEditorMcpServer(() => baseUrl);
        let initializedSessionId: string | undefined;

        const transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => crypto.randomUUID(),
          onsessioninitialized: (sid) => {
            initializedSessionId = sid;
            sessions.set(sid, {
              transport,
              server: mcpServer,
              lastActivityAt: Date.now(),
            });
          },
        });

        transport.onclose = () => {
          const sid = initializedSessionId || transport.sessionId;
          if (sid) {
            sessions.delete(sid);
          }
          void mcpServer.close().catch(() => {});
        };

        await mcpServer.connect(transport);
        await transport.handleRequest(req, res, req.body);
        return;
      }

      // 3. Stateless single-request mode (for direct JSON-RPC clients that skip initialize)
      const statelessServer = createAutoEditorMcpServer(() => baseUrl);
      const statelessTransport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
      });

      res.on('close', () => {
        void statelessTransport.close().catch(() => {});
        void statelessServer.close().catch(() => {});
      });

      await statelessServer.connect(statelessTransport);
      await statelessTransport.handleRequest(req, res, req.body);
    } catch (err: unknown) {
      console.error('[MCP] POST /mcp error:', err);
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: {
            code: -32603,
            message: 'Internal MCP server error',
          },
          id: null,
        });
      }
    }
  });

  // -------------------------------------------------------------------------
  // GET /mcp — Streamable HTTP SSE stream for active sessions
  // -------------------------------------------------------------------------
  app.get('/mcp', mcpCorsMiddleware, mcpAuthMiddleware, async (req: Request, res: Response) => {
    const sessionIdHeader = req.headers['mcp-session-id'];
    const sessionId = Array.isArray(sessionIdHeader) ? sessionIdHeader[0] : sessionIdHeader;

    if (!sessionId) {
      res.status(400).json({
        jsonrpc: '2.0',
        error: {
          code: -32000,
          message: 'Bad Request: Mcp-Session-Id header is required for GET /mcp.',
        },
        id: null,
      });
      return;
    }

    const existing = sessions.get(sessionId);
    if (!existing) {
      res.status(404).json({
        jsonrpc: '2.0',
        error: {
          code: -32000,
          message: 'Session not found or expired.',
        },
        id: null,
      });
      return;
    }

    existing.lastActivityAt = Date.now();
    try {
      await existing.transport.handleRequest(req, res);
    } catch (err: unknown) {
      console.error('[MCP] GET /mcp error:', err);
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: { code: -32603, message: 'Internal MCP stream error' },
          id: null,
        });
      }
    }
  });

  // -------------------------------------------------------------------------
  // DELETE /mcp — Terminate an active Streamable HTTP session
  // -------------------------------------------------------------------------
  app.delete('/mcp', mcpCorsMiddleware, mcpAuthMiddleware, async (req: Request, res: Response) => {
    const sessionIdHeader = req.headers['mcp-session-id'];
    const sessionId = Array.isArray(sessionIdHeader) ? sessionIdHeader[0] : sessionIdHeader;

    if (!sessionId) {
      res.status(400).json({
        jsonrpc: '2.0',
        error: {
          code: -32000,
          message: 'Bad Request: Mcp-Session-Id header is required for DELETE /mcp.',
        },
        id: null,
      });
      return;
    }

    const existing = sessions.get(sessionId);
    if (!existing) {
      res.status(404).json({
        jsonrpc: '2.0',
        error: {
          code: -32000,
          message: 'Session not found.',
        },
        id: null,
      });
      return;
    }

    try {
      await existing.transport.handleRequest(req, res);
    } finally {
      sessions.delete(sessionId);
      void existing.transport.close().catch(() => {});
      void existing.server.close().catch(() => {});
    }
  });

  // -------------------------------------------------------------------------
  // Capability-URL Project Endpoints (used by previewUrl / exportUrl)
  // Project IDs have 96 bits of cryptographic entropy and are validated strictly.
  // -------------------------------------------------------------------------
  app.get('/api/mcp/projects/:projectId', (req: Request, res: Response) => {
    const { projectId } = req.params;
    if (!PROJECT_ID_REGEX.test(projectId)) {
      res.status(400).json({ error: 'Invalid project ID format.' });
      return;
    }
    const project = projects.get(projectId);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json(project);
  });

  app.get('/api/mcp/projects/:projectId/export', (req: Request, res: Response) => {
    const { projectId } = req.params;
    if (!PROJECT_ID_REGEX.test(projectId)) {
      res.status(400).json({ error: 'Invalid project ID format.' });
      return;
    }
    const project = projects.get(projectId);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    const format = String(req.query.format || 'json').toLowerCase();
    const safeFileName = (project.settings.name || projectId).replace(/[^a-zA-Z0-9_-]/g, '_');

    if (format === 'srt') {
      const srtBody = buildSrtFromProject(project);
      res.setHeader('Content-Type', 'application/x-subrip; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}.srt"`);
      res.send(srtBody);
      return;
    }

    const baseUrl = resolveRequestBaseUrl(req);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}_timeline.json"`);
    res.json({
      projectId: project.projectId,
      projectName: project.settings.name,
      status: project.status,
      settings: project.settings,
      durationSeconds: project.durationSeconds,
      appliedEffects: project.appliedEffects,
      tracks: project.tracks,
      clips: project.clips,
      links: buildProjectLinks(project.projectId, baseUrl),
    });
  });

  return { mcpApiKey, isTemporaryDevKey };
}
