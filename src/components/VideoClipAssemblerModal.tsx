import React, { useState, useRef, useMemo } from 'react';
import {
  X,
  Sparkles,
  Music,
  FileText,
  Upload,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  FolderArchive,
  Layers,
  Check,
  Film,
  FolderOpen,
  Repeat,
  Scissors,
  VolumeX,
  Volume2,
  CheckCheck,
  Search,
  ChevronLeft,
  ChevronRight,
  Clock,
  Trash2,
} from 'lucide-react';
import { AiMatchingWorkerReturn } from '../hooks/useAiMatchingWorker';
import { SrtCue } from '../types';

interface VideoClipAssemblerModalProps {
  isOpen: boolean;
  onClose: () => void;
  worker: AiMatchingWorkerReturn;
}

export const VideoClipAssemblerModal: React.FC<VideoClipAssemblerModalProps> = ({
  isOpen,
  onClose,
  worker,
}) => {
  const {
    selectedAudio,
    scriptText,
    setScriptText,
    scriptBeats,
    matchedBeatsData,
    validationResult,
    shortClipMode,
    setShortClipMode,
    muteBrollAudio,
    setMuteBrollAudio,
    isGeneratingSampleVideos,
    handleAudioUpload,
    handleImageFilesUpload,
    handleGenerateSampleVideoClips,
    handleZipUpload,
    handleScriptUpload,
    runMatchImages,
    runAnalyzeAudio,
    runBuildTimeline,
    handleManualAssignImage,
    availableVisualPool,
    srtCues,
    rawSrtText,
    handleSrtUpload,
    handleSrtTextChange,
    handleClearSrt,
  } = worker;

  const audioInputRef = useRef<HTMLInputElement>(null);
  const zipInputRef = useRef<HTMLInputElement>(null);
  const clipsInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const scriptFileInputRef = useRef<HTMLInputElement>(null);
  const srtFileInputRef = useRef<HTMLInputElement>(null);

  const [manualPickerBeatIndex, setManualPickerBeatIndex] = useState<number | null>(null);
  const [timelineBuiltNotice, setTimelineBuiltNotice] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'matched' | 'unmatched'>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState<number>(25);

  const filteredBeats = useMemo(() => {
    return matchedBeatsData.filter((b) => {
      if (filterStatus === 'matched' && !b.isMatched) return false;
      if (filterStatus === 'unmatched' && b.isMatched) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        String(b.beatIndex).includes(q) ||
        String(b.id).toLowerCase().includes(q) ||
        b.scriptText.toLowerCase().includes(q) ||
        (b.matchedFilename && b.matchedFilename.toLowerCase().includes(q))
      );
    });
  }, [matchedBeatsData, filterStatus, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredBeats.length / itemsPerPage));
  const effectivePage = Math.min(currentPage, totalPages);
  const paginatedBeats =
    itemsPerPage === -1
      ? filteredBeats
      : filteredBeats.slice((effectivePage - 1) * itemsPerPage, effectivePage * itemsPerPage);

  if (!isOpen) return null;

  const isTimelineBuildReady =
    (scriptBeats.length > 0 || availableVisualPool.length > 0) &&
    validationResult.errors.length === 0;

  const handleBuildTimelineClick = () => {
    if (!isTimelineBuildReady) return;
    if (scriptBeats.length === 0 && availableVisualPool.length > 0) {
      const generated = availableVisualPool
        .map((img, i) => `${i + 1}. ${img.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]/g, ' ')}`)
        .join('\n');
      setScriptText(generated);
    }
    runBuildTimeline();
    setTimelineBuiltNotice(
      `Timeline assembled! Video clips trimmed/fitted to SRT timestamps on V1 with zero gaps (${
        muteBrollAudio ? 'B-roll muted' : 'B-roll audio active'
      }).`
    );
    setTimeout(() => {
      setTimelineBuiltNotice(null);
      onClose();
    }, 1200);
  };

  const videoClipsCount = availableVisualPool.filter((m) => m.type === 'video').length;

  return (
    <div
      id="video-clip-assembler-overlay"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.aac"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleAudioUpload(f);
        }}
      />
      <input
        ref={zipInputRef}
        type="file"
        accept=".zip,application/zip"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleZipUpload(f);
        }}
      />
      <input
        ref={clipsInputRef}
        type="file"
        accept="video/*,.mp4,.mov,.webm,.m4v,.mkv"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleImageFilesUpload(e.target.files);
          }
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleImageFilesUpload(e.target.files);
          }
        }}
      />
      <input
        ref={scriptFileInputRef}
        type="file"
        accept=".txt,.srt,.json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleScriptUpload(f);
        }}
      />
      <input
        ref={srtFileInputRef}
        type="file"
        accept=".srt,.txt,.vtt"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleSrtUpload(f);
        }}
      />

      <div className="bg-[#12161f] border border-[#26354a] w-full max-w-6xl max-h-[92vh] rounded-2xl shadow-2xl flex flex-col overflow-hidden text-slate-200">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#26354a] bg-[#171d29] flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#10b981] to-[#00d2ff] flex items-center justify-center text-white shadow-lg">
              <Film className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold tracking-wide text-white flex items-center space-x-2">
                <span>VIDEO CLIP ASSEMBLER</span>
                <span className="text-[11px] font-mono font-semibold bg-[#10b981]/20 text-[#34d399] px-2 py-0.5 rounded-full border border-[#10b981]/30">
                  SRT-Authoritative • Zero Gaps
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Matches Video Clips (.MP4/.MOV/.WEBM) to Script Beats • Auto-Trims/Loops to SRT Timestamps • Mutes B-Roll Audio
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <button
              type="button"
              disabled={isGeneratingSampleVideos}
              onClick={() => handleGenerateSampleVideoClips()}
              className="px-3 py-1.5 rounded-lg bg-[#10b981]/15 hover:bg-[#10b981]/25 text-[#34d399] border border-[#10b981]/40 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              {isGeneratingSampleVideos
                ? '⏳ Generating Video Bin...'
                : '🎬 Load Sample 14-Clip Video Bin + SRT'}
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-[#222c3d] transition-colors"
              title="Close Video Clip Assembler"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {timelineBuiltNotice && (
          <div className="bg-[#00e676]/20 border-b border-[#00e676]/40 px-6 py-2.5 text-xs text-[#00e676] font-semibold flex items-center space-x-2 shrink-0">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{timelineBuiltNotice}</span>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* 4 Inputs */}
          <div className="space-y-4">
            <div className="text-xs font-bold uppercase tracking-wider text-[#34d399] flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Layers className="w-4 h-4" />
                <span>Video Clip Assembler Inputs (Voiceover + SRT + Script Beats + Video Clips Bin)</span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {/* 1. Script Beats */}
              <div className="bg-[#18202d] border border-[#2a384d] rounded-xl p-4 flex flex-col justify-between space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <FileText className="w-4 h-4 text-[#00d2ff]" />
                    <span className="text-sm font-bold text-white">1. Script Beats</span>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#222c3d] text-slate-300">
                    {scriptBeats.length} Beats
                  </span>
                </div>
                <textarea
                  value={scriptText}
                  onChange={(e) => setScriptText(e.target.value)}
                  placeholder={`1. At 8:17 on a Tuesday morning,\n2. the lights go out.`}
                  rows={5}
                  className="w-full bg-[#10141d] border border-[#2a384d] rounded-lg p-2.5 text-xs font-mono text-slate-200 placeholder-slate-500 focus:outline-none focus:border-[#00d2ff] resize-none leading-relaxed"
                />
                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => scriptFileInputRef.current?.click()}
                    className="text-xs px-3 py-1.5 rounded-lg bg-[#222c3d] hover:bg-[#2b394e] text-slate-200 border border-slate-700 flex items-center space-x-1.5 transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Script</span>
                  </button>
                  <span className="text-[10px] text-slate-400 font-mono">Numbered lines</span>
                </div>
              </div>

              {/* 2. SRT Subtitles */}
              <div className="bg-[#18202d] border border-[#2a384d] rounded-xl p-4 flex flex-col justify-between space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <Clock className="w-4 h-4 text-[#00e676]" />
                    <span className="text-sm font-bold text-white">2. SRT Subtitles</span>
                  </div>
                  <div className="flex items-center space-x-1">
                    {srtCues.length > 0 && (
                      <button
                        type="button"
                        onClick={handleClearSrt}
                        className="text-[10px] px-1.5 py-0.5 rounded bg-[#ff1744]/20 text-[#ff5252]"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#222c3d] text-[#00e676]">
                      {srtCues.length} Cues
                    </span>
                  </div>
                </div>
                <textarea
                  value={rawSrtText}
                  onChange={(e) => handleSrtTextChange(e.target.value)}
                  placeholder={`1\n00:00:00,000 --> 00:00:01,800\nAt 8:17 on a Tuesday morning,`}
                  rows={5}
                  className="w-full bg-[#10141d] border border-[#2a384d] rounded-lg p-2.5 text-xs font-mono text-slate-200 placeholder-slate-500 focus:outline-none focus:border-[#00e676] resize-none leading-relaxed"
                />
                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => srtFileInputRef.current?.click()}
                    className="text-xs px-3 py-1.5 rounded-lg bg-[#222c3d] hover:bg-[#2b394e] text-slate-200 border border-slate-700 flex items-center space-x-1.5 transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5 text-[#00e676]" />
                    <span>Upload .SRT</span>
                  </button>
                  <span className="text-[10px] text-[#00e676] font-mono">Exact Timestamps</span>
                </div>
              </div>

              {/* 3. Voiceover Audio */}
              <div className="bg-[#18202d] border border-[#2a384d] rounded-xl p-4 flex flex-col justify-between space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <Music className="w-4 h-4 text-[#00d2ff]" />
                    <span className="text-sm font-bold text-white">3. Voiceover Audio</span>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#222c3d] text-slate-300">
                    {selectedAudio ? `${selectedAudio.duration.toFixed(2)}s` : 'Not loaded'}
                  </span>
                </div>
                <div className="bg-[#10141d] border border-[#2a384d] rounded-lg p-2.5 min-h-[110px] max-h-[110px] flex flex-col justify-center space-y-2">
                  {selectedAudio ? (
                    <>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono text-slate-300 truncate max-w-[130px]">
                          {selectedAudio.name}
                        </span>
                        <span className="text-[10px] text-[#00e676] font-mono font-bold">
                          {selectedAudio.duration.toFixed(2)}s
                        </span>
                      </div>
                      <div className="h-8 flex items-center space-x-0.5 bg-[#141a24] p-1 rounded overflow-hidden">
                        {(selectedAudio.peaks.length > 0 ? selectedAudio.peaks.slice(0, 45) : Array(35).fill(0.4)).map(
                          (peak, idx) => (
                            <div
                              key={idx}
                              style={{ height: `${Math.max(10, Math.min(100, peak * 100))}%` }}
                              className="flex-1 bg-gradient-to-t from-[#00d2ff]/60 to-[#00d2ff] rounded-xs"
                            />
                          )
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="h-full flex flex-col items-center justify-center text-center p-2 text-slate-500">
                      <Music className="w-5 h-5 mb-1 text-slate-600" />
                      <p className="text-xs">No voiceover loaded</p>
                      <p className="text-[10px] text-slate-600">MP3 / WAV placed on Voiceover track</p>
                    </div>
                  )}
                </div>
                <div className="flex items-center space-x-2 pt-1">
                  <button
                    type="button"
                    onClick={() => audioInputRef.current?.click()}
                    className="flex-1 text-xs px-2.5 py-1.5 rounded-lg bg-[#222c3d] hover:bg-[#2b394e] text-slate-200 border border-slate-700 flex items-center justify-center space-x-1.5 transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload MP3/WAV</span>
                  </button>
                </div>
              </div>

              {/* 4. Video Clips Bin */}
              <div className="bg-[#18202d] border border-[#2a384d] rounded-xl p-4 flex flex-col justify-between space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <Film className="w-4 h-4 text-[#34d399]" />
                    <span className="text-sm font-bold text-white">4. Video Clips Bin</span>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#222c3d] text-slate-300">
                    {availableVisualPool.length} ({videoClipsCount} Videos)
                  </span>
                </div>
                <div className="bg-[#10141d] border border-[#2a384d] rounded-lg p-2.5 min-h-[110px] max-h-[110px] overflow-y-auto space-y-1.5">
                  {availableVisualPool.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center p-2 text-slate-500">
                      <Film className="w-5 h-5 mb-1 text-slate-600" />
                      <p className="text-xs">No video clips loaded yet</p>
                      <p className="text-[10px] text-slate-600">Upload .MP4/.MOV/.WEBM, Folder, or .ZIP</p>
                    </div>
                  ) : (
                    availableVisualPool.map((img, i) => (
                      <div
                        key={img.id || i}
                        className="flex items-center justify-between bg-[#171d29] px-2 py-1 rounded border border-slate-800 text-[11px] text-slate-300 truncate"
                      >
                        <div className="flex items-center space-x-2 min-w-0">
                          {img.thumbnailUrl ? (
                            <img
                              src={img.thumbnailUrl}
                              alt=""
                              className="w-6 h-4 rounded object-cover shrink-0"
                            />
                          ) : (
                            <Film className="w-4 h-4 text-slate-500 shrink-0" />
                          )}
                          <span className="truncate font-mono">{img.originalFilename || img.name}</span>
                        </div>
                        <span className="text-[9px] font-mono text-[#34d399] ml-1.5 shrink-0">
                          {img.type === 'video' ? `${(img.duration || 0).toFixed(1)}s` : 'IMG'}
                        </span>
                      </div>
                    ))
                  )}
                </div>
                <div className="flex items-center space-x-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => clipsInputRef.current?.click()}
                    className="flex-1 text-xs px-2 py-1.5 rounded-lg bg-[#222c3d] hover:bg-[#2b394e] text-slate-200 border border-slate-700 flex items-center justify-center space-x-1 transition-colors"
                  >
                    <Film className="w-3.5 h-3.5 text-[#34d399]" />
                    <span>Clips</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => folderInputRef.current?.click()}
                    className="text-xs px-2 py-1.5 rounded-lg bg-[#222c3d] hover:bg-[#2b394e] text-slate-200 border border-slate-700 flex items-center space-x-1 transition-colors"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-[#00e676]" />
                    <span>Folder</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => zipInputRef.current?.click()}
                    className="text-xs px-2 py-1.5 rounded-lg bg-[#222c3d] hover:bg-[#2b394e] text-slate-200 border border-slate-700 flex items-center space-x-1 transition-colors"
                  >
                    <FolderArchive className="w-3.5 h-3.5 text-[#00d2ff]" />
                    <span>.ZIP</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Timing & Trimming Rules */}
          <div className="bg-[#18202d] border border-[#2a384d] rounded-xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#26354a] pb-3">
              <div className="flex items-center space-x-2">
                <Scissors className="w-4 h-4 text-[#34d399]" />
                <span className="text-xs font-bold uppercase tracking-wider text-white">
                  Video Timing &amp; Trimming Rules
                </span>
                <span className="text-[11px] text-slate-400">
                  (Longer clips auto-trim from 00:00:00 to exact SRT beat duration)
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center space-x-2">
                  <span className="text-xs text-slate-300 flex items-center space-x-1">
                    <Repeat className="w-3.5 h-3.5 text-[#34d399]" />
                    <span>Shorter Clips:</span>
                  </span>
                  <div className="flex items-center space-x-1 bg-[#10141d] p-1 rounded-lg border border-[#2a384d]">
                    {(
                      [
                        { id: 'loop', label: 'Loop Clip' },
                        { id: 'freeze', label: 'Freeze Last Frame' },
                        { id: 'stretch', label: 'Smooth Extend' },
                      ] as const
                    ).map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => setShortClipMode(mode.id)}
                        className={`px-2.5 py-1 rounded text-xs font-mono transition-colors cursor-pointer ${
                          shortClipMode === mode.id
                            ? 'bg-[#10b981]/20 text-[#34d399] border border-[#10b981]/40 font-bold'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setMuteBrollAudio(!muteBrollAudio)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono flex items-center space-x-1.5 border transition-colors cursor-pointer ${
                    muteBrollAudio
                      ? 'bg-[#132a20] text-[#00e676] border-[#00e676]/40 font-bold'
                      : 'bg-[#222c3d] text-slate-300 border-slate-700'
                  }`}
                >
                  {muteBrollAudio ? (
                    <>
                      <VolumeX className="w-3.5 h-3.5" />
                      <span>Mute B-Roll Audio: ON</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="w-3.5 h-3.5" />
                      <span>Mute B-Roll Audio: OFF</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={runMatchImages}
                className="px-4 py-3 rounded-xl bg-gradient-to-r from-[#00d2ff]/20 to-[#0091ea]/30 hover:from-[#00d2ff]/30 hover:to-[#0091ea]/40 border border-[#00d2ff]/50 text-white font-semibold flex flex-col items-center justify-center space-y-1 transition-all shadow-md cursor-pointer"
              >
                <div className="flex items-center space-x-1.5 text-[#00d2ff]">
                  <Film className="w-4 h-4" />
                  <span className="text-sm font-bold">Match Video Clips</span>
                </div>
                <span className="text-[10px] text-slate-300 font-normal">
                  Step 1: Match Filename Keywords, Numbers &amp; Topics
                </span>
              </button>

              <button
                type="button"
                onClick={runAnalyzeAudio}
                className="px-4 py-3 rounded-xl bg-gradient-to-r from-[#00e676]/20 to-[#00b248]/30 hover:from-[#00e676]/30 hover:to-[#00b248]/40 border border-[#00e676]/50 text-white font-semibold flex flex-col items-center justify-center space-y-1 transition-all shadow-md cursor-pointer"
              >
                <div className="flex items-center space-x-1.5 text-[#00e676]">
                  <Music className="w-4 h-4" />
                  <span className="text-sm font-bold">Lock SRT &amp; Trim Durations</span>
                </div>
                <span className="text-[10px] text-slate-300 font-normal">
                  Step 2: Calculate Exact SRT Start/End &amp; Clip Fit
                </span>
              </button>

              <button
                type="button"
                disabled={!isTimelineBuildReady}
                onClick={handleBuildTimelineClick}
                className={`px-4 py-3 rounded-xl font-semibold flex flex-col items-center justify-center space-y-1 transition-all shadow-md ${
                  isTimelineBuildReady
                    ? 'bg-gradient-to-r from-[#10b981] to-[#00d2ff] hover:opacity-95 text-black border border-white/30 cursor-pointer'
                    : 'bg-[#222c3d] text-slate-500 border border-slate-800 cursor-not-allowed'
                }`}
              >
                <div className="flex items-center space-x-1.5">
                  <Sparkles className="w-4 h-4" />
                  <span className="text-sm font-bold">Assemble Video Timeline</span>
                </div>
                <span className="text-[10px] opacity-80 font-normal">
                  {isTimelineBuildReady
                    ? `Place ${validationResult.beatCount} trimmed clips on V1 (Zero Gaps)`
                    : 'Requires Script, SRT/Audio, & Video Clips'}
                </span>
              </button>
            </div>
          </div>

          {/* Review List */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center space-x-2">
                <CheckCheck className="w-4 h-4 text-[#34d399]" />
                <span>Matched Beats &amp; Video Clip Trim Plan</span>
              </div>
              <div className="flex items-center space-x-3 text-xs font-mono">
                <span className="text-slate-300">
                  Beats: <strong className="text-white">{validationResult.beatCount}</strong>
                </span>
                <span className="text-[#00e676]">
                  Matched: <strong>{validationResult.matchedCount}</strong>
                </span>
              </div>
            </div>

            {matchedBeatsData.length > 0 && (
              <div className="bg-[#18202d] border border-[#2a384d] rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setCurrentPage(1);
                    }}
                    placeholder="Search beats by text, video clip filename, or #..."
                    className="w-full bg-[#10141d] border border-[#2a384d] rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#34d399]"
                  />
                </div>
                <div className="flex items-center space-x-1 bg-[#10141d] p-0.5 rounded-lg border border-[#2a384d]">
                  {(['all', 'matched', 'unmatched'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => {
                        setFilterStatus(st);
                        setCurrentPage(1);
                      }}
                      className={`px-2.5 py-1 rounded-md font-medium capitalize ${
                        filterStatus === st
                          ? 'bg-[#222c3d] text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {paginatedBeats.map((beat) => {
              const isMatched = beat.isMatched && beat.matchedImage;
              const isSelectingManual = manualPickerBeatIndex === beat.beatIndex;
              const durationSec = Math.round((beat.audioEnd - beat.audioStart) * 1000) / 1000;
              const matchedCues = beat.matchedSrtCues
                .map((id) => srtCues.find((c) => c.id === id))
                .filter((c): c is SrtCue => Boolean(c));

              return (
                <div
                  key={beat.beatIndex}
                  className="bg-[#18202d] border border-[#2a384d] rounded-xl p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700/60 pb-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-mono font-bold text-[#34d399] bg-[#10b981]/15 px-2.5 py-0.5 rounded border border-[#10b981]/30">
                        BEAT {beat.id}
                      </span>
                      {beat.clipFitSummary && (
                        <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-[#7c4dff]/20 text-[#b388ff] border border-[#7c4dff]/40">
                          ✂️ {beat.clipFitSummary}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center space-x-2">
                      <span className="text-xs font-mono font-bold text-[#00e676]">
                        {beat.audioStart.toFixed(2)}s &rarr; {beat.audioEnd.toFixed(2)}s
                      </span>
                      <span className="text-[11px] font-mono text-[#00d2ff] bg-[#00d2ff]/10 px-2 py-0.5 rounded">
                        {durationSec.toFixed(2)}s
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1 flex-1">
                      <p className="text-sm font-semibold text-white">"{beat.scriptText}"</p>
                      {matchedCues.length > 0 && (
                        <p className="text-xs font-mono text-slate-400">
                          SRT #{matchedCues.map((c) => c.id).join(', #')}: "{matchedCues.map((c) => c.text).join(' ')}"
                        </p>
                      )}
                    </div>

                    <div className="flex items-center space-x-3 bg-[#10141d] p-2.5 rounded-lg border border-slate-800 shrink-0">
                      {isMatched && beat.matchedImage?.thumbnailUrl && (
                        <img
                          src={beat.matchedImage.thumbnailUrl}
                          alt=""
                          className="w-16 h-10 rounded object-cover border border-slate-700"
                        />
                      )}
                      <div className="text-right">
                        <div className="text-xs font-mono text-[#00e676] font-bold flex items-center justify-end space-x-1">
                          {isMatched ? (
                            <>
                              <Check className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate max-w-[140px]">{beat.matchedFilename}</span>
                            </>
                          ) : (
                            <>
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                              <span className="text-amber-400">UNASSIGNED</span>
                            </>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {beat.matchedImage?.type === 'video'
                            ? `Video (${(beat.sourceDuration || beat.matchedImage?.duration || 0).toFixed(1)}s src)`
                            : `Match: ${Math.round(beat.matchConfidence * 100)}%`}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setManualPickerBeatIndex(isSelectingManual ? null : beat.beatIndex)
                        }
                        className="text-[11px] px-2.5 py-1 rounded bg-[#222c3d] hover:bg-[#2e3b4f] text-slate-300 border border-slate-700"
                      >
                        {isSelectingManual ? 'Cancel' : 'Change'}
                      </button>
                    </div>
                  </div>

                  {isSelectingManual && (
                    <div className="mt-2 pt-2 border-t border-slate-700/60 grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-44 overflow-y-auto">
                      {availableVisualPool.map((img) => (
                        <button
                          key={img.id}
                          type="button"
                          onClick={() => {
                            handleManualAssignImage(beat.beatIndex, img);
                            setManualPickerBeatIndex(null);
                          }}
                          className="flex items-center space-x-2 p-2 rounded border border-slate-800 bg-[#171d29] hover:border-[#34d399] text-left text-xs text-slate-300"
                        >
                          {img.thumbnailUrl && (
                            <img
                              src={img.thumbnailUrl}
                              alt=""
                              className="w-7 h-5 rounded object-cover shrink-0"
                            />
                          )}
                          <span className="truncate font-mono text-[10px]">
                            {img.originalFilename || img.name}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {filteredBeats.length > itemsPerPage && itemsPerPage > 0 && (
              <div className="flex items-center justify-between text-xs text-slate-400 pt-2">
                <span>
                  Page {effectivePage} of {totalPages}
                </span>
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    disabled={effectivePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="p-1.5 rounded bg-[#10141d] border border-slate-700 disabled:opacity-30"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={effectivePage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="p-1.5 rounded bg-[#10141d] border border-slate-700 disabled:opacity-30"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[#26354a] bg-[#171d29] flex items-center justify-between shrink-0">
          <div className="text-xs text-slate-400">
            {isTimelineBuildReady ? (
              <span className="text-[#00e676] font-semibold flex items-center space-x-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  Ready to assemble <strong className="text-white">{validationResult.beatCount} video clips</strong> on V1 with zero gaps.
                </span>
              </span>
            ) : (
              <span className="text-slate-400">
                Load Voiceover, SRT, Script Beats, and Video Clips to assemble.
              </span>
            )}
          </div>
          <div className="flex items-center space-x-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-[#222c3d] hover:bg-[#2b394e] text-slate-300 text-xs font-semibold"
            >
              Close
            </button>
            <button
              type="button"
              disabled={!isTimelineBuildReady}
              onClick={handleBuildTimelineClick}
              className={`px-5 py-2 rounded-xl text-xs font-bold flex items-center space-x-2 ${
                isTimelineBuildReady
                  ? 'bg-gradient-to-r from-[#10b981] to-[#00d2ff] text-black cursor-pointer'
                  : 'bg-[#222c3d] text-slate-500 cursor-not-allowed'
              }`}
            >
              <Sparkles className="w-4 h-4" />
              <span>Assemble Video Timeline</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
