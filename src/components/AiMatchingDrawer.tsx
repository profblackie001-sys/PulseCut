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
  ArrowRight,
  ShieldCheck,
  Check,
  Image as ImageIcon,
  Film,
  FolderOpen,
  Repeat,
  Scissors,
  VolumeX,
  Volume2,
  CheckCheck,
  Play,
  RotateCw,
  Search,
  ChevronLeft,
  ChevronRight,
  Clock,
  Trash2,
} from 'lucide-react';
import { AiMatchingWorkerReturn } from '../hooks/useAiMatchingWorker';
import { MediaItem, SrtCue } from '../types';
import { parseMediaFilenameMetadata } from '../utils/matchingEngine';
import { SAMPLE_BEAT_PRESETS } from '../utils/sampleData';
import { THE_GREAT_BLACKOUT_270_BEATS_TEXT } from '../utils/scriptPresets';

interface AiMatchingDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  worker: AiMatchingWorkerReturn;
}

export const AiMatchingDrawer: React.FC<AiMatchingDrawerProps> = ({
  isOpen,
  onClose,
  worker,
}) => {
  const {
    selectedAudio,
    isParsingAudio,
    extractedImages,
    isExtractingZip,
    zipFileName,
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
    handleLoadSampleAudio,
    handleImageFilesUpload,
    handleClearImages,
    handleGenerateMatchingImages,
    handleGenerateSampleVideoClips,
    handleZipUpload,
    handleLoadSampleZip,
    handleScriptUpload,
    runMatchImages,
    runAnalyzeAudio,
    runBuildTimeline,
    handleManualAssignImage,
    handleClearManualAssignment,
    availableVisualPool,
    srtCues,
    srtFileName,
    rawSrtText,
    handleSrtUpload,
    handleSrtTextChange,
    handleClearSrt,
    handleLoadSampleSrt,
  } = worker;

  // File input refs
  const audioInputRef = useRef<HTMLInputElement>(null);
  const zipInputRef = useRef<HTMLInputElement>(null);
  const imagesInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const scriptFileInputRef = useRef<HTMLInputElement>(null);
  const srtFileInputRef = useRef<HTMLInputElement>(null);

  // Manual image selection picker state: tracks which beatIndex is currently selecting an image
  const [manualPickerBeatIndex, setManualPickerBeatIndex] = useState<number | null>(null);
  const [timelineBuiltNotice, setTimelineBuiltNotice] = useState<string | null>(null);

  // Review List filtering & pagination state (supports 270 beats smoothly)
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'matched' | 'unmatched'>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState<number>(25);
  const [jumpToBeat, setJumpToBeat] = useState('');

  // Filter beats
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
  const paginatedBeats = itemsPerPage === -1
    ? filteredBeats
    : filteredBeats.slice((effectivePage - 1) * itemsPerPage, effectivePage * itemsPerPage);

  if (!isOpen) return null;

  const onAudioChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleAudioUpload(file);
    }
    e.target.value = '';
  };

  const onZipChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleZipUpload(file);
    }
    e.target.value = '';
  };

  const onImagesChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      handleImageFilesUpload(files);
    }
    e.target.value = '';
  };

  const onScriptChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleScriptUpload(file);
    }
    e.target.value = '';
  };

  const onSrtChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleSrtUpload(file);
    }
    e.target.value = '';
  };

  const isTimelineBuildReady =
    (scriptBeats.length > 0 || availableVisualPool.length > 0) &&
    validationResult.errors.length === 0;

  const handleBuildTimelineClick = () => {
    if (!isTimelineBuildReady) return;
    runBuildTimeline();
    setTimelineBuiltNotice(
      'Timeline constructed! All clips placed onto V1 with zero gaps and audio locked as master clock.'
    );
    setTimeout(() => {
      setTimelineBuiltNotice(null);
      onClose();
    }, 1200);
  };

  return (
    <div
      id="matching-engine-overlay"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Hidden File Inputs */}
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.aac"
        className="hidden"
        onChange={onAudioChange}
      />
      <input
        ref={zipInputRef}
        type="file"
        accept=".zip,application/zip"
        className="hidden"
        onChange={onZipChange}
      />
      <input
        ref={imagesInputRef}
        type="file"
        accept=".jpg,.jpeg,.jpe,.jfif,.png,.webp,.gif,.svg,.bmp,.avif,image/jpeg,image/png,image/webp,image/*"
        multiple
        className="hidden"
        onChange={onImagesChange}
      />
      <input
        ref={folderInputRef}
        type="file"
        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
        multiple
        className="hidden"
        onChange={onImagesChange}
      />
      <input
        ref={scriptFileInputRef}
        type="file"
        accept=".txt,.srt,.json"
        className="hidden"
        onChange={onScriptChange}
      />
      <input
        ref={srtFileInputRef}
        type="file"
        accept=".srt,.txt,.vtt"
        className="hidden"
        onChange={onSrtChange}
      />

      {/* Main Matching Engine Panel */}
      <div
        id="matching-engine-panel"
        className="bg-[#12161f] border border-[#26354a] w-full max-w-6xl max-h-[92vh] rounded-2xl shadow-2xl flex flex-col overflow-hidden text-slate-200"
      >
        {/* Panel Header */}
        <div className="px-6 py-4 border-b border-[#26354a] bg-[#171d29] flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#00d2ff] to-[#7c4dff] flex items-center justify-center text-white shadow-lg">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold tracking-wide text-white flex items-center space-x-2">
                <span>AI BEAT MATCHING ENGINE</span>
                <span className="text-[11px] font-mono font-semibold bg-[#00d2ff]/20 text-[#00d2ff] px-2 py-0.5 rounded-full border border-[#00d2ff]/30">
                  Skill 1 • Image + Audio Long-Form Video
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Responsibility 1: Image Matching • Responsibility 2: Authoritative SRT &amp; Voice-over Timing
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <button
              id="btn-close-matching-engine"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-[#222c3d] transition-colors"
              title="Close Matching Engine"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Success Banner if Timeline just built */}
        {timelineBuiltNotice && (
          <div className="bg-[#00e676]/20 border-b border-[#00e676]/40 px-6 py-2.5 text-xs text-[#00e676] font-semibold flex items-center space-x-2 shrink-0">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{timelineBuiltNotice}</span>
          </div>
        )}

        {/* Scrollable Body: Inputs -> Actions -> Review List -> Validation */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* SECTION 1: THE FOUR SEPARATE INPUTS */}
          <div className="space-y-4">
            <div className="text-xs font-bold uppercase tracking-wider text-[#00d2ff] flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Layers className="w-4 h-4" />
                <span>Engine Inputs (Four Separate Sources)</span>
              </div>
              <span className="text-[11px] font-mono text-slate-400 font-normal">
                Priority: SRT (Authoritative) &rarr; Speech Alignment &rarr; Fallback Estimation
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {/* Input 1: Script */}
              <div
                id="input-card-script"
                className="bg-[#18202d] border border-[#2a384d] rounded-xl p-4 flex flex-col justify-between space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <FileText className="w-4 h-4 text-[#00d2ff]" />
                    <span className="text-sm font-bold text-white">1. Script Beats</span>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#222c3d] text-slate-300">
                    {scriptBeats.length} {scriptBeats.length === 1 ? 'Beat' : 'Beats'}
                  </span>
                </div>

                {/* Script Textarea */}
                <textarea
                  id="script-beats-textarea"
                  value={scriptText}
                  onChange={(e) => setScriptText(e.target.value)}
                  placeholder={`1. At 8:17 on a Tuesday morning,\n2. the lights go out.\n3. Nobody panics.`}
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

              {/* Input 2: SRT Subtitles (Authoritative Speech Timing Source) */}
              <div
                id="input-card-srt"
                className={`border rounded-xl p-4 flex flex-col justify-between space-y-3 ${
                  srtCues.length > 0
                    ? 'bg-[#13221e] border-[#00e676]/40'
                    : 'bg-[#18202d] border-[#2a384d]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <Clock className="w-4 h-4 text-[#00e676]" />
                    <span className="text-sm font-bold text-white">2. SRT Subtitles</span>
                  </div>
                  <span
                    className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold ${
                      srtCues.length > 0
                        ? 'bg-[#00e676]/20 text-[#00e676] border border-[#00e676]/40'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {srtCues.length > 0 ? `${srtCues.length} SRT Cues` : 'No SRT'}
                  </span>
                </div>

                {srtCues.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={handleClearSrt}
                      className="text-[10px] px-2 py-1 rounded bg-[#ff1744]/20 hover:bg-[#ff1744]/30 text-[#ff5252] border border-[#ff1744]/40 transition-colors flex items-center space-x-1"
                      title="Clear SRT (switch to fallback speech detection)"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Clear</span>
                    </button>
                  </div>
                )}

                {/* SRT Textarea / Cues preview */}
                <textarea
                  id="srt-subtitles-textarea"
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
                  <span className="text-[10px] text-[#00e676] font-mono">
                    {srtCues.length > 0 ? 'Exact Beat Cuts' : 'Optional'}
                  </span>
                </div>
              </div>

              {/* Input 3: Voice-over Audio (Master Media Duration) */}
              <div
                id="input-card-voiceover"
                className="bg-[#18202d] border border-[#2a384d] rounded-xl p-4 flex flex-col justify-between space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <Music className="w-4 h-4 text-[#00d2ff]" />
                    <span className="text-sm font-bold text-white">3. Voice-over</span>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#222c3d] text-slate-300">
                    {selectedAudio ? `${selectedAudio.duration.toFixed(2)}s Clock` : 'Not loaded'}
                  </span>
                </div>

                {/* Audio Master Clock Status & Waveform */}
                <div className="bg-[#10141d] border border-[#2a384d] rounded-lg p-2.5 min-h-[110px] max-h-[110px] flex flex-col justify-center space-y-2">
                  {selectedAudio ? (
                    <>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono text-slate-300 truncate max-w-[130px]" title={selectedAudio.name}>
                          {selectedAudio.name}
                        </span>
                        <span className="text-[10px] text-[#00e676] font-mono font-bold">
                          {selectedAudio.duration.toFixed(2)}s Master
                        </span>
                      </div>

                      {/* Mini Waveform visualization */}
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

                      <div className="text-[10px] text-slate-400 flex items-center justify-between">
                        <span>Timing mode:</span>
                        <span className="font-mono text-slate-300">
                          {srtCues.length > 0 ? 'SRT Authoritative' : 'Speech pause fallback'}
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="h-full flex flex-col items-center justify-center text-center p-2 text-slate-500">
                      <Music className="w-5 h-5 mb-1 text-slate-600" />
                      <p className="text-xs">No voice-over loaded</p>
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
                    <span>Upload Audio</span>
                  </button>
                  <span className="text-[10px] text-slate-400 font-mono">Master</span>
                </div>
              </div>

              {/* Input 4: Images */}
              <div
                id="input-card-images"
                className="bg-[#18202d] border border-[#2a384d] rounded-xl p-4 flex flex-col justify-between space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <ImageIcon className="w-4 h-4 text-[#7c4dff]" />
                    <span className="text-sm font-bold text-white">4. Images</span>
                  </div>
                  <div className="flex items-center space-x-1.5">
                    {availableVisualPool.length > 0 && (
                      <button
                        type="button"
                        onClick={handleClearImages}
                        className="text-[10px] px-1.5 py-0.5 rounded bg-[#ff1744]/20 hover:bg-[#ff1744]/30 text-[#ff5252] border border-[#ff1744]/40 transition-colors flex items-center space-x-1"
                        title="Clear loaded images"
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                        <span>Clear</span>
                      </button>
                    )}
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#222c3d] text-slate-300">
                      {availableVisualPool.length} {availableVisualPool.length === 1 ? 'Image' : 'Images'}
                    </span>
                  </div>
                </div>

                {/* Uploaded Images Preview Strip */}
                <div className="bg-[#10141d] border border-[#2a384d] rounded-lg p-2.5 min-h-[110px] max-h-[110px] overflow-y-auto space-y-1.5">
                  {availableVisualPool.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center p-2 text-slate-500">
                      <ImageIcon className="w-5 h-5 mb-1 text-slate-600" />
                      <p className="text-xs">No images loaded yet</p>
                      <p className="text-[10px] text-slate-600">Upload .JPG / .JPEG / .PNG or .ZIP</p>
                    </div>
                  ) : (
                    availableVisualPool.map((img, i) => {
                      const rawFile = img.originalFilename || img.name;
                      const meta = parseMediaFilenameMetadata(rawFile);
                      return (
                        <div
                          key={img.id || i}
                          className="flex items-center justify-between bg-[#171d29] px-2 py-1 rounded border border-slate-800 text-[11px] text-slate-300 gap-1.5"
                          title={`${rawFile}${meta.primaryBeatId ? ` • Detected Beat #${meta.primaryBeatId}: "${meta.cleanPhrase}"` : ''}`}
                        >
                          <div className="flex items-center space-x-2 min-w-0 flex-1">
                            {img.thumbnailUrl ? (
                              <img
                                src={img.thumbnailUrl}
                                alt=""
                                className="w-5 h-5 rounded object-cover shrink-0"
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              <ImageIcon className="w-4 h-4 text-slate-500 shrink-0" />
                            )}
                            <span className="truncate font-mono" title={rawFile}>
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
                    })
                  )}
                </div>

                <div className="flex items-center space-x-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => imagesInputRef.current?.click()}
                    className="flex-1 text-xs px-2 py-1.5 rounded-lg bg-[#222c3d] hover:bg-[#2b394e] text-slate-200 border border-slate-700 flex items-center justify-center space-x-1 transition-colors"
                    title="Upload .jpg, .jpeg, .png, or .webp images"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Images</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => folderInputRef.current?.click()}
                    className="text-xs px-2 py-1.5 rounded-lg bg-[#222c3d] hover:bg-[#2b394e] text-slate-200 border border-slate-700 flex items-center space-x-1 transition-colors"
                    title="Upload an entire folder of .jpg / .jpeg images"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-[#00d2ff]" />
                    <span>Folder</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => zipInputRef.current?.click()}
                    className="text-xs px-2 py-1.5 rounded-lg bg-[#222c3d] hover:bg-[#2b394e] text-slate-200 border border-slate-700 flex items-center space-x-1 transition-colors"
                    title="Upload .ZIP archive of images"
                  >
                    <FolderArchive className="w-3.5 h-3.5 text-[#7c4dff]" />
                    <span>.ZIP</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* SECTION 2: THREE ENGINE OPERATIONS */}
          <div className="bg-[#18202d] border border-[#2a384d] rounded-xl p-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Button 1: Match Images */}
              <button
                id="btn-match-images"
                type="button"
                onClick={runMatchImages}
                className="px-4 py-3 rounded-xl bg-gradient-to-r from-[#00d2ff]/20 to-[#0091ea]/30 hover:from-[#00d2ff]/30 hover:to-[#0091ea]/40 border border-[#00d2ff]/50 text-white font-semibold flex flex-col items-center justify-center space-y-1 transition-all shadow-md group cursor-pointer"
              >
                <div className="flex items-center space-x-1.5 text-[#00d2ff]">
                  <ImageIcon className="w-4 h-4" />
                  <span className="text-sm font-bold">Match Images</span>
                </div>
                <span className="text-[10px] text-slate-300 font-normal">
                  Responsibility 1: Match Beat Numbers &amp; Filenames
                </span>
              </button>

              {/* Button 2: Analyze Audio */}
              <button
                id="btn-analyze-audio"
                type="button"
                onClick={runAnalyzeAudio}
                className="px-4 py-3 rounded-xl bg-gradient-to-r from-[#00e676]/20 to-[#00b248]/30 hover:from-[#00e676]/30 hover:to-[#00b248]/40 border border-[#00e676]/50 text-white font-semibold flex flex-col items-center justify-center space-y-1 transition-all shadow-md group cursor-pointer"
              >
                <div className="flex items-center space-x-1.5 text-[#00e676]">
                  <Music className="w-4 h-4" />
                  <span className="text-sm font-bold">Analyze Audio</span>
                </div>
                <span className="text-[10px] text-slate-300 font-normal">
                  Responsibility 2: Lock SRT &amp; Voice-over Timing
                </span>
              </button>

              {/* Button 3: Build Timeline */}
              <button
                id="btn-build-timeline"
                type="button"
                disabled={!isTimelineBuildReady}
                onClick={handleBuildTimelineClick}
                className={`px-4 py-3 rounded-xl font-semibold flex flex-col items-center justify-center space-y-1 transition-all shadow-md ${
                  isTimelineBuildReady
                    ? 'bg-gradient-to-r from-[#7c4dff] to-[#ff007f] hover:opacity-95 text-white border border-white/30 cursor-pointer'
                    : 'bg-[#222c3d] text-slate-500 border border-slate-800 cursor-not-allowed'
                }`}
              >
                <div className="flex items-center space-x-1.5">
                  <Sparkles className="w-4 h-4" />
                  <span className="text-sm font-bold">Build Timeline</span>
                </div>
                <span className="text-[10px] opacity-80 font-normal">
                  {isTimelineBuildReady
                    ? `Place ${validationResult.beatCount} matched beats on V1 (Zero Gaps)`
                    : 'Requires Script, SRT/Audio, & Images'}
                </span>
              </button>
            </div>
          </div>

          {/* SECTION 3: REVIEW LIST (MATCHED BEATS) */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center space-x-2">
                <CheckCheck className="w-4 h-4 text-[#00d2ff]" />
                <span>Review List (Beat &amp; Image Matches)</span>
              </div>
              <div className="flex items-center space-x-3 text-xs font-mono">
                <span className="text-slate-300 font-semibold">Script beats: <strong className="text-white">{validationResult.beatCount}</strong></span>
                <span className="text-slate-500">•</span>
                <span className="text-[#00e676] font-semibold">Matched images: <strong className="text-[#00e676]">{validationResult.matchedCount}</strong></span>
                <span className="text-slate-500">•</span>
                <span className={validationResult.unmatchedCount === 0 ? "text-slate-400" : "text-[#ff9800] font-semibold bg-[#ff9800]/10 px-1.5 py-0.5 rounded border border-[#ff9800]/20"}>
                  Unmatched beats: <strong className={validationResult.unmatchedCount === 0 ? "text-slate-300" : "text-[#ff9800]"}>{validationResult.unmatchedCount}</strong>
                </span>
              </div>
            </div>

            {/* Filter & Search Bar */}
            {matchedBeatsData.length > 0 && (
              <div className="bg-[#18202d] border border-[#2a384d] rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                {/* Search Box */}
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setCurrentPage(1);
                    }}
                    placeholder="Search beats by text, clip filename, or #..."
                    className="w-full bg-[#10141d] border border-[#2a384d] rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#00d2ff]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white text-xs"
                    >
                      ×
                    </button>
                  )}
                </div>

                {/* Status Filter Tabs */}
                <div className="flex items-center space-x-1 bg-[#10141d] p-0.5 rounded-lg border border-[#2a384d]">
                  <button
                    type="button"
                    onClick={() => {
                      setFilterStatus('all');
                      setCurrentPage(1);
                    }}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                      filterStatus === 'all'
                        ? 'bg-[#222c3d] text-white shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    All ({matchedBeatsData.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFilterStatus('matched');
                      setCurrentPage(1);
                    }}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                      filterStatus === 'matched'
                        ? 'bg-[#00e676]/20 text-[#00e676] shadow-sm'
                        : 'text-slate-400 hover:text-[#00e676]'
                    }`}
                  >
                    Matched ({validationResult.matchedCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFilterStatus('unmatched');
                      setCurrentPage(1);
                    }}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                      filterStatus === 'unmatched'
                        ? 'bg-[#ff9800]/20 text-[#ffb74d] shadow-sm'
                        : 'text-slate-400 hover:text-[#ff9800]'
                    }`}
                  >
                    Unmatched ({validationResult.unmatchedCount})
                  </button>
                </div>

                {/* Per Page Selector */}
                <div className="flex items-center space-x-2">
                  <span className="text-slate-400 text-[11px]">Show:</span>
                  <select
                    value={itemsPerPage}
                    onChange={(e) => {
                      setItemsPerPage(Number(e.target.value));
                      setCurrentPage(1);
                    }}
                    className="bg-[#10141d] border border-[#2a384d] rounded px-2 py-1 text-slate-300 text-xs focus:outline-none"
                  >
                    <option value={25}>25 / page</option>
                    <option value={50}>50 / page</option>
                    <option value={100}>100 / page</option>
                    <option value={-1}>All ({matchedBeatsData.length})</option>
                  </select>
                </div>
              </div>
            )}

            {matchedBeatsData.length === 0 ? (
              <div className="bg-[#18202d] border border-[#2a384d] rounded-xl p-8 text-center text-slate-400 space-y-2">
                <ImageIcon className="w-8 h-8 mx-auto text-slate-600" />
                <p className="text-sm font-medium">No beats matched yet</p>
                <p className="text-xs text-slate-500">
                  Paste your script beats, upload your SRT, audio, and images above, then click <strong className="text-[#00d2ff]">Match Images</strong>.
                </p>
              </div>
            ) : paginatedBeats.length === 0 ? (
              <div className="bg-[#18202d] border border-[#2a384d] rounded-xl p-6 text-center text-slate-400 space-y-1">
                <p className="text-xs font-semibold">No beats match your current filter.</p>
                <p className="text-[11px] text-slate-500">Try changing the search query or filter status.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {paginatedBeats.map((beat) => {
                  const isMatched = beat.isMatched && beat.matchedImage;
                  const isSelectingManual = manualPickerBeatIndex === beat.beatIndex;
                  const durationSec = Math.round((beat.audioEnd - beat.audioStart) * 1000) / 1000;
                  const matchedCues = beat.matchedSrtCues
                    .map((id) => srtCues.find((c) => c.id === id))
                    .filter((c): c is SrtCue => Boolean(c));

                  const matchLabel =
                    beat.matchConfidence >= 0.95
                      ? 'Exact/Strong semantic match'
                      : beat.matchConfidence >= 0.8
                      ? 'Strong semantic match'
                      : beat.matchConfidence > 0
                      ? `${Math.round(beat.matchConfidence * 100)}% match`
                      : 'Unmatched / Needs Review';

                  return (
                    <div
                      key={beat.beatIndex}
                      className={`bg-[#18202d] border rounded-xl p-4 transition-all ${
                        isMatched
                          ? 'border-[#2a384d] hover:border-[#00d2ff]/40'
                          : 'border-[#ff9800]/50 bg-[#241d18]'
                      }`}
                    >
                      <div className="flex flex-col gap-3">
                        {/* Top Header: Beat ID, SRT CUES, TIMING, DURATION */}
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700/60 pb-2">
                          <div className="flex flex-wrap items-center gap-2">
                            {/* BEAT ID */}
                            <span className="text-xs font-mono font-bold text-[#00d2ff] bg-[#00d2ff]/15 px-2.5 py-0.5 rounded border border-[#00d2ff]/30">
                              BEAT {beat.id}
                            </span>

                            {/* Timing Source Badge */}
                            <span
                              className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border ${
                                beat.timingSource === 'SRT'
                                  ? 'bg-[#00e676]/20 text-[#00e676] border-[#00e676]/40'
                                  : beat.timingSource === 'SRT + text alignment'
                                  ? 'bg-[#00d2ff]/20 text-[#00d2ff] border-[#00d2ff]/40'
                                  : beat.timingSource === 'Fallback transcription'
                                  ? 'bg-[#b388ff]/20 text-[#b388ff] border-[#b388ff]/40'
                                  : 'bg-[#ff9800]/20 text-[#ffb74d] border-[#ff9800]/40'
                              }`}
                            >
                              {beat.timingSource}
                            </span>

                            {/* SRT CUES */}
                            <span
                              className={`text-[11px] font-mono font-semibold px-2 py-0.5 rounded border ${
                                beat.matchedSrtCues.length > 0
                                  ? 'bg-[#182a22] text-[#00e676] border-[#00e676]/30'
                                  : 'bg-[#1e2430] text-slate-400 border-slate-700'
                              }`}
                            >
                              {beat.matchedSrtCues.length > 0
                                ? `SRT CUES: #${beat.matchedSrtCues.join(', #')}`
                                : 'SRT CUES: None'}
                            </span>

                            {/* MATCH */}
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                              MATCH: {matchLabel}
                            </span>

                            {/* VIDEO TRIM / LOOP / FREEZE FIT ACTION */}
                            {beat.clipFitSummary && (
                              <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-[#7c4dff]/20 text-[#b388ff] border border-[#7c4dff]/40">
                                ✂️ {beat.clipFitSummary}
                              </span>
                            )}
                          </div>

                          {/* TIMING & DURATION */}
                          <div className="flex items-center space-x-2 text-right">
                            <span className="text-xs font-mono font-bold text-[#00e676]">
                              TIMING: {beat.audioStart.toFixed(3)}s &rarr; {beat.audioEnd.toFixed(3)}s
                            </span>
                            <span className="text-[11px] font-mono font-semibold text-[#00d2ff] bg-[#00d2ff]/10 px-2 py-0.5 rounded border border-[#00d2ff]/20">
                              Beat Dur: {durationSec.toFixed(2)}s
                            </span>
                          </div>
                        </div>

                        {/* Middle Row: Script Text + SRT Text + Matched Video Clip */}
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                          {/* Script Text & SRT Text */}
                          <div className="space-y-2.5 flex-1">
                            <div>
                              <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mb-1">
                                SCRIPT TEXT:
                              </div>
                              <p className="text-sm font-semibold text-white leading-relaxed">
                                "{beat.scriptText}"
                              </p>
                            </div>

                            {/* SRT TEXT */}
                            <div className="bg-[#10141d] border border-slate-800/80 rounded-lg p-2.5 space-y-1">
                              <div className="text-[10px] text-[#00e676] font-bold uppercase tracking-wider">
                                SRT TEXT:
                              </div>
                              {matchedCues.length > 0 ? (
                                matchedCues.map((c) => (
                                  <p key={c.id} className="text-xs font-mono text-slate-300">
                                    <span className="text-slate-500 mr-1.5">#{c.id}</span>
                                    "{c.text}"
                                  </p>
                                ))
                              ) : beat.matchedTranscript ? (
                                <p className="text-xs font-mono text-slate-300">
                                  "{beat.matchedTranscript}"
                                </p>
                              ) : (
                                <p className="text-xs font-mono text-slate-500 italic">
                                  No SRT cues assigned
                                </p>
                              )}
                            </div>
                          </div>

                          {/* Matched Clip */}
                          <div className="flex flex-col items-end space-y-2 shrink-0 sm:max-w-xs">
                            <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">
                              MATCHED CLIP:
                            </div>
                            {isMatched ? (
                              <div className="flex items-center space-x-3 bg-[#10141d] p-2.5 rounded-lg border border-slate-800">
                                {beat.matchedImage?.thumbnailUrl ? (
                                  <img
                                    src={beat.matchedImage.thumbnailUrl}
                                    alt=""
                                    className="w-16 h-10 rounded object-cover border border-slate-700 shadow-sm shrink-0"
                                    referrerPolicy="no-referrer"
                                  />
                                ) : null}
                                <div className="text-right">
                                  <div className="text-xs font-mono text-[#00e676] font-bold flex items-center justify-end space-x-1">
                                    <Check className="w-3.5 h-3.5 shrink-0" />
                                    <span className="truncate max-w-[130px]" title={beat.matchedFilename || ''}>
                                      {beat.matchedFilename}
                                    </span>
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
                            ) : (
                              <div className="flex items-center space-x-3 bg-[#241d18] p-2.5 rounded-lg border border-[#ff9800]/40">
                                <div className="text-right">
                                  <div className="text-xs font-bold text-[#ff9800] flex items-center justify-end space-x-1">
                                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                    <span>UNASSIGNED</span>
                                  </div>
                                  <div className="text-[10px] text-slate-400">Needs clip</div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setManualPickerBeatIndex(isSelectingManual ? null : beat.beatIndex)
                                  }
                                  className="text-xs px-2.5 py-1.5 rounded-lg bg-[#ff9800]/20 hover:bg-[#ff9800]/30 text-[#ffb74d] border border-[#ff9800]/40 font-semibold transition-colors"
                                >
                                  {isSelectingManual ? 'Cancel' : 'Select'}
                                </button>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Bottom Row: Inspection Timing Reason & Logic Explanation */}
                        <div className="text-[11px] font-mono text-slate-400 flex flex-wrap items-center justify-between gap-1 pt-2 border-t border-slate-800">
                          <div className="flex items-center space-x-1.5 truncate max-w-xl">
                            <span className="text-slate-500 font-bold">Why:</span>
                            <span className="text-slate-300 truncate" title={beat.timingReason}>
                              {beat.timingReason}
                            </span>
                          </div>
                          {beat.matchReason && (
                            <span className="text-[10px] text-slate-500 truncate max-w-xs" title={beat.matchReason}>
                              {beat.matchReason}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Inline Manual Image Selection Grid */}
                      {isSelectingManual && (
                        <div className="mt-3 pt-3 border-t border-slate-700/60 bg-[#12161f] p-3 rounded-lg space-y-2">
                          <div className="text-xs font-bold text-slate-300 flex items-center justify-between">
                            <span>Select an Image for Beat {beat.beatIndex}:</span>
                            <span className="text-[10px] text-slate-400">
                              Click any image to assign
                            </span>
                          </div>

                          {availableVisualPool.length === 0 ? (
                            <p className="text-xs text-slate-500 italic">
                              No images in pool. Please upload images in the Images section first.
                            </p>
                          ) : (
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-48 overflow-y-auto p-1">
                              {availableVisualPool.map((img) => {
                                const isCurrent = beat.matchedImage?.id === img.id;
                                return (
                                  <button
                                    key={img.id}
                                    type="button"
                                    onClick={() => {
                                      handleManualAssignImage(beat.beatIndex, img);
                                      setManualPickerBeatIndex(null);
                                    }}
                                    className={`flex items-center space-x-2 p-2 rounded border text-left text-xs transition-colors ${
                                      isCurrent
                                        ? 'border-[#00e676] bg-[#00e676]/10 text-white'
                                        : 'border-slate-800 bg-[#171d29] hover:border-[#00d2ff] text-slate-300'
                                    }`}
                                  >
                                    {img.thumbnailUrl && (
                                      <img
                                        src={img.thumbnailUrl}
                                        alt=""
                                        className="w-7 h-7 rounded object-cover shrink-0"
                                        referrerPolicy="no-referrer"
                                      />
                                    )}
                                    <span className="truncate font-mono text-[10px]">
                                      {img.originalFilename || img.name}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Pagination Controls Bar */}
            {filteredBeats.length > itemsPerPage && itemsPerPage > 0 && (
              <div className="bg-[#18202d] border border-[#2a384d] rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="text-slate-400 text-xs">
                  Showing {(effectivePage - 1) * itemsPerPage + 1}–
                  {Math.min(effectivePage * itemsPerPage, filteredBeats.length)} of {filteredBeats.length} beats
                </div>

                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    disabled={effectivePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="p-1.5 rounded bg-[#10141d] hover:bg-[#222c3d] text-slate-300 disabled:opacity-30 border border-slate-700"
                    title="Previous page"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <span className="text-xs font-mono text-slate-300 px-2">
                    Page <strong className="text-white">{effectivePage}</strong> of {totalPages}
                  </span>

                  <button
                    type="button"
                    disabled={effectivePage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="p-1.5 rounded bg-[#10141d] hover:bg-[#222c3d] text-slate-300 disabled:opacity-30 border border-slate-700"
                    title="Next page"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {/* Jump to Beat # Input */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const num = parseInt(jumpToBeat, 10);
                    if (!isNaN(num) && num >= 1 && num <= matchedBeatsData.length) {
                      const idx = filteredBeats.findIndex((b) => b.beatIndex === num);
                      if (idx !== -1) {
                        const targetPage = Math.floor(idx / itemsPerPage) + 1;
                        setCurrentPage(targetPage);
                      }
                      setJumpToBeat('');
                    }
                  }}
                  className="flex items-center space-x-1.5"
                >
                  <span className="text-[11px] text-slate-400">Go to beat:</span>
                  <input
                    type="number"
                    min={1}
                    max={matchedBeatsData.length}
                    value={jumpToBeat}
                    onChange={(e) => setJumpToBeat(e.target.value)}
                    placeholder="#"
                    className="w-14 bg-[#10141d] border border-[#2a384d] rounded px-1.5 py-1 text-xs text-white text-center focus:outline-none focus:border-[#00d2ff]"
                  />
                  <button
                    type="submit"
                    className="px-2 py-1 rounded bg-[#222c3d] hover:bg-[#2b394e] text-slate-300 text-xs border border-slate-700"
                  >
                    Go
                  </button>
                </form>
              </div>
            )}
          </div>

          {/* SECTION 4: TIMING VALIDATION */}
          <div className="bg-[#18202d] border border-[#2a384d] rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center space-x-2">
                <ShieldCheck className="w-4 h-4 text-[#7c4dff]" />
                <span>Timing Validation</span>
              </div>
              <span
                className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                  validationResult.isValid
                    ? 'bg-[#00e676]/20 text-[#00e676] border border-[#00e676]/30'
                    : 'bg-[#ff1744]/20 text-[#ff1744] border border-[#ff1744]/30'
                }`}
              >
                {validationResult.isValid ? 'Validation Passed' : 'Validation Failed'}
              </span>
            </div>

            {/* Validation Checklist */}
            <div className="space-y-2 text-xs">
              <div className="flex items-center space-x-2 text-slate-300">
                {validationResult.unmatchedCount === 0 ? (
                  <CheckCircle2 className="w-4 h-4 text-[#00e676] shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-[#ff9800] shrink-0" />
                )}
                <span>
                  Script beat count matches image count: {validationResult.matchedCount} / {validationResult.beatCount}
                  {validationResult.unmatchedCount > 0 && (
                    <span className="text-[#ff9800] ml-1">
                      ({validationResult.unmatchedCount} unmatched beat will use fallback visual)
                    </span>
                  )}
                </span>
              </div>

              <div className="flex items-center space-x-2 text-slate-300">
                {validationResult.errors.filter((e) => e.includes('end <= start') || e.includes('start < 0')).length === 0 ? (
                  <CheckCircle2 className="w-4 h-4 text-[#00e676] shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-[#ff1744] shrink-0" />
                )}
                <span>Audio start &lt; audio end for every beat</span>
              </div>

              <div className="flex items-center space-x-2 text-slate-300">
                {validationResult.errors.filter((e) => e.includes('chronological') || e.includes('ordering') || e.includes('before')).length === 0 ? (
                  <CheckCircle2 className="w-4 h-4 text-[#00e676] shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-[#ff1744] shrink-0" />
                )}
                <span>Next beat audio start &ge; previous beat audio start</span>
              </div>
            </div>

            {/* Fatal Error Messages */}
            {validationResult.errors.length > 0 && (
              <div className="bg-[#ff1744]/15 border border-[#ff1744]/40 rounded-lg p-3 text-xs text-[#ff5252] space-y-1">
                <div className="font-bold flex items-center space-x-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>Timeline construction blocked due to timing violation:</span>
                </div>
                {validationResult.errors.map((err, i) => (
                  <p key={i} className="pl-5 font-mono text-[11px] text-slate-300">
                    • {err}
                  </p>
                ))}
              </div>
            )}

            {/* Option B Hold Visual Note */}
            <div className="pt-2 text-[11px] text-slate-400 flex items-center justify-between border-t border-slate-700/50">
              <span className="flex items-center space-x-1.5">
                <span className="w-2 h-2 rounded-full bg-[#00d2ff]" />
                <strong>Option B Active:</strong> Visual clips extend through natural speech breath pauses to prevent black gaps.
              </span>
              <span className="font-mono text-slate-500">Master Clock: Voice-over</span>
            </div>
          </div>
        </div>

        {/* Panel Footer */}
        <div className="px-6 py-4 border-t border-[#26354a] bg-[#171d29] flex items-center justify-between shrink-0">
          <div className="text-xs text-slate-400">
            {isTimelineBuildReady ? (
              <span className="text-[#00e676] font-semibold flex items-center space-x-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Ready to assemble <strong className="text-white">{validationResult.beatCount} clips</strong> cut to spoken audio.</span>
              </span>
            ) : validationResult.errors.length > 0 ? (
              <span className="text-[#ff5252] font-semibold flex items-center space-x-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Cannot build timeline: {validationResult.errors.length} timing error(s) must be resolved.</span>
              </span>
            ) : validationResult.unmatchedCount > 0 ? (
              <span className="text-[#ff9800] font-semibold flex items-center space-x-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Cannot build timeline: {validationResult.unmatchedCount} unmatched beat(s) need images.</span>
              </span>
            ) : srtCues.length === 0 ? (
              <span className="text-[#ff9800] font-semibold">
                SRT subtitles required to build timeline cut to spoken audio.
              </span>
            ) : availableVisualPool.length === 0 ? (
              <span className="text-[#ff9800] font-semibold">
                Images required to build timeline.
              </span>
            ) : (
              <span>Paste script beats or load preset to begin.</span>
            )}
          </div>

          <div className="flex items-center space-x-3">
            <button
              id="btn-close-matching-engine-footer"
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-[#222c3d] hover:bg-[#2b394e] text-slate-300 text-xs font-semibold transition-colors"
            >
              Close
            </button>
            <button
              id="btn-build-timeline-footer"
              type="button"
              disabled={!isTimelineBuildReady}
              onClick={handleBuildTimelineClick}
              className={`px-5 py-2 rounded-xl text-xs font-bold flex items-center space-x-2 transition-all ${
                isTimelineBuildReady
                  ? 'bg-gradient-to-r from-[#00d2ff] to-[#7c4dff] text-white hover:opacity-90 shadow-lg shadow-[#00d2ff]/20 cursor-pointer'
                  : 'bg-[#222c3d] text-slate-500 cursor-not-allowed border border-slate-800'
              }`}
            >
              <Sparkles className="w-4 h-4" />
              <span>Build Timeline</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
