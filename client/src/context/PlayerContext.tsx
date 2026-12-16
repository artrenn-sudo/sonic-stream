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
import type {
  JamSession,
  MixCurveShape,
  MixEqMode,
  MixTransitionConfig,
  MixTransitionPreset,
  MixVolumeCurve,
  Track,
} from '../types/music';
import { extractDominantColor } from '../utils/ambientColor';

export type RepeatMode = 'off' | 'all' | 'one';
export type MediaMode = 'audio' | 'video';

const TRANSITIONS_STORAGE_KEY = 'sonic_stream_mix_transitions';
const PRIVATE_SESSION_KEY = 'sonic_stream_private_session';

export const DEFAULT_TRANSITION_CONFIG: MixTransitionConfig = {
  preset: 'Auto',
  durationSec: 5,
  volumeCurve: 'Smooth crossfade',
  outgoingCurve: 'Smooth',
  incomingCurve: 'Fast rise',
  eqMode: 'None',
  isCustom: false,
};

export function buildTransitionPairKey(fromTrack: Track, toTrack: Track): string {
  const fromId = fromTrack.spotify_id || String(fromTrack.id);
  const toId = toTrack.spotify_id || String(toTrack.id);
  return `${fromId}->${toId}`;
}

function evalSingleCurve(
  p: number,
  shape: MixCurveShape,
  isIncoming: boolean
): number {
  const t = Math.max(0, Math.min(1, p));
  if (isIncoming) {
    if (shape === 'Linear') return t;
    if (shape === 'Fast rise') {
      // Ramps slowly early, then accelerates in the second half to hit 1.0 cleanly
      return t < 0.45 ? t * 0.65 : Math.min(1, 0.2925 + Math.pow((t - 0.45) / 0.55, 0.72) * 0.7075);
    }
    if (shape === 'Fast drop') return Math.pow(t, 2.1);
    if (shape === 'Hold') return t < 0.7 ? t * 0.35 : Math.min(1, 0.245 + ((t - 0.7) / 0.3) * 0.755);
    // Smooth S-curve / Blend incoming
    return Math.sin(t * Math.PI * 0.5);
  }
  // Outgoing curve (1.0 -> 0.0)
  if (shape === 'Linear') return 1 - t;
  if (shape === 'Fast drop') return Math.pow(1 - t, 1.85);
  if (shape === 'Fast rise') return Math.cos(t * Math.PI * 0.5) * (1 - t * 0.15);
  if (shape === 'Hold') return t < 0.65 ? 1 - t * 0.25 : Math.max(0, (1 - t) / 0.35 * 0.8375);
  // Smooth outgoing: stays slightly louder through mid-crossover then dips cleanly to 0
  return Math.max(0, Math.min(1, Math.cos(t * Math.PI * 0.5) * 0.92 + (1 - t) * 0.08));
}

export function computeCrossfadeGains(
  progress: number,
  preset: MixTransitionPreset,
  volumeCurve: MixVolumeCurve,
  outgoingCurve?: MixCurveShape,
  incomingCurve?: MixCurveShape
): [number, number] {
  const p = Math.max(0, Math.min(1, progress));
  if (volumeCurve === 'Hard cut') {
    return p < 0.85
      ? [1, 0]
      : [
          Math.max(0, (1 - p) / 0.15),
          Math.min(1, (p - 0.85) / 0.15),
        ];
  }
  if (volumeCurve === 'Overlap') {
    const outG = p <= 0.45 ? 1 : Math.max(0, 1 - (p - 0.45) / 0.55);
    const inG = p >= 0.55 ? 1 : Math.min(1, p / 0.55);
    return [outG, inG];
  }

  const resolvedOut: MixCurveShape =
    outgoingCurve ||
    (preset === 'Fade' ? 'Linear' : preset === 'Rise' ? 'Fast drop' : 'Smooth');
  const resolvedIn: MixCurveShape =
    incomingCurve ||
    (preset === 'Fade' ? 'Linear' : preset === 'Rise' ? 'Fast rise' : 'Fast rise');

  const outG = Math.max(0, Math.min(1, evalSingleCurve(p, resolvedOut, false)));
  const inG = Math.max(0, Math.min(1, evalSingleCurve(p, resolvedIn, true)));
  return [outG, inG];
}

