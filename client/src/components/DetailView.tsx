import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownCircle,
  AudioLines,
  CheckCircle2,
  Clock,
  Disc3,
  Heart,
  Loader2,
  Mic2,
  MoreHorizontal,
  Pencil,
  Play,
  Shuffle,
  SlidersVertical,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api, resolveMediaUrl } from '../api/client';
import { usePlayer } from '../context/PlayerContext';
import type { Album, Artist, Playlist, RouteView, Track, User } from '../types/music';
import { PlaylistCover } from './PlaylistCover';

interface DetailViewProps {
  route: Extract<RouteView, { type: 'playlist' | 'artist' | 'album' | 'likes' }>;
  currentUser: User | null;
  refreshKey: number;
  onPlayTrack: (track: Track, contextList?: Track[], contextLabel?: string) => void;
  onNavigate: (view: RouteView) => void;
  onLibraryChanged: () => void;
  onRequireAuth: () => void;
  onToggleLike: (track: Track) => void;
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
  refreshKey,
  onPlayTrack,
  onNavigate,
  onLibraryChanged,
  onRequireAuth,
  onToggleLike,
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
  } = usePlayer();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [playlist, setPlaylist] = useState<Playlist | null>(null);
  const [artist, setArtist] = useState<Artist | null>(null);
  const [album, setAlbum] = useState<Album | null>(null);
  const [artistAlbums, setArtistAlbums] = useState<Album[]>([]);
  const [tracks, setTracks] = useState<Track[]>([]);

  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [albumDownloading, setAlbumDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setIsEditing(false);
    setAlbumDownloading(false);
    setDownloadProgress(null);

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

  const isOwner =
    route.type === 'playlist' &&
    playlist !== null &&
    currentUser !== null &&
    playlist.user_id === currentUser.id;

  const allAlbumCached = useMemo(() => {
    if (route.type !== 'album' || tracks.length === 0) return false;
    return tracks.every((t) => isTrackReadyOnDisk(t));
  }, [route.type, tracks]);

  const handleDownloadEntireAlbum = async () => {
    if (route.type !== 'album' || !album || albumDownloading || allAlbumCached) return;
    const uncached = tracks.filter((t) => !isTrackReadyOnDisk(t));
    if (uncached.length === 0) return;

    setAlbumDownloading(true);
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
              artist_name: target.artist_name || artist?.name || album.artist_name || 'Artist',
              artist_spotify_id: '',
              album_title: album.title,
              album_spotify_id: '',
              cover_url: target.cover_url || album.cover_url || '',
              duration_sec: target.duration_sec || 0,
              album_id: album.id,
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
          // Continue caching remaining album tracks cleanly.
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

    setAlbumDownloading(false);
    setDownloadProgress(null);
    onLibraryChanged();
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
      onLibraryChanged();
      onNavigate({ type: 'home' });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete playlist');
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

  let badge = 'Collection';
  let title = '';
  let subtitle = '';

  if (route.type === 'playlist' && playlist) {
    badge = 'Playlist';
    title = playlist.title;
    subtitle = `${playlist.owner_name || 'Listener'} • ${tracks.length} song${
      tracks.length === 1 ? '' : 's'
    }`;
  } else if (route.type === 'artist' && artist) {
    badge = 'Artist';
    title = artist.name;
    subtitle = artist.bio || 'Featured Artist';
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

  const showMixMode = route.type === 'playlist' && isMixingEnabled;
  const gridColsClass = showMixMode
    ? 'grid-cols-[40px_1.4fr_1fr_64px_110px]'
    : 'grid-cols-[40px_1.4fr_1fr_110px]';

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
          className="min-h-full"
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
                className="w-40 h-40 rounded-lg shadow-2xl"
                iconClassName="w-16 h-16 text-white"
              />
            ) : route.type === 'artist' ? (
              <div className="w-40 h-40 shrink-0 rounded-full overflow-hidden shadow-2xl bg-gradient-to-br from-fuchsia-500 to-purple-950 flex items-center justify-center">
                {artist?.avatar_url ||
                tracks.find((t) => t.cover_url)?.cover_url ||
                artistAlbums.find((a) => a.cover_url)?.cover_url ? (
                  <img
                    src={resolveMediaUrl(
                      artist?.avatar_url ||
                        tracks.find((t) => t.cover_url)?.cover_url ||
                        artistAlbums.find((a) => a.cover_url)?.cover_url
                    )}
                    alt={artist?.name || 'Artist'}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Mic2 className="w-16 h-16 text-white" />
                )}
              </div>
            ) : route.type === 'album' ? (
              <div className="w-40 h-40 shrink-0 rounded-lg overflow-hidden shadow-2xl bg-gradient-to-br from-indigo-500 to-slate-900 flex items-center justify-center">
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
              <div className="w-40 h-40 shrink-0 rounded-lg shadow-2xl flex items-center justify-center bg-gradient-to-br from-violet-600 to-indigo-400">
                <Heart className="w-16 h-16 text-white fill-white" />
              </div>
            )}

            <div className="min-w-0 flex-1 text-center sm:text-left">
              <span className="text-xs font-bold uppercase tracking-wider text-neutral-200">
                {badge}
              </span>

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
                    placeholder="Description"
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
                  <p className="text-xs text-neutral-300 mt-2">{subtitle}</p>
                </>
              )}
            </div>
          </div>

          {/* Action Bar */}
          <div className="px-6 py-4 flex items-center gap-3.5 flex-wrap">
            {tracks.length > 0 && (
              <button
                type="button"
                onClick={() => onPlayTrack(tracks[0], tracks, title)}
                title="Play"
                className={`w-12 h-12 rounded-full text-black flex items-center justify-center hover:scale-105 transition-all cursor-pointer ${
                  showMixMode
                    ? 'ring-4 ring-[#1DB954]/35 shadow-[0_0_24px_rgba(29,185,84,0.5)]'
                    : 'shadow-lg'
                }`}
                style={{ backgroundColor: 'var(--accent-color)' }}
              >
                <Play className="w-5 h-5 fill-black ml-0.5" />
              </button>
            )}

            {(route.type === 'playlist' || route.type === 'album') && tracks.length > 0 && (
              <div className="relative flex flex-col items-center">
                <button
                  type="button"
                  onClick={toggleShuffle}
                  title="Shuffle"
                  className={`w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer ${
                    isShuffle ? 'text-[#1DB954]' : 'text-neutral-300 hover:text-white'
                  }`}
                >
                  <Shuffle className="w-4 h-4" />
                </button>
                {isShuffle && (
                  <span className="w-1 h-1 rounded-full bg-[#1DB954] mt-1" />
                )}
              </div>
            )}

            {route.type === 'playlist' && (
              <div className="relative flex flex-col items-center">
                <button
                  type="button"
                  onClick={() => setMixingEnabled(!isMixingEnabled)}
                  title={
                    isMixingEnabled
                      ? 'Turn off Dual-Deck Mixing'
                      : 'Turn on Dual-Deck Mixing (6s crossfade)'
                  }
                  className={`px-3.5 h-9 rounded-full border flex items-center gap-1.5 text-xs font-bold transition-all cursor-pointer ${
                    isMixingEnabled
                      ? 'bg-[#1DB954]/15 border-[#1DB954]/50 text-[#1DB954]'
                      : 'bg-white/10 border-transparent text-neutral-200 hover:bg-white/20'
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

            {route.type === 'album' && tracks.length > 0 && (
              <button
                type="button"
                disabled={albumDownloading || allAlbumCached}
                onClick={handleDownloadEntireAlbum}
                title={
                  allAlbumCached
                    ? 'Album downloaded for gapless playback'
                    : 'Download entire album'
                }
                className={`h-9 px-3.5 rounded-full flex items-center gap-1.5 text-xs font-bold transition-all cursor-pointer ${
                  allAlbumCached
                    ? 'bg-[#1DB954]/15 text-[#1DB954]'
                    : albumDownloading
                      ? 'bg-white/15 text-white'
                      : 'bg-white/10 hover:bg-white/20 text-neutral-200 hover:text-white'
                }`}
              >
                {albumDownloading && downloadProgress ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#1DB954]" />
                    <span>
                      Downloading {downloadProgress.done}/{downloadProgress.total}...
                    </span>
                  </>
                ) : allAlbumCached ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-[#1DB954]" />
                    <span>Downloaded</span>
                  </>
                ) : (
                  <>
                    <ArrowDownCircle className="w-4 h-4" />
                    <span>Download Album</span>
                  </>
                )}
              </button>
            )}

            {isOwner && !isEditing && (
              <>
                <button
                  type="button"
                  onClick={() => setIsEditing(true)}
                  className="px-3.5 h-8 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={handleDeletePlaylist}
                  className="px-3.5 h-8 rounded-full bg-red-500/15 hover:bg-red-500/25 text-xs font-semibold text-red-300 flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </>
            )}
          </div>

          {/* Track Table */}
          <div className="px-6 pb-8">
            {tracks.length === 0 ? (
              <div className="rounded-lg bg-white/5 p-6 text-center text-xs text-neutral-400">
                No tracks in this collection yet.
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
                  {tracks.map((track, idx) => {
                    const isRowLoading =
                      Boolean(track.spotify_id) && loadingSpotifyId === track.spotify_id;
                    const isActive =
                      currentTrack?.id === track.id ||
                      (Boolean(track.spotify_id) &&
                        currentTrack?.spotify_id === track.spotify_id);
                    const isCached = isTrackReadyOnDisk(track);
                    const showAutoMixPill = showMixMode && idx < tracks.length - 1;
                    const trackCover = track.cover_url || album?.cover_url || '';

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
                              isOwner && playlist ? playlist.id : undefined
                            );
                          }}
                          className={`w-full grid ${gridColsClass} gap-4 px-3 py-2 rounded-md hover:bg-white/[0.08] items-center text-left group transition-colors`}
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

                          <button
                            type="button"
                            onClick={() => onPlayTrack(track, tracks, title)}
                            className="min-w-0 flex items-center gap-3 text-left cursor-pointer"
                          >
                            {route.type !== 'album' && (
                              <div className="w-10 h-10 rounded overflow-hidden bg-[#282828] shrink-0 flex items-center justify-center">
                                {trackCover ? (
                                  <img
                                    src={resolveMediaUrl(trackCover)}
                                    alt={track.title}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <Disc3 className="w-4 h-4 text-neutral-400" />
                                )}
                              </div>
                            )}

                            <div className="min-w-0 flex-1">
                              <p
                                className="text-sm font-medium truncate"
                                style={{
                                  color: isActive ? 'var(--accent-color)' : '#ffffff',
                                }}
                              >
                                {track.title}
                              </p>
                              <div className="flex items-center gap-1.5 text-xs text-neutral-400 truncate">
                                {route.type === 'album' && isCached && (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-[#1DB954] shrink-0" />
                                )}
                                <span className="truncate">
                                  {isRowLoading ? (
                                    <span style={{ color: 'var(--accent-color)' }}>
                                      Loading full track...
                                    </span>
                                  ) : (
                                    track.artist_name || artist?.name || 'Artist'
                                  )}
                                </span>
                              </div>
                            </div>
                          </button>

                          <span className="text-xs text-neutral-400 truncate">
                            {track.album_title || album?.title || 'Single'}
                          </span>

                          {showMixMode && (
                            <span className="text-xs font-mono text-neutral-300 tabular-nums text-right">
                              {estimateTrackBpm(track)}
                            </span>
                          )}

                          <div className="flex items-center justify-end gap-2">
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
                                    isOwner && playlist ? playlist.id : undefined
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

                        {/* Spotify-style Vertical Connector + Compact Green ✦ Auto Pill aligned under Track Thumbnail/Title */}
                        {showAutoMixPill && (
                          <div className="pl-[80px] py-0.5 flex items-center">
                            <div className="flex flex-col items-center">
                              <div className="w-px h-2 bg-[#1DB954]/45" />
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#1DB954]/15 text-[#1DB954] border border-[#1DB954]/35">
                                <Sparkles className="w-2.5 h-2.5" />
                                <span>Auto</span>
                              </span>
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

            {/* Artist Full Discography */}
            {route.type === 'artist' && artistAlbums.length > 0 && (
              <section className="mt-8">
                <h2 className="text-xl font-bold text-white mb-3">
                  Discography ({artistAlbums.length})
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
                  {artistAlbums.map((al) => (
                    <button
                      key={`${al.id}-${al.spotify_id || al.title}`}
                      type="button"
                      onClick={() => {
                        if (al.id > 0) {
                          onNavigate({ type: 'album', id: al.id });
                        } else if (al.spotify_id) {
                          onNavigate({ type: 'spotify-album', spotifyId: al.spotify_id });
                        }
                      }}
                      className="p-3 rounded-md bg-transparent hover:bg-[#1f1f1f] text-left transition-colors cursor-pointer group"
                    >
                      <div className="w-full aspect-square rounded-md overflow-hidden bg-gradient-to-br from-neutral-700 to-neutral-900 flex items-center justify-center mb-2.5 shadow-[0_8px_24px_rgba(0,0,0,0.5)]">
                        {al.cover_url ? (
                          <img
                            src={resolveMediaUrl(al.cover_url)}
                            alt={al.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : (
                          <Disc3 className="w-8 h-8 text-white/90" />
                        )}
                      </div>
                      <p className="text-sm font-bold text-white truncate">{al.title}</p>
                      <p className="text-xs text-[#a7a7a7] mt-0.5">
                        {al.release_year || 'Release'}
                      </p>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
