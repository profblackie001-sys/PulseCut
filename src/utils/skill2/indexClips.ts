import { extractFrames, extractStillFrame } from './extractFrames.ts';
import type { AnalyzeClipFrame, ClipAsset } from './types.ts';

const DB_NAME = 'PulseCutSkill2Cache';
const DB_VERSION = 1;
const STORE_NAME = 'analyzedClips';

export interface ClipIndexCache {
  get(key: string): Promise<ClipAsset | null>;
  set(key: string, asset: ClipAsset): Promise<void>;
}

export function createClipIndexCacheKey(hash: string): string {
  return `skill2-clip-v1:${hash.trim().toLowerCase()}`;
}

/**
 * Computes a deterministic SHA-256 hex digest of a Blob/File.
 * Uses WebCrypto crypto.subtle (available in modern browsers and Node 22).
 */
export async function hashFile(file: Blob): Promise<string> {
  const buf = await file.arrayBuffer();
  const digest = await globalThis.crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function openCacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB cache.'));
  });
}

const memoryFallbackCache = new Map<string, ClipAsset>();

export const indexedDbClipCache: ClipIndexCache = {
  async get(key: string): Promise<ClipAsset | null> {
    if (typeof indexedDB === 'undefined') {
      return memoryFallbackCache.get(key) ?? null;
    }
    try {
      const db = await openCacheDb();
      return await new Promise<ClipAsset | null>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(key);
        req.onsuccess = () => resolve((req.result as ClipAsset | undefined) ?? null);
        req.onerror = () => resolve(null);
      });
    } catch {
      return memoryFallbackCache.get(key) ?? null;
    }
  },

  async set(key: string, asset: ClipAsset): Promise<void> {
    memoryFallbackCache.set(key, asset);
    if (typeof indexedDB === 'undefined') return;
    try {
      const db = await openCacheDb();
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(asset, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch {
      // Non-fatal cache write failure
    }
  },
};

export interface IndexClipMeta {
  assetId: string;
  name?: string;
  durationSec?: number;
  hasAudio: boolean;
  isStill: boolean;
  width?: number;
  height?: number;
}

export interface IndexClipOptions {
  endpoint?: string;
  token?: string;
  bearerToken?: string;
  cache?: ClipIndexCache;
  extractVideoFrames?: (file: Blob, durationSec: number) => Promise<AnalyzeClipFrame[]>;
  encodeStillFrame?: (file: Blob) => Promise<string>;
  fetchFn?: typeof fetch;
}

/**
 * Hashes a clip or still image, returns the cached ClipAsset if already indexed,
 * otherwise extracts sampled frames (or 1 frame at t=0 for stills with 5s default duration),
 * posts to /api/skill2/analyze-clip, caches by file hash, and returns { asset, cached }.
 */
export async function indexClip(
  file: Blob,
  meta: IndexClipMeta,
  options: IndexClipOptions = {}
): Promise<{ asset: ClipAsset; cached: boolean }> {
  const hash = await hashFile(file);
  const cacheKey = createClipIndexCacheKey(hash);
  const cache = options.cache ?? indexedDbClipCache;

  const existing = await cache.get(cacheKey);
  if (existing) {
    return {
      asset: {
        ...existing,
        id: meta.assetId,
        name: meta.name ?? existing.name,
        scenes: existing.scenes.map((sc, idx) => ({
          ...sc,
          assetId: meta.assetId,
          sceneId: `${meta.assetId}::scene_${idx + 1}`,
        })),
      },
      cached: true,
    };
  }

  const durationSec = meta.isStill
    ? Math.max(0.5, meta.durationSec ?? 5)
    : Math.max(0.2, meta.durationSec ?? 5);

  let frames: AnalyzeClipFrame[];
  if (meta.isStill) {
    const encoder = options.encodeStillFrame ?? ((blob: Blob) => extractStillFrame(blob, 640));
    const jpegBase64 = await encoder(file);
    frames = [{ t: 0, jpegBase64 }];
  } else {
    const extractor =
      options.extractVideoFrames ??
      ((blob: Blob, dur: number) => extractFrames(blob, dur, { fps: 1, maxFrames: 120, maxWidth: 640 }));
    frames = await extractor(file, durationSec);
  }

  const endpoint = options.endpoint ?? '/api/skill2/analyze-clip';
  const fetchFn = options.fetchFn ?? fetch;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.token) {
    headers['X-Skill2-Token'] = options.token;
  }
  if (options.bearerToken) {
    headers['Authorization'] = `Bearer ${options.bearerToken}`;
  }

  const response = await fetchFn(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      assetId: meta.assetId,
      hash,
      name: meta.name,
      durationSec,
      hasAudio: meta.isStill ? false : meta.hasAudio,
      isStill: meta.isStill,
      width: meta.width,
      height: meta.height,
      frames,
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload?.asset) {
    throw new Error(payload?.error || `Clip indexing failed (${response.status}).`);
  }

  const asset = payload.asset as ClipAsset;
  await cache.set(cacheKey, asset);
  return { asset, cached: false };
}
