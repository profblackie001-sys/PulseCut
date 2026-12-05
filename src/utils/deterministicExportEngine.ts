import { Muxer as WebmMuxer, StreamTarget as WebmStreamTarget } from 'webm-muxer';
import { Muxer as Mp4Muxer, StreamTarget as Mp4StreamTarget } from 'mp4-muxer';
import { TimelineClip, TimelineTrack, AspectRatioType, ProjectSettings } from '../types';
import { createSvgDataUrl } from './scriptPresets';
import { audioBufferTo48kStereoArrays, mixMultiTrackPcmBuffer } from './audioMixingEngine';
import { evaluateKeyframeValue } from './keyframeEngine';
import { drawShapeClip } from './shapeRender';
import {
  processImageCutout,
  clearCutoutCache,
  getScratchCanvas,
  renderVideoFrameCutout,
} from './backgroundRemovalEngine';

export type ExportResolution = '720p' | '1080p' | '1440p' | '4k';
export type ExportFormat = 'mp4' | 'webm';

export interface DeterministicExportOptions {
  clips: TimelineClip[];
  tracks?: TimelineTrack[];
  settings: ProjectSettings;
  duration: number;
  resolution: ExportResolution;
  fps: number;
  format: ExportFormat;
  includeAudio: boolean;
  includeSubtitles: boolean;
  masterAudioUrl?: string;
  onProgress?: (progress: {
    progressPercent: number;
    currentTime: number;
    frameIndex: number;
    totalFrames: number;
    clipName: string;
  }) => void;
  onFrameRendered?: (canvas: HTMLCanvasElement, time: number) => void;
  abortSignal?: { aborted: boolean };
}

export interface WebCodecsSupportResult {
  supported: boolean;
  hasVideoEncoder: boolean;
  hasAudioEncoder: boolean;
  reason?: string;
}

export function checkWebCodecsSupport(): WebCodecsSupportResult {
  if (typeof window === 'undefined') {
    return {
      supported: false,
      hasVideoEncoder: false,
      hasAudioEncoder: false,
      reason: 'Window context unavailable',
    };
  }

  const hasVideoEncoder =
    typeof (window as unknown as { VideoEncoder?: unknown }).VideoEncoder !== 'undefined' &&
    typeof (window as unknown as { VideoFrame?: unknown }).VideoFrame !== 'undefined';

  const hasAudioEncoder =
    typeof (window as unknown as { AudioEncoder?: unknown }).AudioEncoder !== 'undefined' &&
    typeof (window as unknown as { AudioData?: unknown }).AudioData !== 'undefined';

  if (!hasVideoEncoder) {
    return {
      supported: false,
      hasVideoEncoder: false,
      hasAudioEncoder,
      reason: 'WebCodecs VideoEncoder or VideoFrame is not supported on this browser.',
    };
  }

  return {
    supported: true,
    hasVideoEncoder: true,
    hasAudioEncoder,
  };
}

export function getCanvasDimensions(aspectRatio: AspectRatioType, res: ExportResolution): { width: number; height: number } {
  const baseHeight = res === '4k' ? 2160 : res === '1440p' ? 1440 : res === '1080p' ? 1080 : 720;
  let rawWidth: number;
  switch (aspectRatio) {
    case '9:16':
      rawWidth = Math.round((baseHeight * 9) / 16);
      break;
    case '1:1':
      rawWidth = baseHeight;
      break;
    case '4:5':
      rawWidth = Math.round((baseHeight * 4) / 5);
      break;
    case '21:9':
      rawWidth = Math.round((baseHeight * 21) / 9);
      break;
    case '16:9':
    default:
      rawWidth = Math.round((baseHeight * 16) / 9);
      break;
  }
  // Enforce even dimensions required by H.264 / VP9 / AV1 video codecs
  const width = rawWidth % 2 === 0 ? rawWidth : rawWidth + 1;
  const height = baseHeight % 2 === 0 ? baseHeight : baseHeight + 1;
  return { width, height };
}

function isVideoMediaClip(clip: TimelineClip): boolean {
  return !!(
    clip.type === 'video' &&
    clip.mediaUrl &&
    (clip.mediaUrl.startsWith('blob:') ||
      clip.mediaUrl.startsWith('data:video') ||
      /\.(mp4|webm|mov|m4v|mkv)(\?.*)?$/i.test(clip.mediaUrl))
  );
}

function resolveImageUrlForClip(clip: TimelineClip, clipIndex: number, totalClips: number): string {
  let url = '';
  if (clip.type === 'image' && clip.mediaUrl && !clip.mediaUrl.match(/\.(mp4|webm|mov|m4v|mkv)(\?.*)?$/i)) {
    url = clip.mediaUrl;
  } else if (clip.thumbnailUrl) {
    url = clip.thumbnailUrl;
  } else if (clip.mediaUrl && !clip.mediaUrl.match(/\.(mp4|webm|mov|m4v|mkv)(\?.*)?$/i)) {
    url = clip.mediaUrl;
  }

  if (!url) {
    const beatNum = parseInt(clip.beatId || '', 10) || clipIndex + 1;
    url = createSvgDataUrl(beatNum, clip.scriptText || clip.name, totalClips);
  }
  return url;
}

function loadSingleImageElement(
  clip: TimelineClip,
  clipIndex: number,
  totalClips: number
): Promise<HTMLImageElement | null> {
  const url = resolveImageUrlForClip(clip, clipIndex, totalClips);
  return new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    if (url.startsWith('http://') || url.startsWith('https://')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = async () => {
      try {
        if (typeof img.decode === 'function') {
          await img.decode();
        }
      } catch {}
      resolve(img);
    };
    img.onerror = () => {
      const fallbackUrl =
        clip.thumbnailUrl && clip.thumbnailUrl !== url
          ? clip.thumbnailUrl
          : createSvgDataUrl(parseInt(clip.beatId || '', 10) || clipIndex + 1, clip.scriptText || clip.name, totalClips);

      const fallbackImg = new Image();
      fallbackImg.onload = () => resolve(fallbackImg);
      fallbackImg.onerror = () => resolve(null);
      fallbackImg.src = fallbackUrl;
    };
    img.src = url;
  });
}

function releaseVisualElement(el: HTMLImageElement | HTMLCanvasElement | undefined): void {
  if (!el) return;
  if (el instanceof HTMLImageElement) {
    try {
      el.src = '';
    } catch {}
  } else {
    el.width = 0;
    el.height = 0;
  }
}

export function disposeVideoElement(video: HTMLVideoElement | undefined | null): void {
  if (!video) return;
  try {
    video.pause();
    video.removeAttribute('src');
    video.load();
  } catch {}
}

