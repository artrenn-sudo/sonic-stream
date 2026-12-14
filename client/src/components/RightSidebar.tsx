import { Disc3, Radio, X } from 'lucide-react';
import { resolveMediaUrl } from '../api/client';
import { usePlayer } from '../context/PlayerContext';
import type { RouteView } from '../types/music';
import { ClickableArtists } from './ClickableArtists';
import { JamSessionPanel } from './JamSessionPanel';
import { TransitionEditorPanel } from './TransitionEditorPanel';

interface RightSidebarProps {
  width: number;
  currentUserName: string;
  onClose: () => void;
  onOpenLyrics: () => void;
  onNavigate: (view: RouteView) => void;
  onShowToast: (msg: string) => void;
}

export function RightSidebar({
  width,
  currentUserName,
  onClose,
  onOpenLyrics,
  onNavigate,
  onShowToast,
}: RightSidebarProps) {
  const {
    currentTrack,
    ambientColor,
    editingTransition,
    activeJam,
    isJamPanelOpen,
    setJamPanelOpen,
  } = usePlayer();

  const visualUrl = currentTrack?.canvas_gif_url || currentTrack?.cover_url || '';
  const lyricsLines = currentTrack?.lyrics
    ? currentTrack.lyrics
        .split(/\r?\n/)
        .map((line) => line.replace(/^\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]\s*/, '').trim())
        .filter(Boolean)
        .slice(0, 6)
    : [
        'Select any track to stream',
        'high-fidelity audio and view',
        'live lyrics & waveform data.',
      ];

  if (editingTransition) {
    return (
      <aside
        style={{ width }}
        className="shrink-0 bg-[#121212] rounded-lg flex flex-col overflow-hidden"
      >
        <TransitionEditorPanel onSaved={onShowToast} />
      </aside>
    );
  }

  if (isJamPanelOpen) {
    return (
      <aside
        style={{ width }}
        className="shrink-0 bg-[#121212] rounded-lg flex flex-col overflow-hidden"
      >
        <JamSessionPanel
          currentUserName={currentUserName}
          onShowToast={onShowToast}
        />
      </aside>
    );
  }

  return (
    <aside
      style={{ width }}
      className="shrink-0 bg-[#121212] rounded-lg flex flex-col overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 py-3.5 flex items-center justify-between gap-2 shrink-0">
        <span className="text-sm font-bold text-white truncate">Now Playing</span>
        <div className="flex items-center gap-1.5">
          {activeJam && (
            <button
              type="button"
              onClick={() => setJamPanelOpen(true)}
              title={`Open Live Jam (${activeJam.code})`}
              className="px-2.5 h-7 rounded-full bg-[#1DB954]/20 text-[#1DB954] text-[11px] font-bold flex items-center gap-1 cursor-pointer"
            >
              <Radio className="w-3 h-3 animate-pulse" />
              <span>{activeJam.code}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            title="Close Now Playing"
            className="w-7 h-7 rounded-full hover:bg-[#1f1f1f] text-neutral-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto dark-scrollbar px-4 pb-4 space-y-4">
        <div className="w-full aspect-square rounded-lg overflow-hidden bg-gradient-to-br from-emerald-600/80 to-teal-950 flex items-center justify-center shadow-xl">
          {visualUrl ? (
            <img
              src={resolveMediaUrl(visualUrl)}
              alt={currentTrack?.title || 'Cover'}
              className="w-full h-full object-cover"
            />
          ) : (
            <Disc3 className="w-20 h-20 text-white/85" />
          )}
        </div>

        <div>
          <h2 className="text-xl font-bold text-white leading-tight truncate">
            {currentTrack?.title || 'Nothing playing'}
          </h2>
          {currentTrack ? (
            <ClickableArtists
              artistText={currentTrack.artist_name || 'Artist'}
              artistId={currentTrack.artist_id}
              onNavigate={onNavigate}
              className="text-sm text-neutral-400 mt-1 truncate block"
            />
          ) : (
            <p className="text-sm text-neutral-400 mt-1 truncate">
              Pick a song to start listening
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenLyrics}
          style={{
            background: `linear-gradient(135deg, ${ambientColor}44 0%, #181818 100%)`,
          }}
          className="w-full text-left rounded-lg hover:brightness-110 p-4 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-bold uppercase tracking-wider text-white/90">
              Lyrics preview
            </span>
            <span className="text-[11px] text-neutral-300">Expand</span>
          </div>
          <div className="space-y-1.5 text-sm font-semibold text-white/90 leading-relaxed">
            {lyricsLines.map((line, index) => (
              <p key={index} className="truncate">
                {line}
              </p>
            ))}
          </div>
        </button>
      </div>
    </aside>
  );
}
