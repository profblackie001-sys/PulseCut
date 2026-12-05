import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Sparkles,
  Send,
  Plus,
  Paperclip,
  History,
  Trash2,
  ArrowRight,
  User,
  CheckCircle,
  ChevronLeft,
  MessageSquare,
  Music,
  Volume2,
  Play,
  Pause,
  Zap,
  Film,
  Download,
  Search,
  Mic,
  MicOff,
  Scissors,
  Captions,
  Sliders,
  Layers,
  Palette,
  ChevronDown,
  ChevronUp,
  Loader2,
} from 'lucide-react';
import { TimelineClip, TimelineTrack, MediaItem, SrtCue, MatchedBeatData } from '../types';
import { evaluateAiAssistantMessage } from '../utils/aiAssistantEngine';
import {
  StoryAudioAnalysis,
  SfxRecommendation,
  generateElevenLabsSfxFile,
  analyzeFullVideoSfxWithAI,
} from '../utils/sfxRecommendationEngine';
import { CustomSfxItem, getCustomSfxBlobUrl } from '../utils/customSfxStorage';
import { InlineMatchingWidget } from './InlineMatchingWidget';
import { InlineRecapWidget } from './InlineRecapWidget';
import { Skill2Panel } from './Skill2Panel';
import { AiMatchingWorkerReturn } from '../hooks/useAiMatchingWorker';

export interface ChatAttachment {
  id: string;
  name: string;
  size: string;
  type: string;
}

export interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: number;
  attachments?: ChatAttachment[];
  isSkill1Prompt?: boolean;
  isClearPrompt?: boolean;
  isClearMediaPrompt?: boolean;
  isExportPrompt?: boolean;
  widget?: 'MATCHING_ENGINE' | 'RECAP_ENGINE';
  audioRecommendations?: StoryAudioAnalysis;
  failedSfxCues?: SfxRecommendation[];
  actionTag?: string;
  actionApplied?: boolean;
}

const ACTION_TAG_LABELS: Record<string, string> = {
  music: 'Apply · Add Music + Auto-Ducking',
  sfx_full_video: 'Apply · Generate & Place Full-Video SFX',
  sfx_volume_up: 'Apply · Increase SFX Volume (+35%)',
  sfx_volume_down: 'Apply · Lower SFX Volume (-25%)',
  voice_volume_up: 'Apply · Boost Voiceover Volume',
  voice_volume_down: 'Apply · Lower Voiceover Volume',
  remove_pauses: 'Apply · Remove Pauses & Ripple-Cut',
  captions: 'Apply · Add / Cycle Timed Captions',
  clean_audio: 'Apply · Clean Up Audio (Denoise + EQ)',
  brolls: 'Apply · Add B-Roll Cutaways',
  color: 'Apply · Apply Cinema Color Boost',
  ken_burns: 'Apply · Apply Ken Burns Auto-Motion',
  clear_sfx: 'Apply · Clear SFX Track',
  clear_bgm: 'Apply · Remove Background Music',
  skill1: 'Apply · Open Skill 1 Assembler',
  export: 'Apply · Open Export Video',
};

function parseReplyAndActionTag(rawReply: string): {
  cleanText: string;
  actionTag?: string;
} {
  const match = rawReply.match(/\[ACTION:([a-z0-9_]+)\]/i);
  const actionTag = match ? match[1].toLowerCase() : undefined;
  const cleanText = rawReply.replace(/\s*\[ACTION:[a-z0-9_]+\]\s*/gi, '').trim();
  return { cleanText, actionTag };
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
  pendingSkill1Confirmation?: boolean;
  pendingClearConfirmation?: boolean;
  pendingClearMediaConfirmation?: boolean;
  pendingExportConfirmation?: boolean;
}

export interface AiAssistantDrawerProps {
  isOpen: boolean;
  onClose: () => void;

  // Matching Engine Worker
  worker?: AiMatchingWorkerReturn;

  // Skill 1 Actions & State
  isSkill1Open?: boolean;
  onOpenSkill1?: () => void;
  onCloseSkill1?: () => void;

  // App Actions: Clear Timeline, Clear Media & Export, Playback
  onClearTimeline?: () => void;
  onClearMedia?: () => void;
  onOpenExport?: () => void;
  onTogglePlayback?: (play?: boolean) => void;
  settings?: import('../types').ProjectSettings;

  // Real Application & Timeline State
  clips: TimelineClip[];
  tracks: TimelineTrack[];
  mediaList: MediaItem[];
  timelineDuration: number;

  // Real Skill 1 / Engine State
  selectedAudio?: { name: string; duration: number } | MediaItem | null;
  srtCues?: SrtCue[];
  rawSrtText?: string;
  scriptText?: string;
  scriptBeats?: Array<{ id?: string; text: string }>;
  extractedImages?: MediaItem[];
  isMatching?: boolean;
  matchedBeatsData?: MatchedBeatData[];

  // Post-Production Operations on Existing Timeline
  onUpdateClip?: (clipId: string, updates: Partial<TimelineClip>) => void;
  onSelectClip?: (clipId: string) => void;
  onSeek?: (time: number) => void;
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
  onAddSingleRecommendedSfx?: (
    rec: SfxRecommendation,
    saved?: CustomSfxItem,
    skipHistory?: boolean
  ) => void;
  onSaveCustomSfx?: (file: File, categoryHint?: CustomSfxItem['category']) => Promise<CustomSfxItem>;
  customSfxList?: CustomSfxItem[];
  onAssembleRecapTimeline?: (clips: TimelineClip[], srtCues: SrtCue[], newMediaItem?: MediaItem) => void;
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
  onSaveUploadedFile?: (file: File) => Promise<MediaItem | null>;
  onApplySkill2Timeline?: (clips: TimelineClip[], srtCues: SrtCue[]) => void;
  onUndoTimeline?: () => void;
  canUndoTimeline?: boolean;
  initialPrompt?: string | null;
  onClearInitialPrompt?: () => void;
}

const STORAGE_KEY = 'ai_assistant_conversations_v3';
const ACTIVE_CONV_KEY = 'ai_assistant_active_conv_id_v3';

const INITIAL_MESSAGE: ChatMessage = {
  id: 'msg-welcome',
  sender: 'assistant',
  text: "Hello! I’m your AI Co-Editor. Use the Command Hub & One-Click Action Cards below, drop your assets into the Embedded Assembler, or tell me what edit to perform!",
  timestamp: Date.now(),
};