export interface StreamingVisualCache {
  getImage: (clip: TimelineClip, clipIndex: number) => Promise<HTMLImageElement | HTMLCanvasElement | undefined>;
  getImageSync: (clipId: string) => HTMLImageElement | HTMLCanvasElement | undefined;
  getVideo: (clip: TimelineClip) => Promise<HTMLVideoElement | undefined>;
  getVideoSync: (clipId: string) => HTMLVideoElement | undefined;
  prewarmClip: (clip: TimelineClip, clipIndex: number) => void;
  disposeAll: () => void;
}

/**
 * Bounded LRU visual cache for video export.
 * Keeps at most `maxImages` decoded images (downscaled to export target dimensions)
 * and `maxVideos` active HTMLVideoElement decoders in memory at any instant so
 * long 200-300+ scene timelines never exhaust Chrome Android / mobile RAM.
 */
export function createStreamingVisualCache(options: {
  totalClips: number;
  maxDimension: number;
  maxImages?: number;
  maxVideos?: number;
  abortSignal?: { aborted: boolean };
}): StreamingVisualCache {
  const { totalClips, maxDimension, maxImages = 6, maxVideos = 2, abortSignal } = options;

  const imageLru = new Map<string, HTMLImageElement | HTMLCanvasElement>();
  const imageInFlight = new Map<string, Promise<HTMLImageElement | HTMLCanvasElement | undefined>>();

  const videoLru = new Map<string, HTMLVideoElement>();
  const videoInFlight = new Map<string, Promise<HTMLVideoElement | undefined>>();

  let disposed = false;

  const touchImage = (key: string, val: HTMLImageElement | HTMLCanvasElement) => {
    imageLru.delete(key);
    imageLru.set(key, val);
  };

  const evictOldImagesIfNeeded = () => {
    while (imageLru.size >= maxImages) {
      const oldestKey = imageLru.keys().next().value;
      if (!oldestKey) break;
      const oldEl = imageLru.get(oldestKey);
      imageLru.delete(oldestKey);
      releaseVisualElement(oldEl);
    }
  };

  const evictOldVideosIfNeeded = () => {
    while (videoLru.size >= maxVideos) {
      const oldestKey = videoLru.keys().next().value;
      if (!oldestKey) break;
      const oldVid = videoLru.get(oldestKey);
      videoLru.delete(oldestKey);
      disposeVideoElement(oldVid);
    }
  };

  const downscaleIfOversized = (img: HTMLImageElement): HTMLImageElement | HTMLCanvasElement => {
    const nw = img.naturalWidth || img.width;
    const nh = img.naturalHeight || img.height;
    const cap = Math.max(720, maxDimension);
    if (nw <= cap * 1.15 && nh <= cap * 1.15) {
      return img;
    }
    const scale = cap / Math.max(nw, nh);
    const tw = Math.max(2, Math.round(nw * scale));
    const th = Math.max(2, Math.round(nh * scale));
    const c = document.createElement('canvas');
    c.width = tw;
    c.height = th;
    const ctx = c.getContext('2d');
    if (!ctx) return img;
    ctx.drawImage(img, 0, 0, tw, th);
    // Free original full-res decoded bitmap immediately
    try {
      img.src = '';
    } catch {}
    return c;
  };

  const getImage = async (
    clip: TimelineClip,
    clipIndex: number
  ): Promise<HTMLImageElement | HTMLCanvasElement | undefined> => {
    if (disposed || abortSignal?.aborted) return undefined;

    const existing = imageLru.get(clip.id);
    if (existing) {
      touchImage(clip.id, existing);
      return existing;
    }

    const pending = imageInFlight.get(clip.id);
    if (pending) return pending;

    const task = (async () => {
      try {
        const img = await loadSingleImageElement(clip, clipIndex, totalClips);
        if (!img || disposed || abortSignal?.aborted) {
          releaseVisualElement(img || undefined);
          return undefined;
        }
        const stored = downscaleIfOversized(img);
        evictOldImagesIfNeeded();
        imageLru.set(clip.id, stored);
        return stored;
      } finally {
        imageInFlight.delete(clip.id);
      }
    })();

    imageInFlight.set(clip.id, task);
    return task;
  };

  const getImageSync = (clipId: string) => {
    const existing = imageLru.get(clipId);
    if (existing) touchImage(clipId, existing);
    return existing;
  };

  const getVideo = async (clip: TimelineClip): Promise<HTMLVideoElement | undefined> => {
    if (disposed || abortSignal?.aborted || !isVideoMediaClip(clip) || !clip.mediaUrl) {
      return undefined;
    }

    const existing = videoLru.get(clip.id);
    if (existing) {
      videoLru.delete(clip.id);
      videoLru.set(clip.id, existing);
      return existing;
    }

    const pending = videoInFlight.get(clip.id);
    if (pending) return pending;

    const task = new Promise<HTMLVideoElement | undefined>((resolve) => {
      evictOldVideosIfNeeded();

      const video = document.createElement('video');
      video.preload = 'auto';
      video.muted = true;
      video.playsInline = true;
      if (clip.mediaUrl && (clip.mediaUrl.startsWith('http://') || clip.mediaUrl.startsWith('https://'))) {
        video.crossOrigin = 'anonymous';
      }

      let settled = false;
      const finish = (result: HTMLVideoElement | undefined) => {
        if (settled) return;
        settled = true;
        video.onloadeddata = null;
        video.onerror = null;
        videoInFlight.delete(clip.id);
        if (!result || disposed || abortSignal?.aborted) {
          disposeVideoElement(video);
          resolve(undefined);
          return;
        }
        evictOldVideosIfNeeded();
        videoLru.set(clip.id, result);
        resolve(result);
      };

      const timer = setTimeout(() => finish(video.readyState >= 2 ? video : undefined), 4000);
      video.onloadeddata = () => {
        clearTimeout(timer);
        finish(video);
      };
      video.onerror = () => {
        clearTimeout(timer);
        finish(undefined);
      };
      video.src = clip.mediaUrl!;
      video.load();
    });

    videoInFlight.set(clip.id, task);
    return task;
  };

  const getVideoSync = (clipId: string) => {
    const existing = videoLru.get(clipId);
    if (existing) {
      videoLru.delete(clipId);
      videoLru.set(clipId, existing);
    }
    return existing;
  };

  const prewarmClip = (clip: TimelineClip, clipIndex: number) => {
    if (disposed || abortSignal?.aborted) return;
    if (isVideoMediaClip(clip)) {
      if (!videoLru.has(clip.id) && videoInFlight.size === 0) {
        void getVideo(clip);
      }
    } else if (!imageLru.has(clip.id) && imageInFlight.size < 2) {
      void getImage(clip, clipIndex);
    }
  };

  const disposeAll = () => {
    disposed = true;
    imageInFlight.clear();
    videoInFlight.clear();
    for (const el of imageLru.values()) {
      releaseVisualElement(el);
    }
    imageLru.clear();
    for (const vid of videoLru.values()) {
      disposeVideoElement(vid);
    }
    videoLru.clear();
  };

  return {
    getImage,
    getImageSync,
    getVideo,
    getVideoSync,
    prewarmClip,
    disposeAll,
  };
}

