import { Bell, ChevronLeft, ChevronRight, Home, Plus, Search, X } from 'lucide-react';

interface TopBarProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onHomeClick: () => void;
  onUploadClick: () => void;
}

export function TopBar({
  searchQuery,
  onSearchChange,
  onHomeClick,
  onUploadClick,
}: TopBarProps) {
  return (
    <header className="h-14 shrink-0 px-2 flex items-center justify-between gap-4 bg-black select-none">
      {/* Left: Navigation arrows */}
      <div className="flex items-center gap-2 min-w-[120px]">
        <button
          type="button"
          onClick={onHomeClick}
          title="Back"
          className="w-8 h-8 rounded-full bg-[#121212] hover:bg-[#1f1f1f] text-neutral-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <button
          type="button"
          title="Forward"
          className="w-8 h-8 rounded-full bg-[#121212] hover:bg-[#1f1f1f] text-neutral-500 hover:text-neutral-300 flex items-center justify-center transition-colors cursor-pointer"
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

      {/* Right: Upload + Notifications + User Avatar */}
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

        <button
          type="button"
          title="Demo Listener"
          className="w-8 h-8 rounded-full bg-gradient-to-br from-[#1DB954] to-emerald-700 text-black font-bold text-xs flex items-center justify-center ring-2 ring-black hover:scale-105 transition-transform cursor-pointer"
        >
          D
        </button>
      </div>
    </header>
  );
}
