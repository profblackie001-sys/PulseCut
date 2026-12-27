import 'dotenv/config';
import express from 'express';
import { createServer as createHttpServer } from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { registerMcpRoutes } from './src/server/mcpServer.ts';
import { registerSkill2Routes } from './src/server/skill2Routes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function getConfiguredGeminiApiKey(): string | null {
  const candidates = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.API_KEY,
  ];
  for (const raw of candidates) {
    const trimmed = (raw || '').trim();
    if (
      trimmed &&
      trimmed !== 'MY_GEMINI_API_KEY' &&
      !trimmed.startsWith('MY_')
    ) {
      return trimmed;
    }
  }
  return null;
}

function getGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

/**
 * Instant (<2ms) context-aware Co-Editor brain used when GEMINI_API_KEY is not configured
 * or when the upstream API is unreachable, so the chat never hangs on "Thinking..." or gives generic replies.
 */
function buildInstantCoEditorReply(
  message: string,
  statusCardText: string,
  stats: {
    totalDuration?: number;
    visualClips?: number;
    voiceoverDuration?: number;
    hasMusic?: boolean;
    hasSfx?: boolean;
    sfxClipCount?: number;
    sfxVolumePct?: number;
    scriptBeats?: string[];
  } = {}
): string {
  const lower = message.trim().toLowerCase();
  const dur = (stats.totalDuration ?? 0).toFixed(1);
  const visCount = stats.visualClips ?? 0;
  const sfxCount = stats.sfxClipCount ?? 0;
  const sfxVol = stats.sfxVolumePct ?? 75;
  const hasMusic = Boolean(stats.hasMusic);
  const hasSfx = Boolean(stats.hasSfx);
  const beats = stats.scriptBeats || [];

  // 1. Casual greetings ("yo chart", "yo", "hey", "sup", "what's up", "hello")
  if (
    /^(yo(\s+cha?r?t)?|hey(\s+there)?|hi(\s+there)?|hello|sup|what'?s\s+up|wassup|howdy|good\s+(morning|afternoon|evening))[!.?]*$/i.test(
      lower
    )
  ) {
    if (visCount > 0) {
      return `Yo! Your timeline is loaded with **${visCount} visual scenes** (${dur}s total)${
        hasSfx ? ` and **${sfxCount} SFX cues** at **${sfxVol}%** volume` : ' (no SFX placed yet)'
      }. What do you want to tweak next? ${
        hasSfx ? '[ACTION:sfx_volume_up]' : '[ACTION:sfx_full_video]'
      }`;
    }
    return `Yo! Your timeline is currently empty (\`0.0s\`, \`0 visual clips\`). Drop your audio, SRT, and images into the Assembler or open Skill 1 to build your cut! [ACTION:skill1]`;
  }

  // 2. Questions about timeline status / what's loaded
  if (
    /\b(what'?s\s+on|status|summary|my\s+timeline|how\s+many\s+scenes|what\s+do\s+i\s+have)\b/i.test(
      lower
    )
  ) {
    return `Here is your current timeline snapshot:\n${statusCardText}\n\nWant me to generate scene sound effects or tighten up the pacing? ${
      hasSfx ? '[ACTION:sfx_volume_up]' : '[ACTION:sfx_full_video]'
    }`;
  }

  // 3. Volume / audio level questions or requests
  if (/\b(volume|louder|quieter|softer|too\s+low|too\s+quiet|too\s+loud|hear)\b/i.test(lower)) {
    if (/lower|down|quiet|soft|reduce|decrease|too\s+loud/i.test(lower)) {
      if (!hasSfx && !hasMusic && !stats.voiceoverDuration) {
        return `You don't have any audio or SFX tracks on the timeline yet (\`hasMusic: no\`, \`hasSfx: no\`). Want to add background music with auto-ducking or generate scene SFX first? [ACTION:music]`;
      }
      return `Got it — your SFX track currently has **${sfxCount} clips** at **${sfxVol}%** volume. Click below to lower the SFX mix by 25%: [ACTION:sfx_volume_down]`;
    }
    if (!hasSfx) {
      return `You don't have any sound effects on your SFX track yet (\`hasSfx: no\`). Click below to scan your ${visCount} scenes and generate ElevenLabs SFX across the full video! [ACTION:sfx_full_video]`;
    }
    return `Your **${sfxCount} SFX clips** are currently sitting at **${sfxVol}%** volume. Click below to boost the SFX track volume (+35% with auto voiceover ducking): [ACTION:sfx_volume_up]`;
  }

  // 4. Music / BGM remarks
  if (/\b(music|bgm|soundtrack|beat|song)\b/i.test(lower)) {
    if (/remove|delete|clear|no\s+music|stop/i.test(lower)) {
      return hasMusic
        ? `I can strip the background music track right off your timeline so only your voiceover and SFX play. [ACTION:clear_bgm]`
        : `Your BGM track is already clear (\`hasMusic: no\`) — only your voiceover and SFX are active.`;
    }
    return `Right now \`hasMusic\` is \`${hasMusic ? 'yes' : 'no'}\`. Want me to drop in a background music track with automatic voiceover ducking? [ACTION:music]`;
  }

  // 5. Sound effects / SFX remarks
  if (/\b(sfx|sound\s*effects?|foley|sounds)\b/i.test(lower)) {
    if (/remove|delete|clear/i.test(lower)) {
      return `Click below to clear all **${sfxCount} SFX clips** from your SFX track: [ACTION:clear_sfx]`;
    }
    return `Your timeline has **${visCount} scenes** (${dur}s) and **${sfxCount} SFX clips** (\`hasSfx: ${
      hasSfx ? 'yes' : 'no'
    }\`). Click below to scan ~80% of your scenes and generate fresh studio foley via ElevenLabs: [ACTION:sfx_full_video]`;
  }

  // 6. Scene-specific questions
  if (/\b(scene|scenes|script|beat|beats|first|last)\b/i.test(lower) && beats.length > 0) {
    const previewBeats = beats.slice(0, 5).join('\n• ');
    return `You have **${visCount} visual clips** spanning **${dur}s**. Here are the opening scene beats on your timeline:\n• ${previewBeats}\n\nWant me to add ElevenLabs sound effects across these scenes or apply Ken Burns motion? [ACTION:sfx_full_video]`;
  }

  // 7. Pauses / pacing / captions / color / motion
  if (/\b(pause|pauses|silence|gap|gaps|tight|pacing|slow)\b/i.test(lower)) {
    return `I can run the Silence Detector across your **${visCount} clips** (${dur}s) and ripple-cut any dead air automatically. [ACTION:remove_pauses]`;
  }
  if (/\b(caption|captions|subtitle|subtitles|text)\b/i.test(lower)) {
    return `I can generate synchronized timed captions across your **${dur}s** timeline and cycle typography styles. [ACTION:captions]`;
  }
  if (/\b(color|grade|grading|contrast|look)\b/i.test(lower)) {
    return `I can apply a cinema contrast & saturation color boost across all **${visCount} visual clips**. [ACTION:color]`;
  }

  // 8. Conversational default grounded in the live 6-line status card
  if (visCount > 0) {
    return `You've got **${visCount} visual clips** (${dur}s total), voiceover (${(
      stats.voiceoverDuration ?? 0
    ).toFixed(1)}s), \`hasMusic: ${hasMusic ? 'yes' : 'no'}\`, and \`hasSfx: ${
      hasSfx ? `yes (${sfxCount} clips @ ${sfxVol}%)` : 'no'
    }\`. Tell me if you want to boost SFX volume, generate scene foley, remove pauses, or add captions! ${
      hasSfx ? '[ACTION:sfx_volume_up]' : '[ACTION:sfx_full_video]'
    }`;
  }

  return `Your timeline is currently at \`0.0s\` with \`0 visual clips\`. Open Skill 1 below to drop in your voiceover, SRT subtitles, and images, or ask me anything about editing! [ACTION:skill1]`;
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '10mb' }));

  // 0. Remote MCP (Model Context Protocol) Streamable HTTP server (/mcp + /api/mcp/projects/*)
  registerMcpRoutes(app);

  // 0b. Skill 2 Long-Form Voiceover-Driven Assembly protected Gemini routes
  registerSkill2Routes(app);

  // Track keys that have returned quota_exceeded so subsequent requests immediately use the next active key
  const quotaExhaustedKeys = new Set<string>();

  function getElevenLabsApiKeys(): string[] {
    const keys: string[] = [];
    const seen = new Set<string>();

    const addKey = (val?: string) => {
      if (!val) return;
      // Support single key or comma/newline/semicolon separated list of keys in one variable
      const parts = val.split(/[,;\n\r]+/);
      for (const rawPart of parts) {
        const trimmed = rawPart.trim().replace(/^["']+|["']+$/g, '').trim();
        if (
          trimmed &&
          !trimmed.startsWith('MY_') &&
          trimmed !== 'YOUR_API_KEY' &&
          !seen.has(trimmed)
        ) {
          seen.add(trimmed);
          keys.push(trimmed);
        }
      }
    };

    // Primary & backup key slots
    addKey(process.env.ELEVENLABS_API_KEY);
    addKey(process.env.ELEVENLABS_API_KEY_2);
    addKey(process.env.ELEVENLABS_API_KEY_3);
    addKey(process.env.ELEVENLABS_API_KEY_4);
    addKey(process.env.ELEVENLABS_API_KEY_5);
    addKey(process.env.ELEVEN_LABS_API_KEY);
    addKey(process.env.XI_API_KEY);

    // Any other custom secret key name containing "ELEVEN"
    for (const [envName, envVal] of Object.entries(process.env)) {
      if (/eleven/i.test(envName)) {
        addKey(envVal);
      }
    }

    // Put active (non-exhausted) keys first so we don't waste a round-trip on a 0-credit key for every cue
    const activeKeys = keys.filter((k) => !quotaExhaustedKeys.has(k));
    const exhausted = keys.filter((k) => quotaExhaustedKeys.has(k));
    return [...activeKeys, ...exhausted];
  }

  // 1. Check ElevenLabs configuration status
  app.get('/api/elevenlabs/status', (_req, res) => {
    const keys = getElevenLabsApiKeys();
    res.json({
      configured: keys.length > 0,
      keyCount: keys.length,
      activeKeyCount: keys.filter((k) => !quotaExhaustedKeys.has(k)).length,
    });
  });

  // 2. ElevenLabs On-Demand Text-to-Sound-Effects Generation Endpoint
  app.post('/api/elevenlabs/sfx', async (req, res) => {
    try {
      const apiKeys = getElevenLabsApiKeys();
      if (apiKeys.length === 0) {
        res.status(400).json({
          error:
            'ELEVENLABS_API_KEY is not configured yet. Add ELEVENLABS_API_KEY, ELEVENLABS_API_KEY_2, or ELEVENLABS_API_KEY_3 in the Settings > Secrets panel to enable live ElevenLabs MP3 generation.',
          code: 'MISSING_ELEVENLABS_KEY',
        });
        return;
      }

      const { text, duration_seconds, prompt_influence } = req.body || {};
      if (!text || typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'Sound effect prompt text is required.' });
        return;
      }

      const clampedDuration =
        typeof duration_seconds === 'number' && Number.isFinite(duration_seconds)
          ? Math.max(0.5, Math.min(22, Number(duration_seconds.toFixed(1))))
          : 2.0;

      const bodyPayload: Record<string, unknown> = {
        text: text.trim(),
        duration_seconds: clampedDuration,
        prompt_influence:
          typeof prompt_influence === 'number' && Number.isFinite(prompt_influence)
            ? Math.max(0.1, Math.min(1.0, prompt_influence))
            : 0.45,
      };

      let lastStatus = 500;
      let lastErrorText = '';
      let successResponse: Response | null = null;

      for (const apiKey of apiKeys) {
        for (let attempt = 0; attempt < 2; attempt++) {
          let elevenResponse: Response;
          try {
            elevenResponse = await fetch(
              'https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128',
              {
                method: 'POST',
                headers: {
                  'xi-api-key': apiKey,
                  'Content-Type': 'application/json',
                  Accept: 'audio/mpeg',
                },
                body: JSON.stringify(bodyPayload),
                signal: AbortSignal.timeout(20000),
              }
            );
          } catch (fetchErr: any) {
            lastStatus = 504;
            lastErrorText = fetchErr?.message || 'ElevenLabs request timed out';
            if (attempt < 1) {
              await new Promise((r) => setTimeout(r, 900));
              continue;
            }
            break;
          }

          if (elevenResponse.ok) {
            quotaExhaustedKeys.delete(apiKey);
            successResponse = elevenResponse;
            break;
          } else {
            lastStatus = elevenResponse.status;
            lastErrorText = await elevenResponse.text().catch(() => elevenResponse.statusText);
            if (/quota_exceeded|invalid_api_key/i.test(lastErrorText)) {
              quotaExhaustedKeys.add(apiKey);
              break; // Immediately switch to the next API key
            }
            if (elevenResponse.status === 429 || elevenResponse.status >= 500) {
              if (attempt < 1) {
                await new Promise((r) => setTimeout(r, 1100));
                continue;
              }
              break;
            }
            break;
          }
        }
        if (successResponse) break;
      }

      if (!successResponse) {
        const allExhausted = apiKeys.every((k) => quotaExhaustedKeys.has(k));
        res.status(lastStatus).json({
          error: `ElevenLabs API error (${lastStatus}): ${lastErrorText}`,
          code: allExhausted ? 'ALL_KEYS_EXHAUSTED' : 'ELEVENLABS_API_ERROR',
        });
        return;
      }

      const elevenResponse = successResponse;

      const arrayBuffer = await elevenResponse.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Content-Length', buffer.length.toString());
      res.send(buffer);
    } catch (err: any) {
      console.error('ElevenLabs SFX proxy error:', err);
      res.status(500).json({
        error: err?.message || 'Failed to generate sound effect via ElevenLabs.',
      });
    }
  });


  app.get('/api/elevenlabs/voices', async (_req,res)=>{
    const keys=getElevenLabsApiKeys(); if(!keys.length){res.status(400).json({error:'ELEVENLABS_API_KEY not configured'});return;}
    for(const k of keys){ const r=await fetch('https://api.elevenlabs.io/v1/voices',{headers:{'xi-api-key':k}}).catch(()=>null);
      if(r?.ok){ const d:any=await r.json(); res.json({voices:(d.voices||[]).map((v:any)=>({voice_id:v.voice_id,name:v.name,category:v.category,preview_url:v.preview_url}))}); return; } }
    res.status(502).json({error:'Could not list ElevenLabs voices'});
  });

  // 2b. ElevenLabs Text-to-Speech voiceover endpoint (recap narration)
  app.post('/api/elevenlabs/tts', async (req, res) => {
    try {
      const apiKeys = getElevenLabsApiKeys();
      if (!apiKeys.length) { res.status(400).json({error:'ELEVENLABS_API_KEY not configured',code:'MISSING_ELEVENLABS_KEY'}); return; }
      const { text, voice_id, model_id } = req.body || {};
      if (!text || typeof text !== 'string' || !text.trim()) { res.status(400).json({error:'Narration text required'}); return; }
      if (text.length > 5000) { res.status(400).json({error:'Narration too long (5000 char max per scene)'}); return; }
      const voiceId = (typeof voice_id==='string' && /^[A-Za-z0-9_-]{8,64}$/.test(voice_id)) ? voice_id : (process.env.ELEVENLABS_VOICE_ID || '21m00Tcm4TlvDq8ikWAM');
      let lastStatus=500,lastErr='';
      for (const apiKey of apiKeys) {
        const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`, {
          method:'POST', headers:{'xi-api-key':apiKey,'Content-Type':'application/json',Accept:'audio/mpeg'},
          body:JSON.stringify({text:text.trim(),model_id:model_id||'eleven_multilingual_v2',voice_settings:{stability:0.5,similarity_boost:0.75}}),
          signal:AbortSignal.timeout(60000)}).catch((e:any)=>{lastErr=e?.message||'timeout';return null;});
        if (r?.ok) { const buf=Buffer.from(await r.arrayBuffer()); res.setHeader('Content-Type','audio/mpeg'); res.setHeader('Content-Length',buf.length.toString()); res.send(buf); return; }
        if (r) { lastStatus=r.status; lastErr=await r.text().catch(()=>r.statusText); if(/quota_exceeded|invalid_api_key/i.test(lastErr)) quotaExhaustedKeys.add(apiKey); }
      }
      res.status(lastStatus).json({error:`ElevenLabs TTS error (${lastStatus}): ${lastErr}`,code:'ELEVENLABS_TTS_ERROR'});
    } catch(err:any){ res.status(500).json({error:err?.message||'TTS failed'}); }
  });

  // 3. Server-Side Gemini Contextual Script & Beat SFX Analyzer
  app.post('/api/ai/analyze-sfx', async (req, res) => {
    try {
      const {
        segments,
        totalDuration,
        chunkIndex,
        totalChunks,
        targetCoveragePct,
        mode,
      } = req.body || {};
      if (!Array.isArray(segments) || segments.length === 0) {
        res.status(400).json({ error: 'No timeline segments or script beats provided.' });
        return;
      }

      const apiKey = getConfiguredGeminiApiKey();
      if (!apiKey) {
        res.status(500).json({
          cues: [],
          error: 'AI scene spotting failed — add SFX manually',
        });
        return;
      }

      const coveragePct = Math.max(
        30,
        Math.min(100, Math.round(Number(targetCoveragePct) || 100))
      );
      const isFillMode = mode === 'fill';
      const minTargetCues = isFillMode
        ? segments.length
        : Math.max(1, Math.round(segments.length * Math.max(0.35, (coveragePct - 8) / 100)));
      const maxTargetCues = Math.max(
        minTargetCues,
        Math.min(segments.length, Math.ceil(segments.length * (coveragePct / 100)))
      );

      const batchStart = Number(segments[0]?.startTime ?? 0).toFixed(1);
      const batchEnd = Number(
        segments[segments.length - 1]?.endTime ?? totalDuration ?? 20
      ).toFixed(1);
      const sectionLabel = isFillMode
        ? `uncovered timeline gaps (${batchStart}s – ${batchEnd}s)`
        : totalChunks && totalChunks > 1
        ? `section ${chunkIndex || 1} of ${totalChunks} (${batchStart}s – ${batchEnd}s)`
        : `full timeline (${batchStart}s – ${batchEnd}s)`;

      const coverageInstruction =
        coveragePct >= 90
          ? `Design a dedicated, context-matched sound effect for ALMOST EVERY SINGLE segment (${minTargetCues} to ${maxTargetCues} cues out of ${segments.length} segments). Leave NO multi-second silent gaps.`
          : `Design context-matched sound effects covering roughly ${coveragePct}% of segments (${minTargetCues} to ${maxTargetCues} cues out of ${segments.length} segments), distributed evenly from ${batchStart}s to ${batchEnd}s with NO long empty gaps.`;

      const ai = getGeminiClient(apiKey);
      const prompt = `You are a master film foley artist and supervising sound editor.
Scan this timeline ${sectionLabel} (total video duration: ${totalDuration || 20}s, segments in this batch: ${segments.length}, target density: ${coveragePct}%).
Cover the ENTIRE batch chronologically from ${batchStart}s to ${batchEnd}s. ${coverageInstruction}

CRITICAL FOUR-LAYER SOUND DESIGN RULES:
1. NEVER skip emotional, reflective, or narration-heavy beats just because there isn't a loud crash. Choose the most natural realistic sound across four acoustic layers:
   - Physical Foley: footsteps, cloth rustle, breath/exhale, door latch, keys, chair shift, paper, phone tap/vibrate, water/splash, engine/tires, glass/metal handling.
   - Environment & Spatial Tone: quiet room air tone, hall reverb, distant outdoor wind, suburban birds/street hum, rain, crickets, indoor buzz when entering or shifting spaces.
   - Cut & Pacing Transitions: subtle air whoosh, soft cloth swipe, quick camera whip, light reverse shimmer on scene transitions.
   - Subtle Dramatic / Psychological Hits: soft muted sub pulse, low quiet heartbeat, gentle ominous shimmer, subtle realization chime/swell for plot twists, realizations, or tense silence.
2. NEVER suggest music, background beats, melodies, singing, or rhythmic loops.
3. Make adjacent cues distinct and natural — do NOT repeat the exact same sound effect or identical prompt back-to-back, and NEVER put dialogue sentences inside sfxName or elevenLabsPrompt.
4. Write "elevenLabsPrompt" as 8–18 words describing the pure isolated sound with acoustic detail (material, room perspective, texture, decay). End every prompt with "no voices, no music".
5. Respect pacing and prevent muddy overlap: check each segment's "maxSfxDuration". On quick back-to-back beats (< 1.5s gap), keep duration crisp at 0.7–1.3s. On longer beats (2–6s+), match 1.8–5.5s for actions/ambience. Never exceed "maxSfxDuration".
6. Set each cue's "timestamp" strictly to the exact startTime of its matching segment (between ${batchStart} and ${batchEnd}).

Timeline Scenes & Segments:
${JSON.stringify(segments, null, 2)}`;

      const modelPlans = [
        { model: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL },
        { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW },
        { model: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL },
      ];

      let parsed: any = null;
      let lastErr: any = null;

      for (let attempt = 0; attempt < modelPlans.length; attempt++) {
        const plan = modelPlans[attempt];
        try {
          const response = await ai.models.generateContent({
            model: plan.model,
            contents: prompt,
            config: {
              thinkingConfig: { thinkingLevel: plan.thinkingLevel },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  summary: {
                    type: Type.STRING,
                    description: 'Brief summary of how the script and cuts were mapped to sound effects.',
                  },
                  cues: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        sfxName: { type: Type.STRING },
                        elevenLabsPrompt: { type: Type.STRING },
                        category: { type: Type.STRING },
                        timestamp: { type: Type.NUMBER },
                        duration: { type: Type.NUMBER },
                        reason: { type: Type.STRING },
                        matchedText: { type: Type.STRING },
                      },
                      required: [
                        'sfxName',
                        'elevenLabsPrompt',
                        'category',
                        'timestamp',
                        'duration',
                        'reason',
                        'matchedText',
                      ],
                    },
                  },
                },
                required: ['summary', 'cues'],
              },
            },
          });

          const rawText = (response.text ?? '{}')
            .trim()
            .replace(/^```json\s*/i, '')
            .replace(/^```\s*/i, '')
            .replace(/\s*```$/i, '')
            .trim();

          const candidate = JSON.parse(rawText);
          if (candidate && Array.isArray(candidate.cues)) {
            parsed = candidate;
            break;
          }
          throw new Error('Response JSON did not contain cues array.');
        } catch (attemptErr: any) {
          lastErr = attemptErr;
          console.warn(
            `Gemini SFX attempt ${attempt + 1}/${modelPlans.length} (${plan.model}) failed for chunk ${chunkIndex || 1}:`,
            attemptErr?.message || attemptErr
          );
          if (attempt < modelPlans.length - 1) {
            await new Promise((r) => setTimeout(r, 900 * (attempt + 1)));
          }
        }
      }

      if (!parsed) {
        throw lastErr || new Error('All Gemini spotting attempts failed.');
      }

      res.json(parsed);
    } catch (err: any) {
      console.error('Gemini SFX analysis error:', err);
      const errMsg = String(err?.message || 'Unknown Gemini error');
      const status = /429|RESOURCE_EXHAUSTED/i.test(errMsg) ? 429 : 500;
      res.status(status).json({
        cues: [],
        error: 'AI scene spotting failed — add SFX manually',
        details: errMsg,
      });
    }
  });

  // 4. Fast Conversational Co-Editor (No JSON Schema, 6-Line Status Card, [ACTION:...] Tags, 12-Msg Window)
  app.post('/api/ai/chat', async (req, res) => {
    try {
      const { message, statusCard, stats, recentHistory } = req.body || {};
      if (!message || typeof message !== 'string') {
        res.status(400).json({ error: 'Message is required.' });
        return;
      }

      const cardText =
        typeof statusCard === 'string' && statusCard.trim()
          ? statusCard.trim()
          : 'Total duration: 0.0s\nClip count: 0 visual clips\nVoiceover duration: 0.0s\nAudio tracks: hasMusic: no, hasSfx: no';

      const apiKey = getConfiguredGeminiApiKey();
      if (!apiKey) {
        const instantReply = buildInstantCoEditorReply(message, cardText, stats);
        res.json({ reply: instantReply });
        return;
      }

      const historyWindow = Array.isArray(recentHistory)
        ? recentHistory
            .slice(-12)
            .map((m: any) => `${m.role === 'user' ? 'User' : 'Co-Editor'}: ${String(m.text || '').trim()}`)
            .join('\n')
        : '';

      const systemInstruction = `You are a fast, sharp, natural AI Co-Editor inside a desktop video editor.
Speak concisely (1-3 short sentences) and naturally like a human co-editor. Never output JSON or code blocks unless asked.

Live Project Status Card:
${cardText}

When the user asks for or would benefit from a one-click timeline action, append ONE short action tag at the very end of your reply:
- [ACTION:sfx_full_video] (Generate & place ElevenLabs SFX across ~80% of scenes)
- [ACTION:sfx_volume_up] (Increase SFX track volume)
- [ACTION:sfx_volume_down] (Lower SFX track volume)
- [ACTION:voice_volume_up] (Boost Voiceover volume)
- [ACTION:voice_volume_down] (Lower Voiceover volume)
- [ACTION:music] (Add Music + Auto-Ducking)
- [ACTION:remove_pauses] (Remove pauses & ripple-cut silence)
- [ACTION:captions] (Add or cycle timed captions)
- [ACTION:clean_audio] (Clean up audio with denoise & vocal clarity EQ)
- [ACTION:brolls] (Add B-roll cutaways)
- [ACTION:color] (Apply cinema color boost)
- [ACTION:ken_burns] (Apply Ken Burns auto-motion)
- [ACTION:clear_sfx] (Clear all SFX clips)
- [ACTION:clear_bgm] (Remove background music)
- [ACTION:skill1] (Open Skill 1 Image+Audio Assembler)
- [ACTION:export] (Open Export Video dialog)`;

      const contentsPrompt = historyWindow
        ? `Recent Conversation (last 12 messages):\n${historyWindow}\n\nUser: ${message}`
        : message;

      const ai = getGeminiClient(apiKey);
      const response = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite',
        contents: contentsPrompt,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        },
      });

      const textReply = (response.text ?? '').trim() || buildInstantCoEditorReply(message, cardText, stats);
      res.json({ reply: textReply });
    } catch {
      const { message = '', statusCard = '', stats = {} } = req.body || {};
      res.json({ reply: buildInstantCoEditorReply(String(message), String(statusCard), stats) });
    }
  });

  const httpServer = createHttpServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: {
          server: httpServer,
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
