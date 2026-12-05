import crypto from 'node:crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { z } from 'zod';
import { validateAnalysis } from '../utils/skill2/analysis.ts';
import type { LineMatches, MatchConfidence } from '../utils/skill2/types.ts';

const MAX_ANALYZE_BODY_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_MATCH_BODY_BYTES = 1 * 1024 * 1024; // 1 MB
const MAX_FRAME_BINARY_BYTES = 300 * 1024; // 300 KB per JPEG frame
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_SESSIONS = 100;

export interface MinimalGeminiClient {
  models: {
    generateContent: (
      params: Parameters<GoogleGenAI['models']['generateContent']>[0]
    ) => Promise<{ text?: string }>;
  };
}

export interface Skill2RoutesDeps {
  ownerToken?: string;
  getAiClient?: () => MinimalGeminiClient | null;
  maxAnalysesPerDay?: number;
  maxMatchCallsPerDay?: number;
}

function getUtcDayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function resolveEnvOwnerToken(): string {
  const raw = (process.env.SKILL2_OWNER_TOKEN || '').trim();
  if (!raw || raw === 'MY_SKILL2_OWNER_TOKEN' || raw.startsWith('MY_')) {
    return '';
  }
  return raw;
}

function getDefaultGeminiApiKey(): string | null {
  const candidates = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.API_KEY,
  ];
  for (const raw of candidates) {
    const trimmed = (raw || '').trim();
    if (trimmed && trimmed !== 'MY_GEMINI_API_KEY' && !trimmed.startsWith('MY_')) {
      return trimmed;
    }
  }
  return null;
}

function defaultAiClientFactory(): MinimalGeminiClient | null {
  const apiKey = getDefaultGeminiApiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function timingSafeMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) {
    crypto.timingSafeEqual(b, b);
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

function stripJsonCodeFences(rawText: string): string {
  return rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

function base64ByteLength(b64: string): number {
  const clean = b64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
}

const analyzeClipBodySchema = z.object({
  assetId: z.string().trim().min(1, 'assetId is required').max(80, 'assetId max 80 chars'),
  hash: z.string().trim().min(1, 'hash is required').max(128),
  name: z.string().trim().max(180).optional(),
  durationSec: z.number().finite().gt(0, 'durationSec must be > 0').lte(600, 'durationSec max 600s'),
  hasAudio: z.boolean(),
  isStill: z.boolean(),
  width: z.number().int().positive().max(8192).optional(),
  height: z.number().int().positive().max(8192).optional(),
  frames: z
    .array(
      z.object({
        t: z.number().finite().min(0).max(600),
        jpegBase64: z.string().min(1, 'frame jpegBase64 cannot be empty'),
      })
    )
    .min(1, 'At least 1 frame is required')
    .max(120, 'Maximum 120 frames per clip'),
});

const matchLinesBodySchema = z.object({
  lines: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(120),
        text: z.string().trim().min(1).max(2000),
      })
    )
    .min(1, 'At least 1 line is required')
    .max(40, 'Maximum 40 lines per match call'),
  scenes: z
    .array(
      z.object({
        sceneId: z.string().trim().min(1).max(160),
        assetId: z.string().trim().min(1).max(80),
        summary: z.string().trim().min(1).max(600),
        shotType: z.string().trim().min(1).max(40),
        subjects: z.array(z.string().max(120)).max(30),
        actions: z.array(z.string().max(120)).max(30),
        setting: z.string().max(240),
        mood: z.string().max(120),
      })
    )
    .min(1, 'At least 1 scene is required')
    .max(400, 'Maximum 400 scenes per match call'),
});

const geminiMatchResponseSchema = z.object({
  matches: z
    .array(
      z.object({
        lineId: z.string(),
        candidates: z
          .array(
            z.object({
              sceneId: z.string(),
              score: z.number().finite(),
              reason: z.string().max(400),
              confidence: z.enum(['high', 'medium', 'low']),
            })
          )
          .max(12),
      })
    )
    .max(60),
});

