import assert from 'node:assert/strict';
import express from 'express';
import { createServer } from 'node:http';
import { registerSkill2Routes, type MinimalGeminiClient } from '../server/skill2Routes.ts';

async function withTestServer(
  opts: Parameters<typeof registerSkill2Routes>[1],
  fn: (baseUrl: string) => Promise<void>
) {
  const app = express();
  app.use(express.json({ limit: '4mb' }));
  registerSkill2Routes(app, opts);
  const srv = createServer(app);
  await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const addr = srv.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    srv.close();
  }
}

async function runTests() {
  // 1. Refuse all requests (401) when SKILL2_OWNER_TOKEN is unset and no session exists
  await withTestServer(
    {
      ownerToken: '',
      getAiClient: () => ({
        models: { generateContent: async () => ({ text: '{}' }) },
      }),
    },
    async (base) => {
      const r1 = await fetch(`${base}/api/skill2/analyze-clip`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Skill2-Token': 'anything' },
        body: JSON.stringify({}),
      });
      assert.equal(r1.status, 401, 'analyze-clip must return 401 when ownerToken is unset');

      const r2 = await fetch(`${base}/api/skill2/match-lines`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(r2.status, 401, 'match-lines must return 401 when ownerToken is unset');
    }
  );

  // 2. analyze-clip: 401 without token, 400 bad body, 422 invalid model output, 200 valid, 429 rate limit
  {
    let mode: 'valid' | 'invalid' = 'valid';
    let callCount = 0;
    const fakeAi: MinimalGeminiClient = {
      models: {
        generateContent: async () => {
          callCount++;
          if (mode === 'invalid') {
            return {
              text: JSON.stringify({
                realisticPeoplePlacesEvents: false,
                scenes: [
                  {
                    start: 0,
                    end: 99, // Exceeds durationSec (5s)!
                    shotType: 'wide',
                    subjects: ['car'],
                    actions: ['driving'],
                    setting: 'road',
                    mood: 'calm',
                    camera: 'pan',
                    onScreenText: '',
                    qualityFlags: ['none'],
                    usable: true,
                    summary: 'Bad timestamp scene',
                  },
                ],
              }),
            };
          }
          return {
            text: JSON.stringify({
              realisticPeoplePlacesEvents: true,
              scenes: [
                {
                  start: 0,
                  end: 4.5,
                  shotType: 'wide',
                  subjects: ['city'],
                  actions: ['traffic'],
                  setting: 'downtown',
                  mood: 'tense',
                  camera: 'dolly',
                  onScreenText: '',
                  qualityFlags: ['none'],
                  usable: true,
                  summary: 'Wide city shot.',
                },
              ],
            }),
          };
        },
      },
    };

    await withTestServer(
      {
        ownerToken: 'secret-owner-token',
        getAiClient: () => fakeAi,
        maxAnalysesPerDay: 2,
      },
      async (base) => {
        // 401 without token
        const unauth = await fetch(`${base}/api/skill2/analyze-clip`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ assetId: 'a1' }),
        });
        assert.equal(unauth.status, 401);

        // 400 on bad body
        const badBody = await fetch(`${base}/api/skill2/analyze-clip`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Skill2-Token': 'secret-owner-token',
          },
          body: JSON.stringify({ assetId: '', durationSec: -2, frames: [] }),
        });
        assert.equal(badBody.status, 400);

        // 422 when model output violates duration even after retry
        mode = 'invalid';
        const prevCalls = callCount;
        const invalidRes = await fetch(`${base}/api/skill2/analyze-clip`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Skill2-Token': 'secret-owner-token',
          },
          body: JSON.stringify({
            assetId: 'clip-bad',
            hash: 'h1',
            durationSec: 5,
            hasAudio: false,
            isStill: false,
            frames: [{ t: 0, jpegBase64: 'AAAA' }],
          }),
        });
        assert.equal(invalidRes.status, 422);
        assert.equal(callCount - prevCalls, 2, 'Should retry once on invalid model output');

        // 200 on valid model output
        mode = 'valid';
        const okRes = await fetch(`${base}/api/skill2/analyze-clip`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Skill2-Token': 'secret-owner-token',
          },
          body: JSON.stringify({
            assetId: 'clip-ok',
            hash: 'h2',
            durationSec: 5,
            hasAudio: false,
            isStill: false,
            frames: [{ t: 0, jpegBase64: 'AAAA' }],
          }),
        });
        assert.equal(okRes.status, 200);
        const okJson = await okRes.json();
        assert.equal(okJson.asset.id, 'clip-ok');
        assert.equal(okJson.asset.scenes[0].end, 4.5);

        // 429 on exceeding daily cap (maxAnalysesPerDay = 2 already reached)
        const rateRes = await fetch(`${base}/api/skill2/analyze-clip`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Skill2-Token': 'secret-owner-token',
          },
          body: JSON.stringify({
            assetId: 'clip-over',
            hash: 'h3',
            durationSec: 5,
            hasAudio: false,
            isStill: false,
            frames: [{ t: 0, jpegBase64: 'AAAA' }],
          }),
        });
        assert.equal(rateRes.status, 429);
      }
    );
  }

  // 3. match-lines: drops unknown sceneId/lineId, clamps scores 0..1, enforces 401 & 400
  {
    const fakeAi: MinimalGeminiClient = {
      models: {
        generateContent: async () => ({
          text: JSON.stringify({
            matches: [
              {
                lineId: 'l1',
                candidates: [
                  { sceneId: 'unknown::scene_9', score: 0.99, reason: 'Hallucinated', confidence: 'high' },
                  { sceneId: 'c1::scene_1', score: 1.8, reason: 'Clamped high', confidence: 'high' },
                  { sceneId: 'c2::scene_1', score: -0.4, reason: 'Clamped low', confidence: 'low' },
                ],
              },
              {
                lineId: 'invented-line',
                candidates: [
                  { sceneId: 'c1::scene_1', score: 0.9, reason: 'Ignored line', confidence: 'high' },
                ],
              },
            ],
          }),
        }),
      },
    };

    await withTestServer(
      {
        ownerToken: 'match-secret',
        getAiClient: () => fakeAi,
      },
      async (base) => {
        const unauth = await fetch(`${base}/api/skill2/match-lines`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        assert.equal(unauth.status, 401);

        const badBody = await fetch(`${base}/api/skill2/match-lines`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Skill2-Token': 'match-secret',
          },
          body: JSON.stringify({ lines: [], scenes: [] }),
        });
        assert.equal(badBody.status, 400);

        const okRes = await fetch(`${base}/api/skill2/match-lines`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Skill2-Token': 'match-secret',
          },
          body: JSON.stringify({
            lines: [
              { id: 'l1', text: 'Skyline sunrise' },
              { id: 'l2', text: 'Quiet hallway' },
            ],
            scenes: [
              {
                sceneId: 'c1::scene_1',
                assetId: 'c1',
                summary: 'Skyline',
                shotType: 'wide',
                subjects: ['city'],
                actions: ['pan'],
                setting: 'city',
                mood: 'bright',
              },
              {
                sceneId: 'c2::scene_1',
                assetId: 'c2',
                summary: 'Street',
                shotType: 'medium',
                subjects: ['road'],
                actions: ['walk'],
                setting: 'street',
                mood: 'dark',
              },
            ],
          }),
        });
        assert.equal(okRes.status, 200);
        const data = await okRes.json();
        assert.equal(data.matches.length, 2, 'Must only include requested lines');
        const l1 = data.matches.find((m: any) => m.lineId === 'l1');
        assert.equal(l1.candidates.length, 2, 'Unknown sceneId must be dropped');
        assert.equal(l1.candidates[0].sceneId, 'c1::scene_1');
        assert.equal(l1.candidates[0].score, 1, 'Score > 1 must be clamped to 1');
        assert.equal(l1.candidates[1].score, 0, 'Score < 0 must be clamped to 0');

        const l2 = data.matches.find((m: any) => m.lineId === 'l2');
        assert.deepEqual(l2.candidates, [], 'Line with no candidates returns empty array');
      }
    );
  }

  console.log('ALL_SKILL2_ENDPOINT_TESTS_PASSED');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
