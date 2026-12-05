// Agent-facing MCP tools for building motion graphics and timeline edits.
// Thin wrappers over editorOps.ts. Register with registerEditorTools() inside
// the MCP server factory so the same bearer-token auth protects every tool.

import crypto from 'node:crypto';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { AspectRatioType, KeyframeEasing, KeyframeProperty, MediaType, TransitionType } from '../types.ts';
import type { McpProjectRecord } from './mcpServer.ts';
import {
  EDITOR_LIMITS,
  EditorError,
  addAsset,
  addOverlayClip,
  addSfxClip,
  addShapeClip,
  addTextClip,
  createProjectRecord,
  findClip,
  setKeyframes,
  setTransition,
  summarizeTimeline,
} from './editorOps.ts';

export interface EditorProjectStore {
  get(projectId: string): McpProjectRecord | undefined;
  save(project: McpProjectRecord): void;
  links(projectId: string): Record<string, string>;
  validateMediaUrl(url: string): { ok: true; url: string } | { ok: false; reason: string };
}

const PROJECT_ID = z
  .string()
  .regex(/^proj_[a-f0-9]{24}$/, 'Invalid projectId format (expected proj_<24 hex chars>).')
  .describe('The projectId from create_project or auto_edit_video.');

const CLIP_ID = z.string().min(1).max(80).describe('Clip id returned by an add_* tool or get_timeline.');
const ASSET_ID = z.string().min(1).max(80).describe('Asset id returned by add_asset or list_assets.');
const SECONDS = z.number().min(0).max(EDITOR_LIMITS.maxTimelineSeconds).describe('Seconds on the timeline.');
const PIXELS = z
  .number()
  .int()
  .min(-EDITOR_LIMITS.maxPixelOffset)
  .max(EDITOR_LIMITS.maxPixelOffset)
  .describe('Pixels from the frame center. 0 is centered. Positive X is right, positive Y is down.');

const TRANSITION_IDS = [
  'dissolve',
  'wipe_left',
  'wipe_right',
  'wipe_up',
  'wipe_down',
  'slide_left',
  'slide_right',
  'glitch',
] as const satisfies readonly TransitionType[];

const KEYFRAME_PROPS = ['scale', 'positionX', 'positionY', 'opacity', 'volume', 'rotation'] as const satisfies readonly KeyframeProperty[];
const EASINGS = ['linear', 'easeIn', 'easeOut', 'easeInOut'] as const satisfies readonly KeyframeEasing[];

function ok(payload: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(payload, null, 2) }] };
}

function fail(message: string) {
  return { isError: true, content: [{ type: 'text' as const, text: message }] };
}

