export type ShotType = 'wide' | 'medium' | 'close' | 'insert' | 'other';

export type CameraMotion = 'static' | 'pan' | 'dolly' | 'handheld' | 'zoom';

export type QualityFlag = 'blur' | 'dark' | 'shake' | 'artifact' | 'none';

export type MatchConfidence = 'high' | 'medium' | 'low';

export type Skill2FitAction = 'trim' | 'speed' | 'freeze' | 'chain' | 'needs_footage' | 'hold_still';

export interface ClipScene {
  sceneId: string;
  assetId: string;
  start: number;
  end: number;
  shotType: ShotType;
  subjects: string[];
  actions: string[];
  setting: string;
  mood: string;
  camera: CameraMotion;
  onScreenText: string;
  qualityFlags: QualityFlag[];
  usable: boolean;
  summary: string;
}

export interface ClipAsset {
  id: string;
  hash: string;
  name?: string;
  durationSec: number;
  hasAudio: boolean;
  isStill: boolean;
  width?: number;
  height?: number;
  realisticPeoplePlacesEvents: boolean;
  scenes: ClipScene[];
}

export interface VoiceoverLine {
  id: string;
  index: number;
  text: string;
  start: number;
  end: number;
  duration: number;
  cueIds: number[];
}

export interface MatchCandidate {
  sceneId: string;
  score: number;
  reason: string;
  confidence: MatchConfidence;
}

export interface LineMatches {
  lineId: string;
  candidates: MatchCandidate[];
}

export interface CandidateOption {
  sceneId: string;
  assetId: string;
  scene: ClipScene;
  asset: ClipAsset;
  score: number;
  reason: string;
  confidence: MatchConfidence;
}

export interface FitOptions {
  minSpeed?: number; // default 0.8
  maxSpeed?: number; // default 1.2
  maxFreezeSec?: number; // default 1.0
  defaultTrimLeadInSec?: number; // default 0.3
}

export interface FitResult {
  action: Skill2FitAction;
  trimStart: number;
  sourceIn: number;
  sourceOut: number;
  speed: number;
  freezeSeconds: number;
  coveredSeconds: number;
  remainingGapSeconds: number;
  needsMoreFootage: boolean;
  notes: string;
}

export interface MatchSelectionOptions extends FitOptions {
  maxReusePerAsset?: number; // default 2
  allowOverMaxReuseIfEmpty?: boolean; // default false
}

export interface SelectionState {
  previousAssetId: string | null;
  recentShotTypes: ShotType[];
  usageCounts: Record<string, number>;
}

export interface ChosenShot {
  lineId: string;
  lineIndex: number;
  lineText: string;
  assetId: string;
  sceneId: string;
  secondarySceneId?: string;
  secondaryAssetId?: string;
  timelineStart: number;
  timelineEnd: number;
  duration: number;
  fit: FitResult;
  score: number;
  reason: string;
  confidence: MatchConfidence;
  shotType: ShotType;
  beatSnapped: boolean;
  snapDeltaSec: number;
  alternatives: CandidateOption[];
}

export interface UnfilledLine {
  lineId: string;
  lineIndex: number;
  lineText: string;
  timelineStart: number;
  timelineEnd: number;
  duration: number;
  needsFootage: true;
  flowPromptSuggestion: string;
  reason: string;
  alternatives: CandidateOption[];
}

export interface DisclosureReport {
  likelyRequired: 'yes' | 'no' | 'check';
  reasons: string[];
  flaggedAssetIds: string[];
  note: string;
}

export interface Skill2PlanSummary {
  totalLines: number;
  filledLines: number;
  unfilledCount: number;
  highConfidenceCount: number;
  mediumConfidenceCount: number;
  lowConfidenceCount: number;
  beatSnappedCount: number;
  totalDurationSec: number;
}

export interface Skill2Plan {
  shots: ChosenShot[];
  unfilledLines: UnfilledLine[];
  violations: string[];
  disclosure: DisclosureReport;
  summary: Skill2PlanSummary;
}

export interface AnalyzeClipFrame {
  t: number;
  jpegBase64: string;
}
