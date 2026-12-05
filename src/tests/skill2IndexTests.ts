import assert from 'node:assert/strict';
import {
  createClipIndexCacheKey,
  hashFile,
  indexClip,
  type ClipIndexCache,
} from '../utils/skill2/indexClips.ts';
import type { ClipAsset } from '../utils/skill2/types.ts';

async function runTests() {
  // 1. Deterministic SHA-256 hash & cache key
  const blobA = new Blob(['sample video bytes A'], { type: 'video/mp4' });
  const blobB = new Blob(['sample video bytes B'], { type: 'video/mp4' });

  const hashA1 = await hashFile(blobA);
  const hashA2 = await hashFile(blobA);
  const hashB = await hashFile(blobB);

  assert.equal(hashA1, hashA2);
  assert.notEqual(hashA1, hashB);
  assert.equal(hashA1.length, 64);
  assert.equal(createClipIndexCacheKey(hashA1), `skill2-clip-v1:${hashA1}`);

  // 2. Cache hit makes ZERO network calls and re-maps assetId cleanly
  const store = new Map<string, ClipAsset>();
  const mockCache: ClipIndexCache = {
    async get(key) {
      return store.get(key) ?? null;
    },
    async set(key, val) {
      store.set(key, val);
    },
  };

  let fetchCalls = 0;
  const cachedAsset: ClipAsset = {
    id: 'orig-asset',
    hash: hashA1,
    name: 'orig.mp4',
    durationSec: 5,
    hasAudio: false,
    isStill: false,
    realisticPeoplePlacesEvents: false,
    scenes: [
      {
        sceneId: 'orig-asset::scene_1',
        assetId: 'orig-asset',
        start: 0,
        end: 5,
        shotType: 'wide',
        subjects: ['sky'],
        actions: ['pan'],
        setting: 'outdoors',
        mood: 'calm',
        camera: 'pan',
        onScreenText: '',
        qualityFlags: ['none'],
        usable: true,
        summary: 'Cached wide shot.',
      },
    ],
  };
  await mockCache.set(createClipIndexCacheKey(hashA1), cachedAsset);

  const cacheHitResult = await indexClip(
    blobA,
    { assetId: 'new-asset-id', name: 'reused.mp4', hasAudio: false, isStill: false },
    {
      cache: mockCache,
      fetchFn: (async () => {
        fetchCalls++;
        throw new Error('Network should not be called on cache hit');
      }) as typeof fetch,
    }
  );
  assert.equal(cacheHitResult.cached, true);
  assert.equal(fetchCalls, 0);
  assert.equal(cacheHitResult.asset.id, 'new-asset-id');
  assert.equal(cacheHitResult.asset.scenes[0].sceneId, 'new-asset-id::scene_1');

  // 3. Still image path skips video frame extraction and sends 1 frame at t=0 with durationSec=5
  const stillBlob = new Blob(['fake png/jpeg image data'], { type: 'image/png' });
  let capturedBody: any = null;
  const stillResult = await indexClip(
    stillBlob,
    { assetId: 'still-1', name: 'diagram.png', hasAudio: true, isStill: true },
    {
      cache: mockCache,
      bearerToken: 'session-tok',
      encodeStillFrame: async () => 'STILL_JPEG_BASE64',
      extractVideoFrames: async () => {
        throw new Error('extractVideoFrames must not be called for stills');
      },
      fetchFn: (async (_url: RequestInfo | URL, init?: RequestInit) => {
        fetchCalls++;
        capturedBody = JSON.parse(String(init?.body || '{}'));
        return new Response(
          JSON.stringify({
            asset: {
              id: 'still-1',
              hash: capturedBody.hash,
              name: 'diagram.png',
              durationSec: 5,
              hasAudio: false,
              isStill: true,
              realisticPeoplePlacesEvents: false,
              scenes: [
                {
                  sceneId: 'still-1::scene_1',
                  assetId: 'still-1',
                  start: 0,
                  end: 5,
                  shotType: 'insert',
                  subjects: ['diagram'],
                  actions: [],
                  setting: 'slide',
                  mood: 'clean',
                  camera: 'static',
                  onScreenText: 'Overview',
                  qualityFlags: ['none'],
                  usable: true,
                  summary: 'Diagram slide.',
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }) as typeof fetch,
    }
  );

  assert.equal(stillResult.cached, false);
  assert.equal(fetchCalls, 1);
  assert.equal(capturedBody.isStill, true);
  assert.equal(capturedBody.hasAudio, false);
  assert.equal(capturedBody.durationSec, 5);
  assert.deepEqual(capturedBody.frames, [{ t: 0, jpegBase64: 'STILL_JPEG_BASE64' }]);

  console.log('ALL_SKILL2_INDEX_TESTS_PASSED');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