export function registerEditorTools(server: McpServer, store: EditorProjectStore): void {
  const newId = (prefix: string) => `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
  const nowIso = () => new Date().toISOString();

  // Runs a mutation on a stored project, saves it, and turns errors into tool errors.
  const withProject = <T>(
    projectId: string,
    run: (project: McpProjectRecord, now: string) => T,
  ) => {
    const project = store.get(projectId);
    if (!project) return fail(`Project not found: ${projectId}`);
    try {
      const now = nowIso();
      const result = run(project, now);
      store.save(project);
      return ok(result);
    } catch (err) {
      if (err instanceof EditorError) return fail(err.message);
      throw err;
    }
  };

  server.registerTool(
    'create_project',
    {
      title: 'Create Empty Project',
      description:
        'Creates a blank project for building a motion graphic or timeline from scratch. Returns projectId, the track list, and preview/export links. Projects live in server memory and are lost when the server restarts.',
      inputSchema: {
        name: z.string().min(1).max(120).describe('Project name.'),
        aspectRatio: z
          .enum(['16:9', '9:16', '1:1', '4:5', '21:9'])
          .default('16:9')
          .describe('Frame shape. Use 9:16 for vertical video.'),
        fps: z.number().int().min(12).max(120).default(30).describe('Frames per second.'),
        script: z.string().max(20000).default('').describe('Optional script or brief for reference.'),
      },
    },
    async (args) => {
      const projectId = `proj_${crypto.randomBytes(12).toString('hex')}`;
      const record = createProjectRecord({
        projectId,
        name: args.name,
        aspectRatio: args.aspectRatio as AspectRatioType,
        fps: args.fps,
        script: args.script,
        now: nowIso(),
      });
      store.save(record);
      return ok({
        projectId,
        tracks: record.tracks.map((t) => ({ id: t.id, name: t.name, type: t.type })),
        resolution: record.settings.resolution,
        links: store.links(projectId),
      });
    },
  );

  server.registerTool(
    'add_asset',
    {
      title: 'Add Media Asset',
      description:
        'Registers a public http(s) video, image, or audio file in the project so clips can use it. Returns an assetId. Local and private-network URLs are rejected. Video and audio need a duration in seconds; images default to 5 seconds.',
      inputSchema: {
        projectId: PROJECT_ID,
        url: z.string().url().max(2000).describe('Public http(s) URL to the media file.'),
        name: z.string().min(1).max(180).describe('Name shown in the editor and used for matching.'),
        type: z.enum(['video', 'image', 'audio']).describe('Media type.'),
        duration: z.number().positive().max(EDITOR_LIMITS.maxClipSeconds).optional().describe('Length in seconds. Required for video and audio.'),
      },
    },
    async (args) => {
      const check = store.validateMediaUrl(args.url);
      if (!check.ok) return fail(check.reason);
      return withProject(args.projectId, (project, now) => {
        const asset = addAsset(project, { url: check.url, name: args.name, type: args.type as MediaType, duration: args.duration }, now, newId);
        return { assetId: asset.id, name: asset.name, type: asset.type, duration: asset.duration };
      });
    },
  );

  server.registerTool(
    'list_assets',
    {
      title: 'List Assets',
      description: 'Lists the media assets registered in a project, with their ids, types, and durations.',
      inputSchema: { projectId: PROJECT_ID },
    },
    async (args) =>
      withProject(args.projectId, (project) =>
        project.mediaList.map((m) => ({ assetId: m.id, name: m.name, type: m.type, duration: m.duration })),
      ),
  );

  server.registerTool(
    'get_timeline',
    {
      title: 'Get Timeline',
      description:
        'Returns the full project state: script, tracks, assets, and every clip with its timing, transform, text, keyframes, and transitions. Call this before editing so you use the current ids.',
      inputSchema: { projectId: PROJECT_ID },
    },
    async (args) => withProject(args.projectId, (project) => summarizeTimeline(project)),
  );

  server.registerTool(
    'add_text_layer',
    {
      title: 'Add Text Layer',
      description:
        'Adds a styled text clip on the text track. Use it for titles, lower thirds, and captions in motion graphics. Returns a clipId you can animate with set_keyframes.',
      inputSchema: {
        projectId: PROJECT_ID,
        text: z.string().min(1).max(500).describe('The text to show.'),
        startTime: SECONDS,
        duration: z.number().min(0.1).max(EDITOR_LIMITS.maxClipSeconds).describe('How long the text stays on screen, in seconds.'),
        fontFamily: z.string().max(120).optional().describe('CSS font family, e.g. "Inter, sans-serif".'),
        fontSize: z.number().min(8).max(300).optional().describe('Font size in pixels. Default 48.'),
        fontWeight: z.enum(['400', '500', '600', '700', '800', '900']).optional().describe('Font weight. Default 700.'),
        color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a 6-digit hex color like #ffffff.').optional().describe('Text color. Default #ffffff.'),
        backgroundColor: z.string().max(40).optional().describe('Optional CSS background color behind the text, e.g. rgba(0,0,0,0.6).'),
        textAlign: z.enum(['left', 'center', 'right']).optional(),
        positionX: PIXELS.optional(),
        positionY: PIXELS.optional(),
      },
    },
    async (args) =>
      withProject(args.projectId, (project, now) => {
        const clip = addTextClip(project, args, now, newId);
        return { clipId: clip.id, startTime: clip.startTime, duration: clip.duration };
      }),
  );

  server.registerTool(
    'place_on_overlay',
    {
      title: 'Place Asset on Overlay',
      description:
        'Stacks a video or image asset on the overlay track above the main video, with its own position, scale, and opacity. Use it for picture-in-picture, logos, and layered motion graphics.',
      inputSchema: {
        projectId: PROJECT_ID,
        assetId: ASSET_ID,
        startTime: SECONDS,
        duration: z.number().min(0.1).max(EDITOR_LIMITS.maxClipSeconds).optional().describe('Defaults to the full asset length.'),
        scale: z.number().min(0.01).max(10).optional().describe('1 is 100 percent. Default 1.'),
        opacity: z.number().min(0).max(1).optional().describe('0 to 1. Default 1.'),
        positionX: PIXELS.optional(),
        positionY: PIXELS.optional(),
      },
    },
    async (args) =>
      withProject(args.projectId, (project, now) => {
        const clip = addOverlayClip(project, args, now, newId);
        return { clipId: clip.id, trackId: clip.trackId, startTime: clip.startTime, duration: clip.duration };
      }),
  );

  server.registerTool(
    'add_shape',
    {
      title: 'Add Shape',
      description:
        'Adds a solid rectangle or ellipse on the overlay track, above the main video. Use it for backgrounds, panels, bars, and graphic accents. Size is a percent of the frame (widthPct 50 means half the frame width). Returns a clipId you can animate with set_keyframes.',
      inputSchema: {
        projectId: PROJECT_ID,
        kind: z.enum(['rect', 'ellipse']).describe('Shape type.'),
        startTime: SECONDS,
        duration: z.number().min(0.1).max(EDITOR_LIMITS.maxClipSeconds).describe('How long the shape stays on screen, in seconds.'),
        widthPct: z.number().min(0.1).max(100).describe('Width as a percent of the frame width (0.1 to 100).'),
        heightPct: z.number().min(0.1).max(100).describe('Height as a percent of the frame height (0.1 to 100).'),
        fill: z.string().max(60).describe('Fill color: #rgb, #rrggbb, #rrggbbaa, or rgba(r, g, b, a).'),
        strokeColor: z.string().max(60).optional().describe('Optional border color.'),
        strokeWidth: z.number().min(0).max(50).optional().describe('Border width in pixels. Needs strokeColor.'),
        positionX: PIXELS.optional(),
        positionY: PIXELS.optional(),
        scale: z.number().min(0.01).max(10).optional().describe('1 is 100 percent. Default 1.'),
        opacity: z.number().min(0).max(1).optional().describe('0 to 1. Default 1.'),
      },
    },
    async (args) =>
      withProject(args.projectId, (project, now) => {
        const clip = addShapeClip(project, args, now, newId);
        return { clipId: clip.id, trackId: clip.trackId, startTime: clip.startTime, duration: clip.duration, shape: clip.shapeProps };
      }),
  );

  server.registerTool(
    'add_sfx',
    {
      title: 'Add Sound Effect',
      description: 'Places an audio asset on the sound-effects track at a time, with a volume. Returns a clipId.',
      inputSchema: {
        projectId: PROJECT_ID,
        assetId: ASSET_ID,
        startTime: SECONDS,
        duration: z.number().min(0.1).max(EDITOR_LIMITS.maxClipSeconds).optional().describe('Defaults to the full audio length.'),
        volume: z.number().min(0).max(2).optional().describe('0 to 2, where 1 is 100 percent. Default 1.'),
      },
    },
    async (args) =>
      withProject(args.projectId, (project, now) => {
        const clip = addSfxClip(project, args, now, newId);
        return { clipId: clip.id, startTime: clip.startTime, duration: clip.duration };
      }),
  );

  server.registerTool(
    'set_keyframes',
    {
      title: 'Set Keyframes',
      description:
        'Animates a clip. Replaces all keyframes on that clip with the list you send. timeOffset is seconds from the clip start (0 to the clip duration). Example: fade in with two opacity keyframes at 0 (value 0) and 0.5 (value 1).',
      inputSchema: {
        projectId: PROJECT_ID,
        clipId: CLIP_ID,
        keyframes: z
          .array(
            z.object({
              timeOffset: z.number().min(0).describe('Seconds from the clip start.'),
              property: z.enum(KEYFRAME_PROPS).describe('Which property to animate.'),
              value: z.number().describe('Value at this time. Ranges: scale 0.01 to 10, opacity 0 to 1, volume 0 to 2, rotation -360 to 360, position ±4000 px.'),
              easing: z.enum(EASINGS).optional().describe('Default easeInOut.'),
            }),
          )
          .max(EDITOR_LIMITS.maxKeyframesPerCall),
      },
    },
    async (args) =>
      withProject(args.projectId, (project, now) => {
        const built = setKeyframes(project, args.clipId, args.keyframes, now, newId);
        return { clipId: args.clipId, keyframeCount: built.length };
      }),
  );

  server.registerTool(
    'add_transition',
    {
      title: 'Add Transition',
      description: 'Sets a transition on the start (edge "in") or end (edge "out") of a clip. Duration is 0.2 to 3 seconds.',
      inputSchema: {
        projectId: PROJECT_ID,
        clipId: CLIP_ID,
        edge: z.enum(['in', 'out']).describe('"in" at the clip start, "out" at the clip end.'),
        type: z.enum(TRANSITION_IDS).describe('Transition style.'),
        duration: z.number().min(EDITOR_LIMITS.minTransitionSeconds).max(EDITOR_LIMITS.maxTransitionSeconds).describe('Seconds.'),
      },
    },
    async (args) =>
      withProject(args.projectId, (project, now) => {
        // Check the clip exists first so the error names the clip.
        findClip(project, args.clipId);
        const transition = setTransition(project, args.clipId, args.edge, args.type, args.duration, now, newId);
        return { clipId: args.clipId, edge: args.edge, transition };
      }),
  );
}
