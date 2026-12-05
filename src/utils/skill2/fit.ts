import type { ShotFit } from './types';

export interface FitOptions {
  trimLeadIn: number; // seconds skipped at the start of a long scene
  maxFreezeSeconds: number; // longest allowed held last frame
  minSpeed: number; // slowest allowed playback speed
  maxSpeed: number; // fastest allowed playback speed (used for speed-ups)
}

export const DEFAULT_FIT_OPTIONS: FitOptions = {
  trimLeadIn: 0.3,
  maxFreezeSeconds: 1.0,
  minSpeed: 0.8,
  maxSpeed: 1.2,
};

const round3 = (n: number) => Math.round(n * 1000) / 1000;

// Decides how one scene fills one voiceover line.
// Order: trim if the scene is long enough, otherwise slow it slightly, otherwise freeze the last frame, otherwise ask for more footage.
export function fitShot(
  lineDuration: number,
  sceneDuration: number,
  options: Partial<FitOptions> = {}
): ShotFit {
  const o = { ...DEFAULT_FIT_OPTIONS, ...options };
  if (!(lineDuration > 0) || !(sceneDuration > 0)) {
    throw new Error('fitShot needs positive line and scene durations.');
  }

  if (sceneDuration >= lineDuration) {
    const slack = sceneDuration - lineDuration;
    return {
      action: 'trim',
      trimStart: round3(Math.max(0, Math.min(o.trimLeadIn, slack))),
      speed: 1,
      freezeSeconds: 0,
    };
  }

  const speed = sceneDuration / lineDuration; // below 1 means slower playback
  if (speed >= o.minSpeed && speed <= o.maxSpeed) {
    return { action: 'speed', trimStart: 0, speed: round3(speed), freezeSeconds: 0 };
  }

  const deficit = lineDuration - sceneDuration;
  if (deficit <= o.maxFreezeSeconds) {
    return { action: 'freeze', trimStart: 0, speed: 1, freezeSeconds: round3(deficit) };
  }

  return { action: 'needs_more_footage', trimStart: 0, speed: 1, freezeSeconds: 0 };
}
