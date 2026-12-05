export type MediaType = 'video' | 'image' | 'audio';

export interface SrtCue {
  id: number;
  start: number; // in seconds with millisecond precision, e.g. 26.950
  end: number;   // in seconds with millisecond precision, e.g. 27.190
  text: string;  // exact subtitle text
  rawText?: string;
}

export type TimingSourceType =
  | 'SRT'
  | 'SRT + text alignment'
  | 'Estimated'
  | 'Fallback transcription';

export interface MediaItem {
  id: string;
  name: string;
  type: MediaType;
  url: string;
  duration: number; // in seconds (for images default 5s or flexible)
  thumbnailUrl?: string;
  aspectRatio?: number;
  width?: number;
  height?: number;
  waveformPeaks?: number[]; // downsampled audio peaks (-1 to 1 or 0 to 1)
  detectedPhrases?: DetectedSpeechPhrase[]; // speech pause intervals and valleys
  sizeLabel?: string;
  category?: 'uploads' | 'samples' | 'ai-extracted';
  originalFilename?: string;
  format?: string; // 'png' | 'jpg' | 'webp' | etc.
  visualDescription?: string; // Narrative description of visual content (for Case E/F)
  tags?: string[]; // Visual semantic tags
  isVisuallyDisqualified?: boolean; // Flag if visual contradicts script beat despite filename match
}

export type TrackType = 'video' | 'overlay' | 'text' | 'audio';

export interface ClipTransform {
  scale: number; // 1 = 100%
  positionX: number; // in px or %
  positionY: number;
  rotation: number; // degrees
  opacity: number; // 0 to 1
  blendMode?: 'normal' | 'multiply' | 'screen' | 'overlay' | 'darken' | 'lighten';
}

export interface ClipAudioProps {
  volume: number; // 0 to 2 (1 = 100%)
  fadeIn: number; // in seconds
  fadeOut: number; // in seconds
  isMuted?: boolean;
  crossfadeWithNext?: boolean;
  duckingExempt?: boolean;
}

export interface ClipTextProps {
  content: string;
  fontSize: number;
  fontFamily: string;
  color: string;
  backgroundColor?: string;
  fontWeight: string;
  textAlign: 'left' | 'center' | 'right';
  strokeColor?: string;
  strokeWidth?: number;
}

export interface ClipShapeProps {
  kind: 'rect' | 'ellipse';
  widthPct: number; // 0.1 to 100, percent of frame width
  heightPct: number; // 0.1 to 100, percent of frame height
  fill: string; // hex (#rgb, #rrggbb, #rrggbbaa) or rgb()/rgba()
  strokeColor?: string;
  strokeWidth?: number; // px, 0 to 50
}

export interface ClipCutoutConfig {
  enabled: boolean;
  type: 'chroma' | 'auto'; // Chroma key color removal OR Auto background cutout
  keyColor: string; // hex color e.g. '#00ff00', '#0000ff', '#000000'
  similarity: number; // 1 to 100 (tolerance)
  smoothness: number; // 0 to 100 (feather / edge softness)
  spillReduction?: number; // 0 to 100 (desaturate green/blue fringe)
}

export type ShortClipExtendMode = 'loop' | 'freeze' | 'stretch';

export type ClipFitAction = 'trimmed' | 'looped' | 'freeze-held' | 'stretched' | 'exact';

export interface TimelineClip {
  id: string;
  trackId: string;
  mediaId?: string;
  name: string;
  type: 'video' | 'image' | 'audio' | 'text' | 'shape';
  startTime: number; // timeline start time in seconds
  duration: number; // duration on timeline in seconds
  trimStart: number; // trim offset from beginning of source media
  sourceDuration?: number; // natural duration of source video clip in seconds
  shortClipMode?: ShortClipExtendMode; // how to handle when sourceDuration < beat duration
  clipFitAction?: ClipFitAction; // 'trimmed' | 'looped' | 'freeze-held' | 'stretched' | 'exact'
  clipFitSummary?: string; // e.g. 'Trimmed 5.20s → 1.80s' or 'Looped 1.10s → 2.40s'
  /** Exact seconds to freeze the final frame when shortClipMode === 'freeze' (used by Skill 2) */
  freezeSeconds?: number;
  color: string;
  thumbnailUrl?: string;
  mediaUrl?: string;
  transform: ClipTransform;
  audioProps: ClipAudioProps;
  textProps?: ClipTextProps;
  shapeProps?: ClipShapeProps; // only when type === 'shape'
  waveformPeaks?: number[];
  detectedPhrases?: DetectedSpeechPhrase[];
  speed?: number; // 1.0 = normal
  matchedFilename?: string;
  matchScore?: number;
  matchReason?: string;
  deadSpaceHeld?: number; // seconds of silent pause held without black gaps

