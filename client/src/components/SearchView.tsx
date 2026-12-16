import { useEffect, useState } from 'react';
import {
  AudioLines,
  Disc3,
  Film,
  Globe,
  Heart,
  History,
  ListMusic,
  Loader2,
  Mic2,
  MoreHorizontal,
  Play,
  Sparkles,
} from 'lucide-react';
import { api, resolveMediaUrl } from '../api/client';
import { usePlayer } from '../context/PlayerContext';
import type {
  DiscoverResult,
  RouteView,
  SearchResponse,
  SpotifySearchResponse,
  SpotifyTrackItem,
  Track,
} from '../types/music';
import { ClickableArtists } from './ClickableArtists';

interface SearchViewProps {
  query: string;
  recentSearches: string[];
  onSelectQuery: (q: string) => void;
  onClearRecent: () => void;
  onNavigate: (view: RouteView) => void;
  onPlayTrack: (track: Track, contextList?: Track[], contextLabel?: string) => void;
  onToggleLike: (track: Track) => void;
  onOpenContextMenu: (track: Track, x: number, y: number) => void;
  onLibraryChanged: () => void;
}

type SearchTab = 'All' | 'Tracks' | 'Artists' | 'Albums' | 'Playlists' | 'Online (YouTube)';

const BROWSE_GENRES = [
  { name: 'Chillwave', gradient: 'from-emerald-600 to-teal-900' },
  { name: 'Synthwave', gradient: 'from-fuchsia-600 to-purple-950' },
  { name: 'Lo-Fi Beats', gradient: 'from-indigo-600 to-slate-900' },
  { name: 'Electronic', gradient: 'from-cyan-500 to-blue-950' },
  { name: 'Indie', gradient: 'from-amber-500 to-orange-950' },
  { name: 'Ambient', gradient: 'from-rose-500 to-red-950' },
];

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function formatViews(views?: number): string {
  if (!views || views <= 0) return '';
  if (views >= 1_000_000_000) return `${(views / 1_000_000_000).toFixed(1)}B views`;
  if (views >= 1_000_000) return `${(views / 1_000_000).toFixed(1)}M views`;
  if (views >= 1_000) return `${(views / 1_000).toFixed(1)}K views`;
  return `${views} views`;
}

