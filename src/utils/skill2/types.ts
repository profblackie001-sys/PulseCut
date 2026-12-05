// Skill 2: voiceover-driven long-form assembly. Shared types.

export type ShotType = 'wide' | 'medium' | 'close' | 'insert' | 'other';
export type CameraMotion = 'static' | 'pan' | 'dolly' | 'handheld' | 'zoom' | 'other';
export type QualityFlag = 'blur' | 'dark' | 'shake' | 'artifact' | 'none';

export interface ClipScene {
  id: string;
  assetId: string;
  start: number; // seconds inside the source asset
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
  durationSec: number;
  hasAudio: boolean;
  isStill: boolean;
  realisticPeoplePlacesEvents: boolean; // used for the disclosure report
  scenes: ClipScene[];
}

export interface VoiceoverLine {
  id: string;
  text: string;
  start: number; // seconds on the voiceover timeline
  end: number;
}

export type FitAction = 'trim' | 'speed' | 'freeze' | 'needs_more_footage';

export interface ShotFit {
  action: FitAction;
  trimStart: number; // seconds into the scene where the shot starts
  speed: number; // 1 = normal
  freezeSeconds: number; // extra held last frame
}

export interface CandidateOption {
  sceneId: string;
  assetId: string;
  sceneDuration: number;
  score: number; // 0..1 from the model's ranking
  reason: string;
  confidence: 'high' | 'medium' | 'low';
}

export interface ChosenShot {
  lineId: string;
  sceneId: string;
  assetId: string;
  fit: ShotFit;
  confidence: 'high' | 'medium' | 'low';
  reason: string;
}
