import React, { useState, useRef, useEffect } from 'react';
import {
  FileText,
  Upload,
  CheckCircle2,
  FolderArchive,
  Film,
  Sparkles,
  Music,
  Clock,
  ArrowRight,
  Pause,
  Play,
  Square,
  Terminal,
  Eye,
  VolumeX,
  Volume2,
  FolderOpen,
  Scissors,
  Repeat,
} from 'lucide-react';
import { AiMatchingWorkerReturn } from '../hooks/useAiMatchingWorker';
import { parseMediaFilenameMetadata } from '../utils/matchingEngine';
import { SAMPLE_BEAT_PRESETS } from '../utils/sampleData';
import { THE_GREAT_BLACKOUT_270_BEATS_TEXT } from '../utils/scriptPresets';

interface InlineMatchingWidgetProps {
  worker: AiMatchingWorkerReturn;
  onTimelineBuilt?: (count: number) => void;
}

export const InlineMatchingWidget: React.FC<InlineMatchingWidgetProps> = ({
  worker,
  onTimelineBuilt,
}) => {
  const {
    selectedAudio,
    scriptText,
    setScriptText,
    scriptBeats,
    matchedBeatsData,
    handleAudioUpload,
    handleLoadSampleAudio,
    handleImageFilesUpload,
    handleClearImages,
    handleGenerateSampleVideoClips,
    isGeneratingSampleVideos,
    handleZipUpload,
    handleLoadSampleZip,
    handleScriptUpload,
    startAutoSync,
    togglePause,
    cancelSync,
    syncSpeed,
    setSyncSpeed,
    shortClipMode,
    setShortClipMode,
    muteBrollAudio,
    setMuteBrollAudio,
    isPaused,
    liveStreamTicks,
    currentBatchInfo,
    availableVisualPool,
    srtCues,
    srtFileName,
    rawSrtText,
    handleSrtUpload,
    handleSrtTextChange,
    handleClearSrt,
    handleLoadSampleSrt,
    isMatching,
    matchProgress,
  } = worker;

  const [activeTab, setActiveTab] = useState<'script' | 'srt' | 'audio' | 'clips'>('script');
  const [buildSuccessMessage, setBuildSuccessMessage] = useState<string | null>(null);

  // File input refs
  const audioInputRef = useRef<HTMLInputElement>(null);
  const zipInputRef = useRef<HTMLInputElement>(null);
  const clipsInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const scriptFileInputRef = useRef<HTMLInputElement>(null);
  const srtFileInputRef = useRef<HTMLInputElement>(null);
  const streamEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (liveStreamTicks && liveStreamTicks.length > 0) {
      streamEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [liveStreamTicks]);

  const handleAssembleVideo = async () => {
    setBuildSuccessMessage(null);
    await startAutoSync();
    const count = scriptBeats.length > 0 ? scriptBeats.length : availableVisualPool.length;
    if (count > 0) {
      setBuildSuccessMessage(
        `Matched & assembled ${count} beats sequentially on V1 with zero gaps!`
      );
      onTimelineBuilt?.(count);
    }
  };

  return (
    <div className="w-full bg-[#121214] border border-[#2a2a2e] rounded-xl overflow-hidden shadow-2xl my-2 text-xs text-[#ccc] select-none font-sans">
      {/* Widget Header */}
      <div className="p-3 bg-[#18181b] border-b border-[#2a2a2e] flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <div className="w-6 h-6 rounded bg-[#00d2ff]/20 text-[#00d2ff] flex items-center justify-center font-bold">
            <Sparkles className="w-3.5 h-3.5" />
          </div>
          <div>
            <div className="font-semibold text-white text-xs flex items-center space-x-1.5">
              <span>Skill 1: AI Beat Matching Engine</span>
              <span className="text-[9px] font-mono font-medium px-1.5 py-0.2 rounded bg-[#00d2ff]/10 text-[#00d2ff] border border-[#00d2ff]/30">
                IMAGE + AUDIO • ZERO GAPS
              </span>
            </div>
            <div className="text-[10px] text-[#71717a]">
              Matches images to script beats and locks cuts to authoritative SRT &amp; voice-over timing
            </div>
          </div>
        </div>

        {/* Quick status summary badge */}
        <div className="flex items-center space-x-1.5 text-[10px] font-mono">
          <span
            className={`px-2 py-0.5 rounded border ${
              scriptBeats.length > 0
                ? 'bg-[#15281e] text-[#00e676] border-[#00e676]/30'
                : 'bg-[#1f1f23] text-[#71717a] border-[#2a2a2e]'
            }`}
          >
            {scriptBeats.length} Beats
          </span>
          <span
            className={`px-2 py-0.5 rounded border ${
              srtCues.length > 0
                ? 'bg-[#15281e] text-[#00e676] border-[#00e676]/30'
                : 'bg-[#1f1f23] text-[#71717a] border-[#2a2a2e]'
            }`}
          >
            {srtCues.length} SRT
          </span>
          <span
            className={`px-2 py-0.5 rounded border ${
              availableVisualPool.length > 0
                ? 'bg-[#15281e] text-[#00e676] border-[#00e676]/30'
                : 'bg-[#1f1f23] text-[#71717a] border-[#2a2a2e]'
            }`}
          >
            {availableVisualPool.length} Images
          </span>
        </div>
      </div>

      {/* One-Click Demo Preset Bar */}
      <div className="px-3 py-2 bg-[#16161a] border-b border-[#2a2a2e] flex flex-wrap items-center justify-between gap-1.5">
        <span className="text-[10px] text-[#a1a1aa] font-medium">Quick Test Presets:</span>
        <div className="flex items-center space-x-1.5">
          <button
            type="button"
            onClick={() => {
              setScriptText(SAMPLE_BEAT_PRESETS[0].script);
              handleLoadSampleSrt();
              handleLoadSampleAudio();
              handleLoadSampleZip();
            }}
            className="px-2 py-1 rounded bg-[#00d2ff]/15 hover:bg-[#00d2ff]/25 text-[#00d2ff] border border-[#00d2ff]/40 text-[10px] font-semibold transition-colors cursor-pointer"
          >
            🖼️ Load 14-Beat Sample Image Bundle + SRT + Audio
          </button>
          <button
            type="button"
            onClick={() => {
              setScriptText(THE_GREAT_BLACKOUT_270_BEATS_TEXT);
            }}
            className="px-2 py-1 rounded bg-[#1f1f23] hover:bg-[#27272a] text-[#a1a1aa] hover:text-white border border-[#2a2a2e] text-[10px] font-medium transition-colors cursor-pointer"
          >
            📜 270 Beats
          </button>
        </div>
      </div>

      {/* CapCut Dark Styled Tabs */}
      <div className="grid grid-cols-4 bg-[#161619] border-b border-[#2a2a2e] p-1 gap-1">
        <button
          type="button"
          onClick={() => setActiveTab('script')}
          className={`py-1.5 px-2 rounded text-center transition-all cursor-pointer font-medium text-[11px] flex items-center justify-center space-x-1 ${
            activeTab === 'script'
              ? 'bg-[#27272a] text-[#00d2ff] shadow-sm border border-[#00d2ff]/30'
              : 'text-[#a1a1aa] hover:text-white hover:bg-[#1f1f23]'
          }`}
        >
          <FileText className="w-3 h-3 shrink-0" />
          <span className="truncate">📜 1. Script</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('srt')}
          className={`py-1.5 px-2 rounded text-center transition-all cursor-pointer font-medium text-[11px] flex items-center justify-center space-x-1 ${
            activeTab === 'srt'
              ? 'bg-[#27272a] text-[#00d2ff] shadow-sm border border-[#00d2ff]/30'
              : 'text-[#a1a1aa] hover:text-white hover:bg-[#1f1f23]'
          }`}
        >
          <Clock className="w-3 h-3 shrink-0" />
          <span className="truncate">📝 2. SRT</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('audio')}
          className={`py-1.5 px-2 rounded text-center transition-all cursor-pointer font-medium text-[11px] flex items-center justify-center space-x-1 ${
            activeTab === 'audio'
              ? 'bg-[#27272a] text-[#00d2ff] shadow-sm border border-[#00d2ff]/30'
              : 'text-[#a1a1aa] hover:text-white hover:bg-[#1f1f23]'
          }`}
        >
          <Music className="w-3 h-3 shrink-0" />
          <span className="truncate">🎙️ 3. Voiceover</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('clips')}
          className={`py-1.5 px-2 rounded text-center transition-all cursor-pointer font-medium text-[11px] flex items-center justify-center space-x-1 ${
            activeTab === 'clips'
              ? 'bg-[#27272a] text-[#00d2ff] shadow-sm border border-[#00d2ff]/30'
              : 'text-[#a1a1aa] hover:text-white hover:bg-[#1f1f23]'
          }`}
        >
          <FolderArchive className="w-3 h-3 shrink-0" />
          <span className="truncate">🖼️ 4. Images</span>
        </button>
      </div>

      {/* Tab Contents */}
      <div className="p-3 bg-[#121214] max-h-[340px] overflow-y-auto space-y-2.5">
        {/* TAB 4: IMAGES (.PNG / .JPG / .ZIP) */}
        {activeTab === 'clips' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#a1a1aa]">
                Images Pool ({availableVisualPool.length} loaded)
              </span>
              <div className="flex items-center space-x-1">
                {availableVisualPool.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearImages}
                    className="px-2 py-0.5 rounded bg-[#1f1f23] hover:bg-[#27272a] text-[#ff7070] border border-[#2a2a2e] text-[10px] cursor-pointer transition-colors"
                  >
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => clipsInputRef.current?.click()}
                  className="px-2 py-0.5 rounded bg-[#1f1f23] hover:bg-[#27272a] text-white border border-[#2a2a2e] text-[10px] flex items-center space-x-1 cursor-pointer transition-colors"
                >
                  <Upload className="w-2.5 h-2.5 text-[#00d2ff]" />
                  <span>+ Images</span>
                </button>
                <button
                  type="button"
                  onClick={() => folderInputRef.current?.click()}
                  className="px-2 py-0.5 rounded bg-[#1f1f23] hover:bg-[#27272a] text-white border border-[#2a2a2e] text-[10px] flex items-center space-x-1 cursor-pointer transition-colors"
                >
                  <FolderOpen className="w-2.5 h-2.5 text-[#00d2ff]" />
                  <span>Folder</span>
                </button>
                <button
                  type="button"
                  onClick={() => zipInputRef.current?.click()}
                  className="px-2 py-0.5 rounded bg-[#1f1f23] hover:bg-[#27272a] text-[#00d2ff] border border-[#00d2ff]/30 text-[10px] flex items-center space-x-1 cursor-pointer transition-colors"
                >
                  <FolderArchive className="w-2.5 h-2.5" />
                  <span>.ZIP</span>
                </button>
                <input
                  type="file"
                  ref={clipsInputRef}
                  multiple
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      handleImageFilesUpload(e.target.files);
                    }
                    e.target.value = '';
                  }}
                  accept=".jpg,.jpeg,.jpe,.jfif,.png,.webp,.gif,.svg,.bmp,.avif,image/jpeg,image/png,image/webp,image/*"
                  className="hidden"
                />
                <input
                  type="file"
                  ref={folderInputRef}
                  {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
                  multiple
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      handleImageFilesUpload(e.target.files);
                    }
                    e.target.value = '';
                  }}
                  className="hidden"
                />
                <input
                  type="file"
                  ref={zipInputRef}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleZipUpload(f);
                    e.target.value = '';
                  }}
                  accept=".zip,application/zip"
                  className="hidden"
                />
              </div>
            </div>

            {availableVisualPool.length > 0 ? (
              <div className="space-y-1.5 max-h-[145px] overflow-y-auto bg-[#18181b] border border-[#2a2a2e] rounded-lg p-2">
                {availableVisualPool.slice(0, 12).map((item, i) => {
                  const rawFile = item.originalFilename || item.name;
                  const meta = parseMediaFilenameMetadata(rawFile);
                  return (
                    <div
                      key={item.id || i}
                      className="flex items-center justify-between bg-[#121216] px-2 py-1.5 rounded border border-[#27272a] text-[10px] gap-1.5"
                    >
                      <div className="flex items-center space-x-2 min-w-0 flex-1">
                        <img
                          src={item.thumbnailUrl || item.url}
                          alt={rawFile}
                          className="w-8 h-5 object-cover rounded border border-[#333] shrink-0"
                        />
                        <span className="font-mono text-white truncate max-w-[180px]" title={rawFile}>
                          {rawFile}
                        </span>
                      </div>
                      {meta.primaryBeatId && (
                        <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-[#00d2ff]/15 text-[#00d2ff] border border-[#00d2ff]/30 shrink-0">
                          #{meta.primaryBeatId}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <div
                  onClick={() => clipsInputRef.current?.click()}
                  className="p-2.5 bg-[#18181b] border border-dashed border-[#2a2a2e] rounded-lg text-center cursor-pointer hover:border-[#00d2ff]/50 transition-colors"
                >
                  <Upload className="w-4 h-4 mx-auto text-[#00d2ff] mb-1" />
                  <p className="text-white font-medium text-[10px]">Upload Images</p>
                  <p className="text-[9px] text-[#71717a]">.JPG / .JPEG / .PNG / .WEBP</p>
                </div>
                <div
                  onClick={() => zipInputRef.current?.click()}
                  className="p-2.5 bg-[#18181b] border border-dashed border-[#2a2a2e] rounded-lg text-center cursor-pointer hover:border-[#00d2ff]/50 transition-colors"
                >
                  <FolderArchive className="w-4 h-4 mx-auto text-[#a1a1aa] mb-1" />
                  <p className="text-white font-medium text-[10px]">.ZIP Archive</p>
                  <p className="text-[9px] text-[#71717a]">Zipped images</p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: VOICEOVER AUDIO */}
        {activeTab === 'audio' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#a1a1aa]">Voice-over Track (MP3 / WAV)</span>
              <div className="flex items-center space-x-1">
                <button
                  type="button"
                  onClick={() => audioInputRef.current?.click()}
                  className="px-2 py-0.5 rounded bg-[#1f1f23] hover:bg-[#27272a] text-white border border-[#2a2a2e] text-[10px] flex items-center space-x-1 cursor-pointer transition-colors"
                >
                  <Upload className="w-2.5 h-2.5" />
                  <span>Upload Audio</span>
                </button>
                <input
                  type="file"
                  ref={audioInputRef}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleAudioUpload(f);
                  }}
                  accept="audio/*,.mp3,.wav"
                  className="hidden"
                />
              </div>
            </div>

            {selectedAudio ? (
              <div className="p-3 bg-[#18181b] border border-[#2a2a2e] rounded-lg flex items-center justify-between">
                <div className="flex items-center space-x-2.5">
                  <div className="w-8 h-8 rounded bg-[#15281e] text-[#00e676] border border-[#00e676]/30 flex items-center justify-center">
                    <Music className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-white font-semibold text-xs truncate max-w-[200px]">
                      {selectedAudio.name}
                    </div>
                    <div className="text-[10px] text-[#71717a]">
                      Duration: {selectedAudio.duration?.toFixed(2)}s • Voiceover Track
                    </div>
                  </div>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#00e676]/15 text-[#00e676] border border-[#00e676]/30 font-semibold">
                  ACTIVE
                </span>
              </div>
            ) : (
              <div
                onClick={() => audioInputRef.current?.click()}
                className="p-4 bg-[#18181b] border border-dashed border-[#2a2a2e] rounded-lg text-center cursor-pointer hover:border-[#00d2ff]/50 transition-colors"
              >
                <Music className="w-5 h-5 mx-auto text-[#71717a] mb-1" />
                <p className="text-white font-medium text-[11px]">Upload Voice-over (MP3/WAV)</p>
                <p className="text-[10px] text-[#71717a]">
                  Placed on Voiceover audio track; B-roll video audio is muted automatically
                </p>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: SRT SUBTITLES */}
        {activeTab === 'srt' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#a1a1aa]">SRT Subtitles ({srtCues.length} cues)</span>
              <div className="flex items-center space-x-1">
                {srtCues.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearSrt}
                    className="px-2 py-0.5 rounded bg-[#1f1f23] hover:bg-[#27272a] text-[#ff7070] border border-[#2a2a2e] text-[10px] cursor-pointer transition-colors"
                  >
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => srtFileInputRef.current?.click()}
                  className="px-2 py-0.5 rounded bg-[#1f1f23] hover:bg-[#27272a] text-white border border-[#2a2a2e] text-[10px] flex items-center space-x-1 cursor-pointer transition-colors"
                >
                  <Upload className="w-2.5 h-2.5" />
                  <span>Upload .srt</span>
                </button>
                <input
                  type="file"
                  ref={srtFileInputRef}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleSrtUpload(f);
                  }}
                  accept=".srt,.vtt,.txt"
                  className="hidden"
                />
              </div>
            </div>

            <textarea
              value={rawSrtText}
              onChange={(e) => handleSrtTextChange(e.target.value)}
              placeholder={`Paste raw .srt content or click "Upload .srt" above...\n1\n00:00:00,000 --> 00:00:01,800\nAt 8:17 on a Tuesday morning,`}
              rows={4}
              className="w-full bg-[#18181b] border border-[#2a2a2e] rounded-lg p-2 text-[11px] text-white placeholder-[#52525b] focus:outline-none focus:border-[#00d2ff] font-mono resize-none leading-relaxed select-text"
            />

            {srtCues.length > 0 && (
              <div className="space-y-1 max-h-[95px] overflow-y-auto bg-[#18181b] border border-[#2a2a2e] rounded-lg p-2 font-mono text-[10px]">
                <div className="text-[#71717a] text-[9px] pb-1 border-b border-[#27272a]">
                  Loaded: {srtFileName || 'Subtitles'} • {srtCues.length} exact beat timestamps
                </div>
                {srtCues.slice(0, 4).map((c, i) => (
                  <div key={i} className="flex items-start space-x-2 text-[#ccc]">
                    <span className="text-[#00d2ff] shrink-0">#{c.id || i + 1}</span>
                    <span className="text-[#71717a] shrink-0">
                      {c.start.toFixed(2)}s-{c.end.toFixed(2)}s
                    </span>
                    <span className="truncate text-white">{c.text}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: SCRIPT BEATS */}
        {activeTab === 'script' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#a1a1aa]">Script Beats ({scriptBeats.length} parsed)</span>
              <div className="flex items-center space-x-1">
                <button
                  type="button"
                  onClick={() => scriptFileInputRef.current?.click()}
                  className="px-2 py-0.5 rounded bg-[#1f1f23] hover:bg-[#27272a] text-white border border-[#2a2a2e] text-[10px] flex items-center space-x-1 cursor-pointer transition-colors"
                >
                  <Upload className="w-2.5 h-2.5" />
                  <span>Upload .txt</span>
                </button>
                <input
                  type="file"
                  ref={scriptFileInputRef}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleScriptUpload(f);
                  }}
                  accept=".txt,.md"
                  className="hidden"
                />
              </div>
            </div>

            <textarea
              value={scriptText}
              onChange={(e) => setScriptText(e.target.value)}
              placeholder="Paste numbered beats here... (e.g. 1. At 8:17 on a Tuesday morning... 2. the lights go out.)"
              rows={5}
              className="w-full bg-[#18181b] border border-[#2a2a2e] rounded-lg p-2 text-xs text-white placeholder-[#52525b] focus:outline-none focus:border-[#00d2ff] font-mono resize-none leading-relaxed select-text"
            />
          </div>
        )}
      </div>

      {/* Live "Thinking & Building" Stream in Chat */}
      {(isMatching || (liveStreamTicks && liveStreamTicks.length > 0)) && (
        <div className="p-2.5 bg-[#0d0d10] border-t border-[#2a2a2e] space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-1.5 text-[10px] font-mono text-[#00d2ff]">
              <Terminal className="w-3 h-3 animate-pulse" />
              <span className="font-semibold uppercase tracking-wider">
                {isMatching
                  ? `Live Clip Assembly (${currentBatchInfo ? `${currentBatchInfo.current}/${currentBatchInfo.total}` : 'Active'})`
                  : 'Assembly Execution Log'}
              </span>
            </div>
            <div className="flex items-center space-x-1.5">
              {isMatching && (
                <>
                  <button
                    type="button"
                    onClick={togglePause}
                    className="px-2 py-0.5 rounded bg-[#1f1f23] hover:bg-[#27272a] text-white border border-[#2a2a2e] text-[9px] flex items-center space-x-1 cursor-pointer"
                  >
                    {isPaused ? (
                      <Play className="w-2.5 h-2.5 text-[#00e676]" />
                    ) : (
                      <Pause className="w-2.5 h-2.5 text-amber-400" />
                    )}
                    <span>{isPaused ? 'Resume' : 'Pause'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={cancelSync}
                    className="px-2 py-0.5 rounded bg-[#2a1518] hover:bg-[#3b1a1f] text-[#ff7070] border border-[#ff4d4d]/30 text-[9px] flex items-center space-x-1 cursor-pointer"
                  >
                    <Square className="w-2.5 h-2.5" />
                    <span>Stop</span>
                  </button>
                </>
              )}
              <span className="text-[10px] font-mono text-[#00e676] font-bold">
                {matchProgress}%
              </span>
            </div>
          </div>

          <div className="h-1.5 w-full bg-[#1f1f24] rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[#00d2ff] to-[#00e676] transition-all duration-150"
              style={{ width: `${matchProgress}%` }}
            />
          </div>

          <div className="max-h-[135px] overflow-y-auto space-y-1 bg-[#121216] border border-[#222228] rounded-lg p-2 font-mono text-[10px]">
            {(liveStreamTicks || []).map((tick, idx) => {
              const isLatest = idx === (liveStreamTicks?.length || 0) - 1;
              return (
                <div
                  key={idx}
                  className={`flex items-start space-x-1.5 leading-relaxed ${
                    isLatest ? 'text-white font-semibold' : 'text-[#8e8e96]'
                  }`}
                >
                  <span className="text-[#52525b] select-none shrink-0">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <span className="break-all">{tick}</span>
                </div>
              );
            })}
            <div ref={streamEndRef} />
          </div>

          {isMatching && (
            <div className="flex items-center justify-between text-[9px] text-[#71717a] px-0.5">
              <span className="flex items-center space-x-1 text-[#00d2ff]">
                <Eye className="w-3 h-3" />
                <span>Playhead & preview monitor tracking live edit point...</span>
              </span>
            </div>
          )}
        </div>
      )}

      {/* Success Notice */}
      {buildSuccessMessage && !isMatching && (
        <div className="p-2.5 bg-[#12281c] border-t border-[#00e676]/30 flex items-center space-x-2 text-[#00e676]">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span className="text-[11px] font-medium">{buildSuccessMessage}</span>
        </div>
      )}

      {/* Primary Action Button Bar */}
      <div className="p-2.5 bg-[#18181b] border-t border-[#2a2a2e] flex items-center justify-between gap-2">
        <div className="flex items-center space-x-1 bg-[#121214] p-0.5 rounded-lg border border-[#27272a]">
          {(['watch', 'fast', 'instant'] as const).map((spd) => (
            <button
              key={spd}
              type="button"
              onClick={() => setSyncSpeed(spd)}
              className={`px-2 py-1 rounded text-[9px] font-mono uppercase transition-colors cursor-pointer ${
                syncSpeed === spd
                  ? 'bg-[#00d2ff]/20 text-[#00d2ff] border border-[#00d2ff]/40 font-semibold'
                  : 'text-[#71717a] hover:text-[#ccc]'
              }`}
              title={
                spd === 'watch'
                  ? 'Watch each clip place step-by-step with live playhead follow'
                  : spd === 'fast'
                  ? 'Fast progressive assembly'
                  : 'Near-instant assembly'
              }
            >
              {spd === 'watch' ? 'Live Follow' : spd}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={handleAssembleVideo}
          disabled={isMatching}
          className="px-4 py-2 rounded-lg bg-[#00d2ff] hover:bg-[#00bfe6] text-black font-bold flex items-center space-x-1.5 text-xs shadow-md transition-all active:scale-95 cursor-pointer disabled:opacity-50"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>{isMatching ? 'Matching & Building...' : 'Match & Build Timeline'}</span>
          <ArrowRight className="w-3.5 h-3.5 ml-0.5" />
        </button>
      </div>
    </div>
  );
};