function readStoredTransitions(): Record<string, MixTransitionConfig> {
  try {
    const raw = localStorage.getItem(TRANSITIONS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function readStoredPrivateSession(): boolean {
  try {
    return localStorage.getItem(PRIVATE_SESSION_KEY) === 'true';
  } catch {
    return false;
  }
}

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
  videoQuality: '360' | '480' | '720' | '1080';
  loadingSpotifyId: string | null;
  recentlyPlayed: Track[];
  userQueue: Track[];
  contextQueue: Track[];
  contextLabel: string;
  isExpandedOpen: boolean;
  isQueueOpen: boolean;
  queueInitialTab: 'queue' | 'recent';
  isPrivateSession: boolean;
  transitionsMap: Record<string, MixTransitionConfig>;
  editingTransition: {
    pairKey: string;
    fromTrack: Track;
    toTrack: Track;
  } | null;
  activeJam: JamSession | null;
  isJamPanelOpen: boolean;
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
  changeVideoQuality: (quality: '360' | '480' | '720' | '1080', force?: boolean) => void;
  refreshOfficialVideo: () => void;
  retryVideoFetch: () => void;
  clearVideoError: () => void;
  reportVideoPlaybackError: (msg?: string) => void;
  registerVideoElement: (el: HTMLVideoElement | null) => void;
  playNextInQueue: (track: Track) => void;
  addToQueue: (track: Track) => void;
  reorderUserQueue: (tracks: Track[]) => void;
  removeFromUserQueue: (index: number) => void;
  clearUserQueue: () => void;
  stopAndDismiss: () => void;
  setExpandedOpen: (open: boolean) => void;
  setQueueOpen: (open: boolean, tab?: 'queue' | 'recent') => void;
  setPrivateSession: (enabled: boolean) => void;
  getTransitionForPair: (fromTrack: Track, toTrack: Track) => MixTransitionConfig;
  saveTransitionForPair: (pairKey: string, config: MixTransitionConfig) => void;
  resetTransitionForPair: (pairKey: string) => void;
  setEditingTransition: (
    payload: { pairKey: string; fromTrack: Track; toTrack: Track } | null
  ) => void;
  startJamSession: (hostName?: string, contextTitle?: string) => Promise<JamSession>;
  joinJamSession: (code: string, guestName?: string) => Promise<JamSession>;
  leaveJamSession: () => void;
  setJamPanelOpen: (open: boolean) => void;
  refreshStats: () => void;
  updateTrackLiked: (trackId: number, liked: boolean) => void;
  updateTrackLyrics: (trackId: number, lyrics: string) => void;
  syncCachedTrack: (resolvedTrack: Track, spotifyId?: string) => void;
  registerLikeHandler: (handler: ((track: Track) => void) | null) => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

function tracksMatch(a: Track, b: Track, spotifyId?: string): boolean {
  if (a.id > 0 && b.id > 0 && a.id === b.id) return true;
  const cleanSp = spotifyId?.trim();
  if (cleanSp && a.spotify_id && a.spotify_id.trim() === cleanSp) return true;
  if (
    a.spotify_id &&
    a.spotify_id.trim() &&
    b.spotify_id &&
    a.spotify_id.trim() === b.spotify_id.trim()
  ) {
    return true;
  }
  if ((a.id <= 0 || b.id <= 0) && a.title && b.title) {
    return (
      a.title.trim().toLowerCase() === b.title.trim().toLowerCase() &&
      String(a.artist_name || '')
        .trim()
        .toLowerCase() ===
        String(b.artist_name || '')
          .trim()
          .toLowerCase()
    );
  }
  return false;
}

export function PlayerProvider({ children }: { children: ReactNode }) {
  const decksRef = useRef<[HTMLAudioElement | null, HTMLAudioElement | null]>([null, null]);
  const deckFadeFactorsRef = useRef<[number, number]>([1, 1]);
  const deckBassFiltersRef = useRef<
    [BiquadFilterNode | null, BiquadFilterNode | null]
  >([null, null]);
  const activeDeckIdxRef = useRef<0 | 1>(0);
  const crossfadeRafRef = useRef<number | null>(null);
  const isCrossfadingRef = useRef<boolean>(false);
  const crossfadeTriggeredRef = useRef<boolean>(false);
  const prefetchingSpotifyIdsRef = useRef<Set<string>>(new Set());
  const loadTokenRef = useRef<number>(0);

  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const mediaModeRef = useRef<MediaMode>('audio');
  const videoSyncStateRef = useRef<{ time: number; wasPlaying: boolean; applied: boolean }>({
    time: 0,
    wasPlaying: false,
    applied: true,
  });

  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceNodesRef = useRef<
    [MediaElementAudioSourceNode | null, MediaElementAudioSourceNode | null]
  >([null, null]);
  const filtersRef = useRef<BiquadFilterNode[]>([]);
  const upgradingIdsRef = useRef<Set<number>>(new Set());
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
  const [videoQuality, setVideoQuality] = useState<'360' | '480' | '720' | '1080'>('720');
  const [loadingSpotifyId, setLoadingSpotifyId] = useState<string | null>(null);
  const [recentlyPlayed, setRecentlyPlayed] = useState<Track[]>([]);

  const [userQueue, setUserQueue] = useState<Track[]>([]);
  const [contextQueue, setContextQueue] = useState<Track[]>([]);
  const [contextLabel, setContextLabel] = useState('Library');
  const [isExpandedOpen, setExpandedOpen] = useState(false);
  const [isQueueOpen, setQueueOpenState] = useState(false);
  const [queueInitialTab, setQueueInitialTab] = useState<'queue' | 'recent'>('queue');
  const [isPrivateSession, setIsPrivateSessionState] = useState<boolean>(
    readStoredPrivateSession
  );
  const [transitionsMap, setTransitionsMap] = useState<
    Record<string, MixTransitionConfig>
  >(readStoredTransitions);
  const [editingTransition, setEditingTransition] = useState<{
    pairKey: string;
    fromTrack: Track;
    toTrack: Track;
  } | null>(null);
  const [activeJam, setActiveJam] = useState<JamSession | null>(null);
  const [isJamPanelOpen, setJamPanelOpen] = useState(false);

  const setQueueOpen = useCallback((open: boolean, tab?: 'queue' | 'recent') => {
    if (tab) setQueueInitialTab(tab);
    setQueueOpenState(open);
  }, []);

  const setPrivateSession = useCallback((enabled: boolean) => {
    setIsPrivateSessionState(enabled);
    try {
      localStorage.setItem(PRIVATE_SESSION_KEY, String(enabled));
    } catch {
      // Ignore storage errors.
    }
  }, []);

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
    isPrivateSession,
    transitionsMap,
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
    isPrivateSession,
    transitionsMap,
  };

  const refreshStats = useCallback(() => {
    if (window.location.hash === '#/mini') return;
    api
      .getStats()
      .then((res) => setRecentlyPlayed(res.recentlyPlayed || []))
      .catch(() => setRecentlyPlayed([]));
  }, []);

  useEffect(() => {
    refreshStats();
  }, [refreshStats]);

  const getActiveAudio = useCallback((): HTMLAudioElement | null => {
    return decksRef.current[activeDeckIdxRef.current];
  }, []);

  const applyEffectiveDeckVolumes = useCallback(
    (overrideMasterVol?: number) => {
      const masterVol =
        overrideMasterVol !== undefined ? overrideMasterVol : stateRef.current.volume;
      const muted = stateRef.current.isMuted || masterVol === 0;
      ([0, 1] as const).forEach((idx) => {
        const deck = decksRef.current[idx];
        if (deck) {
          const factor = Math.max(0, Math.min(1, deckFadeFactorsRef.current[idx]));
          deck.volume = Math.max(0, Math.min(1, masterVol * factor));
          deck.muted = muted;
        }
      });
    },
    []
  );

  const cancelCrossfade = useCallback(() => {
    if (crossfadeRafRef.current !== null) {
      cancelAnimationFrame(crossfadeRafRef.current);
      crossfadeRafRef.current = null;
    }
    const activeIdx = activeDeckIdxRef.current;
    const inactiveIdx: 0 | 1 = activeIdx === 0 ? 1 : 0;
    const inactiveDeck = decksRef.current[inactiveIdx];
    deckFadeFactorsRef.current = [1, 1];
    for (const bf of deckBassFiltersRef.current) {
      if (bf) bf.gain.value = 0;
    }
    if (inactiveDeck) {
      inactiveDeck.pause();
      inactiveDeck.currentTime = 0;
    }
    applyEffectiveDeckVolumes();
    isCrossfadingRef.current = false;
  }, [applyEffectiveDeckVolumes]);

  const pauseAllAudioDecks = useCallback(() => {
    cancelCrossfade();
    for (const deck of decksRef.current) {
      if (deck && !deck.paused) {
        deck.pause();
      }
    }
  }, [cancelCrossfade]);

  const ensureAudioGraph = useCallback(() => {
    const deckA = decksRef.current[0];
    const deckB = decksRef.current[1];
    if (!deckA || !deckB) return;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioCtx();
    }
    const ctx = audioCtxRef.current;

    if (filtersRef.current.length === 0) {
      const filters = EQ_BANDS.map((band, idx) => {
        const filter = ctx.createBiquadFilter();
        filter.type = band.type;
        filter.frequency.value = band.freq;
        filter.Q.value = 1.0;
        filter.gain.value = stateRef.current.eqGains[idx] || 0;
        return filter;
      });
      for (let i = 0; i < filters.length - 1; i++) {
        filters[i].connect(filters[i + 1]);
      }
      filters[filters.length - 1].connect(ctx.destination);
      filtersRef.current = filters;
    }

    const headFilter = filtersRef.current[0];
    if (headFilter) {
      ([0, 1] as const).forEach((idx) => {
        const deck = decksRef.current[idx];
        if (deck && !sourceNodesRef.current[idx]) {
          try {
            const srcNode = ctx.createMediaElementSource(deck);
            const bassFilter = ctx.createBiquadFilter();
            bassFilter.type = 'lowshelf';
            bassFilter.frequency.value = 180;
            bassFilter.gain.value = 0;
            srcNode.connect(bassFilter);
            bassFilter.connect(headFilter);
            sourceNodesRef.current[idx] = srcNode;
            deckBassFiltersRef.current[idx] = bassFilter;
          } catch {
            // Ignore if already bound.
          }
        }
      });
    }

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }, []);

  const syncCachedTrack = useCallback((resolvedTrack: Track, spotifyId?: string) => {
    setUserQueue((prev) =>
      prev.map((t) => (tracksMatch(t, resolvedTrack, spotifyId) ? resolvedTrack : t))
    );
    setContextQueue((prev) =>
      prev.map((t) => (tracksMatch(t, resolvedTrack, spotifyId) ? resolvedTrack : t))
    );
    setCurrentTrack((prev) =>
      prev && tracksMatch(prev, resolvedTrack, spotifyId)
        ? { ...resolvedTrack, video_url: prev.video_url || resolvedTrack.video_url }
        : prev
    );
  }, []);

  const recordTrackHistory = useCallback((track: Track) => {
    if (track.id <= 0 || stateRef.current.isPrivateSession) return;
    setRecentlyPlayed((prev) =>
      [track, ...prev.filter((t) => t.id !== track.id)].slice(0, 30)
    );
    api.recordHistory(track.id).catch(() => {});
  }, []);

  const peekNextTrack = useCallback((): Track | null => {
    const {
      currentTrack: active,
      isShuffle: shuffle,
      repeatMode: repeat,
      userQueue: uQueue,
      contextQueue: cQueue,
    } = stateRef.current;

    if (uQueue.length > 0) {
      return uQueue[0];
    }
    if (cQueue.length === 0) {
      return repeat === 'all' && active ? active : null;
    }
    const currentIdx = active
      ? cQueue.findIndex((t) => tracksMatch(t, active))
      : -1;
    if (shuffle && cQueue.length > 1) {
      const fallbackIdx = (currentIdx + 1) % cQueue.length;
      return cQueue[fallbackIdx];
    }
    const nextIdx = currentIdx + 1;
    if (nextIdx < cQueue.length) {
      return cQueue[nextIdx];
    }
    return repeat === 'all' ? cQueue[0] : null;
  }, []);

  const prefetchTrackIfNeeded = useCallback(
    (candidate: Track | null) => {
      if (!candidate || candidate.file_url || (!candidate.spotify_id && !candidate.title)) {
        return;
      }
      const spId = (candidate.spotify_id || '').trim();
      const cacheKey =
        spId ||
        `meta:${String(candidate.artist_name || '')
          .trim()
          .toLowerCase()}::${candidate.title.trim().toLowerCase()}`;
      if (prefetchingSpotifyIdsRef.current.has(cacheKey)) return;

      prefetchingSpotifyIdsRef.current.add(cacheKey);
      api
        .playSpotifyTrack({
          spotify_id: spId,
          title: candidate.title,
          artist_name: candidate.artist_name || 'Artist',
          artist_spotify_id: '',
          album_title: candidate.album_title || 'Single',
          album_spotify_id: '',
          cover_url: candidate.cover_url || '',
          duration_sec: candidate.duration_sec || 0,
          album_id: candidate.album_id || undefined,
        })
        .then(({ track: resolved }) => {
          syncCachedTrack(resolved, spId || undefined);
        })
        .catch(() => {})
        .finally(() => {
          prefetchingSpotifyIdsRef.current.delete(cacheKey);
        });
    },
    [syncCachedTrack]
  );

  const loadAndPlay = useCallback(
    (track: Track) => {
      const token = ++loadTokenRef.current;
      cancelCrossfade();
      crossfadeTriggeredRef.current = false;

      if (videoElRef.current) {
        videoElRef.current.pause();
      }
      mediaModeRef.current = 'audio';
      setMediaModeState('audio');
      setVideoLoading(false);
      setVideoError(null);

      const activeAudio = getActiveAudio();
      if (!activeAudio) return;
      ensureAudioGraph();

      // Auto-stream uncached Spotify or Chart tracks on demand
      if (!track.file_url && (track.spotify_id || track.title)) {
        const targetSpId = (track.spotify_id || '').trim();
        const loadingKey =
          targetSpId ||
          `meta:${String(track.artist_name || '')
            .trim()
            .toLowerCase()}::${track.title.trim().toLowerCase()}`;
        setLoadingSpotifyId(loadingKey);
        pauseAllAudioDecks();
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
            album_id: track.album_id || undefined,
          })
          .then(({ track: resolved }) => {
            syncCachedTrack(resolved, targetSpId || undefined);
            if (loadTokenRef.current !== token) return;

            if (mediaModeRef.current === 'video') {
              setCurrentTrack(resolved);
              return;
            }

            const deck = getActiveAudio();
            if (!deck) return;
            deck.src = resolveMediaUrl(resolved.file_url);
            deck.volume = stateRef.current.volume;
            deck.muted = stateRef.current.isMuted;
            deck.playbackRate = stateRef.current.playbackRate;
            deck.load();
            setCurrentTrack(resolved);
            setCurrentTime(0);
            setDuration(resolved.duration_sec || 0);
            deck
              .play()
              .then(() => {
                if (mediaModeRef.current === 'video') {
                  deck.pause();
                } else {
                  setIsPlaying(true);
                }
              })
              .catch(() => setIsPlaying(false));

            recordTrackHistory(resolved);
          })
          .catch(() => {
            if (loadTokenRef.current === token) {
              setIsPlaying(false);
            }
          })
          .finally(() => {
            setLoadingSpotifyId((prev) => (prev === targetSpId ? null : prev));
          });
        return;
      }

      const src = resolveMediaUrl(track.file_url);
      deckFadeFactorsRef.current = [1, 1];
      activeAudio.src = src;
      applyEffectiveDeckVolumes();
      activeAudio.playbackRate = stateRef.current.playbackRate;
      activeAudio.load();
      setCurrentTrack(track);
      setCurrentTime(0);
      setDuration(track.duration_sec || 0);

      activeAudio
        .play()
        .then(() => {
          if (mediaModeRef.current === 'video') {
            activeAudio.pause();
          } else {
            setIsPlaying(true);
          }
        })
        .catch(() => setIsPlaying(false));

      recordTrackHistory(track);

      const needsUpgrade =
        track.id > 0 &&
        (track.is_preview === 1 ||
          (!track.file_url.includes('full_') &&
            !track.file_url.includes('yt_') &&
            !track.file_url.includes('sp_') &&
            ((track.duration_sec > 0 && track.duration_sec <= 35) ||
              track.file_url.includes('itunes_'))));

      if (needsUpgrade && !upgradingIdsRef.current.has(track.id)) {
        setPreviewNoticeVisible(true);
        upgradingIdsRef.current.add(track.id);
        api
          .upgradeTrackFull(track.id)
          .then(({ track: upgradedTrack, upgraded }) => {
            if (!upgraded || !upgradedTrack) return;

            syncCachedTrack(upgradedTrack);

            const currentDeck = getActiveAudio();
            if (
              loadTokenRef.current === token &&
              mediaModeRef.current === 'audio' &&
              currentDeck &&
              stateRef.current.currentTrack?.id === upgradedTrack.id
            ) {
              const resumeTime = currentDeck.currentTime || 0;
              const wasPlaying = !currentDeck.paused;
              const newSrc = resolveMediaUrl(upgradedTrack.file_url);

              const handleMeta = () => {
                currentDeck.removeEventListener('loadedmetadata', handleMeta);
                if (mediaModeRef.current !== 'audio') {
                  currentDeck.pause();
                  return;
                }
                const maxDur = Number.isFinite(currentDeck.duration)
                  ? currentDeck.duration
                  : resumeTime;
                currentDeck.currentTime = Math.min(resumeTime, maxDur);
                setDuration(upgradedTrack.duration_sec || maxDur || 0);
                if (wasPlaying) {
                  currentDeck.play().catch(() => {});
                }
              };

              currentDeck.addEventListener('loadedmetadata', handleMeta);
              currentDeck.src = newSrc;
              currentDeck.playbackRate = stateRef.current.playbackRate;
              currentDeck.load();
            }
          })
          .catch(() => {})
          .finally(() => {
            upgradingIdsRef.current.delete(track.id);
          });
      }
    },
    [
      cancelCrossfade,
      ensureAudioGraph,
      getActiveAudio,
      pauseAllAudioDecks,
      recordTrackHistory,
      syncCachedTrack,
    ]
  );

  const resolveNextFromQueues = useCallback((): {
    next: Track | null;
    consumedUserQueue: boolean;
  } => {
    const {
      currentTrack: active,
      isShuffle: shuffle,
      repeatMode: repeat,
      userQueue: uQueue,
      contextQueue: cQueue,
    } = stateRef.current;

    if (uQueue.length > 0) {
      return { next: uQueue[0], consumedUserQueue: true };
    }

    if (cQueue.length === 0) {
      if (repeat === 'all' && active) {
        return { next: active, consumedUserQueue: false };
      }
      return { next: null, consumedUserQueue: false };
    }

    const currentIdx = active
      ? cQueue.findIndex((t) => tracksMatch(t, active))
      : -1;

    if (shuffle && cQueue.length > 1) {
      let randIdx = Math.floor(Math.random() * cQueue.length);
      if (randIdx === currentIdx) {
        randIdx = (currentIdx + 1) % cQueue.length;
      }
      return { next: cQueue[randIdx], consumedUserQueue: false };
    }

    const nextIdx = currentIdx + 1;
    if (nextIdx < cQueue.length) {
      return { next: cQueue[nextIdx], consumedUserQueue: false };
    }
    if (repeat === 'all') {
      return { next: cQueue[0], consumedUserQueue: false };
    }
    return { next: null, consumedUserQueue: false };
  }, []);

  const nextTrack = useCallback(() => {
    const { next, consumedUserQueue } = resolveNextFromQueues();
    if (consumedUserQueue) {
      setUserQueue((prev) => prev.slice(1));
    }
    if (!next) {
      setIsPlaying(false);
      return;
    }
    loadAndPlay(next);
  }, [loadAndPlay, resolveNextFromQueues]);

  const startDualDeckCrossfade = useCallback(
    (remainingSec: number) => {
      if (isCrossfadingRef.current || mediaModeRef.current !== 'audio') return;
      const currentActive = stateRef.current.currentTrack;
      const { next, consumedUserQueue } = resolveNextFromQueues();
      if (!next) return;

      // If next track isn't cached yet, fall back to normal end-of-track transition
      if (!next.file_url) {
        prefetchTrackIfNeeded(next);
        return;
      }

      const pairConfig: MixTransitionConfig =
        currentActive
          ? stateRef.current.transitionsMap[
              buildTransitionPairKey(currentActive, next)
            ] || {
              ...DEFAULT_TRANSITION_CONFIG,
              durationSec: stateRef.current.crossfadeSec || 5,
            }
          : {
              ...DEFAULT_TRANSITION_CONFIG,
              durationSec: stateRef.current.crossfadeSec || 5,
            };

      const outIdx = activeDeckIdxRef.current;
      const inIdx: 0 | 1 = outIdx === 0 ? 1 : 0;
      const outDeck = decksRef.current[outIdx];
      const inDeck = decksRef.current[inIdx];
      if (!outDeck || !inDeck) return;

      ensureAudioGraph();

      if (consumedUserQueue) {
        setUserQueue((prev) => prev.slice(1));
      }

      isCrossfadingRef.current = true;
      crossfadeTriggeredRef.current = false;
      activeDeckIdxRef.current = inIdx;

      deckFadeFactorsRef.current[outIdx] = 1;
      deckFadeFactorsRef.current[inIdx] = 0;

      inDeck.src = resolveMediaUrl(next.file_url);
      inDeck.playbackRate = stateRef.current.playbackRate;
      applyEffectiveDeckVolumes();
      inDeck.load();

      setCurrentTrack(next);
      setCurrentTime(0);
      setDuration(next.duration_sec || 0);
      recordTrackHistory(next);

      inDeck
        .play()
        .then(() => {
          if (mediaModeRef.current === 'video') {
            pauseAllAudioDecks();
            return;
          }
          setIsPlaying(true);
        })
        .catch(() => {
          cancelCrossfade();
        });

      const targetSec = Math.max(2, Math.min(12, pairConfig.durationSec || 5));
      const fadeDurationMs = Math.max(1200, Math.min(targetSec, remainingSec) * 1000);
      const startTs = performance.now();
      const useBassSwap: MixEqMode = pairConfig.eqMode;

      const step = (now: number) => {
        if (!isCrossfadingRef.current || mediaModeRef.current !== 'audio') {
          cancelCrossfade();
          return;
        }
        const progress = Math.min(1, (now - startTs) / fadeDurationMs);
        const [outGain, inGain] = computeCrossfadeGains(
          progress,
          pairConfig.preset,
          pairConfig.volumeCurve,
          pairConfig.outgoingCurve,
          pairConfig.incomingCurve
        );

        deckFadeFactorsRef.current[outIdx] = outGain;
        deckFadeFactorsRef.current[inIdx] = inGain;
        applyEffectiveDeckVolumes();

        if (useBassSwap === 'Center bass swap') {
          const outBass = deckBassFiltersRef.current[outIdx];
          const inBass = deckBassFiltersRef.current[inIdx];
          if (outBass) {
            outBass.gain.value = progress < 0.5 ? -10 * (progress * 2) : -10;
          }
          if (inBass) {
            inBass.gain.value = progress < 0.5 ? -10 : -10 * (1 - (progress - 0.5) * 2);
          }
        }

        if (progress >= 1) {
          outDeck.pause();
          outDeck.currentTime = 0;
          deckFadeFactorsRef.current = [1, 1];
          for (const bf of deckBassFiltersRef.current) {
            if (bf) bf.gain.value = 0;
          }
          applyEffectiveDeckVolumes();
          isCrossfadingRef.current = false;
          crossfadeRafRef.current = null;
          return;
        }
        crossfadeRafRef.current = requestAnimationFrame(step);
      };

      crossfadeRafRef.current = requestAnimationFrame(step);
    },
    [
      applyEffectiveDeckVolumes,
      cancelCrossfade,
      ensureAudioGraph,
      pauseAllAudioDecks,
      prefetchTrackIfNeeded,
      recordTrackHistory,
      resolveNextFromQueues,
    ]
  );

  // Initialize Dual-Deck <audio> instances
  useEffect(() => {
    const deckA = new Audio();
    const deckB = new Audio();
    deckA.crossOrigin = 'anonymous';
    deckB.crossOrigin = 'anonymous';
    deckA.volume = 0.8;
    deckB.volume = 0.8;
    decksRef.current = [deckA, deckB];

    const attachDeckListeners = (deck: HTMLAudioElement, deckIdx: 0 | 1) => {
      const onTimeUpdate = () => {
        if (mediaModeRef.current !== 'audio') return;
        if (activeDeckIdxRef.current !== deckIdx) return;

        const time = deck.currentTime || 0;
        const dur = Number.isFinite(deck.duration) ? deck.duration : 0;
        setCurrentTime(time);

        const {
          isMixingEnabled: mixOn,
          crossfadeSec: cfSec,
          repeatMode: rep,
        } = stateRef.current;

        if (mixOn && dur > 15 && rep !== 'one') {
          const remaining = dur - time;
          const upcoming = peekNextTrack();
          const activeTr = stateRef.current.currentTrack;
          const pairCfg =
            activeTr && upcoming
              ? stateRef.current.transitionsMap[
                  buildTransitionPairKey(activeTr, upcoming)
                ]
              : undefined;
          const effectiveCf = pairCfg ? pairCfg.durationSec : cfSec;

          // Pre-fetch uncached Spotify track ~18s ahead so crossfade is gapless
          if (remaining <= 18 && remaining > effectiveCf) {
            prefetchTrackIfNeeded(upcoming);
          }
          // Trigger genuine Dual-Deck A/B crossfade
          if (
            effectiveCf > 0 &&
            dur > effectiveCf + 3 &&
            remaining <= effectiveCf &&
            remaining > 0.4 &&
            !isCrossfadingRef.current &&
            !crossfadeTriggeredRef.current
          ) {
            crossfadeTriggeredRef.current = true;
            startDualDeckCrossfade(remaining);
          }
        }
      };

      const onLoadedMetadata = () => {
        if (mediaModeRef.current !== 'audio') return;
        if (activeDeckIdxRef.current !== deckIdx) return;
        if (Number.isFinite(deck.duration) && deck.duration > 0) {
          setDuration(deck.duration);
        }
      };

      const onPlay = () => {
        // Hard single-source guard: never allow <audio> to play in Video mode
        if (mediaModeRef.current === 'video') {
          deck.pause();
          return;
        }
        if (activeDeckIdxRef.current === deckIdx) {
          setIsPlaying(true);
        }
      };

      const onPause = () => {
        if (mediaModeRef.current !== 'audio') return;
        if (activeDeckIdxRef.current === deckIdx) {
          setIsPlaying(false);
        }
      };

      const onEnded = () => {
        if (activeDeckIdxRef.current !== deckIdx) {
          deck.volume = stateRef.current.volume;
          return;
        }
        if (mediaModeRef.current !== 'audio') return;

        deck.volume = stateRef.current.volume;
        if (stateRef.current.repeatMode === 'one') {
          deck.currentTime = 0;
          deck.play().catch(() => setIsPlaying(false));
          return;
        }
        nextTrack();
      };

      deck.addEventListener('timeupdate', onTimeUpdate);
      deck.addEventListener('loadedmetadata', onLoadedMetadata);
      deck.addEventListener('play', onPlay);
      deck.addEventListener('pause', onPause);
      deck.addEventListener('ended', onEnded);

      return () => {
        deck.pause();
        deck.src = '';
        deck.removeEventListener('timeupdate', onTimeUpdate);
        deck.removeEventListener('loadedmetadata', onLoadedMetadata);
        deck.removeEventListener('play', onPlay);
        deck.removeEventListener('pause', onPause);
        deck.removeEventListener('ended', onEnded);
      };
    };

    const cleanupA = attachDeckListeners(deckA, 0);
    const cleanupB = attachDeckListeners(deckB, 1);

    return () => {
      if (crossfadeRafRef.current !== null) {
        cancelAnimationFrame(crossfadeRafRef.current);
      }
      cleanupA();
      cleanupB();
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, [nextTrack, peekNextTrack, prefetchTrackIfNeeded, startDualDeckCrossfade]);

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

    if (mediaModeRef.current === 'video') {
      pauseAllAudioDecks();
      const vid = videoElRef.current;
      if (!vid) return;
      if (vid.paused) {
        vid.play().catch(() => setIsPlaying(false));
      } else {
        vid.pause();
      }
      return;
    }

    if (videoElRef.current && !videoElRef.current.paused) {
      videoElRef.current.pause();
    }
    const activeAudio = getActiveAudio();
    if (!activeAudio) return;
    ensureAudioGraph();
    if (activeAudio.paused) {
      activeAudio.play().catch(() => setIsPlaying(false));
    } else {
      cancelCrossfade();
      activeAudio.pause();
    }
  }, [cancelCrossfade, ensureAudioGraph, getActiveAudio, pauseAllAudioDecks]);

  const seek = useCallback(
    (seconds: number) => {
      const targetSec = Math.max(0, seconds);
      if (mediaModeRef.current === 'video') {
        const vid = videoElRef.current;
        if (!vid) {
          videoSyncStateRef.current.time = targetSec;
          setCurrentTime(targetSec);
          return;
        }
        const maxDur =
          Number.isFinite(vid.duration) && vid.duration > 0
            ? vid.duration
            : stateRef.current.duration || targetSec;
        const clamped = Math.max(0, Math.min(targetSec, maxDur));
        vid.currentTime = clamped;
        setCurrentTime(clamped);
        return;
      }

      cancelCrossfade();
      crossfadeTriggeredRef.current = false;
      const activeAudio = getActiveAudio();
      if (!activeAudio) return;
      const maxDur =
        Number.isFinite(activeAudio.duration) && activeAudio.duration > 0
          ? activeAudio.duration
          : stateRef.current.duration || targetSec;
      const clamped = Math.max(0, Math.min(targetSec, maxDur));
      activeAudio.currentTime = clamped;
      setCurrentTime(clamped);
    },
    [cancelCrossfade, getActiveAudio]
  );

  const setVolume = useCallback(
    (vol: number) => {
      const clamped = Math.max(0, Math.min(1, vol));
      setVolumeState(clamped);
      stateRef.current.volume = clamped;
      if (clamped > 0) {
        setIsMuted(false);
        stateRef.current.isMuted = false;
      }
      // Multiply master volume by each deck's dedicated fade factor without overwriting active ramps
      applyEffectiveDeckVolumes(clamped);
      if (videoElRef.current) {
        videoElRef.current.volume = clamped;
        videoElRef.current.muted = clamped === 0;
      }
    },
    [applyEffectiveDeckVolumes]
  );

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      for (const deck of decksRef.current) {
        if (deck) deck.muted = next;
      }
      if (videoElRef.current) {
        videoElRef.current.muted = next;
      }
      return next;
    });
  }, []);

  const prevTrack = useCallback(() => {
    if (mediaModeRef.current === 'video' && videoElRef.current) {
      if (videoElRef.current.currentTime > 3) {
        videoElRef.current.currentTime = 0;
        setCurrentTime(0);
        return;
      }
    } else {
      const activeAudio = getActiveAudio();
      if (activeAudio && activeAudio.currentTime > 3) {
        cancelCrossfade();
        activeAudio.currentTime = 0;
        setCurrentTime(0);
        return;
      }
    }

    const { currentTrack: active, contextQueue: cQueue } = stateRef.current;
    if (cQueue.length === 0) {
      seek(0);
      return;
    }

    const currentIdx = active
      ? cQueue.findIndex((t) => tracksMatch(t, active))
      : -1;
    const prevIdx = currentIdx <= 0 ? cQueue.length - 1 : currentIdx - 1;
    loadAndPlay(cQueue[prevIdx]);
  }, [cancelCrossfade, getActiveAudio, loadAndPlay, seek]);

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
    for (const deck of decksRef.current) {
      if (deck) deck.playbackRate = clamped;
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
    for (const deck of decksRef.current) {
      const sinkDeck = deck as
        | (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> })
        | null;
      if (sinkDeck?.setSinkId) {
        sinkDeck.setSinkId(deviceId).catch(() => {});
      }
    }
  }, []);

  const setMixingEnabled = useCallback(
    (enabled: boolean) => {
      if (!enabled) {
        cancelCrossfade();
      }
      setIsMixingEnabled(enabled);
      setCrossfadeSec(enabled ? 5 : 0);
    },
    [cancelCrossfade]
  );

  const dismissPreviewNotice = useCallback(() => {
    setPreviewNoticeVisible(false);
  }, []);

  const switchMediaMode = useCallback(
    (mode: MediaMode) => {
      const active = stateRef.current.currentTrack;
      if (!active) return;
      if (mediaModeRef.current === mode) return;

      if (mode === 'audio') {
        const vid = videoElRef.current;
        const hasVidReady = Boolean(vid && vid.readyState >= 1);
        const capturedTime = hasVidReady
          ? vid!.currentTime || 0
          : videoSyncStateRef.current.applied
            ? stateRef.current.currentTime
            : videoSyncStateRef.current.time;
        const capturedWasPlaying = vid
          ? !vid.paused && !vid.ended
          : videoSyncStateRef.current.wasPlaying;

        if (vid) {
          vid.pause();
        }

        mediaModeRef.current = 'audio';
        setMediaModeState('audio');
        setVideoLoading(false);
        setVideoError(null);

        const activeAudio = getActiveAudio();
        if (activeAudio && active.file_url) {
          ensureAudioGraph();
          const expectedSrc = resolveMediaUrl(active.file_url);
          const resumeAudioAtTime = () => {
            if (mediaModeRef.current !== 'audio') {
              activeAudio.pause();
              return;
            }
            const maxDur =
              Number.isFinite(activeAudio.duration) && activeAudio.duration > 0
                ? activeAudio.duration
                : capturedTime;
            activeAudio.currentTime = Math.max(0, Math.min(capturedTime, maxDur));
            setCurrentTime(activeAudio.currentTime);
            if (capturedWasPlaying) {
              activeAudio
                .play()
                .then(() => {
                  if (mediaModeRef.current === 'audio') {
                    setIsPlaying(true);
                  } else {
                    activeAudio.pause();
                  }
                })
                .catch(() => setIsPlaying(false));
            } else {
              activeAudio.pause();
              setIsPlaying(false);
            }
          };

          if (activeAudio.src !== expectedSrc) {
            const onMeta = () => {
              activeAudio.removeEventListener('loadedmetadata', onMeta);
              resumeAudioAtTime();
            };
            activeAudio.addEventListener('loadedmetadata', onMeta);
            activeAudio.src = expectedSrc;
            activeAudio.volume = stateRef.current.volume;
            activeAudio.muted = stateRef.current.isMuted;
            activeAudio.playbackRate = stateRef.current.playbackRate;
            activeAudio.load();
          } else if (activeAudio.readyState >= 1) {
            activeAudio.volume = stateRef.current.volume;
            activeAudio.muted = stateRef.current.isMuted;
            activeAudio.playbackRate = stateRef.current.playbackRate;
            resumeAudioAtTime();
          } else {
            const onMeta = () => {
              activeAudio.removeEventListener('loadedmetadata', onMeta);
              resumeAudioAtTime();
            };
            activeAudio.addEventListener('loadedmetadata', onMeta);
          }
        }
        return;
      }

      // Switching Audio -> Video: strictly pause BOTH audio decks immediately
      const activeAudio = getActiveAudio();
      const capturedTime =
        activeAudio && Number.isFinite(activeAudio.currentTime)
          ? activeAudio.currentTime
          : stateRef.current.currentTime;
      const capturedWasPlaying = activeAudio
        ? !activeAudio.paused
        : stateRef.current.isPlaying;

      videoSyncStateRef.current = {
        time: capturedTime,
        wasPlaying: capturedWasPlaying,
        applied: false,
      };

      mediaModeRef.current = 'video';
      setMediaModeState('video');
      setVideoError(null);
      pauseAllAudioDecks();
      setCurrentTime(capturedTime);

      if (active.video_url) {
        return;
      }

      if (active.id <= 0) {
        setVideoError('Play the track once to cache before loading video');
        mediaModeRef.current = 'audio';
        setMediaModeState('audio');
        return;
      }

      setIsPlaying(false);
      setVideoLoading(true);
      const requestTrackId = active.id;
      api
        .fetchTrackVideo(requestTrackId, videoQuality)
        .then(({ video_url }) => {
          setCurrentTrack((prev) =>
            prev && prev.id === requestTrackId ? { ...prev, video_url } : prev
          );
          setUserQueue((prev) =>
            prev.map((t) => (t.id === requestTrackId ? { ...t, video_url } : t))
          );
          setContextQueue((prev) =>
            prev.map((t) => (t.id === requestTrackId ? { ...t, video_url } : t))
          );
          if (mediaModeRef.current === 'video') {
            pauseAllAudioDecks();
          }
        })
        .catch((err: unknown) => {
          setVideoError(err instanceof Error ? err.message : 'Unable to load music video');
        })
        .finally(() => {
          setVideoLoading(false);
        });
    },
    [ensureAudioGraph, getActiveAudio, pauseAllAudioDecks, videoQuality]
  );

  const changeVideoQuality = useCallback(
    (quality: '360' | '480' | '720' | '1080', force = false) => {
      const active = stateRef.current.currentTrack;
      if (!active || active.id <= 0) return;

      const vid = videoElRef.current;
      const capturedTime =
        vid && Number.isFinite(vid.currentTime)
          ? vid.currentTime
          : stateRef.current.currentTime;
      const capturedWasPlaying = vid ? !vid.paused && !vid.ended : stateRef.current.isPlaying;

      mediaModeRef.current = 'video';
      setMediaModeState('video');
      setVideoQuality(quality);
      setVideoError(null);
      setVideoLoading(true);
      videoSyncStateRef.current = {
        time: capturedTime,
        wasPlaying: capturedWasPlaying,
        applied: false,
      };

      const requestTrackId = active.id;
      try {
        api
          .fetchTrackVideo(requestTrackId, quality, force)
          .then(({ video_url }) => {
            setCurrentTrack((prev) =>
              prev && prev.id === requestTrackId ? { ...prev, video_url } : prev
            );
            setUserQueue((prev) =>
              prev.map((t) => (t.id === requestTrackId ? { ...t, video_url } : t))
            );
            setContextQueue((prev) =>
              prev.map((t) => (t.id === requestTrackId ? { ...t, video_url } : t))
            );
          })
          .catch((err: unknown) => {
            setVideoError(
              err instanceof Error
                ? err.message
                : force
                  ? 'Unable to refresh Official MV'
                  : `Unable to switch resolution to ${quality}p`
            );
          })
          .finally(() => {
            setVideoLoading(false);
          });
      } catch (err: unknown) {
        setVideoLoading(false);
        setVideoError(err instanceof Error ? err.message : 'Video switch error');
      }
    },
    []
  );

  const refreshOfficialVideo = useCallback(() => {
    changeVideoQuality(videoQuality, true);
  }, [changeVideoQuality, videoQuality]);

  const retryVideoFetch = useCallback(() => {
    changeVideoQuality(videoQuality, false);
  }, [changeVideoQuality, videoQuality]);

  const clearVideoError = useCallback(() => {
    setVideoError(null);
  }, []);

  const reportVideoPlaybackError = useCallback((msg?: string) => {
    setVideoLoading(false);
    setVideoError(msg || 'Video stream failed to decode or load.');
  }, []);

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

      const applySync = () => {
        if (videoSyncStateRef.current.applied) return;
        videoSyncStateRef.current.applied = true;

        if (mediaModeRef.current !== 'video') {
          el.pause();
          return;
        }

        pauseAllAudioDecks();
        const { time, wasPlaying } = videoSyncStateRef.current;
        if (Number.isFinite(el.duration) && el.duration > 0) {
          setDuration(el.duration);
        }
        const maxDur =
          Number.isFinite(el.duration) && el.duration > 0 ? el.duration : time;
        const clamped = Math.max(0, Math.min(time, maxDur));
        el.currentTime = clamped;
        setCurrentTime(clamped);

        if (wasPlaying) {
          el.play()
            .then(() => {
              if (mediaModeRef.current === 'video') {
                pauseAllAudioDecks();
                setIsPlaying(true);
              } else {
                el.pause();
              }
            })
            .catch(() => setIsPlaying(false));
        } else {
          el.pause();
          setIsPlaying(false);
        }
      };

      el.onloadedmetadata = applySync;
      if (el.readyState >= 1) {
        applySync();
      }

      el.ontimeupdate = () => {
        if (mediaModeRef.current === 'video') {
          setCurrentTime(el.currentTime || 0);
        }
      };
      el.onplay = () => {
        if (mediaModeRef.current !== 'video') {
          el.pause();
          return;
        }
        pauseAllAudioDecks();
        setIsPlaying(true);
      };
      el.onpause = () => {
        if (mediaModeRef.current === 'video') {
          setIsPlaying(false);
        }
      };
      el.onended = () => {
        if (mediaModeRef.current !== 'video') return;
        if (stateRef.current.repeatMode === 'one') {
          el.currentTime = 0;
          el.play().catch(() => setIsPlaying(false));
          return;
        }
        nextTrack();
      };
    },
    [nextTrack, pauseAllAudioDecks]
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
    loadTokenRef.current += 1;
    pauseAllAudioDecks();
    for (const deck of decksRef.current) {
      if (deck) deck.src = '';
    }
    if (videoElRef.current) {
      videoElRef.current.pause();
    }
    mediaModeRef.current = 'audio';
    setMediaModeState('audio');
    setVideoLoading(false);
    setVideoError(null);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setCurrentTrack(null);
    setExpandedOpen(false);
    setQueueOpen(false);
  }, [pauseAllAudioDecks]);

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

  const getTransitionForPair = useCallback(
    (fromTrack: Track, toTrack: Track): MixTransitionConfig => {
      const key = buildTransitionPairKey(fromTrack, toTrack);
      return (
        transitionsMap[key] || {
          ...DEFAULT_TRANSITION_CONFIG,
          durationSec: crossfadeSec || 5,
        }
      );
    },
    [transitionsMap, crossfadeSec]
  );

  const saveTransitionForPair = useCallback(
    (pairKey: string, config: MixTransitionConfig) => {
      setTransitionsMap((prev) => {
        const next = { ...prev, [pairKey]: { ...config, isCustom: true } };
        try {
          localStorage.setItem(TRANSITIONS_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // Ignore storage errors.
        }
        return next;
      });
    },
    []
  );

  const resetTransitionForPair = useCallback((pairKey: string) => {
    setTransitionsMap((prev) => {
      const next = { ...prev };
      delete next[pairKey];
      try {
        localStorage.setItem(TRANSITIONS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors.
      }
      return next;
    });
  }, []);

  const startJamSession = useCallback(
    async (hostName?: string, contextTitle?: string): Promise<JamSession> => {
      const upcoming = [
        ...stateRef.current.userQueue,
        ...stateRef.current.contextQueue,
      ].slice(0, 20);
      const { session } = await api.createJam({
        hostName,
        contextTitle,
        currentTrack: stateRef.current.currentTrack,
        isPlaying: stateRef.current.isPlaying,
        currentTime: stateRef.current.currentTime,
        queue: upcoming,
      });
      setActiveJam(session);
      setJamPanelOpen(true);
      setEditingTransition(null);
      return session;
    },
    []
  );

  const joinJamSession = useCallback(
    async (code: string, guestName?: string): Promise<JamSession> => {
      const { session } = await api.getJam(code, guestName || 'Guest');
      setActiveJam(session);
      setJamPanelOpen(true);
      setEditingTransition(null);
      return session;
    },
    []
  );

  const leaveJamSession = useCallback(() => {
    setActiveJam(null);
    setJamPanelOpen(false);
  }, []);

  // Auto-sync active Jam session when track or play state changes
  useEffect(() => {
    if (!activeJam) return;
    const upcoming = [...userQueue, ...contextQueue].slice(0, 20);
    api
      .syncJam(activeJam.code, {
        currentTrack,
        isPlaying,
        currentTime: Math.floor(currentTime),
        queue: upcoming,
      })
      .then(({ session }) => setActiveJam(session))
      .catch(() => {});
  }, [activeJam?.code, currentTrack?.id, isPlaying]);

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
        videoQuality,
        loadingSpotifyId,
        recentlyPlayed,
        userQueue,
        contextQueue,
        contextLabel,
        isExpandedOpen,
        isQueueOpen,
        queueInitialTab,
        isPrivateSession,
        transitionsMap,
        editingTransition,
        activeJam,
        isJamPanelOpen,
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
        changeVideoQuality,
        refreshOfficialVideo,
        retryVideoFetch,
        clearVideoError,
        reportVideoPlaybackError,
        registerVideoElement,
        playNextInQueue,
        addToQueue,
        reorderUserQueue,
        removeFromUserQueue,
        clearUserQueue,
        stopAndDismiss,
        setExpandedOpen,
        setQueueOpen,
        setPrivateSession,
        getTransitionForPair,
        saveTransitionForPair,
        resetTransitionForPair,
        setEditingTransition,
        startJamSession,
        joinJamSession,
        leaveJamSession,
        setJamPanelOpen,
        refreshStats,
        updateTrackLiked,
        updateTrackLyrics,
        syncCachedTrack,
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
