import { evaluateAiAssistantMessage, AiAssistantState } from '../utils/aiAssistantEngine';
import { TimelineClip } from '../types';

interface TestResult {
  name: string;
  passed: boolean;
  message: string;
}

const results: TestResult[] = [];

function assert(condition: boolean, name: string, message: string) {
  results.push({
    name,
    passed: condition,
    message: condition ? message : `FAIL: ${message}`,
  });
  const symbol = condition ? '[PASS]' : '[FAIL]';
  console.log(`  ${symbol} ${name} --- ${message}`);
}

console.log('======================================================');
console.log('  RUNNING STEP 2: AI ASSISTANT INTENT ROUTING TESTS');
console.log('======================================================\n');

// Standard editor state with 3 clips and 16 media items (application state, NOT user intent)
const mockClips: TimelineClip[] = [
  {
    id: 'clip-1',
    trackId: 'track-video',
    name: 'At 8:17 on a Tuesday morning.jpg',
    type: 'image',
    startTime: 0.0,
    duration: 1.95,
    trimStart: 0,
    color: '#00d2ff',
    scriptText: 'At 8:17 on a Tuesday morning',
    transform: { scale: 1.0, positionX: 0, positionY: 0, rotation: 0, opacity: 1 },
    audioProps: { volume: 1, fadeIn: 0, fadeOut: 0 },
  },
  {
    id: 'clip-2',
    trackId: 'track-video',
    name: 'People start to go home.jpg',
    type: 'image',
    startTime: 1.95,
    duration: 2.5,
    trimStart: 0,
    color: '#00d2ff',
    scriptText: 'People start to go home',
    transform: { scale: 1.0, positionX: 0, positionY: 0, rotation: 0, opacity: 1 },
    audioProps: { volume: 1, fadeIn: 0, fadeOut: 0 },
  },
  {
    id: 'clip-3',
    trackId: 'track-audio-voice',
    name: 'voiceover.mp3',
    type: 'audio',
    startTime: 0.0,
    duration: 4.45,
    trimStart: 0,
    color: '#00b0ff',
    transform: { scale: 1, positionX: 0, positionY: 0, rotation: 0, opacity: 1 },
    audioProps: { volume: 1, fadeIn: 0, fadeOut: 0 },
  },
];

const mockMediaList = Array.from({ length: 16 }, (_, i) => ({
  id: `media-${i + 1}`,
  name: `asset_${i + 1}.jpg`,
  type: 'image' as const,
  url: `https://example.com/asset_${i + 1}.jpg`,
  duration: 2.0,
}));

// ===========================================================================
// SECTION 1: SKILL 1 INTENT RECOGNITION (STEP 2 SPECIFICATION)
// ===========================================================================
console.log('--- SECTION 1: Skill 1 Intent Recognition ---');

const skill1Prompts = [
  'I want to make a video using only images and audio.',
  'I want to make a video using images and audio.',
  'I want to make a long-form video using pictures and voice-over.',
  'I have images, an SRT and voice-over. I want to make the video.',
  'I want to synchronize my images to my narration.',
  'I want to create an image + audio video.',
];

for (let i = 0; i < skill1Prompts.length; i++) {
  const prompt = skill1Prompts[i];
  const state: AiAssistantState = {
    isSkill1Open: false,
    clips: mockClips,
    mediaList: mockMediaList,
    timelineDuration: 4.45,
    pendingSkill1Confirmation: false,
  };

  const result = evaluateAiAssistantMessage(prompt, state);

  const asksSkill1 =
    result.responseText.includes('Skill 1: Image + Audio Long-Form Video') &&
    result.responseText.includes('Would you like me to open Skill 1?');
  const setsPending = result.setPendingConfirmation === true;

  assert(
    asksSkill1 && setsPending,
    `SKILL 1 TRIGGER ${i + 1}: "${prompt.substring(0, 36)}..."`,
    `Response: '${result.responseText}'.`
  );
}

// ===========================================================================
// SECTION 2: SKILL 1 CONFIRMATIONS (YES, OPEN IT, OPEN SKILL 1, LET'S DO IT)
// ===========================================================================
console.log('\n--- SECTION 2: Skill 1 Confirmation Actions ---');

const confirmPrompts = ['Yes', 'Open it', 'Open Skill 1', "Let's do it", 'Sure'];

