import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  BadgeCheck,
  CheckCircle2,
  Disc3,
  ExternalLink,
  Heart,
  Loader2,
  Mic2,
  MoreHorizontal,
  Play,
  Radio,
  Share2,
  Shuffle,
  X,
} from 'lucide-react';
import { resolveMediaUrl } from '../api/client';
import { usePlayer } from '../context/PlayerContext';
import type { Album, RouteView, SpotifyArtistItem, Track } from '../types/music';
import { isArtistFollowed, toggleFollowArtist } from '../utils/followStore';
import { ClickableArtists } from './ClickableArtists';

export interface UnifiedArtistRelease {
  key: string;
  title: string;
  cover_url: string;
  release_year: number | null;
  album_group: 'album' | 'single';
  release_label?: 'Album' | 'EP' | 'Single';
  local_id?: number;
  spotify_id?: string;
}

interface ArtistProfileSectionProps {
  artistKey: string;
  name: string;
  avatarUrl: string;
  bio: string;
  wikipediaUrl?: string;
  releaseCount?: number;
  debutYear?: number | null;
  followers: number;
  monthlyListeners?: string | null;
  genres: string[];
  localArtistId?: number;
  spotifyArtistId?: string;
  tracks: Track[];
  releases: UnifiedArtistRelease[];
  relatedArtists: SpotifyArtistItem[];
  ambientColor: string;
  loadingTrackKey?: string | null;
  onPlayTrackRow: (track: Track, index: number) => void;
  onPlayAll: (shuffleStart?: boolean) => void;
  onToggleLike?: (track: Track) => void;
  onOpenContextMenu?: (track: Track, x: number, y: number) => void;
  onNavigate: (view: RouteView) => void;
  onShowToast: (msg: string) => void;
}

type DiscographyFilter = 'popular' | 'album' | 'single';

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function formatArtistStatsLine(
  followers: number,
  monthlyListeners?: string | null
): string {
  const parts: string[] = [];
  if (monthlyListeners) {
    parts.push(`${monthlyListeners} monthly listeners`);
  }
  if (followers > 0) {
    parts.push(`${followers.toLocaleString()} followers`);
  }
  return parts.length > 0 ? parts.join(' • ') : 'Verified Artist on SonicStream';
}

