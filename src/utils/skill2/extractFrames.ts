import type { AnalyzeClipFrame } from './types.ts';

export interface ExtractFramesOptions {
  fps?: number;
  maxFrames?: number;
  maxWidth?: number;
}

function blobToBase64NoPrefix(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to encode JPEG frame.'));
    reader.readAsDataURL(blob);
  });
}

function waitForEvent(target: EventTarget, eventName: string, timeoutMs = 4000): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const onDone = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      target.removeEventListener(eventName, onDone);
      target.removeEventListener('error', onErr);
      resolve();
    };
    const onErr = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      target.removeEventListener(eventName, onDone);
      target.removeEventListener('error', onErr);
      reject(new Error(`Media element failed while waiting for ${eventName}.`));
    };
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      target.removeEventListener(eventName, onDone);
      target.removeEventListener('error', onErr);
      resolve();
    }, timeoutMs);
    target.addEventListener(eventName, onDone, { once: true });
    target.addEventListener('error', onErr, { once: true });
  });
}

/**
 * Browser-only frame extractor.
 * Samples up to `maxFrames` frames at `fps` (default 1 fps, maxWidth 640, JPEG 0.7),
 * always revoking the object URL and removing the hidden <video> element in `finally`.
 */
export async function extractFrames(
  file: Blob,
  durationSec: number,
  options?: ExtractFramesOptions
): Promise<AnalyzeClipFrame[]> {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    throw new Error('extractFrames can only run in a browser environment.');
  }

  const fps = Math.max(0.2, Math.min(5, options?.fps ?? 1));
  const maxFrames = Math.max(1, Math.min(120, options?.maxFrames ?? 120));
  const maxWidth = Math.max(160, Math.min(1280, options?.maxWidth ?? 640));

  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.style.position = 'fixed';
  video.style.left = '-9999px';
  video.style.top = '-9999px';
  video.style.width = '1px';
  video.style.height = '1px';
  video.src = objectUrl;
  document.body?.appendChild(video);

  try {
    if (video.readyState < 1) {
      await waitForEvent(video, 'loadedmetadata', 5000);
    }

    const realDur =
      Number.isFinite(video.duration) && video.duration > 0
        ? video.duration
        : Math.max(0.2, durationSec);

    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 360;
    const scale = vw > maxWidth ? maxWidth / vw : 1;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(16, Math.round(vw * scale));
    canvas.height = Math.max(16, Math.round(vh * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize 2D canvas for frame extraction.');
    }

    const rawCount = Math.max(1, Math.ceil(realDur * fps));
    const count = Math.min(maxFrames, rawCount);
    const step = count > 1 ? realDur / count : 0;

    const frames: AnalyzeClipFrame[] = [];
    for (let i = 0; i < count; i++) {
      const sampleTime =
        count === 1 ? 0 : Math.min(Math.max(0, realDur - 0.05), i * step);
      video.currentTime = sampleTime;
      await waitForEvent(video, 'seeked', 2500);

      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const jpegBlob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.7)
      );
      if (!jpegBlob) continue;
      const jpegBase64 = await blobToBase64NoPrefix(jpegBlob);
      frames.push({
        t: Math.round(sampleTime * 1000) / 1000,
        jpegBase64,
      });
    }

    return frames;
  } finally {
    try {
      video.pause();
      video.removeAttribute('src');
      video.load();
      video.remove();
    } catch {
      // Ignore cleanup errors
    }
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Browser-only still image encoder producing a single JPEG base64 frame at maxWidth 640.
 */
export async function extractStillFrame(file: Blob, maxWidth = 640): Promise<string> {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    throw new Error('extractStillFrame can only run in a browser environment.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = objectUrl;
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Failed to load still image.'));
    });

    const w = img.naturalWidth || 640;
    const h = img.naturalHeight || 360;
    const scale = w > maxWidth ? maxWidth / w : 1;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(16, Math.round(w * scale));
    canvas.height = Math.max(16, Math.round(h * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize 2D canvas for still image.');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const jpegBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.75)
    );
    if (!jpegBlob) throw new Error('Failed to encode still image.');
    return blobToBase64NoPrefix(jpegBlob);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Probes real duration, dimensions, and audio presence in the browser.
 */
export async function probeMediaMetadata(
  file: Blob,
  isStill: boolean
): Promise<{ durationSec: number; width?: number; height?: number; hasAudio: boolean }> {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    return { durationSec: 5, hasAudio: !isStill };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    if (isStill) {
      const img = new Image();
      img.src = objectUrl;
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Failed to probe still image dimensions.'));
      });
      return {
        durationSec: 5,
        width: img.naturalWidth || 1920,
        height: img.naturalHeight || 1080,
        hasAudio: false,
      };
    }

    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.src = objectUrl;
    await waitForEvent(video, 'loadedmetadata', 5000);

    const anyVid = video as unknown as {
      mozHasAudio?: boolean;
      webkitAudioDecodedByteCount?: number;
      audioTracks?: { length: number };
    };
    const hasAudio = Boolean(
      anyVid.mozHasAudio ||
        (anyVid.audioTracks && anyVid.audioTracks.length > 0) ||
        (anyVid.webkitAudioDecodedByteCount && anyVid.webkitAudioDecodedByteCount > 0)
    );

    return {
      durationSec:
        Number.isFinite(video.duration) && video.duration > 0
          ? Math.round(video.duration * 1000) / 1000
          : 5,
      width: video.videoWidth || undefined,
      height: video.videoHeight || undefined,
      hasAudio,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Browser-only lightweight onset beat detector for optional music tracks.
 * Returns beat timestamps in seconds sorted ascending.
 */
export async function detectAudioBeats(file: Blob): Promise<number[]> {
  if (typeof window === 'undefined') return [];
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return [];

  const ctx = new AudioCtx();
  try {
    const buffer = await file.arrayBuffer();
    const audio = await ctx.decodeAudioData(buffer.slice(0));
    const channel = audio.getChannelData(0);
    const sr = audio.sampleRate;
    const windowSize = Math.max(256, Math.floor(sr * 0.05)); // 50ms windows
    const energies: number[] = [];

    for (let i = 0; i < channel.length; i += windowSize) {
      let sum = 0;
      const end = Math.min(channel.length, i + windowSize);
      for (let j = i; j < end; j++) {
        sum += channel[j] * channel[j];
      }
      energies.push(Math.sqrt(sum / Math.max(1, end - i)));
    }

    const beats: number[] = [];
    const lookback = 8; // 400ms local average
    let lastBeatTime = -1;

    for (let k = lookback; k < energies.length - 1; k++) {
      let avg = 0;
      for (let m = k - lookback; m < k; m++) avg += energies[m];
      avg /= lookback;

      const timeSec = Math.round(((k * windowSize) / sr) * 1000) / 1000;
      const isPeak = energies[k] > avg * 1.45 && energies[k] > 0.03 && energies[k] >= energies[k + 1];
      if (isPeak && timeSec - lastBeatTime >= 0.32) {
        beats.push(timeSec);
        lastBeatTime = timeSec;
      }
    }

    return beats;
  } finally {
    await ctx.close().catch(() => {});
  }
}