  // Background removal / Cutout config
  cutout?: ClipCutoutConfig;

  // Keyframe animation
  keyframes?: ClipKeyframe[];

  // Desktop Pro Feature 1: Transitions (In & Out)
  transitionIn?: ClipTransition;
  transitionOut?: ClipTransition;

  // Desktop Pro Feature 2: Color Grading & 3D LUT
  colorGrade?: ClipColorGrade;

  // Desktop Pro Feature 3: Video Masking
  mask?: ClipMaskConfig;

  // Desktop Pro Feature 4: Audio Denoise & Parametric EQ
  audioFilters?: ClipAudioFilterConfig;

  // SRT & Beat Timing attributes
  scriptBeatId?: string; // exact beat ID preserved e.g. "23a"
  beatId?: string;       // exact script beat ID
  scriptText?: string;   // script beat text
  imageId?: string;      // matched image/video ID
  imageFilename?: string;// matched image/video filename
  srtCueIds?: number[];  // matched SRT cue IDs
  audioStart?: number;   // authoritative audio start timestamp
  audioEnd?: number;     // authoritative audio end timestamp
  timingSource?: TimingSourceType | string;
  timingConfidence?: number;
  matchedSrtCues?: number[];
  isUnassigned?: boolean; // true if beat has no assigned image/video
}

export type TransitionType =
  | 'dissolve'
  | 'wipe_left'
  | 'wipe_right'
  | 'wipe_up'
  | 'wipe_down'
  | 'slide_left'
  | 'slide_right'
  | 'glitch';

export interface ClipTransition {
  id: string;
  type: TransitionType;
  duration: number; // in seconds (0.2s to 3.0s)
}

export interface ColorWheelValue {
  x: number; // -1 to +1 (hue angle / saturation)
  y: number; // -1 to +1
  intensity: number; // -100 to +100 master luminance / brightness offset
}

export interface ClipColorGrade {
  enabled: boolean;
  temperature: number; // -100 to +100
  tint: number; // -100 to +100
  exposure: number; // -100 to +100
  contrast: number; // -100 to +100
  highlights: number; // -100 to +100
  shadows: number; // -100 to +100
  whites: number; // -100 to +100
  blacks: number; // -100 to +100
  saturation: number; // -100 to +100
  vibrance: number; // -100 to +100
  lift: ColorWheelValue; // Shadows
  gamma: ColorWheelValue; // Midtones
  gain: ColorWheelValue; // Highlights
  activeLutId?: string;
  lutIntensity?: number; // 0 to 1
}

export type MaskShape = 'rectangle' | 'ellipse' | 'split' | 'bezier';

export interface ClipMaskConfig {
  enabled: boolean;
  shape: MaskShape;
  inverted: boolean;
  feather: number; // 0 to 100px
  roundness: number; // 0 to 100%
  splitAngle: number; // 0 to 360 degrees
  rectWidth: number; // 10 to 100%
  rectHeight: number; // 10 to 100%
  centerX: number; // -50 to +50%
  centerY: number; // -50 to +50%
}

export interface AudioBand {
  id: string;
  name: string;
  frequency: number; // in Hz
  gain: number; // in dB (-18 to +18)
  q: number; // quality factor
  type: 'lowshelf' | 'peaking' | 'highshelf' | 'highpass' | 'lowpass';
}

