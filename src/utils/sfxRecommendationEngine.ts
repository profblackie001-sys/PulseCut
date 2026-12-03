import { SrtCue, TimelineClip, MediaItem } from '../types';
import {
  generateRunningFootstepsWavUrl,
  generateSneakFootstepsWavUrl,
  generateShockSuspenseWavUrl,
  generateHeartbeatWavUrl,
  generateHeavyBoomWavUrl,
  generateSubBraamWavUrl,
  generateMetallicBladeWavUrl,
  generateFastSwooshWavUrl,
  generateReverseCymbalWavUrl,
  generateGlitchHitWavUrl,
  generateSuccessChimeWavUrl,
  generateMysteryBgmWavUrl,
  generateEscalationBgmWavUrl,
  generateEpicOrchestralBgmWavUrl,
  generateLoFiPianoBgmWavUrl,
  generateCyberpunkBgmWavUrl,
} from './sampleAudioAssets';

export interface SfxRecommendation {
  id: string;
  sfxId: string;
  sfxName: string;
  category: 'movement' | 'shock' | 'impact' | 'whoosh' | 'stinger' | 'bgm';
  timestamp: number;
  duration: number;
  decodedDuration?: number;
  waveformPeaks?: number[];
  reason: string;
  matchedText: string;
  elevenLabsPrompt: string;
  matchedAssetUrl?: string;
  matchedAssetName?: string;
  generatedAudioUrl?: string;
  customSfxId?: string;
  generateUrl: () => string;
}

export interface StoryAudioAnalysis {
  recommendedBgm: {
    id: string;
    name: string;
    mood: string;
    genre?: string;
    reason: string;
    generateUrl: (dur?: number) => string;
  };
  recommendedSfx: SfxRecommendation[];
  summary: string;
  spottingError?: string;
  coverageStats?: {
    totalBeats: number;
    targetPct: number;
    achievedPct: number;
    filledGapCount: number;
  };
}

interface KeywordRule {
  keywords: string[];
  sfxId: string;
  sfxName: string;
  category: 'movement' | 'shock' | 'impact' | 'whoosh' | 'stinger';
  duration: number;
  elevenLabsPrompt: string;
  reasonTemplate: (matchedWord: string) => string;
  generateUrl: () => string;
}