export function SearchView({
  query,
  recentSearches,
  onSelectQuery,
  onClearRecent,
  onNavigate,
  onPlayTrack,
  onToggleLike,
  onOpenContextMenu,
  onLibraryChanged,
}: SearchViewProps) {
  const { currentTrack, isPlaying, switchMediaMode, setExpandedOpen } = usePlayer();
  const [activeTab, setActiveTab] = useState<SearchTab>('All');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SearchResponse>({
    tracks: [],
    artists: [],
    albums: [],
    playlists: [],
  });
  const [onlineLoading, setOnlineLoading] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [onlineResults, setOnlineResults] = useState<DiscoverResult[]>([]);
  const [importingVideoId, setImportingVideoId] = useState<string | null>(null);

  const [spotifyLoading, setSpotifyLoading] = useState(false);
  const [spotifyResults, setSpotifyResults] = useState<SpotifySearchResponse>({
    configured: false,
    artists: [],
    albums: [],
    tracks: [],
  });
  const [loadingSpotifyId, setLoadingSpotifyId] = useState<string | null>(null);

  const trimmed = query.trim();

  useEffect(() => {
    if (!trimmed) {
      setResults({ tracks: [], artists: [], albums: [], playlists: [] });
      setSpotifyResults({ configured: false, artists: [], albums: [], tracks: [] });
      setOnlineResults([]);
      setOnlineError(null);
      return;
    }

    let active = true;
    setLoading(true);
    api
      .search(trimmed)
      .then((data) => {
        if (active) setResults(data);
      })
      .catch(() => {
        if (active) setResults({ tracks: [], artists: [], albums: [], playlists: [] });
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    setSpotifyLoading(true);
    api
      .spotifySearch(trimmed, 10)
      .then((data) => {
        if (active) setSpotifyResults(data);
      })
      .catch(() => {
        if (active) {
          setSpotifyResults({ configured: false, artists: [], albums: [], tracks: [] });
        }
      })
      .finally(() => {
        if (active) setSpotifyLoading(false);
      });

    setOnlineLoading(true);
    setOnlineError(null);
    api
      .discoverSearch(trimmed, 8)
      .then((data) => {
        if (active) setOnlineResults(data.results || []);
      })
      .catch((err: unknown) => {
        if (active) {
          setOnlineResults([]);
          setOnlineError(err instanceof Error ? err.message : 'Online search failed');
        }
      })
      .finally(() => {
        if (active) setOnlineLoading(false);
      });

    return () => {
      active = false;
    };
  }, [trimmed]);

  const handlePlaySpotifyTrack = async (item: SpotifyTrackItem) => {
    if (loadingSpotifyId) return;
    setLoadingSpotifyId(item.spotify_id);
    setOnlineError(null);
    try {
      const { track } = await api.playSpotifyTrack(item);
      onPlayTrack(track, [track], `Spotify: ${trimmed}`);
      onLibraryChanged();
    } catch (err: unknown) {
      setOnlineError(err instanceof Error ? err.message : 'Failed to load full Spotify track');
    } finally {
      setLoadingSpotifyId(null);
    }
  };

  const handleImportAndPlay = async (item: DiscoverResult, openVideo = false) => {
    if (importingVideoId) return;
    setImportingVideoId(item.videoId);
    setOnlineError(null);
    try {
      const { track } = await api.discoverImport({
        videoId: item.videoId,
        title: item.title,
        artist: item.artist,
        duration_sec: item.duration_sec,
        thumbnail: item.thumbnail,
      });
      onPlayTrack(track, [track], 'YouTube Discover');
      onLibraryChanged();
      if (openVideo) {
        setExpandedOpen(true);
        switchMediaMode('video');
      }
    } catch (err: unknown) {
      setOnlineError(err instanceof Error ? err.message : 'Failed to cache online track');
    } finally {
      setImportingVideoId(null);
    }
  };

  if (!trimmed) {
    return (
      <main className="flex-1 min-w-0 bg-[#121212] rounded-lg overflow-y-auto dark-scrollbar p-6 space-y-8">
        {recentSearches.length > 0 && (
          <section>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <History className="w-4 h-4 text-neutral-400" />
                <span>Recent Searches</span>
              </h2>
              <button
                type="button"
                onClick={onClearRecent}
                className="text-xs text-neutral-400 hover:text-white cursor-pointer"
              >
                Clear all
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {recentSearches.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => onSelectQuery(item)}
                  className="px-3.5 py-1.5 rounded-full bg-[#1f1f1f] hover:bg-[#2a2a2a] text-xs font-medium text-white cursor-pointer"
                >
                  {item}
                </button>
              ))}
            </div>
          </section>
        )}

        <section>
          <h2 className="text-lg font-bold text-white mb-4">Browse Genres</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            {BROWSE_GENRES.map((genre) => (
              <button
                key={genre.name}
                type="button"
                onClick={() => onSelectQuery(genre.name)}
                className={`h-28 rounded-xl bg-gradient-to-br ${genre.gradient} p-4 text-left hover:scale-[1.02] transition-transform cursor-pointer relative overflow-hidden`}
              >
                <span className="text-base font-bold text-white">{genre.name}</span>
                <Sparkles className="w-10 h-10 text-white/20 absolute -right-1 -bottom-1" />
              </button>
            ))}
          </div>
        </section>
      </main>
    );
  }

  const topTrack = results.tracks[0];
  const topArtist = results.artists[0];

  const hasResults =
    results.tracks.length > 0 ||
    results.artists.length > 0 ||
    results.albums.length > 0 ||
    results.playlists.length > 0 ||
    spotifyResults.tracks.length > 0 ||
    spotifyResults.artists.length > 0 ||
    spotifyResults.albums.length > 0 ||
    (spotifyResults.playlists?.length || 0) > 0 ||
    spotifyLoading ||
    onlineResults.length > 0 ||
    onlineLoading;

  return (
    <main className="flex-1 min-w-0 bg-[#121212] rounded-lg overflow-y-auto dark-scrollbar p-6 space-y-6">
      {/* Filter Tabs */}
      <div className="flex items-center gap-2 flex-wrap select-none">
        {(['All', 'Tracks', 'Artists', 'Albums', 'Playlists', 'Online (YouTube)'] as const).map((tab) => {
          const active = activeTab === tab;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                active ? 'bg-white text-black' : 'bg-[#232323] text-white hover:bg-[#2e2e2e]'
              }`}
            >
              {tab}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="space-y-4 animate-pulse">
          <div className="h-44 rounded-xl bg-white/5" />
          <div className="h-32 rounded-xl bg-white/5" />
        </div>
      ) : !hasResults ? (
        <div className="rounded-lg bg-[#181818] p-10 text-center max-w-md mx-auto mt-10">
          <h2 className="text-base font-bold text-white mb-1">
            No results found for &ldquo;{trimmed}&rdquo;
          </h2>
          <p className="text-xs text-neutral-400">
            Check your spelling or try another track, artist, or genre.
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          {/* Top Result + Top Tracks in All Tab */}
          {activeTab === 'All' && (topTrack || topArtist) && (
            <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-6">
              <section>
                <h2 className="text-lg font-bold text-white mb-3">Top result</h2>
                {topTrack ? (
                  <div
                    onClick={() => onPlayTrack(topTrack, results.tracks, `Search: ${trimmed}`)}
                    className="rounded-xl bg-[#181818] hover:bg-[#242424] p-5 transition-colors cursor-pointer group relative"
                  >
                    <div className="w-24 h-24 rounded-lg bg-gradient-to-br from-emerald-500/80 to-teal-950 flex items-center justify-center mb-4 shadow-lg">
                      <Disc3 className="w-10 h-10 text-white/90" />
                    </div>
                    <h3 className="text-2xl font-black text-white truncate">
                      {topTrack.title}
                    </h3>
                    <div className="text-xs text-neutral-400 mt-1">
                      Song •{' '}
                      <ClickableArtists
                        artistText={topTrack.artist_name || 'Artist'}
                        artistId={topTrack.artist_id}
                        onNavigate={onNavigate}
                      />
                    </div>
                    <span
                      className="w-11 h-11 rounded-full text-black flex items-center justify-center absolute right-5 bottom-5 opacity-0 group-hover:opacity-100 translate-y-2 group-hover:translate-y-0 transition-all shadow-xl"
                      style={{ backgroundColor: 'var(--accent-color)' }}
                    >
                      <Play className="w-5 h-5 fill-black ml-0.5" />
                    </span>
                  </div>
                ) : (
                  topArtist && (
                    <div
                      onClick={() => onNavigate({ type: 'artist', id: topArtist.id })}
                      className="rounded-xl bg-[#181818] hover:bg-[#242424] p-5 transition-colors cursor-pointer"
                    >
                      <div className="w-24 h-24 rounded-full bg-gradient-to-br from-fuchsia-500/80 to-purple-950 flex items-center justify-center mb-4">
                        <Mic2 className="w-10 h-10 text-white/90" />
                      </div>
                      <h3 className="text-2xl font-black text-white truncate">
                        {topArtist.name}
                      </h3>
                      <p className="text-xs text-neutral-400 mt-1">Artist</p>
                    </div>
                  )
                )}
              </section>

              {results.tracks.length > 0 && (
                <section>
                  <h2 className="text-lg font-bold text-white mb-3">Songs</h2>
                  <div className="space-y-1">
                    {results.tracks.slice(0, 4).map((track) => {
                      const isActive = currentTrack?.id === track.id;
                      return (
                        <div
                          key={track.id}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            onOpenContextMenu(track, e.clientX, e.clientY);
                          }}
                          className="px-3 py-2 rounded-md hover:bg-white/10 flex items-center gap-3 group"
                        >
                          <button
                            type="button"
                            onClick={() => onPlayTrack(track, results.tracks, `Search: ${trimmed}`)}
                            className="w-9 h-9 rounded bg-[#242424] flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            {isActive && isPlaying ? (
                              <AudioLines
                                className="w-4 h-4 animate-pulse"
                                style={{ color: 'var(--accent-color)' }}
                              />
                            ) : (
                              <Play className="w-3.5 h-3.5 text-white fill-white" />
                            )}
                          </button>
                          <div className="min-w-0 flex-1 text-left">
                            <button
                              type="button"
                              onClick={() => onPlayTrack(track, results.tracks, `Search: ${trimmed}`)}
                              className="block max-w-full text-left cursor-pointer"
                            >
                              <p
                                className="text-sm font-medium truncate"
                                style={{ color: isActive ? 'var(--accent-color)' : '#ffffff' }}
                              >
                                {track.title}
                              </p>
                            </button>
                            <ClickableArtists
                              artistText={track.artist_name || 'Artist'}
                              artistId={track.artist_id}
                              onNavigate={onNavigate}
                              className="text-xs text-neutral-400 truncate block"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => onToggleLike(track)}
                            className="p-1.5 text-neutral-400 hover:text-white cursor-pointer"
                          >
                            <Heart
                              className={`w-4 h-4 ${
                                track.is_liked ? 'fill-[var(--accent-color)] text-[var(--accent-color)]' : ''
                              }`}
                            />
                          </button>
                          <span className="text-xs font-mono text-neutral-400 tabular-nums w-10 text-right">
                            {formatDuration(track.duration_sec)}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => onOpenContextMenu(track, e.clientX, e.clientY)}
                            className="p-1 text-neutral-400 hover:text-white cursor-pointer"
                          >
                            <MoreHorizontal className="w-4 h-4" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>
          )}

          {/* Full Tracks Tab */}
          {activeTab === 'Tracks' && results.tracks.length > 0 && (
            <section className="space-y-1">
              {results.tracks.map((track) => {
                const isActive = currentTrack?.id === track.id;
                return (
                  <div
                    key={track.id}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      onOpenContextMenu(track, e.clientX, e.clientY);
                    }}
                    className="px-3 py-2 rounded-md hover:bg-white/10 flex items-center gap-3 group"
                  >
                    <button
                      type="button"
                      onClick={() => onPlayTrack(track, results.tracks, `Search: ${trimmed}`)}
                      className="w-9 h-9 rounded bg-[#242424] flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      {isActive && isPlaying ? (
                        <AudioLines
                          className="w-4 h-4 animate-pulse"
                          style={{ color: 'var(--accent-color)' }}
                        />
                      ) : (
                        <Play className="w-3.5 h-3.5 text-white fill-white" />
                      )}
                    </button>
                    <div className="min-w-0 flex-1 text-left">
                      <button
                        type="button"
                        onClick={() => onPlayTrack(track, results.tracks, `Search: ${trimmed}`)}
                        className="block max-w-full text-left cursor-pointer"
                      >
                        <p
                          className="text-sm font-medium truncate"
                          style={{ color: isActive ? 'var(--accent-color)' : '#ffffff' }}
                        >
                          {track.title}
                        </p>
                      </button>
                      <div className="text-xs text-neutral-400 truncate">
                        <ClickableArtists
                          artistText={track.artist_name || 'Artist'}
                          artistId={track.artist_id}
                          onNavigate={onNavigate}
                        />
                        {track.album_title ? ` • ${track.album_title}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onToggleLike(track)}
                      className="p-1.5 text-neutral-400 hover:text-white cursor-pointer"
                    >
                      <Heart
                        className={`w-4 h-4 ${
                          track.is_liked ? 'fill-[var(--accent-color)] text-[var(--accent-color)]' : ''
                        }`}
                      />
                    </button>
                    <span className="text-xs font-mono text-neutral-400 tabular-nums w-10 text-right">
                      {formatDuration(track.duration_sec)}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => onOpenContextMenu(track, e.clientX, e.clientY)}
                      className="p-1 text-neutral-400 hover:text-white cursor-pointer"
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </section>
          )}

          {/* Artists Shelf */}
          {(activeTab === 'All' || activeTab === 'Artists') && results.artists.length > 0 && (
            <section>
              <h2 className="text-lg font-bold text-white mb-3">Artists</h2>
              <div className="flex gap-4 overflow-x-auto dark-scrollbar pb-2">
                {results.artists.map((ar) => (
                  <button
                    key={ar.id}
                    type="button"
                    onClick={() => onNavigate({ type: 'artist', id: ar.id })}
                    className="w-40 shrink-0 p-3 rounded-md bg-transparent hover:bg-[#1f1f1f] text-left transition-colors cursor-pointer"
                  >
                    <div className="w-full aspect-square rounded-full overflow-hidden bg-gradient-to-br from-fuchsia-500/80 to-purple-950 flex items-center justify-center mb-3">
                      {ar.avatar_url ? (
                        <img
                          src={resolveMediaUrl(ar.avatar_url)}
                          alt={ar.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Mic2 className="w-10 h-10 text-white/90" />
                      )}
                    </div>
                    <p className="text-sm font-semibold text-white truncate">{ar.name}</p>
                    <p className="text-xs text-neutral-400">Artist</p>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Albums Shelf */}
          {(activeTab === 'All' || activeTab === 'Albums') && results.albums.length > 0 && (
            <section>
              <h2 className="text-lg font-bold text-white mb-3">Albums</h2>
              <div className="flex gap-4 overflow-x-auto dark-scrollbar pb-2">
                {results.albums.map((al) => (
                  <button
                    key={al.id}
                    type="button"
                    onClick={() => onNavigate({ type: 'album', id: al.id })}
                    className="w-40 shrink-0 p-3 rounded-md bg-transparent hover:bg-[#1f1f1f] text-left transition-colors cursor-pointer"
                  >
                    <div className="w-full aspect-square rounded-md overflow-hidden bg-gradient-to-br from-indigo-500/80 to-slate-900 flex items-center justify-center mb-3">
                      {al.cover_url ? (
                        <img
                          src={resolveMediaUrl(al.cover_url)}
                          alt={al.title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Disc3 className="w-10 h-10 text-white/90" />
                      )}
                    </div>
                    <p className="text-sm font-semibold text-white truncate">{al.title}</p>
                    <p className="text-xs text-neutral-400 truncate">
                      {al.artist_name || 'Album'}
                    </p>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Playlists Shelf */}
          {(activeTab === 'All' || activeTab === 'Playlists') && results.playlists.length > 0 && (
            <section>
              <h2 className="text-lg font-bold text-white mb-3">Playlists</h2>
              <div className="flex gap-4 overflow-x-auto dark-scrollbar pb-2">
                {results.playlists.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => onNavigate({ type: 'playlist', id: pl.id })}
                    className="w-40 shrink-0 p-3 rounded-md bg-transparent hover:bg-[#1f1f1f] text-left transition-colors cursor-pointer"
                  >
                    <div className="w-full aspect-square rounded-md bg-gradient-to-br from-emerald-500/80 to-teal-900 flex items-center justify-center mb-3">
                      <ListMusic className="w-10 h-10 text-white/90" />
                    </div>
                    <p className="text-sm font-semibold text-white truncate">{pl.title}</p>
                    <p className="text-xs text-neutral-400 truncate">
                      {pl.owner_name || 'Playlist'}
                    </p>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Spotify Live Artists Shelf */}
          {(activeTab === 'All' || activeTab === 'Artists') &&
            spotifyResults.artists.length > 0 && (
              <section>
                <h2 className="text-lg font-bold text-white mb-3">
                  Spotify Artists (Full Discography)
                </h2>
                <div className="flex gap-4 overflow-x-auto dark-scrollbar pb-2">
                  {spotifyResults.artists.map((ar) => (
                    <button
                      key={ar.spotify_id}
                      type="button"
                      onClick={() =>
                        onNavigate({ type: 'spotify-artist', spotifyId: ar.spotify_id })
                      }
                      className="w-40 shrink-0 p-3 rounded-md bg-transparent hover:bg-[#1f1f1f] text-left transition-colors cursor-pointer"
                    >
                      <div className="w-full aspect-square rounded-full overflow-hidden bg-[#181C2A] flex items-center justify-center mb-3 shadow-lg">
                        {ar.avatar_url ? (
                          <img
                            src={ar.avatar_url}
                            alt={ar.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Mic2 className="w-10 h-10 text-white/90" />
                        )}
                      </div>
                      <p className="text-sm font-semibold text-white truncate">{ar.name}</p>
                      <p className="text-xs text-emerald-400">Spotify Artist</p>
                    </button>
                  ))}
                </div>
              </section>
            )}

          {/* Spotify Live Albums Shelf */}
          {(activeTab === 'All' || activeTab === 'Albums') &&
            spotifyResults.albums.length > 0 && (
              <section>
                <h2 className="text-lg font-bold text-white mb-3">Spotify Albums</h2>
                <div className="flex gap-4 overflow-x-auto dark-scrollbar pb-2">
                  {spotifyResults.albums.map((al) => (
                    <button
                      key={al.spotify_id}
                      type="button"
                      onClick={() =>
                        onNavigate({ type: 'spotify-album', spotifyId: al.spotify_id })
                      }
                      className="w-40 shrink-0 p-3 rounded-md bg-transparent hover:bg-[#1f1f1f] text-left transition-colors cursor-pointer"
                    >
                      <div className="w-full aspect-square rounded-lg overflow-hidden bg-[#181C2A] flex items-center justify-center mb-3 shadow-lg">
                        {al.cover_url ? (
                          <img
                            src={al.cover_url}
                            alt={al.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Disc3 className="w-10 h-10 text-white/90" />
                        )}
                      </div>
                      <p className="text-sm font-semibold text-white truncate">{al.title}</p>
                      <p className="text-xs text-neutral-400 truncate">
                        {al.artist_name}
                        {al.release_year ? ` • ${al.release_year}` : ''}
                      </p>
                    </button>
                  ))}
                </div>
              </section>
            )}

          {/* Spotify Public Playlists */}
          {(activeTab === 'All' || activeTab === 'Playlists') &&
            (spotifyResults.playlists?.length || 0) > 0 && (
              <section>
                <h2 className="text-lg font-bold text-white mb-3">
                  Public Playlists
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  {(spotifyResults.playlists || []).map((pl) => (
                    <button
                      key={pl.spotify_id}
                      type="button"
                      onClick={() =>
                        onNavigate({ type: 'spotify-playlist', spotifyId: pl.spotify_id })
                      }
                      className="rounded-lg bg-[#181818] hover:bg-[#242424] p-4 text-left transition-colors cursor-pointer"
                    >
                      <div className="w-full aspect-square rounded-md overflow-hidden bg-[#282828] flex items-center justify-center mb-3">
                        {pl.cover_url ? (
                          <img
                            src={pl.cover_url}
                            alt={pl.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <ListMusic className="w-8 h-8 text-white/80" />
                        )}
                      </div>
                      <p className="text-sm font-semibold text-white truncate">{pl.title}</p>
                      <p className="text-xs text-neutral-400 truncate">
                        By {pl.owner_name}
                        {pl.track_count > 0 ? ` • ${pl.track_count} songs` : ''}
                      </p>
                    </button>
                  ))}
                </div>
              </section>
            )}

          {/* Spotify Live Tracks */}
          {(activeTab === 'All' || activeTab === 'Tracks') &&
            spotifyResults.tracks.length > 0 && (
              <section>
                <h2 className="text-lg font-bold text-white mb-3">Spotify Catalog Tracks</h2>
                <div className="space-y-1.5">
                  {spotifyResults.tracks.map((item) => {
                    const isRowLoading = loadingSpotifyId === item.spotify_id;
                    return (
                      <div
                        key={item.spotify_id}
                        className="px-3 py-2 rounded-md hover:bg-white/[0.08] flex items-center gap-3 transition-colors"
                      >
                        <div className="w-11 h-11 rounded-lg overflow-hidden bg-[#181C2A] shrink-0 flex items-center justify-center">
                          {item.cover_url ? (
                            <img
                              src={item.cover_url}
                              alt={item.title}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Disc3 className="w-5 h-5 text-neutral-400" />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-white truncate">
                            {item.title}
                          </p>
                          <div className="text-xs text-neutral-400 truncate">
                            {isRowLoading ? (
                              <span style={{ color: 'var(--accent-color)' }}>
                                Loading full track...
                              </span>
                            ) : (
                              <>
                                <ClickableArtists
                                  artistText={item.artist_name}
                                  artistSpotifyId={item.artist_spotify_id}
                                  onNavigate={onNavigate}
                                />
                                {item.album_title ? ` • ${item.album_title}` : ''}
                              </>
                            )}
                          </div>
                        </div>

                        <span className="text-xs font-mono text-neutral-400 tabular-nums w-12 text-right">
                          {formatDuration(item.duration_sec)}
                        </span>

                        <button
                          type="button"
                          disabled={Boolean(loadingSpotifyId)}
                          onClick={() => handlePlaySpotifyTrack(item)}
                          className="h-8 px-3.5 rounded-full text-xs font-bold text-black flex items-center gap-1.5 hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer shrink-0"
                          style={{ backgroundColor: 'var(--accent-color)' }}
                        >
                          {isRowLoading ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Loading full track...</span>
                            </>
                          ) : (
                            <>
                              <Play className="w-3.5 h-3.5 fill-black" />
                              <span>Play</span>
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

          {/* Online (YouTube) Results */}
          {(activeTab === 'All' || activeTab === 'Online (YouTube)') && (
            <section>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Globe className="w-4 h-4" style={{ color: 'var(--accent-color)' }} />
                  <span>Online Results (YouTube)</span>
                </h2>
              </div>

              {onlineLoading ? (
                <div className="space-y-2 animate-pulse">
                  {Array.from({ length: 4 }).map((_, idx) => (
                    <div key={idx} className="h-14 rounded-lg bg-white/5" />
                  ))}
                </div>
              ) : onlineError ? (
                <div className="rounded-xl bg-red-500/10 border border-red-500/25 px-4 py-3 text-xs text-red-300">
                  {onlineError}
                </div>
              ) : onlineResults.length === 0 ? (
                <p className="text-xs text-neutral-400">
                  No online results found for &ldquo;{trimmed}&rdquo;.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {onlineResults.map((item) => {
                    const isImporting = importingVideoId === item.videoId;
                    return (
                      <div
                        key={item.videoId}
                        className="px-3 py-2 rounded-md hover:bg-white/[0.08] flex items-center gap-3 transition-colors"
                      >
                        <div className="w-16 h-10 rounded-md overflow-hidden bg-[#181818] shrink-0 flex items-center justify-center">
                          {item.thumbnail ? (
                            <img
                              src={item.thumbnail}
                              alt={item.title}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Globe className="w-5 h-5 text-neutral-400" />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-white truncate">
                            {item.title}
                          </p>
                          <p className="text-xs text-neutral-400 truncate">
                            {item.channel || item.artist}
                            {formatViews(item.view_count)
                              ? ` • ${formatViews(item.view_count)}`
                              : ''}
                          </p>
                        </div>

                        <span className="text-xs font-mono text-neutral-400 tabular-nums w-14 text-right">
                          {item.duration_sec > 0 ? formatDuration(item.duration_sec) : 'Live'}
                        </span>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={Boolean(importingVideoId)}
                            onClick={() => handleImportAndPlay(item, false)}
                            title="Play Audio"
                            className="h-8 px-3 rounded-full text-xs font-bold text-black flex items-center gap-1.5 hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer"
                            style={{ backgroundColor: 'var(--accent-color)' }}
                          >
                            {isImporting ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                <span>Loading...</span>
                              </>
                            ) : (
                              <>
                                <Play className="w-3.5 h-3.5 fill-black" />
                                <span>Audio</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={Boolean(importingVideoId)}
                            onClick={() => handleImportAndPlay(item, true)}
                            title="Watch Video"
                            className="h-8 px-3 rounded-full text-xs font-bold bg-white/10 hover:bg-white/20 text-white flex items-center gap-1.5 disabled:opacity-60 transition-colors cursor-pointer"
                          >
                            <Film className="w-3.5 h-3.5" />
                            <span>Video</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </main>
  );
}
