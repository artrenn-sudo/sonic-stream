import { useEffect, useState } from 'react';
import { Check, Sparkles, X } from 'lucide-react';
import { api } from '../api/client';
import type { User } from '../types/music';
import { ONBOARDING_GENRES } from './AuthModal';

const GUEST_GENRES_KEY = 'sonic_stream_guest_genres';
const CLOSE_BEHAVIOR_KEY = 'sonic_stream_close_behavior';

export type CloseBehavior = 'tray' | 'quit';

export function readStoredCloseBehavior(): CloseBehavior {
  try {
    return localStorage.getItem(CLOSE_BEHAVIOR_KEY) === 'quit' ? 'quit' : 'tray';
  } catch {
    return 'tray';
  }
}

export function readGuestGenres(): string {
  try {
    return localStorage.getItem(GUEST_GENRES_KEY) || '';
  } catch {
    return '';
  }
}

interface TastePreferencesModalProps {
  isOpen: boolean;
  user: User | null;
  onClose: () => void;
  onUpdated: (user: User | null, genresCsv: string) => void;
}

export function TastePreferencesModal({
  isOpen,
  user,
  onClose,
  onUpdated,
}: TastePreferencesModalProps) {
  const [selected, setSelected] = useState<string[]>([]);
  const [closeBehavior, setCloseBehavior] = useState<CloseBehavior>(readStoredCloseBehavior);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const raw = user?.favorite_genres || readGuestGenres() || 'Pop,K-Pop,R&B';
    const parsed = raw
      .split(',')
      .map((g) => g.trim())
      .filter(Boolean);
    setSelected(parsed.length > 0 ? parsed : ['Pop', 'K-Pop', 'R&B']);
    setCloseBehavior(readStoredCloseBehavior());
    const electronAPI = (
      window as unknown as {
        electronAPI?: { getCloseBehavior?: () => Promise<CloseBehavior> };
      }
    ).electronAPI;
    electronAPI?.getCloseBehavior?.().then((val) => {
      if (val === 'tray' || val === 'quit') setCloseBehavior(val);
    }).catch(() => {});
    setError(null);
  }, [isOpen, user]);

  if (!isOpen) return null;

  const toggle = (name: string) => {
    setSelected((prev) =>
      prev.includes(name) ? prev.filter((g) => g !== name) : [...prev, name]
    );
  };

  const handleSave = async () => {
    if (selected.length < 3) {
      setError('Select at least 3 genres to personalize your Home feed');
      return;
    }
    setSaving(true);
    setError(null);
    const csv = selected.join(',');
    try {
      try {
        localStorage.setItem(CLOSE_BEHAVIOR_KEY, closeBehavior);
      } catch {
        // Ignore storage errors.
      }
      const electronAPI = (
        window as unknown as {
          electronAPI?: {
            setCloseBehavior?: (mode: CloseBehavior) => Promise<CloseBehavior>;
          };
        }
      ).electronAPI;
      electronAPI?.setCloseBehavior?.(closeBehavior).catch(() => {});

      if (user) {
        const { user: updated } = await api.updateProfile({
          display_name: user.display_name,
          bio: user.bio || '',
          accent_color: user.accent_color || '#1DB954',
          avatar_url: user.avatar_url,
          favorite_genres: selected,
        });
        onUpdated(updated, csv);
      } else {
        try {
          localStorage.setItem(GUEST_GENRES_KEY, csv);
        } catch {
          // Ignore storage errors.
        }
        onUpdated(null, csv);
      }
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save preferences');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-[#181818] shadow-2xl p-6 relative">
        <button
          type="button"
          onClick={onClose}
          title="Close"
          className="w-8 h-8 rounded-full hover:bg-white/10 text-neutral-400 hover:text-white flex items-center justify-center absolute right-4 top-4 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2 text-[#1DB954] text-xs font-bold uppercase tracking-wider mb-1">
          <Sparkles className="w-3.5 h-3.5" />
          <span>Taste Preferences</span>
        </div>
        <h2 className="text-xl font-bold text-white">Choose your favorite genres</h2>
        <p className="text-xs text-neutral-400 mt-1 mb-5">
          Pick 3 or more genres ({selected.length} selected) to customize your Home mixes,
          Global Top Hits, and artist recommendations.
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-72 overflow-y-auto dark-scrollbar pr-1">
          {ONBOARDING_GENRES.map((g) => {
            const active = selected.includes(g.name);
            return (
              <button
                key={g.name}
                type="button"
                onClick={() => toggle(g.name)}
                className={`h-14 px-3.5 rounded-xl bg-gradient-to-br ${g.gradient} flex items-center justify-between text-left transition-all cursor-pointer ${
                  active
                    ? 'ring-2 ring-white scale-[1.01]'
                    : 'opacity-75 hover:opacity-100'
                }`}
              >
                <span className="text-sm font-bold text-white">{g.name}</span>
                {active && (
                  <span className="w-5 h-5 rounded-full bg-white text-black flex items-center justify-center shrink-0">
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="mt-5 pt-4 border-t border-white/10">
          <p className="text-xs font-bold uppercase tracking-wider text-neutral-300 mb-2">
            Close button (X) behavior
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setCloseBehavior('tray')}
              className={`p-3 rounded-xl text-left transition-all cursor-pointer ${
                closeBehavior === 'tray'
                  ? 'bg-[#1DB954]/15 ring-2 ring-[#1DB954] text-white'
                  : 'bg-[#121212] text-neutral-300 hover:bg-white/10'
              }`}
            >
              <p className="text-xs font-bold">Minimize to System Tray</p>
              <p className="text-[11px] text-neutral-400 mt-0.5">
                Keep playing in background
              </p>
            </button>

            <button
              type="button"
              onClick={() => setCloseBehavior('quit')}
              className={`p-3 rounded-xl text-left transition-all cursor-pointer ${
                closeBehavior === 'quit'
                  ? 'bg-[#1DB954]/15 ring-2 ring-[#1DB954] text-white'
                  : 'bg-[#121212] text-neutral-300 hover:bg-white/10'
              }`}
            >
              <p className="text-xs font-bold">Pause &amp; Quit application</p>
              <p className="text-[11px] text-neutral-400 mt-0.5">
                Stop playback and exit completely
              </p>
            </button>
          </div>
        </div>

        {error && (
          <div className="mt-4 rounded-lg bg-red-500/15 px-3 py-2 text-xs text-red-300">
            {error}
          </div>
        )}

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-full text-xs font-bold text-neutral-300 hover:bg-white/10 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving || selected.length < 3}
            onClick={handleSave}
            className="h-9 px-6 rounded-full text-xs font-bold text-black hover:brightness-105 disabled:opacity-50 cursor-pointer"
            style={{ backgroundColor: 'var(--accent-color)' }}
          >
            {saving ? 'Saving...' : 'Save Taste Profile'}
          </button>
        </div>
      </div>
    </div>
  );
}