const SFX_KEYWORD_RULES: KeywordRule[] = [
  // 1. Dramatic Plot Twists & Grid Blackouts ("Suddenly, the entire grid went dark...")
  {
    keywords: [
      'went dark',
      'grid',
      'blackout',
      'power out',
      'suddenly',
      'plot twist',
      'betrayal',
      'trap',
      'everything changed',
      'truth',
      'revealed',
      'revelation',
      'climax',
      'realized',
      'realize',
      'never again',
      'braam',
    ],
    sfxId: 'sfx-sub-braam',
    sfxName: 'Soft Wooden Door Thud',
    category: 'impact',
    duration: 1.4,
    elevenLabsPrompt: 'Low wooden door thud in quiet room',
    reasonTemplate: (w) =>
      `Dramatic plot twist / revelation ("${w}"): Places a subtle physical room thud right on the cut.`,
    generateUrl: generateSubBraamWavUrl,
  },

  // 2. Action Beats: Typing, Cash Register, Door Slam, Chime
  {
    keywords: [
      'typing',
      'typed',
      'keyboard',
      'terminal',
      'code',
      'coding',
      'entered',
      'encrypted',
      'password',
    ],
    sfxId: 'sfx-glitch-hit',
    sfxName: 'Mechanical Keyboard Typing',
    category: 'movement',
    duration: 1.5,
    elevenLabsPrompt: 'Crisp mechanical computer keyboard typing clicks',
    reasonTemplate: (w) =>
      `Action beat ("${w}"): Triggers crisp mechanical keyboard typing foley.`,
    generateUrl: generateGlitchHitWavUrl,
  },
  {
    keywords: [
      'cash',
      'money',
      'dollars',
      'million',
      'billion',
      'profit',
      'register',
      'paid',
      'wealth',
      'bank',
      'fortune',
    ],
    sfxId: 'sfx-success-chime',
    sfxName: 'Cash Register Cha-Ching',
    category: 'stinger',
    duration: 1.4,
    elevenLabsPrompt: 'Crisp metallic cash register cha-ching bell ring with coin clink',
    reasonTemplate: (w) =>
      `Financial / reward beat ("${w}"): Triggers a punchy cash register cha-ching accent.`,
    generateUrl: generateSuccessChimeWavUrl,
  },
  {
    keywords: [
      'door',
      'slammed',
      'slam',
      'locked',
      'vault',
      'sealed',
      'shut',
      'breached',
      'breach',
      'gate',
    ],
    sfxId: 'sfx-heavy-boom',
    sfxName: 'Heavy Wooden Door Shut',
    category: 'impact',
    duration: 1.5,
    elevenLabsPrompt: 'Heavy wooden door closing shut with latch click',
    reasonTemplate: (w) =>
      `Action beat ("${w}"): Triggers a realistic door closing foley right on the scene beat.`,
    generateUrl: generateHeavyBoomWavUrl,
  },

  // 3. Running & Chasing
  {
    keywords: [
      'running',
      'runs',
      'ran',
      'sprint',
      'sprinted',
      'sprinting',
      'chase',
      'chased',
      'chasing',
      'escaping',
      'hurried',
      'dashed',
      'fled',
      'fleeing',
      'raced',
    ],
    sfxId: 'sfx-running-footsteps',
    sfxName: 'Running Footsteps Sprint',
    category: 'movement',
    duration: 1.8,
    elevenLabsPrompt: 'Fast footsteps running on concrete pavement',
    reasonTemplate: (w) =>
      `Detected action keyword "${w}": Adds crisp footsteps for movement.`,
    generateUrl: generateRunningFootstepsWavUrl,
  },

  // 4. Shock, Horror & Sudden Tension Spikes
  {
    keywords: [
      'shock',
      'shocked',
      'shocking',
      'gasp',
      'gasped',
      'horror',
      'horrified',
      'screech',
      'screamed',
      'terror',
      'unbelievable',
      'frozen',
      'jaw drop',
      'unexpected',
      'stunned',
    ],
    sfxId: 'sfx-shock-screech',
    sfxName: 'Sharp Glass Table Foley',
    category: 'shock',
    duration: 1.2,
    elevenLabsPrompt: 'Sharp glass cup set down on wooden table',
    reasonTemplate: (w) =>
      `Tension spike ("${w}"): Accentuates the moment with crisp physical foley.`,
    generateUrl: generateShockSuspenseWavUrl,
  },

  // 5. Suspense, Fear & Anticipation
  {
    keywords: [
      'heartbeat',
      'fear',
      'nervous',
      'waiting',
      'silence',
      'dread',
      'danger',
      'whisper',
      'creeping',
      'darkness',
      'shadows',
      'shadow',
      'hiding',
      'crept',
      'lurking',
      'seconds remaining',
    ],
    sfxId: 'sfx-heartbeat',
    sfxName: 'Quiet Clock Ticking Foley',
    category: 'shock',
    duration: 1.6,
    elevenLabsPrompt: 'Quiet mechanical grandfather clock ticking softly',
    reasonTemplate: (w) =>
      `Suspense cue ("${w}"): Subtle mechanical clock ticking to build anticipation.`,
    generateUrl: generateHeartbeatWavUrl,
  },

  // 6. Heavy Impact, Destruction & Explosions
  {
    keywords: [
      'boom',
      'explosion',
      'exploded',
      'crashed',
      'crash',
      'impact',
      'shattered',
      'struck',
      'blast',
      'collapsed',
      'thunder',
    ],
    sfxId: 'sfx-heavy-boom',
    sfxName: 'Distant Thunder Rumble',
    category: 'impact',
    duration: 1.8,
    elevenLabsPrompt: 'Deep distant thunder rumble outdoors',
    reasonTemplate: (w) =>
      `Physical impact ("${w}"): Natural thunder rumble to give weight to the cut.`,
    generateUrl: generateHeavyBoomWavUrl,
  },

  // 7. Sneaking, Creeping & Stealth
  {
    keywords: [
      'sneak',
      'sneaking',
      'sneaked',
      'tiptoe',
      'quietly',
      'silently',
      'stealth',
      'stalking',
      'cautious',
    ],
    sfxId: 'sfx-sneak-footsteps',
    sfxName: 'Sneaking / Creeping Footsteps',
    category: 'movement',
    duration: 2.2,
    elevenLabsPrompt: 'Slow cautious stealthy footsteps creeping on a quiet wooden floor',
    reasonTemplate: (w) =>
      `Stealth action ("${w}"): Subtle cautious footsteps for heightened suspense.`,
    generateUrl: generateSneakFootstepsWavUrl,
  },

  // 8. Sword, Blade & Sharp Weapon Clashes
  {
    keywords: [
      'sword',
      'blade',
      'slash',
      'slashed',
      'cut',
      'stab',
      'stabbed',
      'knife',
      'metal',
      'strike',
      'sliced',
    ],
    sfxId: 'sfx-metal-blade',
    sfxName: 'Metallic Blade Slash',
    category: 'impact',
    duration: 1.0,
    elevenLabsPrompt: 'Sharp metallic sword blade draw and fast air slash resonance',
    reasonTemplate: (w) =>
      `Combat beat ("${w}"): Sharp metallic blade draw and slash resonance.`,
    generateUrl: generateMetallicBladeWavUrl,
  },

  // 9. Fast Visual Shifts, Topic Jumps & Dodges
  {
    keywords: [
      'dodge',
      'dodged',
      'swing',
      'swung',
      'quick',
      'fast',
      'flash',
      'whip',
      'turned around',
      'whoosh',
      'meanwhile',
      'hours later',
      'next day',
    ],
    sfxId: 'sfx-fast-swoosh',
    sfxName: 'Soft Air Transition Whoosh',
    category: 'whoosh',
    duration: 0.8,
    elevenLabsPrompt: 'Soft clean air whoosh transition swipe',
    reasonTemplate: (w) =>
      `Fast visual shift / topic jump ("${w}"): Places a clean air whoosh transition right at the cut.`,
    generateUrl: generateFastSwooshWavUrl,
  },

  // 10. Paper Page Turn Transition
  {
    keywords: [
      'building up',
      'tension grew',
      'approached',
      'getting closer',
      'countdown',
      'brink',
      'ready',
      'transition',
    ],
    sfxId: 'sfx-reverse-cymbal',
    sfxName: 'Crisp Paper Page Turn',
    category: 'whoosh',
    duration: 1.2,
    elevenLabsPrompt: 'Crisp paper book page turning softly',
    reasonTemplate: (w) =>
      `Scene progression ("${w}"): Crisp paper page turn leading into the incoming cut.`,
    generateUrl: generateReverseCymbalWavUrl,
  },

  // 11. Computer, Tech & UI Clicks
  {
    keywords: [
      'glitch',
      'screen',
      'computer',
      'robot',
      'cyber',
      'electric',
      'hacked',
      'system',
      'digital',
      'ai',
      'frequency',
      'signal',
      'transmission',
    ],
    sfxId: 'sfx-glitch-hit',
    sfxName: 'Crisp Computer Mouse & Key Click',
    category: 'stinger',
    duration: 0.9,
    elevenLabsPrompt: 'Single clean computer mouse click and key tap',
    reasonTemplate: (w) =>
      `Tech / screen beat ("${w}"): Clean computer click synced to the visual cue.`,
    generateUrl: generateGlitchHitWavUrl,
  },

  // 12. Positive Revelations, Magic & Achievements
  {
    keywords: [
      'magic',
      'miracle',
      'success',
      'won',
      'solved',
      'sparkle',
      'treasure',
      'beautiful',
      'saved',
      'hope',
      'survived',
    ],
    sfxId: 'sfx-success-chime',
    sfxName: 'Warm Acoustic Bell Chime',
    category: 'stinger',
    duration: 1.3,
    elevenLabsPrompt: 'Single warm acoustic bell chime ring',
    reasonTemplate: (w) =>
      `Positive payoff ("${w}"): Warm acoustic chime for narrative resolution.`,
    generateUrl: generateSuccessChimeWavUrl,
  },

  // 13. Waking Up, Bedroom, Morning, Night, Sleep & Quiet Introspection
  {
    keywords: [
      'wake',
      'woke',
      'waking',
      'sleep',
      'sleeping',
      'bed',
      'room',
      'morning',
      'night',
      'dream',
      'eyes',
      'tired',
      'alone',
    ],
    sfxId: 'sfx-sneak-steps',
    sfxName: 'Soft Bedsheet Cloth Rustle',
    category: 'movement',
    duration: 1.4,
    elevenLabsPrompt: 'Soft cotton bedsheet fabric rustling once',
    reasonTemplate: (w) =>
      `Intimate scene foley ("${w}"): Subtle cotton bedsheet cloth movement.`,
    generateUrl: generateSneakFootstepsWavUrl,
  },

  // 14. Millions of People, Crowd, Society, World & City Life
  {
    keywords: [
      'millions',
      'people',
      'everyone',
      'crowd',
      'world',
      'society',
      'human',
      'humans',
      'city',
      'street',
      'public',
      'generation',
    ],
    sfxId: 'sfx-reverse-cymbal',
    sfxName: 'Quiet Outdoor City Ambience',
    category: 'stinger',
    duration: 1.8,
    elevenLabsPrompt: 'Quiet distant outdoor city street ambience',
    reasonTemplate: (w) =>
      `Scale & society cue ("${w}"): Subtle outdoor city atmosphere.`,
    generateUrl: generateReverseCymbalWavUrl,
  },

  // 15. Phone, Screen, Scrolling, Social Media & Notifications
  {
    keywords: [
      'phone',
      'screen',
      'scroll',
      'scrolling',
      'social',
      'media',
      'notification',
      'message',
      'text',
      'app',
      'online',
      'internet',
      'device',
      'watch',
      'watching',
    ],
    sfxId: 'sfx-glitch-hit',
    sfxName: 'Smartphone Notification Ding',
    category: 'stinger',
    duration: 1.0,
    elevenLabsPrompt: 'Single clean smartphone glass notification ding',
    reasonTemplate: (w) =>
      `Digital/screen moment ("${w}"): Clean glass notification ding.`,
    generateUrl: generateGlitchHitWavUrl,
  },

  // 16. Brain, Mind, Dopamine, Thought, Focus & Psychological Beats
  {
    keywords: [
      'brain',
      'mind',
      'dopamine',
      'thought',
      'think',
      'thinking',
      'focus',
      'attention',
      'habit',
      'memory',
      'psychology',
      'control',
      'addicted',
      'addiction',
    ],
    sfxId: 'sfx-sub-braam',
    sfxName: 'Notebook Page Turn Foley',
    category: 'movement',
    duration: 1.2,
    elevenLabsPrompt: 'Crisp paper notebook page turning softly',
    reasonTemplate: (w) =>
      `Narrative study beat ("${w}"): Crisp notebook page turn foley.`,
    generateUrl: generateSubBraamWavUrl,
  },

  // 17. Time Passing, Clock, Hours, Everyday Routine
  {
    keywords: [
      'time',
      'clock',
      'hour',
      'hours',
      'minute',
      'minutes',
      'second',
      'seconds',
      'day',
      'days',
      'year',
      'years',
      'routine',
      'wasted',
    ],
    sfxId: 'sfx-heartbeat',
    sfxName: 'Mechanical Wristwatch Ticking',
    category: 'movement',
    duration: 1.5,
    elevenLabsPrompt: 'Quiet mechanical wristwatch ticking softly',
    reasonTemplate: (w) =>
      `Time cue ("${w}"): Subtle mechanical wristwatch ticking foley.`,
    generateUrl: generateHeartbeatWavUrl,
  },
];

/**
 * Cleans underscored/hashed filenames like:
 * "1._You_wake_up_in_dfa2b4b8.jpg" -> "You wake up in"
 * "20._Millions_of_people_are_10b1c786.jpg" -> "Millions of people are"
 */
export function cleanClipNameToSceneText(rawName: string): string {
  if (!rawName) return '';
  return rawName
    .replace(/\.[a-z0-9]{2,5}$/i, '') // remove extension (.jpg, .png, .mp4)
    .replace(/[_-][0-9a-f]{6,12}$/i, '') // remove trailing hex hash (_dfa2b4b8)
    .replace(/^(?:scene|clip|shot|img|image)?[_-\s]*\d+[._-\s]+/i, '') // remove leading "1._" or "20._"
    .replace(/[_-]+/g, ' ') // convert underscores/hyphens to spaces
    .replace(/\s+/g, ' ')
    .trim();
}

