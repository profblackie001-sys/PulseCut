import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  X,
  Download,
  Film,
  Check,
  RotateCcw,
  Video,
  AlertCircle,
  Volume2,
  VolumeX,
  Type,
  Clock,
  FileText,
  Activity,
} from 'lucide-react';
import { ProjectSettings, TimelineClip, TimelineTrack, AspectRatioType } from '../types';
import { formatTimecode } from '../utils/audioWaveform';
import { exportVideoWithSync } from '../utils/exportVideoWithSync';
import {
  getCanvasDimensions,
  createStreamingVisualCache,
  computeVideoClipSourceTime,
  getActiveClipAtTimestamp,
  exportDeterministicVideo,
  checkWebCodecsSupport,
  ExportResolution,
  ExportFormat,
} from '../utils/deterministicExportEngine';
import { evaluateKeyframeValue } from '../utils/keyframeEngine';
import { processImageCutout, clearCutoutCache } from '../utils/backgroundRemovalEngine';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: ProjectSettings;
  duration: number;
  clips?: TimelineClip[];
  tracks?: TimelineTrack[];
  audioUrl?: string;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  onClose,
  settings,
  duration,
  clips = [],
  tracks = [],
  audioUrl: masterAudioUrlProp,
}) => {
  // Quality & Format Settings (Defaults to universal MP4)
  const [resolution, setResolution] = useState<ExportResolution>('1080p');
  const [fps, setFps] = useState<number>(30);
  const [format, setFormat] = useState<ExportFormat>('mp4');

  // Track & Layer Options (Captions disabled by default)
  const [includeSubtitles, setIncludeSubtitles] = useState<boolean>(false);
  const audioTrack = tracks.find((t) => t.id === 'track-audio-voice' || t.type === 'audio');
  const [includeAudio, setIncludeAudio] = useState<boolean>(!audioTrack?.isMuted);

  // Export Duration / Range selector - default to 'full'
  const [exportRange, setExportRange] = useState<'preview15' | 'active30' | 'full' | 'custom'>('full');
  const [customSeconds, setCustomSeconds] = useState<number>(Math.min(30, Math.ceil(duration)));

  // Progress & State
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<number>(0);
  const [currentRenderTime, setCurrentRenderTime] = useState<number>(0);
  const [currentRenderClipName, setCurrentRenderClipName] = useState<string>('');
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [exportedFileSize, setExportedFileSize] = useState<string>('');
  const [exportedMimeType, setExportedMimeType] = useState<string>('');
  const [exportError, setExportError] = useState<string | null>(null);

  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Compute effective export duration based on user selection
  const effectiveDuration = useMemo(() => {
    if (exportRange === 'preview15') return Math.min(15, duration);
    if (exportRange === 'active30') return Math.min(30, duration);
    if (exportRange === 'custom') return Math.max(1, Math.min(duration, customSeconds));
    return Math.max(1, duration);
  }, [exportRange, customSeconds, duration]);

  // Clean up object URL when closing or re-exporting
  useEffect(() => {
    return () => {
      if (downloadUrl) {
        URL.revokeObjectURL(downloadUrl);
      }
    };
  }, [downloadUrl]);

  // Abort active export on modal unmount to release encoders & media decoders immediately
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  // Clear & revoke exported blob URL when modal closes so large video blobs don't stay in RAM
  useEffect(() => {
    if (!isOpen && downloadUrl) {
      setDownloadUrl(null);
      setExportProgress(0);
    }
  }, [isOpen, downloadUrl]);

  if (!isOpen) return null;

  const estimatedMb = (
    (effectiveDuration *
      (resolution === '4k' ? 3.5 : resolution === '1440p' ? 2.4 : resolution === '1080p' ? 1.5 : 0.8) *
      (fps === 60 ? 1.3 : 1.0)) /
    1
  ).toFixed(1);

  // Audio-Locked Video Export Pipeline
  const handleStartExport = async () => {
    setIsExporting(true);
    setExportProgress(0);
    setCurrentRenderTime(0);
    setCurrentRenderClipName('Preparing memory-safe export...');
    setDownloadUrl(null);
    setExportError(null);
    setExportedMimeType('');

    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    const renderDuration = effectiveDuration;
    const audioClips = clips.filter((c) => c.type === 'audio');
    const targetAudioUrl = includeAudio
      ? masterAudioUrlProp || audioClips[0]?.mediaUrl || null
      : null;

    const runSyncFallbackExport = async (): Promise<{ blob: Blob; mimeType: string }> => {
      const fallbackRes: ExportResolution =
        resolution === '4k' || resolution === '1440p' ? '1080p' : resolution;
      const { width, height } = getCanvasDimensions(settings.aspectRatio, fallbackRes);

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { alpha: false });

      if (!ctx) {
        throw new Error('Unable to initialize canvas 2D rendering context.');
      }

      const visualCache = createStreamingVisualCache({
        totalClips: clips.length,
        maxDimension: Math.max(width, height),
        maxImages: 6,
        maxVideos: 2,
        abortSignal: abortController.signal,
      });

      const mainVideoClips = clips
        .filter((c) => (c.type === 'video' || c.type === 'image') && c.trackId === 'track-video')
        .sort((a, b) => a.startTime - b.startTime);

      const allVisualClips = clips
        .filter(
          (c) =>
            (c.type === 'video' || c.type === 'image') &&
            c.trackId !== 'track-overlay' &&
            tracks.find((t) => t.id === c.trackId)?.type !== 'overlay'
        )
        .sort((a, b) => a.startTime - b.startTime);

      const visualCandidates = mainVideoClips.length > 0 ? mainVideoClips : allVisualClips;

      const overlayClips = clips
        .filter(
          (c) =>
            (c.type === 'video' || c.type === 'image') &&
            (c.trackId === 'track-overlay' || tracks.find((t) => t.id === c.trackId)?.type === 'overlay')
        )
        .sort((a, b) => a.startTime - b.startTime);

      const textClips = clips
        .filter((c) => c.type === 'text')
        .sort((a, b) => a.startTime - b.startTime);

      let lastUiUpdateMs = 0;

      try {
        // Seed first active visual asset synchronously before starting MediaRecorder
        const firstMatch = getActiveClipAtTimestamp(0, visualCandidates, renderDuration);
        if (firstMatch) {
          await visualCache.getImage(firstMatch.clip, firstMatch.index);
        }

        const drawFrame = (time: number) => {
          const clampedT = Math.min(renderDuration, Math.max(0, time));
          const nowMs = performance.now();
          const shouldUpdateUi = nowMs - lastUiUpdateMs >= 200;

          ctx.fillStyle = '#000000';
          ctx.fillRect(0, 0, width, height);

          const match = getActiveClipAtTimestamp(clampedT, visualCandidates, renderDuration);
          let clipLabel = 'Black';

          if (match) {
            clipLabel = match.clip.name;

            const nextIdx = match.index + 1;
            if (nextIdx < visualCandidates.length) {
              visualCache.prewarmClip(visualCandidates[nextIdx], nextIdx);
            }

            let videoEl = visualCache.getVideoSync(match.clip.id);
            if (!videoEl && match.clip.type === 'video') {
              void visualCache.getVideo(match.clip);
            }

            if (videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
              const desiredVideoTime = computeVideoClipSourceTime(match.clip, clampedT, videoEl.duration);
              if (Math.abs(videoEl.currentTime - desiredVideoTime) > 0.05) {
                try {
                  videoEl.currentTime = desiredVideoTime;
                } catch {}
              }
            }

            let cachedImg = visualCache.getImageSync(match.clip.id);
            if (!cachedImg) {
              void visualCache.getImage(match.clip, match.index);
            }

            let drawSource: HTMLImageElement | HTMLCanvasElement | HTMLVideoElement | undefined =
              videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0 ? videoEl : cachedImg;

            if (
              drawSource &&
              (drawSource instanceof HTMLVideoElement ||
                drawSource instanceof HTMLCanvasElement ||
                (drawSource.complete && drawSource.naturalWidth > 0))
            ) {
              if (match.clip.cutout?.enabled && !(drawSource instanceof HTMLVideoElement)) {
                drawSource = processImageCutout(drawSource, `${match.clip.id}-export-modal`, match.clip.cutout);
              }

              const srcWidth =
                drawSource instanceof HTMLVideoElement
                  ? drawSource.videoWidth
                  : drawSource instanceof HTMLImageElement
                  ? drawSource.naturalWidth
                  : drawSource.width;
              const srcHeight =
                drawSource instanceof HTMLVideoElement
                  ? drawSource.videoHeight
                  : drawSource instanceof HTMLImageElement
                  ? drawSource.naturalHeight
                  : drawSource.height;
              const imgAspect = srcWidth / (srcHeight || 1);
              const canvasAspect = width / height;
              let dw = width;
              let dh = height;

              if (imgAspect > canvasAspect) {
                dw = width;
                dh = width / imgAspect;
              } else {
                dh = height;
                dw = height * imgAspect;
              }

              const clipOffset = Math.max(0, clampedT - match.clip.startTime);
              const currentScale = evaluateKeyframeValue(
                match.clip.keyframes,
                'scale',
                clipOffset,
                match.clip.transform?.scale || 1.0
              );
              const currentPosX = evaluateKeyframeValue(
                match.clip.keyframes,
                'positionX',
                clipOffset,
                match.clip.transform?.positionX || 0
              );
              const currentPosY = evaluateKeyframeValue(
                match.clip.keyframes,
                'positionY',
                clipOffset,
                match.clip.transform?.positionY || 0
              );
              const currentRotation = evaluateKeyframeValue(
                match.clip.keyframes,
                'rotation',
                clipOffset,
                match.clip.transform?.rotation || 0
              );
              const currentOpacity = evaluateKeyframeValue(
                match.clip.keyframes,
                'opacity',
                clipOffset,
                match.clip.transform?.opacity ?? 1.0
              );

              ctx.save();
              ctx.globalAlpha = Math.max(0, Math.min(1, currentOpacity));
              ctx.translate(width / 2 + currentPosX, height / 2 + currentPosY);
              if (currentRotation !== 0) {
                ctx.rotate((currentRotation * Math.PI) / 180);
              }
              if (currentScale !== 1) {
                ctx.scale(currentScale, currentScale);
              }
              ctx.drawImage(drawSource, -dw / 2, -dh / 2, dw, dh);
              ctx.restore();
            }
          }

          for (let ovIdx = 0; ovIdx < overlayClips.length; ovIdx++) {
            const ovClip = overlayClips[ovIdx];
            if (clampedT < ovClip.startTime || clampedT >= ovClip.startTime + ovClip.duration) continue;

            let img = visualCache.getImageSync(ovClip.id);
            if (!img) {
              void visualCache.getImage(ovClip, ovIdx);
              continue;
            }

            if (img instanceof HTMLCanvasElement || (img.complete && img.naturalWidth > 0)) {
              if (ovClip.cutout?.enabled) {
                img = processImageCutout(img, `${ovClip.id}-export-modal`, ovClip.cutout);
              }

              const imgWidth = img instanceof HTMLImageElement ? img.naturalWidth : img.width;
              const imgHeight = img instanceof HTMLImageElement ? img.naturalHeight : img.height;
              const imgAspect = imgWidth / (imgHeight || 1);
              const canvasAspect = width / height;

              let dw = width;
              let dh = height;
              if (imgAspect > canvasAspect) {
                dw = width;
                dh = width / imgAspect;
              } else {
                dh = height;
                dw = height * imgAspect;
              }

              const clipOffset = Math.max(0, clampedT - ovClip.startTime);
              const currentScale = evaluateKeyframeValue(
                ovClip.keyframes,
                'scale',
                clipOffset,
                ovClip.transform?.scale || 1.0
              );
              const currentPosX = evaluateKeyframeValue(
                ovClip.keyframes,
                'positionX',
                clipOffset,
                ovClip.transform?.positionX || 0
              );
              const currentPosY = evaluateKeyframeValue(
                ovClip.keyframes,
                'positionY',
                clipOffset,
                ovClip.transform?.positionY || 0
              );
              const currentRotation = evaluateKeyframeValue(
                ovClip.keyframes,
                'rotation',
                clipOffset,
                ovClip.transform?.rotation || 0
              );
              const currentOpacity = evaluateKeyframeValue(
                ovClip.keyframes,
                'opacity',
                clipOffset,
                ovClip.transform?.opacity ?? 1.0
              );

              ctx.save();
              ctx.globalAlpha = Math.max(0, Math.min(1, currentOpacity));
              ctx.translate(width / 2 + currentPosX, height / 2 + currentPosY);
              if (currentRotation !== 0) {
                ctx.rotate((currentRotation * Math.PI) / 180);
              }
              if (currentScale !== 1) {
                ctx.scale(currentScale, currentScale);
              }
              ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
              ctx.restore();
            }
          }

          if (includeSubtitles && textClips.length > 0) {
            for (const textClip of textClips) {
              if (clampedT < textClip.startTime || clampedT >= textClip.startTime + textClip.duration) continue;
              const props = textClip.textProps;
              if (!props?.content) continue;

              ctx.save();
              const fontSize = Math.round((props.fontSize || 36) * (height / 720));
              ctx.font = `${props.fontWeight || '700'} ${fontSize}px "Plus Jakarta Sans", sans-serif`;
              ctx.textAlign = (props.textAlign as CanvasTextAlign) || 'center';
              ctx.textBaseline = 'middle';

              const textX = width / 2 + (textClip.transform?.positionX || 0);
              const textY = height * 0.8 + (textClip.transform?.positionY || 0);

              if (props.backgroundColor) {
                const metrics = ctx.measureText(props.content);
                const padX = 20;
                const padY = 10;
                ctx.fillStyle = props.backgroundColor;
                ctx.beginPath();
                ctx.roundRect(
                  textX - metrics.width / 2 - padX,
                  textY - fontSize / 2 - padY,
                  metrics.width + padX * 2,
                  fontSize + padY * 2,
                  8
                );
                ctx.fill();
              }

              if (props.strokeColor && props.strokeWidth) {
                ctx.strokeStyle = props.strokeColor;
                ctx.lineWidth = props.strokeWidth * (height / 720);
                ctx.strokeText(props.content, textX, textY);
              }

              ctx.fillStyle = props.color || '#ffffff';
              ctx.fillText(props.content, textX, textY);
              ctx.restore();
            }
          }

          if (shouldUpdateUi) {
            lastUiUpdateMs = nowMs;
            setCurrentRenderTime(clampedT);
            setCurrentRenderClipName(clipLabel);
            const previewCanvas = previewCanvasRef.current;
            if (previewCanvas) {
              const pCtx = previewCanvas.getContext('2d');
              if (pCtx) {
                pCtx.drawImage(canvas, 0, 0, previewCanvas.width, previewCanvas.height);
              }
            }
          }
        };

        return await exportVideoWithSync({
          canvas,
          audioBlobOrUrl: targetAudioUrl,
          duration: renderDuration,
          fps,
          format,
          drawFrame,
          onProgress: (pct) => {
            setExportProgress(Math.round(pct * 100));
          },
          signal: abortController.signal,
        });
      } finally {
        visualCache.disposeAll();
        clearCutoutCache();
        canvas.width = 0;
        canvas.height = 0;
      }
    };

    try {
      let finalBlob: Blob;
      let chosenMime: string;

      const webCodecs = checkWebCodecsSupport();
      if (webCodecs.supported) {
        const runDeterministicAt = async (targetRes: ExportResolution) =>
          exportDeterministicVideo({
            clips,
            tracks,
            settings,
            duration: renderDuration,
            resolution: targetRes,
            fps,
            format,
            includeAudio,
            includeSubtitles,
            masterAudioUrl: targetAudioUrl || undefined,
            onProgress: ({ progressPercent, currentTime, clipName }) => {
              setExportProgress(progressPercent);
              setCurrentRenderTime(currentTime);
              setCurrentRenderClipName(clipName);
            },
            onFrameRendered: (renderedCanvas, t) => {
              setCurrentRenderTime(t);
              const previewCanvas = previewCanvasRef.current;
              if (previewCanvas) {
                const pCtx = previewCanvas.getContext('2d');
                if (pCtx) {
                  pCtx.drawImage(renderedCanvas, 0, 0, previewCanvas.width, previewCanvas.height);
                }
              }
            },
            abortSignal: abortController.signal,
          });

        try {
          setCurrentRenderClipName(
            format === 'mp4' ? 'Encoding H.264 MP4...' : 'Encoding WebM...'
          );
          finalBlob = await runDeterministicAt(resolution);
          chosenMime = format === 'mp4' ? 'video/mp4;codecs=avc1,mp4a' : 'video/webm;codecs=vp9,opus';
        } catch (deterministicErr: unknown) {
          if (abortController.signal.aborted) throw deterministicErr;

          if (resolution !== '720p') {
            console.warn(
              `Deterministic export at ${resolution} failed, retrying hardware encoder at 720p:`,
              deterministicErr
            );
            try {
              setCurrentRenderClipName('Retrying at 720p for device compatibility...');
              finalBlob = await runDeterministicAt('720p');
              chosenMime =
                format === 'mp4' ? 'video/mp4;codecs=avc1,mp4a' : 'video/webm;codecs=vp9,opus';
            } catch (retryErr) {
              if (abortController.signal.aborted) throw retryErr;
              console.warn('720p WebCodecs retry failed, falling back to sync recorder:', retryErr);
              const res = await runSyncFallbackExport();
              finalBlob = res.blob;
              chosenMime = res.mimeType;
            }
          } else {
            console.warn('Deterministic export failed, falling back to sync recorder:', deterministicErr);
            const res = await runSyncFallbackExport();
            finalBlob = res.blob;
            chosenMime = res.mimeType;
          }
        }
      } else {
        const res = await runSyncFallbackExport();
        finalBlob = res.blob;
        chosenMime = res.mimeType;
      }

      const url = URL.createObjectURL(finalBlob);
      setDownloadUrl(url);
      setExportProgress(100);
      setIsExporting(false);
      setExportedMimeType(chosenMime);
      setExportedFileSize(`${(finalBlob.size / (1024 * 1024)).toFixed(2)} MB`);
    } catch (err: unknown) {
      console.error('Export error:', err);
      if (!abortController.signal.aborted) {
        setExportError(err instanceof Error ? err.message : 'Video export failed.');
      }
      setIsExporting(false);
    }
  };

  const handleDownload = () => {
    if (!downloadUrl) return;
    const a = document.createElement('a');
    a.href = downloadUrl;
    const safeName = (settings.name || 'video_project').replace(/[^a-zA-Z0-9_-]/g, '_');
    const isMp4 = exportedMimeType.includes('mp4') || (format === 'mp4' && !exportedMimeType.includes('webm'));
    const ext = isMp4 ? 'mp4' : 'webm';
    a.download = `${safeName}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleExportSrt = () => {
    const subtitleClips = clips
      .filter((c) => (c.type === 'text' && c.textProps?.content) || c.scriptText)
      .sort((a, b) => a.startTime - b.startTime);

    if (subtitleClips.length === 0) {
      setExportError('No subtitle or text cues found on the timeline.');
      return;
    }

    const formatSrtTime = (seconds: number) => {
      const h = Math.floor(seconds / 3600).toString().padStart(2, '0');
      const m = Math.floor((seconds % 3600) / 60).toString().padStart(2, '0');
      const s = Math.floor(seconds % 60).toString().padStart(2, '0');
      const ms = Math.floor((seconds % 1) * 1000).toString().padStart(3, '0');
      return `${h}:${m}:${s},${ms}`;
    };

    const srtContent = subtitleClips
      .map((c, i) => {
        const start = formatSrtTime(c.startTime);
        const end = formatSrtTime(c.startTime + c.duration);
        const text = c.textProps?.content || c.scriptText || c.name;
        return `${i + 1}\n${start} --> ${end}\n${text}\n`;
      })
      .join('\n');

    const blob = new Blob([srtContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeName = (settings.name || 'subtitles').replace(/[^a-zA-Z0-9_-]/g, '_');
    a.download = `${safeName}.srt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleCancelExport = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    setIsExporting(false);
    setCurrentRenderClipName('Export Cancelled');
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
      <div
        className="fixed inset-0"
        onClick={() => {
          if (!isExporting) onClose();
        }}
      />

      {/* Modal Dialog */}
      <div
        id="export-modal"
        className="relative w-full max-w-lg bg-[#181818] border border-[#333] rounded-xl shadow-2xl flex flex-col overflow-hidden z-[70] select-none text-xs text-[#ccc]"
      >
        {/* Header */}
        <div className="p-3.5 bg-[#121212] border-b border-[#262626] flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <div className="w-6 h-6 rounded bg-[#00d2ff] flex items-center justify-center text-black font-bold shadow">
              <Download className="w-3.5 h-3.5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white flex items-center space-x-1.5">
                <span>Export Video</span>
                <span className="text-[9px] font-mono font-normal px-1.5 py-0.2 rounded bg-[#00e676]/15 text-[#00e676] border border-[#00e676]/30 flex items-center space-x-1">
                  <Activity className="w-2.5 h-2.5" />
                  <span>AUDIO-LOCKED SYNC</span>
                </span>
              </h2>
              <p className="text-[10px] text-[#777]">Hardware Audio-Clocked Exporter (Zero Desync)</p>
            </div>
          </div>
          {!isExporting && (
            <button
              onClick={onClose}
              className="p-1 rounded text-[#888] hover:text-white hover:bg-[#282828] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-4 space-y-3.5 max-h-[80vh] overflow-y-auto">
          {/* File Output Info Card */}
          <div className="p-3 rounded-lg bg-[#121212] border border-[#2b2b2b] flex items-center justify-between">
            <div className="min-w-0 flex-1 mr-2">
              <p className="font-semibold text-white truncate">
                {settings.name}.{format}
              </p>
              <p className="text-[11px] text-[#777]">
                Duration: {effectiveDuration.toFixed(1)}s • {clips.length} Clips • Est: ~{estimatedMb} MB
              </p>
            </div>
            <div className="flex items-center space-x-1.5 shrink-0">
              <span className="text-[10px] font-mono text-[#00d2ff] bg-[#00d2ff]/10 px-2 py-0.5 rounded border border-[#00d2ff]/20">
                {resolution.toUpperCase()}
              </span>
              <span className="text-[10px] font-mono text-[#00e676] bg-[#00e676]/10 px-2 py-0.5 rounded border border-[#00e676]/20">
                {settings.aspectRatio}
              </span>
            </div>
          </div>

          {/* Export Settings (Configurable prior to export) */}
          {!isExporting && !downloadUrl && (
            <div className="space-y-3.5">
              {/* Export Range Selector */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold text-[#aaa] flex items-center space-x-1">
                    <Clock className="w-3.5 h-3.5 text-[#00d2ff]" />
                    <span>Export Duration Range</span>
                  </label>
                  <span className="text-[10px] text-[#00d2ff] font-mono font-medium">
                    {effectiveDuration.toFixed(1)}s output
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5 bg-[#121212] p-1 rounded border border-[#282828]">
                  <button
                    onClick={() => setExportRange('preview15')}
                    className={`py-1.5 px-2 rounded text-center text-[11px] transition-colors cursor-pointer ${
                      exportRange === 'preview15'
                        ? 'bg-[#252525] text-[#00d2ff] font-bold shadow border border-[#00d2ff]/40'
                        : 'text-[#888] hover:text-[#ccc]'
                    }`}
                  >
                    <div>15s Quick Clip</div>
                    <div className="text-[9px] text-[#666]">Fast Preview</div>
                  </button>
                  <button
                    onClick={() => setExportRange('active30')}
                    className={`py-1.5 px-2 rounded text-center text-[11px] transition-colors cursor-pointer ${
                      exportRange === 'active30'
                        ? 'bg-[#252525] text-[#00d2ff] font-bold shadow border border-[#00d2ff]/40'
                        : 'text-[#888] hover:text-[#ccc]'
                    }`}
                  >
                    <div>30s Highlight</div>
                    <div className="text-[9px] text-[#666]">Reel / Short</div>
                  </button>
                  <button
                    onClick={() => setExportRange('full')}
                    className={`py-1.5 px-2 rounded text-center text-[11px] transition-colors cursor-pointer ${
                      exportRange === 'full'
                        ? 'bg-[#252525] text-[#00d2ff] font-bold shadow border border-[#00d2ff]/40'
                        : 'text-[#888] hover:text-[#ccc]'
                    }`}
                  >
                    <div>Full Timeline</div>
                    <div className="text-[9px] text-[#666]">{duration.toFixed(0)}s Project</div>
                  </button>
                </div>
              </div>

              {/* Subtitles & Audio Toggles (Captions default to OFF) */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIncludeSubtitles(!includeSubtitles)}
                  className={`p-2.5 rounded-lg border text-left flex items-center justify-between transition-all cursor-pointer ${
                    includeSubtitles
                      ? 'bg-[#15242b] border-[#00d2ff]/50 text-white'
                      : 'bg-[#141414] border-[#282828] text-[#777]'
                  }`}
                >
                  <div className="flex items-center space-x-2">
                    <Type className={`w-3.5 h-3.5 ${includeSubtitles ? 'text-[#00d2ff]' : 'text-[#666]'}`} />
                    <div>
                      <div className="text-[11px] font-semibold">Burn-in Captions</div>
                      <div className="text-[9px] text-[#777]">
                        {includeSubtitles ? 'Text track included' : 'Clean (No text)'}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`text-[9px] px-1.5 py-0.5 rounded font-bold ${
                      includeSubtitles ? 'bg-[#00d2ff]/20 text-[#00d2ff]' : 'bg-[#222] text-[#666]'
                    }`}
                  >
                    {includeSubtitles ? 'ON' : 'OFF'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setIncludeAudio(!includeAudio)}
                  className={`p-2.5 rounded-lg border text-left flex items-center justify-between transition-all cursor-pointer ${
                    includeAudio
                      ? 'bg-[#15281e] border-[#00e676]/50 text-white'
                      : 'bg-[#141414] border-[#282828] text-[#777]'
                  }`}
                >
                  <div className="flex items-center space-x-2">
                    {includeAudio ? (
                      <Volume2 className="w-3.5 h-3.5 text-[#00e676]" />
                    ) : (
                      <VolumeX className="w-3.5 h-3.5 text-[#666]" />
                    )}
                    <div>
                      <div className="text-[11px] font-semibold">Include Audio</div>
                      <div className="text-[9px] text-[#777]">
                        {includeAudio ? 'Pre-decoded PCM' : 'Muted Video'}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`text-[9px] px-1.5 py-0.5 rounded font-bold ${
                      includeAudio ? 'bg-[#00e676]/20 text-[#00e676]' : 'bg-[#222] text-[#666]'
                    }`}
                  >
                    {includeAudio ? 'ON' : 'OFF'}
                  </span>
                </button>
              </div>

              {/* Resolution, FPS, Format Grid */}
              <div className="grid grid-cols-3 gap-2.5">
                {/* Resolution */}
                <div className="space-y-1">
                  <label className="text-[10px] font-semibold text-[#888]">Resolution</label>
                  <div className="flex bg-[#121212] p-0.5 rounded border border-[#282828]">
                    {(['720p', '1080p', '1440p', '4k'] as const).map((r) => (
                      <button
                        key={r}
                        onClick={() => setResolution(r)}
                        className={`flex-1 py-1 rounded text-center uppercase font-mono text-[9px] transition-colors cursor-pointer ${
                          resolution === r ? 'bg-[#252525] text-[#00d2ff] font-bold shadow' : 'text-[#777]'
                        }`}
                      >
                        {r === '1440p' ? '2K' : r}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Frame Rate */}
                <div className="space-y-1">
                  <label className="text-[10px] font-semibold text-[#888]">Frame Rate</label>
                  <div className="flex bg-[#121212] p-0.5 rounded border border-[#282828]">
                    {([24, 30, 60] as const).map((f) => (
                      <button
                        key={f}
                        onClick={() => setFps(f)}
                        className={`flex-1 py-1 rounded text-center font-mono text-[10px] transition-colors cursor-pointer ${
                          fps === f ? 'bg-[#252525] text-[#00d2ff] font-bold shadow' : 'text-[#777]'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Format */}
                <div className="space-y-1">
                  <label className="text-[10px] font-semibold text-[#888]">Container</label>
                  <div className="flex bg-[#121212] p-0.5 rounded border border-[#282828]">
                    {(['webm', 'mp4'] as const).map((fmt) => (
                      <button
                        key={fmt}
                        onClick={() => setFormat(fmt)}
                        className={`flex-1 py-1 rounded text-center uppercase font-mono text-[10px] transition-colors cursor-pointer ${
                          format === fmt ? 'bg-[#252525] text-[#00d2ff] font-bold shadow' : 'text-[#777]'
                        }`}
                      >
                        {fmt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {effectiveDuration > 120 && (resolution === '1440p' || resolution === '4k') && (
                <div className="p-2 rounded bg-[#2a1f10] border border-[#ffb300]/30 text-[10px] text-[#ffd180]">
                  Long timeline ({Math.round(effectiveDuration)}s): 720p or 1080p is recommended on mobile browsers to prevent memory exhaustion.
                </div>
              )}

              {/* SRT Subtitle Download Link */}
              <div className="pt-1 flex items-center justify-between border-t border-[#252525] text-[11px]">
                <span className="text-[#888]">Need separate subtitle file?</span>
                <button
                  type="button"
                  onClick={handleExportSrt}
                  className="text-[#00d2ff] hover:underline flex items-center space-x-1 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Download .SRT</span>
                </button>
              </div>
            </div>
          )}

          {/* Render Preview Screen */}
          {(isExporting || downloadUrl) && (
            <div className="p-3 bg-[#111] border border-[#282828] rounded-lg space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-white flex items-center space-x-1.5">
                  <Video className="w-3.5 h-3.5 text-[#00d2ff]" />
                  <span>{isExporting ? 'Hardware Audio-Locked Rendering' : 'Rendered Output Preview'}</span>
                </span>
                <span className="font-mono text-[10px] text-[#aaa]">
                  {formatTimecode(currentRenderTime)} / {formatTimecode(effectiveDuration)}
                </span>
              </div>

              {/* In-Modal Player or Canvas */}
              <div className="w-full aspect-video bg-black rounded-lg overflow-hidden flex items-center justify-center border border-[#222] relative">
                {downloadUrl ? (
                  <video
                    src={downloadUrl}
                    controls
                    autoPlay
                    playsInline
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <canvas
                    ref={previewCanvasRef}
                    width={320}
                    height={180}
                    className="w-full h-full object-contain"
                  />
                )}

                {isExporting && (
                  <div className="absolute bottom-2 left-2 right-2 bg-black/70 backdrop-blur-sm px-2.5 py-1 rounded text-[10px] font-mono text-[#00d2ff] flex items-center justify-between border border-[#00d2ff]/30">
                    <span className="truncate max-w-[200px]">{currentRenderClipName}</span>
                    <span>{Math.round(currentRenderTime * fps)} / {Math.round(effectiveDuration * fps)} frames</span>
                  </div>
                )}
              </div>

              {/* Progress Bar */}
              <div className="space-y-1">
                <div className="flex justify-between text-[10px] text-[#888]">
                  <span>
                    {isExporting
                      ? format === 'mp4'
                        ? 'Rendering H.264 MP4 frames...'
                        : 'Recording WebM frames synced to audio...'
                      : 'Rendering Complete'}
                  </span>
                  <span className="font-mono text-[#00d2ff] font-bold">{exportProgress}%</span>
                </div>
                <div className="h-1.5 w-full bg-[#222] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#00d2ff] transition-all duration-100 ease-out"
                    style={{ width: `${exportProgress}%` }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Success Card with Download Stats */}
          {downloadUrl && (
            <div className="p-3.5 bg-[#12281c] border border-[#00e676]/40 rounded-lg space-y-2 text-[#00e676]">
              <div className="flex items-center space-x-2">
                <Check className="w-4 h-4 stroke-[3]" />
                <span className="font-bold text-white text-xs">Video Export Complete!</span>
              </div>
              <p className="text-[11px] text-[#a0d8b5]">
                {exportedMimeType.includes('mp4')
                  ? 'Your video was successfully exported as an authentic MP4 (H.264 + AAC) container, fully compatible with all players, iPhones, Androids, and social media platforms.'
                  : 'Your video was exported as WebM with sample-accurate audio clock synchronization.'}
              </p>
              <div className="flex items-center space-x-2 pt-1 font-mono text-[10px] text-white/80">
                <span className="px-2 py-0.5 rounded bg-black/40 border border-[#00e676]/30">
                  Size: {exportedFileSize}
                </span>
                <span className="px-2 py-0.5 rounded bg-black/40 border border-[#00e676]/30">
                  Res: {resolution.toUpperCase()}
                </span>
                <span className="px-2 py-0.5 rounded bg-black/40 border border-[#00e676]/30">
                  FPS: {fps}
                </span>
                <span className="px-2 py-0.5 rounded bg-black/40 border border-[#00e676]/30">
                  Mime: {exportedMimeType}
                </span>
              </div>
            </div>
          )}

          {/* Error Message */}
          {exportError && (
            <div className="p-3 bg-[#2a1313] border border-[#ff5252]/40 rounded-lg flex items-center space-x-2 text-[#ff5252]">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span className="text-[11px]">{exportError}</span>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-3.5 bg-[#121212] border-t border-[#262626] flex items-center justify-between">
          {isExporting ? (
            <button
              onClick={handleCancelExport}
              className="px-3 py-1.5 rounded text-[#ff7070] hover:bg-[#282020] transition-colors cursor-pointer"
            >
              Cancel Render
            </button>
          ) : (
            <button
              onClick={onClose}
              className="px-3 py-1.5 rounded text-[#aaa] hover:text-white hover:bg-[#252525] transition-colors cursor-pointer"
            >
              {downloadUrl ? 'Close' : 'Cancel'}
            </button>
          )}

          {downloadUrl ? (
            <div className="flex items-center space-x-2">
              <button
                onClick={() => {
                  setDownloadUrl(null);
                  setExportProgress(0);
                }}
                className="px-3 py-1.5 rounded bg-[#252525] hover:bg-[#303030] text-[#ccc] hover:text-white font-medium flex items-center space-x-1 cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Re-Export</span>
              </button>
              <button
                id="export-download-file-btn"
                onClick={handleDownload}
                className="px-5 py-2 rounded-lg bg-[#00e676] hover:bg-[#00c853] text-black font-bold flex items-center space-x-2 shadow-lg cursor-pointer transition-transform active:scale-95"
              >
                <Download className="w-4 h-4 stroke-[2.5]" />
                <span>Download Video</span>
              </button>
            </div>
          ) : (
            <button
              id="export-start-render-btn"
              onClick={handleStartExport}
              disabled={isExporting}
              className="px-5 py-2 rounded-lg bg-[#00d2ff] hover:bg-[#00bfe6] text-black font-bold flex items-center space-x-2 shadow-lg transition-transform active:scale-95 cursor-pointer disabled:opacity-50"
            >
              <Film className="w-4 h-4 stroke-[2.5]" />
              <span>{isExporting ? 'Exporting Video...' : 'Compile & Export'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
