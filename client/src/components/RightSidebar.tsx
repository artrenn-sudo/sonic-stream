import { Disc3, X } from 'lucide-react';
import { resolveMediaUrl } from '../api/client';
import { usePlayer } from '../context/PlayerContext';

interface RightSidebarProps {
  width: number;
  onClose: () => void;
}

export function RightSidebar({ width, onClose }: RightSidebarProps) {
  const { currentTrack } = usePlayer();
  const visualUrl = currentTrack?.canvas_gif_url || currentTrack?.cover_url || '';
  const lyricsLines = currentTrack?.lyrics
    ? currentTrack.lyrics.split('\n').filter(Boolean)
    : [
        'Select any track to stream',
        'high-fidelity audio and view',
        'live lyrics & waveform data.',
      ];

  return (
    <aside
      style={{ width }}
      className="shrink-0 bg-[#121212] rounded-lg flex flex-col overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 py-3.5 flex items-center justify-between gap-2 shrink-0">
        <span className="text-sm font-bold text-white truncate">Now Playing</span>
        <button
          type="button"
          onClick={onClose}
          title="Close Now Playing"
          className="w-7 h-7 rounded-full hover:bg-[#1f1f1f] text-neutral-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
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
          <p className="text-sm text-neutral-400 mt-1 truncate">
            {currentTrack?.artist_name || 'Pick a song to start listening'}
          </p>
        </div>

        <div className="rounded-lg bg-gradient-to-br from-emerald-900/70 to-[#1a2e22] border border-white/10 p-4">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-300">
              Lyrics preview
            </span>
          </div>
          <div className="space-y-1.5 text-sm font-semibold text-white/90 leading-relaxed">
            {lyricsLines.map((line, index) => (
              <p key={index}>{line}</p>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
}
