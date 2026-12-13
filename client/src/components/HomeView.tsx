import { useMemo, useState } from 'react';
import { Disc3, ListMusic, Mic2, Play, Sparkles } from 'lucide-react';
import type { Album, Artist, Playlist } from '../types/music';

interface HomeViewProps {
  playlists: Playlist[];
  artists: Artist[];
  albums: Album[];
  isLoading: boolean;
  error: string | null;
  searchQuery: string;
  onSelectCard: (title: string, subtitle: string, gradient: string) => void;
}

const CARD_GRADIENTS = [
  'from-emerald-600/80 to-teal-950',
  'from-indigo-600/80 to-slate-950',
  'from-fuchsia-600/80 to-purple-950',
  'from-amber-500/80 to-orange-950',
  'from-cyan-500/80 to-blue-950',
  'from-rose-500/80 to-red-950',
];

export function HomeView({
  playlists,
  artists,
  albums,
  isLoading,
  error,
  searchQuery,
  onSelectCard,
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
    const combined: Array<{
      key: string;
      title: string;
      subtitle: string;
      gradient: string;
      kind: 'playlist' | 'album' | 'artist';
    }> = [];

    filteredPlaylists.forEach((p, idx) =>
      combined.push({
        key: `qa-pl-${p.id}`,
        title: p.title,
        subtitle: p.description || 'Curated playlist',
        gradient: CARD_GRADIENTS[idx % CARD_GRADIENTS.length],
        kind: 'playlist',
      })
    );

    filteredAlbums.forEach((a, idx) =>
      combined.push({
        key: `qa-al-${a.id}`,
        title: a.title,
        subtitle: a.artist_name || 'Album',
        gradient: CARD_GRADIENTS[(idx + 1) % CARD_GRADIENTS.length],
        kind: 'album',
      })
    );

    if (activePill === 'All') {
      filteredArtists.forEach((ar, idx) =>
        combined.push({
          key: `qa-ar-${ar.id}`,
          title: ar.name,
          subtitle: 'Artist',
          gradient: CARD_GRADIENTS[(idx + 2) % CARD_GRADIENTS.length],
          kind: 'artist',
        })
      );
    }

    return combined.slice(0, 6);
  }, [filteredPlaylists, filteredAlbums, filteredArtists, activePill]);

  const hasAnyContent =
    filteredPlaylists.length > 0 ||
    filteredArtists.length > 0 ||
    filteredAlbums.length > 0;

  return (
    <main className="flex-1 min-w-0 bg-[#121212] rounded-lg overflow-y-auto dark-scrollbar relative">
      {/* Subtle top gradient fading into #121212 */}
      <div className="bg-gradient-to-b from-emerald-950/55 via-[#121212]/90 to-[#121212] px-6 pt-5 pb-10 min-h-full">
        {/* Top Filter Pills */}
        <div className="flex items-center gap-2 mb-6 select-none">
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
                    : 'bg-white/10 text-white hover:bg-white/15'
                }`}
              >
                {pill}
              </button>
            );
          })}
        </div>

        {isLoading ? (
          <div className="space-y-6 animate-pulse">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-14 rounded-md bg-white/5" />
              ))}
            </div>
            <div className="h-44 rounded-lg bg-white/5" />
          </div>
        ) : error ? (
          <div className="rounded-xl bg-[#181818] border border-white/10 p-8 text-center max-w-md mx-auto mt-12">
            <Sparkles className="w-8 h-8 text-[#1DB954] mx-auto mb-3" />
            <h2 className="text-base font-bold text-white mb-1">
              Unable to reach Sonic Stream server
            </h2>
            <p className="text-xs text-neutral-400">{error}</p>
          </div>
        ) : !hasAnyContent ? (
          <div className="rounded-xl bg-[#181818] border border-white/10 p-10 text-center max-w-md mx-auto mt-12">
            <ListMusic className="w-9 h-9 text-neutral-400 mx-auto mb-3" />
            <h2 className="text-base font-bold text-white mb-1">
              Nothing matches your view yet
            </h2>
            <p className="text-xs text-neutral-400">
              Try clearing your search filter or upload new music to populate your home shelves.
            </p>
          </div>
        ) : (
          <div className="space-y-8">
            {/* Quick Access 2x3 Grid */}
            <section>
              <h1 className="text-2xl font-bold tracking-tight text-white mb-4">
                Good evening
              </h1>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {quickAccessItems.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() =>
                      onSelectCard(item.title, item.subtitle, item.gradient)
                    }
                    className="h-14 rounded-md bg-white/10 hover:bg-white/20 flex items-center gap-3 pr-3 overflow-hidden group transition-colors cursor-pointer text-left"
                  >
                    <div
                      className={`w-14 h-14 shrink-0 bg-gradient-to-br ${item.gradient} flex items-center justify-center`}
                    >
                      {item.kind === 'artist' ? (
                        <Mic2 className="w-5 h-5 text-white" />
                      ) : item.kind === 'album' ? (
                        <Disc3 className="w-5 h-5 text-white" />
                      ) : (
                        <ListMusic className="w-5 h-5 text-white" />
                      )}
                    </div>
                    <span className="text-sm font-semibold text-white truncate flex-1">
                      {item.title}
                    </span>
                    <span className="w-8 h-8 rounded-full bg-[#1DB954] text-black flex items-center justify-center opacity-0 group-hover:opacity-100 translate-y-1 group-hover:translate-y-0 transition-all shadow-lg">
                      <Play className="w-4 h-4 fill-black ml-0.5" />
                    </span>
                  </button>
                ))}
              </div>
            </section>

            {/* Circular Artists Shelf */}
            {filteredArtists.length > 0 && (
              <section>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-lg font-bold text-white tracking-tight">
                    Popular Artists
                  </h2>
                </div>
                <div className="flex gap-4 overflow-x-auto dark-scrollbar pb-2">
                  {filteredArtists.map((artist, idx) => {
                    const gradient =
                      CARD_GRADIENTS[(idx + 2) % CARD_GRADIENTS.length];
                    return (
                      <button
                        key={artist.id}
                        type="button"
                        onClick={() =>
                          onSelectCard(artist.name, artist.bio || 'Artist', gradient)
                        }
                        className="w-40 shrink-0 p-3 rounded-lg bg-[#181818]/70 hover:bg-[#242424] transition-colors text-left group cursor-pointer"
                      >
                        <div className="relative mb-3">
                          <div
                            className={`w-full aspect-square rounded-full bg-gradient-to-br ${gradient} flex items-center justify-center shadow-lg`}
                          >
                            <Mic2 className="w-10 h-10 text-white/90" />
                          </div>
                          <span className="w-10 h-10 rounded-full bg-[#1DB954] text-black flex items-center justify-center absolute right-1 bottom-1 opacity-0 group-hover:opacity-100 translate-y-2 group-hover:translate-y-0 transition-all shadow-xl">
                            <Play className="w-4 h-4 fill-black ml-0.5" />
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-white truncate">
                          {artist.name}
                        </p>
                        <p className="text-xs text-neutral-400 mt-0.5">Artist</p>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Square Albums & Playlists Shelf */}
            {(filteredAlbums.length > 0 || filteredPlaylists.length > 0) && (
              <section>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-lg font-bold text-white tracking-tight">
                    Albums &amp; Playlists
                  </h2>
                </div>
                <div className="flex gap-4 overflow-x-auto dark-scrollbar pb-2">
                  {filteredPlaylists.map((playlist, idx) => {
                    const gradient = CARD_GRADIENTS[idx % CARD_GRADIENTS.length];
                    return (
                      <button
                        key={`shelf-pl-${playlist.id}`}
                        type="button"
                        onClick={() =>
                          onSelectCard(
                            playlist.title,
                            playlist.description || 'Playlist',
                            gradient
                          )
                        }
                        className="w-44 shrink-0 p-3 rounded-lg bg-[#181818]/70 hover:bg-[#242424] transition-colors text-left group cursor-pointer"
                      >
                        <div className="relative mb-3">
                          <div
                            className={`w-full aspect-square rounded-md bg-gradient-to-br ${gradient} flex items-center justify-center shadow-lg`}
                          >
                            <ListMusic className="w-10 h-10 text-white/90" />
                          </div>
                          <span className="w-10 h-10 rounded-full bg-[#1DB954] text-black flex items-center justify-center absolute right-2 bottom-2 opacity-0 group-hover:opacity-100 translate-y-2 group-hover:translate-y-0 transition-all shadow-xl">
                            <Play className="w-4 h-4 fill-black ml-0.5" />
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-white truncate">
                          {playlist.title}
                        </p>
                        <p className="text-xs text-neutral-400 truncate mt-0.5">
                          {playlist.description || 'Playlist'}
                        </p>
                      </button>
                    );
                  })}

                  {filteredAlbums.map((album, idx) => {
                    const gradient =
                      CARD_GRADIENTS[(idx + 1) % CARD_GRADIENTS.length];
                    return (
                      <button
                        key={`shelf-al-${album.id}`}
                        type="button"
                        onClick={() =>
                          onSelectCard(
                            album.title,
                            `${album.artist_name || 'Artist'}${
                              album.release_year ? ` • ${album.release_year}` : ''
                            }`,
                            gradient
                          )
                        }
                        className="w-44 shrink-0 p-3 rounded-lg bg-[#181818]/70 hover:bg-[#242424] transition-colors text-left group cursor-pointer"
                      >
                        <div className="relative mb-3">
                          <div
                            className={`w-full aspect-square rounded-md bg-gradient-to-br ${gradient} flex items-center justify-center shadow-lg`}
                          >
                            <Disc3 className="w-10 h-10 text-white/90" />
                          </div>
                          <span className="w-10 h-10 rounded-full bg-[#1DB954] text-black flex items-center justify-center absolute right-2 bottom-2 opacity-0 group-hover:opacity-100 translate-y-2 group-hover:translate-y-0 transition-all shadow-xl">
                            <Play className="w-4 h-4 fill-black ml-0.5" />
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-white truncate">
                          {album.title}
                        </p>
                        <p className="text-xs text-neutral-400 truncate mt-0.5">
                          {album.artist_name || 'Album'}
                          {album.release_year ? ` • ${album.release_year}` : ''}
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
