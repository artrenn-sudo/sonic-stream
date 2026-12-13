import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  Disc3,
  Home,
  ListMusic,
  LogIn,
  LogOut,
  Mic2,
  Play,
  Plus,
  Search,
  User as UserIcon,
  X,
} from 'lucide-react';
import { api, resolveMediaUrl } from '../api/client';
import type {
  RouteView,
  SearchResponse,
  SpotifySearchResponse,
  SpotifyTrackItem,
  Track,
  User,
} from '../types/music';

interface TopBarProps {
  user: User | null;
  searchQuery: string;
  searchInputRef?: RefObject<HTMLInputElement | null>;
  canGoBack: boolean;
  canGoForward: boolean;
  onBack: () => void;
  onForward: () => void;
  onSearchChange: (value: string) => void;
  onSearchSubmit: (query: string) => void;
  onHomeClick: () => void;
  onUploadClick: () => void;
  onOpenProfile: () => void;
  onOpenAuth: () => void;
  onLogout: () => void;
  onNavigate: (view: RouteView) => void;
  onSelectTrack: (track: Track) => void;
  onSelectSpotifyTrack: (item: SpotifyTrackItem) => void;
}

export function TopBar({
  user,
  searchQuery,
  searchInputRef,
  canGoBack,
  canGoForward,
  onBack,
  onForward,
  onSearchChange,
  onSearchSubmit,
  onHomeClick,
  onUploadClick,
  onOpenProfile,
  onOpenAuth,
  onLogout,
  onNavigate,
  onSelectTrack,
  onSelectSpotifyTrack,
}: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<SearchResponse>({
    tracks: [],
    artists: [],
    albums: [],
    playlists: [],
  });
  const [spotifySuggestions, setSpotifySuggestions] = useState<SpotifySearchResponse>({
    configured: false,
    artists: [],
    albums: [],
    tracks: [],
  });

  const menuRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    window.addEventListener('mousedown', handleClickOutside);
    return () => window.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSuggestions({ tracks: [], artists: [], albums: [], playlists: [] });
      setSpotifySuggestions({ configured: false, artists: [], albums: [], tracks: [] });
      return;
    }

    const timer = window.setTimeout(() => {
      api
        .search(trimmed)
        .then((res) => setSuggestions(res))
        .catch(() =>
          setSuggestions({ tracks: [], artists: [], albums: [], playlists: [] })
        );

      api
        .spotifySearch(trimmed, 4)
        .then((res) => setSpotifySuggestions(res))
        .catch(() =>
          setSpotifySuggestions({ configured: false, artists: [], albums: [], tracks: [] })
        );
    }, 250);

    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const hasCustomAvatar =
    Boolean(user?.avatar_url) && !user?.avatar_url.startsWith('preset:');
  const initial = (user?.display_name || user?.username || 'G').slice(0, 1).toUpperCase();

  const topTracks = suggestions.tracks.slice(0, 3);
  const topArtists = suggestions.artists.slice(0, 2);
  const topCollections = [
    ...suggestions.albums.map((a) => ({
      key: `al-${a.id}`,
      title: a.title,
      subtitle: `Album • ${a.artist_name || 'Artist'}`,
      route: { type: 'album', id: a.id } as RouteView,
      kind: 'album' as const,
    })),
    ...suggestions.playlists.map((p) => ({
      key: `pl-${p.id}`,
      title: p.title,
      subtitle: `Playlist • ${p.owner_name || 'Listener'}`,
      route: { type: 'playlist', id: p.id } as RouteView,
      kind: 'playlist' as const,
    })),
  ].slice(0, 2);

  const topSpotifyArtists = spotifySuggestions.artists.slice(0, 2);
  const topSpotifyTracks = spotifySuggestions.tracks.slice(0, 3);
  const topSpotifyAlbums = spotifySuggestions.albums.slice(0, 2);

  const hasSuggestions =
    topTracks.length > 0 ||
    topArtists.length > 0 ||
    topCollections.length > 0 ||
    topSpotifyArtists.length > 0 ||
    topSpotifyTracks.length > 0 ||
    topSpotifyAlbums.length > 0;

  return (
    <header className="h-14 shrink-0 px-3 flex items-center justify-between gap-4 bg-transparent select-none relative z-30">
      {/* Left: Navigation arrows */}
      <div className="flex items-center gap-2 min-w-[120px]">
        <button
          type="button"
          onClick={onBack}
          disabled={!canGoBack}
          title="Back"
          className={`w-8 h-8 rounded-full bg-[#10141F]/80 border border-white/[0.07] flex items-center justify-center transition-colors ${
            canGoBack
              ? 'text-neutral-200 hover:bg-[#192033] hover:text-white cursor-pointer'
              : 'text-neutral-600 cursor-not-allowed'
          }`}
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={onForward}
          disabled={!canGoForward}
          title="Forward"
          className={`w-8 h-8 rounded-full bg-[#10141F]/80 border border-white/[0.07] flex items-center justify-center transition-colors ${
            canGoForward
              ? 'text-neutral-200 hover:bg-[#192033] hover:text-white cursor-pointer'
              : 'text-neutral-600 cursor-not-allowed'
          }`}
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {/* Center: Home + Search Pill + Autocomplete */}
      <div className="flex items-center gap-2.5 flex-1 max-w-xl justify-center">
        <button
          type="button"
          onClick={onHomeClick}
          title="Home"
          className="w-10 h-10 shrink-0 rounded-full bg-[#10141F]/80 hover:bg-[#192033] border border-white/[0.07] hover:scale-105 text-white flex items-center justify-center transition-all cursor-pointer"
        >
          <Home className="w-5 h-5" />
        </button>

        <div className="relative flex-1 max-w-md group" ref={searchRef}>
          <Search className="w-4 h-4 text-neutral-400 group-focus-within:text-white absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onFocus={() => {
              if (searchQuery.trim()) setDropdownOpen(true);
            }}
            onChange={(e) => {
              onSearchChange(e.target.value);
              setDropdownOpen(Boolean(e.target.value.trim()));
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setDropdownOpen(false);
              } else if (e.key === 'Enter') {
                setDropdownOpen(false);
                onSearchSubmit(searchQuery.trim());
              }
            }}
            placeholder="What do you want to play?"
            className="w-full h-10 pl-10 pr-9 rounded-full bg-[#10141F]/85 hover:bg-[#161D2E] focus:bg-[#161D2E] text-sm text-white placeholder:text-neutral-400 border border-white/[0.08] focus:border-[var(--accent-color)]/60 outline-none transition-all backdrop-blur-md"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                onSearchChange('');
                setDropdownOpen(false);
              }}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          {/* Autocomplete Dropdown */}
          {dropdownOpen && searchQuery.trim() && (
            <div className="absolute left-0 right-0 mt-2 rounded-xl bg-[#242424] border border-white/10 shadow-2xl overflow-hidden z-50">
              {!hasSuggestions ? (
                <div className="px-4 py-3 text-xs text-neutral-400">
                  No quick matches for &ldquo;{searchQuery.trim()}&rdquo;
                </div>
              ) : (
                <div className="py-1.5 divide-y divide-white/5">
                  {topTracks.length > 0 && (
                    <div className="px-2 py-1">
                      <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                        Tracks
                      </p>
                      {topTracks.map((track) => (
                        <button
                          key={`dd-tr-${track.id}`}
                          type="button"
                          onClick={() => {
                            onSelectTrack(track);
                            setDropdownOpen(false);
                          }}
                          className="w-full px-2 py-1.5 rounded-md hover:bg-white/10 flex items-center gap-2.5 text-left cursor-pointer"
                        >
                          <div className="w-8 h-8 rounded bg-[#181818] flex items-center justify-center shrink-0">
                            <Play className="w-3.5 h-3.5 text-white fill-white" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-white truncate">
                              {track.title}
                            </p>
                            <p className="text-[11px] text-neutral-400 truncate">
                              {track.artist_name || 'Artist'}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  {topArtists.length > 0 && (
                    <div className="px-2 py-1">
                      <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                        Artists
                      </p>
                      {topArtists.map((ar) => (
                        <button
                          key={`dd-ar-${ar.id}`}
                          type="button"
                          onClick={() => {
                            onNavigate({ type: 'artist', id: ar.id });
                            setDropdownOpen(false);
                          }}
                          className="w-full px-2 py-1.5 rounded-md hover:bg-white/10 flex items-center gap-2.5 text-left cursor-pointer"
                        >
                          <div className="w-8 h-8 rounded-full bg-fuchsia-700/40 flex items-center justify-center shrink-0">
                            <Mic2 className="w-3.5 h-3.5 text-white" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-white truncate">
                              {ar.name}
                            </p>
                            <p className="text-[11px] text-neutral-400">Artist</p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  {topCollections.length > 0 && (
                    <div className="px-2 py-1">
                      <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                        Albums &amp; Playlists
                      </p>
                      {topCollections.map((col) => (
                        <button
                          key={col.key}
                          type="button"
                          onClick={() => {
                            onNavigate(col.route);
                            setDropdownOpen(false);
                          }}
                          className="w-full px-2 py-1.5 rounded-md hover:bg-white/10 flex items-center gap-2.5 text-left cursor-pointer"
                        >
                          <div className="w-8 h-8 rounded bg-indigo-700/40 flex items-center justify-center shrink-0">
                            {col.kind === 'album' ? (
                              <Disc3 className="w-3.5 h-3.5 text-white" />
                            ) : (
                              <ListMusic className="w-3.5 h-3.5 text-white" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-white truncate">
                              {col.title}
                            </p>
                            <p className="text-[11px] text-neutral-400 truncate">
                              {col.subtitle}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  {(topSpotifyArtists.length > 0 ||
                    topSpotifyTracks.length > 0 ||
                    topSpotifyAlbums.length > 0) && (
                    <div className="px-2 py-1">
                      <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                        Spotify Live Catalog
                      </p>
                      {topSpotifyArtists.map((ar) => (
                        <button
                          key={`dd-sp-ar-${ar.spotify_id}`}
                          type="button"
                          onClick={() => {
                            onNavigate({ type: 'spotify-artist', spotifyId: ar.spotify_id });
                            setDropdownOpen(false);
                          }}
                          className="w-full px-2 py-1.5 rounded-md hover:bg-white/10 flex items-center gap-2.5 text-left cursor-pointer"
                        >
                          <div className="w-8 h-8 rounded-full overflow-hidden bg-[#181818] flex items-center justify-center shrink-0">
                            {ar.avatar_url ? (
                              <img
                                src={ar.avatar_url}
                                alt={ar.name}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Mic2 className="w-3.5 h-3.5 text-white" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-white truncate">
                              {ar.name}
                            </p>
                            <p className="text-[11px] text-neutral-400">Artist • Discography</p>
                          </div>
                        </button>
                      ))}

                      {topSpotifyAlbums.map((al) => (
                        <button
                          key={`dd-sp-al-${al.spotify_id}`}
                          type="button"
                          onClick={() => {
                            onNavigate({ type: 'spotify-album', spotifyId: al.spotify_id });
                            setDropdownOpen(false);
                          }}
                          className="w-full px-2 py-1.5 rounded-md hover:bg-white/10 flex items-center gap-2.5 text-left cursor-pointer"
                        >
                          <div className="w-8 h-8 rounded overflow-hidden bg-[#181818] flex items-center justify-center shrink-0">
                            {al.cover_url ? (
                              <img
                                src={al.cover_url}
                                alt={al.title}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Disc3 className="w-3.5 h-3.5 text-white" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-white truncate">
                              {al.title}
                            </p>
                            <p className="text-[11px] text-neutral-400 truncate">
                              Album • {al.artist_name}
                            </p>
                          </div>
                        </button>
                      ))}

                      {topSpotifyTracks.map((tr) => (
                        <button
                          key={`dd-sp-tr-${tr.spotify_id}`}
                          type="button"
                          onClick={() => {
                            onSelectSpotifyTrack(tr);
                            setDropdownOpen(false);
                          }}
                          className="w-full px-2 py-1.5 rounded-md hover:bg-white/10 flex items-center gap-2.5 text-left cursor-pointer"
                        >
                          <div className="w-8 h-8 rounded overflow-hidden bg-[#181818] flex items-center justify-center shrink-0">
                            {tr.cover_url ? (
                              <img
                                src={tr.cover_url}
                                alt={tr.title}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Play className="w-3.5 h-3.5 text-white fill-white" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-white truncate">
                              {tr.title}
                            </p>
                            <p className="text-[11px] text-neutral-400 truncate">
                              Song • {tr.artist_name}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setDropdownOpen(false);
                  onSearchSubmit(searchQuery.trim());
                }}
                className="w-full px-4 py-2.5 bg-white/5 hover:bg-white/10 text-xs font-semibold text-left transition-colors cursor-pointer"
                style={{ color: 'var(--accent-color)' }}
              >
                See all results for &ldquo;{searchQuery.trim()}&rdquo;
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Right: Upload + Notifications + User Avatar Dropdown */}
      <div className="flex items-center gap-2.5 min-w-[160px] justify-end">
        <button
          type="button"
          onClick={onUploadClick}
          className="h-8 px-3.5 rounded-full bg-white text-black hover:bg-neutral-200 hover:scale-[1.02] text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
          <span>Upload</span>
        </button>

        <button
          type="button"
          title="Notifications"
          className="w-8 h-8 rounded-full bg-[#121212] hover:bg-[#1f1f1f] text-neutral-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <Bell className="w-4 h-4" />
        </button>

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            title={user ? user.display_name : 'Account'}
            className="w-8 h-8 rounded-full overflow-hidden text-black font-bold text-xs flex items-center justify-center ring-2 ring-black hover:scale-105 transition-transform cursor-pointer"
            style={{ backgroundColor: 'var(--accent-color)' }}
          >
            {hasCustomAvatar ? (
              <img
                src={resolveMediaUrl(user?.avatar_url)}
                alt={user?.display_name || 'User'}
                className="w-full h-full object-cover"
              />
            ) : (
              initial
            )}
          </button>

          {menuOpen && (
            <div className="absolute right-0 mt-2 w-48 rounded-lg bg-[#282828] border border-white/10 shadow-2xl py-1.5 z-50">
              {user ? (
                <>
                  <div className="px-3 py-2 border-b border-white/10">
                    <p className="text-xs font-bold text-white truncate">
                      {user.display_name}
                    </p>
                    <p className="text-[11px] text-neutral-400 truncate">
                      @{user.username}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenProfile();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-neutral-200 hover:bg-white/10 flex items-center gap-2 cursor-pointer"
                  >
                    <UserIcon className="w-3.5 h-3.5" />
                    <span>Profile</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onLogout();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-neutral-200 hover:bg-white/10 flex items-center gap-2 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Log out</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenAuth();
                  }}
                  className="w-full px-3 py-2 text-left text-xs text-neutral-200 hover:bg-white/10 flex items-center gap-2 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Log in / Register</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
