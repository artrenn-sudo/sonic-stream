import { useState } from 'react';
import { ArrowLeft, Check, Disc3, Eye, EyeOff, Sparkles, X } from 'lucide-react';
import { api, setStoredToken } from '../api/client';
import type { User } from '../types/music';

export const ONBOARDING_GENRES = [
  { name: 'Pop', gradient: 'from-pink-600 to-rose-900' },
  { name: 'K-Pop', gradient: 'from-fuchsia-600 to-purple-900' },
  { name: 'V-Pop', gradient: 'from-emerald-600 to-teal-900' },
  { name: 'R&B', gradient: 'from-violet-600 to-indigo-950' },
  { name: 'Hip-Hop', gradient: 'from-amber-600 to-orange-950' },
  { name: 'Indie', gradient: 'from-cyan-600 to-slate-900' },
  { name: 'Rock', gradient: 'from-red-600 to-stone-900' },
  { name: 'EDM', gradient: 'from-blue-600 to-indigo-950' },
  { name: 'Ballad', gradient: 'from-rose-500 to-neutral-900' },
  { name: 'Lo-Fi', gradient: 'from-teal-500 to-slate-900' },
];

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (user: User) => void;
}

export function AuthModal({ isOpen, onClose, onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [registerStep, setRegisterStep] = useState<1 | 2>(1);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [selectedGenres, setSelectedGenres] = useState<string[]>([
    'Pop',
    'K-Pop',
    'R&B',
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const toggleGenre = (genre: string) => {
    setSelectedGenres((prev) =>
      prev.includes(genre) ? prev.filter((g) => g !== genre) : [...prev, genre]
    );
  };

  const handleStepOneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'register') {
      if (username.trim().length < 3) {
        setError('Username must be at least 3 characters');
        return;
      }
      if (password.length < 4) {
        setError('Password must be at least 4 characters');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match');
        return;
      }
      setRegisterStep(2);
      return;
    }

    setSubmitting(true);
    try {
      const result = await api.login(username, password);
      setStoredToken(result.token);
      onSuccess(result.user);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterComplete = async () => {
    if (selectedGenres.length < 3) {
      setError('Please choose at least 3 favorite genres to personalize your Home');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const result = await api.register(
        username,
        password,
        displayName || username,
        selectedGenres
      );
      setStoredToken(result.token);
      onSuccess(result.user);
      setRegisterStep(1);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = () => {
    setMode('login');
    setRegisterStep(1);
    setUsername('demo');
    setPassword('demo123');
    setError(null);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#181818] shadow-2xl p-6 relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close modal"
          className="w-8 h-8 rounded-full hover:bg-white/10 text-neutral-400 hover:text-white flex items-center justify-center absolute right-4 top-4 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {mode === 'register' && registerStep === 2 ? (
          <div>
            <button
              type="button"
              onClick={() => {
                setRegisterStep(1);
                setError(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-400 hover:text-white mb-3 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>

            <h2 className="text-xl font-bold text-white">Choose your favorite genres</h2>
            <p className="text-xs text-neutral-400 mt-1 mb-4">
              Select 3 or more genres ({selectedGenres.length} selected) so we can tailor
              your Global Top Hits and daily mixes.
            </p>

            <div className="grid grid-cols-2 gap-2.5 max-h-72 overflow-y-auto dark-scrollbar pr-1">
              {ONBOARDING_GENRES.map((g) => {
                const selected = selectedGenres.includes(g.name);
                return (
                  <button
                    key={g.name}
                    type="button"
                    onClick={() => toggleGenre(g.name)}
                    className={`h-14 px-3.5 rounded-xl bg-gradient-to-br ${g.gradient} flex items-center justify-between text-left transition-all cursor-pointer ${
                      selected
                        ? 'ring-2 ring-white scale-[1.01]'
                        : 'opacity-80 hover:opacity-100'
                    }`}
                  >
                    <span className="text-sm font-bold text-white">{g.name}</span>
                    {selected && (
                      <span className="w-5 h-5 rounded-full bg-white text-black flex items-center justify-center shrink-0">
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {error && (
              <div className="mt-3 rounded-lg bg-red-500/15 px-3 py-2 text-xs text-red-300">
                {error}
              </div>
            )}

            <button
              type="button"
              disabled={submitting || selectedGenres.length < 3}
              onClick={handleRegisterComplete}
              className="mt-5 w-full h-10 rounded-full text-sm font-bold text-black hover:brightness-105 disabled:opacity-50 transition-all cursor-pointer"
              style={{ backgroundColor: 'var(--accent-color)' }}
            >
              {submitting ? 'Creating account...' : 'Start Listening'}
            </button>
          </div>
        ) : (
          <>
            <div className="flex flex-col items-center text-center mb-6">
              <div
                className="w-12 h-12 rounded-full flex items-center justify-center mb-3 text-black"
                style={{ backgroundColor: 'var(--accent-color)' }}
              >
                <Disc3 className="w-6 h-6" />
              </div>
              <h2 className="text-xl font-bold text-white">
                {mode === 'login' ? 'Log in to SonicStream' : 'Create your account'}
              </h2>
              <p className="text-xs text-neutral-400 mt-1">
                {mode === 'login'
                  ? 'Access your playlists, liked songs, and personalized mixes.'
                  : 'Step 1 of 2 • Account credentials'}
              </p>
            </div>

            {/* Mode Tabs */}
            <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-[#121212] mb-4">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setRegisterStep(1);
                  setError(null);
                }}
                className={`py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'login'
                    ? 'bg-[#282828] text-white'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                Log in
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setRegisterStep(1);
                  setError(null);
                }}
                className={`py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'register'
                    ? 'bg-[#282828] text-white'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                Register
              </button>
            </div>

            <form onSubmit={handleStepOneSubmit} className="space-y-3.5">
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
                  className="w-full h-10 px-3 rounded-lg bg-[#121212] text-sm text-white outline-none focus:ring-1 focus:ring-white/40"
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
                    className="w-full h-10 px-3 rounded-lg bg-[#121212] text-sm text-white outline-none focus:ring-1 focus:ring-white/40"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-neutral-300 mb-1">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full h-10 pl-3 pr-10 rounded-lg bg-[#121212] text-sm text-white outline-none focus:ring-1 focus:ring-white/40"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-medium text-neutral-300 mb-1">
                    Confirm Password
                  </label>
                  <div className="relative">
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full h-10 pl-3 pr-10 rounded-lg bg-[#121212] text-sm text-white outline-none focus:ring-1 focus:ring-white/40"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={
                        showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                      }
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white cursor-pointer"
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              {error && (
                <div className="rounded-lg bg-red-500/15 px-3 py-2 text-xs text-red-300">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-10 rounded-full text-sm font-bold text-black hover:brightness-105 disabled:opacity-50 transition-all cursor-pointer"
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
          </>
        )}
      </div>
    </div>
  );
}
