import { useCallback, useEffect, useState } from 'react';
import { HomeView } from './components/HomeView';
import { LeftSidebar } from './components/LeftSidebar';
import { PlayerBar } from './components/PlayerBar';
import { ResizeHandle } from './components/ResizeHandle';
import { RightSidebar } from './components/RightSidebar';
import { TopBar } from './components/TopBar';
import type { FeaturedTrack, HomeResponse } from './types/music';

const API_BASE = 'http://localhost:4000';
const STORAGE_KEYS = {
  leftWidth: 'sonic_stream_left_width',
  rightWidth: 'sonic_stream_right_width',
  isRightOpen: 'sonic_stream_right_open',
};

const LEFT_MIN = 72;
const LEFT_MAX = 420;
const RIGHT_MIN = 260;
const RIGHT_MAX = 420;

function readStoredNumber(key: string, fallback: number, min: number, max: number): number {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = Number(raw);
    if (Number.isNaN(parsed)) return fallback;
    return Math.max(min, Math.min(max, parsed));
  } catch {
    return fallback;
  }
}

function readStoredBoolean(key: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    return raw === 'true';
  } catch {
    return fallback;
  }
}

export function App() {
  const [homeData, setHomeData] = useState<HomeResponse>({
    playlists: [],
    artists: [],
    albums: [],
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const [leftWidth, setLeftWidth] = useState(() =>
    readStoredNumber(STORAGE_KEYS.leftWidth, 280, LEFT_MIN, LEFT_MAX)
  );
  const [rightWidth, setRightWidth] = useState(() =>
    readStoredNumber(STORAGE_KEYS.rightWidth, 320, RIGHT_MIN, RIGHT_MAX)
  );
  const [isRightOpen, setIsRightOpen] = useState(() =>
    readStoredBoolean(STORAGE_KEYS.isRightOpen, true)
  );

  const [featuredTrack, setFeaturedTrack] = useState<FeaturedTrack>({
    title: 'Demo Chill Wave',
    artist: 'Velvet Horizon',
    subtitle: 'Midnight Drift',
    accentGradient: 'from-emerald-500/80 to-teal-950',
    lyricsPreview: [
      'Warm ambient tones drifting',
      'through the midnight air,',
      'soft neon reflections fade',
      'into quiet analog waves.',
    ],
    durationSec: 185,
  });

  const [isPlaying, setIsPlaying] = useState(false);
  const [isLiked, setIsLiked] = useState(false);
  const [isShuffle, setIsShuffle] = useState(false);
  const [isRepeat, setIsRepeat] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(80);
  const [progressSec, setProgressSec] = useState(0);

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE}/api/home`)
      .then((res) => {
        if (!res.ok) {
          throw new Error(`Server responded with ${res.status}`);
        }
        return res.json() as Promise<HomeResponse>;
      })
      .then((data) => {
        if (!active) return;
        setHomeData({
          playlists: data.playlists ?? [],
          artists: data.artists ?? [],
          albums: data.albums ?? [],
        });
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        const message = err instanceof Error ? err.message : 'Network error';
        setError(message);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.leftWidth, String(leftWidth));
    } catch {
      // Ignore storage quota errors.
    }
  }, [leftWidth]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.rightWidth, String(rightWidth));
    } catch {
      // Ignore storage quota errors.
    }
  }, [rightWidth]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.isRightOpen, String(isRightOpen));
    } catch {
      // Ignore storage quota errors.
    }
  }, [isRightOpen]);

  const handleLeftDrag = useCallback((deltaX: number) => {
    setLeftWidth((prev) => Math.max(LEFT_MIN, Math.min(LEFT_MAX, prev + deltaX)));
  }, []);

  const handleRightDrag = useCallback((deltaX: number) => {
    setRightWidth((prev) => Math.max(RIGHT_MIN, Math.min(RIGHT_MAX, prev - deltaX)));
  }, []);

  const handleToggleLeftCollapse = useCallback(() => {
    setLeftWidth((prev) => (prev < 130 ? 280 : 72));
  }, []);

  const handleSelectFeatured = useCallback(
    (title: string, subtitle: string, accentGradient: string) => {
      setFeaturedTrack({
        title,
        artist: subtitle,
        subtitle,
        accentGradient,
        lyricsPreview: [
          `${title} — ${subtitle}`,
          'Analog arpeggios echoing',
          'across late-night frequencies,',
          'crafted for deep focus.',
        ],
        durationSec: 185,
      });
      setProgressSec(0);
    },
    []
  );

  return (
    <div className="h-screen w-screen bg-black text-white flex flex-col overflow-hidden">
      <TopBar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onHomeClick={() => setSearchQuery('')}
        onUploadClick={() => setIsRightOpen(true)}
      />

      {/* 3-Column Floating Layout with 8px (w-2) resizable splitters */}
      <div className="flex-1 min-h-0 px-2 flex items-stretch overflow-hidden">
        <LeftSidebar
          width={leftWidth}
          playlists={homeData.playlists}
          artists={homeData.artists}
          albums={homeData.albums}
          onToggleCollapse={handleToggleLeftCollapse}
          onCreatePlaylist={() => setSearchQuery('')}
          onSelectItem={handleSelectFeatured}
        />

        <ResizeHandle onDragDelta={handleLeftDrag} />

        <HomeView
          playlists={homeData.playlists}
          artists={homeData.artists}
          albums={homeData.albums}
          isLoading={isLoading}
          error={error}
          searchQuery={searchQuery}
          onSelectCard={handleSelectFeatured}
        />

        {isRightOpen && (
          <>
            <ResizeHandle onDragDelta={handleRightDrag} />
            <RightSidebar
              width={rightWidth}
              track={featuredTrack}
              onClose={() => setIsRightOpen(false)}
            />
          </>
        )}
      </div>

      <PlayerBar
        track={featuredTrack}
        isPlaying={isPlaying}
        isLiked={isLiked}
        isShuffle={isShuffle}
        isRepeat={isRepeat}
        isRightOpen={isRightOpen}
        isMuted={isMuted}
        volume={volume}
        progressSec={progressSec}
        onTogglePlay={() => setIsPlaying((prev) => !prev)}
        onToggleLike={() => setIsLiked((prev) => !prev)}
        onToggleShuffle={() => setIsShuffle((prev) => !prev)}
        onToggleRepeat={() => setIsRepeat((prev) => !prev)}
        onToggleRightSidebar={() => setIsRightOpen((prev) => !prev)}
        onToggleMute={() => setIsMuted((prev) => !prev)}
        onVolumeChange={(val) => {
          setVolume(val);
          if (val > 0 && isMuted) setIsMuted(false);
        }}
        onSeekChange={setProgressSec}
      />
    </div>
  );
}

export default App;