/**
 * Legacy helper retained for compatibility with external callers.
 */
export async function preloadClipImages(clips: TimelineClip[]): Promise<Map<string, HTMLImageElement>> {
  const map = new Map<string, HTMLImageElement>();
  const visualClips = clips.filter((c) => c.type === 'image' || c.type === 'video');

  // Batch sequentially in small groups of 6 to avoid decoder spikes if called directly
  for (let i = 0; i < visualClips.length; i += 6) {
    const batch = visualClips.slice(i, i + 6);
    await Promise.all(
      batch.map(async (c, bIdx) => {
        const img = await loadSingleImageElement(c, i + bIdx, clips.length);
        if (img) map.set(c.id, img);
      })
    );
  }

  return map;
}

/**
 * Legacy helper retained for compatibility with external callers.
 */
export async function preloadClipVideos(clips: TimelineClip[]): Promise<Map<string, HTMLVideoElement>> {
  const map = new Map<string, HTMLVideoElement>();
  const videoClips = clips.filter((c) => isVideoMediaClip(c));

  for (const c of videoClips) {
    await new Promise<void>((resolve) => {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.muted = true;
      video.playsInline = true;
      if (c.mediaUrl && (c.mediaUrl.startsWith('http://') || c.mediaUrl.startsWith('https://'))) {
        video.crossOrigin = 'anonymous';
      }

      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        resolve();
      };

      const timer = setTimeout(finish, 3500);
      video.onloadeddata = () => {
        clearTimeout(timer);
        map.set(c.id, video);
        finish();
      };
      video.onerror = () => {
        clearTimeout(timer);
        finish();
      };
      video.src = c.mediaUrl!;
      video.load();
    });
  }

  return map;
}

/**
 * Computes the exact source video timestamp for a video clip at timeline time `t`,
 * honoring trimStart, clip.duration, sourceDuration, and shortClipMode ('loop' | 'freeze' | 'stretch').
 */
export function computeVideoClipSourceTime(
  clip: TimelineClip,
  timelineTime: number,
  actualVideoDuration?: number
): number {
  const timeInClip = Math.max(0, timelineTime - clip.startTime);
  const trimOffset = Math.max(0, clip.trimStart || 0);
  const rawVidDur =
    actualVideoDuration && Number.isFinite(actualVideoDuration) && actualVideoDuration > 0
      ? actualVideoDuration
      : clip.sourceDuration && clip.sourceDuration > 0
      ? clip.sourceDuration
      : clip.duration || 5;

  const availableDur = rawVidDur > trimOffset ? rawVidDur - trimOffset : rawVidDur;
  const beatDur = Math.max(0.1, clip.duration || availableDur || 1);
  const shortMode = clip.shortClipMode || 'loop';
  const isShorterThanBeat = availableDur > 0.05 && availableDur < beatDur - 0.04;

  if (availableDur <= 0.05) {
    return trimOffset + timeInClip;
  }

  if (isShorterThanBeat) {
    if (shortMode === 'freeze') {
      return trimOffset + Math.min(timeInClip, Math.max(0, availableDur - 0.04));
    }
    if (shortMode === 'stretch') {
      const rate = Math.max(0.25, Math.min(4.0, availableDur / beatDur));
      return trimOffset + Math.min(availableDur - 0.02, timeInClip * rate);
    }
    return trimOffset + (timeInClip % availableDur);
  }

  return Math.min(Math.max(0, rawVidDur - 0.02), trimOffset + timeInClip);
}

/**
 * Seeks an offscreen HTMLVideoElement to an exact timestamp and waits for frame decode
 */
export async function seekVideoToTime(video: HTMLVideoElement, targetTime: number): Promise<void> {
  if (Math.abs(video.currentTime - targetTime) <= 0.02 && video.readyState >= 2) {
    return;
  }
  return new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      video.removeEventListener('seeked', onSeeked);
      resolve();
    };
    const onSeeked = () => {
      clearTimeout(timer);
      finish();
    };
    const timer = setTimeout(finish, 180);
    video.addEventListener('seeked', onSeeked);
    try {
      video.currentTime = Math.max(0, targetTime);
    } catch {
      clearTimeout(timer);
      finish();
    }
  });
}

/**
 * Identifies the active visual clip at exact timeline timestamp t.
 * Fast allocation-free scan when clips are sorted ascending by startTime.
 */
export function getActiveClipAtTimestamp(
  t: number,
  visualClips: TimelineClip[],
  duration: number
): { clip: TimelineClip; isHold: boolean; index: number } | null {
  if (visualClips.length === 0) return null;

  // Scan backwards so at cut boundaries (t = clip.startTime), the newly starting clip wins
  let lastPastIdx = -1;
  let lastPastStart = -Infinity;

  for (let i = visualClips.length - 1; i >= 0; i--) {
    const c = visualClips[i];
    if (
      t >= c.startTime &&
      (t < c.startTime + c.duration ||
        (t >= duration - 0.05 && c.startTime + c.duration >= duration - 0.1))
    ) {
      return { clip: c, isHold: false, index: i };
    }
    if (c.startTime <= t && c.startTime > lastPastStart) {
      lastPastStart = c.startTime;
      lastPastIdx = i;
    }
  }

  if (lastPastIdx >= 0) {
    return { clip: visualClips[lastPastIdx], isHold: true, index: lastPastIdx };
  }

  // Fallback before first clip: earliest clip
  let earliestIdx = 0;
  for (let i = 1; i < visualClips.length; i++) {
    if (visualClips[i].startTime < visualClips[earliestIdx].startTime) {
      earliestIdx = i;
    }
  }
  return { clip: visualClips[earliestIdx], isHold: true, index: earliestIdx };
}

/**
 * Resamples an AudioBuffer to 48kHz stereo using fast linear interpolation (no OfflineAudioContext bloat)
 */
