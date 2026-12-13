import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronDown,
  Disc3,
  Download,
  Film,
  Heart,
  ListOrdered,
  Loader2,
  Mic2,
  Music2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
} from 'lucide-react';
import { api, resolveMediaUrl } from '../api/client';
import { usePlayer } from '../context/PlayerContext';
import type { RouteView, Track } from '../types/music';
import { EqSpeedPopover } from './EqSpeedPopover';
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
    ambientColor,
    mediaMode,
    videoLoading,
    videoError,
    isExpandedOpen,
    isQueueOpen,
    setExpandedOpen,
    setQueueOpen,
    switchMediaMode,
    registerVideoElement,
    togglePlay,
    seek,
    nextTrack,
    prevTrack,
    toggleShuffle,
    cycleRepeat,
  } = usePlayer();

  const [eqOpen, setEqOpen] = useState(false);
  const [motionEnabled, setMotionEnabled] = useState(true);

  const coverUrl = currentTrack?.cover_url || '';
  const canvasGifUrl = currentTrack?.canvas_gif_url || '';
  const visualUrl = coverUrl || canvasGifUrl;

  const handleCollapse = () => {
    if (mediaMode === 'video') {
      switchMediaMode('audio');
    }
    setExpandedOpen(false);
  };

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
              handleCollapse();
            }
          }}
          className="fixed inset-0 z-50 bg-[#0a0a0a] text-white flex flex-col overflow-hidden"
        >
          {/* Opaque Dynamic Ambient Gradient Layer */}
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background: `linear-gradient(180deg, ${ambientColor}55 0%, #121212 52%, #000000 100%)`,
            }}
          />
          {/* Optional Canvas GIF Blurred Animated Background */}
          {canvasGifUrl && motionEnabled && (
            <div className="absolute inset-0 pointer-events-none overflow-hidden">
              <img
                src={resolveMediaUrl(canvasGifUrl)}
                alt=""
                className="w-full h-full object-cover blur-2xl scale-110 opacity-30"
              />
              <div className="absolute inset-0 bg-black/55" />
            </div>
          )}

          {/* Top Bar */}
          <div className="h-16 px-6 flex items-center justify-between shrink-0 select-none relative z-10">
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={handleCollapse}
              title="Collapse"
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronDown className="w-5 h-5" />
            </button>

            {/* Audio | Video Segmented Pill */}
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="inline-flex items-center p-1 rounded-full bg-white/10 border border-white/10"
            >
              <button
                type="button"
                onClick={() => switchMediaMode('audio')}
                className={`px-3.5 py-1 rounded-full text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  mediaMode === 'audio'
                    ? 'bg-white text-black'
                    : 'text-neutral-300 hover:text-white'
                }`}
              >
                <Music2 className="w-3.5 h-3.5" />
                <span>Audio</span>
              </button>
              <button
                type="button"
                onClick={() => switchMediaMode('video')}
                className={`px-3.5 py-1 rounded-full text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  mediaMode === 'video'
                    ? 'bg-white text-black'
                    : 'text-neutral-300 hover:text-white'
                }`}
              >
                <Film className="w-3.5 h-3.5" />
                <span>Video</span>
              </button>
            </div>

            {canvasGifUrl ? (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => setMotionEnabled((prev) => !prev)}
                title="Toggle Canvas Motion"
                className={`px-3 h-8 rounded-full text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer ${
                  motionEnabled
                    ? 'bg-white/20 text-white'
                    : 'bg-white/10 text-neutral-400'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Motion</span>
              </button>
            ) : (
              <div className="w-10" />
            )}
          </div>

          {/* Main Content */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="flex-1 min-h-0 overflow-y-auto dark-scrollbar px-6 pb-8 flex flex-col items-center justify-center max-w-3xl w-full mx-auto gap-6 relative z-10"
          >
            {/* Cover Art / Canvas GIF OR Official MV Video Player */}
            {mediaMode === 'video' ? (
              <div className="w-full max-w-2xl aspect-video rounded-2xl overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.65)] bg-black border border-white/10 flex items-center justify-center relative">
                {videoLoading || !currentTrack.video_url ? (
                  <div className="flex flex-col items-center gap-2.5 text-neutral-300">
                    <Loader2
                      className="w-8 h-8 animate-spin"
                      style={{ color: 'var(--accent-color)' }}
                    />
                    <span className="text-xs font-semibold">
                      Loading Official Music Video...
                    </span>
                  </div>
                ) : (
                  <video
                    ref={registerVideoElement}
                    src={resolveMediaUrl(currentTrack.video_url)}
                    playsInline
                    onClick={togglePlay}
                    className="w-full h-full object-contain cursor-pointer"
                  />
                )}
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

            {videoError && (
              <p className="text-xs text-red-300 bg-red-500/10 border border-red-500/25 px-3 py-1.5 rounded-full">
                {videoError}
              </p>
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
              <div className="flex items-center justify-between text-xs font-mono text-neutral-400 tabular-nums">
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
            <div className="flex items-center justify-center gap-3 flex-wrap relative">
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
                onClick={() => {
                  setExpandedOpen(false);
                  onNavigate({ type: 'lyrics' });
                }}
                className="px-3.5 h-9 rounded-full bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
              >
                <Mic2 className="w-4 h-4" />
                <span>Lyrics</span>
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setEqOpen((prev) => !prev)}
                  className={`px-3.5 h-9 rounded-full bg-white/10 hover:bg-white/15 text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    eqOpen ? 'text-[var(--accent-color)]' : 'text-white'
                  }`}
                >
                  <Sliders className="w-4 h-4" />
                  <span>EQ &amp; Speed</span>
                </button>
                <EqSpeedPopover
                  isOpen={eqOpen}
                  onClose={() => setEqOpen(false)}
                  anchorClassName="absolute bottom-11 right-0 z-50"
                />
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
