import { ClipCutoutConfig } from '../types';

/**
 * Converts hex color strings (#rrggbb or #rgb) to RGB components.
 */
export function hexToRgb(hex: string): [number, number, number] {
  let cleaned = hex.replace('#', '').trim();
  if (cleaned.length === 3) {
    cleaned = cleaned
      .split('')
      .map((c) => c + c)
      .join('');
  }
  const intVal = parseInt(cleaned, 16);
  if (isNaN(intVal)) return [0, 255, 0]; // default green
  return [(intVal >> 16) & 255, (intVal >> 8) & 255, intVal & 255];
}

/**
 * In-memory cache for processed cutout canvases.
 * Keyed by: `${sourceUrl}-${cutoutConfig.type}-${cutoutConfig.keyColor}-${cutoutConfig.similarity}-${cutoutConfig.smoothness}`
 */
const cutoutCache = new Map<string, HTMLCanvasElement>();

/**
 * Applies Chroma Key (green/blue/custom color removal) directly to canvas pixel data.
 */
export function applyChromaKeyToImageData(
  data: Uint8ClampedArray,
  targetR: number,
  targetG: number,
  targetB: number,
  similarity: number, // 1 to 100
  smoothness: number, // 0 to 100
  spillReduction: number = 40 // 0 to 100
): void {
  // Normalize similarity and smoothness to 0..441.67 (max Euclidean distance in RGB)
  const maxDistance = 441.67;
  const thresholdDist = (similarity / 100) * maxDistance * 0.65;
  const featherDist = ((smoothness + 1) / 100) * maxDistance * 0.35;

  const isGreenDominant = targetG > targetR * 1.1 && targetG > targetB * 1.1;
  const isBlueDominant = targetB > targetR * 1.1 && targetB > targetG * 1.1;
  const spillFactor = Math.min(1, Math.max(0, spillReduction / 100));

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const a = data[i + 3];

    if (a === 0) continue;

    // Euclidean distance in RGB color space
    const dr = r - targetR;
    const dg = g - targetG;
    const db = b - targetB;
    const dist = Math.sqrt(dr * dr + dg * dg + db * db);

    if (dist < thresholdDist) {
      // Complete transparency
      data[i + 3] = 0;
    } else if (dist < thresholdDist + featherDist) {
      // Soft transition edge
      const alphaFactor = (dist - thresholdDist) / featherDist;
      data[i + 3] = Math.round(a * Math.max(0, Math.min(1, alphaFactor)));

      // Despill fringe colors on feathered edges
      if (spillFactor > 0) {
        if (isGreenDominant) {
          data[i + 1] = Math.round(g * (1 - spillFactor) + Math.min(r, b) * spillFactor);
        } else if (isBlueDominant) {
          data[i + 2] = Math.round(b * (1 - spillFactor) + Math.min(r, g) * spillFactor);
        }
      }
    } else {
      // Despill residual reflected light on edges
      if (spillFactor > 0 && dist < thresholdDist + featherDist * 2) {
        if (isGreenDominant && g > (r + b) / 2) {
          data[i + 1] = Math.round(g * (1 - spillFactor * 0.5) + ((r + b) / 2) * (spillFactor * 0.5));
        } else if (isBlueDominant && b > (r + g) / 2) {
          data[i + 2] = Math.round(b * (1 - spillFactor * 0.5) + ((r + g) / 2) * (spillFactor * 0.5));
        }
      }
    }
  }
}

/**
 * Auto Cutout: Edge-aware perimeter background sampling and subject isolation.
 */
export function applyAutoCutoutToImageData(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  smoothness: number = 25
): void {
  // Sample corners and perimeter to determine ambient background color baseline
  const cornerCoords = [
    [0, 0],
    [width - 1, 0],
    [0, height - 1],
    [width - 1, height - 1],
    [Math.floor(width / 2), 0],
    [0, Math.floor(height / 2)],
    [width - 1, Math.floor(height / 2)],
  ];

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sampleCount = 0;

  for (const [cx, cy] of cornerCoords) {
    const idx = (cy * width + cx) * 4;
    sumR += data[idx];
    sumG += data[idx + 1];
    sumB += data[idx + 2];
    sampleCount++;
  }

  const bgR = sumR / sampleCount;
  const bgG = sumG / sampleCount;
  const bgB = sumB / sampleCount;

  // Center weight: pixels in the center of the canvas have higher subject probability
  const centerX = width / 2;
  const centerY = height / 2;
  const maxRadius = Math.sqrt(centerX * centerX + centerY * centerY);

  const feather = Math.max(10, smoothness * 1.5);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const a = data[i + 3];

      if (a === 0) continue;

      // Color distance to background baseline
      const dr = r - bgR;
      const dg = g - bgG;
      const db = b - bgB;
      const colorDist = Math.sqrt(dr * dr + dg * dg + db * db);

      // Distance from center (0 at center, 1 at far corner)
      const dx = x - centerX;
      const dy = y - centerY;
      const centerDistNorm = Math.sqrt(dx * dx + dy * dy) / maxRadius;

      // Subject probability increases towards center and with higher color contrast from background
      const bgThreshold = 45 * (0.8 + centerDistNorm * 0.8);

      if (colorDist < bgThreshold) {
        data[i + 3] = 0;
      } else if (colorDist < bgThreshold + feather) {
        const factor = (colorDist - bgThreshold) / feather;
        data[i + 3] = Math.round(a * factor);
      }
    }
  }
}

