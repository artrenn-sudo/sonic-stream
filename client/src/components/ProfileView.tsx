import { useEffect, useRef, useState } from 'react';
import {
  AudioLines,
  Camera,
  Check,
  Disc3,
  Heart,
  Mic2,
  MoreHorizontal,
  Palette,
  Pencil,
  Play,
  Settings,
  Share2,
  User as UserIcon,
  X,
} from 'lucide-react';
import { api, resolveMediaUrl } from '../api/client';
import { usePlayer } from '../context/PlayerContext';
import type { Artist, Playlist, RouteView, Track, User } from '../types/music';
import { getFollowedArtistsCount } from '../utils/followStore';
import { ONBOARDING_GENRES } from './AuthModal';
import { ClickableArtists } from './ClickableArtists';
import { PlaylistCover } from './PlaylistCover';

interface ProfileViewProps {
  user: User;
  playlists: Playlist[];
  onUserUpdated: (user: User) => void;
  onNavigate: (view: RouteView) => void;
  onPlayTrack: (track: Track, contextList?: Track[], label?: string) => void;
  onToggleLike: (track: Track) => void;
  onShowToast: (msg: string) => void;
}

const ACCENT_PRESETS = [
  { name: 'Spotify Green', hex: '#1DB954' },
  { name: 'SoundCloud Orange', hex: '#FF5500' },
  { name: 'Neon Purple', hex: '#A855F7' },
  { name: 'Electric Cyan', hex: '#06B6D4' },
];

