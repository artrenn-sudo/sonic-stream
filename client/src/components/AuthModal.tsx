import { useState } from 'react';
import { Disc3, Sparkles, X } from 'lucide-react';
import { api, setStoredToken } from '../api/client';
import type { User } from '../types/music';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (user: User) => void;
}

export function AuthModal({ isOpen, onClose, onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result =
        mode === 'login'
          ? await api.login(username, password)
          : await api.register(username, password, displayName || username);
      setStoredToken(result.token);
      onSuccess(result.user);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = () => {
    setMode('login');
    setUsername('demo');
    setPassword('demo123');
    setError(null);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#181818] border border-white/10 shadow-2xl p-6 relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close modal"
          className="w-8 h-8 rounded-full hover:bg-white/10 text-neutral-400 hover:text-white flex items-center justify-center absolute right-4 top-4 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex flex-col items-center text-center mb-6">
          <div
            className="w-12 h-12 rounded-full flex items-center justify-center mb-3 text-black"
            style={{ backgroundColor: 'var(--accent-color)' }}
          >
            <Disc3 className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-bold text-white">
            {mode === 'login' ? 'Log in to Sonic Stream' : 'Create your account'}
          </h2>
          <p className="text-xs text-neutral-400 mt-1">
            {mode === 'login'
              ? 'Access your playlists, liked songs, and custom profile.'
              : 'Join Sonic Stream to curate playlists and customize your theme.'}
          </p>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-[#121212] mb-4">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              mode === 'login' ? 'bg-[#282828] text-white' : 'text-neutral-400 hover:text-white'
            }`}
          >
            Log in
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              mode === 'register' ? 'bg-[#282828] text-white' : 'text-neutral-400 hover:text-white'
            }`}
          >
            Register
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-neutral-300 mb-1">
              Username
            </label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="demo"
              className="w-full h-10 px-3 rounded-lg bg-[#121212] border border-white/15 focus:border-white/40 text-sm text-white outline-none"
            />
          </div>

          {mode === 'register' && (
            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1">
                Display Name
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your name"
                className="w-full h-10 px-3 rounded-lg bg-[#121212] border border-white/15 focus:border-white/40 text-sm text-white outline-none"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-neutral-300 mb-1">
              Password
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full h-10 px-3 rounded-lg bg-[#121212] border border-white/15 focus:border-white/40 text-sm text-white outline-none"
            />
          </div>

          {error && (
            <div className="rounded-lg bg-red-500/15 border border-red-500/30 px-3 py-2 text-xs text-red-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-10 rounded-full text-sm font-bold text-black hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
            style={{ backgroundColor: 'var(--accent-color)' }}
          >
            {submitting
              ? 'Please wait...'
              : mode === 'login'
                ? 'Log in'
                : 'Create account'}
          </button>
        </form>

        {/* Seeded Demo Hint */}
        <div className="mt-4 pt-4 border-t border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-neutral-400">
            <Sparkles className="w-3.5 h-3.5 text-[#1DB954]" />
            <span>
              Demo account: <strong className="text-neutral-200">demo</strong> /{' '}
              <strong className="text-neutral-200">demo123</strong>
            </span>
          </div>
          <button
            type="button"
            onClick={fillDemo}
            className="text-xs font-semibold text-white hover:underline cursor-pointer"
          >
            Use demo
          </button>
        </div>
      </div>
    </div>
  );
}
