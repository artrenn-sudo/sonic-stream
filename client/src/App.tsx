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
import { SearchView } from './components/SearchView';
import { Toast } from './components/Toast';
import { TopBar } from './components/TopBar';
import { TrackContextMenu } from './components/TrackContextMenu';
import { UploadStudioModal } from './components/UploadStudioModal';
import type {
  FeaturedTrack,
  HomeResponse,
  Playlist,
  RouteView,
  Track,
  User,
} from './types/music';

const STORAGE_KEYS = {
  leftWidth: 'sonic_stream_left_width',
  rightWidth: 'sonic_stream_right_width',
  isRightOpen: 'sonic_stream_right_open',
  recentSearches: 'sonic_stream_recent_searches',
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

function readRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.recentSearches);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [createPlaylistOpen, setCreatePlaylistOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);

  const [homeData, setHomeData] = useState<HomeResponse>({
    playlists: [],
    artists: [],
    albums: [],
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [recentSearches, setRecentSearches] = useState<string[]>(readRecentSearches);

  const [history, setHistory] = useState<RouteView[]>([{ type: 'home' }]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const currentView = history[historyIndex];
  const [detailRefreshKey, setDetailRefreshKey] = useState(0);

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
    id: 1,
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
    durationSec: 5,
    fileUrl: '/uploads/audio/demo_chill.wav',
    isLiked: false,
  });

  const [queue, setQueue] = useState<Track[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isShuffle, setIsShuffle] = useState(false);
  const [isRepeat, setIsRepeat] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(80);
  const [progressSec, setProgressSec] = useState(0);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [contextMenu, setContextMenu] = useState<{
    track: Track;
    x: number;
    y: number;
    playlistContextId?: number;
  } | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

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

  const handleUploadClick = useCallback(() => {
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
    setUploadModalOpen(true);
  }, [user]);

  const handleSearchSubmit = useCallback(
    (query: string) => {
      if (query) {
        setRecentSearches((prev) => {
          const next = [query, ...prev.filter((item) => item !== query)].slice(0, 6);
          try {
            localStorage.setItem(STORAGE_KEYS.recentSearches, JSON.stringify(next));
          } catch {
            // Ignore storage errors.
          }
          return next;
        });
      }
      navigateTo({ type: 'search', query });
    },
    [navigateTo]
  );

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
      isLiked: Boolean(track.is_liked),
    });
    setProgressSec(0);
    setIsPlaying(true);
  }, []);

  const handleToggleLikeTrack = useCallback(
    async (trackId: number | undefined) => {
      if (!trackId) return;
      if (!user) {
        setAuthModalOpen(true);
        return;
      }
      try {
        const { liked } = await api.toggleLike(trackId);
        setFeaturedTrack((prev) =>
          prev.id === trackId ? { ...prev, isLiked: liked } : prev
        );
        setDetailRefreshKey((k) => k + 1);
        showToast(liked ? 'Added to Liked Songs' : 'Removed from Liked Songs');
      } catch (err: unknown) {
        showToast(err instanceof Error ? err.message : 'Failed to update like');
      }
    },
    [user, showToast]
  );

  const handleAddToPlaylist = useCallback(
    async (playlist: Playlist, track: Track) => {
      if (!user) {
        setAuthModalOpen(true);
        return;
      }
      try {
        const res = await api.addTrackToPlaylist(playlist.id, track.id);
        setDetailRefreshKey((k) => k + 1);
        showToast(
          res.duplicate
            ? `Already in ${playlist.title}`
            : `Added to ${playlist.title}`
        );
      } catch (err: unknown) {
        showToast(err instanceof Error ? err.message : 'Could not add to playlist');
      }
    },
    [user, showToast]
  );

  const handleRemoveFromPlaylist = useCallback(
    async (playlistId: number, track: Track) => {
      try {
        await api.removeTrackFromPlaylist(playlistId, track.id);
        setDetailRefreshKey((k) => k + 1);
        showToast(`Removed "${track.title}" from playlist`);
      } catch (err: unknown) {
        showToast(err instanceof Error ? err.message : 'Could not remove track');
      }
    },
    [showToast]
  );

  const handleLogout = useCallback(() => {
    setStoredToken(null);
    setUser(null);
    document.documentElement.style.setProperty('--accent-color', '#1DB954');
    if (currentView.type === 'profile') {
      navigateTo({ type: 'home' });
    }
  }, [currentView.type, navigateTo]);

  const userPlaylists = user
    ? homeData.playlists.filter((p) => p.user_id === user.id)
    : [];

  return (
    <div className="h-screen w-screen bg-black text-white flex flex-col overflow-hidden">
      <TopBar
        user={user}
        searchQuery={searchQuery}
        canGoBack={canGoBack}
        canGoForward={canGoForward}
        onBack={goBack}
        onForward={goForward}
        onSearchChange={setSearchQuery}
        onSearchSubmit={handleSearchSubmit}
        onHomeClick={() => {
          setSearchQuery('');
          navigateTo({ type: 'home' });
        }}
        onUploadClick={handleUploadClick}
        onOpenProfile={() => navigateTo({ type: 'profile' })}
        onOpenAuth={() => setAuthModalOpen(true)}
        onLogout={handleLogout}
        onNavigate={navigateTo}
        onSelectTrack={handlePlayTrack}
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
        ) : currentView.type === 'search' ? (
          <SearchView
            query={currentView.query}
            recentSearches={recentSearches}
            onSelectQuery={(q) => {
              setSearchQuery(q);
              handleSearchSubmit(q);
            }}
            onClearRecent={() => {
              setRecentSearches([]);
              try {
                localStorage.removeItem(STORAGE_KEYS.recentSearches);
              } catch {
                // Ignore storage errors.
              }
            }}
            onNavigate={navigateTo}
            onPlayTrack={handlePlayTrack}
            onToggleLike={(track) => handleToggleLikeTrack(track.id)}
            onOpenContextMenu={(track, x, y) =>
              setContextMenu({ track, x, y })
            }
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
            refreshKey={detailRefreshKey}
            onPlayTrack={handlePlayTrack}
            onNavigate={navigateTo}
            onLibraryChanged={loadHome}
            onRequireAuth={() => setAuthModalOpen(true)}
            onToggleLike={(track) => handleToggleLikeTrack(track.id)}
            onOpenContextMenu={(track, x, y, playlistContextId) =>
              setContextMenu({ track, x, y, playlistContextId })
            }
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
        isLiked={Boolean(featuredTrack.isLiked)}
        isShuffle={isShuffle}
        isRepeat={isRepeat}
        isRightOpen={isRightOpen}
        isMuted={isMuted}
        volume={volume}
        progressSec={progressSec}
        onTogglePlay={() => setIsPlaying((prev) => !prev)}
        onToggleLike={() => handleToggleLikeTrack(featuredTrack.id)}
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

      <TrackContextMenu
        track={contextMenu?.track || null}
        position={contextMenu ? { x: contextMenu.x, y: contextMenu.y } : null}
        userPlaylists={userPlaylists}
        canRemoveFromPlaylist={Boolean(contextMenu?.playlistContextId)}
        onClose={() => setContextMenu(null)}
        onPlayNext={(track) => {
          setQueue((prev) => [track, ...prev]);
          showToast(`"${track.title}" will play next (${queue.length + 1} in queue)`);
        }}
        onAddToQueue={(track) => {
          setQueue((prev) => [...prev, track]);
          showToast(`Added "${track.title}" to queue (${queue.length + 1} in queue)`);
        }}
        onAddToPlaylist={handleAddToPlaylist}
        onRemoveFromPlaylist={
          contextMenu?.playlistContextId
            ? (track) =>
                handleRemoveFromPlaylist(contextMenu.playlistContextId as number, track)
            : undefined
        }
        onGoToArtist={(artistId) => navigateTo({ type: 'artist', id: artistId })}
        onGoToAlbum={(albumId) => navigateTo({ type: 'album', id: albumId })}
        onToggleLike={(track) => handleToggleLikeTrack(track.id)}
      />

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={(loggedInUser) => {
          setUser(loggedInUser);
          setDetailRefreshKey((k) => k + 1);
        }}
      />

      <CreatePlaylistModal
        isOpen={createPlaylistOpen}
        onClose={() => setCreatePlaylistOpen(false)}
        onCreated={(playlist) => {
          loadHome();
          navigateTo({ type: 'playlist', id: playlist.id });
        }}
      />

      <UploadStudioModal
        isOpen={uploadModalOpen}
        onClose={() => setUploadModalOpen(false)}
        onUploaded={(track) => {
          loadHome();
          handlePlayTrack(track);
          showToast(`Published "${track.title}"`);
        }}
      />

      <Toast message={toastMessage} />
    </div>
  );
}

export default App;