export interface AudioRecommendationOptions {
  scriptText?: string;
  scriptBeats?: Array<{ id?: string; text: string }>;
  srtCues?: SrtCue[];
  clips?: TimelineClip[];
  mediaList?: MediaItem[];
  totalDuration?: number;
  rawSrtText?: string;
  targetCoveragePct?: number;
  onProgress?: (statusText: string) => void;
}

export function parseRequestedSfxCoverage(text: string): number | undefined {
  const lower = text.toLowerCase();
  const pctMatch = lower.match(/\b(\d{2,3})\s*(?:%|percent)\b/);
  if (pctMatch) {
    const val = parseInt(pctMatch[1], 10);
    if (Number.isFinite(val)) {
      return Math.max(30, Math.min(100, val));
    }
  }
  if (/\b(every\s+scene|every\s+beat|every\s+cut|100\s*%|full\s+coverage)\b/.test(lower)) {
    return 100;
  }
  return undefined;
}

/**
 * Returns undefined so each scene generates a fresh, scene-specific ElevenLabs MP3
 * rather than reusing pre-seeded synthetic demo WAVs or generic old clips.
 */
function findMatchingAssetInBin(
  _ruleName: string,
  _category: string,
  _mediaList: MediaItem[] = []
): { url: string; name: string } | undefined {
  return undefined;
}

/**
 * Analyzes script beats, SRT subtitle cues, and timeline video cuts to recommend context-aware SFX & BGM
 * strictly for scenes that have a clear sound-producing action.
 */
export function analyzeStoryForAudioRecommendations(
  optionsOrScriptText: string | AudioRecommendationOptions = '',
  paramScriptBeats: Array<{ id?: string; text: string }> = [],
  paramSrtCues: SrtCue[] = [],
  paramTotalDuration: number = 20
): StoryAudioAnalysis {
  let scriptText = '';
  let scriptBeats: Array<{ id?: string; text: string }> = [];
  let srtCues: SrtCue[] = [];
  let clips: TimelineClip[] = [];
  let mediaList: MediaItem[] = [];
  let totalDuration = 20;

  if (typeof optionsOrScriptText === 'object' && optionsOrScriptText !== null) {
    scriptText = optionsOrScriptText.scriptText || '';
    scriptBeats = optionsOrScriptText.scriptBeats || [];
    srtCues = optionsOrScriptText.srtCues || [];
    clips = optionsOrScriptText.clips || [];
    mediaList = optionsOrScriptText.mediaList || [];
    totalDuration = optionsOrScriptText.totalDuration || 20;
  } else {
    scriptText = optionsOrScriptText || '';
    scriptBeats = paramScriptBeats;
    srtCues = paramSrtCues;
    totalDuration = paramTotalDuration;
  }

  const videoClips = clips
    .filter((c) => c.trackId === 'track-video')
    .sort((a, b) => a.startTime - b.startTime);
  const textClips = clips
    .filter((c) => c.trackId === 'track-text')
    .sort((a, b) => a.startTime - b.startTime);

  // Build unified scene units across the entire video timeline
  interface SceneScanUnit {
    sceneIndex: number;
    startTime: number;
    duration: number;
    rawLabel: string;
    cleanedText: string;
  }

  const sceneUnits: SceneScanUnit[] = [];

  if (videoClips.length > 0) {
    videoClips.forEach((vc, idx) => {
      const cleanedName = cleanClipNameToSceneText(vc.name);
      const overlappingCaptions = textClips
        .filter(
          (tc) =>
            tc.startTime < vc.startTime + vc.duration &&
            tc.startTime + tc.duration > vc.startTime
        )
        .map((tc) => tc.textProps?.content || cleanClipNameToSceneText(tc.name));
      const overlappingSrt = srtCues
        .filter(
          (cue) =>
            cue.start < vc.startTime + vc.duration && cue.end > vc.startTime
        )
        .map((cue) => cue.text);

      const combined = [
        cleanedName,
        vc.scriptText ? cleanClipNameToSceneText(vc.scriptText) : '',
        ...overlappingCaptions,
        ...overlappingSrt,
      ]
        .filter(Boolean)
        .join(' ');

      sceneUnits.push({
        sceneIndex: idx + 1,
        startTime: Math.max(0, Math.round(vc.startTime * 100) / 100),
        duration: vc.duration,
        rawLabel: `Scene ${idx + 1}`,
        cleanedText: combined || cleanedName || `Scene ${idx + 1}`,
      });
    });
  } else if (srtCues.length > 0) {
    srtCues.forEach((cue, idx) => {
      sceneUnits.push({
        sceneIndex: idx + 1,
        startTime: Math.max(0, Math.round(cue.start * 100) / 100),
        duration: Math.max(0.8, cue.end - cue.start),
        rawLabel: `Scene Beat ${idx + 1}`,
        cleanedText: cue.text,
      });
    });
  } else if (scriptBeats.length > 0) {
    const beatDuration = totalDuration / Math.max(1, scriptBeats.length);
    scriptBeats.forEach((beat, idx) => {
      sceneUnits.push({
        sceneIndex: idx + 1,
        startTime: Math.round(idx * beatDuration * 100) / 100,
        duration: beatDuration,
        rawLabel: `Scene Beat ${idx + 1}`,
        cleanedText: beat.text,
      });
    });
  }

  const recommendations: SfxRecommendation[] = [];

  if (sceneUnits.length > 0) {
    // Only include scenes that have a clear sound-producing action matching a keyword rule
    sceneUnits.forEach((unit, idx) => {
      const lowerText = unit.cleanedText.toLowerCase();

      let matchedRule: KeywordRule | null = null;
      let matchedKeyword = '';
      for (const rule of SFX_KEYWORD_RULES) {
        for (const kw of rule.keywords) {
          const regex = new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
          if (regex.test(lowerText)) {
            matchedRule = rule;
            matchedKeyword = kw;
            break;
          }
        }
        if (matchedRule) break;
      }

      if (matchedRule) {
        recommendations.push({
          id: `rec-sfx-${Date.now()}-${idx}`,
          sfxId: `${matchedRule.sfxId}-scene-${unit.sceneIndex}`,
          sfxName: `Scene ${unit.sceneIndex}: ${matchedRule.sfxName}`,
          category: matchedRule.category,
          timestamp: unit.startTime,
          duration: Math.min(matchedRule.duration, Math.max(0.8, unit.duration)),
          reason: `${unit.rawLabel} ("${unit.cleanedText.slice(0, 48)}"): ${matchedRule.reasonTemplate(matchedKeyword)}`,
          matchedText: unit.cleanedText,
          elevenLabsPrompt: matchedRule.elevenLabsPrompt,
          generateUrl: matchedRule.generateUrl,
        });
      }
    });
  }

  recommendations.sort((a, b) => a.timestamp - b.timestamp);

  // Recommend BGM based on overall story mood & genre
  const fullText = (
    scriptText +
    ' ' +
    sceneUnits.map((u) => u.cleanedText).join(' ')
  ).toLowerCase();
  const hasCyberpunk = /\b(cyber|robot|neon|hacker|future|digital|synth|grid|vault)\b/i.test(fullText);
  const hasAction = /\b(run|running|sprint|fight|danger|chase|escape|battle|gun|speed|breach)\b/i.test(fullText);
  const hasEpic = /\b(hero|war|legend|champion|victory|kingdom|destiny|rise|showdown)\b/i.test(fullText);
  const hasEmotional = /\b(sad|memory|love|heartbreak|peace|calm|quiet|lost|alone|wake)\b/i.test(fullText);

  let recommendedBgm;
  if (hasCyberpunk) {
    recommendedBgm = {
      id: 'bgm-cyberpunk-synth',
      name: 'Cyberpunk Action Synthwave (130 BPM)',
      mood: 'High Energy & Retro-Futuristic',
      genre: 'Synthwave',
      reason: 'Fast 130 BPM arpeggiated bassline and drums to match high-tech action pacing.',
      generateUrl: generateCyberpunkBgmWavUrl,
    };
  } else if (hasEpic) {
    recommendedBgm = {
      id: 'bgm-epic-orchestral',
      name: 'Epic Orchestral Rise',
      mood: 'Heroic & Triumphant',
      genre: 'Cinematic Orchestral',
      reason: 'Grand timpani rolls, brass swells, and marching strings for epic storytelling.',
      generateUrl: generateEpicOrchestralBgmWavUrl,
    };
  } else if (hasAction) {
    recommendedBgm = {
      id: 'bgm-escalation',
      name: 'Escalation & Crisis (120 BPM)',
      mood: 'Driving / High Urgency',
      genre: 'Action Tension',
      reason: 'Driving rhythmic 120 BPM pulse with rising synth sweep to match the chase and danger.',
      generateUrl: generateEscalationBgmWavUrl,
    };
  } else if (hasEmotional) {
    recommendedBgm = {
      id: 'bgm-lofi-piano',
      name: 'Ambient Lo-Fi Chill Piano',
      mood: 'Emotional & Reflective',
      genre: 'Chill Lo-Fi',
      reason: 'Warm mellow chords and gentle tape warble for nostalgic and thoughtful moments.',
      generateUrl: generateLoFiPianoBgmWavUrl,
    };
  } else {
    recommendedBgm = {
      id: 'bgm-mystery',
      name: 'Mystery & Tension Drone',
      mood: 'Suspenseful & Atmospheric',
      genre: 'Dark Cinematic Ambient',
      reason: 'Low 55Hz ambient sub-drone with slow harmonic beating for storytelling depth and anticipation.',
      generateUrl: generateMysteryBgmWavUrl,
    };
  }

  const coveragePct =
    sceneUnits.length > 0
      ? Math.round((recommendations.length / sceneUnits.length) * 100)
      : 80;

  return {
    recommendedBgm,
    recommendedSfx: recommendations,
    summary: `Scanned ${sceneUnits.length || recommendations.length} timeline scenes (0:00 – ${Math.round(totalDuration)}s): mapped ${recommendations.length} contextual sound effects (~${coveragePct}% scene coverage) ready for ElevenLabs generation and timeline placement.`,
  };
}

