import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronDown,
  Disc3,
  Download,
  Heart,
  ListOrdered,
  Mic2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { api, resolveMediaUrl } from '../api/client';
import { usePlayer } from '../context/PlayerContext';
import type { RouteView, Track } from '../types/music';
import { WaveformCanvas } from './WaveformCanvas';

interface ExpandedPlayerOverlayProps {
  onNavigate: (view: RouteView) => void;
  onToggleLike: (track: Track) => void;
}

function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function ExpandedPlayerOverlay({
  onNavigate,
  onToggleLike,
}: ExpandedPlayerOverlayProps) {
  const {
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    isShuffle,
    repeatMode,
    isExpandedOpen,
    isQueueOpen,
    setExpandedOpen,
    setQueueOpen,
    togglePlay,
    seek,
    nextTrack,
    prevTrack,
    toggleShuffle,
    cycleRepeat,
  } = usePlayer();

  const [showLyrics, setShowLyrics] = useState(false);

  const visualUrl = currentTrack?.canvas_gif_url || currentTrack?.cover_url || '';

  return (
    <AnimatePresence>
      {isExpandedOpen && currentTrack && (
        <motion.div
          key="expanded-player"
          initial={{ y: '100%', opacity: 0.6 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: '100%', opacity: 0.6 }}
          transition={{ type: 'spring', damping: 30, stiffness: 280 }}
          drag="y"
          dragConstraints={{ top: 0, bottom: 300 }}
          dragElastic={{ top: 0, bottom: 0.5 }}
          onDragEnd={(_e, info) => {
            if (info.offset.y > 120 || info.velocity.y > 500) {
              setExpandedOpen(false);
            }
          }}
          className="fixed inset-0 z-40 bg-gradient-to-b from-[#1e293b] via-[#121212] to-black text-white flex flex-col overflow-hidden"
        >
          {/* Top Bar */}
          <div className="h-16 px-6 flex items-center justify-between shrink-0 select-none">
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setExpandedOpen(false)}
              title="Collapse"
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronDown className="w-5 h-5" />
            </button>

            <div className="text-center">
              <p className="text-[11px] uppercase tracking-widest text-neutral-300 font-semibold">
                Now Playing
              </p>
              <p className="text-xs text-neutral-400 truncate max-w-xs">
                {currentTrack.album_title || 'Single'}
              </p>
            </div>

            <div className="w-10" />
          </div>

          {/* Main Content */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="flex-1 min-h-0 overflow-y-auto dark-scrollbar px-6 pb-8 flex flex-col items-center justify-center max-w-3xl w-full mx-auto gap-6"
          >
            {/* Cover Art / Canvas GIF OR Lyrics Panel */}
            {showLyrics ? (
              <div className="w-full max-w-md aspect-square rounded-2xl bg-[#181818]/90 border border-white/10 p-6 overflow-y-auto dark-scrollbar shadow-2xl flex flex-col justify-center">
                <p className="text-xs font-bold uppercase tracking-wider text-neutral-400 mb-3">
                  Lyrics
                </p>
                <div className="space-y-2 text-base font-semibold text-white/90 leading-relaxed whitespace-pre-line">
                  {currentTrack.lyrics || 'No lyrics available for this track.'}
                </div>
              </div>
            ) : (
              <div className="w-full max-w-sm aspect-square rounded-2xl overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.65)] bg-gradient-to-br from-emerald-600/80 to-slate-900 flex items-center justify-center">
                {visualUrl ? (
                  <img
                    src={resolveMediaUrl(visualUrl)}
                    alt={currentTrack.title}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Disc3 className="w-28 h-28 text-white/85" />
                )}
              </div>
            )}

            {/* Track Info */}
            <div className="w-full text-center">
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white truncate">
                {currentTrack.title}
              </h2>
              <div className="flex items-center justify-center gap-2 mt-1.5 text-sm text-neutral-300">
                <button
                  type="button"
                  onClick={() => {
                    if (currentTrack.artist_id) {
                      setExpandedOpen(false);
                      onNavigate({ type: 'artist', id: currentTrack.artist_id });
                    }
                  }}
                  className="hover:underline hover:text-white cursor-pointer"
                >
                  {currentTrack.artist_name || 'Artist'}
                </button>
                {currentTrack.album_id && (
                  <>
                    <span className="text-neutral-500">•</span>
                    <button
                      type="button"
                      onClick={() => {
                        setExpandedOpen(false);
                        onNavigate({ type: 'album', id: currentTrack.album_id as number });
                      }}
                      className="hover:underline hover:text-white cursor-pointer"
                    >
                      {currentTrack.album_title || 'Album'}
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* SoundCloud Interactive Waveform */}
            <div className="w-full space-y-1.5">
              <WaveformCanvas
                fileUrl={currentTrack.file_url}
                currentTime={currentTime}
                duration={duration}
                onSeek={seek}
              />
              <div className="flex items-center justify-between text-xs text-neutral-400 tabular-nums">
                <span>{formatTime(currentTime)}</span>
                <span>{formatTime(duration)}</span>
              </div>
            </div>

            {/* Transport Controls */}
            <div className="flex items-center justify-center gap-6">
              <button
                type="button"
                onClick={toggleShuffle}
                title="Shuffle"
                className={`p-2 rounded-full transition-colors cursor-pointer ${
                  isShuffle ? 'text-[var(--accent-color)]' : 'text-neutral-400 hover:text-white'
                }`}
              >
                <Shuffle className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={prevTrack}
                title="Previous"
                className="p-2 text-neutral-200 hover:text-white transition-colors cursor-pointer"
              >
                <SkipBack className="w-6 h-6 fill-current" />
              </button>

              <button
                type="button"
                onClick={togglePlay}
                title={isPlaying ? 'Pause' : 'Play'}
                className="w-14 h-14 rounded-full bg-white text-black hover:scale-105 flex items-center justify-center transition-transform shadow-xl cursor-pointer"
              >
                {isPlaying ? (
                  <Pause className="w-6 h-6 fill-black" />
                ) : (
                  <Play className="w-6 h-6 fill-black ml-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={nextTrack}
                title="Next"
                className="p-2 text-neutral-200 hover:text-white transition-colors cursor-pointer"
              >
                <SkipForward className="w-6 h-6 fill-current" />
              </button>

              <button
                type="button"
                onClick={cycleRepeat}
                title={`Repeat: ${repeatMode}`}
                className={`p-2 rounded-full transition-colors cursor-pointer ${
                  repeatMode !== 'off'
                    ? 'text-[var(--accent-color)]'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                {repeatMode === 'one' ? (
                  <Repeat1 className="w-5 h-5" />
                ) : (
                  <Repeat className="w-5 h-5" />
                )}
              </button>
            </div>

            {/* Quick Action Row */}
            <div className="flex items-center justify-center gap-3 flex-wrap">
              <button
                type="button"
                onClick={() => onToggleLike(currentTrack)}
                className={`px-3.5 h-9 rounded-full bg-white/10 hover:bg-white/15 text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  currentTrack.is_liked ? 'text-[var(--accent-color)]' : 'text-white'
                }`}
              >
                <Heart
                  className={`w-4 h-4 ${
                    currentTrack.is_liked ? 'fill-[var(--accent-color)]' : ''
                  }`}
                />
                <span>{currentTrack.is_liked ? 'Liked' : 'Like'}</span>
              </button>

              <a
                href={api.getDownloadUrl(currentTrack.id)}
                download
                className="px-3.5 h-9 rounded-full bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Download MP3</span>
              </a>

              <button
                type="button"
                onClick={() => setQueueOpen(!isQueueOpen)}
                className={`px-3.5 h-9 rounded-full bg-white/10 hover:bg-white/15 text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  isQueueOpen ? 'text-[var(--accent-color)]' : 'text-white'
                }`}
              >
                <ListOrdered className="w-4 h-4" />
                <span>Queue</span>
              </button>

              <button
                type="button"
                onClick={() => setShowLyrics((prev) => !prev)}
                className={`px-3.5 h-9 rounded-full bg-white/10 hover:bg-white/15 text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  showLyrics ? 'text-[var(--accent-color)]' : 'text-white'
                }`}
              >
                <Mic2 className="w-4 h-4" />
                <span>Lyrics</span>
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
