import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useMotionValue, useTransform } from 'framer-motion';
import {
  ChevronUp,
  Disc3,
  Heart,
  ListOrdered,
  Maximize2,
  Mic2,
  Minimize2,
  MonitorSpeaker,
  PanelRight,
  Pause,
  PictureInPicture2,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { resolveMediaUrl } from '../api/client';
import { usePlayer } from '../context/PlayerContext';
import type { RouteView, Track } from '../types/music';
import { ClickableArtists } from './ClickableArtists';
import { DevicePopover } from './DevicePopover';
import { EqSpeedPopover } from './EqSpeedPopover';

interface PlayerBarProps {
  isRightOpen: boolean;
  onToggleRightSidebar: () => void;
  onOpenLyrics: () => void;
  onToggleLike: (track: Track) => void;
  onNavigate: (view: RouteView) => void;
}

function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function PlayerBar({
  isRightOpen,
  onToggleRightSidebar,
  onOpenLyrics,
  onToggleLike,
  onNavigate,
}: PlayerBarProps) {
  const {
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    volume,
    isMuted,
    isShuffle,
    repeatMode,
    isQueueOpen,
    togglePlay,
    seek,
    setVolume,
    toggleMute,
    nextTrack,
    prevTrack,
    toggleShuffle,
    cycleRepeat,
    stopAndDismiss,
    setExpandedOpen,
    setQueueOpen,
  } = usePlayer();

  const barRef = useRef<HTMLDivElement | null>(null);
  const x = useMotionValue(0);
  const dragOpacity = useTransform(x, [-420, 0, 420], [0.25, 1, 0.25]);
  const [pastThreshold, setPastThreshold] = useState(false);
  const [eqOpen, setEqOpen] = useState(false);
  const [deviceOpen, setDeviceOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(Boolean(document.fullscreenElement));
  const [browserMiniOpen, setBrowserMiniOpen] = useState(false);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleToggleMiniPlayer = () => {
    const electronAPI = (
      window as unknown as {
        electronAPI?: { toggleMiniPlayer?: () => Promise<boolean> };
      }
    ).electronAPI;
    if (electronAPI?.toggleMiniPlayer) {
      electronAPI.toggleMiniPlayer().catch(() => {});
    } else {
      setBrowserMiniOpen((prev) => !prev);
    }
  };

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  const effectiveVolume = isMuted ? 0 : Math.round(volume * 100);
  const coverUrl = currentTrack?.cover_url || currentTrack?.canvas_gif_url || '';

  return (
    <AnimatePresence>
      {currentTrack && (
        <motion.footer
          ref={barRef}
          key="mini-player-bar"
          initial={{ y: 80, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 80, opacity: 0 }}
          transition={{ type: 'spring', damping: 28, stiffness: 280 }}
          drag="x"
          dragSnapToOrigin
          dragElastic={0.35}
          style={{ x, opacity: dragOpacity }}
          onDrag={(_e, info) => {
            const width = barRef.current?.offsetWidth || 900;
            setPastThreshold(Math.abs(info.offset.x) > width * 0.35);
          }}
          onDragEnd={(_e, info) => {
            const width = barRef.current?.offsetWidth || 900;
            const shouldDismiss = Math.abs(info.offset.x) > width * 0.35;
            setPastThreshold(false);
            if (shouldDismiss) {
              stopAndDismiss();
            }
          }}
          className="h-20 shrink-0 w-full bg-black px-4 flex items-center justify-between gap-4 select-none relative cursor-grab active:cursor-grabbing overflow-hidden"
        >
          {pastThreshold && (
            <div className="absolute inset-0 z-20 bg-red-950/70 backdrop-blur-[1px] flex items-center justify-center pointer-events-none">
              <span className="px-4 py-1.5 rounded-full bg-black/80 border border-red-400/40 text-xs font-bold text-red-200 tracking-wide">
                Release to stop
              </span>
            </div>
          )}

          {/* Left: Active Track Info */}
          <div className="flex items-center gap-3 w-[30%] min-w-[180px]">
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setExpandedOpen(true)}
              className="w-14 h-14 shrink-0 rounded-md overflow-hidden bg-gradient-to-br from-emerald-600/80 to-slate-900 flex items-center justify-center cursor-pointer"
              title="Open Expanded Player"
            >
              {coverUrl ? (
                <img
                  src={resolveMediaUrl(coverUrl)}
                  alt={currentTrack.title}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Disc3 className="w-6 h-6 text-white/90" />
              )}
            </button>
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="min-w-0"
            >
              <button
                type="button"
                onClick={() => setExpandedOpen(true)}
                className="block max-w-full text-left cursor-pointer"
              >
                <p className="text-sm font-medium text-white truncate hover:underline">
                  {currentTrack.title}
                </p>
              </button>
              <ClickableArtists
                artistText={currentTrack.artist_name || 'Artist'}
                artistId={currentTrack.artist_id}
                onNavigate={onNavigate}
                className="text-xs text-neutral-400 truncate block"
              />
            </div>

            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => onToggleLike(currentTrack)}
              title={currentTrack.is_liked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
              className={`ml-1 p-1.5 rounded-full transition-colors cursor-pointer ${
                currentTrack.is_liked
                  ? 'text-[var(--accent-color)]'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <Heart
                className={`w-4 h-4 ${
                  currentTrack.is_liked ? 'fill-[var(--accent-color)]' : ''
                }`}
              />
            </button>
          </div>

          {/* Center: Transport + Seek */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="flex flex-col items-center justify-center gap-1.5 w-[40%] max-w-xl"
          >
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={toggleShuffle}
                title="Shuffle"
                className={`transition-colors cursor-pointer ${
                  isShuffle ? 'text-[var(--accent-color)]' : 'text-neutral-400 hover:text-white'
                }`}
              >
                <Shuffle className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={prevTrack}
                title="Previous"
                className="text-neutral-300 hover:text-white transition-colors cursor-pointer"
              >
                <SkipBack className="w-4 h-4 fill-current" />
              </button>

              <button
                type="button"
                onClick={togglePlay}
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
                onClick={nextTrack}
                title="Next"
                className="text-neutral-300 hover:text-white transition-colors cursor-pointer"
              >
                <SkipForward className="w-4 h-4 fill-current" />
              </button>

              <button
                type="button"
                onClick={cycleRepeat}
                title={`Repeat: ${repeatMode}`}
                className={`transition-colors cursor-pointer ${
                  repeatMode !== 'off'
                    ? 'text-[var(--accent-color)]'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                {repeatMode === 'one' ? (
                  <Repeat1 className="w-4 h-4" />
                ) : (
                  <Repeat className="w-4 h-4" />
                )}
              </button>
            </div>

            <div className="w-full flex items-center gap-2">
              <span className="text-[11px] font-mono text-neutral-400 tabular-nums w-8 text-right">
                {formatTime(currentTime)}
              </span>
              <input
                type="range"
                min={0}
                max={Math.max(1, duration || 1)}
                step={0.1}
                value={Math.min(currentTime, duration || 1)}
                onChange={(e) => seek(Number(e.target.value))}
                aria-label="Seek track"
                className="flex-1 h-1 accent-[var(--accent-color)] bg-neutral-700 rounded-full cursor-pointer"
              />
              <span className="text-[11px] font-mono text-neutral-400 tabular-nums w-8">
                {formatTime(duration)}
              </span>
            </div>
          </div>

          {/* Right: Utility & Volume Controls */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="flex items-center justify-end gap-2.5 w-[30%] min-w-[220px] relative"
          >
            <button
              type="button"
              onClick={onOpenLyrics}
              title="Lyrics"
              className="text-neutral-400 hover:text-white transition-colors cursor-pointer"
            >
              <Mic2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setEqOpen((prev) => !prev)}
              title="Equalizer & Speed"
              className={`transition-colors cursor-pointer ${
                eqOpen ? 'text-[var(--accent-color)]' : 'text-neutral-400 hover:text-white'
              }`}
            >
              <Sliders className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setQueueOpen(!isQueueOpen)}
              title="Queue"
              className={`transition-colors cursor-pointer ${
                isQueueOpen ? 'text-[var(--accent-color)]' : 'text-neutral-400 hover:text-white'
              }`}
            >
              <ListOrdered className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setDeviceOpen((prev) => !prev)}
              title="Connect to a device"
              className={`transition-colors cursor-pointer ${
                deviceOpen ? 'text-[var(--accent-color)]' : 'text-neutral-400 hover:text-white'
              }`}
            >
              <MonitorSpeaker className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onToggleRightSidebar}
              title="Toggle Now Playing Sidebar"
              className={`transition-colors cursor-pointer ${
                isRightOpen ? 'text-[var(--accent-color)]' : 'text-neutral-400 hover:text-white'
              }`}
            >
              <PanelRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={toggleMute}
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
              onChange={(e) => setVolume(Number(e.target.value) / 100)}
              aria-label="Volume"
              className="w-24 h-1 accent-[var(--accent-color)] bg-neutral-700 rounded-full cursor-pointer"
            />

            <button
              type="button"
              onClick={() => setExpandedOpen(true)}
              title="Expand Now Playing"
              className="text-neutral-400 hover:text-white transition-colors cursor-pointer"
            >
              <ChevronUp className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleToggleMiniPlayer}
              title="Floating Mini-Player"
              className={`transition-colors cursor-pointer ${
                browserMiniOpen ? 'text-[var(--accent-color)]' : 'text-neutral-400 hover:text-white'
              }`}
            >
              <PictureInPicture2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleToggleFullscreen}
              title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
              className={`transition-colors cursor-pointer ${
                isFullscreen ? 'text-[var(--accent-color)]' : 'text-neutral-400 hover:text-white'
              }`}
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
          </div>
        </motion.footer>
      )}

      <EqSpeedPopover
        isOpen={eqOpen}
        onClose={() => setEqOpen(false)}
        anchorClassName="fixed bottom-24 right-6 z-50"
      />

      <DevicePopover
        isOpen={deviceOpen}
        onClose={() => setDeviceOpen(false)}
      />

      {browserMiniOpen && currentTrack && (
        <div
          key="browser-floating-mini"
          className="fixed bottom-24 right-4 z-40 w-72 rounded-xl bg-[#181818] border border-white/15 shadow-2xl p-3 flex items-center gap-3 select-none"
        >
          <div className="w-11 h-11 rounded-md overflow-hidden bg-[#242424] flex items-center justify-center shrink-0">
            {coverUrl ? (
              <img
                src={resolveMediaUrl(coverUrl)}
                alt={currentTrack.title}
                className="w-full h-full object-cover"
              />
            ) : (
              <Disc3 className="w-5 h-5 text-white/80" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-white truncate">{currentTrack.title}</p>
            <p className="text-[11px] text-neutral-400 truncate">
              {currentTrack.artist_name || 'Artist'}
            </p>
          </div>
          <button
            type="button"
            onClick={togglePlay}
            title={isPlaying ? 'Pause' : 'Play'}
            className="w-8 h-8 rounded-full bg-white text-black flex items-center justify-center shrink-0 cursor-pointer"
          >
            {isPlaying ? (
              <Pause className="w-3.5 h-3.5 fill-black" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-black ml-0.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setBrowserMiniOpen(false)}
            title="Close Mini-Player"
            className="text-neutral-400 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </AnimatePresence>
  );
}
