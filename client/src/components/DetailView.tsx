import { useEffect, useState } from 'react';
import {
  AudioLines,
  Clock,
  Disc3,
  Heart,
  ListMusic,
  Mic2,
  MoreHorizontal,
  Pencil,
  Play,
  Trash2,
} from 'lucide-react';
import { api } from '../api/client';
import { usePlayer } from '../context/PlayerContext';
import type { Album, Artist, Playlist, RouteView, Track, User } from '../types/music';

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
  const { currentTrack, isPlaying } = usePlayer();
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

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setIsEditing(false);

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
  let headerGradient = 'from-emerald-800/50';

  if (route.type === 'playlist' && playlist) {
    badge = 'Playlist';
    title = playlist.title;
    subtitle = `${playlist.owner_name || 'Listener'} • ${tracks.length} song${
      tracks.length === 1 ? '' : 's'
    }`;
    headerGradient = 'from-emerald-700/50';
  } else if (route.type === 'artist' && artist) {
    badge = 'Artist';
    title = artist.name;
    subtitle = artist.bio || 'Featured Artist';
    headerGradient = 'from-fuchsia-700/50';
  } else if (route.type === 'album' && album) {
    badge = 'Album';
    title = album.title;
    subtitle = `${album.artist_name || 'Artist'}${
      album.release_year ? ` • ${album.release_year}` : ''
    } • ${tracks.length} song${tracks.length === 1 ? '' : 's'}`;
    headerGradient = 'from-indigo-700/50';
  } else if (route.type === 'likes') {
    badge = 'Playlist';
    title = 'Liked Songs';
    subtitle = `${currentUser?.display_name || 'You'} • ${tracks.length} liked song${
      tracks.length === 1 ? '' : 's'
    }`;
    headerGradient = 'from-violet-700/60';
  }

  return (
    <main className="flex-1 min-w-0 bg-[#121212] rounded-lg overflow-y-auto dark-scrollbar">
      {loading ? (
        <div className="p-8 space-y-4 animate-pulse">
          <div className="h-44 rounded-xl bg-white/5" />
          <div className="h-64 rounded-xl bg-white/5" />
        </div>
      ) : error ? (
        <div className="p-8 text-center text-sm text-red-300">{error}</div>
      ) : (
        <div className={`bg-gradient-to-b ${headerGradient} via-[#121212] to-[#121212] min-h-full`}>
          {/* Header */}
          <div className="px-6 pt-8 pb-6 flex flex-col sm:flex-row items-center sm:items-end gap-6">
            <div
              className={`w-40 h-40 shrink-0 shadow-2xl flex items-center justify-center bg-gradient-to-br ${
                route.type === 'likes'
                  ? 'from-violet-600 to-indigo-400 rounded-lg'
                  : route.type === 'artist'
                    ? 'from-fuchsia-500 to-purple-950 rounded-full'
                    : route.type === 'album'
                      ? 'from-indigo-500 to-slate-900 rounded-lg'
                      : 'from-emerald-500 to-teal-900 rounded-lg'
              }`}
            >
              {route.type === 'likes' ? (
                <Heart className="w-16 h-16 text-white fill-white" />
              ) : route.type === 'artist' ? (
                <Mic2 className="w-16 h-16 text-white" />
              ) : route.type === 'album' ? (
                <Disc3 className="w-16 h-16 text-white" />
              ) : (
                <ListMusic className="w-16 h-16 text-white" />
              )}
            </div>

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
          <div className="px-6 py-4 flex items-center gap-3">
            {tracks.length > 0 && (
              <button
                type="button"
                onClick={() => onPlayTrack(tracks[0], tracks, title)}
                title="Play"
                className="w-12 h-12 rounded-full text-black flex items-center justify-center hover:scale-105 transition-transform shadow-lg cursor-pointer"
                style={{ backgroundColor: 'var(--accent-color)' }}
              >
                <Play className="w-5 h-5 fill-black ml-0.5" />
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
                <div className="grid grid-cols-[40px_1fr_1fr_110px] gap-4 px-3 py-2 border-b border-white/10 text-xs font-medium text-neutral-400 uppercase tracking-wider">
                  <span className="text-center">#</span>
                  <span>Title</span>
                  <span>Album</span>
                  <span className="flex justify-end pr-2">
                    <Clock className="w-4 h-4" />
                  </span>
                </div>

                <div className="divide-y divide-white/5 mt-1">
                  {tracks.map((track, idx) => {
                    const isActive = currentTrack?.id === track.id;
                    return (
                      <div
                        key={track.id}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          onOpenContextMenu(
                            track,
                            e.clientX,
                            e.clientY,
                            isOwner && playlist ? playlist.id : undefined
                          );
                        }}
                        className="w-full grid grid-cols-[40px_1fr_1fr_110px] gap-4 px-3 py-2.5 rounded-md hover:bg-white/10 items-center text-left group transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => onPlayTrack(track, tracks, title)}
                          className="text-center text-xs group-hover:hidden cursor-pointer flex items-center justify-center"
                          style={{
                            color: isActive ? 'var(--accent-color)' : undefined,
                          }}
                        >
                          {isActive && isPlaying ? (
                            <AudioLines className="w-4 h-4 animate-pulse" />
                          ) : (
                            <span className={isActive ? 'font-bold' : 'text-neutral-400'}>
                              {idx + 1}
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onPlayTrack(track, tracks, title)}
                          className="hidden group-hover:flex justify-center text-white cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5 fill-white" />
                        </button>

                        <button
                          type="button"
                          onClick={() => onPlayTrack(track, tracks, title)}
                          className="min-w-0 text-left cursor-pointer"
                        >
                          <p
                            className="text-sm font-medium truncate"
                            style={{
                              color: isActive ? 'var(--accent-color)' : '#ffffff',
                            }}
                          >
                            {track.title}
                          </p>
                          <p className="text-xs text-neutral-400 truncate">
                            {track.artist_name || artist?.name || 'Artist'}
                          </p>
                        </button>

                        <span className="text-xs text-neutral-400 truncate">
                          {track.album_title || album?.title || 'Single'}
                        </span>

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
                          <span className="text-xs text-neutral-400 tabular-nums w-9 text-right">
                            {formatDuration(track.duration_sec)}
                          </span>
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
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Artist Discography */}
            {route.type === 'artist' && artistAlbums.length > 0 && (
              <section className="mt-8">
                <h2 className="text-lg font-bold text-white mb-3">Discography</h2>
                <div className="flex gap-4 overflow-x-auto dark-scrollbar pb-2">
                  {artistAlbums.map((al) => (
                    <button
                      key={al.id}
                      type="button"
                      onClick={() => onNavigate({ type: 'album', id: al.id })}
                      className="w-40 shrink-0 p-3 rounded-lg bg-[#181818] hover:bg-[#242424] text-left transition-colors cursor-pointer"
                    >
                      <div className="w-full aspect-square rounded-md bg-gradient-to-br from-indigo-500/80 to-slate-900 flex items-center justify-center mb-2.5">
                        <Disc3 className="w-8 h-8 text-white/90" />
                      </div>
                      <p className="text-sm font-semibold text-white truncate">{al.title}</p>
                      <p className="text-xs text-neutral-400 mt-0.5">
                        {al.release_year || 'Album'}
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
