import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownCircle,
  AudioLines,
  CheckCircle2,
  Clock,
  Disc3,
  Loader2,
  Play,
  Shuffle,
  SlidersVertical,
  Sparkles,
} from 'lucide-react';
import { api } from '../api/client';
import { buildTransitionPairKey, usePlayer } from '../context/PlayerContext';
import type {
  RouteView,
  SpotifyAlbumDetailResponse,
  SpotifyAlbumItem,
  SpotifyArtistDetailResponse,
  SpotifyPlaylistDetailResponse,
  SpotifyTrackItem,
  Track,
} from '../types/music';
import {
  ArtistProfileSection,
  type UnifiedArtistRelease,
} from './ArtistProfileSection';
import { ClickableArtists } from './ClickableArtists';
import { PlaylistCover } from './PlaylistCover';

interface SpotifyDetailViewProps {
  route: Extract<
    RouteView,
    {
      type:
        | 'spotify-artist'
        | 'spotify-album'
        | 'spotify-playlist'
        | 'spotify-chart';
    }
  >;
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

function getSpotifyItemKey(item: SpotifyTrackItem): string {
  const spId = String(item.spotify_id || '').trim();
  if (spId) return spId;
  return `meta:${String(item.artist_name || '').trim().toLowerCase()}::${String(
    item.title || ''
  )
    .trim()
    .toLowerCase()}`;
}

function toContextTrack(
  item: SpotifyTrackItem,
  idx: number,
  fallbackAlbum?: SpotifyAlbumItem,
  resolvedMap?: Map<string, Track>,
  cachedIds?: Set<string>
): Track {
  const key = getSpotifyItemKey(item);
  const cached = resolvedMap?.get(key);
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
    play_count: Number(item.play_count) || 0,
    popularity: Number(item.popularity) || 0,
    is_preview: 0,
    spotify_id: item.spotify_id || '',
    artist_name: item.artist_name,
    album_title: item.album_title || fallbackAlbum?.title || 'Single',
    is_liked: false,
    is_cached: Boolean(item.is_cached || cachedIds?.has(key)),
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
    ambientColor,
    isShuffle,
    toggleShuffle,
    loadingSpotifyId,
    syncCachedTrack,
    isMixingEnabled,
    setMixingEnabled,
    getTransitionForPair,
    setEditingTransition,
  } = usePlayer();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [artistData, setArtistData] = useState<SpotifyArtistDetailResponse | null>(null);
  const [albumData, setAlbumData] = useState<SpotifyAlbumDetailResponse | null>(null);
  const [playlistData, setPlaylistData] = useState<SpotifyPlaylistDetailResponse | null>(
    null
  );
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
    setPlaylistData(null);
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
            if (t.is_cached) initialCached.add(getSpotifyItemKey(t));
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
    } else if (route.type === 'spotify-playlist') {
      api
        .getSpotifyPlaylist(route.spotifyId)
        .then((res) => {
          if (!active) return;
          setPlaylistData(res);
          const initialCached = new Set<string>();
          for (const t of res.tracks) {
            if (t.is_cached) initialCached.add(getSpotifyItemKey(t));
          }
          setCachedSpotifyIds(initialCached);
        })
        .catch((err: unknown) => {
          if (active) {
            setError(err instanceof Error ? err.message : 'Failed to load Spotify playlist');
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else if (route.type === 'spotify-chart') {
      api
        .getChartPlaylist(route.chartId)
        .then((res) => {
          if (!active) return;
          setPlaylistData(res);
          const initialCached = new Set<string>();
          for (const t of res.tracks) {
            if (t.is_cached) initialCached.add(getSpotifyItemKey(t));
          }
          setCachedSpotifyIds(initialCached);
        })
        .catch((err: unknown) => {
          if (active) {
            setError(err instanceof Error ? err.message : 'Failed to load chart playlist');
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
            if (t.is_cached) initialCached.add(getSpotifyItemKey(t));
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
    const itemKey = getSpotifyItemKey(item);
    setLoadingTrackId(itemKey);
    try {
      const { track } = await api.playSpotifyTrack({
        ...item,
        cover_url: item.cover_url || fallbackAlbum?.cover_url || '',
        album_title: item.album_title || fallbackAlbum?.title || 'Single',
      });
      const nextMap = new Map(resolvedTracksMap);
      nextMap.set(itemKey, track);
      setResolvedTracksMap(nextMap);
      setCachedSpotifyIds((prev) => {
        const next = new Set(prev);
        next.add(itemKey);
        return next;
      });
      syncCachedTrack(track, item.spotify_id || undefined);

      const contextTracks = list.map((tr, idx) =>
        getSpotifyItemKey(tr) === itemKey
          ? track
          : toContextTrack(tr, idx, fallbackAlbum, nextMap, cachedSpotifyIds)
      );
      onPlayTrack(track, contextTracks, contextLabel);
      onLibraryChanged();
    } catch (err: unknown) {
      onShowToast(err instanceof Error ? err.message : 'Failed to stream full track');
    } finally {
      setLoadingTrackId(null);
    }
  };

  const activeCollection = useMemo(() => {
    if (route.type === 'spotify-album' && albumData) {
      return {
        kind: 'album' as const,
        title: albumData.album.title,
        coverUrl: albumData.album.cover_url,
        previewCovers: [] as string[],
        badge: albumData.album.release_label || 'Album',
        artistName: albumData.album.artist_name,
        artistSpotifyId: albumData.album.artist_spotify_id,
        releaseYear: albumData.album.release_year,
        description: '',
        fallbackAlbum: albumData.album,
        tracks: albumData.tracks,
      };
    }
    if (
      (route.type === 'spotify-playlist' || route.type === 'spotify-chart') &&
      playlistData
    ) {
      return {
        kind: 'playlist' as const,
        title: playlistData.playlist.title,
        coverUrl: playlistData.playlist.cover_url,
        previewCovers: playlistData.playlist.preview_covers || [],
        badge: route.type === 'spotify-chart' ? 'Daily Chart' : 'Public Playlist',
        artistName: playlistData.playlist.owner_name,
        artistSpotifyId: '',
        releaseYear: null,
        description: playlistData.playlist.description || '',
        fallbackAlbum: undefined,
        tracks: playlistData.tracks,
      };
    }
    return null;
  }, [route.type, albumData, playlistData]);

  const allCollectionCached = useMemo(() => {
    if (!activeCollection || activeCollection.tracks.length === 0) return false;
    return activeCollection.tracks.every(
      (t) => t.is_cached || cachedSpotifyIds.has(getSpotifyItemKey(t))
    );
  }, [activeCollection, cachedSpotifyIds]);

  const handleDownloadEntireCollection = async () => {
    if (!activeCollection || albumDownloading || allCollectionCached) return;
    const uncached = activeCollection.tracks.filter(
      (t) => !t.is_cached && !cachedSpotifyIds.has(getSpotifyItemKey(t))
    );
    if (uncached.length === 0) return;

    setAlbumDownloading(true);
    let completed = activeCollection.tracks.length - uncached.length;
    setDownloadProgress({ done: completed, total: activeCollection.tracks.length });

    let cursor = 0;
    const concurrency = 2;

    const worker = async () => {
      while (cursor < uncached.length) {
        const current = uncached[cursor++];
        if (!current) break;
        const currentKey = getSpotifyItemKey(current);
        try {
          const { track } = await api.playSpotifyTrack({
            ...current,
            cover_url: current.cover_url || activeCollection.coverUrl || '',
            album_title: current.album_title || activeCollection.title,
          });
          setCachedSpotifyIds((prev) => {
            const next = new Set(prev);
            next.add(currentKey);
            return next;
          });
          setResolvedTracksMap((prev) => {
            const next = new Map(prev);
            next.set(currentKey, track);
            return next;
          });
          syncCachedTrack(track, current.spotify_id || undefined);
        } catch {
          // Continue caching remaining tracks even if one fails.
        } finally {
          completed += 1;
          setDownloadProgress({
            done: Math.min(completed, activeCollection.tracks.length),
            total: activeCollection.tracks.length,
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
    onShowToast(`Downloaded "${activeCollection.title}" for gapless playback`);
  };

  if (loading) {
    return (
      <main className="flex-1 min-w-0 bg-[#121212] rounded-lg overflow-y-auto dark-scrollbar p-6 space-y-6 animate-pulse">
        <div className="flex items-end gap-6">
          <div className="w-44 h-44 rounded-full bg-white/10 shrink-0" />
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
    const { artist, topTracks, albums, singles, relatedArtists = [] } = artistData;
    const mappedTopTracks: Track[] = topTracks.map((tr, idx) =>
      toContextTrack(tr, idx, undefined, resolvedTracksMap, cachedSpotifyIds)
    );
    const unifiedReleases: UnifiedArtistRelease[] = [
      ...albums.map((al) => ({
        key: `sp-al-${al.spotify_id}`,
        title: al.title,
        cover_url: al.cover_url,
        release_year: al.release_year,
        album_group: 'album' as const,
        release_label: al.release_label || ('Album' as const),
        spotify_id: al.spotify_id,
      })),
      ...singles.map((sg) => ({
        key: `sp-sg-${sg.spotify_id}`,
        title: sg.title,
        cover_url: sg.cover_url,
        release_year: sg.release_year,
        album_group: 'single' as const,
        release_label: sg.release_label || ('Single' as const),
        spotify_id: sg.spotify_id,
      })),
    ];

    return (
      <main className="flex-1 min-w-0 bg-[#121212] rounded-lg overflow-y-auto dark-scrollbar">
        <ArtistProfileSection
          artistKey={`sp:${artist.spotify_id}`}
          name={artist.name}
          avatarUrl={artist.avatar_url}
          bio={
            artist.bio ||
            (artist.genres.length > 0
              ? `${artist.name} • Genres: ${artist.genres.join(', ')}. Stream full discography and top tracks on SonicStream.`
              : `${artist.name} official discography and top tracks on SonicStream.`)
          }
          wikipediaUrl={artist.wikipedia_url}
          releaseCount={artist.release_count}
          debutYear={artist.debut_year}
          followers={artist.followers}
          monthlyListeners={artist.monthly_listeners}
          genres={artist.genres}
          spotifyArtistId={artist.spotify_id}
          tracks={mappedTopTracks}
          releases={unifiedReleases}
          relatedArtists={relatedArtists}
          ambientColor={ambientColor}
          loadingTrackKey={loadingTrackId}
          onPlayTrackRow={(_track, idx) => {
            const raw = topTracks[idx];
            if (raw) handlePlaySpotifyItem(raw, topTracks, artist.name);
          }}
          onPlayAll={(shuffleStart) => {
            if (topTracks.length === 0) return;
            const pickIdx = shuffleStart
              ? Math.floor(Math.random() * topTracks.length)
              : 0;
            handlePlaySpotifyItem(topTracks[pickIdx], topTracks, artist.name);
          }}
          onNavigate={onNavigate}
          onShowToast={onShowToast}
        />
      </main>
    );
  }

  if (activeCollection) {
    const {
      kind,
      title,
      coverUrl,
      previewCovers,
      badge,
      artistName,
      artistSpotifyId,
      releaseYear,
      description,
      fallbackAlbum,
      tracks,
    } = activeCollection;
    const firstTrack = tracks[0];
    const firstTrackKey = firstTrack ? getSpotifyItemKey(firstTrack) : '';
    const mappedContextTracks = tracks.map((tr, idx) =>
      toContextTrack(tr, idx, fallbackAlbum, resolvedTracksMap, cachedSpotifyIds)
    );
    const estimateBpm = (tr: Track) => 92 + ((Math.abs(tr.id || 0) * 17 + tr.title.length * 7) % 44);
    const gridCols = isMixingEnabled
      ? 'grid-cols-[28px_1fr_56px_76px]'
      : 'grid-cols-[28px_1fr_76px]';

    return (
      <main className="flex-1 min-w-0 bg-[#121212] rounded-lg overflow-y-auto dark-scrollbar relative">
        <div className="px-6 pt-8 pb-6 bg-gradient-to-b from-[#1e3264]/45 via-[#121212]/75 to-transparent">
          <div className="flex flex-col sm:flex-row items-start sm:items-end gap-6">
            {kind === 'playlist' && previewCovers.length >= 2 ? (
              <PlaylistCover
                coverUrl={coverUrl}
                previewCovers={previewCovers}
                alt={title}
                className="w-44 h-44 rounded-md shadow-[0_8px_24px_rgba(0,0,0,0.5)]"
                iconClassName="w-16 h-16 text-white/70"
              />
            ) : (
              <div className="w-44 h-44 rounded-md overflow-hidden bg-[#282828] shadow-[0_8px_24px_rgba(0,0,0,0.5)] shrink-0 flex items-center justify-center">
                {coverUrl ? (
                  <img
                    src={coverUrl}
                    alt={title}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Disc3 className="w-16 h-16 text-white/70" />
                )}
              </div>
            )}

            <div className="min-w-0 flex-1 space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-neutral-300">
                {badge}
              </p>
              <h1 className="text-2xl sm:text-4xl font-black text-white tracking-tight">
                {title}
              </h1>
              {description && (
                <p className="text-xs text-neutral-300 line-clamp-2 max-w-2xl">
                  {description}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-300 pt-1">
                {kind === 'album' ? (
                  <ClickableArtists
                    artistText={artistName}
                    artistSpotifyId={artistSpotifyId}
                    onNavigate={onNavigate}
                    className="font-bold text-white"
                  />
                ) : (
                  <span className="font-bold text-white">{artistName}</span>
                )}
                {releaseYear && <span>• {releaseYear}</span>}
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
                  handlePlaySpotifyItem(firstTrack, tracks, title, fallbackAlbum)
                }
                title={`Play ${kind === 'album' ? 'Album' : 'Playlist'}`}
                className={`w-12 h-12 rounded-full text-black flex items-center justify-center shadow-xl hover:scale-105 disabled:opacity-60 transition-all cursor-pointer ${
                  isMixingEnabled ? 'ring-2 ring-[#1DB954] ring-offset-2 ring-offset-[#121212]' : ''
                }`}
                style={{ backgroundColor: 'var(--accent-color)' }}
              >
                {loadingTrackId === firstTrackKey ? (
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

              <div className="flex flex-col items-center">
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

              {/* Download Entire Collection Button */}
              <button
                type="button"
                disabled={albumDownloading || allCollectionCached}
                onClick={handleDownloadEntireCollection}
                title={
                  allCollectionCached
                    ? 'Downloaded for offline/gapless playback'
                    : `Download entire ${kind}`
                }
                className={`h-9 px-3.5 rounded-full flex items-center gap-1.5 text-xs font-bold transition-all cursor-pointer ${
                  allCollectionCached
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
                ) : allCollectionCached ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-[#1DB954]" />
                    <span>Downloaded</span>
                  </>
                ) : (
                  <>
                    <ArrowDownCircle className="w-4 h-4" />
                    <span>{kind === 'album' ? 'Download Album' : 'Download All'}</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        <div className="px-6 pb-8">
          <div
            className={`grid ${gridCols} gap-3 px-3 py-2 border-b border-white/10 text-[11px] font-semibold uppercase tracking-wider text-neutral-400 mb-2`}
          >
            <span className="text-center">#</span>
            <span>Title</span>
            {isMixingEnabled && <span className="text-right">BPM</span>}
            <span className="flex justify-end">
              <Clock className="w-3.5 h-3.5" />
            </span>
          </div>

          <div className="space-y-0.5">
            {tracks.map((item, idx) => {
              const itemKey = getSpotifyItemKey(item);
              const isRowLoading =
                loadingTrackId === itemKey ||
                loadingSpotifyId === itemKey ||
                Boolean(item.spotify_id && loadingSpotifyId === item.spotify_id);
              const isCached =
                Boolean(item.is_cached) || cachedSpotifyIds.has(itemKey);
              const isActive =
                Boolean(
                  item.spotify_id &&
                    currentTrack?.spotify_id &&
                    currentTrack.spotify_id === item.spotify_id
                ) ||
                (currentTrack?.title.toLowerCase() === item.title.toLowerCase() &&
                  (currentTrack?.artist_name || '').toLowerCase() ===
                    item.artist_name.toLowerCase());

              const curMapped = mappedContextTracks[idx];
              const nextMapped =
                idx < mappedContextTracks.length - 1 ? mappedContextTracks[idx + 1] : null;
              const pairTransition =
                isMixingEnabled && curMapped && nextMapped
                  ? getTransitionForPair(curMapped, nextMapped)
                  : null;

              return (
                <div key={`${itemKey}-${idx}`}>
                  <div
                    onClick={() =>
                      handlePlaySpotifyItem(item, tracks, title, fallbackAlbum)
                    }
                    className={`grid ${gridCols} gap-3 items-center px-3 py-2.5 rounded-md hover:bg-white/[0.08] group cursor-pointer transition-colors`}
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
                            <ClickableArtists
                              artistText={item.artist_name}
                              artistSpotifyId={item.artist_spotify_id}
                              onNavigate={onNavigate}
                            />
                          )}
                        </span>
                      </div>
                    </div>

                    {isMixingEnabled && (
                      <span className="text-xs font-mono text-neutral-300 tabular-nums text-right">
                        {estimateBpm(curMapped)}
                      </span>
                    )}

                    <div className="flex items-center justify-end gap-2">
                      {item.play_count && item.play_count > 0 ? (
                        <span
                          className="text-[11px] font-mono text-neutral-400 tabular-nums"
                          title={`${item.play_count.toLocaleString()} plays`}
                        >
                          {item.play_count.toLocaleString()}
                        </span>
                      ) : item.popularity && item.popularity > 0 ? (
                        <span
                          className="text-[10px] font-mono text-neutral-500 tabular-nums"
                          title={`Spotify Popularity: ${item.popularity}/100`}
                        >
                          {item.popularity}%
                        </span>
                      ) : null}
                      <span className="text-xs font-mono text-neutral-400 tabular-nums text-right">
                        {formatDuration(item.duration_sec)}
                      </span>
                    </div>
                  </div>

                  {isMixingEnabled && curMapped && nextMapped && pairTransition && (
                    <div className="flex items-center gap-2 pl-[46px] py-1">
                      <div className="w-px h-4 bg-white/15" />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingTransition({
                            pairKey: buildTransitionPairKey(curMapped, nextMapped),
                            fromTrack: curMapped,
                            toTrack: nextMapped,
                          });
                        }}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                          pairTransition.isCustom
                            ? 'bg-[#1DB954]/20 text-[#1DB954] hover:bg-[#1DB954]/30'
                            : 'bg-white/[0.06] text-neutral-300 hover:bg-white/15 hover:text-white'
                        }`}
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>
                          {pairTransition.isCustom
                            ? `Custom • ${pairTransition.durationSec}s`
                            : 'Auto'}
                        </span>
                      </button>
                    </div>
                  )}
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