export async function resampleAudioBufferTo48kStereo(sourceBuffer: AudioBuffer): Promise<AudioBuffer> {
  const targetSampleRate = 48000;
  const targetChannels = 2;

  if (sourceBuffer.sampleRate === targetSampleRate && sourceBuffer.numberOfChannels === targetChannels) {
    return sourceBuffer;
  }

  const duration = sourceBuffer.duration;
  const targetLength = Math.max(1, Math.ceil(duration * targetSampleRate));

  const OfflineCtxClass =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;

  const offlineCtx = new OfflineCtxClass(targetChannels, targetLength, targetSampleRate);
  const bufferSource = offlineCtx.createBufferSource();
  bufferSource.buffer = sourceBuffer;
  bufferSource.connect(offlineCtx.destination);
  bufferSource.start(0);

  return await offlineCtx.startRendering();
}

/**
 * Constructs a continuous master stereo PCM buffer matching the timeline exactly from sample 0 to renderDuration
 */
export function buildTimelinePcmTrack(
  decodedBuffer: AudioBuffer,
  audioClip: TimelineClip | undefined,
  renderDuration: number,
  targetSampleRate = 48000
): { left: Float32Array; right: Float32Array; totalSamples: number } {
  const totalSamples = Math.max(1, Math.round(renderDuration * targetSampleRate));
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);

  const clipStartSec = Math.max(0, audioClip?.startTime || 0);
  const clipTrimSec = Math.max(0, audioClip?.trimStart || 0);

  const destStartSample = Math.round(clipStartSec * targetSampleRate);
  const srcStartSample = Math.round(clipTrimSec * targetSampleRate);

  const availableSrcSamples = Math.max(0, decodedBuffer.length - srcStartSample);
  const neededDestSamples = Math.max(0, totalSamples - destStartSample);
  const copySamples = Math.min(availableSrcSamples, neededDestSamples);

  if (copySamples > 0 && destStartSample < totalSamples) {
    const srcLeft = decodedBuffer.getChannelData(0);
    const srcRight = decodedBuffer.numberOfChannels > 1 ? decodedBuffer.getChannelData(1) : srcLeft;

    left.set(srcLeft.subarray(srcStartSample, srcStartSample + copySamples), destStartSample);
    right.set(srcRight.subarray(srcStartSample, srcStartSample + copySamples), destStartSample);
  }

  return { left, right, totalSamples };
}

/**
 * Sparse 2 MiB page-backed byte writer for muxer StreamTargets.
 * Prevents multi-hundred-MB contiguous ArrayBuffer reallocations and fastStart double-buffering OOMs.
 */
function createSparseByteStore() {
  const PAGE_SIZE = 2 * 1024 * 1024;
  const pages: Uint8Array[] = [];
  let maxByteEnd = 0;

  const write = (data: Uint8Array, position: number) => {
    let offset = 0;
    while (offset < data.byteLength) {
      const absPos = position + offset;
      const pageIdx = Math.floor(absPos / PAGE_SIZE);
      const pageOffset = absPos % PAGE_SIZE;
      const writeLen = Math.min(data.byteLength - offset, PAGE_SIZE - pageOffset);

      let page = pages[pageIdx];
      if (!page) {
        page = new Uint8Array(PAGE_SIZE);
        pages[pageIdx] = page;
      }
      page.set(data.subarray(offset, offset + writeLen), pageOffset);
      offset += writeLen;
    }
    const end = position + data.byteLength;
    if (end > maxByteEnd) {
      maxByteEnd = end;
    }
  };

  const toBlob = (mimeType: string): Blob => {
    const parts: BlobPart[] = [];
    const totalPages = Math.ceil(maxByteEnd / PAGE_SIZE);
    for (let i = 0; i < totalPages; i++) {
      const page = pages[i] || new Uint8Array(PAGE_SIZE);
      if (i === totalPages - 1) {
        const rem = maxByteEnd - i * PAGE_SIZE;
        parts.push(page.subarray(0, rem) as unknown as BlobPart);
      } else {
        parts.push(page as unknown as BlobPart);
      }
    }
    const blob = new Blob(parts, { type: mimeType });
    pages.length = 0;
    parts.length = 0;
    return blob;
  };

  const clear = () => {
    pages.length = 0;
    maxByteEnd = 0;
  };

  return { write, toBlob, clear };
}

/**
 * Backpressure helper: waits until WebCodecs encoder queue shrinks below threshold
 * so MediaCodec / GPU frame memory never piles up during long mobile exports.
 */
async function waitForEncoderQueueDrain(
  encoder: { encodeQueueSize: number; ondequeue?: (() => void) | null },
  maxQueueSize: number,
  abortSignal?: { aborted: boolean },
  getEncoderError?: () => Error | null
): Promise<void> {
  while (encoder.encodeQueueSize >= maxQueueSize) {
    if (abortSignal?.aborted) throw new Error('Export cancelled');
    const err = getEncoderError?.();
    if (err) throw err;

    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        try {
          encoder.ondequeue = null;
        } catch {}
        resolve();
      };
      const timer = setTimeout(done, 15);
      try {
        encoder.ondequeue = () => {
          clearTimeout(timer);
          done();
        };
      } catch {}
    });
  }
}

/**
 * Deterministic Offline Export Pipeline
 * Renders every frame k from exact mathematical timestamp t_k = k / fps
 * Bounded streaming visual cache + WebCodecs queue backpressure + sparse muxer pages.
 */