for (let i = 0; i < confirmPrompts.length; i++) {
  const confirmText = confirmPrompts[i];
  const tracker = { skill1Opened: false };

  const state: AiAssistantState = {
    isSkill1Open: false,
    clips: mockClips,
    mediaList: mockMediaList,
    timelineDuration: 4.45,
    pendingSkill1Confirmation: true,
    previousAssistantMessage:
      'Yes — that sounds like Skill 1: Image + Audio Long-Form Video. Would you like me to open Skill 1?',
  };

  const result = evaluateAiAssistantMessage(confirmText, state, {
    onOpenSkill1: () => {
      tracker.skill1Opened = true;
    },
  });

  assert(
    tracker.skill1Opened === true && result.actionExecuted === 'OPEN_SKILL_1',
    `CONFIRMATION ${i + 1}: User types "${confirmText}"`,
    `Skill 1 opened: ${tracker.skill1Opened}. Response: '${result.responseText}'.`
  );
}

// ===========================================================================
// SECTION 3: SKILL 1 DECLINE (NO, NOT NOW)
// ===========================================================================
console.log('\n--- SECTION 3: Skill 1 Decline ---');

const declinePrompts = ['No', 'Not now'];

for (let i = 0; i < declinePrompts.length; i++) {
  const declineText = declinePrompts[i];
  const state: AiAssistantState = {
    isSkill1Open: false,
    clips: mockClips,
    mediaList: mockMediaList,
    timelineDuration: 4.45,
    pendingSkill1Confirmation: true,
    previousAssistantMessage:
      'Yes — that sounds like Skill 1: Image + Audio Long-Form Video. Would you like me to open Skill 1?',
  };

  const result = evaluateAiAssistantMessage(declineText, state);

  const exactDecline = result.responseText === "Okay, I won't open Skill 1.";
  const noAction = result.actionExecuted === null || result.actionExecuted === undefined;

  assert(
    exactDecline && noAction,
    `DECLINE ${i + 1}: User types "${declineText}"`,
    `Response: '${result.responseText}'.`
  );
}

// ===========================================================================
// SECTION 4: SKILL 2 ROUTING & POST-PRODUCTION REQUESTS
// ===========================================================================
console.log('\n--- SECTION 4: Skill 2 & Post-Production Routing ---');

// Skill 2 prompt from Section 2 of spec:
{
  const state: AiAssistantState = {
    isSkill1Open: false,
    clips: mockClips,
    mediaList: mockMediaList,
    timelineDuration: 4.45,
  };

  const result = evaluateAiAssistantMessage(
    'I want to make a long-form video with real video clips, sound effects and more advanced editing.',
    state
  );

  const expectedResponse =
    'That workflow will use a different editing skill. Skill 2 is not implemented yet.';

  assert(
    result.responseText === expectedResponse,
    'SKILL 2 ROUTING: Advanced video clips request',
    `Response: '${result.responseText}'.`
  );
}

// Background music prompt from Section 2 of spec:
{
  const state: AiAssistantState = {
    isSkill1Open: false,
    clips: mockClips,
    mediaList: mockMediaList,
    timelineDuration: 4.45,
  };

  const result = evaluateAiAssistantMessage('Add background music.', state);

  const expectedBgm = 'Sure. I can add background music to the current timeline.';

  assert(
    result.responseText === expectedBgm,
    'POST-PROD: Background music request',
    `Response: '${result.responseText}'.`
  );
}

// ===========================================================================
// SECTION 5: CONVERSATIONAL INTEGRITY (HEY, WHY DID YOU ASK, WHAT CAN YOU DO)
// ===========================================================================
console.log('\n--- SECTION 5: Conversational Dialogue ---');

// User: "Hey" -> Assistant: "Hey! What are you working on?"
{
  const state: AiAssistantState = {
    isSkill1Open: false,
    clips: mockClips,
    mediaList: mockMediaList,
    timelineDuration: 4.45,
  };

  const result = evaluateAiAssistantMessage('Hey', state);

  assert(
    result.responseText === 'Hey! What are you working on?',
    'CHAT 1: User says "Hey"',
    `Response: '${result.responseText}'.`
  );
}

// User: "Why did you ask me that?"
{
  const state: AiAssistantState = {
    isSkill1Open: false,
    clips: mockClips,
    mediaList: mockMediaList,
    timelineDuration: 4.45,
    previousAssistantMessage: 'Hey! What are you working on?',
  };

  const result = evaluateAiAssistantMessage('Why did you ask me that?', state);

  assert(
    result.responseText === 'I was trying to determine which editing workflow you wanted.',
    'CHAT 2: User says "Why did you ask me that?"',
    `Response: '${result.responseText}'.`
  );
}