function getFallbackGeneratorForCategory(
  category: string,
  sfxName: string
): () => string {
  const lowerName = sfxName.toLowerCase();
  if (/footstep|run|sprint|walk/i.test(lowerName)) return generateRunningFootstepsWavUrl;
  if (/sneak|stealth|tiptoe|rustle|cloth|room|wake/i.test(lowerName)) return generateSneakFootstepsWavUrl;
  if (/heart|pulse|clock|tick/i.test(lowerName)) return generateHeartbeatWavUrl;
  if (/blade|sword|slash|knife|metal/i.test(lowerName)) return generateMetallicBladeWavUrl;
  if (/glitch|type|typing|keyboard|data|beep|cyber|phone|screen|ping/i.test(lowerName)) return generateGlitchHitWavUrl;
  if (/chime|cash|bell|coin|ding/i.test(lowerName)) return generateSuccessChimeWavUrl;
  if (/riser|swell|cymbal|crowd|murmur/i.test(lowerName)) return generateReverseCymbalWavUrl;
  if (/whoosh|swoosh|swipe|wind|air/i.test(lowerName) || category === 'whoosh') return generateFastSwooshWavUrl;
  if (/shock|screech|horror|stinger/i.test(lowerName) || category === 'shock' || category === 'stinger') {
    return generateShockSuspenseWavUrl;
  }
  if (/sub|braam|drop|dark|neural/i.test(lowerName)) return generateSubBraamWavUrl;
  return generateHeavyBoomWavUrl;
}

/**
 * Performs a deep full-video scan using both the local ~80%-coverage Scene/SRT/Cut scanner
 * and the server-side Gemini 3 Flash contextual SFX analyzer (/api/ai/analyze-sfx)
 * so ~80% of all scenes across the entire video get accurate, context-matched sound effects.
 */
