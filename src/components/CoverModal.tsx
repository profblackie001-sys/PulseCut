import React, { useState } from 'react';
import { X, Check, Image as ImageIcon, Sparkles, Sliders } from 'lucide-react';
import { formatTimecode } from '../utils/audioWaveform';

interface CoverModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentTime: number;
  coverImage: string | null;
  onSelectCover: (coverUrl: string) => void;
}

export const CoverModal: React.FC<CoverModalProps> = ({
  isOpen,
  onClose,
  currentTime,
  coverImage,
  onSelectCover,
}) => {
  const [selectedTab, setSelectedTab] = useState<'frame' | 'upload'>('frame');
  const [coverTitle, setCoverTitle] = useState('THE GREAT BLACKOUT');
  const [previewCover, setPreviewCover] = useState<string>(
    coverImage || 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?auto=format&fit=crop&w=1280&q=80'
  );

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs select-none">
      <div className="w-[520px] bg-[#1c1c1c] border border-[#333] rounded-lg shadow-2xl overflow-hidden flex flex-col text-[#e0e0e0]">
        {/* Header */}
        <div className="h-11 px-4 border-b border-[#2a2a2a] flex items-center justify-between bg-[#191919]">
          <div className="flex items-center space-x-2">
            <span className="font-semibold text-sm text-white">Edit Video Cover</span>
            <span className="text-[11px] text-[#00d2c4] bg-[#00d2c4]/10 px-2 py-0.5 rounded font-mono">
              CapCut Desktop
            </span>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded text-[#888] hover:text-white hover:bg-[#282828] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 space-y-4">
          {/* Cover Preview Frame */}
          <div className="relative aspect-video w-full rounded-md overflow-hidden bg-black border border-[#333] flex items-center justify-center group shadow-inner">
            <img
              src={previewCover}
              alt="Video Cover"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            {/* Title overlay simulation */}
            {coverTitle && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/25">
                <div className="text-center px-4 py-2 bg-black/60 backdrop-blur-xs rounded border border-white/20">
                  <span className="font-bold text-lg text-white tracking-wider uppercase drop-shadow-md">
                    {coverTitle}
                  </span>
                </div>
              </div>
            )}
            <div className="absolute bottom-2 left-2 text-[10px] font-mono bg-black/70 px-2 py-0.5 rounded text-white/80">
              Frame Timecode: {formatTimecode(currentTime)}
            </div>
          </div>

          {/* Quick Tabs */}
          <div className="flex space-x-2 border-b border-[#2a2a2a] pb-2">
            <button
              onClick={() => setSelectedTab('frame')}
              className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                selectedTab === 'frame'
                  ? 'bg-[#2a2a2a] text-[#00d2c4]'
                  : 'text-[#888] hover:text-white'
              }`}
            >
              Current Video Frame
            </button>
            <button
              onClick={() => setSelectedTab('upload')}
              className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                selectedTab === 'upload'
                  ? 'bg-[#2a2a2a] text-[#00d2c4]'
                  : 'text-[#888] hover:text-white'
              }`}
            >
              Custom Cover Template
            </button>
          </div>

          {/* Inputs */}
          <div className="space-y-2">
            <label className="text-xs text-[#999] block font-medium">Cover Headline</label>
            <input
              type="text"
              value={coverTitle}
              onChange={(e) => setCoverTitle(e.target.value)}
              placeholder="Enter cover title text..."
              className="w-full bg-[#141414] border border-[#333] focus:border-[#00d2c4] rounded px-3 py-1.5 text-xs text-white outline-hidden font-medium"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="h-12 px-4 border-t border-[#2a2a2a] flex items-center justify-end space-x-2 bg-[#191919]">
          <button
            onClick={onClose}
            className="px-3 py-1 rounded text-xs text-[#aaa] hover:text-white hover:bg-[#252525] transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={() => {
              onSelectCover(previewCover);
              onClose();
            }}
            className="flex items-center space-x-1 px-4 py-1.5 rounded bg-[#00d2c4] hover:bg-[#00b8ac] text-black text-xs font-bold transition-all shadow-md cursor-pointer"
          >
            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
            <span>Apply Cover</span>
          </button>
        </div>
      </div>
    </div>
  );
};
