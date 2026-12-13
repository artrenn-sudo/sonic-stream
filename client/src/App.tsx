import { useCallback, useEffect, useState } from 'react';
import { api, getStoredToken, setStoredToken } from './api/client';
import { AuthModal } from './components/AuthModal';
import { CreatePlaylistModal } from './components/CreatePlaylistModal';
import { DetailView } from './components/DetailView';
import { HomeView } from './components/HomeView';
import { LeftSidebar } from './components/LeftSidebar';
import { PlayerBar } from './components/PlayerBar';
import { ProfileView } from './components/ProfileView';
import { ResizeHandle } from './components/ResizeHandle';
import { RightSidebar } from './components/RightSidebar';
import { TopBar } from './components/TopBar';
import type { FeaturedTrack, HomeResponse, RouteView, Track, User } from './types/music';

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
  const [user, setUser] = useState<User | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [createPlaylistOpen, setCreatePlaylistOpen] = useState(false);

  const [homeData, setHomeData] = useState<HomeResponse>({
    playlists: [],
    artists: [],
    albums: [],
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const [history, setHistory] = useState<RouteView[]>([{ type: 'home' }]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const currentView = history[historyIndex];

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

  const loadHome = useCallback(() => {
    setIsLoading(true);
    api
      .getHome()
      .then((data) => {
        setHomeData({
          playlists: data.playlists ?? [],
          artists: data.artists ?? [],
          albums: data.albums ?? [],
        });
        setError(null);
      })
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : 'Network error';
        setError(message);
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, []);

  useEffect(() => {
    loadHome();
  }, [loadHome]);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) return;
    api
      .getMe()
      .then(({ user: me }) => {
        setUser(me);
        if (me.accent_color) {
          document.documentElement.style.setProperty('--accent-color', me.accent_color);
        }
      })
      .catch(() => {
        setStoredToken(null);
      });
  }, []);

  useEffect(() => {
    const color = user?.accent_color || '#1DB954';
    document.documentElement.style.setProperty('--accent-color', color);
  }, [user]);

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

  const navigateTo = useCallback(
    (next: RouteView) => {
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIndex + 1);
        const current = sliced[sliced.length - 1];
        if (JSON.stringify(current) === JSON.stringify(next)) {
          return sliced;
        }
        return [...sliced, next];
      });
      setHistoryIndex((prev) => {
        const current = history[prev];
        if (JSON.stringify(current) === JSON.stringify(next)) {
          return prev;
        }
        return prev + 1;
      });
    },
    [history, historyIndex]
  );

  const canGoBack = historyIndex > 0;
  const canGoForward = historyIndex < history.length - 1;

  const goBack = useCallback(() => {
    setHistoryIndex((prev) => Math.max(0, prev - 1));
  }, []);

  const goForward = useCallback(() => {
    setHistoryIndex((prev) => Math.min(history.length - 1, prev + 1));
  }, [history.length]);

  const handleLeftDrag = useCallback((deltaX: number) => {
    setLeftWidth((prev) => Math.max(LEFT_MIN, Math.min(LEFT_MAX, prev + deltaX)));
  }, []);

  const handleRightDrag = useCallback((deltaX: number) => {
    setRightWidth((prev) => Math.max(RIGHT_MIN, Math.min(RIGHT_MAX, prev - deltaX)));
  }, []);

  const handleToggleLeftCollapse = useCallback(() => {
    setLeftWidth((prev) => (prev < 130 ? 280 : 72));
  }, []);

  const handleCreatePlaylistClick = useCallback(() => {
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
    setCreatePlaylistOpen(true);
  }, [user]);

  const handlePlayTrack = useCallback((track: Track) => {
    const lyricsLines = track.lyrics
      ? track.lyrics.split('\n').filter(Boolean)
      : ['Instrumental frequency', 'streaming in high fidelity.'];
    setFeaturedTrack({
      id: track.id,
      title: track.title,
      artist: track.artist_name || 'Artist',
      subtitle: track.album_title || 'Single',
      accentGradient: 'from-emerald-500/80 to-teal-950',
      lyricsPreview: lyricsLines,
      durationSec: track.duration_sec || 5,
      fileUrl: track.file_url,
    });
    setProgressSec(0);
    setIsPlaying(true);
  }, []);

  const handleLogout = useCallback(() => {
    setStoredToken(null);
    setUser(null);
    document.documentElement.style.setProperty('--accent-color', '#1DB954');
    if (currentView.type === 'profile') {
      navigateTo({ type: 'home' });
    }
  }, [currentView.type, navigateTo]);

  return (
    <div className="h-screen w-screen bg-black text-white flex flex-col overflow-hidden">
      <TopBar
        user={user}
        searchQuery={searchQuery}
        canGoBack={canGoBack}
        canGoForward={canGoForward}
        onBack={goBack}
        onForward={goForward}
        onSearchChange={(val) => {
          setSearchQuery(val);
          if (currentView.type !== 'home') {
            navigateTo({ type: 'home' });
          }
        }}
        onHomeClick={() => {
          setSearchQuery('');
          navigateTo({ type: 'home' });
        }}
        onUploadClick={() => setIsRightOpen(true)}
        onOpenProfile={() => navigateTo({ type: 'profile' })}
        onOpenAuth={() => setAuthModalOpen(true)}
        onLogout={handleLogout}
      />

      {/* 3-Column Floating Layout */}
      <div className="flex-1 min-h-0 px-2 flex items-stretch overflow-hidden">
        <LeftSidebar
          width={leftWidth}
          playlists={homeData.playlists}
          artists={homeData.artists}
          albums={homeData.albums}
          onToggleCollapse={handleToggleLeftCollapse}
          onCreatePlaylist={handleCreatePlaylistClick}
          onNavigate={navigateTo}
        />

        <ResizeHandle onDragDelta={handleLeftDrag} />

        {currentView.type === 'home' ? (
          <HomeView
            playlists={homeData.playlists}
            artists={homeData.artists}
            albums={homeData.albums}
            isLoading={isLoading}
            error={error}
            searchQuery={searchQuery}
            onNavigate={navigateTo}
          />
        ) : currentView.type === 'profile' && user ? (
          <ProfileView user={user} onUserUpdated={setUser} />
        ) : currentView.type === 'profile' ? (
          <HomeView
            playlists={homeData.playlists}
            artists={homeData.artists}
            albums={homeData.albums}
            isLoading={isLoading}
            error={error}
            searchQuery={searchQuery}
            onNavigate={navigateTo}
          />
        ) : (
          <DetailView
            route={currentView}
            currentUser={user}
            onPlayTrack={handlePlayTrack}
            onNavigate={navigateTo}
            onLibraryChanged={loadHome}
            onRequireAuth={() => setAuthModalOpen(true)}
          />
        )}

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

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={(loggedInUser) => setUser(loggedInUser)}
      />

      <CreatePlaylistModal
        isOpen={createPlaylistOpen}
        onClose={() => setCreatePlaylistOpen(false)}
        onCreated={(playlist) => {
          loadHome();
          navigateTo({ type: 'playlist', id: playlist.id });
        }}
      />
    </div>
  );
}

export default App;