export async function analyzeFullVideoSfxWithAI(
  options: AudioRecommendationOptions
): Promise<StoryAudioAnalysis> {
  const baseAnalysis = analyzeStoryForAudioRecommendations(options);
  const clips = options.clips || [];
  const srtCues = (options.srtCues || []).slice().sort((a, b) => a.start - b.start);
  const scriptBeats = options.scriptBeats || [];
  const mediaList = options.mediaList || [];
  const totalDuration = options.totalDuration || 20;
  const targetPct = Math.max(
    30,
    Math.min(100, Math.round(Number(options.targetCoveragePct) || 100))
  );
  const reportProgress = options.onProgress;

  // Strip common auto-transcription watermarks/noise generically for any SRT/script input
  const cleanTranscriptNoise = (raw: string): string =>
    raw
      .replace(/\(\s*transcribed\s+by\s+[^)]+\)/gi, '')
      .replace(/\[\s*transcribed\s+by\s+[^\]]+\]/gi, '')
      .replace(/\s+/g, ' ')
      .trim();

  // Build granular beat-level scene segments combining BOTH video cuts and SRT sub-beats
  interface BeatSegment {
    sceneIndex: number;
    startTime: number;
    endTime: number;
    duration: number;
    maxSfxDuration: number;
    type: string;
    text: string;
  }

  const rawSegments: Array<Omit<BeatSegment, 'sceneIndex' | 'maxSfxDuration'>> = [];

  const videoClips = clips
    .filter((c) => c.trackId === 'track-video')
    .sort((a, b) => a.startTime - b.startTime);
  const textClips = clips
    .filter((c) => c.trackId === 'track-text')
    .sort((a, b) => a.startTime - b.startTime);

  const pushSplitWindow = (
    start: number,
    end: number,
    baseType: string,
    labelText: string
  ) => {
    const span = end - start;
    // Subdivide very long unbroken segments (>6.5s) into ~4.5s atmospheric/pacing windows
    if (span > 6.5) {
      const subCount = Math.min(8, Math.ceil(span / 4.5));
      const step = span / subCount;
      for (let i = 0; i < subCount; i++) {
        const sStart = start + i * step;
        const sEnd = i === subCount - 1 ? end : start + (i + 1) * step;
        rawSegments.push({
          startTime: Math.round(sStart * 100) / 100,
          endTime: Math.round(sEnd * 100) / 100,
          duration: Math.max(0.6, Math.round((sEnd - sStart) * 100) / 100),
          type: i === 0 ? baseType : 'pacing_beat',
          text:
            i === 0
              ? labelText
              : `${labelText} (continuation part ${i + 1}/${subCount})`,
        });
      }
      return;
    }

    rawSegments.push({
      startTime: Math.round(start * 100) / 100,
      endTime: Math.round(end * 100) / 100,
      duration: Math.max(0.6, Math.round(span * 100) / 100),
      type: baseType,
      text: labelText,
    });
  };

  if (videoClips.length > 0) {
    let lastClipEnd = 0;
    videoClips.forEach((vc, idx) => {
      const vcStart = vc.startTime;
      const vcEnd = vc.startTime + vc.duration;
      lastClipEnd = Math.max(lastClipEnd, vcEnd);

      const cleanedClipTitle = cleanClipNameToSceneText(vc.name);
      const overlappingCaptions = textClips
        .filter((tc) => tc.startTime < vcEnd && tc.startTime + tc.duration > vcStart)
        .map((tc) => cleanTranscriptNoise(tc.textProps?.content || cleanClipNameToSceneText(tc.name)))
        .filter(Boolean);

      // Find SRT cues whose midpoint (or bulk overlap) falls inside this video clip
      const insideSrt = srtCues.filter((cue) => {
        const mid = (cue.start + cue.end) / 2;
        return mid >= vcStart && mid < vcEnd;
      });

      if (vc.duration > 3.2 && insideSrt.length >= 2) {
        // Long video clip covering multiple subtitle lines: subdivide per subtitle beat!
        insideSrt.forEach((cue, cueIdx) => {
          const beatStart = Math.max(vcStart, cue.start);
          const beatEnd = Math.min(vcEnd, Math.max(beatStart + 0.6, cue.end));
          const cueText = cleanTranscriptNoise(cue.text);
          const label = cleanTranscriptNoise(
            [cleanedClipTitle, vc.scriptText ? cleanClipNameToSceneText(vc.scriptText) : '', cueText]
              .filter(Boolean)
              .join(' | ')
          );
          pushSplitWindow(
            beatStart,
            beatEnd,
            idx === 0 && cueIdx === 0 ? 'opening_scene' : cueIdx === 0 ? 'scene_cut' : 'sub_beat',
            label || `Scene ${idx + 1} beat ${cueIdx + 1}`
          );
        });
      } else {
        const overlappingSrt = srtCues
          .filter((cue) => cue.start < vcEnd && cue.end > vcStart)
          .map((cue) => cleanTranscriptNoise(cue.text))
          .filter(Boolean);

        const combinedText = cleanTranscriptNoise(
          [
            cleanedClipTitle,
            vc.scriptText ? cleanClipNameToSceneText(vc.scriptText) : '',
            ...overlappingCaptions,
            ...overlappingSrt,
          ]
            .filter(Boolean)
            .join(' | ')
        );

        pushSplitWindow(
          vcStart,
          vcEnd,
          idx === 0 ? 'opening_scene' : 'scene_cut',
          combinedText || `Scene ${idx + 1}`
        );
      }
    });

    // Also include any trailing SRT cues beyond the last video clip
    srtCues
      .filter((cue) => cue.start >= lastClipEnd - 0.1)
      .forEach((cue, extraIdx) => {
        const cueText = cleanTranscriptNoise(cue.text);
        pushSplitWindow(
          cue.start,
          Math.max(cue.start + 0.6, cue.end),
          'subtitle_cue',
          cueText || `Subtitle beat ${extraIdx + 1}`
        );
      });
  } else if (srtCues.length > 0) {
    srtCues.forEach((cue, idx) => {
      const cueText = cleanTranscriptNoise(cue.text);
      pushSplitWindow(
        cue.start,
        Math.max(cue.start + 0.6, cue.end),
        idx === 0 ? 'opening_scene' : 'subtitle_cue',
        cueText || `Subtitle beat ${idx + 1}`
      );
    });
  } else if (scriptBeats.length > 0) {
    const beatDur = totalDuration / Math.max(1, scriptBeats.length);
    scriptBeats.forEach((beat, idx) => {
      const start = idx * beatDur;
      pushSplitWindow(
        start,
        start + beatDur,
        idx === 0 ? 'opening_scene' : 'script_beat',
        cleanTranscriptNoise(beat.text) || beat.text
      );
    });
  }

  rawSegments.sort((a, b) => a.startTime - b.startTime);

  // Merge segments closer than 0.35s to avoid micro-collisions while keeping rapid subtitle beats
  const dedupedRawSegments: typeof rawSegments = [];
  for (const seg of rawSegments) {
    const prev = dedupedRawSegments[dedupedRawSegments.length - 1];
    if (prev && Math.abs(seg.startTime - prev.startTime) < 0.35) {
      prev.endTime = Math.max(prev.endTime, seg.endTime);
      prev.duration = Math.max(0.6, Math.round((prev.endTime - prev.startTime) * 100) / 100);
      if (seg.text && !prev.text.includes(seg.text)) {
        prev.text = `${prev.text} | ${seg.text}`;
      }
      continue;
    }
    dedupedRawSegments.push({ ...seg });
  }

  const segments: BeatSegment[] = dedupedRawSegments.map((seg, idx) => {
    const nextSeg = dedupedRawSegments[idx + 1];
    const gapToNext = nextSeg ? Math.max(0.7, nextSeg.startTime - seg.startTime) : seg.duration;
    const maxSfxDuration = Math.max(
      0.7,
      Math.min(5.5, Math.round((gapToNext * 1.1) * 10) / 10)
    );
    return {
      ...seg,
      sceneIndex: idx + 1,
      maxSfxDuration,
    };
  });

  if (segments.length === 0) {
    return {
      recommendedBgm: baseAnalysis.recommendedBgm,
      recommendedSfx: [],
      summary: 'No timeline scenes, SRT cues, or script beats found to spot.',
    };
  }

  const validCategories = new Set(['movement', 'shock', 'impact', 'whoosh', 'stinger', 'bgm']);
  const mapApiCueToRecommendation = (
    cue: any,
    prefix: string,
    idx: number,
    fallbackMinTime: number,
    fallbackMaxTime: number
  ): SfxRecommendation => {
    const rawCat = String(cue.category || 'impact').toLowerCase();
    const category = (validCategories.has(rawCat)
      ? rawCat
      : 'impact') as SfxRecommendation['category'];
    const sfxName = String(cue.sfxName || 'Scene SFX').trim();
    const rawTs = Number(cue.timestamp ?? fallbackMinTime);
    const timestamp = Math.max(
      0,
      Math.min(Math.max(totalDuration, fallbackMaxTime), Math.round(rawTs * 100) / 100)
    );
    const duration = Math.max(
      0.6,
      Math.min(18.0, Math.round(Number(cue.duration || 1.3) * 100) / 100)
    );
    const existingAsset = findMatchingAssetInBin(sfxName, category, mediaList);
    const fallbackGen = getFallbackGeneratorForCategory(category, sfxName);

    return {
      id: `ai-sfx-${Date.now()}-${prefix}-${idx}`,
      sfxId: `sfx-ai-${prefix}-${idx}`,
      sfxName,
      category,
      timestamp,
      duration,
      reason: String(cue.reason || `Matched beat at ${timestamp}s`),
      matchedText: String(cue.matchedText || sfxName),
      elevenLabsPrompt: String(
        cue.elevenLabsPrompt || `${sfxName}, clean isolated audio, no voices, no music`
      ),
      matchedAssetUrl: existingAsset?.url,
      matchedAssetName: existingAsset?.name,
      generateUrl: existingAsset ? () => existingAsset.url : fallbackGen,
    };
  };

  // Compact 30-beat chunks so dense ~100% responses stay well under output limits
  const CHUNK_SIZE = 30;
  const chunks: Array<BeatSegment[]> = [];
  for (let i = 0; i < segments.length; i += CHUNK_SIZE) {
    chunks.push(segments.slice(i, i + CHUNK_SIZE));
  }

  const allAiCues: SfxRecommendation[] = [];
  let succeededChunks = 0;
  let failedChunks = 0;
  let lastErrorDetail = '';

  const callSpottingApi = async (
    batchSegments: BeatSegment[],
    chunkNumber: number,
    totalChunkCount: number,
    coveragePercent: number,
    mode: 'spot' | 'fill'
  ) => {
    let dataOut: any = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 45000);
      try {
        const response = await fetch('/api/ai/analyze-sfx', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            segments: batchSegments,
            totalDuration,
            chunkIndex: chunkNumber,
            totalChunks: totalChunkCount,
            targetCoveragePct: coveragePercent,
            mode,
          }),
          signal: controller.signal,
        });

        const data = await response.json().catch(() => null);
        if (response.ok && data && !data.error && Array.isArray(data.cues)) {
          dataOut = data;
          break;
        }

        lastErrorDetail = String(
          data?.details || data?.error || `HTTP ${response.status}`
        );
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 1100 * (attempt + 1)));
        }
      } catch (err: any) {
        lastErrorDetail = String(
          err?.name === 'AbortError' ? 'AI spotting request timed out' : err?.message || 'Network error'
        );
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 1100 * (attempt + 1)));
        }
      } finally {
        clearTimeout(timeoutId);
      }
    }
    return dataOut;
  };

  for (let chunkIdx = 0; chunkIdx < chunks.length; chunkIdx++) {
    const chunkSegments = chunks[chunkIdx];
    reportProgress?.(
      `Scanning timeline beats chunk ${chunkIdx + 1}/${chunks.length} (${segments.length} beats, ${targetPct}% density)...`
    );

    const chunkData = await callSpottingApi(
      chunkSegments,
      chunkIdx + 1,
      chunks.length,
      targetPct,
      'spot'
    );

    if (!chunkData) {
      failedChunks++;
    } else {
      succeededChunks++;

      const chunkMinTime = chunkSegments[0]?.startTime ?? 0;
      const chunkMaxTime = chunkSegments[chunkSegments.length - 1]?.endTime ?? totalDuration;

      chunkData.cues.forEach((cue: any, cueIdx: number) => {
        allAiCues.push(
          mapApiCueToRecommendation(
            cue,
            `c${chunkIdx}`,
            cueIdx,
            chunkMinTime,
            chunkMaxTime
          )
        );
      });
    }

    if (chunkIdx < chunks.length - 1) {
      await new Promise((r) => setTimeout(r, 250));
    }
  }

  if (succeededChunks === 0) {
    return {
      recommendedBgm: baseAnalysis.recommendedBgm,
      recommendedSfx: [],
      summary: 'AI scene spotting failed — add SFX manually',
      spottingError: lastErrorDetail
        ? `AI scene spotting failed (${lastErrorDetail}) — add SFX manually`
        : 'AI scene spotting failed — add SFX manually',
    };
  }

  // Merge, sort chronologically, and allow rapid consecutive beats (dedup only < 0.25s)
  const dedupSortedCues = (cuesInput: SfxRecommendation[]): SfxRecommendation[] => {
    const sorted = [...cuesInput].sort((a, b) => a.timestamp - b.timestamp);
    const out: SfxRecommendation[] = [];
    for (const cue of sorted) {
      const prev = out[out.length - 1];
      if (prev && Math.abs(cue.timestamp - prev.timestamp) < 0.25) {
        continue;
      }
      out.push(cue);
    }
    return out;
  };

  let dedupedCues = dedupSortedCues(allAiCues);

  // Target Coverage & Missed-Beat Fill Verification Pass
  const desiredCueCount = Math.max(1, Math.round(segments.length * (targetPct / 100)));
  const isSegmentCovered = (seg: BeatSegment, cuesList: SfxRecommendation[]) =>
    cuesList.some(
      (c) => Math.abs(c.timestamp - seg.startTime) <= Math.max(0.85, seg.duration * 0.45)
    );

  const missedSegments = segments.filter((seg) => !isSegmentCovered(seg, dedupedCues));
  let filledGapCount = 0;

  if (missedSegments.length > 0 && dedupedCues.length < Math.round(desiredCueCount * 0.92)) {
    const neededCount = Math.max(1, desiredCueCount - dedupedCues.length);
    // Select either all missed beats (if near 100%) or evenly distributed missed beats to reach targetPct
    let segmentsToFill: BeatSegment[];
    if (targetPct >= 90 || missedSegments.length <= neededCount) {
      segmentsToFill = missedSegments;
    } else {
      const step = missedSegments.length / neededCount;
      segmentsToFill = [];
      for (let i = 0; i < neededCount; i++) {
        segmentsToFill.push(missedSegments[Math.min(missedSegments.length - 1, Math.floor(i * step))]);
      }
    }

    const FILL_CHUNK_SIZE = 30;
    const fillChunks: BeatSegment[][] = [];
    for (let i = 0; i < segmentsToFill.length; i += FILL_CHUNK_SIZE) {
      fillChunks.push(segmentsToFill.slice(i, i + FILL_CHUNK_SIZE));
    }

    for (let fIdx = 0; fIdx < fillChunks.length; fIdx++) {
      const fillBatch = fillChunks[fIdx];
      reportProgress?.(
        `Filling ${fillBatch.length} uncovered scene beats (gap-fill pass ${fIdx + 1}/${fillChunks.length})...`
      );
      const fillData = await callSpottingApi(
        fillBatch,
        fIdx + 1,
        fillChunks.length,
        100,
        'fill'
      );
      if (fillData && Array.isArray(fillData.cues)) {
        const fMin = fillBatch[0]?.startTime ?? 0;
        const fMax = fillBatch[fillBatch.length - 1]?.endTime ?? totalDuration;
        fillData.cues.forEach((cue: any, cueIdx: number) => {
          allAiCues.push(
            mapApiCueToRecommendation(cue, `fill${fIdx}`, cueIdx, fMin, fMax)
          );
          filledGapCount++;
        });
      }
      if (fIdx < fillChunks.length - 1) {
        await new Promise((r) => setTimeout(r, 250));
      }
    }

    dedupedCues = dedupSortedCues(allAiCues);
  }

  const coveragePct = Math.min(
    100,
    Math.round((dedupedCues.length / Math.max(1, segments.length)) * 100)
  );

  return {
    recommendedBgm: baseAnalysis.recommendedBgm,
    recommendedSfx: dedupedCues,
    coverageStats: {
      totalBeats: segments.length,
      targetPct,
      achievedPct: coveragePct,
      filledGapCount,
    },
    spottingError:
      failedChunks > 0
        ? `Partial spotting: ${succeededChunks}/${chunks.length} sections succeeded (${failedChunks} failed${
            lastErrorDetail ? `: ${lastErrorDetail}` : ''
          }).`
        : undefined,
    summary:
      `Scanned ${segments.length} granular cuts & subtitle beats (0:00 – ${Math.round(
        totalDuration
      )}s): mapped ${dedupedCues.length} sound effects (~${coveragePct}% beat coverage, target ${targetPct}%${
        filledGapCount > 0 ? `, +${filledGapCount} gap-filled` : ''
      }).`,
  };
}

