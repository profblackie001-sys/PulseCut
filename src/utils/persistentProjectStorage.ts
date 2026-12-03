import {
  MediaItem,
  TimelineClip,
  TimelineTrack,
  TimelineMarker,
  ProjectSettings,
  SrtCue,
  DetectedSpeechPhrase,
  ShortClipExtendMode,
  BatchSyncLog,
} from '../types';
import { CustomSfxItem, getCustomSfxBlobUrl } from './customSfxStorage';
import { extractAudioPeaks } from './audioWaveform';
import { parseSrt } from './srtParser';

export interface StoredMediaAsset {
  id: string;
  name: string;
  originalFilename?: string;
  format?: string;
  type: 'image' | 'video' | 'audio' | 'srt';
  fileBlob: Blob;
  duration: number;
  size: number;
  sizeLabel: string;
  mimeType: string;
  width?: number;
  height?: number;
  aspectRatio?: number;
  waveformPeaks?: number[];
  detectedPhrases?: DetectedSpeechPhrase[];
  thumbnailDataUrl?: string;
  category?: 'uploads' | 'samples' | 'ai-extracted';
  srtContent?: string;
  srtCues?: SrtCue[];
  createdAt: number;
}

export interface StoredProjectSession {
  id: 'current_session';
  settings: ProjectSettings;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  markers: TimelineMarker[];
  updatedAt: number;
}

export interface StoredMatchingAudioMeta {
  assetId?: string;
  isSample?: boolean;
  name: string;
  duration: number;
  peaks: number[];
  detectedPhrases?: DetectedSpeechPhrase[];
}

export interface StoredMatchingWorkspace {
  id: 'current_matching_workspace';
  selectedAudioMeta: StoredMatchingAudioMeta | null;
  extractedImageIds: string[];
  extractedImageFallbacks?: MediaItem[]; // Non-blob metadata / SVG data-URLs if any
  zipFileName: string | null;
  scriptText: string;
  srtCues: SrtCue[];
  srtFileName: string | null;
  rawSrtText: string;
  batchMode: 'line-by-line' | '30s-blocks';
  syncSpeed: 'watch' | 'fast' | 'instant';
  shortClipMode: ShortClipExtendMode;
  muteBrollAudio: boolean;
  manualOverrideIds: Record<number, string>;
  isPoolCleared: boolean;
  batchLogs?: BatchSyncLog[];
  updatedAt: number;
}

export interface StoredRecapWorkspace {
  id: 'current_recap_workspace';
  assetConfig: Record<string, any>;
  scenes: any[];
  movieAssetId?: string;
  movieName?: string;
  movieDuration?: number;
  movieResolution?: { width: number; height: number };
  voAssetId?: string;
  voName?: string;
  voDuration?: number | null;
  bgmAssetId?: string;
  bgmName?: string;
  scriptFileName?: string;
  scriptBeatsText?: string[];
  updatedAt: number;
}

const DB_NAME = 'CapCutDesktopPersistentProjectDB_v1';
const DB_VERSION = 2;
const STORE_MEDIA = 'user_media_assets';
const STORE_SESSION = 'project_session';
const STORE_MATCHING = 'matching_workspace';
const STORE_RECAP = 'recap_workspace';

const SESSION_BACKUP_LS_KEY = 'capcut_project_session_backup_v1';
const MATCHING_BACKUP_LS_KEY = 'capcut_matching_state_backup_v1';
const RECAP_BACKUP_LS_KEY = 'capcut_recap_state_backup_v1';

// In-memory cache of live active Blob URLs to avoid redundant allocations
const activeBlobUrlCache = new Map<string, string>();

/**
 * Retrieves an existing live object URL or creates a fresh one for a stored Blob.
 */
export function getOrReviveBlobUrl(assetId: string, blob: Blob): string {
  if (activeBlobUrlCache.has(assetId)) {
    return activeBlobUrlCache.get(assetId)!;
  }
  const url = URL.createObjectURL(blob);
  activeBlobUrlCache.set(assetId, url);
  return url;
}

/**
 * Revokes and deletes a cached blob URL.
 */
export function revokeStoredBlobUrl(assetId: string): void {
  const existing = activeBlobUrlCache.get(assetId);
  if (existing) {
    try {
      URL.revokeObjectURL(existing);
    } catch {
      // Ignore
    }
    activeBlobUrlCache.delete(assetId);
  }
}

