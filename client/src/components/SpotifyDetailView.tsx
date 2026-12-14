import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownCircle,
  AudioLines,
  CheckCircle2,
  Clock,
  Disc3,
  Loader2,
  Mic2,
  Play,
  Shuffle,
  Users,
} from 'lucide-react';
import { api } from '../api/client';
import { usePlayer } from '../context/PlayerContext';
import type {
  RouteView,
  SpotifyAlbumDetailResponse,
  SpotifyAlbumItem,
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

function toContextTrack(
  item: SpotifyTrackItem,
  idx: number,
  fallbackAlbum?: SpotifyAlbumItem,
  resolvedMap?: Map<string, Track>
): Track {
  const cached = resolvedMap?.get(item.spotify_id);
  if (cached) return cached;
  return {
    id: item.local_track_id && item.local_track_id > 0 ? item.local_track_id : -(5000 + idx),
    title: item.title,
    artist_id: 0,
    album_id: null,
    file_url: item.file_url || '',
    cover_url: item.cover_url || fallbackAlbum?.cover_url || '',
    canvas_gif_url: '',
    duration_sec: item.duration_sec,
    genre: 'Spotify',
    lyrics: '',
    play_count: 0,
    is_preview: 0,
    spotify_id: item.spotify_id,
    artist_name: item.artist_name,
    album_title: item.album_title || fallbackAlbum?.title || 'Single',
    is_liked: false,
    is_cached: Boolean(item.is_cached),
  };
}

export function SpotifyDetailView({
  route,
  onNavigate,
  onPlayTrack,
  onLibraryChanged,
  onShowToast,
}: SpotifyDetailViewProps) {
  const {
    currentTrack,
    isPlaying,
    isShuffle,
    toggleShuffle,
    loadingSpotifyId,
    syncCachedTrack,
  } = usePlayer();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [artistData, setArtistData] = useState<SpotifyArtistDetailResponse | null>(null);
  const [albumData, setAlbumData] = useState<SpotifyAlbumDetailResponse | null>(null);
  const [loadingTrackId, setLoadingTrackId] = useState<string | null>(null);

  const [cachedSpotifyIds, setCachedSpotifyIds] = useState<Set<string>>(new Set());
  const [resolvedTracksMap, setResolvedTracksMap] = useState<Map<string, Track>>(new Map());
  const [albumDownloading, setAlbumDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setArtistData(null);
    setAlbumData(null);
    setAlbumDownloading(false);
    setDownloadProgress(null);
    setResolvedTracksMap(new Map());

    if (route.type === 'spotify-artist') {
      api
        .getSpotifyArtist(route.spotifyId)
        .then((res) => {
          if (!active) return;
          setArtistData(res);
          const initialCached = new Set<string>();
          for (const t of res.topTracks) {
            if (t.is_cached) initialCached.add(t.spotify_id);
          }
          setCachedSpotifyIds(initialCached);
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
          if (!active) return;
          setAlbumData(res);
          const initialCached = new Set<string>();
          for (const t of res.tracks) {
            if (t.is_cached) initialCached.add(t.spotify_id);
          }
          setCachedSpotifyIds(initialCached);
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

  const handlePlaySpotifyItem = async (
    item: SpotifyTrackItem,
    list: SpotifyTrackItem[],
    contextLabel: string,
    fallbackAlbum?: SpotifyAlbumItem
  ) => {
    if (loadingTrackId) return;
    setLoadingTrackId(item.spotify_id);
    try {
      const { track } = await api.playSpotifyTrack({
        ...item,
        cover_url: item.cover_url || fallbackAlbum?.cover_url || '',
        album_title: item.album_title || fallbackAlbum?.title || 'Single',
      });
      const nextMap = new Map(resolvedTracksMap);
      nextMap.set(item.spotify_id, track);
      setResolvedTracksMap(nextMap);
      setCachedSpotifyIds((prev) => {
        const next = new Set(prev);
        next.add(item.spotify_id);
        return next;
      });
      syncCachedTrack(track, item.spotify_id);

      const contextTracks = list.map((tr, idx) =>
        tr.spotify_id === item.spotify_id
          ? track
          : toContextTrack(tr, idx, fallbackAlbum, nextMap)
      );
      onPlayTrack(track, contextTracks, contextLabel);
      onLibraryChanged();
    } catch (err: unknown) {
      onShowToast(err instanceof Error ? err.message : 'Failed to stream full track');
    } finally {
      setLoadingTrackId(null);
    }
  };

  const allAlbumCached = useMemo(() => {
    if (!albumData || albumData.tracks.length === 0) return false;
    return albumData.tracks.every(
      (t) => t.is_cached || cachedSpotifyIds.has(t.spotify_id)
    );
  }, [albumData, cachedSpotifyIds]);

  const handleDownloadEntireAlbum = async () => {
    if (!albumData || albumDownloading || allAlbumCached) return;
    const uncached = albumData.tracks.filter(
      (t) => !t.is_cached && !cachedSpotifyIds.has(t.spotify_id)
    );
    if (uncached.length === 0) return;

    setAlbumDownloading(true);
    setDownloadProgress({ done: 0, total: albumData.tracks.length });
    const alreadyDoneCount = albumData.tracks.length - uncached.length;
    let completed = alreadyDoneCount;
    setDownloadProgress({ done: completed, total: albumData.tracks.length });

    let cursor = 0;
    const concurrency = 2;

    const worker = async () => {
      while (cursor < uncached.length) {
        const current = uncached[cursor++];
        if (!current) break;
        try {
          const { track } = await api.playSpotifyTrack({
            ...current,
            cover_url: current.cover_url || albumData.album.cover_url || '',
            album_title: current.album_title || albumData.album.title,
          });
          setCachedSpotifyIds((prev) => {
            const next = new Set(prev);
            next.add(current.spotify_id);
            return next;
          });
          setResolvedTracksMap((prev) => {
            const next = new Map(prev);
            next.set(current.spotify_id, track);
            return next;
          });
          syncCachedTrack(track, current.spotify_id);
        } catch {
          // Continue caching remaining tracks even if one track fails.
        } finally {
          completed += 1;
          setDownloadProgress({
            done: Math.min(completed, albumData.tracks.length),
            total: albumData.tracks.length,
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
    onShowToast(`Downloaded "${albumData.album.title}" for gapless playback`);
  };

  if (loading) {
    return (
      <main className="flex-1 min-w-0 bg-[#121212] rounded-lg overflow-y-auto dark-scrollbar p-6 space-y-6 animate-pulse">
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
      <main className="flex-1 min-w-0 bg-[#121212] rounded-lg overflow-y-auto dark-scrollbar p-6 flex items-center justify-center">
        <div className="rounded-lg bg-[#181818] p-8 max-w-md text-center space-y-2">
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
      <main className="flex-1 min-w-0 bg-[#121212] rounded-lg overflow-y-auto dark-scrollbar">
        {/* Hero Header */}
        <div className="relative px-6 pt-8 pb-6 bg-gradient-to-b from-[#1e3264]/45 via-[#121212]/75 to-transparent">
          <div className="flex flex-col sm:flex-row items-start sm:items-end gap-6">
            <div className="w-44 h-44 rounded-full overflow-hidden bg-[#282828] shadow-[0_8px_24px_rgba(0,0,0,0.5)] shrink-0 flex items-center justify-center">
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
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-[11px] font-bold text-emerald-300 uppercase tracking-wider">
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
                onClick={() => handlePlaySpotifyItem(firstTop, topTracks, artist.name)}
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
              <h2 className="text-xl font-bold text-white mb-3">Popular</h2>
              <div className="space-y-0.5">
                {topTracks.map((item, idx) => {
                  const isRowLoading =
                    loadingTrackId === item.spotify_id ||
                    loadingSpotifyId === item.spotify_id;
                  const isCached =
                    Boolean(item.is_cached) || cachedSpotifyIds.has(item.spotify_id);
                  const isActive =
                    currentTrack?.spotify_id === item.spotify_id ||
                    (currentTrack?.title.toLowerCase() === item.title.toLowerCase() &&
                      (currentTrack?.artist_name || '').toLowerCase() ===
                        item.artist_name.toLowerCase());

                  return (
                    <div
                      key={item.spotify_id}
                      onClick={() => handlePlaySpotifyItem(item, topTracks, artist.name)}
                      className="px-3 py-2 rounded-md hover:bg-white/[0.08] flex items-center gap-3.5 group cursor-pointer transition-colors"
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

                      <div className="w-10 h-10 rounded overflow-hidden bg-[#282828] shrink-0 flex items-center justify-center">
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
                        <div className="flex items-center gap-1.5 text-xs text-neutral-400 truncate">
                          {isCached && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#1DB954] shrink-0" />
                          )}
                          <span className="truncate">
                            {isRowLoading ? (
                              <span style={{ color: 'var(--accent-color)' }}>
                                Loading full track...
                              </span>
                            ) : (
                              item.album_title
                            )}
                          </span>
                        </div>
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
              <h2 className="text-xl font-bold text-white mb-3">Albums</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
                {albums.map((al) => (
                  <button
                    key={al.spotify_id}
                    type="button"
                    onClick={() =>
                      onNavigate({ type: 'spotify-album', spotifyId: al.spotify_id })
                    }
                    className="p-3 rounded-md bg-transparent hover:bg-[#1f1f1f] text-left transition-colors group cursor-pointer"
                  >
                    <div className="w-full aspect-square rounded-md overflow-hidden bg-[#282828] mb-3 shadow-[0_8px_24px_rgba(0,0,0,0.5)]">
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
                    <p className="text-sm font-bold text-white truncate">{al.title}</p>
                    <p className="text-xs text-[#a7a7a7] mt-0.5">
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
              <h2 className="text-xl font-bold text-white mb-3">Singles &amp; EPs</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
                {singles.map((sg) => (
                  <button
                    key={sg.spotify_id}
                    type="button"
                    onClick={() =>
                      onNavigate({ type: 'spotify-album', spotifyId: sg.spotify_id })
                    }
                    className="p-3 rounded-md bg-transparent hover:bg-[#1f1f1f] text-left transition-colors group cursor-pointer"
                  >
                    <div className="w-full aspect-square rounded-md overflow-hidden bg-[#282828] mb-3 shadow-[0_8px_24px_rgba(0,0,0,0.5)]">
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
                    <p className="text-sm font-bold text-white truncate">{sg.title}</p>
                    <p className="text-xs text-[#a7a7a7] mt-0.5">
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
      <main className="flex-1 min-w-0 bg-[#121212] rounded-lg overflow-y-auto dark-scrollbar">
        <div className="px-6 pt-8 pb-6 bg-gradient-to-b from-[#1e3264]/45 via-[#121212]/75 to-transparent">
          <div className="flex flex-col sm:flex-row items-start sm:items-end gap-6">
            <div className="w-44 h-44 rounded-md overflow-hidden bg-[#282828] shadow-[0_8px_24px_rgba(0,0,0,0.5)] shrink-0 flex items-center justify-center">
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
            <div className="mt-6 flex items-center gap-3.5 flex-wrap">
              <button
                type="button"
                disabled={Boolean(loadingTrackId)}
                onClick={() =>
                  handlePlaySpotifyItem(firstTrack, tracks, album.title, album)
                }
                title="Play Album"
                className="w-12 h-12 rounded-full text-black flex items-center justify-center shadow-xl hover:scale-105 disabled:opacity-60 transition-transform cursor-pointer"
                style={{ backgroundColor: 'var(--accent-color)' }}
              >
                {loadingTrackId === firstTrack.spotify_id ? (
                  <Loader2 className="w-5 h-5 animate-spin text-black" />
                ) : (
                  <Play className="w-5 h-5 fill-black ml-0.5" />
                )}
              </button>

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

              {/* Download Entire Album Button */}
              <button
                type="button"
                disabled={albumDownloading || allAlbumCached}
                onClick={handleDownloadEntireAlbum}
                title={
                  allAlbumCached
                    ? 'Album downloaded for offline/gapless playback'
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

          <div className="space-y-0.5">
            {tracks.map((item, idx) => {
              const isRowLoading =
                loadingTrackId === item.spotify_id ||
                loadingSpotifyId === item.spotify_id;
              const isCached =
                Boolean(item.is_cached) || cachedSpotifyIds.has(item.spotify_id);
              const isActive =
                currentTrack?.spotify_id === item.spotify_id ||
                (currentTrack?.title.toLowerCase() === item.title.toLowerCase() &&
                  (currentTrack?.artist_name || '').toLowerCase() ===
                    item.artist_name.toLowerCase());

              return (
                <div
                  key={item.spotify_id}
                  onClick={() =>
                    handlePlaySpotifyItem(item, tracks, album.title, album)
                  }
                  className="grid grid-cols-[28px_1fr_56px] gap-3 items-center px-3 py-2.5 rounded-md hover:bg-white/[0.08] group cursor-pointer transition-colors"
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
                    <div className="flex items-center gap-1.5 text-xs text-neutral-400 truncate">
                      {isCached && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#1DB954] shrink-0" />
                      )}
                      <span className="truncate">
                        {isRowLoading ? (
                          <span style={{ color: 'var(--accent-color)' }}>
                            Loading full track...
                          </span>
                        ) : (
                          item.artist_name
                        )}
                      </span>
                    </div>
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