/**
 * Calls the server-side ElevenLabs Sound Generation API (/api/elevenlabs/sfx)
 * to generate a real MP3 File on the fly.
 */
export async function generateElevenLabsSfxFile(
  prompt: string,
  durationSec: number,
  sfxName: string
): Promise<{ file: File; objectUrl: string }> {
  const cleanPrompt =
    prompt.replace(/["'`]/g, '').replace(/\s+/g, ' ').trim() ||
    'Soft subtle air whoosh transition swipe';
  let lastError: Error & { isQuotaExhausted?: boolean } = new Error(
    'ElevenLabs SFX generation failed'
  );

  for (let attempt = 0; attempt < 3; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 28000);
    try {
      const response = await fetch('/api/elevenlabs/sfx', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: cleanPrompt,
          duration_seconds: durationSec,
          prompt_influence: 0.45,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        const isQuota =
          errData.code === 'ALL_KEYS_EXHAUSTED' ||
          /quota_exceeded/i.test(String(errData.error || ''));
        if (!isQuota && (response.status === 429 || response.status >= 500) && attempt < 2) {
          await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
          continue;
        }
        const err: Error & { isQuotaExhausted?: boolean } = new Error(
          errData.error || `ElevenLabs SFX generation failed (${response.status})`
        );
        err.isQuotaExhausted = isQuota;
        throw err;
      }

      const blob = await response.blob();
      const safeFilename =
        sfxName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '') || 'elevenlabs_sfx';
      const file = new File([blob], `${safeFilename}.mp3`, { type: 'audio/mpeg' });
      const objectUrl = URL.createObjectURL(file);
      return { file, objectUrl };
    } catch (err: any) {
      const normalizedErr: Error & { isQuotaExhausted?: boolean } =
        err?.name === 'AbortError'
          ? new Error('ElevenLabs SFX request timed out after 28s')
          : err instanceof Error
          ? err
          : new Error(String(err));
      lastError = normalizedErr;
      if (!lastError.isQuotaExhausted && attempt < 2) {
        await new Promise((r) => setTimeout(r, 1100 * (attempt + 1)));
      } else {
        break;
      }
    } finally {
      clearTimeout(timeoutId);
    }
  }

  throw lastError;
}

export interface DirectSceneSfxResolution {
  recommendation: SfxRecommendation;
  targetSceneLabel: string;
  matchedSceneSnippet?: string;
}

const ORDINAL_MAP: Record<string, number> = {
  first: 1,
  '1st': 1,
  one: 1,
  opening: 1,
  intro: 1,
  second: 2,
  '2nd': 2,
  two: 2,
  third: 3,
  '3rd': 3,
  three: 3,
  fourth: 4,
  '4th': 4,
  four: 4,
  fifth: 5,
  '5th': 5,
  five: 5,
  sixth: 6,
  '6th': 6,
  six: 6,
  seventh: 7,
  '7th': 7,
  seven: 7,
  eighth: 8,
  '8th': 8,
  eight: 8,
};

/**
 * Detects if the user is asking the AI Co-Editor to automatically scan the full video /
 * whole timeline / all scenes and generate & place sound effects across the entire edit.
 */
