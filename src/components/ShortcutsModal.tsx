import React from 'react';
import { X, Keyboard, HelpCircle } from 'lucide-react';

interface ShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  const shortcuts = [
    { key: 'Space', desc: 'Play / Pause timeline playback' },
    { key: '← / →', desc: 'Step backward / forward 1 frame (1/30s)' },
    { key: 'Ctrl / ⌘ + B', desc: 'Split selected clip at current playhead position' },
    { key: 'Delete / Backspace', desc: 'Delete selected timeline clip' },
    { key: 'Ctrl / ⌘ + Z', desc: 'Undo last timeline edit' },
    { key: 'Ctrl / ⌘ + Y', desc: 'Redo timeline edit' },
    { key: 'Click on Timeline Ruler', desc: 'Jump playhead to specific second/minute' },
    { key: 'Drag Clip Edges', desc: 'Trim start / end of clips with handles' },
    { key: 'Drag FAB Icon', desc: 'Reposition AI Auto-Sync button anywhere' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/75 backdrop-blur-xs" onClick={onClose} />
      <div
        id="shortcuts-modal"
        className="relative w-full max-w-md bg-[#1c1c1c] border border-[#333] rounded-xl shadow-2xl p-4 z-50 text-xs select-none"
      >
        <div className="flex items-center justify-between pb-3 border-b border-[#292929]">
          <div className="flex items-center space-x-2 text-white font-bold text-sm">
            <Keyboard className="w-4 h-4 text-[#00d2ff]" />
            <span>CapCut Desktop Shortcuts</span>
          </div>
          <button onClick={onClose} className="text-[#888] hover:text-white p-1">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="py-3 space-y-2 max-h-96 overflow-y-auto">
          {shortcuts.map((s, idx) => (
            <div
              key={idx}
              className="flex items-center justify-between py-1.5 px-2 rounded bg-[#161616] border border-[#252525]"
            >
              <span className="text-[#bbb]">{s.desc}</span>
              <kbd className="px-2 py-0.5 bg-[#252525] border border-[#3a3a3a] rounded text-[#00d2ff] font-mono text-[11px] font-semibold">
                {s.key}
              </kbd>
            </div>
          ))}
        </div>

        <div className="pt-3 border-t border-[#292929] flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded bg-[#2a2a2a] hover:bg-[#333] text-white font-medium text-xs transition-colors"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
};