// User: "What can you do?"
{
  const state: AiAssistantState = {
    isSkill1Open: false,
    clips: mockClips,
    mediaList: mockMediaList,
    timelineDuration: 4.45,
  };

  const result = evaluateAiAssistantMessage('What can you do?', state);

  assert(
    result.responseText ===
      'I can help you organize editing workflows and launch the available skills. Skill 1 currently handles image + audio long-form videos.',
    'CHAT 3: User says "What can you do?"',
    `Response: '${result.responseText}'.`
  );
}

// ===========================================================================
// SECTION 6: REOPENING SKILL 1
// ===========================================================================
console.log('\n--- SECTION 6: Reopening Skill 1 ---');

// Reopen when closed
{
  const tracker = { opened: false };
  const state: AiAssistantState = {
    isSkill1Open: false,
    clips: mockClips,
    mediaList: mockMediaList,
    timelineDuration: 4.45,
  };

  const result = evaluateAiAssistantMessage('Sorry please open it again.', state, {
    onOpenSkill1: () => {
      tracker.opened = true;
    },
  });

  assert(
    tracker.opened === true && result.actionExecuted === 'OPEN_SKILL_1',
    'REOPEN 1: Reopen when closed',
    `Response: '${result.responseText}'.`
  );
}

// Already open
{
  const tracker = { opened: false };
  const state: AiAssistantState = {
    isSkill1Open: true,
    clips: mockClips,
    mediaList: mockMediaList,
    timelineDuration: 4.45,
  };

  const result = evaluateAiAssistantMessage('Open Skill 1 again.', state, {
    onOpenSkill1: () => {
      tracker.opened = true;
    },
  });

  assert(
    tracker.opened === false && result.responseText.includes('already open'),
    'REOPEN 2: Does not duplicate when already open',
    `Response: '${result.responseText}'.`
  );
}

// ===========================================================================
// SECTION 7: CLEAR TIMELINE (EXPLICIT USER REQUEST & CONFIRMATION)
// ===========================================================================
console.log('\n--- SECTION 7: Clear Timeline Functionality ---');

// 7A: Direct question: "Can the AI Assistant clear the current timeline when I explicitly ask it to, without deleting the original media files and without modifying Skill 1?"
{
  const state: AiAssistantState = {
    isSkill1Open: false,
    clips: mockClips,
    mediaList: mockMediaList,
    timelineDuration: 4.45,
  };

  const result = evaluateAiAssistantMessage(
    'Can the AI Assistant clear the current timeline when I explicitly ask it to, without deleting the original media files and without modifying Skill 1?',
    state
  );

  const confirmsAbility =
    result.responseText.includes('Yes, absolutely!') &&
    result.responseText.includes('original media files completely safe');
  const asksConfirmation = result.isClearPrompt === true && result.setPendingClearConfirmation === true;

  assert(
    confirmsAbility && asksConfirmation,
    'CLEAR 1: Direct question about clearing timeline',
    `Response: '${result.responseText}'.`
  );
}

// 7B: Explicit command: "Clear the timeline" -> asks confirmation first
{
  const state: AiAssistantState = {
    isSkill1Open: false,
    clips: mockClips,
    mediaList: mockMediaList,
    timelineDuration: 4.45,
  };

  const result = evaluateAiAssistantMessage('Clear the timeline', state);

  const asksConfirmation =
    result.responseText.includes('Would you like me to clear the current timeline?') &&
    result.responseText.includes('original media files will stay safe');
  const setsPendingClear = result.setPendingClearConfirmation === true;

  assert(
    asksConfirmation && setsPendingClear,
    'CLEAR 2: Explicit command asks confirmation first',
    `Response: '${result.responseText}'.`
  );
}

// 7C: User confirms "Yes" -> executes onClearTimeline, preserves media files
{
  const tracker = { timelineCleared: false };
  const state: AiAssistantState = {
    isSkill1Open: false,
    clips: mockClips,
    mediaList: mockMediaList, // 16 items
    timelineDuration: 4.45,
    pendingClearConfirmation: true,
    previousAssistantMessage:
      'Would you like me to clear the current timeline? All clips will be removed from the timeline, but your original media files will stay safe in the library.',
  };

  const result = evaluateAiAssistantMessage('Yes', state, {
    onClearTimeline: () => {
      tracker.timelineCleared = true;
    },
  });

  const executed = tracker.timelineCleared === true && result.actionExecuted === 'CLEAR_TIMELINE';
  const confirmationText =
    result.responseText.includes('The timeline has been cleared') &&
    result.responseText.includes('media library files remain safe');

  assert(
    executed && confirmationText,
    'CLEAR 3: User confirms "Yes" -> executes onClearTimeline',
    `Cleared: ${tracker.timelineCleared}. Response: '${result.responseText}'.`
  );
}