export function isFullVideoSfxCommand(userMessage: string): boolean {
  // Strip any accidental leading/trailing quotes or punctuation (e.g. 'Add sound effects to the full video"')
  const lower = userMessage
    .trim()
    .replace(/^["'`]+|["'`]+$/g, '')
    .trim()
    .toLowerCase();

  // Ignore questions asking "can you..." / "if I ask..."
  if (
    lower.startsWith('can i ') ||
    lower.startsWith('if i ') ||
    lower.startsWith('so if i ') ||
    lower.startsWith('quick question') ||
    lower.endsWith('?')
  ) {
    return false;
  }

  const hasSfxConcept =
    /\b(sound effects?|sfx|sound design|audio effects?|foley|sounds)\b/i.test(lower);
  if (!hasSfxConcept) return false;

  // Do not match if the user is explicitly targeting one specific scene number or timestamp
  const targetsSingleSceneOrTime =
    /\b(scene\s*#?\d+|clip\s*#?\d+|cut\s*#?\d+|beat\s*#?\d+|first\s+scene|second\s+scene|third\s+scene|fourth\s+scene|fifth\s+scene|last\s+scene|opening\s+scene|at\s+\d+:\d+|at\s+\d+\s*(?:s|sec|seconds))\b/i.test(
      lower
    );
  if (targetsSingleSceneOrTime) return false;

  const hasFullVideoScope =
    /\b(full\s+video|whole\s+video|entire\s+video|all\s+scenes|every\s+scene|each\s+scene|every\s+beat|every\s+cut|every\s+moment|all\s+clips|every\s+clip|all\s+parts|every\s+part|full\s+timeline|whole\s+timeline|entire\s+timeline|throughout|across\s+the|to\s+the\s+video|to\s+my\s+video|to\s+this\s+video|on\s+the\s+video|on\s+my\s+video|for\s+the\s+video|for\s+my\s+video|in\s+the\s+video|in\s+my\s+video|auto\s+sound|apply\s+all|place\s+all|generate\s+all|\d{2,3}\s*%|\d{2,3}\s+percent)\b/i.test(
      lower
    );

  if (hasFullVideoScope) return true;

  // Also match concise global commands like "add sound effects", "add 70% sfx", "generate 100% sound effects"
  const isConciseGlobalSfxCommand =
    /^(?:please\s+)?(?:can you\s+)?(?:add|put|place|insert|generate|create|apply|do)\s+(?:the\s+|some\s+|all\s+|\d{2,3}\s*%?\s+)?(?:sound effects?|sfx|sound design|foley)(?:\s+(?:at\s+\d{2,3}\s*%?|for\s+me|please|now|automatically|to\s+it|on\s+it))?[.!"']*$/i.test(
      lower
    );

  return isConciseGlobalSfxCommand;
}

/**
 * Resolves a natural-language command like:
 * - "add running sound effects on scene 2"
 * - "put a door slam when the grid goes dark"
 * - "add footsteps at 0:08"
 * - "add rain sound on the first clip"
 * into an exact timestamp, scene label, and SfxRecommendation ready for ElevenLabs / Assets Bin placement.
 */
export function resolveDirectSceneSfxRequest(
  userMessage: string,
  options: AudioRecommendationOptions
): DirectSceneSfxResolution | null {
  const lower = userMessage
    .trim()
    .replace(/^["'`]+|["'`]+$/g, '')
    .trim()
    .toLowerCase();

  // Ignore pure questions asking if it's possible
  if (
    lower.startsWith('can i ') ||
    lower.startsWith('can you ') ||
    lower.startsWith('ok so i can') ||
    lower.startsWith('so i can') ||
    lower.startsWith('if i tell') ||
    lower.startsWith('so if i') ||
    lower.startsWith('quick question') ||
    lower.endsWith('right?') ||
    lower.endsWith('?')
  ) {
    return null;
  }

  // Never hijack full-video / all-scenes SFX commands as a single-scene SFX placement
  if (isFullVideoSfxCommand(userMessage)) {
    return null;
  }

  // Never hijack volume, mute, or track removal commands as a scene SFX placement
  if (
    /\b(volume|louder|quieter|softer|increase|decrease|lower|raise|boost|turn\s+up|turn\s+down|mute|unmute|remove|delete|clear)\b/i.test(
      lower
    )
  ) {
    return null;
  }

  const hasAddVerb =
    /\b(add|put|place|insert|drop|create|generate|give me|trigger|play)\b/i.test(lower);
  const hasSoundTerm =
    /\b(sfx|sound|sounds|sound effect|sound effects|audio|footstep|footsteps|running|sneak|sneaking|shock|heartbeat|boom|braam|blade|sword|slash|whoosh|swoosh|cymbal|riser|glitch|chime|bell|slam|door|typing|keyboard|cash|cha-ching|thunder|rain|explosion|siren|crash|scream|gunshot|wind|fire)\b/i.test(
      lower
    );

  if (!hasAddVerb || !hasSoundTerm) {
    return null;
  }

  // Exclude global BGM or "recommend all" or "swooshes to all cuts" commands handled elsewhere
  if (
    /\b(background music|bgm|recommend|recomend|reccomend|suggest|analyze all|every cut|all cuts|scene cuts|full video|whole video|entire video|my video|the video)\b/i.test(
      lower
    ) &&
    !/\b(scene\s*\d+|clip\s*\d+|first|second|third|fourth|fifth|last|at\s*\d+)\b/i.test(lower)
  ) {
    return null;
  }

  const clips = options.clips || [];
  const videoClips = clips
    .filter((c) => c.trackId === 'track-video')
    .sort((a, b) => a.startTime - b.startTime);
  const textClips = clips
    .filter((c) => c.trackId === 'track-text')
    .sort((a, b) => a.startTime - b.startTime);
  const srtCues = options.srtCues || [];

  // Build unified list of scenes on the timeline
  interface TimelineSceneUnit {
    index: number; // 1-based
    startTime: number;
    duration: number;
    label: string;
    text: string;
  }

  const sceneUnits: TimelineSceneUnit[] = [];
  if (videoClips.length > 0) {
    videoClips.forEach((vc, idx) => {
      // Find overlapping subtitle/text cues + cleaned filename for richer scene text matching
      const overlappingText = [
        cleanClipNameToSceneText(vc.name),
        vc.scriptText || '',
        ...textClips
          .filter(
            (tc) =>
              tc.startTime < vc.startTime + vc.duration &&
              tc.startTime + tc.duration > vc.startTime
          )
          .map((tc) => tc.textProps?.content || cleanClipNameToSceneText(tc.name)),
        ...srtCues
          .filter(
            (cue) =>
              cue.start < vc.startTime + vc.duration && cue.end > vc.startTime
          )
          .map((cue) => cue.text),
      ]
        .filter(Boolean)
        .join(' — ');

      sceneUnits.push({
        index: idx + 1,
        startTime: vc.startTime,
        duration: vc.duration,
        label: `Scene ${idx + 1} (${cleanClipNameToSceneText(vc.name) || vc.name})`,
        text: overlappingText,
      });
    });
  } else if (srtCues.length > 0) {
    srtCues.forEach((cue, idx) => {
      sceneUnits.push({
        index: idx + 1,
        startTime: cue.start,
        duration: Math.max(1, cue.end - cue.start),
        label: `Scene Beat ${idx + 1}`,
        text: cue.text,
      });
    });
  }

  // 1. Determine matched sound rule or custom sound description
  let matchedRule: KeywordRule | null = null;
  for (const rule of SFX_KEYWORD_RULES) {
    for (const kw of rule.keywords) {
      const regex = new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      if (regex.test(lower)) {
        matchedRule = rule;
        break;
      }
    }
    if (matchedRule) break;
  }

  // Clean custom sound name if not in preset rules
  let customSoundDesc = '';
  if (!matchedRule) {
    customSoundDesc = userMessage
      .replace(/^["'`]+|["'`]+$/g, '')
      .replace(/^(please\s+)?(can you\s+)?(add|put|place|insert|drop|generate|create)\s+(a\s+|an\s+|some\s+|the\s+)?/i, '')
      .replace(/\b(sound effects?|sfx|audio|sound)\b/gi, '')
      .replace(/\b(on|to|at|in|for|during|when|where)\s+(scene|clip|cut|beat|the|my|full|whole|\d+).*$/i, '')
      .trim();
    if (!customSoundDesc) {
      customSoundDesc = 'Cinematic Impact';
    }
  }

  const sfxName = matchedRule
    ? matchedRule.sfxName
    : `${customSoundDesc.charAt(0).toUpperCase() + customSoundDesc.slice(1)} SFX`;
  const category = matchedRule ? matchedRule.category : 'impact';
  const duration = matchedRule ? matchedRule.duration : 2.0;

  // 2. Resolve Target Scene / Timestamp
  let targetTimestamp = 0;
  let targetSceneLabel = 'Timeline Start (0:00)';
  let matchedSceneSnippet = '';
  let resolvedScene = false;

  // 2A. Check explicit timestamp: e.g. "at 0:08", "at 12s", "at 4.5 seconds"
  const mmSsMatch = lower.match(/\b(?:at|@|around|on)\s*(\d+):(\d{1,2}(?:\.\d+)?)\b/);
  const secMatch = lower.match(/\b(?:at|@|around)\s*(\d+(?:\.\d+)?)\s*(?:s|sec|secs|seconds)?\b/);

  if (mmSsMatch) {
    targetTimestamp = parseInt(mmSsMatch[1], 10) * 60 + parseFloat(mmSsMatch[2]);
    const mins = Math.floor(targetTimestamp / 60);
    const secs = (targetTimestamp % 60).toFixed(1).padStart(4, '0');
    targetSceneLabel = `Timestamp ${mins}:${secs}`;
    resolvedScene = true;
  } else if (secMatch) {
    targetTimestamp = parseFloat(secMatch[1]);
    const mins = Math.floor(targetTimestamp / 60);
    const secs = (targetTimestamp % 60).toFixed(1).padStart(4, '0');
    targetSceneLabel = `Timestamp ${mins}:${secs}`;
    resolvedScene = true;
  }

  // 2B. Check explicit scene/clip/cut number: e.g. "scene 2", "clip 3", "second scene", "last scene"
  if (!resolvedScene && sceneUnits.length > 0) {
    const numMatch = lower.match(/\b(?:scene|clip|cut|beat|part|shot)\s*#?(\d+)\b/);
    const ordBeforeMatch = lower.match(
      /\b(first|1st|one|opening|intro|second|2nd|two|third|3rd|three|fourth|4th|four|fifth|5th|five|sixth|6th|six|seventh|7th|seven|eighth|8th|eight|last|final|ending)\s+(?:scene|clip|cut|beat|part|shot)\b/
    );
    const ordAfterMatch = lower.match(
      /\b(?:scene|clip|cut|beat|part|shot)\s+(one|two|three|four|five|six|seven|eight)\b/
    );

    let targetIndex: number | null = null;
    if (numMatch) {
      targetIndex = parseInt(numMatch[1], 10);
    } else if (ordBeforeMatch) {
      const word = ordBeforeMatch[1];
      if (word === 'last' || word === 'final' || word === 'ending') {
        targetIndex = sceneUnits.length;
      } else {
        targetIndex = ORDINAL_MAP[word] || null;
      }
    } else if (ordAfterMatch) {
      targetIndex = ORDINAL_MAP[ordAfterMatch[1]] || null;
    }

    if (targetIndex !== null) {
      const clampedIdx = Math.max(1, Math.min(sceneUnits.length, targetIndex));
      const unit = sceneUnits[clampedIdx - 1];
      targetTimestamp = Math.round(unit.startTime * 100) / 100;
      targetSceneLabel = unit.label;
      matchedSceneSnippet = unit.text;
      resolvedScene = true;
    }
  }

  // 2C. Check scene description / script text match (e.g. "on the dark grid scene", "when he runs", "on the vault scene")
  if (!resolvedScene && sceneUnits.length > 0) {
    // Extract words after "on/in/at/when/where/during"
    const contextMatch = lower.match(
      /\b(?:on|in|at|for|during|when|where)\s+(?:the\s+|a\s+|an\s+)?(.+?)(?:\s+scene|\s+clip|\s+cut|\s+part)?$/i
    );
    const searchPhrase = contextMatch ? contextMatch[1].trim() : lower;
    const stopWords = new Set([
      'add',
      'put',
      'place',
      'insert',
      'drop',
      'sound',
      'sounds',
      'effect',
      'effects',
      'sfx',
      'audio',
      'on',
      'in',
      'at',
      'to',
      'the',
      'a',
      'an',
      'particular',
      'specific',
      'scene',
      'clip',
      'cut',
      'please',
    ]);
    const searchTokens = searchPhrase
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2 && !stopWords.has(w));

    let bestUnit: TimelineSceneUnit | null = null;
    let bestScore = 0;

    for (const unit of sceneUnits) {
      const unitLower = `${unit.label} ${unit.text}`.toLowerCase();
      let score = 0;
      for (const tok of searchTokens) {
        if (unitLower.includes(tok)) {
          score += 2;
        }
      }
      // Also check if any keyword of matchedRule appears in the scene's script text
      if (matchedRule) {
        for (const kw of matchedRule.keywords) {
          if (unitLower.includes(kw.toLowerCase())) {
            score += 3;
          }
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestUnit = unit;
      }
    }

    if (bestUnit && bestScore > 0) {
      targetTimestamp = Math.round(bestUnit.startTime * 100) / 100;
      targetSceneLabel = bestUnit.label;
      matchedSceneSnippet = bestUnit.text;
      resolvedScene = true;
    } else if (sceneUnits.length > 0) {
      // Default to Scene 1 if timeline has scenes
      const firstUnit = sceneUnits[0];
      targetTimestamp = Math.round(firstUnit.startTime * 100) / 100;
      targetSceneLabel = firstUnit.label;
      matchedSceneSnippet = firstUnit.text;
      resolvedScene = true;
    }
  }

  const existingAsset = findMatchingAssetInBin(
    sfxName,
    category,
    options.mediaList || []
  );

  const elevenLabsPrompt = matchedRule
    ? matchedRule.elevenLabsPrompt
    : `${customSoundDesc}, clean isolated audio, no voices, no music`;

  const mins = Math.floor(targetTimestamp / 60);
  const secs = (targetTimestamp % 60).toFixed(1).padStart(4, '0');
  const timeFormatted = `${mins}:${secs}`;

  const recommendation: SfxRecommendation = {
    id: `direct-sfx-${Date.now()}`,
    sfxId: matchedRule ? matchedRule.sfxId : 'sfx-custom-direct',
    sfxName,
    category,
    timestamp: targetTimestamp,
    duration,
    reason: `Direct scene placement on ${targetSceneLabel} at ${timeFormatted}`,
    matchedText: matchedSceneSnippet || targetSceneLabel,
    elevenLabsPrompt,
    matchedAssetUrl: existingAsset?.url,
    matchedAssetName: existingAsset?.name,
    generateUrl: existingAsset
      ? () => existingAsset.url
      : matchedRule
      ? matchedRule.generateUrl
      : generateHeavyBoomWavUrl,
  };

  return {
    recommendation,
    targetSceneLabel,
    matchedSceneSnippet,
  };
}

/**
 * Creates new TimelineClips strictly for recommended sound effects that have a real
 * ElevenLabs MP3 or verified asset URL (never falls back to synthetic oscillator tones).
 */
export function buildClipsFromSfxRecommendations(
  recommendations: SfxRecommendation[]
): TimelineClip[] {
  return recommendations
    .filter((rec) => Boolean(rec.generatedAudioUrl || rec.matchedAssetUrl))
    .map((rec, idx) => ({
      id: `clip-rec-sfx-${Date.now()}-${idx}`,
      trackId: 'track-audio-sfx',
      mediaId: rec.customSfxId,
      name: rec.sfxName,
      type: 'audio',
      color: '#0d2217',
      mediaUrl: (rec.generatedAudioUrl || rec.matchedAssetUrl)!,
      startTime: rec.timestamp,
      duration: rec.decodedDuration || rec.duration,
      trimStart: 0,
      transform: { scale: 1, positionX: 0, positionY: 0, rotation: 0, opacity: 1 },
      audioProps: {
        volume: 1.0,
        fadeIn: 0.02,
        fadeOut: 0.08,
        duckingExempt: true,
      },
      waveformPeaks:
        rec.waveformPeaks && rec.waveformPeaks.length > 0 ? rec.waveformPeaks : [],
    }));
}
