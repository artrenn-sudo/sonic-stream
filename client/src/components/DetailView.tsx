import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignJustify,
  ArrowDownCircle,
  AudioLines,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Disc3,
  Folder,
  FolderPlus,
  Globe,
  Heart,
  List,
  ListPlus,
  Loader2,
  Lock,
  MoreHorizontal,
  Pencil,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Share2,
  Shuffle,
  SlidersVertical,
  Sparkles,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { api, resolveMediaUrl } from '../api/client';
import { buildTransitionPairKey, usePlayer } from '../context/PlayerContext';
import type {
  Album,
  Artist,
  Playlist,
  RouteView,
  SpotifyArtistItem,
  SpotifyTrackItem,
  Track,
  User,
} from '../types/music';
import {
  addStoredPlaylistFolder,
  getStoredPlaylistFolders,
} from '../utils/followStore';
import {
  ArtistProfileSection,
  mapLocalAlbumsToReleases,
} from './ArtistProfileSection';
import { ClickableArtists } from './ClickableArtists';
import { PlaylistCover } from './PlaylistCover';

interface DetailViewProps {
  route: Extract<RouteView, { type: 'playlist' | 'artist' | 'album' | 'likes' }>;
  currentUser: User | null;
  userPlaylists: Playlist[];
  refreshKey: number;
  onPlayTrack: (track: Track, contextList?: Track[], contextLabel?: string) => void;
  onNavigate: (view: RouteView) => void;
  onLibraryChanged: () => void;
  onRequireAuth: () => void;
  onToggleLike: (track: Track) => void;
  onOpenRightSidebar: () => void;
  onShowToast: (msg: string) => void;
  onOpenContextMenu: (
    track: Track,
    x: number,
    y: number,
    playlistContextId?: number
  ) => void;
}

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function estimateTrackBpm(track: Track): number {
  const g = (track.genre || '').toLowerCase();
  let base = 118;
  if (g.includes('edm') || g.includes('dance') || g.includes('electronic')) base = 126;
  else if (g.includes('hip') || g.includes('rap') || g.includes('r&b')) base = 96;
  else if (g.includes('chill') || g.includes('lo-fi') || g.includes('ambient')) base = 86;
  else if (g.includes('rock') || g.includes('pop') || g.includes('k-pop')) base = 122;

  let hash = 0;
  const seed = `${track.title}:${track.artist_name || ''}`;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  const offset = (Math.abs(hash) % 19) - 9;
  return Math.max(76, Math.min(148, base + offset));
}

function isTrackReadyOnDisk(track: Track): boolean {
  if (track.is_cached) return true;
  if (!track.file_url || track.id <= 0) return false;
  if (track.is_preview === 1 || track.file_url.includes('itunes_')) return false;
  return true;
}