// 7D: User cancels ("No" / "Cancel") -> timeline untouched
{
  const tracker = { timelineCleared: false };
  const state: AiAssistantState = {
    isSkill1Open: false,
    clips: mockClips,
    mediaList: mockMediaList,
    timelineDuration: 4.45,
    pendingClearConfirmation: true,
    previousAssistantMessage:
      'Would you like me to clear the current timeline? All clips will be removed from the timeline, but your original media files will stay safe in the library.',
  };

  const result = evaluateAiAssistantMessage('Cancel', state, {
    onClearTimeline: () => {
      tracker.timelineCleared = true;
    },
  });

  assert(
    tracker.timelineCleared === false && result.responseText.includes('Cancelled'),
    'CLEAR 4: User cancels clear operation',
    `Cleared: ${tracker.timelineCleared}. Response: '${result.responseText}'.`
  );
}

// ===========================================================================
// SECTION 7B: CLEAR ALL ASSETS (FROM USER SCREENSHOT)
// ===========================================================================
console.log('\n--- SECTION 7B: Clear All Assets Functionality ---');

// 7B-1: Exact prompt from user screenshot: "Clear all assets"
{
  const state: AiAssistantState = {
    isSkill1Open: false,
    clips: [],
    mediaList: mockMediaList, // 16 items
    timelineDuration: 0,
    previousAssistantMessage: 'The timeline has been cleared. Your media library files remain safe.',
    previousUserMessage: 'Yes',
  };

  const result = evaluateAiAssistantMessage('Clear all assets', state);

  const asksConfirmation =
    result.responseText.includes('Would you like me to clear all assets from the media library?') &&
    result.responseText.includes('16 item(s)');
  const setsPending = result.isClearMediaPrompt === true && result.setPendingClearMediaConfirmation === true;

  assert(
    asksConfirmation && setsPending,
    'CLEAR ASSETS 1: User types "Clear all assets" after clearing timeline',
    `Response: '${result.responseText}'.`
  );
}

// 7B-2: User confirms "Yes" to clear all assets
{
  const tracker = { mediaCleared: false };
  const state: AiAssistantState = {
    isSkill1Open: false,
    clips: [],
    mediaList: mockMediaList,
    timelineDuration: 0,
    pendingClearMediaConfirmation: true,
    previousAssistantMessage:
      'Would you like me to clear all assets from the media library? This will remove all 16 item(s) from your media library.',
    previousUserMessage: 'Clear all assets',
  };

  const result = evaluateAiAssistantMessage('Yes', state, {
    onClearMedia: () => {
      tracker.mediaCleared = true;
    },
  });

  const executed = tracker.mediaCleared === true && result.actionExecuted === 'CLEAR_MEDIA';
  const confirmationText = result.responseText.includes('All assets have been cleared from the media library.');

  assert(
    executed && confirmationText,
    'CLEAR ASSETS 2: User confirms "Yes" -> executes onClearMedia',
    `Cleared: ${tracker.mediaCleared}. Response: '${result.responseText}'.`
  );
}

// 7B-3: User cancels clear assets
{
  const tracker = { mediaCleared: false };
  const state: AiAssistantState = {
    isSkill1Open: false,
    clips: [],
    mediaList: mockMediaList,
    timelineDuration: 0,
    pendingClearMediaConfirmation: true,
    previousAssistantMessage:
      'Would you like me to clear all assets from the media library? This will remove all 16 item(s) from your media library.',
    previousUserMessage: 'Clear all assets',
  };

  const result = evaluateAiAssistantMessage('Cancel', state, {
    onClearMedia: () => {
      tracker.mediaCleared = true;
    },
  });

  assert(
    tracker.mediaCleared === false && result.responseText.includes('Cancelled'),
    'CLEAR ASSETS 3: User cancels clear assets operation',
    `Cleared: ${tracker.mediaCleared}. Response: '${result.responseText}'.`
  );
}

// 7B-4: Media library already empty
{
  const state: AiAssistantState = {
    isSkill1Open: false,
    clips: [],
    mediaList: [],
    timelineDuration: 0,
  };

  const result = evaluateAiAssistantMessage('Clear all assets', state);

  assert(
    result.responseText.includes('already empty'),
    'CLEAR ASSETS 4: Media library already empty',
    `Response: '${result.responseText}'.`
  );
}

