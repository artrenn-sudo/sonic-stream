import { useCallback, useEffect, useRef, useState } from 'react';
import { api, getStoredToken, setStoredToken } from './api/client';
import { AuthModal } from './components/AuthModal';
import { CreatePlaylistModal } from './components/CreatePlaylistModal';
import { DetailView } from './components/DetailView';
import { DownloadAppModal } from './components/DownloadAppModal';
import { ExpandedPlayerOverlay } from './components/ExpandedPlayerOverlay';
import { HomeView } from './components/HomeView';
import { LeftSidebar } from './components/LeftSidebar';
import { LyricsView } from './components/LyricsView';
import { MiniPlayerWindow } from './components/MiniPlayerWindow';
import { PlayerBar } from './components/PlayerBar';
import { PreviewUpgradeNotice } from './components/PreviewUpgradeNotice';
import { ProfileView } from './components/ProfileView';
import { QueuePanel } from './components/QueuePanel';
import { ResizeHandle } from './components/ResizeHandle';
import { RightSidebar } from './components/RightSidebar';
import { SearchView } from './components/SearchView';
import { SpotifyDetailView } from './components/SpotifyDetailView';
import {
  readGuestGenres,
  readStoredCloseBehavior,
  TastePreferencesModal,
} from './components/TastePreferencesModal';
import { Toast } from './components/Toast';
import { TopBar } from './components/TopBar';
import { TrackContextMenu } from './components/TrackContextMenu';
import { UploadStudioModal } from './components/UploadStudioModal';
import { usePlayer } from './context/PlayerContext';
import type {
  HomeResponse,
  Playlist,
  RouteView,
  SpotifyTrackItem,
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
  const {
    playTrack,
    togglePlay,
    stopAndDismiss,
    seek,
    currentTime,
    volume,
    setVolume,
    toggleMute,
    playNextInQueue,
    addToQueue,
    updateTrackLiked,
    registerLikeHandler,
    setQueueOpen,
    joinJamSession,
    refreshStats,
    userQueue,
  } = usePlayer();

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const isMiniRoute =
    window.location.hash === '#/mini' || window.location.search.includes('mode=mini');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [tasteModalOpen, setTasteModalOpen] = useState(false);
  const [guestGenres, setGuestGenres] = useState<string>(readGuestGenres);
  const [createPlaylistOpen, setCreatePlaylistOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [downloadAppOpen, setDownloadAppOpen] = useState(false);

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
    const params = new URLSearchParams(window.location.search);
    const jamCode = params.get('jam');
    if (jamCode) {
      joinJamSession(jamCode.toUpperCase(), user?.display_name || 'Guest')
        .then((s) => {
          setIsRightOpen(true);
          showToast(`Joined Jam session ${s.code}`);
        })
        .catch(() => {});
    }
  }, [joinJamSession]);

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

  // Global keyboard shortcuts (ignored inside editable fields except Ctrl+K)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        target?.isContentEditable
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        seek(currentTime - 5);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        seek(currentTime + 5);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setVolume(Math.min(1, Math.round((volume + 0.05) * 100) / 100));
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setVolume(Math.max(0, Math.round((volume - 0.05) * 100) / 100));
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        toggleMute();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [togglePlay, seek, currentTime, volume, setVolume, toggleMute]);

  // System tray Play/Pause, close behavior sync, and pause-before-quit IPC listeners
  useEffect(() => {
    const win = window as unknown as {
      sonicElectron?: { onTogglePlay?: (cb: () => void) => () => void };
      electronAPI?: {
        setCloseBehavior?: (mode: 'tray' | 'quit') => Promise<unknown>;
        onPauseBeforeQuit?: (cb: () => void) => () => void;
      };
    };

    const unsubToggle = win.sonicElectron?.onTogglePlay?.(() => togglePlay());
    void win.electronAPI?.setCloseBehavior?.(readStoredCloseBehavior());
    const unsubPauseQuit = win.electronAPI?.onPauseBeforeQuit?.(() => {
      stopAndDismiss();
    });

    return () => {
      unsubToggle?.();
      unsubPauseQuit?.();
    };
  }, [togglePlay, stopAndDismiss]);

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

  const handleToggleLikeTrack = useCallback(
    async (track: Track) => {
      if (!user) {
        const electronAPI = (
          window as unknown as {
            electronAPI?: { focusMainWindow?: () => Promise<boolean> };
          }
        ).electronAPI;
        electronAPI?.focusMainWindow?.().catch(() => {});
        setAuthModalOpen(true);
        return;
      }
      try {
        let targetId = track.id;
        if (targetId < 0 && track.spotify_id) {
          showToast(`Caching "${track.title}" to save to Liked Songs...`);
          const { track: resolved } = await api.playSpotifyTrack({
            spotify_id: track.spotify_id,
            title: track.title,
            artist_name: track.artist_name || 'Artist',
            artist_spotify_id: '',
            album_title: track.album_title || 'Single',
            album_spotify_id: '',
            cover_url: track.cover_url || '',
            duration_sec: track.duration_sec || 0,
          });
          targetId = resolved.id;
        }
        const { liked } = await api.toggleLike(targetId);
        updateTrackLiked(targetId, liked);
        setDetailRefreshKey((k) => k + 1);
        showToast(liked ? 'Added to Liked Songs' : 'Removed from Liked Songs');
      } catch (err: unknown) {
        showToast(err instanceof Error ? err.message : 'Failed to update like');
      }
    },
    [user, updateTrackLiked, showToast]
  );

  useEffect(() => {
    registerLikeHandler(handleToggleLikeTrack);
    return () => registerLikeHandler(null);
  }, [registerLikeHandler, handleToggleLikeTrack]);

  const handleAddToPlaylist = useCallback(
    async (playlist: Playlist, track: Track) => {
      if (!user) {
        setAuthModalOpen(true);
        return;
      }
      if (playlist.user_id && playlist.user_id !== user.id) {
        showToast(`Added "${track.title}" to ${playlist.title} for this session`);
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
      const targetPlaylist = homeData.playlists.find((p) => p.id === playlistId);
      if (targetPlaylist && targetPlaylist.user_id && targetPlaylist.user_id !== user?.id) {
        showToast(`Removed "${track.title}" for this session`);
        return;
      }
      try {
        await api.removeTrackFromPlaylist(playlistId, track.id);
        setDetailRefreshKey((k) => k + 1);
        showToast(`Removed "${track.title}" from playlist`);
      } catch (err: unknown) {
        showToast(err instanceof Error ? err.message : 'Could not remove track');
      }
    },
    [homeData.playlists, user?.id, showToast]
  );

  const handleSelectSpotifyTrack = useCallback(
    async (item: SpotifyTrackItem) => {
      showToast(`Loading full track: "${item.title}"...`);
      try {
        const { track } = await api.playSpotifyTrack(item);
        playTrack(track, [track], 'Spotify');
        loadHome();
      } catch (err: unknown) {
        showToast(err instanceof Error ? err.message : 'Failed to load full track');
      }
    },
    [playTrack, loadHome, showToast]
  );

  const handleLogout = useCallback(() => {
    setStoredToken(null);
    setUser(null);
    setHomeData({ playlists: [], artists: [], albums: [] });
    setSearchQuery('');
    setDetailRefreshKey((k) => k + 1);
    document.documentElement.style.setProperty('--accent-color', '#1DB954');
    if (currentView.type === 'profile') {
      navigateTo({ type: 'home' });
    }
    loadHome();
    refreshStats();
  }, [currentView.type, navigateTo, loadHome, refreshStats]);

  const userPlaylists = user
    ? homeData.playlists.filter((p) => p.user_id === user.id)
    : [];

  if (isMiniRoute) {
    return <MiniPlayerWindow />;
  }

  return (
    <div className="h-screen w-screen bg-black text-white flex flex-col overflow-hidden">
      <TopBar
        user={user}
        searchQuery={searchQuery}
        searchInputRef={searchInputRef}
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
        onOpenDownloadApp={() => setDownloadAppOpen(true)}
        onOpenProfile={() => navigateTo({ type: 'profile' })}
        onOpenRecents={() => setQueueOpen(true, 'recent')}
        onOpenTasteSettings={() => setTasteModalOpen(true)}
        onOpenAuth={() => setAuthModalOpen(true)}
        onLogout={handleLogout}
        onNavigate={navigateTo}
        onSelectTrack={(track) => playTrack(track, [track], 'Search')}
        onSelectSpotifyTrack={handleSelectSpotifyTrack}
        onShowToast={showToast}
      />

      {/* 3-Column Floating Layout */}
      <div className="flex-1 min-h-0 px-2 pb-2 flex items-stretch overflow-hidden">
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
            favoriteGenres={user?.favorite_genres || guestGenres}
            onNavigate={navigateTo}
            onPlayTrack={playTrack}
            onOpenTasteModal={() => setTasteModalOpen(true)}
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
            onPlayTrack={playTrack}
            onToggleLike={handleToggleLikeTrack}
            onOpenContextMenu={(track, x, y) => setContextMenu({ track, x, y })}
            onLibraryChanged={loadHome}
          />
        ) : currentView.type === 'lyrics' ? (
          <LyricsView onNavigate={navigateTo} />
        ) : currentView.type === 'profile' && user ? (
          <ProfileView
            user={user}
            playlists={homeData.playlists}
            onUserUpdated={setUser}
            onNavigate={navigateTo}
            onPlayTrack={playTrack}
            onToggleLike={handleToggleLikeTrack}
            onShowToast={showToast}
          />
        ) : currentView.type === 'profile' ? (
          <HomeView
            playlists={homeData.playlists}
            artists={homeData.artists}
            albums={homeData.albums}
            isLoading={isLoading}
            error={error}
            searchQuery={searchQuery}
            favoriteGenres={guestGenres}
            onNavigate={navigateTo}
            onPlayTrack={playTrack}
            onOpenTasteModal={() => setTasteModalOpen(true)}
          />
        ) : currentView.type === 'spotify-artist' ||
          currentView.type === 'spotify-album' ||
          currentView.type === 'spotify-playlist' ||
          currentView.type === 'spotify-chart' ? (
          <SpotifyDetailView
            route={currentView}
            onNavigate={navigateTo}
            onPlayTrack={playTrack}
            onLibraryChanged={loadHome}
            onShowToast={showToast}
          />
        ) : (
          <DetailView
            route={currentView}
            currentUser={user}
            userPlaylists={userPlaylists}
            refreshKey={detailRefreshKey}
            onPlayTrack={playTrack}
            onNavigate={navigateTo}
            onLibraryChanged={loadHome}
            onRequireAuth={() => setAuthModalOpen(true)}
            onToggleLike={handleToggleLikeTrack}
            onOpenRightSidebar={() => setIsRightOpen(true)}
            onShowToast={showToast}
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
              currentUserName={user?.display_name || 'Listener'}
              onClose={() => setIsRightOpen(false)}
              onOpenLyrics={() => navigateTo({ type: 'lyrics' })}
              onShowToast={showToast}
              onNavigate={navigateTo}
            />
          </>
        )}
      </div>

      <PlayerBar
        isRightOpen={isRightOpen}
        onToggleRightSidebar={() => setIsRightOpen((prev) => !prev)}
        onOpenLyrics={() => navigateTo({ type: 'lyrics' })}
        onToggleLike={handleToggleLikeTrack}
        onNavigate={navigateTo}
      />

      <ExpandedPlayerOverlay
        onNavigate={navigateTo}
        onToggleLike={handleToggleLikeTrack}
      />

      <QueuePanel onNavigate={navigateTo} />

      <TrackContextMenu
        track={contextMenu?.track || null}
        position={contextMenu ? { x: contextMenu.x, y: contextMenu.y } : null}
        userPlaylists={userPlaylists}
        canRemoveFromPlaylist={Boolean(contextMenu?.playlistContextId)}
        onClose={() => setContextMenu(null)}
        onPlayNext={(track) => {
          playNextInQueue(track);
          showToast(`"${track.title}" will play next (${userQueue.length + 1} in queue)`);
        }}
        onAddToQueue={(track) => {
          addToQueue(track);
          showToast(`Added "${track.title}" to queue (${userQueue.length + 1} in queue)`);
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
        onToggleLike={handleToggleLikeTrack}
      />

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={(loggedInUser) => {
          setHomeData({ playlists: [], artists: [], albums: [] });
          setSearchQuery('');
          setUser(loggedInUser);
          setDetailRefreshKey((k) => k + 1);
          loadHome();
          refreshStats();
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
          playTrack(track, [track], 'Uploads');
          showToast(`Published "${track.title}"`);
        }}
      />

      <TastePreferencesModal
        isOpen={tasteModalOpen}
        user={user}
        onClose={() => setTasteModalOpen(false)}
        onUpdated={(updatedUser, csv) => {
          if (updatedUser) setUser(updatedUser);
          setGuestGenres(csv);
          showToast('Updated your personalized Home feed');
        }}
      />

      <DownloadAppModal
        isOpen={downloadAppOpen}
        onClose={() => setDownloadAppOpen(false)}
      />

      <Toast message={toastMessage} />
      <PreviewUpgradeNotice />
    </div>
  );
}

export default App;