export async function exportDeterministicVideo(
  options: DeterministicExportOptions
): Promise<Blob> {
  const {
    clips,
    tracks = [],
    duration,
    settings,
    resolution,
    fps,
    format,
    includeAudio,
    includeSubtitles,
    masterAudioUrl,
    onProgress,
    onFrameRendered,
    abortSignal,
  } = options;

  const webCodecsSupport = checkWebCodecsSupport();
  if (!webCodecsSupport.supported) {
    throw new Error(webCodecsSupport.reason || 'WebCodecs is not supported on this browser.');
  }

  const renderDuration = Math.max(0.1, duration);
  const { width, height } = getCanvasDimensions(settings.aspectRatio, resolution);
  const maxDim = Math.max(width, height);
  const bitrate = maxDim >= 2560 ? 10_000_000 : maxDim >= 1920 ? 4_500_000 : 2_500_000;

  // 1. Validate video codec support FIRST (fail fast before decoding audio or allocating canvases)
  const isMp4 = format === 'mp4';
  let selectedVideoCodecStr = '';
  let selectedWebmMuxerCodec: 'V_VP9' | 'V_VP8' = 'V_VP9';
  let selectedMp4MuxerCodec: 'avc' = 'avc';

  if (isMp4) {
    const mp4Candidates = [
      'avc1.4d002a', // Main Profile, Level 4.2
      'avc1.42001f', // Baseline Profile, Level 3.1
      'avc1.420028', // Baseline Profile, Level 4.0
      'avc1.42e01f', // Constrained Baseline Profile, Level 3.1
      'avc1.4d401f', // Main Profile, Level 3.1
      'avc1.640028', // High Profile, Level 4.0
      'avc1.64002a', // High Profile, Level 4.2
      'avc1.64001f', // High Profile, Level 3.1
    ];
    for (const c of mp4Candidates) {
      try {
        const support = await (window as any).VideoEncoder.isConfigSupported({
          codec: c,
          width,
          height,
          bitrate,
          framerate: fps,
        });
        if (support.supported) {
          selectedVideoCodecStr = c;
          selectedMp4MuxerCodec = 'avc';
          break;
        }
      } catch {}
    }
  } else {
    const webmCandidates: { str: string; muxer: 'V_VP9' | 'V_VP8' }[] = [
      { str: 'vp09.00.10.08', muxer: 'V_VP9' },
      { str: 'vp8', muxer: 'V_VP8' },
    ];
    for (const c of webmCandidates) {
      try {
        const support = await (window as any).VideoEncoder.isConfigSupported({
          codec: c.str,
          width,
          height,
          bitrate,
          framerate: fps,
        });
        if (support.supported) {
          selectedVideoCodecStr = c.str;
          selectedWebmMuxerCodec = c.muxer;
          break;
        }
      } catch {}
    }
  }

  if (!selectedVideoCodecStr) {
    throw new Error('No supported WebCodecs video encoder configuration found for ' + format.toUpperCase());
  }

  // 2. Prepare visual clips, overlay clips, and text clips (sorted ascending)
  const mainVideoClips = clips
    .filter((c) => (c.type === 'video' || c.type === 'image') && c.trackId === 'track-video')
    .sort((a, b) => a.startTime - b.startTime);

  const allVisualClips = clips
    .filter(
      (c) =>
        (c.type === 'video' || c.type === 'image') &&
        c.trackId !== 'track-overlay' &&
        tracks.find((t) => t.id === c.trackId)?.type !== 'overlay'
    )
    .sort((a, b) => a.startTime - b.startTime);

  const visualCandidates = mainVideoClips.length > 0 ? mainVideoClips : allVisualClips;

  const overlayClips = clips
    .filter(
      (c) =>
        (c.type === 'video' || c.type === 'image') &&
        (c.trackId === 'track-overlay' || tracks.find((t) => t.id === c.trackId)?.type === 'overlay')
    )
    .sort((a, b) => a.startTime - b.startTime);

  const shapeClips = clips
    .filter((c) => c.type === 'shape')
    .sort((a, b) => a.startTime - b.startTime);

  const textClips = clips
    .filter((c) => c.type === 'text')
    .sort((a, b) => a.startTime - b.startTime);

  const visualCache = createStreamingVisualCache({
    totalClips: clips.length,
    maxDimension: maxDim,
    maxImages: 6,
    maxVideos: 2,
    abortSignal,
  });

  const byteStore = createSparseByteStore();
  let videoEncoder: any = null;
  let audioEncoder: any = null;
  let renderCanvas: HTMLCanvasElement | null = null;
  let timelinePcm: { left: Float32Array; right: Float32Array; totalSamples: number } | null = null;
  const decodedBuffersMap = new Map<string, { left: Float32Array; right: Float32Array; sampleRate: number }>();

  try {
    // 3. Audio setup (Offline multi-track decoding and sample-exact PCM timeline assembly)
    const audioClips = clips.filter((c) => c.type === 'audio');

    if (includeAudio && (audioClips.length > 0 || masterAudioUrl)) {
      onProgress?.({
        progressPercent: 1,
        currentTime: 0,
        frameIndex: 0,
        totalFrames: Math.max(1, Math.round(renderDuration * fps)),
        clipName: 'Decoding audio tracks...',
      });

      try {
        const AudioCtxClass =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const tempAudioCtx = new AudioCtxClass();
        try {
          // Deduplicate unique audio URLs (and skip clips outside renderDuration)
          const urlsToDecode = new Map<string, string>();
          if (masterAudioUrl) {
            urlsToDecode.set(masterAudioUrl, masterAudioUrl);
          }
          for (const ac of audioClips) {
            if (ac.startTime >= renderDuration) continue;
            if (ac.audioProps?.isMuted) continue;
            const track = tracks.find((t) => t.id === ac.trackId);
            if (track?.isMuted) continue;
            const url = ac.mediaUrl;
            if (url) {
              urlsToDecode.set(url, url);
            }
          }

          let decodedCount = 0;
          const totalUrls = urlsToDecode.size;
          for (const [key, url] of urlsToDecode.entries()) {
            if (abortSignal?.aborted) throw new Error('Export cancelled');
            try {
              const resp = await fetch(url);
              const arrayBuffer = await resp.arrayBuffer();
              const rawDecoded = await tempAudioCtx.decodeAudioData(arrayBuffer);
              // Convert directly to standalone 48kHz stereo Float32Arrays (0 OfflineAudioContext threads!)
              const pcmArrays = audioBufferTo48kStereoArrays(rawDecoded, 48000);
              decodedBuffersMap.set(key, pcmArrays);
            } catch (fetchErr) {
              console.warn('Audio clip fetch/decode warning:', url, fetchErr);
            }
            decodedCount++;
            if (decodedCount % 10 === 0) {
              onProgress?.({
                progressPercent: Math.min(4, 1 + Math.round((decodedCount / Math.max(1, totalUrls)) * 3)),
                currentTime: 0,
                frameIndex: 0,
                totalFrames: Math.max(1, Math.round(renderDuration * fps)),
                clipName: `Decoding audio (${decodedCount}/${totalUrls})...`,
              });
              await new Promise((r) => setTimeout(r, 0));
            }
          }

          if (abortSignal?.aborted) throw new Error('Export cancelled');

          onProgress?.({
            progressPercent: 4,
            currentTime: 0,
            frameIndex: 0,
            totalFrames: Math.max(1, Math.round(renderDuration * fps)),
            clipName: 'Mixing multi-track audio...',
          });
          await new Promise((r) => setTimeout(r, 0));

          // Mix all audio tracks (Voiceover + BGM crossfades + Auto-ducking + SFX)
          timelinePcm = mixMultiTrackPcmBuffer(
            tracks || [],
            clips,
            decodedBuffersMap,
            renderDuration,
            48000
          );
        } finally {
          // Immediately free all 100+ source audio buffers before encoding starts
          decodedBuffersMap.clear();
          if (tempAudioCtx.state !== 'closed') {
            await tempAudioCtx.close().catch(() => {});
          }
        }
      } catch (err) {
        if (abortSignal?.aborted) throw err;
        console.warn('Audio decoding fallback:', err);
      }
    }

    const hasAudio = !!timelinePcm && includeAudio && webCodecsSupport.hasAudioEncoder;

    // 4. Select Audio Codec if audio present
    let selectedAudioCodecStr = '';
    if (hasAudio) {
      const audioCandidates = isMp4 ? ['mp4a.40.2', 'opus'] : ['opus'];
      for (const ac of audioCandidates) {
        try {
          const support = await (window as any).AudioEncoder.isConfigSupported({
            codec: ac,
            sampleRate: 48000,
            numberOfChannels: 2,
            bitrate: 128000,
          });
          if (support.supported) {
            selectedAudioCodecStr = ac;
            break;
          }
        } catch {}
      }
    }

    const actuallyIncludeAudio = hasAudio && !!selectedAudioCodecStr;

    // 5. Initialize Sparse Stream Muxer (no contiguous ArrayBuffer resizing or fastStart double-buffering)
    let webmMuxer: WebmMuxer<WebmStreamTarget> | null = null;
    let mp4Muxer: Mp4Muxer<Mp4StreamTarget> | null = null;

    if (isMp4 && selectedVideoCodecStr.startsWith('avc')) {
      mp4Muxer = new Mp4Muxer({
        target: new Mp4StreamTarget({
          chunked: true,
          chunkSize: 1024 * 1024,
          onData: (data, position) => byteStore.write(data, position),
        }),
        video: {
          codec: selectedMp4MuxerCodec,
          width,
          height,
        },
        audio: actuallyIncludeAudio
          ? {
              codec: selectedAudioCodecStr === 'opus' ? 'opus' : 'aac',
              sampleRate: 48000,
              numberOfChannels: 2,
            }
          : undefined,
        fastStart: false,
        firstTimestampBehavior: 'offset',
      });
    } else {
      webmMuxer = new WebmMuxer({
        target: new WebmStreamTarget({
          chunked: true,
          chunkSize: 1024 * 1024,
          onData: (data, position) => byteStore.write(data, position),
        }),
        video: {
          codec: selectedWebmMuxerCodec,
          width,
          height,
          frameRate: fps,
        },
        audio: actuallyIncludeAudio
          ? {
              codec: 'A_OPUS',
              sampleRate: 48000,
              numberOfChannels: 2,
            }
          : undefined,
        firstTimestampBehavior: 'offset',
      });
    }

    // 6. Initialize WebCodecs VideoEncoder & AudioEncoder
    let encoderError: Error | null = null;

    videoEncoder = new (window as any).VideoEncoder({
      output: (chunk: any, meta: any) => {
        if (mp4Muxer) {
          mp4Muxer.addVideoChunk(chunk, meta);
        } else if (webmMuxer) {
          webmMuxer.addVideoChunk(chunk, meta);
        }
      },
      error: (e: any) => {
        console.error('VideoEncoder error:', e);
        encoderError = e instanceof Error ? e : new Error(String(e));
      },
    });

    videoEncoder.configure({
      codec: selectedVideoCodecStr,
      width,
      height,
      bitrate,
      framerate: fps,
    });

    if (actuallyIncludeAudio) {
      audioEncoder = new (window as any).AudioEncoder({
        output: (chunk: any, meta: any) => {
          if (mp4Muxer) {
            mp4Muxer.addAudioChunk(chunk, meta);
          } else if (webmMuxer) {
            webmMuxer.addAudioChunk(chunk, meta);
          }
        },
        error: (e: any) => {
          console.error('AudioEncoder error:', e);
        },
      });

      audioEncoder.configure({
        codec: selectedAudioCodecStr,
        sampleRate: 48000,
        numberOfChannels: 2,
        bitrate: 128000,
      });
    }

    // 7. Encode Audio Track deterministically with backpressure, then immediately free ~150MB timelinePcm
    if (audioEncoder && timelinePcm) {
      onProgress?.({
        progressPercent: 5,
        currentTime: 0,
        frameIndex: 0,
        totalFrames: Math.max(1, Math.round(renderDuration * fps)),
        clipName: 'Encoding AAC audio track...',
      });

      const chunkSamples = selectedAudioCodecStr === 'mp4a.40.2' ? 1024 : 960;
      const { left, right, totalSamples } = timelinePcm;
      let sampleOffset = 0;
      let chunkIdx = 0;

      while (sampleOffset < totalSamples) {
        if (abortSignal?.aborted) throw new Error('Export cancelled');
        if (encoderError) throw encoderError;

        if (audioEncoder.encodeQueueSize >= 12) {
          await waitForEncoderQueueDrain(audioEncoder, 8, abortSignal);
        }

        const currentFrames = Math.min(chunkSamples, totalSamples - sampleOffset);
        const planarBuffer = new Float32Array(currentFrames * 2);

        planarBuffer.set(left.subarray(sampleOffset, sampleOffset + currentFrames), 0);
        planarBuffer.set(right.subarray(sampleOffset, sampleOffset + currentFrames), currentFrames);

        const timestampUs = Math.round((sampleOffset / 48000) * 1_000_000);

        const audioData = new (window as any).AudioData({
          format: 'f32-planar',
          sampleRate: 48000,
          numberOfFrames: currentFrames,
          numberOfChannels: 2,
          timestamp: timestampUs,
          data: planarBuffer,
        });

        try {
          audioEncoder.encode(audioData);
        } finally {
          audioData.close();
        }

        sampleOffset += currentFrames;
        chunkIdx++;

        if (chunkIdx % 80 === 0) {
          await new Promise((r) => setTimeout(r, 0));
        }
      }

      // Free the 147+ MB mixed stereo Float32Array immediately before video rendering begins
      timelinePcm = null;
    }

    // 8. Frame-by-Frame Video Rendering and Encoding
    const totalFrames = Math.max(1, Math.round(renderDuration * fps));
    renderCanvas = document.createElement('canvas');
    renderCanvas.width = width;
    renderCanvas.height = height;
    const renderCtx = renderCanvas.getContext('2d', { alpha: false });

    if (!renderCtx) {
      throw new Error('Could not create offscreen canvas 2D rendering context');
    }

    const keyFrameInterval = fps * 2;
    let lastUiUpdateMs = 0;
    let activeClipId = '';

    for (let k = 0; k < totalFrames; k++) {
      if (abortSignal?.aborted) throw new Error('Export cancelled');
      if (encoderError) throw encoderError;

      // CRITICAL: Apply WebCodecs backpressure so GPU/MediaCodec VideoFrames never pile up in RAM
      if (videoEncoder.encodeQueueSize >= 3) {
        await waitForEncoderQueueDrain(videoEncoder, 2, abortSignal, () => encoderError);
      }

      const t = k / fps;
      const timestampUs = Math.round(k * (1_000_000 / fps));
      const durationUs = Math.round(1_000_000 / fps);

      renderCtx.fillStyle = '#000000';
      renderCtx.fillRect(0, 0, width, height);

      const match = getActiveClipAtTimestamp(t, visualCandidates, renderDuration);
      let clipName = 'Black';

      if (match) {
        clipName = match.clip.name;

        // Pre-warm the next visual clip cleanly when entering a new clip
        if (match.clip.id !== activeClipId) {
          activeClipId = match.clip.id;
          const nextIdx = match.index + 1;
          if (nextIdx < visualCandidates.length) {
            visualCache.prewarmClip(visualCandidates[nextIdx], nextIdx);
          }
        }

        let drawSource: HTMLImageElement | HTMLCanvasElement | HTMLVideoElement | undefined;

        if (isVideoMediaClip(match.clip)) {
          const videoEl =
            visualCache.getVideoSync(match.clip.id) || (await visualCache.getVideo(match.clip));
          if (videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
            const desiredVideoTime = computeVideoClipSourceTime(match.clip, t, videoEl.duration);
            await seekVideoToTime(videoEl, desiredVideoTime);
            drawSource = videoEl;
          }
        }

        if (!drawSource) {
          drawSource =
            visualCache.getImageSync(match.clip.id) ||
            (await visualCache.getImage(match.clip, match.index));
        }

        if (
          drawSource &&
          (drawSource instanceof HTMLVideoElement ||
            drawSource instanceof HTMLCanvasElement ||
            (drawSource.complete && drawSource.naturalWidth > 0))
        ) {
          if (match.clip.cutout?.enabled && drawSource instanceof HTMLVideoElement) {
            // Video: cut out this frame into a reusable canvas (aspect kept, capped at 1080p)
            const scratch = getScratchCanvas(`${match.clip.id}-export-video`);
            if (renderVideoFrameCutout(drawSource, scratch, match.clip.cutout, 1920, 1080)) {
              drawSource = scratch;
            }
          } else if (match.clip.cutout?.enabled && !(drawSource instanceof HTMLVideoElement)) {
            drawSource = processImageCutout(drawSource, `${match.clip.id}-export`, match.clip.cutout);
          }

          const srcWidth =
            drawSource instanceof HTMLVideoElement
              ? drawSource.videoWidth
              : drawSource instanceof HTMLImageElement
              ? drawSource.naturalWidth
              : drawSource.width;
          const srcHeight =
            drawSource instanceof HTMLVideoElement
              ? drawSource.videoHeight
              : drawSource instanceof HTMLImageElement
              ? drawSource.naturalHeight
              : drawSource.height;
          const imgAspect = srcWidth / (srcHeight || 1);
          const canvasAspect = width / height;
          let dw = width;
          let dh = height;

          if (imgAspect > canvasAspect) {
            dw = width;
            dh = width / imgAspect;
          } else {
            dh = height;
            dw = height * imgAspect;
          }

          const clipOffset = Math.max(0, t - match.clip.startTime);
          const currentScale = evaluateKeyframeValue(
            match.clip.keyframes,
            'scale',
            clipOffset,
            match.clip.transform.scale || 1.0
          );
          const currentPosX = evaluateKeyframeValue(
            match.clip.keyframes,
            'positionX',
            clipOffset,
            match.clip.transform.positionX || 0
          );
          const currentPosY = evaluateKeyframeValue(
            match.clip.keyframes,
            'positionY',
            clipOffset,
            match.clip.transform.positionY || 0
          );
          const currentRotation = evaluateKeyframeValue(
            match.clip.keyframes,
            'rotation',
            clipOffset,
            match.clip.transform.rotation || 0
          );
          const currentOpacity = evaluateKeyframeValue(
            match.clip.keyframes,
            'opacity',
            clipOffset,
            match.clip.transform.opacity ?? 1.0
          );

          renderCtx.save();
          renderCtx.globalAlpha = Math.max(0, Math.min(1, currentOpacity));
          renderCtx.translate(width / 2 + currentPosX, height / 2 + currentPosY);
          if (currentRotation !== 0) {
            renderCtx.rotate((currentRotation * Math.PI) / 180);
          }
          if (currentScale !== 1) {
            renderCtx.scale(currentScale, currentScale);
          }
          renderCtx.drawImage(drawSource, -dw / 2, -dh / 2, dw, dh);
          renderCtx.restore();
        }
      }

      // Draw overlay clips (PIP / Multi-track compositing with keyframes & cutout)
      for (let ovIdx = 0; ovIdx < overlayClips.length; ovIdx++) {
        const ovClip = overlayClips[ovIdx];
        if (t < ovClip.startTime || t >= ovClip.startTime + ovClip.duration) continue;

        let img: HTMLImageElement | HTMLCanvasElement | HTMLVideoElement | undefined;
        if (isVideoMediaClip(ovClip)) {
          // Overlay video: decode the frame for this timestamp, same as the main track
          const videoEl =
            visualCache.getVideoSync(ovClip.id) || (await visualCache.getVideo(ovClip));
          if (videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
            const desiredVideoTime = computeVideoClipSourceTime(ovClip, t, videoEl.duration);
            await seekVideoToTime(videoEl, desiredVideoTime);
            img = videoEl;
          }
        } else {
          img = visualCache.getImageSync(ovClip.id) || (await visualCache.getImage(ovClip, ovIdx));
        }
        if (
          img &&
          (img instanceof HTMLVideoElement ||
            img instanceof HTMLCanvasElement ||
            (img.complete && img.naturalWidth > 0))
        ) {
          if (ovClip.cutout?.enabled) {
            if (img instanceof HTMLVideoElement) {
              const scratch = getScratchCanvas(`${ovClip.id}-export-video`);
              if (renderVideoFrameCutout(img, scratch, ovClip.cutout, 1920, 1080)) {
                img = scratch;
              }
            } else {
              img = processImageCutout(img, `${ovClip.id}-export`, ovClip.cutout);
            }
          }

          const imgWidth =
            img instanceof HTMLImageElement
              ? img.naturalWidth
              : img instanceof HTMLVideoElement
              ? img.videoWidth
              : img.width;
          const imgHeight =
            img instanceof HTMLImageElement
              ? img.naturalHeight
              : img instanceof HTMLVideoElement
              ? img.videoHeight
              : img.height;
          const imgAspect = imgWidth / (imgHeight || 1);
          const canvasAspect = width / height;

          let dw = width;
          let dh = height;
          if (imgAspect > canvasAspect) {
            dw = width;
            dh = width / imgAspect;
          } else {
            dh = height;
            dw = height * imgAspect;
          }

          const clipOffset = Math.max(0, t - ovClip.startTime);
          const currentScale = evaluateKeyframeValue(
            ovClip.keyframes,
            'scale',
            clipOffset,
            ovClip.transform.scale || 1.0
          );
          const currentPosX = evaluateKeyframeValue(
            ovClip.keyframes,
            'positionX',
            clipOffset,
            ovClip.transform.positionX || 0
          );
          const currentPosY = evaluateKeyframeValue(
            ovClip.keyframes,
            'positionY',
            clipOffset,
            ovClip.transform.positionY || 0
          );
          const currentRotation = evaluateKeyframeValue(
            ovClip.keyframes,
            'rotation',
            clipOffset,
            ovClip.transform.rotation || 0
          );
          const currentOpacity = evaluateKeyframeValue(
            ovClip.keyframes,
            'opacity',
            clipOffset,
            ovClip.transform.opacity ?? 1.0
          );

          renderCtx.save();
          renderCtx.globalAlpha = Math.max(0, Math.min(1, currentOpacity));
          renderCtx.translate(width / 2 + currentPosX, height / 2 + currentPosY);
          if (currentRotation !== 0) {
            renderCtx.rotate((currentRotation * Math.PI) / 180);
          }
          if (currentScale !== 1) {
            renderCtx.scale(currentScale, currentScale);
          }
          renderCtx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
          renderCtx.restore();
        }
      }

      // Shape clips (rect / ellipse) drawn above video and overlays, under captions
      for (const shapeClip of shapeClips) {
        drawShapeClip(renderCtx, shapeClip, t, width, height);
      }

      // Optional burned-in subtitles (captions disabled by default)
      if (includeSubtitles && textClips.length > 0) {
        for (const textClip of textClips) {
          if (t < textClip.startTime || t >= textClip.startTime + textClip.duration) continue;
          const props = textClip.textProps;
          if (!props?.content) continue;

          renderCtx.save();
          const fontSize = Math.round((props.fontSize || 36) * (height / 720));
          renderCtx.font = `${props.fontWeight || '700'} ${fontSize}px "Plus Jakarta Sans", sans-serif`;
          renderCtx.textAlign = (props.textAlign as CanvasTextAlign) || 'center';
          renderCtx.textBaseline = 'middle';

          const textX = width / 2 + (textClip.transform?.positionX || 0);
          const textY = height * 0.8 + (textClip.transform?.positionY || 0);

          if (props.backgroundColor) {
            const metrics = renderCtx.measureText(props.content);
            const padX = 20;
            const padY = 10;
            renderCtx.fillStyle = props.backgroundColor;
            renderCtx.beginPath();
            renderCtx.roundRect(
              textX - metrics.width / 2 - padX,
              textY - fontSize / 2 - padY,
              metrics.width + padX * 2,
              fontSize + padY * 2,
              8
            );
            renderCtx.fill();
          }

          if (props.strokeColor && props.strokeWidth) {
            renderCtx.strokeStyle = props.strokeColor;
            renderCtx.lineWidth = props.strokeWidth * (height / 720);
            renderCtx.strokeText(props.content, textX, textY);
          }

          renderCtx.fillStyle = props.color || '#ffffff';
          renderCtx.fillText(props.content, textX, textY);
          renderCtx.restore();
        }
      }

      // Encode frame with its EXACT mathematical PTS and immediately release native VideoFrame handle
      const videoFrame = new (window as any).VideoFrame(renderCanvas, {
        timestamp: timestampUs,
        duration: durationUs,
      });

      const isKeyFrame = k % keyFrameInterval === 0;
      try {
        videoEncoder.encode(videoFrame, { keyFrame: isKeyFrame });
      } finally {
        videoFrame.close();
      }

      // Throttle UI preview canvas & React progress updates (~5x/sec) to prevent React/GC thrashing
      const nowMs = performance.now();
      if (nowMs - lastUiUpdateMs >= 200 || k === totalFrames - 1) {
        lastUiUpdateMs = nowMs;
        if (onFrameRendered) {
          onFrameRendered(renderCanvas, t);
        }
        if (onProgress) {
          const progressPercent = Math.min(99, Math.max(5, Math.round(5 + ((k + 1) / totalFrames) * 94)));
          onProgress({
            progressPercent,
            currentTime: t,
            frameIndex: k,
            totalFrames,
            clipName,
          });
        }
      }

      // Yield control to event loop periodically so browser UI stays responsive
      if (k % 4 === 0) {
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    // 9. Flush encoders and finalize container muxer
    onProgress?.({
      progressPercent: 99,
      currentTime: renderDuration,
      frameIndex: totalFrames,
      totalFrames,
      clipName: 'Finalizing container...',
    });

    await videoEncoder.flush();
    if (encoderError) throw encoderError;

    if (audioEncoder) {
      await audioEncoder.flush();
    }

    onProgress?.({
      progressPercent: 100,
      currentTime: renderDuration,
      frameIndex: totalFrames,
      totalFrames,
      clipName: 'Done',
    });

    if (mp4Muxer) {
      mp4Muxer.finalize();
      return byteStore.toBlob('video/mp4');
    } else if (webmMuxer) {
      webmMuxer.finalize();
      return byteStore.toBlob('video/webm');
    }

    throw new Error('Muxer was not initialized properly.');
  } finally {
    // Guaranteed cleanup on success, error, or cancellation
    timelinePcm = null;
    decodedBuffersMap.clear();
    visualCache.disposeAll();
    clearCutoutCache();
    byteStore.clear();

    if (renderCanvas) {
      renderCanvas.width = 0;
      renderCanvas.height = 0;
      renderCanvas = null;
    }

    try {
      if (videoEncoder && videoEncoder.state !== 'closed') {
        videoEncoder.close();
      }
    } catch {}
    try {
      if (audioEncoder && audioEncoder.state !== 'closed') {
        audioEncoder.close();
      }
    } catch {}
  }
}

