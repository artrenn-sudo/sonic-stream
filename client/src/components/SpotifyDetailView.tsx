import { useEffect, useState } from 'react';
import {
  AudioLines,
  Clock,
  Disc3,
  Loader2,
  Mic2,
  Play,
  Users,
} from 'lucide-react';
import { api } from '../api/client';
import { usePlayer } from '../context/PlayerContext';
import type {
  RouteView,
  SpotifyAlbumDetailResponse,
  SpotifyArtistDetailResponse,
  SpotifyTrackItem,
  Track,
} from '../types/music';

interface SpotifyDetailViewProps {
  route: Extract<RouteView, { type: 'spotify-artist' | 'spotify-album' }>;
  onNavigate: (view: RouteView) => void;
  onPlayTrack: (track: Track, contextList?: Track[], contextLabel?: string) => void;
  onLibraryChanged: () => void;
  onShowToast: (msg: string) => void;
}

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function formatFollowers(count: number): string {
  if (!count) return '0 followers';
  if (count >= 1_000_000) {
    return `${(count / 1_000_000).toFixed(1)}M followers`;
  }
  if (count >= 1_000) {
    return `${(count / 1_000).toFixed(1)}K followers`;
  }
  return `${count.toLocaleString()} followers`;
}

export function SpotifyDetailView({
  route,
  onNavigate,
  onPlayTrack,
  onLibraryChanged,
  onShowToast,
}: SpotifyDetailViewProps) {
  const { currentTrack, isPlaying } = usePlayer();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [artistData, setArtistData] = useState<SpotifyArtistDetailResponse | null>(null);
  const [albumData, setAlbumData] = useState<SpotifyAlbumDetailResponse | null>(null);
  const [loadingTrackId, setLoadingTrackId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setArtistData(null);
    setAlbumData(null);

    if (route.type === 'spotify-artist') {
      api
        .getSpotifyArtist(route.spotifyId)
        .then((res) => {
          if (active) setArtistData(res);
        })
        .catch((err: unknown) => {
          if (active) {
            setError(err instanceof Error ? err.message : 'Failed to load Spotify artist');
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else {
      api
        .getSpotifyAlbum(route.spotifyId)
        .then((res) => {
          if (active) setAlbumData(res);
        })
        .catch((err: unknown) => {
          if (active) {
            setError(err instanceof Error ? err.message : 'Failed to load Spotify album');
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }

    return () => {
      active = false;
    };
  }, [route]);

  const handlePlaySpotifyItem = async (item: SpotifyTrackItem, contextLabel: string) => {
    if (loadingTrackId) return;
    setLoadingTrackId(item.spotify_id);
    try {
      const { track } = await api.playSpotifyTrack(item);
      onPlayTrack(track, [track], contextLabel);
      onLibraryChanged();
    } catch (err: unknown) {
      onShowToast(err instanceof Error ? err.message : 'Failed to stream full track');
    } finally {
      setLoadingTrackId(null);
    }
  };

  if (loading) {
    return (
      <main className="flex-1 min-w-0 bg-[#10141F]/80 backdrop-blur-md border border-white/[0.07] rounded-2xl overflow-y-auto dark-scrollbar p-6 space-y-6 animate-pulse">
        <div className="flex items-end gap-6">
          <div className="w-44 h-44 rounded-2xl bg-white/10 shrink-0" />
          <div className="space-y-3 flex-1">
            <div className="w-24 h-4 rounded bg-white/10" />
            <div className="w-72 h-10 rounded bg-white/10" />
            <div className="w-48 h-4 rounded bg-white/10" />
          </div>
        </div>
        <div className="space-y-2 pt-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="h-12 rounded-lg bg-white/5" />
          ))}
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="flex-1 min-w-0 bg-[#10141F]/80 backdrop-blur-md border border-white/[0.07] rounded-2xl overflow-y-auto dark-scrollbar p-6 flex items-center justify-center">
        <div className="rounded-2xl bg-[#181C2A] border border-white/10 p-8 max-w-md text-center space-y-2">
          <h2 className="text-base font-bold text-white">Unable to load Spotify view</h2>
          <p className="text-xs text-neutral-400">{error}</p>
        </div>
      </main>
    );
  }

  if (route.type === 'spotify-artist' && artistData) {
    const { artist, topTracks, albums, singles } = artistData;
    const firstTop = topTracks[0];

    return (
      <main className="flex-1 min-w-0 bg-[#10141F]/80 backdrop-blur-md border border-white/[0.07] rounded-2xl overflow-y-auto dark-scrollbar">
        {/* Hero Header */}
        <div className="relative px-6 pt-8 pb-6 bg-gradient-to-b from-cyan-900/45 via-[#141A2B]/80 to-transparent">
          <div className="flex flex-col sm:flex-row items-start sm:items-end gap-6">
            <div className="w-44 h-44 rounded-full overflow-hidden bg-[#181C2A] shadow-2xl ring-2 ring-white/15 shrink-0 flex items-center justify-center">
              {artist.avatar_url ? (
                <img
                  src={artist.avatar_url}
                  alt={artist.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Mic2 className="w-16 h-16 text-white/70" />
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-[11px] font-bold text-emerald-300 uppercase tracking-wider">
                <span>Verified Artist</span>
              </div>
              <h1 className="text-3xl sm:text-5xl font-black text-white tracking-tight truncate">
                {artist.name}
              </h1>
              <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-300 pt-1">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Users className="w-3.5 h-3.5 text-neutral-400" />
                  {formatFollowers(artist.followers)}
                </span>
                {artist.genres.length > 0 && (
                  <span className="text-neutral-400">
                    • {artist.genres.slice(0, 4).join(', ')}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Action Bar */}
          {firstTop && (
            <div className="mt-6 flex items-center gap-4">
              <button
                type="button"
                disabled={Boolean(loadingTrackId)}
                onClick={() => handlePlaySpotifyItem(firstTop, artist.name)}
                className="h-12 px-6 rounded-full text-black font-bold text-sm flex items-center gap-2 shadow-xl hover:scale-[1.03] disabled:opacity-60 transition-transform cursor-pointer"
                style={{ backgroundColor: 'var(--accent-color)' }}
              >
                {loadingTrackId === firstTop.spotify_id ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Loading full track...</span>
                  </>
                ) : (
                  <>
                    <Play className="w-5 h-5 fill-black" />
                    <span>Play Popular</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        <div className="px-6 pb-8 space-y-8">
          {/* Popular Tracks */}
          {topTracks.length > 0 && (
            <section>
              <h2 className="text-lg font-bold text-white mb-3">Popular</h2>
              <div className="space-y-1">
                {topTracks.map((item, idx) => {
                  const isRowLoading = loadingTrackId === item.spotify_id;
                  const isActive =
                    currentTrack?.spotify_id === item.spotify_id ||
                    (currentTrack?.title.toLowerCase() === item.title.toLowerCase() &&
                      (currentTrack?.artist_name || '').toLowerCase() ===
                        item.artist_name.toLowerCase());

                  return (
                    <div
                      key={item.spotify_id}
                      onClick={() => handlePlaySpotifyItem(item, artist.name)}
                      className="px-3 py-2 rounded-xl hover:bg-white/[0.08] flex items-center gap-3.5 group cursor-pointer transition-colors"
                    >
                      <div className="w-6 text-center text-xs font-mono text-neutral-400 shrink-0">
                        {isRowLoading ? (
                          <Loader2
                            className="w-4 h-4 animate-spin mx-auto"
                            style={{ color: 'var(--accent-color)' }}
                          />
                        ) : isActive && isPlaying ? (
                          <AudioLines
                            className="w-4 h-4 animate-pulse mx-auto"
                            style={{ color: 'var(--accent-color)' }}
                          />
                        ) : (
                          <>
                            <span className="group-hover:hidden">{idx + 1}</span>
                            <Play className="w-3.5 h-3.5 text-white fill-white hidden group-hover:block mx-auto" />
                          </>
                        )}
                      </div>

                      <div className="w-10 h-10 rounded-lg overflow-hidden bg-[#181C2A] shrink-0 flex items-center justify-center">
                        {item.cover_url ? (
                          <img
                            src={item.cover_url}
                            alt={item.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Disc3 className="w-5 h-5 text-neutral-500" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p
                          className="text-sm font-semibold truncate"
                          style={{ color: isActive ? 'var(--accent-color)' : '#ffffff' }}
                        >
                          {item.title}
                        </p>
                        <p className="text-xs text-neutral-400 truncate">
                          {isRowLoading ? (
                            <span style={{ color: 'var(--accent-color)' }}>
                              Loading full track...
                            </span>
                          ) : (
                            item.album_title
                          )}
                        </p>
                      </div>

                      <span className="text-xs font-mono text-neutral-400 tabular-nums">
                        {formatDuration(item.duration_sec)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Full Discography: Albums */}
          {albums.length > 0 && (
            <section>
              <h2 className="text-lg font-bold text-white mb-3">Albums</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                {albums.map((al) => (
                  <button
                    key={al.spotify_id}
                    type="button"
                    onClick={() =>
                      onNavigate({ type: 'spotify-album', spotifyId: al.spotify_id })
                    }
                    className="p-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.05] text-left transition-colors group cursor-pointer"
                  >
                    <div className="w-full aspect-square rounded-lg overflow-hidden bg-[#181C2A] mb-3 shadow-lg">
                      {al.cover_url ? (
                        <img
                          src={al.cover_url}
                          alt={al.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <Disc3 className="w-10 h-10 text-neutral-500" />
                        </div>
                      )}
                    </div>
                    <p className="text-sm font-semibold text-white truncate">{al.title}</p>
                    <p className="text-xs text-neutral-400 mt-0.5">
                      {al.release_year ? `${al.release_year} • Album` : 'Album'}
                    </p>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Full Discography: Singles & EPs */}
          {singles.length > 0 && (
            <section>
              <h2 className="text-lg font-bold text-white mb-3">Singles &amp; EPs</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                {singles.map((sg) => (
                  <button
                    key={sg.spotify_id}
                    type="button"
                    onClick={() =>
                      onNavigate({ type: 'spotify-album', spotifyId: sg.spotify_id })
                    }
                    className="p-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.05] text-left transition-colors group cursor-pointer"
                  >
                    <div className="w-full aspect-square rounded-lg overflow-hidden bg-[#181C2A] mb-3 shadow-lg">
                      {sg.cover_url ? (
                        <img
                          src={sg.cover_url}
                          alt={sg.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <Disc3 className="w-10 h-10 text-neutral-500" />
                        </div>
                      )}
                    </div>
                    <p className="text-sm font-semibold text-white truncate">{sg.title}</p>
                    <p className="text-xs text-neutral-400 mt-0.5">
                      {sg.release_year ? `${sg.release_year} • Single` : 'Single'}
                    </p>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </main>
    );
  }

  if (route.type === 'spotify-album' && albumData) {
    const { album, tracks } = albumData;
    const firstTrack = tracks[0];

    return (
      <main className="flex-1 min-w-0 bg-[#10141F]/80 backdrop-blur-md border border-white/[0.07] rounded-2xl overflow-y-auto dark-scrollbar">
        <div className="px-6 pt-8 pb-6 bg-gradient-to-b from-indigo-900/45 via-[#141A2B]/80 to-transparent">
          <div className="flex flex-col sm:flex-row items-start sm:items-end gap-6">
            <div className="w-44 h-44 rounded-xl overflow-hidden bg-[#181C2A] shadow-2xl ring-1 ring-white/15 shrink-0 flex items-center justify-center">
              {album.cover_url ? (
                <img
                  src={album.cover_url}
                  alt={album.title}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Disc3 className="w-16 h-16 text-white/70" />
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-neutral-300">
                Album
              </p>
              <h1 className="text-2xl sm:text-4xl font-black text-white tracking-tight">
                {album.title}
              </h1>
              <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-300 pt-1">
                {album.artist_spotify_id ? (
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate({
                        type: 'spotify-artist',
                        spotifyId: album.artist_spotify_id,
                      })
                    }
                    className="font-bold text-white hover:underline cursor-pointer"
                  >
                    {album.artist_name}
                  </button>
                ) : (
                  <span className="font-bold text-white">{album.artist_name}</span>
                )}
                {album.release_year && <span>• {album.release_year}</span>}
                <span>• {tracks.length} songs</span>
              </div>
            </div>
          </div>

          {firstTrack && (
            <div className="mt-6 flex items-center gap-4">
              <button
                type="button"
                disabled={Boolean(loadingTrackId)}
                onClick={() => handlePlaySpotifyItem(firstTrack, album.title)}
                className="h-12 px-6 rounded-full text-black font-bold text-sm flex items-center gap-2 shadow-xl hover:scale-[1.03] disabled:opacity-60 transition-transform cursor-pointer"
                style={{ backgroundColor: 'var(--accent-color)' }}
              >
                {loadingTrackId === firstTrack.spotify_id ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Loading full track...</span>
                  </>
                ) : (
                  <>
                    <Play className="w-5 h-5 fill-black" />
                    <span>Play Album</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        <div className="px-6 pb-8">
          <div className="grid grid-cols-[28px_1fr_56px] gap-3 px-3 py-2 border-b border-white/10 text-[11px] font-semibold uppercase tracking-wider text-neutral-400 mb-2">
            <span className="text-center">#</span>
            <span>Title</span>
            <span className="flex justify-end">
              <Clock className="w-3.5 h-3.5" />
            </span>
          </div>

          <div className="space-y-1">
            {tracks.map((item, idx) => {
              const isRowLoading = loadingTrackId === item.spotify_id;
              const isActive =
                currentTrack?.spotify_id === item.spotify_id ||
                (currentTrack?.title.toLowerCase() === item.title.toLowerCase() &&
                  (currentTrack?.artist_name || '').toLowerCase() ===
                    item.artist_name.toLowerCase());

              return (
                <div
                  key={item.spotify_id}
                  onClick={() => handlePlaySpotifyItem(item, album.title)}
                  className="grid grid-cols-[28px_1fr_56px] gap-3 items-center px-3 py-2.5 rounded-xl hover:bg-white/[0.08] group cursor-pointer transition-colors"
                >
                  <div className="text-center text-xs font-mono text-neutral-400">
                    {isRowLoading ? (
                      <Loader2
                        className="w-4 h-4 animate-spin mx-auto"
                        style={{ color: 'var(--accent-color)' }}
                      />
                    ) : isActive && isPlaying ? (
                      <AudioLines
                        className="w-4 h-4 animate-pulse mx-auto"
                        style={{ color: 'var(--accent-color)' }}
                      />
                    ) : (
                      <>
                        <span className="group-hover:hidden">{idx + 1}</span>
                        <Play className="w-3.5 h-3.5 text-white fill-white hidden group-hover:block mx-auto" />
                      </>
                    )}
                  </div>

                  <div className="min-w-0">
                    <p
                      className="text-sm font-semibold truncate"
                      style={{ color: isActive ? 'var(--accent-color)' : '#ffffff' }}
                    >
                      {item.title}
                    </p>
                    <p className="text-xs text-neutral-400 truncate">
                      {isRowLoading ? (
                        <span style={{ color: 'var(--accent-color)' }}>
                          Loading full track...
                        </span>
                      ) : (
                        item.artist_name
                      )}
                    </p>
                  </div>

                  <span className="text-xs font-mono text-neutral-400 tabular-nums text-right">
                    {formatDuration(item.duration_sec)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </main>
    );
  }

  return null;
}