function createNewConversation(): Conversation {
  return {
    id: `conv-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    title: 'New Conversation',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    messages: [INITIAL_MESSAGE],
    pendingSkill1Confirmation: false,
    pendingClearConfirmation: false,
    pendingClearMediaConfirmation: false,
    pendingExportConfirmation: false,
  };
}

export const AiAssistantDrawer: React.FC<AiAssistantDrawerProps> = ({
  isOpen,
  onClose,
  worker,
  isSkill1Open,
  onOpenSkill1,
  onClearTimeline,
  onClearMedia,
  onOpenExport,
  onTogglePlayback,
  settings,
  clips,
  mediaList,
  timelineDuration,
  selectedAudio,
  srtCues = [],
  rawSrtText = '',
  scriptText = '',
  scriptBeats = [],
  onUpdateClip,
  onSelectClip,
  onSeek,
  onApplyBatchKenBurns,
  onResetAllMotion,
  onAddBgmTrack,
  onAddSwooshesToCuts,
  onAddSpecificSfx,
  onApplyAllAudioRecommendations,
  onAddSingleRecommendedSfx,
  onSaveCustomSfx,
  customSfxList = [],
  onAssembleRecapTimeline,
  onRemovePauses,
  onAddOrCycleCaptions,
  onCleanUpAudio,
  onAddBRolls,
  onApplyColorCorrection,
  onAdjustTrackVolume,
  onRemoveTrackClips,
  onSaveUploadedFile,
  onApplySkill2Timeline,
  onUndoTimeline,
  canUndoTimeline = false,
  initialPrompt,
  onClearInitialPrompt,
}) => {
  const [isSkill2Open, setIsSkill2Open] = useState(false);
  const [previewingAudioRecId, setPreviewingAudioRecId] = useState<string | null>(null);
  const audioRecPlayerRef = useRef<HTMLAudioElement | null>(null);
  const [generatingSfxIds, setGeneratingSfxIds] = useState<Record<string, boolean>>({});
  const [generatedSfxUrls, setGeneratedSfxUrls] = useState<Record<string, string>>({});
  const [isGeneratingAllSfx, setIsGeneratingAllSfx] = useState(false);
  const [sfxBatchProgress, setSfxBatchProgress] = useState<{
    messageId: string;
    placed: number;
    total: number;
    currentLabel: string;
    phase: 'spotting' | 'generating' | 'recovering';
  } | null>(null);
  const [sfxCoveragePct, setSfxCoveragePct] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('ai_sfx_coverage_pct_v1');
      if (saved) {
        const parsed = Number(saved);
        if (parsed === 100 || parsed === 70 || parsed === 50) return parsed;
      }
    } catch {}
    return 100;
  });
  const [elevenLabsNotice, setElevenLabsNotice] = useState<string | null>(null);
  const [expandedSfxCardMsgIds, setExpandedSfxCardMsgIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    try {
      localStorage.setItem('ai_sfx_coverage_pct_v1', String(sfxCoveragePct));
    } catch {}
  }, [sfxCoveragePct]);

  // Resolve a live audio URL for an SFX recommendation (survives browser reloads via customSfxList / mediaList)
  const resolveLiveSfxAsset = (
    sfx: SfxRecommendation
  ): { url?: string; savedItem?: CustomSfxItem; binUrl?: string } => {
    if (generatedSfxUrls[sfx.id]) {
      return { url: generatedSfxUrls[sfx.id] };
    }
    const norm = (v?: string) => (v || '').replace(/^⚡\s*/, '').replace(/\s*\(Custom\)\s*$/i, '').trim().toLowerCase();
    const targetName = norm(sfx.sfxName);
    const savedItem =
      (sfx.customSfxId && customSfxList.find((c) => c.id === sfx.customSfxId)) ||
      customSfxList.find((c) => norm(c.name) === targetName);
    if (savedItem) {
      return { url: getCustomSfxBlobUrl(savedItem), savedItem };
    }
    const matchedBin =
      (sfx.matchedAssetName &&
        mediaList.find((m) => m.type === 'audio' && m.name === sfx.matchedAssetName)) ||
      mediaList.find((m) => m.type === 'audio' && norm(m.name) === targetName);
    if (matchedBin?.url) {
      return { binUrl: matchedBin.url };
    }
    // Non-blob persisted URLs (e.g. data: URLs) remain valid across reloads
    if (sfx.generatedAudioUrl && !sfx.generatedAudioUrl.startsWith('blob:')) {
      return { url: sfx.generatedAudioUrl };
    }
    return {};
  };

  // Command & Search Hub state
  const [hubSearchQuery, setHubSearchQuery] = useState('');
  const [activeContextChip, setActiveContextChip] = useState<
    'all' | 'captions' | 'export' | 'stocks' | 'macros'
  >('all');
  const [showActionHub, setShowActionHub] = useState(true);

  // Voice / AI Prompt Mic state
  const [isListeningVoice, setIsListeningVoice] = useState(false);
  const [voiceStatusNotice, setVoiceStatusNotice] = useState<string | null>(null);
  const speechRecognitionRef = useRef<any>(null);

  useEffect(() => {
    return () => {
      if (audioRecPlayerRef.current) {
        audioRecPlayerRef.current.pause();
        audioRecPlayerRef.current = null;
      }
    };
  }, []);

  const handleToggleRecPreview = (id: string, generateUrl: () => string) => {
    if (previewingAudioRecId === id) {
      if (audioRecPlayerRef.current) {
        audioRecPlayerRef.current.pause();
        audioRecPlayerRef.current = null;
      }
      setPreviewingAudioRecId(null);
      return;
    }

    if (audioRecPlayerRef.current) {
      audioRecPlayerRef.current.pause();
      audioRecPlayerRef.current = null;
    }

    try {
      const url = generateUrl();
      const audio = new Audio(url);
      audio.volume = 0.65;
      audio.onended = () => setPreviewingAudioRecId(null);
      audio.play().catch(() => {});
      audioRecPlayerRef.current = audio;
      setPreviewingAudioRecId(id);
    } catch {
      setPreviewingAudioRecId(null);
    }
  };

  // Load conversations from localStorage or initialize (strip dead previous-session blob: URLs)
  const [conversations, setConversations] = useState<Conversation[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((conv: Conversation) => ({
            ...conv,
            messages: (conv.messages || []).map((msg) => {
              if (!msg.audioRecommendations) return msg;
              return {
                ...msg,
                audioRecommendations: {
                  ...msg.audioRecommendations,
                  recommendedSfx: (msg.audioRecommendations.recommendedSfx || []).map((rec) => ({
                    ...rec,
                    generatedAudioUrl:
                      rec.generatedAudioUrl && !rec.generatedAudioUrl.startsWith('blob:')
                        ? rec.generatedAudioUrl
                        : undefined,
                    matchedAssetUrl:
                      rec.matchedAssetUrl && !rec.matchedAssetUrl.startsWith('blob:')
                        ? rec.matchedAssetUrl
                        : undefined,
                  })),
                },
              };
            }),
          }));
        }
      }
    } catch {
      // ignore
    }
    return [createNewConversation()];
  });

  const [activeConvId, setActiveConvId] = useState<string>(() => {
    try {
      const savedActive = localStorage.getItem(ACTIVE_CONV_KEY);
      if (savedActive) return savedActive;
    } catch {
      // ignore
    }
    return conversations[0]?.id || '';
  });

  const [inputText, setInputText] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<ChatAttachment[]>([]);
  const [showHistoryPanel, setShowHistoryPanel] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Active conversation object
  const activeConversation =
    conversations.find((c) => c.id === activeConvId) || conversations[0] || createNewConversation();

  const latestChatRef = useRef<{ conversations: Conversation[]; activeConvId: string }>({
    conversations,
    activeConvId,
  });
  latestChatRef.current = { conversations, activeConvId };

  // Save compact chat snapshot to localStorage (debounced to prevent 50+ JSON.stringify storms during batch SFX + pagehide flush)
  const persistChatSnapshotNow = useRef<() => void>(() => {});
  persistChatSnapshotNow.current = () => {
    try {
      const { conversations: convs, activeConvId: activeId } = latestChatRef.current;
      const compactConvs = convs.slice(0, 8).map((c) => ({
        ...c,
        messages: (c.messages || []).slice(-35).map((m) => {
          if (!m.audioRecommendations && !m.failedSfxCues) return m;
          const stripRec = (rec: SfxRecommendation): SfxRecommendation => ({
            ...rec,
            waveformPeaks: undefined,
            generatedAudioUrl:
              rec.generatedAudioUrl && !rec.generatedAudioUrl.startsWith('blob:')
                ? rec.generatedAudioUrl
                : undefined,
            matchedAssetUrl:
              rec.matchedAssetUrl && !rec.matchedAssetUrl.startsWith('blob:')
                ? rec.matchedAssetUrl
                : undefined,
          });
          return {
            ...m,
            audioRecommendations: m.audioRecommendations
              ? {
                  ...m.audioRecommendations,
                  recommendedSfx: (m.audioRecommendations.recommendedSfx || []).map(stripRec),
                }
              : undefined,
            failedSfxCues: m.failedSfxCues ? m.failedSfxCues.slice(0, 50).map(stripRec) : undefined,
          };
        }),
      }));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(compactConvs));
      if (activeId) {
        localStorage.setItem(ACTIVE_CONV_KEY, activeId);
      }
    } catch {
      // ignore quota errors
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      persistChatSnapshotNow.current();
    }, 500);
    return () => clearTimeout(timer);
  }, [conversations, activeConvId]);

  useEffect(() => {
    const flushChat = () => persistChatSnapshotNow.current();
    const onVis = () => {
      if (document.visibilityState === 'hidden') flushChat();
    };
    window.addEventListener('pagehide', flushChat);
    window.addEventListener('beforeunload', flushChat);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('pagehide', flushChat);
      window.removeEventListener('beforeunload', flushChat);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  // Scroll to bottom
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
        inputRef.current?.focus();
      }, 100);
    }
  }, [isOpen, activeConversation.messages.length, showHistoryPanel]);

  // Create New Chat handler
  const handleNewChat = () => {
    const newConv = createNewConversation();
    setConversations((prev) => [newConv, ...prev]);
    setActiveConvId(newConv.id);
    setInputText('');
    setPendingAttachments([]);
    setShowHistoryPanel(false);
  };

  const handleSelectConversation = (convId: string) => {
    setActiveConvId(convId);
    setShowHistoryPanel(false);
  };

  const handleDeleteConversation = (e: React.MouseEvent, convId: string) => {
    e.stopPropagation();
    setConversations((prev) => {
      const filtered = prev.filter((c) => c.id !== convId);
      if (filtered.length === 0) {
        const fresh = createNewConversation();
        setActiveConvId(fresh.id);
        return [fresh];
      }
      if (activeConvId === convId) {
        setActiveConvId(filtered[0].id);
      }
      return filtered;
    });
  };

  const handleAttachClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const newAttachments: ChatAttachment[] = Array.from(files).map((f) => ({
      id: `att-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      name: f.name,
      size: `${(f.size / 1024).toFixed(0)} KB`,
      type: f.type || f.name.split('.').pop() || 'file',
    }));

    setPendingAttachments((prev) => [...prev, ...newAttachments]);
    e.target.value = '';
  };

  const removePendingAttachment = (id: string) => {
    setPendingAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  // Perform handoff to Skill 1 (render Matching Engine widget in chat)
  const executeSkill1Handoff = () => {
    onOpenSkill1?.();

    const handoffMsg: ChatMessage = {
      id: `msg-${Date.now()}`,
      sender: 'assistant',
      text: "Here is the Matching Engine. Use the tabs below to configure your script, SRT cues, voice-over, and images:",
      timestamp: Date.now(),
      widget: 'MATCHING_ENGINE',
    };

    setConversations((prev) =>
      prev.map((c) => {
        if (c.id === activeConversation.id) {
          return {
            ...c,
            updatedAt: Date.now(),
            pendingSkill1Confirmation: false,
            messages: [...c.messages, handoffMsg],
          };
        }
        return c;
      })
    );
  };

  // Main message evaluation and response engine based on REAL application state
  const handleSendMessage = (customText?: string) => {
    const rawText = customText !== undefined ? customText : inputText;
    const textToSend = rawText.trim();
    if (!textToSend && pendingAttachments.length === 0) return;

    const userMsg: ChatMessage = {
      id: `msg-u-${Date.now()}`,
      sender: 'user',
      text: textToSend,
      timestamp: Date.now(),
      attachments: pendingAttachments.length > 0 ? [...pendingAttachments] : undefined,
    };

    setInputText('');
    setPendingAttachments([]);

    const isFirstUserMsg = activeConversation.messages.filter((m) => m.sender === 'user').length === 0;
    const newTitle = isFirstUserMsg
      ? textToSend.length > 32
        ? `${textToSend.substring(0, 30)}...`
        : textToSend
      : activeConversation.title;

    // Conversational context from active conversation history
    const assistantMessages = activeConversation.messages.filter((m) => m.sender === 'assistant');
    const previousAssistantMessage =
      assistantMessages.length > 0 ? assistantMessages[assistantMessages.length - 1].text : undefined;

    const userMessages = activeConversation.messages.filter((m) => m.sender === 'user');
    const previousUserMessage =
      userMessages.length > 0 ? userMessages[userMessages.length - 1].text : undefined;

    // Evaluate message intent and state
    const evalResult = evaluateAiAssistantMessage(
      textToSend,
      {
        isSkill1Open: isSkill1Open ?? false,
        clips,
        mediaList,
        timelineDuration,
        settings,
        selectedAudio: worker?.selectedAudio || selectedAudio,
        srtCues: worker?.srtCues || srtCues,
        rawSrtText: worker?.rawSrtText || rawSrtText,
        scriptText: worker?.scriptText || scriptText,
        scriptBeats: worker?.scriptBeats || scriptBeats,
        sfxCoveragePct,
        pendingSkill1Confirmation: activeConversation.pendingSkill1Confirmation,
        pendingClearConfirmation: activeConversation.pendingClearConfirmation,
        pendingClearMediaConfirmation: activeConversation.pendingClearMediaConfirmation,
        pendingExportConfirmation: activeConversation.pendingExportConfirmation,
        previousAssistantMessage,
        previousUserMessage,
      },
      {
        onOpenSkill1,
        onClearTimeline,
        onClearMedia,
        onOpenExport,
        onUpdateClip,
        onSelectClip,
        onSeek,
        onTogglePlayback,
        onBuildTimeline: worker?.startAutoSync || worker?.runBuildTimeline,
        onApplyBatchKenBurns,
        onResetAllMotion,
        onAddBgmTrack,
        onAddSwooshesToCuts,
        onAddSpecificSfx,
        onApplyAllAudioRecommendations,
        onRemovePauses,
        onAddOrCycleCaptions,
        onCleanUpAudio,
        onAddBRolls,
        onApplyColorCorrection,
        onAdjustTrackVolume,
        onRemoveTrackClips,
      }
    );

    const assistantMsgId = `msg-a-${Date.now() + 1}`;
    const assistantMsg: ChatMessage = {
      id: assistantMsgId,
      sender: 'assistant',
      text: evalResult.isFallbackResponse ? 'Thinking...' : evalResult.responseText,
      timestamp: Date.now() + 1,
      isSkill1Prompt: evalResult.isSkill1Prompt,
      isClearPrompt: evalResult.isClearPrompt,
      isClearMediaPrompt: evalResult.isClearMediaPrompt,
      isExportPrompt: evalResult.isExportPrompt,
      widget: evalResult.showRecapWidget
        ? 'RECAP_ENGINE'
        : evalResult.showMatchingWidget
        ? 'MATCHING_ENGINE'
        : undefined,
      audioRecommendations: evalResult.audioRecommendations,
    };

    const targetConvId = activeConversation.id;

    setConversations((prev) =>
      prev.map((c) => {
        if (c.id === targetConvId) {
          const nextSkill1Pending =
            evalResult.setPendingConfirmation !== undefined
              ? evalResult.setPendingConfirmation
              : evalResult.actionExecuted === 'OPEN_SKILL_1'
              ? false
              : c.pendingSkill1Confirmation;

          const nextClearPending =
            evalResult.setPendingClearConfirmation !== undefined
              ? evalResult.setPendingClearConfirmation
              : evalResult.actionExecuted === 'CLEAR_TIMELINE'
              ? false
              : c.pendingClearConfirmation;

          const nextClearMediaPending =
            evalResult.setPendingClearMediaConfirmation !== undefined
              ? evalResult.setPendingClearMediaConfirmation
              : evalResult.actionExecuted === 'CLEAR_MEDIA'
              ? false
              : c.pendingClearMediaConfirmation;

          const nextExportPending =
            evalResult.setPendingExportConfirmation !== undefined
              ? evalResult.setPendingExportConfirmation
              : evalResult.actionExecuted === 'OPEN_EXPORT'
              ? false
              : c.pendingExportConfirmation;

          return {
            ...c,
            title: newTitle,
            updatedAt: Date.now(),
            pendingSkill1Confirmation: nextSkill1Pending,
            pendingClearConfirmation: nextClearPending,
            pendingClearMediaConfirmation: nextClearMediaPending,
            pendingExportConfirmation: nextExportPending,
            messages: [...c.messages, userMsg, assistantMsg],
          };
        }
        return c;
      })
    );

    // If the message wasn't matched by local instant rules, route to the fast Co-Editor (/api/ai/chat)
    // using the compact 6-line status card, 12-message sliding window, and [ACTION:...] tag extraction!
    if (evalResult.isFallbackResponse) {
      (async () => {
        try {
          const sfxClips = clips.filter((c) => c.trackId === 'track-audio-sfx');
          const voiceClips = clips.filter((c) => c.trackId === 'track-audio-voice');
          const bgmClips = clips.filter((c) => c.trackId === 'track-audio-bgm');
          const videoClips = clips
            .filter((c) => c.trackId === 'track-video')
            .sort((a, b) => a.startTime - b.startTime);

          const voiceoverDuration = voiceClips.reduce((acc, c) => acc + c.duration, 0);
          const avgSfxVolPct =
            sfxClips.length > 0
              ? Math.round(
                  (sfxClips.reduce((acc, c) => acc + (c.audioProps?.volume ?? 0.75), 0) /
                    sfxClips.length) *
                    100
                )
              : 75;

          const hasMusic = bgmClips.length > 0;
          const hasSfx = sfxClips.length > 0;

          // Cap script beats / scene labels at 40 short lines (no raw dump)
          const rawBeatsSource =
            (worker?.srtCues && worker.srtCues.length > 0
              ? worker.srtCues.slice(0, 40).map((c) => `[${c.start.toFixed(1)}s] ${c.text.slice(0, 60)}`)
              : videoClips
                  .slice(0, 40)
                  .map((vc) => `[${vc.startTime.toFixed(1)}s] ${(vc.scriptText || vc.name).slice(0, 60)}`)) ||
            [];

          // Compact 6-line status card
          const statusCardLines = [
            `• Total duration: ${timelineDuration.toFixed(1)}s`,
            `• Clip count: ${videoClips.length} visual clips`,
            `• Voiceover duration: ${voiceoverDuration.toFixed(1)}s`,
            `• Audio tracks: hasMusic: ${hasMusic ? 'yes' : 'no'}, hasSfx: ${
              hasSfx ? `yes (${sfxClips.length} clips, volume: ${avgSfxVolPct}%)` : 'no'
            }`,
            `• Script beats (${rawBeatsSource.length} capped at 40): ${
              rawBeatsSource.length > 0 ? rawBeatsSource.join(' | ') : 'none'
            }`,
          ];
          const statusCard = statusCardLines.join('\n');

          // Sliding 12-message window
          const recentHistory = [...activeConversation.messages, userMsg]
            .slice(-12)
            .map((m) => ({
              role: m.sender,
              text: m.text.slice(0, 280),
            }));

          const resp = await fetch('/api/ai/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              message: textToSend,
              statusCard,
              stats: {
                totalDuration: timelineDuration,
                visualClips: videoClips.length,
                voiceoverDuration,
                hasMusic,
                hasSfx,
                sfxClipCount: sfxClips.length,
                sfxVolumePct: avgSfxVolPct,
                scriptBeats: rawBeatsSource,
              },
              recentHistory,
            }),
          });

          let rawReply = evalResult.responseText;
          if (resp.ok) {
            const data = await resp.json();
            if (data.reply) {
              rawReply = String(data.reply);
            }
          }

          const { cleanText, actionTag } = parseReplyAndActionTag(rawReply);

          setConversations((prev) =>
            prev.map((c) => {
              if (c.id !== targetConvId) return c;
              return {
                ...c,
                updatedAt: Date.now(),
                messages: c.messages.map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, text: cleanText, actionTag, actionApplied: false }
                    : m
                ),
              };
            })
          );
        } catch {
          setConversations((prev) =>
            prev.map((c) => {
              if (c.id !== targetConvId) return c;
              return {
                ...c,
                updatedAt: Date.now(),
                messages: c.messages.map((m) =>
                  m.id === assistantMsgId ? { ...m, text: evalResult.responseText } : m
                ),
              };
            })
          );
        }
      })();
    }

    // If the user issued a direct scene-targeted SFX command (e.g. "Add running sound effects on scene 2"),
    // automatically use Assets Bin or generate on-the-fly via ElevenLabs and place it onto track-audio-sfx!
    if (evalResult.directSfxRequest) {
      const { recommendation, targetSceneLabel } = evalResult.directSfxRequest;
      const mins = Math.floor(recommendation.timestamp / 60);
      const secs = (recommendation.timestamp % 60).toFixed(1).padStart(4, '0');
      const timeStr = `${mins}:${secs}`;

      if (recommendation.matchedAssetUrl) {
        onAddSingleRecommendedSfx?.({
          ...recommendation,
          generatedAudioUrl: recommendation.matchedAssetUrl,
        });
        onSeek?.(recommendation.timestamp);
      } else {
        (async () => {
          let finalUrl = '';
          let usedElevenLabs = false;
          let savedItem: CustomSfxItem | undefined;
          try {
            const { file, objectUrl } = await generateElevenLabsSfxFile(
              recommendation.elevenLabsPrompt || recommendation.sfxName,
              recommendation.duration,
              recommendation.sfxName
            );
            if (onSaveCustomSfx) {
              savedItem = await onSaveCustomSfx(
                file,
                recommendation.category as CustomSfxItem['category']
              );
              finalUrl = getCustomSfxBlobUrl(savedItem);
            } else {
              finalUrl = objectUrl;
            }
            usedElevenLabs = true;
          } catch (err: any) {
            setElevenLabsNotice(
              `${err?.message || 'ElevenLabs generation failed'} — Skipped synthetic fallback.`
            );
          }

          if (usedElevenLabs && finalUrl) {
            onAddSingleRecommendedSfx?.(
              {
                ...recommendation,
                generatedAudioUrl: finalUrl,
                decodedDuration: savedItem?.duration,
                waveformPeaks: savedItem?.waveformPeaks,
              },
              savedItem
            );
            onSeek?.(recommendation.timestamp);
          }

          const updatedText = usedElevenLabs
            ? `Generated **"${recommendation.sfxName}"** via ElevenLabs, saved it to your Assets Bin, and placed it onto your SFX track at **${targetSceneLabel}** (\`${timeStr}\`)!`
            : `Could not generate **"${recommendation.sfxName}"** from ElevenLabs right now — no synthetic fallback audio was placed on your timeline.`;

          setConversations((prev) =>
            prev.map((c) => {
              if (c.id !== targetConvId) return c;
              return {
                ...c,
                updatedAt: Date.now(),
                messages: c.messages.map((m) =>
                  m.id === assistantMsgId ? { ...m, text: updatedText } : m
                ),
              };
            })
          );
        })();
      }
    }

    // If the user asked to add sound effects to the full video / all scenes,
    // automatically scan every cut & subtitle beat with Gemini, generate each SFX via ElevenLabs,
    // recover transient failures automatically, save to Assets Bin, and place onto track-audio-sfx!
    if (evalResult.autoGenerateAndPlaceAllSfx) {
      const activeCoveragePct = evalResult.targetCoveragePct ?? sfxCoveragePct;
      if (evalResult.targetCoveragePct && evalResult.targetCoveragePct !== sfxCoveragePct) {
        setSfxCoveragePct(evalResult.targetCoveragePct);
      }

      (async () => {
        setIsGeneratingAllSfx(true);
        setSfxBatchProgress({
          messageId: assistantMsgId,
          placed: 0,
          total: 1,
          currentLabel: 'Scanning timeline cuts & subtitle beats...',
          phase: 'spotting',
        });

        try {
          // Immediately clear any previously auto-added synthetic BGM beat track and old auto-SFX clips
          if (onApplyAllAudioRecommendations && evalResult.audioRecommendations) {
            onApplyAllAudioRecommendations({
              ...evalResult.audioRecommendations,
              recommendedSfx: [],
            });
          }

          const logLines: string[] = [
            `🔍 **Scanning all cuts & subtitle beats across your full timeline (${activeCoveragePct}% target coverage)...**`,
          ];

          const updateChatBubble = (
            text: string,
            updatedRecs?: StoryAudioAnalysis,
            failedSfxCues?: SfxRecommendation[]
          ) => {
            setConversations((prev) =>
              prev.map((c) => {
                if (c.id !== targetConvId) return c;
                return {
                  ...c,
                  updatedAt: Date.now(),
                  messages: c.messages.map((m) =>
                    m.id === assistantMsgId
                      ? {
                          ...m,
                          text,
                          ...(updatedRecs ? { audioRecommendations: updatedRecs } : {}),
                          ...(failedSfxCues !== undefined ? { failedSfxCues } : {}),
                        }
                      : m
                  ),
                };
              })
            );
          };

          const aiAnalysis = await analyzeFullVideoSfxWithAI({
            srtCues: worker?.srtCues || srtCues,
            rawSrtText: worker?.rawSrtText || rawSrtText,
            scriptText: worker?.scriptText || scriptText,
            scriptBeats: worker?.scriptBeats || scriptBeats,
            clips,
            mediaList,
            totalDuration: timelineDuration,
            targetCoveragePct: activeCoveragePct,
            onProgress: (statusText) => {
              setSfxBatchProgress({
                messageId: assistantMsgId,
                placed: 0,
                total: 1,
                currentLabel: statusText,
                phase: 'spotting',
              });
              updateChatBubble(`🔍 **${statusText}**`);
            },
          });

          if (aiAnalysis.spottingError) {
            setElevenLabsNotice(aiAnalysis.spottingError);
            logLines.push(`⚠️ **${aiAnalysis.spottingError}**`);
          }

          const totalCues = aiAnalysis.recommendedSfx.length;
          if (totalCues === 0) {
            updateChatBubble(logLines.join('\n'), aiAnalysis, []);
            return;
          }

          const statsLabel = aiAnalysis.coverageStats
            ? ` (${aiAnalysis.coverageStats.achievedPct}% of ${aiAnalysis.coverageStats.totalBeats} beats)`
            : '';

          logLines.push(
            `🧩 **Mapped ${totalCues} scene & beat SFX cues${statsLabel}** — generating real ElevenLabs MP3s sequentially...`
          );
          updateChatBubble(logLines.join('\n'), aiAnalysis, []);

          const completedSfxByIndex = new Map<number, SfxRecommendation>();
          const failedQueue: Array<{ globalIdx: number; sfx: SfxRecommendation }> = [];
          let elevenCount = 0;
          let hitAllKeysQuota = false;

          const generateAndPlaceOne = async (
            sfx: SfxRecommendation,
            globalIdx: number,
            isLastOverall: boolean
          ): Promise<{ ok: boolean; isQuotaExhausted?: boolean }> => {
            const resolved = resolveLiveSfxAsset(sfx);
            let finalUrl = resolved.url || resolved.binUrl;
            let savedItem: CustomSfxItem | undefined = resolved.savedItem;

            if (!finalUrl) {
              try {
                const { file, objectUrl } = await generateElevenLabsSfxFile(
                  sfx.elevenLabsPrompt || sfx.sfxName,
                  sfx.duration,
                  sfx.sfxName
                );
                if (onSaveCustomSfx) {
                  savedItem = await onSaveCustomSfx(
                    file,
                    sfx.category as CustomSfxItem['category']
                  );
                  finalUrl = getCustomSfxBlobUrl(savedItem);
                } else {
                  finalUrl = objectUrl;
                }
                setGeneratedSfxUrls((prev) => ({ ...prev, [sfx.id]: finalUrl! }));
                elevenCount++;
                if (!aiAnalysis.spottingError) {
                  setElevenLabsNotice(null);
                }
              } catch (err: any) {
                const mins = Math.floor(sfx.timestamp / 60);
                const secs = (sfx.timestamp % 60).toFixed(1).padStart(4, '0');
                const timeLabel = `${mins}:${secs}`;
                const isQuota = Boolean(err?.isQuotaExhausted);
                if (isQuota) hitAllKeysQuota = true;
                setElevenLabsNotice(
                  `ElevenLabs notice at ${timeLabel}: ${err?.message || 'Rate limit reached'} (no synthetic tone placed).`
                );
                setGeneratingSfxIds((prev) => ({ ...prev, [sfx.id]: false }));
                return { ok: false, isQuotaExhausted: isQuota };
              }
            }

            setGeneratingSfxIds((prev) => ({ ...prev, [sfx.id]: false }));

            if (finalUrl) {
              const readySfx: SfxRecommendation = {
                ...sfx,
                generatedAudioUrl: finalUrl,
                customSfxId: savedItem?.id || sfx.customSfxId,
                decodedDuration: savedItem?.duration ?? sfx.decodedDuration,
                waveformPeaks: savedItem?.waveformPeaks ?? sfx.waveformPeaks,
              };
              completedSfxByIndex.set(globalIdx, {
                ...readySfx,
                waveformPeaks: undefined,
              });
              onAddSingleRecommendedSfx?.(readySfx, savedItem, !isLastOverall);
              return { ok: true };
            }
            return { ok: false };
          };

          for (let globalIdx = 0; globalIdx < totalCues; globalIdx++) {
            const sfx = aiAnalysis.recommendedSfx[globalIdx];
            const mins = Math.floor(sfx.timestamp / 60);
            const secs = (sfx.timestamp % 60).toFixed(1).padStart(4, '0');
            const timeLabel = `${mins}:${secs}`;

            setGeneratingSfxIds((prev) => ({ ...prev, [sfx.id]: true }));
            setSfxBatchProgress({
              messageId: assistantMsgId,
              placed: completedSfxByIndex.size,
              total: totalCues,
              currentLabel: sfx.sfxName,
              phase: 'generating',
            });

            if (globalIdx === 0 || globalIdx % 5 === 0 || globalIdx === totalCues - 1) {
              updateChatBubble(
                [
                  logLines[0],
                  logLines[1],
                  ...(logLines.length > 10
                    ? [`*...placed ${logLines.length - 10} earlier scene cues...*`, ...logLines.slice(-8)]
                    : logLines.slice(2)),
                  `🎙️ **Generating ${globalIdx + 1}/${totalCues} (${completedSfxByIndex.size} placed)** — "${sfx.sfxName}" via ElevenLabs...`,
                ].join('\n'),
                {
                  ...aiAnalysis,
                  recommendedSfx: aiAnalysis.recommendedSfx.map(
                    (item, idx) => completedSfxByIndex.get(idx) || item
                  ),
                }
              );
            }

            const res = await generateAndPlaceOne(sfx, globalIdx, globalIdx === totalCues - 1);
            if (res.ok) {
              logLines.push(
                `✅ **[${timeLabel}] ${sfx.sfxName}** (ElevenLabs MP3) — *${sfx.reason}*`
              );
            } else {
              failedQueue.push({ globalIdx, sfx });
              if (res.isQuotaExhausted) {
                for (let rem = globalIdx + 1; rem < totalCues; rem++) {
                  failedQueue.push({ globalIdx: rem, sfx: aiAnalysis.recommendedSfx[rem] });
                }
                break;
              }
            }

            if (globalIdx < totalCues - 1) {
              await new Promise((r) => setTimeout(r, 160));
            }
          }

          // Automatic recovery retry pass for transient ElevenLabs errors
          const remainingFailedCues: SfxRecommendation[] = [];
          if (failedQueue.length > 0 && !hitAllKeysQuota) {
            for (let rIdx = 0; rIdx < failedQueue.length; rIdx++) {
              const { globalIdx, sfx } = failedQueue[rIdx];
              const mins = Math.floor(sfx.timestamp / 60);
              const secs = (sfx.timestamp % 60).toFixed(1).padStart(4, '0');
              const timeLabel = `${mins}:${secs}`;

              setGeneratingSfxIds((prev) => ({ ...prev, [sfx.id]: true }));
              setSfxBatchProgress({
                messageId: assistantMsgId,
                placed: completedSfxByIndex.size,
                total: totalCues,
                currentLabel: `Retrying ${sfx.sfxName}`,
                phase: 'recovering',
              });

              const res = await generateAndPlaceOne(sfx, globalIdx, rIdx === failedQueue.length - 1);
              if (res.ok) {
                logLines.push(
                  `✅ **[${timeLabel}] ${sfx.sfxName}** (Recovered ElevenLabs MP3)`
                );
              } else {
                remainingFailedCues.push(sfx);
                logLines.push(
                  `⚠️ **[${timeLabel}] ${sfx.sfxName}** — Skipped (waiting on ElevenLabs slot)`
                );
                if (res.isQuotaExhausted) {
                  remainingFailedCues.push(
                    ...failedQueue.slice(rIdx + 1).map((item) => item.sfx)
                  );
                  break;
                }
              }
              if (rIdx < failedQueue.length - 1) {
                await new Promise((r) => setTimeout(r, 650));
              }
            }
          } else if (failedQueue.length > 0) {
            remainingFailedCues.push(...failedQueue.map((item) => item.sfx));
          }

          const placedRealSfx = Array.from(completedSfxByIndex.entries())
            .sort((a, b) => a[0] - b[0])
            .map(([, rec]) => rec);

          const finalAnalysis: StoryAudioAnalysis = {
            ...aiAnalysis,
            recommendedSfx: aiAnalysis.recommendedSfx.map(
              (item, idx) => completedSfxByIndex.get(idx) || item
            ),
          };

          const skippedSuffix =
            remainingFailedCues.length > 0
              ? ` (**${remainingFailedCues.length}** cue(s) skipped — use the **Retry Unplaced Cues** button below once credits/rate limits clear.)`
              : '';

          const finalSummaryLines = [
            logLines[0],
            logLines[1],
            ...(logLines.length > 10
              ? [`*...placed ${logLines.length - 8} scene cues across your timeline...*`, ...logLines.slice(-6)]
              : logLines.slice(2)),
            `\n🎬 **Full-Video Sound Design Complete!** Generated **${elevenCount}** unique real ElevenLabs MP3 sound effects and placed **${placedRealSfx.length}/${totalCues} synchronized SFX clips** onto your **SFX track**${statsLabel}.${skippedSuffix}\n\n🎵 *No background music beat was added automatically. Would you like me to add a background music track, or keep your timeline strictly Voiceover + SFX?*`,
          ];
          updateChatBubble(finalSummaryLines.join('\n'), finalAnalysis, remainingFailedCues);
        } catch (outerErr: any) {
          setElevenLabsNotice(
            outerErr?.message || 'SFX generation interrupted — please click Auto SFX or Retry to continue.'
          );
        } finally {
          setGeneratingSfxIds({});
          setIsGeneratingAllSfx(false);
          setSfxBatchProgress(null);
        }
      })();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  // Voice / AI Prompt Mic handler (Web Speech API)
  const handleToggleVoicePrompt = () => {
    if (isListeningVoice) {
      if (speechRecognitionRef.current) {
        try {
          speechRecognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      setIsListeningVoice(false);
      return;
    }

    const SpeechRecognitionAPI =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognitionAPI) {
      setVoiceStatusNotice('Voice input is not supported in this browser. Type your prompt below.');
      setTimeout(() => setVoiceStatusNotice(null), 4000);
      return;
    }

    try {
      const recognition = new SpeechRecognitionAPI();
      recognition.lang = 'en-US';
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        setIsListeningVoice(true);
        setVoiceStatusNotice('🎙️ Listening... speak an editing command (e.g. "Remove pauses", "Add captions")');
      };

      recognition.onresult = (event: any) => {
        let transcript = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }
        if (transcript) {
          setInputText(transcript);
        }
        const lastResult = event.results[event.results.length - 1];
        if (lastResult && lastResult.isFinal && transcript.trim()) {
          setIsListeningVoice(false);
          setVoiceStatusNotice(null);
          handleSendMessage(transcript.trim());
        }
      };

      recognition.onerror = () => {
        setIsListeningVoice(false);
        setVoiceStatusNotice(null);
      };

      recognition.onend = () => {
        setIsListeningVoice(false);
      };

      speechRecognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListeningVoice(false);
    }
  };

  // ChatCut "What do you want to do?" 6 One-Click Action Cards + Embedded Tools
  const actionCards = [
    {
      id: 'remove-pauses',
      title: 'Remove pauses',
      desc: 'Instant silence detector & ripple-cut',
      category: 'macros' as const,
      icon: Scissors,
      accent: 'text-[#00e676] border-[#00e676]/30 bg-[#00e676]/10',
      onClick: () => handleSendMessage('Remove pauses and ripple cut silent gaps'),
    },
    {
      id: 'add-captions',
      title: 'Add captions',
      desc: 'Timed captions with instant style cycling',
      category: 'captions' as const,
      icon: Captions,
      accent: 'text-[#ffd600] border-[#ffd600]/30 bg-[#ffd600]/10',
      onClick: () => handleSendMessage('Add timed captions and cycle caption style'),
    },
    {
      id: 'clean-audio',
      title: 'Clean up audio',
      desc: 'Noise removal & vocal normalization',
      category: 'macros' as const,
      icon: Sliders,
      accent: 'text-[#00d2ff] border-[#00d2ff]/30 bg-[#00d2ff]/10',
      onClick: () => handleSendMessage('Clean up audio with denoise and normalization'),
    },
    {
      id: 'add-brolls',
      title: 'Add B-rolls',
      desc: 'Pull relevant clips from bin to overlay',
      category: 'stocks' as const,
      icon: Layers,
      accent: 'text-[#a855f7] border-[#a855f7]/30 bg-[#a855f7]/10',
      onClick: () => handleSendMessage('Add B-rolls from media bin onto timeline'),
    },
    {
      id: 'bg-music',
      title: 'Background music',
      desc: 'Drop soundtrack & auto-duck under speech',
      category: 'stocks' as const,
      icon: Music,
      accent: 'text-[#38bdf8] border-[#38bdf8]/30 bg-[#38bdf8]/10',
      onClick: () => handleSendMessage('Add background music with auto-ducking'),
    },
    {
      id: 'color-correction',
      title: 'Basic color correction',
      desc: 'Fast contrast & saturation cinema boost',
      category: 'macros' as const,
      icon: Palette,
      accent: 'text-[#fb7185] border-[#fb7185]/30 bg-[#fb7185]/10',
      onClick: () => handleSendMessage('Apply basic color correction boost'),
    },
  ];

  const filteredActionCards = actionCards.filter((card) => {
    const matchesChip = activeContextChip === 'all' || card.category === activeContextChip;
    const q = hubSearchQuery.trim().toLowerCase();
    const matchesQuery =
      !q ||
      card.title.toLowerCase().includes(q) ||
      card.desc.toLowerCase().includes(q) ||
      card.category.toLowerCase().includes(q);
    return matchesChip && matchesQuery;
  });

  useEffect(() => {
    if (isOpen && initialPrompt) {
      handleSendMessage(initialPrompt);
      onClearInitialPrompt?.();
    }
  }, [isOpen, initialPrompt]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[60] flex justify-end pointer-events-auto bg-black/40 backdrop-blur-xs transition-opacity duration-300">
      {/* Click outside to close */}
      <div className="flex-1 cursor-pointer" onClick={onClose} />

      {/* CHAT DRAWER PANEL */}
      <div
        className={`w-full ${
          isSkill2Open ? 'sm:w-[760px] lg:w-[900px]' : 'sm:w-[500px] md:w-[540px]'
        } h-full bg-[#121214] border-l border-[#2a2a2e] shadow-2xl flex flex-col z-[60] animate-in slide-in-from-right duration-250 transition-all`}
      >
        {/* 1. TOP HEADER */}
        <div className="h-14 px-4 bg-[#18181b] border-b border-[#2a2a2e] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowHistoryPanel((prev) => !prev)}
              className={`p-2 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                showHistoryPanel
                  ? 'bg-[#00d2ff]/20 text-[#00d2ff] border border-[#00d2ff]/40'
                  : 'bg-[#282828] text-gray-300 hover:text-white hover:bg-[#323232] border border-[#383838]'
              }`}
              title="Chat History"
            >
              <History className="w-4 h-4" />
              <span className="hidden sm:inline">History</span>
              <span className="text-[10px] bg-black/40 px-1.5 py-0.2 rounded-full text-gray-400">
                {conversations.length}
              </span>
            </button>

            <button
              onClick={handleNewChat}
              className="px-2.5 py-1.5 bg-[#282828] hover:bg-[#323232] text-gray-200 hover:text-white border border-[#383838] rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Start a New Chat"
            >
              <Plus className="w-3.5 h-3.5 text-[#00d2ff]" />
              <span>New Chat</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {onOpenExport && (
              <button
                id="ai-drawer-header-export-btn"
                onClick={onOpenExport}
                className="px-2.5 py-1 bg-[#00d2ff] hover:bg-[#00c0ea] active:bg-[#00a8ce] text-black font-bold rounded-lg text-xs flex items-center gap-1.5 transition-all shadow-sm active:scale-95 cursor-pointer"
                title="Export Video"
              >
                <Download className="w-3.5 h-3.5 stroke-[2.5]" />
                <span className="hidden xs:inline">Export</span>
              </button>
            )}

            <div className="flex items-center gap-1.5 px-2 py-1 bg-[#121212] rounded-full border border-[#2c2c2c]">
              <span className="w-2 h-2 rounded-full bg-[#00d2ff] animate-pulse" />
              <span className="text-xs font-semibold text-gray-200">AI Co-Editor</span>
            </div>

            {isSkill2Open ? (
              <button
                type="button"
                onClick={() => setIsSkill2Open(false)}
                className="px-2.5 py-1.5 bg-[#00d2ff]/15 hover:bg-[#00d2ff]/25 text-[#00d2ff] border border-[#00d2ff]/40 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Back to Chat</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setIsSkill2Open(true)}
                className="px-2.5 py-1.5 bg-[#282828] hover:bg-[#323232] text-gray-200 hover:text-white border border-[#383838] rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                title="Open Skill 2: Long-form Voiceover Video Assembly"
              >
                <Film className="w-3.5 h-3.5 text-[#00d2ff]" />
                <span>Skill 2 · Long-Form</span>
              </button>
            )}

            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-[#282828] transition-colors cursor-pointer"
              title="Close Drawer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {isSkill2Open ? (
          <Skill2Panel
            existingRawSrtText={rawSrtText}
            existingSrtCues={srtCues}
            onSaveUploadedFile={onSaveUploadedFile}
            onApplyTimeline={(newClips, appliedCues) => {
              onApplySkill2Timeline?.(newClips, appliedCues);
            }}
            onUndoApply={onUndoTimeline}
            canUndo={canUndoTimeline}
          />
        ) : (
          <>

        {/* 1B. COMMAND & SEARCH HUB + ONE-CLICK ACTION CARDS */}
        {!showHistoryPanel && (
          <div className="bg-[#151518] border-b border-[#2a2a2e] px-3.5 py-2.5 space-y-2 shrink-0">
            {/* Top Search Bar */}
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-[#71717a] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={hubSearchQuery}
                  onChange={(e) => {
                    setHubSearchQuery(e.target.value);
                    if (!showActionHub) setShowActionHub(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && hubSearchQuery.trim()) {
                      if (filteredActionCards.length === 1) {
                        filteredActionCards[0].onClick();
                        setHubSearchQuery('');
                      } else {
                        handleSendMessage(hubSearchQuery.trim());
                        setHubSearchQuery('');
                      }
                    }
                  }}
                  placeholder="Search tools, effects, presets..."
                  className="w-full bg-[#101013] border border-[#27272c] focus:border-[#00d2ff] rounded-lg pl-8 pr-7 py-1.5 text-xs text-white placeholder-[#6b6b75] outline-none transition-colors"
                />
                {hubSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setHubSearchQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#71717a] hover:text-white cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowActionHub((prev) => !prev)}
                className="px-2 py-1.5 rounded-lg bg-[#1e1e24] hover:bg-[#27272e] border border-[#2e2e36] text-[10px] font-medium text-[#ccc] flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
                title={showActionHub ? 'Hide Action Cards' : 'Show Action Cards'}
              >
                <span>Tools</span>
                {showActionHub ? (
                  <ChevronUp className="w-3 h-3 text-[#00d2ff]" />
                ) : (
                  <ChevronDown className="w-3 h-3 text-[#71717a]" />
                )}
              </button>
            </div>

            {/* Context Chips Bar: Caption sequence, Export, Stocks, Macros */}
            <div className="flex items-center justify-between gap-1.5 overflow-x-auto pb-0.5">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setActiveContextChip('all');
                    setShowActionHub(true);
                  }}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-medium border transition-colors cursor-pointer ${
                    activeContextChip === 'all'
                      ? 'bg-[#00d2ff]/15 text-[#00d2ff] border-[#00d2ff]/40'
                      : 'bg-[#1c1c21] text-[#8e8e98] border-[#2a2a30] hover:text-white'
                  }`}
                >
                  All Tools
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveContextChip((prev) => (prev === 'captions' ? 'all' : 'captions'));
                    setShowActionHub(true);
                  }}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-medium border transition-colors cursor-pointer ${
                    activeContextChip === 'captions'
                      ? 'bg-[#ffd600]/15 text-[#ffd600] border-[#ffd600]/40'
                      : 'bg-[#1c1c21] text-[#8e8e98] border-[#2a2a30] hover:text-white'
                  }`}
                >
                  Caption sequence
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenExport) onOpenExport();
                    else handleSendMessage('Export video');
                  }}
                  className="px-2 py-0.5 rounded-md text-[10px] font-medium border bg-[#1c1c21] text-[#8e8e98] border-[#2a2a30] hover:text-[#00d2ff] hover:border-[#00d2ff]/40 transition-colors cursor-pointer"
                >
                  Export
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveContextChip((prev) => (prev === 'stocks' ? 'all' : 'stocks'));
                    setShowActionHub(true);
                  }}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-medium border transition-colors cursor-pointer ${
                    activeContextChip === 'stocks'
                      ? 'bg-[#a855f7]/15 text-[#c084fc] border-[#a855f7]/40'
                      : 'bg-[#1c1c21] text-[#8e8e98] border-[#2a2a30] hover:text-white'
                  }`}
                >
                  Stocks
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveContextChip((prev) => (prev === 'macros' ? 'all' : 'macros'));
                    setShowActionHub(true);
                  }}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-medium border transition-colors cursor-pointer ${
                    activeContextChip === 'macros'
                      ? 'bg-[#00e676]/15 text-[#00e676] border-[#00e676]/40'
                      : 'bg-[#1c1c21] text-[#8e8e98] border-[#2a2a30] hover:text-white'
                  }`}
                >
                  Macros
                </button>
              </div>

              <button
                type="button"
                onClick={() => handleSendMessage('Open matching engine')}
                className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[#00d2ff]/15 hover:bg-[#00d2ff]/25 text-[#00d2ff] border border-[#00d2ff]/30 transition-colors cursor-pointer shrink-0 flex items-center gap-1"
                title="Embed Live Video Assembler in Chat"
              >
                <Sparkles className="w-2.5 h-2.5" />
                <span>Assembler</span>
              </button>
            </div>

            {/* "What do you want to do?" One-Click Action Cards Grid */}
            {showActionHub && (
              <div className="pt-1 space-y-1.5">
                <div className="flex items-center justify-between text-[10px] text-[#8e8e98] font-medium px-0.5">
                  <span>What do you want to do?</span>
                  <span className="text-[9px] font-mono text-[#52525b]">1-CLICK STUDIO ACTIONS</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {filteredActionCards.map((card) => {
                    const IconComp = card.icon;
                    return (
                      <button
                        key={card.id}
                        type="button"
                        onClick={card.onClick}
                        className="p-2 rounded-lg bg-[#1a1a1f] hover:bg-[#222229] border border-[#2a2a32] hover:border-[#00d2ff]/40 text-left transition-all flex items-start gap-2 group cursor-pointer active:scale-[0.98]"
                      >
                        <div
                          className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 mt-0.5 ${card.accent}`}
                        >
                          <IconComp className="w-3.5 h-3.5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-semibold text-white group-hover:text-[#00d2ff] truncate transition-colors">
                            {card.title}
                          </div>
                          <div className="text-[9px] text-[#71717a] leading-tight line-clamp-1">
                            {card.desc}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Full-Video SFX Coverage Density Control + Quick Trigger */}
                <div className="mt-1.5 p-2 rounded-lg bg-[#12161d] border border-[#232f3e] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Zap className="w-3.5 h-3.5 text-[#10b981] shrink-0" />
                    <span className="text-[10px] font-semibold text-gray-200 truncate">
                      SFX Density:
                    </span>
                    <div className="flex items-center bg-[#0c0e12] border border-[#252c38] rounded-md p-0.5 gap-0.5">
                      {[
                        { pct: 100, label: '100%' },
                        { pct: 70, label: '70%' },
                        { pct: 50, label: '50%' },
                      ].map((opt) => (
                        <button
                          key={opt.pct}
                          type="button"
                          onClick={() => setSfxCoveragePct(opt.pct)}
                          title={
                            opt.pct === 100
                              ? 'Every cut & subtitle beat (~100%)'
                              : opt.pct === 70
                              ? 'Balanced coverage (~70%)'
                              : 'Key story highlights (~50%)'
                          }
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold transition-colors cursor-pointer ${
                            sfxCoveragePct === opt.pct
                              ? 'bg-[#10b981]/20 text-[#34d399] border border-[#10b981]/40'
                              : 'text-[#8e8e98] hover:text-white border border-transparent'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isGeneratingAllSfx}
                    onClick={() =>
                      handleSendMessage(`Add ${sfxCoveragePct}% sound effects to the full video`)
                    }
                    className="px-2 py-1 rounded-md bg-[#10b981]/20 hover:bg-[#10b981]/30 border border-[#10b981]/40 text-[#34d399] text-[10px] font-bold shrink-0 cursor-pointer transition-all disabled:opacity-60 flex items-center gap-1"
                  >
                    {isGeneratingAllSfx && <Loader2 className="w-3 h-3 animate-spin" />}
                    <span>
                      {isGeneratingAllSfx && sfxBatchProgress
                        ? sfxBatchProgress.phase === 'spotting'
                          ? 'Scanning...'
                          : `${sfxBatchProgress.placed}/${sfxBatchProgress.total}`
                        : isGeneratingAllSfx
                        ? 'Running...'
                        : 'Auto SFX'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 2. MAIN BODY: CHAT HISTORY OR CONVERSATION AREA */}
        {showHistoryPanel ? (
          /* CHAT HISTORY PANEL */
          <div className="flex-1 overflow-y-auto p-4 bg-[#141414] space-y-2">
            <div className="flex items-center justify-between pb-3 border-b border-[#282828]">
              <div className="flex items-center gap-2 text-sm font-semibold text-gray-200">
                <History className="w-4 h-4 text-[#00d2ff]" />
                <span>Conversation History</span>
              </div>
              <button
                onClick={() => setShowHistoryPanel(false)}
                className="text-xs text-gray-400 hover:text-white flex items-center gap-1 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Back to chat</span>
              </button>
            </div>

            <div className="pt-2 space-y-1.5">
              {conversations.map((conv) => {
                const isActive = conv.id === activeConversation.id;
                const msgCount = conv.messages.length;
                const lastMsg = conv.messages[conv.messages.length - 1];

                return (
                  <div
                    key={conv.id}
                    onClick={() => handleSelectConversation(conv.id)}
                    className={`group p-3 rounded-xl border cursor-pointer transition-all flex items-start justify-between gap-3 ${
                      isActive
                        ? 'bg-[#1f2830] border-[#00d2ff]/50 shadow-xs'
                        : 'bg-[#1c1c1c] border-[#292929] hover:bg-[#242424] hover:border-[#383838]'
                    }`}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <MessageSquare
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isActive ? 'text-[#00d2ff]' : 'text-gray-400'
                          }`}
                        />
                        <h4
                          className={`text-xs font-semibold truncate ${
                            isActive ? 'text-[#00d2ff]' : 'text-gray-200'
                          }`}
                        >
                          {conv.title || 'Untitled Conversation'}
                        </h4>
                      </div>
                      {lastMsg && (
                        <p className="text-[11px] text-gray-400 truncate mt-1 pl-5.5">
                          {lastMsg.sender === 'user' ? 'You: ' : 'AI: '}
                          {lastMsg.text}
                        </p>
                      )}
                      <div className="flex items-center gap-2 mt-2 pl-5.5 text-[10px] text-gray-400">
                        <span>
                          {new Date(conv.updatedAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        <span>•</span>
                        <span>{msgCount} messages</span>
                      </div>
                    </div>

                    <button
                      onClick={(e) => handleDeleteConversation(e, conv.id)}
                      className="opacity-0 group-hover:opacity-100 p-1.5 text-gray-500 hover:text-red-400 hover:bg-red-500/10 rounded-md transition-all shrink-0 cursor-pointer"
                      title="Delete chat"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          /* CONVERSATION MESSAGES AREA */
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {activeConversation.messages.map((msg) => {
              const isUser = msg.sender === 'user';

              return (
                <div
                  key={msg.id}
                  className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  {!isUser && (
                    <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-[#00d2ff] to-[#0072ff] flex items-center justify-center shrink-0 shadow-sm mt-0.5">
                      <Sparkles className="w-4 h-4 text-white" />
                    </div>
                  )}

                  <div
                    className={`${msg.widget === 'MATCHING_ENGINE' || msg.widget === 'RECAP_ENGINE' ? 'w-full max-w-[99%]' : 'max-w-[85%]'} rounded-2xl p-3.5 text-xs sm:text-sm leading-relaxed space-y-2 ${
                      isUser
                        ? 'bg-[#00d2ff] text-black font-medium shadow-md rounded-tr-xs'
                        : 'bg-[#18181b] text-gray-100 border border-[#2a2a2e] rounded-tl-xs shadow-xs'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{msg.text}</p>

                    {/* Inline Matching Engine Widget */}
                    {!isUser && msg.widget === 'MATCHING_ENGINE' && worker && (
                      <div className="pt-1 w-full">
                        <InlineMatchingWidget
                          worker={worker}
                          onTimelineBuilt={(count) => {
                            const builtMsg: ChatMessage = {
                              id: `msg-built-${Date.now()}`,
                              sender: 'assistant',
                              text: `Timeline assembled! Placed ${count} synchronized clips on the video track with audio-locked cuts.`,
                              timestamp: Date.now(),
                            };
                            setConversations((prev) =>
                              prev.map((c) => {
                                if (c.id === activeConversation.id) {
                                  return {
                                    ...c,
                                    updatedAt: Date.now(),
                                    messages: [...c.messages, builtMsg],
                                  };
                                }
                                return c;
                              })
                            );
                          }}
                        />
                      </div>
                    )}

                    {/* Inline Movie Recap Auto-Editor Widget */}
                    {!isUser && msg.widget === 'RECAP_ENGINE' && (
                      <div className="pt-1 w-full">
                        <InlineRecapWidget
                          onAssembleTimeline={(recapClips, srtCues, newMediaItem) => {
                            if (onAssembleRecapTimeline) {
                              onAssembleRecapTimeline(recapClips, srtCues, newMediaItem);
                            }
                            const assembledMsg: ChatMessage = {
                              id: `msg-recap-assembled-${Date.now()}`,
                              sender: 'assistant',
                              text: `Movie recap assembled! Added ${recapClips.length} video cuts${newMediaItem ? ` from your uploaded movie "${newMediaItem.name}"` : ''}, voiceover narration tracks, background music with ducking, and animated subtitles to the timeline.`,
                              timestamp: Date.now(),
                            };
                            setConversations((prev) =>
                              prev.map((c) => {
                                if (c.id === activeConversation.id) {
                                  return {
                                    ...c,
                                    updatedAt: Date.now(),
                                    messages: [...c.messages, assembledMsg],
                                  };
                                }
                                return c;
                              })
                            );
                          }}
                        />
                      </div>
                    )}

                    {/* Attachments preview if any */}
                    {msg.attachments && msg.attachments.length > 0 && (
                      <div className="pt-1 flex flex-wrap gap-1.5">
                        {msg.attachments.map((att) => (
                          <div
                            key={att.id}
                            className={`flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-mono ${
                              isUser
                                ? 'bg-black/15 text-black border border-black/20'
                                : 'bg-[#121214] text-gray-300 border border-[#2a2a2e]'
                            }`}
                          >
                            <Paperclip className="w-3 h-3" />
                            <span className="truncate max-w-[140px]">{att.name}</span>
                            <span className="opacity-70">({att.size})</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Interactive confirmation action card for Skill 1 */}
                    {!isUser && msg.isSkill1Prompt && (
                      <div className="pt-2 mt-2 border-t border-[#2a2a2e] flex flex-col gap-2">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={executeSkill1Handoff}
                            className="flex-1 px-3 py-2 bg-gradient-to-r from-[#00d2ff] to-[#0099ff] hover:from-[#38bdf8] hover:to-[#0284c7] text-black font-bold text-xs rounded-lg transition-all flex items-center justify-center gap-1.5 shadow-md active:scale-98 cursor-pointer"
                          >
                            <CheckCircle className="w-4 h-4 text-black" />
                            <span>Yes, Open Matching Engine</span>
                          </button>

                          <button
                            onClick={() => handleSendMessage('No')}
                            className="px-3 py-2 bg-[#2d2d2d] hover:bg-[#383838] text-gray-300 hover:text-white font-medium text-xs rounded-lg transition-all cursor-pointer"
                          >
                            Not now
                          </button>
                        </div>
                        <p className="text-[10px] text-gray-400 text-center">
                          Or type <span className="text-white font-mono">"Yes"</span> or <span className="text-white font-mono">"No"</span> in the box below
                        </p>
                      </div>
                    )}

                    {/* Interactive confirmation action card for Clear Timeline */}
                    {!isUser && msg.isClearPrompt && (
                      <div className="pt-2 mt-2 border-t border-[#333333] flex flex-col gap-2">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleSendMessage('Yes')}
                            className="flex-1 px-3 py-2 bg-red-600 hover:bg-red-500 text-white font-bold text-xs rounded-lg transition-all flex items-center justify-center gap-1.5 shadow-md active:scale-98 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                            <span>Yes, Clear Timeline</span>
                          </button>

                          <button
                            onClick={() => handleSendMessage('Cancel')}
                            className="px-3 py-2 bg-[#2d2d2d] hover:bg-[#383838] text-gray-300 hover:text-white font-medium text-xs rounded-lg transition-all cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                        <p className="text-[10px] text-gray-400 text-center">
                          Your media library files will stay safe
                        </p>
                      </div>
                    )}

                    {/* Interactive confirmation action card for Clear Media Assets */}
                    {!isUser && msg.isClearMediaPrompt && (
                      <div className="pt-2 mt-2 border-t border-[#333333] flex flex-col gap-2">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleSendMessage('Yes')}
                            className="flex-1 px-3 py-2 bg-red-600 hover:bg-red-500 text-white font-bold text-xs rounded-lg transition-all flex items-center justify-center gap-1.5 shadow-md active:scale-98 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                            <span>Yes, Clear Assets</span>
                          </button>

                          <button
                            onClick={() => handleSendMessage('Cancel')}
                            className="px-3 py-2 bg-[#2d2d2d] hover:bg-[#383838] text-gray-300 hover:text-white font-medium text-xs rounded-lg transition-all cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                        <p className="text-[10px] text-gray-400 text-center">
                          This will remove all items from the media library
                        </p>
                      </div>
                    )}

                    {/* Interactive confirmation action card for Export Video */}
                    {!isUser && msg.isExportPrompt && (
                      <div className="pt-2 mt-2 border-t border-[#333333] flex flex-col gap-2">
                        <div className="flex items-center gap-2">
                          <button
                            id="msg-btn-open-export"
                            onClick={() => {
                              onOpenExport?.();
                            }}
                            className="flex-1 px-3 py-2 bg-gradient-to-r from-[#00d2ff] to-[#0099ff] hover:from-[#38bdf8] hover:to-[#0284c7] text-black font-bold text-xs rounded-lg transition-all flex items-center justify-center gap-1.5 shadow-md active:scale-98 cursor-pointer"
                          >
                            <Download className="w-4 h-4 text-black stroke-[2.5]" />
                            <span>Open Export Dialog</span>
                          </button>

                          <button
                            onClick={() => handleSendMessage('Not now')}
                            className="px-3 py-2 bg-[#2d2d2d] hover:bg-[#383838] text-gray-300 hover:text-white font-medium text-xs rounded-lg transition-all cursor-pointer"
                          >
                            Dismiss
                          </button>
                        </div>
                        <p className="text-[10px] text-gray-400 text-center">
                          Opens the 1080p MP4 / WebM Export dialog
                        </p>
                      </div>
                    )}

                    {/* Interactive Audio Recommendations Card */}
                    {!isUser && msg.audioRecommendations && (
                      <div className="pt-3 mt-2 border-t border-[#2a2a2e] flex flex-col gap-3">
                        <div className="bg-[#10151c] border border-[#1e2e42] rounded-xl p-3 flex flex-col gap-2.5">
                          {/* Top Bar */}
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <Sparkles className="w-4 h-4 text-[#00d2ff]" />
                              <span className="text-xs font-bold text-white tracking-wide">
                                AI Co-Editor: Contextual SFX & ElevenLabs Engine
                              </span>
                            </div>
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#00d2ff]/15 text-[#38bdf8] border border-[#00d2ff]/30 font-medium font-mono">
                              {msg.audioRecommendations.recommendedSfx.length} Cues
                              {msg.audioRecommendations.coverageStats
                                ? ` · ${msg.audioRecommendations.coverageStats.achievedPct}%`
                                : ''}
                            </span>
                          </div>

                          {/* Quick Summary */}
                          <p className="text-[11px] text-gray-300 leading-relaxed">
                            {msg.audioRecommendations.summary}
                          </p>

                          {elevenLabsNotice && (
                            <div className="p-2 rounded-lg bg-amber-950/40 border border-amber-500/40 text-[10px] text-amber-200 leading-relaxed">
                              {elevenLabsNotice}
                            </div>
                          )}

                          {/* BGM Recommendation */}
                          <div className="bg-[#151c27] border border-[#23354d] rounded-lg p-2.5 flex flex-col gap-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#60a5fa]">
                                <Music className="w-3.5 h-3.5" />
                                <span>{msg.audioRecommendations.recommendedBgm.name}</span>
                              </div>
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#1e293b] text-gray-300 font-mono">
                                {msg.audioRecommendations.recommendedBgm.mood}
                              </span>
                            </div>
                            <p className="text-[10px] text-gray-400">
                              {msg.audioRecommendations.recommendedBgm.reason}
                            </p>
                            <div className="flex items-center justify-end gap-2 pt-1">
                              <button
                                onClick={() => {
                                  const bgm = msg.audioRecommendations!.recommendedBgm;
                                  handleToggleRecPreview(bgm.id, () => bgm.generateUrl(15));
                                }}
                                className="px-2.5 py-1 bg-[#1e293b] hover:bg-[#334155] text-xs text-gray-200 rounded flex items-center gap-1 transition-all cursor-pointer"
                              >
                                {previewingAudioRecId === msg.audioRecommendations.recommendedBgm.id ? (
                                  <>
                                    <Pause className="w-3 h-3 text-[#38bdf8]" />
                                    <span>Pause</span>
                                  </>
                                ) : (
                                  <>
                                    <Play className="w-3 h-3 text-[#38bdf8]" />
                                    <span>Preview BGM</span>
                                  </>
                                )}
                              </button>
                              <button
                                onClick={() => {
                                  if (onAddBgmTrack) {
                                    onAddBgmTrack(msg.audioRecommendations?.recommendedBgm.genre || 'tension');
                                  }
                                }}
                                className="px-2.5 py-1 bg-[#0284c7] hover:bg-[#0369a1] text-xs font-medium text-white rounded flex items-center gap-1 transition-all cursor-pointer shadow-sm"
                              >
                                <Plus className="w-3 h-3" />
                                <span>Add BGM</span>
                              </button>
                            </div>
                          </div>

                          {/* SFX Moments List (windowed on mobile/large projects to prevent DOM memory bloat) */}
                          {msg.audioRecommendations.recommendedSfx.length > 0 && (() => {
                            const totalSfxCues = msg.audioRecommendations.recommendedSfx.length;
                            const isCardExpanded = Boolean(expandedSfxCardMsgIds[msg.id]);
                            const visibleSfxCues =
                              isCardExpanded || totalSfxCues <= 25
                                ? msg.audioRecommendations.recommendedSfx
                                : msg.audioRecommendations.recommendedSfx.slice(0, 25);

                            return (
                            <div className="flex flex-col gap-1.5 pt-1">
                              <span className="text-[11px] font-semibold text-gray-300">
                                Contextual Script & Cut SFX Mapping:
                              </span>
                              <div className="flex flex-col gap-1.5 max-h-64 overflow-y-auto pr-1">
                                {visibleSfxCues.map((sfx) => {
                                  const mins = Math.floor(sfx.timestamp / 60);
                                  const secs = (sfx.timestamp % 60).toFixed(1).padStart(4, '0');
                                  const timeLabel = `${mins}:${secs}`;
                                  const isPlaying = previewingAudioRecId === sfx.id;
                                  const isGeneratingThis = Boolean(generatingSfxIds[sfx.id]);
                                  const liveAsset = resolveLiveSfxAsset(sfx);
                                  const activeGenUrl = liveAsset.url;
                                  const hasBinAsset = Boolean(liveAsset.binUrl);

                                  return (
                                    <div
                                      key={sfx.id}
                                      className="bg-[#12161f] border border-[#212b3b] hover:border-[#33445c] rounded-lg p-2 flex flex-col gap-1.5 transition-all"
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <div className="flex flex-col min-w-0 flex-1">
                                          <div className="flex items-center gap-1.5 flex-wrap">
                                            <span className="font-mono text-[10px] text-[#00d2ff] bg-[#00d2ff]/10 px-1 py-0.5 rounded">
                                              {timeLabel}
                                            </span>
                                            <span className="text-xs font-medium text-white truncate">
                                              {sfx.sfxName}
                                            </span>
                                            <span className="text-[9px] px-1 py-0.2 rounded bg-[#1f2937] text-gray-400 capitalize shrink-0">
                                              {sfx.category}
                                            </span>
                                            {activeGenUrl ? (
                                              <span className="text-[9px] px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-mono">
                                                ElevenLabs MP3 Ready
                                              </span>
                                            ) : hasBinAsset ? (
                                              <span className="text-[9px] px-1.5 py-0.2 rounded bg-blue-500/20 text-blue-300 border border-blue-500/40 font-mono">
                                                In Assets Bin
                                              </span>
                                            ) : (
                                              <span className="text-[9px] px-1.5 py-0.2 rounded bg-purple-500/20 text-purple-300 border border-purple-500/40 font-mono">
                                                ElevenLabs On-Demand
                                              </span>
                                            )}
                                          </div>
                                          <p className="text-[10px] text-gray-400 mt-0.5">
                                            {sfx.reason}
                                          </p>
                                          {sfx.elevenLabsPrompt && (
                                            <p className="text-[9px] text-[#38bdf8]/80 font-mono truncate mt-0.5">
                                              Prompt: "{sfx.elevenLabsPrompt}"
                                            </p>
                                          )}
                                        </div>

                                        <div className="flex items-center gap-1 shrink-0">
                                          <button
                                            onClick={() =>
                                              handleToggleRecPreview(sfx.id, () =>
                                                activeGenUrl ||
                                                liveAsset.binUrl ||
                                                (typeof sfx.generateUrl === 'function'
                                                  ? sfx.generateUrl()
                                                  : '')
                                              )
                                            }
                                            title={isPlaying ? 'Pause preview' : 'Preview sound effect'}
                                            className="p-1.5 bg-[#1e293b] hover:bg-[#334155] text-gray-300 hover:text-white rounded transition-all cursor-pointer"
                                          >
                                            {isPlaying ? (
                                              <Pause className="w-3 h-3 text-[#00d2ff]" />
                                            ) : (
                                              <Play className="w-3 h-3 text-[#00d2ff]" />
                                            )}
                                          </button>

                                          <button
                                            disabled={isGeneratingThis}
                                            onClick={async () => {
                                              let finalUrl = activeGenUrl || liveAsset.binUrl;
                                              let savedItem: CustomSfxItem | undefined =
                                                liveAsset.savedItem;
                                              if (!finalUrl) {
                                                setGeneratingSfxIds((prev) => ({ ...prev, [sfx.id]: true }));
                                                try {
                                                  const { file, objectUrl } = await generateElevenLabsSfxFile(
                                                    sfx.elevenLabsPrompt || sfx.sfxName,
                                                    sfx.duration,
                                                    sfx.sfxName
                                                  );
                                                  if (onSaveCustomSfx) {
                                                    savedItem = await onSaveCustomSfx(
                                                      file,
                                                      sfx.category as CustomSfxItem['category']
                                                    );
                                                    finalUrl = getCustomSfxBlobUrl(savedItem);
                                                  } else {
                                                    finalUrl = objectUrl;
                                                  }
                                                  setGeneratedSfxUrls((prev) => ({
                                                    ...prev,
                                                    [sfx.id]: finalUrl!,
                                                  }));
                                                  setElevenLabsNotice(null);
                                                } catch (err: any) {
                                                  setElevenLabsNotice(
                                                    `${err?.message || 'ElevenLabs generation failed'} — No synthetic fallback placed at ${timeLabel}.`
                                                  );
                                                } finally {
                                                  setGeneratingSfxIds((prev) => ({ ...prev, [sfx.id]: false }));
                                                }
                                              }

                                              if (finalUrl && onAddSingleRecommendedSfx) {
                                                onAddSingleRecommendedSfx(
                                                  {
                                                    ...sfx,
                                                    generatedAudioUrl: finalUrl,
                                                    customSfxId: savedItem?.id || sfx.customSfxId,
                                                    decodedDuration: savedItem?.duration ?? sfx.decodedDuration,
                                                    waveformPeaks: savedItem?.waveformPeaks ?? sfx.waveformPeaks,
                                                  },
                                                  savedItem
                                                );
                                              }
                                            }}
                                            title="Generate real MP3 via ElevenLabs & drop onto SFX track at exact timestamp"
                                            className="px-2 py-1 bg-[#10b981]/20 hover:bg-[#10b981]/30 text-[#34d399] border border-[#10b981]/40 rounded text-[11px] font-medium transition-all flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                          >
                                            {isGeneratingThis ? (
                                              <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                            ) : (
                                              <Plus className="w-2.5 h-2.5" />
                                            )}
                                            <span>
                                              {isGeneratingThis
                                                ? 'Generating...'
                                                : hasBinAsset || activeGenUrl
                                                ? 'Place'
                                                : 'Gen & Place'}
                                            </span>
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                              {totalSfxCues > 25 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedSfxCardMsgIds((prev) => ({
                                      ...prev,
                                      [msg.id]: !prev[msg.id],
                                    }))
                                  }
                                  className="text-[10px] font-medium text-[#38bdf8] hover:text-white bg-[#131b26] border border-[#223247] rounded-md py-1 px-2 text-center cursor-pointer transition-colors"
                                >
                                  {isCardExpanded
                                    ? 'Show fewer cues (first 25)'
                                    : `Show all ${totalSfxCues} mapped cues (+${totalSfxCues - 25} more)`}
                                </button>
                              )}
                            </div>
                            );
                          })()}

                          {/* Primary "Generate Unique ElevenLabs SFX for All Scenes" Button (Strictly SFX Only) */}
                          <div className="pt-2 border-t border-[#1e2e42] flex flex-col gap-2">
                            <button
                              disabled={isGeneratingAllSfx}
                              onClick={async () => {
                                const recPayload = msg.audioRecommendations;
                                if (!recPayload || !recPayload.recommendedSfx.length) return;
                                const sfxList = recPayload.recommendedSfx;
                                const targetMsgConvId = activeConversation.id;

                                setIsGeneratingAllSfx(true);
                                setSfxBatchProgress({
                                  messageId: msg.id,
                                  placed: 0,
                                  total: sfxList.length,
                                  currentLabel: sfxList[0]?.sfxName || 'Starting...',
                                  phase: 'generating',
                                });

                                try {
                                  // Clear synthetic BGM track cleanly without discarding already-ready SFX clips
                                  onRemoveTrackClips?.('bgm');

                                  let elevenGeneratedCount = 0;
                                  let placedCount = 0;
                                  const completedByIndex = new Map<number, SfxRecommendation>();
                                  const failedCues: Array<{ idx: number; sfx: SfxRecommendation }> = [];
                                  let hitAllKeysQuota = false;

                                  const syncCardProgress = (stillFailedList?: SfxRecommendation[]) => {
                                    const updatedList = sfxList.map(
                                      (item, idx) => completedByIndex.get(idx) || item
                                    );
                                    setConversations((prev) =>
                                      prev.map((c) =>
                                        c.id === targetMsgConvId
                                          ? {
                                              ...c,
                                              messages: c.messages.map((m) =>
                                                m.id === msg.id
                                                  ? {
                                                      ...m,
                                                      audioRecommendations: {
                                                        ...recPayload,
                                                        recommendedSfx: updatedList,
                                                      },
                                                      ...(stillFailedList !== undefined
                                                        ? { failedSfxCues: stillFailedList }
                                                        : {}),
                                                    }
                                                  : m
                                              ),
                                            }
                                          : c
                                      )
                                    );
                                  };

                                  const processOneCue = async (
                                    sfx: SfxRecommendation,
                                    cueIdx: number,
                                    skipHist: boolean
                                  ): Promise<{ ok: boolean; isQuotaExhausted?: boolean }> => {
                                    const resolved = resolveLiveSfxAsset(sfx);
                                    let finalUrl = resolved.url || resolved.binUrl;
                                    let savedItem: CustomSfxItem | undefined = resolved.savedItem;
                                    if (!finalUrl) {
                                      try {
                                        const { file, objectUrl } = await generateElevenLabsSfxFile(
                                          sfx.elevenLabsPrompt || sfx.sfxName,
                                          sfx.duration,
                                          sfx.sfxName
                                        );
                                        finalUrl = objectUrl;
                                        if (onSaveCustomSfx) {
                                          savedItem = await onSaveCustomSfx(
                                            file,
                                            sfx.category as CustomSfxItem['category']
                                          );
                                          finalUrl = getCustomSfxBlobUrl(savedItem);
                                        }
                                        setGeneratedSfxUrls((prev) => ({
                                          ...prev,
                                          [sfx.id]: finalUrl!,
                                        }));
                                        elevenGeneratedCount++;
                                        setElevenLabsNotice(null);
                                      } catch (err: any) {
                                        const isQuota = Boolean(err?.isQuotaExhausted);
                                        if (isQuota) hitAllKeysQuota = true;
                                        setElevenLabsNotice(
                                          `${err?.message || 'ElevenLabs rate limit'} — No synth fallback used.`
                                        );
                                        setGeneratingSfxIds((prev) => ({ ...prev, [sfx.id]: false }));
                                        return { ok: false, isQuotaExhausted: isQuota };
                                      }
                                    }
                                    setGeneratingSfxIds((prev) => ({ ...prev, [sfx.id]: false }));

                                    if (finalUrl && onAddSingleRecommendedSfx) {
                                      const readySfx: SfxRecommendation = {
                                        ...sfx,
                                        generatedAudioUrl: finalUrl,
                                        customSfxId: savedItem?.id || sfx.customSfxId,
                                        decodedDuration: savedItem?.duration ?? sfx.decodedDuration,
                                        waveformPeaks: savedItem?.waveformPeaks ?? sfx.waveformPeaks,
                                      };
                                      onAddSingleRecommendedSfx(readySfx, savedItem, skipHist);
                                      completedByIndex.set(cueIdx, {
                                        ...readySfx,
                                        waveformPeaks: undefined,
                                      });
                                      placedCount++;
                                      return { ok: true };
                                    }
                                    return { ok: false };
                                  };

                                  // Process sequentially to respect ElevenLabs concurrency & avoid dropped mobile sockets
                                  for (let i = 0; i < sfxList.length; i++) {
                                    const sfx = sfxList[i];
                                    setGeneratingSfxIds((prev) => ({ ...prev, [sfx.id]: true }));
                                    setSfxBatchProgress({
                                      messageId: msg.id,
                                      placed: placedCount,
                                      total: sfxList.length,
                                      currentLabel: sfx.sfxName,
                                      phase: 'generating',
                                    });

                                    const res = await processOneCue(sfx, i, i < sfxList.length - 1);
                                    if (!res.ok) {
                                      failedCues.push({ idx: i, sfx });
                                      if (res.isQuotaExhausted) {
                                        for (let rem = i + 1; rem < sfxList.length; rem++) {
                                          failedCues.push({ idx: rem, sfx: sfxList[rem] });
                                        }
                                        break;
                                      }
                                    }

                                    setSfxBatchProgress({
                                      messageId: msg.id,
                                      placed: placedCount,
                                      total: sfxList.length,
                                      currentLabel: sfx.sfxName,
                                      phase: 'generating',
                                    });

                                    if (i === sfxList.length - 1 || i % 5 === 0) {
                                      syncCardProgress();
                                    }

                                    if (i < sfxList.length - 1) {
                                      await new Promise((r) => setTimeout(r, 160));
                                    }
                                  }

                                  // Automatic recovery pass for transient skips
                                  const stillFailed: SfxRecommendation[] = [];
                                  if (failedCues.length > 0 && !hitAllKeysQuota) {
                                    for (let rIdx = 0; rIdx < failedCues.length; rIdx++) {
                                      const { idx: origIdx, sfx } = failedCues[rIdx];
                                      setGeneratingSfxIds((prev) => ({ ...prev, [sfx.id]: true }));
                                      setSfxBatchProgress({
                                        messageId: msg.id,
                                        placed: placedCount,
                                        total: sfxList.length,
                                        currentLabel: `Retrying ${sfx.sfxName}`,
                                        phase: 'recovering',
                                      });
                                      const res = await processOneCue(
                                        sfx,
                                        origIdx,
                                        rIdx < failedCues.length - 1
                                      );
                                      if (!res.ok) {
                                        stillFailed.push(sfx);
                                        if (res.isQuotaExhausted) {
                                          stillFailed.push(
                                            ...failedCues.slice(rIdx + 1).map((item) => item.sfx)
                                          );
                                          break;
                                        }
                                      }
                                      if (rIdx < failedCues.length - 1) {
                                        await new Promise((r) => setTimeout(r, 650));
                                      }
                                    }
                                  } else if (failedCues.length > 0) {
                                    stillFailed.push(...failedCues.map((item) => item.sfx));
                                  }

                                  syncCardProgress(stillFailed);

                                  const confirmMsg: ChatMessage = {
                                    id: `msg-${Date.now()}`,
                                    sender: 'assistant',
                                    text: `Generated **${elevenGeneratedCount}** unique custom sound effect(s) via ElevenLabs, saved them into your Assets Bin, and placed **${placedCount}/${sfxList.length} real SFX clips** onto your **SFX track** at their exact timestamps${
                                      stillFailed.length > 0
                                        ? ` (**${stillFailed.length}** cue(s) still pending).`
                                        : '.'
                                    }\n\nWould you also like me to add a background music track, or keep your timeline strictly Voiceover + SFX?`,
                                    timestamp: Date.now(),
                                    failedSfxCues: stillFailed,
                                  };
                                  setConversations((prev) =>
                                    prev.map((c) =>
                                      c.id === targetMsgConvId
                                        ? {
                                            ...c,
                                            messages: [...c.messages, confirmMsg],
                                          }
                                        : c
                                    )
                                  );
                                } catch (err: any) {
                                  setElevenLabsNotice(
                                    err?.message || 'Batch SFX generation interrupted — please try again.'
                                  );
                                } finally {
                                  setGeneratingSfxIds({});
                                  setIsGeneratingAllSfx(false);
                                  setSfxBatchProgress(null);
                                }
                              }}
                              className="w-full py-2.5 px-3 bg-gradient-to-r from-[#00d2ff] via-[#00b4d8] to-[#10b981] hover:brightness-110 text-black font-bold text-xs rounded-lg transition-all flex items-center justify-center gap-2 shadow-lg active:scale-98 cursor-pointer disabled:opacity-80"
                            >
                              {isGeneratingAllSfx ? (
                                <Loader2 className="w-4 h-4 animate-spin text-black shrink-0" />
                              ) : (
                                <Zap className="w-4 h-4 fill-black text-black shrink-0" />
                              )}
                              <span className="truncate">
                                {isGeneratingAllSfx && sfxBatchProgress
                                  ? sfxBatchProgress.phase === 'spotting'
                                    ? 'Scanning Timeline Beats...'
                                    : sfxBatchProgress.phase === 'recovering'
                                    ? `Recovering Cues (${sfxBatchProgress.placed}/${sfxBatchProgress.total})...`
                                    : `Generating & Placing (${sfxBatchProgress.placed}/${sfxBatchProgress.total})...`
                                  : isGeneratingAllSfx
                                  ? 'Generating Unique ElevenLabs SFX...'
                                  : 'Generate Unique ElevenLabs SFX & Place All (SFX Only)'}
                              </span>
                            </button>

                            {isGeneratingAllSfx && sfxBatchProgress && (
                              <div className="bg-[#0b1017] border border-[#1e2e42] rounded-lg p-2 flex flex-col gap-1.5">
                                <div className="flex items-center justify-between gap-2 text-[10px]">
                                  <span className="flex items-center gap-1.5 text-[#38bdf8] font-medium truncate">
                                    <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                                    <span className="truncate">
                                      {sfxBatchProgress.phase === 'spotting'
                                        ? sfxBatchProgress.currentLabel
                                        : `Now: ${sfxBatchProgress.currentLabel}`}
                                    </span>
                                  </span>
                                  <span className="font-mono text-emerald-300 shrink-0">
                                    {Math.round(
                                      (sfxBatchProgress.placed /
                                        Math.max(1, sfxBatchProgress.total)) *
                                        100
                                    )}
                                    %
                                  </span>
                                </div>
                                <div className="w-full h-1.5 bg-[#16202e] rounded-full overflow-hidden">
                                  <div
                                    className="h-full bg-gradient-to-r from-[#00d2ff] to-[#10b981] transition-all duration-300 ease-out rounded-full"
                                    style={{
                                      width: `${
                                        sfxBatchProgress.phase === 'spotting'
                                          ? 18
                                          : Math.max(
                                              5,
                                              Math.min(
                                                100,
                                                Math.round(
                                                  (sfxBatchProgress.placed /
                                                    Math.max(1, sfxBatchProgress.total)) *
                                                    100
                                                )
                                              )
                                            )
                                      }%`,
                                    }}
                                  />
                                </div>
                              </div>
                            )}

                            {msg.failedSfxCues && msg.failedSfxCues.length > 0 && (
                              <button
                                disabled={isGeneratingAllSfx}
                                onClick={async () => {
                                  const toRetry = msg.failedSfxCues || [];
                                  if (toRetry.length === 0) return;
                                  const targetMsgConvId = activeConversation.id;
                                  setIsGeneratingAllSfx(true);
                                  const stillFailed: SfxRecommendation[] = [];
                                  let recovered = 0;

                                  try {
                                    for (let idx = 0; idx < toRetry.length; idx++) {
                                      const sfx = toRetry[idx];
                                      setGeneratingSfxIds((prev) => ({ ...prev, [sfx.id]: true }));
                                      setSfxBatchProgress({
                                        messageId: msg.id,
                                        placed: recovered,
                                        total: toRetry.length,
                                        currentLabel: sfx.sfxName,
                                        phase: 'recovering',
                                      });
                                      try {
                                        const { file, objectUrl } = await generateElevenLabsSfxFile(
                                          sfx.elevenLabsPrompt || sfx.sfxName,
                                          sfx.duration,
                                          sfx.sfxName
                                        );
                                        let finalUrl = objectUrl;
                                        let savedItem: CustomSfxItem | undefined;
                                        if (onSaveCustomSfx) {
                                          savedItem = await onSaveCustomSfx(
                                            file,
                                            sfx.category as CustomSfxItem['category']
                                          );
                                          finalUrl = getCustomSfxBlobUrl(savedItem);
                                        }
                                        setGeneratedSfxUrls((prev) => ({ ...prev, [sfx.id]: finalUrl }));
                                        onAddSingleRecommendedSfx?.(
                                          {
                                            ...sfx,
                                            generatedAudioUrl: finalUrl,
                                            customSfxId: savedItem?.id || sfx.customSfxId,
                                            decodedDuration: savedItem?.duration,
                                            waveformPeaks: savedItem?.waveformPeaks,
                                          },
                                          savedItem,
                                          idx < toRetry.length - 1
                                        );
                                        recovered++;
                                        setElevenLabsNotice(null);
                                      } catch (err: any) {
                                        setElevenLabsNotice(err?.message || 'Retry failed');
                                        stillFailed.push(sfx);
                                        if (err?.isQuotaExhausted) {
                                          stillFailed.push(...toRetry.slice(idx + 1));
                                          setGeneratingSfxIds((prev) => ({ ...prev, [sfx.id]: false }));
                                          break;
                                        }
                                      } finally {
                                        setGeneratingSfxIds((prev) => ({ ...prev, [sfx.id]: false }));
                                      }
                                      if (idx < toRetry.length - 1) {
                                        await new Promise((r) => setTimeout(r, 650));
                                      }
                                    }

                                    setConversations((prev) =>
                                      prev.map((c) =>
                                        c.id === targetMsgConvId
                                          ? {
                                              ...c,
                                              messages: c.messages.map((m) =>
                                                m.id === msg.id
                                                  ? { ...m, failedSfxCues: stillFailed }
                                                  : m
                                              ),
                                            }
                                          : c
                                      )
                                    );
                                    if (recovered > 0) {
                                      setElevenLabsNotice(
                                        `Recovered and placed ${recovered} skipped sound effect(s) onto your SFX track.`
                                      );
                                    }
                                  } finally {
                                    setGeneratingSfxIds({});
                                    setIsGeneratingAllSfx(false);
                                    setSfxBatchProgress(null);
                                  }
                                }}
                                className="w-full py-2 px-3 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 font-semibold text-xs rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                              >
                                {isGeneratingAllSfx ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-300" />
                                ) : (
                                  <Zap className="w-3.5 h-3.5 text-amber-300" />
                                )}
                                <span>
                                  Retry Unplaced Cues ({msg.failedSfxCues.length})
                                </span>
                              </button>
                            )}

                            <p className="text-[10px] text-gray-400 text-center">
                              Generates unique real ElevenLabs MP3s per beat with automatic failure recovery
                            </p>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Interactive Action Tag Pill Button (from [ACTION:...] marker) */}
                    {!isUser && msg.actionTag && ACTION_TAG_LABELS[msg.actionTag] && (
                      <div className="pt-2 mt-1.5 border-t border-[#2a2a2e] flex items-center">
                        <button
                          onClick={() => {
                            const tag = msg.actionTag!;
                            if (tag === 'music') {
                              onAddBgmTrack?.('tension');
                            } else if (tag === 'sfx_full_video') {
                              handleSendMessage('Add sound effects to the full video');
                            } else if (tag === 'sfx_volume_up') {
                              onAdjustTrackVolume?.('sfx', 'increase');
                            } else if (tag === 'sfx_volume_down') {
                              onAdjustTrackVolume?.('sfx', 'decrease');
                            } else if (tag === 'voice_volume_up') {
                              onAdjustTrackVolume?.('voice', 'increase');
                            } else if (tag === 'voice_volume_down') {
                              onAdjustTrackVolume?.('voice', 'decrease');
                            } else if (tag === 'remove_pauses') {
                              onRemovePauses?.();
                            } else if (tag === 'captions') {
                              onAddOrCycleCaptions?.();
                            } else if (tag === 'clean_audio') {
                              onCleanUpAudio?.();
                            } else if (tag === 'brolls') {
                              onAddBRolls?.();
                            } else if (tag === 'color') {
                              onApplyColorCorrection?.();
                            } else if (tag === 'ken_burns') {
                              onApplyBatchKenBurns?.();
                            } else if (tag === 'clear_sfx') {
                              onRemoveTrackClips?.('sfx');
                            } else if (tag === 'clear_bgm') {
                              onRemoveTrackClips?.('bgm');
                            } else if (tag === 'skill1') {
                              executeSkill1Handoff();
                            } else if (tag === 'export') {
                              onOpenExport?.();
                            }

                            setConversations((prev) =>
                              prev.map((c) =>
                                c.id === activeConversation.id
                                  ? {
                                      ...c,
                                      messages: c.messages.map((m) =>
                                        m.id === msg.id ? { ...m, actionApplied: true } : m
                                      ),
                                    }
                                  : c
                              )
                            );
                          }}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer shadow-sm ${
                            msg.actionApplied
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                              : 'bg-[#00d2ff]/15 hover:bg-[#00d2ff]/25 text-[#00d2ff] border border-[#00d2ff]/40 active:scale-98'
                          }`}
                        >
                          {msg.actionApplied ? (
                            <>
                              <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                              <span>Applied · {ACTION_TAG_LABELS[msg.actionTag].replace('Apply · ', '')}</span>
                            </>
                          ) : (
                            <>
                              <Zap className="w-3.5 h-3.5 text-[#00d2ff]" />
                              <span>{ACTION_TAG_LABELS[msg.actionTag]}</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}

                    <div
                      className={`text-[9px] ${
                        isUser ? 'text-black/60 text-right' : 'text-gray-400'
                      }`}
                    >
                      {new Date(msg.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </div>

                  {isUser && (
                    <div className="w-8 h-8 rounded-full bg-[#333333] border border-[#444] flex items-center justify-center shrink-0 shadow-sm mt-0.5">
                      <User className="w-4 h-4 text-gray-300" />
                    </div>
                  )}
                </div>
              );
            })}

            {/* Quick Prompt suggestions for new/short chats */}
            {activeConversation.messages.length <= 2 && (
              <div className="pt-2">
                <p className="text-[11px] text-[#71717a] mb-2 font-medium">Quick actions:</p>
                <div className="flex flex-col gap-1.5">
                  <button
                    onClick={() => handleSendMessage('I want to make a movie recap video')}
                    className="text-left p-2.5 bg-[#18181b] hover:bg-[#27272a] border border-[#2a2a2e] hover:border-[#00d2ff]/50 rounded-xl text-xs text-white transition-all flex items-center justify-between group cursor-pointer"
                  >
                    <span className="flex items-center space-x-2">
                      <Film className="w-3.5 h-3.5 text-[#00d2ff]" />
                      <span className="font-medium">I want to make a movie recap video</span>
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#71717a] group-hover:text-[#00d2ff] group-hover:translate-x-0.5 transition-all shrink-0 ml-2" />
                  </button>

                  <button
                    onClick={() => handleSendMessage('Open matching engine')}
                    className="text-left p-2.5 bg-[#18181b] hover:bg-[#27272a] border border-[#2a2a2e] hover:border-[#00d2ff]/50 rounded-xl text-xs text-white transition-all flex items-center justify-between group cursor-pointer"
                  >
                    <span className="flex items-center space-x-2">
                      <Sparkles className="w-3.5 h-3.5 text-[#00d2ff]" />
                      <span className="font-medium">Open Matching Engine</span>
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#71717a] group-hover:text-[#00d2ff] group-hover:translate-x-0.5 transition-all shrink-0 ml-2" />
                  </button>

                  <button
                    onClick={() => handleSendMessage('Apply Ken Burns to all clips')}
                    className="text-left p-2.5 bg-[#18181b] hover:bg-[#27272a] border border-[#2a2a2e] hover:border-[#ffe600]/50 rounded-xl text-xs text-white transition-all flex items-center justify-between group cursor-pointer"
                  >
                    <span className="flex items-center space-x-2">
                      <Sparkles className="w-3.5 h-3.5 text-[#ffe600]" />
                      <span className="font-medium">Apply Ken Burns to All Clips</span>
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#71717a] group-hover:text-[#ffe600] group-hover:translate-x-0.5 transition-all shrink-0 ml-2" />
                  </button>

                  <button
                    onClick={() => handleSendMessage('Add background music with auto-ducking')}
                    className="text-left p-2.5 bg-[#18181b] hover:bg-[#27272a] border border-[#2a2a2e] hover:border-[#38bdf8]/50 rounded-xl text-xs text-white transition-all flex items-center justify-between group cursor-pointer"
                  >
                    <span className="flex items-center space-x-2">
                      <Music className="w-3.5 h-3.5 text-[#38bdf8]" />
                      <span className="font-medium">Add BGM (Voiceover Auto-Ducked)</span>
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#71717a] group-hover:text-[#38bdf8] group-hover:translate-x-0.5 transition-all shrink-0 ml-2" />
                  </button>

                  <button
                    onClick={() => handleSendMessage('Add swooshes to scene cuts')}
                    className="text-left p-2.5 bg-[#18181b] hover:bg-[#27272a] border border-[#2a2a2e] hover:border-[#00e676]/50 rounded-xl text-xs text-white transition-all flex items-center justify-between group cursor-pointer"
                  >
                    <span className="flex items-center space-x-2">
                      <Volume2 className="w-3.5 h-3.5 text-[#00e676]" />
                      <span className="font-medium">Add Swooshes to Scene Cuts</span>
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#71717a] group-hover:text-[#00e676] group-hover:translate-x-0.5 transition-all shrink-0 ml-2" />
                  </button>

                  <button
                    onClick={() => handleSendMessage('Recommend sound effects for my story')}
                    className="text-left p-2.5 bg-[#18181b] hover:bg-[#27272a] border border-[#2a2a2e] hover:border-[#00d2ff]/50 rounded-xl text-xs text-white transition-all flex items-center justify-between group cursor-pointer"
                  >
                    <span className="flex items-center space-x-2">
                      <Sparkles className="w-3.5 h-3.5 text-[#00d2ff]" />
                      <span className="font-medium">Recommend SFX & Music for Story</span>
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#71717a] group-hover:text-[#00d2ff] group-hover:translate-x-0.5 transition-all shrink-0 ml-2" />
                  </button>

                  <button
                    onClick={() => handleSendMessage('Clear the timeline')}
                    className="text-left p-2.5 bg-[#18181b] hover:bg-[#27272a] border border-[#2a2a2e] hover:border-[#ff5252]/50 rounded-xl text-xs text-white transition-all flex items-center justify-between group cursor-pointer"
                  >
                    <span className="flex items-center space-x-2">
                      <Trash2 className="w-3.5 h-3.5 text-[#ff5252]" />
                      <span className="font-medium">Clear Timeline</span>
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#71717a] group-hover:text-[#ff5252] group-hover:translate-x-0.5 transition-all shrink-0 ml-2" />
                  </button>

                  <button
                    onClick={() => handleSendMessage('What can you do?')}
                    className="text-left p-2.5 bg-[#18181b] hover:bg-[#27272a] border border-[#2a2a2e] hover:border-[#00d2ff]/50 rounded-xl text-xs text-[#ccc] transition-all flex items-center justify-between group cursor-pointer"
                  >
                    <span>"What can you do?"</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#71717a] group-hover:text-[#00d2ff] group-hover:translate-x-0.5 transition-all shrink-0 ml-2" />
                  </button>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        )}

        {/* 3. INPUT AREA */}
        <div className="p-3 bg-[#18181b] border-t border-[#2a2a2e] shrink-0">
          {/* Pending attachments preview */}
          {pendingAttachments.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
              {pendingAttachments.map((att) => (
                <div
                  key={att.id}
                  className="flex items-center gap-1.5 px-2 py-1 bg-[#282828] border border-[#383838] rounded-md text-xs text-gray-200"
                >
                  <Paperclip className="w-3 h-3 text-[#00d2ff]" />
                  <span className="truncate max-w-[130px] font-mono text-[11px]">{att.name}</span>
                  <button
                    onClick={() => removePendingAttachment(att.id)}
                    className="text-gray-400 hover:text-red-400 ml-0.5 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {voiceStatusNotice && (
            <div className="mb-2 px-2.5 py-1.5 rounded-lg bg-[#00d2ff]/10 border border-[#00d2ff]/30 text-[11px] text-[#00d2ff] flex items-center justify-between">
              <span>{voiceStatusNotice}</span>
              <button
                type="button"
                onClick={() => setVoiceStatusNotice(null)}
                className="text-[#71717a] hover:text-white ml-2 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* Hidden file input for attachment button */}
          <input
            ref={fileInputRef}
            type="file"
            multiple
            onChange={handleFileChange}
            className="hidden"
            accept=".txt,.srt,.mp3,.wav,.m4a,.png,.jpg,.jpeg,.zip"
          />

          <div className="flex items-end gap-2 bg-[#141414] border border-[#2e2e2e] focus-within:border-[#00d2ff] rounded-xl p-2 transition-colors">
            {/* Attachment Button */}
            <button
              onClick={handleAttachClick}
              className="p-2 text-gray-400 hover:text-white hover:bg-[#222] rounded-lg transition-colors shrink-0 cursor-pointer"
              title="Attach File (.srt, audio, images, .zip, .txt)"
            >
              <Plus className="w-4 h-4 text-gray-300" />
            </button>

            {/* Input textarea */}
            <textarea
              ref={inputRef}
              rows={1}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                isListeningVoice
                  ? 'Listening to your voice command...'
                  : 'Ask anything, trigger an edit, or open Assembler...'
              }
              className="flex-1 bg-transparent text-xs sm:text-sm text-gray-100 placeholder-gray-500 resize-none outline-hidden max-h-28 py-1.5"
            />

            {/* Voice / AI Prompt Mic button */}
            <button
              type="button"
              onClick={handleToggleVoicePrompt}
              className={`p-2 rounded-lg transition-all shrink-0 cursor-pointer ${
                isListeningVoice
                  ? 'bg-red-500/20 text-red-400 border border-red-500/50 animate-pulse'
                  : 'bg-[#222222] text-gray-300 hover:text-[#00d2ff] hover:bg-[#2a2a30]'
              }`}
              title={
                isListeningVoice
                  ? 'Stop Voice Prompt'
                  : 'Voice / AI Prompt Mic — Speak commands conversationally'
              }
            >
              {isListeningVoice ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            {/* Send button */}
            <button
              onClick={() => handleSendMessage()}
              disabled={!inputText.trim() && pendingAttachments.length === 0}
              className={`p-2 rounded-lg transition-all shrink-0 ${
                inputText.trim() || pendingAttachments.length > 0
                  ? 'bg-[#00d2ff] text-black hover:bg-[#38bdf8] shadow-sm cursor-pointer'
                  : 'bg-[#222222] text-gray-600 cursor-not-allowed'
              }`}
              title="Send message"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[10px] text-gray-400 px-1">
            <span>Try: "Remove pauses", "Add captions", "Add running SFX on scene 2"</span>
            <span>🎙️ Voice Mic or Enter</span>
          </div>
        </div>
          </>
        )}
      </div>
    </div>
  );
};
