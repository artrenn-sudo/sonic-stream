import { useMemo, useState } from 'react';
import { Disc3, ListMusic, Mic2, Play, Sparkles } from 'lucide-react';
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
  'from-cyan-500/80 to-slate-900',
  'from-indigo-500/80 to-slate-950',
  'from-fuchsia-500/80 to-purple-950',
  'from-emerald-500/80 to-teal-950',
  'from-amber-500/80 to-orange-950',
  'from-rose-500/80 to-red-950',
];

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

  const spotlightItem = useMemo(() => {
    if (filteredPlaylists.length > 0) {
      const p = filteredPlaylists[0];
      return {
        badge: 'Featured Playlist',
        title: p.title,
        subtitle: p.description || `Curated by ${p.owner_name || 'SonicStream'}`,
        route: { type: 'playlist', id: p.id } as RouteView,
        kind: 'playlist' as const,
      };
    }
    if (filteredAlbums.length > 0 && activePill !== 'All') {
      const a = filteredAlbums[0];
      return {
        badge: 'Featured Album',
        title: a.title,
        subtitle: `${a.artist_name || 'Artist'}${a.release_year ? ` • ${a.release_year}` : ''}`,
        route: { type: 'album', id: a.id } as RouteView,
        kind: 'album' as const,
      };
    }
    if (filteredAlbums.length > 0) {
      const a = filteredAlbums[0];
      return {
        badge: 'Featured Album',
        title: a.title,
        subtitle: `${a.artist_name || 'Artist'}${a.release_year ? ` • ${a.release_year}` : ''}`,
        route: { type: 'album', id: a.id } as RouteView,
        kind: 'album' as const,
      };
    }
    return null;
  }, [filteredPlaylists, filteredAlbums, activePill]);

  const hasAnyContent =
    filteredPlaylists.length > 0 ||
    filteredArtists.length > 0 ||
    filteredAlbums.length > 0;

  return (
    <main className="flex-1 min-w-0 bg-[#10141F]/80 backdrop-blur-md border border-white/[0.07] rounded-2xl overflow-y-auto dark-scrollbar relative">
      <div className="bg-gradient-to-b from-cyan-950/35 via-transparent to-transparent px-6 pt-5 pb-10 min-h-full">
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
                    ? 'text-black'
                    : 'bg-white/[0.08] text-white hover:bg-white/[0.14]'
                }`}
                style={active ? { backgroundColor: 'var(--accent-color)' } : undefined}
              >
                {pill}
              </button>
            );
          })}
        </div>

        {isLoading ? (
          <div className="space-y-6 animate-pulse">
            <div className="h-44 rounded-2xl bg-white/5" />
            <div className="h-44 rounded-2xl bg-white/5" />
          </div>
        ) : error ? (
          <div className="rounded-2xl bg-[#141927]/90 border border-white/[0.08] p-8 text-center max-w-md mx-auto mt-12">
            <Sparkles className="w-8 h-8 mx-auto mb-3" style={{ color: 'var(--accent-color)' }} />
            <h2 className="text-base font-bold text-white mb-1">
              Unable to reach SonicStream server
            </h2>
            <p className="text-xs text-neutral-400">{error}</p>
          </div>
        ) : !hasAnyContent ? (
          <div className="rounded-2xl bg-[#141927]/90 border border-white/[0.08] p-10 text-center max-w-md mx-auto mt-12">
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
            {/* Featured Spotlight Banner */}
            {spotlightItem && (
              <section>
                <div className="relative overflow-hidden rounded-2xl border border-white/[0.09] bg-gradient-to-r from-[#162033]/90 via-[#121827]/90 to-[#0d111c]/90 p-6 shadow-2xl">
                  <div
                    className="absolute -right-12 -top-12 w-64 h-64 rounded-full blur-3xl opacity-25 pointer-events-none"
                    style={{ backgroundColor: 'var(--accent-color)' }}
                  />
                  <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center gap-6">
                    <div className="w-28 h-28 sm:w-32 sm:h-32 shrink-0 rounded-2xl bg-gradient-to-br from-cyan-500/80 to-slate-900 border border-white/10 shadow-xl flex items-center justify-center">
                      {spotlightItem.kind === 'album' ? (
                        <Disc3 className="w-12 h-12 text-white/90" />
                      ) : (
                        <ListMusic className="w-12 h-12 text-white/90" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <span
                        className="inline-block text-[11px] font-bold uppercase tracking-widest mb-1.5"
                        style={{ color: 'var(--accent-color)' }}
                      >
                        {spotlightItem.badge}
                      </span>
                      <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white truncate">
                        {spotlightItem.title}
                      </h1>
                      <p className="text-sm text-neutral-300 mt-1.5 line-clamp-2 max-w-xl">
                        {spotlightItem.subtitle}
                      </p>

                      <div className="mt-4 flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => onNavigate(spotlightItem.route)}
                          className="h-10 px-5 rounded-full text-xs font-bold text-black flex items-center gap-2 hover:scale-[1.03] transition-transform shadow-lg cursor-pointer"
                          style={{ backgroundColor: 'var(--accent-color)' }}
                        >
                          <Play className="w-4 h-4 fill-black" />
                          <span>Open Spotlight</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            )}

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
                        onClick={() => onNavigate({ type: 'artist', id: artist.id })}
                        className="w-40 shrink-0 p-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.05] transition-colors text-left group cursor-pointer"
                      >
                        <div className="relative mb-3">
                          <div
                            className={`w-full aspect-square rounded-full bg-gradient-to-br ${gradient} flex items-center justify-center shadow-lg`}
                          >
                            <Mic2 className="w-10 h-10 text-white/90" />
                          </div>
                          <span
                            className="w-10 h-10 rounded-full text-black flex items-center justify-center absolute right-1 bottom-1 opacity-0 group-hover:opacity-100 translate-y-2 group-hover:translate-y-0 transition-all shadow-xl"
                            style={{ backgroundColor: 'var(--accent-color)' }}
                          >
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
                  {filteredPlaylists.map((playlist) => {
                    return (
                      <button
                        key={`shelf-pl-${playlist.id}`}
                        type="button"
                        onClick={() =>
                          onNavigate({ type: 'playlist', id: playlist.id })
                        }
                        className="w-44 shrink-0 p-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.05] transition-colors text-left group cursor-pointer"
                      >
                        <div className="relative mb-3">
                          <PlaylistCover
                            coverUrl={playlist.cover_url}
                            previewCovers={playlist.preview_covers}
                            alt={playlist.title}
                            className="w-full aspect-square rounded-lg shadow-lg"
                            iconClassName="w-10 h-10 text-white/90"
                          />
                          <span
                            className="w-10 h-10 rounded-full text-black flex items-center justify-center absolute right-2 bottom-2 opacity-0 group-hover:opacity-100 translate-y-2 group-hover:translate-y-0 transition-all shadow-xl"
                            style={{ backgroundColor: 'var(--accent-color)' }}
                          >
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
                        onClick={() => onNavigate({ type: 'album', id: album.id })}
                        className="w-44 shrink-0 p-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.05] transition-colors text-left group cursor-pointer"
                      >
                        <div className="relative mb-3">
                          <div
                            className={`w-full aspect-square rounded-lg bg-gradient-to-br ${gradient} flex items-center justify-center shadow-lg`}
                          >
                            <Disc3 className="w-10 h-10 text-white/90" />
                          </div>
                          <span
                            className="w-10 h-10 rounded-full text-black flex items-center justify-center absolute right-2 bottom-2 opacity-0 group-hover:opacity-100 translate-y-2 group-hover:translate-y-0 transition-all shadow-xl"
                            style={{ backgroundColor: 'var(--accent-color)' }}
                          >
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