export interface ClipAudioFilterConfig {
  denoise: {
    enabled: boolean;
    reductionDb: number; // 0 to 30 dB
  };
  eq: {
    enabled: boolean;
    bands: AudioBand[];
  };
}

export interface TimelineMarker {
  id: string;
  time: number; // in seconds
  color: 'cyan' | 'amber' | 'rose' | 'emerald' | 'purple';
  label: string;
  trackId?: string;
}

export type KeyframeProperty = 'scale' | 'positionX' | 'positionY' | 'opacity' | 'volume' | 'rotation';
export type KeyframeEasing = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut';

export interface ClipKeyframe {
  id: string;
  timeOffset: number; // in seconds relative to clip.startTime (0 <= timeOffset <= clip.duration)
  property: KeyframeProperty;
  value: number;
  easing?: KeyframeEasing;
}

export interface BatchSyncLog {
  id: string;
  batchIndex: number;
  timeSeconds: number;
  scriptText: string;
  matchedFilename: string;
  matchScore: number;
  matchReason: string;
  deadSpaceHeld: number; // in seconds
  clipDuration: number;
}

export interface ProgressiveSyncProgress {
  batchIndex: number;
  totalBatches: number;
  percent: number;
  statusText: string;
  currentBeatTime: number;
  allClips: TimelineClip[];
  latestLog?: BatchSyncLog;
  isComplete: boolean;
}

export interface AutoDuckingConfig {
  enabled: boolean;
  depthDb: number; // e.g. -14dB
  duckGain: number; // linear multiplier e.g. 0.20
  attackMs: number; // e.g. 150ms
  releaseMs: number; // e.g. 400ms
}

export interface TimelineTrack {
  id: string;
  name: string;
  type: TrackType;
  isMuted: boolean;
  isLocked: boolean;
  isVisible: boolean;
  height: number;
  audioRole?: 'voice' | 'bgm' | 'sfx';
  autoDucking?: AutoDuckingConfig;
}

export interface DetectedSpeechPhrase {
  index: number;
  startTime: number; // in seconds, when phrase starts
  endTime: number; // in seconds, when phrase stops
  duration: number; // spoken duration
  pauseAfter: number; // dead space pause until next phrase
}

export interface ScriptBeat {
  id: string; // Exact beat ID preserved e.g. "23a", "23b", "24"
  text: string;
  rawText?: string;
  beatNumber?: number; // numeric order index
  timeSeconds?: number; // when phrase starts
  endTimeSeconds?: number; // when phrase stops
  hasExplicitTimestamp?: boolean; // true ONLY if explicit [00:00 - 00:05] timestamp was in the script
  keyword?: string;
}

export interface MatchedBeatData {
  beatIndex: number; // 1-based sequential display index
  id: string; // Exact script beat ID e.g. "23a", "23b", "24"
  scriptText: string;
  matchedImage: MediaItem | null;
  matchedFilename?: string;
  matchConfidence: number; // 0.0 to 1.0 (Image/Video match confidence)
  matchReason: string;
  isMatched: boolean; // true if an image or video clip is assigned

  // Video clip source & fit metadata
  sourceDuration?: number;
  beatDuration?: number;
  clipFitAction?: ClipFitAction;
  clipFitSummary?: string;

  // Timing & SRT alignment fields
  audioStart: number; // resolved start in seconds (millisecond precision)
  audioEnd: number;   // resolved end in seconds (millisecond precision)
  matchedSrtCues: number[]; // e.g. [17] or [12, 13]
  matchedTranscript: string;
  timingSource: TimingSourceType;
  timingConfidence: number; // 0.0 to 1.0
  isBoundaryEstimated: boolean;
  timingReason: string;

  hasExplicitTimestamp?: boolean;
  isAudioAligned: boolean;
  holdPause?: number; // silence held until next beat begins (No black gaps)
}

export type AspectRatioType = '16:9' | '9:16' | '1:1' | '4:5' | '21:9';

export interface ProjectSettings {
  name: string;
  aspectRatio: AspectRatioType;
  fps: number;
  resolution: { width: number; height: number };
  sampleRate: number;
}

export type { Skill2Plan } from './utils/skill2/types.ts';

