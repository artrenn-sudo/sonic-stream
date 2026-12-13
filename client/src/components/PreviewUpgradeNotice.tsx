import { Sparkles, X } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';

export function PreviewUpgradeNotice() {
  const { previewNoticeVisible, dismissPreviewNotice } = usePlayer();

  if (!previewNoticeVisible) return null;

  return (
    <div className="fixed bottom-24 right-4 z-50 w-96 max-w-[calc(100vw-2rem)] rounded-xl bg-[#181818] border border-white/15 shadow-2xl p-3.5 flex items-start gap-3">
      <Sparkles
        className="w-4 h-4 shrink-0 mt-0.5"
        style={{ color: 'var(--accent-color)' }}
      />
      <p className="text-xs text-neutral-200 leading-relaxed flex-1">
        Playing 30s preview — the full track will load automatically in ~5–20 seconds. You can also use Search to play full tracks immediately.
      </p>
      <button
        type="button"
        onClick={dismissPreviewNotice}
        aria-label="Dismiss preview notice"
        title="Close"
        className="w-6 h-6 rounded-full hover:bg-white/10 text-neutral-400 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
