import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { resolveMediaUrl } from '../api/client';
import type { Track } from '../types/music';

export type RepeatMode = 'off' | 'all' | 'one';

interface PlayerContextValue {
  currentTrack: Track | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  isShuffle: boolean;
  repeatMode: RepeatMode;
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
  playNextInQueue: (track: Track) => void;
  addToQueue: (track: Track) => void;
  reorderUserQueue: (tracks: Track[]) => void;
  removeFromUserQueue: (index: number) => void;
  clearUserQueue: () => void;
  stopAndDismiss: () => void;
  setExpandedOpen: (open: boolean) => void;
  setQueueOpen: (open: boolean) => void;
  updateTrackLiked: (trackId: number, liked: boolean) => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

export function PlayerProvider({ children }: { children: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.8);
  const [isMuted, setIsMuted] = useState(false);
  const [isShuffle, setIsShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('off');
  const [userQueue, setUserQueue] = useState<Track[]>([]);
  const [contextQueue, setContextQueue] = useState<Track[]>([]);
  const [contextLabel, setContextLabel] = useState('Library');
  const [isExpandedOpen, setExpandedOpen] = useState(false);
  const [isQueueOpen, setQueueOpen] = useState(false);

  const stateRef = useRef({
    currentTrack,
    isShuffle,
    repeatMode,
    userQueue,
    contextQueue,
    currentTime,
  });
  stateRef.current = {
    currentTrack,
    isShuffle,
    repeatMode,
    userQueue,
    contextQueue,
    currentTime,
  };

  const loadAndPlay = useCallback((track: Track) => {
    const audio = audioRef.current;
    if (!audio) return;

    const src = resolveMediaUrl(track.file_url);
    audio.src = src;
    audio.load();
    setCurrentTrack(track);
    setCurrentTime(0);
    setDuration(track.duration_sec || 0);

    audio
      .play()
      .then(() => setIsPlaying(true))
      .catch(() => setIsPlaying(false));
  }, []);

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

    const onTimeUpdate = () => setCurrentTime(audio.currentTime || 0);
    const onLoadedMetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    };
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onEnded = () => {
      if (stateRef.current.repeatMode === 'one') {
        audio.currentTime = 0;
        audio.play().catch(() => setIsPlaying(false));
        return;
      }
      nextTrack();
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
    };
  }, [nextTrack]);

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
    const audio = audioRef.current;
    if (!audio || !stateRef.current.currentTrack) return;
    if (audio.paused) {
      audio.play().catch(() => setIsPlaying(false));
    } else {
      audio.pause();
    }
  }, []);

  const seek = useCallback((seconds: number) => {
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
  }, []);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      if (audioRef.current) {
        audioRef.current.muted = next;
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
    const prevIdx =
      currentIdx <= 0 ? cQueue.length - 1 : currentIdx - 1;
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
  }, []);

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
        playNextInQueue,
        addToQueue,
        reorderUserQueue,
        removeFromUserQueue,
        clearUserQueue,
        stopAndDismiss,
        setExpandedOpen,
        setQueueOpen,
        updateTrackLiked,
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
