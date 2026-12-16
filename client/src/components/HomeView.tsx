import { useEffect, useMemo, useState } from 'react';
import {
  Disc3,
  Heart,
  ListMusic,
  Loader2,
  Mic2,
  Play,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { api, resolveMediaUrl } from '../api/client';
import { usePlayer } from '../context/PlayerContext';
import type {
  Album,
  Artist,
  Playlist,
  RouteView,
  SpotifyHomeFeedResponse,
  SpotifyTrackItem,
  Track,
} from '../types/music';
import { ClickableArtists } from './ClickableArtists';
import { PlaylistCover } from './PlaylistCover';

interface HomeViewProps {
  playlists: Playlist[];
  artists: Artist[];
  albums: Album[];
  isLoading: boolean;
  error: string | null;
  searchQuery: string;
  favoriteGenres?: string;
  onNavigate: (view: RouteView) => void;
  onPlayTrack: (track: Track, contextList?: Track[], label?: string) => void;
  onOpenTasteModal: () => void;
}

const CARD_GRADIENTS = [
  'from-emerald-600/80 to-neutral-900',
  'from-indigo-600/80 to-neutral-900',
  'from-fuchsia-600/80 to-neutral-900',
  'from-teal-600/80 to-neutral-900',
  'from-amber-600/80 to-neutral-900',
  'from-rose-600/80 to-neutral-900',
];

interface QuickAccessItem {
  key: string;
  title: string;
  coverUrl?: string;
  previewCovers?: string[];
  kind: 'likes' | 'playlist' | 'album' | 'artist';
  route: RouteView;
}

export function HomeView({
  playlists,
  artists,
  albums,
  isLoading,
  error,
  searchQuery,
  favoriteGenres,
  onNavigate,
  onPlayTrack,
  onOpenTasteModal,
}: HomeViewProps) {
  const { loadingSpotifyId } = usePlayer();
  const [activePill, setActivePill] = useState<'All' | 'Music'>('All');
  const [feed, setFeed] = useState<SpotifyHomeFeedResponse>({
    configured: false,
    genres: [],
    topHits: [],
    recommendedMixes: [],
    popularArtists: [],
  });
  const [feedLoading, setFeedLoading] = useState(false);

  useEffect(() => {
    let active = true;
    setFeedLoading(true);
    api
      .getSpotifyHomeFeed(favoriteGenres)
      .then((res) => {
        if (active) setFeed(res);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setFeedLoading(false);
      });
    return () => {
      active = false;
    };
  }, [favoriteGenres]);

  const query = searchQuery.trim().toLowerCase();

  const filteredPlaylists = useMemo(() => {
    if (!query) return playlists;
    return playlists.filter(
      (p) =>
        p.title.toLowerCase().includes(query) ||
        p.description.toLowerCase().includes(query)
    );
  }, [playlists, query]);

  const filteredArtists = useMemo(() => {
    if (!query) return artists;
    return artists.filter((a) => a.name.toLowerCase().includes(query));
  }, [artists, query]);

  const filteredAlbums = useMemo(() => {
    if (!query) return albums;
    return albums.filter(
      (a) =>
        a.title.toLowerCase().includes(query) ||
        (a.artist_name || '').toLowerCase().includes(query)
    );
  }, [albums, query]);

  const filteredTopHits = useMemo(() => {
    if (!query) return feed.topHits;
    return feed.topHits.filter(
      (t) =>
        t.title.toLowerCase().includes(query) ||
        t.artist_name.toLowerCase().includes(query)
    );
  }, [feed.topHits, query]);

  const filteredMixes = useMemo(() => {
    if (!query) return feed.recommendedMixes;
    return feed.recommendedMixes.filter(
      (m) =>
        m.title.toLowerCase().includes(query) ||
        m.artist_name.toLowerCase().includes(query)
    );
  }, [feed.recommendedMixes, query]);

  const filteredSpotifyArtists = useMemo(() => {
    if (!query) return feed.popularArtists;
    return feed.popularArtists.filter((a) => a.name.toLowerCase().includes(query));
  }, [feed.popularArtists, query]);

  const filteredGlobalHits = useMemo(() => {
    const list = feed.globalTopHits || [];
    if (!query) return list;
    return list.filter(
      (t) =>
        t.title.toLowerCase().includes(query) ||
        t.artist_name.toLowerCase().includes(query)
    );
  }, [feed.globalTopHits, query]);

  const filteredCommunityPlaylists = useMemo(() => {
    const list = feed.communityPlaylists || [];
    if (!query) return list;
    return list.filter(
      (p) =>
        p.title.toLowerCase().includes(query) ||
        p.owner_name.toLowerCase().includes(query)
    );
  }, [feed.communityPlaylists, query]);

  const quickAccessItems = useMemo(() => {
    const items: QuickAccessItem[] = [
      {
        key: 'qa-likes',
        title: 'Liked Songs',
        kind: 'likes',
        route: { type: 'likes' },
      },
    ];

    for (const pl of filteredPlaylists) {
      if (items.length >= 8) break;
      items.push({
        key: `qa-pl-${pl.id}`,
        title: pl.title,
        coverUrl: pl.cover_url,
        previewCovers: pl.preview_covers,
        kind: 'playlist',
        route: { type: 'playlist', id: pl.id },
      });
    }

    for (const mix of filteredMixes) {
      if (items.length >= 8) break;
      items.push({
        key: `qa-sp-al-${mix.spotify_id}`,
        title: mix.title,
        coverUrl: mix.cover_url,
        kind: 'album',
        route: { type: 'spotify-album', spotifyId: mix.spotify_id },
      });
    }

    for (const al of filteredAlbums) {
      if (items.length >= 8) break;
      items.push({
        key: `qa-al-${al.id}`,
        title: al.title,
        coverUrl: al.cover_url,
        kind: 'album',
        route: { type: 'album', id: al.id },
      });
    }

    for (const ar of filteredArtists) {
      if (items.length >= 8) break;
      items.push({
        key: `qa-ar-${ar.id}`,
        title: ar.name,
        coverUrl: ar.avatar_url,
        kind: 'artist',
        route: { type: 'artist', id: ar.id },
      });
    }

    return items.slice(0, 8);
  }, [filteredPlaylists, filteredMixes, filteredAlbums, filteredArtists]);

  const handlePlayHit = (hit: SpotifyTrackItem) => {
    const hitTracks: Track[] = filteredTopHits.map((h, i) => ({
      id: -(8000 + i),
      title: h.title,
      artist_id: 0,
      album_id: null,
      file_url: '',
      cover_url: h.cover_url,
      canvas_gif_url: '',
      duration_sec: h.duration_sec,
      genre: 'Spotify',
      lyrics: '',
      play_count: 0,
      spotify_id: h.spotify_id,
      artist_name: h.artist_name,
      album_title: h.album_title,
    }));
    const chosen =
      hitTracks.find((t) => t.spotify_id === hit.spotify_id) || hitTracks[0];
    if (chosen) {
      onPlayTrack(chosen, hitTracks, 'Top Hits For You');
    }
  };

  const hasAnyContent =
    filteredPlaylists.length > 0 ||
    filteredArtists.length > 0 ||
    filteredAlbums.length > 0 ||
    filteredTopHits.length > 0 ||
    filteredMixes.length > 0 ||
    filteredSpotifyArtists.length > 0 ||
    feedLoading;

  return (
    <main className="flex-1 min-w-0 bg-[#121212] rounded-lg overflow-y-auto dark-scrollbar relative">
      <div className="bg-gradient-to-b from-[#1e3264]/35 via-[#121212]/60 to-[#121212] px-6 pt-4 pb-10 min-h-full">
        {/* Top Filter Pills + Personalize Taste Button */}
        <div className="flex items-center justify-between gap-3 mb-5 flex-wrap select-none">
          <div className="flex items-center gap-2 flex-wrap">
            {(['All', 'Music'] as const).map((pill) => {
              const active = activePill === pill;
              return (
                <button
                  key={pill}
                  type="button"
                  onClick={() => setActivePill(pill)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-white text-black'
                      : 'bg-white/[0.08] text-white hover:bg-white/[0.14]'
                  }`}
                >
                  {pill}
                </button>
              );
            })}

            {feed.genres.length > 0 && (
              <div className="hidden sm:flex items-center gap-1.5 pl-1">
                {feed.genres.slice(0, 4).map((g) => (
                  <span
                    key={g}
                    className="px-2.5 py-1 rounded-full bg-[#1DB954]/12 text-[#1DB954] text-[11px] font-bold"
                  >
                    {g}
                  </span>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenTasteModal}
            className="px-3 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-neutral-200 hover:text-white flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#1DB954]" />
            <span>Taste Preferences</span>
          </button>
        </div>

        {isLoading ? (
          <div className="space-y-6 animate-pulse">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div key={idx} className="h-14 rounded-md bg-white/5" />
              ))}
            </div>
            <div className="h-48 rounded-lg bg-white/5" />
          </div>
        ) : error ? (
          <div className="rounded-lg bg-[#181818] p-8 text-center max-w-md mx-auto mt-12">
            <Sparkles className="w-8 h-8 mx-auto mb-3" style={{ color: 'var(--accent-color)' }} />
            <h2 className="text-base font-bold text-white mb-1">
              Unable to reach SonicStream server
            </h2>
            <p className="text-xs text-neutral-400">{error}</p>
          </div>
        ) : !hasAnyContent ? (
          <div className="rounded-lg bg-[#181818] p-10 text-center max-w-md mx-auto mt-12">
            <ListMusic className="w-9 h-9 text-neutral-400 mx-auto mb-3" />
            <h2 className="text-base font-bold text-white mb-1">
              Nothing matches your view yet
            </h2>
            <p className="text-xs text-neutral-400">
              Try clearing your search filter or search any song or artist above.
            </p>
          </div>
        ) : (
          <div className="space-y-8">
            {/* Authentic Spotify 2x4 Quick-Access Grid */}
            {quickAccessItems.length > 0 && (
              <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {quickAccessItems.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onNavigate(item.route)}
                    className="h-14 rounded-md bg-white/[0.07] hover:bg-white/[0.16] overflow-hidden flex items-center gap-3 pr-3 text-left transition-colors group cursor-pointer"
                  >
                    {item.kind === 'likes' ? (
                      <div className="w-14 h-14 shrink-0 bg-gradient-to-br from-violet-700 to-indigo-400 flex items-center justify-center shadow-md">
                        <Heart className="w-5 h-5 text-white fill-white" />
                      </div>
                    ) : item.kind === 'playlist' ? (
                      <PlaylistCover
                        coverUrl={item.coverUrl}
                        previewCovers={item.previewCovers}
                        alt={item.title}
                        className="w-14 h-14 shrink-0 shadow-md"
                        iconClassName="w-5 h-5 text-white/90"
                      />
                    ) : (
                      <div className="w-14 h-14 shrink-0 bg-[#282828] overflow-hidden flex items-center justify-center shadow-md">
                        {item.coverUrl ? (
                          <img
                            src={resolveMediaUrl(item.coverUrl)}
                            alt={item.title}
                            className="w-full h-full object-cover"
                          />
                        ) : item.kind === 'artist' ? (
                          <Mic2 className="w-5 h-5 text-white/80" />
                        ) : (
                          <Disc3 className="w-5 h-5 text-white/80" />
                        )}
                      </div>
                    )}

                    <span className="text-xs sm:text-sm font-bold text-white truncate flex-1">
                      {item.title}
                    </span>

                    <span
                      className="w-9 h-9 shrink-0 rounded-full text-black flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all shadow-lg"
                      style={{ backgroundColor: 'var(--accent-color)' }}
                    >
                      <Play className="w-4 h-4 fill-black ml-0.5" />
                    </span>
                  </button>
                ))}
              </section>
            )}

            {/* Personalized Global Top Hits Shelf */}
            {filteredTopHits.length > 0 && (
              <section>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-xl font-bold text-white tracking-tight">
                    Top Hits For You
                  </h2>
                </div>
                <div className="flex gap-2 overflow-x-auto dark-scrollbar pb-2 -mx-2 px-2">
                  {filteredTopHits.map((hit) => {
                    const isHitLoading = loadingSpotifyId === hit.spotify_id;
                    return (
                      <button
                        key={hit.spotify_id}
                        type="button"
                        onClick={() => handlePlayHit(hit)}
                        className="w-44 shrink-0 p-3 rounded-md bg-transparent hover:bg-[#1f1f1f] transition-colors text-left group cursor-pointer"
                      >
                        <div className="relative mb-3">
                          <div className="w-full aspect-square rounded-md overflow-hidden bg-[#282828] shadow-[0_8px_24px_rgba(0,0,0,0.5)] flex items-center justify-center">
                            {hit.cover_url ? (
                              <img
                                src={hit.cover_url}
                                alt={hit.title}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Disc3 className="w-10 h-10 text-white/80" />
                            )}
                          </div>
                          <span
                            className={`w-11 h-11 rounded-full text-black flex items-center justify-center absolute right-2 bottom-2 transition-all shadow-xl ${
                              isHitLoading
                                ? 'opacity-100'
                                : 'opacity-0 group-hover:opacity-100 translate-y-2 group-hover:translate-y-0'
                            }`}
                            style={{ backgroundColor: 'var(--accent-color)' }}
                          >
                            {isHitLoading ? (
                              <Loader2 className="w-5 h-5 animate-spin text-black" />
                            ) : (
                              <Play className="w-5 h-5 fill-black ml-0.5" />
                            )}
                          </span>
                        </div>
                        <p className="text-sm font-bold text-white truncate">
                          {hit.title}
                        </p>
                        <div className="text-xs text-[#a7a7a7] truncate mt-1">
                          {isHitLoading ? (
                            'Loading full track...'
                          ) : (
                            <ClickableArtists
                              artistText={hit.artist_name}
                              artistSpotifyId={hit.artist_spotify_id}
                              onNavigate={onNavigate}
                            />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Global Top Hits (Apple Music Daily Chart) */}
            {filteredGlobalHits.length > 0 && (
              <section>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-xl font-bold text-white tracking-tight">
                    Global Top Hits
                  </h2>
                  <span className="text-[11px] font-semibold text-neutral-400">
                    Daily Chart
                  </span>
                </div>
                <div className="flex gap-2 overflow-x-auto dark-scrollbar pb-2 -mx-2 px-2">
                  {filteredGlobalHits.map((hit, idx) => {
                    const hitKey = hit.spotify_id || `${hit.title}-${idx}`;
                    const isHitLoading = Boolean(hit.spotify_id && loadingSpotifyId === hit.spotify_id);
                    return (
                      <button
                        key={hitKey}
                        type="button"
                        onClick={() => handlePlayHit(hit)}
                        className="w-44 shrink-0 p-3 rounded-md bg-transparent hover:bg-[#1f1f1f] transition-colors text-left group cursor-pointer"
                      >
                        <div className="relative mb-3">
                          <div className="w-full aspect-square rounded-md overflow-hidden bg-[#282828] shadow-[0_8px_24px_rgba(0,0,0,0.5)] flex items-center justify-center">
                            {hit.cover_url ? (
                              <img
                                src={hit.cover_url}
                                alt={hit.title}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Disc3 className="w-10 h-10 text-white/80" />
                            )}
                          </div>
                          <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/75 text-[10px] font-bold text-white">
                            #{hit.chart_rank || idx + 1}
                          </span>
                          <span
                            className={`w-11 h-11 rounded-full text-black flex items-center justify-center absolute right-2 bottom-2 transition-all shadow-xl ${
                              isHitLoading
                                ? 'opacity-100'
                                : 'opacity-0 group-hover:opacity-100 translate-y-2 group-hover:translate-y-0'
                            }`}
                            style={{ backgroundColor: 'var(--accent-color)' }}
                          >
                            {isHitLoading ? (
                              <Loader2 className="w-5 h-5 animate-spin text-black" />
                            ) : (
                              <Play className="w-5 h-5 fill-black ml-0.5" />
                            )}
                          </span>
                        </div>
                        <p className="text-sm font-bold text-white truncate">
                          {hit.title}
                        </p>
                        <div className="text-xs text-[#a7a7a7] truncate mt-1">
                          <ClickableArtists
                            artistText={hit.artist_name}
                            artistSpotifyId={hit.artist_spotify_id}
                            onNavigate={onNavigate}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Community Playlists Shelf */}
            {filteredCommunityPlaylists.length > 0 && (
              <section>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-xl font-bold text-white tracking-tight">
                    Community Playlists
                  </h2>
                </div>
                <div className="flex gap-2 overflow-x-auto dark-scrollbar pb-2 -mx-2 px-2">
                  {filteredCommunityPlaylists.map((pl) => (
                    <button
                      key={pl.spotify_id}
                      type="button"
                      onClick={() =>
                        onNavigate({ type: 'spotify-playlist', spotifyId: pl.spotify_id })
                      }
                      className="w-44 shrink-0 p-3 rounded-md bg-transparent hover:bg-[#1f1f1f] transition-colors text-left group cursor-pointer"
                    >
                      <div className="relative mb-3">
                        <div className="w-full aspect-square rounded-md overflow-hidden bg-[#282828] shadow-[0_8px_24px_rgba(0,0,0,0.5)] flex items-center justify-center">
                          {pl.cover_url ? (
                            <img
                              src={pl.cover_url}
                              alt={pl.title}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <ListMusic className="w-10 h-10 text-white/80" />
                          )}
                        </div>
                        <span
                          className="w-11 h-11 rounded-full text-black flex items-center justify-center absolute right-2 bottom-2 opacity-0 group-hover:opacity-100 translate-y-2 group-hover:translate-y-0 transition-all shadow-xl"
                          style={{ backgroundColor: 'var(--accent-color)' }}
                        >
                          <Play className="w-5 h-5 fill-black ml-0.5" />
                        </span>
                      </div>
                      <p className="text-sm font-bold text-white truncate">{pl.title}</p>
                      <p className="text-xs text-[#a7a7a7] truncate mt-1">
                        By {pl.owner_name}
                        {pl.track_count > 0 ? ` • ${pl.track_count} songs` : ''}
                      </p>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Recommended Mixes & Releases Tailored to Genres */}
            {filteredMixes.length > 0 && (
              <section>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-xl font-bold text-white tracking-tight">
                    Made For Your Taste
                  </h2>
                </div>
                <div className="flex gap-2 overflow-x-auto dark-scrollbar pb-2 -mx-2 px-2">
                  {filteredMixes.map((mix) => (
                    <button
                      key={mix.spotify_id}
                      type="button"
                      onClick={() =>
                        onNavigate({ type: 'spotify-album', spotifyId: mix.spotify_id })
                      }
                      className="w-44 shrink-0 p-3 rounded-md bg-transparent hover:bg-[#1f1f1f] transition-colors text-left group cursor-pointer"
                    >
                      <div className="relative mb-3">
                        <div className="w-full aspect-square rounded-md overflow-hidden bg-[#282828] shadow-[0_8px_24px_rgba(0,0,0,0.5)] flex items-center justify-center">
                          {mix.cover_url ? (
                            <img
                              src={mix.cover_url}
                              alt={mix.title}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Disc3 className="w-10 h-10 text-white/80" />
                          )}
                        </div>
                        <span
                          className="w-11 h-11 rounded-full text-black flex items-center justify-center absolute right-2 bottom-2 opacity-0 group-hover:opacity-100 translate-y-2 group-hover:translate-y-0 transition-all shadow-xl"
                          style={{ backgroundColor: 'var(--accent-color)' }}
                        >
                          <Play className="w-5 h-5 fill-black ml-0.5" />
                        </span>
                      </div>
                      <p className="text-sm font-bold text-white truncate">
                        {mix.title}
                      </p>
                      <div className="text-xs text-[#a7a7a7] truncate mt-1">
                        {mix.release_year ? `${mix.release_year} • ` : ''}
                        <ClickableArtists
                          artistText={mix.artist_name}
                          artistSpotifyId={mix.artist_spotify_id}
                          onNavigate={onNavigate}
                        />
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Popular Artists Shelf (Spotify Personalized + Local Library Deduplicated) */}
            {(filteredSpotifyArtists.length > 0 || filteredArtists.length > 0) && (
              <section>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-xl font-bold text-white tracking-tight">
                    Popular artists
                  </h2>
                </div>
                <div className="flex gap-2 overflow-x-auto dark-scrollbar pb-2 -mx-2 px-2">
                  {filteredSpotifyArtists.map((spAr) => (
                    <button
                      key={`sp-home-ar-${spAr.spotify_id}`}
                      type="button"
                      onClick={() =>
                        onNavigate({
                          type: 'spotify-artist',
                          spotifyId: spAr.spotify_id,
                        })
                      }
                      className="w-44 shrink-0 p-3 rounded-md bg-transparent hover:bg-[#1f1f1f] transition-colors text-left group cursor-pointer"
                    >
                      <div className="relative mb-3">
                        <div className="w-full aspect-square rounded-full overflow-hidden bg-[#282828] flex items-center justify-center shadow-[0_8px_24px_rgba(0,0,0,0.5)]">
                          {spAr.avatar_url ? (
                            <img
                              src={spAr.avatar_url}
                              alt={spAr.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Mic2 className="w-10 h-10 text-white/90" />
                          )}
                        </div>
                        <span
                          className="w-11 h-11 rounded-full text-black flex items-center justify-center absolute right-2 bottom-2 opacity-0 group-hover:opacity-100 translate-y-2 group-hover:translate-y-0 transition-all shadow-xl"
                          style={{ backgroundColor: 'var(--accent-color)' }}
                        >
                          <Play className="w-5 h-5 fill-black ml-0.5" />
                        </span>
                      </div>
                      <p className="text-sm font-bold text-white truncate">
                        {spAr.name}
                      </p>
                      <p className="text-xs text-[#a7a7a7] mt-1">Artist</p>
                    </button>
                  ))}

                  {filteredArtists
                    .filter(
                      (la) =>
                        !filteredSpotifyArtists.some(
                          (sa) => sa.name.toLowerCase() === la.name.toLowerCase()
                        )
                    )
                    .map((artist, idx) => {
                      const gradient =
                        CARD_GRADIENTS[(idx + 2) % CARD_GRADIENTS.length];
                      return (
                        <button
                          key={artist.id}
                          type="button"
                          onClick={() => onNavigate({ type: 'artist', id: artist.id })}
                          className="w-44 shrink-0 p-3 rounded-md bg-transparent hover:bg-[#1f1f1f] transition-colors text-left group cursor-pointer"
                        >
                          <div className="relative mb-3">
                            <div
                              className={`w-full aspect-square rounded-full overflow-hidden bg-gradient-to-br ${gradient} flex items-center justify-center shadow-[0_8px_24px_rgba(0,0,0,0.5)]`}
                            >
                              {artist.avatar_url ? (
                                <img
                                  src={resolveMediaUrl(artist.avatar_url)}
                                  alt={artist.name}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <Mic2 className="w-10 h-10 text-white/90" />
                              )}
                            </div>
                            <span
                              className="w-11 h-11 rounded-full text-black flex items-center justify-center absolute right-2 bottom-2 opacity-0 group-hover:opacity-100 translate-y-2 group-hover:translate-y-0 transition-all shadow-xl"
                              style={{ backgroundColor: 'var(--accent-color)' }}
                            >
                              <Play className="w-5 h-5 fill-black ml-0.5" />
                            </span>
                          </div>
                          <p className="text-sm font-bold text-white truncate">
                            {artist.name}
                          </p>
                          <p className="text-xs text-[#a7a7a7] mt-1">Artist</p>
                        </button>
                      );
                    })}
                </div>
              </section>
            )}

            {/* Global Top Hits (Apple Music Daily Chart) */}
            {filteredGlobalHits.length > 0 && (
              <section>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-xl font-bold text-white tracking-tight">
                    Global Top Hits
                  </h2>
                  <span className="text-[11px] font-semibold text-neutral-400">
                    Daily Chart
                  </span>
                </div>
                <div className="flex gap-2 overflow-x-auto dark-scrollbar pb-2 -mx-2 px-2">
                  {filteredGlobalHits.map((hit, idx) => {
                    const hitKey = hit.spotify_id || `${hit.title}-${idx}`;
                    const isHitLoading = Boolean(hit.spotify_id && loadingSpotifyId === hit.spotify_id);
                    return (
                      <button
                        key={hitKey}
                        type="button"
                        onClick={() => handlePlayHit(hit)}
                        className="w-44 shrink-0 p-3 rounded-md bg-transparent hover:bg-[#1f1f1f] transition-colors text-left group cursor-pointer"
                      >
                        <div className="relative mb-3">
                          <div className="w-full aspect-square rounded-md overflow-hidden bg-[#282828] shadow-[0_8px_24px_rgba(0,0,0,0.5)] flex items-center justify-center">
                            {hit.cover_url ? (
                              <img
                                src={hit.cover_url}
                                alt={hit.title}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Disc3 className="w-10 h-10 text-white/80" />
                            )}
                          </div>
                          <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/75 text-[10px] font-bold text-white">
                            #{hit.chart_rank || idx + 1}
                          </span>
                          <span
                            className={`w-11 h-11 rounded-full text-black flex items-center justify-center absolute right-2 bottom-2 transition-all shadow-xl ${
                              isHitLoading
                                ? 'opacity-100'
                                : 'opacity-0 group-hover:opacity-100 translate-y-2 group-hover:translate-y-0'
                            }`}
                            style={{ backgroundColor: 'var(--accent-color)' }}
                          >
                            {isHitLoading ? (
                              <Loader2 className="w-5 h-5 animate-spin text-black" />
                            ) : (
                              <Play className="w-5 h-5 fill-black ml-0.5" />
                            )}
                          </span>
                        </div>
                        <p className="text-sm font-bold text-white truncate">
                          {hit.title}
                        </p>
                        <div className="text-xs text-[#a7a7a7] truncate mt-1">
                          <ClickableArtists
                            artistText={hit.artist_name}
                            artistSpotifyId={hit.artist_spotify_id}
                            onNavigate={onNavigate}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Community Playlists Shelf */}
            {filteredCommunityPlaylists.length > 0 && (
              <section>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-xl font-bold text-white tracking-tight">
                    Community Playlists
                  </h2>
                </div>
                <div className="flex gap-2 overflow-x-auto dark-scrollbar pb-2 -mx-2 px-2">
                  {filteredCommunityPlaylists.map((pl) => (
                    <button
                      key={pl.spotify_id}
                      type="button"
                      onClick={() =>
                        onNavigate({ type: 'spotify-playlist', spotifyId: pl.spotify_id })
                      }
                      className="w-44 shrink-0 p-3 rounded-md bg-transparent hover:bg-[#1f1f1f] transition-colors text-left group cursor-pointer"
                    >
                      <div className="relative mb-3">
                        <div className="w-full aspect-square rounded-md overflow-hidden bg-[#282828] shadow-[0_8px_24px_rgba(0,0,0,0.5)] flex items-center justify-center">
                          {pl.cover_url ? (
                            <img
                              src={pl.cover_url}
                              alt={pl.title}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <ListMusic className="w-10 h-10 text-white/80" />
                          )}
                        </div>
                        <span
                          className="w-11 h-11 rounded-full text-black flex items-center justify-center absolute right-2 bottom-2 opacity-0 group-hover:opacity-100 translate-y-2 group-hover:translate-y-0 transition-all shadow-xl"
                          style={{ backgroundColor: 'var(--accent-color)' }}
                        >
                          <Play className="w-5 h-5 fill-black ml-0.5" />
                        </span>
                      </div>
                      <p className="text-sm font-bold text-white truncate">{pl.title}</p>
                      <p className="text-xs text-[#a7a7a7] truncate mt-1">
                        By {pl.owner_name}
                        {pl.track_count > 0 ? ` • ${pl.track_count} songs` : ''}
                      </p>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Your Library Albums & Playlists Shelf */}
            {(filteredAlbums.length > 0 || filteredPlaylists.length > 0) && (
              <section>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-xl font-bold text-white tracking-tight">
                    Your playlists &amp; albums
                  </h2>
                </div>
                <div className="flex gap-2 overflow-x-auto dark-scrollbar pb-2 -mx-2 px-2">
                  {filteredPlaylists.map((playlist) => (
                    <button
                      key={`shelf-pl-${playlist.id}`}
                      type="button"
                      onClick={() =>
                        onNavigate({ type: 'playlist', id: playlist.id })
                      }
                      className="w-44 shrink-0 p-3 rounded-md bg-transparent hover:bg-[#1f1f1f] transition-colors text-left group cursor-pointer"
                    >
                      <div className="relative mb-3">
                        <PlaylistCover
                          coverUrl={playlist.cover_url}
                          previewCovers={playlist.preview_covers}
                          alt={playlist.title}
                          className="w-full aspect-square rounded-md shadow-[0_8px_24px_rgba(0,0,0,0.5)]"
                          iconClassName="w-10 h-10 text-white/90"
                        />
                        <span
                          className="w-11 h-11 rounded-full text-black flex items-center justify-center absolute right-2 bottom-2 opacity-0 group-hover:opacity-100 translate-y-2 group-hover:translate-y-0 transition-all shadow-xl"
                          style={{ backgroundColor: 'var(--accent-color)' }}
                        >
                          <Play className="w-5 h-5 fill-black ml-0.5" />
                        </span>
                      </div>
                      <p className="text-sm font-bold text-white truncate">
                        {playlist.title}
                      </p>
                      <p className="text-xs text-[#a7a7a7] truncate mt-1">
                        {playlist.description || 'Playlist'}
                      </p>
                    </button>
                  ))}

                  {filteredAlbums.map((album, idx) => {
                    const gradient =
                      CARD_GRADIENTS[(idx + 1) % CARD_GRADIENTS.length];
                    return (
                      <button
                        key={`shelf-al-${album.id}`}
                        type="button"
                        onClick={() => onNavigate({ type: 'album', id: album.id })}
                        className="w-44 shrink-0 p-3 rounded-md bg-transparent hover:bg-[#1f1f1f] transition-colors text-left group cursor-pointer"
                      >
                        <div className="relative mb-3">
                          <div
                            className={`w-full aspect-square rounded-md overflow-hidden bg-gradient-to-br ${gradient} flex items-center justify-center shadow-[0_8px_24px_rgba(0,0,0,0.5)]`}
                          >
                            {album.cover_url ? (
                              <img
                                src={resolveMediaUrl(album.cover_url)}
                                alt={album.title}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Disc3 className="w-10 h-10 text-white/90" />
                            )}
                          </div>
                          <span
                            className="w-11 h-11 rounded-full text-black flex items-center justify-center absolute right-2 bottom-2 opacity-0 group-hover:opacity-100 translate-y-2 group-hover:translate-y-0 transition-all shadow-xl"
                            style={{ backgroundColor: 'var(--accent-color)' }}
                          >
                            <Play className="w-5 h-5 fill-black ml-0.5" />
                          </span>
                        </div>
                        <p className="text-sm font-bold text-white truncate">
                          {album.title}
                        </p>
                        <div className="text-xs text-[#a7a7a7] truncate mt-1">
                          {album.release_year ? `${album.release_year} • ` : ''}
                          <ClickableArtists
                            artistText={album.artist_name || 'Album'}
                            artistId={album.artist_id}
                            onNavigate={onNavigate}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Global Top Hits (Apple Music Daily Chart) */}
            {filteredGlobalHits.length > 0 && (
              <section>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-xl font-bold text-white tracking-tight">
                    Global Top Hits
                  </h2>
                  <span className="text-[11px] font-semibold text-neutral-400">
                    Daily Chart
                  </span>
                </div>
                <div className="flex gap-2 overflow-x-auto dark-scrollbar pb-2 -mx-2 px-2">
                  {filteredGlobalHits.map((hit, idx) => {
                    const hitKey = hit.spotify_id || `${hit.title}-${idx}`;
                    const isHitLoading = Boolean(hit.spotify_id && loadingSpotifyId === hit.spotify_id);
                    return (
                      <button
                        key={hitKey}
                        type="button"
                        onClick={() => handlePlayHit(hit)}
                        className="w-44 shrink-0 p-3 rounded-md bg-transparent hover:bg-[#1f1f1f] transition-colors text-left group cursor-pointer"
                      >
                        <div className="relative mb-3">
                          <div className="w-full aspect-square rounded-md overflow-hidden bg-[#282828] shadow-[0_8px_24px_rgba(0,0,0,0.5)] flex items-center justify-center">
                            {hit.cover_url ? (
                              <img
                                src={hit.cover_url}
                                alt={hit.title}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Disc3 className="w-10 h-10 text-white/80" />
                            )}
                          </div>
                          <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/75 text-[10px] font-bold text-white">
                            #{hit.chart_rank || idx + 1}
                          </span>
                          <span
                            className={`w-11 h-11 rounded-full text-black flex items-center justify-center absolute right-2 bottom-2 transition-all shadow-xl ${
                              isHitLoading
                                ? 'opacity-100'
                                : 'opacity-0 group-hover:opacity-100 translate-y-2 group-hover:translate-y-0'
                            }`}
                            style={{ backgroundColor: 'var(--accent-color)' }}
                          >
                            {isHitLoading ? (
                              <Loader2 className="w-5 h-5 animate-spin text-black" />
                            ) : (
                              <Play className="w-5 h-5 fill-black ml-0.5" />
                            )}
                          </span>
                        </div>
                        <p className="text-sm font-bold text-white truncate">
                          {hit.title}
                        </p>
                        <div className="text-xs text-[#a7a7a7] truncate mt-1">
                          <ClickableArtists
                            artistText={hit.artist_name}
                            artistSpotifyId={hit.artist_spotify_id}
                            onNavigate={onNavigate}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Community Playlists Shelf */}
            {filteredCommunityPlaylists.length > 0 && (
              <section>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-xl font-bold text-white tracking-tight">
                    Community Playlists
                  </h2>
                </div>
                <div className="flex gap-2 overflow-x-auto dark-scrollbar pb-2 -mx-2 px-2">
                  {filteredCommunityPlaylists.map((pl) => (
                    <button
                      key={pl.spotify_id}
                      type="button"
                      onClick={() =>
                        onNavigate({ type: 'spotify-playlist', spotifyId: pl.spotify_id })
                      }
                      className="w-44 shrink-0 p-3 rounded-md bg-transparent hover:bg-[#1f1f1f] transition-colors text-left group cursor-pointer"
                    >
                      <div className="relative mb-3">
                        <div className="w-full aspect-square rounded-md overflow-hidden bg-[#282828] shadow-[0_8px_24px_rgba(0,0,0,0.5)] flex items-center justify-center">
                          {pl.cover_url ? (
                            <img
                              src={pl.cover_url}
                              alt={pl.title}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <ListMusic className="w-10 h-10 text-white/80" />
                          )}
                        </div>
                        <span
                          className="w-11 h-11 rounded-full text-black flex items-center justify-center absolute right-2 bottom-2 opacity-0 group-hover:opacity-100 translate-y-2 group-hover:translate-y-0 transition-all shadow-xl"
                          style={{ backgroundColor: 'var(--accent-color)' }}
                        >
                          <Play className="w-5 h-5 fill-black ml-0.5" />
                        </span>
                      </div>
                      <p className="text-sm font-bold text-white truncate">{pl.title}</p>
                      <p className="text-xs text-[#a7a7a7] truncate mt-1">
                        By {pl.owner_name}
                        {pl.track_count > 0 ? ` • ${pl.track_count} songs` : ''}
                      </p>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
