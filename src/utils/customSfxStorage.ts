import { extractAudioPeaks } from './audioWaveform';

export interface CustomSfxItem {
  id: string;
  name: string;
  category: 'movement' | 'shock' | 'whoosh' | 'impact' | 'stinger' | 'bgm' | 'custom';
  duration: number;
  fileSize: number;
  mimeType: string;
  blob: Blob;
  waveformPeaks: number[];
  createdAt: number;
}

const DB_NAME = 'ai_video_studio_custom_sfx_db';
const DB_VERSION = 1;
const STORE_NAME = 'custom_sfx_pack';

const activeBlobUrls = new Map<string, string>();

function openCustomSfxDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not supported in this browser environment.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function inferSfxCategoryFromFilename(
  filename: string
): CustomSfxItem['category'] {
  const lower = filename.toLowerCase();
  if (/(run|footstep|walk|sprint|sneak|step|chase|cloth|move)/i.test(lower)) {
    return 'movement';
  }
  if (/(shock|scare|gasp|scream|horror|heartbeat|pulse|tension|dread)/i.test(lower)) {
    return 'shock';
  }
  if (/(whoosh|swoosh|swipe|transition|wind|riser|cymbal|pass)/i.test(lower)) {
    return 'whoosh';
  }
  if (/(boom|impact|hit|slam|punch|explosion|crash|braam|blade|slash|sub)/i.test(lower)) {
    return 'impact';
  }
  if (/(stinger|chime|bell|glitch|zap|beep|cash|ding|magic)/i.test(lower)) {
    return 'stinger';
  }
  if (/(bgm|music|score|theme|beat|song|ambient|drone|piano|synth)/i.test(lower)) {
    return 'bgm';
  }
  return 'custom';
}

export async function saveCustomSfx(item: CustomSfxItem): Promise<void> {
  const db = await openCustomSfxDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(item);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function loadAllCustomSfx(): Promise<CustomSfxItem[]> {
  const db = await openCustomSfxDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      const items = (req.result as CustomSfxItem[]) || [];
      items.sort((a, b) => b.createdAt - a.createdAt);
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function deleteCustomSfx(id: string): Promise<void> {
  const existingUrl = activeBlobUrls.get(id);
  if (existingUrl) {
    URL.revokeObjectURL(existingUrl);
    activeBlobUrls.delete(id);
  }

  const db = await openCustomSfxDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function clearAllCustomSfx(): Promise<void> {
  activeBlobUrls.forEach((url) => URL.revokeObjectURL(url));
  activeBlobUrls.clear();

  const db = await openCustomSfxDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.clear();
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export function getCustomSfxBlobUrl(item: CustomSfxItem): string {
  const cached = activeBlobUrls.get(item.id);
  if (cached) return cached;

  const url = URL.createObjectURL(item.blob);
  activeBlobUrls.set(item.id, url);
  return url;
}

let sharedDecodeAudioCtx: AudioContext | null = null;

function getSharedDecodeAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (sharedDecodeAudioCtx && sharedDecodeAudioCtx.state !== 'closed') {
    return sharedDecodeAudioCtx;
  }
  const AudioContextClass =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) return null;
  sharedDecodeAudioCtx = new AudioContextClass();
  return sharedDecodeAudioCtx;
}

export async function processAndStoreAudioFile(
  file: File,
  categoryHint?: CustomSfxItem['category']
): Promise<CustomSfxItem> {
  let duration = 2.0;
  let waveformPeaks: number[] = [];

  try {
    const audioContext = getSharedDecodeAudioContext();
    if (audioContext) {
      const arrayBuffer = await file.arrayBuffer();
      const audioBuffer = await audioContext.decodeAudioData(arrayBuffer.slice(0));
      if (Number.isFinite(audioBuffer.duration) && audioBuffer.duration > 0) {
        duration = Math.round(audioBuffer.duration * 100) / 100;
      }
      waveformPeaks = extractAudioPeaks(audioBuffer, 64);
    }
  } catch {
    // Fallback to empty peaks for lazy decoding if immediate AudioContext decode fails
  }

  const cleanName = file.name.replace(/\.[^/.]+$/, '');
  const category = categoryHint || inferSfxCategoryFromFilename(cleanName);

  const item: CustomSfxItem = {
    id: `custom-sfx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: cleanName,
    category,
    duration,
    fileSize: file.size,
    mimeType: file.type || 'audio/mpeg',
    blob: file,
    waveformPeaks,
    createdAt: Date.now(),
  };

  await saveCustomSfx(item);
  return item;
}