export function ArtistProfileSection({
  artistKey,
  name,
  avatarUrl,
  bio,
  wikipediaUrl,
  releaseCount,
  debutYear,
  followers,
  monthlyListeners,
  genres,
  localArtistId,
  spotifyArtistId,
  tracks,
  releases,
  relatedArtists,
  ambientColor,
  loadingTrackKey,
  onPlayTrackRow,
  onPlayAll,
  onToggleLike,
  onOpenContextMenu,
  onNavigate,
  onShowToast,
}: ArtistProfileSectionProps) {
  const { currentTrack, isPlaying, isShuffle, toggleShuffle, loadingSpotifyId } =
    usePlayer();

  const [followed, setFollowed] = useState<boolean>(() => isArtistFollowed(artistKey));
  const [showAllPopular, setShowAllPopular] = useState(false);
  const [discoFilter, setDiscoFilter] = useState<DiscographyFilter>('popular');
  const [showAllDisco, setShowAllDisco] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [aboutModalOpen, setAboutModalOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setFollowed(isArtistFollowed(artistKey));
    setShowAllPopular(false);
    setDiscoFilter('popular');
    setShowAllDisco(false);
    setMenuOpen(false);
    setAboutModalOpen(false);
  }, [artistKey]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, []);

  const visibleTracks = useMemo(() => {
    const maxCount = showAllPopular ? 10 : 5;
    return tracks.slice(0, maxCount);
  }, [tracks, showAllPopular]);

  const filteredReleases = useMemo(() => {
    if (discoFilter === 'album') {
      return releases.filter((r) => r.album_group !== 'single');
    }
    if (discoFilter === 'single') {
      return releases.filter((r) => r.album_group === 'single');
    }
    return [...releases].sort((a, b) => (b.release_year || 0) - (a.release_year || 0));
  }, [releases, discoFilter]);

  const visibleReleases = useMemo(() => {
    return showAllDisco ? filteredReleases : filteredReleases.slice(0, 6);
  }, [filteredReleases, showAllDisco]);

  const handleToggleFollow = () => {
    const next = toggleFollowArtist({
      key: artistKey,
      name,
      avatar_url: avatarUrl,
      local_id: localArtistId,
      spotify_id: spotifyArtistId,
    });
    setFollowed(next);
    onShowToast(next ? `Following ${name}` : `Unfollowed ${name}`);
  };

  const handleShare = () => {
    const url = spotifyArtistId
      ? `https://open.spotify.com/artist/${spotifyArtistId}`
      : window.location.href;
    navigator.clipboard?.writeText(url).catch(() => {});
    setMenuOpen(false);
    onShowToast(`Copied link to ${name}`);
  };

  const handleArtistRadio = () => {
    setMenuOpen(false);
    if (!isShuffle) toggleShuffle();
    onPlayAll(true);
    onShowToast(`Starting ${name} Radio`);
  };

  const resolvedAvatar = resolveMediaUrl(avatarUrl);
  const totalReleases = releaseCount ?? releases.length;
  const computedDebut = useMemo(() => {
    if (debutYear) return debutYear;
    const yrs = releases
      .map((r) => r.release_year)
      .filter((y): y is number => typeof y === 'number' && y > 1900);
    return yrs.length > 0 ? Math.min(...yrs) : null;
  }, [debutYear, releases]);

  return (
    <div className="min-h-full pb-12">
      {/* Full-Width Spotify Artist Banner Header */}
      <div
        className="relative px-6 pt-12 pb-7 overflow-hidden"
        style={{
          background: `linear-gradient(180deg, ${ambientColor}75 0%, ${ambientColor}28 65%, #121212 100%)`,
        }}
      >
        {resolvedAvatar && (
          <div
            className="absolute inset-0 opacity-20 blur-2xl scale-110 pointer-events-none bg-cover bg-center"
            style={{ backgroundImage: `url("${resolvedAvatar}")` }}
          />
        )}

        <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-end gap-6">
          <div className="w-40 h-40 sm:w-48 sm:h-48 rounded-full overflow-hidden bg-[#282828] shadow-[0_12px_36px_rgba(0,0,0,0.65)] shrink-0 flex items-center justify-center">
            {resolvedAvatar ? (
              <img
                src={resolvedAvatar}
                alt={name}
                className="w-full h-full object-cover"
              />
            ) : (
              <Mic2 className="w-16 h-16 text-white/75" />
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
              <BadgeCheck className="w-5 h-5 text-[#3d91f4] fill-[#3d91f4] stroke-black" />
              <span>Verified by Spotify</span>
            </div>

            <h1 className="text-4xl sm:text-6xl font-black text-white tracking-tight truncate">
              {name}
            </h1>

            <p className="text-sm font-medium text-white/90 pt-1">
              {formatArtistStatsLine(followers, monthlyListeners)}
            </p>
          </div>
        </div>
      </div>

      {/* Artist Action Bar */}
      <div className="px-6 py-5 flex items-center gap-4 flex-wrap">
        {tracks.length > 0 && (
          <button
            type="button"
            onClick={() => onPlayAll(false)}
            title={`Play ${name}`}
            className="w-14 h-14 rounded-full text-black flex items-center justify-center hover:scale-105 transition-transform shadow-xl cursor-pointer"
            style={{ backgroundColor: 'var(--accent-color)' }}
          >
            <Play className="w-6 h-6 fill-black ml-0.5" />
          </button>
        )}

        <button
          type="button"
          onClick={toggleShuffle}
          title="Shuffle"
          className={`w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center transition-colors cursor-pointer ${
            isShuffle ? 'text-[#1DB954]' : 'text-neutral-300 hover:text-white'
          }`}
        >
          <Shuffle className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={handleToggleFollow}
          className={`h-8 px-4 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
            followed
              ? 'border-white text-white bg-white/10 hover:bg-white/15'
              : 'border-neutral-500 hover:border-white text-white'
          }`}
        >
          {followed ? 'Following' : 'Follow'}
        </button>

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            title={`More options for ${name}`}
            className="w-9 h-9 rounded-full hover:bg-white/10 text-neutral-300 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>

          {menuOpen && (
            <div className="absolute left-0 mt-2 w-52 rounded-md bg-[#282828] shadow-2xl py-1.5 z-40">
              <button
                type="button"
                onClick={handleArtistRadio}
                className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-neutral-100 hover:bg-white/10 flex items-center gap-2.5 cursor-pointer"
              >
                <Radio className="w-4 h-4 text-neutral-300" />
                <span>Go to artist radio</span>
              </button>
              <button
                type="button"
                onClick={handleShare}
                className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-neutral-100 hover:bg-white/10 flex items-center gap-2.5 cursor-pointer"
              >
                <Share2 className="w-4 h-4 text-neutral-300" />
                <span>Share</span>
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="px-6 space-y-10">
        {/* Popular Section (Top 5 with See more / Show less up to 10) */}
        {tracks.length > 0 && (
          <section>
            <h2 className="text-2xl font-bold text-white mb-4">Popular</h2>
            <div className="space-y-0.5 max-w-4xl">
              {visibleTracks.map((track, idx) => {
                const spId = track.spotify_id || '';
                const isRowLoading =
                  (Boolean(spId) &&
                    (loadingSpotifyId === spId || loadingTrackKey === spId)) ||
                  loadingTrackKey === String(track.id);
                const isActive =
                  (track.id > 0 && currentTrack?.id === track.id) ||
                  (Boolean(spId) && currentTrack?.spotify_id === spId);
                const isCached = Boolean(
                  track.is_cached || (track.id > 0 && track.file_url)
                );

                return (
                  <div
                    key={`${track.id}-${spId || idx}`}
                    onContextMenu={(e) => {
                      if (track.id > 0 && onOpenContextMenu) {
                        e.preventDefault();
                        onOpenContextMenu(track, e.clientX, e.clientY);
                      }
                    }}
                    className="grid grid-cols-[28px_1fr_auto] gap-3.5 px-3 py-2 rounded-md hover:bg-white/[0.08] items-center group transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onPlayTrackRow(track, idx)}
                      className="text-center text-xs font-mono text-neutral-400 flex items-center justify-center cursor-pointer"
                    >
                      {isRowLoading ? (
                        <Loader2
                          className="w-4 h-4 animate-spin"
                          style={{ color: 'var(--accent-color)' }}
                        />
                      ) : isActive && isPlaying ? (
                        <AudioLines
                          className="w-4 h-4 animate-pulse"
                          style={{ color: 'var(--accent-color)' }}
                        />
                      ) : (
                        <>
                          <span
                            className="group-hover:hidden"
                            style={{
                              color: isActive ? 'var(--accent-color)' : undefined,
                            }}
                          >
                            {idx + 1}
                          </span>
                          <Play className="w-3.5 h-3.5 text-white fill-white hidden group-hover:block" />
                        </>
                      )}
                    </button>

                    <div className="min-w-0 flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => onPlayTrackRow(track, idx)}
                        className="w-10 h-10 rounded overflow-hidden bg-[#282828] shrink-0 flex items-center justify-center cursor-pointer"
                      >
                        {track.cover_url ? (
                          <img
                            src={resolveMediaUrl(track.cover_url)}
                            alt={track.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Disc3 className="w-4 h-4 text-neutral-500" />
                        )}
                      </button>
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => onPlayTrackRow(track, idx)}
                          className="block max-w-full text-left cursor-pointer"
                        >
                          <p
                            className="text-sm font-medium truncate"
                            style={{
                              color: isActive ? 'var(--accent-color)' : '#ffffff',
                            }}
                          >
                            {track.title}
                          </p>
                        </button>
                        <div className="flex items-center gap-1.5 text-xs text-neutral-400 truncate">
                          {isCached && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#1DB954] shrink-0" />
                          )}
                          {isRowLoading ? (
                            <span style={{ color: 'var(--accent-color)' }}>
                              Loading full track...
                            </span>
                          ) : (
                            <ClickableArtists
                              artistText={track.artist_name || name}
                              artistId={track.artist_id}
                              onNavigate={onNavigate}
                              className="truncate"
                            />
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-4">
                      {track.play_count > 0 ? (
                        <span
                          className="hidden sm:inline-block text-xs font-mono text-neutral-400 tabular-nums"
                          title={`${track.play_count.toLocaleString()} local plays`}
                        >
                          {track.play_count.toLocaleString()} plays
                        </span>
                      ) : track.popularity && track.popularity > 0 ? (
                        <div
                          className="hidden sm:flex items-center gap-1.5"
                          title={`Spotify Popularity: ${track.popularity}/100`}
                        >
                          <div className="w-12 h-1.5 rounded-full bg-white/15 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-white/70"
                              style={{ width: `${Math.min(100, track.popularity)}%` }}
                            />
                          </div>
                          <span className="text-[11px] font-mono text-neutral-400 tabular-nums w-6 text-right">
                            {track.popularity}
                          </span>
                        </div>
                      ) : null}

                      {onToggleLike && (
                        <button
                          type="button"
                          onClick={() => onToggleLike(track)}
                          title={track.is_liked ? 'Unlike' : 'Like'}
                          className={`p-1 transition-opacity cursor-pointer ${
                            track.is_liked
                              ? 'opacity-100 text-[#1DB954]'
                              : 'opacity-0 group-hover:opacity-100 text-neutral-400 hover:text-white'
                          }`}
                        >
                          <Heart
                            className={`w-4 h-4 ${
                              track.is_liked ? 'fill-[#1DB954] text-[#1DB954]' : ''
                            }`}
                          />
                        </button>
                      )}

                      <span className="text-xs font-mono text-neutral-400 tabular-nums w-10 text-right">
                        {formatDuration(track.duration_sec)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {tracks.length > 5 && (
              <button
                type="button"
                onClick={() => setShowAllPopular((prev) => !prev)}
                className="mt-3 px-3 py-1 text-xs font-bold text-neutral-400 hover:text-white transition-colors cursor-pointer"
              >
                {showAllPopular ? 'Show less' : 'See more'}
              </button>
            )}
          </section>
        )}

        {/* Compact Discography with Filter Pills & Show all */}
        {releases.length > 0 && (
          <section>
            <div className="flex items-center justify-between gap-4 mb-3">
              <h2 className="text-2xl font-bold text-white">Discography</h2>
              {filteredReleases.length > 6 && (
                <button
                  type="button"
                  onClick={() => setShowAllDisco((prev) => !prev)}
                  className="text-xs font-bold text-neutral-400 hover:text-white hover:underline cursor-pointer"
                >
                  {showAllDisco
                    ? 'Show less'
                    : `Show all (${filteredReleases.length})`}
                </button>
              )}
            </div>

            {/* Filter Pills */}
            <div className="flex items-center gap-2 mb-4 flex-wrap">
              {(
                [
                  { id: 'popular', label: 'Popular releases' },
                  { id: 'album', label: 'Albums' },
                  { id: 'single', label: 'Singles and EPs' },
                ] as const
              ).map((pill) => {
                const active = discoFilter === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => {
                      setDiscoFilter(pill.id);
                      setShowAllDisco(false);
                    }}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-white text-black'
                        : 'bg-[#232323] text-white hover:bg-[#2e2e2e]'
                    }`}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
              {visibleReleases.map((rel) => {
                const label =
                  rel.release_label ||
                  (rel.album_group === 'single' ? 'Single' : 'Album');
                return (
                  <button
                    key={rel.key}
                    type="button"
                    onClick={() => {
                      if (rel.local_id && rel.local_id > 0) {
                        onNavigate({ type: 'album', id: rel.local_id });
                      } else if (rel.spotify_id) {
                        onNavigate({ type: 'spotify-album', spotifyId: rel.spotify_id });
                      }
                    }}
                    className="p-3 rounded-md bg-transparent hover:bg-[#1f1f1f] text-left transition-colors group cursor-pointer"
                  >
                    <div className="relative mb-3">
                      <div className="w-full aspect-square rounded-md overflow-hidden bg-[#282828] shadow-[0_8px_24px_rgba(0,0,0,0.5)] flex items-center justify-center">
                        {rel.cover_url ? (
                          <img
                            src={resolveMediaUrl(rel.cover_url)}
                            alt={rel.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : (
                          <Disc3 className="w-10 h-10 text-neutral-500" />
                        )}
                      </div>
                      <span
                        className="w-10 h-10 rounded-full text-black flex items-center justify-center absolute right-2 bottom-2 opacity-0 group-hover:opacity-100 translate-y-2 group-hover:translate-y-0 transition-all shadow-xl"
                        style={{ backgroundColor: 'var(--accent-color)' }}
                      >
                        <Play className="w-4 h-4 fill-black ml-0.5" />
                      </span>
                    </div>
                    <p className="text-sm font-bold text-white truncate">{rel.title}</p>
                    <p className="text-xs text-[#a7a7a7] mt-1">
                      {rel.release_year ? `${rel.release_year} • ` : ''}
                      {label}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Fans Also Like */}
        {relatedArtists.length > 0 && (
          <section>
            <h2 className="text-2xl font-bold text-white mb-3">Fans also like</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
              {relatedArtists.slice(0, 6).map((ra) => (
                <button
                  key={ra.spotify_id || ra.local_id || ra.name}
                  type="button"
                  onClick={() => {
                    if (ra.local_id && ra.local_id > 0) {
                      onNavigate({ type: 'artist', id: ra.local_id });
                    } else if (ra.spotify_id) {
                      onNavigate({ type: 'spotify-artist', spotifyId: ra.spotify_id });
                    }
                  }}
                  className="p-3 rounded-md bg-transparent hover:bg-[#1f1f1f] text-left transition-colors group cursor-pointer"
                >
                  <div className="w-full aspect-square rounded-full overflow-hidden bg-[#282828] mb-3 shadow-[0_8px_24px_rgba(0,0,0,0.5)] flex items-center justify-center">
                    {ra.avatar_url ? (
                      <img
                        src={resolveMediaUrl(ra.avatar_url)}
                        alt={ra.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <Mic2 className="w-10 h-10 text-neutral-500" />
                    )}
                  </div>
                  <p className="text-sm font-bold text-white truncate">{ra.name}</p>
                  <p className="text-xs text-[#a7a7a7] mt-1">Artist</p>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Clickable Spotify-Style About Card */}
        <section>
          <h2 className="text-2xl font-bold text-white mb-3">About</h2>
          <button
            type="button"
            onClick={() => setAboutModalOpen(true)}
            className="relative w-full text-left rounded-xl overflow-hidden bg-[#181818] hover:scale-[1.006] transition-transform max-w-3xl min-h-[260px] flex flex-col justify-end p-6 shadow-xl cursor-pointer group"
          >
            {resolvedAvatar && (
              <>
                <img
                  src={resolvedAvatar}
                  alt={name}
                  className="absolute inset-0 w-full h-full object-cover opacity-45 group-hover:opacity-55 transition-opacity pointer-events-none"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/55 to-black/15 pointer-events-none" />
              </>
            )}

            <div className="relative z-10 space-y-2">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                {monthlyListeners && (
                  <p className="text-lg font-extrabold text-white">
                    {monthlyListeners} monthly listeners
                  </p>
                )}
                {followers > 0 && (
                  <p className="text-sm font-semibold text-neutral-200">
                    {followers.toLocaleString()} followers
                  </p>
                )}
              </div>

              <p className="text-sm text-neutral-200 leading-relaxed max-w-2xl line-clamp-3">
                {bio || `${name} official catalog and discography on SonicStream.`}
              </p>
            </div>
          </button>
        </section>
      </div>

      {/* Spotify-Style Artist About Modal */}
      {aboutModalOpen && (
        <div
          onClick={() => setAboutModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[88vh] overflow-y-auto dark-scrollbar rounded-2xl bg-[#181818] shadow-2xl relative"
          >
            <button
              type="button"
              onClick={() => setAboutModalOpen(false)}
              title="Close"
              className="w-9 h-9 rounded-full bg-black/60 hover:bg-black/85 text-white flex items-center justify-center absolute right-4 top-4 z-20 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="relative h-64 bg-[#282828] overflow-hidden">
              {resolvedAvatar && (
                <img
                  src={resolvedAvatar}
                  alt={name}
                  className="w-full h-full object-cover"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#181818] via-black/30 to-transparent" />
              <div className="absolute bottom-4 left-6 right-6">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-white mb-1">
                  <BadgeCheck className="w-4 h-4 text-[#3d91f4] fill-[#3d91f4] stroke-black" />
                  <span>Verified by Spotify</span>
                </div>
                <h2 className="text-3xl font-black text-white">{name}</h2>
              </div>
            </div>

            <div className="p-6 grid grid-cols-1 md:grid-cols-[200px_1fr] gap-6">
              <div className="space-y-4">
                {monthlyListeners && (
                  <div>
                    <p className="text-2xl font-black text-white">{monthlyListeners}</p>
                    <p className="text-xs text-neutral-400">Monthly Listeners</p>
                  </div>
                )}

                {followers > 0 && (
                  <div>
                    <p className="text-2xl font-black text-white">
                      {followers.toLocaleString()}
                    </p>
                    <p className="text-xs text-neutral-400">Followers</p>
                  </div>
                )}

                {genres.length > 0 && (
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-neutral-400 mb-1.5">
                      Genres
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {genres.slice(0, 6).map((g) => (
                        <span
                          key={g}
                          className="px-2.5 py-0.5 rounded-full bg-white/10 text-[11px] font-semibold text-white capitalize"
                        >
                          {g}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="pt-2 border-t border-white/10 space-y-1 text-xs text-neutral-300">
                  <p className="font-bold text-white">Artist details</p>
                  <p>Verified by Spotify</p>
                  {totalReleases > 0 && (
                    <p>
                      {totalReleases} release{totalReleases === 1 ? '' : 's'}
                      {computedDebut ? ` since ${computedDebut}` : ''}
                    </p>
                  )}
                </div>

                {wikipediaUrl && (
                  <a
                    href={wikipediaUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1DB954] hover:underline"
                  >
                    <span>Read on Wikipedia</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>

              <div>
                <p className="text-sm text-neutral-200 leading-relaxed whitespace-pre-line">
                  {bio || `${name} official catalog and discography on SonicStream.`}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function mapLocalAlbumsToReleases(albums: Album[]): UnifiedArtistRelease[] {
  return albums.map((al, idx) => ({
    key: `rel-${al.id}-${al.spotify_id || idx}`,
    title: al.title,
    cover_url: al.cover_url,
    release_year: al.release_year,
    album_group: al.album_group === 'single' ? 'single' : 'album',
    release_label:
      al.release_label || (al.album_group === 'single' ? 'Single' : 'Album'),
    local_id: al.id > 0 ? al.id : undefined,
    spotify_id: al.spotify_id,
  }));
}
