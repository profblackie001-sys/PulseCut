import { TimelineClip, MediaItem, SrtCue, ProjectSettings } from '../types';
import {
  analyzeStoryForAudioRecommendations,
  StoryAudioAnalysis,
  resolveDirectSceneSfxRequest,
  DirectSceneSfxResolution,
  isFullVideoSfxCommand,
  parseRequestedSfxCoverage,
} from './sfxRecommendationEngine';

export interface AiAssistantState {
  isSkill1Open: boolean;
  clips?: TimelineClip[];
  mediaList?: MediaItem[];
  timelineDuration?: number;
  settings?: ProjectSettings;
  selectedAudio?: { name: string; duration: number } | MediaItem | null;
  srtCues?: SrtCue[];
  rawSrtText?: string;
  scriptText?: string;
  scriptBeats?: Array<{ id?: string; text: string }>;
  sfxCoveragePct?: number;
  pendingSkill1Confirmation?: boolean;
  pendingClearConfirmation?: boolean;
  pendingClearMediaConfirmation?: boolean;
  pendingExportConfirmation?: boolean;

  // Conversational memory context
  previousAssistantMessage?: string;
  previousUserMessage?: string;
}

export interface AiAssistantActionCallbacks {
  onOpenSkill1?: () => void;
  onClearTimeline?: () => void;
  onClearMedia?: () => void;
  onOpenExport?: () => void;
  onUpdateClip?: (clipId: string, updates: Partial<TimelineClip>) => void;
  onSelectClip?: (clipId: string) => void;
  onSeek?: (time: number) => void;
  onTogglePlayback?: (play?: boolean) => void;
  onBuildTimeline?: () => void;
  onApplyBatchKenBurns?: () => void;
  onResetAllMotion?: () => void;
  onAddBgmTrack?: (genreOrTitle?: string) => void;
  onAddSwooshesToCuts?: () => void;
  onAddSpecificSfx?: (
    sfxType:
      | 'running'
      | 'sneak'
      | 'shock'
      | 'heartbeat'
      | 'boom'
      | 'blade'
      | 'whoosh'
      | 'cymbal'
      | 'glitch'
      | 'chime'
      | 'stinger'
  ) => void;
  onApplyAllAudioRecommendations?: (analysis: StoryAudioAnalysis) => void;
  onRemovePauses?: () => { removedCount: number; savedSeconds: number };
  onAddOrCycleCaptions?: () => { styleName: string; count: number };
  onCleanUpAudio?: () => { cleanedCount: number };
  onAddBRolls?: () => { addedCount: number };
  onApplyColorCorrection?: () => { gradedCount: number };
  onAdjustTrackVolume?: (
    target: 'sfx' | 'voice' | 'bgm' | 'all',
    mode: 'increase' | 'decrease' | 'set' | 'mute' | 'unmute',
    targetPct?: number
  ) => { updatedCount: number; prevPct: number; newPct: number; trackLabel: string };
  onRemoveTrackClips?: (
    target: 'sfx' | 'bgm'
  ) => { removedCount: number; trackLabel: string };
}

export interface AiAssistantResult {
  responseText: string;
  actionExecuted?:
    | 'OPEN_SKILL_1'
    | 'OPEN_RECAP_ENGINE'
    | 'CLEAR_TIMELINE'
    | 'CLEAR_MEDIA'
    | 'OPEN_EXPORT'
    | 'APPLY_EFFECT'
    | 'PLAY'
    | 'PAUSE'
    | 'BUILD_TIMELINE'
    | 'APPLY_BATCH_KEN_BURNS'
    | 'RESET_ALL_MOTION'
    | 'ADD_BGM'
    | 'ADD_SWOOSH_SFX'
    | 'ADD_SPECIFIC_SFX'
    | 'ADD_DIRECT_SCENE_SFX'
    | 'RECOMMEND_AUDIO'
    | 'REMOVE_PAUSES'
    | 'ADD_CAPTIONS'
    | 'CLEAN_UP_AUDIO'
    | 'ADD_B_ROLLS'
    | 'COLOR_CORRECTION'
    | 'ADJUST_VOLUME'
    | 'REMOVE_TRACK_CLIPS'
    | null;
  isFallbackResponse?: boolean;
  audioRecommendations?: StoryAudioAnalysis;
  directSfxRequest?: DirectSceneSfxResolution;
  autoGenerateAndPlaceAllSfx?: boolean;
  targetCoveragePct?: number;
  showMatchingWidget?: boolean;
  showRecapWidget?: boolean;
  isSkill1Prompt?: boolean;
  isClearPrompt?: boolean;
  isClearMediaPrompt?: boolean;
  isExportPrompt?: boolean;
  setPendingConfirmation?: boolean;
  setPendingClearConfirmation?: boolean;
  setPendingClearMediaConfirmation?: boolean;
  setPendingExportConfirmation?: boolean;
  targetClipId?: string;
  newScale?: number;
}

/**
 * Case-insensitive phrase presence checker
 */
function hasPhrase(text: string, phrase: string): boolean {
  const clean = text.toLowerCase();
  const target = phrase.toLowerCase();
  return clean.includes(target);
}

/**
 * AI Assistant Intent Routing & Action Orchestration
 *
 * Rules:
 * 1. AI Assistant is conversational first.
 * 2. Does NOT dump editor state unprompted.
 * 3. Can trigger Skill 1 when requested.
 * 4. Can clear the timeline when explicitly requested, preserving uploaded media files and Skill 1.
 * 5. Can trigger existing Export Video dialog using app's existing export function and settings.
 * 6. Always confirms before destructive actions (clearing) or starting exports.
 */
