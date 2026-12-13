import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { api, resolveMediaUrl } from '../api/client';
import type { Track } from '../types/music';
import { extractDominantColor } from '../utils/ambientColor';

export type RepeatMode = 'off' | 'all' | 'one';
export type MediaMode = 'audio' | 'video';

export const EQ_BANDS = [
  { freq: 60, label: '60Hz', type: 'lowshelf' as BiquadFilterType },
  { freq: 230, label: '230Hz', type: 'peaking' as BiquadFilterType },
  { freq: 910, label: '910Hz', type: 'peaking' as BiquadFilterType },
  { freq: 3600, label: '3.6kHz', type: 'peaking' as BiquadFilterType },
  { freq: 14000, label: '14kHz', type: 'highshelf' as BiquadFilterType },
];

export const EQ_PRESETS: Record<string, [number, number, number, number, number]> = {
  Flat: [0, 0, 0, 0, 0],
  'Bass Boost': [6, 4, 0, 1, 2],
  Vocal: [-2, -1, 4, 5, 2],
  Pop: [2, 3, 1, 3, 4],
  Electronic: [5, 3, -1, 4, 5],
};

interface PlayerContextValue {
  currentTrack: Track | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  isShuffle: boolean;
  repeatMode: RepeatMode;
  playbackRate: number;
  eqGains: [number, number, number, number, number];
  eqPreset: string;
  ambientColor: string;
  selectedDeviceId: string;
  isMixingEnabled: boolean;
  crossfadeSec: number;
  previewNoticeVisible: boolean;
  mediaMode: MediaMode;
  videoLoading: boolean;
  videoError: string | null;
  loadingSpotifyId: string | null;
  recentlyPlayed: Track[];
  userQueue: Track[];
  contextQueue: Track[];
  contextLabel: string;
  isExpandedOpen: boolean;
  isQueueOpen: boolean;
  playTrack: (track: Track, contextList?: Track[], label?: string) => void;
  togglePlay: () => void;
  seek: (seconds: number) => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setPlaybackRate: (rate: number) => void;
  setEqBand: (index: number, gainDb: number) => void;
  applyEqPreset: (presetName: string) => void;
  setAudioOutputDevice: (deviceId: string) => void;
  setMixingEnabled: (enabled: boolean) => void;
  dismissPreviewNotice: () => void;
  switchMediaMode: (mode: MediaMode) => void;
  registerVideoElement: (el: HTMLVideoElement | null) => void;
  playNextInQueue: (track: Track) => void;
  addToQueue: (track: Track) => void;
  reorderUserQueue: (tracks: Track[]) => void;
  removeFromUserQueue: (index: number) => void;
  clearUserQueue: () => void;
  stopAndDismiss: () => void;
  setExpandedOpen: (open: boolean) => void;
  setQueueOpen: (open: boolean) => void;
  updateTrackLiked: (trackId: number, liked: boolean) => void;
  updateTrackLyrics: (trackId: number, lyrics: string) => void;
  registerLikeHandler: (handler: ((track: Track) => void) | null) => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

export function PlayerProvider({ children }: { children: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const videoSyncStateRef = useRef<{ time: number; wasPlaying: boolean }>({
    time: 0,
    wasPlaying: false,
  });
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<MediaElementAudioSourceNode | null>(null);
  const filtersRef = useRef<BiquadFilterNode[]>([]);
  const upgradingIdsRef = useRef<Set<number>>(new Set());
  const crossfadeTriggeredRef = useRef<boolean>(false);
  const likeHandlerRef = useRef<((track: Track) => void) | null>(null);

  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.8);
  const [isMuted, setIsMuted] = useState(false);
  const [isShuffle, setIsShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('off');
  const [playbackRate, setPlaybackRateState] = useState(1.0);
  const [eqGains, setEqGains] = useState<[number, number, number, number, number]>([
    0, 0, 0, 0, 0,
  ]);
  const [eqPreset, setEqPreset] = useState('Flat');
  const [ambientColor, setAmbientColor] = useState('#1DB954');
  const [selectedDeviceId, setSelectedDeviceId] = useState('default');
  const [isMixingEnabled, setIsMixingEnabled] = useState(false);
  const [crossfadeSec, setCrossfadeSec] = useState(0);
  const [previewNoticeVisible, setPreviewNoticeVisible] = useState(false);
  const [mediaMode, setMediaModeState] = useState<MediaMode>('audio');
  const [videoLoading, setVideoLoading] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [loadingSpotifyId, setLoadingSpotifyId] = useState<string | null>(null);
  const [recentlyPlayed, setRecentlyPlayed] = useState<Track[]>([]);

  const [userQueue, setUserQueue] = useState<Track[]>([]);
  const [contextQueue, setContextQueue] = useState<Track[]>([]);
  const [contextLabel, setContextLabel] = useState('Library');
  const [isExpandedOpen, setExpandedOpen] = useState(false);
  const [isQueueOpen, setQueueOpen] = useState(false);

  const stateRef = useRef({
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    volume,
    isMuted,
    isShuffle,
    repeatMode,
    eqGains,
    playbackRate,
    ambientColor,
    isMixingEnabled,
    crossfadeSec,
    mediaMode,
    userQueue,
    contextQueue,
  });
  stateRef.current = {
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    volume,
    isMuted,
    isShuffle,
    repeatMode,
    eqGains,
    playbackRate,
    ambientColor,
    isMixingEnabled,
    crossfadeSec,
    mediaMode,
    userQueue,
    contextQueue,
  };

  useEffect(() => {
    if (window.location.hash === '#/mini') return;
    api
      .getStats()
      .then((res) => setRecentlyPlayed(res.recentlyPlayed || []))
      .catch(() => {});
  }, []);

  const ensureAudioGraph = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioCtx();
    }
    const ctx = audioCtxRef.current;

    if (!sourceNodeRef.current) {
      try {
        const source = ctx.createMediaElementSource(audio);
        const filters = EQ_BANDS.map((band, idx) => {
          const filter = ctx.createBiquadFilter();
          filter.type = band.type;
          filter.frequency.value = band.freq;
          filter.Q.value = 1.0;
          filter.gain.value = stateRef.current.eqGains[idx] || 0;
          return filter;
        });

        let prevNode: AudioNode = source;
        for (const filter of filters) {
          prevNode.connect(filter);
          prevNode = filter;
        }
        prevNode.connect(ctx.destination);

        sourceNodeRef.current = source;
        filtersRef.current = filters;
      } catch {
        // Ignore if source node was already attached.
      }
    }

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }, []);

  const loadAndPlay = useCallback(
    (track: Track) => {
      const audio = audioRef.current;
      if (!audio) return;

      ensureAudioGraph();
      crossfadeTriggeredRef.current = false;
      if (videoElRef.current) {
        videoElRef.current.pause();
      }
      setMediaModeState('audio');
      setVideoLoading(false);
      setVideoError(null);

      // Auto-stream uncached Spotify-hydrated tracks on demand
      if (!track.file_url && track.spotify_id) {
        const targetSpId = track.spotify_id;
        setLoadingSpotifyId(targetSpId);
        audio.pause();
        setCurrentTrack(track);
        setCurrentTime(0);
        setDuration(track.duration_sec || 0);
        setIsPlaying(false);

        api
          .playSpotifyTrack({
            spotify_id: targetSpId,
            title: track.title,
            artist_name: track.artist_name || 'Artist',
            artist_spotify_id: '',
            album_title: track.album_title || 'Single',
            album_spotify_id: '',
            cover_url: track.cover_url || '',
            duration_sec: track.duration_sec || 0,
          })
          .then(({ track: resolved }) => {
            setUserQueue((prev) =>
              prev.map((t) =>
                t.spotify_id === targetSpId || t.id === track.id ? resolved : t
              )
            );
            setContextQueue((prev) =>
              prev.map((t) =>
                t.spotify_id === targetSpId || t.id === track.id ? resolved : t
              )
            );

            const activeAudio = audioRef.current;
            if (!activeAudio) return;
            activeAudio.src = resolveMediaUrl(resolved.file_url);
            activeAudio.volume = stateRef.current.volume;
            activeAudio.muted = stateRef.current.isMuted;
            activeAudio.playbackRate = stateRef.current.playbackRate;
            activeAudio.load();
            setCurrentTrack(resolved);
            setCurrentTime(0);
            setDuration(resolved.duration_sec || 0);
            activeAudio
              .play()
              .then(() => setIsPlaying(true))
              .catch(() => setIsPlaying(false));

            setRecentlyPlayed((prev) =>
              [resolved, ...prev.filter((t) => t.id !== resolved.id)].slice(0, 30)
            );
            api.recordHistory(resolved.id).catch(() => {});
          })
          .catch(() => {
            setIsPlaying(false);
          })
          .finally(() => {
            setLoadingSpotifyId((prev) => (prev === targetSpId ? null : prev));
          });
        return;
      }

      const src = resolveMediaUrl(track.file_url);
      audio.src = src;
      audio.volume = stateRef.current.volume;
      audio.muted = stateRef.current.isMuted;
      audio.playbackRate = stateRef.current.playbackRate;
      audio.load();
      setCurrentTrack(track);
      setCurrentTime(0);
      setDuration(track.duration_sec || 0);

      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));

      // Record listening history
      setRecentlyPlayed((prev) => [
        track,
        ...prev.filter((t) => t.id !== track.id),
      ].slice(0, 30));
      api.recordHistory(track.id).catch(() => {});

      const needsUpgrade =
        track.is_preview === 1 ||
        (!track.file_url.includes('full_') &&
          !track.file_url.includes('yt_') &&
          ((track.duration_sec > 0 && track.duration_sec <= 35) ||
            track.file_url.includes('itunes_')));

      if (needsUpgrade && !upgradingIdsRef.current.has(track.id)) {
        setPreviewNoticeVisible(true);
        upgradingIdsRef.current.add(track.id);
        api
          .upgradeTrackFull(track.id)
          .then(({ track: upgradedTrack, upgraded }) => {
            if (!upgraded || !upgradedTrack) return;

            setCurrentTrack((prev) =>
              prev && prev.id === upgradedTrack.id
                ? { ...upgradedTrack, is_liked: prev.is_liked }
                : prev
            );
            setUserQueue((prev) =>
              prev.map((t) =>
                t.id === upgradedTrack.id ? { ...upgradedTrack, is_liked: t.is_liked } : t
              )
            );
            setContextQueue((prev) =>
              prev.map((t) =>
                t.id === upgradedTrack.id ? { ...upgradedTrack, is_liked: t.is_liked } : t
              )
            );
            setRecentlyPlayed((prev) =>
              prev.map((t) =>
                t.id === upgradedTrack.id ? { ...upgradedTrack, is_liked: t.is_liked } : t
              )
            );

            const activeAudio = audioRef.current;
            if (
              activeAudio &&
              stateRef.current.currentTrack?.id === upgradedTrack.id
            ) {
              const resumeTime = activeAudio.currentTime || 0;
              const wasPlaying = !activeAudio.paused;
              const newSrc = resolveMediaUrl(upgradedTrack.file_url);

              const handleMeta = () => {
                activeAudio.removeEventListener('loadedmetadata', handleMeta);
                const maxDur = Number.isFinite(activeAudio.duration)
                  ? activeAudio.duration
                  : resumeTime;
                activeAudio.currentTime = Math.min(resumeTime, maxDur);
                setDuration(upgradedTrack.duration_sec || maxDur || 0);
                if (wasPlaying) {
                  activeAudio.play().catch(() => {});
                }
              };

              activeAudio.addEventListener('loadedmetadata', handleMeta);
              activeAudio.src = newSrc;
              activeAudio.playbackRate = stateRef.current.playbackRate;
              activeAudio.load();
            }
          })
          .catch(() => {
            // Keep playing the 30s preview gracefully if upgrade fails.
          })
          .finally(() => {
            upgradingIdsRef.current.delete(track.id);
          });
      }
    },
    [ensureAudioGraph]
  );

  const nextTrack = useCallback(() => {
    const {
      currentTrack: active,
      isShuffle: shuffle,
      repeatMode: repeat,
      userQueue: uQueue,
      contextQueue: cQueue,
    } = stateRef.current;

    if (uQueue.length > 0) {
      const [next, ...rest] = uQueue;
      setUserQueue(rest);
      loadAndPlay(next);
      return;
    }

    if (cQueue.length === 0) {
      if (repeat === 'all' && active) {
        loadAndPlay(active);
      } else {
        setIsPlaying(false);
      }
      return;
    }

    const currentIdx = active
      ? cQueue.findIndex((t) => t.id === active.id)
      : -1;

    if (shuffle && cQueue.length > 1) {
      let randIdx = Math.floor(Math.random() * cQueue.length);
      if (randIdx === currentIdx) {
        randIdx = (currentIdx + 1) % cQueue.length;
      }
      loadAndPlay(cQueue[randIdx]);
      return;
    }

    const nextIdx = currentIdx + 1;
    if (nextIdx < cQueue.length) {
      loadAndPlay(cQueue[nextIdx]);
    } else if (repeat === 'all') {
      loadAndPlay(cQueue[0]);
    } else {
      setIsPlaying(false);
    }
  }, [loadAndPlay]);

  useEffect(() => {
    const audio = new Audio();
    audio.crossOrigin = 'anonymous';
    audio.volume = 0.8;
    audioRef.current = audio;

    const onTimeUpdate = () => {
      const time = audio.currentTime || 0;
      const dur = Number.isFinite(audio.duration) ? audio.duration : 0;
      setCurrentTime(time);

      const { isMixingEnabled: mixOn, crossfadeSec: cfSec, volume: baseVol, repeatMode: rep } =
        stateRef.current;
      if (mixOn && cfSec > 0 && dur > cfSec + 2 && rep !== 'one') {
        const remaining = dur - time;
        if (remaining <= cfSec && remaining > 0.25) {
          audio.volume = Math.max(0.05, baseVol * (remaining / cfSec));
        } else if (remaining <= 0.25 && !crossfadeTriggeredRef.current) {
          crossfadeTriggeredRef.current = true;
          audio.volume = baseVol;
          nextTrack();
        }
      }
    };

    const onLoadedMetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    };
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onEnded = () => {
      audio.volume = stateRef.current.volume;
      if (stateRef.current.repeatMode === 'one') {
        audio.currentTime = 0;
        audio.play().catch(() => setIsPlaying(false));
        return;
      }
      if (!crossfadeTriggeredRef.current) {
        nextTrack();
      }
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEnded);

    return () => {
      audio.pause();
      audio.src = '';
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEnded);
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, [nextTrack]);

  // Dynamic ambient color extraction when track changes
  useEffect(() => {
    if (!currentTrack) {
      setAmbientColor('#1DB954');
      return;
    }
    let active = true;
    const cover = currentTrack.cover_url
      ? resolveMediaUrl(currentTrack.cover_url)
      : undefined;
    extractDominantColor(cover, currentTrack.title).then((color) => {
      if (active) setAmbientColor(color);
    });
    return () => {
      active = false;
    };
  }, [currentTrack]);

  const playTrack = useCallback(
    (track: Track, contextList?: Track[], label?: string) => {
      if (contextList && contextList.length > 0) {
        setContextQueue(contextList);
      } else {
        setContextQueue((prev) => (prev.length > 0 ? prev : [track]));
      }
      if (label) {
        setContextLabel(label);
      }
      loadAndPlay(track);
    },
    [loadAndPlay]
  );

  const togglePlay = useCallback(() => {
    if (!stateRef.current.currentTrack) return;
    if (stateRef.current.mediaMode === 'video' && videoElRef.current) {
      const vid = videoElRef.current;
      if (vid.paused) {
        vid.play().catch(() => setIsPlaying(false));
      } else {
        vid.pause();
      }
      return;
    }
    const audio = audioRef.current;
    if (!audio) return;
    ensureAudioGraph();
    if (audio.paused) {
      audio.play().catch(() => setIsPlaying(false));
    } else {
      audio.pause();
    }
  }, [ensureAudioGraph]);

  const seek = useCallback((seconds: number) => {
    if (stateRef.current.mediaMode === 'video' && videoElRef.current) {
      const vid = videoElRef.current;
      const clamped = Math.max(0, Math.min(seconds, vid.duration || seconds));
      vid.currentTime = clamped;
      setCurrentTime(clamped);
      return;
    }
    const audio = audioRef.current;
    if (!audio) return;
    const clamped = Math.max(0, Math.min(seconds, audio.duration || seconds));
    audio.currentTime = clamped;
    setCurrentTime(clamped);
  }, []);

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setVolumeState(clamped);
    if (clamped > 0) {
      setIsMuted(false);
    }
    if (audioRef.current) {
      audioRef.current.volume = clamped;
      audioRef.current.muted = clamped === 0;
    }
    if (videoElRef.current) {
      videoElRef.current.volume = clamped;
      videoElRef.current.muted = clamped === 0;
    }
  }, []);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      if (audioRef.current) {
        audioRef.current.muted = next;
      }
      if (videoElRef.current) {
        videoElRef.current.muted = next;
      }
      return next;
    });
  }, []);

  const prevTrack = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      setCurrentTime(0);
      return;
    }

    const { currentTrack: active, contextQueue: cQueue } = stateRef.current;
    if (cQueue.length === 0) {
      if (audio) {
        audio.currentTime = 0;
        setCurrentTime(0);
      }
      return;
    }

    const currentIdx = active
      ? cQueue.findIndex((t) => t.id === active.id)
      : -1;
    const prevIdx = currentIdx <= 0 ? cQueue.length - 1 : currentIdx - 1;
    loadAndPlay(cQueue[prevIdx]);
  }, [loadAndPlay]);

  const toggleShuffle = useCallback(() => {
    setIsShuffle((prev) => !prev);
  }, []);

  const cycleRepeat = useCallback(() => {
    setRepeatMode((prev) =>
      prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off'
    );
  }, []);

  const setPlaybackRate = useCallback((rate: number) => {
    const clamped = Math.max(0.5, Math.min(2.0, rate));
    setPlaybackRateState(clamped);
    if (audioRef.current) {
      audioRef.current.playbackRate = clamped;
    }
    if (videoElRef.current) {
      videoElRef.current.playbackRate = clamped;
    }
  }, []);

  const setEqBand = useCallback(
    (index: number, gainDb: number) => {
      const clamped = Math.max(-12, Math.min(12, gainDb));
      ensureAudioGraph();
      setEqGains((prev) => {
        const next: [number, number, number, number, number] = [...prev] as [
          number,
          number,
          number,
          number,
          number,
        ];
        next[index] = clamped;
        return next;
      });
      setEqPreset('Custom');
      if (filtersRef.current[index]) {
        filtersRef.current[index].gain.value = clamped;
      }
    },
    [ensureAudioGraph]
  );

  const applyEqPreset = useCallback(
    (presetName: string) => {
      const gains = EQ_PRESETS[presetName];
      if (!gains) return;
      ensureAudioGraph();
      setEqGains([...gains] as [number, number, number, number, number]);
      setEqPreset(presetName);
      gains.forEach((gain, idx) => {
        if (filtersRef.current[idx]) {
          filtersRef.current[idx].gain.value = gain;
        }
      });
    },
    [ensureAudioGraph]
  );

  const setAudioOutputDevice = useCallback((deviceId: string) => {
    setSelectedDeviceId(deviceId);
    const audio = audioRef.current as (HTMLAudioElement & {
      setSinkId?: (id: string) => Promise<void>;
    }) | null;
    if (audio?.setSinkId) {
      audio.setSinkId(deviceId).catch(() => {});
    }
  }, []);

  const setMixingEnabled = useCallback((enabled: boolean) => {
    setIsMixingEnabled(enabled);
    setCrossfadeSec(enabled ? 6 : 0);
  }, []);

  const dismissPreviewNotice = useCallback(() => {
    setPreviewNoticeVisible(false);
  }, []);

  const switchMediaMode = useCallback(
    (mode: MediaMode) => {
      const active = stateRef.current.currentTrack;
      if (!active) return;

      if (mode === 'audio') {
        const vid = videoElRef.current;
        const syncTime = vid ? vid.currentTime || stateRef.current.currentTime : stateRef.current.currentTime;
        const shouldPlay = vid ? !vid.paused : stateRef.current.isPlaying;
        if (vid) vid.pause();
        setMediaModeState('audio');
        setVideoLoading(false);
        setVideoError(null);

        const audio = audioRef.current;
        if (audio) {
          ensureAudioGraph();
          const maxDur = Number.isFinite(audio.duration) ? audio.duration : syncTime;
          audio.currentTime = Math.min(syncTime, maxDur);
          setCurrentTime(audio.currentTime);
          if (shouldPlay) {
            audio.play().catch(() => setIsPlaying(false));
          }
        }
        return;
      }

      // Switching to video mode
      const audio = audioRef.current;
      videoSyncStateRef.current = {
        time: audio ? audio.currentTime || 0 : stateRef.current.currentTime,
        wasPlaying: audio ? !audio.paused : stateRef.current.isPlaying,
      };
      setMediaModeState('video');
      setVideoError(null);

      if (active.video_url) {
        if (audio) audio.pause();
        return;
      }

      setVideoLoading(true);
      api
        .fetchTrackVideo(active.id)
        .then(({ video_url }) => {
          if (stateRef.current.currentTrack?.id !== active.id) return;
          if (audioRef.current) audioRef.current.pause();
          setCurrentTrack((prev) => (prev && prev.id === active.id ? { ...prev, video_url } : prev));
          setUserQueue((prev) =>
            prev.map((t) => (t.id === active.id ? { ...t, video_url } : t))
          );
          setContextQueue((prev) =>
            prev.map((t) => (t.id === active.id ? { ...t, video_url } : t))
          );
        })
        .catch((err: unknown) => {
          setVideoError(err instanceof Error ? err.message : 'Unable to load music video');
          setMediaModeState('audio');
        })
        .finally(() => {
          setVideoLoading(false);
        });
    },
    [ensureAudioGraph]
  );

  const registerVideoElement = useCallback(
    (el: HTMLVideoElement | null) => {
      const prev = videoElRef.current;
      if (prev && prev !== el) {
        prev.onloadedmetadata = null;
        prev.ontimeupdate = null;
        prev.onplay = null;
        prev.onpause = null;
        prev.onended = null;
      }
      videoElRef.current = el;
      if (!el) return;

      el.volume = stateRef.current.volume;
      el.muted = stateRef.current.isMuted;
      el.playbackRate = stateRef.current.playbackRate;

      el.onloadedmetadata = () => {
        const { time, wasPlaying } = videoSyncStateRef.current;
        const maxDur = Number.isFinite(el.duration) ? el.duration : time;
        if (Number.isFinite(el.duration) && el.duration > 0) {
          setDuration(el.duration);
        }
        el.currentTime = Math.min(time, maxDur);
        if (wasPlaying) {
          el.play().catch(() => setIsPlaying(false));
        }
      };
      el.ontimeupdate = () => {
        if (stateRef.current.mediaMode === 'video') {
          setCurrentTime(el.currentTime || 0);
        }
      };
      el.onplay = () => setIsPlaying(true);
      el.onpause = () => {
        if (stateRef.current.mediaMode === 'video') {
          setIsPlaying(false);
        }
      };
      el.onended = () => {
        if (stateRef.current.repeatMode === 'one') {
          el.currentTime = 0;
          el.play().catch(() => setIsPlaying(false));
          return;
        }
        nextTrack();
      };
    },
    [nextTrack]
  );

  // Broadcast state to Electron miniWindow
  useEffect(() => {
    if (window.location.hash === '#/mini') return;
    const electronAPI = (
      window as unknown as {
        electronAPI?: { sendMiniState?: (state: unknown) => void };
      }
    ).electronAPI;
    electronAPI?.sendMiniState?.({
      currentTrack,
      isLiked: Boolean(currentTrack?.is_liked),
      isPlaying,
      currentTime,
      duration,
      isShuffle,
      repeatMode,
      ambientColor,
      userQueue,
      contextQueue,
    });
  }, [
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    isShuffle,
    repeatMode,
    ambientColor,
    userQueue,
    contextQueue,
  ]);

  // Listen for commands from Electron miniWindow
  useEffect(() => {
    if (window.location.hash === '#/mini') return;
    const electronAPI = (
      window as unknown as {
        electronAPI?: {
          sendMiniState?: (state: unknown) => void;
          onMiniCommand?: (
            cb: (cmd: { type: string; payload?: unknown }) => void
          ) => () => void;
        };
      }
    ).electronAPI;
    if (!electronAPI?.onMiniCommand) return;

    return electronAPI.onMiniCommand((cmd) => {
      if (!cmd || !cmd.type) return;
      if (cmd.type === 'requestSync') {
        electronAPI.sendMiniState?.({
          currentTrack: stateRef.current.currentTrack,
          isLiked: Boolean(stateRef.current.currentTrack?.is_liked),
          isPlaying: stateRef.current.isPlaying,
          currentTime: stateRef.current.currentTime,
          duration: stateRef.current.duration,
          isShuffle: stateRef.current.isShuffle,
          repeatMode: stateRef.current.repeatMode,
          ambientColor: stateRef.current.ambientColor,
          userQueue: stateRef.current.userQueue,
          contextQueue: stateRef.current.contextQueue,
        });
      } else if (cmd.type === 'togglePlay') {
        togglePlay();
      } else if (cmd.type === 'next') {
        nextTrack();
      } else if (cmd.type === 'prev') {
        prevTrack();
      } else if (cmd.type === 'toggleShuffle') {
        toggleShuffle();
      } else if (cmd.type === 'cycleRepeat') {
        cycleRepeat();
      } else if (cmd.type === 'toggleLike') {
        const target =
          (cmd.payload as Track | undefined) || stateRef.current.currentTrack;
        if (target && likeHandlerRef.current) {
          likeHandlerRef.current(target);
        }
      } else if (cmd.type === 'seek' && typeof cmd.payload === 'number') {
        seek(cmd.payload);
      } else if (cmd.type === 'playQueueTrack' && cmd.payload) {
        playTrack(cmd.payload as Track);
      }
    });
  }, [togglePlay, nextTrack, prevTrack, toggleShuffle, cycleRepeat, seek, playTrack]);

  // MediaSession API for hardware/Bluetooth media keys
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;

    if (currentTrack) {
      const artwork = currentTrack.cover_url
        ? [{ src: resolveMediaUrl(currentTrack.cover_url), sizes: '512x512', type: 'image/png' }]
        : [];
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist_name || 'Sonic Stream',
        album: currentTrack.album_title || 'Single',
        artwork,
      });
    } else {
      navigator.mediaSession.metadata = null;
    }

    navigator.mediaSession.setActionHandler('play', () => togglePlay());
    navigator.mediaSession.setActionHandler('pause', () => togglePlay());
    navigator.mediaSession.setActionHandler('previoustrack', () => prevTrack());
    navigator.mediaSession.setActionHandler('nexttrack', () => nextTrack());
    navigator.mediaSession.setActionHandler('seekto', (details) => {
      if (typeof details.seekTime === 'number') {
        seek(details.seekTime);
      }
    });
  }, [currentTrack, togglePlay, prevTrack, nextTrack, seek]);

  const playNextInQueue = useCallback((track: Track) => {
    setUserQueue((prev) => [track, ...prev]);
  }, []);

  const addToQueue = useCallback((track: Track) => {
    setUserQueue((prev) => [...prev, track]);
  }, []);

  const reorderUserQueue = useCallback((tracks: Track[]) => {
    setUserQueue(tracks);
  }, []);

  const removeFromUserQueue = useCallback((index: number) => {
    setUserQueue((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const clearUserQueue = useCallback(() => {
    setUserQueue([]);
  }, []);

  const stopAndDismiss = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.src = '';
    }
    if (videoElRef.current) {
      videoElRef.current.pause();
    }
    setMediaModeState('audio');
    setVideoLoading(false);
    setVideoError(null);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setCurrentTrack(null);
    setExpandedOpen(false);
    setQueueOpen(false);
  }, []);

  const updateTrackLiked = useCallback((trackId: number, liked: boolean) => {
    setCurrentTrack((prev) =>
      prev && prev.id === trackId ? { ...prev, is_liked: liked } : prev
    );
    setUserQueue((prev) =>
      prev.map((t) => (t.id === trackId ? { ...t, is_liked: liked } : t))
    );
    setContextQueue((prev) =>
      prev.map((t) => (t.id === trackId ? { ...t, is_liked: liked } : t))
    );
    setRecentlyPlayed((prev) =>
      prev.map((t) => (t.id === trackId ? { ...t, is_liked: liked } : t))
    );
  }, []);

  const updateTrackLyrics = useCallback((trackId: number, lyrics: string) => {
    setCurrentTrack((prev) =>
      prev && prev.id === trackId ? { ...prev, lyrics } : prev
    );
    setUserQueue((prev) =>
      prev.map((t) => (t.id === trackId ? { ...t, lyrics } : t))
    );
    setContextQueue((prev) =>
      prev.map((t) => (t.id === trackId ? { ...t, lyrics } : t))
    );
  }, []);

  const registerLikeHandler = useCallback(
    (handler: ((track: Track) => void) | null) => {
      likeHandlerRef.current = handler;
    },
    []
  );

  return (
    <PlayerContext.Provider
      value={{
        currentTrack,
        isPlaying,
        currentTime,
        duration,
        volume,
        isMuted,
        isShuffle,
        repeatMode,
        playbackRate,
        eqGains,
        eqPreset,
        ambientColor,
        selectedDeviceId,
        isMixingEnabled,
        crossfadeSec,
        previewNoticeVisible,
        mediaMode,
        videoLoading,
        videoError,
        loadingSpotifyId,
        recentlyPlayed,
        userQueue,
        contextQueue,
        contextLabel,
        isExpandedOpen,
        isQueueOpen,
        playTrack,
        togglePlay,
        seek,
        setVolume,
        toggleMute,
        nextTrack,
        prevTrack,
        toggleShuffle,
        cycleRepeat,
        setPlaybackRate,
        setEqBand,
        applyEqPreset,
        setAudioOutputDevice,
        setMixingEnabled,
        dismissPreviewNotice,
        switchMediaMode,
        registerVideoElement,
        playNextInQueue,
        addToQueue,
        reorderUserQueue,
        removeFromUserQueue,
        clearUserQueue,
        stopAndDismiss,
        setExpandedOpen,
        setQueueOpen,
        updateTrackLiked,
        updateTrackLyrics,
        registerLikeHandler,
      }}
    >
      {children}
    </PlayerContext.Provider>
  );
}

export function usePlayer(): PlayerContextValue {
  const ctx = useContext(PlayerContext);
  if (!ctx) {
    throw new Error('usePlayer must be used within a PlayerProvider');
  }
  return ctx;
}
