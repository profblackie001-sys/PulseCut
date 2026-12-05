import type { ClipFitAction, TimelineClip } from '../../types.ts';
import type { ClipAsset, Skill2Plan } from './types.ts';

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function mapSkill2FitActionToClipFitAction(action: string): ClipFitAction {
  if (action === 'trim') return 'trimmed';
  if (action === 'speed') return 'stretched';
  if (action === 'freeze') return 'freeze-held';
  return 'exact';
}

export interface PlanToTimelineOptions {
  mediaUrlByAssetId?: Record<string, string>;
  thumbnailUrlByAssetId?: Record<string, string>;
  includeCaptions?: boolean;
  muteClipAudio?: boolean;
}

/**
 * Pure adapter that converts a reviewed Skill2Plan into standard TimelineClip[].
 * Reuses PulseCut's existing field conventions (`trimStart`, `speed`, `shortClipMode: 'freeze'`,
 * `clipFitAction: 'freeze-held'`, `freezeSeconds`) without mutating live timeline state.
 *
 * Note on renderer behavior: `deterministicExportEngine.ts#computeVideoClipSourceTime` natively
 * supports `shortClipMode: 'freeze'` by clamping the source video timestamp at
 * `availableDur - 0.04s` once playback reaches the end of the source clip, holding the final
 * frame smoothly for the full `freezeSeconds` duration.
 */
export function planToTimelineClips(
  plan: Skill2Plan,
  assetsById: Map<string, ClipAsset> | Record<string, ClipAsset>,
  timelineStartOffset = 0,
  options?: PlanToTimelineOptions
): TimelineClip[] {
  const clips: TimelineClip[] = [];
  const offset = Math.max(0, timelineStartOffset);
  const muteClipAudio = options?.muteClipAudio !== false;

  const getAsset = (id: string): ClipAsset | undefined =>
    assetsById instanceof Map ? assetsById.get(id) : assetsById[id];

  for (let i = 0; i < plan.shots.length; i++) {
    const shot = plan.shots[i];
    const asset = getAsset(shot.assetId);
    const isStill = Boolean(asset?.isStill || shot.fit.action === 'hold_still');
    const mediaUrl = options?.mediaUrlByAssetId?.[shot.assetId];
    const thumbUrl = options?.thumbnailUrlByAssetId?.[shot.assetId] || mediaUrl;

    const hasAudio = Boolean(asset?.hasAudio);
    const shouldMute = isStill || !hasAudio || muteClipAudio;
    const isFreeze = shot.fit.action === 'freeze';
    const clipFitAction = mapSkill2FitActionToClipFitAction(shot.fit.action);

    clips.push({
      id: `skill2-v-${shot.lineIndex}-${Date.now()}-${i}`,
      trackId: 'track-video',
      mediaId: shot.assetId,
      name: asset?.name || `Scene ${shot.lineIndex} · ${shot.sceneId}`,
      type: isStill ? 'image' : 'video',
      startTime: round3(offset + shot.timelineStart),
      duration: round3(shot.duration),
      trimStart: round3(shot.fit.trimStart),
      sourceDuration: isStill ? undefined : asset?.durationSec,
      shortClipMode: isStill ? undefined : isFreeze ? 'freeze' : 'loop',
      clipFitAction,
      clipFitSummary: shot.fit.notes,
      freezeSeconds: isFreeze && shot.fit.freezeSeconds > 0 ? shot.fit.freezeSeconds : undefined,
      speed: shot.fit.speed,
      color: shot.confidence === 'low' ? '#f59e0b' : isStill ? '#38bdf8' : '#00e5ff',
      thumbnailUrl: thumbUrl,
      mediaUrl,
      matchedFilename: asset?.name || shot.assetId,
      matchScore: Math.round(shot.score * 100),
      matchReason: shot.reason,
      scriptBeatId: shot.lineId,
      beatId: shot.lineId,
      scriptText: shot.lineText,
      imageId: shot.assetId,
      audioStart: round3(shot.timelineStart),
      audioEnd: round3(shot.timelineEnd),
      timingSource: 'SRT',
      timingConfidence: shot.confidence === 'high' ? 0.95 : shot.confidence === 'medium' ? 0.78 : 0.55,
      transform: {
        scale: 1.0,
        positionX: 0,
        positionY: 0,
        rotation: 0,
        opacity: 1,
      },
      audioProps: {
        volume: shouldMute ? 0 : 1.0,
        fadeIn: 0,
        fadeOut: 0,
        isMuted: shouldMute,
      },
    });

    if (options?.includeCaptions !== false && shot.lineText) {
      clips.push({
        id: `skill2-t-${shot.lineIndex}-${Date.now()}-${i}`,
        trackId: 'track-text',
        name: shot.lineText.slice(0, 24),
        type: 'text',
        startTime: round3(offset + shot.timelineStart),
        duration: round3(Math.max(0.4, shot.duration)),
        trimStart: 0,
        color: '#ffd600',
        transform: {
          scale: 1,
          positionX: 0,
          positionY: 36,
          rotation: 0,
          opacity: 1,
        },
        audioProps: { volume: 0, fadeIn: 0, fadeOut: 0, isMuted: true },
        textProps: {
          content: shot.lineText,
          fontSize: 30,
          fontFamily: 'Plus Jakarta Sans',
          color: '#ffffff',
          backgroundColor: 'rgba(10, 10, 14, 0.78)',
          fontWeight: '800',
          textAlign: 'center',
          strokeColor: '#000000',
          strokeWidth: 2,
        },
      });
    }
  }

  return clips;
}
