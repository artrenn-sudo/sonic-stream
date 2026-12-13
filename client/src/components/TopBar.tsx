import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  Home,
  LogIn,
  LogOut,
  Plus,
  Search,
  User as UserIcon,
  X,
} from 'lucide-react';
import { resolveMediaUrl } from '../api/client';
import type { User } from '../types/music';

interface TopBarProps {
  user: User | null;
  searchQuery: string;
  canGoBack: boolean;
  canGoForward: boolean;
  onBack: () => void;
  onForward: () => void;
  onSearchChange: (value: string) => void;
  onHomeClick: () => void;
  onUploadClick: () => void;
  onOpenProfile: () => void;
  onOpenAuth: () => void;
  onLogout: () => void;
}

export function TopBar({
  user,
  searchQuery,
  canGoBack,
  canGoForward,
  onBack,
  onForward,
  onSearchChange,
  onHomeClick,
  onUploadClick,
  onOpenProfile,
  onOpenAuth,
  onLogout,
}: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleClickOutside);
    return () => window.removeEventListener('mousedown', handleClickOutside);
  }, [menuOpen]);

  const hasCustomAvatar =
    Boolean(user?.avatar_url) && !user?.avatar_url.startsWith('preset:');
  const initial = (user?.display_name || user?.username || 'G').slice(0, 1).toUpperCase();

  return (
    <header className="h-14 shrink-0 px-2 flex items-center justify-between gap-4 bg-black select-none relative z-30">
      {/* Left: Navigation arrows */}
      <div className="flex items-center gap-2 min-w-[120px]">
        <button
          type="button"
          onClick={onBack}
          disabled={!canGoBack}
          title="Back"
          className={`w-8 h-8 rounded-full bg-[#121212] flex items-center justify-center transition-colors ${
            canGoBack
              ? 'text-neutral-200 hover:bg-[#1f1f1f] hover:text-white cursor-pointer'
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
          className={`w-8 h-8 rounded-full bg-[#121212] flex items-center justify-center transition-colors ${
            canGoForward
              ? 'text-neutral-200 hover:bg-[#1f1f1f] hover:text-white cursor-pointer'
              : 'text-neutral-600 cursor-not-allowed'
          }`}
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {/* Center: Home + Search Pill */}
      <div className="flex items-center gap-2.5 flex-1 max-w-xl justify-center">
        <button
          type="button"
          onClick={onHomeClick}
          title="Home"
          className="w-10 h-10 shrink-0 rounded-full bg-[#1f1f1f] hover:bg-[#2a2a2a] hover:scale-105 text-white flex items-center justify-center transition-all cursor-pointer"
        >
          <Home className="w-5 h-5" />
        </button>

        <div className="relative flex-1 max-w-md group">
          <Search className="w-4 h-4 text-neutral-400 group-focus-within:text-white absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="What do you want to play?"
            className="w-full h-10 pl-10 pr-9 rounded-full bg-[#1f1f1f] hover:bg-[#2a2a2a] focus:bg-[#242424] text-sm text-white placeholder:text-neutral-400 border border-transparent focus:border-white/25 outline-none transition-all"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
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