// ===========================================================================
// SECTION 8: EXPORT VIDEO (EXISTING FUNCTION & SETTINGS CHOICE)
// ===========================================================================
console.log('\n--- SECTION 8: Export Video Functionality ---');

// 8A: Direct question: "Can the AI Assistant trigger the existing Export Video function when I explicitly tell it to export the current timeline, without creating a new export engine or modifying the existing export system?"
{
  const state: AiAssistantState = {
    isSkill1Open: false,
    clips: mockClips,
    mediaList: mockMediaList,
    timelineDuration: 4.45,
    settings: {
      name: 'My Project',
      fps: 30,
      aspectRatio: '16:9',
      resolution: { width: 1920, height: 1080 },
      sampleRate: 48000,
    },
  };

  const result = evaluateAiAssistantMessage(
    'Can the AI Assistant trigger the existing Export Video function when I explicitly tell it to export the current timeline, without creating a new export engine or modifying the existing export system?',
    state
  );

  const confirmsExport =
    result.responseText.includes('Yes, definitely!') &&
    result.responseText.includes('existing Export Video dialog') &&
    result.responseText.includes('1920x1080 MP4, 30fps');
  const asksConfirmation = result.isExportPrompt === true && result.setPendingExportConfirmation === true;

  assert(
    confirmsExport && asksConfirmation,
    'EXPORT 1: Direct question about triggering existing export',
    `Response: '${result.responseText}'.`
  );
}

// 8B: Explicit command: "Export the video" -> asks confirmation and checks settings first
{
  const state: AiAssistantState = {
    isSkill1Open: false,
    clips: mockClips,
    mediaList: mockMediaList,
    timelineDuration: 4.45,
    settings: {
      name: 'My Project',
      fps: 30,
      aspectRatio: '16:9',
      resolution: { width: 1920, height: 1080 },
      sampleRate: 48000,
    },
  };

  const result = evaluateAiAssistantMessage('Export the video', state);

  const asksSettingsConfirmation =
    result.responseText.includes('Would you like to export the current timeline') &&
    result.responseText.includes('1920x1080 MP4, 30fps');
  const setsPendingExport = result.setPendingExportConfirmation === true;

  assert(
    asksSettingsConfirmation && setsPendingExport,
    'EXPORT 2: Explicit command asks confirmation with project settings',
    `Response: '${result.responseText}'.`
  );
}

// 8C: User confirms "Yes" -> executes onOpenExport, opening existing Export dialog
{
  const tracker = { exportOpened: false };
  const state: AiAssistantState = {
    isSkill1Open: false,
    clips: mockClips,
    mediaList: mockMediaList,
    timelineDuration: 4.45,
    settings: {
      name: 'My Project',
      fps: 30,
      aspectRatio: '16:9',
      resolution: { width: 1920, height: 1080 },
      sampleRate: 48000,
    },
    pendingExportConfirmation: true,
    previousAssistantMessage:
      'Would you like to export the current timeline with your project settings (1920x1080 MP4, 30fps)? I can open the Export dialog for you to review settings and download.',
  };

  const result = evaluateAiAssistantMessage('Yes', state, {
    onOpenExport: () => {
      tracker.exportOpened = true;
    },
  });

  const executed = tracker.exportOpened === true && result.actionExecuted === 'OPEN_EXPORT';
  const confirmationText = result.responseText.includes('Opening the Export dialog');

  assert(
    executed && confirmationText,
    'EXPORT 3: User confirms "Yes" -> triggers existing onOpenExport',
    `Export opened: ${tracker.exportOpened}. Response: '${result.responseText}'.`
  );
}

// 8D: User cancels ("Not now") -> export remains unopened
{
  const tracker = { exportOpened: false };
  const state: AiAssistantState = {
    isSkill1Open: false,
    clips: mockClips,
    mediaList: mockMediaList,
    timelineDuration: 4.45,
    pendingExportConfirmation: true,
    previousAssistantMessage:
      'Would you like to export the current timeline with your project settings (1920x1080 MP4, 30fps)? I can open the Export dialog for you to review settings and download.',
  };

  const result = evaluateAiAssistantMessage('Not now', state, {
    onOpenExport: () => {
      tracker.exportOpened = true;
    },
  });

  assert(
    tracker.exportOpened === false && result.responseText.includes('Export cancelled'),
    'EXPORT 4: User cancels export operation',
    `Export opened: ${tracker.exportOpened}. Response: '${result.responseText}'.`
  );
}