export function DetailView({
  route,
  currentUser,
  userPlaylists,
  refreshKey,
  onPlayTrack,
  onNavigate,
  onLibraryChanged,
  onRequireAuth,
  onToggleLike,
  onOpenRightSidebar,
  onShowToast,
  onOpenContextMenu,
}: DetailViewProps) {
  const {
    currentTrack,
    isPlaying,
    ambientColor,
    isShuffle,
    toggleShuffle,
    isMixingEnabled,
    setMixingEnabled,
    loadingSpotifyId,
    syncCachedTrack,
    addToQueue,
    getTransitionForPair,
    setEditingTransition,
    startJamSession,
  } = usePlayer();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [playlist, setPlaylist] = useState<Playlist | null>(null);
  const [artist, setArtist] = useState<Artist | null>(null);
  const [album, setAlbum] = useState<Album | null>(null);
  const [artistAlbums, setArtistAlbums] = useState<Album[]>([]);
  const [relatedArtists, setRelatedArtists] = useState<SpotifyArtistItem[]>([]);
  const [tracks, setTracks] = useState<Track[]>([]);

  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [batchDownloading, setBatchDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);

  // Playlist ... Menu & Submenus
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [activeSubmenu, setActiveSubmenu] = useState<'folder' | 'other-playlist' | null>(
    null
  );
  const [folders, setFolders] = useState<string[]>(getStoredPlaylistFolders);
  const [newFolderName, setNewFolderName] = useState('');
  const [otherPlaylistFilter, setOtherPlaylistFilter] = useState('');
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const findMoreRef = useRef<HTMLDivElement | null>(null);

  // Playlist Recommended & Find More
  const [recommendedTracks, setRecommendedTracks] = useState<SpotifyTrackItem[]>([]);
  const [recLoading, setRecLoading] = useState(false);
  const [addingTrackKey, setAddingTrackKey] = useState<string | null>(null);
  const [findMoreOpen, setFindMoreOpen] = useState(false);
  const [findMoreQuery, setFindMoreQuery] = useState('');
  const [findMoreLocal, setFindMoreLocal] = useState<Track[]>([]);
  const [findMoreSpotify, setFindMoreSpotify] = useState<SpotifyTrackItem[]>([]);
  const [findMoreLoading, setFindMoreLoading] = useState(false);

  // Playlist Search-in-Playlist & View as (List vs Compact)
  const [playlistSearchOpen, setPlaylistSearchOpen] = useState(false);
  const [playlistFilterQuery, setPlaylistFilterQuery] = useState('');
  const [viewMode, setViewMode] = useState<'list' | 'compact'>('list');
  const [viewAsMenuOpen, setViewAsMenuOpen] = useState(false);
  const viewAsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
        setActiveSubmenu(null);
      }
      if (viewAsRef.current && !viewAsRef.current.contains(e.target as Node)) {
        setViewAsMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setIsEditing(false);
    setBatchDownloading(false);
    setDownloadProgress(null);
    setMoreMenuOpen(false);
    setActiveSubmenu(null);

    async function load() {
      try {
        if (route.type === 'playlist') {
          const data = await api.getPlaylist(route.id);
          if (!active) return;
          setPlaylist(data.playlist);
          setTracks(data.tracks);
          setEditTitle(data.playlist.title);
          setEditDesc(data.playlist.description || '');
          setArtist(null);
          setAlbum(null);
        } else if (route.type === 'artist') {
          const data = await api.getArtist(route.id);
          if (!active) return;
          setArtist(data.artist);
          setTracks(data.tracks);
          setArtistAlbums(data.albums);
          setRelatedArtists(data.relatedArtists || []);
          setPlaylist(null);
          setAlbum(null);
        } else if (route.type === 'album') {
          const data = await api.getAlbum(route.id);
          if (!active) return;
          setAlbum(data.album);
          setArtist(data.artist);
          setTracks(data.tracks);
          setPlaylist(null);
        } else if (route.type === 'likes') {
          if (!currentUser) {
            setTracks([]);
            setPlaylist(null);
            setArtist(null);
            setAlbum(null);
            setLoading(false);
            return;
          }
          const data = await api.getLikes();
          if (!active) return;
          setTracks(data.tracks);
          setPlaylist(null);
          setArtist(null);
          setAlbum(null);
        }
      } catch (err: unknown) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load details');
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [route, currentUser, refreshKey]);

  const loadRecommendations = useCallbackForRecs(playlist, tracks, setRecLoading, setRecommendedTracks);

  useEffect(() => {
    if (route.type === 'playlist' && playlist) {
      loadRecommendations();
    } else {
      setRecommendedTracks([]);
    }
  }, [route.type, playlist?.id, tracks.length]);

  // Debounced Find More inline song search
  useEffect(() => {
    if (!findMoreOpen || route.type !== 'playlist') return;
    const q = findMoreQuery.trim();
    if (!q) {
      setFindMoreLocal([]);
      setFindMoreSpotify([]);
      return;
    }

    let active = true;
    const timer = window.setTimeout(() => {
      setFindMoreLoading(true);
      Promise.all([
        api.search(q).catch(() => ({ tracks: [], artists: [], albums: [], playlists: [] })),
        api.spotifySearch(q, 8).catch(() => ({
          configured: false,
          artists: [],
          albums: [],
          tracks: [],
        })),
      ])
        .then(([localRes, spRes]) => {
          if (!active) return;
          setFindMoreLocal(localRes.tracks.slice(0, 5));
          setFindMoreSpotify(spRes.tracks.slice(0, 8));
        })
        .finally(() => {
          if (active) setFindMoreLoading(false);
        });
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [findMoreOpen, findMoreQuery, route.type]);

  const isOwner =
    route.type === 'playlist' &&
    playlist !== null &&
    currentUser !== null &&
    playlist.user_id === currentUser.id;

  const allCollectionCached = useMemo(() => {
    if ((route.type !== 'album' && route.type !== 'playlist') || tracks.length === 0) {
      return false;
    }
    return tracks.every((t) => isTrackReadyOnDisk(t));
  }, [route.type, tracks]);

  const handleDownloadCollection = async () => {
    if (
      (route.type !== 'album' && route.type !== 'playlist') ||
      batchDownloading ||
      allCollectionCached
    ) {
      return;
    }
    const uncached = tracks.filter((t) => !isTrackReadyOnDisk(t));
    if (uncached.length === 0) return;

    setBatchDownloading(true);
    let completed = tracks.length - uncached.length;
    setDownloadProgress({ done: completed, total: tracks.length });

    let cursor = 0;
    const concurrency = 2;

    const worker = async () => {
      while (cursor < uncached.length) {
        const target = uncached[cursor++];
        if (!target) break;
        try {
          let resolved: Track | null = null;
          if (target.id > 0 && target.file_url) {
            const upg = await api.upgradeTrackFull(target.id);
            resolved = { ...upg.track, is_cached: true };
          } else {
            const res = await api.playSpotifyTrack({
              spotify_id: target.spotify_id || '',
              title: target.title,
              artist_name:
                target.artist_name || artist?.name || album?.artist_name || 'Artist',
              artist_spotify_id: '',
              album_title: target.album_title || album?.title || 'Single',
              album_spotify_id: '',
              cover_url: target.cover_url || album?.cover_url || '',
              duration_sec: target.duration_sec || 0,
              album_id: album?.id,
            });
            resolved = { ...res.track, is_cached: true };
          }

          if (resolved) {
            const savedTrack = resolved;
            setTracks((prev) =>
              prev.map((row) =>
                row.id === target.id ||
                (Boolean(target.spotify_id) && row.spotify_id === target.spotify_id)
                  ? savedTrack
                  : row
              )
            );
            syncCachedTrack(savedTrack, target.spotify_id);
          }
        } catch {
          // Continue caching remaining tracks cleanly.
        } finally {
          completed += 1;
          setDownloadProgress({
            done: Math.min(completed, tracks.length),
            total: tracks.length,
          });
        }
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(concurrency, uncached.length) }, () => worker())
    );

    setBatchDownloading(false);
    setDownloadProgress(null);
    onLibraryChanged();
    onShowToast('All tracks downloaded for gapless playback');
  };

  const handleSavePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!playlist || !editTitle.trim()) return;
    setSavingEdit(true);
    try {
      const { playlist: updated } = await api.updatePlaylist(
        playlist.id,
        editTitle.trim(),
        editDesc.trim()
      );
      setPlaylist(updated);
      setIsEditing(false);
      onLibraryChanged();
      onShowToast('Saved playlist details');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update playlist');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeletePlaylist = async () => {
    if (!playlist) return;
    try {
      await api.deletePlaylist(playlist.id);
      setMoreMenuOpen(false);
      onLibraryChanged();
      onShowToast(`Deleted "${playlist.title}"`);
      onNavigate({ type: 'home' });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete playlist');
    }
  };

  const handleInviteCollaborators = () => {
    if (!playlist) return;
    const inviteUrl = `http://localhost:5173/?collab_playlist=${playlist.id}`;
    navigator.clipboard?.writeText(inviteUrl).catch(() => {});
    setMoreMenuOpen(false);
    onShowToast(`Copied collaborator invite link for "${playlist.title}"`);
  };

  const handleStartPlaylistJam = async () => {
    setMoreMenuOpen(false);
    try {
      if (tracks.length > 0 && !currentTrack) {
        onPlayTrack(tracks[0], tracks, playlist?.title || 'Playlist');
      }
      const session = await startJamSession(
        currentUser?.display_name || 'Host',
        playlist?.title || 'Playlist Jam'
      );
      onOpenRightSidebar();
      onShowToast(`Started Jam session ${session.code}`);
    } catch (err: unknown) {
      onShowToast(err instanceof Error ? err.message : 'Failed to start Jam');
    }
  };

  const handleTogglePlaylistPrivacy = async () => {
    if (!playlist) return;
    if (!isOwner) {
      onRequireAuth();
      return;
    }
    const nextPublic = playlist.is_public === 0;
    try {
      const { playlist: updated } = await api.updatePlaylist(
        playlist.id,
        playlist.title,
        playlist.description,
        { is_public: nextPublic }
      );
      setPlaylist(updated);
      setMoreMenuOpen(false);
      onLibraryChanged();
      onShowToast(
        nextPublic ? 'Playlist is now Public' : 'Playlist is now Private'
      );
    } catch (err: unknown) {
      onShowToast(err instanceof Error ? err.message : 'Could not update visibility');
    }
  };

  const handleMovePlaylistToFolder = async (folder: string) => {
    if (!playlist) return;
    if (!isOwner) {
      onRequireAuth();
      return;
    }
    try {
      const { playlist: updated } = await api.updatePlaylist(
        playlist.id,
        playlist.title,
        playlist.description,
        { folder_name: folder }
      );
      setPlaylist(updated);
      setMoreMenuOpen(false);
      setActiveSubmenu(null);
      onLibraryChanged();
      onShowToast(
        folder ? `Moved "${playlist.title}" to ${folder}` : 'Removed from folder'
      );
    } catch (err: unknown) {
      onShowToast(err instanceof Error ? err.message : 'Could not move playlist');
    }
  };

  const handleCreateNewFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newFolderName.trim();
    if (!clean) return;
    const updatedFolders = addStoredPlaylistFolder(clean);
    setFolders(updatedFolders);
    setNewFolderName('');
    await handleMovePlaylistToFolder(clean);
  };

  const handleAddPlaylistTracksToOther = async (targetPlaylist: Playlist) => {
    setMoreMenuOpen(false);
    setActiveSubmenu(null);
    const localIds = tracks.filter((t) => t.id > 0);
    if (localIds.length === 0) {
      onShowToast('No tracks in this playlist to copy yet');
      return;
    }
    let addedCount = 0;
    for (const tr of localIds) {
      try {
        const res = await api.addTrackToPlaylist(targetPlaylist.id, tr.id);
        if (res.added) addedCount += 1;
      } catch {
        // Ignore individual errors.
      }
    }
    onShowToast(`Added ${addedCount} track(s) to "${targetPlaylist.title}"`);
  };

  const handleInstantAddSpotifyTrack = async (spTrack: SpotifyTrackItem) => {
    if (!playlist) return;
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setAddingTrackKey(spTrack.spotify_id);
    try {
      const { track: ensured } = await api.ensureSpotifyTrack(spTrack);
      const alreadyInList = tracks.some(
        (t) =>
          t.id === ensured.id ||
          (Boolean(spTrack.spotify_id) && t.spotify_id === spTrack.spotify_id)
      );
      if (alreadyInList) {
        onShowToast(`"${spTrack.title}" is already in this playlist`);
        return;
      }

      if (!isOwner) {
        // Ephemeral session edit for non-owned playlists
        setTracks((prev) => [...prev, ensured]);
        setRecommendedTracks((prev) =>
          prev.filter((r) => r.spotify_id !== spTrack.spotify_id)
        );
        onShowToast(`Added "${spTrack.title}" for this session`);
        return;
      }

      const res = await api.addTrackToPlaylist(playlist.id, ensured.id);
      if (res.duplicate) {
        onShowToast(`"${spTrack.title}" is already in this playlist`);
      } else {
        setTracks((prev) => [...prev, ensured]);
        setRecommendedTracks((prev) =>
          prev.filter((r) => r.spotify_id !== spTrack.spotify_id)
        );
        onLibraryChanged();
        onShowToast(`Added "${spTrack.title}" to ${playlist.title}`);
      }
    } catch (err: unknown) {
      onShowToast(err instanceof Error ? err.message : 'Could not add track');
    } finally {
      setAddingTrackKey(null);
    }
  };

  const handleInstantAddLocalTrack = async (localTrack: Track) => {
    if (!playlist) return;
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setAddingTrackKey(`local-${localTrack.id}`);
    try {
      const alreadyInList = tracks.some((t) => t.id === localTrack.id);
      if (alreadyInList) {
        onShowToast(`"${localTrack.title}" is already in this playlist`);
        return;
      }

      if (!isOwner) {
        setTracks((prev) => [...prev, localTrack]);
        onShowToast(`Added "${localTrack.title}" for this session`);
        return;
      }

      const res = await api.addTrackToPlaylist(playlist.id, localTrack.id);
      if (res.duplicate) {
        onShowToast(`"${localTrack.title}" is already in this playlist`);
      } else {
        setTracks((prev) => [...prev, localTrack]);
        onLibraryChanged();
        onShowToast(`Added "${localTrack.title}" to ${playlist.title}`);
      }
    } catch (err: unknown) {
      onShowToast(err instanceof Error ? err.message : 'Could not add track');
    } finally {
      setAddingTrackKey(null);
    }
  };

  if (route.type === 'likes' && !currentUser) {
    return (
      <main className="flex-1 min-w-0 bg-[#121212] rounded-lg flex items-center justify-center p-8">
        <div className="text-center max-w-sm">
          <Heart className="w-10 h-10 text-neutral-400 mx-auto mb-3" />
          <h2 className="text-lg font-bold text-white mb-1">Sign in to see Liked Songs</h2>
          <p className="text-xs text-neutral-400 mb-4">
            Log in with your account or the seeded demo user to view saved tracks.
          </p>
          <button
            type="button"
            onClick={onRequireAuth}
            className="px-5 h-9 rounded-full text-xs font-bold text-black cursor-pointer"
            style={{ backgroundColor: 'var(--accent-color)' }}
          >
            Log in
          </button>
        </div>
      </main>
    );
  }

  // Unified Structured Artist Profile View
  if (route.type === 'artist' && !loading && !error && artist) {
    const fallbackAvatar =
      artist.avatar_url ||
      tracks.find((t) => t.cover_url)?.cover_url ||
      artistAlbums.find((a) => a.cover_url)?.cover_url ||
      '';

    return (
      <main className="flex-1 min-w-0 bg-[#121212] rounded-lg overflow-y-auto dark-scrollbar">
        <ArtistProfileSection
          artistKey={artist.spotify_id ? `sp:${artist.spotify_id}` : `local:${artist.id}`}
          name={artist.name}
          avatarUrl={fallbackAvatar}
          bio={artist.bio}
          wikipediaUrl={artist.wikipedia_url}
          releaseCount={artist.release_count}
          debutYear={artist.debut_year}
          followers={artist.followers || 0}
          monthlyListeners={artist.monthly_listeners}
          genres={artist.genres || []}
          localArtistId={artist.id}
          spotifyArtistId={artist.spotify_id}
          tracks={tracks}
          releases={mapLocalAlbumsToReleases(artistAlbums)}
          relatedArtists={relatedArtists}
          ambientColor={ambientColor}
          onPlayTrackRow={(track) => onPlayTrack(track, tracks, artist.name)}
          onPlayAll={(shuffleStart) => {
            if (tracks.length === 0) return;
            const idx = shuffleStart ? Math.floor(Math.random() * tracks.length) : 0;
            onPlayTrack(tracks[idx], tracks, artist.name);
          }}
          onToggleLike={onToggleLike}
          onOpenContextMenu={(tr, x, y) => onOpenContextMenu(tr, x, y)}
          onNavigate={onNavigate}
          onShowToast={onShowToast}
        />
      </main>
    );
  }

  let badge = 'Collection';
  let title = '';
  let subtitle = '';

  if (route.type === 'playlist' && playlist) {
    badge = playlist.is_public === 0 ? 'Private Playlist' : 'Public Playlist';
    title = playlist.title;
    subtitle = `${playlist.owner_name || 'Listener'} • ${tracks.length} song${
      tracks.length === 1 ? '' : 's'
    }`;
  } else if (route.type === 'album' && album) {
    badge = 'Album';
    title = album.title;
    subtitle = `${album.artist_name || 'Artist'}${
      album.release_year ? ` • ${album.release_year}` : ''
    } • ${tracks.length} song${tracks.length === 1 ? '' : 's'}`;
  } else if (route.type === 'likes') {
    badge = 'Playlist';
    title = 'Liked Songs';
    subtitle = `${currentUser?.display_name || 'You'} • ${tracks.length} liked song${
      tracks.length === 1 ? '' : 's'
    }`;
  }

  const showMixMode = (route.type === 'playlist' || route.type === 'album') && isMixingEnabled;
  const gridColsClass = showMixMode
    ? 'grid-cols-[40px_1.4fr_1fr_64px_110px]'
    : 'grid-cols-[40px_1.4fr_1fr_110px]';

  const filteredTargetPlaylists = userPlaylists.filter(
    (p) =>
      p.id !== playlist?.id &&
      p.title.toLowerCase().includes(otherPlaylistFilter.trim().toLowerCase())
  );

  const displayedTracks = useMemo(() => {
    const q = playlistFilterQuery.trim().toLowerCase();
    if (!q || route.type !== 'playlist') return tracks;
    return tracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        (t.artist_name || '').toLowerCase().includes(q) ||
        (t.album_title || '').toLowerCase().includes(q)
    );
  }, [tracks, playlistFilterQuery, route.type]);

  return (
    <main className="flex-1 min-w-0 bg-[#121212] rounded-lg overflow-y-auto dark-scrollbar">
      {loading ? (
        <div className="p-8 space-y-4 animate-pulse">
          <div className="h-44 rounded-lg bg-white/5" />
          <div className="h-64 rounded-lg bg-white/5" />
        </div>
      ) : error ? (
        <div className="p-8 text-center text-sm text-red-300">{error}</div>
      ) : (
        <div
          className="min-h-full pb-12"
          style={{
            background: `linear-gradient(180deg, ${ambientColor}40 0%, rgba(18,18,18,0) 36%, rgba(18,18,18,0) 100%)`,
          }}
        >
          {/* Header */}
          <div className="px-6 pt-8 pb-6 flex flex-col sm:flex-row items-center sm:items-end gap-6">
            {route.type === 'playlist' ? (
              <PlaylistCover
                coverUrl={playlist?.cover_url}
                previewCovers={tracks.map((t) => t.cover_url).filter(Boolean).slice(0, 4)}
                alt={title || 'Playlist'}
                className="w-44 h-44 rounded-md shadow-[0_12px_36px_rgba(0,0,0,0.6)]"
                iconClassName="w-16 h-16 text-white"
              />
            ) : route.type === 'album' ? (
              <div className="w-44 h-44 shrink-0 rounded-md overflow-hidden shadow-[0_12px_36px_rgba(0,0,0,0.6)] bg-gradient-to-br from-indigo-500 to-slate-900 flex items-center justify-center">
                {album?.cover_url ? (
                  <img
                    src={resolveMediaUrl(album.cover_url)}
                    alt={album.title}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Disc3 className="w-16 h-16 text-white" />
                )}
              </div>
            ) : (
              <div className="w-44 h-44 shrink-0 rounded-md shadow-[0_12px_36px_rgba(0,0,0,0.6)] flex items-center justify-center bg-gradient-to-br from-violet-600 to-indigo-400">
                <Heart className="w-16 h-16 text-white fill-white" />
              </div>
            )}

            <div className="min-w-0 flex-1 text-center sm:text-left">
              <div className="flex items-center justify-center sm:justify-start gap-2 flex-wrap">
                <span className="text-xs font-bold uppercase tracking-wider text-neutral-200">
                  {badge}
                </span>
                {route.type === 'playlist' && playlist?.folder_name && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10 text-[11px] font-semibold text-neutral-200">
                    <Folder className="w-3 h-3 text-[#1DB954]" />
                    <span>{playlist.folder_name}</span>
                  </span>
                )}
              </div>

              {isEditing ? (
                <form onSubmit={handleSavePlaylist} className="mt-2 space-y-2 max-w-md">
                  <input
                    type="text"
                    required
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full h-9 px-3 rounded bg-black/50 border border-white/25 text-sm font-bold text-white outline-none"
                  />
                  <input
                    type="text"
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    placeholder="Add an optional description"
                    className="w-full h-8 px-3 rounded bg-black/50 border border-white/15 text-xs text-neutral-200 outline-none"
                  />
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={savingEdit}
                      className="px-4 h-7 rounded-full text-xs font-bold text-black cursor-pointer"
                      style={{ backgroundColor: 'var(--accent-color)' }}
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsEditing(false)}
                      className="px-3 h-7 rounded-full text-xs text-neutral-300 hover:bg-white/10 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <h1 className="text-3xl sm:text-5xl font-black text-white tracking-tight mt-1 truncate">
                    {title}
                  </h1>
                  {route.type === 'playlist' && playlist?.description && (
                    <p className="text-sm text-neutral-300 mt-2">{playlist.description}</p>
                  )}
                  <p className="text-xs font-medium text-neutral-300 mt-2 flex items-center justify-center sm:justify-start gap-1.5 flex-wrap">
                    {route.type === 'album' && album ? (
                      <>
                        <ClickableArtists
                          artistText={album.artist_name || artist?.name || 'Artist'}
                          artistId={album.artist_id}
                          onNavigate={onNavigate}
                          className="font-bold text-white"
                        />
                        {album.release_year && <span>• {album.release_year}</span>}
                        <span>
                          • {tracks.length} song{tracks.length === 1 ? '' : 's'}
                        </span>
                      </>
                    ) : (
                      subtitle
                    )}
                  </p>
                </>
              )}
            </div>
          </div>

          {/* Sleek Spotify-Style Action Bar */}
          <div className="px-6 py-4 flex items-center justify-between gap-4 flex-wrap">
            {/* Left Cluster: Play, Shuffle, Mix, Download, Invite Collaborators, ... */}
            <div className="flex items-center gap-3.5 flex-wrap">
              {tracks.length > 0 && (
                <button
                  type="button"
                  onClick={() => onPlayTrack(tracks[0], tracks, title)}
                  title="Play"
                  className={`w-13 h-13 rounded-full text-black flex items-center justify-center hover:scale-105 transition-all cursor-pointer ${
                    showMixMode
                      ? 'ring-4 ring-[#1DB954]/35 shadow-[0_0_24px_rgba(29,185,84,0.5)]'
                      : 'shadow-lg'
                  }`}
                  style={{ backgroundColor: 'var(--accent-color)' }}
                >
                  <Play className="w-6 h-6 fill-black ml-0.5" />
                </button>
              )}

              {(route.type === 'playlist' || route.type === 'album') && (
                <div className="relative flex flex-col items-center">
                  <button
                    type="button"
                    onClick={toggleShuffle}
                    title="Shuffle"
                    className={`w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center transition-colors cursor-pointer ${
                      isShuffle ? 'text-[#1DB954]' : 'text-neutral-300 hover:text-white'
                    }`}
                  >
                    <Shuffle className="w-5 h-5" />
                  </button>
                  {isShuffle && (
                    <span className="w-1 h-1 rounded-full bg-[#1DB954] mt-0.5" />
                  )}
                </div>
              )}

              {(route.type === 'playlist' || route.type === 'album') && (
                <div className="relative flex flex-col items-center">
                  <button
                    type="button"
                    onClick={() => setMixingEnabled(!isMixingEnabled)}
                    title={
                      isMixingEnabled
                        ? 'Turn off Dual-Deck Mixing'
                        : 'Turn on Dual-Deck Mixing (5s Blend)'
                    }
                    className={`px-3.5 h-8 rounded-full border flex items-center gap-1.5 text-xs font-bold transition-all cursor-pointer ${
                      isMixingEnabled
                        ? 'bg-[#1DB954]/15 border-[#1DB954]/50 text-[#1DB954]'
                        : 'bg-white/10 border-transparent text-white hover:bg-white/20'
                    }`}
                  >
                    <SlidersVertical className="w-3.5 h-3.5" />
                    <span>Mix</span>
                  </button>
                  {isMixingEnabled && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#1DB954] mt-1 shadow-[0_0_8px_#1DB954]" />
                  )}
                </div>
              )}

              {(route.type === 'album' || route.type === 'playlist') &&
                tracks.length > 0 && (
                  <button
                    type="button"
                    disabled={batchDownloading || allCollectionCached}
                    onClick={handleDownloadCollection}
                    title={
                      allCollectionCached
                        ? 'Downloaded for gapless playback'
                        : route.type === 'album'
                          ? 'Download entire album'
                          : 'Download playlist'
                    }
                    className={`h-9 px-2.5 rounded-full flex items-center gap-1.5 text-xs font-bold transition-all cursor-pointer ${
                      allCollectionCached
                        ? 'text-[#1DB954] bg-[#1DB954]/15'
                        : batchDownloading
                          ? 'bg-white/15 text-white'
                          : 'hover:bg-white/10 text-neutral-300 hover:text-white'
                    }`}
                  >
                    {batchDownloading && downloadProgress ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin text-[#1DB954]" />
                        <span>
                          Downloading {downloadProgress.done}/{downloadProgress.total}...
                        </span>
                      </>
                    ) : allCollectionCached ? (
                      <>
                        <CheckCircle2 className="w-5 h-5 text-[#1DB954]" />
                        {route.type === 'album' && <span>Downloaded</span>}
                      </>
                    ) : (
                      <>
                        <ArrowDownCircle className="w-5 h-5" />
                        {route.type === 'album' && <span>Download Album</span>}
                      </>
                    )}
                  </button>
                )}

              {route.type === 'playlist' && playlist && (
                <>
                  {/* Invite Collaborators Icon */}
                  <button
                    type="button"
                    onClick={handleInviteCollaborators}
                    title="Invite collaborators"
                    className="w-9 h-9 rounded-full hover:bg-white/10 text-neutral-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <UserPlus className="w-5 h-5" />
                  </button>

                  {/* Full Spotify Playlist ... Dropdown Menu */}
                  <div className="relative" ref={moreMenuRef}>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen((prev) => !prev);
                        setActiveSubmenu(null);
                      }}
                      title="More options"
                      className="w-9 h-9 rounded-full hover:bg-white/10 text-neutral-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <MoreHorizontal className="w-5 h-5" />
                    </button>

                    {moreMenuOpen && (
                      <div className="absolute left-0 mt-2 w-60 rounded-md bg-[#282828] shadow-[0_16px_40px_rgba(0,0,0,0.75)] py-1.5 z-50 text-xs font-medium text-neutral-100">
                        <button
                          type="button"
                          onClick={() => {
                            tracks.forEach((t) => addToQueue(t));
                            setMoreMenuOpen(false);
                            onShowToast(`Added ${tracks.length} track(s) to queue`);
                          }}
                          className="w-full px-3.5 py-2.5 text-left hover:bg-white/10 flex items-center gap-2.5 cursor-pointer"
                        >
                          <ListPlus className="w-4 h-4 text-neutral-300" />
                          <span>Add to queue</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleStartPlaylistJam}
                          className="w-full px-3.5 py-2.5 text-left hover:bg-white/10 flex items-center gap-2.5 text-[#1DB954] font-bold cursor-pointer"
                        >
                          <Radio className="w-4 h-4" />
                          <span>Start a Jam</span>
                        </button>

                        <div className="my-1 h-px bg-white/10" />

                        {isOwner && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setMoreMenuOpen(false);
                                setIsEditing(true);
                              }}
                              className="w-full px-3.5 py-2.5 text-left hover:bg-white/10 flex items-center gap-2.5 cursor-pointer"
                            >
                              <Pencil className="w-4 h-4 text-neutral-300" />
                              <span>Edit details</span>
                            </button>

                            <button
                              type="button"
                              onClick={handleDeletePlaylist}
                              className="w-full px-3.5 py-2.5 text-left hover:bg-white/10 flex items-center gap-2.5 text-red-300 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                              <span>Delete</span>
                            </button>
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            setMoreMenuOpen(false);
                            handleDownloadCollection();
                          }}
                          className="w-full px-3.5 py-2.5 text-left hover:bg-white/10 flex items-center gap-2.5 cursor-pointer"
                        >
                          <ArrowDownCircle className="w-4 h-4 text-neutral-300" />
                          <span>Download</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleTogglePlaylistPrivacy}
                          className="w-full px-3.5 py-2.5 text-left hover:bg-white/10 flex items-center gap-2.5 cursor-pointer"
                        >
                          {playlist.is_public === 0 ? (
                            <>
                              <Globe className="w-4 h-4 text-neutral-300" />
                              <span>Make public</span>
                            </>
                          ) : (
                            <>
                              <Lock className="w-4 h-4 text-neutral-300" />
                              <span>Make private</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={handleInviteCollaborators}
                          className="w-full px-3.5 py-2.5 text-left hover:bg-white/10 flex items-center gap-2.5 cursor-pointer"
                        >
                          <UserPlus className="w-4 h-4 text-neutral-300" />
                          <span>Invite collaborators</span>
                        </button>

                        <div className="my-1 h-px bg-white/10" />

                        {/* Move to folder ► */}
                        <div className="relative">
                          <button
                            type="button"
                            onMouseEnter={() => setActiveSubmenu('folder')}
                            onClick={() =>
                              setActiveSubmenu((prev) =>
                                prev === 'folder' ? null : 'folder'
                              )
                            }
                            className="w-full px-3.5 py-2.5 text-left hover:bg-white/10 flex items-center justify-between cursor-pointer"
                          >
                            <span className="flex items-center gap-2.5">
                              <Folder className="w-4 h-4 text-neutral-300" />
                              <span>Move to folder</span>
                            </span>
                            <ChevronRight className="w-4 h-4 text-neutral-400" />
                          </button>

                          {activeSubmenu === 'folder' && (
                            <div className="sm:absolute sm:left-full sm:top-0 sm:ml-1 w-56 rounded-md bg-[#282828] shadow-2xl p-2 z-50 space-y-1">
                              <form
                                onSubmit={handleCreateNewFolder}
                                className="flex items-center gap-1 pb-1.5 border-b border-white/10"
                              >
                                <FolderPlus className="w-3.5 h-3.5 text-neutral-400 shrink-0 ml-1" />
                                <input
                                  type="text"
                                  value={newFolderName}
                                  onChange={(e) => setNewFolderName(e.target.value)}
                                  placeholder="Create folder..."
                                  className="flex-1 h-7 px-2 bg-[#181818] rounded text-xs text-white outline-none"
                                />
                                <button
                                  type="submit"
                                  className="px-2 h-7 rounded bg-[#1DB954] text-black text-[11px] font-bold cursor-pointer"
                                >
                                  Add
                                </button>
                              </form>

                              {playlist.folder_name && (
                                <button
                                  type="button"
                                  onClick={() => handleMovePlaylistToFolder('')}
                                  className="w-full px-2.5 py-1.5 rounded text-left text-neutral-400 hover:bg-white/10 hover:text-white cursor-pointer"
                                >
                                  Remove from folder
                                </button>
                              )}

                              {folders.map((f) => (
                                <button
                                  key={f}
                                  type="button"
                                  onClick={() => handleMovePlaylistToFolder(f)}
                                  className={`w-full px-2.5 py-1.5 rounded text-left hover:bg-white/10 flex items-center justify-between cursor-pointer ${
                                    playlist.folder_name === f ? 'text-[#1DB954]' : ''
                                  }`}
                                >
                                  <span className="truncate">{f}</span>
                                  {playlist.folder_name === f && (
                                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                  )}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Add to other playlist ► */}
                        <div className="relative">
                          <button
                            type="button"
                            onMouseEnter={() => setActiveSubmenu('other-playlist')}
                            onClick={() =>
                              setActiveSubmenu((prev) =>
                                prev === 'other-playlist' ? null : 'other-playlist'
                              )
                            }
                            className="w-full px-3.5 py-2.5 text-left hover:bg-white/10 flex items-center justify-between cursor-pointer"
                          >
                            <span className="flex items-center gap-2.5">
                              <Plus className="w-4 h-4 text-neutral-300" />
                              <span>Add to other playlist</span>
                            </span>
                            <ChevronRight className="w-4 h-4 text-neutral-400" />
                          </button>

                          {activeSubmenu === 'other-playlist' && (
                            <div className="sm:absolute sm:left-full sm:top-0 sm:ml-1 w-56 rounded-md bg-[#282828] shadow-2xl p-2 z-50 space-y-1.5">
                              <input
                                type="text"
                                value={otherPlaylistFilter}
                                onChange={(e) => setOtherPlaylistFilter(e.target.value)}
                                placeholder="Find a playlist"
                                className="w-full h-7 px-2.5 rounded bg-[#181818] text-xs text-white placeholder:text-neutral-400 outline-none"
                              />
                              <div className="max-h-44 overflow-y-auto dark-scrollbar space-y-0.5">
                                {filteredTargetPlaylists.length === 0 ? (
                                  <p className="px-2 py-2 text-[11px] text-neutral-400">
                                    No other playlists found
                                  </p>
                                ) : (
                                  filteredTargetPlaylists.map((tp) => (
                                    <button
                                      key={tp.id}
                                      type="button"
                                      onClick={() => handleAddPlaylistTracksToOther(tp)}
                                      className="w-full px-2.5 py-1.5 rounded text-left hover:bg-white/10 truncate cursor-pointer"
                                    >
                                      {tp.title}
                                    </button>
                                  ))
                                )}
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="my-1 h-px bg-white/10" />

                        <button
                          type="button"
                          onClick={() => {
                            const shareLink = `http://localhost:5173/?playlist=${playlist.id}`;
                            navigator.clipboard?.writeText(shareLink).catch(() => {});
                            setMoreMenuOpen(false);
                            onShowToast('Copied playlist link to clipboard');
                          }}
                          className="w-full px-3.5 py-2.5 text-left hover:bg-white/10 flex items-center gap-2.5 cursor-pointer"
                        >
                          <Share2 className="w-4 h-4 text-neutral-300" />
                          <span>Share</span>
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* Right Cluster: Search-in-playlist + Spotify View as (List / Compact) */}
            {route.type === 'playlist' && (
              <div className="flex items-center gap-2">
                {playlistSearchOpen ? (
                  <div className="relative flex items-center">
                    <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 pointer-events-none" />
                    <input
                      type="text"
                      value={playlistFilterQuery}
                      onChange={(e) => setPlaylistFilterQuery(e.target.value)}
                      placeholder="Search in playlist"
                      autoFocus
                      className="h-8 w-44 pl-8 pr-7 rounded-md bg-[#242424] text-xs text-white placeholder:text-neutral-400 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setPlaylistFilterQuery('');
                        setPlaylistSearchOpen(false);
                      }}
                      className="absolute right-2 text-neutral-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setPlaylistSearchOpen(true)}
                    title="Search in playlist"
                    className="w-8 h-8 rounded-full hover:bg-white/10 text-neutral-300 hover:text-white flex items-center justify-center cursor-pointer"
                  >
                    <Search className="w-4 h-4" />
                  </button>
                )}

                <div className="relative" ref={viewAsRef}>
                  <button
                    type="button"
                    onClick={() => setViewAsMenuOpen((prev) => !prev)}
                    className="h-8 px-2.5 rounded-md hover:bg-white/10 text-xs font-medium text-neutral-300 hover:text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>{viewMode === 'compact' ? 'Compact' : 'List'}</span>
                    <AlignJustify className="w-4 h-4" />
                  </button>

                  {viewAsMenuOpen && (
                    <div className="absolute right-0 mt-1.5 w-44 rounded-md bg-[#282828] shadow-2xl py-1.5 z-50 text-xs">
                      <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                        View as
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setViewMode('list');
                          setViewAsMenuOpen(false);
                        }}
                        className={`w-full px-3 py-2 text-left hover:bg-white/10 flex items-center justify-between cursor-pointer ${
                          viewMode === 'list' ? 'text-[#1DB954] font-bold' : 'text-neutral-200'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <List className="w-3.5 h-3.5" />
                          <span>List</span>
                        </span>
                        {viewMode === 'list' && <Check className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setViewMode('compact');
                          setViewAsMenuOpen(false);
                        }}
                        className={`w-full px-3 py-2 text-left hover:bg-white/10 flex items-center justify-between cursor-pointer ${
                          viewMode === 'compact'
                            ? 'text-[#1DB954] font-bold'
                            : 'text-neutral-200'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <AlignJustify className="w-3.5 h-3.5" />
                          <span>Compact</span>
                        </span>
                        {viewMode === 'compact' && <Check className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Track Table */}
          <div className="px-6 pb-8">
            {tracks.length === 0 ? (
              <div className="rounded-lg bg-white/5 p-6 text-center text-xs text-neutral-400">
                No tracks in this collection yet. Use Find more or Recommended below to add songs.
              </div>
            ) : (
              <div className="w-full">
                <div
                  className={`grid ${gridColsClass} gap-4 px-3 py-2 border-b border-white/10 text-xs font-medium text-neutral-400 uppercase tracking-wider`}
                >
                  <span className="text-center">#</span>
                  <span>Title</span>
                  <span>Album</span>
                  {showMixMode && <span className="text-right">BPM</span>}
                  <span className="flex justify-end pr-2">
                    <Clock className="w-4 h-4" />
                  </span>
                </div>

                <div className="mt-1">
                  {displayedTracks.map((track, idx) => {
                    const isRowLoading =
                      Boolean(track.spotify_id) && loadingSpotifyId === track.spotify_id;
                    const isActive =
                      (track.id > 0 && currentTrack?.id === track.id) ||
                      (Boolean(track.spotify_id) &&
                        currentTrack?.spotify_id === track.spotify_id);
                    const isCached = isTrackReadyOnDisk(track);
                    const nextTr =
                      idx < displayedTracks.length - 1 ? displayedTracks[idx + 1] : null;
                    const showAutoMixPill = showMixMode && nextTr !== null;
                    const pairCfg =
                      showAutoMixPill && nextTr
                        ? getTransitionForPair(track, nextTr)
                        : null;
                    const trackCover = track.cover_url || album?.cover_url || '';
                    const isCompact = route.type === 'playlist' && viewMode === 'compact';

                    return (
                      <div key={`${track.id}-${track.spotify_id || idx}`}>
                        <div
                          onContextMenu={(e) => {
                            if (track.id < 0) return;
                            e.preventDefault();
                            onOpenContextMenu(
                              track,
                              e.clientX,
                              e.clientY,
                              route.type === 'playlist' && playlist
                                ? playlist.id
                                : undefined
                            );
                          }}
                          className={`w-full grid ${gridColsClass} gap-4 px-3 ${
                            isCompact ? 'py-1.5' : 'py-2'
                          } rounded-md hover:bg-white/[0.08] items-center text-left group transition-colors`}
                        >
                          <button
                            type="button"
                            onClick={() => onPlayTrack(track, tracks, title)}
                            className={`text-center text-xs cursor-pointer flex items-center justify-center ${
                              isRowLoading ? '' : 'group-hover:hidden'
                            }`}
                            style={{
                              color: isActive ? 'var(--accent-color)' : undefined,
                            }}
                          >
                            {isRowLoading ? (
                              <Loader2
                                className="w-4 h-4 animate-spin"
                                style={{ color: 'var(--accent-color)' }}
                              />
                            ) : isActive && isPlaying ? (
                              <AudioLines className="w-4 h-4 animate-pulse" />
                            ) : (
                              <span
                                className={
                                  isActive
                                    ? 'font-mono font-bold'
                                    : 'font-mono text-neutral-400'
                                }
                              >
                                {idx + 1}
                              </span>
                            )}
                          </button>
                          {!isRowLoading && (
                            <button
                              type="button"
                              onClick={() => onPlayTrack(track, tracks, title)}
                              className="hidden group-hover:flex justify-center text-white cursor-pointer"
                            >
                              <Play className="w-3.5 h-3.5 fill-white" />
                            </button>
                          )}

                          <div className="min-w-0 flex items-center gap-3">
                            {route.type !== 'album' && !isCompact && (
                              <button
                                type="button"
                                onClick={() => onPlayTrack(track, tracks, title)}
                                className="w-10 h-10 rounded overflow-hidden bg-[#282828] shrink-0 flex items-center justify-center cursor-pointer"
                              >
                                {trackCover ? (
                                  <img
                                    src={resolveMediaUrl(trackCover)}
                                    alt={track.title}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <Disc3 className="w-4 h-4 text-neutral-400" />
                                )}
                              </button>
                            )}

                            <div className="min-w-0 flex-1">
                              <button
                                type="button"
                                onClick={() => onPlayTrack(track, tracks, title)}
                                className="block max-w-full text-left cursor-pointer"
                              >
                                <p
                                  className="text-sm font-medium truncate"
                                  style={{
                                    color: isActive ? 'var(--accent-color)' : '#ffffff',
                                  }}
                                >
                                  {track.title}
                                </p>
                              </button>
                              <div className="flex items-center gap-1.5 text-xs text-neutral-400 truncate">
                                {(route.type === 'album' || route.type === 'playlist') &&
                                  isCached && (
                                    <CheckCircle2 className="w-3.5 h-3.5 text-[#1DB954] shrink-0" />
                                  )}
                                {isRowLoading ? (
                                  <span style={{ color: 'var(--accent-color)' }}>
                                    Loading full track...
                                  </span>
                                ) : (
                                  <ClickableArtists
                                    artistText={track.artist_name || artist?.name || 'Artist'}
                                    artistId={track.artist_id}
                                    onNavigate={onNavigate}
                                    className="truncate"
                                  />
                                )}
                              </div>
                            </div>
                          </div>

                          <span className="text-xs text-neutral-400 truncate">
                            {track.album_title || album?.title || 'Single'}
                          </span>

                          {showMixMode && (
                            <span className="text-xs font-mono text-neutral-300 tabular-nums text-right">
                              {estimateTrackBpm(track)}
                            </span>
                          )}

                          <div className="flex items-center justify-end gap-2">
                            {track.play_count > 0 && (
                              <span
                                className="hidden md:inline-block text-[11px] font-mono text-neutral-400 tabular-nums mr-1"
                                title={`${track.play_count.toLocaleString()} plays`}
                              >
                                {track.play_count.toLocaleString()}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => onToggleLike(track)}
                              title={track.is_liked ? 'Unlike' : 'Like'}
                              className="p-1 text-neutral-400 hover:text-white cursor-pointer"
                            >
                              <Heart
                                className={`w-3.5 h-3.5 ${
                                  track.is_liked
                                    ? 'fill-[var(--accent-color)] text-[var(--accent-color)]'
                                    : ''
                                }`}
                              />
                            </button>
                            <span className="text-xs font-mono text-neutral-400 tabular-nums w-9 text-right">
                              {formatDuration(track.duration_sec)}
                            </span>
                            {track.id > 0 ? (
                              <button
                                type="button"
                                onClick={(e) =>
                                  onOpenContextMenu(
                                    track,
                                    e.clientX,
                                    e.clientY,
                                    route.type === 'playlist' && playlist
                                      ? playlist.id
                                      : undefined
                                  )
                                }
                                title="More options"
                                className="p-1 text-neutral-400 hover:text-white cursor-pointer"
                              >
                                <MoreHorizontal className="w-4 h-4" />
                              </button>
                            ) : (
                              <span className="w-6" />
                            )}
                          </div>
                        </div>

                        {/* Clickable Spotify Transition Pill -> Opens Right-Sidebar Edit Transition Drawer */}
                        {showAutoMixPill && nextTr && pairCfg && (
                          <div className="pl-[80px] py-0.5 flex items-center">
                            <div className="flex flex-col items-center">
                              <div className="w-px h-2 bg-[#1DB954]/45" />
                              <button
                                type="button"
                                onClick={() => {
                                  onOpenRightSidebar();
                                  setEditingTransition({
                                    pairKey: buildTransitionPairKey(track, nextTr),
                                    fromTrack: track,
                                    toTrack: nextTr,
                                  });
                                }}
                                title="Click to customize crossfade transition"
                                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border transition-all cursor-pointer hover:scale-105 ${
                                  pairCfg.isCustom
                                    ? 'bg-[#1DB954] text-black border-[#1DB954]'
                                    : 'bg-[#1DB954]/15 text-[#1DB954] border-[#1DB954]/35 hover:bg-[#1DB954]/25'
                                }`}
                              >
                                <Sparkles className="w-2.5 h-2.5" />
                                <span>
                                  {pairCfg.isCustom
                                    ? `Custom • ${pairCfg.durationSec}s`
                                    : 'Auto'}
                                </span>
                              </button>
                              <div className="w-px h-2 bg-[#1DB954]/45" />
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Playlist Bottom Sections: Find more & Recommended */}
            {route.type === 'playlist' && playlist && (
              <div className="mt-10 space-y-10">
                {/* Find More Toggle & Inline Live Song Search */}
                <div ref={findMoreRef} className="border-t border-white/10 pt-6">
                  {!findMoreOpen ? (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => setFindMoreOpen(true)}
                        className="text-xs font-bold text-neutral-300 hover:text-white px-4 py-2 rounded-full hover:bg-white/10 transition-colors cursor-pointer"
                      >
                        Find more
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-4 max-w-3xl">
                      <div className="flex items-center justify-between gap-4">
                        <h3 className="text-xl font-bold text-white">
                          Let&apos;s find something for your playlist
                        </h3>
                        <button
                          type="button"
                          onClick={() => {
                            setFindMoreOpen(false);
                            setFindMoreQuery('');
                          }}
                          title="Close Find more"
                          className="w-8 h-8 rounded-full hover:bg-white/10 text-neutral-400 hover:text-white flex items-center justify-center cursor-pointer"
                        >
                          <X className="w-5 h-5" />
                        </button>
                      </div>

                      <div className="relative max-w-md">
                        <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={findMoreQuery}
                          onChange={(e) => setFindMoreQuery(e.target.value)}
                          placeholder="Search for songs"
                          autoFocus
                          className="w-full h-10 pl-10 pr-8 rounded-md bg-[#242424] text-sm text-white placeholder:text-neutral-400 outline-none focus:ring-1 focus:ring-white/40"
                        />
                        {findMoreQuery && (
                          <button
                            type="button"
                            onClick={() => setFindMoreQuery('')}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      {findMoreLoading ? (
                        <div className="py-4 flex items-center gap-2 text-xs text-neutral-400">
                          <Loader2 className="w-4 h-4 animate-spin text-[#1DB954]" />
                          <span>Searching songs...</span>
                        </div>
                      ) : (
                        <div className="space-y-1">
                          {findMoreLocal.map((lt) => {
                            const busy = addingTrackKey === `local-${lt.id}`;
                            return (
                              <div
                                key={`fm-local-${lt.id}`}
                                className="px-3 py-2 rounded-md hover:bg-white/[0.08] flex items-center justify-between gap-3"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <div className="w-10 h-10 rounded overflow-hidden bg-[#282828] shrink-0 flex items-center justify-center">
                                    {lt.cover_url ? (
                                      <img
                                        src={resolveMediaUrl(lt.cover_url)}
                                        alt={lt.title}
                                        className="w-full h-full object-cover"
                                      />
                                    ) : (
                                      <Disc3 className="w-4 h-4 text-neutral-500" />
                                    )}
                                  </div>
                                  <div className="min-w-0">
                                    <p className="text-sm font-medium text-white truncate">
                                      {lt.title}
                                    </p>
                                    <ClickableArtists
                                      artistText={lt.artist_name || 'Artist'}
                                      artistId={lt.artist_id}
                                      onNavigate={onNavigate}
                                      className="text-xs text-neutral-400 truncate block"
                                    />
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleInstantAddLocalTrack(lt)}
                                  className="h-8 px-4 rounded-full border border-neutral-500 hover:border-white hover:scale-105 text-xs font-bold text-white transition-all cursor-pointer shrink-0"
                                >
                                  {busy ? 'Adding...' : 'Add'}
                                </button>
                              </div>
                            );
                          })}

                          {findMoreSpotify.map((st) => {
                            const busy = addingTrackKey === st.spotify_id;
                            return (
                              <div
                                key={`fm-sp-${st.spotify_id}`}
                                className="px-3 py-2 rounded-md hover:bg-white/[0.08] flex items-center justify-between gap-3"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <div className="w-10 h-10 rounded overflow-hidden bg-[#282828] shrink-0 flex items-center justify-center">
                                    {st.cover_url ? (
                                      <img
                                        src={st.cover_url}
                                        alt={st.title}
                                        className="w-full h-full object-cover"
                                      />
                                    ) : (
                                      <Disc3 className="w-4 h-4 text-neutral-500" />
                                    )}
                                  </div>
                                  <div className="min-w-0">
                                    <p className="text-sm font-medium text-white truncate">
                                      {st.title}
                                    </p>
                                    <div className="text-xs text-neutral-400 truncate">
                                      <ClickableArtists
                                        artistText={st.artist_name}
                                        artistSpotifyId={st.artist_spotify_id}
                                        onNavigate={onNavigate}
                                      />
                                      <span> • {st.album_title}</span>
                                    </div>
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleInstantAddSpotifyTrack(st)}
                                  className="h-8 px-4 rounded-full border border-neutral-500 hover:border-white hover:scale-105 text-xs font-bold text-white transition-all cursor-pointer shrink-0"
                                >
                                  {busy ? 'Adding...' : 'Add'}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Recommended Section (Based on what's in this playlist) */}
                <section className="max-w-4xl">
                  <div className="flex items-center justify-between gap-4 mb-3">
                    <div>
                      <h3 className="text-xl font-bold text-white">Recommended</h3>
                      <p className="text-xs text-neutral-400 mt-0.5">
                        Based on what&apos;s in this playlist
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={recLoading}
                      onClick={loadRecommendations}
                      className="px-3.5 h-8 rounded-full bg-white/10 hover:bg-white/15 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${recLoading ? 'animate-spin' : ''}`}
                      />
                      <span>Refresh</span>
                    </button>
                  </div>

                  {recLoading ? (
                    <div className="space-y-2 animate-pulse">
                      {Array.from({ length: 4 }).map((_, i) => (
                        <div key={i} className="h-13 rounded-md bg-white/5" />
                      ))}
                    </div>
                  ) : recommendedTracks.length === 0 ? (
                    <p className="text-xs text-neutral-500">
                      Add a song or connect Spotify credentials to see tailored recommendations.
                    </p>
                  ) : (
                    <div className="space-y-1">
                      {recommendedTracks.map((rec) => {
                        const busy = addingTrackKey === rec.spotify_id;
                        return (
                          <div
                            key={rec.spotify_id}
                            className="px-3 py-2 rounded-md hover:bg-white/[0.08] flex items-center justify-between gap-4 group transition-colors"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                const tempTrack: Track = {
                                  id: -9000,
                                  title: rec.title,
                                  artist_id: 0,
                                  album_id: null,
                                  file_url: '',
                                  cover_url: rec.cover_url,
                                  canvas_gif_url: '',
                                  duration_sec: rec.duration_sec,
                                  genre: 'Spotify',
                                  lyrics: '',
                                  play_count: 0,
                                  spotify_id: rec.spotify_id,
                                  artist_name: rec.artist_name,
                                  album_title: rec.album_title,
                                };
                                onPlayTrack(tempTrack, [tempTrack], 'Recommended');
                              }}
                              className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                            >
                              <div className="relative w-10 h-10 rounded overflow-hidden bg-[#282828] shrink-0 flex items-center justify-center">
                                {rec.cover_url ? (
                                  <img
                                    src={rec.cover_url}
                                    alt={rec.title}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <Disc3 className="w-4 h-4 text-neutral-500" />
                                )}
                                <div className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                  <Play className="w-4 h-4 text-white fill-white" />
                                </div>
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium text-white truncate">
                                  {rec.title}
                                </p>
                                <ClickableArtists
                                  artistText={rec.artist_name}
                                  artistSpotifyId={rec.artist_spotify_id}
                                  onNavigate={onNavigate}
                                  className="text-xs text-neutral-400 truncate block"
                                />
                              </div>
                              <span className="hidden sm:block text-xs text-neutral-400 truncate max-w-[180px]">
                                {rec.album_title}
                              </span>
                            </button>

                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleInstantAddSpotifyTrack(rec)}
                              className="h-8 px-4 rounded-full border border-neutral-500 hover:border-white hover:scale-105 text-xs font-bold text-white transition-all cursor-pointer shrink-0"
                            >
                              {busy ? 'Adding...' : 'Add'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
}

function useCallbackForRecs(
  playlist: Playlist | null,
  tracks: Track[],
  setRecLoading: (v: boolean) => void,
  setRecommendedTracks: (items: SpotifyTrackItem[]) => void
) {
  return () => {
    if (!playlist) return;
    const seedArtists = Array.from(
      new Set(
        tracks
          .map((t) => (t.primary_artist_name || t.artist_name || '').split(',')[0].trim())
          .filter(Boolean)
      )
    );
    const randomSeed =
      seedArtists.length > 0
        ? seedArtists[Math.floor(Math.random() * seedArtists.length)]
        : playlist.title || 'Global Top Hits';
    const excludeTitles = tracks.map((t) => t.title);

    setRecLoading(true);
    api
      .getSpotifyRecommendations(randomSeed, excludeTitles, 6)
      .then(({ tracks: recs }) => setRecommendedTracks(recs || []))
      .catch(() => setRecommendedTracks([]))
      .finally(() => setRecLoading(false));
  };
}
