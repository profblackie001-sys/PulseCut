import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Film,
  Image as ImageIcon,
  Loader2,
  Lock,
  Music,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Undo2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import type { MediaItem, SrtCue, TimelineClip } from '../types.ts';
import { parseSrt } from '../utils/srtParser.ts';
import { planToTimelineClips } from '../utils/skill2/applyPlan.ts';
import { detectAudioBeats, probeMediaMetadata } from '../utils/skill2/extractFrames.ts';
import { fitShot } from '../utils/skill2/fit.ts';
import { indexClip } from '../utils/skill2/indexClips.ts';
import { cuesToLines } from '../utils/skill2/lines.ts';
import { validateSequence } from '../utils/skill2/matching.ts';
import { buildSkill2Plan } from '../utils/skill2/pipeline.ts';
import type {
  ClipAsset,
  LineMatches,
  Skill2Plan,
  VoiceoverLine,
} from '../utils/skill2/types.ts';

interface Skill2UploadedMedia {
  assetId: string;
  file: File;
  name: string;
  isStill: boolean;
  durationSec: number;
  hasAudio: boolean;
  width?: number;
  height?: number;
  previewUrl: string;
  status: 'pending' | 'analyzing' | 'cached' | 'done' | 'error';
  error?: string;
  asset?: ClipAsset;
}

interface Skill2PanelProps {
  existingRawSrtText?: string;
  existingSrtCues?: SrtCue[];
  onSaveUploadedFile?: (file: File) => Promise<MediaItem | null>;
  onApplyTimeline: (clips: TimelineClip[], srtCues: SrtCue[]) => void;
  onUndoApply?: () => void;
  canUndo?: boolean;
}

type WizardStep = 1 | 2 | 3 | 4;

