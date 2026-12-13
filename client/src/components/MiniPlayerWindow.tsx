import { useEffect, useState, type CSSProperties } from 'react';
import {
  Disc3,
  GripHorizontal,
  Heart,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { resolveMediaUrl } from '../api/client';
import type { RepeatMode } from '../context/PlayerContext';
import type { Track } from '../types/music';

interface MiniSyncState {
  currentTrack: Track | null;
  isLiked?: boolean;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  isShuffle: boolean;
  repeatMode: RepeatMode;
  ambientColor: string;
  userQueue: Track[];
  contextQueue: Track[];
}

const DRAG_STYLE: CSSProperties = { WebkitAppRegion: 'drag' } as CSSProperties;
const NO_DRAG_STYLE: CSSProperties = { WebkitAppRegion: 'no-drag' } as CSSProperties;

function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function MiniPlayerWindow() {
  const [state, setState] = useState<MiniSyncState>({
    currentTrack: null,
    isLiked: false,
    isPlaying: false,
    currentTime: 0,
    duration: 0,
    isShuffle: false,
    repeatMode: 'off',
    ambientColor: '#1DB954',
    userQueue: [],
    contextQueue: [],
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [useBackgroundColor, setUseBackgroundColor] = useState(true);
  const [showQueue, setShowQueue] = useState(false);

  useEffect(() => {
    const electronAPI = (
      window as unknown as {
        electronAPI?: {
          onMiniState?: (cb: (s: MiniSyncState) => void) => () => void;
          sendMiniCommand?: (cmd: { type: string; payload?: unknown }) => void;
        };
      }
    ).electronAPI;

    const unsub = electronAPI?.onMiniState?.((nextState) => {
      if (nextState) setState(nextState);
    });
    electronAPI?.sendMiniCommand?.({ type: 'requestSync' });
    return () => unsub?.();
  }, []);

  const sendCommand = (type: string, payload?: unknown) => {
    const electronAPI = (
      window as unknown as {
        electronAPI?: {
          sendMiniCommand?: (cmd: { type: string; payload?: unknown }) => void;
        };
      }
    ).electronAPI;
    electronAPI?.sendMiniCommand?.({ type, payload });
  };

  const closeMini = () => {
    const electronAPI = (
      window as unknown as {
        electronAPI?: { closeMiniPlayer?: () => Promise<boolean> };
      }
    ).electronAPI;
    electronAPI?.closeMiniPlayer?.().catch(() => {});
  };

  const { currentTrack, isPlaying, currentTime, duration, isShuffle, repeatMode, ambientColor } =
    state;
  const isLiked = state.isLiked ?? Boolean(currentTrack?.is_liked);
  const coverUrl = currentTrack?.cover_url || currentTrack?.canvas_gif_url || '';

  const currentIdx = currentTrack
    ? state.contextQueue.findIndex((t) => t.id === currentTrack.id)
    : -1;
  const upcoming = [
    ...state.userQueue,
    ...(currentIdx >= 0 ? state.contextQueue.slice(currentIdx + 1) : state.contextQueue),
  ].slice(0, 8);

  return (
    <div
      className="w-screen h-screen text-white flex flex-col overflow-hidden select-none relative"
      style={{
        background: useBackgroundColor
          ? `linear-gradient(180deg, ${ambientColor}55 0%, #121212 60%, #0a0a0a 100%)`
          : '#121212',
      }}
    >
      {/* Top Bar */}
      <div
        style={DRAG_STYLE}
        className="h-10 px-3 flex items-center justify-between shrink-0"
      >
        <button
          type="button"
          style={NO_DRAG_STYLE}
          onClick={() => setSettingsOpen((prev) => !prev)}
          title="Miniplayer settings"
          className="w-7 h-7 rounded-full hover:bg-white/10 text-neutral-300 hover:text-white flex items-center justify-center cursor-pointer"
        >
          <SlidersHorizontal className="w-4 h-4" />
        </button>

        <div className="flex items-center justify-center text-neutral-400">
          <GripHorizontal className="w-5 h-5" />
        </div>

        <button
          type="button"
          style={NO_DRAG_STYLE}
          onClick={closeMini}
          title="Close Mini Player"
          className="w-7 h-7 rounded-full hover:bg-white/10 text-neutral-300 hover:text-white flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Main Content */}
      <div className="flex-1 min-h-0 px-4 pb-4 flex flex-col overflow-y-auto dark-scrollbar">
        {/* Large Cover Art with Hover Overlay */}
        <div className="relative w-full aspect-square max-h-[250px] mx-auto rounded-xl overflow-hidden bg-[#181818] shadow-2xl group shrink-0">
          {coverUrl ? (
            <img
              src={resolveMediaUrl(coverUrl)}
              alt={currentTrack?.title || 'Cover'}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <Disc3 className="w-16 h-16 text-white/75" />
            </div>
          )}

          {/* Hover Transport Overlay */}
          <div className="absolute inset-0 bg-black/65 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-between p-3">
            <div className="flex justify-end">
              <span className="text-[10px] font-mono text-neutral-300 tabular-nums">
                {formatTime(currentTime)} / {formatTime(duration)}
              </span>
            </div>

            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => sendCommand('toggleShuffle')}
                className={`p-1.5 rounded-full cursor-pointer ${
                  isShuffle ? 'text-[var(--accent-color)]' : 'text-neutral-300 hover:text-white'
                }`}
              >
                <Shuffle className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => sendCommand('prev')}
                className="p-1.5 text-neutral-200 hover:text-white cursor-pointer"
              >
                <SkipBack className="w-5 h-5 fill-current" />
              </button>

              <button
                type="button"
                onClick={() => sendCommand('togglePlay')}
                className="w-11 h-11 rounded-full bg-white text-black hover:scale-105 flex items-center justify-center transition-transform cursor-pointer"
              >
                {isPlaying ? (
                  <Pause className="w-5 h-5 fill-black" />
                ) : (
                  <Play className="w-5 h-5 fill-black ml-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => sendCommand('next')}
                className="p-1.5 text-neutral-200 hover:text-white cursor-pointer"
              >
                <SkipForward className="w-5 h-5 fill-current" />
              </button>

              <button
                type="button"
                onClick={() => sendCommand('cycleRepeat')}
                className={`p-1.5 rounded-full cursor-pointer ${
                  repeatMode !== 'off'
                    ? 'text-[var(--accent-color)]'
                    : 'text-neutral-300 hover:text-white'
                }`}
              >
                {repeatMode === 'one' ? (
                  <Repeat1 className="w-4 h-4" />
                ) : (
                  <Repeat className="w-4 h-4" />
                )}
              </button>
            </div>

            <input
              type="range"
              min={0}
              max={Math.max(1, duration || 1)}
              step={0.5}
              value={Math.min(currentTime, duration || 1)}
              onChange={(e) => sendCommand('seek', Number(e.target.value))}
              className="w-full h-1 accent-[var(--accent-color)] bg-white/30 rounded-full cursor-pointer"
            />
          </div>
        </div>

        {/* Title + Artist + Like */}
        <div className="mt-3 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-white truncate">
              {currentTrack?.title || 'Nothing playing'}
            </p>
            <p className="text-xs text-neutral-400 truncate">
              {currentTrack?.artist_name || 'Select a track in SonicStream'}
            </p>
          </div>
          {currentTrack && (
            <button
              type="button"
              style={NO_DRAG_STYLE}
              onClick={() => sendCommand('toggleLike', currentTrack)}
              title={isLiked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
              className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                isLiked
                  ? 'text-[var(--accent-color)]'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <Heart
                className={`w-4 h-4 ${
                  isLiked ? 'fill-[var(--accent-color)] text-[var(--accent-color)]' : ''
                }`}
              />
            </button>
          )}
        </div>

        {/* Optional Compact Queue List */}
        {showQueue && (
          <div className="mt-3 pt-2.5 border-t border-white/10 space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 mb-1">
              Up Next
            </p>
            {upcoming.length === 0 ? (
              <p className="text-xs text-neutral-500">Queue is empty</p>
            ) : (
              upcoming.map((t, idx) => (
                <button
                  key={`${t.id}-${idx}`}
                  type="button"
                  onClick={() => sendCommand('playQueueTrack', t)}
                  className="w-full py-1 px-1.5 rounded hover:bg-white/10 flex items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-white truncate">{t.title}</p>
                    <p className="text-[10px] text-neutral-400 truncate">
                      {t.artist_name || 'Artist'}
                    </p>
                  </div>
                  <span className="text-[10px] font-mono text-neutral-400 tabular-nums shrink-0">
                    {formatTime(t.duration_sec)}
                  </span>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {/* Miniplayer Settings Overlay */}
      {settingsOpen && (
        <div className="absolute inset-0 z-30 bg-[#121212]/95 backdrop-blur-md p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-base font-bold text-white mb-4">Miniplayer settings</h3>

            <div className="space-y-4">
              <label className="flex items-center justify-between cursor-pointer">
                <div>
                  <p className="text-sm font-medium text-white">Background color</p>
                  <p className="text-xs text-neutral-400">
                    Tint background from track cover art
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={useBackgroundColor}
                  onChange={(e) => setUseBackgroundColor(e.target.checked)}
                  className="w-4 h-4 accent-[var(--accent-color)] cursor-pointer"
                />
              </label>

              <label className="flex items-center justify-between cursor-pointer">
                <div>
                  <p className="text-sm font-medium text-white">Queue</p>
                  <p className="text-xs text-neutral-400">
                    Show upcoming tracks below title
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={showQueue}
                  onChange={(e) => setShowQueue(e.target.checked)}
                  className="w-4 h-4 accent-[var(--accent-color)] cursor-pointer"
                />
              </label>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSettingsOpen(false)}
            className="w-full h-9 rounded-full text-xs font-bold text-black cursor-pointer"
            style={{ backgroundColor: 'var(--accent-color)' }}
          >
            Done
          </button>
        </div>
      )}
    </div>
  );
}
