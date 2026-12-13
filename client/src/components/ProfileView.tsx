import { useRef, useState } from 'react';
import { Camera, Check, Palette, User as UserIcon } from 'lucide-react';
import { api, resolveMediaUrl } from '../api/client';
import type { User } from '../types/music';

interface ProfileViewProps {
  user: User;
  onUserUpdated: (user: User) => void;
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

export function ProfileView({ user, onUserUpdated }: ProfileViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [displayName, setDisplayName] = useState(user.display_name);
  const [bio, setBio] = useState(user.bio || '');
  const [accentColor, setAccentColor] = useState(user.accent_color || '#1DB954');
  const [avatarUrl, setAvatarUrl] = useState(user.avatar_url || '');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activePreset = AVATAR_PRESETS.find((p) => p.value === avatarUrl);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setStatusMessage(null);
    try {
      const { user: updated } = await api.updateProfile({
        display_name: displayName.trim() || user.username,
        bio: bio.trim(),
        accent_color: accentColor,
        avatar_url: avatarUrl,
      });
      onUserUpdated(updated);
      setStatusMessage('Profile saved');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save profile');
    } finally {
      setSaving(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    setStatusMessage(null);
    try {
      const { user: updated } = await api.uploadAvatar(file);
      setAvatarUrl(updated.avatar_url);
      onUserUpdated(updated);
      setStatusMessage('Avatar uploaded');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to upload avatar');
    } finally {
      setUploading(false);
    }
  };

  const handleAccentSelect = (hex: string) => {
    setAccentColor(hex);
    document.documentElement.style.setProperty('--accent-color', hex);
  };

  return (
    <main className="flex-1 min-w-0 bg-[#10141F]/80 backdrop-blur-md border border-white/[0.07] rounded-2xl overflow-y-auto dark-scrollbar">
      <div className="bg-gradient-to-b from-white/[0.06] via-transparent to-transparent px-8 py-8 min-h-full">
        {/* Profile Header */}
        <div className="flex flex-col sm:flex-row items-center sm:items-end gap-6 mb-8">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="relative w-36 h-36 rounded-full overflow-hidden shadow-2xl group cursor-pointer shrink-0 ring-2 ring-white/15"
            title="Click to upload custom avatar"
          >
            {avatarUrl && !activePreset ? (
              <img
                src={resolveMediaUrl(avatarUrl)}
                alt={user.display_name}
                className="w-full h-full object-cover"
              />
            ) : (
              <div
                className={`w-full h-full bg-gradient-to-br ${
                  activePreset ? activePreset.gradient : 'from-emerald-500 to-teal-900'
                } flex items-center justify-center`}
              >
                <UserIcon className="w-16 h-16 text-white/90" />
              </div>
            )}

            <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1">
              <Camera className="w-6 h-6 text-white" />
              <span className="text-[11px] font-semibold text-white">
                {uploading ? 'Uploading...' : 'Change photo'}
              </span>
            </div>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".jpg,.jpeg,.png,.webp,.gif"
            onChange={handleFileChange}
            className="hidden"
          />

          <div className="text-center sm:text-left min-w-0">
            <span className="text-xs font-bold uppercase tracking-wider text-neutral-300">
              Profile
            </span>
            <h1 className="text-3xl sm:text-5xl font-black text-white tracking-tight mt-1 truncate">
              {displayName || user.username}
            </h1>
            <p className="text-sm text-neutral-400 mt-2">@{user.username}</p>
          </div>
        </div>

        {/* Preset Avatars */}
        <div className="mb-8">
          <p className="text-xs font-semibold uppercase tracking-wider text-neutral-400 mb-3">
            Or pick a preset avatar
          </p>
          <div className="flex flex-wrap gap-3">
            {AVATAR_PRESETS.map((preset) => {
              const selected = avatarUrl === preset.value;
              return (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() => setAvatarUrl(preset.value)}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#181818] hover:bg-[#242424] border transition-colors cursor-pointer ${
                    selected ? 'border-white' : 'border-white/10'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full bg-gradient-to-br ${preset.gradient}`}
                  />
                  <span className="text-xs text-neutral-200">{preset.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Edit Form */}
        <form onSubmit={handleSave} className="max-w-xl space-y-5">
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              Display Name
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full h-10 px-3.5 rounded-lg bg-[#181818] border border-white/15 focus:border-white/40 text-sm text-white outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              Bio
            </label>
            <textarea
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Tell listeners about your taste..."
              className="w-full p-3.5 rounded-lg bg-[#181818] border border-white/15 focus:border-white/40 text-sm text-white outline-none resize-none"
            />
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs font-semibold text-neutral-300 mb-2">
              <Palette className="w-3.5 h-3.5" />
              <span>Accent Color</span>
            </label>
            <div className="flex flex-wrap gap-2.5">
              {ACCENT_PRESETS.map((preset) => {
                const isSelected = accentColor.toLowerCase() === preset.hex.toLowerCase();
                return (
                  <button
                    key={preset.hex}
                    type="button"
                    onClick={() => handleAccentSelect(preset.hex)}
                    className={`px-3 py-2 rounded-lg bg-[#181818] hover:bg-[#242424] border flex items-center gap-2 text-xs font-medium transition-colors cursor-pointer ${
                      isSelected ? 'border-white text-white' : 'border-white/10 text-neutral-300'
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-full flex items-center justify-center"
                      style={{ backgroundColor: preset.hex }}
                    >
                      {isSelected && <Check className="w-2.5 h-2.5 text-black stroke-[3]" />}
                    </span>
                    <span>{preset.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <div className="rounded-lg bg-red-500/15 border border-red-500/30 px-3.5 py-2 text-xs text-red-300">
              {error}
            </div>
          )}

          {statusMessage && (
            <div className="rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-3.5 py-2 text-xs text-emerald-300">
              {statusMessage}
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="px-6 h-10 rounded-full text-sm font-bold text-black hover:opacity-90 disabled:opacity-50 cursor-pointer"
            style={{ backgroundColor: 'var(--accent-color)' }}
          >
            {saving ? 'Saving...' : 'Save Profile'}
          </button>
        </form>
      </div>
    </main>
  );
}