// ===========================================================================
// SECTION 9: DIRECT MATCHING ENGINE & HOW TO USE / WHAT TO SAY
// ===========================================================================
console.log('\n--- SECTION 9: Direct Matching Engine Bring-Out & Queries ---');

// 9A: "What do I say for it to bring out my matching engine"
{
  const tracker = { opened: false };
  const state: AiAssistantState = {
    isSkill1Open: false,
    clips: mockClips,
    mediaList: mockMediaList,
    timelineDuration: 4.45,
  };

  const result = evaluateAiAssistantMessage(
    'How to use. What do I say for it to bring out my matching engine',
    state,
    {
      onOpenSkill1: () => {
        tracker.opened = true;
      },
    }
  );

  assert(
    tracker.opened === true && result.showMatchingWidget === true,
    'MATCHING QUERY 1: User asks "What do I say for it to bring out my matching engine"',
    `Widget: ${result.showMatchingWidget}, Response: '${result.responseText.substring(0, 40)}...'`
  );
}

// 9B: Direct command "bring out my matching engine"
{
  const tracker = { opened: false };
  const state: AiAssistantState = {
    isSkill1Open: false,
    clips: mockClips,
    mediaList: mockMediaList,
    timelineDuration: 4.45,
  };

  const result = evaluateAiAssistantMessage(
    'bring out my matching engine',
    state,
    {
      onOpenSkill1: () => {
        tracker.opened = true;
      },
    }
  );

  assert(
    tracker.opened === true && result.showMatchingWidget === true,
    'MATCHING COMMAND 2: Direct command "bring out my matching engine"',
    `Widget: ${result.showMatchingWidget}, Action: ${result.actionExecuted}`
  );
}

// 9C: Direct command "open matching engine"
{
  const tracker = { opened: false };
  const state: AiAssistantState = {
    isSkill1Open: false,
    clips: mockClips,
    mediaList: mockMediaList,
    timelineDuration: 4.45,
  };

  const result = evaluateAiAssistantMessage(
    'Open matching engine',
    state,
    {
      onOpenSkill1: () => {
        tracker.opened = true;
      },
    }
  );

  assert(
    tracker.opened === true && result.showMatchingWidget === true,
    'MATCHING COMMAND 3: Direct command "Open matching engine"',
    `Widget: ${result.showMatchingWidget}, Action: ${result.actionExecuted}`
  );
}

// ===========================================================================
// SECTION 10: USER SCREENSHOT PROMPT: "Export" & "unable to export"
// ===========================================================================
console.log('\n--- SECTION 10: User Screenshot "Export" Commands ---');

// 10A: Single word "Export" with callbacks -> directly executes onOpenExport
{
  const tracker = { exportOpened: false };
  const state: AiAssistantState = {
    isSkill1Open: false,
    clips: mockClips,
    mediaList: mockMediaList,
    timelineDuration: 4.45,
  };

  const result = evaluateAiAssistantMessage('Export', state, {
    onOpenExport: () => {
      tracker.exportOpened = true;
    },
  });

  assert(
    tracker.exportOpened === true && result.actionExecuted === 'OPEN_EXPORT',
    'EXPORT 5: User types exact word "Export" from screenshot',
    `Export opened: ${tracker.exportOpened}, Action: ${result.actionExecuted}`
  );
}

// 10B: User types "unable to export" -> directly executes onOpenExport and guides user
{
  const tracker = { exportOpened: false };
  const state: AiAssistantState = {
    isSkill1Open: false,
    clips: mockClips,
    mediaList: mockMediaList,
    timelineDuration: 4.45,
  };

  const result = evaluateAiAssistantMessage('The ai is unable to export', state, {
    onOpenExport: () => {
      tracker.exportOpened = true;
    },
  });

  assert(
    tracker.exportOpened === true && result.actionExecuted === 'OPEN_EXPORT',
    'EXPORT 6: User types "The ai is unable to export"',
    `Export opened: ${tracker.exportOpened}, Action: ${result.actionExecuted}`
  );
}

console.log('\n======================================================');
const passedCount = results.filter((r) => r.passed).length;
console.log(`  TOTAL TESTS: ${results.length}  PASSED: ${passedCount}  FAILED: ${results.length - passedCount}`);
console.log('======================================================');
if (passedCount !== results.length) {
  process.exit(1);
}