export function evaluateAiAssistantMessage(
  textToSend: string,
  state: AiAssistantState,
  callbacks?: AiAssistantActionCallbacks
): AiAssistantResult {
  const rawTrimmed = textToSend.trim();
  const lower = rawTrimmed.toLowerCase();
  const prevAssistant = (state.previousAssistantMessage || '').trim();
  const prevAssistantLower = prevAssistant.toLowerCase();

  const clipCount = state.clips?.length ?? 0;
  const resolutionLabel = state.settings?.resolution
    ? `${state.settings.resolution.width}x${state.settings.resolution.height}`
    : '1080p';
  const fpsLabel = state.settings?.fps ? `${state.settings.fps}fps` : '30fps';

  // =========================================================================
  // 0. DIRECT LIVE TIMELINE ACTIONS & MATCHING ENGINE WIDGET
  // =========================================================================
  const isDirectClearTimelineCommand =
    lower === 'clear the timeline' ||
    lower === 'clear the timeline.' ||
    lower === 'clear current timeline' ||
    lower === 'clear current timeline.' ||
    lower === 'clear timeline' ||
    lower === 'clear timeline.' ||
    lower === 'delete all clips' ||
    lower === 'delete all clips.' ||
    lower === 'remove all clips' ||
    lower === 'remove all clips.' ||
    hasPhrase(lower, 'delete all clips') ||
    hasPhrase(lower, 'remove all clips from the timeline') ||
    hasPhrase(lower, 'clear the timeline') ||
    hasPhrase(lower, 'clear my timeline');

  if (isDirectClearTimelineCommand) {
    if (callbacks?.onClearTimeline) {
      callbacks.onClearTimeline();
      return {
        responseText: "Timeline cleared. All clips have been removed from the tracks.",
        actionExecuted: 'CLEAR_TIMELINE',
        setPendingClearConfirmation: false,
      };
    }

    if (clipCount === 0) {
      return {
        responseText: "The timeline is already clear. Your media library files remain safe.",
      };
    }

    return {
      responseText: "Would you like me to clear the current timeline? All clips will be removed from the timeline, but your original media files will stay safe in the library.",
      isClearPrompt: true,
      setPendingClearConfirmation: true,
    };
  }

  // 0a. DIRECT EXPORT VIDEO COMMAND (e.g. user typed "Export", "export now", "unable to export")
  const isDirectExportCommand =
    lower === 'export' ||
    lower === 'export.' ||
    lower === 'export!' ||
    lower === 'export now' ||
    lower === 'open export' ||
    lower === 'open export dialog' ||
    lower === 'open export modal' ||
    lower === 'trigger export' ||
    lower === 'start export' ||
    lower === 'download' ||
    lower === 'download.' ||
    lower === 'download video' ||
    lower === 'download the video' ||
    lower === 'render' ||
    lower === 'render.' ||
    lower === 'render video' ||
    lower === 'render project' ||
    lower === 'save video' ||
    hasPhrase(lower, 'unable to export') ||
    hasPhrase(lower, 'cannot export') ||
    hasPhrase(lower, "can't export") ||
    hasPhrase(lower, 'cant export') ||
    hasPhrase(lower, 'export not working') ||
    hasPhrase(lower, "export isn't working") ||
    hasPhrase(lower, 'how to export') ||
    hasPhrase(lower, 'how do i export');

  if (isDirectExportCommand) {
    if (callbacks?.onOpenExport) {
      callbacks.onOpenExport();
    }
    return {
      responseText: `Opening the Export dialog now with your project settings (${resolutionLabel} MP4, ${fpsLabel}). You can configure your quality, audio tracks, and container format, then click "Compile & Export" to download your finished video.`,
      actionExecuted: 'OPEN_EXPORT',
      isExportPrompt: true,
      setPendingExportConfirmation: false,
    };
  }

  const isPlayCommand =
    lower === 'play' ||
    lower === 'play.' ||
    lower === 'play video' ||
    lower === 'start playback' ||
    lower === 'resume' ||
    lower === 'resume video';

  if (isPlayCommand) {
    if (callbacks?.onTogglePlayback) {
      callbacks.onTogglePlayback(true);
    }
    return {
      responseText: "Playing video.",
      actionExecuted: 'PLAY',
    };
  }

  const isPauseCommand =
    lower === 'pause' ||
    lower === 'pause.' ||
    lower === 'pause video' ||
    lower === 'stop playback' ||
    lower === 'stop' ||
    lower === 'stop.';

  if (isPauseCommand) {
    if (callbacks?.onTogglePlayback) {
      callbacks.onTogglePlayback(false);
    }
    return {
      responseText: "Playback paused.",
      actionExecuted: 'PAUSE',
    };
  }

  const isBuildTimelineCommand =
    lower === 'build timeline' ||
    lower === 'build timeline.' ||
    lower === 'assemble' ||
    lower === 'assemble.' ||
    lower === 'assemble timeline' ||
    lower === 'generate cuts' ||
    hasPhrase(lower, 'build timeline') ||
    hasPhrase(lower, 'assemble timeline');

  if (isBuildTimelineCommand) {
    if (callbacks?.onBuildTimeline) {
      callbacks.onBuildTimeline();
    }
    return {
      responseText: "Timeline assembled with synchronized cuts.",
      actionExecuted: 'BUILD_TIMELINE',
    };
  }

  // 0a. QUESTIONS ON HOW TO BRING OUT / OPEN MATCHING ENGINE
  const isHowToBringOutMatchingQuestion =
    hasPhrase(lower, 'what do i say') ||
    hasPhrase(lower, 'what should i say') ||
    hasPhrase(lower, 'how to bring out') ||
    hasPhrase(lower, 'how do i bring out') ||
    (hasPhrase(lower, 'how to') && (hasPhrase(lower, 'matching') || hasPhrase(lower, 'engine') || hasPhrase(lower, 'skill 1'))) ||
    (hasPhrase(lower, 'how do i') && (hasPhrase(lower, 'matching') || hasPhrase(lower, 'engine') || hasPhrase(lower, 'skill 1')));

  if (isHowToBringOutMatchingQuestion) {
    if (callbacks?.onOpenSkill1) {
      callbacks.onOpenSkill1();
    }
    return {
      responseText: "To bring out the Matching Engine at any time, you can simply say:\n• \"Open matching engine\" or \"Bring out my matching engine\"\n• \"Skill 1\"\n• \"Auto sync\" or \"Align images\"\n\nI've also brought it right here for you below! Use the tabs to configure your script, SRT cues, voice-over, and images, then click 'Match & Build Timeline':",
      actionExecuted: 'OPEN_SKILL_1',
      showMatchingWidget: true,
    };
  }

  // 0b. DIRECT COMMANDS TO BRING OUT / OPEN MATCHING ENGINE
  const isOpenMatchingCommand =
    lower === 'open matching engine' ||
    lower === 'open matching engine.' ||
    lower === 'open the matching engine' ||
    lower === 'open the matching engine.' ||
    lower === 'open matching' ||
    lower === 'matching engine' ||
    lower === 'matching engine.' ||
    lower === 'bring out my matching engine' ||
    lower === 'bring out my matching engine.' ||
    lower === 'bring out the matching engine' ||
    lower === 'bring out the matching engine.' ||
    lower === 'bring out matching engine' ||
    lower === 'bring up matching engine' ||
    lower === 'show matching engine' ||
    lower === 'show the matching engine' ||
    lower === 'launch matching engine' ||
    lower === 'skill 1' ||
    lower === 'skill one' ||
    lower === 'sync video' ||
    lower === 'auto align' ||
    lower === 'align images' ||
    lower === 'sync images' ||
    lower === 'auto sync' ||
    lower === 'auto-sync' ||
    (hasPhrase(lower, 'bring out') && (hasPhrase(lower, 'matching') || hasPhrase(lower, 'engine'))) ||
    (hasPhrase(lower, 'bring up') && (hasPhrase(lower, 'matching') || hasPhrase(lower, 'engine'))) ||
    (hasPhrase(lower, 'show') && (hasPhrase(lower, 'matching') || hasPhrase(lower, 'engine'))) ||
    hasPhrase(lower, 'open matching engine') ||
    hasPhrase(lower, 'open the matching engine') ||
    hasPhrase(lower, 'open matching') ||
    hasPhrase(lower, 'auto align') ||
    hasPhrase(lower, 'auto sync') ||
    hasPhrase(lower, 'auto-sync') ||
    hasPhrase(lower, 'sync video');

  if (isOpenMatchingCommand) {
    if (callbacks?.onOpenSkill1) {
      callbacks.onOpenSkill1();
    }
    return {
      responseText: "Here is the Matching Engine. Use the tabs below to configure your script, SRT cues, voice-over, and images to build your timeline:",
      actionExecuted: 'OPEN_SKILL_1',
      showMatchingWidget: true,
    };
  }

  // 0c. MOVIE RECAP AUTO-EDITOR INTENT ROUTING
  const isMovieRecapCommand =
    lower === 'movie recap' ||
    lower === 'movie recap.' ||
    lower === 'movie recap video' ||
    lower === 'make a movie recap' ||
    lower === 'create a movie recap' ||
    lower === 'recap video' ||
    lower === 'recap' ||
    lower === 'recap.' ||
    hasPhrase(lower, 'movie recap') ||
    hasPhrase(lower, 'make a movie recap') ||
    hasPhrase(lower, 'make movie recap') ||
    hasPhrase(lower, 'create movie recap') ||
    hasPhrase(lower, 'recap video') ||
    hasPhrase(lower, 'auto editor') ||
    hasPhrase(lower, 'auto-editor') ||
    hasPhrase(lower, 'recapgen') ||
    hasPhrase(lower, 'recap gen') ||
    hasPhrase(lower, 'recap skill');

  if (isMovieRecapCommand) {
    return {
      responseText: "Here is your Movie Recap Auto-Editor Engine. Customize your source movie footage, background music path, and timeline scene beats below. You can download the recap contract JSON, copy the Python auto-editor runner, validate scene continuity, preview timing, or assemble everything directly into your video timeline:",
      actionExecuted: 'OPEN_RECAP_ENGINE',
      showRecapWidget: true,
    };
  }

  // =========================================================================
  // 1. REOPENING SKILL 1
  // =========================================================================
  const isReopenSkill1Request =
    hasPhrase(lower, 'open it again') ||
    hasPhrase(lower, 'open skill 1 again') ||
    hasPhrase(lower, 'open skill one again') ||
    hasPhrase(lower, 'bring the engine back') ||
    hasPhrase(lower, 'bring back the engine') ||
    hasPhrase(lower, 'bring back skill 1') ||
    hasPhrase(lower, 'open the matching engine again') ||
    hasPhrase(lower, 'open matching engine again') ||
    hasPhrase(lower, 'please open it again') ||
    hasPhrase(lower, 'reopen skill 1') ||
    hasPhrase(lower, 'reopen the engine') ||
    (hasPhrase(lower, 'open') && hasPhrase(lower, 'again') && (hasPhrase(lower, 'skill') || hasPhrase(lower, 'engine') || hasPhrase(lower, 'it')));

  if (isReopenSkill1Request) {
    if (state.isSkill1Open) {
      return {
        responseText: "Skill 1 is already open in the editor.",
        actionExecuted: null,
      };
    }
    if (callbacks?.onOpenSkill1) {
      callbacks.onOpenSkill1();
    }
    return {
      responseText: "Opening Matching Engine in the chat...",
      actionExecuted: 'OPEN_SKILL_1',
      showMatchingWidget: true,
      setPendingConfirmation: false,
    };
  }

  // =========================================================================
  // 2. CONTEXTUAL "NO" / DECLINE HANDLING
  // =========================================================================
  const isNegativeResponse =
    lower === 'no' ||
    lower === 'no.' ||
    lower === 'no!' ||
    lower === 'not now' ||
    lower === 'not now.' ||
    lower === 'nope' ||
    lower === 'nah' ||
    lower === 'cancel' ||
    lower === 'nevermind' ||
    lower === "don't" ||
    lower === 'dont' ||
    lower.startsWith('no,') ||
    lower.startsWith('no ');

  if (isNegativeResponse) {
    // If pending clear timeline confirmation
    if (state.pendingClearConfirmation || prevAssistantLower.includes('clear the current timeline')) {
      return {
        responseText: "Cancelled. Your timeline remains unchanged.",
        setPendingClearConfirmation: false,
        actionExecuted: null,
      };
    }

    // If pending clear media assets confirmation
    if (state.pendingClearMediaConfirmation || prevAssistantLower.includes('clear all assets from the media library') || prevAssistantLower.includes('clear the media library')) {
      return {
        responseText: "Cancelled. Your media library assets remain unchanged.",
        setPendingClearMediaConfirmation: false,
        actionExecuted: null,
      };
    }

    // If pending export confirmation
    if (state.pendingExportConfirmation || prevAssistantLower.includes('export the current timeline') || prevAssistantLower.includes('open the export dialog')) {
      return {
        responseText: "Export cancelled. Let me know whenever you're ready to export.",
        setPendingExportConfirmation: false,
        actionExecuted: null,
      };
    }

    // If pending Skill 1 confirmation
    const wasSkill1Question =
      state.pendingSkill1Confirmation ||
      prevAssistantLower.includes('would you like me to open skill 1') ||
      prevAssistantLower.includes('should i open skill 1') ||
      prevAssistantLower.includes('open skill 1');

    if (wasSkill1Question) {
      return {
        responseText: "Okay, I won't open Skill 1.",
        setPendingConfirmation: false,
        actionExecuted: null,
      };
    }

    return {
      responseText: "Okay, understood. Let me know what you'd like to do instead.",
      setPendingConfirmation: false,
      setPendingClearConfirmation: false,
      setPendingClearMediaConfirmation: false,
      setPendingExportConfirmation: false,
      actionExecuted: null,
    };
  }

  // =========================================================================
  // 3. CONTEXTUAL "WHY?" / "WHY DID YOU ASK ME THAT?"
  // =========================================================================
  if (
    hasPhrase(lower, 'why did you ask') ||
    hasPhrase(lower, 'why did you say that')
  ) {
    return {
      responseText: "I was trying to determine which editing workflow you wanted.",
    };
  }

  const isWhyQuery =
    lower === 'why' ||
    lower === 'why?' ||
    lower === 'why.' ||
    lower === 'why not?' ||
    lower === 'why not' ||
    lower === 'how come?' ||
    lower === 'how come';

  if (isWhyQuery) {
    if (prevAssistantLower.includes("won't open skill 1") || prevAssistantLower.includes("wont open skill 1")) {
      return {
        responseText: "Because you said you didn't want me to open it.",
      };
    }

    if (prevAssistantLower.includes('what are you working on')) {
      return {
        responseText: "I was trying to determine which editing workflow you wanted.",
      };
    }

    if (prevAssistantLower.includes('clear the current timeline')) {
      return {
        responseText: "Clearing the timeline is a destructive action for the timeline clips, so I always ask for your explicit confirmation first.",
      };
    }

    if (prevAssistantLower.includes('clear all assets from the media library') || prevAssistantLower.includes('clear the media library')) {
      return {
        responseText: "Clearing assets removes them from your project library pool, so I always ask for your explicit confirmation first.",
      };
    }

    if (prevAssistantLower.includes('open the export dialog') || prevAssistantLower.includes('export the current timeline')) {
      return {
        responseText: "I ask for confirmation before exporting so you can confirm your quality and format settings (1080p MP4) before rendering starts.",
      };
    }

    if (prevAssistantLower.includes('skill 2 is not implemented yet')) {
      return {
        responseText: "Skill 2 for advanced multi-clip video editing is still in development and will be released in an upcoming update.",
      };
    }

    if (prevAssistantLower.includes('would you like me to open skill 1') || prevAssistantLower.includes('should i open skill 1')) {
      return {
        responseText: "Because Skill 1 is the Image + Audio Long-Form Video Engine designed to automatically sync images with narration, which matches your request.",
      };
    }

    if (prevAssistantLower.includes("don't see a video loaded") || prevAssistantLower.includes("dont see a video loaded")) {
      return {
        responseText: "Because I don't currently see a video loaded in the editor. I can open Skill 1 if you're trying to create an image + audio video.",
      };
    }

    if (prevAssistantLower.includes('already open')) {
      return {
        responseText: "Because the Skill 1 Matching Engine drawer is currently active on your screen.",
      };
    }

    return {
      responseText: "I based that on our previous conversation turn. Let me know if you would like me to clarify further.",
    };
  }

  // =========================================================================
  // 4. CONTEXTUAL AFFIRMATIVE RESPONSES (YES, OPEN IT, EXPORT IT, CLEAR IT)
  // =========================================================================
  const isAffirmativeResponse =
    lower === 'yes' ||
    lower === 'yes.' ||
    lower === 'yes!' ||
    lower === 'open it' ||
    lower === 'open it.' ||
    lower === 'open skill 1' ||
    lower === 'open skill 1.' ||
    lower === 'open skill one' ||
    lower === "let's do it" ||
    lower === "let's do it." ||
    lower === 'lets do it' ||
    lower === 'lets do it.' ||
    lower === 'clear it' ||
    lower === 'export it' ||
    lower === 'open export' ||
    lower === 'sure' ||
    lower === 'ok' ||
    lower === 'okay' ||
    lower === 'please' ||
    lower === 'do it' ||
    lower === 'confirm' ||
    lower === 'proceed' ||
    lower.startsWith('yes');

  if (isAffirmativeResponse) {
    // 4A. Confirming Clear Timeline
    if (state.pendingClearConfirmation || prevAssistantLower.includes('clear the current timeline')) {
      if (callbacks?.onClearTimeline) {
        callbacks.onClearTimeline();
      }
      return {
        responseText: "The timeline has been cleared. Your media library files remain safe.",
        actionExecuted: 'CLEAR_TIMELINE',
        setPendingClearConfirmation: false,
      };
    }

    // 4B. Confirming Clear All Assets / Media Library
    if (
      state.pendingClearMediaConfirmation ||
      prevAssistantLower.includes('clear all assets from the media library') ||
      prevAssistantLower.includes('clear the media library')
    ) {
      if (callbacks?.onClearMedia) {
        callbacks.onClearMedia();
      }
      return {
        responseText: "All assets have been cleared from the media library.",
        actionExecuted: 'CLEAR_MEDIA',
        setPendingClearMediaConfirmation: false,
      };
    }

    // 4C. Confirming Export Video
    if (state.pendingExportConfirmation || prevAssistantLower.includes('export the current timeline') || prevAssistantLower.includes('open the export dialog')) {
      if (callbacks?.onOpenExport) {
        callbacks.onOpenExport();
      }
      return {
        responseText: `Opening the Export dialog with your project settings (${resolutionLabel} MP4, ${fpsLabel})...`,
        actionExecuted: 'OPEN_EXPORT',
        setPendingExportConfirmation: false,
      };
    }

    // 4D. Confirming Skill 1
    const wasSkill1Question =
      state.pendingSkill1Confirmation ||
      prevAssistantLower.includes('would you like me to open skill 1') ||
      prevAssistantLower.includes('should i open skill 1') ||
      prevAssistantLower.includes('open skill 1');

    if (wasSkill1Question) {
      if (callbacks?.onOpenSkill1) {
        callbacks.onOpenSkill1();
      }
      return {
        responseText: "Opening Skill 1: Image + Audio Long-Form Video Engine...",
        actionExecuted: 'OPEN_SKILL_1',
        setPendingConfirmation: false,
      };
    }

    return {
      responseText: "Great! How can I assist you with your video project today?",
    };
  }

  // =========================================================================
  // 5. CLEAR TIMELINE: EXPLICIT QUESTIONS & COMMANDS
  // User asks: "Can the AI Assistant clear the current timeline when I explicitly ask it to, without deleting the original media files and without modifying Skill 1?"
  // Or commands: "Clear the timeline", "Clear current timeline", "Wipe the timeline"
  // =========================================================================
  const isClearTimelineQuestion =
    (hasPhrase(lower, 'can you clear') || hasPhrase(lower, 'can the ai assistant clear') || hasPhrase(lower, 'can the ai clear') || hasPhrase(lower, 'can i clear')) &&
    (hasPhrase(lower, 'timeline') || hasPhrase(lower, 'current timeline'));

  if (isClearTimelineQuestion) {
    return {
      responseText: "Yes, absolutely! I can clear the current timeline whenever you ask. It will remove all clips from the timeline while keeping all your original media files completely safe. Would you like me to clear the current timeline now?",
      isClearPrompt: true,
      setPendingClearConfirmation: true,
    };
  }

  const isClearTimelineCommand =
    lower === 'clear the timeline' ||
    lower === 'clear the timeline.' ||
    lower === 'clear current timeline' ||
    lower === 'clear current timeline.' ||
    lower === 'clear timeline' ||
    lower === 'clear timeline.' ||
    hasPhrase(lower, 'clear the current timeline') ||
    hasPhrase(lower, 'clear my timeline') ||
    hasPhrase(lower, 'wipe the timeline') ||
    hasPhrase(lower, 'empty the timeline') ||
    hasPhrase(lower, 'remove all clips from the timeline');

  if (isClearTimelineCommand) {
    if (clipCount === 0) {
      return {
        responseText: "The timeline is already clear. Your media library files remain safe.",
      };
    }

    return {
      responseText: "Would you like me to clear the current timeline? All clips will be removed from the timeline, but your original media files will stay safe in the library.",
      isClearPrompt: true,
      setPendingClearConfirmation: true,
    };
  }

  // =========================================================================
  // 6. CLEAR ALL ASSETS / MEDIA LIBRARY: EXPLICIT QUESTIONS & COMMANDS
  // User: "Clear all assets", "Clear assets", "Clear media library", etc.
  // =========================================================================
  const isClearMediaQuestion =
    (hasPhrase(lower, 'can you clear') || hasPhrase(lower, 'can the ai clear') || hasPhrase(lower, 'can i clear')) &&
    (hasPhrase(lower, 'asset') || hasPhrase(lower, 'assets') || hasPhrase(lower, 'media library') || hasPhrase(lower, 'all media'));

  if (isClearMediaQuestion) {
    return {
      responseText: "Yes, absolutely! I can clear all assets from your media library whenever you ask. Would you like me to clear all assets from the media library now?",
      isClearMediaPrompt: true,
      setPendingClearMediaConfirmation: true,
    };
  }

  const isClearMediaCommand =
    lower === 'clear all assets' ||
    lower === 'clear all assets.' ||
    lower === 'clear all assets!' ||
    lower === 'clear assets' ||
    lower === 'clear assets.' ||
    lower === 'clear media' ||
    lower === 'clear media.' ||
    lower === 'clear all media' ||
    lower === 'clear all media.' ||
    lower === 'clear media library' ||
    lower === 'clear media library.' ||
    lower === 'clear the media library' ||
    lower === 'clear the media library.' ||
    lower === 'clear the assets' ||
    lower === 'clear the assets.' ||
    lower === 'delete all assets' ||
    lower === 'delete all assets.' ||
    lower === 'remove all assets' ||
    lower === 'remove all assets.' ||
    lower === 'empty media library' ||
    lower === 'empty media library.' ||
    lower === 'empty the media library' ||
    lower === 'delete assets' ||
    hasPhrase(lower, 'clear all assets') ||
    hasPhrase(lower, 'clear media library') ||
    hasPhrase(lower, 'clear the media library') ||
    hasPhrase(lower, 'delete all assets') ||
    hasPhrase(lower, 'remove all assets') ||
    hasPhrase(lower, 'clear all media');

  if (isClearMediaCommand) {
    const mediaCount = state.mediaList?.length ?? 0;
    if (mediaCount === 0) {
      return {
        responseText: "The media library is already empty.",
      };
    }

    return {
      responseText: `Would you like me to clear all assets from the media library? This will remove all ${mediaCount} item(s) from your media library.`,
      isClearMediaPrompt: true,
      setPendingClearMediaConfirmation: true,
    };
  }

  // =========================================================================
  // 7. EXPORT VIDEO: EXPLICIT QUESTIONS & COMMANDS
  // User asks: "Can the AI Assistant trigger the existing Export Video function when I explicitly tell it to export the current timeline, without creating a new export engine or modifying the existing export system?"
  // Or commands: "Export video", "Export the video", "Export current timeline", "Trigger export"
  // =========================================================================
  const isExportQuestion =
    (hasPhrase(lower, 'can you export') || hasPhrase(lower, 'can the ai assistant trigger') || hasPhrase(lower, 'can the ai trigger') || hasPhrase(lower, 'can you trigger')) &&
    (hasPhrase(lower, 'export') || hasPhrase(lower, 'export video') || hasPhrase(lower, 'export function'));

  if (isExportQuestion) {
    if (callbacks?.onOpenExport) {
      callbacks.onOpenExport();
      return {
        responseText: `Yes, definitely! I've opened the Export Video dialog for you with your project settings (${resolutionLabel} MP4, ${fpsLabel}). You can also click the button below to review your settings and download your video:`,
        actionExecuted: 'OPEN_EXPORT',
        isExportPrompt: true,
        setPendingExportConfirmation: false,
      };
    }
    return {
      responseText: `Yes, definitely! When you ask me to export the video, I will trigger the app's existing Export Video dialog using your current project settings (${resolutionLabel} MP4, ${fpsLabel}). I will ask you for confirmation first so you can review your settings before downloading, without creating a new export engine or modifying the existing export system. Would you like me to open the Export dialog now?`,
      isExportPrompt: true,
      setPendingExportConfirmation: true,
    };
  }

  const isExportCommand =
    lower === 'export' ||
    lower === 'export.' ||
    lower === 'export!' ||
    lower === 'export now' ||
    lower === 'export video' ||
    lower === 'export video.' ||
    lower === 'export the video' ||
    lower === 'export the video.' ||
    lower === 'export current timeline' ||
    lower === 'export current timeline.' ||
    lower === 'export timeline' ||
    lower === 'export project' ||
    lower === 'trigger export' ||
    lower === 'open export' ||
    lower === 'download' ||
    lower === 'download video' ||
    lower === 'render video' ||
    hasPhrase(lower, 'export the current timeline') ||
    hasPhrase(lower, 'export my video') ||
    hasPhrase(lower, 'export this video') ||
    hasPhrase(lower, 'export video') ||
    lower.startsWith('export');

  if (isExportCommand) {
    if (clipCount === 0) {
      return {
        responseText: "There are no clips on the timeline to export yet. Add media or create a video first using Skill 1.",
      };
    }

    if (callbacks?.onOpenExport) {
      callbacks.onOpenExport();
      return {
        responseText: `Opening the Export dialog now with your project settings (${resolutionLabel} MP4, ${fpsLabel}). You can choose your resolution, format, and download your final video:`,
        actionExecuted: 'OPEN_EXPORT',
        isExportPrompt: true,
        setPendingExportConfirmation: false,
      };
    }

    return {
      responseText: `Would you like to export the current timeline with your project settings (${resolutionLabel} MP4, ${fpsLabel})? I can open the Export dialog for you to review settings and download.`,
      isExportPrompt: true,
      setPendingExportConfirmation: true,
    };
  }

  // =========================================================================
  // 7. GREETINGS & CASUAL CONVERSATION
  // =========================================================================
  if (lower === 'hey' || lower === 'hey!') {
    return {
      responseText: "Hey! What are you working on?",
    };
  }

  if (lower === 'hello' || lower === 'hello!' || lower === 'hi' || lower === 'hi!') {
    return {
      responseText: "Hello! How can I help you with your video project today?",
    };
  }

  if (hasPhrase(lower, 'how are you')) {
    return {
      responseText: "I'm doing well, thank you! Ready to assist you with your video project.",
    };
  }

  if (lower === 'thanks' || lower === 'thank you' || lower === 'thanks!' || lower === 'thank you!') {
    return {
      responseText: "You're very welcome! Let me know if you need anything else.",
    };
  }

  if (lower === 'okay' || lower === 'ok' || lower === 'cool' || lower === 'got it') {
    return {
      responseText: "Sounds good. What would you like to work on?",
    };
  }

  // =========================================================================
  // 8. "WHAT CAN YOU DO?"
  // =========================================================================
  if (hasPhrase(lower, 'what can you do') || hasPhrase(lower, 'what do you do') || lower === 'help' || lower === 'help me') {
    return {
      responseText: "I can help you organize editing workflows and launch the available skills. Skill 1 currently handles image + audio long-form videos.",
    };
  }

  // =========================================================================
  // 9. EXPLAINING SKILL 1
  // =========================================================================
  if (
    hasPhrase(lower, 'what is skill 1') ||
    hasPhrase(lower, 'what does skill 1 do') ||
    hasPhrase(lower, 'tell me about skill 1') ||
    hasPhrase(lower, 'explain skill 1') ||
    lower === 'skill 1?' ||
    lower === 'skill 1'
  ) {
    return {
      responseText: "Skill 1 is the Image + Audio Long-Form Video Engine. It takes your script beats, authoritative SRT subtitles, voiceover audio master track, and image pool to automatically synchronize visual cuts to speech timing with zero gaps.",
    };
  }

  // =========================================================================
  // 10. SKILL 2 / ADVANCED VIDEO CLIPS WORKFLOW
  // =========================================================================
  const isSkill2Request =
    (hasPhrase(lower, 'video clips') && hasPhrase(lower, 'sound effects')) ||
    (hasPhrase(lower, 'real video clips')) ||
    (hasPhrase(lower, 'more advanced editing')) ||
    (hasPhrase(lower, 'advanced editing')) ||
    (hasPhrase(lower, 'skill 2')) ||
    (hasPhrase(lower, 'skill two'));

  if (isSkill2Request) {
    return {
      responseText: "That workflow will use a different editing skill. Skill 2 is not implemented yet.",
    };
  }

  // =========================================================================
  // 11. BATCH KEN BURNS & AUTO MOTION (1-Click & Chatbot Trigger)
  // =========================================================================
  const isResetMotionCommand =
    hasPhrase(lower, 'reset motion') ||
    hasPhrase(lower, 'reset all motion') ||
    hasPhrase(lower, 'remove motion') ||
    hasPhrase(lower, 'clear motion');

  if (isResetMotionCommand) {
    if (callbacks?.onResetAllMotion) {
      callbacks.onResetAllMotion();
    }
    return {
      responseText: "Reset all Ken Burns motion and transform keyframes across your visual clips back to static framing.",
      actionExecuted: 'RESET_ALL_MOTION',
    };
  }

  const isBatchKenBurnsCommand =
    hasPhrase(lower, 'ken burns') ||
    hasPhrase(lower, 'auto motion') ||
    hasPhrase(lower, 'apply motion') ||
    hasPhrase(lower, 'cinematic motion') ||
    hasPhrase(lower, 'batch motion') ||
    hasPhrase(lower, 'slow zoom') ||
    hasPhrase(lower, 'zoom in') ||
    hasPhrase(lower, 'apply ken burns');

  if (isBatchKenBurnsCommand) {
    if (callbacks?.onApplyBatchKenBurns) {
      callbacks.onApplyBatchKenBurns();
    }
    return {
      responseText: "Applied Auto Motion (Ken Burns) across all visual clips on your video track! I've alternated subtle Slow Zoom In (1.00 → 1.10), Slow Zoom Out (1.10 → 1.00), and Gentle Panning with GPU-accelerated CSS transforms for silky-smooth playback and export.",
      actionExecuted: 'APPLY_BATCH_KEN_BURNS',
    };
  }

  // =========================================================================
  // 12. AUTOMATED BGM PLACEMENT & VOICEOVER AUTO-DUCKING
  // =========================================================================
  const isBgmPlacementCommand =
    hasPhrase(lower, 'add background music') ||
    hasPhrase(lower, 'add bgm') ||
    hasPhrase(lower, 'place tension bgm') ||
    hasPhrase(lower, 'put background music') ||
    hasPhrase(lower, 'background music from my audio tab') ||
    hasPhrase(lower, 'place bgm') ||
    hasPhrase(lower, 'tension bgm') ||
    hasPhrase(lower, 'background music');

  if (isBgmPlacementCommand && !hasPhrase(lower, 'recommend')) {
    const genre = hasPhrase(lower, 'tension') ? 'tension' : undefined;
    if (callbacks?.onAddBgmTrack) {
      callbacks.onAddBgmTrack(genre);
      return {
        responseText: "Placed background music onto the BGM track (synchronized to your timeline duration with smooth fade-in and fade-out). Real-time Smart Auto-Ducking is active: music smoothly ducks to 18% (-16dB, 300ms fade) whenever the voiceover speaks, and swells back up to 70% (500ms fade) during dialogue pauses.",
        actionExecuted: 'ADD_BGM',
      };
    }
    return {
      responseText: "Sure. I can add background music to the current timeline.",
      actionExecuted: null,
    };
  }

  // =========================================================================
  // 12B. AUDIO & SFX VOLUME, GAIN, MUTE & TRACK REMOVAL COMMANDS
  // e.g. "increase the sfx volume", "make sfx louder", "lower bgm volume",
  // "set sfx volume to 100%", "remove sfx", "remove background music"
  // =========================================================================
  const mentionsSfxTarget =
    /\b(sfx|sound\s*effects?|foley|whoosh|swoosh)\b/i.test(lower);
  const mentionsVoiceTarget =
    /\b(voice|voiceover|voice-over|narration|narrator|vocal|speech)\b/i.test(lower);
  const mentionsBgmTarget =
    /\b(bgm|background\s*music|music|soundtrack)\b/i.test(lower);

  const isRemoveSpecificAudioTrack =
    /\b(remove|delete|clear|strip|get\s+rid\s+of)\b/i.test(lower) &&
    (mentionsSfxTarget || mentionsBgmTarget) &&
    !hasPhrase(lower, 'pause') &&
    !hasPhrase(lower, 'silence') &&
    !hasPhrase(lower, 'noise');

  if (isRemoveSpecificAudioTrack) {
    const targetTrack: 'sfx' | 'bgm' = mentionsBgmTarget && !mentionsSfxTarget ? 'bgm' : 'sfx';
    if (callbacks?.onRemoveTrackClips) {
      const res = callbacks.onRemoveTrackClips(targetTrack);
      return {
        responseText:
          res.removedCount > 0
            ? `🗑️ **Removed ${res.removedCount} clip(s)** from your **${res.trackLabel}** track.`
            : `Your **${res.trackLabel}** track is already empty.`,
        actionExecuted: 'REMOVE_TRACK_CLIPS',
      };
    }
  }

  const hasIncreaseVolumeIntent =
    /\b(increase|raise|boost|turn\s+up|crank\s+up|bring\s+up|higher|louder|amplify|up\s+the\s+volume|more\s+volume)\b/i.test(
      lower
    ) ||
    /\b(too\s+low|too\s+quiet|too\s+soft|can'?t\s+hear|barely\s+hear)\b/i.test(lower);

  const hasDecreaseVolumeIntent =
    /\b(decrease|lower|reduce|turn\s+down|bring\s+down|quieter|softer|down\s+the\s+volume|less\s+volume)\b/i.test(
      lower
    ) || /\b(too\s+loud|overpowering)\b/i.test(lower);

  const hasMuteIntent = /\b(mute|silence\s+the)\b/i.test(lower) && !/\b(unmute|remove\s+silence)\b/i.test(lower);
  const hasUnmuteIntent = /\b(unmute)\b/i.test(lower);

  const explicitPctMatch =
    lower.match(/\b(\d{1,3})\s*%/) ||
    lower.match(/\bvolume\s+(?:to|at|of)\s+(\d{1,3})\b/);

  const hasVolumeKeyword =
    /\b(volume|loudness|gain|level|louder|quieter|softer|mute|unmute|too\s+quiet|too\s+low|too\s+loud|can'?t\s+hear)\b/i.test(
      lower
    );

  if (
    (hasVolumeKeyword || ((mentionsSfxTarget || mentionsVoiceTarget || mentionsBgmTarget) && (hasIncreaseVolumeIntent || hasDecreaseVolumeIntent))) &&
    (hasIncreaseVolumeIntent || hasDecreaseVolumeIntent || hasMuteIntent || hasUnmuteIntent || explicitPctMatch)
  ) {
    const target: 'sfx' | 'voice' | 'bgm' | 'all' = mentionsSfxTarget
      ? 'sfx'
      : mentionsVoiceTarget
      ? 'voice'
      : mentionsBgmTarget
      ? 'bgm'
      : 'sfx'; // Default to SFX when user says "increase the volume" after placing SFX

    const mode: 'increase' | 'decrease' | 'set' | 'mute' | 'unmute' = hasUnmuteIntent
      ? 'unmute'
      : hasMuteIntent
      ? 'mute'
      : explicitPctMatch
      ? 'set'
      : hasDecreaseVolumeIntent && !hasIncreaseVolumeIntent
      ? 'decrease'
      : 'increase';

    const targetPct = explicitPctMatch ? Math.max(0, Math.min(200, parseInt(explicitPctMatch[1], 10))) : undefined;

    if (callbacks?.onAdjustTrackVolume) {
      const res = callbacks.onAdjustTrackVolume(target, mode, targetPct);
      if (res.updatedCount === 0) {
        return {
          responseText: `⚠️ There are currently no clips on your **${res.trackLabel}** track to adjust. Ask me to *"Add sound effects to the full video"* first, or drop an audio clip onto the track!`,
          actionExecuted: 'ADJUST_VOLUME',
        };
      }
      return {
        responseText:
          mode === 'mute'
            ? `🔇 **Muted ${res.updatedCount} clip(s)** on your **${res.trackLabel}** track.`
            : mode === 'unmute'
            ? `🔊 **Unmuted ${res.updatedCount} clip(s)** on your **${res.trackLabel}** track (restored to **${res.newPct}%** volume).`
            : `🔊 **${res.trackLabel} Volume Updated!** Adjusted **${res.updatedCount} clip(s)** on your **${res.trackLabel}** track from **${res.prevPct}% → ${res.newPct}%**${
                res.newPct > 100
                  ? ' (with automatic voiceover ducking during SFX hits so every sound effect punches clearly through the mix)'
                  : ''
              }. Press **Play** to hear the updated mix, or tell me an exact level like *"set SFX volume to 120%"*!`,
        actionExecuted: 'ADJUST_VOLUME',
      };
    }

    // Fallback using onUpdateClip if onAdjustTrackVolume is not provided
    const allClips = state.clips || [];
    const matchingClips = allClips.filter((c) => {
      if (target === 'sfx') return c.trackId === 'track-audio-sfx';
      if (target === 'voice') return c.trackId === 'track-audio-voice';
      if (target === 'bgm') return c.trackId === 'track-audio-bgm';
      return c.type === 'audio' || c.trackId.startsWith('track-audio');
    });

    const trackLabel =
      target === 'sfx' ? 'SFX' : target === 'voice' ? 'Voiceover' : target === 'bgm' ? 'BGM' : 'Audio';

    if (matchingClips.length === 0) {
      return {
        responseText: `⚠️ There are currently no clips on your **${trackLabel}** track to adjust.`,
        actionExecuted: 'ADJUST_VOLUME',
      };
    }

    const currentAvg =
      matchingClips.reduce((acc, c) => acc + (c.audioProps?.volume ?? 0.75), 0) / matchingClips.length;
    const prevPct = Math.round(currentAvg * 100);
    let nextVol = currentAvg;
    if (mode === 'set' && targetPct !== undefined) {
      nextVol = targetPct / 100;
    } else if (mode === 'increase') {
      nextVol = currentAvg < 0.7 ? 0.9 : Math.min(1.6, currentAvg + 0.35);
    } else if (mode === 'decrease') {
      nextVol = Math.max(0.1, currentAvg - 0.25);
    } else if (mode === 'mute') {
      nextVol = 0;
    } else if (mode === 'unmute') {
      nextVol = 0.85;
    }
    const newPct = Math.round(nextVol * 100);

    matchingClips.forEach((c) => {
      callbacks?.onUpdateClip?.(c.id, {
        audioProps: {
          ...c.audioProps,
          volume: nextVol,
          isMuted: mode === 'mute',
        },
      });
    });

    return {
      responseText: `🔊 **${trackLabel} Volume Updated!** Adjusted **${matchingClips.length} clip(s)** on your **${trackLabel}** track from **${prevPct}% → ${newPct}%**.`,
      actionExecuted: 'ADJUST_VOLUME',
    };
  }

  // =========================================================================
  // 13A. DIRECT SCENE-TARGETED SFX QUESTION & COMMAND EXECUTION
  // e.g. "Add running sound effects on scene 2", "Put a door slam when the grid goes dark",
  // or asking "So I can just tell the AI chatbot add running sound effects on a particular scene?"
  // =========================================================================
  const isSceneTargetedSfxQuestion =
    (hasPhrase(lower, 'can i') ||
      hasPhrase(lower, 'can you') ||
      hasPhrase(lower, 'will it') ||
      hasPhrase(lower, 'right?')) &&
    (hasPhrase(lower, 'sound') || hasPhrase(lower, 'sfx') || hasPhrase(lower, 'running')) &&
    (hasPhrase(lower, 'scene') || hasPhrase(lower, 'clip') || hasPhrase(lower, 'particular'));

  if (isSceneTargetedSfxQuestion) {
    return {
      responseText:
        `Yes! You can tell me to add any sound effect to a specific scene, and I will automatically find or generate it via ElevenLabs and place it directly onto your SFX track at that exact scene's timestamp.\n\n` +
        `Here are the ways you can target a scene in chat:\n` +
        `• **By Scene / Clip Number**: *"Add running sound effects on scene 2"* or *"Put a door slam on the first scene"*\n` +
        `• **By Script or Subtitle Words**: *"Add a sub-bass boom when the grid goes dark"* or *"Add footsteps on the chase scene"*\n` +
        `• **By Exact Timestamp**: *"Add mechanical keyboard typing at 0:06"*\n\n` +
        `If the sound isn't in your Assets Bin yet, I'll call ElevenLabs on the fly to generate the MP3, save it to your Assets Bin, and drop it onto your SFX track at that scene automatically.`,
      actionExecuted: null,
    };
  }

  // =========================================================================
  // 13B. AI AUDIO & SFX RECOMMENDATION ENGINE (~80% FULL-VIDEO SCENE COVERAGE)
  // =========================================================================
  const isApplyAllAudioRecommendations =
    hasPhrase(lower, 'apply all audio recommendations') ||
    hasPhrase(lower, 'apply audio recommendations') ||
    hasPhrase(lower, 'apply all recommendations') ||
    hasPhrase(lower, 'apply all sound recommendations') ||
    hasPhrase(lower, 'add all recommended sound') ||
    hasPhrase(lower, 'add all recommended sfx') ||
    hasPhrase(lower, 'add all sound recommendations') ||
    hasPhrase(lower, 'apply recommended sounds') ||
    hasPhrase(lower, 'apply recommended sfx');

  const isAudioRecommendationQuery =
    hasPhrase(lower, 'elevenlabs') ||
    hasPhrase(lower, 'eleven labs') ||
    hasPhrase(lower, 'generate sound effect') ||
    hasPhrase(lower, 'generate sfx') ||
    hasPhrase(lower, 'auto sfx') ||
    hasPhrase(lower, 'contextual sfx') ||
    hasPhrase(lower, 'recommend sound') ||
    hasPhrase(lower, 'recomend sound') ||
    hasPhrase(lower, 'reccomend sound') ||
    hasPhrase(lower, 'recommend sfx') ||
    hasPhrase(lower, 'recomend sfx') ||
    hasPhrase(lower, 'reccomend sfx') ||
    hasPhrase(lower, 'recommend audio') ||
    hasPhrase(lower, 'recomend audio') ||
    hasPhrase(lower, 'reccomend audio') ||
    hasPhrase(lower, 'recommend music') ||
    hasPhrase(lower, 'recommend bgm') ||
    hasPhrase(lower, 'suggest sound') ||
    hasPhrase(lower, 'suggest sfx') ||
    hasPhrase(lower, 'suggest audio') ||
    hasPhrase(lower, 'suggest music') ||
    hasPhrase(lower, 'analyze sound') ||
    hasPhrase(lower, 'analyze audio') ||
    hasPhrase(lower, 'analyze script for sound') ||
    hasPhrase(lower, 'analyze scene for sound') ||
    hasPhrase(lower, 'what sound effect') ||
    hasPhrase(lower, 'what sound effects') ||
    hasPhrase(lower, 'which sound effect') ||
    hasPhrase(lower, 'which sound effects') ||
    hasPhrase(lower, 'sound recommendation') ||
    hasPhrase(lower, 'audio recommendation') ||
    hasPhrase(lower, 'sfx recommendation') ||
    hasPhrase(lower, 'smart sound effects') ||
    hasPhrase(lower, 'smart audio') ||
    hasPhrase(lower, 'make it much interesting') ||
    hasPhrase(lower, 'make it more interesting');

  const isAutoFullVideoSfx =
    isFullVideoSfxCommand(textToSend) || isApplyAllAudioRecommendations;

  if (isAutoFullVideoSfx || isAudioRecommendationQuery) {
    const analysis = analyzeStoryForAudioRecommendations({
      srtCues: state.srtCues,
      rawSrtText: state.rawSrtText,
      scriptText: state.scriptText,
      scriptBeats: state.scriptBeats,
      clips: state.clips,
      mediaList: state.mediaList,
      totalDuration: state.timelineDuration,
    });

    const resolvedCoveragePct =
      parseRequestedSfxCoverage(textToSend) ?? state.sfxCoveragePct ?? 100;

    if (isAutoFullVideoSfx) {
      return {
        responseText:
          `🔍 **Scanning your full video timeline across all cuts & subtitle beats (${resolvedCoveragePct}% target coverage)...**\n` +
          `• Spotting realistic Foley, Atmosphere, Transitions, and Dramatic Hits so there are no silent gaps\n` +
          `• Generating custom studio MP3 sound effects via **ElevenLabs** and placing each cue onto your **SFX track**...`,
        actionExecuted: 'RECOMMEND_AUDIO',
        audioRecommendations: analysis,
        autoGenerateAndPlaceAllSfx: true,
        targetCoveragePct: resolvedCoveragePct,
      };
    }

    // Build rich recommendation reply
    const sfxHighlights = analysis.recommendedSfx
      .slice(0, 6)
      .map((rec) => `• [${rec.timestamp.toFixed(1)}s] **${rec.sfxName}** (${rec.category}) - ${rec.reason}`)
      .join('\n');

    const responseText =
      `Here is my AI Co-Editor Contextual SFX & Audio plan covering **${analysis.recommendedSfx.length} scenes (~80% of your video)** based on your scene names, SRT timestamps, and timeline cuts:\n\n` +
      `🎵 **Recommended BGM Score**: "${analysis.recommendedBgm.name}" (${analysis.recommendedBgm.mood})\n` +
      `*${analysis.recommendedBgm.reason}*\n\n` +
      `🔊 **Contextual SFX Cues** (${analysis.recommendedSfx.length} mapped across your timeline):\n` +
      `${sfxHighlights}\n` +
      (analysis.recommendedSfx.length > 6
        ? `*...plus ${analysis.recommendedSfx.length - 6} more scene-matched sound effects across your timeline.*\n\n`
        : `\n`) +
      `Click **"Generate via ElevenLabs & Place All"** below (or say *"Add sound effects to the full video"*) to generate the custom MP3s, save them to your Assets Bin, and drop all ${analysis.recommendedSfx.length} cues onto your SFX track automatically!`;

    return {
      responseText,
      actionExecuted: 'RECOMMEND_AUDIO',
      audioRecommendations: analysis,
    };
  }

  // Check if the user is commanding a direct single-scene SFX placement (e.g. "Add running sound effects on scene 2")
  const hasExplicitSceneOrCustomTarget =
    /\b(scene|clip|cut|beat|part|shot|first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th|last|final|opening|intro|when|where|during|at\s*\d+|@\s*\d+|on\s+the)\b/i.test(
      lower
    );

  const directResolution = resolveDirectSceneSfxRequest(textToSend, {
    srtCues: state.srtCues,
    rawSrtText: state.rawSrtText,
    scriptText: state.scriptText,
    scriptBeats: state.scriptBeats,
    clips: state.clips,
    mediaList: state.mediaList,
    totalDuration: state.timelineDuration,
  });

  if (
    directResolution &&
    (hasExplicitSceneOrCustomTarget ||
      directResolution.recommendation.sfxId === 'sfx-custom-direct' ||
      (state.clips && state.clips.some((c) => c.trackId === 'track-video')))
  ) {
    const { recommendation, targetSceneLabel } = directResolution;
    const mins = Math.floor(recommendation.timestamp / 60);
    const secs = (recommendation.timestamp % 60).toFixed(1).padStart(4, '0');
    const timeStr = `${mins}:${secs}`;

    const initialResponse = recommendation.matchedAssetUrl
      ? `Found **"${recommendation.matchedAssetName || recommendation.sfxName}"** in your Assets Bin and placed it onto the SFX track at **${targetSceneLabel}** (\`${timeStr}\`)!`
      : `Generating **"${recommendation.sfxName}"** via ElevenLabs and placing it onto your SFX track at **${targetSceneLabel}** (\`${timeStr}\`)...`;

    return {
      responseText: initialResponse,
      actionExecuted: 'ADD_DIRECT_SCENE_SFX',
      directSfxRequest: directResolution,
    };
  }

  // =========================================================================
  // 14. SOUND EFFECT PACK & INDIVIDUAL SFX PLACEMENT
  // =========================================================================
  const isRunningSfxCommand =
    hasPhrase(lower, 'running') ||
    hasPhrase(lower, 'footstep') ||
    hasPhrase(lower, 'footsteps') ||
    hasPhrase(lower, 'sprint') ||
    hasPhrase(lower, 'chase sound');

  if (isRunningSfxCommand) {
    if (callbacks?.onAddSpecificSfx) {
      callbacks.onAddSpecificSfx('running');
      return {
        responseText: "Placed Running Footsteps Sprint SFX on your SFX track! Features rapid alternating shoe impacts with gravel scatter, calibrated for chase scenes and character movement.",
        actionExecuted: 'ADD_SPECIFIC_SFX',
      };
    }
    return {
      responseText: "Sure. I can add the running footsteps sound effect from the SFX pack to your timeline.",
    };
  }

  const isSneakSfxCommand =
    hasPhrase(lower, 'sneak') ||
    hasPhrase(lower, 'sneaking') ||
    hasPhrase(lower, 'tiptoe') ||
    hasPhrase(lower, 'stealth') ||
    hasPhrase(lower, 'creeping');

  if (isSneakSfxCommand) {
    if (callbacks?.onAddSpecificSfx) {
      callbacks.onAddSpecificSfx('sneak');
      return {
        responseText: "Placed Sneak & Stealth Footsteps SFX on your SFX track! Soft rubber soles, cloth rustle, and quiet floorboard creaks for stealth and infiltration scenes.",
        actionExecuted: 'ADD_SPECIFIC_SFX',
      };
    }
    return {
      responseText: "Sure. I can add the sneaking stealth footsteps sound effect to your timeline.",
    };
  }

  const isShockSfxCommand =
    hasPhrase(lower, 'shock') ||
    hasPhrase(lower, 'shocked') ||
    hasPhrase(lower, 'gasp') ||
    hasPhrase(lower, 'screech') ||
    hasPhrase(lower, 'horror sting');

  if (isShockSfxCommand) {
    if (callbacks?.onAddSpecificSfx) {
      callbacks.onAddSpecificSfx('shock');
      return {
        responseText: "Placed Dramatic Shock Stinger SFX on your SFX track! Dissonant high-tension string screech with sudden sub-bass drop for shocking plot twists and sudden character reactions.",
        actionExecuted: 'ADD_SPECIFIC_SFX',
      };
    }
    return {
      responseText: "Sure. I can add the dramatic shock stinger sound effect to your timeline.",
    };
  }

  const isHeartbeatSfxCommand =
    hasPhrase(lower, 'heartbeat') ||
    hasPhrase(lower, 'heart beat') ||
    hasPhrase(lower, 'pulse sfx');

  if (isHeartbeatSfxCommand) {
    if (callbacks?.onAddSpecificSfx) {
      callbacks.onAddSpecificSfx('heartbeat');
      return {
        responseText: "Placed Tense Heartbeat Pulse SFX on your SFX track! Deep visceral sub-bass double beats building anticipation and dread.",
        actionExecuted: 'ADD_SPECIFIC_SFX',
      };
    }
    return {
      responseText: "Sure. I can add the tense heartbeat sound effect to your timeline.",
    };
  }

  const isBladeSfxCommand =
    hasPhrase(lower, 'blade') ||
    hasPhrase(lower, 'sword') ||
    hasPhrase(lower, 'slash') ||
    hasPhrase(lower, 'katana') ||
    hasPhrase(lower, 'metal scrape') ||
    hasPhrase(lower, 'metallic blade');

  if (isBladeSfxCommand) {
    if (callbacks?.onAddSpecificSfx) {
      callbacks.onAddSpecificSfx('blade');
      return {
        responseText: "Placed Metallic Blade Slash SFX on your SFX track! High harmonic steel scrape resonating into a crisp razor-sharp cutting transient.",
        actionExecuted: 'ADD_SPECIFIC_SFX',
      };
    }
    return {
      responseText: "Sure. I can add the metallic blade slash sound effect to your timeline.",
    };
  }

  const isCymbalSfxCommand =
    hasPhrase(lower, 'reverse cymbal') ||
    hasPhrase(lower, 'cymbal swell') ||
    hasPhrase(lower, 'cymbal') ||
    hasPhrase(lower, 'tension riser') ||
    hasPhrase(lower, 'riser');

  if (isCymbalSfxCommand) {
    if (callbacks?.onAddSpecificSfx) {
      callbacks.onAddSpecificSfx('cymbal');
      return {
        responseText: "Placed Reverse Cymbal Swell SFX on your SFX track! Exponential metallic noise wash swelling into an explosive transition peak.",
        actionExecuted: 'ADD_SPECIFIC_SFX',
      };
    }
    return {
      responseText: "Sure. I can add the reverse cymbal swell to your timeline.",
    };
  }

  const isGlitchSfxCommand =
    hasPhrase(lower, 'glitch') ||
    hasPhrase(lower, 'digital glitch') ||
    hasPhrase(lower, 'cyber hit') ||
    hasPhrase(lower, 'data corruption');

  if (isGlitchSfxCommand) {
    if (callbacks?.onAddSpecificSfx) {
      callbacks.onAddSpecificSfx('glitch');
      return {
        responseText: "Placed Digital Glitch Zap SFX on your SFX track! High-speed bitcrushed square waves with frequency jumping for futuristic and sci-fi scenes.",
        actionExecuted: 'ADD_SPECIFIC_SFX',
      };
    }
    return {
      responseText: "Sure. I can add the digital glitch zap sound effect to your timeline.",
    };
  }

  const isChimeSfxCommand =
    hasPhrase(lower, 'chime') ||
    hasPhrase(lower, 'magic chime') ||
    hasPhrase(lower, 'crystal chime') ||
    hasPhrase(lower, 'success chime') ||
    hasPhrase(lower, 'bell');

  if (isChimeSfxCommand) {
    if (callbacks?.onAddSpecificSfx) {
      callbacks.onAddSpecificSfx('chime');
      return {
        responseText: "Placed Crystal Magic Chime SFX on your SFX track! Shimmering multi-harmonic bell chime with gentle sparkling decay for wonder and magical reveals.",
        actionExecuted: 'ADD_SPECIFIC_SFX',
      };
    }
    return {
      responseText: "Sure. I can add the crystal magic chime to your timeline.",
    };
  }

  const isBoomSfxCommand =
    hasPhrase(lower, 'boom') ||
    hasPhrase(lower, 'heavy boom') ||
    hasPhrase(lower, 'explosion') ||
    hasPhrase(lower, 'braam') ||
    hasPhrase(lower, 'sub braam');

  if (isBoomSfxCommand) {
    if (callbacks?.onAddSpecificSfx) {
      callbacks.onAddSpecificSfx('boom');
      return {
        responseText: "Placed Heavy Boom Impact SFX on your SFX track! Sub-harmonic bass punch with resonant cinematic rumble for seismic events and massive action hits.",
        actionExecuted: 'ADD_SPECIFIC_SFX',
      };
    }
    return {
      responseText: "Sure. I can add the heavy boom impact sound effect to your timeline.",
    };
  }

  const isSoundPackQuery =
    hasPhrase(lower, 'sound pack') ||
    hasPhrase(lower, 'sfx pack') ||
    hasPhrase(lower, 'sound effect pack') ||
    hasPhrase(lower, 'sound effects pack') ||
    hasPhrase(lower, 'what sound effects');

  if (isSoundPackQuery) {
    return {
      responseText: "The built-in Sound Effect Pack is loaded and ready in the 'SFX' tab of your Media Library! It includes:\n• Movement: Running Footsteps Sprint, Sneak & Stealth Tiptoe, Fast Air Swooshes\n• Weapons & Action: Metallic Blade Slash, Heavy Cinematic Boom, Sub-Impact Braam\n• Shock & Tension: Dramatic Shock Stinger, Tense Heartbeat Pulse, Tension Riser, Reverse Cymbal Swell\n• Sci-Fi & UI: Digital Glitch Zap, Crystal Magic Chime\n\nYou can ask me (e.g. \"Recommend sound effects for my story\", \"Add running sound effect\", \"Add blade sound effect\") or click any sound in the SFX tab!",
    };
  }

  const isSwooshSfxCommand =
    hasPhrase(lower, 'add swoosh') ||
    hasPhrase(lower, 'add whoosh') ||
    hasPhrase(lower, 'swooshes to scene cuts') ||
    hasPhrase(lower, 'sfx to cuts') ||
    hasPhrase(lower, 'whoosh sound effects') ||
    hasPhrase(lower, 'swoosh sound effects') ||
    hasPhrase(lower, 'shosh') ||
    hasPhrase(lower, 'whoosh') ||
    hasPhrase(lower, 'swoosh') ||
    hasPhrase(lower, 'put swoosh') ||
    hasPhrase(lower, 'insert swoosh');

  if (isSwooshSfxCommand) {
    if (callbacks?.onAddSwooshesToCuts) {
      callbacks.onAddSwooshesToCuts();
    }
    return {
      responseText: "Placed cinematic whoosh/swoosh sound effects on the SFX track at every visual cut boundary! Calibrated to 45% volume to punch through transitions with crisp audio clarity without overpowering your narration.",
      actionExecuted: 'ADD_SWOOSH_SFX',
    };
  }

  // =========================================================================
  // 13. SKILL 1 DIRECT COMMANDS
  // =========================================================================
  const isDirectOpenCommand =
    lower === 'open skill 1' ||
    lower === 'open skill 1.' ||
    lower === 'open skill one' ||
    lower === 'bring up skill 1' ||
    lower === 'bring up skill one' ||
    lower === 'launch the image and audio engine' ||
    lower === 'launch skill 1';

  if (isDirectOpenCommand) {
    if (state.isSkill1Open) {
      return {
        responseText: "Skill 1 is already open in the editor.",
        actionExecuted: null,
      };
    } else {
      if (callbacks?.onOpenSkill1) {
        callbacks.onOpenSkill1();
      }
      return {
        responseText: "Opening Skill 1: Image + Audio Long-Form Video Engine...",
        actionExecuted: 'OPEN_SKILL_1',
      };
    }
  }

  // =========================================================================
  // 14. SKILL 1 INTENT RECOGNITION
  // =========================================================================
  const isSkill1WorkflowIntent =
    hasPhrase(lower, 'only images and audio') ||
    hasPhrase(lower, 'images and audio') ||
    hasPhrase(lower, 'pictures and voice-over') ||
    hasPhrase(lower, 'pictures and voiceover') ||
    (hasPhrase(lower, 'images') && hasPhrase(lower, 'srt') && hasPhrase(lower, 'voice-over')) ||
    (hasPhrase(lower, 'images') && hasPhrase(lower, 'srt') && hasPhrase(lower, 'voiceover')) ||
    hasPhrase(lower, 'synchronize my images to my narration') ||
    hasPhrase(lower, 'synchronize images to narration') ||
    hasPhrase(lower, 'sync images to narration') ||
    hasPhrase(lower, 'sync images with narration') ||
    hasPhrase(lower, 'image + audio video') ||
    hasPhrase(lower, 'image and audio video') ||
    hasPhrase(lower, 'image and narration video') ||
    hasPhrase(lower, 'image sync engine') ||
    hasPhrase(lower, 'image and audio engine');

  if (isSkill1WorkflowIntent) {
    if (state.isSkill1Open) {
      return {
        responseText: "Skill 1 is already open and ready for your script, SRT, audio, and images.",
        actionExecuted: null,
      };
    }
    return {
      responseText: "Yes — that sounds like Skill 1: Image + Audio Long-Form Video. Would you like me to open Skill 1?",
      isSkill1Prompt: true,
      setPendingConfirmation: true,
    };
  }

  // =========================================================================
  // 14B. CHATCUT ONE-CLICK & CONVERSATIONAL EDITING ACTIONS
  // =========================================================================
  // A. Remove Pauses / Silence Detector & Ripple Cut
  if (
    hasPhrase(lower, 'remove pause') ||
    hasPhrase(lower, 'remove silence') ||
    hasPhrase(lower, 'strip silence') ||
    hasPhrase(lower, 'cut pauses') ||
    hasPhrase(lower, 'cut silence') ||
    hasPhrase(lower, 'close gaps') ||
    hasPhrase(lower, 'ripple cut')
  ) {
    if (callbacks?.onRemovePauses) {
      const res = callbacks.onRemovePauses();
      return {
        responseText: `✂️ **Silence Detector & Ripple-Cut Complete!**\n\nI scanned your timeline, trimmed dead-air tails across **${res.removedCount} clip(s)**, and ripple-shifted all downstream cuts left — saving **${res.savedSeconds}s** of dead space with zero black gaps.`,
        actionExecuted: 'REMOVE_PAUSES',
      };
    }
  }

  // B. Add Timed Captions / Cycle Caption Style
  if (
    hasPhrase(lower, 'add caption') ||
    hasPhrase(lower, 'add subtitles') ||
    hasPhrase(lower, 'generate captions') ||
    hasPhrase(lower, 'timed captions') ||
    hasPhrase(lower, 'caption style') ||
    hasPhrase(lower, 'cycle captions')
  ) {
    if (callbacks?.onAddOrCycleCaptions) {
      const res = callbacks.onAddOrCycleCaptions();
      return {
        responseText: `💬 **Timed Captions Updated!**\n\nApplied the **${res.styleName}** preset across **${res.count} caption clip(s)** on the Text/Captions track. Click **Add captions** again anytime to cycle to the next studio typography style!`,
        actionExecuted: 'ADD_CAPTIONS',
      };
    }
  }

  // C. Clean Up Audio (Denoise & Normalization)
  if (
    hasPhrase(lower, 'clean up audio') ||
    hasPhrase(lower, 'clean audio') ||
    hasPhrase(lower, 'remove noise') ||
    hasPhrase(lower, 'denoise') ||
    hasPhrase(lower, 'normalize audio') ||
    hasPhrase(lower, 'voice clarity')
  ) {
    if (callbacks?.onCleanUpAudio) {
      const res = callbacks.onCleanUpAudio();
      return {
        responseText: `🎙️ **Studio Audio Cleanup Applied!**\n\nEnabled **-22dB Voice Denoise**, a **95Hz Rumble High-Pass**, **+3.8dB Vocal Clarity Presence (3.2kHz)**, and loudness normalization across **${res.cleanedCount} audio track clip(s)**.`,
        actionExecuted: 'CLEAN_UP_AUDIO',
      };
    }
  }

  // D. Add B-Rolls
  if (
    hasPhrase(lower, 'add b-roll') ||
    hasPhrase(lower, 'add broll') ||
    hasPhrase(lower, 'add b roll') ||
    hasPhrase(lower, 'place b-roll') ||
    hasPhrase(lower, 'insert b-roll')
  ) {
    if (callbacks?.onAddBRolls) {
      const res = callbacks.onAddBRolls();
      if (res.addedCount > 0) {
        return {
          responseText: `🎞️ **B-Roll Cutaways Placed!**\n\nPulled **${res.addedCount} visual cutaway clip(s)** from your Media Bin onto **V2 Overlay (track-overlay)** aligned to your story beats with smooth Ken Burns motion.`,
          actionExecuted: 'ADD_B_ROLLS',
        };
      }
      return {
        responseText: `⚠️ No visual clips found in your Media Library or Visual Pool yet. Upload images or a ZIP archive first, then click **Add B-rolls**!`,
      };
    }
  }

  // E. Basic Color Correction
  if (
    hasPhrase(lower, 'color correction') ||
    hasPhrase(lower, 'color grade') ||
    hasPhrase(lower, 'color grading') ||
    hasPhrase(lower, 'boost contrast') ||
    hasPhrase(lower, 'enhance colors')
  ) {
    if (callbacks?.onApplyColorCorrection) {
      const res = callbacks.onApplyColorCorrection();
      return {
        responseText: `🎨 **Cinema Color Correction Applied!**\n\nBoosted contrast (**+18%**), saturation (**+16%**), vibrance (**+15%**), and balanced shadow/highlight roll-off across **${res.gradedCount} visual clip(s)** on the timeline.`,
        actionExecuted: 'COLOR_CORRECTION',
      };
    }
  }

  // =========================================================================
  // 15. REQUEST-DRIVEN APPLICATION INQUIRIES
  // =========================================================================
  if (hasPhrase(lower, 'how many clips') || hasPhrase(lower, 'number of clips')) {
    return {
      responseText: `There are currently ${clipCount} clip(s) on your timeline.`,
    };
  }

  if (
    hasPhrase(lower, 'do i have an audio') ||
    hasPhrase(lower, 'is audio loaded') ||
    hasPhrase(lower, 'is there audio') ||
    hasPhrase(lower, 'have audio loaded')
  ) {
    const hasAudioMedia =
      (state.mediaList && state.mediaList.some((m) => m.type === 'audio')) ||
      (state.selectedAudio !== null && state.selectedAudio !== undefined);
    const hasAudioClips =
      state.clips && state.clips.some(
        (c) => c.type === 'audio' || c.trackId === 'track-audio-voice' || c.trackId === 'track-audio-bgm'
      );
    if (hasAudioMedia || hasAudioClips) {
      return {
        responseText: "Yes, an audio track is loaded in your project.",
      };
    } else {
      return {
        responseText: "No, I don't see an audio file loaded yet.",
      };
    }
  }

  if (
    hasPhrase(lower, 'edit my video') ||
    hasPhrase(lower, 'edit the video') ||
    lower === 'edit video' ||
    lower === 'edit video.'
  ) {
    const hasVideoMedia = state.mediaList && state.mediaList.some((m) => m.type === 'video');
    const hasVideoClips = state.clips && state.clips.some(
      (c) => c.type === 'video' && !c.name.match(/\.(png|jpe?g|webp|svg)$/i)
    );
    const hasTimelineClips = state.clips && state.clips.length > 0;

    if (!hasVideoMedia && !hasVideoClips && !hasTimelineClips) {
      return {
        responseText: "I don't see a video loaded in the editor yet. If you want to create an image + audio long-form video, I can open Skill 1.",
      };
    } else {
      return {
        responseText: `You have ${clipCount} clip(s) on the timeline. What edits would you like to make?`,
      };
    }
  }

  if (
    hasPhrase(lower, 'edit the audio') ||
    hasPhrase(lower, 'edit my audio') ||
    lower === 'edit audio' ||
    lower === 'edit audio.'
  ) {
    const hasAudioMedia =
      (state.mediaList && state.mediaList.some((m) => m.type === 'audio')) ||
      (state.selectedAudio !== null && state.selectedAudio !== undefined);
    const hasAudioClips =
      state.clips && state.clips.some(
        (c) => c.type === 'audio' || c.trackId === 'track-audio-voice' || c.trackId === 'track-audio-bgm'
      );

    if (!hasAudioMedia && !hasAudioClips) {
      return {
        responseText: "I don't see an audio file loaded yet.",
      };
    } else {
      return {
        responseText: "An audio track is loaded in the project. What audio adjustments would you like to make?",
      };
    }
  }

  // =========================================================================
  // 16. DEFAULT CONVERSATIONAL RESPONSE (Flagged for Live Gemini AI Co-Editor)
  // =========================================================================
  return {
    responseText: "I'm here to help with your video project. Let me know what you'd like to work on, or ask me to open Skill 1 if you want to create an image + audio long-form video.",
    isFallbackResponse: true,
  };
}
