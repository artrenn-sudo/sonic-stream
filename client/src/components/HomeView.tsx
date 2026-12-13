import { useMemo, useState } from 'react';
import { Disc3, Heart, ListMusic, Mic2, Play, Sparkles } from 'lucide-react';
import { resolveMediaUrl } from '../api/client';
import type { Album, Artist, Playlist, RouteView } from '../types/music';
import { PlaylistCover } from './PlaylistCover';

interface HomeViewProps {
  playlists: Playlist[];
  artists: Artist[];
  albums: Album[];
  isLoading: boolean;
  error: string | null;
  searchQuery: string;
  onNavigate: (view: RouteView) => void;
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
  onNavigate,
}: HomeViewProps) {
  const [activePill, setActivePill] = useState<'All' | 'Music'>('All');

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
  }, [filteredPlaylists, filteredAlbums, filteredArtists]);

  const hasAnyContent =
    filteredPlaylists.length > 0 ||
    filteredArtists.length > 0 ||
    filteredAlbums.length > 0;

  return (
    <main className="flex-1 min-w-0 bg-[#121212] rounded-lg overflow-y-auto dark-scrollbar relative">
      <div className="bg-gradient-to-b from-[#1e3264]/35 via-[#121212]/60 to-[#121212] px-6 pt-4 pb-10 min-h-full">
        {/* Top Filter Pills */}
        <div className="flex items-center gap-2 mb-5 select-none">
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

            {/* Circular Artists Shelf (Borderless) */}
            {filteredArtists.length > 0 && (
              <section>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-xl font-bold text-white tracking-tight">
                    Popular artists
                  </h2>
                </div>
                <div className="flex gap-2 overflow-x-auto dark-scrollbar pb-2 -mx-2 px-2">
                  {filteredArtists.map((artist, idx) => {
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

            {/* Square Albums & Playlists Shelf (Borderless) */}
            {(filteredAlbums.length > 0 || filteredPlaylists.length > 0) && (
              <section>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-xl font-bold text-white tracking-tight">
                    Albums &amp; playlists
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
                        <p className="text-xs text-[#a7a7a7] truncate mt-1">
                          {album.release_year ? `${album.release_year} • ` : ''}
                          {album.artist_name || 'Album'}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