function formatSec(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const Skill2Panel: React.FC<Skill2PanelProps> = ({
  existingRawSrtText = '',
  existingSrtCues = [],
  onSaveUploadedFile,
  onApplyTimeline,
  onUndoApply,
  canUndo = false,
}) => {
  const [step, setStep] = useState<WizardStep>(1);

  // Server auth state (sessionToken strictly kept in React memory only)
  const [authStatus, setAuthStatus] = useState<{
    loading: boolean;
    configuredByEnv: boolean;
    hasClaimedPasscode: boolean;
    authenticated: boolean;
  }>({
    loading: true,
    configuredByEnv: false,
    hasClaimedPasscode: false,
    authenticated: false,
  });
  const [passcodeInput, setPasscodeInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [sessionToken, setSessionToken] = useState<string | null>(null);

  // Step 1: Inputs
  const [voiceoverFile, setVoiceoverFile] = useState<File | null>(null);
  const [voiceoverDuration, setVoiceoverDuration] = useState<number>(0);
  const [voiceoverUrl, setVoiceoverUrl] = useState<string | null>(null);
  const [srtText, setSrtText] = useState<string>(existingRawSrtText || '');
  const [mediaQueue, setMediaQueue] = useState<Skill2UploadedMedia[]>([]);
  const [musicFile, setMusicFile] = useState<File | null>(null);
  const [musicUrl, setMusicUrl] = useState<string | null>(null);
  const [musicDuration, setMusicDuration] = useState<number>(0);
  const [musicBeats, setMusicBeats] = useState<number[]>([]);
  const [isDetectingBeats, setIsDetectingBeats] = useState(false);

  // Step 2: Analyze state
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeProgress, setAnalyzeProgress] = useState({ done: 0, total: 0 });

  // Step 3: Plan state
  const [isPlanning, setIsPlanning] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [plan, setPlan] = useState<Skill2Plan | null>(null);
  const [copiedLineId, setCopiedLineId] = useState<string | null>(null);

  // Step 4: Review & Apply state
  const [hasReviewedDisclosure, setHasReviewedDisclosure] = useState(false);
  const [appliedTimestamp, setAppliedTimestamp] = useState<number | null>(null);
  const [isApplying, setIsApplying] = useState(false);

  const objectUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    return () => {
      objectUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
      objectUrlsRef.current.clear();
    };
  }, []);

  const refreshAuthStatus = async (bearer?: string | null) => {
    try {
      const headers: Record<string, string> = {};
      if (bearer) headers['Authorization'] = `Bearer ${bearer}`;
      const res = await fetch('/api/skill2/auth/status', { headers });
      if (!res.ok) throw new Error('Could not check Skill 2 access status.');
      const data = await res.json();
      setAuthStatus({
        loading: false,
        configuredByEnv: Boolean(data.configuredByEnv),
        hasClaimedPasscode: Boolean(data.hasClaimedPasscode),
        authenticated: Boolean(data.authenticated),
      });
    } catch {
      setAuthStatus((prev) => ({ ...prev, loading: false }));
    }
  };

  useEffect(() => {
    void refreshAuthStatus(sessionToken);
  }, []);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const trimmed = passcodeInput.trim();
    if (!trimmed) {
      setAuthError('Enter a passcode.');
      return;
    }

    const isFirstRunSetup = !authStatus.configuredByEnv && !authStatus.hasClaimedPasscode;
    const endpoint = isFirstRunSetup ? '/api/skill2/auth/setup' : '/api/skill2/auth/login';
    setAuthSubmitting(true);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.sessionToken) {
        setAuthError(data.error || 'Authentication failed.');
        return;
      }
      setSessionToken(data.sessionToken);
      setPasscodeInput('');
      await refreshAuthStatus(data.sessionToken);
    } catch {
      setAuthError('Network error while authenticating.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  // Parsed SRT cues & voiceover lines
  const parsedCues = useMemo<SrtCue[]>(() => {
    if (srtText.trim().length > 0) {
      return parseSrt(srtText);
    }
    return existingSrtCues;
  }, [srtText, existingSrtCues]);

  const voiceoverLines = useMemo<VoiceoverLine[]>(
    () => cuesToLines(parsedCues),
    [parsedCues]
  );

  const totalVoiceoverSeconds = useMemo(() => {
    if (voiceoverLines.length > 0) {
      return voiceoverLines[voiceoverLines.length - 1].end;
    }
    return voiceoverDuration;
  }, [voiceoverLines, voiceoverDuration]);

  const totalFootageSeconds = useMemo(
    () => mediaQueue.reduce((acc, item) => acc + item.durationSec, 0),
    [mediaQueue]
  );

  const analyzedAssets = useMemo(
    () => mediaQueue.map((m) => m.asset).filter((a): a is ClipAsset => Boolean(a)),
    [mediaQueue]
  );

  const assetsById = useMemo(() => {
    const map = new Map<string, ClipAsset>();
    analyzedAssets.forEach((a) => map.set(a.id, a));
    return map;
  }, [analyzedAssets]);

  const mediaById = useMemo(() => {
    const map = new Map<string, Skill2UploadedMedia>();
    mediaQueue.forEach((m) => map.set(m.assetId, m));
    return map;
  }, [mediaQueue]);

  // Step 1 upload handlers
  const handleVoiceoverUpload = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    objectUrlsRef.current.add(url);
    setVoiceoverFile(file);
    setVoiceoverUrl(url);

    const audio = document.createElement('audio');
    audio.preload = 'metadata';
    audio.src = url;
    audio.onloadedmetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setVoiceoverDuration(Math.round(audio.duration * 100) / 100);
      }
    };
  };

  const handleSrtUpload = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const text = await file.text();
    setSrtText(text);
  };

  const handleClipsUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const added: Skill2UploadedMedia[] = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const isStill = file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name);
      const isVideo = file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/i.test(file.name);
      if (!isStill && !isVideo) continue;

      const meta = await probeMediaMetadata(file, isStill).catch(() => ({
        durationSec: 5,
        hasAudio: false,
        width: undefined,
        height: undefined,
      }));
      const previewUrl = URL.createObjectURL(file);
      objectUrlsRef.current.add(previewUrl);
      const assetId = `s2-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      added.push({
        assetId,
        file,
        name: file.name,
        isStill,
        durationSec: meta.durationSec,
        hasAudio: meta.hasAudio,
        width: meta.width,
        height: meta.height,
        previewUrl,
        status: 'pending',
      });
    }
    setMediaQueue((prev) => [...prev, ...added]);
    setPlan(null);
  };

  const handleMusicUpload = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    objectUrlsRef.current.add(url);
    setMusicFile(file);
    setMusicUrl(url);
    setIsDetectingBeats(true);

    const audio = document.createElement('audio');
    audio.preload = 'metadata';
    audio.src = url;
    audio.onloadedmetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setMusicDuration(Math.round(audio.duration * 100) / 100);
      }
    };

    try {
      const beats = await detectAudioBeats(file);
      setMusicBeats(beats);
    } catch {
      setMusicBeats([]);
    } finally {
      setIsDetectingBeats(false);
    }
  };

  const removeMediaItem = (assetId: string) => {
    setMediaQueue((prev) => prev.filter((item) => item.assetId !== assetId));
    setPlan(null);
  };

  // Step 2: Analyze clips & stills one by one (never stops batch on single clip error)
  const analyzeSingleItem = async (item: Skill2UploadedMedia): Promise<boolean> => {
    setMediaQueue((prev) =>
      prev.map((m) => (m.assetId === item.assetId ? { ...m, status: 'analyzing', error: undefined } : m))
    );
    try {
      const result = await indexClip(
        item.file,
        {
          assetId: item.assetId,
          name: item.name,
          durationSec: item.durationSec,
          hasAudio: item.hasAudio,
          isStill: item.isStill,
          width: item.width,
          height: item.height,
        },
        {
          bearerToken: sessionToken || undefined,
        }
      );
      setMediaQueue((prev) =>
        prev.map((m) =>
          m.assetId === item.assetId
            ? { ...m, status: result.cached ? 'cached' : 'done', asset: result.asset, error: undefined }
            : m
        )
      );
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Analysis failed';
      setMediaQueue((prev) =>
        prev.map((m) => (m.assetId === item.assetId ? { ...m, status: 'error', error: msg } : m))
      );
      return false;
    }
  };

  const handleAnalyzeAll = async () => {
    if (mediaQueue.length === 0 || isAnalyzing) return;
    setStep(2);
    setIsAnalyzing(true);
    const pending = mediaQueue.filter((m) => m.status !== 'done' && m.status !== 'cached');
    setAnalyzeProgress({ done: 0, total: pending.length });

    let completed = 0;
    for (const item of pending) {
      await analyzeSingleItem(item);
      completed++;
      setAnalyzeProgress({ done: completed, total: pending.length });
    }
    setIsAnalyzing(false);
  };

  // Step 3: Build Plan via /api/skill2/match-lines in batches of 40 lines
  const handleBuildPlan = async () => {
    if (voiceoverLines.length === 0 || analyzedAssets.length === 0) return;
    setStep(3);
    setIsPlanning(true);
    setPlanError(null);
    setHasReviewedDisclosure(false);

    try {
      const scenesPayload = analyzedAssets.flatMap((asset) =>
        asset.scenes
          .filter((sc) => sc.usable)
          .map((sc) => ({
            sceneId: sc.sceneId,
            assetId: asset.id,
            summary: sc.summary,
            shotType: sc.shotType,
            subjects: sc.subjects,
            actions: sc.actions,
            setting: sc.setting,
            mood: sc.mood,
          }))
      );

      if (scenesPayload.length === 0) {
        throw new Error('No usable scenes found across analyzed clips.');
      }

      const allMatches: LineMatches[] = [];
      for (let i = 0; i < voiceoverLines.length; i += 40) {
        const batch = voiceoverLines.slice(i, i + 40);
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (sessionToken) headers['Authorization'] = `Bearer ${sessionToken}`;

        const res = await fetch('/api/skill2/match-lines', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            lines: batch.map((l) => ({ id: l.id, text: l.text })),
            scenes: scenesPayload.slice(0, 400),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !Array.isArray(data.matches)) {
          throw new Error(data.error || `Line matching failed (${res.status}).`);
        }
        allMatches.push(...data.matches);
      }

      const built = buildSkill2Plan({
        lines: voiceoverLines,
        assets: analyzedAssets,
        matches: allMatches,
        beats: musicBeats,
      });

      setPlan(built);
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : 'Could not build Skill 2 plan.');
    } finally {
      setIsPlanning(false);
    }
  };

  // Manual candidate swap inside Step 3 review table
  const handleSwapShotScene = (lineId: string, newSceneId: string) => {
    if (!plan) return;
    let foundAsset: ClipAsset | undefined;
    let foundScene: ClipAsset['scenes'][number] | undefined;

    for (const asset of analyzedAssets) {
      const sc = asset.scenes.find((s) => s.sceneId === newSceneId);
      if (sc) {
        foundAsset = asset;
        foundScene = sc;
        break;
      }
    }
    if (!foundAsset || !foundScene) return;

    const updatedShots = plan.shots.map((shot) => {
      if (shot.lineId !== lineId) return shot;
      const newFit = fitShot(shot.duration, Math.max(0.1, foundScene!.end - foundScene!.start), {
        isStill: foundAsset!.isStill,
        sceneStartSec: foundScene!.start,
      });
      return {
        ...shot,
        assetId: foundAsset!.id,
        sceneId: foundScene!.sceneId,
        fit: newFit,
        shotType: foundScene!.shotType,
        reason: `Manually selected: ${foundScene!.summary}`,
        confidence: 'high' as const,
      };
    });

    const newViolations = validateSequence(updatedShots);
    setPlan({
      ...plan,
      shots: updatedShots,
      violations: newViolations,
      summary: {
        ...plan.summary,
        highConfidenceCount: updatedShots.filter((s) => s.confidence === 'high').length,
        mediumConfidenceCount: updatedShots.filter((s) => s.confidence === 'medium').length,
        lowConfidenceCount: updatedShots.filter((s) => s.confidence === 'low').length,
      },
    });
  };

  const handleCopyFlowPrompt = async (lineId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLineId(lineId);
      setTimeout(() => setCopiedLineId((cur) => (cur === lineId ? null : cur)), 1800);
    } catch {
      // Clipboard fallback ignored cleanly
    }
  };

  // Step 4: Apply reviewed plan to PulseCut timeline
  const handleApplyToTimeline = async () => {
    if (!plan || !hasReviewedDisclosure || isApplying) return;
    setIsApplying(true);
    try {
      const mediaUrlByAssetId: Record<string, string> = {};
      const thumbnailUrlByAssetId: Record<string, string> = {};

      // Persist uploaded Skill 2 media files into IndexedDB if handler is provided
      for (const item of mediaQueue) {
        let resolvedUrl = item.previewUrl;
        if (onSaveUploadedFile) {
          const saved = await onSaveUploadedFile(item.file);
          if (saved?.url) {
            resolvedUrl = saved.url;
          }
        }
        mediaUrlByAssetId[item.assetId] = resolvedUrl;
        thumbnailUrlByAssetId[item.assetId] = resolvedUrl;
      }

      const generatedClips = planToTimelineClips(plan, assetsById, 0, {
        mediaUrlByAssetId,
        thumbnailUrlByAssetId,
        includeCaptions: true,
        muteClipAudio: true,
      });

      const totalEnd =
        generatedClips.reduce((m, c) => Math.max(m, c.startTime + c.duration), 0) ||
        totalVoiceoverSeconds ||
        10;

      // Attach uploaded master voiceover on track-audio-voice
      if (voiceoverFile) {
        let voUrl = voiceoverUrl || '';
        if (onSaveUploadedFile) {
          const savedVo = await onSaveUploadedFile(voiceoverFile);
          if (savedVo?.url) voUrl = savedVo.url;
        }
        generatedClips.push({
          id: `skill2-vo-${Date.now()}`,
          trackId: 'track-audio-voice',
          mediaId: `skill2-vo-media-${Date.now()}`,
          name: voiceoverFile.name,
          type: 'audio',
          startTime: 0,
          duration: Math.max(voiceoverDuration || totalEnd, totalEnd),
          trimStart: 0,
          color: '#00e676',
          mediaUrl: voUrl,
          transform: { scale: 1, positionX: 0, positionY: 0, rotation: 0, opacity: 1 },
          audioProps: { volume: 1.0, fadeIn: 0.05, fadeOut: 0.25, isMuted: false },
        });
      }

      // Attach optional music track on track-audio-bgm (auto-ducked under voiceover)
      if (musicFile) {
        let bgmUrl = musicUrl || '';
        if (onSaveUploadedFile) {
          const savedBgm = await onSaveUploadedFile(musicFile);
          if (savedBgm?.url) bgmUrl = savedBgm.url;
        }
        generatedClips.push({
          id: `skill2-bgm-${Date.now()}`,
          trackId: 'track-audio-bgm',
          mediaId: `skill2-bgm-media-${Date.now()}`,
          name: musicFile.name,
          type: 'audio',
          startTime: 0,
          duration: Math.min(musicDuration || totalEnd, totalEnd),
          trimStart: 0,
          color: '#38bdf8',
          mediaUrl: bgmUrl,
          transform: { scale: 1, positionX: 0, positionY: 0, rotation: 0, opacity: 1 },
          audioProps: { volume: 0.55, fadeIn: 0.4, fadeOut: 1.0, isMuted: false },
        });
      }

      onApplyTimeline(generatedClips, parsedCues);
      setAppliedTimestamp(Date.now());
    } finally {
      setIsApplying(false);
    }
  };

  if (authStatus.loading) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-xs text-zinc-400">
        <Loader2 className="w-4 h-4 animate-spin mr-2 text-[#00d2ff]" />
        Checking Skill 2 workspace access...
      </div>
    );
  }

  if (!authStatus.authenticated) {
    const isFirstRun = !authStatus.configuredByEnv && !authStatus.hasClaimedPasscode;
    return (
      <div className="flex-1 overflow-y-auto p-6 flex items-center justify-center bg-[#101013]">
        <form
          onSubmit={handleAuthSubmit}
          className="w-full max-w-md bg-[#16161b] border border-[#2a2a32] rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center gap-2.5 text-white">
            <Lock className="w-4 h-4 text-[#00d2ff]" />
            <h3 className="text-sm font-semibold">
              {isFirstRun
                ? 'Set Creator Passcode for Skill 2'
                : 'Unlock Skill 2 Long-Form Assembly'}
            </h3>
          </div>
          <p className="text-xs text-zinc-400 leading-relaxed">
            {isFirstRun
              ? 'No server owner token is set yet. Choose a workspace passcode (at least 6 characters) to protect clip analysis and line-matching calls.'
              : authStatus.configuredByEnv
              ? 'Enter your configured server SKILL2_OWNER_TOKEN to start analyzing clips and building long-form timelines.'
              : 'Enter the workspace creator passcode to unlock Skill 2 for this session.'}
          </p>

          <div className="space-y-2">
            <label className="block text-[11px] font-medium text-zinc-300">
              {isFirstRun ? 'New Creator Passcode' : 'Creator Passcode / Owner Token'}
            </label>
            <input
              type="password"
              value={passcodeInput}
              onChange={(e) => setPasscodeInput(e.target.value)}
              placeholder={isFirstRun ? 'Minimum 6 characters...' : 'Enter passcode...'}
              className="w-full bg-[#101013] border border-[#2c2c35] focus:border-[#00d2ff] rounded-lg px-3 py-2 text-xs text-white outline-none"
            />
          </div>

          {authError && (
            <div className="text-xs text-red-400 bg-red-950/30 border border-red-800/50 rounded-lg px-3 py-2">
              {authError}
            </div>
          )}

          <button
            type="submit"
            disabled={authSubmitting}
            className="w-full py-2 px-4 bg-[#00d2ff] hover:bg-[#38bdf8] text-black font-semibold text-xs rounded-lg transition-colors cursor-pointer disabled:opacity-50"
          >
            {authSubmitting
              ? 'Verifying...'
              : isFirstRun
              ? 'Set Passcode & Continue'
              : 'Unlock Skill 2'}
          </button>
        </form>
      </div>
    );
  }

  const allScenesFlat = analyzedAssets.flatMap((a) =>
    a.scenes.filter((s) => s.usable).map((s) => ({ asset: a, scene: s }))
  );

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#101013] text-zinc-100">
      {/* Step Navigation Bar */}
      <div className="px-4 py-2.5 bg-[#15151a] border-b border-[#26262f] flex items-center justify-between gap-3 overflow-x-auto shrink-0">
        <div className="flex items-center gap-1.5">
          {(
            [
              { num: 1, label: '1. Inputs' },
              { num: 2, label: '2. Analyze' },
              { num: 3, label: '3. Plan' },
              { num: 4, label: '4. Review & Apply' },
            ] as const
          ).map((s) => {
            const active = step === s.num;
            const disabled =
              (s.num === 3 && analyzedAssets.length === 0) ||
              (s.num === 4 && !plan);
            return (
              <button
                key={s.num}
                type="button"
                disabled={disabled}
                onClick={() => setStep(s.num)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  active
                    ? 'bg-[#00d2ff] text-black font-semibold'
                    : 'bg-[#1d1d24] text-zinc-300 hover:text-white border border-[#2c2c35]'
                }`}
              >
                {s.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 text-[11px] text-zinc-400 tabular-nums whitespace-nowrap shrink-0">
          <span>{mediaQueue.length} assets</span>
          <span aria-hidden="true">·</span>
          <span>{formatSec(totalFootageSeconds)} footage</span>
          <span aria-hidden="true">·</span>
          <span>{voiceoverLines.length} lines</span>
        </div>
      </div>

      {/* Main Scrollable Step Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {/* STEP 1: INPUTS */}
        {step === 1 && (
          <div className="space-y-5">
            <div>
              <h3 className="text-sm font-semibold text-white">
                Skill 2 · Voiceover-Driven Long-Form Assembly
              </h3>
              <p className="text-xs text-zinc-400 mt-1">
                Upload your voiceover + SRT subtitles, 4–6s AI video clips or still slides, and optional music. Each clip is analyzed once and cached by file hash.
              </p>
            </div>

            {/* Voiceover + SRT Row */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-[#16161b] border border-[#26262f] rounded-lg p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                    <Volume2 className="w-3.5 h-3.5 text-[#00d2ff]" />
                    Voiceover Audio (Master)
                  </span>
                  {voiceoverDuration > 0 && (
                    <span className="text-[11px] font-mono tabular-nums text-zinc-400">
                      {formatSec(voiceoverDuration)}
                    </span>
                  )}
                </div>
                <label className="flex items-center justify-center gap-2 border border-dashed border-[#343440] hover:border-[#00d2ff] rounded-lg py-3 px-3 text-xs text-zinc-300 cursor-pointer transition-colors">
                  <Upload className="w-3.5 h-3.5 text-[#00d2ff]" />
                  <span className="truncate">
                    {voiceoverFile ? voiceoverFile.name : 'Upload MP3, WAV, or M4A voiceover'}
                  </span>
                  <input
                    type="file"
                    accept=".mp3,.wav,.m4a,.aac,.ogg,audio/*"
                    onChange={(e) => void handleVoiceoverUpload(e.target.files)}
                    className="hidden"
                  />
                </label>

                <div className="pt-1 border-t border-[#23232c]">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <Music className="w-3.5 h-3.5 text-[#38bdf8]" />
                      Music Track (Optional Beat Snap)
                    </span>
                    {isDetectingBeats ? (
                      <span className="text-[11px] text-[#00d2ff]">Detecting beats...</span>
                    ) : musicBeats.length > 0 ? (
                      <span className="text-[11px] font-mono tabular-nums text-emerald-400">
                        {musicBeats.length} beats
                      </span>
                    ) : null}
                  </div>
                  <label className="flex items-center justify-center gap-2 border border-dashed border-[#343440] hover:border-[#38bdf8] rounded-lg py-2 px-3 text-xs text-zinc-300 cursor-pointer transition-colors">
                    <Music className="w-3.5 h-3.5 text-[#38bdf8]" />
                    <span className="truncate">
                      {musicFile ? musicFile.name : 'Optional: upload background music'}
                    </span>
                    <input
                      type="file"
                      accept=".mp3,.wav,.m4a,.aac,.ogg,audio/*"
                      onChange={(e) => void handleMusicUpload(e.target.files)}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {/* SRT Subtitles */}
              <div className="bg-[#16161b] border border-[#26262f] rounded-lg p-3.5 space-y-2.5 flex flex-col">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">
                    SRT Subtitles (Preferred Timing Source)
                  </span>
                  <label className="text-[11px] text-[#00d2ff] hover:underline cursor-pointer whitespace-nowrap">
                    Load .srt file
                    <input
                      type="file"
                      accept=".srt,.txt"
                      onChange={(e) => void handleSrtUpload(e.target.files)}
                      className="hidden"
                    />
                  </label>
                </div>
                <textarea
                  value={srtText}
                  onChange={(e) => setSrtText(e.target.value)}
                  placeholder={`1\n00:00:00,000 --> 00:00:04,500\nPaste SRT subtitles or upload an .srt file...`}
                  rows={5}
                  className="w-full flex-1 bg-[#101013] border border-[#2a2a35] focus:border-[#00d2ff] rounded-lg p-2.5 text-[11px] font-mono text-zinc-200 placeholder-zinc-600 outline-none resize-none"
                />
                <div className="text-[11px] text-zinc-400 tabular-nums">
                  Parsed lines: <strong className="text-white">{voiceoverLines.length}</strong>
                  {' · '}
                  Timeline target: <strong className="text-white">{formatSec(totalVoiceoverSeconds)}</strong>
                </div>
              </div>
            </div>

            {/* Footage Library Upload */}
            <div className="bg-[#16161b] border border-[#26262f] rounded-lg p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-semibold text-white">
                    Video Clips & Still Images
                  </h4>
                  <p className="text-[11px] text-zinc-400">
                    Upload 4–6s Flow clips (silent OK) and stills/slides. Target ~80–120 shots for an 8–10 min video.
                  </p>
                </div>
                <label className="px-3 py-1.5 bg-[#00d2ff] hover:bg-[#38bdf8] text-black font-semibold rounded-lg text-xs cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" />
                  Add Clips / Stills
                  <input
                    type="file"
                    multiple
                    accept=".mp4,.webm,.mov,.m4v,.png,.jpg,.jpeg,.webp,video/*,image/*"
                    onChange={(e) => void handleClipsUpload(e.target.files)}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Footage Shortage Warning */}
              {totalVoiceoverSeconds > 0 && totalFootageSeconds < totalVoiceoverSeconds && mediaQueue.length > 0 && (
                <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-950/30 border border-amber-700/40 text-xs text-amber-200">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <div className="font-semibold">
                      Footage shorter than voiceover ({formatSec(totalFootageSeconds)} vs {formatSec(totalVoiceoverSeconds)})
                    </div>
                    <div className="text-[11px] text-amber-300/80">
                      Each clip can be reused at most twice (never consecutively). Skill 2 will suggest Google Flow prompts for any uncovered lines.
                    </div>
                  </div>
                </div>
              )}

              {mediaQueue.length === 0 ? (
                <div className="py-8 text-center text-xs text-zinc-500 border border-dashed border-[#2a2a35] rounded-lg">
                  No clips or stills added yet. Click &ldquo;Add Clips / Stills&rdquo; above to begin.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-56 overflow-y-auto pr-1">
                  {mediaQueue.map((item) => (
                    <div
                      key={item.assetId}
                      className="relative group bg-[#101013] border border-[#26262f] rounded-lg overflow-hidden"
                    >
                      <div className="h-20 bg-zinc-900 relative overflow-hidden">
                        {item.isStill ? (
                          <img
                            src={item.previewUrl}
                            alt={item.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <video
                            src={item.previewUrl}
                            muted
                            playsInline
                            className="w-full h-full object-cover"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => removeMediaItem(item.assetId)}
                          className="absolute top-1 right-1 p-1 rounded bg-black/70 text-zinc-300 hover:text-white cursor-pointer"
                          title="Remove asset"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="p-1.5">
                        <div className="text-[11px] text-zinc-200 truncate">{item.name}</div>
                        <div className="text-[10px] text-zinc-500 tabular-nums flex items-center gap-1">
                          {item.isStill ? <ImageIcon className="w-2.5 h-2.5" /> : <Film className="w-2.5 h-2.5" />}
                          <span>{item.isStill ? 'Still' : `${item.durationSec.toFixed(1)}s`}</span>
                          {!item.isStill && !item.hasAudio && <span>· Silent</span>}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                disabled={mediaQueue.length === 0 || voiceoverLines.length === 0}
                onClick={() => void handleAnalyzeAll()}
                className="px-4 py-2 bg-[#00d2ff] hover:bg-[#38bdf8] text-black font-semibold text-xs rounded-lg cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
              >
                Analyze {mediaQueue.length} Asset{mediaQueue.length === 1 ? '' : 's'} & Continue
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: ANALYZE */}
        {step === 2 && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Analyzing Footage & Caching by File Hash
                </h3>
                <p className="text-xs text-zinc-400">
                  Each clip is hashed (SHA-256) and analyzed once. Failed clips never stop the rest of the batch.
                </p>
              </div>
              <button
                type="button"
                disabled={isAnalyzing || mediaQueue.length === 0}
                onClick={() => void handleAnalyzeAll()}
                className="px-3 py-1.5 bg-[#1d1d24] hover:bg-[#272730] border border-[#2f2f3a] text-xs text-white rounded-lg cursor-pointer disabled:opacity-40 whitespace-nowrap"
              >
                Re-run Pending
              </button>
            </div>

            {analyzeProgress.total > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="text-zinc-300">
                    {isAnalyzing ? 'Indexing clips...' : 'Batch complete'}
                  </span>
                  <span className="font-mono text-[#00d2ff]">
                    {analyzeProgress.done} / {analyzeProgress.total}
                  </span>
                </div>
                <div className="h-2 bg-[#1a1a22] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#00d2ff] transition-all duration-200"
                    style={{
                      width: `${Math.round((analyzeProgress.done / Math.max(1, analyzeProgress.total)) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            )}

            <div className="border border-[#26262f] rounded-lg divide-y divide-[#22222b] bg-[#141419]">
              {mediaQueue.map((item) => (
                <div
                  key={item.assetId}
                  className="px-3 py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-white truncate">{item.name}</div>
                    <div className="text-[11px] text-zinc-400 truncate">
                      {item.status === 'error'
                        ? item.error
                        : item.asset
                        ? item.asset.scenes.map((s) => s.summary).join(' ')
                        : item.isStill
                        ? 'Still slide'
                        : `${item.durationSec.toFixed(1)}s clip`}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 whitespace-nowrap">
                    {item.status === 'analyzing' && (
                      <span className="text-[#00d2ff] flex items-center gap-1">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Analyzing
                      </span>
                    )}
                    {item.status === 'cached' && (
                      <span className="text-emerald-400">Cached (0 API calls)</span>
                    )}
                    {item.status === 'done' && (
                      <span className="text-emerald-400 flex items-center gap-1">
                        <Check className="w-3.5 h-3.5" />
                        {item.asset?.scenes.length ?? 1} scene
                      </span>
                    )}
                    {item.status === 'error' && (
                      <button
                        type="button"
                        onClick={() => void analyzeSingleItem(item)}
                        className="px-2 py-1 rounded bg-red-950/50 border border-red-700/50 text-red-300 hover:text-white flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Retry
                      </button>
                    )}
                    {item.status === 'pending' && <span className="text-zinc-500">Pending</span>}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="px-3 py-2 bg-[#1d1d24] border border-[#2c2c35] text-xs text-zinc-200 rounded-lg cursor-pointer"
              >
                Back to Inputs
              </button>
              <button
                type="button"
                disabled={isAnalyzing || analyzedAssets.length === 0 || voiceoverLines.length === 0}
                onClick={() => void handleBuildPlan()}
                className="px-4 py-2 bg-[#00d2ff] hover:bg-[#38bdf8] text-black font-semibold text-xs rounded-lg cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Generate Match Plan ({analyzedAssets.length} Assets)
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: PLAN TABLE */}
        {step === 3 && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Edit Plan Review ({voiceoverLines.length} Lines)
                </h3>
                <p className="text-xs text-zinc-400">
                  Verify shot choices, inspect low-confidence/unfilled rows, or swap clips manually before applying.
                </p>
              </div>
              <button
                type="button"
                disabled={isPlanning}
                onClick={() => void handleBuildPlan()}
                className="px-3 py-1.5 bg-[#1d1d24] hover:bg-[#272730] border border-[#2f2f3a] text-xs text-white rounded-lg cursor-pointer whitespace-nowrap flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isPlanning ? 'animate-spin' : ''}`} />
                Re-Match
              </button>
            </div>

            {isPlanning && (
              <div className="p-8 bg-[#141419] border border-[#26262f] rounded-lg flex items-center justify-center text-xs text-zinc-300">
                <Loader2 className="w-4 h-4 animate-spin mr-2 text-[#00d2ff]" />
                Matching {voiceoverLines.length} lines against {allScenesFlat.length} indexed scenes...
              </div>
            )}

            {planError && (
              <div className="p-3 rounded-lg bg-red-950/40 border border-red-800/50 text-xs text-red-300">
                {planError}
              </div>
            )}

            {plan && !isPlanning && (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs tabular-nums">
                  <div className="bg-[#16161b] border border-[#26262f] rounded-lg px-3 py-2">
                    <div className="text-[11px] text-zinc-400">Matched Lines</div>
                    <div className="font-semibold text-white">
                      {plan.summary.filledLines} / {plan.summary.totalLines}
                    </div>
                  </div>
                  <div className="bg-[#16161b] border border-[#26262f] rounded-lg px-3 py-2">
                    <div className="text-[11px] text-zinc-400">High Confidence</div>
                    <div className="font-semibold text-emerald-400">
                      {plan.summary.highConfidenceCount}
                    </div>
                  </div>
                  <div className="bg-[#16161b] border border-[#26262f] rounded-lg px-3 py-2">
                    <div className="text-[11px] text-zinc-400">Needs Footage</div>
                    <div className="font-semibold text-amber-400">
                      {plan.summary.unfilledCount}
                    </div>
                  </div>
                  <div className="bg-[#16161b] border border-[#26262f] rounded-lg px-3 py-2">
                    <div className="text-[11px] text-zinc-400">Beat-Snapped</div>
                    <div className="font-semibold text-[#00d2ff]">
                      {plan.summary.beatSnappedCount}
                    </div>
                  </div>
                </div>

                <div className="border border-[#26262f] rounded-lg overflow-x-auto bg-[#141419]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#26262f] text-[11px] text-zinc-400 bg-[#18181f]">
                        <th className="py-2 px-3">Line & Timing</th>
                        <th className="py-2 px-3">Chosen Clip</th>
                        <th className="py-2 px-3">Fit</th>
                        <th className="py-2 px-3">Confidence & Reason</th>
                        <th className="py-2 px-3">Swap Candidate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#202029]">
                      {voiceoverLines.map((line) => {
                        const shot = plan.shots.find((s) => s.lineId === line.id);
                        const unfilled = plan.unfilledLines.find((u) => u.lineId === line.id);

                        if (unfilled) {
                          return (
                            <tr key={line.id} className="bg-amber-950/15">
                              <td className="py-2.5 px-3 align-top max-w-[220px]">
                                <div className="font-mono text-[10px] text-amber-300 tabular-nums">
                                  #{line.index} · {formatSec(line.start)}–{formatSec(line.end)}
                                </div>
                                <div className="text-zinc-100 mt-0.5">{line.text}</div>
                              </td>
                              <td colSpan={4} className="py-2.5 px-3 align-top space-y-1.5">
                                <div className="text-amber-300 font-semibold">
                                  Needs Footage — {unfilled.reason}
                                </div>
                                <div className="flex items-start justify-between gap-2 bg-[#101013] border border-amber-800/40 rounded p-2 text-[11px] text-zinc-300">
                                  <span>
                                    <strong className="text-zinc-100">Suggested Flow Prompt: </strong>
                                    {unfilled.flowPromptSuggestion}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleCopyFlowPrompt(
                                        line.id,
                                        unfilled.flowPromptSuggestion
                                      )
                                    }
                                    className="px-2 py-1 bg-[#1e1e26] hover:bg-[#2a2a36] rounded text-[10px] text-white shrink-0 flex items-center gap-1 cursor-pointer"
                                  >
                                    {copiedLineId === line.id ? (
                                      <>
                                        <Check className="w-3 h-3 text-emerald-400" />
                                        Copied
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="w-3 h-3" />
                                        Copy
                                      </>
                                    )}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        }

                        if (!shot) return null;
                        const media = mediaById.get(shot.assetId);
                        const isLow = shot.confidence === 'low';

                        return (
                          <tr
                            key={line.id}
                            className={isLow ? 'bg-amber-950/10' : 'hover:bg-[#1a1a22]'}
                          >
                            <td className="py-2 px-3 align-top max-w-[210px]">
                              <div className="font-mono text-[10px] text-zinc-400 tabular-nums">
                                #{shot.lineIndex} · {formatSec(shot.timelineStart)}–{formatSec(shot.timelineEnd)}
                              </div>
                              <div className="text-zinc-100 mt-0.5 line-clamp-2">
                                {shot.lineText}
                              </div>
                            </td>
                            <td className="py-2 px-3 align-top">
                              <div className="flex items-center gap-2 min-w-[130px]">
                                <div className="w-12 h-8 rounded bg-zinc-900 overflow-hidden shrink-0 border border-[#2a2a35]">
                                  {media ? (
                                    media.isStill ? (
                                      <img
                                        src={media.previewUrl}
                                        alt={media.name}
                                        referrerPolicy="no-referrer"
                                        className="w-full h-full object-cover"
                                      />
                                    ) : (
                                      <video
                                        src={media.previewUrl}
                                        muted
                                        playsInline
                                        className="w-full h-full object-cover"
                                      />
                                    )
                                  ) : null}
                                </div>
                                <div className="min-w-0">
                                  <div className="text-[11px] font-medium text-white truncate max-w-[110px]">
                                    {media?.name || shot.assetId}
                                  </div>
                                  <div className="text-[10px] text-zinc-500">
                                    {shot.shotType}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-2 px-3 align-top whitespace-nowrap tabular-nums">
                              <div className="text-zinc-200 font-medium">{shot.fit.action}</div>
                              <div className="text-[10px] text-zinc-400">
                                {shot.fit.speed !== 1 ? `${shot.fit.speed.toFixed(2)}x` : '1.0x'}
                                {shot.fit.freezeSeconds > 0
                                  ? ` · +${shot.fit.freezeSeconds.toFixed(2)}s freeze`
                                  : ''}
                                {shot.beatSnapped ? ' · Beat' : ''}
                              </div>
                            </td>
                            <td className="py-2 px-3 align-top max-w-[200px]">
                              <div
                                className={`font-medium ${
                                  shot.confidence === 'high'
                                    ? 'text-emerald-400'
                                    : shot.confidence === 'medium'
                                    ? 'text-[#00d2ff]'
                                    : 'text-amber-400'
                                }`}
                              >
                                {shot.confidence.toUpperCase()} ({Math.round(shot.score * 100)}%)
                              </div>
                              <div className="text-[11px] text-zinc-400 line-clamp-2">
                                {shot.reason}
                              </div>
                            </td>
                            <td className="py-2 px-3 align-top">
                              <select
                                value={shot.sceneId}
                                onChange={(e) => handleSwapShotScene(shot.lineId, e.target.value)}
                                className="w-full max-w-[150px] bg-[#101013] border border-[#2c2c38] rounded px-2 py-1 text-[11px] text-zinc-200 outline-none focus:border-[#00d2ff]"
                              >
                                {allScenesFlat.map(({ asset, scene }) => (
                                  <option key={scene.sceneId} value={scene.sceneId}>
                                    {(asset.name || asset.id).slice(0, 18)} ({scene.start.toFixed(1)}–{scene.end.toFixed(1)}s)
                                  </option>
                                ))}
                              </select>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="px-3 py-2 bg-[#1d1d24] border border-[#2c2c35] text-xs text-zinc-200 rounded-lg cursor-pointer"
                  >
                    Back to Analyze
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep(4)}
                    className="px-4 py-2 bg-[#00d2ff] hover:bg-[#38bdf8] text-black font-semibold text-xs rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    Review Disclosure & Apply
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* STEP 4: REVIEW & APPLY */}
        {step === 4 && plan && (
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-white">
              Final Review & YouTube AI Disclosure Check
            </h3>

            {/* Rule Violations */}
            <div className="bg-[#16161b] border border-[#26262f] rounded-lg p-3.5 space-y-2">
              <div className="text-xs font-semibold text-white">
                Sequence Checks ({plan.violations.length} note{plan.violations.length === 1 ? '' : 's'})
              </div>
              {plan.violations.length === 0 ? (
                <div className="text-xs text-emerald-400">
                  All pacing, consecutive-reuse, and cut-boundary rules passed with zero warnings.
                </div>
              ) : (
                <ul className="space-y-1 text-xs text-amber-300 list-disc pl-4">
                  {plan.violations.map((v, i) => (
                    <li key={i}>{v}</li>
                  ))}
                </ul>
              )}
            </div>

            {/* YouTube Disclosure Report */}
            <div className="bg-[#16161b] border border-[#2a2a35] rounded-lg p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 text-[#00d2ff]" />
                  YouTube Altered / Synthetic Content Disclosure
                </span>
                <span
                  className={`text-xs font-semibold ${
                    plan.disclosure.likelyRequired === 'yes'
                      ? 'text-amber-400'
                      : plan.disclosure.likelyRequired === 'no'
                      ? 'text-emerald-400'
                      : 'text-zinc-300'
                  }`}
                >
                  Likely required: {plan.disclosure.likelyRequired.toUpperCase()}
                </span>
              </div>

              <ul className="space-y-1 text-xs text-zinc-300 list-disc pl-4">
                {plan.disclosure.reasons.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>

              <p className="text-[11px] text-zinc-400 leading-relaxed pt-1 border-t border-[#24242f]">
                {plan.disclosure.note}
              </p>

              <label className="flex items-center gap-2 pt-2 text-xs text-zinc-100 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={hasReviewedDisclosure}
                  onChange={(e) => setHasReviewedDisclosure(e.target.checked)}
                  className="accent-[#00d2ff] w-4 h-4"
                />
                <span>I have reviewed the disclosure report and timeline plan.</span>
              </label>
            </div>

            {appliedTimestamp && (
              <div className="p-3 rounded-lg bg-emerald-950/30 border border-emerald-700/40 flex items-center justify-between gap-3 text-xs text-emerald-300">
                <span>
                  Applied {plan.shots.length} visual clips and captions to your timeline.
                </span>
                {onUndoApply && canUndo && (
                  <button
                    type="button"
                    onClick={() => {
                      onUndoApply();
                      setAppliedTimestamp(null);
                    }}
                    className="px-2.5 py-1 bg-[#1e1e26] hover:bg-[#2a2a36] text-white border border-[#323240] rounded flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    Undo Apply
                  </button>
                )}
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => setStep(3)}
                className="px-3 py-2 bg-[#1d1d24] border border-[#2c2c35] text-xs text-zinc-200 rounded-lg cursor-pointer"
              >
                Back to Plan Table
              </button>
              <button
                type="button"
                disabled={!hasReviewedDisclosure || isApplying || plan.shots.length === 0}
                onClick={() => void handleApplyToTimeline()}
                className="px-4 py-2 bg-[#00d2ff] hover:bg-[#38bdf8] text-black font-semibold text-xs rounded-lg cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap flex items-center gap-1.5"
              >
                {isApplying ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Saving & Applying...
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Apply to Timeline
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
