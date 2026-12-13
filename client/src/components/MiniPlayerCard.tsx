import type { CSSProperties } from 'react';
import { Disc3, Maximize2, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { resolveMediaUrl } from '../api/client';
import { usePlayer } from '../context/PlayerContext';

const DRAG_STYLE: CSSProperties = { WebkitAppRegion: 'drag' } as CSSProperties;
const NO_DRAG_STYLE: CSSProperties = { WebkitAppRegion: 'no-drag' } as CSSProperties;

export function MiniPlayerCard() {
  const {
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    togglePlay,
    prevTrack,
    nextTrack,
  } = usePlayer();

  const coverUrl = currentTrack?.cover_url || currentTrack?.canvas_gif_url || '';
  const progressPct =
    duration > 0 ? Math.max(0, Math.min(100, (currentTime / duration) * 100)) : 0;

  const handleRestore = () => {
    const electronAPI = (
      window as unknown as {
        electronAPI?: { toggleMiniPlayer?: () => Promise<boolean> };
      }
    ).electronAPI;
    electronAPI?.toggleMiniPlayer?.().catch(() => {});
  };

  return (
    <div
      style={DRAG_STYLE}
      className="w-screen h-screen bg-[#0B0F19] border border-white/10 px-3 flex items-center gap-3 overflow-hidden select-none"
    >
      {/* Left: Square Cover Art (64x64) */}
      <div className="w-16 h-16 shrink-0 rounded-xl overflow-hidden bg-[#161D2E] flex items-center justify-center shadow-lg">
        {coverUrl ? (
          <img
            src={resolveMediaUrl(coverUrl)}
            alt={currentTrack?.title || 'Cover'}
            className="w-full h-full object-cover"
          />
        ) : (
          <Disc3 className="w-7 h-7 text-white/75" />
        )}
      </div>

      {/* Middle: Title + Artist + Thin Progress Bar */}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-white truncate">
          {currentTrack?.title || 'Nothing playing'}
        </p>
        <p className="text-xs text-neutral-400 truncate mt-0.5">
          {currentTrack?.artist_name || 'SonicStream'}
        </p>
        <div className="mt-2 h-1 w-full rounded-full bg-white/10 overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-150"
            style={{
              width: `${progressPct}%`,
              backgroundColor: 'var(--accent-color)',
            }}
          />
        </div>
      </div>

      {/* Right: Controls */}
      <div style={NO_DRAG_STYLE} className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={prevTrack}
          title="Previous"
          className="w-7 h-7 rounded-full hover:bg-white/10 text-neutral-300 hover:text-white flex items-center justify-center cursor-pointer"
        >
          <SkipBack className="w-3.5 h-3.5 fill-current" />
        </button>

        <button
          type="button"
          onClick={togglePlay}
          title={isPlaying ? 'Pause' : 'Play'}
          className="w-8 h-8 rounded-full bg-white text-black hover:scale-105 flex items-center justify-center transition-transform cursor-pointer"
        >
          {isPlaying ? (
            <Pause className="w-3.5 h-3.5 fill-black" />
          ) : (
            <Play className="w-3.5 h-3.5 fill-black ml-0.5" />
          )}
        </button>

        <button
          type="button"
          onClick={nextTrack}
          title="Next"
          className="w-7 h-7 rounded-full hover:bg-white/10 text-neutral-300 hover:text-white flex items-center justify-center cursor-pointer"
        >
          <SkipForward className="w-3.5 h-3.5 fill-current" />
        </button>

        <button
          type="button"
          onClick={handleRestore}
          title="Expand Window"
          className="w-7 h-7 rounded-full hover:bg-white/10 text-neutral-300 hover:text-white flex items-center justify-center cursor-pointer"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