export function createSkill2Router(deps: Skill2RoutesDeps = {}) {
  const resolveOwnerToken = () =>
    deps.ownerToken !== undefined ? deps.ownerToken.trim() : resolveEnvOwnerToken();

  const resolveAiClient = () =>
    deps.getAiClient ? deps.getAiClient() : defaultAiClientFactory();

  const maxAnalysesPerDay = Math.max(
    1,
    deps.maxAnalysesPerDay ??
      (Number(process.env.SKILL2_MAX_ANALYSES_PER_DAY) || 200)
  );
  const maxMatchCallsPerDay = Math.max(
    1,
    deps.maxMatchCallsPerDay ??
      (Number(process.env.SKILL2_MAX_MATCH_CALLS_PER_DAY) || 500)
  );

  // Process-local in-memory UTC-day rate counters (acceptable for single-instance deployment)
  let analyzeUsage = { day: getUtcDayKey(), count: 0 };
  let matchUsage = { day: getUtcDayKey(), count: 0 };

  // Process-local first-run scrypt passcode store when SKILL2_OWNER_TOKEN is unset in env
  let claimedPasscode: { saltHex: string; hashHex: string } | null = null;
  const activeSessions = new Map<string, number>();

  const pruneSessions = () => {
    const now = Date.now();
    for (const [tok, exp] of activeSessions.entries()) {
      if (exp <= now) activeSessions.delete(tok);
    }
    while (activeSessions.size >= MAX_SESSIONS) {
      const oldest = activeSessions.keys().next().value;
      if (!oldest) break;
      activeSessions.delete(oldest);
    }
  };

  const issueSessionToken = (): string => {
    pruneSessions();
    const token = crypto.randomBytes(32).toString('hex');
    activeSessions.set(token, Date.now() + SESSION_TTL_MS);
    return token;
  };

  const isAuthorizedRequest = (req: Request): boolean => {
    const envToken = resolveOwnerToken();

    // 1. Check X-Skill2-Token header strictly against SKILL2_OWNER_TOKEN
    const headerRaw = req.headers['x-skill2-token'];
    const headerToken = (Array.isArray(headerRaw) ? headerRaw[0] : headerRaw || '').trim();
    if (envToken && headerToken && timingSafeMatch(headerToken, envToken)) {
      return true;
    }

    // 2. Check Authorization: Bearer <sessionToken> issued after verifying passcode/owner token
    const authHeader = (req.headers.authorization || '').trim();
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (match) {
      const bearer = match[1].trim();
      const exp = activeSessions.get(bearer);
      if (exp && exp > Date.now()) {
        return true;
      }
      if (exp) activeSessions.delete(bearer);
    }

    return false;
  };

  const requireSkill2Auth = (req: Request, res: Response, next: NextFunction) => {
    if (!isAuthorizedRequest(req)) {
      res.status(401).json({
        error: 'Unauthorized: valid X-Skill2-Token or Creator session token is required.',
      });
      return;
    }
    next();
  };

  const handleAuthStatus = (req: Request, res: Response) => {
    const envToken = resolveOwnerToken();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      configuredByEnv: Boolean(envToken),
      hasClaimedPasscode: Boolean(claimedPasscode),
      authenticated: isAuthorizedRequest(req),
    });
  };

  const handleAuthSetup = (req: Request, res: Response) => {
    const envToken = resolveOwnerToken();
    if (envToken) {
      res.status(409).json({
        error: 'Owner token is already configured in server secrets; unlock using that passcode.',
      });
      return;
    }
    if (claimedPasscode) {
      res.status(409).json({
        error: 'Creator passcode has already been claimed. Please sign in with it.',
      });
      return;
    }
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (passcode.length < 6 || passcode.length > 128) {
      res.status(400).json({ error: 'Passcode must be between 6 and 128 characters.' });
      return;
    }
    const saltHex = crypto.randomBytes(16).toString('hex');
    const hashHex = crypto.scryptSync(passcode, saltHex, 64).toString('hex');
    claimedPasscode = { saltHex, hashHex };
    const sessionToken = issueSessionToken();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ sessionToken, expiresInMs: SESSION_TTL_MS });
  };

  const handleAuthLogin = (req: Request, res: Response) => {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (!passcode) {
      res.status(400).json({ error: 'Passcode is required.' });
      return;
    }

    const envToken = resolveOwnerToken();
    if (envToken) {
      if (!timingSafeMatch(passcode, envToken)) {
        res.status(401).json({ error: 'Invalid passcode / owner token.' });
        return;
      }
      const sessionToken = issueSessionToken();
      res.setHeader('Cache-Control', 'no-store');
      res.json({ sessionToken, expiresInMs: SESSION_TTL_MS });
      return;
    }

    if (!claimedPasscode) {
      res.status(400).json({ error: 'No creator passcode configured yet. Set one first.' });
      return;
    }

    const candidateHash = crypto.scryptSync(passcode, claimedPasscode.saltHex, 64).toString('hex');
    if (!timingSafeMatch(candidateHash, claimedPasscode.hashHex)) {
      res.status(401).json({ error: 'Invalid creator passcode.' });
      return;
    }

    const sessionToken = issueSessionToken();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ sessionToken, expiresInMs: SESSION_TTL_MS });
  };

  const callWithModelFallback = async (
    ai: MinimalGeminiClient,
    buildRequest: (model: string) => {
      contents: Parameters<GoogleGenAI['models']['generateContent']>[0]['contents'];
      config: NonNullable<Parameters<GoogleGenAI['models']['generateContent']>[0]['config']>;
    }
  ): Promise<string> => {
    const plans = [
      { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW },
      { model: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL },
    ];
    let lastError: unknown;
    for (const plan of plans) {
      try {
        const reqCfg = buildRequest(plan.model);
        const response = await ai.models.generateContent({
          model: plan.model,
          contents: reqCfg.contents,
          config: {
            ...reqCfg.config,
            thinkingConfig: { thinkingLevel: plan.thinkingLevel },
          },
        });
        return response.text ?? '';
      } catch (err) {
        lastError = err;
      }
    }
    throw lastError instanceof Error ? lastError : new Error('Gemini request failed');
  };

  const handleAnalyzeClip = async (req: Request, res: Response) => {
    try {
      const approxBytes = Buffer.byteLength(JSON.stringify(req.body ?? {}), 'utf8');
      if (approxBytes > MAX_ANALYZE_BODY_BYTES) {
        res.status(413).json({ error: 'Request payload exceeds 2 MB limit.' });
        return;
      }

      const parsedBody = analyzeClipBodySchema.safeParse(req.body);
      if (!parsedBody.success) {
        res.status(400).json({
          error: 'Invalid request body.',
          fieldErrors: parsedBody.error.flatten().fieldErrors,
        });
        return;
      }

      const body = parsedBody.data;
      for (let i = 0; i < body.frames.length; i++) {
        if (base64ByteLength(body.frames[i].jpegBase64) > MAX_FRAME_BINARY_BYTES) {
          res.status(400).json({
            error: `frames[${i}] exceeds 300 KB limit.`,
          });
          return;
        }
      }

      const today = getUtcDayKey();
      if (analyzeUsage.day !== today) {
        analyzeUsage = { day: today, count: 0 };
      }
      if (analyzeUsage.count >= maxAnalysesPerDay) {
        res.status(429).json({
          error: `Daily Skill 2 clip analysis limit (${maxAnalysesPerDay}) reached.`,
        });
        return;
      }

      const ai = resolveAiClient();
      if (!ai) {
        res.status(500).json({
          error: 'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.',
        });
        return;
      }

      analyzeUsage.count += 1;

      const basePrompt = [
        `Analyze this ${body.isStill ? 'still image' : 'video clip'} (id="${body.assetId}", duration=${body.durationSec}s, hasAudio=${body.hasAudio}, isStill=${body.isStill}).`,
        `Sampled timestamps (seconds): ${body.frames.map((f) => f.t.toFixed(2)).join(', ')}.`,
        'Describe each distinct shot with its start and end time in seconds (strictly inside [0, durationSec], non-overlapping, ascending), shotType (wide|medium|close|insert|other), subjects, actions, setting, mood, camera motion (static|pan|dolly|handheld|zoom), any onScreenText, qualityFlags (blur|dark|shake|artifact|none), usable (boolean for a documentary video), a one-sentence summary, and realisticPeoplePlacesEvents (boolean: true if footage looks like real people, real altered places, or photorealistic scenes viewers might think are real).',
        'Do not invent content that is not visible in the frames.',
        body.isStill
          ? `Because isStill=true, return exactly 1 scene covering start=0 to end=${body.durationSec}.`
          : '',
      ]
        .filter(Boolean)
        .join('\n');

      const frameParts = body.frames.map((f) => ({
        inlineData: {
          mimeType: 'image/jpeg',
          data: f.jpegBase64.replace(/^data:[^;]+;base64,/, ''),
        },
      }));

      const analysisSchema = {
        type: Type.OBJECT,
        properties: {
          realisticPeoplePlacesEvents: { type: Type.BOOLEAN },
          scenes: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                start: { type: Type.NUMBER },
                end: { type: Type.NUMBER },
                shotType: { type: Type.STRING },
                subjects: { type: Type.ARRAY, items: { type: Type.STRING } },
                actions: { type: Type.ARRAY, items: { type: Type.STRING } },
                setting: { type: Type.STRING },
                mood: { type: Type.STRING },
                camera: { type: Type.STRING },
                onScreenText: { type: Type.STRING },
                qualityFlags: { type: Type.ARRAY, items: { type: Type.STRING } },
                usable: { type: Type.BOOLEAN },
                summary: { type: Type.STRING },
              },
              required: [
                'start',
                'end',
                'shotType',
                'subjects',
                'actions',
                'setting',
                'mood',
                'camera',
                'onScreenText',
                'qualityFlags',
                'usable',
                'summary',
              ],
            },
          },
        },
        required: ['realisticPeoplePlacesEvents', 'scenes'],
      };

      let validationErrors: string[] = [];
      for (let attempt = 0; attempt < 2; attempt++) {
        const retryInstruction =
          attempt === 0
            ? basePrompt
            : `${basePrompt}\n\nPREVIOUS OUTPUT FAILED VALIDATION WITH THESE ERRORS — FIX THEM STRICTLY:\n${validationErrors.join('\n')}`;

        const rawText = await callWithModelFallback(ai, () => ({
          contents: {
            parts: [...frameParts, { text: retryInstruction }],
          },
          config: {
            responseMimeType: 'application/json',
            responseSchema: analysisSchema,
          },
        }));

        let parsedJson: unknown;
        try {
          parsedJson = JSON.parse(stripJsonCodeFences(rawText || '{}'));
        } catch {
          validationErrors = ['Model returned invalid JSON.'];
          continue;
        }

        const checked = validateAnalysis(parsedJson, {
          assetId: body.assetId,
          hash: body.hash,
          durationSec: body.durationSec,
          hasAudio: body.hasAudio,
          isStill: body.isStill,
          name: body.name,
          width: body.width,
          height: body.height,
        });

        if (checked.ok) {
          res.json({ asset: checked.asset });
          return;
        }
        validationErrors = checked.errors;
      }

      res.status(422).json({
        error: 'Clip analysis output failed strict validation.',
        errors: validationErrors,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to analyze clip.';
      const status = /429|RESOURCE_EXHAUSTED/i.test(msg) ? 429 : 500;
      res.status(status).json({ error: msg });
    }
  };

  const handleMatchLines = async (req: Request, res: Response) => {
    try {
      const approxBytes = Buffer.byteLength(JSON.stringify(req.body ?? {}), 'utf8');
      if (approxBytes > MAX_MATCH_BODY_BYTES) {
        res.status(413).json({ error: 'Request payload exceeds 1 MB limit.' });
        return;
      }

      const parsedBody = matchLinesBodySchema.safeParse(req.body);
      if (!parsedBody.success) {
        res.status(400).json({
          error: 'Invalid request body.',
          fieldErrors: parsedBody.error.flatten().fieldErrors,
        });
        return;
      }

      const body = parsedBody.data;
      const today = getUtcDayKey();
      if (matchUsage.day !== today) {
        matchUsage = { day: today, count: 0 };
      }
      if (matchUsage.count >= maxMatchCallsPerDay) {
        res.status(429).json({
          error: `Daily Skill 2 line-matching limit (${maxMatchCallsPerDay}) reached.`,
        });
        return;
      }

      const ai = resolveAiClient();
      if (!ai) {
        res.status(500).json({
          error: 'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.',
        });
        return;
      }

      matchUsage.count += 1;

      const validLineIds = new Set(body.lines.map((l) => l.id));
      const validSceneIds = new Set(body.scenes.map((s) => s.sceneId));

      const promptText = [
        'You are a documentary video editor matching voiceover narration lines to indexed visual scenes.',
        'For EACH voiceover line, select up to 5 candidate scenes ranked best-first using ONLY the sceneIds provided below.',
        'For each candidate, return sceneId, score (0 to 1), one-sentence reason citing the scene summary/subjects/setting, and confidence (high | medium | low).',
        'Do NOT invent sceneIds or lineIds. Do NOT output timestamps.',
        '',
        `Voiceover lines:\n${JSON.stringify(body.lines)}`,
        '',
        `Indexed visual scenes:\n${JSON.stringify(body.scenes)}`,
      ].join('\n');

      const matchSchema = {
        type: Type.OBJECT,
        properties: {
          matches: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                lineId: { type: Type.STRING },
                candidates: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      sceneId: { type: Type.STRING },
                      score: { type: Type.NUMBER },
                      reason: { type: Type.STRING },
                      confidence: { type: Type.STRING },
                    },
                    required: ['sceneId', 'score', 'reason', 'confidence'],
                  },
                },
              },
              required: ['lineId', 'candidates'],
            },
          },
        },
        required: ['matches'],
      };

      const rawText = await callWithModelFallback(ai, () => ({
        contents: promptText,
        config: {
          responseMimeType: 'application/json',
          responseSchema: matchSchema,
        },
      }));

      let rawParsed: unknown;
      try {
        rawParsed = JSON.parse(stripJsonCodeFences(rawText || '{"matches":[]}'));
      } catch {
        res.status(422).json({ error: 'Model returned invalid JSON for line matches.' });
        return;
      }

      const checked = geminiMatchResponseSchema.safeParse(rawParsed);
      if (!checked.success) {
        res.status(422).json({
          error: 'Model match output failed schema validation.',
          errors: checked.error.flatten().fieldErrors,
        });
        return;
      }

      const byLineId = new Map<string, LineMatches['candidates']>();
      for (const entry of checked.data.matches) {
        if (!validLineIds.has(entry.lineId)) continue;
        const cleanCandidates = entry.candidates
          .filter((c) => validSceneIds.has(c.sceneId))
          .slice(0, 5)
          .map((c) => ({
            sceneId: c.sceneId,
            score: Math.max(0, Math.min(1, Number(c.score))),
            reason: c.reason.trim() || 'Visual match',
            confidence: c.confidence as MatchConfidence,
          }))
          .sort((a, b) => b.score - a.score);
        byLineId.set(entry.lineId, cleanCandidates);
      }

      const finalMatches: LineMatches[] = body.lines.map((line) => ({
        lineId: line.id,
        candidates: byLineId.get(line.id) ?? [],
      }));

      res.json({ matches: finalMatches });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to match lines.';
      const status = /429|RESOURCE_EXHAUSTED/i.test(msg) ? 429 : 500;
      res.status(status).json({ error: msg });
    }
  };

  return {
    handleAuthStatus,
    handleAuthSetup,
    handleAuthLogin,
    requireSkill2Auth,
    handleAnalyzeClip,
    handleMatchLines,
  };
}

export function registerSkill2Routes(app: Express, deps: Skill2RoutesDeps = {}) {
  const handlers = createSkill2Router(deps);

  app.get('/api/skill2/auth/status', handlers.handleAuthStatus);
  app.post('/api/skill2/auth/setup', handlers.handleAuthSetup);
  app.post('/api/skill2/auth/login', handlers.handleAuthLogin);

  app.post('/api/skill2/analyze-clip', handlers.requireSkill2Auth, handlers.handleAnalyzeClip);
  app.post('/api/skill2/match-lines', handlers.requireSkill2Auth, handlers.handleMatchLines);

  return handlers;
}
