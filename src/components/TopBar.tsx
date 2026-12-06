import React, { useState } from 'react';
import {
  Undo2,
  Redo2,
  Download,
  Sparkles,
  Monitor,
  Smartphone,
  Square,
  HelpCircle,
  Film,
  Maximize2,
  Sliders,
  Check,
  Play,
  Pause,
  RotateCcw,
  Video,
  Eraser,
  Trash2,
} from 'lucide-react';
import { AspectRatioType, ProjectSettings } from '../types';

interface TopBarProps {
  settings: ProjectSettings;
  onUpdateSettings: (settings: Partial<ProjectSettings>) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onOpenAiDrawer: () => void;
  onOpenMatchingEngine?: () => void;
  onOpenVideoAssembler?: () => void;
  onOpenRecapEngine?: () => void;
  onOpenExport: () => void;
  onToggleShortcuts: () => void;
  totalDuration: number;
  isPlaying?: boolean;
  onTogglePlay?: () => void;
  onResetPlayback?: () => void;
  onClearTimeline?: () => void;
  onLoadPreset?: (preset: 'capcut_desktop' | 'stickman' | 'video_reel' | 'empty') => void;
  saveStatus?: 'saved' | 'saving' | 'error';
  onClearAllSavedData?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  settings,
  onUpdateSettings,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onOpenAiDrawer,
  onOpenMatchingEngine,
  onOpenVideoAssembler,
  onOpenRecapEngine,
  onOpenExport,
  onToggleShortcuts,
  isPlaying = false,
  onTogglePlay,
  onResetPlayback,
  onClearTimeline,
  onLoadPreset,
  saveStatus = 'saved',
  onClearAllSavedData,
}) => {
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [projectName, setProjectName] = useState(settings.name);
  const [showAspectMenu, setShowAspectMenu] = useState(false);
  const [showPresetsMenu, setShowPresetsMenu] = useState(false);

  const handleTitleSubmit = () => {
    setIsEditingTitle(false);
    if (projectName.trim()) {
      onUpdateSettings({ name: projectName.trim() });
    } else {
      setProjectName(settings.name);
    }
  };

  const aspectOptions: { label: string; ratio: AspectRatioType; icon: React.ReactNode; desc: string }[] = [
    { label: '16:9', ratio: '16:9', icon: <Monitor className="w-3.5 h-3.5" />, desc: 'YouTube & Desktop' },
    { label: '9:16', ratio: '9:16', icon: <Smartphone className="w-3.5 h-3.5" />, desc: 'TikTok & Reels' },
    { label: '1:1', ratio: '1:1', icon: <Square className="w-3.5 h-3.5" />, desc: 'Instagram Square' },
    { label: '4:5', ratio: '4:5', icon: <Smartphone className="w-3.5 h-3.5" />, desc: 'Feed Portrait' },
    { label: '21:9', ratio: '21:9', icon: <Film className="w-3.5 h-3.5" />, desc: 'Cinematic Wide' },
  ];

  return (
    <header
      id="capcut-top-bar"
      className="h-11 bg-[#181818] border-b border-[#2b2b2b] px-2 sm:px-3 flex items-center justify-between select-none z-30 shrink-0"
    >
      {/* Left side: Brand + Project Title + Undo/Redo */}
      <div className="flex items-center space-x-1.5 sm:space-x-3 shrink-0">
        {/* CapCut Style Brand Mark */}
        <div className="flex items-center space-x-1.5 sm:space-x-2">
          <div className="w-6 h-6 rounded-md bg-gradient-to-br from-[#00f2fe] via-[#00c6ff] to-[#0072ff] flex items-center justify-center shadow-sm shrink-0">
            <span className="text-black font-black text-xs tracking-tighter">PC</span>
          </div>
          <span className="text-xs font-semibold text-[#f0f0f0] tracking-wide hidden sm:inline">
            PulseCut
          </span>
          <span className="text-[10px] font-medium text-[#777] uppercase px-1.5 py-0.5 rounded bg-[#242424] border border-[#333] hidden xs:inline">
            Desktop
          </span>
        </div>

        <div className="h-4 w-px bg-[#2d2d2d] hidden xs:block" />

        {/* Project Name Editor */}
        <div className="flex items-center">
          {isEditingTitle ? (
            <input
              type="text"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              onBlur={handleTitleSubmit}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleTitleSubmit();
                if (e.key === 'Escape') {
                  setProjectName(settings.name);
                  setIsEditingTitle(false);
                }
              }}
              autoFocus
              className="text-xs bg-[#242424] text-white px-2 py-0.5 rounded border border-[#00d2ff] outline-none w-28 sm:w-44"
            />
          ) : (
            <button
              onClick={() => setIsEditingTitle(true)}
              title="Click to rename project"
              className="text-xs font-medium text-[#d4d4d4] hover:text-white px-1.5 sm:px-2 py-1 rounded hover:bg-[#252525] transition-colors truncate max-w-[90px] sm:max-w-[170px] text-left"
            >
              {settings.name}
            </button>
          )}
        </div>

        <div className="h-4 w-px bg-[#2d2d2d]" />

        {/* Undo / Redo */}
        <div className="flex items-center space-x-0.5">
          <button
            id="undo-button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            className="p-1 rounded text-[#a0a0a0] hover:text-white hover:bg-[#282828] disabled:opacity-35 disabled:hover:bg-transparent transition-colors"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            id="redo-button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (Ctrl+Y)"
            className="p-1 rounded text-[#a0a0a0] hover:text-white hover:bg-[#282828] disabled:opacity-35 disabled:hover:bg-transparent transition-colors"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Autosave Status Badge */}
        <div
          id="topbar-autosave-indicator"
          className="hidden md:flex items-center space-x-1.5 px-2 py-0.5 rounded text-[10px] font-medium bg-[#1e1e1e] border border-[#2e2e2e]"
          title="All timeline edits, images, audio, video, and SRT files are automatically saved to your browser IndexedDB"
        >
          {saveStatus === 'saving' ? (
            <>
              <div className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
              <span className="text-amber-300">Saving...</span>
            </>
          ) : saveStatus === 'error' ? (
            <>
              <div className="w-1.5 h-1.5 rounded-full bg-rose-500" />
              <span className="text-rose-400">Save Error</span>
            </>
          ) : (
            <>
              <Check className="w-3 h-3 text-[#00d2c4]" />
              <span className="text-[#999]">Auto-saved offline</span>
            </>
          )}
        </div>
      </div>

      {/* Center: Play/Pause Sample + Project Preset + Aspect Ratio (Desktop only to prevent pushing Export off-screen) */}
      <div className="hidden lg:flex items-center space-x-1.5 sm:space-x-2 shrink-0">
        {/* Quick Play/Pause Button */}
        {onTogglePlay && (
          <button
            id="topbar-play-sample-btn"
            onClick={onTogglePlay}
            className={`flex items-center space-x-1.5 px-2.5 sm:px-3 py-1 rounded text-xs font-semibold shadow-xs transition-all ${
              isPlaying
                ? 'bg-[#ef4444] text-white hover:bg-[#dc2626]'
                : 'bg-gradient-to-r from-[#00d2ff] to-[#0099ff] text-black hover:opacity-95'
            }`}
          >
            {isPlaying ? (
              <>
                <Pause className="w-3.5 h-3.5 fill-current" />
                <span className="hidden md:inline">Pause</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                <span className="hidden md:inline">Play Video</span>
              </>
            )}
          </button>
        )}

        {/* Restart Button */}
        {onResetPlayback && (
          <button
            id="topbar-restart-playback-btn"
            onClick={onResetPlayback}
            title="Restart from beginning (0:00)"
            className="p-1.5 rounded text-[#888] hover:text-white hover:bg-[#252525] transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        )}

        {/* Clear Timeline Button */}
        {onClearTimeline && (
          <button
            id="topbar-clear-timeline-btn"
            onClick={onClearTimeline}
            title="Clear all clips from timeline (Start fresh)"
            className="hidden xl:flex items-center space-x-1 px-2 py-1 rounded bg-[#221c1c] hover:bg-[#2f1818] border border-[#3d2626] hover:border-[#ff5252]/50 text-xs text-[#d19a9a] hover:text-[#ff6b6b] transition-all cursor-pointer shadow-xs"
          >
            <Eraser className="w-3 h-3 text-[#ff6b6b]" />
            <span className="text-[11px] font-medium hidden md:inline">Clear Timeline</span>
          </button>
        )}

        <div className="h-4 w-px bg-[#2d2d2d] hidden md:block" />

        {/* Project Reset / Actions Menu */}
        {onLoadPreset && (
          <div className="relative hidden md:block">
            <button
              id="topbar-presets-btn"
              onClick={() => setShowPresetsMenu(!showPresetsMenu)}
              className="flex items-center space-x-1 px-2 py-1 rounded bg-[#202020] hover:bg-[#282828] border border-[#303030] text-xs text-[#cfcfcf] hover:text-white transition-colors"
            >
              <Video className="w-3 h-3 text-[#00d2ff]" />
              <span className="text-[11px] font-medium">Project</span>
              <span className="text-[9px] text-[#777]">▼</span>
            </button>

            {showPresetsMenu && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowPresetsMenu(false)} />
                <div className="absolute top-full mt-1.5 left-0 w-64 bg-[#1f1f1f] border border-[#333] rounded-lg shadow-2xl py-1.5 z-50">
                  <div className="px-3 py-1 text-[10px] font-semibold text-[#888] uppercase tracking-wider border-b border-[#2a2a2a]">
                    Project Actions
                  </div>
                  <button
                    id="preset-empty-project-btn"
                    onClick={() => {
                      onLoadPreset('empty');
                      setShowPresetsMenu(false);
                    }}
                    className="w-full px-3 py-2 text-xs flex items-center justify-between text-left hover:bg-[#2e1a1a] text-[#ff7878] transition-colors"
                  >
                    <div>
                      <div className="font-semibold flex items-center space-x-1.5 text-[#ff5252]">
                        <Eraser className="w-3.5 h-3.5" />
                        <span>New Empty Project</span>
                      </div>
                      <div className="text-[10px] text-[#aaa]">Clear all clips & start with a clean timeline</div>
                    </div>
                  </button>

                  {onClearAllSavedData && (
                    <button
                      id="preset-clear-saved-data-btn"
                      onClick={() => {
                        onClearAllSavedData();
                        setShowPresetsMenu(false);
                      }}
                      className="w-full px-3 py-2 text-xs flex items-center justify-between text-left hover:bg-[#381616] text-[#ff8080] transition-colors border-t border-[#2e2020]"
                    >
                      <div>
                        <div className="font-semibold flex items-center space-x-1.5 text-[#ff4444]">
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Reset All & Clear Saved Data</span>
                        </div>
                        <div className="text-[10px] text-[#888]">Erase browser IndexedDB and clear workspace</div>
                      </div>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* Aspect Ratio Selector */}
        <div className="relative">
          <button
            id="aspect-ratio-selector"
            onClick={() => setShowAspectMenu(!showAspectMenu)}
            className="flex items-center space-x-1.5 px-2.5 py-1 rounded bg-[#202020] hover:bg-[#282828] border border-[#303030] text-xs text-[#cfcfcf] hover:text-white transition-colors"
          >
            <span className="text-[#00d2ff] font-medium">{settings.aspectRatio}</span>
            <span className="text-[11px] text-[#888]">Original</span>
            <span className="text-[10px] text-[#666]">▼</span>
          </button>

          {showAspectMenu && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setShowAspectMenu(false)} />
              <div className="absolute top-full mt-1.5 left-1/2 -translate-x-1/2 w-48 bg-[#1f1f1f] border border-[#333] rounded-lg shadow-2xl py-1 z-50">
                <div className="px-3 py-1.5 text-[10px] font-semibold text-[#888] uppercase tracking-wider border-b border-[#2a2a2a]">
                  Preset Aspect Ratios
                </div>
                {aspectOptions.map((opt) => (
                  <button
                    key={opt.ratio}
                    onClick={() => {
                      onUpdateSettings({ aspectRatio: opt.ratio });
                      setShowAspectMenu(false);
                    }}
                    className={`w-full px-3 py-2 text-xs flex items-center justify-between text-left hover:bg-[#2a2a2a] transition-colors ${
                      settings.aspectRatio === opt.ratio ? 'text-[#00d2ff] font-semibold bg-[#252525]' : 'text-[#bbb]'
                    }`}
                  >
                    <div className="flex items-center space-x-2">
                      <span className="text-[#888]">{opt.icon}</span>
                      <span>{opt.label}</span>
                      <span className="text-[10px] text-[#666] truncate">({opt.desc})</span>
                    </div>
                    {settings.aspectRatio === opt.ratio && <Check className="w-3.5 h-3.5 text-[#00d2ff]" />}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Right side: AI Sync Drawer Trigger + Shortcuts + Export (Export is ALWAYS visible on all screens) */}
      <div className="flex items-center space-x-1.5 sm:space-x-2 shrink-0 ml-auto">
        {/* Movie Recap Auto-Editor button (Desktop only to preserve top bar space) */}
        {onOpenRecapEngine && (
          <button
            id="topbar-movie-recap-button"
            onClick={onOpenRecapEngine}
            className="hidden xl:flex items-center space-x-1.5 px-2.5 py-1 rounded bg-gradient-to-r from-[#201d2e] to-[#181824] border border-[#a855f7]/40 hover:border-[#c084fc] text-xs text-[#c084fc] hover:text-white transition-all shadow-sm group cursor-pointer"
            title="Open Movie Recap Auto-Editor Engine"
          >
            <Film className="w-3.5 h-3.5 text-[#c084fc] group-hover:scale-110 transition-transform" />
            <span className="font-semibold hidden sm:inline">Movie Recap</span>
          </button>
        )}

        {/* Video Clip Assembler button */}
        {onOpenVideoAssembler && (
          <button
            id="topbar-video-assembler-button"
            onClick={onOpenVideoAssembler}
            className="hidden lg:flex items-center space-x-1.5 px-2.5 py-1 rounded bg-gradient-to-r from-[#132a23] to-[#16222c] border border-[#10b981]/40 hover:border-[#34d399] text-xs text-[#34d399] hover:text-white transition-all shadow-sm group cursor-pointer"
            title="Open Video Clip Assembler (Voiceover + SRT + Script Beats + Video Clips Bin)"
          >
            <Video className="w-3.5 h-3.5 text-[#34d399]" />
            <span className="font-semibold">Video Assembler</span>
          </button>
        )}

        {/* Skill 1: AI Beat Sync button */}
        <button
          id="topbar-ai-sync-button"
          onClick={onOpenMatchingEngine || onOpenAiDrawer}
          className="hidden md:flex items-center space-x-1.5 px-2.5 py-1 rounded bg-gradient-to-r from-[#1c2c38] to-[#25203b] border border-[#00d2ff]/40 hover:border-[#00d2ff] text-xs text-[#00e5ff] hover:text-white transition-all shadow-sm group cursor-pointer"
          title="Open Skill 1: AI Beat Matching Engine (Image + Audio Long-Form Video)"
        >
          <Sparkles className="w-3.5 h-3.5 text-[#00e5ff] group-hover:rotate-12 transition-transform" />
          <span className="font-semibold hidden lg:inline">AI Beat Sync</span>
          <span className="font-semibold lg:hidden">Skill 1</span>
        </button>

        {/* Shortcuts / Help */}
        <button
          id="shortcuts-button"
          onClick={onToggleShortcuts}
          title="Keyboard Shortcuts"
          className="hidden md:flex p-1.5 rounded text-[#999] hover:text-white hover:bg-[#252525] transition-colors"
        >
          <HelpCircle className="w-4 h-4" />
        </button>

        {/* Export Button (CapCut Signature Teal Button - ALWAYS VISIBLE, NEVER CUT OFF) */}
        <button
          id="export-button"
          onClick={onOpenExport}
          className="flex items-center space-x-1.5 px-3 py-1.5 rounded bg-[#00d2ff] hover:bg-[#00c0ea] active:bg-[#00a8ce] text-black font-bold text-xs shadow-md transition-all cursor-pointer shrink-0 z-10"
        >
          <Download className="w-3.5 h-3.5 stroke-[2.5]" />
          <span>Export</span>
        </button>
      </div>
    </header>
  );
};