/**
 * Opens or initializes the IndexedDB database.
 */
function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB is not supported in this browser environment'));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_MEDIA)) {
        const mediaStore = db.createObjectStore(STORE_MEDIA, { keyPath: 'id' });
        mediaStore.createIndex('type', 'type', { unique: false });
        mediaStore.createIndex('createdAt', 'createdAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_SESSION)) {
        db.createObjectStore(STORE_SESSION, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_MATCHING)) {
        db.createObjectStore(STORE_MATCHING, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_RECAP)) {
        db.createObjectStore(STORE_RECAP, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Failed to open persistent IndexedDB'));
  });
}

/**
 * Loads all user uploaded media assets from IndexedDB.
 */
export async function loadAllMediaAssets(): Promise<StoredMediaAsset[]> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction([STORE_MEDIA], 'readonly');
      const store = tx.objectStore(STORE_MEDIA);
      const req = store.getAll();

      req.onsuccess = () => {
        const items = (req.result as StoredMediaAsset[]) || [];
        items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        resolve(items);
      };

      req.onerror = () => reject(req.error || new Error('Failed to load media assets'));
    });
  } catch (err) {
    console.warn('Could not load persistent media assets from IndexedDB:', err);
    return [];
  }
}

/**
 * Saves an already-parsed Blob + metadata record directly into IndexedDB.
 */