const AVATAR_PRESETS = [
  { label: 'Emerald Pulse', value: 'preset:emerald', gradient: 'from-emerald-400 to-teal-900' },
  { label: 'Sunset Synth', value: 'preset:orange', gradient: 'from-orange-400 to-rose-900' },
  { label: 'Neon Violet', value: 'preset:purple', gradient: 'from-fuchsia-500 to-indigo-950' },
  { label: 'Cyber Cyan', value: 'preset:cyan', gradient: 'from-cyan-400 to-blue-950' },
  { label: 'Gold Vinyl', value: 'preset:amber', gradient: 'from-amber-400 to-stone-900' },
];

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function ProfileView({
  user,
  playlists,
  onUserUpdated,
  onNavigate,
  onPlayTrack,
  onToggleLike,
  onShowToast,
}: ProfileViewProps) {
  const { currentTrack, isPlaying } = usePlayer();
  const quickFileInputRef = useRef<HTMLInputElement | null>(null);
  const modalFileInputRef = useRef<HTMLInputElement | null>(null);

  const [topArtists, setTopArtists] = useState<Artist[]>([]);
  const [topTracks, setTopTracks] = useState<Track[]>([]);
  const [followingCount, setFollowingCount] = useState<number>(getFollowedArtistsCount);

  // Edit Profile Modal state
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [displayName, setDisplayName] = useState(user.display_name);
  const [bio, setBio] = useState(user.bio || '');
  const [accentColor, setAccentColor] = useState(user.accent_color || '#1DB954');
  const [avatarUrl, setAvatarUrl] = useState(user.avatar_url || '');
  const [selectedGenres, setSelectedGenres] = useState<string[]>(() =>
    (user.favorite_genres || 'Pop,K-Pop,R&B')
      .split(',')
      .map((g) => g.trim())
      .filter(Boolean)
  );
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(user.display_name);
    setBio(user.bio || '');
    setAccentColor(user.accent_color || '#1DB954');
    setAvatarUrl(user.avatar_url || '');
    setSelectedGenres(
      (user.favorite_genres || 'Pop,K-Pop,R&B')
        .split(',')
        .map((g) => g.trim())
        .filter(Boolean)
    );
  }, [user]);

  useEffect(() => {
    const syncFollows = () => setFollowingCount(getFollowedArtistsCount());
    window.addEventListener('sonic:follows-changed', syncFollows);
    return () => window.removeEventListener('sonic:follows-changed', syncFollows);
  }, []);

  useEffect(() => {
    let active = true;
    api
      .getStats()
      .then((res) => {
        if (!active) return;
        setTopArtists(res.topArtists || []);
        setTopTracks(
          (res.topTracks && res.topTracks.length > 0
            ? res.topTracks
            : res.recentlyPlayed
          ).slice(0, 8)
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const publicPlaylists = playlists.filter(
    (p) => p.user_id === user.id && p.is_public !== 0
  );
  const activePreset = AVATAR_PRESETS.find((p) => p.value === (user.avatar_url || avatarUrl));
  const modalPreset = AVATAR_PRESETS.find((p) => p.value === avatarUrl);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const { user: updated } = await api.uploadAvatar(file);
      setAvatarUrl(updated.avatar_url);
      onUserUpdated(updated);
      onShowToast('Profile photo updated');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to upload avatar';
      setError(msg);
      onShowToast(msg);
    } finally {
      setUploading(false);
    }
  };

  const handleAccentSelect = (hex: string) => {
    setAccentColor(hex);
    document.documentElement.style.setProperty('--accent-color', hex);
  };

  const toggleGenre = (genre: string) => {
    setSelectedGenres((prev) =>
      prev.includes(genre) ? prev.filter((g) => g !== genre) : [...prev, genre]
    );
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const { user: updated } = await api.updateProfile({
        display_name: displayName.trim() || user.username,
        bio: bio.trim(),
        accent_color: accentColor,
        avatar_url: avatarUrl,
        favorite_genres: selectedGenres,
      });
      onUserUpdated(updated);
      setEditModalOpen(false);
      onShowToast('Profile saved');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save profile');
    } finally {
      setSaving(false);
    }
  };

  const headerAccent = user.accent_color || '#1DB954';

  return (
    <main className="flex-1 min-w-0 bg-[#121212] rounded-lg overflow-y-auto dark-scrollbar">
      {/* Vibrant Spotify Showcase Profile Header */}
      <div
        className="px-6 sm:px-8 pt-12 pb-7"
        style={{
          background: `linear-gradient(180deg, ${headerAccent}65 0%, ${headerAccent}22 70%, #121212 100%)`,
        }}
      >
        <div className="flex flex-col sm:flex-row items-center sm:items-end gap-6">
          <button
            type="button"
            onClick={() => quickFileInputRef.current?.click()}
            title="Choose photo"
            className="relative w-40 h-40 sm:w-48 sm:h-48 rounded-full overflow-hidden shadow-[0_12px_40px_rgba(0,0,0,0.65)] group cursor-pointer shrink-0 bg-[#282828]"
          >
            {user.avatar_url && !activePreset ? (
              <img
                src={resolveMediaUrl(user.avatar_url)}
                alt={user.display_name}
                className="w-full h-full object-cover"
              />
            ) : (
              <div
                className={`w-full h-full bg-gradient-to-br ${
                  activePreset ? activePreset.gradient : 'from-emerald-500 to-teal-900'
                } flex items-center justify-center`}
              >
                <UserIcon className="w-20 h-20 text-white/90" />
              </div>
            )}

            <div className="absolute inset-0 bg-black/65 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1.5">
              <Camera className="w-8 h-8 text-white" />
              <span className="text-xs font-bold text-white">
                {uploading ? 'Uploading...' : 'Choose photo'}
              </span>
            </div>
          </button>

          <input
            ref={quickFileInputRef}
            type="file"
            accept=".jpg,.jpeg,.png,.webp,.gif"
            onChange={handleAvatarUpload}
            className="hidden"
          />

          <div className="min-w-0 flex-1 text-center sm:text-left space-y-2">
            <span className="text-xs font-bold uppercase tracking-wider text-white">
              Profile
            </span>
            <h1 className="text-4xl sm:text-6xl font-black text-white tracking-tight truncate">
              {user.display_name || user.username}
            </h1>
            {user.bio && (
              <p className="text-sm text-white/85 max-w-2xl line-clamp-2">{user.bio}</p>
            )}
            <p className="text-xs sm:text-sm font-medium text-white/90 pt-1">
              {publicPlaylists.length} Public Playlist
              {publicPlaylists.length === 1 ? '' : 's'} • {followingCount} Following
            </p>
          </div>
        </div>
      </div>

      {/* Profile Action Row */}
      <div className="px-6 sm:px-8 py-4 flex items-center gap-3">
        <button
          type="button"
          onClick={() => setEditModalOpen(true)}
          className="h-8 px-4 rounded-full border border-neutral-500 hover:border-white text-xs font-bold text-white flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <Pencil className="w-3.5 h-3.5" />
          <span>Edit profile</span>
        </button>

        <button
          type="button"
          onClick={() => setEditModalOpen(true)}
          title="Profile & Theme Settings"
          className="w-9 h-9 rounded-full hover:bg-white/10 text-neutral-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <Settings className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => {
            navigator.clipboard
              ?.writeText(`http://localhost:5173/?user=${user.username}`)
              .catch(() => {});
            onShowToast('Copied profile link to clipboard');
          }}
          title="Share profile"
          className="w-9 h-9 rounded-full hover:bg-white/10 text-neutral-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <Share2 className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setEditModalOpen(true)}
          title="More profile options"
          className="w-9 h-9 rounded-full hover:bg-white/10 text-neutral-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <MoreHorizontal className="w-5 h-5" />
        </button>
      </div>

      {/* Showcase Content */}
      <div className="px-6 sm:px-8 pb-12 space-y-10">
        {/* Top Artists This Month */}
        <section>
          <div className="mb-3">
            <h2 className="text-xl font-bold text-white">Top artists this month</h2>
            <p className="text-xs text-neutral-400">Only visible to you</p>
          </div>

          {topArtists.length === 0 ? (
            <p className="text-xs text-neutral-500">
              Play your favorite artists to build your monthly showcase.
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
              {topArtists.slice(0, 6).map((ar) => (
                <button
                  key={ar.id}
                  type="button"
                  onClick={() => onNavigate({ type: 'artist', id: ar.id })}
                  className="p-3 rounded-md bg-transparent hover:bg-[#1f1f1f] text-left transition-colors group cursor-pointer"
                >
                  <div className="relative mb-3">
                    <div className="w-full aspect-square rounded-full overflow-hidden bg-[#282828] shadow-[0_8px_24px_rgba(0,0,0,0.5)] flex items-center justify-center">
                      {ar.avatar_url ? (
                        <img
                          src={resolveMediaUrl(ar.avatar_url)}
                          alt={ar.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Mic2 className="w-10 h-10 text-neutral-500" />
                      )}
                    </div>
                    <span
                      className="w-10 h-10 rounded-full text-black flex items-center justify-center absolute right-2 bottom-2 opacity-0 group-hover:opacity-100 translate-y-2 group-hover:translate-y-0 transition-all shadow-xl"
                      style={{ backgroundColor: 'var(--accent-color)' }}
                    >
                      <Play className="w-4 h-4 fill-black ml-0.5" />
                    </span>
                  </div>
                  <p className="text-sm font-bold text-white truncate">{ar.name}</p>
                  <p className="text-xs text-[#a7a7a7] mt-1">Artist</p>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Top Tracks This Month */}
        <section>
          <div className="mb-3">
            <h2 className="text-xl font-bold text-white">Top tracks this month</h2>
            <p className="text-xs text-neutral-400">Only visible to you</p>
          </div>

          {topTracks.length === 0 ? (
            <p className="text-xs text-neutral-500">
              Start streaming songs to populate your top tracks.
            </p>
          ) : (
            <div className="space-y-0.5 max-w-4xl">
              {topTracks.slice(0, 5).map((track, idx) => {
                const isActive = currentTrack?.id === track.id;
                return (
                  <div
                    key={track.id}
                    className="grid grid-cols-[28px_1fr_auto] sm:grid-cols-[28px_1.4fr_1fr_auto] gap-3.5 px-3 py-2 rounded-md hover:bg-white/[0.08] items-center group transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onPlayTrack(track, topTracks, 'Top tracks this month')
                      }
                      className="text-center text-xs font-mono text-neutral-400 flex items-center justify-center cursor-pointer"
                    >
                      {isActive && isPlaying ? (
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

                    <div className="min-w-0 flex items-center gap-3 text-left">
                      <button
                        type="button"
                        onClick={() =>
                          onPlayTrack(track, topTracks, 'Top tracks this month')
                        }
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
                          onClick={() =>
                            onPlayTrack(track, topTracks, 'Top tracks this month')
                          }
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
                        <ClickableArtists
                          artistText={track.artist_name || 'Artist'}
                          artistId={track.artist_id}
                          onNavigate={onNavigate}
                          className="text-xs text-neutral-400 truncate block"
                        />
                      </div>
                    </div>

                    <span className="hidden sm:block text-xs text-neutral-400 truncate">
                      {track.album_title || 'Single'}
                    </span>

                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => onToggleLike(track)}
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
                      <span className="text-xs font-mono text-neutral-400 tabular-nums w-10 text-right">
                        {formatDuration(track.duration_sec)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Public Playlists Grid */}
        <section>
          <h2 className="text-xl font-bold text-white mb-3">Public Playlists</h2>
          {publicPlaylists.length === 0 ? (
            <p className="text-xs text-neutral-500">
              You don&apos;t have any public playlists yet. Click + in Your Library to create one.
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
              {publicPlaylists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => onNavigate({ type: 'playlist', id: pl.id })}
                  className="p-3 rounded-md bg-transparent hover:bg-[#1f1f1f] text-left transition-colors group cursor-pointer"
                >
                  <div className="relative mb-3">
                    <PlaylistCover
                      coverUrl={pl.cover_url}
                      previewCovers={pl.preview_covers}
                      alt={pl.title}
                      className="w-full aspect-square rounded-md shadow-[0_8px_24px_rgba(0,0,0,0.5)]"
                      iconClassName="w-10 h-10 text-white/90"
                    />
                    <span
                      className="w-10 h-10 rounded-full text-black flex items-center justify-center absolute right-2 bottom-2 opacity-0 group-hover:opacity-100 translate-y-2 group-hover:translate-y-0 transition-all shadow-xl"
                      style={{ backgroundColor: 'var(--accent-color)' }}
                    >
                      <Play className="w-4 h-4 fill-black ml-0.5" />
                    </span>
                  </div>
                  <p className="text-sm font-bold text-white truncate">{pl.title}</p>
                  <p className="text-xs text-[#a7a7a7] truncate mt-1">
                    By {user.display_name}
                  </p>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Edit Profile Modal */}
      {editModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto dark-scrollbar rounded-2xl bg-[#242424] shadow-2xl p-6 relative">
            <button
              type="button"
              onClick={() => setEditModalOpen(false)}
              title="Close modal"
              className="w-8 h-8 rounded-full hover:bg-white/10 text-neutral-400 hover:text-white flex items-center justify-center absolute right-4 top-4 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <h2 className="text-xl font-bold text-white mb-5">Profile details</h2>

            <form onSubmit={handleSaveModal} className="space-y-5">
              {/* Avatar + Name/Bio Top Split */}
              <div className="flex flex-col sm:flex-row items-center gap-5">
                <button
                  type="button"
                  onClick={() => modalFileInputRef.current?.click()}
                  className="relative w-36 h-36 rounded-full overflow-hidden bg-[#181818] shadow-xl group cursor-pointer shrink-0"
                >
                  {avatarUrl && !modalPreset ? (
                    <img
                      src={resolveMediaUrl(avatarUrl)}
                      alt={displayName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div
                      className={`w-full h-full bg-gradient-to-br ${
                        modalPreset ? modalPreset.gradient : 'from-emerald-500 to-teal-900'
                      } flex items-center justify-center`}
                    >
                      <UserIcon className="w-14 h-14 text-white/90" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-black/65 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1">
                    <Camera className="w-6 h-6 text-white" />
                    <span className="text-[11px] font-bold text-white">Choose photo</span>
                  </div>
                </button>

                <input
                  ref={modalFileInputRef}
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,.gif"
                  onChange={handleAvatarUpload}
                  className="hidden"
                />

                <div className="flex-1 w-full space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-neutral-300 mb-1">
                      Display name
                    </label>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full h-10 px-3 rounded-md bg-[#333333] text-sm text-white outline-none focus:ring-1 focus:ring-white/50"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-neutral-300 mb-1">
                      Bio
                    </label>
                    <textarea
                      rows={3}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder="Add an optional bio..."
                      className="w-full p-3 rounded-md bg-[#333333] text-sm text-white outline-none resize-none focus:ring-1 focus:ring-white/50"
                    />
                  </div>
                </div>
              </div>

              {/* Preset Avatars */}
              <div>
                <p className="text-xs font-bold text-neutral-300 mb-2">
                  Preset avatars
                </p>
                <div className="flex flex-wrap gap-2">
                  {AVATAR_PRESETS.map((preset) => {
                    const selected = avatarUrl === preset.value;
                    return (
                      <button
                        key={preset.value}
                        type="button"
                        onClick={() => setAvatarUrl(preset.value)}
                        className={`flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#181818] hover:bg-[#2e2e2e] text-xs transition-colors cursor-pointer ${
                          selected ? 'ring-2 ring-white text-white' : 'text-neutral-300'
                        }`}
                      >
                        <span
                          className={`w-4 h-4 rounded-full bg-gradient-to-br ${preset.gradient}`}
                        />
                        <span>{preset.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Accent Color */}
              <div>
                <label className="flex items-center gap-1.5 text-xs font-bold text-neutral-300 mb-2">
                  <Palette className="w-3.5 h-3.5" />
                  <span>Accent color</span>
                </label>
                <div className="flex flex-wrap gap-2">
                  {ACCENT_PRESETS.map((preset) => {
                    const isSelected =
                      accentColor.toLowerCase() === preset.hex.toLowerCase();
                    return (
                      <button
                        key={preset.hex}
                        type="button"
                        onClick={() => handleAccentSelect(preset.hex)}
                        className={`px-3 py-1.5 rounded-full bg-[#181818] hover:bg-[#2e2e2e] flex items-center gap-2 text-xs font-semibold cursor-pointer ${
                          isSelected ? 'ring-2 ring-white text-white' : 'text-neutral-300'
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-full flex items-center justify-center"
                          style={{ backgroundColor: preset.hex }}
                        >
                          {isSelected && (
                            <Check className="w-2.5 h-2.5 text-black stroke-[3]" />
                          )}
                        </span>
                        <span>{preset.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Favorite Genres */}
              <div>
                <p className="text-xs font-bold text-neutral-300 mb-2">
                  Favorite genres ({selectedGenres.length} selected)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {ONBOARDING_GENRES.map((g) => {
                    const active = selectedGenres.includes(g.name);
                    return (
                      <button
                        key={g.name}
                        type="button"
                        onClick={() => toggleGenre(g.name)}
                        className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#1DB954] text-black'
                            : 'bg-[#181818] text-neutral-300 hover:bg-[#2e2e2e]'
                        }`}
                      >
                        {g.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {error && (
                <div className="rounded-lg bg-red-500/15 px-3 py-2 text-xs text-red-300">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditModalOpen(false)}
                  className="px-4 h-10 rounded-full text-xs font-bold text-neutral-300 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-7 h-10 rounded-full bg-white hover:scale-105 text-black text-sm font-bold transition-transform disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
