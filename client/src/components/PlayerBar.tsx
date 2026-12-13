import {
  Disc3,
  Heart,
  ListOrdered,
  Maximize2,
  Mic2,
  PanelRight,
  Pause,
  Play,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { FeaturedTrack } from '../types/music';

interface PlayerBarProps {
  track: FeaturedTrack;
  isPlaying: boolean;
  isLiked: boolean;
  isShuffle: boolean;
  isRepeat: boolean;
  isRightOpen: boolean;
  isMuted: boolean;
  volume: number;
  progressSec: number;
  onTogglePlay: () => void;
  onToggleLike: () => void;
  onToggleShuffle: () => void;
  onToggleRepeat: () => void;
  onToggleRightSidebar: () => void;
  onToggleMute: () => void;
  onVolumeChange: (val: number) => void;
  onSeekChange: (sec: number) => void;
}

function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function PlayerBar({
  track,
  isPlaying,
  isLiked,
  isShuffle,
  isRepeat,
  isRightOpen,
  isMuted,
  volume,
  progressSec,
  onTogglePlay,
  onToggleLike,
  onToggleShuffle,
  onToggleRepeat,
  onToggleRightSidebar,
  onToggleMute,
  onVolumeChange,
  onSeekChange,
}: PlayerBarProps) {
  const effectiveVolume = isMuted ? 0 : volume;

  return (
    <footer className="h-20 shrink-0 bg-black px-4 flex items-center justify-between gap-4 select-none">
      {/* Left: Active Track Info */}
      <div className="flex items-center gap-3 w-[30%] min-w-[180px]">
        <div
          className={`w-14 h-14 shrink-0 rounded-md bg-gradient-to-br ${track.accentGradient} flex items-center justify-center`}
        >
          <Disc3 className="w-6 h-6 text-white/90" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-medium text-white truncate hover:underline cursor-pointer">
            {track.title}
          </p>
          <p className="text-xs text-neutral-400 truncate hover:underline cursor-pointer">
            {track.artist}
          </p>
        </div>
        <button
          type="button"
          onClick={onToggleLike}
          title={isLiked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
          className={`ml-1 p-1.5 rounded-full transition-colors cursor-pointer ${
            isLiked
              ? 'text-[var(--accent-color)]'
              : 'text-neutral-400 hover:text-white'
          }`}
        >
          <Heart className={`w-4 h-4 ${isLiked ? 'fill-[var(--accent-color)]' : ''}`} />
        </button>
      </div>

      {/* Center: Transport + Seek */}
      <div className="flex flex-col items-center justify-center gap-1.5 w-[40%] max-w-xl">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={onToggleShuffle}
            title="Shuffle"
            className={`transition-colors cursor-pointer ${
              isShuffle ? 'text-[#1DB954]' : 'text-neutral-400 hover:text-white'
            }`}
          >
            <Shuffle className="w-4 h-4" />
          </button>

          <button
            type="button"
            title="Previous"
            className="text-neutral-300 hover:text-white transition-colors cursor-pointer"
          >
            <SkipBack className="w-4 h-4 fill-current" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            title={isPlaying ? 'Pause' : 'Play'}
            className="w-8 h-8 rounded-full bg-white text-black hover:scale-105 flex items-center justify-center transition-transform cursor-pointer"
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-black" />
            ) : (
              <Play className="w-4 h-4 fill-black ml-0.5" />
            )}
          </button>

          <button
            type="button"
            title="Next"
            className="text-neutral-300 hover:text-white transition-colors cursor-pointer"
          >
            <SkipForward className="w-4 h-4 fill-current" />
          </button>

          <button
            type="button"
            onClick={onToggleRepeat}
            title="Repeat"
            className={`transition-colors cursor-pointer ${
              isRepeat ? 'text-[#1DB954]' : 'text-neutral-400 hover:text-white'
            }`}
          >
            <Repeat className="w-4 h-4" />
          </button>
        </div>

        <div className="w-full flex items-center gap-2">
          <span className="text-[11px] text-neutral-400 tabular-nums w-8 text-right">
            {formatTime(progressSec)}
          </span>
          <input
            type="range"
            min={0}
            max={track.durationSec || 180}
            value={progressSec}
            onChange={(e) => onSeekChange(Number(e.target.value))}
            aria-label="Seek track"
            className="flex-1 h-1 accent-[#1DB954] bg-neutral-700 rounded-full cursor-pointer"
          />
          <span className="text-[11px] text-neutral-400 tabular-nums w-8">
            {formatTime(track.durationSec)}
          </span>
        </div>
      </div>

      {/* Right: Utility & Volume Controls */}
      <div className="flex items-center justify-end gap-2.5 w-[30%] min-w-[200px]">
        <button
          type="button"
          title="Lyrics"
          className="text-neutral-400 hover:text-white transition-colors cursor-pointer"
        >
          <Mic2 className="w-4 h-4" />
        </button>

        <button
          type="button"
          title="Queue"
          className="text-neutral-400 hover:text-white transition-colors cursor-pointer"
        >
          <ListOrdered className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onToggleRightSidebar}
          title="Toggle Now Playing Sidebar"
          className={`transition-colors cursor-pointer ${
            isRightOpen ? 'text-[#1DB954]' : 'text-neutral-400 hover:text-white'
          }`}
        >
          <PanelRight className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onToggleMute}
          title={isMuted ? 'Unmute' : 'Mute'}
          className="text-neutral-400 hover:text-white transition-colors cursor-pointer"
        >
          {effectiveVolume === 0 ? (
            <VolumeX className="w-4 h-4" />
          ) : (
            <Volume2 className="w-4 h-4" />
          )}
        </button>

        <input
          type="range"
          min={0}
          max={100}
          value={effectiveVolume}
          onChange={(e) => onVolumeChange(Number(e.target.value))}
          aria-label="Volume"
          className="w-24 h-1 accent-[#1DB954] bg-neutral-700 rounded-full cursor-pointer"
        />

        <button
          type="button"
          title="Expand"
          className="text-neutral-400 hover:text-white transition-colors cursor-pointer"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
      </div>
    </footer>
  );
}
