import { useMemo, useState } from 'react';
import {
  Disc3,
  Heart,
  Library,
  ListMusic,
  Mic2,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
} from 'lucide-react';
import { resolveMediaUrl } from '../api/client';
import type { Album, Artist, Playlist, RouteView } from '../types/music';
import { PlaylistCover } from './PlaylistCover';

type LibraryFilter = 'All' | 'Playlists' | 'Albums' | 'Artists';

interface LeftSidebarProps {
  width: number;
  playlists: Playlist[];
  artists: Artist[];
  albums: Album[];
  onToggleCollapse: () => void;
  onCreatePlaylist: () => void;
  onNavigate: (view: RouteView) => void;
}

export function LeftSidebar({
  width,
  playlists,
  artists,
  albums,
  onToggleCollapse,
  onCreatePlaylist,
  onNavigate,
}: LeftSidebarProps) {
  const isCompact = width < 130;
  const [activeFilter, setActiveFilter] = useState<LibraryFilter>('All');
  const [quickFilterOpen, setQuickFilterOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState('');

  const libraryItems = useMemo(() => {
    const items: Array<{
      key: string;
      kind: 'Playlist' | 'Album' | 'Artist';
      id: number;
      title: string;
      subtitle: string;
      coverUrl?: string;
      gradient: string;
      isCircular?: boolean;
      route: RouteView;
      previewCovers?: string[];
    }> = [];

    if (activeFilter === 'All' || activeFilter === 'Playlists') {
      playlists.forEach((p) =>
        items.push({
          key: `playlist-${p.id}`,
          kind: 'Playlist',
          id: p.id,
          title: p.title,
          subtitle: `Playlist • ${p.owner_name || 'Demo Listener'}`,
          coverUrl: p.cover_url,
          gradient: 'from-emerald-600/80 to-neutral-900',
          route: { type: 'playlist', id: p.id },
          previewCovers: p.preview_covers,
        })
      );
    }

    if (activeFilter === 'All' || activeFilter === 'Albums') {
      albums.forEach((a) =>
        items.push({
          key: `album-${a.id}`,
          kind: 'Album',
          id: a.id,
          title: a.title,
          subtitle: `Album • ${a.artist_name || 'Artist'}`,
          coverUrl: a.cover_url,
          gradient: 'from-neutral-700 to-neutral-900',
          route: { type: 'album', id: a.id },
        })
      );
    }

    if (activeFilter === 'All' || activeFilter === 'Artists') {
      artists.forEach((ar) =>
        items.push({
          key: `artist-${ar.id}`,
          kind: 'Artist',
          id: ar.id,
          title: ar.name,
          subtitle: 'Artist',
          coverUrl: ar.avatar_url,
          gradient: 'from-neutral-700 to-neutral-900',
          isCircular: true,
          route: { type: 'artist', id: ar.id },
        })
      );
    }

    const q = quickQuery.trim().toLowerCase();
    if (!q) {
      return items;
    }
    return items.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q)
    );
  }, [activeFilter, playlists, albums, artists, quickQuery]);

  if (isCompact) {
    return (
      <aside
        style={{ width }}
        className="shrink-0 bg-[#121212] rounded-lg flex flex-col items-center py-3 gap-3 overflow-hidden select-none"
      >
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Expand Your Library"
          className="w-11 h-11 rounded-md hover:bg-[#1f1f1f] text-[#b3b3b3] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <PanelLeftOpen className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={onCreatePlaylist}
          title="Create Playlist"
          className="w-10 h-10 rounded-full bg-[#1f1f1f] hover:bg-[#2a2a2a] text-[#b3b3b3] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
        </button>

        <div className="flex-1 w-full overflow-y-auto dark-scrollbar flex flex-col items-center gap-2 px-1.5">
          <button
            type="button"
            title="Liked Songs"
            onClick={() => onNavigate({ type: 'likes' })}
            className="w-12 h-12 shrink-0 rounded-md bg-gradient-to-br from-violet-700 to-indigo-400 flex items-center justify-center hover:scale-105 transition-transform cursor-pointer"
          >
            <Heart className="w-5 h-5 text-white fill-white" />
          </button>

          {libraryItems.map((item) => (
            <button
              key={item.key}
              type="button"
              title={item.title}
              onClick={() => onNavigate(item.route)}
              className={`w-12 h-12 shrink-0 overflow-hidden bg-gradient-to-br ${item.gradient} flex items-center justify-center hover:scale-105 transition-transform cursor-pointer ${
                item.isCircular ? 'rounded-full' : 'rounded-md'
              }`}
            >
              {item.kind === 'Playlist' ? (
                <PlaylistCover
                  coverUrl={item.coverUrl}
                  previewCovers={item.previewCovers}
                  alt={item.title}
                  className="w-12 h-12 rounded-md"
                  iconClassName="w-4 h-4 text-white/90"
                />
              ) : item.coverUrl ? (
                <img
                  src={resolveMediaUrl(item.coverUrl)}
                  alt={item.title}
                  className="w-full h-full object-cover"
                />
              ) : item.kind === 'Artist' ? (
                <Mic2 className="w-4 h-4 text-white/90" />
              ) : item.kind === 'Album' ? (
                <Disc3 className="w-4 h-4 text-white/90" />
              ) : (
                <ListMusic className="w-4 h-4 text-white/90" />
              )}
            </button>
          ))}
        </div>
      </aside>
    );
  }

  return (
    <aside
      style={{ width }}
      className="shrink-0 bg-[#121212] rounded-lg flex flex-col overflow-hidden"
    >
      {/* Library Header */}
      <div className="px-4 pt-3.5 pb-2 flex items-center justify-between gap-2 select-none">
        <button
          type="button"
          onClick={onToggleCollapse}
          className="flex items-center gap-2.5 text-[#b3b3b3] hover:text-white transition-colors cursor-pointer"
        >
          <Library className="w-5 h-5" />
          <span className="font-bold text-sm tracking-tight">Your Library</span>
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onCreatePlaylist}
            title="Create playlist"
            className="w-8 h-8 rounded-full hover:bg-[#1f1f1f] text-[#b3b3b3] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Collapse Your Library"
            className="w-8 h-8 rounded-full hover:bg-[#1f1f1f] text-[#b3b3b3] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Filter Pills */}
      <div className="px-4 py-1.5 flex items-center gap-2 flex-wrap select-none">
        {(['Playlists', 'Albums', 'Artists'] as const).map((filter) => {
          const isActive = activeFilter === filter;
          return (
            <button
              key={filter}
              type="button"
              onClick={() => setActiveFilter(isActive ? 'All' : filter)}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                isActive
                  ? 'bg-white text-black'
                  : 'bg-[#232323] text-white hover:bg-[#2a2a2a]'
              }`}
            >
              {filter}
            </button>
          );
        })}
      </div>

      {/* Quick Filter Row */}
      <div className="px-4 py-1.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setQuickFilterOpen((prev) => !prev)}
          title="Filter in Your Library"
          className="w-7 h-7 rounded-full hover:bg-[#1f1f1f] text-[#b3b3b3] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <Search className="w-4 h-4" />
        </button>

        {quickFilterOpen ? (
          <input
            type="text"
            value={quickQuery}
            onChange={(e) => setQuickQuery(e.target.value)}
            placeholder="Search in Your Library"
            autoFocus
            className="flex-1 h-7 px-2.5 rounded bg-[#242424] text-xs text-white placeholder:text-neutral-400 outline-none"
          />
        ) : (
          <span className="text-[11px] text-[#b3b3b3] font-medium">Recents</span>
        )}
      </div>

      {/* Library List */}
      <div className="flex-1 overflow-y-auto dark-scrollbar px-2 pb-3 space-y-0.5">
        <button
          type="button"
          onClick={() => onNavigate({ type: 'likes' })}
          className="w-full p-2 rounded-md hover:bg-[#1f1f1f] flex items-center gap-3 text-left transition-colors cursor-pointer group"
        >
          <div className="w-12 h-12 shrink-0 rounded-md bg-gradient-to-br from-violet-700 to-indigo-400 flex items-center justify-center">
            <Heart className="w-5 h-5 text-white fill-white" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-white truncate">
              Liked Songs
            </p>
            <p className="text-xs text-[#b3b3b3] truncate">Playlist • Saved favorites</p>
          </div>
        </button>

        {libraryItems.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => onNavigate(item.route)}
            className="w-full p-2 rounded-md hover:bg-[#1f1f1f] flex items-center gap-3 text-left transition-colors cursor-pointer group"
          >
            {item.kind === 'Playlist' ? (
              <PlaylistCover
                coverUrl={item.coverUrl}
                previewCovers={item.previewCovers}
                alt={item.title}
                className="w-12 h-12 rounded-md"
              />
            ) : (
              <div
                className={`w-12 h-12 shrink-0 overflow-hidden bg-gradient-to-br ${item.gradient} flex items-center justify-center ${
                  item.isCircular ? 'rounded-full' : 'rounded-md'
                }`}
              >
                {item.coverUrl ? (
                  <img
                    src={resolveMediaUrl(item.coverUrl)}
                    alt={item.title}
                    className="w-full h-full object-cover"
                  />
                ) : item.kind === 'Artist' ? (
                  <Mic2 className="w-5 h-5 text-white/90" />
                ) : (
                  <Disc3 className="w-5 h-5 text-white/90" />
                )}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-white truncate">
                {item.title}
              </p>
              <p className="text-xs text-[#b3b3b3] truncate">{item.subtitle}</p>
            </div>
          </button>
        ))}
      </div>
    </aside>
  );
}
