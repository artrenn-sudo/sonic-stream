import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronDown,
  Disc3,
  Download,
  Film,
  Heart,
  ListOrdered,
  Loader2,
  Maximize2,
  Mic2,
  Minimize2,
  Music2,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  Repeat1,
  RotateCcw,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { api, resolveMediaUrl } from '../api/client';
import { usePlayer } from '../context/PlayerContext';
import type { RouteView, Track } from '../types/music';
import { parseLyrics } from '../utils/lrcParser';
import { ClickableArtists } from './ClickableArtists';
import { EqSpeedPopover } from './EqSpeedPopover';
import { WaveformCanvas } from './WaveformCanvas';

interface ExpandedPlayerOverlayProps {
  onNavigate: (view: RouteView) => void;
  onToggleLike: (track: Track) => void;
}

const SPLIT_STORAGE_KEY = 'sonic_stream_overlay_video_pct';
const MIN_VIDEO_PCT = 35;
const MAX_VIDEO_PCT = 75;

function readStoredSplitPct(): number {
  try {
    const raw = localStorage.getItem(SPLIT_STORAGE_KEY);
    if (!raw) return 56;
    const parsed = Number(raw);
    if (Number.isNaN(parsed)) return 56;
    return Math.max(MIN_VIDEO_PCT, Math.min(MAX_VIDEO_PCT, parsed));
  } catch {
    return 56;
  }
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
    videoQuality,
    volume,
    isMuted,
    playbackRate,
    isExpandedOpen,
    isQueueOpen,
    setExpandedOpen,
    setQueueOpen,
    switchMediaMode,
    changeVideoQuality,
    refreshOfficialVideo,
    retryVideoFetch,
    clearVideoError,
    reportVideoPlaybackError,
    registerVideoElement,
    togglePlay,
    seek,
    setVolume,
    toggleMute,
    setPlaybackRate,
    nextTrack,
    prevTrack,
    toggleShuffle,
    cycleRepeat,
    updateTrackLyrics,
  } = usePlayer();

  const [eqOpen, setEqOpen] = useState(false);
  const [motionEnabled, setMotionEnabled] = useState(true);
  const [inlineLyricsOpen, setInlineLyricsOpen] = useState(false);
  const [fetchingLyrics, setFetchingLyrics] = useState(false);
  const [videoWidthPct, setVideoWidthPct] = useState<number>(readStoredSplitPct);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const [isVideoFullscreen, setIsVideoFullscreen] = useState(false);
  const [videoLyricsOffset, setVideoLyricsOffset] = useState<number>(0);
  const [videoControlsVisible, setVideoControlsVisible] = useState(true);
  const [speedMenuOpen, setSpeedMenuOpen] = useState(false);
  const [qualityMenuOpen, setQualityMenuOpen] = useState(false);
  const [hudBadge, setHudBadge] = useState<string | null>(null);

  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const videoContainerRef = useRef<HTMLDivElement | null>(null);
  const activeLyricRef = useRef<HTMLButtonElement | null>(null);
  const hideControlsTimerRef = useRef<number | null>(null);
  const hudTimerRef = useRef<number | null>(null);

  const triggerHud = (text: string) => {
    setHudBadge(text);
    if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    hudTimerRef.current = window.setTimeout(() => setHudBadge(null), 1100);
  };

  const bumpVideoControls = () => {
    setVideoControlsVisible(true);
    if (hideControlsTimerRef.current) {
      window.clearTimeout(hideControlsTimerRef.current);
    }
    if (isVideoFullscreen && isPlaying && !speedMenuOpen && !qualityMenuOpen) {
      hideControlsTimerRef.current = window.setTimeout(() => {
        setVideoControlsVisible(false);
      }, 2500);
    }
  };

  useEffect(() => {
    bumpVideoControls();
    return () => {
      if (hideControlsTimerRef.current) {
        window.clearTimeout(hideControlsTimerRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isVideoFullscreen, isPlaying, speedMenuOpen, qualityMenuOpen]);

  useEffect(() => {
    if (!isExpandedOpen || mediaMode !== 'video') return;
    const onKeyHud = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key === 'ArrowUp') {
        const nextPct = Math.round(Math.min(1, volume + 0.05) * 100);
        triggerHud(`Volume ${nextPct}%`);
      } else if (e.key === 'ArrowDown') {
        const nextPct = Math.round(Math.max(0, volume - 0.05) * 100);
        triggerHud(`Volume ${nextPct}%`);
      } else if (e.key === 'ArrowLeft') {
        triggerHud('-5s');
      } else if (e.key === 'ArrowRight') {
        triggerHud('+5s');
      } else if (e.key.toLowerCase() === 'm') {
        triggerHud(isMuted ? `Volume ${Math.round(volume * 100)}%` : 'Muted');
      }
    };
    window.addEventListener('keydown', onKeyHud);
    return () => window.removeEventListener('keydown', onKeyHud);
  }, [isExpandedOpen, mediaMode, volume, isMuted]);

  useEffect(() => {
    if (!currentTrack) {
      setVideoLyricsOffset(0);
      return;
    }
    try {
      const raw = localStorage.getItem(
        `sonic_stream_video_lyrics_offset_${currentTrack.id}`
      );
      const parsed = raw ? Number(raw) : 0;
      setVideoLyricsOffset(Number.isFinite(parsed) ? parsed : 0);
    } catch {
      setVideoLyricsOffset(0);
    }
  }, [currentTrack?.id]);

  const adjustVideoLyricsOffset = (nextOffset: number) => {
    const rounded = Math.round(nextOffset * 10) / 10;
    setVideoLyricsOffset(rounded);
    if (currentTrack) {
      try {
        localStorage.setItem(
          `sonic_stream_video_lyrics_offset_${currentTrack.id}`,
          String(rounded)
        );
      } catch {
        // Ignore storage errors.
      }
    }
  };

  const coverUrl = currentTrack?.cover_url || '';
  const canvasGifUrl = currentTrack?.canvas_gif_url || '';
  const visualUrl = coverUrl || canvasGifUrl;

  // Track video container fullscreen state
  useEffect(() => {
    const handleFsChange = () => {
      setIsVideoFullscreen(
        Boolean(
          document.fullscreenElement &&
            videoContainerRef.current &&
            document.fullscreenElement === videoContainerRef.current
        )
      );
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  // Auto-fetch synced .lrc lyrics when inline lyrics panel is open
  useEffect(() => {
    if (!isExpandedOpen || !inlineLyricsOpen || !currentTrack || currentTrack.id <= 0) {
      setFetchingLyrics(false);
      return;
    }
    if (currentTrack.lyrics && currentTrack.lyrics.trim()) {
      setFetchingLyrics(false);
      return;
    }

    let active = true;
    setFetchingLyrics(true);
    api
      .getTrackLyrics(currentTrack.id)
      .then(({ lyrics }) => {
        if (active && lyrics) {
          updateTrackLyrics(currentTrack.id, lyrics);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setFetchingLyrics(false);
      });

    return () => {
      active = false;
    };
  }, [
    isExpandedOpen,
    inlineLyricsOpen,
    currentTrack?.id,
    currentTrack?.lyrics,
    updateTrackLyrics,
  ]);

  const parsedLyrics = useMemo(
    () => parseLyrics(currentTrack?.lyrics),
    [currentTrack?.lyrics]
  );

  const effectiveLyricTime =
    mediaMode === 'video'
      ? Math.max(0, currentTime + videoLyricsOffset)
      : currentTime;

  const activeLyricIdx = useMemo(() => {
    if (!parsedLyrics.isSynced || parsedLyrics.lines.length === 0) return -1;
    let idx = -1;
    for (let i = 0; i < parsedLyrics.lines.length; i++) {
      const t = parsedLyrics.lines[i].timeSec;
      if (t !== null && effectiveLyricTime >= t) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [parsedLyrics, effectiveLyricTime]);

  const activeLyricText =
    activeLyricIdx >= 0 ? parsedLyrics.lines[activeLyricIdx]?.text || '' : '';

  // Auto-scroll active lyric line into center view inside inline lyrics pane
  useEffect(() => {
    if (inlineLyricsOpen && activeLyricIdx >= 0 && activeLyricRef.current) {
      activeLyricRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [inlineLyricsOpen, activeLyricIdx]);

  // Draggable vertical resize handle logic (35% .. 75%)
  useEffect(() => {
    if (!isDraggingSplit) return;

    const onMouseMove = (e: MouseEvent) => {
      const container = splitContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const rawPct = ((e.clientX - rect.left) / rect.width) * 100;
      const clamped = Math.max(MIN_VIDEO_PCT, Math.min(MAX_VIDEO_PCT, rawPct));
      setVideoWidthPct(clamped);
      try {
        localStorage.setItem(SPLIT_STORAGE_KEY, String(Math.round(clamped * 10) / 10));
      } catch {
        // Ignore storage errors.
      }
    };

    const onMouseUp = () => {
      setIsDraggingSplit(false);
    };

    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    return () => {
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [isDraggingSplit]);

  const handleToggleVideoFullscreen = () => {
    const el = videoContainerRef.current;
    if (!el) return;
    if (document.fullscreenElement === el) {
      document.exitFullscreen().catch(() => {});
    } else {
      el.requestFullscreen().catch(() => {});
    }
  };

  const handleCollapse = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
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
          drag={isDraggingSplit ? false : 'y'}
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
          <div className="h-14 px-6 flex items-center justify-between shrink-0 select-none relative z-10">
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
              className="inline-flex items-center p-1 rounded-full bg-white/10"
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

            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="flex items-center gap-2"
            >
              {canvasGifUrl && (
                <button
                  type="button"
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
              )}

              <button
                type="button"
                onClick={() => setInlineLyricsOpen((prev) => !prev)}
                title="Toggle Side-by-Side Synced Lyrics"
                className={`px-3 h-8 rounded-full text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  inlineLyricsOpen
                    ? 'bg-[#1DB954] text-black'
                    : 'bg-white/10 hover:bg-white/20 text-white'
                }`}
              >
                <Mic2 className="w-3.5 h-3.5" />
                <span>Lyrics</span>
              </button>
            </div>
          </div>

          {/* Main Body: Single Persistent Flex Tree so <video> NEVER unmounts on Lyrics Toggle */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className={`flex-1 min-h-0 w-full mx-auto px-6 pb-6 flex flex-col justify-between gap-4 relative z-10 ${
              inlineLyricsOpen ? 'max-w-7xl' : 'max-w-4xl'
            }`}
          >
            <div
              ref={splitContainerRef}
              className="flex-1 min-h-0 flex flex-col lg:flex-row items-stretch overflow-hidden pt-2"
            >
              {/* Persistent Media Pane (Child 0 in both single and split modes) */}
              <div
                style={{ width: inlineLyricsOpen ? `${videoWidthPct}%` : '100%' }}
                className={`shrink-0 max-lg:!w-full flex flex-col items-center justify-center transition-[width] duration-150 ${
                  inlineLyricsOpen ? 'pr-1' : ''
                }`}
              >
                <div
                  ref={videoContainerRef}
                  onMouseMove={mediaMode === 'video' ? bumpVideoControls : undefined}
                  onDoubleClick={
                    mediaMode === 'video' ? handleToggleVideoFullscreen : undefined
                  }
                  className={
                    mediaMode === 'video'
                      ? `w-full ${
                          isVideoFullscreen
                            ? 'h-screen w-screen rounded-none'
                            : inlineLyricsOpen
                              ? 'aspect-video max-h-[54vh] rounded-xl'
                              : 'max-w-3xl aspect-video rounded-xl'
                        } overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.65)] bg-black flex items-center justify-center relative group`
                      : `w-full ${
                          inlineLyricsOpen ? 'max-w-[340px]' : 'max-w-sm'
                        } aspect-square rounded-xl overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.65)] bg-gradient-to-br from-emerald-600/80 to-neutral-900 flex items-center justify-center mx-auto`
                  }
                >
                  {mediaMode === 'video' ? (
                    videoLoading && !currentTrack.video_url ? (
                      <div className="flex flex-col items-center gap-2.5 text-neutral-300">
                        <Loader2
                          className="w-8 h-8 animate-spin"
                          style={{ color: 'var(--accent-color)' }}
                        />
                        <span className="text-xs font-semibold">
                          Loading Official Music Video...
                        </span>
                      </div>
                    ) : !currentTrack.video_url ? (
                      <div className="flex flex-col items-center gap-3 px-6 text-center max-w-md">
                        <p className="text-xs font-semibold text-red-300">
                          {videoError || 'Official Music Video could not be loaded.'}
                        </p>
                        <div className="flex items-center gap-2 flex-wrap justify-center">
                          <button
                            type="button"
                            onClick={retryVideoFetch}
                            className="h-8 px-3.5 rounded-full bg-[#1DB954] text-black text-xs font-bold flex items-center gap-1.5 hover:opacity-90 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Retry</span>
                          </button>
                          <button
                            type="button"
                            onClick={refreshOfficialVideo}
                            title="Find Official MV"
                            className="h-8 px-3.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>Find Official MV</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => switchMediaMode('audio')}
                            className="h-8 px-3.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-bold cursor-pointer"
                          >
                            Switch to Audio
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <video
                          key={currentTrack.id}
                          ref={registerVideoElement}
                          src={resolveMediaUrl(currentTrack.video_url)}
                          playsInline
                          onClick={togglePlay}
                          onError={() =>
                            reportVideoPlaybackError(
                              'Video stream encountered a playback error. Try Retry or another resolution.'
                            )
                          }
                          className="w-full h-full object-contain cursor-pointer"
                        />

                        {videoLoading && (
                          <div className="absolute inset-0 bg-black/50 flex flex-col items-center justify-center gap-2 pointer-events-none">
                            <Loader2
                              className="w-7 h-7 animate-spin"
                              style={{ color: 'var(--accent-color)' }}
                            />
                            <span className="text-xs font-semibold text-white">
                              Switching to {videoQuality}p...
                            </span>
                          </div>
                        )}

                        {hudBadge && (
                          <div className="absolute top-6 left-1/2 -translate-x-1/2 px-4 py-1.5 rounded-full bg-black/80 backdrop-blur-md text-white text-xs font-bold shadow-xl pointer-events-none z-30">
                            {hudBadge}
                          </div>
                        )}

                        {/* Full-Featured Custom Video Control Bar */}
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className={`absolute inset-x-0 bottom-0 px-4 pt-8 pb-3 bg-gradient-to-t from-black/90 via-black/55 to-transparent transition-opacity duration-200 z-20 ${
                            isVideoFullscreen
                              ? videoControlsVisible
                                ? 'opacity-100'
                                : 'opacity-0 pointer-events-none'
                              : 'opacity-0 group-hover:opacity-100'
                          }`}
                        >
                          {/* Interactive Video Seek Bar */}
                          <div className="flex items-center gap-2.5 mb-2.5">
                            <span className="text-[11px] font-mono text-neutral-200 tabular-nums w-10">
                              {formatTime(currentTime)}
                            </span>
                            <div className="relative flex-1 h-1.5 rounded-full bg-white/25 overflow-hidden group/seek">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${
                                    duration > 0
                                      ? Math.min(100, (currentTime / duration) * 100)
                                      : 0
                                  }%`,
                                  backgroundColor: 'var(--accent-color)',
                                }}
                              />
                              <input
                                type="range"
                                min={0}
                                max={Math.max(duration, 1)}
                                step={0.25}
                                value={Math.min(currentTime, duration || 0)}
                                onChange={(e) => seek(Number(e.target.value))}
                                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                              />
                            </div>
                            <span className="text-[11px] font-mono text-neutral-300 tabular-nums w-10 text-right">
                              {formatTime(duration)}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            {/* Left: Prev, Play/Pause, Next, Volume */}
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={prevTrack}
                                title="Previous"
                                className="w-8 h-8 rounded-full hover:bg-white/15 text-white flex items-center justify-center cursor-pointer"
                              >
                                <SkipBack className="w-4 h-4 fill-white" />
                              </button>
                              <button
                                type="button"
                                onClick={togglePlay}
                                title={isPlaying ? 'Pause' : 'Play'}
                                className="w-9 h-9 rounded-full bg-white text-black hover:scale-105 transition-transform flex items-center justify-center cursor-pointer"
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
                                className="w-8 h-8 rounded-full hover:bg-white/15 text-white flex items-center justify-center cursor-pointer"
                              >
                                <SkipForward className="w-4 h-4 fill-white" />
                              </button>

                              <div className="flex items-center gap-1.5 ml-1">
                                <button
                                  type="button"
                                  onClick={toggleMute}
                                  title={isMuted ? 'Unmute' : 'Mute'}
                                  className="w-8 h-8 rounded-full hover:bg-white/15 text-white flex items-center justify-center cursor-pointer"
                                >
                                  {isMuted || volume === 0 ? (
                                    <VolumeX className="w-4 h-4 text-neutral-300" />
                                  ) : (
                                    <Volume2 className="w-4 h-4" />
                                  )}
                                </button>
                                <input
                                  type="range"
                                  min={0}
                                  max={1}
                                  step={0.01}
                                  value={isMuted ? 0 : volume}
                                  onChange={(e) => setVolume(Number(e.target.value))}
                                  className="w-16 sm:w-20 accent-[#1DB954] cursor-pointer"
                                />
                              </div>
                            </div>

                            {/* Right: Speed, Resolution, Inline Lyrics, Fullscreen */}
                            <div className="flex items-center gap-1.5 relative">
                              {/* Speed Selector */}
                              <div className="relative">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSpeedMenuOpen((prev) => !prev);
                                    setQualityMenuOpen(false);
                                  }}
                                  className="h-7 px-2.5 rounded-md bg-black/60 hover:bg-black/85 text-white text-[11px] font-mono font-bold cursor-pointer"
                                >
                                  {playbackRate}x
                                </button>
                                {speedMenuOpen && (
                                  <div className="absolute bottom-9 right-0 bg-[#181818] border border-white/10 rounded-lg shadow-2xl p-1 min-w-[76px] z-30">
                                    {[0.5, 0.75, 1, 1.25, 1.5, 2].map((rate) => (
                                      <button
                                        key={rate}
                                        type="button"
                                        onClick={() => {
                                          setPlaybackRate(rate);
                                          setSpeedMenuOpen(false);
                                        }}
                                        className={`w-full text-left px-2.5 py-1 rounded text-xs font-mono cursor-pointer ${
                                          playbackRate === rate
                                            ? 'bg-white/15 text-[#1DB954] font-bold'
                                            : 'text-neutral-200 hover:bg-white/10'
                                        }`}
                                      >
                                        {rate}x
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>

                              {/* Quality Selector */}
                              <div className="relative">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setQualityMenuOpen((prev) => !prev);
                                    setSpeedMenuOpen(false);
                                  }}
                                  className="h-7 px-2.5 rounded-md bg-black/60 hover:bg-black/85 text-white text-[11px] font-mono font-bold cursor-pointer"
                                >
                                  {videoQuality}p
                                </button>
                                {qualityMenuOpen && (
                                  <div className="absolute bottom-9 right-0 bg-[#181818] border border-white/10 rounded-lg shadow-2xl p-1 min-w-[80px] z-30">
                                    {(['1080', '720', '480', '360'] as const).map((q) => (
                                      <button
                                        key={q}
                                        type="button"
                                        onClick={() => {
                                          setQualityMenuOpen(false);
                                          if (q !== videoQuality) {
                                            changeVideoQuality(q);
                                          }
                                        }}
                                        className={`w-full text-left px-2.5 py-1 rounded text-xs font-mono cursor-pointer ${
                                          videoQuality === q
                                            ? 'bg-white/15 text-[#1DB954] font-bold'
                                            : 'text-neutral-200 hover:bg-white/10'
                                        }`}
                                      >
                                        {q}p
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>

                              <button
                                type="button"
                                disabled={videoLoading}
                                onClick={refreshOfficialVideo}
                                title="Find Official MV"
                                className="w-8 h-8 rounded-full bg-black/60 hover:bg-black/85 text-white flex items-center justify-center cursor-pointer transition-colors disabled:opacity-50"
                              >
                                <RefreshCw
                                  className={`w-3.5 h-3.5 ${
                                    videoLoading ? 'animate-spin' : ''
                                  }`}
                                />
                              </button>

                              <button
                                type="button"
                                onClick={() => setInlineLyricsOpen((prev) => !prev)}
                                title="Toggle Synced Lyrics"
                                className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                                  inlineLyricsOpen
                                    ? 'bg-[#1DB954] text-black'
                                    : 'bg-black/60 hover:bg-black/85 text-white'
                                }`}
                              >
                                <Mic2 className="w-3.5 h-3.5" />
                              </button>

                              <button
                                type="button"
                                onClick={handleToggleVideoFullscreen}
                                title={
                                  isVideoFullscreen ? 'Exit Fullscreen' : 'Fullscreen Video'
                                }
                                className="w-8 h-8 rounded-full bg-black/60 hover:bg-black/85 text-white flex items-center justify-center cursor-pointer transition-colors"
                              >
                                {isVideoFullscreen ? (
                                  <Minimize2 className="w-4 h-4" />
                                ) : (
                                  <Maximize2 className="w-4 h-4" />
                                )}
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* Optional Subtle Floating Current-Lyric Subtitle in Fullscreen */}
                        {isVideoFullscreen && inlineLyricsOpen && activeLyricText && (
                          <div className="absolute inset-x-0 bottom-20 flex justify-center px-8 pointer-events-none">
                            <div className="px-6 py-2.5 rounded-full bg-black/75 backdrop-blur-sm text-white text-lg sm:text-2xl font-bold text-center shadow-2xl max-w-4xl">
                              {activeLyricText}
                            </div>
                          </div>
                        )}
                      </>
                    )
                  ) : visualUrl ? (
                    <img
                      src={resolveMediaUrl(visualUrl)}
                      alt={currentTrack.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Disc3 className="w-28 h-28 text-white/85" />
                  )}
                </div>

                {videoError && Boolean(currentTrack.video_url) && (
                  <div className="mt-2.5 flex items-center gap-2.5 flex-wrap justify-center bg-red-500/15 border border-red-500/30 px-3.5 py-2 rounded-xl max-w-xl">
                    <span className="text-xs text-red-200">{videoError}</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={retryVideoFetch}
                        className="h-6 px-2.5 rounded-full bg-[#1DB954] text-black text-[11px] font-bold flex items-center gap-1 hover:opacity-90 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Retry</span>
                      </button>
                      <button
                        type="button"
                        onClick={refreshOfficialVideo}
                        title="Find Official MV"
                        className="h-6 px-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Find Official MV</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => switchMediaMode('audio')}
                        className="h-6 px-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold cursor-pointer"
                      >
                        Switch to Audio
                      </button>
                      <button
                        type="button"
                        onClick={clearVideoError}
                        title="Dismiss"
                        className="w-6 h-6 rounded-full hover:bg-white/15 text-neutral-300 flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Sibling Resize Handle + Synced Lyrics Pane */}
              {inlineLyricsOpen && (
                <>
                  <div
                    role="separator"
                    aria-orientation="vertical"
                    title="Drag to resize Video and Lyrics columns"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setIsDraggingSplit(true);
                    }}
                    className="hidden lg:flex w-4 shrink-0 items-center justify-center cursor-col-resize group select-none"
                  >
                    <div
                      className={`w-1 h-24 rounded-full transition-colors ${
                        isDraggingSplit
                          ? 'bg-[#1DB954]'
                          : 'bg-white/15 group-hover:bg-white/45'
                      }`}
                    />
                  </div>

                  <div className="flex-1 min-w-0 min-h-0 rounded-xl bg-black/30 backdrop-blur-sm flex flex-col overflow-hidden">
                    <div className="px-5 py-3 border-b border-white/10 flex items-center justify-between gap-2 flex-wrap shrink-0">
                      <span className="text-[11px] font-bold uppercase tracking-widest text-neutral-300">
                        {parsedLyrics.isSynced ? 'Synced Lyrics' : 'Lyrics'}
                      </span>

                      {mediaMode === 'video' ? (
                        <div className="flex items-center gap-1.5 text-[11px]">
                          <span className="font-mono text-neutral-300 mr-1">
                            Sync: {videoLyricsOffset >= 0 ? `+${videoLyricsOffset.toFixed(1)}` : videoLyricsOffset.toFixed(1)}s
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              adjustVideoLyricsOffset(videoLyricsOffset - 0.5)
                            }
                            className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white font-mono cursor-pointer"
                          >
                            -0.5s
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              adjustVideoLyricsOffset(videoLyricsOffset + 0.5)
                            }
                            className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white font-mono cursor-pointer"
                          >
                            +0.5s
                          </button>
                          {videoLyricsOffset !== 0 && (
                            <button
                              type="button"
                              onClick={() => adjustVideoLyricsOffset(0)}
                              className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-neutral-300 hover:text-white cursor-pointer"
                            >
                              Reset
                            </button>
                          )}
                        </div>
                      ) : (
                        parsedLyrics.isSynced && (
                          <span className="text-[11px] text-neutral-400">
                            Click any line to seek
                          </span>
                        )
                      )}
                    </div>

                    <div className="flex-1 overflow-y-auto dark-scrollbar px-6 py-6">
                      {fetchingLyrics ? (
                        <div className="h-full flex flex-col items-center justify-center gap-2 text-neutral-300">
                          <Loader2
                            className="w-6 h-6 animate-spin"
                            style={{ color: 'var(--accent-color)' }}
                          />
                          <span className="text-xs font-medium">
                            Fetching synced lyrics...
                          </span>
                        </div>
                      ) : parsedLyrics.lines.length === 0 ? (
                        <div className="h-full flex flex-col items-center justify-center gap-2 text-neutral-400 text-center">
                          <Mic2 className="w-7 h-7 opacity-60" />
                          <p className="text-sm font-medium">
                            No lyrics available for this track yet.
                          </p>
                        </div>
                      ) : parsedLyrics.isSynced ? (
                        <div className="space-y-3.5 py-8">
                          {parsedLyrics.lines.map((line, idx) => {
                            const isActive = idx === activeLyricIdx;
                            const isPast = idx < activeLyricIdx;
                            return (
                              <button
                                key={`${line.timeSec}-${idx}`}
                                ref={isActive ? activeLyricRef : undefined}
                                type="button"
                                onClick={() => {
                                  if (line.timeSec !== null) {
                                    seek(line.timeSec);
                                  }
                                }}
                                className={`block w-full text-left text-lg sm:text-2xl font-bold leading-snug transition-all duration-200 cursor-pointer hover:text-white ${
                                  isActive
                                    ? 'text-white scale-[1.01] origin-left'
                                    : isPast
                                      ? 'text-white/35'
                                      : 'text-white/55'
                                }`}
                              >
                                {line.text}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="space-y-3 py-2">
                          {parsedLyrics.lines.map((line, idx) => (
                            <p
                              key={idx}
                              className="text-base sm:text-xl font-bold text-white/85 leading-relaxed"
                            >
                              {line.text}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Shared Bottom Transport & Waveform Dock */}
            <div className="w-full max-w-3xl mx-auto shrink-0 space-y-3.5">
              {/* Track Info */}
              <div className="w-full text-center">
                <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white truncate">
                  {currentTrack.title}
                </h2>
                <div className="flex items-center justify-center gap-2 mt-1 text-sm text-neutral-300">
                  <ClickableArtists
                    artistText={currentTrack.artist_name || 'Artist'}
                    artistId={currentTrack.artist_id}
                    onNavigate={(view) => {
                      handleCollapse();
                      onNavigate(view);
                    }}
                  />
                  {currentTrack.album_id && currentTrack.album_id > 0 && (
                    <>
                      <span className="text-neutral-500">•</span>
                      <button
                        type="button"
                        onClick={() => {
                          handleCollapse();
                          onNavigate({
                            type: 'album',
                            id: currentTrack.album_id as number,
                          });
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
              <div className="w-full space-y-1">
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
                    isShuffle
                      ? 'text-[var(--accent-color)]'
                      : 'text-neutral-400 hover:text-white'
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
                  className="w-13 h-13 rounded-full bg-white text-black hover:scale-105 flex items-center justify-center transition-transform shadow-xl cursor-pointer"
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
              <div className="flex items-center justify-center gap-2.5 flex-wrap relative">
                <button
                  type="button"
                  onClick={() => onToggleLike(currentTrack)}
                  className={`px-3.5 h-8 rounded-full bg-white/10 hover:bg-white/15 text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    currentTrack.is_liked ? 'text-[var(--accent-color)]' : 'text-white'
                  }`}
                >
                  <Heart
                    className={`w-3.5 h-3.5 ${
                      currentTrack.is_liked ? 'fill-[var(--accent-color)]' : ''
                    }`}
                  />
                  <span>{currentTrack.is_liked ? 'Liked' : 'Like'}</span>
                </button>

                {currentTrack.id > 0 && (
                  <a
                    href={api.getDownloadUrl(currentTrack.id)}
                    download
                    className="px-3.5 h-8 rounded-full bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download MP3</span>
                  </a>
                )}

                <button
                  type="button"
                  onClick={() => setQueueOpen(!isQueueOpen)}
                  className={`px-3.5 h-8 rounded-full bg-white/10 hover:bg-white/15 text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    isQueueOpen ? 'text-[var(--accent-color)]' : 'text-white'
                  }`}
                >
                  <ListOrdered className="w-3.5 h-3.5" />
                  <span>Queue</span>
                </button>

                <button
                  type="button"
                  onClick={() => setInlineLyricsOpen((prev) => !prev)}
                  className={`px-3.5 h-8 rounded-full text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                    inlineLyricsOpen
                      ? 'bg-[#1DB954]/20 text-[#1DB954]'
                      : 'bg-white/10 hover:bg-white/15 text-white'
                  }`}
                >
                  <Mic2 className="w-3.5 h-3.5" />
                  <span>Lyrics</span>
                </button>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setEqOpen((prev) => !prev)}
                    className={`px-3.5 h-8 rounded-full bg-white/10 hover:bg-white/15 text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                      eqOpen ? 'text-[var(--accent-color)]' : 'text-white'
                    }`}
                  >
                    <Sliders className="w-3.5 h-3.5" />
                    <span>EQ &amp; Speed</span>
                  </button>
                  <EqSpeedPopover
                    isOpen={eqOpen}
                    onClose={() => setEqOpen(false)}
                    anchorClassName="absolute bottom-10 right-0 z-50"
                  />
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