/**
 * Processes an HTMLImageElement or Canvas with background cutout and returns an offscreen canvas.
 * Results are cached in memory for smooth 60fps playback.
 */
export function processImageCutout(
  source: HTMLImageElement | HTMLCanvasElement,
  cacheKey: string,
  config: ClipCutoutConfig
): HTMLCanvasElement {
  if (!config.enabled) {
    if (source instanceof HTMLCanvasElement) return source;
    const canvas = document.createElement('canvas');
    canvas.width = source.naturalWidth || source.width || 640;
    canvas.height = source.naturalHeight || source.height || 360;
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.drawImage(source, 0, 0);
    return canvas;
  }

  const fullCacheKey = `${cacheKey}:${config.type}:${config.keyColor}:${config.similarity}:${config.smoothness}:${config.spillReduction ?? 0}`;
  const cached = cutoutCache.get(fullCacheKey);
  if (cached) return cached;

  const w = source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
  const h = source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;

  const targetWidth = Math.max(1, Math.min(w, 1920));
  const targetHeight = Math.max(1, Math.min(h, 1080));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;

  ctx.drawImage(source, 0, 0, targetWidth, targetHeight);

  try {
    const imgData = ctx.getImageData(0, 0, targetWidth, targetHeight);
    applyCutoutToPixels(imgData, targetWidth, targetHeight, config);
    ctx.putImageData(imgData, 0, 0);

    // Limit cache size to avoid memory bloat
    while (cutoutCache.size >= 12) {
      const firstKey = cutoutCache.keys().next().value;
      if (!firstKey) break;
      const oldCanvas = cutoutCache.get(firstKey);
      cutoutCache.delete(firstKey);
      if (oldCanvas) {
        oldCanvas.width = 0;
        oldCanvas.height = 0;
      }
    }
    cutoutCache.set(fullCacheKey, canvas);
  } catch (err) {
    console.warn('Canvas pixel processing prevented (CORS or canvas tainted):', err);
  }

  return canvas;
}

export function clearCutoutCache(): void {
  for (const canvas of cutoutCache.values()) {
    canvas.width = 0;
    canvas.height = 0;
  }
  cutoutCache.clear();
}


/** Applies the configured cutout (chroma key or auto) to pixel data in place. */
export function applyCutoutToPixels(
  imgData: ImageData,
  width: number,
  height: number,
  config: ClipCutoutConfig
): void {
  const data = imgData.data;
  if (config.type === 'chroma') {
    const [tr, tg, tb] = hexToRgb(config.keyColor);
    applyChromaKeyToImageData(
      data,
      tr,
      tg,
      tb,
      config.similarity,
      config.smoothness,
      config.spillReduction ?? 40
    );
  } else {
    applyAutoCutoutToImageData(data, width, height, config.smoothness);
  }
}

const scratchCanvases = new Map<string, HTMLCanvasElement>();

/** Reusable canvas per key, so per-frame video processing does not allocate every frame. */
export function getScratchCanvas(key: string): HTMLCanvasElement {
  let canvas = scratchCanvases.get(key);
  if (!canvas) {
    canvas = document.createElement('canvas');
    scratchCanvases.set(key, canvas);
  }
  return canvas;
}

export function clearScratchCanvases(): void {
  for (const canvas of scratchCanvases.values()) {
    canvas.width = 0;
    canvas.height = 0;
  }
  scratchCanvases.clear();
}

/**
 * Cuts out one video frame into `target`. The frame is scaled down to fit maxWidth x maxHeight
 * (aspect kept). Returns false if the frame is not ready or pixels cannot be read.
 */
export function renderVideoFrameCutout(
  video: HTMLVideoElement,
  target: HTMLCanvasElement,
  config: ClipCutoutConfig,
  maxWidth: number = 1920,
  maxHeight: number = 1080
): boolean {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return false;
  const scale = Math.min(1, maxWidth / vw, maxHeight / vh);
  const w = Math.max(2, Math.round(vw * scale));
  const h = Math.max(2, Math.round(vh * scale));
  if (target.width !== w) target.width = w;
  if (target.height !== h) target.height = h;
  const ctx = target.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;
  try {
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(video, 0, 0, w, h);
    if (config.enabled) {
      const imgData = ctx.getImageData(0, 0, w, h);
      applyCutoutToPixels(imgData, w, h, config);
      ctx.putImageData(imgData, 0, 0);
    }
    return true;
  } catch (err) {
    console.warn('Video cutout frame failed:', err);
    return false;
  }
}