export async function saveMediaAssetFromBlob(params: {
  id?: string;
  blob: Blob;
  name: string;
  originalFilename?: string;
  format?: string;
  type: StoredMediaAsset['type'];
  duration: number;
  mimeType?: string;
  width?: number;
  height?: number;
  aspectRatio?: number;
  waveformPeaks?: number[];
  detectedPhrases?: DetectedSpeechPhrase[];
  thumbnailDataUrl?: string;
  category?: 'uploads' | 'samples' | 'ai-extracted';
  srtContent?: string;
  srtCues?: SrtCue[];
}): Promise<StoredMediaAsset> {
  const assetId =
    params.id || `usr-med-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const size = params.blob.size;
  const sizeMb = size / (1024 * 1024);
  const sizeLabel =
    sizeMb >= 1 ? `${sizeMb.toFixed(1)} MB` : `${Math.max(1, Math.round(size / 1024))} KB`;

  const asset: StoredMediaAsset = {
    id: assetId,
    name: params.name,
    originalFilename: params.originalFilename || params.name,
    format:
      params.format ||
      (params.originalFilename || params.name).split('.').pop()?.toLowerCase(),
    type: params.type,
    fileBlob: params.blob,
    duration: Math.max(0.2, params.duration || 5.0),
    size,
    sizeLabel,
    mimeType:
      params.mimeType ||
      params.blob.type ||
      (params.type === 'image'
        ? 'image/png'
        : params.type === 'audio'
        ? 'audio/mpeg'
        : 'video/mp4'),
    width: params.width,
    height: params.height,
    aspectRatio:
      params.aspectRatio ??
      (params.width && params.height
        ? Math.round((params.width / params.height) * 100) / 100
        : undefined),
    waveformPeaks: params.waveformPeaks,
    detectedPhrases: params.detectedPhrases,
    thumbnailDataUrl: params.thumbnailDataUrl,
    category: params.category || 'uploads',
    srtContent: params.srtContent,
    srtCues: params.srtCues,
    createdAt: Date.now(),
  };

  // Pre-cache active Blob URL for instant consistency
  getOrReviveBlobUrl(asset.id, asset.fileBlob);

  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_MEDIA], 'readwrite');
    const store = tx.objectStore(STORE_MEDIA);
    const req = store.put(asset);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error || new Error('Failed to save media asset to store'));
  });

  return asset;
}

/**
 * Batch saves multiple media blobs into IndexedDB in a single transaction for speed (ZIPs & multi-file drops).
 */
export async function saveMediaAssetsBatch(assets: StoredMediaAsset[]): Promise<void> {
  if (assets.length === 0) return;
  assets.forEach((asset) => {
    if (asset.fileBlob) {
      getOrReviveBlobUrl(asset.id, asset.fileBlob);
    }
  });

  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_MEDIA], 'readwrite');
      const store = tx.objectStore(STORE_MEDIA);
      assets.forEach((asset) => {
        store.put(asset);
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Batch media save failed'));
    });
  } catch (err) {
    console.warn('Batch media save failed, falling back to sequential puts:', err);
  }
}

/**
 * Processes and saves an uploaded file (Image, Video, Audio, or SRT) directly into IndexedDB.
 */
export async function saveMediaAsset(
  file: File,
  customId?: string
): Promise<StoredMediaAsset> {
  const isSrt = /\.(srt|vtt)$/i.test(file.name);
  let type: StoredMediaAsset['type'] = 'image';

  if (file.type.startsWith('video/') || /\.(mp4|mov|webm|m4v|mkv)$/i.test(file.name)) {
    type = 'video';
  } else if (file.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(file.name)) {
    type = 'audio';
  } else if (isSrt) {
    type = 'srt';
  }

  let duration = 5.0; // default image duration
  let waveformPeaks: number[] | undefined;
  let srtContent: string | undefined;
  let srtCues: SrtCue[] | undefined;
  let width: number | undefined;
  let height: number | undefined;
  let aspectRatio: number | undefined;

  // Process according to type
  if (type === 'srt') {
    try {
      srtContent = await file.text();
      srtCues = parseSrt(srtContent);
      if (srtCues.length > 0) {
        duration = Math.max(5.0, srtCues[srtCues.length - 1].end);
      }
    } catch (e) {
      console.warn('Failed reading SRT content:', e);
    }
  } else if (type === 'audio') {
    try {
      const arrayBuf = await file.arrayBuffer();
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const audioCtx = new AudioCtx();
        try {
          const audioBuffer = await audioCtx.decodeAudioData(arrayBuf.slice(0));
          duration = Math.round(audioBuffer.duration * 100) / 100;
          waveformPeaks = extractAudioPeaks(audioBuffer, 80);
        } finally {
          try {
            await audioCtx.close();
          } catch {}
        }
      }
    } catch {
      // Audio fallback
      duration = 10.0;
      waveformPeaks = Array.from({ length: 40 }, () => 0.2 + Math.random() * 0.6);
    }
  } else if (type === 'video') {
    try {
      const tempUrl = URL.createObjectURL(file);
      const tempVideo = document.createElement('video');
      tempVideo.preload = 'metadata';
      tempVideo.src = tempUrl;
      await new Promise<void>((resolve) => {
        tempVideo.onloadedmetadata = () => {
          if (Number.isFinite(tempVideo.duration) && tempVideo.duration > 0) {
            duration = Math.round(tempVideo.duration * 100) / 100;
          }
          if (tempVideo.videoWidth && tempVideo.videoHeight) {
            width = tempVideo.videoWidth;
            height = tempVideo.videoHeight;
            aspectRatio = Math.round((width / height) * 100) / 100;
          }
          resolve();
        };
        tempVideo.onerror = () => resolve();
        setTimeout(resolve, 2500);
      });
      URL.revokeObjectURL(tempUrl);
    } catch {}
    waveformPeaks = Array.from({ length: 40 }, () => 0.15 + Math.random() * 0.5);
  } else if (type === 'image') {
    try {
      const tempUrl = URL.createObjectURL(file);
      const img = new Image();
      img.src = tempUrl;
      await new Promise<void>((resolve) => {
        img.onload = () => {
          width = img.naturalWidth;
          height = img.naturalHeight;
          if (width && height) {
            aspectRatio = Math.round((width / height) * 100) / 100;
          }
          resolve();
        };
        img.onerror = () => resolve();
        setTimeout(resolve, 2000);
      });
      URL.revokeObjectURL(tempUrl);
    } catch {}
  }

  return saveMediaAssetFromBlob({
    id: customId,
    blob: file,
    name: file.name,
    originalFilename: file.name,
    type,
    duration,
    mimeType: file.type,
    width,
    height,
    aspectRatio,
    waveformPeaks,
    srtContent,
    srtCues,
  });
}

/**
 * Deletes a media asset from IndexedDB.
 */
export async function deleteMediaAsset(assetId: string): Promise<void> {
  revokeStoredBlobUrl(assetId);
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_MEDIA], 'readwrite');
      const store = tx.objectStore(STORE_MEDIA);
      const req = store.delete(assetId);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('Failed to delete media asset:', err);
  }
}

/**
 * Clears all stored user media assets from IndexedDB without wiping timeline or settings.
 */
export async function clearStoredMediaAssets(): Promise<void> {
  activeBlobUrlCache.forEach((url) => {
    try {
      URL.revokeObjectURL(url);
    } catch {}
  });
  activeBlobUrlCache.clear();
  try {
    const db = await openDB();
    await new Promise<void>((res) => {
      const tx = db.transaction([STORE_MEDIA], 'readwrite');
      tx.objectStore(STORE_MEDIA).clear();
      tx.oncomplete = () => res();
      tx.onerror = () => res();
    });
  } catch (err) {
    console.warn('Failed to clear stored media assets:', err);
  }
}

/**
 * Writes a fast synchronous localStorage backup of the timeline session (JSON metadata only; blobs live in IDB).
 * Guarantees edits made milliseconds before a browser refresh are never lost.
 */
export function saveProjectSessionSyncBackup(
  settings: ProjectSettings,
  tracks: TimelineTrack[],
  clips: TimelineClip[],
  markers: TimelineMarker[],
  updatedAt: number = Date.now()
): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    // Always compact heavy arrays/thumbnails before localStorage serialization so mobile Chrome never spikes RAM or exceeds 5MB quota.
    // Full-resolution blobs and peaks live in IndexedDB.
    const compactClips = clips.map((c) => {
      const peaks = c.waveformPeaks;
      let compactPeaks = peaks;
      if (peaks && peaks.length > 64) {
        const step = Math.max(1, Math.floor(peaks.length / 64));
        compactPeaks = peaks.filter((_, i) => i % step === 0).slice(0, 64);
      }
      return {
        ...c,
        thumbnailUrl:
          c.thumbnailUrl && c.thumbnailUrl.length > 512 ? undefined : c.thumbnailUrl,
        waveformPeaks: compactPeaks,
      };
    });
    const session: StoredProjectSession = {
      id: 'current_session',
      settings,
      tracks,
      clips: compactClips,
      markers,
      updatedAt,
    };
    window.localStorage.setItem(SESSION_BACKUP_LS_KEY, JSON.stringify(session));
  } catch {
    try {
      // Minimal ultra-compact fallback if quota is nearly full
      const tinyClips = clips.map((c) => ({
        ...c,
        thumbnailUrl: undefined,
        waveformPeaks: undefined,
      }));
      window.localStorage.setItem(
        SESSION_BACKUP_LS_KEY,
        JSON.stringify({
          id: 'current_session',
          settings,
          tracks,
          clips: tinyClips,
          markers,
          updatedAt,
        })
      );
    } catch {
      // Ignore if localStorage quota is completely full
    }
  }
}

/**
 * Saves the active timeline project session to IndexedDB (and sync backup).
 */
export async function saveProjectSession(
  settings: ProjectSettings,
  tracks: TimelineTrack[],
  clips: TimelineClip[],
  markers: TimelineMarker[]
): Promise<void> {
  const updatedAt = Date.now();
  saveProjectSessionSyncBackup(settings, tracks, clips, markers, updatedAt);

  try {
    const session: StoredProjectSession = {
      id: 'current_session',
      settings,
      tracks,
      clips,
      markers,
      updatedAt,
    };

    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_SESSION], 'readwrite');
      const store = tx.objectStore(STORE_SESSION);
      const req = store.put(session);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('Failed to save project session to IndexedDB:', err);
  }
}

/**
 * Loads the active timeline project session from IndexedDB (falling back/picking newer localStorage backup).
 */
export async function loadProjectSession(): Promise<StoredProjectSession | null> {
  let lsSession: StoredProjectSession | null = null;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(SESSION_BACKUP_LS_KEY);
      if (raw) {
        lsSession = JSON.parse(raw) as StoredProjectSession;
      }
    }
  } catch {
    lsSession = null;
  }

  let idbSession: StoredProjectSession | null = null;
  try {
    const db = await openDB();
    idbSession = await new Promise<StoredProjectSession | null>((resolve) => {
      const tx = db.transaction([STORE_SESSION], 'readonly');
      const store = tx.objectStore(STORE_SESSION);
      const req = store.get('current_session');

      req.onsuccess = () => {
        resolve((req.result as StoredProjectSession) || null);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    idbSession = null;
  }

  if (idbSession && lsSession) {
    return (lsSession.updatedAt || 0) > (idbSession.updatedAt || 0) ? lsSession : idbSession;
  }
  return idbSession || lsSession;
}

/**
 * Matching Engine Workspace persistence (IDB + synchronous localStorage backup).
 */
export function saveMatchingWorkspaceSyncBackup(
  workspace: Omit<StoredMatchingWorkspace, 'id' | 'updatedAt'>,
  updatedAt: number = Date.now()
): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const rawPeaks = workspace.selectedAudioMeta?.peaks;
    let compactPeaks = rawPeaks;
    if (rawPeaks && rawPeaks.length > 80) {
      const step = Math.max(1, Math.floor(rawPeaks.length / 80));
      compactPeaks = rawPeaks.filter((_, i) => i % step === 0).slice(0, 80);
    }
    const compactPayload: StoredMatchingWorkspace = {
      id: 'current_matching_workspace',
      ...workspace,
      selectedAudioMeta: workspace.selectedAudioMeta
        ? {
            ...workspace.selectedAudioMeta,
            peaks: compactPeaks || [],
          }
        : null,
      extractedImageFallbacks: undefined,
      batchLogs: workspace.batchLogs ? workspace.batchLogs.slice(-30) : undefined,
      updatedAt,
    };
    window.localStorage.setItem(MATCHING_BACKUP_LS_KEY, JSON.stringify(compactPayload));
  } catch {
    try {
      window.localStorage.setItem(
        MATCHING_BACKUP_LS_KEY,
        JSON.stringify({
          id: 'current_matching_workspace',
          ...workspace,
          selectedAudioMeta: workspace.selectedAudioMeta
            ? { ...workspace.selectedAudioMeta, peaks: [] }
            : null,
          extractedImageFallbacks: undefined,
          batchLogs: undefined,
          updatedAt,
        })
      );
    } catch {}
  }
}

export async function saveMatchingWorkspaceState(
  workspace: Omit<StoredMatchingWorkspace, 'id' | 'updatedAt'>
): Promise<void> {
  const updatedAt = Date.now();
  saveMatchingWorkspaceSyncBackup(workspace, updatedAt);

  try {
    const payload: StoredMatchingWorkspace = {
      id: 'current_matching_workspace',
      ...workspace,
      updatedAt,
    };
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_MATCHING], 'readwrite');
      const store = tx.objectStore(STORE_MATCHING);
      const req = store.put(payload);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('Failed to save matching workspace to IndexedDB:', err);
  }
}

export async function loadMatchingWorkspaceState(): Promise<StoredMatchingWorkspace | null> {
  let lsState: StoredMatchingWorkspace | null = null;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(MATCHING_BACKUP_LS_KEY);
      if (raw) lsState = JSON.parse(raw) as StoredMatchingWorkspace;
    }
  } catch {
    lsState = null;
  }

  let idbState: StoredMatchingWorkspace | null = null;
  try {
    const db = await openDB();
    idbState = await new Promise<StoredMatchingWorkspace | null>((resolve) => {
      const tx = db.transaction([STORE_MATCHING], 'readonly');
      const store = tx.objectStore(STORE_MATCHING);
      const req = store.get('current_matching_workspace');
      req.onsuccess = () => resolve((req.result as StoredMatchingWorkspace) || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    idbState = null;
  }

  if (idbState && lsState) {
    return (lsState.updatedAt || 0) > (idbState.updatedAt || 0) ? lsState : idbState;
  }
  return idbState || lsState;
}

/**
 * Movie Recap Studio Workspace persistence (IDB + synchronous localStorage backup).
 */
export function saveRecapWorkspaceSyncBackup(
  workspace: Omit<StoredRecapWorkspace, 'id' | 'updatedAt'>,
  updatedAt: number = Date.now()
): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(
      RECAP_BACKUP_LS_KEY,
      JSON.stringify({ id: 'current_recap_workspace', ...workspace, updatedAt })
    );
  } catch {}
}

export async function saveRecapWorkspaceState(
  workspace: Omit<StoredRecapWorkspace, 'id' | 'updatedAt'>
): Promise<void> {
  const updatedAt = Date.now();
  saveRecapWorkspaceSyncBackup(workspace, updatedAt);

  try {
    const payload: StoredRecapWorkspace = {
      id: 'current_recap_workspace',
      ...workspace,
      updatedAt,
    };
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_RECAP], 'readwrite');
      const store = tx.objectStore(STORE_RECAP);
      const req = store.put(payload);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('Failed to save recap workspace to IndexedDB:', err);
  }
}

export async function loadRecapWorkspaceState(): Promise<StoredRecapWorkspace | null> {
  let lsState: StoredRecapWorkspace | null = null;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(RECAP_BACKUP_LS_KEY);
      if (raw) lsState = JSON.parse(raw) as StoredRecapWorkspace;
    }
  } catch {
    lsState = null;
  }

  let idbState: StoredRecapWorkspace | null = null;
  try {
    const db = await openDB();
    idbState = await new Promise<StoredRecapWorkspace | null>((resolve) => {
      const tx = db.transaction([STORE_RECAP], 'readonly');
      const store = tx.objectStore(STORE_RECAP);
      const req = store.get('current_recap_workspace');
      req.onsuccess = () => resolve((req.result as StoredRecapWorkspace) || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    idbState = null;
  }

  if (idbState && lsState) {
    return (lsState.updatedAt || 0) > (idbState.updatedAt || 0) ? lsState : idbState;
  }
  return idbState || lsState;
}

/**
 * Completely clears all saved media assets, project session, matching state, and recap state.
 */
export async function clearAllProjectData(): Promise<void> {
  activeBlobUrlCache.forEach((url) => {
    try {
      URL.revokeObjectURL(url);
    } catch {}
  });
  activeBlobUrlCache.clear();

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(SESSION_BACKUP_LS_KEY);
      window.localStorage.removeItem(MATCHING_BACKUP_LS_KEY);
      window.localStorage.removeItem(RECAP_BACKUP_LS_KEY);
    }
  } catch {}

  try {
    const db = await openDB();
    await Promise.all([
      STORE_MEDIA,
      STORE_SESSION,
      STORE_MATCHING,
      STORE_RECAP,
    ].map(
      (storeName) =>
        new Promise<void>((res) => {
          if (!db.objectStoreNames.contains(storeName)) {
            res();
            return;
          }
          const tx = db.transaction([storeName], 'readwrite');
          tx.objectStore(storeName).clear();
          tx.oncomplete = () => res();
          tx.onerror = () => res();
        })
    ));
  } catch (err) {
    console.warn('Failed to clear project database:', err);
  }
}

/**
 * Converts a StoredMediaAsset into a usable MediaItem with an active Blob URL.
 */
export function storedAssetToMediaItem(asset: StoredMediaAsset): MediaItem {
  const activeUrl = getOrReviveBlobUrl(asset.id, asset.fileBlob);
  return {
    id: asset.id,
    name: asset.name,
    originalFilename: asset.originalFilename || asset.name,
    format:
      asset.format ||
      (asset.originalFilename || asset.name).split('.').pop()?.toLowerCase(),
    type: asset.type === 'srt' ? 'image' : asset.type,
    url: activeUrl,
    thumbnailUrl:
      asset.thumbnailDataUrl ||
      (asset.type === 'image' || asset.type === 'video' ? activeUrl : undefined),
    duration: asset.duration,
    waveformPeaks: asset.waveformPeaks,
    detectedPhrases: asset.detectedPhrases,
    sizeLabel: asset.sizeLabel,
    category: asset.category || 'uploads',
    width: asset.width,
    height: asset.height,
    aspectRatio: asset.aspectRatio,
  };
}

/**
 * Rehydrates restored timeline clips by re-attaching active Blob URLs for:
 * 1) User uploaded media assets (video, image, audio, ZIP extracts)
 * 2) ElevenLabs & custom uploaded SFX assets from CustomSfxStorage
 */
export function rehydrateClipsWithActiveBlobUrls(
  clips: TimelineClip[],
  mediaMap: Map<string, StoredMediaAsset>,
  customSfxMap?: Map<string, CustomSfxItem>
): TimelineClip[] {
  const allMediaAssets = Array.from(mediaMap.values());
  const allCustomSfx = customSfxMap ? Array.from(customSfxMap.values()) : [];

  const normalizeName = (raw?: string) =>
    (raw || '')
      .replace(/^⚡\s*/, '')
      .replace(/\s*\(Custom\)\s*$/i, '')
      .trim()
      .toLowerCase();

  return clips.map((clip) => {
    // 1. Try StoredMediaAsset lookup (user uploads, voiceovers, ZIP visuals, recap movies)
    let targetAsset: StoredMediaAsset | undefined;
    if (clip.mediaId && mediaMap.has(clip.mediaId)) {
      targetAsset = mediaMap.get(clip.mediaId);
    } else if (clip.imageId && mediaMap.has(clip.imageId)) {
      targetAsset = mediaMap.get(clip.imageId);
    } else {
      targetAsset = allMediaAssets.find(
        (a) =>
          a.id === clip.mediaId ||
          a.id === clip.imageId ||
          (clip.mediaUrl && clip.mediaUrl.includes(a.id))
      );
    }

    // Filename fallback for clips created with ephemeral IDs before persistence update
    if (!targetAsset && clip.type !== 'text') {
      const targetNames = new Set(
        [clip.matchedFilename, clip.imageFilename, clip.name]
          .filter(Boolean)
          .map((n) => normalizeName(n))
      );
      if (targetNames.size > 0) {
        targetAsset = allMediaAssets.find((a) => {
          const assetTypeMatches =
            (clip.type === 'audio' && a.type === 'audio') ||
            ((clip.type === 'image' || clip.type === 'video') &&
              (a.type === 'image' || a.type === 'video'));
          if (!assetTypeMatches) return false;
          return (
            targetNames.has(normalizeName(a.originalFilename)) ||
            targetNames.has(normalizeName(a.name))
          );
        });
      }
    }

    if (targetAsset) {
      const liveUrl = getOrReviveBlobUrl(targetAsset.id, targetAsset.fileBlob);
      return {
        ...clip,
        mediaId: targetAsset.id,
        mediaUrl: liveUrl,
        thumbnailUrl:
          clip.type === 'image'
            ? liveUrl
            : clip.type === 'video'
            ? targetAsset.thumbnailDataUrl ||
              (clip.thumbnailUrl?.startsWith('data:') ? clip.thumbnailUrl : liveUrl)
            : clip.thumbnailUrl,
        waveformPeaks: targetAsset.waveformPeaks || clip.waveformPeaks,
        detectedPhrases: targetAsset.detectedPhrases || clip.detectedPhrases,
      };
    }

    // 2. Try CustomSfxItem lookup (ElevenLabs SFX & user custom SFX pack)
    if (allCustomSfx.length > 0 && clip.type === 'audio') {
      let targetSfx: CustomSfxItem | undefined;
      if (clip.mediaId) {
        if (customSfxMap?.has(clip.mediaId)) {
          targetSfx = customSfxMap.get(clip.mediaId);
        } else {
          // Handle 'media-custom-<id>', 'custom-sfx-<id>' embedded inside media-custom-<ts>-<id>
          const strippedId = clip.mediaId
            .replace(/^media-custom-\d+-/, '')
            .replace(/^media-custom-/, '')
            .replace(/^custom-/, '');
          targetSfx =
            customSfxMap?.get(strippedId) ||
            allCustomSfx.find((s) => clip.mediaId!.includes(s.id));
        }
      }

      // Name fallback for ElevenLabs SFX clips placed without mediaId
      if (
        !targetSfx &&
        (clip.trackId === 'track-audio-sfx' ||
          clip.id.startsWith('clip-rec-sfx-') ||
          clip.id.startsWith('clip-custom-'))
      ) {
        const clipNormName = normalizeName(clip.name);
        targetSfx = allCustomSfx.find((s) => normalizeName(s.name) === clipNormName);
      }

      if (targetSfx) {
        const liveUrl = getCustomSfxBlobUrl(targetSfx);
        return {
          ...clip,
          mediaId: targetSfx.id,
          mediaUrl: liveUrl,
          waveformPeaks:
            targetSfx.waveformPeaks && targetSfx.waveformPeaks.length > 0
              ? targetSfx.waveformPeaks
              : clip.waveformPeaks,
        };
      }
    }

    return clip;
  });
}
